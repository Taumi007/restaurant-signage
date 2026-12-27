// Layer based layout editor.
import { FONT_WEIGHTS, h, field, text, num, sel, check, color, colorPopover, multiCheck, btn, iconBtn, icon, ii, I, clone, modal, contextMenu, tagInput, setDirty, FMT_FILTERS, fmtOk, isVector } from "./ui.js";
import { renderLayout, renderToCanvas, FIELDS, loadFonts, categoryFields, mirrorLayout } from "./render.js";
import { usedTags } from "./tags.js";
import { PRINT_SIZES, PRINT_DPI, printSizeKey, mm, toMm } from "./print-templates.js";
import { qrPayload, qrSuggestions, QR_FIELDS } from "./qr.js";
import { EFFECTS, EFFECT_DEFAULTS, EFFECT_PRESETS, EFFECT_TARGETABLE, runEffects, resolveEffectLayers } from "./effects.js";
import { ELEMENT_ANIM_OPTIONS } from "./transitions.js";
import { LAYER_PARTICLES } from "./particles.js";
import { animPreview } from "./anim-preview.js";

const ANIMATABLE = ["text", "image", "rect", "ellipse", "line", "tags", "qr", "list"];

const TYPE_LABEL = { text: "Text", image: "Bild", rect: "Rechteck", ellipse: "Ellipse", line: "Linie", effect: "Effekt", list: "Produktliste", tags: "Tags", qr: "QR-Code", video: "Video" };
const SIZE_PRESETS = [
  ["3840x2160", "4K Querformat 3840×2160"], ["2160x3840", "4K Hochformat 2160×3840"],
  ["1920x1080", "Full HD Querformat"], ["1080x1920", "Full HD Hochformat"], ["custom", "Benutzerdefiniert"],
];
const SHOW_IF = [
  ["", "Immer"], ["highlighted", "Nur bei Aktion/Hervorhebung"], ["not_highlighted", "Nur ohne Hervorhebung"],
  ["has_image", "Nur wenn Foto vorhanden"], ["no_image", "Nur wenn kein Foto"], ["has_description", "Nur mit Beschreibung"],
  ["has_origin", "Nur mit Herkunft"], ["has_long_description", "Nur mit Langtext"], ["no_long_description", "Nur ohne Langtext"],
  ["has_price2", "Nur mit 2. Preis"], ["has_badge", "Nur mit Badge"], ["has_allergens", "Nur mit Allergenen"], ["has_tags", "Nur mit Tags"],
  ["on_sale", "Nur bei Aktionspreis"], ["not_on_sale", "Nur ohne Aktionspreis"],
];
const GENERIC_FONTS = ["sans-serif", "serif", "monospace", "system-ui", "cursive"];
const WEIGHTS = FONT_WEIGHTS;

// icons (24x24 paths)
const FRAME = "M3 3h18v1.5H3zM3 19.5h18V21H3zM3 3h1.5v18H3zM19.5 3H21v18h-1.5z";
const P = {
  undo: "M12.5 8c-2.65 0-5.05 1-6.9 2.6L2 7v9h9l-3.62-3.62A7.95 7.95 0 0112.5 10.5c3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z",
  redo: "M18.4 10.6C16.55 9 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16a8 8 0 017.6-5.5c1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z",
  ratio: "M19 12h-2v3h-3v2h5v-5zM7 9h3V7H5v5h2V9zm14-6H3a2 2 0 00-2 2v14a2 2 0 002 2h18a2 2 0 002-2V5a2 2 0 00-2-2zm0 16H3V5h18v14z",
  text: "M5 4h14v3h-5.5v13h-3V7H5z",
  video: "M4 5h12a2 2 0 012 2v2.5l4-3v11l-4-3V17a2 2 0 01-2 2H4a2 2 0 01-2-2V7a2 2 0 012-2z",
  qr: "M3 3h8v8H3zm2 2v4h4V5zM13 3h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zM13 13h3v3h-3zM18 13h3v3h-3zM16 16h2v2h-2zM13 18h3v3h-3zM18 18h3v3h-3z",
  rect: "M3 6h18v12H3z",
  ellipse: "M12 6c5 0 9 2.7 9 6s-4 6-9 6-9-2.7-9-6 4-6 9-6z",
  line: "M4.2 18.4L18.4 4.2l1.4 1.4L5.6 19.8z",
  list: "M3 5h2v2H3zm4 0h14v2H7zM3 11h2v2H3zm4 0h14v2H7zM3 17h2v2H3zm4 0h14v2H7z",
  tag: "M21.41 11.58l-9-9A2 2 0 0011 2H4a2 2 0 00-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58s1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41s-.23-1.06-.59-1.42zM5.5 7A1.5 1.5 0 014 5.5 1.5 1.5 0 015.5 4 1.5 1.5 0 017 5.5 1.5 1.5 0 015.5 7z",
  effect: "M11 2h2v20h-2zM2 11h20v2H2zM4.93 6.34l1.41-1.41 12.73 12.73-1.41 1.41zM17.66 4.93l1.41 1.41L6.34 19.07l-1.41-1.41z",
  alignLeft: "M3 4h18v2H3zM3 9h12v2H3zM3 14h18v2H3zM3 19h12v2H3z",
  alignCenter: "M3 4h18v2H3zM6 9h12v2H6zM3 14h18v2H3zM6 19h12v2H6z",
  alignRight: "M3 4h18v2H3zM9 9h12v2H9zM3 14h18v2H3zM9 19h12v2H9z",
  vTop: FRAME + "M7 6.5h10v2H7zM7 10h10v2H7z",
  vMiddle: FRAME + "M7 9.25h10v2H7zM7 12.75h10v2H7z",
  vBottom: FRAME + "M7 12h10v2H7zM7 15.5h10v2H7z",
  centerH: "M11 2h2v20h-2zM5 6h14v4H5zM7 14h10v4H7z",
  centerV: "M2 11h20v2H2zM6 5h4v14H6zM14 7h4v10h-4z",
  distH: "M3 3h2v18H3zM19 3h2v18h-2zM9 7h6v10H9z",
  distV: "M3 3h18v2H3zM3 19h18v2H3zM7 9h10v6H7z",
  fill: "M19 11.5s-2 2.17-2 3.5a2 2 0 004 0c0-1.33-2-3.5-2-3.5M5.21 10L10 5.21 14.79 10M16.56 8.94L7.62 0 6.21 1.41l2.38 2.38-5.15 5.15a1.49 1.49 0 000 2.12l5.5 5.5c.29.29.68.44 1.06.44s.77-.15 1.06-.44l5.5-5.5c.59-.58.59-1.53 0-2.12z",
  rotL: "M12.5 8c-2.65 0-5.05 1-6.9 2.6L2 7v9h9l-3.62-3.62A7.95 7.95 0 0112.5 10.5c3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z",
  paint: "M18 4V3a1 1 0 00-1-1H5a1 1 0 00-1 1v4a1 1 0 001 1h12a1 1 0 001-1V6h1v4H9v11a1 1 0 001 1h2a1 1 0 001-1v-9h8V4h-3z",
  rotR: "M18.4 10.6C16.55 9 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22l2.36.78A8 8 0 0111.5 10.5c1.95 0 3.73.72 5.12 1.88L13 16h9V7z",
};

const EDITOR_CSS = `
.le-head{display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap}
.le-head .title{display:flex;align-items:center;gap:6px;flex:1;min-width:220px;font-size:20px}
.le-head .title input{font-size:20px;border-color:transparent;background:transparent;flex:1;min-width:120px;padding:4px 6px}
.le-head .title input:hover,.le-head .title input:focus{border-color:var(--line);background:var(--card)}
.le .tb{display:flex;flex-wrap:wrap;align-items:center;gap:2px 4px;padding:4px 6px;margin-bottom:8px;border:1px solid var(--line);border-radius:8px;background:var(--card)}
.le .tb .grp{display:flex;align-items:center;gap:2px}
.le .tb .sep{width:1px;align-self:stretch;background:var(--line);margin:2px 6px}
.le .tb select,.le .tb input[type=number]{padding:4px 6px;font-size:13px}
.le .tb.off .txt{opacity:.35;pointer-events:none}
.le .tb .el.off{opacity:.35;pointer-events:none}
.le .tbb{font:inherit;min-width:30px;height:30px;padding:0 6px;border:1px solid transparent;border-radius:6px;background:none;color:var(--fg);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;font-size:15px;position:relative}
.le .tbb:hover{background:rgba(127,127,127,.15)}
.le .tbb.on{background:rgba(3,169,244,.2);border-color:var(--acc);color:var(--acc)}
.le .stage.painting .box,.le .stage.painting{cursor:copy!important}
.le .tbb .ico{width:20px;height:20px;fill:currentColor}
.le .tbb .bar{position:absolute;left:6px;right:6px;bottom:3px;height:4px;border-radius:1px}
.le .tbb input[type=color]{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;padding:0;border:0}
.le .seg{display:inline-flex;border:1px solid var(--line);border-radius:6px;overflow:hidden}
.le .seg .tbb{border-radius:0;border:0}
.le .seg .tbb.on{border:0}
.le .addbar{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.le .addbar select{padding:4px 6px;font-size:13px}
.le .props .fixed{border-bottom:1px solid var(--line);padding-bottom:8px;margin-bottom:8px}
.le .tabs{display:flex;gap:2px;border-bottom:1px solid var(--line);margin-bottom:10px}
.le .tabs button{background:none;border:0;border-bottom:2px solid transparent;padding:6px 10px;cursor:pointer;color:var(--muted);font:inherit;font-size:13px}
.le .tabs button.on{color:var(--acc);border-color:var(--acc)}
.le .slider{display:flex;align-items:center;gap:8px}
.le .slider input[type=range]{flex:1;padding:0}
.le .slider input[type=number]{width:64px}
.le .multi-hint{font-size:12px;color:var(--muted);margin:4px 0}
.le .props input[type=checkbox],.le .props input[type=radio]{width:auto}
.modal .props .two{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.modal .props .field{margin-bottom:8px}
`;

export function layoutEditor(app, original, { onSave, onClose }) {
  // Format-Filter für feste Dateien: Vorauswahl Vektor (SVG-Logos bleiben auf jedem Fernseher scharf)
  const fileFmt = { fmt: app.data.media.some(isVector) ? "vector" : "" };
  const lay = clone(original);
  lay.layers = lay.layers || [];
  lay.applies_to = lay.applies_to || { types: [], categories: [] };
  lay.tags = lay.tags || [];
  // fill defaults the property tabs would otherwise add on first view (would look like a change)
  for (const l of lay.layers) {
    if (l.type === "text") { l.font_weight = l.font_weight || "400"; l.font_style = l.font_style || "normal"; }
    if (l.type === "effect" && l.multicolor === undefined && ["confetti", "balloons", "fireworks", "leaves", "lights", "eggs"].includes(l.effect || "snow")) {
      l.multicolor = (EFFECT_PRESETS[l.effect] || {}).multicolor;
    }
  }
  // overlays are previewed on top of a real product layout (same orientation preferred)
  const baseChoices = () => app.data.layouts
    .filter((x) => x.id !== lay.id && !["overlay", "print"].includes(x.purpose || "item"))
    .sort((a, b) => ((a.width >= a.height) !== (lay.width >= lay.height)) - ((b.width >= b.height) !== (lay.width >= lay.height)));
  let previewBaseId = (baseChoices()[0] || {}).id || "";
  let selIds = [];           // multi-selection, last entry = primary
  let propTab = "text";
  let sampleId = (app.data.items.find((i) => i.image_id) || app.data.items[0] || {}).id || "";
  let sampleHighlight = false;
  let mirrorView = ""; // Vorschau gespiegelt ("h" / "v"); Ebenen sind dann nicht bearbeitbar
  const shown = () => (mirrorView ? mirrorLayout(lay, mirrorView) : lay);
  let listCol = 0;           // selected column of a product list layer
  let snap = lay.purpose === "print" ? mm(0.5) : 10;
  let scale = 0.2;
  let dirty = false;
  let renderToken = 0;
  let rafPending = false;

  const canvas = h("canvas");
  const fxCanvas = h("canvas", { style: { position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" } });
  let fxRun = null, fxKey = "";
  const overlay = h("div", { style: { position: "absolute", inset: 0 } });
  const stage = h("div", { class: "stage", tabindex: 0 }, canvas, fxCanvas, overlay);
  const stageWrap = h("div", { class: "stagewrap" }, stage);
  const layerPane = h("div", { class: "pane" });
  const propPane = h("div", { class: "pane props" });
  const ribbon = h("div", { class: "tb" });

  const selected = () => lay.layers.find((l) => l.id === selIds[selIds.length - 1]) || null;
  const selectedAll = () => lay.layers.filter((l) => selIds.includes(l.id));
  // dirty = layout differs from the last saved state (not just "something was touched")
  let savedJson = null;
  const isDirty = () => savedJson !== null && JSON.stringify(lay) !== savedJson;
  const markDirty = () => { dirty = isDirty(); setDirty(saveBtn, dirty); scheduleCheckpoint(); };
  // undo / redo: snapshots of the whole layout, taken once a change has settled (not on every pointer move)
  const undoStack = [], redoStack = [];
  let histTimer = null;
  const checkpoint = () => {
    clearTimeout(histTimer); histTimer = null;
    if (drag) { histTimer = setTimeout(checkpoint, 400); return; } // erst nach dem Loslassen
    const cur = JSON.stringify(lay);
    if (undoStack[undoStack.length - 1] === cur) return;
    undoStack.push(cur);
    if (undoStack.length > 200) undoStack.shift();
    redoStack.length = 0;
    updateUndoBtns();
  };
  const scheduleCheckpoint = () => { clearTimeout(histTimer); histTimer = setTimeout(checkpoint, 400); };
  function restore(json) {
    const data = JSON.parse(json);
    for (const k of Object.keys(lay)) delete lay[k];
    Object.assign(lay, data);
    selIds = selIds.filter((id) => lay.layers.some((l) => l.id === id));
    markDirty(); renderAll(); scheduleRender();
    if (typeof renderPreviewBar === "function") renderPreviewBar();
    nameInp.value = lay.name || "";
    clearTimeout(histTimer); histTimer = null;
  }
  function undo() {
    if (histTimer) checkpoint();
    if (undoStack.length < 2) return;
    redoStack.push(undoStack.pop());
    restore(undoStack[undoStack.length - 1]);
    updateUndoBtns();
  }
  function redo() {
    if (!redoStack.length) return;
    const s2 = redoStack.pop();
    undoStack.push(s2);
    restore(s2);
    updateUndoBtns();
  }
  const undoBtn = h("button", { class: "tbb", title: "Rückgängig (Strg/Cmd + Z)", onclick: (e) => { e.preventDefault(); undo(); } }, icon(P.undo));
  const redoBtn = h("button", { class: "tbb", title: "Wiederholen (Strg/Cmd + Umschalt + Z)", onclick: (e) => { e.preventDefault(); redo(); } }, icon(P.redo));
  function updateUndoBtns() {
    undoBtn.disabled = undoStack.length < 2 && !histTimer;
    redoBtn.disabled = !redoStack.length;
  }
  const onUndoKey = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k !== "z" && k !== "y") return;
    const t = e.composedPath()[0];
    if (t && ["INPUT", "TEXTAREA"].includes(t.tagName) && t.type !== "checkbox" && t.type !== "range") return; // text fields keep their own undo
    e.preventDefault();
    if (k === "y" || e.shiftKey) redo(); else undo();
  };

  // image layers: keep the aspect ratio (default on); original ratio of a fixed file, otherwise the current frame
  const lockRatio = (l) => l.type === "image" && !l.free_ratio;
  const naturalRatio = (l) => {
    let m = null;
    if (l.source === "media") m = app.data.media.find((x) => x.id === l.media_id);
    else { const it = app.data.items.find((i) => i.id === sampleId); m = it && app.data.media.find((x) => x.id === it.image_id); }
    return m && m.width && m.height ? m.width / m.height : null;
  };
  function applyOriginalRatio(l) {
    const r = naturalRatio(l);
    if (r) { l.h = Math.max(4, Math.round(l.w / r)); onCh(); renderProps(); }
  }
  const onCh = () => { markDirty(); scheduleCheckpoint(); updateBoxes(); scheduleRender(); };
  const refresh = () => { onCh(); renderProps(); renderRibbon(); };

  // ---------------------------------------------------------------- small widgets
  // real dropdown: uploaded fonts first (shown in their own face), then generic families,
  // plus "Andere…" for any CSS font name; unknown current values are kept as an option.
  const fontSelect = (l, onChange, style) => {
    const own = [...new Set(app.data.fonts.map((f) => f.family))].sort((a, b) => a.localeCompare(b, "de"));
    const cur = l.font_family || "sans-serif";
    const opt = (v, label, fam) => h("option", { value: v, style: fam ? { fontFamily: `"${fam}", sans-serif`, fontSize: "16px" } : null }, label);
    const el = h("select", { style: style || { width: "100%" }, title: "Schriftart" },
      own.length ? h("optgroup", { label: "Eigene Schriften" }, own.map((f) => opt(f, f, f))) : null,
      h("optgroup", { label: "Standard" }, GENERIC_FONTS.map((f) => opt(f, f))),
      (!own.includes(cur) && !GENERIC_FONTS.includes(cur)) ? opt(cur, `${cur} (nicht hochgeladen)`) : null,
      opt("__custom__", "Andere…"));
    el.value = cur;
    el.onchange = () => {
      if (el.value === "__custom__") {
        const v = prompt("Schriftname (CSS font-family):", cur);
        if (!v) { el.value = l.font_family || "sans-serif"; return; }
        l.font_family = v.trim();
      } else l.font_family = el.value;
      onChange();
    };
    return el;
  };

  // toolbar button: content is an icon path or a text label
  const tbb = (content, title, onClick, on = false, extraStyle = null) => {
    const b = h("button", { class: "tbb" + (on ? " on" : ""), title, onclick: (e) => { e.preventDefault(); onClick(e); } },
      content.startsWith("M") ? icon(content) : h("span", { style: extraStyle }, content));
    return b;
  };

  // segmented icon group bound to obj[key]
  const seg = (obj, key, options, def, onChange) => h("span", { class: "seg" },
    options.map(([v, path, title]) => tbb(path, title, () => { obj[key] = v; onChange(); }, (obj[key] || def) === v)));

  // colour button with a bar showing the current colour; opens the palette popover
  const colorBtn = (obj, key, content, title, def, onChange, allowClear = false) => {
    const cur = obj[key] || "";
    const bar = h("span", { class: "bar", style: { background: cur || (allowClear ? "transparent" : def), border: cur || !allowClear ? "" : "1px dashed var(--muted)" } });
    const b = h("button", { class: "tbb", title, onclick: (e) => {
      e.preventDefault();
      colorPopover(b, { value: obj[key] || "", allowClear, onPick: (v, final) => {
        obj[key] = v; bar.style.background = v || "transparent"; onChange(final);
      } });
    } }, content.startsWith("M") ? icon(content) : h("span", { style: { fontWeight: 600 } }, content), bar);
    return b;
  };

  // slider + number; shown values are stored value * factor (e.g. opacity 0–1 shown as 0–100 %)
  const slider = (obj, key, { min = 0, max = 100, step = 1, def = 1, factor = 100, suffix = "%", onChange }) => {
    const shown = Math.round((obj[key] ?? def) * factor);
    const nr = h("input", { type: "number", min, max, step, value: shown });
    const rg = h("input", { type: "range", min, max, step, value: shown });
    const set = (v) => { obj[key] = Math.min(max, Math.max(min, v)) / factor; onChange(); };
    rg.oninput = () => { nr.value = rg.value; set(Number(rg.value)); };
    nr.oninput = () => { if (nr.value === "") return; rg.value = nr.value; set(Number(nr.value)); };
    return h("div", { class: "slider" }, rg, nr, suffix ? h("span", { class: "muted" }, suffix) : null);
  };

  function sampleData() {
    const item = app.data.items.find((i) => i.id === sampleId);
    const d = item ? app.itemFields(item) : app.itemFields({ name: "Beispielgericht", description: "Leckere Beschreibung", price: 12.9 });
    if (lay.purpose === "list") {
      // list layouts: all active products of the sample's category
      const catId = item ? item.category : (app.data.categories[0] || {}).id;
      const cat = app.data.categories.find((c) => c.id === catId) || {};
      const items = app.data.items.filter((i) => i.category === catId && i.active !== false)
        .sort((a, b) => (a.sort || 0) - (b.sort || 0) || String(a.name).localeCompare(String(b.name)));
      Object.assign(d, { name: cat.name || "", category: cat.name || "", category_description: cat.description || "",
        ...categoryFields(cat), name_en: categoryFields(cat).category_en, description_en: categoryFields(cat).category_description_en,
        description: cat.description || "", items: items.map((i) => app.itemFields(i)), page: "Seite 1 / 2", page_no: 1, page_count: 2 });
    }
    if (sampleHighlight) {
      // preview of a promotion: example price 20 % off, regular price for {price_regular}
      d.highlighted = true; d.highlight_label = d.highlight_label || "Aktion";
      const raw = Number(d.price_raw);
      if (!isNaN(raw) && raw > 0) { d.on_sale = true; d.price_regular = d.price; d.price = app.formatPrice(Math.round(raw * 8) / 10); }
    }
    return d;
  }

  function fit() {
    const r = stageWrap.getBoundingClientRect();
    const w = Math.max(200, r.width - 24), hh = Math.max(150, r.height - 24);
    scale = Math.min(w / lay.width, hh / lay.height);
    stage.style.width = lay.width * scale + "px";
    stage.style.height = lay.height * scale + "px";
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(lay.width * scale * dpr);
    canvas.height = Math.round(lay.height * scale * dpr);
    updateBoxes();
    scheduleRender();
  }

  function scheduleRender() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(async () => {
      rafPending = false;
      const token = ++renderToken;
      const dpr = window.devicePixelRatio || 1;
      const off = document.createElement("canvas");
      off.width = canvas.width; off.height = canvas.height;
      const ctx = off.getContext("2d");
      ctx.scale(scale * dpr, scale * dpr);
      const base = lay.purpose === "overlay" ? app.data.layouts.find((x) => x.id === previewBaseId) : null;
      if (base) {
        // the base layout scaled to the overlay's size, then the overlay on top
        ctx.save();
        ctx.scale(lay.width / base.width, lay.height / base.height);
        await renderLayout(ctx, base, sampleData(), app.mediaMap(), { placeholders: true, effects: false });
        ctx.restore();
      }
      await renderLayout(ctx, shown(), sampleData(), app.mediaMap(), { placeholders: true, effects: false, noClear: !!base });
      overlay.style.display = mirrorView ? "none" : "";
      if (token !== renderToken) return;
      canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
      canvas.getContext("2d").drawImage(off, 0, 0);
      updateEffects();
    });
  }

  // animated preview of effect layers (restarted only when they or the zoom change)
  function updateEffects() {
    const layers = resolveEffectLayers(shown().layers).filter((l) => l.type === "effect" && l.visible !== false);
    const dpr = window.devicePixelRatio || 1;
    const key = JSON.stringify([layers, canvas.width, canvas.height]);
    if (key === fxKey) return;
    fxKey = key;
    if (fxRun) fxRun.stop();
    fxCanvas.width = canvas.width; fxCanvas.height = canvas.height;
    fxRun = runEffects(fxCanvas, layers, (ctx) => ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0));
  }

  // ---------------------------------------------------------------- overlay boxes
  function boxRect(l) {
    let x = l.x, y = l.y, w = l.w, hh = l.h;
    if (l.type === "line") {
      x = Math.min(l.x, l.x + l.w); y = Math.min(l.y, l.y + l.h);
      w = Math.abs(l.w); hh = Math.abs(l.h);
      const pad = Math.max(l.stroke_width || 4, 10 / scale);
      if (hh < pad) { y -= pad / 2; hh = pad; }
      if (w < pad) { x -= pad / 2; w = pad; }
    }
    return { x, y, w, h: hh };
  }

  function updateBoxes() {
    overlay.innerHTML = "";
    const single = selIds.length === 1;
    for (const l of lay.layers) {
      if (l.visible === false || l.locked) continue;
      const r = boxRect(l);
      const isSel = selIds.includes(l.id);
      const box = h("div", { class: "box" + (isSel ? " sel" : ""), "data-id": l.id });
      Object.assign(box.style, {
        left: r.x * scale + "px", top: r.y * scale + "px", width: r.w * scale + "px", height: r.h * scale + "px",
        transform: l.rotation ? `rotate(${l.rotation}deg)` : "",
      });
      if (isSel && single) {
        const handles = l.type === "line" ? ["se"] : ["nw", "ne", "sw", "se", "e", "s"];
        for (const p of handles) {
          const hd = h("div", { class: "hd", "data-h": p });
          if (p.includes("n")) hd.style.top = "-7px";
          if (p.includes("s")) hd.style.bottom = "-7px";
          if (p.includes("w")) hd.style.left = "-7px";
          if (p.includes("e")) hd.style.right = "-7px";
          if (p === "e") hd.style.top = "calc(50% - 6px)";
          if (p === "s") hd.style.left = "calc(50% - 6px)";
          hd.style.cursor = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", e: "ew-resize", s: "ns-resize" }[p];
          box.appendChild(hd);
        }
      }
      overlay.appendChild(box);
    }
  }

  // ---------------------------------------------------------------- Format übertragen
  // Gleiche Art: alle Gestaltungs-Eigenschaften (nicht Position, Größe, Inhalt, Quelle, Bedingung); Listen auch die
  // Schrift/Farbe der Spalten (nach Reihenfolge). Andere Art: nur Deckkraft und Schatten.
  const NO_FMT = new Set(["id", "name", "type", "x", "y", "w", "h", "rotation", "text", "source", "media_id", "visible", "locked",
    "show_if", "follow", "focus_x", "focus_y", "free_ratio", "columns", "target", "category", "categories", "items", "item_ids"]);
  const COL_FMT = ["font_family", "font_size", "font_weight", "font_style", "underline", "strike", "uppercase", "color", "text_bg",
    "align", "valign", "line_height", "letter_spacing", "shadow"];
  const anyFmt = (k) => k === "opacity" || k.startsWith("shadow");
  let painter = null;
  function startFmt(sticky) {
    const l = selected();
    if (!l) { app.toast("Zuerst ein Element wählen, dessen Format übertragen werden soll"); painter = null; }
    else painter = { src: clone(l), sticky };
    syncFmt();
  }
  const escFmt = (e) => { if (e.key === "Escape" && painter) { e.preventDefault(); painter = null; if (stage.isConnected) syncFmt(); else document.removeEventListener("keydown", escFmt, true); } };
  function syncFmt() {
    stage.classList.toggle("painting", !!painter);
    if (painter) document.addEventListener("keydown", escFmt, true); else document.removeEventListener("keydown", escFmt, true);
    renderRibbon();
  }
  function applyFmt(id) {
    const dst = lay.layers.find((x) => x.id === id), src = painter && painter.src;
    if (!dst || !src || dst.id === src.id) return;
    const same = dst.type === src.type;
    const keys = new Set([...Object.keys(src), ...Object.keys(dst)].filter((k) => !NO_FMT.has(k) && (same || anyFmt(k))));
    for (const k of keys) { if (src[k] === undefined) delete dst[k]; else dst[k] = clone(src[k]); }
    if (same && dst.type === "list" && Array.isArray(dst.columns) && Array.isArray(src.columns)) {
      dst.columns.forEach((c, i) => { const sc = src.columns[i]; if (sc) for (const k of COL_FMT) { if (sc[k] === undefined) delete c[k]; else c[k] = clone(sc[k]); } });
    }
    if (!painter.sticky) painter = null;
    selIds = [dst.id];
    refresh(); renderAll(); syncFmt();
    app.toast(same ? "Format übertragen" : "Format übertragen (nur Deckkraft/Schatten – andere Elementart)");
  }

  let drag = null;
  overlay.addEventListener("pointerdown", (e) => {
    if (painter) {
      e.preventDefault();
      const pb = e.target.closest(".box");
      if (pb) applyFmt(pb.dataset.id); else { painter = null; syncFmt(); }
      return;
    }
    const box = e.target.closest(".box");
    if (!box) { select(null); return; }
    e.preventDefault();
    stage.focus();
    const id = box.dataset.id;
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (additive) { toggleSelect(id); if (!selIds.includes(id)) return; }
    else if (!selIds.includes(id)) select(id);
    else if (selIds[selIds.length - 1] !== id) { selIds = [...selIds.filter((x) => x !== id), id]; renderAll(); }
    if (histTimer) checkpoint(); // Stand vor dem Ziehen festhalten
    overlay.setPointerCapture(e.pointerId);
    const mode = e.target.dataset.h || "move";
    drag = { mode, sx: e.clientX, sy: e.clientY,
      o: Object.fromEntries(selectedAll().map((l) => [l.id, { x: l.x, y: l.y, w: l.w, h: l.h }])) };
  });
  overlay.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const s = (v) => (snap > 1 && !e.altKey ? Math.round(v / snap) * snap : Math.round(v));
    const dx = (e.clientX - drag.sx) / scale, dy = (e.clientY - drag.sy) / scale;
    if (drag.mode === "move") {
      for (const l of selectedAll()) { const o = drag.o[l.id]; if (!o) continue; l.x = s(o.x + dx); l.y = s(o.y + dy); }
    } else {
      const l = selected();
      const o = l && drag.o[l.id];
      if (!o) return;
      const m = drag.mode;
      if (m.includes("e")) l.w = s(o.w + dx);
      if (m.includes("s")) l.h = s(o.h + dy);
      if (m.includes("w")) { l.x = s(o.x + dx); l.w = o.w + (o.x - l.x); }
      if (m.includes("n")) { l.y = s(o.y + dy); l.h = o.h + (o.y - l.y); }
      const r = lockRatio(l) ? (o.w && o.h ? o.w / o.h : null) : null;
      if (r && !e.shiftKey) { // locked: the other side follows (Umschalt = frei)
        if (m === "s" || m === "n") l.w = Math.max(4, Math.round(l.h * r)); else l.h = Math.max(4, Math.round(l.w / r));
        if (m.includes("n")) l.y = o.y + o.h - l.h;
      } else if (!r && e.shiftKey && o.h && m.length === 2) l.h = Math.round(l.w * (o.h / o.w));
      if (l.type !== "line") { l.w = Math.max(4, l.w); l.h = Math.max(4, l.h); }
      if (l.type === "line" && Math.abs(l.h) < 20 && Math.abs(o.h) < 1 && !e.shiftKey) l.h = 0;
    }
    markDirty();
    updateBoxes();
    scheduleRender();
    const l = selected();
    if (l) for (const k of ["x", "y", "w", "h"]) {
      const inp = propPane.querySelector(`[data-k="${k}"] input`);
      if (inp) inp.value = l[k];
    }
  });
  overlay.addEventListener("pointerup", () => { const was = drag; drag = null; if (was) checkpoint(); });
  overlay.addEventListener("contextmenu", (e) => {
    const box = e.target.closest(".box");
    if (!box) { e.preventDefault(); return; }
    const l = lay.layers.find((x) => x.id === box.dataset.id);
    if (l) layerMenu(e, l);
  });

  stage.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && painter) { painter = null; syncFmt(); return; }
    const list = selectedAll();
    if (!list.length || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
    const step = e.shiftKey ? 10 : 1;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      for (const l of list) { l.x += moves[e.key][0]; l.y += moves[e.key][1]; }
      markDirty(); updateBoxes(); scheduleRender(); renderProps();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault(); removeSelected();
    } else if (e.key === "d" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault(); duplicateSelected();
    } else if (e.key === "Escape") {
      select(null);
    }
  });

  // ---------------------------------------------------------------- layers
  function renderAll() { updateBoxes(); renderLayers(); renderProps(); renderRibbon(); }
  function select(id) { selIds = id ? [id] : []; renderAll(); }
  function toggleSelect(id) {
    selIds = selIds.includes(id) ? selIds.filter((x) => x !== id) : [...selIds, id];
    renderAll();
  }

  function addLayer(type, extra = {}) {
    const base = { id: "l" + Math.random().toString(36).slice(2, 8), type, name: TYPE_LABEL[type],
      x: Math.round(lay.width * 0.1), y: Math.round(lay.height * 0.1), w: Math.round(lay.width * 0.3), h: Math.round(lay.height * 0.12) };
    const defaults = {
      text: { text: "Text", font_family: "sans-serif", font_size: Math.round(lay.height / 20), font_weight: "400", color: "#ffffff", align: "left", valign: "top", line_height: 1.2 },
      image: { source: "item", fit: "cover", w: Math.round(lay.width * 0.4), h: Math.round(lay.height * 0.5) },
      rect: { fill: "#d9a441", radius: 0 },
      ellipse: { fill: "#d9a441", w: 300, h: 300 },
      line: { stroke: "#ffffff", stroke_width: 8, h: 0 },
      effect: { ...EFFECT_DEFAULTS, x: 0, y: 0, w: lay.width, h: lay.height, opacity: 0.8, name: "Schneefall" },
      list: listDefaults(),
      video: { media_id: "", fit: "cover", loop: true, w: Math.round(lay.width * 0.5), h: Math.round(lay.width * 0.5 * 9 / 16) },
      qr: { qr_mode: "url", qr_text: "", color: "#000000", fill: "#ffffff", qr_margin: 2, w: Math.round(Math.min(lay.width, lay.height) * 0.25), h: Math.round(Math.min(lay.width, lay.height) * 0.25) },
      tags: { font_family: "sans-serif", font_size: Math.round(lay.height / 27), font_weight: "600", style: "fill", icons: true, color: "#039be5",
        text_color: "#ffffff", align: "left", valign: "top", h: Math.round(lay.height / 12) },
    }[type];
    const l = { ...base, ...defaults, ...extra };
    lay.layers.push(l);
    if (type === "text") propTab = "text";
    else if (type === "image") propTab = "image";
    else if (type === "effect") propTab = "effect";
    else if (type === "list") { propTab = "list"; listCol = 0; }
    else if (type === "tags") propTab = "tags";
    else if (type === "qr") propTab = "qr";
    else if (type === "video") propTab = "video";
    else propTab = "shape";
    markDirty();
    select(l.id);
    scheduleRender();
  }

  // a product list with name + description, unit / price 1 and unit / price 2 (sizes relative to the layout)
  function listDefaults() {
    const W = Math.round(lay.width * 0.84), H = Math.round(lay.height * 0.6), rh = Math.round(lay.height * 0.1);
    const f = lay.height / 1080;
    const col = (text, x, w, size, extra = {}) => ({ id: "c" + Math.random().toString(36).slice(2, 7), text, x: Math.round(x), y: 0,
      w: Math.round(w), h: rh, font_family: "serif", font_size: Math.round(size * f), font_weight: "400", font_style: "normal",
      color: "#f3e6cc", align: "left", valign: "middle", line_height: 1.15, ...extra });
    return {
      x: Math.round(lay.width * 0.08), y: Math.round(lay.height * 0.27), w: W, h: H, row_height: rh,
      separator_color: "#e9d3a64d", separator_width: Math.max(1, Math.round(2 * f)), separator_style: "dotted",
      columns: [
        col("{name}", 0, W * 0.6, 40, { valign: "top", y: Math.round(rh * 0.14), h: Math.round(rh * 0.5), font_weight: "600" }),
        col("{description}", 0, W * 0.6, 26, { valign: "top", y: Math.round(rh * 0.58), h: Math.round(rh * 0.38), font_style: "italic", color: "#a8916a" }),
        col("{price_label}", W * 0.62, W * 0.07, 22, { align: "right", color: "#9c8a68", font_family: "sans-serif" }),
        col("{price}", W * 0.7, W * 0.1, 32, { align: "right", color: "#e9d3a6", font_family: "sans-serif", font_weight: "500" }),
        col("{price2_label}", W * 0.82, W * 0.07, 22, { align: "right", color: "#9c8a68", font_family: "sans-serif" }),
        col("{price2}", W * 0.9, W * 0.1, 32, { align: "right", color: "#e9d3a6", font_family: "sans-serif", font_weight: "500" }),
      ],
    };
  }

  function listTab(l) {
    l.columns = l.columns || [];
    if (listCol >= l.columns.length) listCol = Math.max(0, l.columns.length - 1);
    const c = l.columns[listCol];
    const addCol = () => {
      l.columns.push({ id: "c" + Math.random().toString(36).slice(2, 7), text: "{name}", x: 0, y: 0, w: Math.round(l.w * 0.3), h: l.row_height || 100,
        font_family: "sans-serif", font_size: Math.round((l.row_height || 100) * 0.35), font_weight: "400", font_style: "normal", color: "#ffffff", align: "left", valign: "middle", line_height: 1.15 });
      listCol = l.columns.length - 1; refresh();
    };
    // Tag-Spalte: Tags des Produkts als Pillen/Rahmen/Text in der Zeile (gleiche Einstellungen wie das Tags-Element)
    const addTagCol = () => {
      const rh = l.row_height || 100;
      l.columns.push({ id: "c" + Math.random().toString(36).slice(2, 7), kind: "tags", x: Math.round(l.w * 0.45), y: 0, w: Math.round(l.w * 0.3), h: rh,
        font_family: "sans-serif", font_size: Math.round(rh * 0.22), font_weight: "600", style: "fill", icons: true, color: "#039be5",
        text_color: "#ffffff", align: "left", valign: "middle", show_if: "has_tags" });
      listCol = l.columns.length - 1; refresh();
    };
    const rows = Math.max(1, Math.floor((l.h + 0.5) / Math.max(10, Number(l.row_height) || 120)));
    return [
      h("div", { class: "two" },
        field("Zeilenhöhe (px)", num(l, "row_height", { min: 10, onChange: () => { onCh(); renderProps(); } })),
        field("Zeilen pro Folie", h("div", { style: { padding: "8px 0" } }, `${rows} (aus Höhe ÷ Zeilenhöhe)`))),
      h("p", { class: "muted", style: { fontSize: "12px", marginTop: "-4px" } }, "Mehr Produkte als Zeilen → die Kategorie wird auf mehrere Folien verteilt ({page} = „Seite 1 / 2“)."),
      h("div", { class: "lbl muted", style: { fontSize: "12px", margin: "8px 0 2px" } }, "Trennlinie"),
      h("div", { class: "two" },
        field("Farbe", color(l, "separator_color", { onChange: onCh })),
        field("Stärke (px)", num(l, "separator_width", { min: 0, onChange: onCh }))),
      h("div", { class: "two" },
        field("Stil", sel(l, "separator_style", [["solid", "Durchgezogen"], ["dotted", "Gepunktet"], ["dashed", "Gestrichelt"]], { onChange: onCh })),
        field("Zebra-Streifen (leer = keine)", color(l, "zebra", { onChange: onCh }))),
      h("div", { class: "multicheck", style: { margin: "0 0 8px" } }, check(l, "separator_last", "Linie auch nach der letzten Zeile", { onChange: onCh })),
      h("div", { class: "lbl muted", style: { fontSize: "12px", margin: "8px 0 4px" } }, "Spalten einer Zeile (Position relativ zur Zeile)"),
      h("div", { class: "row", style: { gap: "4px", flexWrap: "wrap" } },
        l.columns.map((col, i) => h("button", { class: "tgl" + (i === listCol ? " on" : ""), title: col.text, onclick: () => { listCol = i; renderProps(); } },
          col.kind === "tags" ? "Tags" : (col.text || "").replace(/[{}]/g, "") || `Spalte ${i + 1}`)),
        iconBtn(I.add || "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z", "Text-Spalte hinzufügen", addCol),
        iconBtn(P.tag, "Tag-Spalte hinzufügen (Tags des Produkts mit Farbe und Symbol)", addTagCol)),
      c ? h("div", { class: "listcol" },
        h("div", { class: "row", style: { gap: "4px", margin: "8px 0" } },
          h("b", { class: "grow" }, `Spalte ${listCol + 1}`),
          iconBtn(I.left, "Nach links (Reihenfolge)", () => { if (listCol > 0) { [l.columns[listCol - 1], l.columns[listCol]] = [l.columns[listCol], l.columns[listCol - 1]]; listCol--; refresh(); } }),
          iconBtn(I.right, "Nach rechts (Reihenfolge)", () => { if (listCol < l.columns.length - 1) { [l.columns[listCol + 1], l.columns[listCol]] = [l.columns[listCol], l.columns[listCol + 1]]; listCol++; refresh(); } }),
          iconBtn(I.copy, "Spalte duplizieren", () => { const d = clone(c); d.id = "c" + Math.random().toString(36).slice(2, 7); d.x = (d.x || 0) + 40; l.columns.splice(listCol + 1, 0, d); listCol++; refresh(); }),
          iconBtn(I.del, "Spalte löschen", () => { l.columns.splice(listCol, 1); refresh(); }, "danger")),
        h("div", { class: "two" },
          field("X in der Zeile", num(c, "x", { onChange: onCh })), field("Y in der Zeile", num(c, "y", { onChange: onCh })),
          field("Breite", num(c, "w", { onChange: onCh })), field("Höhe", num(c, "h", { onChange: onCh }))),
        field("Bedingung", sel(c, "show_if", SHOW_IF, { onChange: onCh })),
        ...(c.kind === "tags" ? tagsTab(c) : textTab(c))) : h("p", { class: "muted" }, "Noch keine Spalte – mit + hinzufügen."),
    ];
  }

  function removeSelected() {
    if (!selIds.length) return;
    lay.layers = lay.layers.filter((l) => !selIds.includes(l.id));
    selIds = [];
    markDirty(); renderAll(); scheduleRender();
  }

  function duplicateSelected() {
    const copies = [];
    for (const l of selectedAll()) {
      const c = clone(l);
      c.id = "l" + Math.random().toString(36).slice(2, 8);
      c.name = (l.name || "") + " Kopie";
      c.x += 40; c.y += 40;
      lay.layers.splice(lay.layers.indexOf(l) + 1, 0, c);
      copies.push(c.id);
    }
    if (!copies.length) return;
    selIds = copies;
    markDirty(); renderAll(); scheduleRender();
  }

  function moveToEnd(id, front) {
    const i = lay.layers.findIndex((l) => l.id === id);
    if (i < 0) return;
    const [l] = lay.layers.splice(i, 1);
    if (front) lay.layers.push(l); else lay.layers.unshift(l);
    markDirty(); renderLayers(); updateBoxes(); scheduleRender();
  }

  // right-click menu for a layer (list or canvas); acts on the whole selection where it makes sense
  function layerMenu(e, l) {
    if (!selIds.includes(l.id)) select(l.id);
    const n = selIds.length;
    const i = lay.layers.indexOf(l);
    contextMenu(e, [
      [n > 1 ? `${n} Elemente kopieren` : "Kopieren (Strg+D)", duplicateSelected],
      "-",
      ["Ganz nach vorne", () => moveToEnd(l.id, true), "", i === lay.layers.length - 1],
      ["Eine Ebene nach vorne", () => move(l.id, 1), "", i === lay.layers.length - 1],
      ["Eine Ebene nach hinten", () => move(l.id, -1), "", i === 0],
      ["Ganz nach hinten", () => moveToEnd(l.id, false), "", i === 0],
      "-",
      ["Horizontal zentrieren", () => centerSel("h")],
      ["Vertikal zentrieren", () => centerSel("v")],
      n > 1 ? ["Horizontal verteilen", () => distributeSel("h")] : null,
      n > 1 ? ["Vertikal verteilen", () => distributeSel("v")] : null,
      "-",
      [l.visible === false ? "Einblenden" : "Ausblenden", () => { l.visible = l.visible === false; markDirty(); renderAll(); scheduleRender(); }],
      [l.locked ? "Entsperren" : "Sperren (auf der Fläche nicht mehr anklickbar)", () => { l.locked = !l.locked; markDirty(); renderAll(); }],
      "-",
      [n > 1 ? `${n} Elemente löschen` : "Löschen (Entf)", removeSelected, "danger"],
    ]);
  }

  function move(id, dir) {
    const i = lay.layers.findIndex((l) => l.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= lay.layers.length) return;
    [lay.layers[i], lay.layers[j]] = [lay.layers[j], lay.layers[i]];
    markDirty(); renderLayers(); updateBoxes(); scheduleRender();
  }

  // ---------------------------------------------------------------- arrange
  function centerSel(axis) {
    for (const l of selectedAll()) {
      const r = boxRect(l);
      if (axis === "h") l.x = Math.round(l.x + (lay.width - r.w) / 2 - r.x);
      else l.y = Math.round(l.y + (lay.height - r.h) / 2 - r.y);
    }
    refresh();
  }

  // 3+ elements: equal gaps between the outermost ones; 1–2 elements: equal gaps across the whole layout
  function distributeSel(axis) {
    const list = selectedAll();
    if (!list.length) return;
    const pos = axis === "h" ? "x" : "y", size = axis === "h" ? "w" : "h";
    const total = axis === "h" ? lay.width : lay.height;
    const items = list.map((l) => ({ l, r: boxRect(l) })).sort((a, b) => a.r[pos] - b.r[pos]);
    const sum = items.reduce((t, it) => t + it.r[size], 0);
    let cursor, gap;
    if (items.length >= 3) {
      const first = items[0].r, last = items[items.length - 1].r;
      cursor = first[pos];
      gap = (last[pos] + last[size] - first[pos] - sum) / (items.length - 1);
    } else {
      gap = (total - sum) / (items.length + 1);
      cursor = gap;
    }
    for (const it of items) {
      it.l[pos] = Math.round(it.l[pos] + cursor - it.r[pos]);
      cursor += it.r[size] + gap;
    }
    refresh();
  }

  function rotateSel(delta) {
    for (const l of selectedAll()) l.rotation = (((Number(l.rotation) || 0) + delta) % 360 + 360) % 360;
    refresh();
  }

  // ---------------------------------------------------------------- left pane
  function renderLayers() {
    layerPane.innerHTML = "";
    layerPane.append(h("h4", { style: { margin: "0 0 4px", fontSize: "12px", color: "var(--muted)" } }, "EBENEN (oben = vorne)"));
    [...lay.layers].reverse().forEach((l) => {
      layerPane.appendChild(h("div", {
        class: "layer" + (selIds.includes(l.id) ? " sel" : ""),
        onclick: (e) => (painter ? applyFmt(l.id) : (e.shiftKey || e.ctrlKey || e.metaKey) ? toggleSelect(l.id) : select(l.id)),
        oncontextmenu: (e) => layerMenu(e, l),
      },
        iconBtn(l.visible === false ? I.eyeoff : I.eye, "Sichtbar", (e) => {
          e.stopPropagation(); l.visible = l.visible === false; markDirty(); renderLayers(); updateBoxes(); scheduleRender();
        }),
        h("span", { class: "n" }, l.locked ? h("span", { title: "Gesperrt (Rechtsklick → Entsperren)" }, ii(I.lock)) : null, h("span", { class: "muted" }, TYPE_LABEL[l.type] + " · "), l.name || ""),
        iconBtn(I.up, "Nach vorne", (e) => { e.stopPropagation(); move(l.id, 1); }),
        iconBtn(I.down, "Nach hinten", (e) => { e.stopPropagation(); move(l.id, -1); })));
    });
    if (!lay.layers.length) layerPane.append(h("p", { class: "muted", style: { fontSize: "13px" } }, "Noch keine Ebenen."));
    layerPane.append(h("p", { class: "multi-hint" }, "Strg/Shift + Klick: mehrere auswählen · Rechtsklick: Menü"));
    layerPane.append(
      h("h4", { style: { margin: "14px 0 6px", fontSize: "12px", color: "var(--muted)" } }, "HINZUFÜGEN"),
      h("div", { class: "addbar" },
        tbb(P.text, "Text", () => addLayer("text")),
        tbb(I.image, "Bild (Produktfoto oder feste Datei, rechts unter „Bild“ einstellbar)", () => addLayer("image", { name: "Bild" })),
        tbb(P.rect, "Rechteck", () => addLayer("rect")),
        tbb(P.ellipse, "Ellipse", () => addLayer("ellipse")),
        tbb(P.line, "Linie", () => addLayer("line")),
        tbb(P.video, "Video (läuft auf den Fernsehern, unabhängig vom Produkt)", () => addLayer("video")),
        tbb(P.qr, "QR-Code (Link, Text oder WLAN – oder ein eigenes Bild eines Codes)", () => addLayer("qr")),
        tbb(P.effect, "Effekt (z. B. Schneefall, liegt immer ganz vorne)", () => addLayer("effect")),
        lay.purpose === "list" ? null : tbb(P.tag, "Tags des Produkts (z. B. scharf, vegan) mit Farbe und Symbol", () => addLayer("tags")),
        lay.purpose === "list" ? tbb(P.list, "Produktliste (alle Produkte der Kategorie, eine Zeile pro Produkt)", () => addLayer("list")) : null),
    );
  }

  // ---------------------------------------------------------------- ribbon (toolbar above the stage)
  function renderRibbon() {
    ribbon.innerHTML = "";
    ribbon.append(h("span", { class: "grp" }, undoBtn, redoBtn));
    updateUndoBtns();
    const list = selectedAll();
    const l = selected();
    const t = l && l.type === "text" ? l : null;
    const ref = t || { font_family: "sans-serif" };
    const tch = () => refresh();
    const sizeInp = h("input", { type: "number", min: 4, step: 1, value: t ? t.font_size ?? "" : "", style: { width: "70px" }, title: "Schriftgröße px",
      oninput: (e) => { if (t && e.target.value) { t.font_size = Number(e.target.value); onCh(); } }, onchange: () => renderProps() });
    const bold = t && Number(t.font_weight || 400) >= 600;
    const txt = h("span", { class: "grp txt" },
      fontSelect(ref, tch, { maxWidth: "170px" }), sizeInp,
      h("span", { class: "sep" }),
      tbb("B", "Fett", () => { t.font_weight = bold ? "400" : "700"; tch(); }, bold, { fontWeight: 800 }),
      tbb("I", "Kursiv", () => { t.font_style = t.font_style === "italic" ? "normal" : "italic"; tch(); }, t && t.font_style === "italic", { fontStyle: "italic", fontFamily: "serif" }),
      tbb("U", "Unterstrichen", () => { t.underline = !t.underline; tch(); }, t && t.underline, { textDecoration: "underline" }),
      tbb("S", "Durchgestrichen", () => { t.strike = !t.strike; tch(); }, t && t.strike, { textDecoration: "line-through" }),
      h("span", { class: "sep" }),
      colorBtn(ref, "color", "A", "Schriftfarbe", "#ffffff", (final) => (final ? tch() : onCh())),
      colorBtn(ref, "text_bg", P.fill, "Hintergrundfarbe", "#000000", (final) => (final ? tch() : onCh()), true),
      h("span", { class: "sep" }),
      seg(ref, "align", [["left", P.alignLeft, "Links"], ["center", P.alignCenter, "Zentriert"], ["right", P.alignRight, "Rechts"]], "left", tch),
      seg(ref, "valign", [["top", P.vTop, "Oben"], ["middle", P.vMiddle, "Mitte"], ["bottom", P.vBottom, "Unten"]], "top", tch));
    const fmtB = tbb(P.paint, "Format übertragen: Format des gewählten Elements auf ein anderes übertragen (Klick = einmal, Doppelklick = mehrmals, Esc beendet)",
      () => { if (painter) { painter = null; syncFmt(); } else startFmt(false); }, !!painter);
    fmtB.ondblclick = (e) => { e.preventDefault(); startFmt(true); };
    const el = h("span", { class: "grp el" + (list.length || painter ? "" : " off") },
      fmtB,
      tbb(I.copy, "Kopieren (Strg+D)", duplicateSelected),
      tbb(I.del, "Löschen (Entf)", removeSelected),
      h("span", { class: "sep" }),
      tbb(P.centerH, "Horizontal zentrieren", () => centerSel("h")),
      tbb(P.centerV, "Vertikal zentrieren", () => centerSel("v")),
      tbb(P.distH, "Horizontal verteilen (ab 3 Elementen zwischen den äußeren, sonst über die ganze Breite)", () => distributeSel("h")),
      tbb(P.distV, "Vertikal verteilen (ab 3 Elementen zwischen den äußeren, sonst über die ganze Höhe)", () => distributeSel("v")));
    ribbon.className = "tb" + (t ? "" : " off");
    ribbon.append(txt, h("span", { class: "sep" }), el);
  }

  // ---------------------------------------------------------------- right pane
  function mediaOptions(kindFilter, fmt = "", keep = "") {
    const list = app.data.media.filter((m) => m.kind !== "video" && (!kindFilter || kindFilter.includes(m.kind || "image")) && (fmtOk(m, fmt) || m.id === keep));
    return [["", "– keins –"], ...list.map((m) => [m.id, m.name])];
  }
  const kf = (label, key, input) => { const f = field(label, input); f.dataset.k = key; return f; };

  function renderProps() {
    propPane.innerHTML = "";
    const l = selected();
    if (!l) {
      propPane.append(
        h("p", { class: "muted" }, "Kein Element ausgewählt."),
        h("p", { class: "muted", style: { fontSize: "12px" } }, "Größe, Hintergrund und Verwendung des Layouts: oben „Einstellungen“."),
        h("p", { class: "muted", style: { fontSize: "12px" } },
          "Tastatur: Pfeiltasten verschieben (Shift = 10 px), Entf löscht, Strg+D dupliziert, Esc hebt die Auswahl auf. ",
          "Alt beim Ziehen = ohne Raster. Shift beim Skalieren = Seitenverhältnis halten."));
      return;
    }
    const n = selIds.length;
    propPane.append(h("div", { class: "fixed" },
      h("div", { class: "row", style: { marginBottom: "6px" } }, h("b", { class: "grow" }, TYPE_LABEL[l.type]),
        n > 1 ? h("span", { class: "pill" }, `${n} ausgewählt`) : null),
      field("Name", text(l, "name", { onChange: () => renderLayers() })),
      field("Bedingung", sel(l, "show_if", SHOW_IF, { onChange: onCh })),
      l.type === "effect" ? null : field("Folgt auf Ebene (rückt nach oben, wenn diese weniger Platz braucht)", sel(l, "follow",
        [["", "– fest positioniert –"], ...lay.layers.slice(0, lay.layers.indexOf(l)).filter((x) => x.type !== "effect").map((x) => [x.id, x.name || TYPE_LABEL[x.type]])],
        { onChange: onCh })),
      field("Deckkraft", slider(l, "opacity", { onChange: onCh }))));

    const tabs = [];
    if (l.type === "text") tabs.push(["text", "Text"]);
    if (l.type === "image") tabs.push(["image", "Bild"]);
    if (["rect", "ellipse", "line"].includes(l.type)) tabs.push(["shape", "Form"]);
    if (l.type === "effect") tabs.push(["effect", "Effekt"]);
    if (l.type === "list") tabs.push(["list", "Liste"]);
    if (l.type === "tags") tabs.push(["tags", "Tags"]);
    if (l.type === "qr") tabs.push(["qr", "QR-Code"]);
    if (l.type === "video") tabs.push(["video", "Video"]);
    if (ANIMATABLE.includes(l.type)) tabs.push(["anim", "Animation"]);
    tabs.push(["pos", "Position"]);
    if (!tabs.some(([k]) => k === propTab)) propTab = tabs[0][0];
    propPane.append(h("div", { class: "tabs" }, tabs.map(([k, label]) =>
      h("button", { class: propTab === k ? "on" : "", onclick: () => { propTab = k; renderProps(); } }, label))));

    const body = h("div");
    propPane.append(body);
    if (propTab === "text") body.append(...textTab(l));
    if (propTab === "pos") body.append(...posTab(l));
    if (propTab === "image") body.append(...imageTab(l));
    if (propTab === "shape") body.append(...shapeTab(l));
    if (propTab === "effect") body.append(...effectTab(l));
    if (propTab === "list") body.append(...listTab(l));
    if (propTab === "tags") body.append(...tagsTab(l));
    if (propTab === "qr") body.append(...qrTab(l));
    if (propTab === "video") body.append(...videoTab(l));
    if (propTab === "anim") body.append(...animTab(l));
  }

  // Einblenden und Partikel je Element – nur auf den Fernsehern sichtbar (nicht im Editor, Vorschau oder Druck)
  function animTab(l) {
    const re = () => { onCh(); renderProps(); };
    return [
      h("div", { class: "row", style: { gap: "6px", margin: "4px 0 8px" } },
        btn("Element in Schleife testen", () => preview.open("element"), "small primary"),
        btn("Ganze Folie testen", () => preview.open("slide"), "small")),
      field("Einblenden", sel(l, "anim", ELEMENT_ANIM_OPTIONS, { onChange: re })),
      l.anim ? h("div", { class: "row" },
        field("Verzögerung (s)", num(l, "anim_delay", { step: 0.1, min: 0, placeholder: "auto", width: "80px", onChange: onCh })),
        field("Dauer (s)", num(l, "anim_duration", { step: 0.1, min: 0.1, placeholder: "auto", width: "80px", onChange: onCh }))) : null,
      l.anim ? h("p", { class: "muted", style: { fontSize: "12px", marginTop: "-4px" } },
        "Verzögerung ab Beginn des Folienübergangs. „auto“: die Elemente erscheinen nacheinander in der Reihenfolge der Ebenen.") : null,
      field("Partikeleffekt am Element", sel(l, "particles", LAYER_PARTICLES, { onChange: re })),
      l.particles ? field("Partikel starten nach (s)", num(l, "particles_delay", { step: 0.1, min: 0, placeholder: "auto", width: "80px", onChange: onCh })) : null,
      h("p", { class: "muted", style: { fontSize: "12px" } },
        "Die Animationen laufen nur auf den Fernsehern bei jedem Folienwechsel. Partikel beziehen sich auf den Rahmen des Elements, z. B. eine Wunderkerze rund um den Preis."),
    ].filter(Boolean);
  }

  function videoTab(l) {
    const vids = app.data.media.filter((m) => m.kind === "video");
    const fitRatio = () => {
      const m = vids.find((x) => x.id === l.media_id);
      if (!m || !m.width || !m.height) return;
      l.h = Math.round(l.w * m.height / m.width);
      onCh(); updateBoxes(); renderProps();
    };
    return [
      field("Video", sel(l, "media_id", [["", "– Video wählen –"], ...vids.map((m) => [m.id, m.name + (m.duration ? ` (${Math.round(m.duration)} s)` : "")])], { onChange: () => { onCh(); renderLayers(); } })),
      vids.length ? null : h("p", { class: "muted", style: { fontSize: "12px" } }, "Noch keine Videos – unter Medien hochladen."),
      h("div", { class: "row", style: { gap: "8px", margin: "2px 0 8px" } },
        h("button", { class: "btn small", title: "Höhe an das Seitenverhältnis des Videos anpassen", onclick: fitRatio }, "Original-Seitenverhältnis")),
      field("Einpassen", sel(l, "fit", [["cover", "Füllen (zuschneiden)"], ["contain", "Einpassen (ganz sichtbar)"], ["stretch", "Strecken"]], { onChange: onCh })),
      h("div", { class: "multicheck", style: { margin: "2px 0 8px" } }, check(l, "loop", "Endlos wiederholen", { invert: false, onChange: onCh })),
      field("Eckenradius", num(l, "radius", { onChange: onCh })),
      field("Hintergrund bei „Einpassen“", color(l, "fill", { onChange: onCh })),
      h("p", { class: "muted", style: { fontSize: "12px" } },
        "Das Video läuft auf den Fernsehern in dieser Fläche, egal welches Produkt die Folie zeigt. Ebenen darüber (Text, Preis …) bleiben sichtbar. ",
        "Hier im Editor, in Vorschaubildern und im Druck erscheint das Standbild. ",
        "Ton: Einstellungen → Präsentationen (global) und je Präsentation. Bleibt das Video länger als die Folie, wird es beim Folienwechsel beendet – außer die nächste Folie zeigt dasselbe Video an derselben Stelle."),
    ].filter(Boolean);
  }

  function qrTab(l) {
    const re = () => { onCh(); renderProps(); };
    const m = l.qr_mode || "url";
    const sug = qrSuggestions(app.data).filter((x) => qrPayload(x.fields) !== qrPayload(l));
    const pick = sug.length && m !== "image" ? h("select", { onchange: (e) => {
      const x = sug[+e.target.value];
      if (!x) return;
      for (const k of QR_FIELDS) delete l[k];
      Object.assign(l, x.fields);
      re();
    } }, h("option", { value: "" }, "– aus anderen Layouts / Druckkarten –"), sug.map((x, i) => h("option", { value: String(i) }, x.label))) : null;
    const payload = qrPayload(l);
    return [
      field("Inhalt", sel(l, "qr_mode", [["url", "Link (Webseite)"], ["text", "Freitext"], ["wifi", "WLAN-Zugang"], ["image", "Eigenes Bild (extern erzeugter Code)"]], { onChange: re })),
      pick ? field("Vorhandenen Inhalt übernehmen", pick) : null,
      m === "url" ? field("Adresse", text(l, "qr_text", { onChange: onCh, placeholder: "www.beispiel.at" })) : null,
      m === "text" ? field("Text", text(l, "qr_text", { multiline: true, rows: 3, onChange: onCh })) : null,
      m === "wifi" ? field("Netzwerkname (SSID)", text(l, "qr_ssid", { onChange: onCh })) : null,
      m === "wifi" ? h("div", { class: "two" },
        field("Verschlüsselung", sel(l, "qr_security", [["WPA", "WPA/WPA2/WPA3"], ["WEP", "WEP"], ["nopass", "offen"]], { onChange: re })),
        l.qr_security === "nopass" ? h("span") : field("Passwort", text(l, "qr_password", { onChange: onCh }))) : null,
      m === "wifi" ? h("div", { class: "multicheck", style: { margin: "-2px 0 8px" } }, check(l, "qr_hidden", "Verstecktes Netzwerk", { onChange: onCh })) : null,
      m === "image" ? field("Bild des Codes", sel(l, "media_id", mediaOptions(), { onChange: onCh })) : null,
      m === "image" ? h("p", { class: "muted", style: { fontSize: "12px" } }, "Für Codes, die woanders erzeugt wurden (z. B. Bewertungs- oder Zahlungs-Codes). Bild vorher unter Medien hochladen.") : null,
      m !== "image" ? h("div", { class: "two" },
        field("Farbe", color(l, "color", { onChange: onCh })),
        field("Hintergrund (leer = durchsichtig)", color(l, "fill", { onChange: onCh }))) : null,
      m !== "image" ? h("div", { class: "two" },
        field("Ruhezone (Kästchen)", num(l, "qr_margin", { min: 0, max: 8, step: 1, onChange: onCh })),
        field("Fehlerkorrektur", sel(l, "qr_ecl", [["L", "niedrig (7 %)"], ["M", "mittel (15 %)"], ["Q", "hoch (25 %)"], ["H", "sehr hoch (30 %)"]], { onChange: onCh }))) : null,
      m !== "image" ? h("p", { class: "muted", style: { fontSize: "12px" } },
        "Dunkle Farbe auf hellem Grund scannt am sichersten. Der Code wird immer quadratisch in die Fläche eingepasst.",
        payload ? h("span", null, " Codiert: ", h("code", null, payload)) : null) : null,
    ].filter(Boolean);
  }

  function effectTab(l) {
    const kind = l.effect || "snow";
    const pre = EFFECT_PRESETS[kind] || EFFECT_PRESETS.snow;
    const range = (key, min, max, step, unit = "") => slider(l, key, { min, max, step, factor: 1, def: pre[key], suffix: unit, onChange: onCh });
    // per effect: [label, min, max, step] for density, size, speed
    const C = {
      snow: [["Menge (pro Full-HD-Fläche)", 5, 300, 5], ["Größe (px)", 2, 60, 1], ["Geschwindigkeit", 10, 400, 5]],
      sparkle: [["Menge (pro Full-HD-Fläche)", 5, 200, 5], ["Größe (px)", 4, 80, 1], ["Tempo", 10, 300, 5]],
      confetti: [["Menge (pro Full-HD-Fläche)", 5, 300, 5], ["Größe (px)", 4, 60, 1], ["Geschwindigkeit", 20, 500, 10]],
      balloons: [["Häufigkeit (pro Minute)", 1, 60, 1], ["Größe (px)", 40, 400, 10], ["Geschwindigkeit", 20, 400, 10]],
      bubbles: [["Menge (pro Full-HD-Fläche)", 2, 100, 1], ["Größe (px)", 10, 200, 5], ["Geschwindigkeit", 10, 300, 5]],
      fireworks: [["Häufigkeit (pro Minute)", 1, 60, 1], ["Größe der Explosion (px)", 100, 800, 10], ["Geschwindigkeit", 40, 300, 10]],
      leaves: [["Menge (pro Full-HD-Fläche)", 2, 150, 1], ["Größe (px)", 10, 120, 2], ["Geschwindigkeit", 20, 300, 5]],
      petals: [["Menge (pro Full-HD-Fläche)", 2, 150, 1], ["Größe (px)", 8, 80, 2], ["Geschwindigkeit", 20, 300, 5]],
      hearts: [["Menge (pro Full-HD-Fläche)", 2, 120, 1], ["Größe (px)", 8, 120, 2], ["Geschwindigkeit", 10, 300, 5]],
      lights: [["Lämpchen (pro Full-HD-Breite)", 6, 80, 1], ["Größe (px)", 8, 80, 1], ["Tempo des Glimmens", 10, 300, 5]],
      steam: [["Dampfschwaden", 3, 40, 1], ["Größe (px)", 20, 300, 5], ["Geschwindigkeit", 10, 200, 5]],
      shine: [["Alle n Sekunden", 1, 60, 1], ["Breite des Streifens (px)", 20, 600, 10], ["Geschwindigkeit", 20, 400, 10]],
      bunny: [["Häufigkeit (pro Minute)", 0.5, 20, 0.5], ["Größe (Höhe in px)", 120, 1200, 10], ["Tempo", 40, 250, 5]],
      eggs: [["Häufigkeit (pro Minute)", 0.5, 30, 0.5], ["Größe (Höhe in px)", 40, 500, 5], ["Geschwindigkeit", 30, 400, 10]],
      chick: [["Häufigkeit (pro Minute)", 0.5, 20, 0.5], ["Größe (px)", 80, 800, 10], ["Tempo", 40, 250, 5]],
    }[kind] || [["Menge", 1, 300, 1], ["Größe (px)", 2, 400, 1], ["Geschwindigkeit", 10, 400, 5]];
    const multi = ["confetti", "balloons", "fireworks", "leaves", "lights", "eggs"].includes(kind);
    if (multi && l.multicolor === undefined) l.multicolor = pre.multicolor;
    const hasWind = ["snow", "confetti", "balloons", "bubbles", "leaves", "petals", "hearts"].includes(kind);
    const targets = lay.layers.filter((x) => x.type !== "effect");
    const hints = {
      shine: "Tipp: unter „Auf Element“ z. B. das Preis-Badge wählen – der Glanz übernimmt dessen Position, Größe und Form.",
      steam: "Tipp: auf das Produktfoto legen oder die Fläche klein über Teller/Tasse ziehen.",
      lights: "Die Lichterkette hängt am oberen Rand der Fläche.",
      bunny: "Der Hase schaut am unteren Rand der Fläche herein, hüpft hinauf und hoppelt seitlich hinaus.",
      eggs: "Die Eier rollen am unteren Rand der Fläche entlang.",
      chick: "Das Küken taucht am unteren, linken oder rechten Rand der Fläche auf.",
    };
    return [
      field("Art", sel(l, "effect", EFFECTS, { onChange: (v) => {
        // switching type: take over the starting values of that effect
        Object.assign(l, EFFECT_PRESETS[v] || {});
        l.name = (EFFECTS.find(([k]) => k === v) || [0, l.name])[1].replace(/^Ostern: /, "");
        if (!EFFECT_TARGETABLE.has(v)) delete l.target;
        onCh(); renderLayers(); renderProps();
      } })),
      EFFECT_TARGETABLE.has(kind) ? field("Auf Element", sel(l, "target", [["", "– eigene Fläche (Tab Position) –"],
        ...targets.map((x) => [x.id, `${TYPE_LABEL[x.type]} · ${x.name || ""}`])], { onChange: onCh })) : null,
      field(C[0][0], range("density", C[0][1], C[0][2], C[0][3])),
      field(C[1][0], range("size", C[1][1], C[1][2], C[1][3], "px")),
      field(C[2][0], range("speed", C[2][1], C[2][2], C[2][3])),
      hasWind ? field("Wind (− links · + rechts)", range("wind", -150, 150, 5)) : null,
      multi ? h("div", { class: "multicheck", style: { margin: "4px 0 8px" } },
        check(l, "multicolor", kind === "leaves" ? "Herbstfarben (gemischt)" : "Bunt (gemischte Farben)", { onChange: () => { onCh(); renderProps(); } })) : null,
      (!multi || !l.multicolor) ? field(["bunny", "chick"].includes(kind) ? "Farbe (Fell / Gefieder)" : "Farbe", color(l, "color", { onChange: onCh })) : null,
      hints[kind] ? h("p", { class: "muted", style: { fontSize: "12px" } }, hints[kind]) : null,
      h("p", { class: "muted", style: { fontSize: "12px" } },
        "Der Effekt läuft auf den Fernsehern und hier in der Vorschau animiert; in Vorschaubildern und beim Export erscheint ein Standbild. ",
        "Effekte liegen immer über allen anderen Ebenen und lassen sich kombinieren (mehrere Effekt-Ebenen). ",
        "Für „dezent“ die Deckkraft oben auf 40–70 % stellen."),
    ].filter(Boolean);
  }



  function textTab(l) {
    if (!l.font_weight || l.font_weight === "normal") l.font_weight = "400";
    if (l.font_weight === "bold") l.font_weight = "700";
    if (!l.font_style) l.font_style = "normal";
    const ta = text(l, "text", { multiline: true, rows: 3, onChange: onCh });
    const ins = h("select", {
      onchange: (e) => {
        if (!e.target.value) return;
        const tag = `{${e.target.value}}`;
        const pos = ta.selectionStart ?? ta.value.length;
        ta.value = ta.value.slice(0, pos) + tag + ta.value.slice(ta.selectionEnd ?? pos);
        l.text = ta.value; e.target.value = ""; onCh();
      },
    }, h("option", { value: "" }, "+ Datenfeld einfügen…"), FIELDS.map(([k, nm]) => h("option", { value: k }, `${nm}  {${k}}`)));
    const rch = () => { onCh(); renderRibbon(); };
    return [
      field("Inhalt (Platzhalter in {geschweiften Klammern})", ta), ins,
      h("div", { class: "two", style: { marginTop: "8px" } },
        field("Schriftart", fontSelect(l, rch)),
        field("Größe (px)", num(l, "font_size", { onChange: rch }))),
      h("div", { class: "multicheck", style: { margin: "-2px 0 8px" } }, check(l, "auto_shrink", "Schriftgröße automatisch anpassen", { onChange: onCh })),
      h("div", { class: "two" },
        field("Stärke", sel(l, "font_weight", WEIGHTS, { onChange: rch })),
        field("Stil", sel(l, "font_style", [["normal", "Normal"], ["italic", "Kursiv"]], { onChange: rch }))),
      h("div", { class: "row", style: { gap: "4px", margin: "4px 0 8px" } },
        tbb("U", "Unterstrichen", () => { l.underline = !l.underline; refresh(); }, l.underline, { textDecoration: "underline" }),
        tbb("S", "Durchgestrichen", () => { l.strike = !l.strike; refresh(); }, l.strike, { textDecoration: "line-through" }),
        tbb("AA", "GROSSBUCHSTABEN", () => { l.uppercase = !l.uppercase; refresh(); }, l.uppercase, { fontSize: "12px", fontWeight: 700, letterSpacing: "1px" }),
        tbb("A", "Schatten", () => { l.shadow = !l.shadow; refresh(); }, l.shadow, { fontWeight: 700, textShadow: "2px 2px 2px rgba(0,0,0,.55)" })),
      h("div", { class: "two" },
        field("Ausrichtung", seg(l, "align", [["left", P.alignLeft, "Links"], ["center", P.alignCenter, "Zentriert"], ["right", P.alignRight, "Rechts"]], "left", refresh)),
        field("Vertikal", seg(l, "valign", [["top", P.vTop, "Oben"], ["middle", P.vMiddle, "Mitte"], ["bottom", P.vBottom, "Unten"]], "top", refresh))),
      h("div", { class: "two" },
        field("Zeilenhöhe", num(l, "line_height", { step: 0.05, onChange: onCh })),
        field("Zeichenabstand", num(l, "letter_spacing", { onChange: onCh }))),
      field("Max. Zeilen (0 = ∞)", num(l, "max_lines", { min: 0, onChange: onCh })),
      field("Farbe", color(l, "color", { onChange: rch })),
      field("Texthintergrund (leer = keiner)", color(l, "text_bg", { onChange: rch })),
    ];
  }

  // width/height typed in: with a locked ratio the other value follows
  const ratioOf = {};
  function sizeChanged(l, k) {
    if (lockRatio(l)) {
      const rr = ratioOf[l.id + ":wh"] || naturalRatio(l);
      if (rr) {
        if (k === "w") l.h = Math.max(4, Math.round(l.w / rr)); else l.w = Math.max(4, Math.round(l.h * rr));
        const other = propPane.querySelector(`[data-k="${k === "w" ? "h" : "w"}"] input`);
        if (other) other.value = l[k === "w" ? "h" : "w"];
      }
    }
    onCh();
  }

  function posTab(l) {
    if (l.w && l.h) ratioOf[l.id + ":wh"] = l.w / l.h; // ratio before typing
    const isLine = l.type === "line";
    return [
      h("div", { class: "two" },
        kf("X (px)", "x", num(l, "x", { onChange: onCh })), kf("Y (px)", "y", num(l, "y", { onChange: onCh })),
        kf(isLine ? "Δ X (px)" : "Breite (px)", "w", num(l, "w", { onChange: () => sizeChanged(l, "w") })),
        kf(isLine ? "Δ Y (px)" : "Höhe (px)", "h", num(l, "h", { onChange: () => sizeChanged(l, "h") }))),
      h("div", { class: "lbl muted", style: { fontSize: "12px", margin: "6px 0 2px" } }, "Anordnen"),
      h("div", { class: "row", style: { gap: "4px" } },
        tbb(P.centerH, "Horizontal zentrieren", () => centerSel("h")),
        tbb(P.centerV, "Vertikal zentrieren", () => centerSel("v")),
        tbb(P.distH, "Horizontal verteilen", () => distributeSel("h")),
        tbb(P.distV, "Vertikal verteilen", () => distributeSel("v"))),
      h("p", { class: "multi-hint" }, "Verteilen: mit Strg/Shift mehrere Elemente wählen. Ab 3 Elementen gleiche Abstände zwischen den äußeren, sonst über die ganze Fläche."),
      h("div", { class: "lbl muted", style: { fontSize: "12px", margin: "6px 0 2px" } }, "Drehung"),
      h("div", { class: "row", style: { gap: "4px" } },
        h("span", { style: { width: "90px" } }, num(l, "rotation", { onChange: onCh })), h("span", { class: "muted" }, "°"),
        tbb(P.rotL, "90° nach links kippen", () => rotateSel(-90)),
        tbb(P.rotR, "90° nach rechts kippen", () => rotateSel(90)),
        tbb("0°", "Drehung zurücksetzen", () => { for (const x of selectedAll()) x.rotation = 0; refresh(); })),
    ];
  }

  function imageTab(l) {
    return [
      field("Quelle", sel(l, "source", [["item", "Produktfoto (aus Datenbank)"], ["media", "Feste Datei (Logo, Grafik)"]], { onChange: () => { onCh(); renderProps(); } })),
      (l.source === "media") ? field("Format", sel(fileFmt, "fmt", FMT_FILTERS, { onChange: () => renderProps() })) : null,
      (l.source === "media") ? field("Datei", sel(l, "media_id", mediaOptions(null, fileFmt.fmt, l.media_id), { onChange: () => { if (lockRatio(l)) applyOriginalRatio(l); else onCh(); } })) : null,
      h("div", { class: "row", style: { gap: "8px", margin: "2px 0 8px", flexWrap: "wrap" } },
        check(l, "free_ratio", "Seitenverhältnis sperren", { invert: true, onChange: (free) => { if (!free) applyOriginalRatio(l); else onCh(); renderProps(); } }),
        h("button", { class: "btn small", title: l.source === "media" ? "Höhe an das Seitenverhältnis der Datei anpassen" : "Höhe an das Seitenverhältnis des Vorschau-Produktfotos anpassen",
          onclick: () => applyOriginalRatio(l) }, "Original-Seitenverhältnis")),
      h("div", { class: "muted", style: { fontSize: "12px", margin: "-4px 0 8px" } }, "Gesperrt: beim Ziehen und bei Breite/Höhe passt sich die andere Seite an (Umschalt beim Ziehen = frei)."),
      field("Einpassen", sel(l, "fit", [["cover", "Füllen (zuschneiden)"], ["contain", "Einpassen (ganz sichtbar)"], ["stretch", "Strecken"]], { onChange: onCh })),
      h("div", { class: "two" },
        field("Fokus X (0–1)", num(l, "focus_x", { step: 0.05, min: 0, max: 1, onChange: onCh })),
        field("Fokus Y (0–1)", num(l, "focus_y", { step: 0.05, min: 0, max: 1, onChange: onCh }))),
      field("Eckenradius", num(l, "radius", { onChange: onCh })),
      h("div", { class: "two" },
        field("Rahmenfarbe", color(l, "stroke", { onChange: onCh })),
        field("Rahmen px", num(l, "stroke_width", { onChange: onCh }))),
      field("Hintergrund bei „Einpassen“", color(l, "fill", { onChange: onCh })),
    ].filter(Boolean);
  }

  function tagsTab(l) {
    const rch = () => { onCh(); renderRibbon(); };
    const used = usedTags(app.data.items).map((x) => [x.key, x.t]);
    return [
      h("p", { class: "muted", style: { fontSize: "12px", marginTop: 0 } }, "Zeigt die Tags des Produkts. Farbe, Symbol und englischer Text: Einstellungen → Tags."),
      h("div", { class: "two" },
        field("Schriftart", fontSelect(l, rch)),
        field("Größe (px)", num(l, "font_size", { onChange: rch }))),
      h("div", { class: "two" },
        field("Stärke", sel(l, "font_weight", WEIGHTS, { onChange: rch })),
        field("Sprache", sel(l, "lang", [["", "Deutsch"], ["en", "Englisch"]], { onChange: onCh }))),
      field("Darstellung", sel(l, "style", [["fill", "Farbfläche (Pille)"], ["light", "Helle Fläche, Schrift in Tag-Farbe"], ["outline", "Rahmen in Tag-Farbe"], ["text", "Nur Text in Tag-Farbe"]], { onChange: () => { onCh(); renderProps(); } })),
      l.style === "light" ? field("Farbe der hellen Fläche", color(l, "pill_bg", { onChange: onCh })) : null,
      l.style === "light" ? h("p", { class: "muted", style: { fontSize: "12px", marginTop: "-4px" } }, "Gut auf farbigen Hintergründen, z. B. ein grüner Tag auf grünem Layout. Leer = Weiß.") : null,
      h("div", { class: "multicheck", style: { margin: "-2px 0 8px" } },
        check(l, "icons", "Symbol anzeigen", { onChange: onCh }),
        check(l, "uppercase", "Großbuchstaben", { onChange: onCh })),
      h("div", { class: "two" },
        field("Horizontal", sel(l, "align", [["left", "Links"], ["center", "Mitte"], ["right", "Rechts"]], { onChange: onCh })),
        field("Vertikal", sel(l, "valign", [["top", "Oben"], ["middle", "Mitte"], ["bottom", "Unten"]], { onChange: onCh }))),
      field("Abstand zwischen Tags (px, leer = automatisch)", num(l, "gap", { onChange: onCh })),
      h("div", { class: "two" },
        field("Farbe ohne eigene Tag-Farbe", color(l, "color", { onChange: onCh })),
        field("Schrift auf Farbfläche", color(l, "text_color", { onChange: onCh }))),
      field("Nur diese Tags (leer = alle)", used.length ? multiCheck(l.only, used, (v) => { if (v.length) l.only = v; else delete l.only; onCh(); }) : h("span", { class: "muted" }, "Noch keine Tags an Produkten")),

    ].filter(Boolean);
  }

  function shapeTab(l) {
    if (l.type === "line") {
      return [
        field("Farbe", color(l, "stroke", { onChange: onCh })),
        h("div", { class: "two" },
          field("Stärke px", num(l, "stroke_width", { onChange: onCh })),
          field("Strichlänge (0 = durchgezogen)", num(l, "dash", { onChange: onCh }))),
        field("Enden", sel(l, "line_cap", [["round", "Rund"], ["butt", "Gerade"], ["square", "Eckig"]], { onChange: onCh })),
      ];
    }
    return [
      field("Füllfarbe", color(l, "fill", { onChange: onCh })),
      field("Verlauf", sel(l, "gradient", [["none", "Kein"], ["vertical", "Vertikal"], ["horizontal", "Horizontal"], ["radial", "Radial"]], { onChange: onCh })),
      field("Verlauf-Endfarbe", color(l, "fill2", { onChange: onCh })),
      l.type === "rect" ? field("Eckenradius", num(l, "radius", { onChange: onCh })) : null,
      h("div", { class: "two" },
        field("Rahmenfarbe", color(l, "stroke", { onChange: onCh })),
        field("Rahmen px", num(l, "stroke_width", { onChange: onCh }))),
    ].filter(Boolean);
  }

  // ---------------------------------------------------------------- layout settings (dialog)
  function layoutSettings() {
    const shareBox = h("p", { class: "muted", style: { fontSize: "12px", marginTop: "-4px" } });
    const shareInfo = () => {
      const sh = app.layoutShare ? app.layoutShare(lay) : null;
      shareBox.textContent = !sh ? "Inaktiv – wird nicht verwendet."
        : sh.text + (sh.count > 1 ? ` (${sh.count} Layouts im Wechsel)` : " (einziges Layout)")
          + (sh.restricted ? ". Auf bestimmte Kategorien/Typen eingeschränkt – dort entsprechend häufiger, sonst nie." : ".");
    };
    const body = h("div", { class: "props" });
    const later = () => setTimeout(shareInfo, 0);
    body.addEventListener("input", later); body.addEventListener("change", later); body.addEventListener("click", later);
    const draw = () => {
      body.innerHTML = "";
      const sizeKey = `${lay.width}x${lay.height}`;
      const pr = lay.purpose === "print";
      const presets = pr ? [...PRINT_SIZES.map(([w, hh, n]) => [printSizeKey(w, hh), n]), ["custom", "Benutzerdefiniert"]] : SIZE_PRESETS;
      const st = { preset: presets.some(([k]) => k === sizeKey) ? sizeKey : "custom" };
      const cats = app.data.categories.map((c) => [c.id, c.name]);
      const ov = lay.purpose === "overlay" || pr;
      const mmSt = { w: toMm(lay.width), h: toMm(lay.height) };
      body.append(...[
        h("h4", { style: { marginTop: 0 } }, "Format"),
        field("Größe", sel(st, "preset", presets, {
          onChange: (v) => {
            if (v === "custom") return;
            const [w, hh] = v.split("x").map(Number);
            lay.width = w; lay.height = hh; markDirty(); fit(); draw();
          },
        })),
        pr ? h("div", { class: "two" },
          field("Breite (mm)", num(mmSt, "w", { step: 0.25, onChange: (v) => { lay.width = mm(+v || 1); markDirty(); fit(); draw(); } })),
          field("Höhe (mm)", num(mmSt, "h", { step: 0.25, onChange: (v) => { lay.height = mm(+v || 1); markDirty(); fit(); draw(); } }))) : null,
        pr ? h("p", { class: "muted", style: { fontSize: "12px", marginTop: "-4px" } },
          `Druck-Layouts werden mit ${PRINT_DPI} dpi angelegt (${lay.width} × ${lay.height} px). Im Druckkarten-Editor (Block „Signage-Layout“) werden sie auf die Blockbreite skaliert und mit 300, 600 oder 1200 dpi gedruckt. Schriftgröße 1 pt = ${String(Math.round(PRINT_DPI / 72 * 10) / 10).replace(".", ",")} px.`) : null,
        h("div", { class: "two" },
          field("Breite (px)", num(lay, "width", { onChange: () => { markDirty(); fit(); if (pr) draw(); } })),
          field("Höhe (px)", num(lay, "height", { onChange: () => { markDirty(); fit(); if (pr) draw(); } }))),
        btn("Ebenen an Größe anpassen …", () => scaleLayersDialog(), "small"),
        ov && !pr ? null : h("h4", null, "Hintergrund"),
        ov && !pr ? null : field("Hintergrundfarbe", color(lay, "background", { onChange: onCh })),
        ov && !pr ? null : field("Hintergrundbild", sel(lay, "background_media_id", mediaOptions(), { onChange: onCh })),
        h("h4", null, "Verwendung"),
        field("Zweck", sel(lay, "purpose", [["item", "Produkt-Layout (zufälliger Wechsel)"], ["highlight", "Aktions-Layout (für hervorgehobene Produkte)"], ["list", "Kategorie-Liste (alle Produkte einer Kategorie auf einer Folie)"], ["static", "Statisch (Plakat / eigene Folie)"], ["overlay", "Overlay (Deko über allen Layouts, solange seine Tags aktiv sind)"], ["print", "Druck-Layout (für Druckkarten, 1200 dpi, nicht auf Bildschirmen)"]], { onChange: () => { if (lay.purpose === "print") lay.dpi = PRINT_DPI; markDirty(); draw(); renderLayers(); renderPreviewBar(); scheduleRender(); } })),
        app.layoutFolders ? (() => {
          const dl = "lfolders-" + Math.random().toString(36).slice(2);
          return field("Ordner (nur zum Ordnen in der Layout-Übersicht)", h("span", null,
            h("input", { type: "text", list: dl, value: lay.folder || "", placeholder: "oberste Ebene – z. B. Events/Weihnachten", style: { width: "100%" },
              onchange: (e) => { lay.folder = app.normFolder(e.target.value); e.target.value = lay.folder; markDirty(); } }),
            h("datalist", { id: dl }, app.layoutFolders(lay.purpose || "item").map((x) => h("option", { value: x })))));
        })() : null,
        ["item", "highlight", "list"].includes(lay.purpose || "item") ? check(lay, "only_chosen", "Nur in Präsentationen, die diesen Ordner wählen (nicht in der normalen Zufallsauswahl)", { onChange: markDirty }) : null,
        pr ? null : field("Tags", tagInput(lay.tags, markDirty, app.allTags(), "z. B. Advent")),
        pr ? null : h("p", { class: "muted", style: { fontSize: "12px", marginTop: "-4px" } }, lay.purpose === "overlay"
          ? "Ein Overlay wird gezeigt, solange im Kalender einer dieser Tags aktiv ist oder ein Event es direkt unter „Overlays während des Events“ gewählt hat – über jedem Produkt-Layout, in jedem Format angepasst."
          : "Ohne Tag: normales Layout. Mit Tag: wird nur verwendet, solange im Kalender dieser Tag aktiv ist (und ersetzt dann die normalen Layouts)."),
        pr ? null : check(lay, "enabled", ov ? "Aktiv" : "Aktiv (wird in der Zufallsauswahl verwendet)", { onChange: markDirty }),
        ov ? null : field("Gewichtung (Häufigkeit)", num(lay, "weight", { min: 1, onChange: () => { markDirty(); shareInfo(); } })),
        ov ? null : shareBox,
        ["item", "highlight", "list"].includes(lay.purpose || "item") ? field("Auch gespiegelt verwenden (zufällig bei automatischer Layoutauswahl)", sel(lay, "mirror", [["", "Nein"], ["h", "Links ↔ rechts"], ["v", "Oben ↔ unten"], ["hv", "Beides"]], { onChange: () => { markDirty(); renderPreviewBar(); } })) : null,
        ["item", "highlight", "list"].includes(lay.purpose || "item") ? h("p", { class: "muted", style: { fontSize: "12px", marginTop: "-4px" } },
          "Gespiegelt wird nur die Anordnung: Positionen, Textausrichtung und Verläufe. Fotos, Logos und Schrift bleiben unverändert. Feste Layouts in Präsentationen und Events werden nie gespiegelt.") : null,
        ov ? null : field("Anzeigen", sel(lay, "open_state", [["", "Immer"], ["open", "Nur während der Öffnungszeiten"], ["closed", "Nur außerhalb der Öffnungszeiten"]], { onChange: () => markDirty() })),
        ov ? null : field("Overlays (Deko von Kalender-Tags, z. B. Schneefall)", sel(lay, "overlays", [["", lay.purpose === "list" ? "Standard (bei Listen: ohne animierte Effekte)" : "Standard (anzeigen)"], ["all", "Anzeigen – inkl. animierter Effekte"], ["static", "Nur ohne animierte Effekte (kein Schneefall o. Ä.)"], ["none", "Nie anzeigen – auch wenn ein Event eines verlangt"]], { onChange: () => { markDirty(); scheduleRender(); } })),
        ov ? null : field("Nur für Typ (leer = alle)", multiCheck(lay.applies_to.types, [["food", "Speisen"], ["drink", "Getränke"]], (v) => { lay.applies_to.types = v; markDirty(); })),
        ov ? null : field("Nur für Kategorien (leer = alle)", multiCheck(lay.applies_to.categories, cats, (v) => { lay.applies_to.categories = v; markDirty(); })),
        ov || lay.purpose === "list" || lay.purpose === "static" ? null : field("Nicht für Kategorien", multiCheck(lay.applies_to.exclude_categories || [], cats, (v) => { lay.applies_to.exclude_categories = v; markDirty(); })),
        ov || lay.purpose === "list" || lay.purpose === "static" ? null : field("Nur für Produkte mit", sel(lay.applies_to, "requires", [["", "– keine Bedingung –"], ["long_description", "Langtext"], ["origin", "Herkunft / Produzent"]], { onChange: () => markDirty() })),
        ["item", "highlight"].includes(lay.purpose || "item") ? field("Geeignet für Produktfotos im", sel(lay.applies_to, "image", [["", "Hoch- und Querformat (alle)"], ["portrait", "Hochformat"], ["landscape", "Querformat"], ["none", "keins – nur Produkte ohne Foto"]], { onChange: () => markDirty() })) : null,
      ].filter(Boolean));
    };
    draw(); shareInfo();
    modal(app.root, "Layout-Einstellungen", body, [["Fertig", (c) => c(), "primary"]]);
  }

  function scaleLayersDialog() {
    const from = { w: lay.width, h: lay.height };
    const ask = prompt("Ebenen von welcher Ausgangsgröße skalieren? (z. B. 3840x2160)", `${original.width}x${original.height}`);
    if (!ask) return;
    const [fw, fh] = ask.split("x").map(Number);
    if (!fw || !fh) return;
    const sx = from.w / fw, sy = from.h / fh;
    const sf = Math.min(sx, sy);
    for (const l of lay.layers) {
      l.x = Math.round(l.x * sx); l.y = Math.round(l.y * sy); l.w = Math.round(l.w * sx); l.h = Math.round(l.h * sy);
      if (l.font_size) l.font_size = Math.round(l.font_size * sf);
      if (l.stroke_width) l.stroke_width = Math.max(1, Math.round(l.stroke_width * sf));
      if (l.radius) l.radius = Math.round(l.radius * sf);
    }
    refresh();
  }

  // ---------------------------------------------------------------- header + preview bar
  const saveBtn = btn("Speichern", async () => {
    await onSave(lay);
    savedJson = JSON.stringify(lay);
    dirty = false;
    setDirty(saveBtn, false);
  }, "primary");
  const itemSel = h("select", { onchange: (e) => { sampleId = e.target.value; scheduleRender(); } },
    app.data.items.map((i) => h("option", { value: i.id }, i.name)));
  itemSel.value = sampleId;

  async function exportAs(fmt) {
    const c = await renderToCanvas(lay, sampleData(), app.mediaMap(), 1);
    const name = lay.name || "layout";
    if (fmt === "jpeg") c.toBlob((b) => app.download(b, `${name}.jpg`), "image/jpeg", 0.92);
    else c.toBlob((b) => app.download(b, `${name}.png`), "image/png");
  }
  const exportSel = h("select", {
    class: "btn small", title: "Layout mit dem gewählten Vorschau-Produkt als Bild exportieren",
    onchange: (e) => { const v = e.target.value; e.target.value = ""; if (v) exportAs(v); },
  }, h("option", { value: "" }, "Export ▾"), h("option", { value: "jpeg" }, "als JPEG"), h("option", { value: "png" }, "als PNG"));

  const baseSel = h("select", { title: "Overlay-Vorschau über diesem Layout", onchange: (e) => { previewBaseId = e.target.value; scheduleRender(); } });
  const baseWrap = h("span", { class: "row", style: { gap: "6px" } }, h("span", { class: "muted" }, "über Layout:"), baseSel);
  const mirrorSel = h("select", { title: "Vorschau der gespiegelten Variante (zum Bearbeiten wieder auf „normal“ stellen)",
    onchange: (e) => { mirrorView = e.target.value; selIds = []; renderLayers(); scheduleRender(); } });
  const mirrorWrap = h("span", { class: "row", style: { gap: "6px" } }, h("span", { class: "muted" }, "Ansicht:"), mirrorSel);
  function renderPreviewBar() {
    const axes = ["h", "v"].filter((a) => (lay.mirror || "").includes(a));
    if (mirrorView && !axes.includes(mirrorView)) { mirrorView = ""; scheduleRender(); }
    mirrorSel.innerHTML = "";
    mirrorSel.append(h("option", { value: "" }, "normal"), ...axes.map((a) => h("option", { value: a }, a === "h" ? "gespiegelt links ↔ rechts" : "gespiegelt oben ↔ unten")));
    mirrorSel.value = mirrorView;
    mirrorWrap.style.display = axes.length ? "" : "none";
    baseSel.innerHTML = "";
    baseSel.append(h("option", { value: "" }, "– ohne –"), ...baseChoices().map((x) => h("option", { value: x.id }, x.name)));
    baseSel.value = previewBaseId;
    baseWrap.style.display = lay.purpose === "overlay" ? "" : "none";
  }
  renderPreviewBar();
  // Live-Vorschau der Animationen (schwebendes Fenster, auf Wunsch in Schleife mit dem aktuellen Stand)
  const preview = animPreview({
    host: app.root, getLayout: shown, getData: sampleData, getMedia: () => app.mediaMap(), getSelected: selected,
    transitionMs: () => (Number(app.data.settings.transition_duration) || 1.2) * 1000,
  });
  const previewBar = h("div", { class: "row", style: { marginBottom: "8px", gap: "8px" } },
    h("span", { class: "muted" }, "Vorschau mit:"), itemSel, baseWrap, mirrorWrap,
    check({ v: sampleHighlight }, "v", "als Aktion (−20 %)", { onChange: (v) => { sampleHighlight = v; scheduleRender(); } }),
    h("span", { class: "muted" }, "Raster"),
    h("select", { onchange: (e) => { snap = Number(e.target.value); } },
      (lay.purpose === "print" ? [["1", "aus"], [String(mm(0.5)), "0,5 mm"], [String(mm(1)), "1 mm"], [String(mm(5)), "5 mm"]]
        : [["1", "aus"], ["10", "10 px"], ["20", "20 px"], ["40", "40 px"]]).map(([v, l], i) => h("option", { value: v, selected: i === 1 }, l))),
    h("span", { class: "grow" }),
    lay.purpose === "print" ? null : h("button", { class: "btn small", title: "Übergang, Einblend-Animationen und Partikel wie auf den Fernsehern abspielen – auf Wunsch in Schleife",
      style: { display: "inline-flex", alignItems: "center", gap: "4px" }, onclick: () => preview.open("slide") }, icon(I.play), "Animation abspielen"),
    exportSel);

  const nameInp = h("input", { value: lay.name || "", title: "Layout-Name (klicken zum Ändern)",
    oninput: (e) => { lay.name = e.target.value; markDirty(); } });
  const header = h("div", { class: "le-head" },
    h("div", { class: "title" }, h("span", null, "Layout:"), nameInp),
    h("button", { class: "btn", onclick: layoutSettings, style: { display: "inline-flex", alignItems: "center", gap: "6px" } },
      icon(I.cog), "Einstellungen"),
    btn("Schließen", async () => {
      if (isDirty() && !confirm("Ungespeicherte Änderungen verwerfen?")) return;
      preview.close();
      onClose();
    }),
    saveBtn);

  const root = h("div", null,
    h("style", null, EDITOR_CSS),
    header,
    h("div", { class: "le" }, layerPane, h("div", { class: "pane center" }, previewBar, ribbon, stageWrap), propPane));

  renderAll();
  loadFonts(app.fontList()).then(() => scheduleRender());
  const ro = new ResizeObserver(() => fit());
  ro.observe(stageWrap);
  savedJson = JSON.stringify(lay); // after all defaults were applied
  undoStack.push(savedJson); updateUndoBtns();
  root.addEventListener("keydown", onUndoKey);
  root.isDirty = isDirty;
  root.cleanup = () => { ro.disconnect(); if (fxRun) fxRun.stop(); };
  return root;
}
