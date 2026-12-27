// Live-Vorschau der Animationen im Layout-Editor: schwebendes Fenster, spielt Übergang, Einblend-Animationen
// und Partikel wie auf den Fernsehern ab – auf Wunsch in Schleife. Jeder Durchlauf liest den aktuellen Stand
// des Layouts, Änderungen im Editor sind also beim nächsten Durchlauf zu sehen.
import { h, icon, I } from "./ui.js";
import { renderLayout } from "./render.js";
import { TRANSITIONS, TRANSITION_CSS, ELEMENT_ANIMS } from "./transitions.js";
import { PARTICLES, createParticles } from "./particles.js";
import { layerBoxes, playElements, elementsEnd, resolveTransition, runTransition } from "./slide-anim.js";

const CSS = `
.anprev{position:fixed;right:18px;bottom:18px;z-index:9000;background:var(--card-background-color,#1e1e1e);color:var(--primary-text-color,#eee);
  border:1px solid var(--divider-color,#444);border-radius:10px;box-shadow:0 10px 40px rgba(0,0,0,.45);font-size:13px;user-select:none}
.anprev .ap-head{display:flex;align-items:center;gap:8px;padding:6px 8px 6px 12px;cursor:move;border-bottom:1px solid var(--divider-color,#444)}
.anprev .ap-head b{flex:1}
.anprev .ap-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:8px 10px}
.anprev .ap-bar select,.anprev .ap-bar input[type=number]{font:inherit;padding:2px 4px}
.anprev .ap-bar label{display:inline-flex;align-items:center;gap:4px;cursor:pointer}
.anprev .ap-seg{display:inline-flex;border:1px solid var(--divider-color,#555);border-radius:6px;overflow:hidden}
.anprev .ap-seg button{font:inherit;border:0;padding:3px 9px;background:transparent;color:inherit;cursor:pointer}
.anprev .ap-seg button.on{background:var(--primary-color,#03a9f4);color:#fff}
.anprev .ap-ib{border:0;background:transparent;color:inherit;cursor:pointer;padding:3px;border-radius:5px;display:inline-flex}
.anprev .ap-ib:hover{background:rgba(127,127,127,.2)}
.anprev .ap-ib svg{width:18px;height:18px;fill:currentColor}
.anprev .ap-stage-wrap{padding:0 10px 10px}
.anprev .ap-note{padding:0 10px 8px;opacity:.7;font-size:12px;max-width:100%}
`;
const cssDone = new WeakSet();
function addCss(host) {
  if (cssDone.has(host)) return;
  cssDone.add(host);
  (host === document ? document.head : host).appendChild(h("style", null, CSS + TRANSITION_CSS));
}

const SIZES = [["480", "Klein"], ["720", "Mittel"], ["960", "Groß"]];

/**
 * getLayout(): aktuelles Layout, getData(): Beispieldaten, getMedia(): Medien-URLs, getSelected(): gewählte Ebene,
 * transitionMs(): Übergangsdauer aus den Einstellungen. host: Shadow-Root des Panels (Styles und Fenster dort).
 */
export function animPreview({ host, getLayout, getData, getMedia, getSelected, transitionMs }) {
  host = host || document;
  addCss(host);
  const st = { mode: "slide", transition: "fade", particles: "", repeat: true, pause: 1.5, size: "720" };
  let panel = null, token = 0, timer = 0, parts = null, busy = false;

  const box = () => {
    const b = h("div", { class: "sbox" }), c = h("canvas"), els = h("div", { class: "els" });
    b.append(c, els);
    return b;
  };
  let stage, boxA, boxB, band, pfx, note, playBtn, modeSeg;
  let W = 720, H = 405;

  function build() {
    stage = h("div", { class: "anstage" });
    boxA = box(); boxB = box();
    band = h("div", { class: "tband" });
    pfx = h("canvas", { class: "pfx" });
    stage.append(boxA, boxB, band, pfx);
    parts = createParticles(pfx, () => window.devicePixelRatio || 1, () => ({ w: W, h: H }));
    note = h("div", { class: "ap-note" });

    const segBtn = (v, label) => h("button", { class: st.mode === v ? "on" : "", onclick: () => { st.mode = v; syncSeg(); restart(); } }, label);
    modeSeg = h("span", { class: "ap-seg" });
    const syncSeg = () => { modeSeg.innerHTML = ""; modeSeg.append(segBtn("slide", "Ganze Folie"), segBtn("element", "Gewähltes Element")); };
    syncSeg();
    const select = (key, options, onChange) => h("select", { onchange: (e) => { st[key] = e.target.value; (onChange || restart)(); } },
      options.map(([v, l]) => h("option", { value: v, selected: String(st[key]) === v }, l)));
    const trSel = select("transition", TRANSITIONS.filter(([k]) => k && k !== "kenburns"));
    const pSel = select("particles", PARTICLES.map(([k, l]) => [k, k ? l : "keine"]));
    const sizeSel = select("size", SIZES, () => { layoutStage(); restart(); });
    const rep = h("input", { type: "checkbox", checked: st.repeat, onchange: (e) => { st.repeat = e.target.checked; if (st.repeat) restart(); } });
    const pause = h("input", { type: "number", min: 0, step: 0.5, value: st.pause, style: { width: "52px" },
      onchange: (e) => { st.pause = Math.max(0, Number(e.target.value) || 0); } });
    playBtn = h("button", { class: "ap-ib", title: "Abspielen", onclick: restart }, icon(I.play));
    const close = h("button", { class: "ap-ib", title: "Schließen", onclick: () => api.close() }, icon(I.close));
    const head = h("div", { class: "ap-head" }, h("b", null, "Live-Vorschau der Animationen"), playBtn, close);
    const slideOnly = (el) => h("span", { class: "ap-slide" }, el);
    const bar = h("div", { class: "ap-bar" },
      modeSeg,
      slideOnly(h("label", null, "Übergang", trSel)),
      slideOnly(h("label", null, "Folien-Partikel", pSel)),
      h("label", { title: "Bei jedem Durchlauf wird der aktuelle Stand des Layouts gezeigt" }, rep, "Wiederholen"),
      h("label", null, "Pause", pause, "s"),
      h("label", null, "Größe", sizeSel));
    panel = h("div", { class: "anprev" }, head, bar, note, h("div", { class: "ap-stage-wrap" }, stage));
    // verschieben am Kopf
    head.addEventListener("mousedown", (e) => {
      if (e.target.closest("button")) return;
      const r = panel.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const move = (ev) => {
        panel.style.left = Math.max(0, Math.min(window.innerWidth - 80, ev.clientX - dx)) + "px";
        panel.style.top = Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - dy)) + "px";
        panel.style.right = "auto"; panel.style.bottom = "auto";
      };
      const up = () => { removeEventListener("mousemove", move); removeEventListener("mouseup", up); };
      addEventListener("mousemove", move); addEventListener("mouseup", up);
      e.preventDefault();
    });
    (host === document ? document.body : host).appendChild(panel);
    layoutStage();
  }

  function layoutStage() {
    const lay = getLayout();
    W = Number(st.size);
    H = Math.round(W * lay.height / lay.width);
    if (H > window.innerHeight * 0.6) { H = Math.round(window.innerHeight * 0.6); W = Math.round(H * lay.width / lay.height); }
    Object.assign(stage.style, { width: W + "px", height: H + "px", perspective: W * 1.25 + "px" });
    panel.style.width = W + 20 + "px";
    const dpr = window.devicePixelRatio || 1;
    pfx.width = Math.round(W * dpr); pfx.height = Math.round(H * dpr);
    for (const s of panel.querySelectorAll(".ap-slide")) s.style.display = st.mode === "slide" ? "" : "none";
  }

  async function draw(b, lay, data, media, s, k, animated, only) {
    const c = b.firstChild, els = b.lastChild;
    c.width = Math.round(W * (window.devicePixelRatio || 1)); c.height = Math.round(H * (window.devicePixelRatio || 1));
    const ctx = c.getContext("2d");
    ctx.setTransform(k, 0, 0, k, 0, 0);
    if (!animated) {
      // vorige Folie: nur die Hintergrundfarbe – so sind Übergang und Einblenden deutlich zu sehen
      els.textContent = "";
      ctx.fillStyle = lay.background || "#000"; ctx.fillRect(0, 0, lay.width, lay.height);
      ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(0, 0, lay.width, lay.height);
      return [];
    }
    const { layerCtx, fxs } = layerBoxes(els, lay, { s, k, only });
    await renderLayout(ctx, lay, data, media, { placeholders: true, effects: false, layerCtx });
    return fxs;
  }

  async function cycle() {
    if (!panel || busy) return;
    busy = true;
    const my = ++token;
    clearTimeout(timer);
    try {
      layoutStage();
      const lay = JSON.parse(JSON.stringify(getLayout()));
      const data = getData(), media = getMedia();
      const s = W / lay.width, k = s * (window.devicePixelRatio || 1);
      const sel = st.mode === "element" ? getSelected() : null;
      if (st.mode === "element") {
        note.textContent = !sel ? "Kein Element gewählt – im Editor ein Element anklicken."
          : !(sel.anim && ELEMENT_ANIMS[sel.anim]) && !sel.particles
            ? `„${sel.name || sel.type}“ hat noch keine Animation – im Reiter „Animation“ einstellen.`
            : `Element „${sel.name || sel.type}“ – die übrigen Elemente bleiben stehen. Änderungen im Editor erscheinen beim nächsten Durchlauf.`;
      } else {
        note.textContent = "Ganze Folie: Übergang, Einblend-Animationen und Partikel wie auf den Fernsehern. Änderungen im Editor erscheinen beim nächsten Durchlauf.";
      }
      parts.stop();
      let fxs, dur = 0, next = boxB;
      if (st.mode === "element") {
        fxs = await draw(boxB, lay, data, media, s, k, true, sel ? sel.id : "__none__");
        if (my !== token) return;
        boxA.className = "sbox"; boxA.style.visibility = "hidden";
        boxB.className = "sbox in"; boxB.style.visibility = "";
        playElements(boxB);
      } else {
        await draw(boxA, lay, data, media, s, k, false);
        fxs = await draw(boxB, lay, data, media, s, k, true, null);
        if (my !== token) return;
        const type = resolveTransition(st.transition, []);
        dur = runTransition(boxA, boxB, type, transitionMs(), { band, half: W / 2 });
        if (st.particles) { fxs = [{ kind: st.particles, delay: 0, rect: null }, ...fxs]; }
      }
      for (const f of fxs) parts.run(f.kind, f.rect, Math.max(0, Number(f.delay) || 0) * 1000);
      let end = Math.max(dur, elementsEnd(next));
      if (st.mode === "element" && sel && sel.anim === "kenburns") end = Math.max(end, 6000);
      for (const f of fxs) end = Math.max(end, (Number(f.delay) || 0) * 1000 + 2800);
      end = Math.max(end, 1500);
      if (st.repeat) timer = setTimeout(() => { if (my === token) cycle(); }, end + st.pause * 1000);
    } finally {
      busy = false;
    }
  }

  function restart() { if (!panel) return; busy = false; cycle(); }

  const api = {
    get isOpen() { return !!panel; },
    open(mode) {
      if (mode) st.mode = mode;
      if (!panel) build();
      // Auswahl im Kopf aktualisieren
      modeSeg.querySelectorAll("button").forEach((b, i) => b.classList.toggle("on", (i === 0) === (st.mode === "slide")));
      restart();
    },
    close() {
      token++; clearTimeout(timer);
      if (parts) parts.stop();
      if (panel) panel.remove();
      panel = null;
    },
  };
  return api;
}
