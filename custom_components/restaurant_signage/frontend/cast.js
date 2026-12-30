// RemoteLink, Modus „ganz umschalten“: schlanke Seite des Fernsehers (/signage/<token>?cast=1) nur mit dem
// Player-Socket und dem PC-Bild – keine Folien, Bilder, Videos oder Effekte, damit der Browser den Speicher
// der Präsentation freigibt. Steuerung wie im Player (cast-frame.js); am Ende zurück zur normalen Signage.
import { castFrame } from "./cast-frame.js";

const API = window.SIGNAGE_API;
const BACK_NO_CAST_MS = 8000;    // nach dem Verbinden kam keine Übertragung (inzwischen beendet)
const BACK_NO_SOCKET_MS = 30000; // Home Assistant nicht erreichbar: zurück, der Player kann auch ohne Socket

let sock = null, sockOpen = false, retry = 0;
let backTimer = setTimeout(back, BACK_NO_SOCKET_MS);

function back() {
  location.replace(location.pathname);
}

function send(msg) {
  if (sock && sockOpen) { try { sock.send(JSON.stringify(msg)); } catch (e) { /* closing */ } }
}

const frame = castFrame({
  onStop: back,
  onEnd: (cid, reason) => { send({ t: "cast_end", cid, reason }); setTimeout(back, 300); },
});

function status() {
  send({ t: "status", screen: `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio || 1}`,
    slide: "cast", ua: navigator.userAgent, playing: false });
}

function onMessage(m) {
  switch (m.t) {
    case "hello":
      status();
      clearTimeout(backTimer);
      backTimer = setTimeout(() => { if (!frame.active) back(); }, BACK_NO_CAST_MS);
      break;
    case "cast":
      if (!m.url) { back(); return; }
      if (m.mode === "overlay") { back(); return; } // Modus inzwischen umgestellt: der Player zeigt es selbst
      clearTimeout(backTimer);
      frame.show(m);
      break;
    case "reload": back(); break;
    case "ping": break;
    default: break;
  }
}

function connect() {
  const ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + API + "/ws");
  sock = ws;
  ws.onopen = () => { sockOpen = true; retry = 0; };
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (err) { return; } onMessage(m); };
  ws.onclose = () => {
    if (sock !== ws) return;
    sockOpen = false; sock = null;
    retry = Math.min(retry + 1, 5);
    setTimeout(connect, [1, 2, 5, 10, 20, 30][retry] * 1000);
  };
  ws.onerror = () => { /* onclose folgt */ };
}

document.body.style.background = "#000";
connect();
setInterval(() => { if (sockOpen) { send({ t: "ping", c: Date.now() }); status(); } }, 30000);
