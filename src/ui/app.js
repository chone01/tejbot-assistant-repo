// Okno aplikace. Všechno důležité dělá hlavní část (main.js), tady se jen kreslí a kliká.
const tb = window.tejbot;
const $app = document.getElementById("app");
const $toast = document.getElementById("toast");

let S = null; // stav z hlavní části
let tab = "home";
let cmds = []; // rozpracované příkazy
let lists = { inputs: [], scenes: [] };
let pairError = "";

// překlady: čeština a angličtina přímo, slovenština / němčina / polština ze slovníku od hlavní části (S.i18n)
let DICT = null, DICT_FOR = "";
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const t = (cs, en) => {
  const lang = S ? S.config.lang : "cs";
  if (lang === "cs") return cs;
  if (lang === "en" || !S.i18n) return en;
  // slovník se převede jen jednou pro jazyk (ne při každé změně stavu – to zpomalovalo okno)
  if (DICT_FOR !== lang) {
    DICT_FOR = lang;
    DICT = { s: S.i18n.s || {}, p: (S.i18n.p || []).map(([f, to]) => ({ re: new RegExp(`^${escRe(f).replace(/\\\{(\d+)\\\}/g, "([\\s\\S]*?)")}$`), to })) };
  }
  if (DICT.s[en]) return DICT.s[en];
  for (const { re, to } of DICT.p) {
    const m = re.exec(en);
    if (m) return to.replace(/\{(\d+)\}/g, (_, i) => m[Number(i) + 1] ?? "");
  }
  return en;
};
const LOCALE = { cs: "cs-CZ", en: "en-GB", sk: "sk-SK", de: "de-DE", pl: "pl-PL", hu: "hu-HU", ro: "ro-RO" };
const LANG_LIST = [["cs", "Čeština"], ["en", "English"], ["sk", "Slovenčina"], ["de", "Deutsch"], ["pl", "Polski"], ["hu", "Magyar"], ["ro", "Română"]];
const loc = () => LOCALE[S.config.lang] || "en-GB";
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// ikony (styl Lucide, kreslené čarou) – místo emoji, ať okno působí čistě a stejně na každém počítači
const ICONS = {
  home: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 17h8"/>',
  obs: '<path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 11"/><rect x="2" y="6" width="14" height="12" rx="2.5"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>',
  micoff: '<path d="m2 2 20 20M18.9 13.2A7 7 0 0 0 19 12v-2M5 10v2a7 7 0 0 0 12 5M15 9.3V5a3 3 0 0 0-5.7-1.3M9 9v3a3 3 0 0 0 5.1 2.1M12 19v3"/>',
  wave: '<path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  settings: '<path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  rec: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M8 16H3v5"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  crown: '<path d="M2 20h20M3 7l4.5 4L12 4l4.5 7L21 7l-2 10H5z"/>',
  search: '<circle cx="11" cy="11" r="7.5"/><path d="m21 21-4.3-4.3"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  power: '<path d="M12 2v10M18.4 6.6a9 9 0 1 1-12.8 0"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  headphones: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.8 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  bulb: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  radio: '<path d="M4.9 19.1a10 10 0 0 1 0-14.2M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M19.1 4.9a10 10 0 0 1 0 14.2"/><circle cx="12" cy="12" r="2"/>',
  monitorup: '<path d="m9 10 3-3 3 3M12 13V7"/><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4M8 21h8"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M7 3v18M17 3v18M3 7.5h4M3 12h18M3 16.5h4M17 7.5h4M17 16.5h4"/>',
};
const ic = (n, cls = "") => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ""}</svg>`;
const chip = (n, tone = "") => ic(n, tone);
// oficiální loga platforem (Simple Icons)
const BRANDS = {
  kick: ["#53FC19", "M1.333 0h8v5.333H12V2.667h2.667V0h8v8H20v2.667h-2.667v2.666H20V16h2.667v8h-8v-2.667H12v-2.666H9.333V24h-8Z"],
  twitch: ["#9146FF", "M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"],
  youtube: ["#FF0000", "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"],
  spotify: ["#1ED760", "M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"],
};
const brand = (k, cls = "logo-p") => (BRANDS[k] ? `<svg class="${cls}" viewBox="0 0 24 24" fill="${BRANDS[k][0]}" aria-hidden="true"><path d="${BRANDS[k][1]}"/></svg>` : "");
// Aplikace je zdarma; Premium odemyká ovládání OBS a webu zkratkou, hlas, presety a odkazy od pomocníků
const PREM = () => !!(S && S.premium && S.premium.active);
const PREM_TABS = ["mic"];
const isFreeAction = (key) => (S.actions.find((a) => a.key === key) || {}).free === true;
const premTag = () => `<span class="tag gold">${ic("crown")} Premium</span>`;
function lockCard(text) {
  const id = S.config.channel ? S.config.channel.id : "";
  return `<div class="card lockc"><div class="row sp"><div><h2 style="margin-bottom:4px">${chip("crown", "gold")}${t("Součást Premium", "Part of Premium")}</h2><p class="soft">${text}</p></div><button class="btn gold" data-open="/dashboard/${esc(id)}/premium">${ic("crown")} ${t("Pořídit Premium na webu", "Get Premium on the website")}</button></div></div>`;
}
function lockedTab(k) {
  const info = {
    voice: [t("Hlasové povely", "Voice commands"), t("Řekneš větu a aplikace udělá akci. Hlasové povely jsou součást Premium.", "Say a phrase and the app does the action. Voice commands are part of Premium.")],
    mic: [t("Mikrofon", "Microphone"), t("Presety zvuku mikrofonu přímo v OBS (vlastní i komunitní) jsou součást Premium.", "Microphone sound presets right in OBS (your own and community ones) are part of Premium.")],
    music: [t("Hudba ve streamu", "Music on stream"), t("Widget „Co poslouchám“ ukazuje ve streamu skladbu, která ti hraje. Je součást Premium.", "The “Listening to” widget shows the track you're playing on stream. It's part of Premium.")],
  }[k];
  return `<div class="head"><h1>${info[0]} ${premTag()}</h1></div>${lockCard(info[1])}<p class="muted small">${t("Začít vysílat, klipy a ukládání klipů zkratkou máš zdarma.", "Go live, clips and saving clips with a hotkey are free.")}</p>`;
}

// hláška dole uprostřed na pár vteřin (stránka se kvůli ní nikam neposouvá)
function toast(r) {
  if (!r || !r.message) return;
  $toast.innerHTML = `<span class="ti">${ic(r.ok ? "check" : "x")}</span><span>${esc(r.message)}</span>`;
  $toast.className = `toast ${r.ok ? "" : "bad"}`;
  $toast.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => ($toast.hidden = true), r.ok ? 2800 : 5500);
}

// potvrzovací okno v aplikaci (místo šedého systémového okénka)
function ask(title, text, okLabel, danger = false) {
  return new Promise((resolve) => {
    const m = document.createElement("div");
    m.className = "modal";
    m.innerHTML = `<div class="mbox" role="dialog" aria-modal="true"><h2>${chip(danger ? "alert" : "info", danger ? "red" : "")}${esc(title)}</h2><p>${esc(text)}</p><div class="row"><button class="btn ghost" data-a="0">${t("Zrušit", "Cancel")}</button><button class="btn ${danger ? "danger" : "primary"}" data-a="1">${esc(okLabel)}</button></div></div>`;
    const done = (v) => {
      m.remove();
      document.removeEventListener("keydown", key);
      resolve(v);
    };
    const key = (e) => {
      if (e.key === "Escape") done(false);
      if (e.key === "Enter") done(true);
    };
    m.addEventListener("click", (e) => {
      if (e.target === m) return done(false);
      const b = e.target.closest("[data-a]");
      if (b) done(b.dataset.a === "1");
    });
    document.addEventListener("keydown", key);
    document.body.appendChild(m);
    m.querySelector('[data-a="1"]').focus();
  });
}

// ---------------------------------------------------------------- obrazovky před spárováním

function screenPair() {
  return `<div class="center"><div class="box">
    <img class="big" src="icon.png" alt="" />
    <h1>Tejbot Assistent</h1>
    <p class="soft">${t("Spáruj aplikaci se svým kanálem.", "Pair the app with your channel.")}</p>
    <div class="card">
      <label class="f" for="code">${t("Kód z webu TejBota", "Code from the TejBot website")}</label>
      <input id="code" class="code" type="text" maxlength="12" placeholder="ABCD2345" autofocus />
      ${pairError ? `<p class="error">${esc(pairError)}</p>` : ""}
      <div class="row sp" style="margin-top:14px">
        <a data-open="/dashboard">${t("Kde vezmu kód?", "Where do I get the code?")}</a>
        <button class="btn primary" id="pair">${t("Spárovat", "Pair")}</button>
      </div>
      <ol class="steps small">
        <li>${t("Na webu tejbot.eu otevři svůj dashboard.", "Open your dashboard on tejbot.eu.")}</li>
        <li>${t("V menu klikni na „Aplikace do PC“ a pak „Vytvořit kód“.", "Click “Desktop app” in the menu, then “Create a code”.")}</li>
        <li>${t("Kód opiš sem.", "Type the code here.")}</li>
      </ol>
    </div>
    <p class="muted small" style="margin-top:14px">${t("Aplikace nikdy nechce heslo k tvému účtu. Premium se kupuje jen na webu.", "The app never asks for your account password. Premium is bought on the website only.")} · <select id="langmini" style="width:auto;padding:2px 8px;font-size:11px;display:inline-block">${LANG_LIST.map(([l, n]) => `<option value="${l}" ${S.config.lang === l ? "selected" : ""}>${n}</option>`).join("")}</select></p>
  </div></div>`;
}

function screenOffline() {
  return `<div class="center"><div class="box">
    <img class="big" src="icon.png" alt="" />
    <h1>${t("Nejde se připojit k TejBotu", "Can't reach TejBot")}</h1>
    <p class="soft">${t("Zkontroluj připojení k internetu a zkus to znovu.", "Check your internet connection and try again.")}</p>
    <div style="margin-top:18px"><button class="btn primary" id="refresh">${t("Zkusit znovu", "Try again")}</button></div>
  </div></div>`;
}

function screenSetup() {
  return `<div class="center"><div class="box">
    <img class="big" src="icon.png" alt="" />
    <h1>${t("Kam ukládat klipy?", "Where should clips go?")}</h1>
    <p class="soft">${t("Vyber složku v počítači. Kdykoli ji změníš v Nastavení.", "Pick a folder on your computer. You can change it anytime in Settings.")}</p>
    <div class="card">
      <div class="path" id="dir">${esc(S.config.clipsDir)}</div>
      <div class="row sp" style="margin-top:14px">
        <button class="btn" id="pickdir">${ic("folder")} ${t("Vybrat jinou složku", "Pick another folder")}</button>
        <button class="btn primary" id="finish">${t("Hotovo", "Done")}</button>
      </div>
    </div>
  </div></div>`;
}

// ---------------------------------------------------------------- hlavní okno

// menu po skupinách: [klíč, ikona, název]
const NAV = () => [
  ["", [["home", "home", t("Přehled", "Overview")], ["stream", "radio", t("Vysílání", "Streaming")], ["clips", "film", t("Klipy", "Clips")], ["mic", "sliders", t("Mikrofon", "Microphone")], ["music", "music", t("Hudba", "Music")], ["ytaudio", "globe", t("Zvuk pro YouTube", "Sound for YouTube")], ["controls", "keyboard", t("Zkratky a hlas", "Hotkeys & voice")], ["obs", "monitorup", t("Do OBS", "To OBS")], ["settings", "settings", t("Nastavení", "Settings")]]],
];

function obsLabel() {
  if (S.obs.connected) return ["ok", t("Připojeno", "Connected")];
  if (S.obs.connecting) return ["warn", t("Připojuji…", "Connecting…")];
  if (S.obs.error === "password") return ["bad", t("Špatné heslo", "Wrong password")];
  return ["warn", t("Nepřipojeno", "Not connected")];
}

const when = (ms) => new Date(ms).toLocaleString(loc(), { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

// přehrávač přes celé okno (je mimo #app, ať ho nezruší překreslení)
const $player = document.getElementById("player");
function closePlayer() {
  $player.hidden = true;
  $player.innerHTML = "";
}
function openPlayer(name) {
  $player.innerHTML = `<div class="pbox"><div class="row sp" style="margin-bottom:10px"><b>${esc(name)}</b><span class="row"><button class="btn sm" id="pext">${ic("external")} ${t("Otevřít v přehrávači", "Open in player")}</button><button class="btn sm ghost" id="pclose">${ic("x")} ${t("Zavřít", "Close")}</button></span></div><video src="tbclip://clip/${encodeURIComponent(name)}" controls autoplay></video><p class="error" id="perr" hidden>${t("Tenhle formát aplikace neumí přehrát (třeba MKV). Otevři ho tlačítkem „Otevřít v přehrávači“.", "The app can't play this format (e.g. MKV). Use “Open in player”.")}</p></div>`;
  $player.hidden = false;
  $player.querySelector("video").addEventListener("error", () => ($player.querySelector("#perr").hidden = false));
  $player.querySelector("#pclose").addEventListener("click", closePlayer);
  $player.querySelector("#pext").addEventListener("click", () => tb.call("openClip", name));
}
$player.addEventListener("click", (e) => e.target === $player && closePlayer());
document.addEventListener("keydown", (e) => e.key === "Escape" && !$player.hidden && closePlayer());

function hotkeyOf(action) {
  const c = S.config.commands.find((x) => x.action === action && x.hotkey);
  return c ? `<span class="kbd">${c.hotkey.split("+").map((k) => `<span>${esc(k)}</span>`).join("+")}</span>` : "";
}
// ---- Přehled: živá čísla z OBS a název s kategorií z platforem
let homeInfo = null; // poslední název a kategorie
let infoAt = 0;
let live = { ms: 0, at: 0, bytes: 0, kbps: 0, skipped: 0, total: 0, recording: false, muted: null, hist: Array(50).fill(0) };
async function loadInfo() {
  // nejvýš jednou za 5 minut (a hned po uložení z okna „Začít vysílat“)
  if (!S || S.web !== "ok" || Date.now() - infoAt < 300000) return;
  infoAt = Date.now();
  const r = await tb.call("streamInfo");
  if (r && r.ok) {
    homeInfo = r;
    if (tab === "home") render();
  }
}
const clock = () => {
  if (!S.obs.streaming || !live.at) return "0:00:00";
  const s = Math.floor((live.ms + (Date.now() - live.at)) / 1000);
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const kbpsText = () => (S.obs.streaming && live.kbps ? `${fmtK(live.kbps)} kb/s` : "–");
const dropText = () => (S.obs.streaming && live.total ? `${((live.skipped / live.total) * 100).toFixed(live.skipped ? 1 : 0)} %` : "–");
const setText = (id, v) => {
  const el = document.getElementById(id);
  if (el && el.textContent !== v) el.textContent = v;
};
function drawSpark() {
  const cv = document.getElementById("spark");
  if (!cv) return;
  const cx = cv.getContext("2d");
  const max = Math.max(1000, ...live.hist) * 1.15;
  cx.clearRect(0, 0, cv.width, cv.height);
  cx.beginPath();
  live.hist.forEach((p, i) => {
    const x = (i / (live.hist.length - 1)) * cv.width;
    const y = cv.height - 5 - (p / max) * (cv.height - 10);
    if (i) cx.lineTo(x, y);
    else cx.moveTo(x, y);
  });
  cx.strokeStyle = S.obs.streaming ? "#a3e635" : "#2f3237";
  cx.lineWidth = 3;
  cx.lineJoin = "round";
  cx.stroke();
}
let statsBusy = false;
async function pollStats() {
  if (statsBusy || document.hidden || !S || tab !== "home" || !S.obs.connected) return;
  statsBusy = true;
  const r = await tb.call("obsStats");
  statsBusy = false;
  if (!r) return;
  const now = Date.now();
  const kbps = r.ms && live.bytes && r.bytes >= live.bytes && now > live.at ? Math.round(((r.bytes - live.bytes) * 8) / (now - live.at)) : 0;
  const changed = r.recording !== live.recording || r.muted !== live.muted;
  live = { ...live, ...r, at: now, kbps: r.ms ? kbps || live.kbps : 0, hist: [...live.hist.slice(1), r.ms ? kbps || live.kbps : 0] };
  if (changed && tab === "home") return render();
  setText("tm", clock());
  setText("kb", kbpsText());
  setText("dr", dropText());
  setText("obsnode", S.obs.streaming && live.kbps ? kbpsText() : t("Připojeno", "Connected"));
  drawSpark();
}
setInterval(pollStats, 2000);
setInterval(() => S && tab === "home" && !document.hidden && setText("tm", clock()), 1000);

/** platformy, kam stream půjde (jen se zapnutým multistreamem) */
const liveTargets = () => (S.multi.enabled ? Object.entries(S.multi.targets).filter(([, x]) => x.on && x.hasKey) : []);
function platState(k) {
  if (!S.obs.streaming) return ["", t("připraveno", "ready")];
  if ((S.multi.failed || []).includes(k)) return ["err", t("zkouším znovu", "retrying")];
  const x = S.multi.via === "server" && RS.mine && RS.mine.targets && RS.mine.targets[k];
  if (x && x.state !== "live") return ["err", RS_LABEL()[x.state] || ""];
  return ["run", t("běží", "live")];
}
const fan = (from, to, cls) => `<path d="M0 ${from} C55 ${from} 45 ${to} 100 ${to}"/><path class="f ${cls}" d="M0 ${from} C55 ${from} 45 ${to} 100 ${to}"/>`;
const wire = (paths) => `<svg class="ln" viewBox="0 0 100 138" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>`;
function signalPath() {
  const [, ol] = obsLabel();
  const m = S.multi;
  const list = liveTargets();
  const obsNode = `<div class="node"><b>${ic("obs")}OBS</b><span class="muted small" id="obsnode">${S.obs.connected ? (S.obs.streaming && live.kbps ? kbpsText() : t("Připojeno", "Connected")) : ol}</span></div>`;
  if (!list.length) {
    return `<div class="path3 two3">${obsNode}${wire(fan(69, 69, ""))}<div class="node"><b>${ic("globe")}${t("Platforma z OBS", "Platform set in OBS")}</b><span class="muted small"><a data-tab="stream">${t("Zapnout", "Turn on")} multistream ›</a></span></div></div>`;
  }
  const many = list.length > 1;
  const server = many && m.via === "server" && (!m.srv || m.srv === "ready");
  const mid = server
    ? [ic("zap"), t("Server TejBota", "TejBot server"), RS.total ? `${RS.free} ${t("volných míst", "free slots")}` : t("rozešle dál", "sends it on")]
    : many
      ? [ic("monitorup"), t("Z tvého PC", "From your PC"), `${list.length}×`]
      : [ic("link"), t("Přímo", "Direct"), t("nastaveno v OBS", "set up in OBS")];
  const n = list.length;
  const box = n * 46 + (n - 1) * 7;
  const height = (138 - (n - 1) * 7) / n;
  const ys = list.map((_, i) => (box < 138 ? (138 - box) / 2 + i * 53 + 23 : i * (height + 7) + height / 2));
  const paths = list.map(([k], i) => fan(69, Math.round(ys[i]), platState(k)[0] === "err" ? "er" : "")).join("");
  const pls = list
    .map(([k, x]) => {
      const [cls, txt] = platState(k);
      return `<div class="pl">${brand(k)}${esc(x.name)}<small class="${cls}">${txt}</small></div>`;
    })
    .join("");
  return `<div class="path3">${obsNode}${wire(fan(69, 69, ""))}<div class="node"><b>${mid[0]}${mid[1]}</b><span class="muted small">${mid[2]}</span></div>${wire(paths)}<div class="pls">${pls}</div></div>`;
}
function tabHome() {
  const on = S.obs.streaming;
  const tr = S.track;
  void loadInfo();
  const title = homeInfo && homeInfo.title;
  const cat = homeInfo && homeInfo.category && homeInfo.category.name;
  const today = new Date().toDateString();
  const clipsToday = S.clips.filter((c) => new Date(c.at).toDateString() === today).length;
  const act = (run, icon, label, sub, state = "") => {
    const locked = !PREM() && !isFreeAction(run);
    return `<button class="q ${locked ? "locked" : state}" data-run="${run}"><span class="ib">${ic(icon)}</span><span>${label}<small>${locked ? "Premium" : sub}</small></span></button>`;
  };
  const muted = live.muted === true;
  return `${!S.obs.connected ? `<div class="card warnc"><div class="row sp"><div><h2 style="margin-bottom:4px">${chip("alert", "gold")}${t("OBS zatím není připojené", "OBS isn't connected yet")}</h2><p class="soft">${t("Spusť OBS a zapni v něm WebSocket server. Bez něj nejdou klipy ani ovládání OBS.", "Start OBS and enable its WebSocket server. Clips and OBS control need it.")}</p></div><button class="btn" data-tab="settings">${t("Jak na to", "How to")} ›</button></div></div>` : ""}
  <div class="card str ${on ? "on" : ""}">
    <div class="top">
      <div class="who">
        <div class="row"><span class="st"><span class="dot"></span>${on ? t("Živě", "Live") : t("Offline", "Offline")}</span>${on ? `<span class="num timer" id="tm">${clock()}</span>` : ""}${S.tester ? `<span class="testerpill">TESTER</span>` : ""}</div>
        <h1 title="${esc(title || "")}">${title ? esc(title) : `${t("Ahoj", "Hi")}, ${esc(S.config.channel.name)}`}</h1>
        <p class="muted">${cat ? esc(cat) : on ? t("Stream běží v OBS.", "The stream is running in OBS.") : t("Připraven na stream?", "Ready to stream?")}</p>
      </div>
      ${on ? `<div class="row"><button class="btn" id="golive">${ic("edit")} ${t("Název a kategorie", "Title & category")}</button><button class="btn danger" id="stopstream">${ic("power")} ${t("Ukončit vysílání", "End stream")}</button></div>` : `<div class="row"><button class="btn live" id="golive" ${S.obs.connected ? "" : "disabled"}>${ic("radio")} ${t("Začít vysílat", "Go live")} ${hotkeyOf("golive")}</button></div>`}
    </div>
    ${signalPath()}
    <div class="met">
      <div><span class="muted small">${t("Datový tok", "Bitrate")}</span><div class="num" id="kb">${kbpsText()}</div></div>
      <div><span class="muted small">${t("Ztracené snímky", "Dropped frames")}</span><div class="num" id="dr">${dropText()}</div></div>
      <div><span class="muted small">${t("Klipů dnes", "Clips today")}</span><div class="num">${clipsToday}${clipsToday >= 24 ? "+" : ""}</div></div>
      <canvas id="spark" width="520" height="84"></canvas>
    </div>
  </div>
  <div class="duo">
    <div class="card">
      <h2>${chip("zap")}${t("Rychlé akce", "Quick actions")}</h2>
      <div class="qa">
        ${act("clip", "scissors", t("Uložit klip", "Save a clip"), hotkeyOf("clip") || t("posledních pár vteřin", "the last few seconds"))}
        ${act("mic_toggle", muted ? "micoff" : "mic", muted ? t("Mikrofon ztlumený", "Microphone muted") : t("Ztlumit mikrofon", "Mute microphone"), hotkeyOf("mic_toggle") || t("zapnout / vypnout", "on / off"), muted ? "red" : "")}
        ${act("record_toggle", "rec", t("Nahrávání", "Recording"), live.recording ? t("běží", "live") : hotkeyOf("record_toggle") || t("spustit / zastavit", "start / stop"), live.recording ? "red" : "")}
        ${act("open_clips", "folder", t("Složka s klipy", "Clips folder"), t("otevřít v počítači", "open on your computer"))}
      </div>
    </div>
    <div class="card">
      <h2>${chip("music")}${t("Hraje ve streamu", "Playing on stream")}</h2>
      <div class="trk">${tr && tr.cover ? `<img class="cov" src="${esc(tr.cover)}" alt="" />` : `<span class="cov">${ic("music")}</span>`}
        <div>${tr ? `<b>${esc(tr.title)}</b><span class="art muted small">${esc([tr.artist, tr.app].filter(Boolean).join(", "))}</span>${tr.duration_s ? `<div class="pr3"><i style="width:${Math.min(100, Math.round((tr.position_s / tr.duration_s) * 100))}%"></i></div>` : ""}` : `<span class="muted">${t("Nic nehraje.", "Nothing is playing.")}</span>`}</div>
      </div>
      <p class="muted small" style="margin-top:12px">${!PREM() ? `${t("Widget „Co poslouchám“ je součást Premium.", "The “Listening to” widget is part of Premium.")}` : S.config.music.enabled ? t("Widget „Co poslouchám“ posílá skladbu do streamu.", "The “Listening to” widget sends the track to the stream.") : `<a data-tab="music">${t("Zapnout widget „Co poslouchám“", "Turn on the “Listening to” widget")} ›</a>`}</p>
    </div>
  </div>
  ${
    S.clips.length
      ? `<div class="minirow">${S.clips
          .slice(0, 4)
          .map((c) => `<button class="mc" data-play="${esc(c.name)}" title="${esc(c.name)}"><span class="th"><video src="tbclip://clip/${encodeURIComponent(c.name)}#t=1" preload="metadata" muted tabindex="-1"></video></span><span class="t"><span>${esc(c.name.replace(/\.[^.]+$/, ""))}</span><small>${when(c.at)}</small></span></button>`)
          .join("")}</div>`
      : `<div class="card">${clipGrid(4)}</div>`
  }`;
}

/** mřížka klipů (max = kolik ukázat) */
function clipGrid(max = 0) {
  const list = max ? S.clips.slice(0, max) : S.clips;
  return list.length
    ? `<div class="clipgrid">${list
        .map(
          (c) => `<div class="clip">
        <button class="thumb" data-play="${esc(c.name)}" title="${t("Přehrát", "Play")}"><video src="tbclip://clip/${encodeURIComponent(c.name)}#t=1" preload="metadata" muted tabindex="-1"></video><span class="play"><span>${ic("play")}</span></span></button>
        <div class="cname" title="${esc(c.name)}">${esc(c.name)}</div>
        <div class="row sp"><span class="muted small">${when(c.at)} · ${(c.size / 1048576).toFixed(1)} MB</span>
        <span class="row" style="gap:4px"><button class="btn sm icon ghost" data-show="${esc(c.name)}" title="${t("Ukázat ve složce", "Show in folder")}">${ic("folder")}</button><button class="btn sm icon danger" data-trash="${esc(c.name)}" title="${t("Smazat (do koše)", "Delete (to the bin)")}">${ic("trash")}</button></span></div>
      </div>`
        )
        .join("")}</div>`
    : `<div class="empty">${chip("film")}<p>${t("Zatím žádný klip. Ulož první tlačítkem „Uložit klip“ nebo zkratkou.", "No clips yet. Save your first with “Save a clip” or a hotkey.")}</p><div class="path">${esc(S.config.clipsDir)}</div></div>`;
}

function actionSelect(c, i) {
  return `<select data-cmd="${i}" data-k="action">${S.actions.map((a) => `<option value="${a.key}" ${a.key === c.action ? "selected" : ""}>${esc(t(a.cs, a.en))}${!a.free && !PREM() ? " · Premium" : ""}</option>`).join("")}</select>`;
}
function tabCmds() {
  return `<div class="head"><h1>${t("Zkratky a hlas", "Hotkeys & voice")}</h1><p class="muted">${t("Každý příkaz má akci a způsob, jak ji spustit: klávesovou zkratku, která funguje i ve hře, a větu pro hlas.", "Each command has an action and a way to trigger it: a hotkey that works in-game too, and a phrase for voice.")}</p></div>
  ${PREM() ? "" : `<div class="note" style="margin:0 0 14px">${ic("crown")}<span>${t("Zdarma fungují zkratky pro klip, Začít vysílat, Ukončit vysílání, záznam do paměti a složku s klipy. Ostatní akce a hlasové povely jsou součást Premium.", "Free hotkeys: clip, Go live, End stream, Replay Buffer and the clips folder. Other actions and voice commands are part of Premium.")}</span></div>`}
  <div class="card">
    <h2>${chip("keyboard")}${t("Tvoje příkazy", "Your commands")} <span class="tag">${cmds.length}</span></h2>
    ${cmds
      .map((c, i) => {
        const needsScene = c.action === "scene";
        return `<div class="cmd">
        <div><label class="f">${t("Název", "Name")}</label><input type="text" data-cmd="${i}" data-k="name" value="${esc(c.name)}" maxlength="60" /></div>
        <div><label class="f">${t("Akce", "Action")}</label>${actionSelect(c, i)}${needsScene ? `<select style="margin-top:6px" data-cmd="${i}" data-k="param"><option value="">${t("– vyber scénu –", "– pick a scene –")}</option>${[...new Set([...lists.scenes, c.param].filter(Boolean))].map((s) => `<option ${s === c.param ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>` : ""}</div>
        <div><label class="f">${t("Věta pro hlas", "Voice phrase")}</label><input type="text" data-cmd="${i}" data-k="phrase" value="${esc(c.phrase)}" maxlength="80" placeholder="${t("např. udělej klip (max. 3 slova)", "e.g. make a clip (max 3 words)")}" /></div>
        <div><label class="f">${t("Klávesová zkratka", "Hotkey")}</label><input type="text" class="key" readonly data-key="${i}" value="${esc(c.hotkey)}" placeholder="${t("klikni a zmáčkni", "click and press")}" /></div>
        <div class="row" style="gap:6px"><button class="btn sm icon" data-test="${i}" title="${t("Vyzkoušet", "Test")}">${ic("play")}</button><button class="btn sm icon danger" data-del="${i}" title="${t("Smazat", "Delete")}">${ic("trash")}</button></div>
        ${!PREM() && !isFreeAction(c.action) ? `<div class="err">${ic("crown")} ${t("Tahle akce je součást Premium, bez něj zkratka ani hlas nefungují.", "This action is part of Premium; without it the hotkey and voice don't work.")}</div>` : ""}
        ${S.hotkeyErrors.includes(c.id) ? `<div class="err">${ic("alert")} ${t("Tuhle zkratku už používá jiný program, zvol jinou.", "Another program already uses this hotkey, pick a different one.")}</div>` : ""}
      </div>`;
      })
      .join("")}
    ${cmds.length === 0 ? `<div class="empty">${chip("keyboard", "cyan")}<p>${t("Zatím žádný příkaz.", "No commands yet.")}</p></div>` : ""}
    <div class="row sp" style="margin-top:14px">
      <button class="btn" id="addcmd">${ic("plus")} ${t("Přidat příkaz", "Add a command")}</button>
      <button class="btn primary" id="savecmds">${ic("check")} ${t("Uložit příkazy", "Save commands")}</button>
    </div>
  </div>
  <p class="muted small">${t("Zkratku smažeš klávesou Backspace. Hlasové povely zapneš na záložce Hlasové povely.", "Clear a hotkey with Backspace. Turn voice commands on in the Voice commands tab.")}</p>`;
}

// ---------------------------------------------------------------- karty (každá patří na jednu stránku)
function obsConnCard() {
  const [oc, ol] = obsLabel();
  const o = S.config.obs;
  return `  <div class="card ${S.obs.connected ? "glow" : ""}">
    <div class="row sp"><h2 style="margin:0">${chip("obs")}${t("Připojení k OBS", "OBS connection")}<span class="tag ${S.obs.connected ? "ok" : ""}"><span class="dot ${oc}"></span>${ol}</span></h2><button class="btn sm" id="obsre">${ic("refresh")} ${t("Připojit znovu", "Reconnect")}</button></div>
    ${!S.obs.connected && !S.obs.connecting && S.obs.error === "password" ? `<div class="note">${ic("alert")}<span>${S.hasObsPassword ? t("OBS heslo odmítlo. Zkopíruj ho v OBS znovu (Zobrazit informace o připojení → Kopírovat) a vlož sem.", "OBS rejected the password. Copy it again in OBS (Show Connect Info → Copy) and paste it here.") : t("OBS chce heslo. Vlož ho níže.", "OBS wants a password. Paste it below.")}</span></div>` : ""}
    ${!S.obs.connected && !S.obs.connecting && S.obs.error === "offline" ? `<div class="note">${ic("alert")}<span>${t("K OBS se nejde připojit. Běží OBS a je v něm zapnutý WebSocket server?", "Can't connect to OBS. Is OBS running with the WebSocket server enabled?")}</span></div>` : ""}
    ${!S.obs.connected && S.obs.detail ? `<p class="muted small" style="margin-top:6px">${t("Podrobnosti", "Details")}: ${esc(S.obs.detail)}</p>` : ""}
    <div class="two" style="margin-top:16px">
      <div><label class="f">${t("Adresa", "Address")}</label><input type="text" id="obsurl" value="${esc(o.url)}" /></div>
      <div><label class="f">${t("Heslo", "Password")}</label><input type="password" id="obspw" placeholder="${S.hasObsPassword ? t("uložené (napiš nové pro změnu)", "saved (type a new one to change)") : ""}" /></div>
    </div>
    <div class="row" style="margin-top:14px;gap:8px;flex-wrap:wrap"><button class="btn primary" id="saveobs">${ic("link")} ${t("Uložit a připojit", "Save and connect")}</button>${S.obs.connected ? "" : `<button class="btn" id="obsauto">${ic("refresh")} ${t("Nastavit automaticky", "Set up automatically")}</button>`}</div>
    ${S.obs.connected ? "" : `<p class="muted small" style="margin-top:6px">${t("Aplikace najde heslo v OBS sama, a když je WebSocket vypnutý, zapne ho.", "The app finds the password in OBS itself and turns the WebSocket on if it's off.")}</p>`}
    <details class="more" ${S.obs.connected ? "" : "open"}>
      <summary>${ic("info")} ${t("Jak zapnout WebSocket server v OBS", "How to enable the WebSocket server in OBS")}</summary>
      <ol class="steps">
        <li>${t("V OBS nahoře klikni na Nástroje → Nastavení WebSocket serveru.", "In OBS click Tools → WebSocket Server Settings.")}</li>
        <li>${t("Zaškrtni „Povolit WebSocket server“.", "Tick “Enable WebSocket server”.")}</li>
        <li>${t("Klikni na „Zobrazit informace o připojení“, zkopíruj heslo a vlož ho sem.", "Click “Show Connect Info”, copy the password and paste it here.")}</li>
      </ol>
    </details>
  </div>
`;
}
function clipsSettingsCard() {
  const o = S.config.obs;
  return `  <div class="card">
    <h2>${chip("scissors")}${t("Nastavení klipů", "Clip settings")}</h2>
    <p class="soft">${t("Klip je posledních pár vteřin, které OBS drží v paměti (v OBS se to jmenuje „Záznam do paměti“). Délku nastavíš v OBS: Nastavení → Výstup → Záznam do paměti → zaškrtni „Povolit záznam do paměti“ a zvol třeba 30 s.", "A clip is the last few seconds OBS keeps in memory (Replay Buffer). Set the length in OBS: Settings → Output → Replay Buffer → tick “Enable” and choose e.g. 30 s.")}</p>
    <label class="check" style="margin-top:8px"><input type="checkbox" id="autoreplay" ${o.autoReplay ? "checked" : ""} /><span>${t("Zapínat záznam do paměti automaticky, když se aplikace připojí k OBS", "Start the Replay Buffer automatically when the app connects to OBS")}</span></label>
    <label class="f" style="margin-top:12px">${t("Klipy se ukládají do", "Clips are saved to")}</label>
    <div class="row"><div class="path" style="flex:1">${esc(S.config.clipsDir)}</div><button class="btn" id="pickdir">${ic("folder")} ${t("Změnit", "Change")}</button><button class="btn ghost" data-run="open_clips">${t("Otevřít", "Open")}</button></div>
  </div>
`;
}
function pngCard() {
  return `  <div class="card">
    <h2>${chip("mic")}${t("PNGtuber", "PNGtuber")}${PREM() ? "" : ` ${premTag()}`}</h2>
    <p class="soft">${t("Aplikace posílá hlasitost tvého mikrofonu z OBS postavičce PNGtuberu (nastavíš ji na webu TejBota). Mikrofon se bere ten, který máš vybraný u ztlumení mikrofonu, jinak první mikrofon v OBS.", "The app sends your OBS microphone volume to the PNGtuber character (set it up on the TejBot site). It uses the microphone picked for muting, otherwise the first microphone in OBS.")}</p>
    <label class="check" style="margin-top:8px"><input type="checkbox" id="pngon" ${S.config.png && S.config.png.enabled ? "checked" : ""} ${S.premium && S.premium.active ? "" : "disabled"} /><span>${t("PNGtuber: posílat hlas do OBS", "PNGtuber: send voice to OBS")}</span></label>
  </div>
`;
}
function goliveCard() {
  return `  <div class="card">
    <h2>${chip("radio", "red")}${t("Začít vysílat", "Go live")}</h2>
    <p class="soft">${t("Stream spouštěj tlačítkem Začít vysílat (tady v aplikaci nebo panelem TejBot v OBS), nejdřív se nastaví název a kategorie. Původní tlačítko si v OBS můžeš schovat: Doky → Ovládání (odškrtni).", "Start streams with Go live (here in the app or with the TejBot panel in OBS) so the title and category are set first. You can hide the original button in OBS: Docks → Controls (untick it).")}</p>
    <label class="check" style="margin-top:8px"><input type="checkbox" id="guard" ${S.config.golive && S.config.golive.guard === false ? "" : "checked"} /><span><b>${t("Pojistka: když pustím stream tlačítkem v OBS, otevřít okno s názvem a kategorií", "Safety net: when I start the stream with the OBS button, open the title and category window")}</b><br /><span class="muted small">${t("Stream už v tu chvíli běží, oznámení na Kicku odejde s původním názvem. Název a kategorie se změní hned po uložení.", "The stream is already running then, so the Kick notification goes out with the old title. The title and category change as soon as you save.")}</span></span></label>
    <p style="margin-top:8px"><a data-open="/dashboard/${esc(S.config.channel.id)}/assistant">${t("Panel TejBot do OBS najdeš na webu v Aplikace do PC", "Find the TejBot panel for OBS on the website under Desktop app")} ›</a></p>
  </div>
`;
}
function remoteCard() {
  return `  <div class="card">
    <h2>${chip("monitorup")}${t("Odkazy od pomocníků", "Links from editors")} ${PREM() ? "" : premTag()}</h2>
    <p class="soft">${t("Pomocníci kanálu (i ty sám) můžou na webu TejBota u odkazu do OBS kliknout na „Do OBS“ a aplikace ho přidá do OBS jako zdroj Prohlížeč.", "Channel editors (and you) can click “To OBS” next to an OBS link on the TejBot website and the app adds it to OBS as a Browser source.")}</p>
    ${[
      ["ask", t("Vždycky se zeptat", "Always ask"), t("Okno se zeptá, než se cokoli přidá.", "A window asks before anything is added.")],
      ["tejbot", t("Odkazy z TejBota přidat hned", "Add TejBot links right away"), t("Odkazy z tejbot.eu se přidají samy, na ostatní se aplikace zeptá.", "Links from tejbot.eu are added automatically, the app asks about others.")],
      ["off", t("Nepřijímat", "Don't accept"), t("Odkazy z webu se do OBS nedostanou.", "Links from the website never reach OBS.")],
    ]
      .filter(() => PREM())
      .map(([v, n, d]) => `<label class="check radio"><input type="radio" name="remote" value="${v}" data-remote ${S.config.remote && S.config.remote.mode === v ? "checked" : ""} /><span>${n}<br /><span class="muted small">${d}</span></span></label>`)
      .join("")}
    ${PREM() ? "" : `<p class="muted small" style="margin-top:8px">${ic("crown")} ${t("Posílání odkazů do OBS od pomocníků je součást Premium.", "OBS links from editors are part of Premium.")}</p>`}
  </div>`;
}

function tabClips() {
  return `<div class="head"><h1>${t("Klipy", "Clips")}</h1><p class="muted">${t("Klip uložíš tlačítkem na Přehledu nebo zkratkou. Ukládá se posledních pár vteřin, které OBS drží v paměti.", "Save a clip with the button on the Overview or a hotkey. It saves the last few seconds OBS keeps in memory.")}</p></div>
  <div class="card">
    <div class="row sp" style="margin-bottom:12px"><h2 style="margin:0">${chip("film")}${t("Moje klipy", "My clips")} ${S.clips.length ? `<span class="tag">${S.clips.length}</span>` : ""}</h2><span class="row" style="gap:6px"><button class="btn sm primary" data-run="clip">${ic("scissors")} ${t("Uložit klip", "Save a clip")}</button><button class="btn sm" data-run="open_clips">${ic("folder")} ${t("Otevřít složku", "Open folder")}</button></span></div>
    ${clipGrid()}
  </div>
  ${clipsSettingsCard()}`;
}

function tabObsLinks() {
  return `<div class="head"><h1>${t("Do OBS", "To OBS")}</h1><p class="muted">${t("Co Assistent posílá do OBS: PNGtuber a odkazy, které ti pošlou pomocníci z webu.", "What the Assistent sends to OBS: the PNGtuber and links your editors send from the website.")}</p></div>
  ${pngCard()}
  ${remoteCard()}`;
}

// ---------------------------------------------------------------- vysílání a multistream

// ---- Premium: vysílání přes server TejBota (živá čísla se mění jen v textu, okno se nepřekresluje)
let obsKbps = 0;
let obsKbpsLoading = false;
let RS = { reachable: null, live: 0, free: 0, total: 0, mine: { live: false, targets: {} } };
const fmtK = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
const RS_LABEL = () => ({ live: t("běží", "live"), retry: t("zkouším znovu", "retrying"), failed: t("zkouším znovu", "retrying"), starting: t("připojuje se", "connecting") });
function paintRelay(st) {
  RS = { ...RS, ...st };
  document.querySelectorAll("[data-rs]").forEach((el) => {
    const v = RS[el.dataset.rs];
    if (v !== undefined && el.textContent !== String(v)) el.textContent = v;
  });
  const mine = (RS.mine && RS.mine.targets) || {};
  document.querySelectorAll("[data-rp]").forEach((el) => {
    const x = mine[el.dataset.rp];
    const txt = x ? `${RS_LABEL()[x.state] || ""}${x.state !== "live" && x.tries > 1 ? ` (${x.tries}.)` : ""}` : "";
    if (el.textContent !== txt) el.textContent = txt;
  });
}
function modesBlock(m, n, kbps) {
  const platforms = Math.max(1, n);
  const pcNeed = Math.round(((kbps * platforms) / 1000) * 1.25 * 10) / 10;
  const srvNeed = Math.round((kbps / 1000) * 1.25 * 10) / 10;
  const server = m.via === "server";
  const head = (icon, name, extra) => `<b>${ic(icon)}${name}${extra}</b>`;
  const need = (mbps, color) => `<p class="small" style="margin-top:9px">${t("Potřebuješ upload", "You need upload of")} <b class="num" style="color:${color}">${mbps} Mb/s</b></p>`;
  const pcBox = `<div class="v ${server ? "" : "on"}" ${PREM() && server ? 'data-via="pc" role="button" tabindex="0"' : ""}>${head("monitorup", t("Z tvého PC", "From your PC"), PREM() ? `<span class="rd"></span>` : "")}<p class="muted small" style="margin-top:5px">${t("Zdarma. Assistent pošle stejné video na každou zapnutou platformu – potřebuješ upload na všechny najednou.", "Free. The Assistent sends the same video to each platform you turn on – you need upload for all of them at once.")}</p>${need(pcNeed, "var(--gold)")}</div>`;
  if (!PREM()) {
    return `<div class="via">${pcBox}<div class="v prem">${head("zap", t("Přes TejBot server", "Through the TejBot server"), `<span class="pg-tag">${ic("crown")} Premium</span>`)}<p class="muted small" style="margin-top:5px">${t("Pošleš jeden přenos a server ho rozešle všude. Stačí upload na jednu platformu: asi", "You send one stream and the server sends it everywhere. Upload for one platform is enough:")} <b>${srvNeed} Mb/s</b> ${t("místo", "instead of")} ${pcNeed} Mb/s.</p></div></div>`;
  }
  const load = `<p class="muted small" style="margin-top:6px">${t("Vytížení serveru", "Server load")}: <b data-rs="live">${RS.live}</b> ${t("streamuje", "streaming")}, <b data-rs="free">${RS.free}</b> ${t("volných míst", "free slots")}</p>`;
  const srvBox = `<div class="v ${server ? "on" : ""}" ${server ? "" : 'data-via="server" role="button" tabindex="0"'}>${head("zap", t("Přes TejBot server", "Through the TejBot server"), `<span class="rd"></span>`)}<p class="muted small" style="margin-top:5px">${t("Pošleš jeden přenos a server ho rozešle všude. S jednou zapnutou platformou jde stream rovnou na ni.", "You send one stream and the server sends it everywhere. With only one platform turned on the stream goes straight to it.")}</p>${need(srvNeed, "var(--brand-2)")}${load}</div>`;
  return `<div class="via">${srvBox}${pcBox}</div>`;
}
function serverNote(m) {
  if (m.via !== "server" || !m.srv || m.srv === "ready") return "";
  const btns = `<div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn sm primary" data-relay="pc">${t("Vysílat teď z PC", "Stream from PC now")}</button><button class="btn sm" data-relay="retry">${t("Zkusit znovu", "Try again")}</button>${m.srv === "full" ? `<button class="btn sm ghost" data-relay="ticket">${t("Požádat o navýšení kapacity", "Ask for more capacity")}</button>` : ""}</div>`;
  const text =
    m.srv === "full"
      ? `<b>${t("Server je teď plný", "The server is full right now")}</b><p class="muted small">${t("Teď se na něj další stream nevejde. Počkej, až se uvolní místo (zkouším to samo), vytvoř ticket na Discordu s žádostí o navýšení kapacity, nebo vysílej z PC.", "No more streams fit right now. Wait until a slot frees up (I keep trying), open a ticket on Discord asking for more capacity, or stream from your PC.")}</p>`
      : m.srv === "bitrate"
        ? `<b>${t("Bitrate je vyšší, než server povoluje", "Your bitrate is higher than the server allows")}</b><p class="muted small">${t(`Nejvíc povoleno je ${fmtK(m.srvMax || 10000)} kb/s. Sniž ho v OBS (Nastavení › Výstup).`, `The maximum is ${fmtK(m.srvMax || 10000)} kb/s. Lower it in OBS (Settings › Output).`)}</p>`
        : `<b>${t("Server se neozývá", "The server isn't responding")}</b><p class="muted small">${t("Zkusím to znovu. Mezitím můžeš vysílat z PC.", "I'll try again. In the meantime you can stream from your PC.")}</p>`;
  return `<div class="card warnc">${text}${btns}</div>`;
}
const multiCount = () => Object.values(S.multi.targets).filter((x) => x.on && x.hasKey).length;
const platChips = () =>
  Object.entries(S.multi.targets)
    .filter(([, x]) => x.on && x.hasKey)
    .map(([k, x]) => `<span class="pchip">${brand(k)}${esc(x.name)}</span>`)
    .join("");
let upTest = { running: false, mbps: 0, kbps: 0, error: "" };
let keyOpen = "";
function tabStream() {
  const m = S.multi;
  const n = multiCount();
  const kbps = obsKbps || upTest.kbps || 8000;
  if (!obsKbps && !obsKbpsLoading && S.obs.connected) {
    obsKbpsLoading = true;
    tb.call("obsBitrate").then((v) => {
      obsKbps = v || 0;
      render();
    });
  }
  const viaSrv = m.via === "server" && n > 1 && (!m.srv || m.srv === "ready");
  const mult = viaSrv ? 1 : Math.max(1, n);
  const need = Math.round(((kbps * mult) / 1000) * 1.25 * 10) / 10; // 25 % rezerva
  const have = upTest.mbps || (m.upload && m.upload.mbps) || 0;
  const one = m.mode === "direct";
  const st = (m.pending ? t("změna se projeví po skončení streamu", "the change applies after the stream ends") : { off: t("vypnuto", "off"), ready: one ? t("připraveno – OBS vysílá rovnou na platformu", "ready – OBS streams straight to the platform") : t("připraveno – čeká na stream z OBS", "ready – waiting for the stream from OBS"), live: one ? t("vysílá", "live") : t("vysílá na všechny platformy", "streaming to all platforms"), error: t("chyba", "error") }[m.state]) || "";
  const kickOn = m.targets.kick.on && n > 1;
  return `<div class="head"><h1>${t("Vysílání a multistream", "Streaming & multistream")}</h1><p class="muted">${t("Kam a jak vysíláš. Zapni platformy, vlož klíče ke streamu a zbytek nastaví Assistent v OBS sám.", "Where and how you stream. Turn on platforms, paste the stream keys and the Assistent sets up OBS for you.")}</p></div>
  ${modesBlock(m, n, kbps)}
  ${serverNote(m)}
  <div class="card ${m.enabled ? "glow" : ""}">
    <div class="row sp"><h2 style="margin:0">${chip("radio")}Multistream <span class="tag ${m.state === "live" ? "ok" : ""}"><span class="dot ${m.state === "live" ? "live" : m.state === "ready" ? "ok" : m.state === "error" ? "bad" : ""}"></span>${st}</span></h2>
      <label class="switch"><input type="checkbox" id="multion" ${m.enabled ? "checked" : ""} ${m.ffmpeg ? "" : "disabled"} /><span></span></label></div>
    ${m.ffmpeg ? "" : `<div class="note">${ic("alert")}<span>${t("V téhle verzi aplikace chybí součást pro multistream. Aktualizuj aplikaci.", "This version of the app is missing the multistream component. Update the app.")}</span></div>`}
    ${m.state === "error" && m.detail ? `<div class="note">${ic("alert")}<span>${esc(m.detail)}</span></div>` : ""}
    <p class="muted small" style="margin-top:6px">${m.enabled && viaSrv ? t("OBS teď posílá jeden stream na server TejBota a ten ho rozesílá. Po vypnutí se OBS vrátí původní nastavení. Změny se projeví u dalšího streamu.", "OBS now sends one stream to the TejBot server and it sends it on. After you turn it off OBS gets its old settings back. Changes apply to the next stream.") : m.enabled ? t("OBS teď posílá stream do Assistenta a ten ho rozesílá. Po vypnutí se OBS vrátí původní nastavení. Změny se projeví u dalšího streamu.", "OBS now sends the stream to the Assistent, which sends it on. Turning it off restores your original OBS settings. Changes apply to your next stream.") : t("Zapni a vyber platformy níže. Původní nastavení streamu v OBS si Assistent zapamatuje a po vypnutí ho vrátí.", "Turn it on and pick platforms below. The Assistent remembers your OBS stream settings and restores them when you turn it off.")}</p>
    <h3 style="margin-top:16px">${t("Kam vysílat", "Where to stream")}</h3>
    ${Object.entries(m.targets)
      .map(
        ([k, x]) => `<div class="plat">
      ${brand(k)}
      <span class="pnm"><b>${esc(x.name)}</b>${m.via === "server" && x.on ? `<span class="muted small" data-rp="${k}" style="display:block"></span>` : ""}${(m.failed || []).includes(k) ? `<span class="bad">${t("Nepřipojilo se, zkouším to znovu. Když to nepomůže, zkontroluj klíč ke streamu. Ostatní platformy jedou dál.", "Couldn't connect, retrying. If it doesn't help, check the stream key. The other platforms keep going.")}</span>` : x.hasKey ? `<span class="okt">${ic("check")} ${t("klíč ke streamu uložený", "stream key saved")}</span>` : `<span class="muted small">${t("vlož klíč ke streamu", "paste the stream key")}</span>`}</span>
      <button class="btn sm ghost" data-keyopen="${k}">${x.hasKey ? t("Změnit klíč", "Change key") : t("Vložit klíč", "Add key")}</button>
      <label class="switch"><input type="checkbox" data-plat="${k}" ${x.on ? "checked" : ""} ${x.hasKey ? "" : "disabled"} /><span></span></label>
    </div>
    ${
      keyOpen === k
        ? `<div class="keybox">
      <label class="f">${t("Klíč ke streamu", "Stream key")} – ${esc(x.name)}</label>
      <div class="row"><input type="password" id="key-${k}" placeholder="${x.hasKey ? t("uložený (vlož nový pro změnu)", "saved (paste a new one to change)") : ""}" style="flex:1" /><button class="btn primary sm" data-keysave="${k}">${t("Uložit", "Save")}</button>${x.hasKey ? `<button class="btn sm danger" data-keyclear="${k}">${t("Smazat", "Delete")}</button>` : ""}</div>
      <p class="muted small" style="margin-top:6px">${{ kick: t("Kick: Nastavení kreátora › Stream URL a klíč (Stream Key).", "Kick: Creator settings › Stream URL & Key."), twitch: t("Twitch: Panel pro tvůrce › Nastavení › Stream › Primární klíč streamu.", "Twitch: Creator Dashboard › Settings › Stream › Primary Stream key."), youtube: t("YouTube: YouTube Studio › Vysílat živě › Klíč streamu.", "YouTube: YouTube Studio › Go live › Stream key.") }[k]} ${t("Klíč zůstane zašifrovaný jen v tomhle počítači.", "The key stays encrypted on this computer only.")}</p>
      <details class="more" style="margin-top:6px"><summary>${t("Jiný server (pokročilé)", "Different server (advanced)")}</summary><input type="text" id="srv-${k}" value="${esc(x.server)}" placeholder="${esc(x.defaultServer)}" style="margin-top:6px" /></details>
    </div>`
        : ""
    }`
      )
      .join("")}
  </div>
  <div class="card">
    <div class="row sp"><h2 style="margin:0">${chip("gauge")}${t("Test uploadu", "Upload test")}</h2><button class="btn sm" id="uptest" ${upTest.running ? "disabled" : ""}>${upTest.running ? t("Měřím…", "Measuring…") : t("Změřit", "Measure")}</button></div>
    <div class="meter" style="margin-top:12px"><div style="width:${have ? Math.min(100, (have / Math.max(need * 1.6, 1)) * 100) : 0}%"></div></div>
    <div class="row sp small"><span class="muted">${t("Potřebuješ", "You need")}: ${(kbps / 1000).toFixed(1)} Mb/s × ${mult} = <b>${need} Mb/s</b> ${t("(s rezervou)", "(with headroom)")}</span><span>${have ? (have >= need ? `<span class="okt">${ic("check")} ${t("Tvůj upload", "Your upload")} ${have} Mb/s ${t("stačí", "is enough")}</span>` : `<span class="bad">${t("Tvůj upload", "Your upload")} ${have} Mb/s ${t("nestačí – vypni některou platformu nebo sniž datový tok v OBS", "isn't enough – turn off a platform or lower the bitrate in OBS")}</span>`) : `<span class="muted">${t("ještě neměřeno", "not measured yet")}</span>`}</span></div>
    ${upTest.error ? `<p class="error" style="margin-top:6px">${esc(upTest.error)}</p>` : ""}
  </div>
  ${kickOn ? `<div class="note warnbox">${ic("alert")}<span><b>${t("Kick partneři:", "Kick partners:")}</b> ${t("multistream musíš zapnout i u sebe na Kicku (nastavení kreátora). Kick za dobu souběžného vysílání krátí výplatu partnerům.", "you must also turn on multistreaming on Kick (creator settings). Kick reduces partner payouts while you stream elsewhere at the same time.")}</span></div>` : ""}
  ${n > 1 && m.targets.twitch.on ? `<p class="muted small" style="margin:0 0 14px">${ic("info")} ${t("Twitch chce, aby stream u něj měl stejnou nebo lepší kvalitu než jinde – posíláme všude stejné video, takže je to splněné.", "Twitch requires its stream to be the same or better quality than elsewhere – we send the same video everywhere, so that's met.")}</p>` : ""}
  ${goliveCard()}`;
}

// ---------------------------------------------------------------- zkratky a hlas (jedna stránka, dvě záložky)
let csub = "hotkeys";
function tabControls() {
  const seg = [
    ["hotkeys", "keyboard", t("Klávesové zkratky", "Hotkeys")],
    ["voice", "wave", `${t("Hlasové povely", "Voice commands")}${PREM() ? "" : ` ${ic("crown")}`}`],
  ];
  const body = csub === "voice" ? (PREM() ? tabVoice() : lockedTab("voice")) : tabCmds();
  return `<div class="seg" style="margin-bottom:16px">${seg.map(([k, i, n]) => `<button data-csub="${k}" class="${k === csub ? "on" : ""}">${ic(i)}${n}</button>`).join("")}</div>${body}`;
}

function voiceLabel() {
  const v = S.voice;
  const mic = /^mic/.test(v.error);
  return {
    off: ["", t("Vypnuto", "Off")],
    loading: ["warn", t("Připravuji rozpoznávání… (poprvé to trvá až půl minuty)", "Preparing recognition… (the first time takes up to half a minute)")],
    listening: ["ok", t("Poslouchám", "Listening")],
    nophrases: ["warn", t("Žádný příkaz nemá větu pro hlas. Doplň ji v části Příkazy a zkratky.", "No command has a voice phrase. Add one under Commands & hotkeys.")],
    error: ["bad", mic ? t("Nejde použít mikrofon. Zkontroluj ve Windows: Nastavení → Soukromí a zabezpečení → Mikrofon → povolit aplikacím pro stolní počítače.", "Can't use the microphone. Check Windows: Settings → Privacy & security → Microphone → allow desktop apps.") : /^model/.test(v.error) ? t("Chybí hlasový model pro tenhle jazyk.", "The voice model for this language is missing.") : t("Rozpoznávání spadlo. Vypni ho a zapni.", "Recognition crashed. Turn it off and on.")],
  }[v.status] || ["", v.status];
}
const LANG_NAMES = { cs: "Čeština", en: "English" };
const wakeName = () => {
  const w = String(S.config.voice.wakeWord || "tejbot").trim();
  return esc(/^tej\s?bot$/i.test(w) || !w ? "Tejbot" : w.charAt(0).toUpperCase() + w.slice(1));
};
function heardRow(h) {
  const why = {
    "": [t("rozuměl", "understood"), "gold"],
    unsure: [t(`nejisté (${h.conf} %)`, `unsure (${h.conf}%)`), ""],
    nowake: [t("chybělo oslovení", "wake word missing"), ""],
    wakeonly: [t("jen oslovení, čekám na povel", "wake word only, waiting for a command"), ""],
    other: [t("jiná řeč", "other speech"), ""],
  }[h.reason] || ["", ""];
  const said = `${h.wake ? `${wakeName()} ` : ""}${esc(h.text)}`.trim();
  return `<li><span><b>${said ? `„${said}“` : "…"}</b></span><span class="tag ${why[1]}">${why[0]}</span></li>`;
}
// dva povely, které znějí skoro stejně (liší se nejvýš dvěma písmeny), si model plete
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function similarPhrases() {
  const p = [...new Set(S.config.commands.map((x) => x.phrase).filter(Boolean))];
  const out = [];
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (lev(p[i], p[j]) <= 2) out.push([p[i], p[j]]);
  return out;
}
function tabVoice() {
  const v = S.voice;
  const c = S.config.voice;
  const [dot, label] = voiceLabel();
  const withPhrase = S.config.commands.filter((x) => x.phrase);
  const fresh = v.heard && Date.now() - v.heardAt < 60000;
  return `<div class="head"><h1>${t("Zkratky a hlas", "Hotkeys & voice")}</h1><p class="muted">${t("Řekneš větu a aplikace udělá akci. Rozpoznávání běží jen v tvém počítači, hlas se nikam neposílá.", "Say a phrase and the app does the action. Recognition runs on your computer only; your voice is never sent anywhere.")}</p></div>
  <div class="card ${c.enabled && v.status === "listening" ? "glow" : ""}">
    <h2>${chip("wave")}${t("Poslouchání", "Listening")}<span class="tag ${dot === "ok" ? "ok" : ""}"><span class="dot ${dot}"></span>${dot === "ok" ? t("běží", "on") : c.enabled ? t("připravuji", "starting") : t("vypnuto", "off")}</span></h2>
    <label class="check"><input type="checkbox" id="voiceon" ${c.enabled ? "checked" : ""} /><span><b>${t("Poslouchat hlasové povely", "Listen for voice commands")}</b></span></label>
    <p class="soft small" style="margin-top:2px">${label}</p>
    ${v.status === "error" && v.error ? `<p class="muted small" style="margin-top:4px">${t("Podrobnosti", "Details")}: ${esc(v.error)}</p>` : ""}
    <div class="two" style="margin-top:14px">
      <div><label class="f">${t("Mikrofon", "Microphone")}</label><select id="voicemic"><option value="">${t("Výchozí mikrofon systému", "System default microphone")}</option>${v.devices.filter((d) => d.id && d.id !== "default").map((d) => `<option value="${esc(d.id)}" ${d.id === c.deviceId ? "selected" : ""}>${esc(d.name)}</option>`).join("")}</select></div>
      <div><label class="f">${t("Jazyk povelů", "Command language")}</label><select id="voicelang">${v.langs.map((l) => `<option value="${l}" ${l === v.lang ? "selected" : ""}>${LANG_NAMES[l] || l}</option>`).join("")}</select></div>
    </div>
    <div class="two" style="margin-top:14px">
      <div><label class="f">${t("Oslovení před povelem", "Wake word before a command")}</label><input type="text" id="voicewake" value="${esc(c.wakeWord || "tejbot")}" maxlength="30" ${c.wake === false ? "disabled" : ""} /></div>
      <div><label class="f">${t("Jak moc si musí být jistý", "How sure it must be")}</label><select id="voicestrict">${[[60, t("Méně (reaguje snadno)", "Less (reacts easily)")], [75, t("Běžně", "Normal")], [90, t("Hodně (méně omylů)", "A lot (fewer mistakes)")]].map(([n, l]) => `<option value="${n}" ${(c.strict || 75) === n ? "selected" : ""}>${l}</option>`).join("")}</select></div>
    </div>
    <label class="check" style="margin-top:12px"><input type="checkbox" id="voicewakeon" ${c.wake === false ? "" : "checked"} /><span><b>${t("Povel musí začínat oslovením", "A command must start with the wake word")}</b><br /><span class="muted small">${t(`Řekneš „${wakeName()} udělej klip“. Bez oslovení se nic nespustí, takže běžná řeč na streamu nevadí.`, `You say “${wakeName()} make a clip”. Nothing runs without the wake word, so normal talk on stream is fine.`)}</span></span></label>
    ${c.enabled && c.wake !== false && v.status === "listening" && !v.wakes.length ? `<div class="note">${ic("alert")}<span>${t("Tohle oslovení hlasový model nezná. Zvol jiné, běžné slovo (třeba „počítači“).", "The voice model doesn't know this wake word. Pick a common word (like “computer”).")}</span></div>` : ""}
  </div>
  <div class="card">
    <h2>${chip("headphones", "cyan")}${t("Zkouška mikrofonu", "Microphone test")}</h2>
    ${
      v.status !== "listening"
        ? `<p class="muted">${t("Nejdřív nahoře zapni poslouchání.", "Turn listening on above first.")}</p>`
        : `<p class="muted small">${t("Mluv normálně. Proužek má při řeči doskočit zhruba do dvou třetin.", "Speak normally. The bar should reach about two thirds while you talk.")}</p>
    <div class="meter"><div id="miclevel"></div></div>
    <div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap">
      <button class="btn sm" id="voicecalib" ${v.calib === "run" ? "disabled" : ""}>${v.calib === "run" ? t("Mluv… (4 vteřiny)", "Speak… (4 seconds)") : t("Nastavit hlasitost mikrofonu", "Set microphone volume")}</button>
      <button class="btn sm ${v.test ? "primary" : ""}" id="voicetest">${v.test ? t("Ukončit zkoušku", "End test") : t("Zkoušet povely (nic se nespustí)", "Try commands (nothing runs)")}</button>
    </div>
    ${v.calib === "ok" ? `<p class="muted small" style="margin-top:8px">${ic("check")} ${t("Hlasitost nastavena.", "Volume set.")}</p>` : v.calib === "silent" ? `<p class="error" style="margin-top:8px">${t("Nic jsem neslyšel. Je vybraný správný mikrofon a není ztlumený?", "I heard nothing. Is the right microphone selected and not muted?")}</p>` : v.calib === "run" ? `<p class="muted small" style="margin-top:8px">${t(`Říkej třeba: „${wakeName()} ${esc((withPhrase[0] || {}).phrase || "")}“`, `Say for example: “${wakeName()} ${esc((withPhrase[0] || {}).phrase || "")}”`)}</p>` : ""}
    ${
      v.test
        ? `<p style="margin-top:12px">${t("Řekni postupně každý povel. Uvidíš, co aplikace slyšela:", "Say each command in turn. You'll see what the app heard:")}</p>
      <ul class="clips">${v.log.length ? v.log.map(heardRow).join("") : `<li><span class="muted">${t("Zatím nic…", "Nothing yet…")}</span></li>`}</ul>`
        : ""
    }`
    }
  </div>
  <div class="card">
    <h2>${chip("search", "cyan")}${t("Co naposledy slyšel", "Last heard")}</h2>
    ${fresh && v.log[0] ? `<ul class="clips">${heardRow(v.log[0])}</ul>` : `<p class="muted">${t("Zatím nic. Zkus říct některou větu níže.", "Nothing yet. Try saying one of the phrases below.")}</p>`}
  </div>
  <div class="card">
    <div class="row sp" style="margin-bottom:12px"><h2 style="margin:0">${chip("keyboard")}${t("Věty, na které slyší", "Phrases it listens for")}</h2><button class="btn sm" data-csub="hotkeys">${t("Upravit u zkratek", "Edit in Hotkeys")} ›</button></div>
    ${
      withPhrase.length
        ? `<ul class="clips">${withPhrase.map((x) => `<li><span><b>„${S.config.voice.wake === false ? "" : `${wakeName()} `}${esc(x.phrase)}“</b></span><span class="muted small">${esc(t((S.actions.find((a) => a.key === x.action) || {}).cs || "", (S.actions.find((a) => a.key === x.action) || {}).en || ""))}${x.param ? `: ${esc(x.param)}` : ""}</span></li>`).join("")}</ul>`
        : `<p class="muted">${t("Žádná. Na záložce Klávesové zkratky doplň u příkazu „Větu pro hlas“.", "None. Add a “Voice phrase” to a command in the Hotkeys tab.")}</p>`
    }
    ${similarPhrases().map(([a, b]) => `<div class="note">${ic("alert")}<span>${t(`Povely „${esc(a)}“ a „${esc(b)}“ znějí skoro stejně a budou se plést. Jeden z nich přepiš jinými slovy.`, `The commands “${esc(a)}” and “${esc(b)}” sound almost the same and will get mixed up. Reword one of them.`)}</span></div>`).join("")}
    ${v.unknown.length ? `<div class="note">${ic("alert")}<span>${t("Tahle slova hlasový model nezná, věta s nimi nebude fungovat. Zkus jiné slovo:", "The voice model doesn't know these words, so phrases with them won't work. Try another word:")} <b>${v.unknown.map(esc).join(", ")}</b></span></div>` : ""}
  </div>
  <div class="card">
    <details class="more" style="border:0;margin:0;padding:0">
    <summary>${chip("bulb", "gold")} ${t("Tipy pro spolehlivé povely", "Tips for reliable commands")}</summary>
    <ol class="steps">
      <li>${t("Povel má nejvýš 3 slova. Dvě slova jsou spolehlivější než jedno („udělej klip“ místo „klip“).", "A command has at most 3 words. Two words are more reliable than one (“make a clip” rather than “clip”).")}</li>
      <li>${t("Oslovení a povel řekni vcelku, nebo po oslovení udělej krátkou pauzu (do 5 vteřin).", "Say the wake word and the command together, or pause briefly after the wake word (up to 5 seconds).")}</li>
      <li>${t("Model zná jen běžná slova. Vymyšlená slova a jména nezná, aplikace tě na ně upozorní.", "The model only knows common words. It doesn't know made-up words and names; the app warns you about them.")}</li>
      <li>${t("Piš věty běžnými slovy s háčky a čárkami, bez číslic (místo „2“ napiš „dva“).", "Write phrases in ordinary words, no digits (write “two” instead of “2”).")}</li>
      <li>${t("Každá věta ať zní jinak. Dvě podobné věty si aplikace může splést.", "Make each phrase sound different. Two similar phrases can get mixed up.")}</li>
    </ol>
    </details>
  </div>`;
}

// ---------------------------------------------------------------- mikrofon (presety jako filtry v OBS)
let M = null; // stav z OBS
let mv = null; // právě nastavené hodnoty na posuvnících
let mpreset = "";
let micTimer = null;
// vlastní a veřejné presety (z webu)
let P = { loaded: false, loading: false, mine: [], list: [], max: 3, error: "" };
let pq = "";
let pcat = "";
let pform = { name: "", category: "talk", microphone: "", public: false };
const CATS = () => [
  ["talk", t("Mluvení / Just chatting", "Talking / Just chatting")],
  ["gaming", t("Hraní her", "Gaming")],
  ["podcast", t("Podcast", "Podcast")],
  ["singing", t("Zpěv", "Singing")],
  ["noisy", t("Hlučná místnost", "Noisy room")],
  ["asmr", t("Tichý hlas / ASMR", "Quiet voice / ASMR")],
  ["other", t("Ostatní", "Other")],
];
const catName = (k) => (CATS().find((c) => c[0] === k) || [k, k])[1];
async function loadPresets() {
  P.loading = true;
  const r = await tb.call("presetList", pq, pcat);
  P.loading = false;
  P.loaded = true;
  if (r.ok) P = { ...P, mine: r.data.mine || [], list: r.data.list || [], max: r.data.max || 3, error: "" };
  else P.error = r.message;
  if (tab === "mic") render();
}
const ownPreset = () => (mpreset.startsWith("p:") ? P.mine.find((x) => `p:${x.id}` === mpreset) : null);
async function loadMic() {
  M = await tb.call("micStatus");
  if (!mv) {
    mv = { ...M.values };
    mpreset = M.preset;
  }
  if (tab === "mic") render();
}
let msub = "preset"; // část stránky Zvuk mikrofonu
function micInput() {
  const o = S.config.obs;
  return `<div class="card">
    <h2>${chip("mic")}${t("Tvůj mikrofon v OBS", "Your microphone in OBS")}</h2>
    <select id="mic"><option value="">${t("– vyber zdroj zvuku z OBS –", "– pick an OBS audio source –")}</option>${[...new Set([...lists.inputs, o.mic].filter(Boolean))].map((n) => `<option ${n === o.mic ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
    <p class="muted small" style="margin-top:6px">${S.obs.connected ? t("Na tenhle zdroj se dávají presety a funguje na něj i zkratka pro ztlumení.", "Presets go on this source, and the mute hotkey works on it too.") : t("Seznam se načte, až bude OBS připojené.", "The list loads once OBS is connected.")}</p>
  </div>`;
}
function tabMic() {
  const head = `<div class="head"><h1>${t("Mikrofon", "Microphone")}</h1><p class="muted">${t("Presety zvuku mikrofonu. Aplikace je nastaví jako filtry přímo v OBS, takže platí pro stream i nahrávky a fungují i s vypnutou aplikací.", "Microphone sound presets. The app sets them as filters right in OBS, so they apply to your stream and recordings and keep working with the app closed.")}</p></div>`;
  if (!M) return `${head}${micInput()}<div class="card"><p class="muted">${t("Načítám…", "Loading…")}</p></div>`;
  if (!M.ready) return `${head}${micInput()}<div class="card warnc"><div class="note" style="margin-top:0">${ic("alert")}<span>${esc(M.error)}</span></div><div style="margin-top:12px"><button class="btn sm" id="micreload">${ic("refresh")} ${t("Zkusit znovu", "Try again")}</button></div></div>`;
  const state = M.applied ? (M.bypass ? ["warn", t("Preset je v OBS, ale teď je vypnutý (porovnání)", "The preset is in OBS but currently off (comparison)")] : ["ok", t("Preset je v OBS zapnutý", "The preset is on in OBS")]) : ["", t("V OBS zatím žádný preset není", "No preset in OBS yet")];
  const slider = (f) =>
    f.type === "bool"
      ? `<label class="check" style="grid-column:1/-1"><input type="checkbox" data-mic="${f.key}" ${mv[f.key] ? "checked" : ""} /><span><b>${esc(t(f.cs, f.en))}</b></span></label>`
      : `<div><label class="f">${esc(t(f.cs, f.en))} <b data-micval="${f.key}">${mv[f.key]} ${f.unit}</b></label><input type="range" data-mic="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}" value="${mv[f.key]}" />${f.hintCs ? `<p class="muted small">${esc(t(f.hintCs, f.hintEn))}</p>` : ""}</div>`;
  const seg = [
    ["preset", "sliders", t("Preset", "Preset")],
    ["mine", "star", `${t("Moje presety", "My presets")} (${P.mine.length}/${P.max})`],
    ["community", "globe", t("Komunitní", "Community")],
    ["help", "info", t("Jak to vyzkoušet", "How to try it")],
  ];
  const body = {
    preset: `<div class="card ${M.applied && !M.bypass ? "glow" : ""}">
    <div class="row sp"><h2 style="margin:0">${chip("sliders")}${t("Preset", "Preset")}<span class="tag ${state[0] === "ok" ? "ok" : ""}"><span class="dot ${state[0]}"></span>${state[1]}</span></h2><button class="btn sm ghost" id="micreload">${ic("refresh")} ${t("Obnovit", "Refresh")}</button></div>
    <h3 style="margin-top:18px">1 · ${t("Vyber preset", "Pick a preset")}</h3>
    <div class="presets">${M.presets.map((p) => `<button class="preset ${p.key === mpreset ? "sel" : ""}" data-micpreset="${p.key}"><b>${esc(t(p.cs, p.en))}</b><span class="muted small">${esc(t(p.descCs, p.descEn))}</span></button>`).join("")}${P.mine.map(presetBtn).join("")}</div>
    <div class="note" style="margin-top:14px"><span>${ic("info")}</span><span><b>${t("Právě v OBS:", "Right now in OBS:")}</b> ${M.applied ? (M.bypass ? t("preset Assistenta je přepnutý do „bez presetu“", "the Assistant preset is bypassed") : t("preset Assistenta je zapnutý", "the Assistant preset is on")) : t("preset Assistenta je vypnutý", "the Assistant preset is off")} · ${t(`tvoje vlastní filtry: ${M.othersOn} zapnutých z ${M.others}`, `your own filters: ${M.othersOn} of ${M.others} on`)}<br /><span class="muted small">${t("Assistent po startu sám nic nepřepíná. Změní se to jen tlačítky „Použít v OBS“ a „Vrátit zpět“.", "The Assistant never changes anything by itself at startup. Only the “Apply in OBS” and “Revert” buttons change it.")}</span></span></div>
    <h3 style="margin-top:20px">2 · ${t("Dolaď si ho", "Fine-tune it")}</h3>
    <div class="sliders">${M.fields.map(slider).join("")}</div>
    <label class="check" style="margin-top:12px"><input type="checkbox" id="micothers" ${M.disableOthers ? "checked" : ""} /><span><b>${t("Vypnout moje ostatní filtry na mikrofonu", "Turn off my other microphone filters")}</b><br /><span class="muted small">${t(`Nesmažou se, jen se vypnou, ať se úpravy nesčítají. Teď jich tam máš: ${M.others}.`, `They aren't deleted, just turned off so effects don't stack. You have ${M.others} there now.`)}</span></span></label>
    <h3 style="margin-top:20px">3 · ${t("Použij a poslechni si", "Apply and listen")}</h3>
    <div class="row" style="gap:8px">
      <button class="btn primary" id="micapply">${ic("check")} ${M.applied ? t("Uložit změny do OBS", "Save changes to OBS") : t("Použít v OBS", "Apply in OBS")}</button>
      <button class="btn ${M.monitoring ? "gold" : ""}" id="micmon">${ic("headphones")} ${M.monitoring ? t("Vypnout poslech", "Stop listening") : t("Poslech ve sluchátkách", "Listen in headphones")}</button>
      <button class="btn" id="micab" ${M.applied ? "" : "disabled"}>${M.bypass ? t("Zapnout preset", "Turn preset on") : t("Porovnat: bez presetu", "Compare: without preset")}</button>
      <button class="btn danger" id="micrevert" ${M.applied ? "" : "disabled"}>${t("Vrátit zpět", "Revert")}</button>
    </div>
    <p class="muted small" style="margin-top:10px">${M.applied ? t("Posuvníky teď mění zvuk v OBS hned, jak s nimi pohneš.", "The sliders now change the sound in OBS as you move them.") : t("Dokud nedáš „Použít v OBS“, v OBS se nic nemění.", "Nothing changes in OBS until you click “Apply in OBS”.")}</p>
  </div>`,
    mine: tabPresets("mine"),
    community: tabPresets("community"),
    help: `<div class="card">
    <h2>${chip("bulb", "gold")}${t("Jak si to vyzkoušet", "How to try it")}</h2>
    <ol class="steps">
      <li>${t("Nasaď si sluchátka a klikni „Poslech ve sluchátkách“. Uslyšíš svůj mikrofon přes OBS.", "Put on headphones and click “Listen in headphones”. You'll hear your microphone through OBS.")}</li>
      <li>${t("Klikni „Použít v OBS“ a mluv. Posuvníky mění zvuk hned.", "Click “Apply in OBS” and talk. The sliders change the sound right away.")}</li>
      <li>${t("Tlačítkem „Porovnat“ přepínáš mezi zvukem bez presetu a s ním.", "Use “Compare” to switch between the sound without and with the preset.")}</li>
      <li>${t("Nelíbí se? „Vrátit zpět“ smaže jen filtry od TejBota a zapne ty tvoje. Mikrofon bude jako předtím.", "Don't like it? “Revert” removes only TejBot's filters and turns yours back on. The microphone is as before.")}</li>
    </ol>
    <div class="note">${ic("alert")}<span>${t("Pozor při živém vysílání: změny jdou rovnou do streamu. Zkoušej raději mimo stream, nebo si pusť nahrávání a poslechni si záznam. Když poslech neslyšíš, nastav v OBS Nastavení → Zvuk → Zařízení pro odposlech.", "Careful when live: changes go straight to the stream. Rather try it off stream, or record and listen back. If you can't hear the monitoring, set OBS Settings → Audio → Monitoring Device.")}</span></div>
    <p class="muted small" style="margin-top:10px">${t("Filtry najdeš v OBS: pravým tlačítkem na mikrofon → Filtry. Začínají slovem TejBot. Presety jsou výchozí bod, konečný zvuk záleží na místnosti, vzdálenosti od mikrofonu a zisku na zvukovce.", "Find the filters in OBS: right-click the microphone → Filters. They start with TejBot. Presets are a starting point; the final sound depends on your room, mic distance and interface gain.")}</p>
  </div>`,
  }[msub];
  return `${head}${micInput()}<div class="seg">${seg.map(([k, i, n]) => `<button data-msub="${k}" class="${k === msub ? "on" : ""}">${ic(i)}${n}</button>`).join("")}</div>${body}`;
}

function presetBtn(p) {
  const meta = [p.mine ? (p.public ? t("tvůj, veřejný", "yours, public") : t("tvůj, soukromý", "yours, private")) : p.author, catName(p.category), p.microphone, !p.mine && p.uses ? `${t("použito", "used")} ${p.uses}×` : ""].filter(Boolean).map(esc).join(" · ");
  return `<button class="preset ${`p:${p.id}` === mpreset ? "sel" : ""}" data-mypreset="${esc(p.id)}"><b>${p.mine ? "★ " : ""}${esc(p.name)}</b><span class="muted small">${meta}</span></button>`;
}
function tabPresets(part) {
  const own = ownPreset();
  const full = P.mine.length >= P.max;
  const catSel = (id, val, any) => `<select id="${id}">${any ? `<option value="">${t("Všechny kategorie", "All categories")}</option>` : ""}${CATS().map(([k, n]) => `<option value="${k}" ${k === val ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  if (part === "mine")
    return `<div class="card">
    <h2>${chip("star", "gold")}${t("Moje presety", "My presets")} <span class="tag">${P.mine.length}/${P.max}</span></h2>
    <p class="muted small">${t("Ulož si, co máš teď nastavené na posuvnících. Výchozí presety zůstanou, jak jsou. Presety se ukládají k tvému kanálu na webu, takže je máš i na jiném počítači.", "Save what you have on the sliders right now. The built-in presets stay as they are. Presets are stored with your channel on the website, so you have them on other computers too.")}</p>
    ${P.error ? `<p class="error">${esc(P.error)}</p>` : ""}
    ${
      P.mine.length
        ? `<ul class="clips" style="margin-top:10px">${P.mine
            .map(
              (p) => `<li><span><b>${esc(p.name)}</b> <span class="tag ${p.public ? "gold" : ""}">${p.public ? t("veřejný", "public") : t("soukromý", "private")}</span><br /><span class="muted small">${[catName(p.category), p.microphone].filter(Boolean).map(esc).join(" · ")}${p.public ? ` · ${t("použito", "used")} ${p.uses}×` : ""}</span></span>
              <span class="row" style="gap:6px"><button class="btn sm" data-mypreset="${esc(p.id)}">${t("Načíst", "Load")}</button><button class="btn sm ghost" data-pubtoggle="${esc(p.id)}">${p.public ? t("Skrýt", "Make private") : t("Zveřejnit", "Publish")}</button><button class="btn sm icon danger" data-pdel="${esc(p.id)}" title="${t("Smazat", "Delete")}">${ic("trash")}</button></span></li>`
            )
            .join("")}</ul>`
        : P.loaded ? `<div class="empty">${chip("star", "gold")}<p>${t("Zatím žádný.", "None yet.")}</p></div>` : `<p class="muted" style="margin-top:8px">${t("Načítám…", "Loading…")}</p>`
    }
    <h3 style="margin-top:18px">${own ? t(`Uložit nastavení (teď máš načtený „${esc(own.name)}“)`, `Save settings (you have “${esc(own.name)}” loaded)`) : t("Uložit současné nastavení jako preset", "Save the current settings as a preset")}</h3>
    <div class="two">
      <div><label class="f">${t("Název", "Name")}</label><input type="text" id="pname" maxlength="40" value="${esc(pform.name)}" placeholder="${t("např. Večerní stream", "e.g. Evening stream")}" /></div>
      <div><label class="f">${t("Mikrofon (nepovinné)", "Microphone (optional)")}</label><input type="text" id="pmic" maxlength="60" value="${esc(pform.microphone)}" placeholder="${t("např. Rode NT1-A, Shure SM7B", "e.g. Rode NT1-A, Shure SM7B")}" /></div>
      <div><label class="f">${t("Kategorie", "Category")}</label>${catSel("pcat", pform.category, false)}</div>
      <div><label class="check" style="margin-top:20px"><input type="checkbox" id="ppublic" ${pform.public ? "checked" : ""} /><span><b>${t("Veřejný", "Public")}</b> <span class="muted small">${t("najdou ho i ostatní streameři", "other streamers can find it")}</span></span></label></div>
    </div>
    <div class="row" style="gap:8px;margin-top:14px">
      ${own ? `<button class="btn primary" id="poverwrite">${t(`Přepsat „${esc(own.name)}“`, `Overwrite “${esc(own.name)}”`)}</button>` : ""}
      <button class="btn ${own ? "" : "primary"}" id="psave" ${full ? "disabled" : ""}>${ic("plus")} ${t("Uložit jako nový", "Save as new")}</button>
      ${full ? `<span class="muted small">${t("Máš plno (3/3). Některý smaž, nebo načti a přepiš.", "You're full (3/3). Delete one, or load and overwrite it.")}</span>` : ""}
    </div>
  </div>`;
  return `<div class="card">
    <h2>${chip("globe", "cyan")}${t("Komunitní presety", "Community presets")}</h2>
    <p class="muted small">${t("Veřejné presety streamerů, i tvoje (★). Hledej podle názvu nebo mikrofonu. Načtený preset si dolaď na záložce Preset a ulož jako svůj.", "Public presets from streamers, yours included (★). Search by name or microphone. Fine-tune a loaded preset on the Preset tab and save it as yours.")}</p>
    <div class="row" style="margin-top:12px;flex-wrap:nowrap">
      <div style="flex:1.4"><input type="text" id="pq" maxlength="60" value="${esc(pq)}" placeholder="${t("Hledat název nebo mikrofon (např. SM7B)", "Search name or microphone (e.g. SM7B)")}" /></div>
      <div style="flex:1">${catSel("pqcat", pcat, true)}</div>
      <button class="btn" id="psearch" ${P.loading ? "disabled" : ""}>${ic("search")} ${t("Hledat", "Search")}</button>
    </div>
    ${
      P.list.length
        ? `<div class="presets" style="margin-top:14px">${P.list.map(presetBtn).join("")}</div>`
        : P.loaded ? `<div class="empty">${chip("globe", "cyan")}<p>${t("Nic nenalezeno. Buď první, kdo sem dá svůj preset.", "Nothing found. Be the first to share yours.")}</p></div>` : ""
    }
  </div>`;
}

let ytS = null; // stav stránky „Zvuk pro YouTube“
let ytMsg = "";
let ytInfo = null; // co jde zjistit před instalací doplňku
let ytInst = null; // průběh instalace: { phase, pct, error }
let ytConfirm = false;
async function loadYt() {
  ytS = await tb.call("ytStatus");
  ytInfo = await tb.call("ytInstallInfo");
  render();
}
async function ytRun(closeObs) {
  ytConfirm = false;
  ytInst = { phase: "download", pct: 0 };
  render();
  await tb.call("ytInstall", closeObs);
  await loadYt();
}
const YT_ERR = () => ({
  streaming: t("OBS teď vysílá. Doplněk nainstaluj až po konci streamu.", "OBS is streaming right now. Install the plugin after the stream ends."),
  old_obs: t("Tvoje OBS je starší než 32.1, pro něj tu není vhodná verze doplňku. Otevři stránku doplňku a nainstaluj ho podle návodu.", "Your OBS is older than 32.1 and there is no suitable plugin version for it. Open the plugin page and install it from there."),
  obs_running: t("OBS ještě běží. Zavři ho a zkus to znovu.", "OBS is still running. Close it and try again."),
  close: t("OBS se nepodařilo zavřít. Zavři ho ručně a zkus to znovu.", "OBS could not be closed. Close it yourself and try again."),
  checksum: t("Stažený soubor nesedí s kontrolním součtem, nic se neinstalovalo.", "The downloaded file does not match its checksum, nothing was installed."),
  download: t("Stažení se nepovedlo. Zkontroluj internet a zkus to znovu.", "The download failed. Check your internet and try again."),
  installer: t("Instalace se nepovedla (možná je potřeba souhlas správce Windows). Zkus stránku doplňku.", "Installation failed (Windows may need administrator approval). Try the plugin page."),
  busy: t("Instalace už běží.", "An installation is already running."),
  platform: t("Instalace v aplikaci funguje jen ve Windows.", "In-app installation only works on Windows."),
});
function ytPluginCard(y) {
  const i = ytInfo || {};
  const page = `<button class="btn" id="ytplug">${ic("external")} ${t("Otevřít stránku doplňku", "Open the plugin page")}</button>`;
  if (ytInst && ytInst.phase !== "done" && ytInst.phase !== "error") {
    const ph = ["download", "verify", "close", "install", "restart"];
    const names = { download: t("Stažení z GitHubu", "Download from GitHub"), verify: t("Ověření souboru (kontrolní součet)", "File check (checksum)"), close: t("Zavření OBS", "Closing OBS"), install: t("Instalace do OBS…", "Installing into OBS…"), restart: t("Znovu spustit OBS", "Restarting OBS") };
    const at = ph.indexOf(ytInst.phase);
    return `<div class="stack">${ph.filter((k) => k !== "close" || at >= 2).map((k, n) => `<div class="row" style="gap:8px"><span class="${ph.indexOf(k) < at ? "ok" : ""}">${ph.indexOf(k) < at ? ic("check") : n + 1 + "."}</span><span class="${ph.indexOf(k) > at ? "muted" : ""}">${names[k]}${k === "download" && at === 0 ? ` ${ytInst.pct} %` : ""}</span></div>`).join("")}</div>`;
  }
  const err = ytInst && ytInst.phase === "error" ? `<p class="error" style="margin-top:8px">${esc(YT_ERR()[ytInst.error] || "")}</p>` : "";
  if (y && y.plugin) {
    return `<p class="ok">${ic("check")} ${t("Doplněk Multiple RTMP outputs je nainstalovaný.", "The Multiple RTMP outputs plugin is installed.")}</p>
    <p class="muted small" style="margin-top:6px">${t("V OBS se objeví panel „Multiple output“. Přidej v něm výstup pro YouTube (klíč a zvuková stopa 2) – návod níže.", "A “Multiple output” dock appears in OBS. Add an output for YouTube there (key and audio track 2) – see the steps below.")}</p>
    ${i.supported ? `<div class="row" style="margin-top:8px"><button class="btn sm gh" id="ytuninst">${t("Odinstalovat doplněk", "Uninstall the plugin")}</button></div>` : ""}${err}`;
  }
  if (!i.supported) return `<p class="soft">${t("Doplněk Multiple RTMP outputs v OBS nenalezen.", "The Multiple RTMP outputs plugin was not found in OBS.")}</p><div class="row" style="margin-top:8px">${page}</div>`;
  if (ytConfirm) {
    return `<h3 style="margin:0 0 6px">${t("Zavři OBS a nainstaluj", "Close OBS and install")}</h3><p class="soft">${t("OBS teď běží. Pro instalaci se musí zavřít, jinak se doplněk nenačte. Windows se může zeptat na souhlas správce.", "OBS is running. It has to be closed for the installation, otherwise the plugin will not load. Windows may ask for administrator approval.")}</p>
    <div class="row" style="margin-top:10px"><button class="btn primary" id="ytgo">${t("Zavřít OBS a nainstalovat", "Close OBS and install")}</button><button class="btn gh" id="ytcancel">${t("Zrušit", "Cancel")}</button></div>`;
  }
  const note = i.tooOld ? YT_ERR().old_obs : i.streaming ? YT_ERR().streaming : "";
  return `<p class="soft">${t("Doplněk Multiple RTMP outputs v OBS nenalezen.", "The Multiple RTMP outputs plugin was not found in OBS.")}${i.build ? ` <span class="muted">(${t("nabídnu verzi", "version offered")} ${esc(i.build)}${i.obsVersion ? `, OBS ${esc(i.obsVersion)} ✓` : ""})</span>` : ""}</p>
  ${note ? `<p class="warn" style="margin-top:6px">${esc(note)}</p>` : ""}${err}
  <div class="row" style="margin-top:8px">${!i.tooOld && !i.streaming ? `<button class="btn primary" id="ytinst">${ic("download")} ${t("Nainstalovat doplněk", "Install the plugin")}</button>` : ""}${page}</div>`;
}
function tabYtAudio() {
  const y = ytS;
  const ex = new Set(y ? y.exclude : []);
  const list = !y
    ? `<p class="muted">${t("Načítám…", "Loading…")}</p>`
    : !y.connected
      ? `<p class="soft">${t("OBS není připojené. Připoj ho v Nastavení a OBS.", "OBS is not connected. Connect it in Settings & OBS.")}</p>`
      : `<div class="stack">${y.inputs.map((i, n) => `<label class="check"><input type="checkbox" data-ytx="${n}" ${ex.has(i.name) ? "checked" : ""} /><span><b>${esc(i.name)}</b></span></label>`).join("") || `<p class="muted">${t("V OBS nejsou žádné zdroje zvuku.", "There are no audio sources in OBS.")}</p>`}</div>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="ytapply">${ic("check")} ${t("Nastavit zvukové stopy v OBS", "Set up audio tracks in OBS")}</button></div>
      ${ytMsg ? `<p class="muted small" style="margin-top:8px">${esc(ytMsg)}</p>` : ""}`;
  const plug = ytPluginCard(y);
  return `<div class="head"><h1>${t("Zvuk pro YouTube", "Sound for YouTube")}</h1><p class="muted">${t("YouTube blokuje cizí hudbu. Vyber, co se nemá dostat na YouTube – Kick a Twitch dál uslyší všechno.", "YouTube blocks other people's music. Pick what must not reach YouTube – Kick and Twitch still hear everything.")}</p></div>
  <div class="card"><h2>${chip("music")}${t("Co nemá jít na YouTube", "What must not go to YouTube")}</h2>
    <p class="soft">${t("Typicky hudba (Spotify), písničky od diváků, Media share a hlasové oznámení.", "Typically music (Spotify), viewer song requests, Media share and spoken alerts.")}</p>${list}</div>
  <div class="card"><h2>${chip("radio")}${t("Doplněk do OBS", "OBS plugin")}</h2>${plug}
    <ol class="soft" style="margin:10px 0 0 18px"><li>${t("Stáhni a nainstaluj doplněk Multiple RTMP outputs (stránka se otevře).", "Download and install the Multiple RTMP outputs plugin (the page opens).")}</li><li>${t("Restartuj OBS – objeví se panel „Multiple output“.", "Restart OBS – a “Multiple output” dock appears.")}</li><li>${t("Přidej výstup pro YouTube, vlož klíč a v něm vyber zvukovou stopu 2.", "Add an output for YouTube, paste the key and choose audio track 2 in it.")}</li><li>${t("V multistreamu v Assistentovi YouTube vypni. Doplněk ho pak pošle sám, i s tím zvukem bez hudby, a Assistent dál posílá Kick a Twitch. Kdyby YouTube zůstal zapnutý i tady, dostal by stream dvakrát.", "Turn YouTube off in the Assistent multistream. The plugin then sends it by itself, with the sound without music, and the Assistent keeps sending Kick and Twitch. If YouTube stayed on here too, it would get the stream twice.")}</li></ol></div>`;
}

function tabMusic() {
  const m = S.config.music;
  const src = [
    ["spotify", "Spotify"],
    ["apple", "Apple Music"],
    ["browser", t("Prohlížeč (YouTube, SoundCloud a další weby)", "Browser (YouTube, SoundCloud and other sites)")],
    ["other", t("Ostatní aplikace (přehrávače videa, hry…)", "Other apps (video players, games…)")],
  ];
  const tr = S.track;
  return `<div class="head"><h1>${t("Hudba ve streamu", "Music on stream")}</h1><p class="muted">${t("Widget „Co poslouchám“ ve streamu ukazuje skladbu, která ti zrovna hraje.", "The “Listening to” stream widget shows the track you're playing.")}</p></div>
  ${!S.musicAvailable ? `<div class="card warnc"><p class="soft">${S.platform === "linux" ? t("Na Linuxu je potřeba program playerctl. Nainstaluj ho (např. sudo apt install playerctl) a aplikaci spusť znovu.", "On Linux this needs the playerctl program. Install it (e.g. sudo apt install playerctl) and restart the app.") : t("Na tomhle systému zjišťování hudby nefunguje.", "Music detection isn't available on this system.")}</p></div>` : ""}
  <div class="card ${m.enabled ? "glow" : ""}">
    <h2>${chip("music")}${t("Widget „Co poslouchám“", "“Listening to” widget")}</h2>
    <label class="check"><input type="checkbox" id="musicon" ${m.enabled ? "checked" : ""} /><span><b>${t("Posílat do streamu, co poslouchám", "Send what I'm listening to to the stream")}</b><br /><span class="muted small">${t("Na web jde jen název skladby, interpret, název aplikace, malý obal a čas skladby.", "Only the track title, artist, app name, a small cover picture and the track time go to the website.")}</span></span></label>
    <h3 style="margin-top:16px">${t("Odkud se smí hudba brát", "Allowed sources")}</h3>
    ${src.map(([k, n]) => `<label class="check"><input type="checkbox" data-src="${k}" ${m.sources[k] ? "checked" : ""} /><span>${n}</span></label>`).join("")}
    <p class="muted small" style="margin-top:6px">${t("Prohlížeč ukáže cokoli, co v něm hraje se zvukem, tedy i video. Když to nechceš, nech zapnuté jen Spotify a Apple Music.", "The browser shows anything playing with sound, including videos. If you don't want that, keep only Spotify and Apple Music on.")}</p>
  </div>
  <div class="card">
    <h2>${chip("headphones", "cyan")}${t("Právě teď", "Right now")}</h2>
    <p style="font-size:15px">${tr ? `<b>${esc(tr.title)}</b>${tr.artist ? ` <span class="soft">· ${esc(tr.artist)}</span>` : ""}${tr.app ? ` <span class="tag">${esc(tr.app)}</span>` : ""}` : `<span class="muted">${t("Nic nehraje.", "Nothing is playing.")}</span>`}</p>
    <p class="muted small" style="margin-top:10px">${t("Odkaz na widget do OBS najdeš na webu:", "Find the OBS widget link on the website:")} <a data-open="/dashboard/${esc(S.config.channel.id)}/assistant">${t("Aplikace do PC", "Desktop app")}</a></p>
  </div>`;
}

function tabSettings() {
  return `<div class="head"><h1>${t("Nastavení a OBS", "Settings & OBS")}</h1><p class="muted">${t("Připojení k OBS, spouštění, jazyk, aktualizace a propojení s kanálem. Složku s klipy najdeš v Klipech.", "OBS connection, startup, language, updates and the channel link. The clips folder is under Clips.")}</p></div>
  ${obsConnCard()}
  <div class="card">
    <h2>${chip("settings")}${t("Aplikace", "App")}</h2>
    <label class="check"><input type="checkbox" id="autostart" ${S.config.autostart ? "checked" : ""} /><span>${t("Spouštět po zapnutí počítače (schovaná u hodin)", "Start when the computer starts (hidden in the tray)")}</span></label>
    <div class="field" style="margin-top:10px;max-width:260px"><label class="f">${t("Jazyk", "Language")}</label><select id="langsel">${LANG_LIST.map(([l, n]) => `<option value="${l}" ${S.config.lang === l ? "selected" : ""}>${n}</option>`).join("")}</select></div>
  </div>
  <div class="card">
    <div class="row sp"><h2 style="margin:0">${chip("download", "cyan")}${t("Aktualizace", "Updates")} <span class="tag">v${esc(S.version)}</span></h2>
      ${
        S.update.status === "ready"
          ? `<button class="btn primary" id="installupdate">${ic("download")} ${t("Nainstalovat verzi", "Install version")} ${esc(S.update.version)}</button>`
          : `<button class="btn" id="checkupdate" ${S.update.status === "checking" || S.update.status === "downloading" ? "disabled" : ""}>${ic("refresh")} ${t("Zkontrolovat aktualizace", "Check for updates")}</button>`
      }
    </div>
    <p class="${S.update.status === "error" ? "error" : "muted small"}" style="margin-top:10px">${
      {
        idle: t("Aplikace se aktualizuje i sama, při spuštění a pak každých 6 hodin.", "The app also updates itself, on launch and then every 6 hours."),
        checking: t("Hledám novou verzi…", "Looking for a new version…"),
        none: t("Máš nejnovější verzi.", "You have the latest version."),
        downloading: `${t("Stahuji verzi", "Downloading version")} ${esc(S.update.version)}… ${S.update.percent} %`,
        ready: t("Nová verze je stažená. Aplikace se při instalaci na chvilku zavře a sama znovu spustí.", "The new version is downloaded. The app closes briefly during install and restarts itself."),
        error: `${t("Aktualizace se nepovedla", "Update failed")}: ${esc(S.update.error)}`,
      }[S.update.status]
    }</p>
  </div>
  <div class="card">
    <h2>${chip("crown", "gold")}${t("Kanál", "Channel")}</h2>
    <div class="row sp"><span><b>${esc(S.config.channel.name)}</b> ${PREM() ? `<span class="tag gold">${ic("crown")} Premium</span>` : `<span class="tag">${t("Zdarma", "Free")}</span>`}</span>
    <span class="row"><button class="btn" data-open="/dashboard/${esc(S.config.channel.id)}/assistant">${ic("external")} ${t("Otevřít web", "Open the website")}</button><button class="btn danger" id="unpair">${ic("power")} ${t("Odpojit aplikaci", "Disconnect the app")}</button></span></div>
  </div>
  <div class="card">
    <h2>${chip("trash", "red")}${t("Odinstalovat", "Uninstall")}</h2>
    <p class="soft">${t("Odstraní aplikaci z počítače i s jejím nastavením a odpojí tenhle počítač od kanálu. Tvoje klipy zůstanou ve složce, kde jsou.", "Removes the app and its settings from this computer and disconnects it from the channel. Your clips stay in their folder.")}</p>
    <div style="margin-top:12px"><button class="btn danger" id="uninstall">${ic("trash")} ${t("Odinstalovat Tejbot Assistent", "Uninstall Tejbot Assistent")}</button></div>
  </div>`;
}

let updLater = "";
function updBanner() {
  if (!S.update || S.update.status !== "ready" || updLater === S.update.version) return "";
  return `<div class="updbar"><span>${ic("download")} ${t("Je tu nová verze", "A new version is available")} <b>${esc(S.update.version)}</b></span><span class="row"><button class="btn sm primary" id="updnow">${t("Nainstalovat a restartovat", "Install and restart")}</button><button class="btn sm gh" id="updlater">${t("Později", "Later")}</button></span></div>`;
}

function render() {
  if (!S) return;
  document.documentElement.lang = S.config.lang;
  if (S.web === "unpaired") return paint(screenPair()), bind();
  if (S.web === "offline" || S.web === "unknown") return paint(screenOffline()), bind();
  if (!S.config.setupDone) return paint(screenSetup()), bind();
  const body = !PREM() && PREM_TABS.includes(tab) ? lockedTab(tab) : ({ home: tabHome, stream: tabStream, clips: tabClips, obs: tabObsLinks, mic: tabMic, music: tabMusic, ytaudio: tabYtAudio, controls: tabControls, settings: tabSettings }[tab] || tabHome)();
  const ch = S.config.channel;
  // překreslení nesmí okno posunout nahoru (třeba po uložení)
  const prevMain = document.querySelector(".main");
  const keep = prevMain && render.tab === tab ? prevMain.scrollTop : 0;
  render.tab = tab;
  const [oc, ol] = obsLabel();
  const items = NAV().flatMap(([, list]) => list);
  const cur = items.find(([k]) => k === tab);
  const at = Math.max(0, items.findIndex(([k]) => k === tab));
  const voiceOn = S.config.voice.enabled;
  paint(`<aside class="side">
    <div class="logo drag"><img src="icon.png" alt="" /><span>Tej<i>Bot</i><small>Assistent</small></span></div>
    <div class="chan">${ch.avatar ? `<img src="${esc(ch.avatar)}" alt="" />` : `<span class="ava">${esc((ch.name || "?").slice(0, 1).toUpperCase())}</span>`}<span style="min-width:0"><span class="nm" style="display:block">${esc(ch.name)}</span>${PREM() ? `<span class="pr">${ic("crown")} Premium</span>` : `<span class="pr free">${t("Zdarma", "Free")}</span>`}</span></div>
    <nav class="nav"><i class="glide" style="--i:${at}"></i>${items.map(([k, i, n]) => `<button data-tab="${k}" class="${k === tab ? "on" : ""}" title="${n}"><span class="ib">${ic(i)}</span><span>${n}</span>${!PREM() && PREM_TABS.includes(k) ? `<span class="navlock" title="Premium">${ic("crown")}</span>` : ""}${k === "settings" && !S.obs.connected ? `<span class="badge dot warn" title="${t("OBS není připojené", "OBS isn't connected")}"></span>` : ""}</button>`).join("")}</nav>
    <div class="foot">
      <div class="conn"><span class="dot ${oc}"></span>OBS<b>${ol}</b></div>
      <div class="conn"><span class="dot ok"></span>TejBot<b>${t("Připojeno", "Connected")}</b></div>
      ${voiceOn ? `<div class="conn"><span class="dot ${S.voice.status === "listening" ? "ok" : "warn"}"></span>${t("Hlas", "Voice")}<b>${voiceLabel()[0] === "ok" ? t("Poslouchám", "Listening") : t("připravuji", "starting")}</b></div>` : ""}
    </div>
  </aside><div class="mainwrap"><div class="topbar drag"><span class="crumb"><b>${cur ? cur[2] : ""}</b></span></div>${updBanner()}<main class="main"><div class="page" id="pg-${tab}">${body}</div></main></div>`);
  if (keep && document.querySelector(".main").scrollTop !== keep) document.querySelector(".main").scrollTop = keep;
  bind();
  paintRelay({});
  drawSpark();
}

// ---------------------------------------------------------------- překreslení bez blikání
// Okno se nepřepisuje celé (to restartovalo animaci stránky a náhledy klipů = problikávání),
// ale porovná se se starým a změní se jen to, co je jinak.
const sig = (n) => (n.nodeType !== 1 ? `#${n.nodeType}` : `${n.tagName}#${n.id}|${n.getAttribute("type") || ""}|${[...n.attributes].map((a) => a.name).filter((x) => x.startsWith("data-")).sort().join(",")}`);
function syncAttrs(a, b) {
  for (const at of [...a.attributes]) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
  for (const at of [...b.attributes]) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
}
function morph(from, to) {
  const a = [...from.childNodes];
  const b = [...to.childNodes];
  for (let i = 0; i < b.length; i++) {
    const nb = b[i];
    const na = a[i];
    if (!na) {
      from.appendChild(nb);
      continue;
    }
    if (sig(na) !== sig(nb)) {
      from.replaceChild(nb, na);
      continue;
    }
    if (na.nodeType !== 1) {
      if (na.nodeValue !== nb.nodeValue) na.nodeValue = nb.nodeValue;
      continue;
    }
    // stejné video (náhled klipu) nechat být, jinak by se znovu načítalo
    if (na.tagName === "VIDEO" && na.getAttribute("src") === nb.getAttribute("src")) continue;
    const focused = na === document.activeElement;
    const selVal = na.tagName === "SELECT" ? ((nb.querySelector("option[selected]") || nb.querySelector("option") || {}).value ?? "") : null;
    syncAttrs(na, nb);
    if (na.tagName === "INPUT" && !focused) {
      if (na.type === "checkbox" || na.type === "radio") na.checked = nb.hasAttribute("checked");
      else if (na.value !== (nb.getAttribute("value") || "")) na.value = nb.getAttribute("value") || "";
    }
    morph(na, nb);
    if (selVal !== null && !focused && na.value !== selVal) na.value = selVal;
  }
  for (let i = a.length - 1; i >= b.length; i--) if (a[i].parentNode === from) from.removeChild(a[i]);
}
function paint(html) {
  const tpl = document.createElement("div");
  tpl.innerHTML = html;
  morph($app, tpl);
}

// ---------------------------------------------------------------- klikání

// posluchač se přidá jen jednou (prvky, které překreslení nechá, ho už mají)
const BOUND = new WeakMap();
const on = (sel, ev, fn) =>
  document.querySelectorAll(sel).forEach((el) => {
    const key = `${ev} ${sel}`;
    let set = BOUND.get(el);
    if (!set) BOUND.set(el, (set = new Set()));
    if (set.has(key)) return;
    set.add(key);
    el.addEventListener(ev, (e) => fn(el, e));
  });
const apply = (s) => {
  S = s;
  render();
};

async function openTab(k) {
  tab = k;
  // staré názvy stránek (odkazy, zkratky) → nové
  if (k === "cmds" || k === "voice") {
    csub = k === "voice" ? "voice" : "hotkeys";
    k = tab = "controls";
  }
  if (k === "controls") cmds = S.config.commands.map((c) => ({ ...c }));
  if (k === "controls" || k === "obs" || k === "mic") lists = await tb.call("obsLists");
  // Premium: na stránce Vysílání se živá čísla serveru aktualizují každých pár vteřin
  if (PREM()) {
    const watch = k === "stream" || (k === "home" && S.multi.enabled && S.multi.via === "server");
    void tb.call("relayWatch", watch);
    if (watch) void tb.call("relayStats").then((st) => (paintRelay(st), tab === "home" && render()));
  }
  if (k === "ytaudio") void loadYt();
  if (k === "stream" && !upTest.kbps) void tb.call("obsBitrate").then((kb) => ((upTest.kbps = kb), render()));
  if (k === "mic") {
    void loadMic();
    void loadPresets();
  }
  render();
}

const PAIR_ERRORS = () => ({
  code: t("Kód neplatí. Vytvoř na webu nový (platí 10 minut).", "The code isn't valid. Create a new one on the website (valid 10 minutes)."),
  limit: t("Kanál už má spárovaných 5 počítačů. Některý na webu odpoj.", "The channel already has 5 paired computers. Disconnect one on the website."),
  rate: t("Moc pokusů. Zkus to za pár minut.", "Too many attempts. Try again in a few minutes."),
  offline: t("Nejde se připojit k TejBotu. Zkontroluj internet.", "Can't reach TejBot. Check your internet."),
});

function keyName(e) {
  const c = e.code;
  if (/^Key[A-Z]$/.test(c)) return c.slice(3);
  if (/^Digit\d$/.test(c)) return c.slice(5);
  if (/^F\d{1,2}$/.test(c)) return c;
  if (/^Numpad\d$/.test(c)) return `num${c.slice(6)}`;
  return { Space: "Space", Enter: "Enter", Tab: "Tab", Insert: "Insert", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Minus: "-", Equal: "=", Comma: ",", Period: ".", Slash: "/", Semicolon: ";", NumpadAdd: "numadd", NumpadSubtract: "numsub", NumpadMultiply: "nummult", NumpadDivide: "numdiv", NumpadDecimal: "numdec" }[c] || "";
}

function bind() {
  on("[data-tab]", "click", (el) => openTab(el.dataset.tab));
  on("[data-csub]", "click", (el) => {
    csub = el.dataset.csub;
    render();
  });
  // multistream
  const multiSave = async (patch) => {
    const r = await tb.call("multiSave", patch);
    if (!r.ok) toast(r);
    apply(r.state);
  };
  on("#multion", "change", (el) => multiSave({ enabled: el.checked }));
  on("[data-via]", "click", (el) => multiSave({ via: el.dataset.via }));
  on("[data-relay]", "click", async (el) => {
    const a = el.dataset.relay;
    if (a === "ticket") return tb.call("openSite", "/podpora");
    const r = await tb.call(a === "pc" ? "relayUsePc" : "relayRetry");
    if (r && r.state) apply(r.state);
  });
  on("[data-plat]", "change", (el) => multiSave({ targets: { [el.dataset.plat]: { on: el.checked } } }));
  on("[data-keyopen]", "click", (el) => {
    keyOpen = keyOpen === el.dataset.keyopen ? "" : el.dataset.keyopen;
    render();
  });
  on("[data-keysave]", "click", async (el) => {
    const k = el.dataset.keysave;
    const key = (document.getElementById(`key-${k}`) || {}).value || "";
    const srv = document.getElementById(`srv-${k}`);
    const had = S.multi.targets[k].hasKey;
    keyOpen = "";
    // nově vložený klíč platformu rovnou zapne
    await multiSave({ targets: { [k]: { key, server: srv ? srv.value : undefined, ...(key.trim() && !had ? { on: true } : {}) } } });
  });
  on("[data-keyclear]", "click", async (el) => {
    keyOpen = "";
    await multiSave({ targets: { [el.dataset.keyclear]: { clear: true, on: false } } });
  });
  on("#uptest", "click", async () => {
    upTest = { ...upTest, running: true, error: "" };
    render();
    const r = await tb.call("uploadTest");
    upTest = r.ok ? { running: false, mbps: r.mbps, kbps: r.kbps, error: "" } : { ...upTest, running: false, error: r.message };
    apply(r.state);
  });
  on("[data-open]", "click", (el) => tb.call("openSite", el.dataset.open));
  on("[data-run]", "click", (el) => tb.call("run", el.dataset.run, ""));
  on("[data-show]", "click", (el) => tb.call("showClip", el.dataset.show));
  on("[data-play]", "click", (el) => openPlayer(el.dataset.play));
  on("[data-trash]", "click", async (el) => {
    if (!(await ask(t("Smazat klip?", "Delete the clip?"), t("Klip se přesune do koše, odkud ho jde vrátit.", "The clip moves to the bin, where you can restore it."), t("Smazat", "Delete"), true))) return;
    const r = await tb.call("trashClip", el.dataset.trash);
    if (!r.ok) toast(r);
  });
  on("#refresh", "click", () => tb.call("refresh"));
  on("#langmini", "change", async (el) => apply(await tb.call("saveSettings", { lang: el.value })));
  on("#unpair", "click", async () => {
    if (await ask(t("Odpojit aplikaci?", "Disconnect the app?"), t("Aplikace se odpojí od kanálu. Znovu ji spáruješ kódem z webu.", "The app disconnects from the channel. Pair it again with a code from the website."), t("Odpojit", "Disconnect"), true)) await tb.call("unpair");
  });

  // spárování
  const pair = async () => {
    const code = document.getElementById("code").value.trim();
    if (!code) return;
    document.getElementById("pair").disabled = true;
    const r = await tb.call("pair", code);
    pairError = r.ok ? "" : PAIR_ERRORS()[r.error] || t("Něco se nepovedlo, zkus to znovu.", "Something went wrong, try again.");
    apply(await tb.call("state"));
  };
  on("#pair", "click", pair);
  on("#code", "keydown", (_el, e) => e.key === "Enter" && pair());

  // složka s klipy
  on("#pickdir", "click", async () => {
    await tb.call("pickClipsDir");
    apply(await tb.call("state"));
  });
  on("#finish", "click", async () => apply(await tb.call("finishSetup")));

  // příkazy
  on("[data-cmd]", "change", (el) => {
    cmds[+el.dataset.cmd][el.dataset.k] = el.value;
    if (el.dataset.k === "action") render();
  });
  on("[data-cmd]", "input", (el) => (cmds[+el.dataset.cmd][el.dataset.k] = el.value));
  on("[data-key]", "focus", () => tb.call("hotkeysPause", true));
  on("[data-key]", "blur", () => tb.call("hotkeysPause", false));
  on("[data-key]", "keydown", (el, e) => {
    e.preventDefault();
    const i = +el.dataset.key;
    if (e.key === "Backspace" || e.key === "Delete" || e.key === "Escape") {
      if (e.key !== "Escape") el.value = cmds[i].hotkey = "";
      return el.blur();
    }
    const k = keyName(e);
    if (!k) return; // jen Ctrl / Alt / Shift samotné
    const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter(Boolean);
    if (!mods.length && !/^F\d/.test(k) && !/^num/.test(k)) return toast({ ok: false, message: t("Přidej Ctrl, Alt nebo Shift, nebo použij klávesu F1 až F24. Samotné písmeno by ti přestalo psát.", "Add Ctrl, Alt or Shift, or use F1–F24. A bare letter would stop typing.") });
    el.value = cmds[i].hotkey = [...mods, k].join("+");
    el.blur();
  });
  on("[data-test]", "click", (el) => tb.call("run", cmds[+el.dataset.test].action, cmds[+el.dataset.test].param));
  on("[data-del]", "click", (el) => {
    cmds.splice(+el.dataset.del, 1);
    render();
  });
  on("#addcmd", "click", () => {
    cmds.push({ id: "", name: "", phrase: "", hotkey: "", action: "clip", param: "" });
    render();
  });
  on("#savecmds", "click", async () => {
    S = await tb.call("saveCommands", cmds);
    cmds = S.config.commands.map((c) => ({ ...c }));
    render();
    toast({ ok: true, message: t("Příkazy uloženy.", "Commands saved.") });
  });

  // OBS
  on("#obsre", "click", () => tb.call("obsReconnect"));
  on("#obsauto", "click", async () => {
    const r = await tb.call("obsAutoSetup");
    if (r && r.state) apply(r.state);
    toast({ ok: !!(r && r.ok), message: (r && r.message) || t("Nepovedlo se.", "That didn't work.") });
  });
  on("#saveobs", "click", async () => {
    const pw = document.getElementById("obspw").value;
    apply(await tb.call("saveSettings", { obs: { url: document.getElementById("obsurl").value, ...(pw ? { password: pw } : {}) } }));
    toast({ ok: true, message: pw ? t("Heslo uloženo, připojuji se k OBS…", "Password saved, connecting to OBS…") : t("Uloženo, připojuji se k OBS…", "Saved, connecting to OBS…") });
    tb.call("obsReconnect");
  });
  on("#mic", "change", async (el) => {
    apply(await tb.call("saveSettings", { obs: { mic: el.value } }));
    if (tab === "mic") void loadMic();
  });
  on("#autoreplay", "change", async (el) => apply(await tb.call("saveSettings", { obs: { autoReplay: el.checked } })));
  on("#pngon", "change", async (el) => apply(await tb.call("saveSettings", { png: { enabled: el.checked } })));

  // hlas
  on("#voiceon", "change", async (el) => apply(await tb.call("saveSettings", { voice: { enabled: el.checked } })));
  on("#voicemic", "change", async (el) => apply(await tb.call("saveSettings", { voice: { deviceId: el.value } })));
  on("#voicewake", "change", async (el) => apply(await tb.call("saveSettings", { voice: { wakeWord: el.value } })));
  on("#voicewakeon", "change", async (el) => apply(await tb.call("saveSettings", { voice: { wake: el.checked } })));
  on("#voicestrict", "change", async (el) => apply(await tb.call("saveSettings", { voice: { strict: Number(el.value) } })));
  on("#voicecalib", "click", async () => apply(await tb.call("voiceCalibrate")));
  on("#voicetest", "click", async () => apply(await tb.call("voiceTest", !S.voice.test)));
  // mikrofon
  const micDo = async (name, ...args) => {
    toast(await tb.call(name, ...args));
    await loadMic();
  };
  // volby na stránce se pamatují i bez „Použít v OBS“ (po restartu zůstanou, jak je nastavíš)
  let micKeepT = 0;
  const micKeep = () => {
    clearTimeout(micKeepT);
    micKeepT = setTimeout(() => {
      const box = document.querySelector("#micothers");
      void tb.call("micSave", mpreset, mv, box ? box.checked : M && M.disableOthers);
    }, 300);
  };
  on("#micothers", "change", () => micKeep());
  const micLive = () => {
    if (!M || !M.applied) return;
    clearTimeout(micTimer);
    micTimer = setTimeout(() => void tb.call("micApply", mpreset, mv, false), 200);
  };
  on("#micreload", "click", () => void loadMic());
  on("[data-msub]", "click", (el) => {
    msub = el.dataset.msub;
    render();
  });
  on("[data-micpreset]", "click", (el) => {
    const p = M.presets.find((x) => x.key === el.dataset.micpreset);
    if (!p) return;
    mpreset = p.key;
    mv = { ...p.v };
    render();
    micKeep();
    micLive();
  });
  on("[data-mic]", "input", (el) => {
    const f = M.fields.find((x) => x.key === el.dataset.mic);
    mv[f.key] = f.type === "bool" ? el.checked : Number(el.value);
    mpreset = mpreset || "custom";
    const out = document.querySelector(`[data-micval="${f.key}"]`);
    if (out) out.textContent = `${mv[f.key]} ${f.unit}`;
    micKeep();
    micLive();
  });
  on("[data-mypreset]", "click", (el) => {
    const p = [...P.mine, ...P.list].find((x) => x.id === el.dataset.mypreset);
    if (!p) return;
    mpreset = `p:${p.id}`;
    mv = { ...mv, ...p.values };
    if (p.mine) pform = { name: p.name, category: p.category, microphone: p.microphone, public: p.public };
    else void tb.call("presetUsed", p.id);
    msub = "preset";
    render();
    micLive();
    toast({ ok: true, message: t(`Načteno: ${p.name}`, `Loaded: ${p.name}`) });
  });
  on("#pname", "input", (el) => (pform.name = el.value));
  on("#pmic", "input", (el) => (pform.microphone = el.value));
  on("#pcat", "change", (el) => (pform.category = el.value));
  on("#ppublic", "change", (el) => (pform.public = el.checked));
  on("#pq", "input", (el) => (pq = el.value));
  on("#pq", "keydown", (_el, e) => e.key === "Enter" && void loadPresets());
  on("#pqcat", "change", (el) => {
    pcat = el.value;
    void loadPresets();
  });
  on("#psearch", "click", () => void loadPresets());
  const presetSave = async (id) => {
    if (!pform.name.trim()) return toast({ ok: false, message: t("Napiš presetu název.", "Give the preset a name.") });
    const body = { ...pform, values: mv };
    const r = id ? await tb.call("presetUpdate", id, body) : await tb.call("presetCreate", body);
    toast(r);
    if (r.ok && !id && r.data && r.data.id) mpreset = `p:${r.data.id}`;
    await loadPresets();
  };
  on("#psave", "click", () => presetSave(""));
  on("#poverwrite", "click", () => {
    const own = ownPreset();
    if (own) void presetSave(own.id);
  });
  on("[data-pubtoggle]", "click", async (el) => {
    const p = P.mine.find((x) => x.id === el.dataset.pubtoggle);
    if (!p) return;
    const r = await tb.call("presetUpdate", p.id, { public: !p.public });
    toast(r.ok ? { ok: true, message: p.public ? t("Preset je teď soukromý.", "The preset is now private.") : t("Preset je teď veřejný.", "The preset is now public.") } : r);
    await loadPresets();
  });
  on("[data-pdel]", "click", async (el) => {
    const p = P.mine.find((x) => x.id === el.dataset.pdel);
    if (!p || !(await ask(t("Smazat preset?", "Delete the preset?"), t(`Preset „${p.name}“ se smaže i z webu.`, `The preset “${p.name}” is deleted from the website too.`), t("Smazat", "Delete"), true))) return;
    toast(await tb.call("presetDelete", p.id));
    if (mpreset === `p:${p.id}`) mpreset = "custom";
    await loadPresets();
  });
  on("#micapply", "click", () => micDo("micApply", mpreset, mv, document.querySelector("#micothers").checked));
  on("#micmon", "click", () => micDo("micMonitor", !M.monitoring));
  on("#micab", "click", () => micDo("micBypass", !M.bypass));
  on("#micrevert", "click", () => micDo("micRevert"));
  on("#voicelang", "change", async (el) => apply(await tb.call("saveSettings", { voice: { lang: el.value } })));

  // hudba
  const saveMusic = async () => {
    const sources = {};
    document.querySelectorAll("[data-src]").forEach((el) => (sources[el.dataset.src] = el.checked));
    apply(await tb.call("saveSettings", { music: { enabled: document.getElementById("musicon").checked, sources } }));
  };
  on("#musicon", "change", saveMusic);
  on("[data-src]", "change", saveMusic);

  // vysílání
  on("#golive", "click", () => openGoLive());
  on("#stopstream", "click", async () => {
    if (!(await ask(t("Ukončit vysílání?", "End the stream?"), t("Stream v OBS se zastaví.", "The stream in OBS will stop."), t("Ukončit", "End"), true))) return;
    toast(await tb.call("run", "stream_stop", ""));
  });
  on("#guard", "change", async (el) => apply(await tb.call("saveSettings", { golive: { guard: el.checked } })));
  on("[data-remote]", "change", async (el) => apply(await tb.call("saveSettings", { remote: { mode: el.value } })));

  // nastavení
  on("#checkupdate", "click", () => tb.call("checkUpdate"));
  on("#installupdate", "click", () => tb.call("installUpdate"));
  on("#ytplug", "click", () => tb.call("ytPluginPage"));
  on("#ytinst", "click", () => (ytInfo && ytInfo.obsRunning ? ((ytConfirm = true), render()) : ytRun(false)));
  on("#ytgo", "click", () => ytRun(true));
  on("#ytcancel", "click", () => ((ytConfirm = false), render()));
  on("#ytuninst", "click", async () => {
    const r = await tb.call("ytUninstall");
    ytInst = r.ok ? null : { phase: "error", error: r.error || "installer" };
    await loadYt();
  });
  on("#ytapply", "click", async () => {
    const ex = [...document.querySelectorAll("[data-ytx]")].filter((c) => c.checked).map((c) => ytS.inputs[+c.dataset.ytx].name);
    const r = await tb.call("ytApply", ex);
    ytMsg = r.ok ? t(`Hotovo, upraveno zdrojů: ${r.count}.`, `Done, sources updated: ${r.count}.`) : t("Nepovedlo se – zkontroluj připojení OBS.", "Failed – check the OBS connection.");
    await loadYt();
  });
  on("#updnow", "click", () => tb.call("installUpdate"));
  on("#updlater", "click", () => ((updLater = S.update.version), render()));
  on("#uninstall", "click", async () => {
    if (!(await ask(t("Odinstalovat Tejbot Assistent?", "Uninstall Tejbot Assistent?"), t("Aplikace se zavře a smaže se i její nastavení. Klipy zůstanou.", "The app will close and its settings will be deleted. Clips stay."), t("Odinstalovat", "Uninstall"), true))) return;
    const r = await tb.call("uninstall");
    if (!r.ok) toast(r);
  });
  on("#autostart", "change", async (el) => apply(await tb.call("saveSettings", { autostart: el.checked })));
  on("#langsel", "change", async (el) => apply(await tb.call("saveSettings", { lang: el.value })));
}

// ---------------------------------------------------------------- okno „Začít vysílat“
// Jako ve Streamlabs: kliknutí stream hned nespustí, nejdřív se nastaví název a kategorie.
let goliveOpen = false;
async function openGoLive(opts) {
  if (goliveOpen || !S || S.web !== "ok") return;
  goliveOpen = true;
  // stream už běží (pustil ho třeba tlačítkem v OBS) -> jen uložit název a kategorii
  const live = !!((opts && opts.live) || S.obs.streaming);
  const m = document.createElement("div");
  m.className = "modal";
  const rec = S.config.golive || { record: false, recent: [] };
  let cat = null;
  let orig = { title: "", cat: "" };
  let matches = []; // kategorie na dalších platformách
  let per = {}; // platforma -> vybraná kategorie
  let remember = true;
  const PN = { kick: "Kick", twitch: "Twitch" };
  // jako panel v OBS: záložky Společné / platforma, vlastní názvy, pevný konec, kam uložit
  let tab = "common";
  const titles = { common: "", kick: "", twitch: "" };
  let info = null; // poslední stav z platforem (název, kategorie, pevný konec, boti)
  let plats = [];
  let skip = [];
  let suffix = "";
  let suffixOn = true;
  let suffixOpen = false;
  let busy = false;
  let syncTimer = null;
  let onFocus = () => {};
  const effSfx = () => (suffixOn && suffix.trim() ? suffix.trim().length + 1 : 0);
  const drawMatch = () => {
    const box = $("#gl-match");
    if (!matches.length || !cat) return (box.hidden = true);
    box.hidden = false;
    const asked = matches.some((x) => x.status === "ask" && per[x.platform]);
    box.innerHTML = `<div class="mh">${t("Kategorie na platformách", "Category on each platform")}</div>
      ${matches.map((x) => `<div class="mr"><span class="mp">${PN[x.platform] || esc(x.platform)}</span>${x.status === "sure" ? `<span class="mn">${esc(x.category.name)}</span><span class="ok small">${x.memory ? t("✓ z paměti", "✓ remembered") : t("✓ nalezeno samo", "✓ found automatically")}</span>` : x.status === "ask" ? `<span class="mn warn">${per[x.platform] ? esc(per[x.platform].name) : t("Vyber, která sedí", "Pick the right one")}</span><span class="${per[x.platform] ? "ok" : "warn"} small">${per[x.platform] ? "✓" : t("⚠ nejisté", "⚠ unsure")}</span>` : `<span class="mn bad">${t("Nenalezeno", "Not found")}</span>`}</div>${x.status === "ask" ? `<div class="mo">${x.options.map((o, i) => `<button class="btn sm ${per[x.platform] && per[x.platform].id === o.id ? "primary" : ""}" data-mo="${x.platform}:${i}">${esc(o.name)}</button>`).join("")}<button class="btn sm ${per[x.platform] ? "" : "primary"}" data-mo="${x.platform}:-">${t("Nechat beze změny", "Leave unchanged")}</button></div>` : ""}${x.status === "none" ? `<p class="muted small" style="margin:2px 0 6px 64px">${t("Kategorie tam zůstane, jaká je teď. Název se změní normálně.", "The category there stays as it is. The title changes as usual.")}</p>` : ""}`).join("")}
      ${asked ? `<label class="check" style="margin-top:6px"><input type="checkbox" id="gl-rem" ${remember ? "checked" : ""} /><span>${t("Pamatovat si volbu příště", "Remember this choice next time")}</span></label>` : ""}`;
    const rm = box.querySelector("#gl-rem");
    if (rm) rm.addEventListener("change", () => (remember = rm.checked));
  };
  const findMatches = async (c) => {
    matches = [];
    per = {};
    drawMatch();
    if (!c || String(c.id) === orig.cat) return;
    const list = await tb.call("streamMatch", c.name);
    if (cat !== c) return; // mezitím vybral jinou
    matches = list;
    for (const x of list) if (x.status === "sure") per[x.platform] = x.category;
    drawMatch();
  };
  let timer = null;
  const catHtml = (c) => `${c.thumbnail ? `<img src="${esc(c.thumbnail)}" alt="" />` : `<span class="noimg">${ic("film")}</span>`}<span>${esc(c.name)}</span>`;
  m.innerHTML = `<div class="mbox wide" role="dialog" aria-modal="true">
    <h2>${chip("radio", "red")}${live ? t("Stream už běží", "You're already live") : t("Začít vysílat", "Go live")}</h2>
    ${live ? `<p class="soft small">${t("Zkontroluj název a kategorii. Po uložení se na Kicku změní hned.", "Check the title and category. They change on Kick as soon as you save.")}</p>` : ""}
    <p id="gl-load" class="muted small">${t("Načítám název a kategorii streamu…", "Loading the stream title and category…")}</p>
    <div id="gl-tabs" class="pchips" style="margin:6px 0 8px" hidden></div>
    <label class="f" for="gl-title">${t("Název streamu", "Stream title")} <span class="muted small" id="gl-cnt"></span></label>
    <input type="text" id="gl-title" maxlength="140" />
    <div id="gl-rtitles" class="recent" hidden></div>
    <div id="gl-sfx"></div>
    <div id="gl-now" class="muted small" style="margin-top:6px"></div>
    <label class="f" for="gl-q" style="margin-top:12px">${t("Kategorie", "Category")}</label>
    <div id="gl-cat" class="catsel"></div>
    <input type="text" id="gl-q" placeholder="${t("Hledat kategorii (třeba Just Chatting, Minecraft…)", "Search a category (e.g. Just Chatting, Minecraft…)")}" />
    <div id="gl-res" class="catlist"></div>
    <div id="gl-match" class="matchbox" hidden></div>
    ${rec.recent && rec.recent.length ? `<div class="recent"><span class="muted small">${t("Naposledy:", "Recent:")}</span>${rec.recent.map((c, i) => `<button class="btn sm" data-recent="${i}">${esc(c.name)}</button>`).join("")}</div>` : ""}
    <div id="gl-only"></div>
    ${S.multi && S.multi.enabled && multiCount() ? `<label class="f" style="margin-top:12px">${t("Vysílat na", "Stream to")}</label><div class="pchips">${platChips()}</div><p class="muted small" style="margin-top:4px">${t("Multistream je zapnutý – stream půjde na všechny tyhle platformy. Změníš to ve Vysílání a multistreamu.", "Multistream is on – the stream goes to all these platforms. Change it under Streaming & multistream.")}</p>` : ""}
    <label class="check" style="margin-top:8px${live ? ";display:none" : ""}"><input type="checkbox" id="gl-rec" ${rec.record && !live ? "checked" : ""} /><span>${t("Spustit i nahrávání (záznam pro Trim editor)", "Start recording too (a recording for the Trim editor)")}</span></label>
    ${S.obs.connected || live ? "" : `<div class="note">${ic("alert")}<span>${t("OBS není připojené, stream teď nejde spustit.", "OBS isn't connected, the stream can't start now.")}</span></div>`}
    <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn ghost" data-a="0">${t("Zrušit", "Cancel")}</button>${live ? "" : `<button class="btn" id="gl-save">${t("Jen uložit (bez startu)", "Just save (no start)")}</button>`}<button class="btn live" id="gl-go" ${S.obs.connected ? "" : "disabled"}>${live ? `${ic("check")} ${t("Uložit název a kategorii", "Save title and category")}` : `${ic("radio")} ${t("Začít vysílat", "Go live")}`}</button></div>
  </div>`;
  const $ = (sel) => m.querySelector(sel);
  const close = () => {
    m.remove();
    goliveOpen = false;
    clearInterval(syncTimer);
    window.removeEventListener("focus", onFocus);
    document.removeEventListener("keydown", key);
  };
  const key = (e) => e.key === "Escape" && close();
  const curCat = () => (tab === "common" ? cat : per[tab] || null);
  const showCat = () => {
    const c = curCat();
    $("#gl-cat").innerHTML = c ? `<span class="catitem on">${catHtml(c)}</span>${tab !== "common" ? `<button class="btn sm" data-clearcat="1">${t("Odebrat", "Remove")}</button>` : ""}` : `<span class="muted small">${tab === "common" ? t("Bez kategorie", "No category") : t("Prázdné = společná kategorie", "Empty = the shared category")}</span>`;
  };
  const setCat = (c) => {
    if (tab !== "common") {
      per[tab] = c;
      showCat();
      $("#gl-res").innerHTML = "";
      $("#gl-q").value = "";
      return;
    }
    cat = c;
    showCat();
    $("#gl-res").innerHTML = "";
    $("#gl-q").value = "";
    void findMatches(c);
  };
  const count = () => ($("#gl-cnt").textContent = `${$("#gl-title").value.length + effSfx()}/140`);
  const nowLine = () => {
    const pi = tab === "common" ? null : info && (info.platforms || []).find((x) => x.platform === tab);
    const ti = tab === "common" ? info && info.title : pi && pi.title;
    const ci = tab === "common" ? info && info.category : pi && pi.category;
    $("#gl-now").textContent = ti || ci ? `${t("Teď tam je", "Right now")}: ${ti || "–"}${ci && ci.name ? ` · ${ci.name}` : ""}` : "";
  };
  const drawTabs = () => {
    const box = $("#gl-tabs");
    box.hidden = plats.length < 2;
    if (plats.length < 2) return;
    box.innerHTML = `<button class="btn sm ${tab === "common" ? "on" : ""}" data-gltab="common">${t("Společné", "Shared")}</button>${plats.map((p) => `<button class="btn sm ${tab === p ? "on" : ""}" data-gltab="${p}">${PN[p]}</button>`).join("")}`;
  };
  const drawTitles = () => {
    const box = $("#gl-rtitles");
    const list = (rec.recentTitles || []).filter((x) => x && x !== titles[tab]).slice(0, 4);
    box.hidden = !list.length;
    box.innerHTML = list.map((x, i) => `<button class="btn sm" data-rt="${i}" title="${esc(x)}">${esc(x.length > 40 ? x.slice(0, 40) + "…" : x)}</button>`).join("");
  };
  const drawSuffix = () => {
    const box = $("#gl-sfx");
    if (!suffixOpen && !suffix.trim()) return (box.innerHTML = `<button class="btn sm" id="gl-sfxopen" style="margin-top:8px">＋ ${t("Pevný konec názvu", "Fixed title ending")}</button>`);
    box.innerHTML = `<div class="matchbox"><label class="check" style="margin:0"><input type="checkbox" id="gl-sfxon" ${suffixOn ? "checked" : ""} /><span><b>${t("Pevný konec názvu", "Fixed title ending")}</b></span></label>
      <input type="text" id="gl-sfxtxt" maxlength="80" value="${esc(suffix)}" placeholder="${t("Např. | Chill s chatem | !klip", "E.g. | Chill with chat | !clip")}" style="margin-top:6px" />
      <div class="muted small" style="margin-top:4px">${t("Na platformě", "On the platform")}: ${esc(($("#gl-title").value.trim() || "…") + (suffixOn && suffix.trim() ? " " + suffix.trim() : ""))}</div></div>`;
  };
  const saveSuffix = async () => {
    const ok = await tb.call("streamSuffix", suffix.trim(), suffixOn);
    if (!ok) toast({ ok: false, message: t("Pevný konec se nepodařilo uložit.", "Couldn't save the fixed ending.") });
    drawSuffix();
    count();
  };
  const drawOnly = () => {
    const box = $("#gl-only");
    const ready = (info && info.ready) || [];
    if (plats.length < 2) return (box.innerHTML = "");
    box.innerHTML = `<label class="f" style="margin-top:12px">${t("Kam uložit název a kategorii", "Where to save the title and category")}</label>${plats
      .map((p) => {
        const r = ready.find((x) => x.platform === p);
        return `<label class="check" style="margin-top:4px"><input type="checkbox" data-only="${p}" ${skip.includes(p) ? "" : "checked"} /><span>${PN[p]} <span class="${r && r.bot === false ? "gold" : "ok"} small">${r && r.bot === false ? t("bot vypnutý", "bot off") : t("bot připraven", "bot ready")}</span></span></label>`;
      })
      .join("")}`;
  };
  const drawAll = () => {
    drawTabs();
    $("#gl-title").value = titles[tab];
    $("#gl-title").placeholder = tab === "common" ? "" : t("Prázdné = společný název", "Empty = the shared title");
    $("#gl-title").maxLength = Math.max(20, 140 - effSfx());
    count();
    drawTitles();
    drawSuffix();
    nowLine();
    showCat();
    drawOnly();
  };
  m.addEventListener("click", (e) => {
    if (e.target === m || e.target.closest('[data-a="0"]')) return close();
    const r = e.target.closest("[data-res]");
    if (r) setCat(JSON.parse(r.dataset.res));
    const mo = e.target.closest("[data-mo]");
    if (mo) {
      const [p, i] = mo.dataset.mo.split(":");
      const x = matches.find((y) => y.platform === p);
      if (x) {
        if (i === "-") delete per[p];
        else per[p] = x.options[Number(i)];
        drawMatch();
      }
    }
    const rc = e.target.closest("[data-recent]");
    if (rc) setCat(rec.recent[Number(rc.dataset.recent)]);
    const tb_ = e.target.closest("[data-gltab]");
    if (tb_) {
      titles[tab] = $("#gl-title").value;
      tab = tb_.dataset.gltab;
      $("#gl-res").innerHTML = "";
      $("#gl-q").value = "";
      drawAll();
    }
    const rt = e.target.closest("[data-rt]");
    if (rt) {
      const list = (rec.recentTitles || []).filter((x) => x && x !== titles[tab]).slice(0, 4);
      titles[tab] = list[Number(rt.dataset.rt)] || titles[tab];
      $("#gl-title").value = titles[tab];
      count();
      drawTitles();
    }
    if (e.target.closest("[data-clearcat]")) {
      delete per[tab];
      showCat();
    }
    if (e.target.closest("#gl-sfxopen")) {
      suffixOpen = true;
      drawSuffix();
      const x = $("#gl-sfxtxt");
      if (x) x.focus();
    }
  });
  m.addEventListener("change", (e) => {
    const o = e.target.closest && e.target.closest("[data-only]");
    if (o) skip = o.checked ? skip.filter((x) => x !== o.dataset.only) : [...skip, o.dataset.only];
    if (e.target.id === "gl-sfxon") {
      suffixOn = e.target.checked;
      void saveSuffix();
    }
    if (e.target.id === "gl-sfxtxt") {
      suffix = e.target.value;
      void saveSuffix();
    }
  });
  m.addEventListener("input", (e) => {
    if (e.target.id === "gl-sfxtxt") {
      suffix = e.target.value;
      $("#gl-title").maxLength = Math.max(20, 140 - effSfx());
      count();
    }
  });
  document.addEventListener("keydown", key);
  document.body.appendChild(m);
  showCat();
  $("#gl-title").addEventListener("input", () => {
    titles[tab] = $("#gl-title").value;
    count();
    drawTitles();
  });
  $("#gl-q").addEventListener("input", () => {
    clearTimeout(timer);
    const q = $("#gl-q").value.trim();
    if (q.length < 2) return ($("#gl-res").innerHTML = "");
    timer = setTimeout(async () => {
      const list = await tb.call("streamSearch", q, tab === "common" ? "" : tab);
      if ($("#gl-q").value.trim() !== q) return;
      $("#gl-res").innerHTML = list.length ? list.map((c) => `<button class="catitem" data-res="${esc(JSON.stringify(c))}">${catHtml(c)}</button>`).join("") : `<p class="muted small">${t("Nic jsem nenašel.", "Nothing found.")}</p>`;
    }, 350);
  });
  // uložení (a start): společné + vlastní názvy a kategorie platforem + na které platformy
  const submit = async (start) => {
    if (busy) return;
    busy = true;
    const b = $(start ? "#gl-go" : "#gl-save");
    const html = b.innerHTML;
    b.disabled = true;
    b.innerHTML = `${ic("refresh")} ${live || !start ? t("Ukládám…", "Saving…") : t("Spouštím…", "Starting…")}`;
    titles[tab] = $("#gl-title").value;
    const title = titles.common.trim();
    const perOut = {};
    for (const p of plats) {
      const x = {};
      if (titles[p] && titles[p].trim()) x.title = titles[p].trim();
      if (per[p]) x.category = per[p];
      if (Object.keys(x).length) perOut[p] = x;
    }
    const changed = title !== orig.title || (cat ? String(cat.id) : "") !== orig.cat || Object.keys(perOut).length > 0;
    const only = skip.length ? plats.filter((p) => !skip.includes(p)) : [];
    const r = await tb.call("goLive", { title, category: cat, record: !!($("#gl-rec") && $("#gl-rec").checked), changed, per: perOut, remember, only, noStart: !start });
    busy = false;
    toast(r);
    if (r.ok) {
      infoAt = 0;
      close();
      if (tab === "home") render();
    } else {
      b.disabled = false;
      b.innerHTML = html;
    }
  };
  $("#gl-go").addEventListener("click", () => void submit(true));
  const sv = $("#gl-save");
  if (sv) sv.addEventListener("click", () => void submit(false));
  $("#gl-title").focus();
  // stav z platforem: při otevření, při návratu do okna a jednou za minutu (bez zápisu do databáze).
  // Pole, která právě upravuješ, se nepřepíšou, takže změny z panelu v OBS nebo z chatu se objeví samy.
  const load = async (first) => {
    const r = await tb.call("streamInfo");
    if (!m.isConnected) return;
    if (!(r && r.ok)) {
      if (first) $("#gl-load").textContent = t("Aktuální název se nepodařilo načíst (bot je offline?). Můžeš ho napsat znovu, nebo jen spustit stream.", "Couldn't load the current title (is the bot offline?). You can type it again or just start the stream.");
      return;
    }
    info = r;
    $("#gl-load").hidden = true;
    plats = [...new Set([...(r.platforms || []).map((x) => x.platform), ...(r.ready || []).map((x) => x.platform)])].filter((p) => p === "kick" || p === "twitch");
    const catId = r.category && r.category.id ? String(r.category.id) : "";
    if (first || titles.common === orig.title) titles.common = r.title || "";
    if (first || (cat ? String(cat.id) : "") === orig.cat) {
      cat = r.category && r.category.name ? r.category : null;
    }
    orig = { title: r.title || "", cat: catId };
    if (first) {
      suffix = r.suffix || "";
      suffixOn = r.suffix_on !== false;
    }
    drawAll();
  };
  onFocus = () => !busy && m.isConnected && void load(false);
  window.addEventListener("focus", onFocus);
  syncTimer = setInterval(() => !document.hidden && !busy && void load(false), 60000);
  await load(true);
}
tb.on("golive", (d) => openGoLive(d && typeof d === "object" ? d : null));

// ---------------------------------------------------------------- odkaz od pomocníka -> zeptat se
const asking = new Set();
function showAsk(d) {
  if (!d || asking.has(d.id)) return;
  asking.add(d.id);
  const p = d.payload || {};
  const m = document.createElement("div");
  m.className = "modal";
  m.dataset.ask = d.id;
  m.innerHTML = `<div class="mbox wide" role="dialog" aria-modal="true"><h2>${chip("monitorup")}${t("Přidat do OBS?", "Add to OBS?")}</h2>
    <p><b>${esc(d.by || t("Pomocník", "An editor"))}</b> ${t("ti posílá zdroj do OBS:", "is sending you an OBS source:")}</p>
    <div class="askinfo"><div><span class="muted small">${t("Název", "Name")}</span><b>${esc(p.name)}</b></div><div><span class="muted small">${t("Scéna", "Scene")}</span><b>${esc(p.scene || t("aktuální", "current"))}</b></div><div><span class="muted small">${t("Velikost", "Size")}</span><b>${esc(p.width)} × ${esc(p.height)}</b></div></div>
    <div class="path" style="margin-top:10px">${esc(p.url)}</div>
    ${/^https:\/\/([a-z0-9-]+\.)*tejbot\.eu\//i.test(String(p.url)) ? "" : `<div class="note">${ic("alert")}<span>${t("Tohle není odkaz z TejBota. Přidej ho, jen když víš, co to je.", "This isn't a TejBot link. Only add it if you know what it is.")}</span></div>`}
    <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn ghost" data-a="0">${t("Nepřidávat", "Don't add")}</button><button class="btn primary" data-a="1">${ic("plus")} ${t("Přidat do OBS", "Add to OBS")}</button></div></div>`;
  const done = (yes) => {
    m.remove();
    asking.delete(d.id);
    void tb.call("remoteAnswer", d.id, yes);
  };
  m.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (b) done(b.dataset.a === "1");
  });
  document.body.appendChild(m);
}
tb.on("remoteAsk", showAsk);
tb.on("remoteAskClose", (id) => {
  const m = document.querySelector(`[data-ask="${CSS.escape(String(id))}"]`);
  if (m) m.remove();
  asking.delete(id);
});
tb.call("pendingAsks").then((list) => (list || []).forEach(showAsk));

// ---------------------------------------------------------------- start

tb.on("toast", toast);
tb.on("ytinstall", (st) => {
  ytInst = st;
  if (tab === "ytaudio") render();
});
tb.on("level", (n) => {
  const el = document.getElementById("miclevel");
  if (el) el.style.width = `${Math.round(Math.min(1, Math.sqrt(n)) * 100)}%`;
});
tb.on("relayStats", (st) => {
  const key = () => JSON.stringify([RS.free, RS.total, RS.mine]);
  const before = key();
  paintRelay(st);
  if (tab === "home" && key() !== before) render();
});
tb.on("state", async (s) => {
  const before = S;
  S = s;
  // OBS se právě připojilo -> načíst seznam mikrofonů a scén
  if (before && !before.obs.connected && s.obs.connected && (tab === "obs" || tab === "controls" || tab === "mic")) lists = await tb.call("obsLists");
  // ať se rozepsané pole nepřekreslí pod rukama
  const typing = document.activeElement && ["INPUT", "SELECT"].includes(document.activeElement.tagName);
  const screenChanged = !before || before.web !== s.web || before.config.setupDone !== s.config.setupDone;
  if (screenChanged || !typing) render();
});
tb.call("state").then((s) => {
  apply(s);
  if (tab === "home") void openTab("home");
});
// schované okno se serveru neptá
document.addEventListener("visibilitychange", () => {
  if (S && PREM()) void tb.call("relayWatch", !document.hidden && (tab === "stream" || (tab === "home" && S.multi.enabled && S.multi.via === "server")));
});
