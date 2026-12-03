// Zvuk pro YouTube: v OBS se zdroje zvuku rozdělí do zvukových stop.
// Stopa 1 = to, co slyší Kick a Twitch (všechno). Stopa 2 = to, co slyší YouTube (bez vybraných zdrojů, např. hudby).
// Samotné odeslání stopy 2 na YouTube dělá doplněk „Multiple RTMP outputs“ (výstup se stopou 2).
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFile, spawn } = require("child_process");
const obs = require("./obs");

const PLUGIN_PAGE = "https://github.com/sorayuki/obs-multi-rtmp/releases/latest";

function pluginPaths() {
  const pd = process.env.PROGRAMDATA || "C:\\ProgramData";
  const pf = process.env.ProgramFiles || "C:\\Program Files";
  return [
    path.join(pd, "obs-studio", "plugins", "obs-multi-rtmp"),
    path.join(pf, "obs-studio", "obs-plugins", "64bit", "obs-multi-rtmp.dll"),
    path.join(process.env.APPDATA || "", "obs-studio", "plugins", "obs-multi-rtmp"),
  ];
}
const pluginInstalled = () => process.platform === "win32" && pluginPaths().some((p) => p && fs.existsSync(p));

/** zvukové vstupy z OBS a na kterých stopách teď jsou */
async function status() {
  const st = obs.state();
  if (!st.connected) return { connected: false, inputs: [], plugin: pluginInstalled() };
  const { inputs } = await obs.lists();
  const out = [];
  for (const name of inputs) {
    try {
      const r = await obs.call("GetInputAudioTracks", { inputName: name });
      const tr = r.inputAudioTracks || {};
      out.push({ name, t1: !!tr["1"], t2: !!tr["2"] });
    } catch {
      /* starší OBS bez stop */
    }
  }
  return { connected: true, inputs: out, plugin: pluginInstalled() };
}

/** vybrané zdroje půjdou jen na stopu 1, ostatní na stopy 1 i 2 */
async function apply(exclude) {
  const ex = new Set(Array.isArray(exclude) ? exclude : []);
  const s = await status();
  if (!s.connected) return { ok: false, count: 0 };
  let count = 0;
  for (const i of s.inputs) {
    try {
      await obs.call("SetInputAudioTracks", { inputName: i.name, inputAudioTracks: { 1: true, 2: !ex.has(i.name) } });
      count++;
    } catch {
      /* zdroj se nepodařilo upravit */
    }
  }
  return { ok: true, count };
}

// ---------------------------------------------------------------- instalace doplňku (jen Windows)
// Stahuje se jen oficiální instalátor z GitHubu autora (sorayuki); každá verze má pevně daný kontrolní součet.
const REL = "https://github.com/sorayuki/obs-multi-rtmp/releases/download";
const BUILDS = {
  new: { version: "0.7.4.5", url: `${REL}/0.7.4.5/obs-multi-rtmp-0.7.4.5-windows-x64-Installer.exe`, sha256: "257188fea65d8c1d5b71ed208de561804ce7ae636af85fa48370a7d27d19ce03", size: 1518628 }, // OBS 32.2 a novější
  mid: { version: "0.7.4.4", url: `${REL}/0.7.4.4-obs32.1.2/obs-multi-rtmp-0.7.4.4-windows-x64-Installer.exe`, sha256: "4edd7273ac3f3942f1b417ed014e58f75c9d8418c2285a529de979de76cc7fb2", size: 1494847 }, // OBS 32.1.x
};
const pluginDir = () => path.join(process.env.PROGRAMDATA || "C:\\ProgramData", "obs-studio", "plugins", "obs-multi-rtmp");

const run = (cmd, args, ms = 8000) => new Promise((res) => execFile(cmd, args, { windowsHide: true, timeout: ms }, (err, out) => res(err ? "" : String(out))));
const ver = (v) => String(v || "").split(".").map((n) => parseInt(n, 10) || 0);
const cmp = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };

/** cesta k běžícímu obs64.exe ("" když neběží) */
async function obsExe() {
  const out = await run("powershell", ["-NoProfile", "-Command", "(Get-Process obs64 -ErrorAction SilentlyContinue | Select-Object -First 1).Path"]);
  return out.trim();
}
/** verze OBS: z připojení, jinak ze souboru obs64.exe */
async function obsVersion(exe) {
  if (obs.state().connected) {
    try { return (await obs.call("GetVersion")).obsVersion || ""; } catch { /* dál */ }
  }
  const f = exe || path.join(process.env.ProgramFiles || "C:\\Program Files", "obs-studio", "bin", "64bit", "obs64.exe");
  const out = await run("powershell", ["-NoProfile", "-Command", `(Get-Item -LiteralPath '${f.replace(/'/g, "''")}').VersionInfo.ProductVersion`]);
  return out.trim();
}
const pickBuild = (v) => (!v || cmp(v, "32.2.0") >= 0 ? BUILDS.new : cmp(v, "32.1.0") >= 0 ? BUILDS.mid : null);

/** co se dá zjistit před instalací (okno podle toho ukáže tlačítko a upozornění) */
async function installInfo() {
  if (process.platform !== "win32") return { supported: false };
  const exe = await obsExe();
  const v = await obsVersion(exe);
  const b = pickBuild(v);
  return { supported: true, obsRunning: !!exe, obsVersion: v, build: b ? b.version : "", tooOld: !b, streaming: !!obs.state().streaming };
}

async function download(b, file, onPct) {
  const r = await fetch(b.url, { redirect: "follow" });
  if (!r.ok || !r.body) throw new Error("download");
  const hash = crypto.createHash("sha256");
  const out = fs.createWriteStream(file);
  let got = 0;
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    hash.update(value);
    got += value.length;
    if (got > b.size * 2) throw new Error("download");
    if (!out.write(value)) await new Promise((ok) => out.once("drain", ok));
    onPct(Math.min(100, Math.round((got / b.size) * 100)));
  }
  await new Promise((ok) => out.end(ok));
  if (hash.digest("hex") !== b.sha256) throw new Error("checksum");
}

/** ukončí OBS (slušně, bez násilí); vrátí true, když se zavřel */
async function closeObs() {
  await run("taskkill", ["/IM", "obs64.exe"]);
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    if (!(await obsExe())) return true;
  }
  return false;
}

/** stáhne, ověří a nainstaluje doplněk; emit({phase, pct}) hlásí průběh. Vrací { ok, error? } */
async function install(emit, { closeObsFirst = false, restartObs = true } = {}) {
  if (process.platform !== "win32") return { ok: false, error: "platform" };
  const info = await installInfo();
  if (info.streaming) return { ok: false, error: "streaming" }; // za vysílání se OBS nezavírá
  if (info.tooOld) return { ok: false, error: "old_obs" };
  const b = pickBuild(info.obsVersion);
  const exe = await obsExe();
  if (exe && !closeObsFirst) return { ok: false, error: "obs_running" };
  const file = path.join(os.tmpdir(), `tejbot-multirtmp-${b.version}.exe`);
  try {
    emit({ phase: "download", pct: 0 });
    await download(b, file, (pct) => emit({ phase: "download", pct }));
    emit({ phase: "verify", pct: 100 });
    if (exe) {
      emit({ phase: "close", pct: 0 });
      if (!(await closeObs())) return { ok: false, error: "close" };
    }
    emit({ phase: "install", pct: 0 });
    await new Promise((res, rej) => {
      const c = spawn(file, ["/S"], { windowsHide: true });
      c.on("error", rej);
      c.on("exit", (code) => (code === 0 ? res() : rej(new Error("installer"))));
    });
    if (!pluginInstalled()) return { ok: false, error: "installer" };
    if (exe && restartObs) {
      emit({ phase: "restart", pct: 0 });
      spawn(exe, [], { cwd: path.dirname(exe), detached: true, stdio: "ignore" }).unref();
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e && e.message === "checksum" ? "checksum" : e && e.message === "download" ? "download" : "installer" };
  } finally {
    fs.rm(file, { force: true }, () => {});
  }
}

/** odinstaluje doplněk (OBS musí být zavřený) */
async function uninstall() {
  if (process.platform !== "win32") return { ok: false, error: "platform" };
  if (await obsExe()) return { ok: false, error: "obs_running" };
  try {
    const un = fs.existsSync(pluginDir()) ? fs.readdirSync(pluginDir()).find((f) => /^uninstall.*\.exe$/i.test(f)) : "";
    if (un) await new Promise((res) => { const c = spawn(path.join(pluginDir(), un), ["/S"], { windowsHide: true }); c.on("error", res); c.on("exit", res); });
    fs.rmSync(pluginDir(), { recursive: true, force: true });
    return { ok: !pluginInstalled() };
  } catch {
    return { ok: false, error: "installer" };
  }
}

module.exports = { status, apply, pluginInstalled, PLUGIN_PAGE, installInfo, install, uninstall };
