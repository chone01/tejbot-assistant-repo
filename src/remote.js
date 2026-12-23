// Odkazy od pomocníků z webu TejBota: aplikace se každých pár vteřin zeptá, jestli jí někdo neposlal
// odkaz do OBS, podle nastavení se streamera zeptá a přidá ho jako zdroj Prohlížeč.
// K tomu webu hlásí, jaké scény v OBS jsou (pomocník pak vybírá, kam zdroj přidat).
const config = require("./config");
const obs = require("./obs");
const api = require("./api");
const { tr } = require("./i18n");
const { buildScenes } = require("./scenes");
const multi = require("./multistream");

const L = (cs, en) => tr(config.get().lang, cs, en);
// s připojeným OBS se ptá každých 5 s (panel v OBS čeká na start streamu), bez OBS jen každých 30 s – šetří server
const POLL_MS = 5000;
const POLL_IDLE_MS = 30_000;
const WAIT_OBS_MS = 15 * 60_000; // když OBS není připojené, odkaz počká

let running = false;
let pollTimer = null;
let sceneTimer = null;
let asker = async () => false; // okno se zeptá streamera (nastaví main.js)
let onDone = () => {};
let isPremium = () => false;
let multiProblem = () => "";
const waiting = new Map(); // id -> { cmd, since } (čeká na připojení OBS)
const handled = new Set();
// vyřízené povely si pamatujeme jen posledních 500 (jinak by seznam rostl celé dny)
const markHandled = (id) => {
  handled.add(id);
  if (handled.size > 500) handled.delete(handled.values().next().value);
};
let loop = 0; // číslo běhu dotazování (po stop/start nesmí běžet dva najednou)

const isTejbot = (u) => {
  try {
    const h = new URL(u).hostname.toLowerCase();
    return h === "tejbot.eu" || h.endsWith(".tejbot.eu");
  } catch {
    return false;
  }
};

async function report(id, status, message) {
  try {
    await api.commandDone(id, status, message);
  } catch {
    /* web nedostupný – příkaz na webu časem vyprší */
  }
}

/**
 * Nový zdroj se v OBS přidá nahoru a mohl by zakrýt alerty (pak je slyšet jen zvuk).
 * Zdroje s alerty TejBotu (odkaz …/alerts) proto vrátí úplně nahoru.
 */
async function alertsOnTop(scene) {
  const { sceneItems } = await obs.call("GetSceneItemList", { sceneName: scene });
  const top = sceneItems.length - 1;
  for (const it of sceneItems) {
    if (it.inputKind !== "browser_source") continue;
    const url = await obs.call("GetInputSettings", { inputName: it.sourceName }).then((r) => String(r.inputSettings?.url || ""), () => "");
    if (/\/overlay\/[^/]+\/alerts(\?|$)/.test(url)) await obs.call("SetSceneItemIndex", { sceneName: scene, sceneItemId: it.sceneItemId, sceneItemIndex: top });
  }
}

/** druh zdroje v OBS ("" = takový zdroj tam není) */
const kindOf = (inputName) => obs.call("GetInputSettings", { inputName }).then((r) => String(r.inputKind || "?"), () => "");

/** Přidá (nebo u stejného názvu přepíše) zdroj Prohlížeč do OBS */
async function addSource(p) {
  const settings = { url: String(p.url), width: Number(p.width) || 1920, height: Number(p.height) || 1080 };
  let name = String(p.name || "TejBot").slice(0, 80);
  // stejně pojmenovaný zdroj už může být něco jiného (kamera, obrázek) – ten nepřepisovat, přidat vedle
  let kind = await kindOf(name);
  if (kind && kind !== "browser_source") {
    name = `${name} (TejBot)`;
    kind = await kindOf(name);
  }
  if (kind) {
    await obs.call("SetInputSettings", { inputName: name, inputSettings: settings, overlay: true });
    return L(`Zdroj „${name}“ už v OBS byl, změnil se mu odkaz.`, `Source “${name}” was already in OBS, its link was updated.`);
  }
  let scene = String(p.scene || "");
  if (!scene) scene = (await obs.call("GetCurrentProgramScene")).currentProgramSceneName;
  else {
    const list = (await obs.call("GetSceneList")).scenes.map((s) => s.sceneName);
    if (!list.includes(scene)) throw new Error(L(`Scéna „${scene}“ v OBS není.`, `There's no scene “${scene}” in OBS.`));
  }
  await obs.call("CreateInput", { sceneName: scene, inputName: name, inputKind: "browser_source", inputSettings: settings, sceneItemEnabled: true });
  await alertsOnTop(scene).catch(() => {});
  return L(`Přidáno do scény „${scene}“.`, `Added to scene “${scene}”.`);
}

async function handle(cmd) {
  if (handled.has(cmd.id)) return;
  const p = cmd.payload || {};
  // panel „Začít vysílat“ v OBS (tajný odkaz streamera) – bez ptaní
  if (cmd.kind === "go_live" || cmd.kind === "stop_stream") {
    markHandled(cmd.id);
    if (!obs.state().connected) return report(cmd.id, "error", L("Tejbot Assistent není připojený k OBS.", "Tejbot Assistent isn't connected to OBS."));
    try {
      const st = await obs.call("GetStreamStatus");
      if (cmd.kind === "go_live") {
        if (!st.outputActive) {
          // multistream: OBS ať míří na Assistenta a přeposílání poslouchá (stejně jako tlačítko v aplikaci)
          const c = config.get();
          if (c.multi && c.multi.enabled) {
            await multi.sync().catch(() => {});
            await new Promise((r) => setTimeout(r, 700));
            const bad = multi.problem();
            if (bad) return report(cmd.id, "error", multiProblem(bad));
          }
          obs.markSelfStart();
          await obs.call("StartStream");
        }
        if (p.record) await obs.call("StartRecord").catch(() => {});
        onDone({ ok: true, message: L("Vysíláš! Ať se stream daří.", "You're live! Have a great stream.") });
      } else if (st.outputActive) await obs.call("StopStream");
      return report(cmd.id, "done", "");
    } catch (e) {
      return report(cmd.id, "error", `${L("OBS stream nespustilo", "OBS didn't start the stream")}: ${String((e && e.message) || e).slice(0, 200)}`);
    }
  }
  // povel z mobilního ovladače (scéna, mikrofon, nahrávání, klip) – stejné akce jako klávesové zkratky
  if (cmd.kind === "obs_action") {
    markHandled(cmd.id);
    const actions = require("./actions");
    const action = String(p.action || "");
    if (!["clip", "scene", "mic_toggle", "record_toggle", "replay_toggle"].includes(action)) return report(cmd.id, "error", L("Neznámý povel.", "Unknown command."));
    if (!actions.isFree(action) && !isPremium()) return report(cmd.id, "error", L("Ovládání OBS z mobilu je součást Premium.", "OBS control from mobile is part of Premium."));
    const r = await actions.run(action, String(p.param || ""));
    return report(cmd.id, r.ok ? "done" : "error", String(r.message || "").slice(0, 300));
  }
  // scény do OBS jedním klikem (spustil je streamer sám na webu) – bez ptaní
  if (cmd.kind === "build_scenes") {
    if (!obs.state().connected) {
      if (!waiting.has(cmd.id)) waiting.set(cmd.id, { cmd, since: Date.now() });
      return;
    }
    waiting.delete(cmd.id);
    markHandled(cmd.id);
    try {
      const msg = await buildScenes(p);
      await report(cmd.id, "done", msg.slice(0, 480));
      onDone({ ok: true, message: msg });
    } catch (e) {
      const msg = String((e && e.message) || e).slice(0, 280);
      await report(cmd.id, "error", `${L("Scény se nepostavily", "The scenes weren't built")}: ${msg}`);
      onDone({ ok: false, message: `${L("Scény se nepostavily", "The scenes weren't built")}: ${msg}` });
    }
    return;
  }
  const mode = config.get().remote.mode;
  if (cmd.kind !== "add_source" || !/^https?:\/\//i.test(String(p.url || ""))) {
    markHandled(cmd.id);
    return report(cmd.id, "error", "unknown");
  }
  if (mode === "off") {
    markHandled(cmd.id);
    return report(cmd.id, "declined", L("Streamer má přijímání odkazů do OBS vypnuté.", "The streamer has turned off receiving OBS links."));
  }
  if (!obs.state().connected) {
    if (!waiting.has(cmd.id)) {
      waiting.set(cmd.id, { cmd, since: Date.now() });
      // ať streamer ví, že odkaz dorazil (jinak by se nic neukázalo, dokud se nepřipojí OBS)
      onDone({ ok: false, message: L(`${cmd.by_name ? `${cmd.by_name} posílá` : "Přišel"} odkaz do OBS („${p.name || "TejBot"}“). Přidá se, jakmile se aplikace připojí k OBS.`, `${cmd.by_name ? `${cmd.by_name} sent` : "Got"} an OBS link (“${p.name || "TejBot"}”). It's added once the app connects to OBS.`) });
    }
    return;
  }
  waiting.delete(cmd.id);
  markHandled(cmd.id);
  const ask = mode === "ask" || !isTejbot(p.url);
  // dotaz na streamera čeká bokem (až 2 minuty) – ostatní povely (Začít vysílat, mobil) mezitím běží dál
  const finish = async () => {
    if (ask && !(await asker(cmd))) return report(cmd.id, "declined", L("Streamer odkaz nepřidal.", "The streamer didn't add the link."));
    try {
      const msg = await addSource(p);
      await report(cmd.id, "done", msg);
      onDone({ ok: true, message: `${cmd.by_name ? `${cmd.by_name}: ` : ""}${p.name} – ${msg}` });
    } catch (e) {
      const msg = String((e && e.message) || e).slice(0, 280);
      await report(cmd.id, "error", msg);
      onDone({ ok: false, message: `${L("Odkaz do OBS se nepřidal", "The OBS link wasn't added")}: ${msg}` });
    }
  };
  if (ask) void finish();
  else await finish();
}

async function poll(my) {
  if (!running || my !== loop) return;
  try {
    const r = await api.commands();
    for (const c of (r.ok && r.data && r.data.list) || []) await handle(c);
  } catch {
    /* web chvíli nejde */
  }
  // odkazy, které čekaly na OBS
  for (const [id, w] of [...waiting]) {
    if (Date.now() - w.since > WAIT_OBS_MS) {
      waiting.delete(id);
      markHandled(id);
      await report(id, "error", L("OBS nebylo připojené.", "OBS wasn't connected."));
    } else if (obs.state().connected) await handle(w.cmd);
  }
  if (running && my === loop) pollTimer = setTimeout(() => poll(my), obs.state().connected ? POLL_MS : POLL_IDLE_MS);
}

/** Pošle webu scény (s malým zpožděním, OBS jich při změně hlásí víc najednou) */
function reportScenes() {
  clearTimeout(sceneTimer);
  sceneTimer = setTimeout(async () => {
    if (!running) return;
    let st = { connected: false, scenes: [], current: "" };
    if (obs.state().connected) {
      try {
        st = { connected: true, ...(await obs.scenes()) };
      } catch {
        /* OBS se právě odpojuje */
      }
    }
    // multistream bez klíčů: jen které platformy jsou zapnuté a mají klíč
    try {
      const v = multi.view();
      st.multi = { enabled: !!v.enabled, failed: v.failed || [], platforms: Object.entries(v.targets).filter(([, t]) => t.on && t.hasKey).map(([k]) => k), missing: Object.entries(v.targets).filter(([, t]) => t.on && !t.hasKey).map(([k]) => k) };
    } catch {
      /* bez multistreamu */
    }
    try {
      await api.obsState(st);
    } catch {
      /* zkusí se při další změně */
    }
  }, 1500);
}
obs.events.on("scenes", reportScenes);
multi.events.on("saved", reportScenes);
// platforma vypadla nebo se vrátila -> ať to panel v OBS ukáže
let lastFailed = "";
multi.events.on("status", () => {
  const now = String(multi.view().failed || []);
  if (now === lastFailed) return;
  lastFailed = now;
  reportScenes();
});

module.exports = {
  reportScenes,
  start() {
    if (running) return;
    running = true;
    reportScenes();
    void poll(++loop);
  },
  stop() {
    running = false;
    loop++;
    clearTimeout(pollTimer);
    clearTimeout(sceneTimer);
  },
  setAsker: (fn) => (asker = fn),
  setOnDone: (fn) => (onDone = fn),
  setPremium: (fn) => (isPremium = fn),
  setMultiProblem: (fn) => (multiProblem = fn),
  reportScenes,
};
