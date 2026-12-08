// Druck-Layouts (Layout-Zweck "print"): Koordinaten in Pixeln bei 1200 dpi, damit dieselben Layouts
// im Druckkarten-Editor scharf in 300, 600 oder 1200 dpi gerendert werden können.
export const PRINT_DPI = 1200;
export const MM = PRINT_DPI / 25.4; // px je mm
export const PT = PRINT_DPI / 72;   // px je Punkt
export const mm = (v) => Math.round(v * MM);
export const toMm = (px) => Math.round((px / MM) * 20) / 20; // auf 0,05 mm (74,25 mm bleibt exakt)

// [Breite mm, Höhe mm, Bezeichnung] – halbierte DIN-Blätter haben wieder dasselbe Seitenverhältnis
export const PRINT_SIZES = [
  [210, 297, "DIN hoch (A4 210 × 297 mm)"],
  [210, 99, "DIN hoch, Drittel (210 × 99 mm)"],
  [210, 74.25, "DIN hoch, Viertel (210 × 74,25 mm)"],
  [297, 210, "DIN quer (A4 297 × 210 mm)"],
  [190, 80, "Highlight-Zeile (190 × 80 mm)"],
];
export const printSizeKey = (wmm, hmm) => `${mm(wmm)}x${mm(hmm)}`;

const BG = "#005028", AC = "#d9a441", DESC = "#e9e2d8";
let seq = 0;
const lid = () => "p" + (++seq).toString(36) + Math.random().toString(36).slice(2, 6);

/**
 * Textstapel wie im Highlight-Block: Kategorie, Name, Linie, Tags, Beschreibung, Preis.
 * Jede Ebene „folgt“ der vorherigen – kürzere Namen/Texte lassen keine Lücken.
 */
function textStack(o) {
  const { x, w, y, k, font, align = "left", nameLines = 2, descLines = 5 } = o;
  const F = (pt) => Math.round(pt * k * PT);
  const out = [];
  const add = (l) => { const id = lid(); out.push({ id, ...l, follow: out.length ? out[out.length - 1].id : "" }); return l; };
  const fc = F(9), fn = F(22), ft = F(8), fd = F(9.5), fp = F(23);
  let cy = y;
  add({ type: "text", name: "Kategorie", text: "{category}", x, y: cy, w, h: Math.round(fc * 1.3), font_family: font, font_size: fc, font_weight: "400",
    font_style: "normal", color: AC, uppercase: true, letter_spacing: Math.round(fc * 0.15), align, valign: "top", line_height: 1.3 });
  cy += Math.round(fc * 1.3) + mm(1.2 * k);
  add({ type: "text", name: "Name", text: "{name}", x, y: cy, w, h: Math.round(fn * 1.08 * nameLines), font_family: font, font_size: fn, font_weight: "700",
    font_style: "normal", color: "#ffffff", align, valign: "top", line_height: 1.08, max_lines: nameLines, auto_shrink: true });
  cy += Math.round(fn * 1.08 * nameLines) + mm(2.4 * k);
  const lw = mm(16 * k), lh = Math.max(1, mm(0.7 * k));
  add({ type: "rect", name: "Linie", x: align === "center" ? Math.round(x + (w - lw) / 2) : x, y: cy, w: lw, h: lh, fill: AC, radius: 0 });
  cy += lh + mm(2.6 * k);
  const tagH = Math.round(ft * 1.9);
  add({ type: "tags", name: "Tags", x, y: cy, w, h: tagH, font_family: font, font_size: ft, font_weight: "700", font_style: "normal", style: "light",
    pill_bg: "#ffffff", color: BG, text_color: BG, icons: true, align, valign: "top", gap: mm(1.2 * k), show_if: "has_tags" });
  cy += tagH + mm(2.6 * k);
  add({ type: "text", name: "Beschreibung", text: "{description}", x, y: cy, w, h: Math.round(fd * 1.35 * descLines), font_family: font, font_size: fd,
    font_weight: "400", font_style: "normal", color: DESC, align, valign: "top", line_height: 1.35, max_lines: descLines, auto_shrink: false });
  cy += Math.round(fd * 1.35 * descLines) + mm(3 * k);
  add({ type: "text", name: "Preis", text: "{price_from} {price}", x, y: cy, w, h: Math.round(fp * 1.25), font_family: font, font_size: fp, font_weight: "800",
    font_style: "normal", color: AC, align, valign: "top", line_height: 1.2 });
  return out;
}

const photo = (x, y, w, h) => ({ id: lid(), type: "image", name: "Produktfoto", source: "item", fit: "cover", x, y, w, h, radius: 0 });
// Verlauf vom Foto in die Hintergrundfarbe (22 % der Fotobreite, wie im Highlight-Block)
function fade(dir, x, y, w, h) {
  const g = { id: lid(), type: "rect", name: "Verlauf", radius: 0, show_if: "has_image" };
  if (dir === "r") return { ...g, x: x + w - Math.round(w * 0.22), y, w: Math.round(w * 0.22), h, fill: BG + "00", fill2: BG, gradient: "horizontal" };
  if (dir === "l") return { ...g, x, y, w: Math.round(w * 0.22), h, fill: BG, fill2: BG + "00", gradient: "horizontal" };
  if (dir === "t") return { ...g, x, y, w, h: Math.round(h * 0.22), fill: BG, fill2: BG + "00", gradient: "vertical" };
  return { ...g, x, y: y + h - Math.round(h * 0.22), w, h: Math.round(h * 0.22), fill: BG + "00", fill2: BG, gradient: "vertical" };
}

/** Zeile: Foto links oder rechts (Anteil iw), daneben der Textstapel – wie der Highlight-Block. */
function rowLayout(name, wmm, hmm, { iw = 0.65, side = "L", k = 1, font, descLines = 5 } = {}) {
  const W = mm(wmm), H = mm(hmm), pw = Math.round(W * iw);
  const px = side === "L" ? 0 : W - pw;
  const tx = side === "L" ? pw + mm(5 * k) : mm(7 * k);
  const tw = W - pw - mm(12 * k);
  const stack = textStack({ x: tx, w: tw, y: 0, k, font, descLines });
  // senkrecht mittig (bei voll ausgenutztem Platz), mindestens 4 mm Rand
  const last = stack[stack.length - 1], dy = Math.max(mm(4 * k), Math.round((H - (last.y + last.h)) / 2));
  for (const l of stack) l.y += dy;
  return { name, width: W, height: H, background: BG, purpose: "print", dpi: PRINT_DPI, enabled: true, tags: [],
    applies_to: { types: [], categories: [] },
    layers: [photo(px, 0, pw, H), fade(side === "L" ? "r" : "l", px, 0, pw, H), ...stack] };
}

/** Hochformat: Foto oben (pos "T") oder unten (pos "B"), Text zentriert im übrigen Bereich. */
function columnLayout(name, wmm, hmm, { ih = 0.55, k = 1.6, font, pos = "T" } = {}) {
  const W = mm(wmm), H = mm(hmm), ph = Math.round(H * ih), pad = mm(16);
  const top = pos === "T", py = top ? 0 : H - ph, area = H - ph;
  const stack = textStack({ x: pad, w: W - 2 * pad, y: 0, k, font, align: "center", descLines: 4 });
  // im Textbereich senkrecht mittig, mindestens 6 mm Abstand zum Foto
  const last = stack[stack.length - 1], dy = (top ? ph : 0) + Math.max(mm(6), Math.round((area - (last.y + last.h)) / 2));
  for (const l of stack) l.y += dy;
  return { name, width: W, height: H, background: BG, purpose: "print", dpi: PRINT_DPI, enabled: true, tags: [],
    applies_to: { types: [], categories: [] },
    layers: [photo(0, py, W, ph), fade(top ? "b" : "t", 0, py, W, ph), ...stack] };
}

/** Vorlagen für neue Druck-Layouts. font: Schriftfamilie (z. B. "Frutiger LT Std"), sonst serifenlos. */
export function printTemplates(font = "sans-serif") {
  const o = { font };
  return [
    ["din_p1", "DIN hoch · Foto oben", () => columnLayout("DIN hoch · Foto oben", 210, 297, o)],
    ["din_p1b", "DIN hoch · Foto unten", () => columnLayout("DIN hoch · Foto unten", 210, 297, { ...o, pos: "B" })],
    ["din_p3", "DIN hoch · Drittel (3 Produkte je Blatt)", () => rowLayout("DIN hoch · Drittel", 210, 99, { ...o, iw: 0.5, k: 1.1, descLines: 4 })],
    ["din_p4", "DIN hoch · Viertel · Foto links", () => rowLayout("DIN hoch · Viertel · Foto links", 210, 74.25, { ...o, iw: 0.5, k: 0.95, descLines: 3 })],
    ["din_p4r", "DIN hoch · Viertel · Foto rechts", () => rowLayout("DIN hoch · Viertel · Foto rechts", 210, 74.25, { ...o, iw: 0.5, k: 0.95, descLines: 3, side: "R" })],
    ["din_l1", "DIN quer · Foto links", () => rowLayout("DIN quer · Foto links", 297, 210, { ...o, iw: 0.56, k: 1.7, descLines: 6 })],
    ["din_l1r", "DIN quer · Foto rechts", () => rowLayout("DIN quer · Foto rechts", 297, 210, { ...o, iw: 0.56, k: 1.7, descLines: 6, side: "R" })],
    ["hl_l", "Highlight · Foto links (190 × 80 mm)", () => rowLayout("Highlight · Foto links", 190, 80, { ...o, iw: 0.65, side: "L", descLines: 4 })],
    ["hl_r", "Highlight · Foto rechts (190 × 80 mm)", () => rowLayout("Highlight · Foto rechts", 190, 80, { ...o, iw: 0.65, side: "R", descLines: 4 })],
    ["empty", "Leer (DIN hoch)", () => ({ name: "Neues Druck-Layout", width: mm(210), height: mm(297), background: "#ffffff", purpose: "print",
      dpi: PRINT_DPI, enabled: true, tags: [], applies_to: { types: [], categories: [] }, layers: [] })],
  ];
}
