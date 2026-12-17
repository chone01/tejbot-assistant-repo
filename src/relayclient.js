// Spojení se serverem TejBota (Premium multistream – varianta B).
// Server se vybírá podle webu (adresu vrací /api/assistant/relay-token). Klíče platforem jdou jen na tenhle server.
const { EventEmitter } = require("events");
const api = require("./api");

const events = new EventEmitter();
let relay = "";
let token = { value: "", exp: 0 };
let stats = { reachable: null, live: 0, free: 0, total: 0 };
let mine = { live: false, kbps: 0, targets: {} };
let timer = null;
let watching = false;
let slow = false; // pomalejší dotazování, když okno nikdo nesleduje

const snap = () => ({ ...stats, mine });

async function getToken() {
  if (token.value && token.exp > Date.now()) return token.value;
  const r = await api.relayToken();
  if (!r.ok) {
    const e = new Error(r.data && r.data.error ? String(r.data.error) : "token");
    e.code = r.status === 403 ? "premium" : r.status === 503 ? "off" : "error";
    throw e;
  }
  relay = String(r.data.relay || "").replace(/\/+$/, "");
  token = { value: r.data.token, exp: Date.now() + 7 * 60_000 };
  return token.value;
}

async function rcall(path, body, ms = 6000) {
  const res = await fetch(`${relay}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(ms),
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* prázdná odpověď */
  }
  return { status: res.status, ok: res.ok, data };
}

function setStats(next) {
  const changed = ["reachable", "live", "free", "total"].some((k) => stats[k] !== next[k]);
  stats = { ...stats, ...next };
  if (changed) events.emit("stats", snap());
}

/** zjistí, kolik streamuje a kolik se ještě vejde (veřejné, bez klíčů) */
async function poll() {
  try {
    if (!relay) await getToken();
    const r = await rcall("/capacity");
    if (r.ok) setStats({ reachable: true, live: r.data.live | 0, free: r.data.free | 0, total: r.data.total | 0 });
    else setStats({ reachable: false });
  } catch (e) {
    setStats({ reachable: e.code === "premium" || e.code === "off" ? null : false });
  }
}

/** stav vlastního streamu na serveru (co dělá která platforma) */
async function pollMine() {
  if (!mine.active) return;
  try {
    const r = await rcall("/mystate", { token: await getToken() });
    if (!r.ok) return;
    const d = r.data;
    const next = { active: true, live: !!d.live, kbps: d.kbps | 0, targets: d.targets || {} };
    if (JSON.stringify(next) !== JSON.stringify(mine)) {
      mine = next;
      events.emit("stats", snap());
    }
    if (d.capacity) setStats({ live: d.capacity.live | 0, free: d.capacity.free | 0, total: d.capacity.total | 0, reachable: true });
  } catch {
    /* příště */
  }
}

function loop() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    await poll();
    await pollMine();
    loop();
  }, watching ? 5000 : slow ? 30000 : 60000);
  timer.unref && timer.unref();
}

/** okno s Vysíláním je otevřené → dotazovat častěji (živá čísla) */
function watch(on) {
  const was = watching;
  watching = !!on;
  if (watching && !was) void poll();
  if (was !== watching) loop();
}
/** režim „server“ je zapnutý → pořád občas zjišťovat, jestli je volno */
function keepAlive(on) {
  slow = !!on;
  if (on || watching) loop();
  else clearTimeout(timer);
}
/** sleduje se vlastní stream na serveru */
function trackMine(on) {
  mine = on ? { ...mine, active: true } : { live: false, kbps: 0, targets: {}, active: false };
  events.emit("stats", snap());
}

/**
 * Vyžádá si vysílání přes server. targets = [{ id, server, key }], kbps = datový tok z OBS.
 * Vrací { ok:true, url, key } nebo { ok:false, reason: "full"|"premium"|"off"|"offline"|"bitrate"|"error" }.
 */
async function request(targets, kbps) {
  try {
    const tk = await getToken();
    const r = await rcall("/session", { token: tk, targets, kbps });
    if (r.ok) {
      setStats({ reachable: true, live: r.data.live | 0, free: r.data.free | 0, total: r.data.total | 0 });
      return { ok: true, url: r.data.url, key: r.data.key };
    }
    if (r.status === 503 && r.data.error === "full") {
      setStats({ reachable: true, live: r.data.live | 0, free: r.data.free | 0, total: r.data.total | 0 });
      return { ok: false, reason: "full" };
    }
    if (r.status === 401) token = { value: "", exp: 0 };
    return { ok: false, reason: r.data && r.data.error === "bitrate" ? "bitrate" : "error", max: r.data && r.data.max };
  } catch (e) {
    if (e.code === "premium" || e.code === "off") return { ok: false, reason: e.code };
    setStats({ reachable: false });
    return { ok: false, reason: "offline" };
  }
}

/** konec: server smaže klíče platforem */
async function end() {
  try {
    await rcall("/end", { token: await getToken() }, 4000);
  } catch {
    /* server vyprší povolení sám */
  }
  trackMine(false);
}

module.exports = { events, request, end, watch, keepAlive, trackMine, snapshot: snap, poll };
