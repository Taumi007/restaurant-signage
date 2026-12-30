// Signage player – runs on the UniFi Display Cast (or any browser).
import { loadFonts, renderLayout, renderMedia, preloadSlide, loadImage, layerVisible as layerShown, combinedLayers, overlaysFor, setOpening, layoutAllowedNow, mirrorLayout, randomMirror } from "./render.js";
import { runEffects, resolveEffectLayers } from "./effects.js";
import { createParticles } from "./particles.js";
import { TRANSITION_CSS } from "./transitions.js";
import { layerBoxes, resolveTransition, runTransition } from "./slide-anim.js";

const API = window.SIGNAGE_API;
const params = new URLSearchParams(location.search);
const AT = params.get("at") || "";           // time machine: playlist as it would be at this time
const PREVIEW = params.get("preview") === "1" || !!AT;
const DEBUG = params.get("debug") === "1";
// preview that mirrors the TV: follows its slide announcements over the socket (never acts as a player)
const MIRROR = PREVIEW && !AT && params.get("mirror") === "1";
let startAt = parseInt(params.get("start") || "", 10);  // start with this slide (preview gallery)
let startLayout = params.get("layout") || null;           // … and the layout the gallery showed for it
const CACHE_KEY = "signage_playlist_" + window.SIGNAGE_TOKEN;
// clock for the opening-hours fields: in the time-machine preview it runs from the chosen time
const T0 = Date.now(), AT_MS = AT ? Date.parse(AT) : NaN;
const clock = () => (isNaN(AT_MS) ? Date.now() : AT_MS + (Date.now() - T0));

let playlist = null;
let signature = null;
let needsReload = false;
let pendingAssets = null;
let assets = null; // version of the frontend files – a change reloads the page (new player code)
let index = -1;
let lastLayout = null;
let timer = null;
let stage, front, back, fx, camBox, ticker, blank, debugBox, vidBox, lvidBox;
let pfx, band, particles = null; // Partikel über der Folie, Lichtstreif des Übergangs „Lichtstreif“
let layerVids = []; // Video-Ebenen der gezeigten Folie: [{key, v}]
let video = null;     // <video> of the slide shown now (video slides)
let vidSlide = null;
let fxRun = null;
let fxKey = "";
let renderScale = 1;

let paused = false;
let history = [];   // shown slides [{index, layout}] for the back key
let pauseBox, infoBox;
let watched = false;   // a phone is looking at this TV (remote control) – report the slide shown
let watchUntil = 0;    // same, announced over the socket
let nowTimer = null;
// back channel (hub.py): socket to Home Assistant, clock offset to the server, role in a synchronised group
let sock = null, sockOpen = false, sockRetry = 0;
let clockOffset = 0, bestRtt = Infinity;
let role = MIRROR ? "follower" : null; // null | "leader" | "follower" (a mirror always follows)
let observed = false;  // a preview mirrors this TV: announce slides ahead so it changes at the same time
let showSeq = 0;       // newer show() calls cancel older ones still preparing
let reloadMark = null; // reload request seen by the state poll (players without socket)
let identBox = null;
let cast = null;       // RemoteLink: {cid, origin, frame, timer, held} – PC screen shown over the signage
let castNote = null;   // mirror: note that the TV shows a PC screen (the mirror never loads it)
const castEnded = new Map(); // cid -> reason: ended here, Home Assistant not told yet (socket was down)
const SYNC_LEAD = 1200; // ms between the leader's announcement and the common slide change
const serverNow = () => Date.now() + clockOffset;
const isWatched = () => watched || Date.now() < watchUntil;

const css = `
#stage{position:absolute;left:50%;top:50%;transform-origin:center center;overflow:hidden;background:#000}
#stage .sbox{position:absolute;inset:0;overflow:hidden;will-change:opacity,transform;backface-visibility:hidden}
#stage .sbox>canvas{position:absolute;left:0;top:0;width:100%;height:100%}
#stage .sbox .els{position:absolute;inset:0;pointer-events:none}
#stage .sbox .el{position:absolute;will-change:transform,opacity;backface-visibility:hidden}
#stage .sbox .el>canvas{position:absolute;left:0;top:0;width:100%;height:100%}
#stage canvas#pfx{position:absolute;left:0;top:0;width:100%;height:100%;z-index:5;pointer-events:none}
#stage canvas#fx{z-index:3;pointer-events:none;transition:opacity 1s ease}
#vid{position:absolute;inset:0;z-index:2;pointer-events:none}
#lvid{position:absolute;inset:0;z-index:0;pointer-events:none}
#lvid video{position:absolute;display:block}
#stage .sbox{z-index:1}
#vid video{position:absolute;inset:0;width:100%;height:100%;opacity:0;background:transparent}
#cam{position:absolute;inset:0;display:none;background:#000;gap:8px;opacity:0;transition:opacity 1s}
#cam img{width:100%;height:100%;object-fit:cover;background:#111}
#cam .lbl{position:absolute;left:24px;bottom:16px;color:#fff;font:600 40px sans-serif;text-shadow:0 2px 6px #000}
#cam .cell{position:relative;overflow:hidden}
#ticker{position:absolute;left:0;right:0;bottom:0;display:none;overflow:hidden;white-space:nowrap;z-index:10}
#ticker span{display:inline-block;padding-left:100%;animation:tick linear infinite}
@keyframes tick{from{transform:translateX(0)}to{transform:translateX(-100%)}}
#blank{position:absolute;inset:0;background:#000;z-index:20;display:none}
#dbg{position:fixed;left:8px;top:8px;z-index:99;background:#000a;color:#0f0;font:14px monospace;padding:6px 10px;white-space:pre}
#pause{position:fixed;right:24px;top:24px;z-index:99;display:none;gap:10px;padding:16px;border-radius:12px;background:#000a}
#pause i{display:block;width:14px;height:44px;background:#fff;border-radius:3px}
#info{position:fixed;left:0;right:0;bottom:0;z-index:98;background:#000c;color:#fff;font:14px/1.4 sans-serif;padding:6px 12px;display:none}
#info b{color:#4fc3f7}
#ident{position:fixed;inset:0;z-index:200;display:none;align-items:center;justify-content:center;flex-direction:column;gap:2vh;background:#005737ee;color:#fff;font-family:sans-serif;text-align:center}
#ident b{font-size:12vh;line-height:1.1}
#ident span{font-size:4vh;opacity:.85}
#cast{position:fixed;inset:0;width:100vw;height:100vh;border:0;z-index:150;background:#000}
#castnote{position:fixed;left:50%;top:24px;transform:translateX(-50%);z-index:150;display:none;padding:10px 18px;border-radius:10px;background:#000c;color:#fff;font:600 16px/1.3 sans-serif}
` + TRANSITION_CSS;

function setup() {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);
  stage = document.createElement("div");
  stage.id = "stage";
  // zwei Folien-Container (Leinwand + einzeln animierte Ebenen), abwechselnd vorne
  const box = () => {
    const b = document.createElement("div"), c = document.createElement("canvas"), els = document.createElement("div");
    b.className = "sbox"; els.className = "els"; b.append(c, els);
    return c;
  };
  front = box();
  back = box();
  pfx = document.createElement("canvas");
  pfx.id = "pfx";
  band = document.createElement("div");
  band.className = "tband";
  fx = document.createElement("canvas");
  fx.id = "fx";
  camBox = document.createElement("div");
  camBox.id = "cam";
  ticker = document.createElement("div");
  ticker.id = "ticker";
  blank = document.createElement("div");
  blank.id = "blank";
  vidBox = document.createElement("div");
  vidBox.id = "vid";
  lvidBox = document.createElement("div");
  lvidBox.id = "lvid";
  stage.append(lvidBox, back.parentNode, front.parentNode, vidBox, fx, band, pfx, camBox, ticker, blank);
  particles = createParticles(pfx, () => renderScale, () => ({ w: playlist ? playlist.display.width : 1920, h: playlist ? playlist.display.height : 1080 }));
  document.body.appendChild(stage);
  if (DEBUG) {
    debugBox = document.createElement("div");
    debugBox.id = "dbg";
    document.body.appendChild(debugBox);
  }
  pauseBox = document.createElement("div");
  pauseBox.id = "pause";
  pauseBox.innerHTML = "<i></i><i></i>";
  infoBox = document.createElement("div");
  infoBox.id = "info";
  identBox = document.createElement("div");
  identBox.id = "ident";
  castNote = document.createElement("div");
  castNote.id = "castnote";
  document.body.append(pauseBox, infoBox, identBox, castNote);
  window.addEventListener("message", onCastMessage);
  window.addEventListener("resize", () => { if (playlist) fitStage(); });
  window.addEventListener("keydown", onKey);
}

// remote control / keyboard: → next, ← previous (same layout), space / enter pause
function onKey(e) {
  const k = e.key;
  if (["ArrowRight", "PageDown", "MediaTrackNext"].includes(k)) { e.preventDefault(); step(1); }
  else if (["ArrowLeft", "PageUp", "MediaTrackPrevious"].includes(k)) { e.preventDefault(); step(-1); }
  else if ([" ", "Spacebar", "Enter", "MediaPlayPause", "Pause", "Play"].includes(k)) { e.preventDefault(); togglePause(); }
}

function togglePause(force) {
  // a PC screen is shown (RemoteLink): only remember what to do once it ends
  if (cast) { cast.held = force === undefined ? !cast.held : force; return; }
  paused = force === undefined ? !paused : force;
  pauseBox.style.display = paused ? "flex" : "none";
  clearTimeout(timer);
  if (video) { if (paused) video.pause(); else video.play().catch(() => {}); }
  for (const { v } of layerVids) { if (paused) v.pause(); else v.play().catch(() => {}); }
  if (!paused && playlist && playlist.slides.length) {
    const slide = playlist.slides[index];
    if (video && vidSlide === slide && slide.until_end && !slide.loop) { armVideoEnd(slide); return; }
    timer = setTimeout(next, Math.max(2, (slide && slide.duration) || 5) * 1000);
  }
}

// ---------------------------------------------------------------- video slides
// Das Standbild liegt im Canvas (Übergänge wie bei Bildern), das Video darüber blendet ein, sobald es läuft.
function stopVideo(ms = 600) {
  const v = video;
  video = null; vidSlide = null;
  if (!v) return;
  v.onended = v.onerror = v.onplaying = null;
  v.style.transition = `opacity ${ms}ms ease`;
  v.style.opacity = "0";
  setTimeout(() => { v.pause(); v.removeAttribute("src"); v.load(); v.remove(); }, ms + 50);
}

function armVideoEnd(slide) {
  // ganze Videolänge: weiter am Ende, Sicherheitsnetz falls „ended“ nie kommt
  clearTimeout(timer);
  const left = video && isFinite(video.duration) ? Math.max(1, video.duration - video.currentTime) : (slide.duration || 60);
  timer = setTimeout(next, (left + 5) * 1000);
}

function playVideo(slide, ms, offset = 0) {
  stopVideo(ms);
  const v = document.createElement("video");
  if (offset) v.addEventListener("loadedmetadata", () => { if (isFinite(v.duration)) v.currentTime = slide.loop ? offset % v.duration : Math.min(offset, Math.max(0, v.duration - 0.5)); }, { once: true });
  v.playsInline = true; v.autoplay = true; v.preload = "auto";
  v.setAttribute("playsinline", "");
  setSound(v);
  v.loop = !!slide.loop;
  v.style.objectFit = slide.fit === "cover" ? "cover" : "contain";
  v.onplaying = () => { v.style.transition = "opacity 400ms ease"; v.style.opacity = "1"; };
  v.onerror = () => { console.warn("video failed", slide.url); if (video === v && slide.until_end && !paused) { clearTimeout(timer); timer = setTimeout(next, 3000); } };
  if (slide.until_end && !slide.loop) v.onended = () => { if (video === v && !paused) next(); };
  v.src = slide.url;
  vidBox.appendChild(v);
  video = v; vidSlide = slide;
  playSafe(v);
}

// Ton: global (Einstellungen) und je Präsentation abschaltbar; Vorschauen bleiben stumm
function setSound(v) {
  const on = !PREVIEW && !!(playlist && playlist.sound);
  v.muted = !on;
  if (!on) v.setAttribute("muted", "");
}
// Browser ohne Erlaubnis für Autoplay mit Ton: stumm weiterspielen statt stehen bleiben
function playSafe(v) {
  v.play().catch(() => { if (!v.muted) { v.muted = true; v.play().catch(() => {}); } });
}

// Video-Ebenen: <video> unter der Folie, die Folie hat an der Stelle ein Loch (render.js „videoHoles“)
function startLayerVideos(geo, slide, ms) {
  const vids = playlist.videos || {};
  const layers = geo && geo.layout && slide && slide.kind !== "media"
    ? combinedLayers(geo.layout, geo.overlays).filter((l) => l.type === "video" && vids[l.media_id] && layerShown(l, slide.data)) : [];
  const old = layerVids;
  layerVids = [];
  for (const l of layers) {
    const key = JSON.stringify([l.media_id, l.x, l.y, l.w, l.h, l.fit, l.radius, l.rotation, l.fill, l.loop, geo.s, geo.ox, geo.oy]);
    const i = old.findIndex((o) => o.key === key);
    if (i >= 0) { layerVids.push(old.splice(i, 1)[0]); continue; } // gleiches Video an gleicher Stelle läuft weiter
    const v = document.createElement("video");
    v.playsInline = true; v.autoplay = true; v.preload = "auto";
    v.setAttribute("playsinline", "");
    v.loop = l.loop !== false;
    v.poster = (playlist.media || {})[l.media_id] || "";
    setSound(v);
    Object.assign(v.style, {
      left: geo.ox + l.x * geo.s + "px", top: geo.oy + l.y * geo.s + "px", width: l.w * geo.s + "px", height: l.h * geo.s + "px",
      objectFit: l.fit === "contain" ? "contain" : l.fit === "stretch" ? "fill" : "cover",
      borderRadius: (l.radius || 0) * geo.s + "px", background: l.fill || "transparent",
      transform: l.rotation ? `rotate(${l.rotation}deg)` : "",
      opacity: l.opacity === undefined || l.opacity === null || l.opacity === "" ? "1" : String(l.opacity),
    });
    v.onerror = () => console.warn("video layer failed", vids[l.media_id]);
    v.src = vids[l.media_id];
    lvidBox.appendChild(v);
    layerVids.push({ key, v });
    if (paused) v.pause(); else playSafe(v);
  }
  for (const o of old) stopLayerVideo(o.v, ms);
}
function stopLayerVideo(v, ms = 0) {
  setTimeout(() => { v.pause(); v.removeAttribute("src"); v.load(); v.remove(); }, ms + 50);
}
function stopLayerVideos(ms = 0) {
  for (const o of layerVids) stopLayerVideo(o.v, ms);
  layerVids = [];
}

function step(dir) {
  if (!playlist || !playlist.slides.length || playlist.blank || playlist.camera) return;
  if (dir > 0) { next(); return; }
  if (history.length < 2) return;
  history.pop();
  const prev = history[history.length - 1];
  show(prev.index, prev.layout, false);
}

function fitStage() {
  const d = playlist.display;
  const W = d.width, H = d.height, rot = ((d.rotation || 0) % 360 + 360) % 360;
  const vw = window.innerWidth, vh = window.innerHeight;
  const rotated = rot === 90 || rot === 270;
  const scale = Math.min(vw / (rotated ? H : W), vh / (rotated ? W : H));
  stage.style.width = W + "px";
  stage.style.height = H + "px";
  stage.style.transform = `translate(-50%,-50%) rotate(${rot}deg) scale(${scale})`;
  const dpr = window.devicePixelRatio || 1;
  const newScale = Math.min(1, scale * dpr);
  if (Math.abs(newScale - renderScale) > 0.001 || front.width !== Math.round(W * newScale)) {
    renderScale = newScale;
    for (const c of [front, back, fx, pfx]) {
      c.width = Math.round(W * renderScale);
      c.height = Math.round(H * renderScale);
    }
  }
}

async function fetchJSON(url) {
  const sep = url.includes("?") ? "&" : "?";
  const r = await fetch(url + sep + (PREVIEW ? "preview=1&" : "") + "t=" + Date.now(), { cache: "no-store" });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

async function loadPlaylist() {
  const pl = await fetchPlaylist();
  if (pl) setOpening(pl.opening, clock);
  return pl;
}
async function fetchPlaylist() {
  try {
    const pl = await fetchJSON(API + "/playlist" + (AT ? `?at=${encodeURIComponent(AT)}&manual=${params.get("manual") === "0" ? "0" : "1"}${params.get("seed") ? "&seed=" + encodeURIComponent(params.get("seed")) : ""}` : ""));
    if (!AT) { try { localStorage.setItem(CACHE_KEY, JSON.stringify(pl)); } catch (e) { /* quota */ } }
    return pl;
  } catch (e) {
    console.warn("playlist fetch failed, using cache", e);
    try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch (e2) { return null; }
  }
}

function applyMessage(msg) {
  if (!msg || !msg.text) { ticker.style.display = "none"; ticker.innerHTML = ""; return; }
  const st = (playlist && playlist.settings && playlist.settings.ticker_style) || {};
  const size = st.size || 64;
  if (ticker.dataset.text === msg.text) return;
  ticker.dataset.text = msg.text;
  ticker.style.display = "block";
  ticker.style.background = st.background || "#000000cc";
  ticker.style.color = st.color || "#fff";
  ticker.style.font = `600 ${size}px sans-serif`;
  ticker.style.padding = `${size * 0.3}px 0`;
  const span = document.createElement("span");
  span.textContent = msg.text;
  const seconds = Math.max(12, msg.text.length * 0.25 + 10);
  span.style.animationDuration = seconds + "s";
  ticker.innerHTML = "";
  ticker.appendChild(span);
}

async function pollState() {
  try {
    const slide = playlist && playlist.slides[index] ? (playlist.slides[index].item_id || playlist.slides[index].kind) : "";
    const st = await fetchJSON(
      `${API}/state?screen=${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio || 1}&slide=${encodeURIComponent(slide)}`
    );
    if (signature && st.signature !== signature) needsReload = true;
    if (!PREVIEW && st.reload !== undefined) {
      if (reloadMark === null) reloadMark = st.reload;
      else if (st.reload !== reloadMark) { location.reload(); return; }
    }
    if (st.live && !PREVIEW) {
      if (assets === null) assets = st.live.assets;
      else if (st.live.assets === assets || st.live.restart_needed) pendingAssets = null;
      // reload only once the new state was seen twice in a row (HACS may still be writing files)
      else if (pendingAssets === st.live.assets) { location.reload(); return; }
      else pendingAssets = st.live.assets;
    }
    applyMessage(st.message);
    if (needsReload && (!playlist || playlist.blank || playlist.camera || !playlist.slides.length || paused)) {
      start();
    } else if (needsReload && !sockOpen) refreshNow();
  } catch (e) { /* offline – keep playing */ }
  const interval = ((playlist && playlist.settings && playlist.settings.poll_interval) || 20) * 1000;
  setTimeout(pollState, interval);
}

function debug(text) { if (debugBox) debugBox.textContent = text; }

function showCamera(entities, fadeMs) {
  camBox.innerHTML = "";
  const n = entities.length;
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  camBox.style.display = "grid";
  camBox.style.gridTemplateColumns = `repeat(${cols},1fr)`;
  camBox.style.gridTemplateRows = `repeat(${rows},1fr)`;
  camBox.style.transition = `opacity ${fadeMs}ms`;
  for (const ent of entities) {
    const cell = document.createElement("div");
    cell.className = "cell";
    const img = document.createElement("img");
    img.src = `${API}/camera/${encodeURIComponent(ent)}`;
    img.onerror = () => {
      // fall back to snapshots if MJPEG is not available
      if (img.dataset.snap) return;
      img.dataset.snap = "1";
      const refresh = () => {
        if (!img.isConnected) return;
        img.src = `${API}/camera/${encodeURIComponent(ent)}?mode=snapshot&t=${Date.now()}`;
        setTimeout(refresh, 1000);
      };
      refresh();
    };
    cell.appendChild(img);
    camBox.appendChild(cell);
  }
  requestAnimationFrame(() => (camBox.style.opacity = "1"));
}

function hideCamera() {
  if (camBox.style.display === "none") return;
  camBox.style.opacity = "0";
  setTimeout(() => {
    for (const img of camBox.querySelectorAll("img")) img.src = "";
    camBox.innerHTML = "";
    camBox.style.display = "none";
  }, 1000);
}

// Bei automatischer Layoutauswahl (slide.auto) wird ein dafür freigegebenes Layout zufällig gespiegelt.
// Beim Neuzeichnen derselben Folie (forced) bleibt die zuletzt gewählte Variante.
let lastMirror = "";
function pickLayout(slide, forced) {
  if (forced && playlist.layouts[forced]) {
    const keep = forced === lastLayout ? lastMirror : "";
    lastLayout = forced; lastMirror = keep;
    return keep ? mirrorLayout(playlist.layouts[forced], keep) : playlist.layouts[forced];
  }
  const ids = (slide.layouts || []).filter((id) => layoutAllowedNow(playlist.layouts[id]));
  if (!ids.length) return null;
  const unique = [...new Set(ids)];
  let pool = ids;
  if (unique.length > 1 && lastLayout) pool = ids.filter((i) => i !== lastLayout);
  const id = pool[Math.floor(Math.random() * pool.length)];
  lastLayout = id;
  const lay = slide.auto ? randomMirror(playlist.layouts[id]) : playlist.layouts[id];
  lastMirror = (lay && lay.mirrored) || "";
  return lay;
}

async function drawSlide(canvas, slide, forced) {
  const ctx = canvas.getContext("2d");
  const W = playlist.display.width, H = playlist.display.height;
  ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
  canvas.parentNode.querySelector(".els").textContent = ""; // einzeln animierte Ebenen der vorigen Folie
  if (slide.kind === "media") {
    await renderMedia(ctx, W, H, slide.video ? slide.poster : slide.url, slide.fit, slide.background);
    return;
  }
  const layout = pickLayout(slide, forced);
  if (!layout) { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); return; }
  // scale layout into display if sizes differ (contain)
  const s = Math.min(W / layout.width, H / layout.height);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  const ox = (W - layout.width * s) / 2, oy = (H - layout.height * s) / 2;
  ctx.translate(ox, oy);
  ctx.scale(s, s);
  const overlays = overlaysFor(layout, (playlist.overlays || []).map((id) => playlist.layouts[id]));
  // Ebenen mit Einblend-Animation: eigene Zeichenfläche im Folien-Container; Ebenen mit Partikeln: Rahmen merken
  const { layerCtx, fxs } = layerBoxes(canvas.parentNode.querySelector(".els"), layout, { s, ox, oy, k: renderScale * s });
  await renderLayout(ctx, layout, slide.data, playlist.media || {}, { effects: false, overlays, videoHoles: true, layerCtx });
  return { layout, overlays, s, ox, oy, fxs };
}

// Partikel der Folie (Folien-Einstellung) und ihrer Ebenen, verzögert ab Beginn des Übergangs
function startParticles(slide, geo) {
  if (!particles) return;
  particles.cancel();
  const sec = (v, d) => Math.max(0, Number(v ?? d) || 0) * 1000;
  if (slide.particles) particles.run(slide.particles, null, sec(slide.particles_delay, 0));
  for (const f of (geo && geo.fxs) || []) particles.run(f.kind, f.rect, sec(f.delay, 0.6));
}

function stopEffects() {
  if (fxRun) { fxRun.stop(); fxRun = null; }
  fxKey = "";
}

// animated effect layers of the slide shown now (overlay canvas above the slide)
function startEffects(geo, slide, ms) {
  const layers = geo && geo.layout ? resolveEffectLayers(combinedLayers(geo.layout, geo.overlays)).filter((l) => l.type === "effect" && layerShown(l, slide.data)) : [];
  // same effect on consecutive slides keeps running (no flicker between slides)
  const key = JSON.stringify([layers, geo && [geo.s, geo.ox, geo.oy]]);
  if (fxRun && key === fxKey) return;
  stopEffects();
  if (!layers.length) return;
  fxKey = key;
  fx.style.transition = "none";
  fx.style.opacity = "0";
  fxRun = runEffects(fx, layers, (ctx) => {
    ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
    ctx.translate(geo.ox, geo.oy);
    ctx.scale(geo.s, geo.s);
  });
  void fx.offsetWidth;
  fx.style.transition = `opacity ${ms}ms ease`;
  fx.style.opacity = "1";
}

// opts.pool: erlaubte Übergänge für „Zufällig“; opts.still: Ebenen ohne Einblend-Animation zeigen (Aktualisierung)
function transitionTo(type, ms, opts = {}) {
  const prevC = front, nextC = back;
  const prev = prevC.parentNode, next = nextC.parentNode;
  type = resolveTransition(type, opts.pool);
  const half = ((playlist && playlist.display && playlist.display.width) || 1920) / 2; // Würfel dreht um seine Mitte
  const dur = runTransition(prev, next, type, ms, { band, half, still: opts.still });
  front = nextC;
  back = prevC;
  clearTimeout(transitionTo.t);
  transitionTo.t = setTimeout(() => {
    prev.className = "sbox";
    prev.style.visibility = "hidden";
    prevC.style.transition = "none"; prevC.style.transform = "none"; // Ken Burns zurücksetzen
  }, dur + 80);
  return nextC;
}

function kenburns(canvas, seconds) {
  // slow zoom while the slide is visible
  canvas.style.transition = `opacity 1s ease, transform ${seconds}s linear`;
  requestAnimationFrame(() => (canvas.style.transform = "scale(1.06)"));
}

// a slide whose layouts are all limited to "only while open/closed" is skipped at the moment
function slideAllowed(slide) {
  if (!slide || slide.kind !== "item") return true;
  const ids = slide.layouts || [];
  return !ids.length || ids.some((id) => layoutAllowedNow(playlist.layouts[id]));
}

async function next(tries = 0) {
  clearTimeout(timer);
  if (needsReload && role !== "follower") return start();
  if (!playlist || !playlist.slides.length) {
    timer = setTimeout(start, 15000);
    return;
  }
  let i = index + 1;
  let forced = null;
  if (!isNaN(startAt)) {
    i = Math.max(0, Math.min(startAt, playlist.slides.length - 1)); startAt = NaN;
    if (startLayout && (playlist.slides[i].layouts || []).includes(startLayout)) forced = startLayout;
    startLayout = null;
  }
  if (i >= playlist.slides.length) {
    // refresh each loop (shuffle, new items, calendar)
    const pl = await loadPlaylist();
    if (pl) { playlist = pl; signature = pl.signature; history = []; }
    i = 0;
    if (!playlist.slides.length) return start();
  }
  if (!slideAllowed(playlist.slides[i])) {
    if (tries > playlist.slides.length) {
      // nothing fits right now (e.g. only "while open" slides) -> black, check again in a minute
      index = -1; stopEffects(); stopVideo(); stopLayerVideos(); back.getContext("2d").clearRect(0, 0, back.width, back.height); back.parentNode.querySelector(".els").textContent = ""; particles && particles.stop(); transitionTo("fade", 800);
      timer = setTimeout(() => next(), 60000);
      return;
    }
    index = i;
    return next(tries + 1);
  }
  return show(i, forced, true);
}

async function show(i, forcedLayout, push, at) {
  clearTimeout(timer);
  const seq = ++showSeq;
  index = i;
  const slide = playlist.slides[index];
  let layoutId = null;
  const ms = ((playlist.settings && playlist.settings.transition_duration) || 1.2) * 1000;
  try {
    if (slide.kind === "camera") {
      if (!(await syncPoint(seq, slide, null, at))) return;
      stopEffects();
      stopVideo(ms);
      stopLayerVideos(ms);
      showCamera(slide.entities, ms);
    } else {
      // preload next slide images in the background
      const geo = await drawSlide(back, slide, forcedLayout);
      layoutId = geo && geo.layout ? geo.layout.id : null;
      if (!(await syncPoint(seq, slide, layoutId, at))) return;
      const shown = transitionTo(slide.transition, ms, { pool: slide.transition_pool });
      startParticles(slide, geo);
      // joined late (mirror opened in the middle of a video): start the video where the TV is now
      const late = at !== undefined ? (serverNow() - at) / 1000 : 0;
      if (slide.kind === "media" && slide.video) playVideo(slide, ms, late > 0.5 ? late : 0); else stopVideo(ms);
      startLayerVideos(geo, slide, ms);
      startEffects(geo, slide, ms);
      if (slide.transition === "kenburns") kenburns(shown, slide.duration);
      hideCamera();
    }
  } catch (e) {
    console.error("slide failed", e);
  }
  debug(`${playlist.presentation.name} (${playlist.presentation.source})\n` +
        `Folie ${index + 1}/${playlist.slides.length}: ${slide.kind} ${slide.data ? slide.data.name : slide.title || ""}`);
  if (push) { history.push({ index, layout: layoutId }); if (history.length > 100) history.shift(); }
  showInfo(slide, layoutId);
  reportNow(ms + 150, layoutId);
  sendStatus();
  prefetch(index + 1);
  if (paused) { if (video) video.pause(); return; }
  // follower: the leader decides when to go on; only if it stays silent, go on alone
  if (role === "follower") { timer = setTimeout(next, (Math.max(2, slide.duration || 60) + 20) * 1000); return; }
  if (video && vidSlide === slide && slide.until_end && !slide.loop) armVideoEnd(slide);
  // leader: the announcement lead of the next slide is part of this slide's time
  else timer = setTimeout(next, Math.max(2, slide.duration) * 1000 - (announcing() ? SYNC_LEAD : 0));
}

// ---------------------------------------------------------------- synchronised groups
// The leader announces each slide with a common start time (server clock) a moment ahead; every follower draws
// the same slide (same layout where it has it) and all of them change at that moment.
function slideKey(s) {
  if (!s) return "";
  return `${s.kind}|${s.item_id || s.url || (s.layouts || []).join(",") || (s.entities || []).join(",") || s.layout_id || s.title || ""}`;
}

// leader of a synchronised group, or a TV mirrored by a preview: announce each slide ahead
const announcing = () => sockOpen && !MIRROR && (role === "leader" || (observed && role !== "follower"));

async function syncPoint(seq, slide, layoutId, at) {
  if (seq !== showSeq) return false; // a newer slide was requested meanwhile
  if (announcing() && at === undefined) {
    at = serverNow() + SYNC_LEAD;
    sockSend({ t: "show", key: slideKey(slide), i: index, n: playlist.slides.length, layout: layoutId, at, signature, duration: slide.duration });
  }
  if (at !== undefined) {
    const wait = at - serverNow();
    if (wait > 0) await new Promise((r) => setTimeout(r, Math.min(wait, 5000)));
  }
  return seq === showSeq;
}

async function followShow(m) {
  if (role !== "follower" || paused || !playlist || playlist.blank || playlist.camera) return;
  if ((m.signature && m.signature !== signature) || (m.i === 0 && index > 0)) {
    const pl = await loadPlaylist();
    if (pl && !pl.blank && !pl.camera) { playlist = pl; signature = pl.signature; needsReload = false; }
  }
  const slides = playlist.slides;
  if (!slides.length) return;
  let i = -1;
  if (slides.length === m.n && slideKey(slides[m.i]) === m.key) i = m.i;
  else {
    for (let k = 1; k <= slides.length && i < 0; k++) {
      const j = (index + k + slides.length) % slides.length;
      if (slideKey(slides[j]) === m.key) i = j;
    }
  }
  if (i < 0) i = (m.i || 0) % slides.length;
  const s = slides[i];
  const forced = m.layout && (s.layouts || []).includes(m.layout) && playlist.layouts[m.layout] ? m.layout : null;
  show(i, forced, true, m.at);
}

function setRole(r) {
  if (MIRROR) return; // a mirror always follows
  const was = role;
  role = r || null;
  debug(`Synchron: ${role || "aus"}`);
  if (was === role) return;
  if (!playlist || playlist.blank || playlist.camera || !playlist.slides.length || paused) return;
  clearTimeout(timer);
  if (role === "follower") {
    const slide = playlist.slides[index];
    timer = setTimeout(next, (Math.max(2, (slide && slide.duration) || 10) + 20) * 1000);
  } else {
    timer = setTimeout(next, 2000); // leader (or alone again): go on shortly
  }
}

// ---------------------------------------------------------------- content changed (pushed over the socket)
// Load the playlist again at once. Same kind of state (playing / black / camera): keep the slide shown and redraw it
// if its content changed (e.g. a price), otherwise start over.
async function refreshNow() {
  const pl = await loadPlaylist();
  if (!pl) return;
  const same = playlist && !!pl.blank === !!playlist.blank && JSON.stringify(pl.camera || null) === JSON.stringify(playlist.camera || null)
    && JSON.stringify(pl.display) === JSON.stringify(playlist.display) && pl.slides.length && playlist.slides.length;
  if (!same) { start(); return; }
  const cur = playlist.slides[index];
  const old = JSON.stringify(cur || null);
  const oldLayouts = playlist.layouts;
  playlist = pl; signature = pl.signature; needsReload = false;
  applyMessage(pl.message);
  await loadFonts(pl.fonts);
  let i = pl.slides.findIndex((s) => slideKey(s) === slideKey(cur));
  if (i < 0) i = Math.min(index, pl.slides.length - 1);
  index = i;
  history = [{ index, layout: lastLayoutId }];
  const now = pl.slides[index];
  const layChanged = lastLayoutId && JSON.stringify(oldLayouts[lastLayoutId] || null) !== JSON.stringify(pl.layouts[lastLayoutId] || null);
  if (now && now.kind === "item" && !video && !layerVids.length && (JSON.stringify(now) !== old || layChanged)) {
    const forced = lastLayoutId && pl.layouts[lastLayoutId] ? lastLayoutId : null;
    const geo = await drawSlide(back, now, forced);
    transitionTo("fade", 500, { still: true });
    startEffects(geo, now, 500);
    reportNow(650, geo && geo.layout ? geo.layout.id : null);
  }
}

// ---------------------------------------------------------------- socket
function sockSend(msg) {
  if (sock && sockOpen) { try { sock.send(JSON.stringify(msg)); } catch (e) { /* closing */ } }
}

function sendStatus() {
  if (!sockOpen || MIRROR) return;
  const slide = playlist && playlist.slides && playlist.slides[index];
  sockSend({
    t: "status", screen: `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio || 1}`,
    slide: slide ? (slide.item_id || slide.kind) : "", ua: navigator.userAgent,
    playing: !cast && !!(playlist && !playlist.blank && !playlist.camera && playlist.slides.length),
  });
}

function ping() { sockSend({ t: "ping", c: Date.now() }); }

function onPong(m) {
  const t = Date.now(), rtt = t - m.c;
  if (rtt < 0 || rtt > 5000) return;
  // keep the sample with the shortest round trip (best estimate); let it age so drift is followed
  if (rtt <= bestRtt * 1.5 || bestRtt === Infinity) {
    bestRtt = Math.min(bestRtt, rtt);
    clockOffset = m.s - (m.c + rtt / 2);
  }
}

function identify(m) {
  identBox.innerHTML = "";
  const b = document.createElement("b"); b.textContent = m.name || "Fernseher";
  const sp = document.createElement("span");
  const d = playlist && playlist.display;
  sp.textContent = [m.group, d ? `${d.width}×${d.height}` : "", role ? (role === "leader" ? "synchron – führt" : "synchron – folgt") : ""].filter(Boolean).join(" · ");
  identBox.append(b, sp);
  identBox.style.display = "flex";
  clearTimeout(identBox._t);
  identBox._t = setTimeout(() => (identBox.style.display = "none"), (m.seconds || 15) * 1000);
}

function hardReload() {
  try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* blocked */ }
  const done = () => location.reload();
  if (window.caches && caches.keys) caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))).then(done, done);
  else done();
}

function onSocket(m) {
  switch (m.t) {
    case "hello":
      if (signature && m.signature !== signature) { needsReload = true; refreshNow(); }
      applyMessage(m.message);
      clockOffset = m.server - Date.now(); bestRtt = Infinity;
      for (let k = 0; k < 5; k++) setTimeout(ping, k * 400);
      sendStatus();
      break;
    case "pong": onPong(m); break;
    case "sig": if (m.signature !== signature) { needsReload = true; refreshNow(); } break;
    case "msg": applyMessage(m.message); break;
    case "reload": if (m.hard) hardReload(); else location.reload(); break;
    case "identify": identify(m); break;
    case "watch": { const was = isWatched(); watchUntil = Date.now() + 20000; if (!was) reportNow(0); break; }
    case "cmd":
      if (m.cmd === "next") step(1);
      else if (m.cmd === "prev") step(-1);
      else if (m.cmd === "pause") togglePause(true);
      else if (m.cmd === "resume") togglePause(false);
      if (isWatched()) reportNow(1500);
      break;
    case "sync": setRole(m.role); break;
    case "observed": observed = m.n > 0; break;
    case "show": followShow(m); break;
    case "cast": onCast(m); break;
    default: break;
  }
}

// ---------------------------------------------------------------- RemoteLink: PC screen over the signage
// The page comes from the PC itself (http://<PC>:<port>/cast/…) and reports over postMessage:
// waiting (asks its user / waits for the picture), playing, ended, denied. The ticket in the URL binds to the
// first device that opens it, so previews and mirrors never load it. The signage below is held meanwhile.
const CAST_FIRST_MS = 20000;   // no word at all from the page
const CAST_WAIT_MS = 60000;    // "waiting" without "playing"

function onCast(m) {
  if (MIRROR || PREVIEW) {
    castNote.textContent = m.note ? `Am Fernseher läuft gerade: ${m.note}` : "";
    castNote.style.display = m.note ? "block" : "none";
    return;
  }
  if (!m.url) { removeCast(); return; }
  if (castEnded.has(m.cid)) { sockSend({ t: "cast_end", cid: m.cid, reason: castEnded.get(m.cid) }); return; }
  if (cast && cast.cid === m.cid) return; // the same cast again (hello after a reconnect)
  let origin;
  try { origin = new URL(m.url).origin; } catch (e) { return; }
  removeCast();
  const frame = document.createElement("iframe");
  frame.id = "cast";
  frame.allow = "autoplay; fullscreen";
  frame.referrerPolicy = "no-referrer";
  frame.src = m.url;
  cast = { cid: m.cid, origin, frame, timer: null, held: paused };
  castWatch(CAST_FIRST_MS, "timeout");
  document.body.appendChild(frame);
  holdSignage(true);
}

function castWatch(ms, reason) {
  clearTimeout(cast.timer);
  cast.timer = ms ? setTimeout(() => finishCast(reason), ms) : null;
}

function onCastMessage(e) {
  if (!cast || e.source !== cast.frame.contentWindow || e.origin !== cast.origin) return;
  const st = e.data && e.data.remotelink;
  if (st === "waiting") castWatch(CAST_WAIT_MS, "timeout");
  else if (st === "playing") castWatch(0);
  else if (st === "ended" || st === "denied") finishCast(st);
}

function finishCast(reason) {
  if (!cast) return;
  const cid = cast.cid;
  castEnded.set(cid, reason);
  if (castEnded.size > 20) castEnded.delete(castEnded.keys().next().value);
  removeCast();
  sockSend({ t: "cast_end", cid, reason });
}

function removeCast() {
  if (!cast) return;
  clearTimeout(cast.timer);
  cast.frame.remove();
  const held = cast.held;
  cast = null;
  holdSignage(false, held);
}

// Unter dem PC-Bild rechnet die Signage nichts: Folienwechsel, Videos, Effekte, Partikel und Kamera-Streams
// halten an (die Display Casts sind schwach). Danach geht es mit der nächsten Folie frisch weiter.
function holdSignage(on, wasPaused) {
  if (on) {
    paused = true;
    clearTimeout(timer);
    if (video) video.pause();
    for (const { v } of layerVids) v.pause();
    stopEffects();
    if (particles) particles.stop();
    for (const img of camBox.querySelectorAll("img")) { if (img.src) { img.dataset.castSrc = img.src; img.src = ""; } }
    stage.style.visibility = "hidden";
  } else {
    stage.style.visibility = "";
    for (const img of camBox.querySelectorAll("img")) { if (img.dataset.castSrc) { img.src = img.dataset.castSrc; delete img.dataset.castSrc; } }
    paused = !!wasPaused;
    if (!paused) {
      pauseBox.style.display = "none";
      if (playlist && playlist.slides.length && !playlist.blank && !playlist.camera && role !== "follower") next();
      else togglePause(false);
    }
  }
  sendStatus();
}

function connectSocket() {
  if ((PREVIEW && !MIRROR) || !("WebSocket" in window)) return;
  const url = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + API + "/ws" + (MIRROR ? "?observe=1" : "");
  let ws;
  try { ws = new WebSocket(url); } catch (e) { setTimeout(connectSocket, 10000); return; }
  sock = ws;
  ws.onopen = () => { sockOpen = true; sockRetry = 0; };
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (err) { return; } onSocket(m); };
  ws.onclose = () => {
    if (sock !== ws) return;
    sockOpen = false; sock = null;
    if (role) setRole(null); // alone again until the group is back
    sockRetry = Math.min(sockRetry + 1, 6);
    setTimeout(connectSocket, [1, 2, 5, 10, 20, 30, 30][sockRetry] * 1000);
  };
  ws.onerror = () => { /* onclose follows */ };
}
setInterval(() => { if (sockOpen) { ping(); sendStatus(); } }, 30000);

function showInfo(slide, layoutId) {
  if (!AT) return;
  const lay = layoutId && playlist.layouts[layoutId];
  const esc = (t) => String(t || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  infoBox.style.display = "block";
  infoBox.innerHTML = `<b>Vorschau ${esc(new Date(AT).toLocaleString("de-AT", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))}</b>`
    + ` · Folie ${index + 1}/${playlist.slides.length} · ${esc((slide.why && slide.why.text) || "")}`
    + (lay ? ` · Layout „${esc(lay.name)}“` : "") + " · ← → blättern, Leertaste Pause";
}

// ---------------------------------------------------------------- remote control from the phone
// The phone sends "prev" / "next" (long poll, answered immediately); while it watches, the player posts a small
// picture of the slide shown plus a short description.
let lastLayoutId = null;
function reportNow(delay = 0, layoutId) {
  if (layoutId !== undefined) lastLayoutId = layoutId;
  if (!isWatched() || PREVIEW) return;
  clearTimeout(nowTimer);
  nowTimer = setTimeout(sendNow, delay);
}

async function sendNow() {
  if (!isWatched() || !playlist) return;
  const slide = playlist.slides && playlist.slides[index];
  const lay = lastLayoutId && playlist.layouts[lastLayoutId];
  const info = {
    presentation: playlist.presentation ? playlist.presentation.name : "",
    index: index + 1, count: (playlist.slides || []).length, paused,
    blank: !!playlist.blank, camera: !!playlist.camera || !!(slide && slide.kind === "camera"),
    kind: slide ? slide.kind : "", title: slide ? ((slide.data && slide.data.name) || slide.title || "") : "",
    layout: lay ? lay.name : "", why: slide && slide.why ? slide.why.text : "",
    width: playlist.display.width, height: playlist.display.height,
  };
  let image = null;
  try {
    if (!info.blank && !info.camera && front.width) {
      const sc = Math.min(1, 720 / front.width);
      const c = document.createElement("canvas");
      c.width = Math.round(front.width * sc); c.height = Math.round(front.height * sc);
      const ctx = c.getContext("2d");
      const k = renderScale * sc;
      for (const { v } of layerVids) {
        if (v.readyState < 2) continue;
        try { ctx.drawImage(v, parseFloat(v.style.left) * k, parseFloat(v.style.top) * k, parseFloat(v.style.width) * k, parseFloat(v.style.height) * k); } catch (e) { /* not drawable */ }
      }
      ctx.drawImage(front, 0, 0, c.width, c.height);
      // einzeln eingeblendete Ebenen liegen auf eigenen Zeichenflächen (Endzustand der Animation)
      for (const el of front.parentNode.querySelectorAll(".el")) {
        const cv = el.firstChild;
        try { ctx.drawImage(cv, parseFloat(el.style.left) * k, parseFloat(el.style.top) * k, parseFloat(el.style.width) * k, parseFloat(el.style.height) * k); } catch (e) { /* not drawable */ }
      }
      if (video && video.readyState >= 2) {
        try { ctx.drawImage(video, 0, 0, c.width, c.height); } catch (e) { /* not drawable */ }
      }
      image = c.toDataURL("image/jpeg", 0.7);
    }
  } catch (e) { image = null; /* tainted canvas etc. */ }
  try {
    await fetch(API + "/now", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image, info }) });
  } catch (e) { /* offline */ }
}

async function remoteLoop() {
  let seq = -1;
  for (;;) {
    if (sockOpen) { seq = -1; await new Promise((res) => setTimeout(res, 3000)); continue; }
    try {
      const r = await fetchJSON(`${API}/remote?seq=${seq}`);
      const first = seq < 0;
      seq = r.seq;
      const was = watched;
      watched = !!r.watch;
      if (!first) for (const c of r.cmds || []) step(c === "prev" ? -1 : 1);
      if (watched && (!was || !(r.cmds || []).length)) reportNow(0);
    } catch (e) {
      await new Promise((res) => setTimeout(res, 5000));
    }
  }
}

function prefetch(i) {
  const s = playlist.slides[i % playlist.slides.length];
  if (!s) return;
  if (s.kind === "media") loadImage(s.video ? s.poster : s.url);
  else if (s.kind === "item") for (const id of s.layouts || []) {
    const lay = playlist.layouts[id];
    if (lay) preloadSlide(lay, s.data, playlist.media || {});
  }
}

async function start() {
  clearTimeout(timer);
  needsReload = false;
  const pl = await loadPlaylist();
  if (!pl) { timer = setTimeout(start, 10000); return; }
  playlist = pl;
  signature = pl.signature;
  fitStage();
  await loadFonts(pl.fonts);
  applyMessage(pl.message);
  blank.style.display = pl.blank ? "block" : "none";
  index = -1;
  history = [];
  if (pl.blank) { stopEffects(); stopVideo(); stopLayerVideos(); hideCamera(); debug("Schwarz / aus"); reportNow(0); sendStatus(); return; }
  if (pl.camera) {
    stopEffects();
    stopVideo();
    stopLayerVideos();
    showCamera(pl.camera.entities, 800);
    debug("Kamera: " + pl.camera.entities.join(", "));
    sendStatus();
    return;
  }
  hideCamera();
  next();
}

setup();
start().then(() => { if (!AT) pollState(); if (!PREVIEW) remoteLoop(); connectSocket(); });

// safety net: full reload once a day at ~04:00 to avoid memory creep on the device
setInterval(() => {
  const d = new Date();
  if (d.getHours() === 4 && d.getMinutes() === 0 && !PREVIEW) location.reload();
}, 60000);
