// Rozeslání streamu z OBS na platformy: jeden ffmpeg přijímá (hub) a každá platforma má vlastní ffmpeg.
// Video se jen přeposílá (-c copy). Když jedna platforma spadne nebo se nepřipojí, ostatní jedou dál
// a ta spadlá se zkouší znovu, dokud stream běží.
const { spawn } = require("child_process");

const LIMITS = {
  okAfter: 8000, // tak dlouho musí běžet bez chyby, než ji bereme za připojenou
  stable: 60_000, // po takové době se pokusy počítají znovu od nuly
  step: 3000, // pauza před dalším pokusem roste po tomhle…
  maxWait: 30_000, // …až sem
  maxBuffer: 24 * 1024 * 1024, // platforma nestíhá (zaseklé spojení) -> spojit znovu
  okBuffer: 3 * 1024 * 1024,
};

/**
 * targets = [{ id, url }]; onData = přišla data z OBS; onFailed(ids) = které platformy teď nejedou;
 * onExit(code, poslední hláška) = skončil příjem (konec streamu v OBS), onError = ffmpeg nešel spustit.
 */
function start({ bin, input, targets, onData, onFailed, onExit, onError, limits }) {
  const L = { ...LIMITS, ...limits };
  const down = new Set();
  let stopped = false;
  let started = false;
  let last = "";
  const report = () => onFailed && onFailed([...down]);
  const keep = (b) => {
    const line = String(b).trim().split("\n").pop();
    if (line) last = line.slice(0, 200);
  };

  const feeds = targets.map((t) => ({ ...t, proc: null, tries: 0, since: 0, timer: null, ok: null }));

  function feed(f) {
    if (stopped) return;
    const p = spawn(bin, ["-hide_banner", "-loglevel", "warning", "-f", "mpegts", "-i", "pipe:0", "-map", "0", "-c", "copy", "-flvflags", "no_duration_filesize", "-f", "flv", f.url], { windowsHide: true, stdio: ["pipe", "ignore", "pipe"] });
    f.proc = p;
    f.since = Date.now();
    p.stdin.on("error", () => {}); // proces skončil dřív, než dočetl – řeší se v "close"
    p.stderr.on("data", () => {}); // hlášky obsahují klíč, nikam je nedáváme
    const check = () => {
      if (f.proc !== p || stopped) return;
      if (p.stdin.writableLength > L.okBuffer) return void (f.ok = setTimeout(check, 2000));
      if (down.delete(f.id)) report();
    };
    f.ok = setTimeout(check, L.okAfter);
    const gone = () => {
      if (f.proc !== p) return;
      clearTimeout(f.ok);
      f.proc = null;
      if (stopped) return;
      if (Date.now() - f.since > L.stable) f.tries = 0;
      f.tries += 1;
      if (!down.has(f.id)) {
        down.add(f.id);
        report();
      }
      f.timer = setTimeout(() => feed(f), Math.min(L.step * f.tries, L.maxWait));
    };
    p.on("error", gone);
    p.on("close", gone);
  }

  const hub = spawn(bin, ["-hide_banner", "-loglevel", "warning", "-listen", "1", "-i", input, "-map", "0", "-c", "copy", "-f", "mpegts", "pipe:1"], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  hub.stderr.on("data", keep);
  hub.stdout.on("data", (chunk) => {
    if (stopped) return;
    if (!started) {
      started = true;
      feeds.forEach(feed);
    }
    for (const f of feeds) {
      const p = f.proc;
      if (!p || !p.stdin.writable) continue;
      if (p.stdin.writableLength > L.maxBuffer) p.kill("SIGKILL");
      else p.stdin.write(chunk);
    }
    onData && onData();
  });

  /** konec: platformám se dá chvilka na dopsání, pak se ukončí */
  function finish(flush) {
    stopped = true;
    for (const f of feeds) {
      clearTimeout(f.timer);
      clearTimeout(f.ok);
      const p = f.proc;
      if (!p) continue;
      if (!flush) p.kill();
      else {
        p.stdin.end();
        setTimeout(() => p.kill("SIGKILL"), 4000).unref();
      }
    }
  }

  hub.on("close", (code) => {
    if (stopped) return;
    finish(true);
    onExit && onExit(code, last);
  });
  hub.on("error", (e) => {
    if (stopped) return;
    finish(false);
    onError && onError(e);
  });

  return {
    stop() {
      if (stopped) return;
      finish(false);
      try {
        hub.kill();
      } catch {
        /* už neběží */
      }
    },
  };
}

module.exports = { start };
