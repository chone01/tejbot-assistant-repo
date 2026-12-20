// PNGtuber: aplikace čte hlasitost mikrofonu přímo z OBS (měřák hlasitosti) a posílá ji
// do overlaye PNGtuberu v OBS (událost „tejbot_pngtuber“ do všech zdrojů Prohlížeč). Nic nejde přes internet.
const obs = require("./obs");
const config = require("./config");

const MIC_KINDS = ["wasapi_input_capture", "coreaudio_input_capture", "pulse_input_capture", "alsa_input_capture", "jack_input_client"];
let on = false;
let micNames = new Set(); // všechny mikrofonové vstupy v OBS (hledá se průběžně, ne jen jednou)
let mic = ""; // právě sledovaný vstup (kvůli zobrazení v aplikaci)
let last = -1;
let lastAt = 0;
let timer = null;
let lastTry = 0;
let gen = 0; // číslo zapnutí: starší dokončené volání nesmí přepsat novější

function emit(data) {
  return obs.call("CallVendorRequest", { vendorName: "obs-browser", requestType: "emit_event", requestData: { event_name: "tejbot_pngtuber", event_data: data } }).catch(() => {});
}

/** Načte seznam mikrofonových vstupů z OBS (opakuje se, protože hned po připojení OBS někdy ještě neodpoví) */
async function refresh() {
  try {
    const r = await obs.call("GetInputList");
    micNames = new Set(r.inputs.filter((x) => MIC_KINDS.includes(x.unversionedInputKind || x.inputKind)).map((x) => x.inputName));
  } catch {
    /* zkusí se znovu za chvíli */
  }
}

function onMeters(d) {
  if (!on) return;
  const inputs = d.inputs || [];
  const peakOf = (i) => {
    let p = 0;
    for (const ch of i.inputLevelsMul || []) p = Math.max(p, Number(ch[1]) || 0);
    return p;
  };
  // vybraný mikrofon (záložka OBS); když v OBS neexistuje nebo žádný není vybraný, sleduje se nejhlasitější mikrofonový vstup
  const want = config.get().obs.mic;
  let src = want ? inputs.find((x) => x.inputName === want) : null;
  let peak = src ? peakOf(src) : 0;
  if (!src) {
    for (const i of inputs) {
      if (!micNames.has(i.inputName)) continue;
      const p = peakOf(i);
      if (!src || p > peak) {
        src = i;
        peak = p;
      }
    }
  }
  if (!src) {
    // žádný mikrofon zatím nenalezen (OBS hned po připojení neodpověděl) -> zkusit seznam znovu, nejvýš jednou za 2 s
    if (!micNames.size && Date.now() - lastTry > 2000) {
      lastTry = Date.now();
      void refresh();
    }
    return;
  }
  mic = src.inputName;
  const db = 20 * Math.log10(peak || 1e-6);
  const level = Math.round(Math.max(0, Math.min(1, (db + 60) / 60)) * 100) / 100;
  const now = Date.now();
  // posílá se jen změna (a jednou za půl vteřiny pro jistotu)
  if (Math.abs(level - last) < 0.03 && now - lastAt < 500) return;
  last = level;
  lastAt = now;
  emit({ level });
}
obs.onRaw("InputVolumeMeters", onMeters);

/** Zapne / vypne posílání hlasu podle nastavení (volá se při připojení k OBS a změně nastavení) */
async function sync(allowed) {
  const want = !!(allowed && config.get().png && config.get().png.enabled && obs.state().connected);
  const my = ++gen;
  if (want) {
    await refresh();
    if (my !== gen) return;
    await obs.meters(true);
    if (my !== gen) return;
    on = true;
    clearInterval(timer);
    timer = setInterval(() => void refresh(), 10000);
  } else if (on) {
    on = false;
    clearInterval(timer);
    micNames = new Set();
    mic = "";
    if (obs.state().connected) {
      await emit({ level: 0 });
      await obs.meters(false);
    }
  }
}

module.exports = { sync, expr: (n) => emit({ expr: n }), micName: () => mic };
