// Tejbot Assistent - hlavní část aplikace (ikona u hodin, okno, klávesové zkratky)
const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, globalShortcut, shell, nativeImage, protocol, net, session, powerMonitor, Notification } = require("electron");
const { pathToFileURL } = require("url");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawn } = require("child_process");
const { randomUUID } = require("crypto");
const config = require("./config");
const api = require("./api");
const obs = require("./obs");
const mic = require("./mic");
const media = require("./media");
const actions = require("./actions");
const remote = require("./remote");
const pngtuber = require("./pngtuber");
const obsSetup = require("./obs-setup");
const multi = require("./multistream");
const ytaudio = require("./ytaudio");

let win = null;
let tray = null;
let quitting = false;
let premium = { active: false, until: null, lifetime: false };
let tester = false;
let webState = "unknown"; // ok | offline | unpaired
let lastClips = [];
let hotkeyErrors = [];

const { tr } = require("./i18n");
const L = (cs, en) => tr(config.get().lang, cs, en);
const send = (name, data) => win && !win.isDestroyed() && win.webContents.send(`tb:${name}`, data);
// stav do okna posíláme nejvýš jednou za 120 ms a jen když se opravdu změnil (jinak okno zbytečně překresluje)
let stateTimer = null;
let lastStateJson = "";
function pushState() {
  if (stateTimer) return;
  stateTimer = setTimeout(() => {
    stateTimer = null;
    const st = fullState();
    const json = JSON.stringify(st);
    if (json === lastStateJson) return;
    lastStateJson = json;
    send("state", st);
  }, 120);
}
const enabled = () => webState === "ok";
// Aplikace je zdarma (Začít vysílat, klipy). Premium: ostatní akce, hlas, Co poslouchám, presety, odkazy od pomocníků.
const isPrem = () => enabled() && !!premium.active;
const PREMIUM_MSG = () => L("Tohle je součást Premium. Pořídit ho jde na webu TejBota.", "This is part of Premium. You can get it on the TejBot website.");

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => showWindow());
app.setAppUserModelId("eu.tejbot.assistent");

function showWindow() {
  if (!win || win.isDestroyed()) return createWindow();
  win.show();
  win.focus();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 880,
    minHeight: 560,
    backgroundColor: "#000000",
    title: "Tejbot Assistent",
    // vlastní horní lišta (tmavá, splývá s aplikací); tlačítka minimalizovat/zavřít kreslí systém
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#00000000", symbolColor: "#c9cbd3", height: 44 },
    icon: path.join(__dirname, "..", "assets", "icon.png"),
    autoHideMenuBar: true,
    show: !process.argv.includes("--hidden"),
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, "ui", "index.html"));
  // zavřít křížkem = schovat k hodinám (aplikace běží dál, ať fungují zkratky)
  win.on("close", (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
}

function buildTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, "..", "assets", "tray.png"));
  if (!tray) {
    tray = new Tray(img);
    tray.setToolTip("Tejbot Assistent");
    tray.on("click", showWindow);
  }
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: L("Otevřít Tejbot Assistent", "Open Tejbot Assistent"), click: showWindow },
      { label: L("Uložit klip", "Save a clip"), enabled: enabled(), click: () => runAction("clip", "") },
      { label: L("Otevřít složku s klipy", "Open the clips folder"), click: () => actions.run("open_clips") },
      ...(update.status === "ready" ? [{ label: L(`Nainstalovat verzi ${update.version} a restartovat`, `Install version ${update.version} and restart`), click: installNow }] : []),
      { type: "separator" },
      { label: L("Ukončit", "Quit"), click: () => ((quitting = true), app.quit()) },
    ])
  );
}

async function runAction(action, param) {
  if (!enabled() && action !== "open_clips") {
    const r = { ok: false, message: L("Aplikace potřebuje spárovaný kanál a připojení k internetu.", "The app needs a paired channel and an internet connection.") };
    send("toast", r);
    return r;
  }
  if (!isPrem() && !actions.isFree(action)) {
    const r = { ok: false, message: PREMIUM_MSG() };
    send("toast", r);
    if (!win || !win.isVisible()) actions.notify("Tejbot Assistent", r.message);
    return r;
  }
  // okno „Začít vysílat“ (název a kategorie) – otevře se v aplikaci
  if (action === "golive") {
    showWindow();
    send("golive", true);
    return { ok: true, message: "" };
  }
  const r = await actions.run(action, param);
  if (r.message) send("toast", r);
  if (!r.ok && (!win || !win.isVisible())) actions.notify("Tejbot Assistent", r.message);
  return r;
}

function registerHotkeys() {
  globalShortcut.unregisterAll();
  hotkeyErrors = [];
  if (!enabled()) return;
  for (const c of config.get().commands) {
    if (!c.hotkey || (!isPrem() && !actions.isFree(c.action))) continue; // Premium akce bez Premium nemají zkratku
    let ok = false;
    try {
      ok = globalShortcut.register(c.hotkey, () => runAction(c.action, c.param));
    } catch {
      ok = false;
    }
    if (!ok) hotkeyErrors.push(c.id); // zkratku už používá jiný program
  }
}

/** Zeptá se webu, ke kterému kanálu aplikace patří a jestli má Premium */
let retryMe = null;
async function refreshMe() {
  const cfg = config.get();
  const before = `${webState}|${!!premium.active}|${tester}`;
  if (!cfg.token) webState = "unpaired";
  else {
    try {
      const r = await api.me();
      if (r.status === 401) {
        cfg.token = "";
        cfg.channel = null;
        config.save();
        webState = "unpaired";
      } else if (r.ok) {
        cfg.channel = r.data.channel;
        config.save();
        premium = r.data.premium;
        tester = r.data.tester === true;
        multi.setAllow({ youtube: r.data.youtube !== false });
        webState = "ok";
      } else if (webState === "unknown") webState = "offline";
    } catch {
      if (webState !== "ok") webState = "offline"; // krátký výpadek internetu nic nevypíná
    }
  }
  // testeři (a Owner v seznamu Testeři) dostávají i testovací verze; ostatním se nabízí jen běžné vydání
  if (updater && updater.allowPrerelease !== tester) {
    updater.allowPrerelease = tester;
    if (update.status !== "ready" && update.status !== "downloading") updater.checkForUpdates().catch(() => {});
  }
  if (before !== `${webState}|${!!premium.active}|${tester}`) applyState();
  // web zatím neodpověděl (třeba start počítače dřív, než naběhne internet) -> zkusit za chvíli, ne až za 10 minut
  clearTimeout(retryMe);
  if (webState === "offline") retryMe = setTimeout(refreshMe, 15_000);
  pushState();
}

function applyState() {
  registerHotkeys();
  void pngtuber.sync(isPrem());
  buildTray();
  if (enabled()) {
    obs.start();
    remote.start();
    media.start(); // Co poslouchám je zdarma
  } else {
    obs.stop();
    media.stop();
    remote.stop();
  }
  restartVoice();
}

function fullState() {
  const cfg = config.get();
  return {
    version: app.getVersion(),
    platform: process.platform,
    site: api.SITE,
    web: webState,
    premium,
    tester,
    config: { ...cfg, token: undefined, obs: { ...cfg.obs, password: cfg.obs.password ? "••••••" : "" }, multi: undefined },
    // multistream bez klíčů ke streamu
    multi: multi.view(),
    // překlady pro okno (čeština a angličtina jsou přímo v kódu)
    i18n: require("./i18n").dict(cfg.lang),
    hasObsPassword: !!cfg.obs.password,
    obs: obs.state(),
    track: media.current(),
    musicAvailable: media.available(),
    actions: actions.ACTIONS,
    clips: lastClips,
    hotkeyErrors,
    update,
    voice: { ...voice, langs: voiceLangs(), lang: voiceLang() },
  };
}

// ------------------------------------------------------------ hudba -> web
let lastSent = 0;
async function sendTrack(changed) {
  if (!config.get().music.enabled) return;
  try {
    await api.nowPlaying(media.current(), changed);
    lastSent = Date.now();
  } catch {
    /* zkusí to při další změně */
  }
}
media.events.on("track", () => {
  pushState();
  void sendTrack(true);
});
// jednou za minutu dá webu vědět, že aplikace pořád běží (jinak widget skladbu schová)
setInterval(() => media.current() && Date.now() - lastSent > 55000 && void sendTrack(false), 15000);

let wasConnected = false;
obs.events.on("state", (st) => {
  pushState();
  if (st.connected && !wasConnected) send("toast", { ok: true, message: L("OBS připojeno.", "OBS connected.") });
  if (st.connected !== wasConnected) void pngtuber.sync(isPrem());
  wasConnected = st.connected;
});
// pojistka: stream pustil streamer tlačítkem přímo v OBS -> hned otevřít okno s názvem a kategorií
obs.events.on("streamStarted", ({ self }) => {
  if (self || !enabled() || config.get().golive.guard === false) return;
  showWindow();
  send("golive", { live: true });
  actions.notify("Tejbot Assistent", L("Stream běží. Zkontroluj název a kategorii v okně aplikace.", "You're live. Check the title and category in the app window."));
});
actions.setOnClip((c) => {
  scanClips();
  send("toast", { ok: true, message: `${L("Klip uložen", "Clip saved")}: ${path.basename(c.file)}` });
});

// ------------------------------------------------------------ odkazy od pomocníků z webu
// Okno se ukáže bez převzetí klávesnice (streamer může být zrovna ve hře) a zeptá se.
const asks = new Map();
const askData = new Map(); // pro okno, které se teprve otevírá
remote.setAsker(
  (cmd) =>
    new Promise((resolve) => {
      asks.set(cmd.id, resolve);
      if (!win || win.isDestroyed()) createWindow();
      else if (!win.isVisible()) win.showInactive();
      win.flashFrame(true);
      const data = { id: cmd.id, by: cmd.by_name || "", payload: cmd.payload || {} };
      askData.set(cmd.id, data);
      send("remoteAsk", data);
      actions.notify("Tejbot Assistent", L(`${cmd.by_name || "Pomocník"} chce přidat do OBS: ${(cmd.payload || {}).name || ""}`, `${cmd.by_name || "An editor"} wants to add to OBS: ${(cmd.payload || {}).name || ""}`));
      // bez odpovědi do 2 minut = nepřidat
      setTimeout(() => {
        if (!asks.has(cmd.id)) return;
        asks.delete(cmd.id);
        askData.delete(cmd.id);
        send("remoteAskClose", cmd.id);
        resolve(false);
      }, 120000);
    })
);
remote.setPremium(() => isPrem());
remote.setOnDone((r) => {
  send("toast", r);
  if (!win || !win.isVisible()) actions.notify("Tejbot Assistent", r.message);
});

// ------------------------------------------------------------ klipy ve složce
// Seznam klipů se čte přímo ze složky, takže smazaný soubor zmizí i z aplikace.
const VIDEO = /\.(mp4|mkv|mov|m4v|webm|flv|ts)$/i;
let watcher = null;
let watched = "";
let scanTimer = null;
function scanClips() {
  const dir = config.get().clipsDir;
  let list = [];
  try {
    list = fs
      .readdirSync(dir)
      .filter((f) => VIDEO.test(f))
      .map((f) => {
        const st = fs.statSync(path.join(dir, f));
        return { file: path.join(dir, f), name: f, size: st.size, at: st.mtimeMs };
      })
      .sort((a, b) => b.at - a.at)
      .slice(0, 24);
  } catch {
    /* složka ještě neexistuje */
  }
  const changed = JSON.stringify(list) !== JSON.stringify(lastClips);
  lastClips = list;
  if (changed) pushState();
  watchClips();
}
function watchClips() {
  const dir = config.get().clipsDir;
  if (watcher && watched === dir) return;
  try {
    if (watcher) watcher.close();
  } catch {
    /* nic */
  }
  watcher = null;
  watched = dir;
  try {
    watcher = fs.watch(dir, () => {
      clearTimeout(scanTimer);
      scanTimer = setTimeout(scanClips, 400);
    });
    watcher.on("error", () => {
      watcher = null;
      watched = "";
    });
  } catch {
    watched = ""; // složka neexistuje, zkusí se to při dalším čtení
  }
}
// pojistka, kdyby systém změnu ve složce neohlásil
setInterval(() => win && !win.isDestroyed() && win.isVisible() && scanClips(), 15000);

// videa z klipové složky pro náhled v okně (adresa tbclip://clip/<název>, nic jiného nepustí)
protocol.registerSchemesAsPrivileged([
  { scheme: "tbclip", privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } },
  { scheme: "tbmodel", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);
function registerClipProtocol() {
  protocol.handle("tbclip", (req) => {
    const name = path.basename(decodeURIComponent(new URL(req.url).pathname));
    if (!VIDEO.test(name)) return new Response("", { status: 404 });
    return net.fetch(pathToFileURL(path.join(config.get().clipsDir, name)).toString(), { headers: req.headers });
  });
  // hlasové modely přibalené k aplikaci (tbmodel://model/cs.tar.gz)
  protocol.handle("tbmodel", async (req) => {
    const name = path.basename(new URL(req.url).pathname);
    if (!/^[a-z]{2}\.tar\.gz$/.test(name)) return new Response("", { status: 404 });
    try {
      const data = await fs.promises.readFile(path.join(modelsDir(), name));
      return new Response(data, { headers: { "Content-Type": "application/gzip", "Access-Control-Allow-Origin": "*" } });
    } catch {
      return new Response("", { status: 404 });
    }
  });
}

// ------------------------------------------------------------ hlasové povely
// Poslouchá neviditelné okno (ui/voice.html). Tady se jen zapíná, vypíná a spouští akce.
let voiceWin = null;
let voice = { status: "off", error: "", heard: "", heardHit: false, heardAt: 0, devices: [], unknown: [], allUnknown: [], wakes: [], test: false, log: [], calib: "" }; // off | loading | listening | nophrases | error
const modelsDir = () => (app.isPackaged ? path.join(process.resourcesPath, "models") : path.join(__dirname, "..", "models"));
function voiceLangs() {
  try {
    return fs.readdirSync(modelsDir()).filter((f) => /^[a-z]{2}\.tar\.gz$/.test(f)).map((f) => f.slice(0, 2));
  } catch {
    return [];
  }
}
function voiceLang() {
  const cfg = config.get();
  const have = voiceLangs();
  const want = cfg.voice.lang || cfg.lang;
  return have.includes(want) ? want : have[0] || "";
}
const setVoice = (patch) => {
  voice = { ...voice, ...patch };
  pushState();
};
function stopVoice() {
  if (voiceWin && !voiceWin.isDestroyed()) voiceWin.destroy();
  voiceWin = null;
}
function restartVoice() {
  stopVoice();
  const cfg = config.get();
  if (!isPrem() || !cfg.voice.enabled) return setVoice({ status: "off", error: "", unknown: [], allUnknown: [], wakes: [], calib: "" });
  if (!voiceLang()) return setVoice({ status: "error", error: "model: missing", unknown: [], allUnknown: [], wakes: [] });
  setVoice({ status: "loading", error: "", unknown: [], allUnknown: [], wakes: [], calib: "" });
  voiceWin = new BrowserWindow({
    show: false,
    width: 300,
    height: 200,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  const w = voiceWin;
  // model hlásí slova, která nezná -> ukážeme je u příkazů
  w.webContents.on("console-message", (_e, _level, message) => {
    const m = /missing in vocabulary:?\s*'?([^'\s]+)'?/i.exec(String(message));
    if (!m || voice.allUnknown.includes(m[1])) return;
    voice.allUnknown = [...voice.allUnknown, m[1]];
    // varování ukážeme jen u slov z příkazů a z vlastního oslovení (vestavěné podoby "Tejbot" se zkouší potichu)
    const c = config.get();
    const mine = [...c.commands.map((x) => x.phrase), isDefaultWake(c.voice.wakeWord) ? "" : c.voice.wakeWord].join(" ").toLowerCase().split(/\s+/);
    if (mine.includes(m[1].toLowerCase())) setVoice({ unknown: [...voice.unknown, m[1]] });
  });
  w.webContents.on("render-process-gone", () => voiceWin === w && setVoice({ status: "error", error: "crash" }));
  w.loadFile(path.join(__dirname, "ui", "voice.html"));
}
const fromVoice = (name, fn) => ipcMain.handle(`tb:${name}`, (e, ...args) => (voiceWin && !voiceWin.isDestroyed() && e.sender === voiceWin.webContents ? fn(...args) : null));
// "Tejbot" hlasové modely neznají, proto zkoušíme podoby, které znějí stejně (model vybere tu nejbližší).
const WAKES = {
  cs: ["tejbot", "tej bot", "tejbote", "tajbot", "tý bot", "ty bot", "ten bot", "tedy bot", "tý bod", "ty bod", "ten bod", "tedy bod"],
  en: ["tejbot", "tay bot", "they bot", "day bot", "take bot", "tape bot", "hey bot"],
};
const isDefaultWake = (w) => !String(w || "").trim() || /^tej\s?bot$/i.test(String(w).trim());
function wakeList() {
  const v = config.get().voice;
  if (v.wake === false) return [];
  return isDefaultWake(v.wakeWord) ? WAKES[voiceLang()] || ["tejbot"] : [String(v.wakeWord).toLowerCase()];
}
fromVoice("voiceConfig", () => {
  const cfg = config.get();
  return { lang: voiceLang(), deviceId: cfg.voice.deviceId, phrases: cfg.commands.map((c) => c.phrase).filter(Boolean), wakes: wakeList(), gain: Number(cfg.voice.gain) || 1, minConf: (Number(cfg.voice.strict) || 75) / 100 };
});
fromVoice("voiceUnknown", () => voice.allUnknown);
fromVoice("voiceWakes", (list) => setVoice({ wakes: (Array.isArray(list) ? list : []).map(String).slice(0, 20) }));
fromVoice("voiceLevel", (n) => void send("level", Number(n) || 0));
fromVoice("voiceCalibrated", (r) => {
  if (r && r.ok) {
    config.get().voice.gain = Math.min(8, Math.max(0.3, Number(r.gain) || 1));
    config.save();
  }
  setVoice({ calib: r && r.ok ? "ok" : "silent" });
});
fromVoice("voiceStatus", (st) => setVoice({ status: String(st.status), error: String(st.error || "").slice(0, 200) }));
fromVoice("voiceDevices", (list) => setVoice({ devices: (Array.isArray(list) ? list : []).slice(0, 20).map((d) => ({ id: String(d.id), name: String(d.name).slice(0, 80) })) }));
fromVoice("voiceHeard", ({ text, hit, conf, wake, reason }) => {
  const item = { text: String(text || "").slice(0, 100), wake: !!wake, hit: !!hit, conf: Number(conf) || 0, reason: String(reason || ""), at: Date.now() };
  setVoice({ heard: item.text, heardHit: item.hit, heardConf: item.conf, heardAt: item.at, log: [item, ...voice.log].slice(0, 6) });
  if (!hit || voice.test) return; // při zkoušce se nic nespouští
  const norm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  const c = config.get().commands.find((x) => norm(x.phrase) === text);
  if (c) void runAction(c.action, c.param).then((r) => (!win || !win.isVisible()) && r.ok && r.message && actions.notify("Tejbot Assistent", r.message));
});

// ------------------------------------------------------------ spouštění po startu počítače
// Windows: přes systém. Linux (AppImage): soubor v ~/.config/autostart (Electron to na Linuxu sám neumí).
function setAutostart(on) {
  if (process.platform !== "linux") return app.setLoginItemSettings({ openAtLogin: on, args: ["--hidden"] });
  const file = path.join(os.homedir(), ".config", "autostart", "tejbot-assistent.desktop");
  try {
    if (!on) return fs.rmSync(file, { force: true });
    const exe = process.env.APPIMAGE || process.execPath;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, ["[Desktop Entry]", "Type=Application", "Name=Tejbot Assistent", `Exec="${exe}" --hidden`, "X-GNOME-Autostart-enabled=true", ""].join("\n"));
  } catch {
    /* složku nejde zapsat */
  }
}

// ------------------------------------------------------------ příkazy z okna
const handle = (name, fn) => ipcMain.handle(`tb:${name}`, (_e, ...args) => fn(...args));

handle("state", () => fullState());
handle("voiceTest", (on) => {
  setVoice({ test: !!on, log: [] });
  return fullState();
});
handle("voiceCalibrate", () => {
  if (!voiceWin || voiceWin.isDestroyed() || voice.status !== "listening") return fullState();
  voiceWin.webContents.send("tb:calibrate");
  setVoice({ calib: "run" });
  return fullState();
});
handle("pair", async (code) => {
  try {
    const r = await api.pair(String(code || ""));
    if (!r.ok) return { ok: false, error: r.data.error || "server" };
    const cfg = config.get();
    cfg.token = r.data.token;
    cfg.channel = r.data.channel;
    config.save();
    webState = "unknown";
    await refreshMe();
    return { ok: true };
  } catch {
    return { ok: false, error: "offline" };
  }
});
handle("unpair", async () => {
  try {
    await api.unpair();
  } catch {
    /* web nedostupný: odpojíme se aspoň tady */
  }
  const cfg = config.get();
  cfg.token = "";
  cfg.channel = null;
  config.save();
  await refreshMe();
  return true;
});
handle("refresh", () => refreshMe());
handle("pickClipsDir", async () => {
  const r = await dialog.showOpenDialog(win, { title: L("Kam ukládat klipy", "Where to save clips"), defaultPath: config.get().clipsDir, properties: ["openDirectory", "createDirectory"] });
  if (r.canceled || !r.filePaths[0]) return null;
  config.get().clipsDir = r.filePaths[0];
  config.save();
  scanClips();
  return r.filePaths[0];
});
handle("finishSetup", () => {
  config.get().setupDone = true;
  config.save();
  return fullState();
});
handle("saveSettings", (patch) => {
  const cfg = config.get();
  if (require("./i18n").LANGS.includes(patch.lang)) cfg.lang = patch.lang;
  if (typeof patch.autostart === "boolean") {
    cfg.autostart = patch.autostart;
    if (app.isPackaged) setAutostart(cfg.autostart);
  }
  if (patch.music) {
    cfg.music = { enabled: patch.music.enabled !== false, sources: { ...cfg.music.sources, ...(patch.music.sources || {}) } };
    media.start();
    if (!cfg.music.enabled) void api.nowPlaying(null, true).catch(() => {});
  }
  if (patch.voice) {
    const v = patch.voice;
    if (typeof v.enabled === "boolean") cfg.voice.enabled = v.enabled;
    if (typeof v.lang === "string") cfg.voice.lang = v.lang.slice(0, 2);
    if (typeof v.deviceId === "string") cfg.voice.deviceId = v.deviceId.slice(0, 200);
    if (typeof v.wake === "boolean") cfg.voice.wake = v.wake;
    if (typeof v.wakeWord === "string") cfg.voice.wakeWord = v.wakeWord.toLowerCase().replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/).slice(0, 2).join(" ").slice(0, 30);
    if ([60, 75, 90].includes(v.strict)) cfg.voice.strict = v.strict;
    config.save();
    restartVoice();
  }
  if (patch.remote && ["ask", "tejbot", "off"].includes(patch.remote.mode)) cfg.remote.mode = patch.remote.mode;
  if (patch.png && typeof patch.png.enabled === "boolean") {
    cfg.png.enabled = patch.png.enabled;
    config.save();
    void pngtuber.sync(isPrem());
  }
  if (patch.golive && typeof patch.golive.guard === "boolean") cfg.golive.guard = patch.golive.guard;
  if (patch.obs) {
    const o = patch.obs;
    const reconnect = (typeof o.url === "string" && o.url !== cfg.obs.url) || typeof o.password === "string";
    if (typeof o.url === "string") cfg.obs.url = o.url.trim() || "ws://127.0.0.1:4455";
    if (typeof o.password === "string") cfg.obs.password = o.password;
    if (typeof o.mic === "string") cfg.obs.mic = o.mic;
    if (typeof o.autoReplay === "boolean") cfg.obs.autoReplay = o.autoReplay;
  }
  config.save();
  buildTray();
  return fullState();
});
handle("saveCommands", (list) => {
  const known = new Set(actions.ACTIONS.map((a) => a.key));
  const s = (v, n) => String(v || "").slice(0, n);
  config.get().commands = (Array.isArray(list) ? list : [])
    .slice(0, 40)
    .filter((c) => c && known.has(c.action))
    .map((c) => ({ id: s(c.id, 40) || randomUUID(), name: s(c.name, 60), phrase: s(c.phrase, 80).toLowerCase().trim().split(/\s+/).filter(Boolean).slice(0, 3).join(" "), hotkey: s(c.hotkey, 40), action: c.action, param: s(c.param, 120) }));
  config.save();
  registerHotkeys();
  restartVoice();
  return fullState();
});
handle("run", (action, param) => runAction(action, param));
handle("pendingAsks", () => [...askData.values()]);
handle("remoteAnswer", (id, yes) => {
  const r = asks.get(id);
  if (!r) return;
  asks.delete(id);
  askData.delete(id);
  if (win && !win.isDestroyed()) win.flashFrame(false);
  r(!!yes);
});
// okno „Začít vysílat“
handle("streamInfo", async () => {
  try {
    const r = await api.stream({ action: "get" });
    return r.ok && r.data ? r.data : { ok: false };
  } catch {
    return { ok: false };
  }
});
handle("streamSearch", async (q, platform) => {
  try {
    const r = await api.stream({ action: "search", q: String(q || "").slice(0, 60), ...(platform === "kick" || platform === "twitch" ? { platform } : {}) });
    return (r.ok && r.data && r.data.list) || [];
  } catch {
    return [];
  }
});
// pevný konec názvu (stejný jako v panelu v OBS, ukládá se na webu)
handle("streamSuffix", async (text, on) => {
  try {
    const r = await api.stream({ action: "suffix", suffix: String(text || "").slice(0, 80), on: on !== false });
    return !!(r.ok && r.data && r.data.ok);
  } catch {
    return false;
  }
});
handle("streamMatch", async (name) => {
  try {
    const r = await api.stream({ action: "match", name: String(name || "").slice(0, 80) });
    return (r.ok && r.data && Array.isArray(r.data.platforms) && r.data.platforms) || [];
  } catch {
    return [];
  }
});
// výsledek uložení po platformách jako věta (stejně jako v panelu v OBS)
function resultsNote(list) {
  if (!Array.isArray(list) || !list.length) return "";
  const N = (p) => (p === "twitch" ? "Twitch" : p === "kick" ? "Kick" : p === "youtube" ? "YouTube" : p);
  const good = list.filter((x) => x.ok && x.category).map((x) => N(x.platform));
  const part = list.filter((x) => x.ok && !x.category).map((x) => N(x.platform));
  const bad = list.filter((x) => !x.ok).map((x) => N(x.platform));
  return [
    good.length ? L(` Uloženo: ${good.join(", ")}.`, ` Saved: ${good.join(", ")}.`) : "",
    part.length ? L(` ${part.join(", ")}: změnil se jen název, kategorii tam bot nenašel.`, ` ${part.join(", ")}: only the title changed, the category wasn't found.`) : "",
    bad.length ? L(` ${bad.join(", ")} se nepodařilo změnit (chybí oprávnění?).`, ` Couldn't change ${bad.join(", ")} (missing permission?).`) : "",
  ].join("");
}
/** proč multistream nejde spustit (bez toho by OBS vysílalo do prázdna, nebo jen na původní platformu) */
function multiProblem(why) {
  if (why === "full") return L("Server pro multistream je teď plný. V záložce Vysílání zvol „Vysílat teď z PC“, nebo to zkus za chvíli.", "The multistream server is full right now. Pick “Stream from PC now” in the Streaming tab, or try again in a moment.");
  if (why === "bitrate") return L("Server pro multistream nebere tak vysoký datový tok. Sniž ho v OBS, nebo zvol „Vysílat teď z PC“.", "The multistream server doesn't accept such a high bitrate. Lower it in OBS, or pick “Stream from PC now”.");
  if (why === "offline") return L("Server pro multistream teď neodpovídá. V záložce Vysílání zvol „Vysílat teď z PC“, nebo to zkus za chvíli.", "The multistream server isn't responding. Pick “Stream from PC now” in the Streaming tab, or try again in a moment.");
  return L("Multistream se nepodařilo připravit. Zkontroluj ho v záložce Vysílání.", "Couldn't prepare multistream. Check it in the Streaming tab.");
}
remote.setMultiProblem(multiProblem);
handle("goLive", async (o) => {
  const opt = o && typeof o === "object" ? o : {};
  if (!obs.state().connected && !(o && o.noStart)) return { ok: false, message: L("OBS není připojené. Je spuštěné a má zapnutý WebSocket server?", "OBS isn't connected. Is it running with the WebSocket server enabled?") };
  const cfg = config.get();
  const title = String(opt.title || "").trim().slice(0, 140);
  const cat = opt.category && opt.category.id ? { id: String(opt.category.id).slice(0, 40), name: String(opt.category.name || "").slice(0, 80), thumbnail: typeof opt.category.thumbnail === "string" ? opt.category.thumbnail.slice(0, 400) : null } : null;
  let warn = "";
  let note = "";
  if (opt.changed && (title || cat || (opt.per && Object.keys(opt.per).length))) {
    try {
      // vlastní název a kategorie pro platformy (Kick/Twitch), které si streamer vybral v okně
      const per = {};
      for (const [p, v] of Object.entries(opt.per && typeof opt.per === "object" ? opt.per : {})) {
        if ((p !== "kick" && p !== "twitch") || !v) continue;
        const x = {};
        if (typeof v.title === "string" && v.title.trim()) x.title = v.title.trim().slice(0, 140);
        if (v.category && v.category.id) {
          x.category_id = String(v.category.id).slice(0, 40);
          x.category_name = String(v.category.name || "").slice(0, 80);
        }
        if (Object.keys(x).length) per[p] = x;
      }
      const only = Array.isArray(opt.only) ? opt.only.filter((p) => p === "kick" || p === "twitch") : [];
      const r = await api.stream({ action: "set", title, category_id: cat ? cat.id : "", category_name: cat ? cat.name : "", per, ...(only.length ? { only } : {}), remember: opt.remember !== false });
      const d = (r && r.data) || {};
      if (r.ok && d.ok) note = resultsNote(d.results);
      if (!r.ok || !d.ok) {
        const st = Number(d.status) || 0;
        warn =
          st === 401 || st === 403
            ? L("Kick změnu názvu a kategorie odmítl – chybí oprávnění. Propoj kanál na webu znovu (Profil › Propojit znovu).", "Kick refused the title and category change – a permission is missing. Reconnect your channel on the website (Profile › Reconnect).")
            : d.offline
              ? L("Bot TejBota teď neodpovídá, název a kategorie zůstaly původní.", "The TejBot bot isn't responding right now, the title and category stayed the same.")
              : L("Název a kategorii se nepodařilo změnit, stream běží s původními. Změníš je na webu nebo příkazem !title a !game.", "Couldn't change the title and category, the stream runs with the old ones. Change them on the website or with !title and !game.");
      }
    } catch {
      warn = L("Web TejBota neodpověděl, název a kategorie zůstaly původní.", "The TejBot site didn't respond, the title and category stayed the same.");
    }
  }
  cfg.golive.record = !!opt.record;
  // poslední názvy (společný i vlastní pro platformy), ať se dají vybrat jedním klikem
  {
    const names = [title, ...Object.values(opt.per && typeof opt.per === "object" ? opt.per : {}).map((v) => (v && typeof v.title === "string" ? v.title.trim() : ""))].filter(Boolean);
    if (names.length) cfg.golive.recentTitles = [...new Set([...names.map((x) => x.slice(0, 140)), ...(cfg.golive.recentTitles || [])])].slice(0, 6);
  }
  if (cat) cfg.golive.recent = [cat, ...(cfg.golive.recent || []).filter((c) => c && c.id !== cat.id)].slice(0, 6);
  config.save();
  // jen uložit název a kategorii (bez startu streamu)
  if (opt.noStart) return { ok: true, warn: !!warn, message: warn || (L("Název a kategorie jsou uložené.", "The title and category are saved.") + note) };
  let already = false;
  try {
    const st = await obs.call("GetStreamStatus");
    already = !!st.outputActive;
    if (!already) {
      // multistream: OBS ať míří na Assistenta a přeposílání poslouchá
      if (cfg.multi && cfg.multi.enabled) {
        await multi.sync();
        await new Promise((r) => setTimeout(r, 700));
        const bad = multi.problem();
        if (bad) return { ok: false, message: multiProblem(bad) };
      }
      obs.markSelfStart();
      await obs.call("StartStream");
    }
  } catch (e) {
    return { ok: false, message: `${L("OBS stream nespustilo", "OBS didn't start the stream")}: ${String((e && e.message) || e).slice(0, 200)}` };
  }
  if (opt.record) await obs.call("StartRecord").catch(() => {});
  return { ok: true, warn: !!warn, message: warn || (already ? L("Název a kategorie jsou uložené.", "The title and category are saved.") + note : L("Vysíláš! Ať se stream daří.", "You're live! Have a great stream.") + note) };
});
// multistream
multi.events.on("status", () => pushState());
multi.setPremium(() => isPrem());
// živá čísla serveru jdou zvlášť (jen malá zpráva, okno se nepřekresluje celé)
multi.events.on("relay", (st) => send("relayStats", st));
handle("relayStats", () => multi.relaySnapshot());
handle("relayWatch", (on) => (multi.relayWatch(!!on), true));
handle("relayUsePc", async () => {
  await multi.usePcNow();
  return { ok: true, state: fullState() };
});
handle("relayRetry", async () => {
  await multi.retryServer();
  return { ok: true, state: fullState() };
});
handle("multiSave", async (patch) => {
  try {
    await multi.save(patch && typeof patch === "object" ? patch : {});
    multi.events.emit("saved");
    return { ok: true, state: fullState() };
  } catch (e) {
    return { ok: false, message: String((e && e.message) || e).slice(0, 200), state: fullState() };
  }
});
handle("uploadTest", async () => {
  try {
    const mbps = await multi.uploadTest();
    const kbps = obs.state().connected ? await multi.obsBitrate() : 8000;
    return { ok: true, mbps, kbps, state: fullState() };
  } catch (e) {
    return { ok: false, message: L("Test uploadu se nepovedl. Zkontroluj internet a zkus to znovu.", "The upload test failed. Check your internet and try again."), state: fullState() };
  }
});
handle("obsBitrate", async () => (obs.state().connected ? multi.obsBitrate() : 8000));
// živá čísla pro Přehled (jen dotaz do OBS v tomhle počítači)
handle("obsStats", async () => {
  if (!obs.state().connected) return null;
  const name = config.get().obs.mic;
  const ask = (req, data) => obs.call(req, data).catch(() => null);
  const [s, r, mu] = await Promise.all([ask("GetStreamStatus"), ask("GetRecordStatus"), name ? ask("GetInputMute", { inputName: name }) : null]);
  return {
    ms: (s && s.outputActive && s.outputDuration) || 0,
    bytes: (s && s.outputBytes) || 0,
    skipped: (s && s.outputSkippedFrames) || 0,
    total: (s && s.outputTotalFrames) || 0,
    recording: !!(r && r.outputActive),
    muted: mu ? !!mu.inputMuted : null,
  };
});
handle("obsLists", async () => {
  try {
    return await obs.lists();
  } catch {
    return { inputs: [], scenes: [] };
  }
});
handle("ytStatus", async () => {
  try {
    return { ...(await ytaudio.status()), exclude: config.get().ytaudio.exclude };
  } catch {
    return { connected: false, inputs: [], plugin: ytaudio.pluginInstalled(), exclude: config.get().ytaudio.exclude };
  }
});
handle("ytApply", async (exclude) => {
  const ex = (Array.isArray(exclude) ? exclude : []).filter((x) => typeof x === "string").slice(0, 100);
  config.get().ytaudio.exclude = ex;
  config.save();
  try {
    return await ytaudio.apply(ex);
  } catch {
    return { ok: false, count: 0 };
  }
});
let ytInstalling = false;
handle("ytInstallInfo", () => ytaudio.installInfo().catch(() => ({ supported: false })));
handle("ytInstall", async (closeObsFirst) => {
  if (ytInstalling) return { ok: false, error: "busy" };
  ytInstalling = true;
  try {
    const r = await ytaudio.install((st) => send("ytinstall", st), { closeObsFirst: !!closeObsFirst });
    send("ytinstall", r.ok ? { phase: "done" } : { phase: "error", error: r.error });
    return r;
  } finally {
    ytInstalling = false;
  }
});
handle("ytUninstall", () => ytaudio.uninstall());
handle("ytPluginPage", () => shell.openExternal(ytaudio.PLUGIN_PAGE));
handle("obsReconnect", () => obs.reconnect());
// tlačítko „Nastavit automaticky“: najde (a případně zapne) WebSocket v OBS a vyplní heslo
handle("obsAutoSetup", async () => {
  const r = await autoObs(true);
  return { ...r, state: fullState() };
});
// presety mikrofonu (filtry v OBS)
handle("micStatus", () => mic.status());
handle("micSave", (preset, values, disableOthers) => mic.save(preset, values, disableOthers));
handle("micApply", (preset, values, disableOthers) => (isPrem() ? mic.apply(preset, values, disableOthers) : { ok: false, message: PREMIUM_MSG() }));
handle("micBypass", (on) => mic.bypass(!!on));
handle("micMonitor", (on) => mic.monitor(!!on));
handle("micRevert", () => mic.revert());
// vlastní a veřejné presety (ukládají se na webu TejBota, max. 3 na kanál)
const PRESET_ERR = {
  limit: ["Máš už 3 vlastní presety. Některý smaž nebo přepiš.", "You already have 3 presets. Delete or overwrite one."],
  name: ["Preset potřebuje název.", "The preset needs a name."],
  values: ["Hodnoty presetu nejsou v pořádku.", "The preset values aren't valid."],
  rate: ["Moc pokusů za chvíli. Zkus to za pár minut.", "Too many attempts. Try again in a few minutes."],
  db: ["Web zatím presety neumí uložit (chybí aktualizace databáze 034).", "The website can't store presets yet (database update 034 is missing)."],
  premium: ["Presety jsou součástí Premium.", "Presets are part of Premium."],
};
const presetCall = async (fn, okCs, okEn) => {
  try {
    const r = await fn();
    if (r.ok) return { ok: true, message: L(okCs, okEn), data: r.data };
    const e = PRESET_ERR[r.data && r.data.error];
    return { ok: false, message: e ? L(e[0], e[1]) : L("Nepovedlo se, zkus to znovu.", "That didn't work, try again.") };
  } catch {
    return { ok: false, message: L("Nejde se připojit k TejBotu. Zkontroluj internet.", "Can't reach TejBot. Check your internet.") };
  }
};
const presetBody = (p) => {
  const o = p && typeof p === "object" ? p : {};
  const out = {};
  for (const k of ["name", "category", "microphone", "note"]) if (typeof o[k] === "string") out[k] = o[k].slice(0, 200);
  if ("public" in o) out.is_public = o.public === true;
  if (o.values) out.values = mic.clean(o.values);
  return out;
};
handle("presetList", (q, cat) => presetCall(() => api.presets(String(q || "").slice(0, 60), String(cat || "")), "", ""));
handle("presetCreate", (p) => presetCall(() => api.presetCreate(presetBody(p)), "Preset uložen.", "Preset saved."));
handle("presetUpdate", (id, p) => presetCall(() => api.presetUpdate(String(id), presetBody(p)), "Preset uložen.", "Preset saved."));
handle("presetDelete", (id) => presetCall(() => api.presetDelete(String(id)), "Preset smazán.", "Preset deleted."));
handle("presetUsed", (id) => presetCall(() => api.presetUsed(String(id)), "", ""));
handle("openSite", (p) => shell.openExternal(`${api.SITE}${typeof p === "string" && p.startsWith("/") ? p : "/"}`));
// klipy: jen soubory ze složky s klipy (podle názvu), ať okno nemůže sáhnout jinam
const clipPath = (name) => path.join(config.get().clipsDir, path.basename(String(name)));
handle("showClip", (name) => shell.showItemInFolder(clipPath(name)));
handle("openClip", (name) => shell.openPath(clipPath(name)));
handle("trashClip", async (name) => {
  try {
    await shell.trashItem(clipPath(name)); // do koše, ne nenávratně
  } catch {
    return { ok: false, message: L("Klip se nepodařilo smazat. Není zrovna otevřený v přehrávači?", "Couldn't delete the clip. Is it open in a player?") };
  }
  scanClips();
  return { ok: true };
});
// Odinstalace: odpojí počítač na webu, zruší spouštění po startu, smaže nastavení a odstraní aplikaci.
// Klipy (videa uživatele) se nemažou.
handle("uninstall", async () => {
  if (!app.isPackaged) return { ok: false, message: L("Odinstalace funguje jen v nainstalované aplikaci.", "Uninstall only works in the installed app.") };
  try {
    await api.unpair();
  } catch {
    /* web nedostupný: počítač půjde odpojit na webu ručně */
  }
  globalShortcut.unregisterAll();
  media.stop();
  // multistream: OBS nesmí zůstat nastavené na Assistenta, který tu po odinstalaci nebude
  await Promise.race([multi.endServer(), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
  multi.stop();
  multiRestored = true;
  quitConfirmed = true;
  await Promise.race([multi.restore(), new Promise((r) => setTimeout(r, 2000))]).catch(() => {});
  await obs.stop();
  const userData = app.getPath("userData");
  if (process.platform === "win32") {
    try {
      app.setLoginItemSettings({ openAtLogin: false });
    } catch {
      /* nebylo zapnuté */
    }
    const dir = path.dirname(process.execPath);
    const un = fs.readdirSync(dir).find((f) => /^Uninstall .*\.exe$/i.test(f));
    if (!un) return { ok: false, message: L("Nenašel jsem odinstalátor. Odinstaluj aplikaci ve Windows: Nastavení → Aplikace.", "Uninstaller not found. Remove the app in Windows: Settings → Apps.") };
    const updater = path.join(process.env.LOCALAPPDATA || "", `${app.getName()}-updater`);
    const updater2 = path.join(process.env.LOCALAPPDATA || "", "tejbot-assistent-updater");
    // malý skript: počká, až se aplikace zavře, spustí odinstalátor a uklidí zbytky (i sám sebe)
    const script = path.join(os.tmpdir(), `tejbot-uninstall-${Date.now()}.cmd`);
    fs.writeFileSync(
      script,
      ["@echo off", "ping -n 4 127.0.0.1 >nul", `start "" /wait "${path.join(dir, un)}" /S`, "ping -n 9 127.0.0.1 >nul", `rmdir /s /q "${userData}"`, `rmdir /s /q "${updater}"`, `rmdir /s /q "${updater2}"`, '(goto) 2>nul & del "%~f0"', ""].join("\r\n")
    );
    spawn("cmd.exe", ["/c", script], { detached: true, stdio: "ignore", windowsHide: true, cwd: os.tmpdir() }).unref();
  } else {
    const rm = [userData, path.join(os.homedir(), ".config", "autostart", "tejbot-assistent.desktop")];
    if (process.env.APPIMAGE) rm.push(process.env.APPIMAGE);
    spawn("sh", ["-c", `sleep 3; ${rm.map((f) => `rm -rf "${f}"`).join("; ")}`], { detached: true, stdio: "ignore" }).unref();
  }
  quitting = true;
  setTimeout(() => app.quit(), 300);
  return { ok: true };
});
// při nastavování zkratky je potřeba ostatní zkratky na chvíli vypnout, jinak by se rovnou spustily
handle("hotkeysPause", (pause) => (pause ? globalShortcut.unregisterAll() : registerHotkeys()));

// ------------------------------------------------------------ aktualizace
let updater = null;
let update = { status: "idle", version: "", percent: 0, error: "" }; // idle | checking | none | downloading | ready | error
const setUpdate = (patch) => {
  update = { ...update, ...patch };
  pushState();
};
function setupUpdater() {
  if (!app.isPackaged) return;
  try {
    updater = require("electron-updater").autoUpdater;
    updater.autoDownload = true;
    updater.allowPrerelease = tester;
    updater.autoInstallOnAppQuit = true;
    updater.on("checking-for-update", () => setUpdate({ status: "checking", error: "" }));
    updater.on("update-not-available", () => setUpdate({ status: "none" }));
    updater.on("update-available", (i) => setUpdate({ status: "downloading", version: i.version, percent: 0 }));
    updater.on("download-progress", (p) => setUpdate({ status: "downloading", percent: Math.round(p.percent || 0) }));
    updater.on("update-downloaded", (i) => {
      setUpdate({ status: "ready", version: i.version, percent: 100 });
      send("toast", { ok: true, message: L("Nová verze je stažená. Nainstaluješ ji v Nastavení.", "A new version is downloaded. Install it in Settings.") });
      notifyUpdate(i.version);
    });
    updater.on("error", (e) => setUpdate({ status: "error", error: String((e && e.message) || e).split("\n")[0].slice(0, 200) }));
    const recheck = () => update.status !== "ready" && update.status !== "downloading" && updater.checkForUpdates().catch(() => {});
    updater.checkForUpdates().catch(() => {});
    setInterval(recheck, 60 * 60 * 1000); // každou hodinu
    powerMonitor.on("resume", () => setTimeout(recheck, 15000)); // po probuzení počítače
  } catch {
    updater = null;
  }
}
let notifiedVersion = "";
function notifyUpdate(version) {
  buildTray();
  if (notifiedVersion === version || !Notification.isSupported()) return;
  notifiedVersion = version;
  const n = new Notification({
    title: L("Je tu nová verze Tejbot Assistent", "A new Tejbot Assistent version is out"),
    body: L(`Verze ${version} je připravená.`, `Version ${version} is ready.`),
    actions: [{ type: "button", text: L("Nainstalovat a restartovat", "Install and restart") }],
    closeButtonText: L("Později", "Later"),
  });
  n.on("action", () => installNow());
  n.on("click", showWindow);
  n.show();
}
function installNow() {
  if (!updater || update.status !== "ready") return;
  // instalace aplikaci zavře a s ní by spadl i stream, který přes ni jde
  if (multi.liveViaUs()) {
    showWindow();
    return void send("toast", { ok: false, message: L("Teď vysíláš přes aplikaci. Novou verzi nainstaluj až po streamu, jinak by stream spadl.", "You're streaming through the app. Install the new version after the stream, otherwise the stream would drop.") });
  }
  quitting = true;
  updater.quitAndInstall(true, true);
}
handle("checkUpdate", async () => {
  if (!updater) return setUpdate({ status: "error", error: L("Aktualizace fungují jen v nainstalované aplikaci.", "Updates only work in the installed app.") });
  if (update.status === "downloading" || update.status === "ready") return;
  setUpdate({ status: "checking", error: "" });
  try {
    await updater.checkForUpdates();
  } catch {
    /* chybu ukáže událost "error" */
  }
});
handle("installUpdate", () => installNow()); // tiše nainstaluje a aplikaci znovu spustí

// ------------------------------------------------------------ start
/**
 * Automatické připojení k OBS. Při startu jen jednou a jen když heslo ještě není vyplněné (nic nepřepíše).
 * Vrátí { ok, message } pro okno; když to nejde (OBS tu není, starší OBS), tiše přeskočí.
 */
async function autoObs(manual = false) {
  const cfg = config.get();
  if (!manual && (cfg.obs.password || cfg.obs.autoSetup)) return { ok: false, message: "" };
  const r = await obsSetup.setup().catch(() => ({ skip: "error" }));
  cfg.obs.autoSetup = true;
  if (r.skip) {
    config.save();
    return { ok: false, message: L("OBS na tomhle počítači nenašel (nebo je starší než verze 28). Heslo vyplň ručně.", "Couldn't find OBS on this computer (or it's older than version 28). Fill in the password manually.") };
  }
  cfg.obs.url = r.url;
  cfg.obs.password = r.password;
  config.save();
  obs.reconnect();
  pushState();
  const message = r.changed
    ? r.restart
      ? L("WebSocket v OBS je zapnutý a heslo vyplněné. Restartuj OBS, pak se aplikace připojí sama.", "The WebSocket in OBS is on and the password filled in. Restart OBS and the app connects by itself.")
      : L("WebSocket v OBS je zapnutý a heslo vyplněné. Až OBS spustíš, aplikace se připojí sama.", "The WebSocket in OBS is on and the password filled in. When you start OBS, the app connects by itself.")
    : L("Heslo z OBS je vyplněné, připojuji se…", "The OBS password is filled in, connecting…");
  if (!manual) {
    send("toast", { ok: true, message });
    if (r.restart) actions.notify("Tejbot Assistent", message);
  }
  return { ok: true, message };
}

app.whenReady().then(async () => {
  config.load();
  await autoObs().catch(() => {});
  // mikrofon smí jen vlastní okna aplikace (hlasové povely)
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === "media" && wc.getURL().startsWith("file:")));
  session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === "media" && !!wc && wc.getURL().startsWith("file:"));
  registerClipProtocol();
  scanClips();
  createWindow();
  buildTray();
  await refreshMe();
  setInterval(refreshMe, 10 * 60 * 1000);
  setupUpdater();
});
app.on("window-all-closed", () => {
  /* běží dál u hodin */
});
let multiRestored = false;
let quitConfirmed = false;
app.on("before-quit", (e) => {
  // vysílá se přes multistream: ukončení aplikace by stream shodilo -> nejdřív se zeptat
  if (!quitConfirmed && multi.liveViaUs()) {
    e.preventDefault();
    quitting = false;
    showWindow();
    const n = dialog.showMessageBoxSync(win, {
      type: "warning",
      buttons: [L("Neukončovat", "Don't quit"), L("Ukončit a shodit stream", "Quit and drop the stream")],
      defaultId: 0,
      cancelId: 0,
      title: "Tejbot Assistent",
      message: L("Právě vysíláš přes multistream.", "You're streaming through multistream."),
      detail: L("Když aplikaci ukončíš, stream na všech platformách skončí. Nejdřív ukonči vysílání.", "If you quit the app, the stream ends on every platform. End the stream first."),
    });
    if (n !== 1) return;
    quitConfirmed = true;
    setTimeout(() => app.quit(), 0);
    return;
  }
  quitting = true;
  stopVoice();
  media.stop();
  remote.stop();
  // multistream: bez Assistenta by OBS posílal stream do prázdna → vrátit OBS původní nastavení (max. 1,5 s)
  if (!multiRestored && config.get().multi && config.get().multi.prevService && !obs.state().streaming) {
    e.preventDefault();
    multiRestored = true;
    multi.stop();
    Promise.race([multi.restore(), new Promise((r) => setTimeout(r, 1500))]).finally(() => app.quit());
    return;
  }
  multi.stop();
});
app.on("will-quit", () => globalShortcut.unregisterAll());
