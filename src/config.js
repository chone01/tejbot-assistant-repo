// Nastavení aplikace: soubor config.json ve složce uživatele. Klíč k webu a heslo k OBS
// se ukládají zašifrované (šifruje je sám operační systém), když to systém umí.
const { app, safeStorage } = require("electron");
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");

const file = () => path.join(app.getPath("userData"), "config.json");

const { fromLocale, tr } = require("./i18n");
// první spuštění: jazyk podle systému
const sysLang = () => {
  try {
    return fromLocale(app.getLocale());
  } catch {
    return "en";
  }
};
const DEFAULTS = (lang = sysLang()) => ({
  lang,
  token: "",
  channel: null,
  clipsDir: path.join(app.getPath("videos"), "Tejbot klipy"),
  setupDone: false,
  autostart: false,
  obs: { url: "ws://127.0.0.1:4455", password: "", mic: "", autoReplay: true },
  voice: { enabled: false, lang: "", deviceId: "", wake: true, wakeWord: "tejbot", gain: 1, strict: 75 },
  mic: { preset: "broadcast", values: null, disableOthers: true, disabled: [], prevMonitor: "" },
  music: { enabled: true, sources: { spotify: true, apple: true, browser: true, other: false } },
  // odkazy od pomocníků z webu: ask = vždy se zeptat, tejbot = odkazy z TejBota přidat hned, off = nepřijímat
  remote: { mode: "ask" },
  // PNGtuber: posílat hlasitost mikrofonu z OBS do overlaye PNGtuberu
  png: { enabled: false },
  // zvuk pro YouTube: zdroje, které nemají jít na YouTube (jen na stopu 1)
  ytaudio: { exclude: [] },
  // okno „Začít vysílat“: spustit i nahrávání, naposledy použité kategorie,
  // guard = otevřít okno, když se stream pustí tlačítkem přímo v OBS
  golive: { record: false, recent: [], recentTitles: [], guard: true },
  // multistream: platformy s klíči ke streamu (klíče se ukládají zašifrované), poslední test uploadu,
  // prevService = původní nastavení streamu v OBS (vrátí se po vypnutí multistreamu)
  multi: { enabled: false, via: "pc", targets: { kick: { on: false, key: "", server: "" }, twitch: { on: false, key: "", server: "" }, youtube: { on: false, key: "", server: "" } }, upload: null, prevService: null },
  commands: [
    // hlasové povely umí čeština a angličtina (ostatní jazyky mají anglické povely)
    { id: randomUUID(), name: tr(lang, "Udělej klip", "Make a clip"), phrase: lang === "cs" ? "udělej klip" : "make a clip", hotkey: "", action: "clip", param: "" },
    { id: randomUUID(), name: tr(lang, "Vypni mikrofon", "Mute microphone"), phrase: lang === "cs" ? "vypni mikrofon" : "mute microphone", hotkey: "", action: "mic_mute", param: "" },
    { id: randomUUID(), name: tr(lang, "Zapni mikrofon", "Unmute microphone"), phrase: lang === "cs" ? "mikrofon nahlas" : "unmute microphone", hotkey: "", action: "mic_unmute", param: "" },
  ],
});

const SECRET = [["token"], ["obs", "password"], ["multi", "targets", "kick", "key"], ["multi", "targets", "twitch", "key"], ["multi", "targets", "youtube", "key"]];
const canEncrypt = () => {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
};
const enc = (v) => (v && canEncrypt() ? `enc:${safeStorage.encryptString(v).toString("base64")}` : v);
const dec = (v) => {
  if (typeof v !== "string" || !v.startsWith("enc:")) return v || "";
  try {
    return safeStorage.decryptString(Buffer.from(v.slice(4), "base64"));
  } catch {
    return "";
  }
};
const getIn = (o, p) => p.reduce((x, k) => (x ? x[k] : undefined), o);
const setIn = (o, p, v) => {
  const last = p[p.length - 1];
  const parent = p.slice(0, -1).reduce((x, k) => x[k], o);
  parent[last] = v;
};

// původní nastavení streamu v OBS (obsahuje klíč ke streamu) -> ukládá se celé zašifrované
const encJson = (v) => (v && canEncrypt() ? `enc:${safeStorage.encryptString(JSON.stringify(v)).toString("base64")}` : v);
const decJson = (v) => {
  if (typeof v !== "string") return v ?? null;
  try {
    return JSON.parse(dec(v)) ?? null;
  } catch {
    return null;
  }
};

let cfg = null;

const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};

function load() {
  const d = DEFAULTS();
  // poškozený soubor (pád počítače při ukládání) -> záložní kopie, ať se nic neztratí
  let saved = readJson(file()) ?? readJson(`${file()}.bak`) ?? {};
  if (typeof saved !== "object" || Array.isArray(saved)) saved = {};
  cfg = { ...d, ...saved, voice: { ...d.voice, ...(saved.voice || {}) }, mic: { ...d.mic, ...(saved.mic || {}) }, obs: { ...d.obs, ...(saved.obs || {}) }, remote: { ...d.remote, ...(saved.remote || {}) }, png: { ...d.png, ...(saved.png || {}) }, ytaudio: { exclude: Array.isArray((saved.ytaudio || {}).exclude) ? saved.ytaudio.exclude : [] }, golive: { ...d.golive, ...(saved.golive || {}) }, multi: { ...d.multi, ...(saved.multi || {}), targets: { kick: { ...d.multi.targets.kick, ...(((saved.multi || {}).targets || {}).kick || {}) }, twitch: { ...d.multi.targets.twitch, ...(((saved.multi || {}).targets || {}).twitch || {}) }, youtube: { ...d.multi.targets.youtube, ...(((saved.multi || {}).targets || {}).youtube || {}) } } }, music: { ...d.music, ...(saved.music || {}), sources: { ...d.music.sources, ...((saved.music || {}).sources || {}) } } };
  if (!Array.isArray(cfg.commands)) cfg.commands = d.commands;
  for (const p of SECRET) setIn(cfg, p, dec(getIn(cfg, p)));
  cfg.multi.prevService = decJson(cfg.multi.prevService);
  return cfg;
}

function save() {
  const out = JSON.parse(JSON.stringify(cfg));
  for (const p of SECRET) setIn(out, p, enc(getIn(out, p)));
  out.multi.prevService = encJson(out.multi.prevService);
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  // bezpečné uložení: nejdřív do dočasného souboru, pak jedním krokem přepsat (a nechat si zálohu)
  const tmp = `${file()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(out, null, 2));
  try {
    if (fs.existsSync(file())) fs.copyFileSync(file(), `${file()}.bak`);
  } catch {
    /* záloha není nutná */
  }
  fs.renameSync(tmp, file());
}

module.exports = { get: () => cfg || load(), load, save };
