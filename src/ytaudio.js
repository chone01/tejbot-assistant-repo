// Zvuk pro YouTube: v OBS se zdroje zvuku rozdělí do zvukových stop.
// Stopa 1 = to, co slyší Kick a Twitch (všechno). Stopa 2 = to, co slyší YouTube (bez vybraných zdrojů, např. hudby).
// Samotné odeslání stopy 2 na YouTube dělá doplněk „Multiple RTMP outputs“ (výstup se stopou 2).
const fs = require("fs");
const path = require("path");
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

module.exports = { status, apply, pluginInstalled, PLUGIN_PAGE };
