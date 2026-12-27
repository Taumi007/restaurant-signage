// Gemeinsame Bausteine für animierte Folien – vom Player und von der Live-Vorschau im Layout-Editor genutzt,
// damit beide exakt gleich aussehen.
import { RANDOM_TRANSITIONS, transitionClasses, ELEMENT_ANIMS, elementAnimDefaults } from "./transitions.js";

// Rahmen einer Ebene (Linien können negative Breite/Höhe haben)
export function layerRect(l) {
  const x = Math.min(l.x, l.x + l.w), y = Math.min(l.y, l.y + l.h);
  return { x, y, w: Math.max(1, Math.abs(l.w)), h: Math.max(1, Math.abs(l.h)) };
}

/**
 * Zeichenflächen für einzeln animierte Ebenen im Container `els` (über der Leinwand der Folie).
 * s/ox/oy: Layout -> Anzeige-Pixel, k: Layout -> Canvas-Pixel. only: nur diese Ebene animieren (Vorschau).
 * Liefert layerCtx für renderLayout und fxs (Partikel am Rahmen der Ebenen, Rahmen in Anzeige-Pixeln).
 */
export function layerBoxes(els, layout, { s, ox = 0, oy = 0, k, only = null }) {
  els.textContent = "";
  const own = new Set((layout.layers || []).map((l) => l.id));
  const fxs = [];
  let order = 0, seg = null;
  // Ebenen über einer animierten Ebene: auf eine Zeichenfläche darüber, damit die Reihenfolge stimmt
  const segment = () => {
    if (seg) return seg;
    const wrap = document.createElement("div"), c = document.createElement("canvas");
    wrap.className = "el seg";
    Object.assign(wrap.style, { left: ox + "px", top: oy + "px", width: layout.width * s + "px", height: layout.height * s + "px" });
    c.width = Math.max(1, Math.round(layout.width * k)); c.height = Math.max(1, Math.round(layout.height * k));
    wrap.appendChild(c); els.appendChild(wrap);
    seg = c.getContext("2d");
    seg.setTransform(k, 0, 0, k, 0, 0);
    return seg;
  };
  const layerCtx = (l) => {
    const mine = own.has(l.id) && l.type !== "effect" && l.type !== "video" && (!only || l.id === only);
    const r = mine ? layerRect(l) : null;
    const animated = mine && l.anim && ELEMENT_ANIMS[l.anim];
    if (mine && l.particles) {
      // ohne eigene Angabe: sobald das Element (zur Hälfte) eingeblendet ist
      const a = animated && l.anim !== "kenburns" ? elementAnimDefaults(l, order) : null;
      const auto = a ? (a.delay + a.dur * 0.5) / 1000 : 0.6;
      const dl = l.particles_delay === null || l.particles_delay === undefined || l.particles_delay === "" ? auto : Number(l.particles_delay);
      fxs.push({ kind: l.particles, delay: dl, rect: { x: ox + r.x * s, y: oy + r.y * s, w: r.w * s, h: r.h * s } });
    }
    if (!animated) return els.firstChild && l.type !== "video" ? segment() : null;
    seg = null;
    // Rand für Schatten und Text, der etwas über den Rahmen ragt
    const m = l.anim === "kenburns" ? 0 : Math.max(40, Math.max(r.w, r.h) * (l.rotation ? 0.5 : 0.08));
    const bx = r.x - m, by = r.y - m, bw = r.w + 2 * m, bh = r.h + 2 * m;
    const wrap = document.createElement("div"), c = document.createElement("canvas");
    wrap.className = "el";
    Object.assign(wrap.style, { left: ox + bx * s + "px", top: oy + by * s + "px", width: bw * s + "px", height: bh * s + "px" });
    const d = elementAnimDefaults(l, l.anim === "kenburns" ? 0 : order++);
    wrap.dataset.anim = l.anim; wrap.dataset.delay = d.delay; wrap.dataset.dur = d.dur;
    if (l.anim === "kenburns") wrap.style.overflow = "hidden";
    c.width = Math.max(1, Math.round(bw * k)); c.height = Math.max(1, Math.round(bh * k));
    wrap.appendChild(c); els.appendChild(wrap);
    const g = c.getContext("2d");
    g.setTransform(k, 0, 0, k, -bx * k, -by * k);
    return g;
  };
  return { layerCtx, fxs };
}

/** Einblend-Animationen der Ebenen eines Folien-Containers (neu) starten; still = sofort im Endzustand. */
export function playElements(box, still = false) {
  for (const el of box.querySelectorAll(".el:not(.seg)")) {
    el.className = "el";
    if (still) continue;
    el.style.setProperty("--ed", el.dataset.dur + "ms");
    el.style.setProperty("--dl", el.dataset.delay + "ms");
    void el.offsetWidth;
    el.className = "el run e-" + el.dataset.anim;
  }
}

/** Ende der letzten Ebenen-Animation in ms (Kamerafahrt zählt nicht, sie läuft die ganze Folie lang). */
export function elementsEnd(box) {
  let end = 0;
  for (const el of box.querySelectorAll(".el:not(.seg)")) {
    if (el.dataset.anim === "kenburns") continue;
    end = Math.max(end, Number(el.dataset.delay) + Number(el.dataset.dur));
  }
  return end;
}

/** „Zufällig“ auflösen (pool = erlaubte Übergänge, leer = alle). */
export function resolveTransition(type, pool) {
  if (type !== "random") return type;
  const p = (pool || []).filter((t) => RANDOM_TRANSITIONS.includes(t));
  const list = p.length ? p : RANDOM_TRANSITIONS;
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Übergang zwischen zwei Folien-Containern starten (CSS-Klassen) und die Ebenen der neuen Folie einblenden.
 * band: Lichtstreif-Element (optional), half: halbe Bühnenbreite in px (Würfel dreht um seine Mitte).
 * Liefert die Dauer in ms.
 */
export function runTransition(prev, next, type, ms, { band = null, half = 960, still = false } = {}) {
  const dur = type === "cut" || type === "none" ? 0 : ms;
  const [inCls, outCls] = transitionClasses(type);
  for (const b of [prev, next]) { b.style.setProperty("--td", dur + "ms"); b.style.setProperty("--half", half + "px"); b.style.visibility = ""; }
  next.className = "sbox";
  prev.className = "sbox";
  void next.offsetWidth; // Animation neu starten
  next.className = "sbox in" + (inCls ? " " + inCls : "");
  prev.className = "sbox out" + (outCls ? " " + outCls : "");
  if (type === "light" && band) { band.style.setProperty("--td", dur + "ms"); band.classList.remove("go"); void band.offsetWidth; band.classList.add("go"); }
  playElements(next, still);
  return dur;
}
