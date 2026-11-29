// Layer based layout editor.
import { h, field, text, num, sel, check, color, multiCheck, btn, iconBtn, I, clone } from "./ui.js";
import { renderLayout, renderToCanvas, FIELDS, loadFonts } from "./render.js";

const TYPE_LABEL = { text: "Text", image: "Bild", rect: "Rechteck", ellipse: "Ellipse", line: "Linie" };
const SIZE_PRESETS = [
  ["3840x2160", "4K Querformat 3840×2160"], ["2160x3840", "4K Hochformat 2160×3840"],
  ["1920x1080", "Full HD Querformat"], ["1080x1920", "Full HD Hochformat"], ["custom", "Benutzerdefiniert"],
];
const SHOW_IF = [
  ["", "Immer"], ["highlighted", "Nur bei Aktion/Hervorhebung"], ["not_highlighted", "Nur ohne Hervorhebung"],
  ["has_image", "Nur wenn Foto vorhanden"], ["no_image", "Nur wenn kein Foto"], ["has_description", "Nur mit Beschreibung"],
  ["has_price2", "Nur mit 2. Preis"], ["has_badge", "Nur mit Badge"], ["has_allergens", "Nur mit Allergenen"],
];
const GENERIC_FONTS = ["sans-serif", "serif", "monospace", "system-ui", "cursive"];

export function layoutEditor(app, original, { onSave, onClose }) {
  const lay = clone(original);
  lay.layers = lay.layers || [];
  lay.applies_to = lay.applies_to || { types: [], categories: [] };
  let selId = null;
  let sampleId = (app.data.items.find((i) => i.image_id) || app.data.items[0] || {}).id || "";
  let sampleHighlight = false;
  let snap = 10;
  let scale = 0.2;
  let dirty = false;
  let renderToken = 0;
  let rafPending = false;

  const canvas = h("canvas");
  const overlay = h("div", { style: { position: "absolute", inset: 0 } });
  const stage = h("div", { class: "stage", tabindex: 0 }, canvas, overlay);
  const stageWrap = h("div", { class: "stagewrap" }, stage);
  const layerPane = h("div", { class: "pane" });
  const propPane = h("div", { class: "pane props" });
  const fontList = h("datalist", { id: "le-fonts" });

  // real dropdown: uploaded fonts first (shown in their own face), then generic families,
  // plus "Andere…" for any CSS font name; unknown current values are kept as an option.
  const fontSelect = (l, onCh) => {
    const own = [...new Set(app.data.fonts.map((f) => f.family))].sort((a, b) => a.localeCompare(b, "de"));
    const cur = l.font_family || "sans-serif";
    const opt = (v, label, fam) => h("option", { value: v, style: fam ? { fontFamily: `"${fam}", sans-serif`, fontSize: "16px" } : null }, label);
    const el = h("select", { style: { width: "100%" } },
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
      onCh();
    };
    return el;
  };

  const selected = () => lay.layers.find((l) => l.id === selId) || null;
  const markDirty = () => { dirty = true; saveBtn.textContent = "Speichern *"; };

  function sampleData() {
    const item = app.data.items.find((i) => i.id === sampleId);
    const d = item ? app.itemFields(item) : app.itemFields({ name: "Beispielgericht", description: "Leckere Beschreibung", price: 12.9 });
    if (sampleHighlight) { d.highlighted = true; d.highlight_label = d.highlight_label || "Aktion"; }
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
      await renderLayout(ctx, lay, sampleData(), app.mediaMap(), { placeholders: true });
      if (token !== renderToken) return;
      canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
      canvas.getContext("2d").drawImage(off, 0, 0);
    });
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
    for (const l of lay.layers) {
      if (l.visible === false || l.locked) continue;
      const r = boxRect(l);
      const box = h("div", { class: "box" + (l.id === selId ? " sel" : ""), "data-id": l.id });
      Object.assign(box.style, {
        left: r.x * scale + "px", top: r.y * scale + "px", width: r.w * scale + "px", height: r.h * scale + "px",
        transform: l.rotation ? `rotate(${l.rotation}deg)` : "",
      });
      if (l.id === selId) {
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

  let drag = null;
  overlay.addEventListener("pointerdown", (e) => {
    const box = e.target.closest(".box");
    if (!box) { select(null); return; }
    e.preventDefault();
    stage.focus();
    const id = box.dataset.id;
    if (id !== selId) select(id);
    const l = selected();
    overlay.setPointerCapture(e.pointerId);
    drag = { mode: e.target.dataset.h || "move", sx: e.clientX, sy: e.clientY, o: { x: l.x, y: l.y, w: l.w, h: l.h } };
  });
  overlay.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const l = selected();
    if (!l) return;
    const s = (v) => (snap > 1 && !e.altKey ? Math.round(v / snap) * snap : Math.round(v));
    const dx = (e.clientX - drag.sx) / scale, dy = (e.clientY - drag.sy) / scale;
    const o = drag.o;
    if (drag.mode === "move") { l.x = s(o.x + dx); l.y = s(o.y + dy); }
    else {
      const m = drag.mode;
      if (m.includes("e")) l.w = s(o.w + dx);
      if (m.includes("s")) l.h = s(o.h + dy);
      if (m.includes("w")) { l.x = s(o.x + dx); l.w = o.w + (o.x - l.x); }
      if (m.includes("n")) { l.y = s(o.y + dy); l.h = o.h + (o.y - l.y); }
      if (e.shiftKey && o.h && m.length === 2) l.h = Math.round(l.w * (o.h / o.w));
      if (l.type !== "line") { l.w = Math.max(4, l.w); l.h = Math.max(4, l.h); }
      if (l.type === "line" && Math.abs(l.h) < 20 && Math.abs(o.h) < 1 && !e.shiftKey) l.h = 0;
    }
    markDirty();
    updateBoxes();
    scheduleRender();
    for (const k of ["x", "y", "w", "h"]) {
      const inp = propPane.querySelector(`[data-k="${k}"] input`);
      if (inp) inp.value = l[k];
    }
  });
  overlay.addEventListener("pointerup", () => { drag = null; });

  stage.addEventListener("keydown", (e) => {
    const l = selected();
    if (!l || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
    const step = e.shiftKey ? 10 : 1;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      l.x += moves[e.key][0]; l.y += moves[e.key][1];
      markDirty(); updateBoxes(); scheduleRender(); renderProps();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault(); removeLayer(l.id);
    } else if (e.key === "d" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault(); duplicate(l.id);
    }
  });

  // ---------------------------------------------------------------- layers
  function select(id) { selId = id; updateBoxes(); renderLayers(); renderProps(); }

  function addLayer(type, extra = {}) {
    const base = { id: "l" + Math.random().toString(36).slice(2, 8), type, name: TYPE_LABEL[type],
      x: Math.round(lay.width * 0.1), y: Math.round(lay.height * 0.1), w: Math.round(lay.width * 0.3), h: Math.round(lay.height * 0.12) };
    const defaults = {
      text: { text: "Text", font_family: "sans-serif", font_size: Math.round(lay.height / 20), font_weight: "400", color: "#ffffff", align: "left", valign: "top", line_height: 1.2 },
      image: { source: "item", fit: "cover", w: Math.round(lay.width * 0.4), h: Math.round(lay.height * 0.5) },
      rect: { fill: "#d9a441", radius: 0 },
      ellipse: { fill: "#d9a441", w: 300, h: 300 },
      line: { stroke: "#ffffff", stroke_width: 8, h: 0 },
    }[type];
    const l = { ...base, ...defaults, ...extra };
    lay.layers.push(l);
    markDirty();
    select(l.id);
    scheduleRender();
  }

  function removeLayer(id) {
    lay.layers = lay.layers.filter((l) => l.id !== id);
    if (selId === id) selId = null;
    markDirty(); select(selId); scheduleRender();
  }

  function duplicate(id) {
    const l = lay.layers.find((x) => x.id === id);
    if (!l) return;
    const c = clone(l);
    c.id = "l" + Math.random().toString(36).slice(2, 8);
    c.name = (l.name || "") + " Kopie";
    c.x += 40; c.y += 40;
    lay.layers.splice(lay.layers.indexOf(l) + 1, 0, c);
    markDirty(); select(c.id); scheduleRender();
  }

  function move(id, dir) {
    const i = lay.layers.findIndex((l) => l.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= lay.layers.length) return;
    [lay.layers[i], lay.layers[j]] = [lay.layers[j], lay.layers[i]];
    markDirty(); renderLayers(); updateBoxes(); scheduleRender();
  }

  function renderLayers() {
    layerPane.innerHTML = "";
    layerPane.append(
      h("div", { class: "layer" + (selId === null ? " sel" : ""), onclick: () => select(null) },
        h("span", { class: "n" }, h("b", null, "⚙ Layout-Einstellungen"))),
      h("h4", { style: { margin: "10px 0 4px", fontSize: "12px", color: "var(--muted)" } }, "EBENEN (oben = vorne)"),
    );
    [...lay.layers].reverse().forEach((l) => {
      layerPane.appendChild(h("div", { class: "layer" + (l.id === selId ? " sel" : ""), onclick: () => select(l.id) },
        iconBtn(l.visible === false ? I.eyeoff : I.eye, "Sichtbar", (e) => {
          e.stopPropagation(); l.visible = l.visible === false; markDirty(); renderLayers(); updateBoxes(); scheduleRender();
        }),
        h("span", { class: "n" }, h("span", { class: "muted" }, TYPE_LABEL[l.type] + " · "), l.name || ""),
        iconBtn(I.up, "Nach vorne", (e) => { e.stopPropagation(); move(l.id, 1); }),
        iconBtn(I.down, "Nach hinten", (e) => { e.stopPropagation(); move(l.id, -1); })));
    });
    layerPane.append(
      h("h4", { style: { margin: "14px 0 6px", fontSize: "12px", color: "var(--muted)" } }, "HINZUFÜGEN"),
      h("div", { class: "row", style: { gap: "6px" } },
        btn("Text", () => addLayer("text"), "small"),
        h("select", {
          class: "btn small",
          onchange: (e) => {
            const k = e.target.value;
            if (!k) return;
            const label = (FIELDS.find(([f]) => f === k) || [k, k])[1];
            addLayer("text", { text: `{${k}}`, name: label });
            e.target.value = "";
          },
        }, h("option", { value: "" }, "+ Datenfeld…"), FIELDS.map(([k, l]) => h("option", { value: k }, l))),
        btn("Produktfoto", () => addLayer("image", { name: "Produktfoto" }), "small"),
        btn("Logo/Bild", () => addLayer("image", { source: "media", name: "Logo", fit: "contain", w: 600, h: 300 }), "small"),
        btn("Rechteck", () => addLayer("rect"), "small"),
        btn("Ellipse", () => addLayer("ellipse"), "small"),
        btn("Linie", () => addLayer("line"), "small")),
    );
  }

  // ---------------------------------------------------------------- properties
  const onCh = () => { markDirty(); updateBoxes(); scheduleRender(); };
  const kf = (label, key, input) => { const f = field(label, input); f.dataset.k = key; return f; };

  function mediaOptions(kindFilter) {
    const list = app.data.media.filter((m) => !kindFilter || kindFilter.includes(m.kind || "image"));
    return [["", "– keins –"], ...list.map((m) => [m.id, m.name])];
  }

  function renderProps() {
    propPane.innerHTML = "";
    const l = selected();
    if (!l) { renderLayoutProps(); return; }
    propPane.append(
      h("div", { class: "row" }, h("b", { class: "grow" }, TYPE_LABEL[l.type]),
        iconBtn(I.copy, "Duplizieren (Strg+D)", () => duplicate(l.id)),
        iconBtn(I.del, "Löschen (Entf)", () => removeLayer(l.id), "danger")),
      field("Name", text(l, "name", { onChange: () => renderLayers() })),
      h("div", { class: "two" },
        kf("X", "x", num(l, "x", { onChange: onCh })), kf("Y", "y", num(l, "y", { onChange: onCh })),
        kf(l.type === "line" ? "Δ X" : "Breite", "w", num(l, "w", { onChange: onCh })),
        kf(l.type === "line" ? "Δ Y" : "Höhe", "h", num(l, "h", { onChange: onCh }))),
      h("div", { class: "two" },
        field("Drehung °", num(l, "rotation", { onChange: onCh })),
        field("Deckkraft (0–1)", num(l, "opacity", { step: 0.05, min: 0, max: 1, onChange: onCh }))),
      field("Anzeigen", sel(l, "show_if", SHOW_IF, { onChange: onCh })),
      h("div", { class: "row" },
        btn("Horizontal zentrieren", () => { l.x = Math.round((lay.width - l.w) / 2); onCh(); renderProps(); }, "small"),
        btn("Vertikal zentrieren", () => { l.y = Math.round((lay.height - l.h) / 2); onCh(); renderProps(); }, "small")),
    );
    if (l.type === "text") {
      const ta = text(l, "text", { multiline: true, rows: 3, onChange: onCh });
      const ins = h("select", {
        onchange: (e) => {
          if (!e.target.value) return;
          const tag = `{${e.target.value}}`;
          const pos = ta.selectionStart ?? ta.value.length;
          ta.value = ta.value.slice(0, pos) + tag + ta.value.slice(ta.selectionEnd ?? pos);
          l.text = ta.value; e.target.value = ""; onCh();
        },
      }, h("option", { value: "" }, "+ Datenfeld einfügen…"), FIELDS.map(([k, n]) => h("option", { value: k }, `${n}  {${k}}`)));
      propPane.append(
        h("h4", null, "Text"),
        field("Inhalt (Platzhalter in {geschweiften Klammern})", ta), ins,
        h("div", { class: "two", style: { marginTop: "8px" } },
          field("Schriftart", fontSelect(l, onCh)),
          field("Größe px", num(l, "font_size", { onChange: onCh }))),
        h("div", { class: "two" },
          field("Stärke", sel(l, "font_weight", [["100", "100 Thin"], ["300", "300 Light"], ["400", "400 Normal"], ["500", "500 Medium"], ["600", "600 Semibold"], ["700", "700 Bold"], ["800", "800 Extra"], ["900", "900 Black"]], { onChange: onCh })),
          field("Stil", sel(l, "font_style", [["normal", "Normal"], ["italic", "Kursiv"]], { onChange: onCh }))),
        field("Farbe", color(l, "color", { onChange: onCh })),
        h("div", { class: "two" },
          field("Ausrichtung", sel(l, "align", [["left", "Links"], ["center", "Mitte"], ["right", "Rechts"]], { onChange: onCh })),
          field("Vertikal", sel(l, "valign", [["top", "Oben"], ["middle", "Mitte"], ["bottom", "Unten"]], { onChange: onCh }))),
        h("div", { class: "two" },
          field("Zeilenhöhe", num(l, "line_height", { step: 0.05, onChange: onCh })),
          field("Zeichenabstand", num(l, "letter_spacing", { onChange: onCh }))),
        field("Max. Zeilen (0 = ∞)", num(l, "max_lines", { min: 0, onChange: onCh })),
        h("div", { class: "multicheck" },
          check(l, "auto_shrink", "Automatisch verkleinern", { onChange: onCh }),
          check(l, "uppercase", "GROSSBUCHSTABEN", { onChange: onCh }),
          check(l, "shadow", "Schatten", { onChange: onCh })),
        field("Texthintergrund (optional)", color(l, "text_bg", { onChange: onCh })),
      );
    }
    if (l.type === "image") {
      propPane.append(
        h("h4", null, "Bild"),
        field("Quelle", sel(l, "source", [["item", "Produktfoto (aus Datenbank)"], ["media", "Feste Datei (Logo, Grafik)"]], { onChange: () => { onCh(); renderProps(); } })),
        (l.source === "media") ? field("Datei", sel(l, "media_id", mediaOptions(), { onChange: onCh })) : null,
        field("Einpassen", sel(l, "fit", [["cover", "Füllen (zuschneiden)"], ["contain", "Einpassen (ganz sichtbar)"], ["stretch", "Strecken"]], { onChange: onCh })),
        h("div", { class: "two" },
          field("Fokus X (0–1)", num(l, "focus_x", { step: 0.05, min: 0, max: 1, onChange: onCh })),
          field("Fokus Y (0–1)", num(l, "focus_y", { step: 0.05, min: 0, max: 1, onChange: onCh }))),
        field("Eckenradius", num(l, "radius", { onChange: onCh })),
        h("div", { class: "two" },
          field("Rahmenfarbe", color(l, "stroke", { onChange: onCh })),
          field("Rahmen px", num(l, "stroke_width", { onChange: onCh }))),
        field("Hintergrund bei „Einpassen“", color(l, "fill", { onChange: onCh })),
      );
    }
    if (l.type === "rect" || l.type === "ellipse") {
      propPane.append(
        h("h4", null, "Füllung"),
        field("Farbe", color(l, "fill", { onChange: onCh })),
        field("Verlauf", sel(l, "gradient", [["none", "Kein"], ["vertical", "Vertikal"], ["horizontal", "Horizontal"], ["radial", "Radial"]], { onChange: onCh })),
        field("Verlauf-Endfarbe", color(l, "fill2", { onChange: onCh })),
        l.type === "rect" ? field("Eckenradius", num(l, "radius", { onChange: onCh })) : null,
        h("div", { class: "two" },
          field("Rahmenfarbe", color(l, "stroke", { onChange: onCh })),
          field("Rahmen px", num(l, "stroke_width", { onChange: onCh }))),
      );
    }
    if (l.type === "line") {
      propPane.append(
        h("h4", null, "Linie"),
        field("Farbe", color(l, "stroke", { onChange: onCh })),
        h("div", { class: "two" },
          field("Stärke px", num(l, "stroke_width", { onChange: onCh })),
          field("Strichlänge (0 = durchgezogen)", num(l, "dash", { onChange: onCh }))),
        field("Enden", sel(l, "line_cap", [["round", "Rund"], ["butt", "Gerade"], ["square", "Eckig"]], { onChange: onCh })),
      );
    }
  }

  function renderLayoutProps() {
    const sizeKey = `${lay.width}x${lay.height}`;
    const st = { preset: SIZE_PRESETS.some(([k]) => k === sizeKey) ? sizeKey : "custom" };
    const cats = app.data.categories.map((c) => [c.id, c.name]);
    propPane.append(
      h("h4", null, "Layout"),
      field("Name", text(lay, "name", { onChange: markDirty })),
      field("Größe", sel(st, "preset", SIZE_PRESETS, {
        onChange: (v) => {
          if (v === "custom") return;
          const [w, hh] = v.split("x").map(Number);
          lay.width = w; lay.height = hh; markDirty(); fit(); renderProps();
        },
      })),
      h("div", { class: "two" },
        field("Breite", num(lay, "width", { onChange: () => { markDirty(); fit(); } })),
        field("Höhe", num(lay, "height", { onChange: () => { markDirty(); fit(); } }))),
      btn("Ebenen an Größe anpassen …", () => scaleLayersDialog(), "small"),
      field("Hintergrundfarbe", color(lay, "background", { onChange: onCh })),
      field("Hintergrundbild", sel(lay, "background_media_id", mediaOptions(), { onChange: onCh })),
      h("h4", null, "Verwendung"),
      field("Zweck", sel(lay, "purpose", [["item", "Produkt-Layout (zufälliger Wechsel)"], ["highlight", "Aktions-Layout (für hervorgehobene Produkte)"], ["static", "Statisch (Plakat / eigene Folie)"]], { onChange: markDirty })),
      check(lay, "enabled", "Aktiv (wird in der Zufallsauswahl verwendet)", { onChange: markDirty }),
      field("Gewichtung (Häufigkeit)", num(lay, "weight", { min: 1, onChange: markDirty })),
      field("Nur für Typ (leer = alle)", multiCheck(lay.applies_to.types, [["food", "Speisen"], ["drink", "Getränke"]], (v) => { lay.applies_to.types = v; markDirty(); })),
      field("Nur für Kategorien (leer = alle)", multiCheck(lay.applies_to.categories, cats, (v) => { lay.applies_to.categories = v; markDirty(); })),
      h("p", { class: "muted", style: { fontSize: "12px" } },
        "Tastatur: Pfeiltasten verschieben (Shift = 10 px), Entf löscht, Strg+D dupliziert. Alt beim Ziehen = ohne Raster. Shift beim Skalieren = Seitenverhältnis halten."),
    );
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
    onCh();
  }

  // ---------------------------------------------------------------- toolbar
  const saveBtn = btn("Speichern", async () => {
    await onSave(lay);
    dirty = false;
    saveBtn.textContent = "Speichern";
  }, "primary");
  const itemSel = h("select", { onchange: (e) => { sampleId = e.target.value; scheduleRender(); } },
    app.data.items.map((i) => h("option", { value: i.id }, i.name)));
  itemSel.value = sampleId;
  const toolbar = h("div", { class: "row", style: { marginBottom: "8px" } },
    h("span", { class: "muted" }, "Vorschau mit:"), itemSel,
    check({ v: sampleHighlight }, "v", "als Aktion", { onChange: (v) => { sampleHighlight = v; scheduleRender(); } }),
    h("span", { class: "muted" }, "Raster"),
    h("select", { onchange: (e) => { snap = Number(e.target.value); } },
      [["1", "aus"], ["10", "10 px"], ["20", "20 px"], ["40", "40 px"]].map(([v, l]) => h("option", { value: v, selected: v === "10" }, l))),
    h("span", { class: "grow" }),
    btn("PNG exportieren", async () => {
      const c = await renderToCanvas(lay, sampleData(), app.mediaMap(), 1);
      c.toBlob((b) => app.download(b, `${lay.name || "layout"}.png`), "image/png");
    }),
    btn("Schließen", async () => {
      if (dirty && !confirm("Ungespeicherte Änderungen verwerfen?")) return;
      onClose();
    }),
    saveBtn);

  // fonts
  for (const f of GENERIC_FONTS) fontList.appendChild(h("option", { value: f }));
  for (const f of app.data.fonts) fontList.appendChild(h("option", { value: f.family }));

  const root = h("div", null, fontList,
    h("div", { class: "row", style: { marginBottom: "8px" } }, h("h2", { style: { margin: 0, fontWeight: 400 } }, "Layout: ", lay.name)),
    h("div", { class: "le" }, layerPane, h("div", { class: "pane center" }, toolbar, stageWrap), propPane));

  renderLayers();
  renderProps();
  loadFonts(app.fontList()).then(() => scheduleRender());
  const ro = new ResizeObserver(() => fit());
  ro.observe(stageWrap);
  root.cleanup = () => ro.disconnect();
  return root;
}
