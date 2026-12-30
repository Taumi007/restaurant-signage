// RemoteLink: PC-Bild als Vollbild-iframe (gemeinsam für player.js und cast.js).
// Die Seite kommt vom PC selbst (http://<PC>:<Port>/cast/…) und meldet per postMessage:
// waiting (fragt nach / wartet aufs Bild), playing, ended, denied. Das Ticket in der URL bindet sich an das
// erste Gerät, das sie öffnet – Vorschau und Spiegel laden sie daher nie.
const FIRST_MS = 20000;  // gar keine Meldung der Seite
const WAIT_MS = 60000;   // "waiting" ohne "playing"

/**
 * onStart(): ein PC-Bild erscheint · onStop(): es ist weg (Ende, Stopp von HA)
 * onEnd(cid, reason): hier beendet (ended / denied / timeout) – Home Assistant Bescheid geben
 */
export function castFrame({ onStart = () => {}, onStop = () => {}, onEnd = () => {} } = {}) {
  let cur = null;          // {cid, origin, frame, timer}
  const ended = new Map(); // cid -> reason: hier beendet (falls HA es erneut schickt, nur wieder melden)

  const watch = (ms, reason) => {
    clearTimeout(cur.timer);
    cur.timer = ms ? setTimeout(() => finish(reason), ms) : null;
  };
  const remove = (replacing = false) => {
    if (!cur) return false;
    clearTimeout(cur.timer);
    cur.frame.remove();
    cur = null;
    if (!replacing) onStop();
    return true;
  };
  const finish = (reason) => {
    if (!cur) return;
    const cid = cur.cid;
    ended.set(cid, reason);
    if (ended.size > 20) ended.delete(ended.keys().next().value);
    remove();
    onEnd(cid, reason);
  };

  window.addEventListener("message", (e) => {
    if (!cur || e.source !== cur.frame.contentWindow || e.origin !== cur.origin) return;
    const st = e.data && e.data.remotelink;
    if (st === "waiting") watch(WAIT_MS, "timeout");
    else if (st === "playing") watch(0);
    else if (st === "ended" || st === "denied") finish(st);
  });

  return {
    get active() { return !!cur; },
    /** Nachricht {t:"cast", cid, url, title} von Home Assistant; url null = beenden */
    show(m) {
      if (!m.url) { remove(); return; }
      if (ended.has(m.cid)) { onEnd(m.cid, ended.get(m.cid)); return; }
      if (cur && cur.cid === m.cid) return; // dieselbe Übertragung noch einmal (hello nach Neuverbinden)
      let origin;
      try { origin = new URL(m.url).origin; } catch (e) { return; }
      const had = remove(true); // eine neue Übertragung ersetzt die alte: Signage bleibt angehalten
      const frame = document.createElement("iframe");
      frame.id = "cast";
      frame.allow = "autoplay; fullscreen";
      frame.referrerPolicy = "no-referrer";
      frame.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;border:0;z-index:150;background:#000";
      frame.src = m.url;
      cur = { cid: m.cid, origin, frame, timer: null };
      watch(FIRST_MS, "timeout");
      document.body.appendChild(frame);
      if (!had) onStart();
    },
    clear: () => remove(),
  };
}
