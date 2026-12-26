// Shared canvas renderer for layouts (editor, player, PNG export).
import { drawEffectStatic, resolveEffectLayers } from "./effects.js";
import { drawQR, qrPayload } from "./qr.js";

const imageCache = new Map();
const loadedFonts = new Set();

export function loadImage(url) {
  if (!url) return Promise.resolve(null);
  if (!imageCache.has(url)) {
    const p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imageCache.set(url, p);
    // keep memory low (iOS Safari kills tabs that decode many large images)
    while (imageCache.size > 60) imageCache.delete(imageCache.keys().next().value);
  }
  return imageCache.get(url);
}

export async function loadFonts(fonts) {
  const jobs = [];
  for (const f of fonts || []) {
    const key = `${f.family}|${f.url}|${f.weight}|${f.style}`;
    if (loadedFonts.has(key) || !window.FontFace) continue;
    loadedFonts.add(key);
    const face = new FontFace(f.family, `url(${f.url})`, {
      weight: String(f.weight || "normal"),
      style: f.style || "normal",
    });
    jobs.push(face.load().then((ff) => document.fonts.add(ff)).catch((e) => console.warn("Font", f.family, e)));
  }
  await Promise.all(jobs);
}

const WEEKDAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];

// --- live opening state ({open_status}, {open_next} …) -----------------------
// The schedule comes from the backend (playlist.opening / status.opening): merged phases with epoch ms.
let schedule = null;
let clock = () => Date.now();
/** Set the opening schedule and optionally the clock (preview at another time). */
export function setOpening(sched, nowFn) {
  schedule = sched || null;
  if (nowFn) clock = nowFn;
}
const OPEN_KEYS = ["open_status", "open_next", "open_status_line", "next_open_day", "next_open_time", "close_time"];

function localDate(ms, tz) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  } catch (e) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
}
/** true/false while a schedule is known, null otherwise. */
export function isOpenNow() {
  if (!schedule || !schedule.intervals) return null;
  const now = clock();
  return schedule.intervals.some((iv) => iv.s <= now && now < iv.e);
}
export function openingFields() {
  const out = Object.fromEntries(OPEN_KEYS.map((k) => [k, ""]));
  if (!schedule || !schedule.intervals) return out;
  const now = clock();
  const cur = schedule.intervals.find((iv) => iv.s <= now && now < iv.e);
  if (cur) {
    out.open_status = "Jetzt geöffnet";
    out.close_time = cur.close;
    out.open_next = `Geöffnet bis ${cur.close}`;
    out.open_status_line = `Jetzt geöffnet bis ${cur.close}`;
    return out;
  }
  out.open_status = "Zurzeit geschlossen";
  const nxt = schedule.intervals.find((iv) => iv.s > now);
  if (!nxt) { out.open_status_line = out.open_status; return out; }
  const today = localDate(now, schedule.tz);
  const days = Math.round((Date.parse(nxt.date) - Date.parse(today)) / 86400000);
  const wd = WEEKDAYS[new Date(Date.parse(nxt.date)).getUTCDay()];
  const [, m, d] = nxt.date.split("-");
  const day = days <= 0 ? "heute" : days === 1 ? "morgen" : days < 7 ? wd : `${d}.${m}.`;
  const phrase = days <= 0 ? "heute geöffnet ab" : days === 1 ? "morgen geöffnet ab" : days < 7 ? `am ${wd} geöffnet ab` : `am ${d}.${m}. geöffnet ab`;
  out.next_open_day = day;
  out.next_open_time = nxt.open;
  const txt = `${phrase} ${nxt.open}`;
  out.open_next = txt[0].toUpperCase() + txt.slice(1);
  out.open_status_line = `Zurzeit geschlossen · ${txt}`;
  return out;
}

export function fillTemplate(text, data) {
  if (!text) return "";
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const builtin = {
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    date: `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()}`,
    weekday: WEEKDAYS[now.getDay()],
    ...(/\{(open_|next_open|close_time)/.test(text) ? openingFields() : {}),
  };
  return String(text).replace(/\{(\w+)\}/g, (_, k) => {
    const v = data && data[k] !== undefined && data[k] !== null ? data[k] : builtin[k];
    return v === undefined || v === null ? "" : String(v);
  });
}

export function layerVisible(layer, data) {
  if (layer.visible === false) return false;
  const d = data || {};
  switch (layer.show_if || "") {
    case "highlighted": return !!d.highlighted;
    case "not_highlighted": return !d.highlighted;
    case "has_image": return !!d.image;
    case "no_image": return !d.image;
    case "has_description": return !!d.description;
    case "has_origin": return !!d.origin;
    case "has_long_description": return !!d.long_description;
    case "no_long_description": return !d.long_description;
    case "has_price2": return !!d.price2;
    case "has_badge": return !!d.badge;
    case "has_allergens": return !!d.allergens;
    case "has_tags": return Array.isArray(d.tag_list) && d.tag_list.length > 0;
    case "on_sale": return !!d.on_sale;
    case "not_on_sale": return !d.on_sale;
    default: return true;
  }
}

function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  if (!r) { ctx.rect(x, y, w, h); return; }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Accept #rgb, #rrggbb, #rrggbbaa
export function cssColor(c) {
  if (!c) return "transparent";
  const m = /^#([0-9a-f]{8})$/i.exec(c);
  if (m) {
    const n = m[1];
    const a = parseInt(n.slice(6, 8), 16) / 255;
    return `rgba(${parseInt(n.slice(0, 2), 16)},${parseInt(n.slice(2, 4), 16)},${parseInt(n.slice(4, 6), 16)},${a.toFixed(3)})`;
  }
  return c;
}

function drawImageFit(ctx, img, x, y, w, h, fit, focus) {
  if (!img || !img.width) return;
  const ir = img.width / img.height;
  const br = w / h;
  if (fit === "contain") {
    let dw = w, dh = h;
    if (ir > br) dh = w / ir; else dw = h * ir;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    return;
  }
  if (fit === "stretch") { ctx.drawImage(img, x, y, w, h); return; }
  // cover with focal point (0..1)
  const fx = focus && focus.x !== undefined ? focus.x : 0.5;
  const fy = focus && focus.y !== undefined ? focus.y : 0.5;
  let sw = img.width, sh = img.height;
  if (ir > br) sw = img.height * br; else sh = img.width / br;
  const sx = Math.max(0, Math.min(img.width - sw, img.width * fx - sw / 2));
  const sy = Math.max(0, Math.min(img.height - sh, img.height * fy - sh / 2));
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function fontString(l, size) {
  const fam = l.font_family || "sans-serif";
  const generic = ["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui"];
  const family = generic.includes(fam) ? fam : `"${fam}", sans-serif`;
  return `${l.font_style || "normal"} ${l.font_weight || "400"} ${size}px ${family}`;
}

function wrapLines(ctx, text, maxWidth) {
  const out = [];
  for (const para of String(text).split(/\n/)) {
    const words = para.split(/\s+/).filter((w) => w.length);
    if (!words.length) { out.push(""); continue; }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = line + " " + words[i];
      if (ctx.measureText(test).width <= maxWidth) line = test;
      else { out.push(line); line = words[i]; }
    }
    out.push(line);
  }
  return out;
}

function layoutText(ctx, l, text, size) {
  ctx.font = fontString(l, size);
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${(l.letter_spacing || 0) * size / (l.font_size || size)}px`;
  let lines = wrapLines(ctx, text, l.w);
  const maxLines = parseInt(l.max_lines || 0, 10);
  let truncated = false;
  if (maxLines > 0 && lines.length > maxLines) { lines = lines.slice(0, maxLines); truncated = true; }
  const lh = size * (l.line_height || 1.2);
  const widest = Math.max(0, ...lines.map((s) => ctx.measureText(s).width));
  return { lines, lh, height: lines.length * lh, widest, truncated };
}

// Oberkante des zuletzt gezeichneten Texts / der Tags (für „folgt auf Ebene“ in vertikal gespiegelten Layouts)
let contentTop = 0;
function drawText(ctx, l, data) {
  let text = fillTemplate(l.text, data);
  if (l.uppercase) text = text.toUpperCase();
  if (!text.trim()) { contentTop = l.y + l.h; return l.y; }
  let size = l.font_size || 60;
  let res = layoutText(ctx, l, text, size);
  if (l.auto_shrink) {
    let guard = 0;
    while ((res.height > l.h || res.widest > l.w * 1.001 || res.truncated) && size > 8 && guard++ < 60) {
      size *= 0.94;
      res = layoutText(ctx, l, text, size);
    }
  }
  if (res.truncated && res.lines.length) {
    let last = res.lines[res.lines.length - 1];
    while (last.length > 1 && ctx.measureText(last + "…").width > l.w) last = last.slice(0, -1);
    res.lines[res.lines.length - 1] = last.replace(/[\s,.;:-]+$/, "") + "…";
  }
  ctx.fillStyle = cssColor(l.color || "#ffffff");
  ctx.textBaseline = "alphabetic";
  const align = l.align || "left";
  ctx.textAlign = align === "center" ? "center" : align === "right" ? "right" : "left";
  const ax = align === "center" ? l.x + l.w / 2 : align === "right" ? l.x + l.w : l.x;
  let y0 = l.y;
  if (l.valign === "middle") y0 = l.y + (l.h - res.height) / 2;
  else if (l.valign === "bottom") y0 = l.y + l.h - res.height;
  contentTop = y0;
  if (l.shadow) {
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = size * 0.25;
    ctx.shadowOffsetY = size * 0.05;
  }
  if (l.text_bg) {
    ctx.save();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = cssColor(l.text_bg);
    const pad = size * 0.25;
    let bx = ax;
    if (align === "center") bx = ax - res.widest / 2; else if (align === "right") bx = ax - res.widest;
    roundRectPath(ctx, bx - pad, y0 - pad * 0.5, res.widest + pad * 2, res.height + pad, pad);
    ctx.fill();
    ctx.restore();
  }
  // ascent offset ~0.8em inside each line box
  res.lines.forEach((line, i) => {
    const baseline = y0 + i * res.lh + (res.lh - size) / 2 + size * 0.82;
    ctx.fillText(line, ax, baseline);
    if ((l.underline || l.strike) && line) {
      const w = ctx.measureText(line).width;
      const lx = align === "center" ? ax - w / 2 : align === "right" ? ax - w : ax;
      const t = Math.max(1, size * 0.06);
      if (l.underline) ctx.fillRect(lx, baseline + size * 0.1, w, t);
      if (l.strike) ctx.fillRect(lx, baseline - size * 0.3, w, t);
    }
  });
  return y0 + res.height;
}

/**
 * Tags of the product ({tag_list}: colour, symbol and English text from Einstellungen → Tags) as pills,
 * outlined labels or coloured text; wraps into several rows within the layer's width.
 */
function drawTags(ctx, l, data, opts = {}) {
  let list = Array.isArray(data && data.tag_list) ? data.tag_list : [];
  const only = (l.only || []).map((t) => String(t).toLowerCase());
  if (only.length) list = list.filter((t) => only.includes(t.key));
  const ph = !list.length && opts.placeholders;
  if (ph) list = [{ key: "", t: "Tags", en: "Tags", color: "", path: "" }];
  if (!list.length) { contentTop = l.y + l.h; return l.y; }
  const size = Number(l.font_size) || 40, style = l.style || "fill", icons = l.icons !== false;
  ctx.font = fontString(l, size);
  const padX = style === "text" ? 0 : size * 0.5, padY = style === "text" ? 0 : size * 0.28;
  const ic = size * 1.05, icGap = size * 0.3, gap = l.gap !== undefined && l.gap !== "" && l.gap !== null ? Number(l.gap) : size * 0.4;
  const lh = size * 1.25 + padY * 2;
  const items = list.map((t) => {
    let label = l.lang === "en" ? t.en || t.t : t.t;
    if (l.uppercase) label = label.toUpperCase();
    const hasIc = icons && !!t.path;
    return { t, label, hasIc, w: padX * 2 + ctx.measureText(label).width + (hasIc ? ic + icGap : 0) };
  });
  const rows = [];
  let row = [], rw = 0;
  for (const it of items) {
    if (row.length && rw + gap + it.w > l.w) { rows.push({ row, rw }); row = []; rw = 0; }
    rw += (row.length ? gap : 0) + it.w;
    row.push(it);
  }
  rows.push({ row, rw });
  const total = rows.length * lh + (rows.length - 1) * gap;
  let y = l.valign === "middle" ? l.y + (l.h - total) / 2 : l.valign === "bottom" ? l.y + l.h - total : l.y;
  contentTop = y;
  if (ph) ctx.globalAlpha *= 0.5;
  for (const r of rows) {
    let x = l.align === "center" ? l.x + (l.w - r.rw) / 2 : l.align === "right" ? l.x + l.w - r.rw : l.x;
    for (const it of r.row) {
      const col = cssColor(it.t.color || l.color || "#ffffff");
      let fg = col;
      if (style === "fill") {
        roundRectPath(ctx, x, y, it.w, lh, lh / 2);
        ctx.fillStyle = col; ctx.fill();
        fg = cssColor(l.text_color || "#ffffff");
      } else if (style === "light") {
        // helle Fläche, Schrift und Symbol in der Tag-Farbe – lesbar auf farbigem Hintergrund (z. B. grüner Tag auf Grün)
        roundRectPath(ctx, x, y, it.w, lh, lh / 2);
        ctx.fillStyle = cssColor(l.pill_bg || "#ffffff"); ctx.fill();
      } else if (style === "outline") {
        const bw = Math.max(1, size * 0.08);
        roundRectPath(ctx, x + bw / 2, y + bw / 2, it.w - bw, lh - bw, (lh - bw) / 2);
        ctx.strokeStyle = col; ctx.lineWidth = bw; ctx.stroke();
      }
      ctx.fillStyle = fg;
      let tx = x + padX;
      if (it.hasIc) {
        ctx.save();
        ctx.translate(tx, y + (lh - ic) / 2);
        ctx.scale(ic / 24, ic / 24);
        try { ctx.fill(new Path2D(it.t.path)); } catch (e) { /* ungültige Zeichnung */ }
        ctx.restore();
        tx += ic + icGap;
      }
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(it.label, tx, y + lh / 2 + size * 0.04);
      x += it.w + gap;
    }
    y += lh + gap;
  }
  return y - gap;
}

/**
 * Product list (layout purpose "list"): one row is designed once (columns = text layers with x/y relative to
 * the row) and repeated for every product in data.items; as many rows as fit into the layer's height.
 */
function drawList(ctx, l, data, opts = {}) {
  const rh = Math.max(10, Number(l.row_height) || 120);
  const fit = Math.max(1, Math.floor((l.h + 0.5) / rh));
  let items = (data && data.items) || [];
  if (!items.length && opts.placeholders) {
    items = Array.from({ length: Math.min(fit, 4) }, (_, i) => ({ name: `Produkt ${i + 1}`, description: "Beschreibung", price: "4,50 €", price_label: "0,2 l", price2: "8,00 €", price2_label: "0,5 l" }));
  }
  const rows = items.slice(0, fit);
  const sw = Number(l.separator_width) || 0;
  rows.forEach((it, i) => {
    const oy = l.y + i * rh;
    if (l.zebra && i % 2 === 1) { ctx.fillStyle = cssColor(l.zebra); ctx.fillRect(l.x, oy, l.w, rh); }
    const rowData = { ...data, ...it };
    for (const col of l.columns || []) {
      if (!layerVisible(col, rowData)) continue;
      ctx.save();
      const cl = { ...col, x: l.x + (Number(col.x) || 0), y: oy + (Number(col.y) || 0) };
      if (col.kind === "tags") drawTags(ctx, cl, rowData, opts); else drawText(ctx, cl, rowData);
      ctx.restore();
    }
    if (sw > 0 && l.separator_color && (i < rows.length - 1 || l.separator_last)) {
      ctx.save();
      ctx.strokeStyle = cssColor(l.separator_color);
      ctx.lineWidth = sw;
      if (l.separator_style === "dotted") { ctx.setLineDash([0.01, sw * 3]); ctx.lineCap = "round"; }
      else if (l.separator_style === "dashed") ctx.setLineDash([sw * 6, sw * 4]);
      ctx.beginPath();
      ctx.moveTo(l.x, oy + rh - sw / 2);
      ctx.lineTo(l.x + l.w, oy + rh - sw / 2);
      ctx.stroke();
      ctx.restore();
    }
  });
}

function gradientFill(ctx, l) {
  if (!l.gradient || l.gradient === "none" || !l.fill2) return cssColor(l.fill);
  let g;
  if (l.gradient === "horizontal") g = ctx.createLinearGradient(l.x, 0, l.x + l.w, 0);
  else if (l.gradient === "radial") {
    const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
    g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(l.w, l.h) / 2);
  } else g = ctx.createLinearGradient(0, l.y, 0, l.y + l.h);
  g.addColorStop(0, cssColor(l.fill));
  g.addColorStop(1, cssColor(l.fill2));
  return g;
}

/**
 * Mirrored copy of a layout (axis "h" = left/right, "v" = top/bottom). Only the arrangement is mirrored:
 * positions, text alignment, gradients and rotation change, photos / logos / text themselves stay unflipped.
 */
const FLIP_ALIGN = { h: { left: "right", right: "left" }, v: { top: "bottom", bottom: "top" } };
function mirrorLayer(l, axis, W, H) {
  const m = { ...l };
  const hz = axis === "h";
  if (l.type === "line") {
    // Linie von (x,y) nach (x+w,y+h): Startpunkt spiegeln, Richtung umkehren
    if (hz) { m.x = W - l.x; m.w = -l.w; } else { m.y = H - l.y; m.h = -l.h; }
  } else if (hz) m.x = W - l.x - l.w;
  else m.y = H - l.y - l.h;
  if (l.rotation) m.rotation = -l.rotation;
  const key = hz ? "align" : "valign";
  if (l[key] && FLIP_ALIGN[axis][l[key]]) m[key] = FLIP_ALIGN[axis][l[key]];
  if (l.fill2 && l.gradient === (hz ? "horizontal" : "vertical")) { m.fill = l.fill2; m.fill2 = l.fill; }
  if (l.type === "list" && hz && Array.isArray(l.columns)) {
    // Spalten innerhalb der Zeile spiegeln; die Zeilen selbst bleiben in Lesereihenfolge
    m.columns = l.columns.map((c) => mirrorLayer({ ...c, x: Number(c.x) || 0 }, "h", l.w, 0));
  }
  return m;
}
export function mirrorLayout(layout, axis) {
  if (!layout || (axis !== "h" && axis !== "v")) return layout;
  const W = layout.width, H = layout.height;
  return { ...layout, mirrored: axis, layers: (layout.layers || []).map((l) => mirrorLayer(l, axis, W, H)) };
}
/** Achsen, in denen ein Layout gespiegelt verwendet werden darf: layout.mirror = "" | "h" | "v" | "hv". */
export function mirrorAxes(layout) {
  const m = (layout && layout.mirror) || "";
  return ["h", "v"].filter((a) => m.includes(a));
}
/** Zufällige Variante: normal oder eine der erlaubten Spiegelungen. */
export function randomMirror(layout) {
  const axes = mirrorAxes(layout);
  if (!axes.length) return layout;
  const pick = ["", ...axes][Math.floor(Math.random() * (axes.length + 1))];
  return pick ? mirrorLayout(layout, pick) : layout;
}

/**
 * Preload all images used by a slide.
 * ctx: {media: {media_id: url}}
 */
export async function preloadSlide(layout, data, media) {
  const urls = [];
  if (layout.background_media_id && media[layout.background_media_id]) urls.push(media[layout.background_media_id]);
  for (const l of layout.layers || []) {
    if (l.type === "video" && media[l.media_id] && layerVisible(l, data)) urls.push(media[l.media_id]);
    if (l.type === "qr" && l.qr_mode === "image" && media[l.media_id] && layerVisible(l, data)) urls.push(media[l.media_id]);
    if (l.type !== "image" || !layerVisible(l, data)) continue;
    if (l.source === "media" && media[l.media_id]) urls.push(media[l.media_id]);
    else if ((l.source || "item") === "item" && data && data.image) urls.push(data.image);
  }
  return Promise.all(urls.map(loadImage));
}

/**
 * Render a layout onto a 2D context. The context should already be scaled so that
 * 1 unit == 1 layout pixel.
 */
/**
 * Fit an overlay layout (theme decoration) onto a layout of size W×H: positions and sizes scale
 * per axis, font sizes / strokes / radii / effect sizes uniformly, so one overlay serves every format.
 */
export function fitOverlay(ov, W, H) {
  const sx = W / (ov.width || W), sy = H / (ov.height || H), sf = Math.min(sx, sy);
  const layers = (ov.layers || []).map((l) => {
    const c = { ...l, id: `ov_${ov.id || "x"}_${l.id}`, target: l.target ? `ov_${ov.id || "x"}_${l.target}` : l.target,
      x: l.x * sx, y: l.y * sy, w: l.w * sx, h: l.h * sy };
    for (const k of ["font_size", "stroke_width", "radius", "letter_spacing", "dash"]) if (l[k]) c[k] = l[k] * sf;
    if (l.type === "effect" && l.size) c.size = l.size * sf;
    return c;
  });
  return { ...ov, width: W, height: H, layers };
}

/**
 * Overlays a layout accepts: layout.overlays = "all", "static" (without animated effects such as
 * snowfall) or "none" (no overlays at all, even if a calendar event asks for them).
 * Empty = default: list layouts "static", all others "all".
 */
/** Layout condition "only while open / closed" (layout.open_state: "" | "open" | "closed"). */
export function layoutAllowedNow(layout) {
  const want = layout && layout.open_state;
  if (!want) return true;
  const open = isOpenNow();
  if (open === null) return true;
  return want === "open" ? open : !open;
}

export function overlayMode(layout) {
  return (layout && layout.overlays) || (layout && layout.purpose === "list" ? "static" : "all");
}
export function overlaysFor(layout, overlays) {
  const mode = overlayMode(layout);
  const list = (overlays || []).filter(Boolean);
  if (mode === "none") return [];
  if (mode === "static") return list.map((ov) => ({ ...ov, layers: (ov.layers || []).filter((l) => l.type !== "effect") }));
  return list;
}

/** All layers of a layout plus the fitted layers of the given overlays (overlays on top). */
export function combinedLayers(layout, overlays = []) {
  const extra = (overlays || []).filter(Boolean).flatMap((ov) => fitOverlay(ov, layout.width, layout.height).layers);
  return [...(layout.layers || []), ...extra];
}

/**
 * opts.layerCtx(l): eigene Zeichenfläche für eine Ebene (Player: einzeln eingeblendete Ebenen) –
 * liefert einen Kontext (in Layout-Koordinaten eingerichtet) oder nichts (= auf die Folie zeichnen).
 */
export async function renderLayout(ctx0, layout, data, media = {}, opts = {}) {
  const overlays = (opts.overlays || []).filter(Boolean);
  await preloadSlide(layout, data, media);
  for (const ov of overlays) await preloadSlide(ov, data, media);
  const W = layout.width, H = layout.height;
  ctx0.save();
  if (!opts.noClear) ctx0.clearRect(0, 0, W, H);
  if (layout.purpose !== "overlay") { // overlays have no background of their own
    ctx0.fillStyle = cssColor(layout.background || "#000");
    ctx0.fillRect(0, 0, W, H);
    if (layout.background_media_id && media[layout.background_media_id]) {
      const bg = await loadImage(media[layout.background_media_id]);
      drawImageFit(ctx0, bg, 0, 0, W, H, "cover");
    }
  }
  const ordered = resolveEffectLayers(combinedLayers(layout, overlays)).sort((a, b) => (a.type === "effect") - (b.type === "effect"));
  // „folgt auf Ebene“: rückt um den Platz nach oben, den die Ebene darüber nicht braucht (kürzerer Text,
  // keine Tags, kein Foto, ausgeblendet) – so bleiben Abstände in Textstapeln gleich
  // Vertikal gespiegelt liegt die folgende Ebene oberhalb: sie rückt dann nach unten (gemessen an der Oberkante).
  const up = layout.mirrored === "v";
  const ends = {};
  const empty = (l) => (up ? l.y + l.h : l.y);
  const used = (l, top, bottom) => (up ? Math.min(l.y + l.h, top) : Math.max(l.y, bottom));
  for (const l0 of ordered) {
    const ref = l0.follow && ends[l0.follow];
    const dy = ref ? ref.end - ref.box : 0;
    const l = dy ? { ...l0, y: l0.y + dy } : l0;
    // box: ursprüngliche Lage -> Verschiebungen addieren sich in Ketten
    const end = up ? { end: l.y, box: l0.y } : { end: l.y + l.h, box: l0.y + l0.h };
    ends[l0.id] = end;
    if (!opts.showHidden && !layerVisible(l, data)) { end.end = empty(l); continue; }
    const ctx = (opts.layerCtx && opts.layerCtx(l)) || ctx0;
    ctx.save();
    ctx.globalAlpha = l.opacity === undefined || l.opacity === null ? 1 : Number(l.opacity);
    if (l.rotation) {
      const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
      ctx.translate(cx, cy);
      ctx.rotate((l.rotation * Math.PI) / 180);
      ctx.translate(-cx, -cy);
    }
    try {
      switch (l.type) {
        case "effect":
          // animated in the player / editor overlay; still frame elsewhere
          if (opts.effects !== false) drawEffectStatic(ctx, l);
          break;
        case "rect":
          roundRectPath(ctx, l.x, l.y, l.w, l.h, l.radius);
          if (l.fill) { ctx.fillStyle = gradientFill(ctx, l); ctx.fill(); }
          if (l.stroke && l.stroke_width) {
            ctx.strokeStyle = cssColor(l.stroke); ctx.lineWidth = l.stroke_width; ctx.stroke();
          }
          break;
        case "ellipse":
          ctx.beginPath();
          ctx.ellipse(l.x + l.w / 2, l.y + l.h / 2, Math.abs(l.w / 2), Math.abs(l.h / 2), 0, 0, Math.PI * 2);
          if (l.fill) { ctx.fillStyle = gradientFill(ctx, l); ctx.fill(); }
          if (l.stroke && l.stroke_width) {
            ctx.strokeStyle = cssColor(l.stroke); ctx.lineWidth = l.stroke_width; ctx.stroke();
          }
          break;
        case "line":
          ctx.beginPath();
          ctx.moveTo(l.x, l.y);
          ctx.lineTo(l.x + l.w, l.y + l.h);
          ctx.strokeStyle = cssColor(l.stroke || "#fff");
          ctx.lineWidth = l.stroke_width || 4;
          ctx.lineCap = l.line_cap || "round";
          if (l.dash) ctx.setLineDash([l.dash, l.dash]);
          ctx.stroke();
          break;
        case "image": {
          const url = l.source === "media" ? media[l.media_id] : data && data.image;
          const img = await loadImage(url);
          if (!img) {
            end.end = empty(l);
            if (opts.placeholders) {
              ctx.fillStyle = "rgba(128,128,128,0.35)";
              ctx.fillRect(l.x, l.y, l.w, l.h);
              ctx.fillStyle = "rgba(255,255,255,0.7)";
              ctx.font = `${Math.min(l.w, l.h) / 6}px sans-serif`;
              ctx.textAlign = "center"; ctx.textBaseline = "middle";
              ctx.fillText("Foto", l.x + l.w / 2, l.y + l.h / 2);
            }
            break;
          }
          ctx.save();
          roundRectPath(ctx, l.x, l.y, l.w, l.h, l.radius);
          ctx.clip();
          if (l.fit === "contain" && l.fill) { ctx.fillStyle = cssColor(l.fill); ctx.fillRect(l.x, l.y, l.w, l.h); }
          drawImageFit(ctx, img, l.x, l.y, l.w, l.h, l.fit || "cover", { x: l.focus_x, y: l.focus_y });
          ctx.restore();
          if (l.stroke && l.stroke_width) {
            roundRectPath(ctx, l.x, l.y, l.w, l.h, l.radius);
            ctx.strokeStyle = cssColor(l.stroke); ctx.lineWidth = l.stroke_width; ctx.stroke();
          }
          break;
        }
        case "qr":
          if (!(await drawQRLayer(ctx, l, media, opts))) end.end = empty(l);
          break;
        case "video": {
          // Player: Loch in die Folie, das <video> liegt darunter (Ebenen darüber bleiben sichtbar).
          // Sonst (Editor, Vorschau, Druck): Standbild des Videos.
          ctx.save();
          roundRectPath(ctx, l.x, l.y, l.w, l.h, l.radius);
          ctx.clip();
          if (opts.videoHoles) { ctx.clearRect(l.x - 1, l.y - 1, l.w + 2, l.h + 2); ctx.restore(); break; }
          if (l.fill) { ctx.fillStyle = cssColor(l.fill); ctx.fillRect(l.x, l.y, l.w, l.h); }
          const img = await loadImage(media[l.media_id]);
          if (img) drawImageFit(ctx, img, l.x, l.y, l.w, l.h, l.fit || "cover");
          else if (opts.placeholders) {
            ctx.fillStyle = "rgba(128,128,128,0.35)";
            ctx.fillRect(l.x, l.y, l.w, l.h);
          }
          if (opts.placeholders) {
            // Play-Symbol als Hinweis im Editor
            const r = Math.min(l.w, l.h) / 8, cx = l.x + l.w / 2, cy = l.y + l.h / 2;
            ctx.fillStyle = "rgba(0,0,0,0.45)";
            ctx.beginPath(); ctx.arc(cx, cy, r * 1.4, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "rgba(255,255,255,0.9)";
            ctx.beginPath(); ctx.moveTo(cx - r * 0.5, cy - r * 0.8); ctx.lineTo(cx + r * 0.9, cy); ctx.lineTo(cx - r * 0.5, cy + r * 0.8); ctx.fill();
          }
          ctx.restore();
          break;
        }
        case "text":
          { const b = drawText(ctx, l, data); end.end = used(l, contentTop, b); }
          break;
        case "list":
          drawList(ctx, l, data, opts);
          break;
        case "tags":
          { const b = drawTags(ctx, l, data, opts); end.end = used(l, contentTop, b); }
          break;
      }
    } catch (e) {
      console.warn("layer", l, e);
    }
    ctx.restore();
  }
  ctx0.restore();
}

/** QR layer / element: generated code (link, text, WLAN) or an own image of a code. */
export async function drawQRLayer(ctx, l, media, opts = {}) {
  const placeholder = (msg) => {
    if (!opts.placeholders) return false;
    ctx.fillStyle = "rgba(128,128,128,0.35)";
    ctx.fillRect(l.x, l.y, l.w, l.h);
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.font = `${Math.max(8, Math.min(l.w, l.h) / 8)}px sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(msg, l.x + l.w / 2, l.y + l.h / 2);
    return false;
  };
  if (l.qr_mode === "image") {
    const img = await loadImage(media && media[l.media_id]);
    if (!img) return placeholder("QR-Bild");
    drawImageFit(ctx, img, l.x, l.y, l.w, l.h, "contain");
    return true;
  }
  const ok = drawQR(ctx, qrPayload(l), l.x, l.y, l.w, l.h, {
    color: cssColor(l.color || "#000000"),
    background: l.fill === "" || l.fill === null ? "" : cssColor(l.fill || "#ffffff"),
    margin: l.qr_margin === undefined || l.qr_margin === null || l.qr_margin === "" ? 2 : Number(l.qr_margin),
    ecl: l.qr_ecl || "M",
  });
  return ok || placeholder("QR-Code");
}

/** Render to a new canvas of given pixel scale and return it. */
export async function renderToCanvas(layout, data, media, scale = 1, opts = {}) {
  const c = document.createElement("canvas");
  c.width = Math.round(layout.width * scale);
  c.height = Math.round(layout.height * scale);
  const ctx = c.getContext("2d");
  ctx.scale(scale, scale);
  await renderLayout(ctx, layout, data, media, opts);
  return c;
}

/** Draw a poster image (media slide) to a canvas. */
export async function renderMedia(ctx, W, H, url, fit = "contain", background = "#000") {
  const img = await loadImage(url);
  ctx.fillStyle = cssColor(background);
  ctx.fillRect(0, 0, W, H);
  if (!img) return;
  if (fit === "contain" && background === "blur") {
    ctx.save();
    ctx.filter = "blur(60px) brightness(0.6)";
    drawImageFit(ctx, img, -100, -100, W + 200, H + 200, "cover");
    ctx.restore();
  }
  drawImageFit(ctx, img, 0, 0, W, H, fit);
}

// second language (English) with German fallback – same rules as engine.english_item_fields / category_fields
const en = (o, k) => String((o && (o[k + "_en"] || o[k])) || "");
export function englishItemFields(item) {
  const out = {};
  for (const k of ["name", "description", "origin", "long_description", "price_label", "price2_label"]) out[k + "_en"] = en(item, k);
  return out;
}
export function categoryFields(cat) {
  return { category_en: en(cat, "name"), category_subtitle: String((cat && cat.subtitle) || ""),
    category_subtitle_en: en(cat, "subtitle"), category_description_en: en(cat, "description") };
}

export const FIELDS = [
  ["name", "Name"], ["description", "Beschreibung"], ["origin", "Herkunft / Produzent"], ["long_description", "Langtext"], ["price", "Preis"], ["price_label", "Preis-Einheit"],
  ["price2", "Preis 2"], ["price2_label", "Preis-2-Einheit"], ["price_from", "„ab“ (bei Preis ab)"], ["price_from_en", "„from“ (bei Preis ab, EN)"], ["category", "Kategorie"], ["type", "Typ"],
  ["allergens", "Allergene"], ["tags", "Tags"], ["badge", "Badge"], ["highlight_label", "Aktions-Text"],
  ["restaurant", "Restaurantname"], ["time", "Uhrzeit"], ["date", "Datum"], ["weekday", "Wochentag"],
  ["special_days", "Sondertage (Liste)"], ["special_days_with_notes", "Sondertage mit Grund (Liste)"],
  ["opening_hours", "Öffnungszeiten"], ["opening_hours_compact", "Öffnungszeiten (kompakt)"],
  ["price_regular", "Normalpreis (bei Aktion)"], ["price2_regular", "Normalpreis 2 (bei Aktion)"],
  ["category_description", "Kategorie-Beschreibung"], ["page", "Seite x / y (Listen)"],
  ["category_subtitle", "Kategorie-Untertitel"],
  ["name_en", "Name (EN)"], ["description_en", "Beschreibung (EN)"], ["origin_en", "Herkunft (EN)"], ["long_description_en", "Langtext (EN)"],
  ["price_label_en", "Preis-Einheit (EN)"], ["price2_label_en", "Preis-2-Einheit (EN)"], ["category_en", "Kategorie (EN)"],
  ["category_subtitle_en", "Kategorie-Untertitel (EN)"], ["category_description_en", "Kategorie-Beschreibung (EN)"],
  ["open_status", "Geöffnet/geschlossen (jetzt)"], ["open_next", "Nächste Öffnung bzw. „Geöffnet bis …“"],
  ["open_status_line", "Status + nächste Öffnung in einer Zeile"], ["next_open_day", "Nächster Öffnungstag (heute/morgen/…)"],
  ["next_open_time", "Nächste Öffnung (Uhrzeit)"], ["close_time", "Schließt um (wenn geöffnet)"],
];

// --- minimal ZIP writer (store only) for bulk PNG export -------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export function makeZip(files) {
  // files: [{name, data: Uint8Array}]
  const enc = new TextEncoder();
  const chunks = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint16(8, 0, true); h.setUint32(14, crc, true);
    h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true);
    h.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(h.buffer), name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true);
    c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true);
    c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const csize = central.reduce((s, a) => s + a.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, csize, true); e.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, new Uint8Array(e.buffer)], { type: "application/zip" });
}
