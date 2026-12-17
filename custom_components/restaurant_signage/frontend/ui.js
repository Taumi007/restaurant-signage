// Tiny DOM helpers for the admin panel (no framework, no build step).

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === "html") el.innerHTML = v;
      else if (k in el && typeof v !== "string") el[k] = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function field(label, input, hint) {
  return h("label", { class: "field" }, h("span", { class: "lbl" }, label), input, hint ? h("small", null, hint) : null);
}

export function text(obj, key, opts = {}) {
  const el = h(opts.multiline ? "textarea" : "input", {
    type: opts.type || "text",
    value: obj[key] ?? "",
    placeholder: opts.placeholder || "",
    rows: opts.rows || 3,
    list: opts.list,
    oninput: (e) => { obj[key] = e.target.value; opts.onChange && opts.onChange(obj[key]); },
  });
  if (opts.multiline) el.value = obj[key] ?? "";
  return el;
}

export function num(obj, key, opts = {}) {
  return h("input", {
    type: "number",
    value: obj[key] ?? "",
    step: opts.step ?? "any",
    min: opts.min,
    max: opts.max,
    placeholder: opts.placeholder || "",
    style: opts.width ? { width: opts.width } : null,
    oninput: (e) => {
      const v = e.target.value;
      obj[key] = v === "" ? (opts.empty !== undefined ? opts.empty : null) : Number(v);
      opts.onChange && opts.onChange(obj[key]);
    },
  });
}

// font weights with number and name (CSS weight → label)
export const FONT_WEIGHTS = [["100", "100 · Dünn (Thin)"], ["200", "200 · Extraleicht (ExtraLight)"], ["300", "300 · Leicht (Light)"],
  ["400", "400 · Normal (Regular)"], ["500", "500 · Mittel (Medium)"], ["600", "600 · Halbfett (SemiBold)"], ["700", "700 · Fett (Bold)"],
  ["800", "800 · Extrafett (ExtraBold)"], ["900", "900 · Schwarz (Black)"]];
export function weightLabel(w) {
  const v = String(w || "400").toLowerCase();
  const n = v === "normal" ? "400" : v === "bold" ? "700" : v;
  return (FONT_WEIGHTS.find(([k]) => k === n) || [n, n])[1];
}

// Medien-Format: Vektor (SVG, bleibt scharf und im Druck Vektor) oder Pixel (JPG/PNG/WebP)
export const isVector = (m) => !!m && /\.svg$/i.test(m.optimized || m.original || m.filename || "");
export const FMT_FILTERS = [["vector", "Vektor (SVG)"], ["pixel", "Pixel"], ["", "Alle"]];
export const fmtOk = (m, f) => !f || (f === "vector") === isVector(m);

export function sel(obj, key, options, opts = {}) {
  const el = h("select", {
    onchange: (e) => { obj[key] = e.target.value; opts.onChange && opts.onChange(obj[key]); },
  }, options.map(([v, l]) => h("option", { value: v }, l)));
  el.value = obj[key] ?? (options[0] ? options[0][0] : "");
  return el;
}

export function check(obj, key, label, opts = {}) {
  const input = h("input", {
    type: "checkbox",
    checked: !!(opts.invert ? !obj[key] : obj[key]),
    onchange: (e) => {
      obj[key] = opts.invert ? !e.target.checked : e.target.checked;
      opts.onChange && opts.onChange(obj[key]);
    },
  });
  return h("label", { class: "check" }, input, label ? h("span", null, label) : null);
}

// ---------------------------------------------------------------- colour palette (global favourites)
let PALETTE = [];
export function setPalette(list) { PALETTE = Array.isArray(list) ? list.filter((p) => p && p.color) : []; }

/**
 * Small popover with the palette swatches, "Weitere Farben…" (native picker) and optionally "Keine".
 * anchor: element to position against; onPick(value, final) – value "" = no colour.
 */
export function colorPopover(anchor, { value = "", allowClear = false, onPick }) {
  const root = anchor.getRootNode();
  const host = root.host ? root : document.body;
  const r = anchor.getBoundingClientRect();
  const close = () => back.remove();
  const native = h("input", { type: "color", value: /^#[0-9a-f]{6}/i.test(value) ? value.slice(0, 7) : "#ffffff",
    style: { position: "absolute", opacity: 0, width: "1px", height: "1px", pointerEvents: "none" },
    oninput: (e) => onPick(e.target.value, false), onchange: (e) => { onPick(e.target.value, true); close(); } });
  const sw = (c, title) => h("button", { class: "sw" + (value && c.toLowerCase() === value.toLowerCase() ? " on" : ""), title,
    style: { background: c }, onclick: () => { onPick(c, true); close(); } });
  const panel = h("div", { class: "cpop", style: { left: Math.min(r.left, window.innerWidth - 236) + "px", top: (r.bottom + 4) + "px" } },
    PALETTE.length
      ? h("div", null, h("div", { class: "cpop-l" }, "Favoriten"), h("div", { class: "cpop-g" }, PALETTE.map((p) => sw(p.color, p.name || p.color))))
      : h("div", { class: "cpop-l" }, "Keine Favoriten – unter Einstellungen → Farben anlegen."),
    h("div", { class: "cpop-l" }, "Standard"),
    h("div", { class: "cpop-g" }, ["#ffffff", "#000000", "#7f7f7f", "#d9a441", "#c0392b", "#27ae60", "#2980b9", "#8e44ad"].map((c) => sw(c, c))),
    h("div", { class: "cpop-f" },
      h("button", { class: "btn small", onclick: () => { native.style.pointerEvents = "auto"; native.click(); } }, "Weitere Farben…"),
      allowClear ? h("button", { class: "btn small", onclick: () => { onPick("", true); close(); } }, "Keine") : null),
    native);
  const back = h("div", { class: "cpop-back", onmousedown: (e) => { if (e.target === back) close(); } }, panel);
  host.appendChild(back);
  // keep inside the viewport
  requestAnimationFrame(() => {
    const pr = panel.getBoundingClientRect();
    if (pr.bottom > window.innerHeight - 8) panel.style.top = Math.max(8, r.top - pr.height - 4) + "px";
  });
  return close;
}

export function color(obj, key, opts = {}) {
  const val = obj[key] || "";
  const rgb = /^#[0-9a-f]{6}/i.test(val) ? val.slice(0, 7) : /^#[0-9a-f]{3}$/i.test(val) ? "#" + [...val.slice(1)].map((c) => c + c).join("") : "#000000";
  const txt = h("input", { type: "text", value: val, class: "colortxt", placeholder: "#rrggbb(aa)" });
  const pick = h("input", { type: "color", value: rgb });
  const set = (v, final) => {
    const alpha = v && /^#[0-9a-f]{8}$/i.test(txt.value) && v.length === 7 ? txt.value.slice(7) : "";
    txt.value = v ? v + alpha : "";
    if (v) pick.value = v.slice(0, 7);
    obj[key] = txt.value;
    opts.onChange && opts.onChange(obj[key], final);
  };
  pick.addEventListener("input", () => set(pick.value, false));
  txt.addEventListener("input", () => {
    obj[key] = txt.value;
    if (/^#[0-9a-f]{6}/i.test(txt.value)) pick.value = txt.value.slice(0, 7);
    opts.onChange && opts.onChange(obj[key]);
  });
  const fav = h("button", { class: "favbtn", title: "Favoriten / Palette", onclick: (e) => {
    e.preventDefault();
    colorPopover(fav, { value: txt.value, allowClear: true, onPick: (v, final) => set(v, final) });
  } }, icon(I.star));
  return h("span", { class: "color" }, pick, txt, fav);
}

/**
 * Tag editor: chips + input (Enter / comma adds, Backspace removes the last one).
 * values: array (mutated), suggestions: known tags for the datalist.
 */
let tagListSeq = 0;
export function tagInput(values, onChange, suggestions = [], placeholder = "Tag hinzufügen…") {
  const listId = "taglist" + (++tagListSeq);
  const wrap = h("div", { class: "tags" });
  const input = h("input", { list: listId, placeholder, onkeydown: (e) => {
    if ((e.key === "Enter" || e.key === ",") && input.value.trim()) { e.preventDefault(); add(input.value); }
    else if (e.key === "Backspace" && !input.value && values.length) { values.pop(); draw(); onChange(values); }
  }, onchange: () => { if (input.value.trim()) add(input.value); } });
  const add = (v) => {
    for (const t of v.split(",").map((x) => x.trim()).filter(Boolean)) {
      if (!values.some((x) => x.toLowerCase() === t.toLowerCase())) values.push(t);
    }
    input.value = ""; draw(); onChange(values);
  };
  const draw = () => {
    wrap.innerHTML = "";
    for (const t of values) wrap.appendChild(h("span", { class: "tag" }, t,
      h("button", { title: "Entfernen", onclick: (e) => { e.preventDefault(); values.splice(values.indexOf(t), 1); draw(); onChange(values); } }, "×")));
    wrap.append(input, h("datalist", { id: listId }, suggestions.filter((s) => !values.includes(s)).map((s) => h("option", { value: s }))));
  };
  draw();
  return wrap;
}

export function multiCheck(values, options, onChange) {
  const set = new Set(values || []);
  return h("div", { class: "multicheck" }, options.map(([v, l]) => h("label", { class: "check" },
    h("input", {
      type: "checkbox", checked: set.has(v),
      onchange: (e) => { e.target.checked ? set.add(v) : set.delete(v); onChange([...set]); },
    }), h("span", null, l))));
}

// icons for action buttons (24×24 paths)
export const ACT = {
  add: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
  save: "M15 9H5V5h10m-3 14a3 3 0 110-6 3 3 0 010 6m5-16H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V7l-4-4z",
  del: "M6 19a2 2 0 002 2h8a2 2 0 002-2V7H6v12M19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z",
  upload: "M9 16h6v-6h4l-7-7-7 7h4v6m-4 2h14v2H5v-2z",
  warn: "M1 21h22L12 2 1 21m12-3h-2v-2h2v2m0-4h-2v-4h2v4z",
  dup: "M16 1H4a2 2 0 00-2 2v14h2V3h12V1m3 4H8a2 2 0 00-2 2v14a2 2 0 002 2h11a2 2 0 002-2V7a2 2 0 00-2-2m0 16H8V7h11v14z",
};

/**
 * Button. Action buttons get their icon automatically from the label:
 * "+ …" → plus, "Speichern" → disk (with a slot for the unsaved-changes warning),
 * "Löschen" → trash, "Hochladen"/"Importieren" → upload. Pass kind explicitly via cls ("act-add" …) if needed.
 */
export function btn(label, onClick, cls = "") {
  let kind = "";
  let text = label;
  if (typeof label === "string") {
    if (/^\+\s/.test(label)) { kind = "add"; text = label.replace(/^\+\s*/, ""); }
    else if (/^Speichern/.test(label)) { kind = "save"; text = "Speichern"; }
    else if (/^Löschen/.test(label)) kind = "del";
    else if (/^(Hochladen|Importieren)/.test(label)) kind = "upload";
  }
  const m = /\bact-(add|save|del|upload|dup)\b/.exec(cls);
  if (m) kind = m[1];
  if (!kind) return h("button", { class: "btn " + cls, onclick: onClick }, label);
  return h("button", { class: `btn ib ${kind === "save" ? "save " : ""}${cls}`, onclick: onClick },
    h("span", { class: "ib-i" }, icon(ACT[kind])), h("span", null, text));
}

/** Button with an arbitrary icon path (same look as the action buttons). */
export function icoBtn(path, label, onClick, cls = "", title = "") {
  return h("button", { class: "btn ib " + cls, onclick: onClick, title }, h("span", { class: "ib-i" }, icon(path)), h("span", null, label));
}

/** Mark a save button as having unsaved changes (orange + tooltip). */
export function setDirty(button, dirty = true) {
  if (!button) return;
  button.classList.toggle("dirty", !!dirty);
  button.title = dirty ? "Ungespeicherte Änderungen" : "";
}

export function icon(path, title) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("class", "ico");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", path);
  s.appendChild(p);
  if (title) { const t = document.createElementNS("http://www.w3.org/2000/svg", "title"); t.textContent = title; s.appendChild(t); }
  return s;
}

/** Small icon inline in text (follows the text colour). */
export function ii(path, style = {}) {
  return h("span", { class: "ii", style }, icon(path));
}

export function iconBtn(path, title, onClick, cls = "") {
  return h("button", { class: "iconbtn " + cls, title, onclick: onClick }, icon(path, title));
}

export const I = {
  folder: "M10 4H4c-1.11 0-2 .89-2 2v12a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2h-8l-2-2z",
  folderPlus: "M13 19c0 .34.04.67.09 1H4a2 2 0 01-2-2V6c0-1.11.89-2 2-2h6l2 2h8a2 2 0 012 2v5.81c-.61-.35-1.28-.6-2-.72V8H4v10h9.09c-.05.33-.09.66-.09 1m7-1v-3h-2v3h-3v2h3v3h2v-3h3v-2h-3z",
  folderMove: "M14 18v-3h-4v-4h4V8l5 5m1-7h-8l-2-2H4c-1.11 0-2 .89-2 2v12a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2z",
  print: "M19 8H5a3 3 0 00-3 3v6h4v4h12v-4h4v-6a3 3 0 00-3-3zm-3 11H8v-5h8v5zm3-7a1 1 0 110-2 1 1 0 010 2zm-1-9H6v4h12V3z",
  globe: "M12 2a10 10 0 100 20 10 10 0 000-20zm6.93 6h-2.95a15.65 15.65 0 00-1.38-3.56A8.03 8.03 0 0118.93 8zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14a8.2 8.2 0 010-4h3.38a16.5 16.5 0 000 4H4.26zm.81 2h2.95c.32 1.25.78 2.45 1.38 3.56A7.99 7.99 0 015.07 16zM8.02 8H5.07a7.99 7.99 0 014.33-3.56A15.65 15.65 0 008.02 8zM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66a14.7 14.7 0 010-4h4.68a14.7 14.7 0 010 4zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 01-4.33 3.56zM16.36 14a16.5 16.5 0 000-4h3.38a8.2 8.2 0 010 4h-3.38z",
  refresh: "M17.65 6.35A7.96 7.96 0 0012 4a8 8 0 108 8h-2a6 6 0 11-1.76-4.24L13 11h7V4l-2.35 2.35z",
  up: "M13 20h-2V8l-5.5 5.5-1.42-1.42L12 4.16l7.92 7.92-1.42 1.42L13 8v12z",
  down: "M11 4h2v12l5.5-5.5 1.42 1.42L12 19.84l-7.92-7.92L5.5 10.5 11 16V4z",
  left: "M20 11v2H8l5.5 5.5-1.42 1.42L4.16 12l7.92-7.92L13.5 5.5 8 11h12z",
  right: "M4 11v2h12l-5.5 5.5 1.42 1.42L19.84 12l-7.92-7.92L10.5 5.5 16 11H4z",
  del: "M6 19a2 2 0 002 2h8a2 2 0 002-2V7H6v12M19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z",
  edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25M20.71 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
  copy: "M16 1H4a2 2 0 00-2 2v14h2V3h12V1m3 4H8a2 2 0 00-2 2v14a2 2 0 002 2h11a2 2 0 002-2V7a2 2 0 00-2-2m0 16H8V7h11v14z",
  eye: "M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5M12 17a5 5 0 110-10 5 5 0 010 10m0-8a3 3 0 100 6 3 3 0 000-6z",
  eyeoff: "M2 5.27L3.28 4 20 20.72 18.73 22l-3.08-3.08c-1.15.38-2.37.58-3.65.58-5 0-9.27-3.11-11-7.5.69-1.76 1.79-3.31 3.19-4.54L2 5.27M12 9a3 3 0 013 3c0 .35-.06.69-.17 1L11 9.17c.31-.11.65-.17 1-.17z",
  power: "M16.56 5.44l-1.45 1.45A5.97 5.97 0 0118 12a6 6 0 01-12 0c0-2.17 1.16-4.06 2.88-5.12L7.44 5.44A7.96 7.96 0 004 12a8 8 0 0016 0c0-2.72-1.36-5.12-3.44-6.56M13 3h-2v10h2V3z",
  play: "M8 5v14l11-7z",
  pause: "M14,19H18V5H14M6,19H10V5H6V19Z",
  remote: "M9,2C7.89,2 7,2.89 7,4V20C7,21.11 7.89,22 9,22H15C16.11,22 17,21.11 17,20V4C17,2.89 16.11,2 15,2H13V4H11V2H9M11,6H13V8H15V10H13V12H11V10H9V8H11V6M9,14H11V16H9V14M13,14H15V16H13V14M9,18H11V20H9V18M13,18H15V20H13V18Z",
  sync: "M12,18A6,6 0 0,1 6,12C6,11 6.25,10.03 6.7,9.2L5.24,7.74C4.46,8.97 4,10.43 4,12A8,8 0 0,0 12,20V23L16,19L12,15M12,4V1L8,5L12,9V6A6,6 0 0,1 18,12C18,13 17.75,13.97 17.3,14.8L18.76,16.26C19.54,15.03 20,13.57 20,12A8,8 0 0,0 12,4Z",
  info: "M11,9H13V7H11M12,20C7.59,20 4,16.41 4,12C4,7.59 7.59,4 12,4C16.41,4 20,7.59 20,12C20,16.41 16.41,20 12,20M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M11,17H13V11H11V17Z",
  chevl: "M15.41,16.58L10.83,12L15.41,7.41L14,6L8,12L14,18L15.41,16.58Z",
  image: "M21 19V5a2 2 0 00-2-2H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2M8.5 13.5l2.5 3 3.5-4.5 4.5 6H5l3.5-4.5z",
  download: "M5 20h14v-2H5v2M19 9h-4V3H9v6H5l7 7 7-7z",
  megaphone: "M12 8H4a2 2 0 00-2 2v4a2 2 0 002 2h1v4a1 1 0 001 1h2a1 1 0 001-1v-4h3l5 4V4l-5 4m9.5 4c0 1.71-.96 3.26-2.5 4V8c1.53.75 2.5 2.3 2.5 4z",
  clock: "M12 20a8 8 0 100-16 8 8 0 000 16m0-18a10 10 0 110 20 10 10 0 010-20m.5 5v5.25l4.5 2.67-.75 1.23L11 13V7h1.5z",
  lock: "M12 17a2 2 0 100-4 2 2 0 000 4m6-9a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V10a2 2 0 012-2h1V6a5 5 0 0110 0v2h1m-6-5a3 3 0 00-3 3v2h6V6a3 3 0 00-3-3z",
  cog: "M12 15.5A3.5 3.5 0 018.5 12 3.5 3.5 0 0112 8.5a3.5 3.5 0 013.5 3.5 3.5 3.5 0 01-3.5 3.5m7.43-2.53c.04-.32.07-.64.07-.97 0-.33-.03-.66-.07-1l2.11-1.63c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.39-.31-.61-.22l-2.49 1c-.52-.39-1.06-.73-1.69-.98l-.37-2.65A.506.506 0 0014 2h-4c-.25 0-.46.18-.5.42l-.37 2.65c-.63.25-1.17.59-1.69.98l-2.49-1c-.22-.09-.49 0-.61.22l-2 3.46c-.13.22-.07.49.12.64L4.57 11c-.04.34-.07.67-.07 1 0 .33.03.65.07.97l-2.11 1.66c-.19.15-.25.42-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1.01c.52.4 1.06.74 1.69.99l.37 2.65c.04.24.25.42.5.42h4c.25 0 .46-.18.5-.42l.37-2.65c.63-.26 1.17-.59 1.69-.99l2.49 1.01c.22.08.49 0 .61-.22l2-3.46c.12-.22.07-.49-.12-.64l-2.11-1.66z",
  search: "M9.5 3A6.5 6.5 0 0116 9.5c0 1.61-.59 3.09-1.56 4.23l.27.27h.79l5 5-1.5 1.5-5-5v-.79l-.27-.27A6.52 6.52 0 019.5 16 6.5 6.5 0 013 9.5 6.5 6.5 0 019.5 3m0 2C7 5 5 7 5 9.5S7 14 9.5 14 14 12 14 9.5 12 5 9.5 5z",
  star: "M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z",
  menu: "M3 6h18v2H3V6m0 5h18v2H3v-2m0 5h18v2H3v-2z",
  chev: "M8.59 16.58L13.17 12 8.59 7.41 10 6l6 6-6 6z",
  dot: "M12 6a6 6 0 100 12 6 6 0 000-12z",
  camera: "M4 4h3l2-2h6l2 2h3a2 2 0 012 2v12a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2m8 3a5 5 0 100 10 5 5 0 000-10m0 2a3 3 0 110 6 3 3 0 010-6z",
  pack: "M20 2H4c-1 0-2 .9-2 2v3.01c0 .72.43 1.34 1 1.69V20c0 1.1 1.1 2 2 2h14c.9 0 2-.9 2-2V8.7c.57-.35 1-.97 1-1.69V4c0-1.1-1-2-2-2zm-5 12H9v-2h6v2zm5-7H4V4l16-.02V7z",
  phone: "M17 1H7a2 2 0 00-2 2v18a2 2 0 002 2h10a2 2 0 002-2V3a2 2 0 00-2-2m0 18H7V5h10v14z",
  food: "M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7m5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z",
  cal: "M19 19H5V8h14m-3-7v2H8V1H6v2H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2h-1V1m-1 11h-5v5h5v-5z",
  tv: "M21 17H3V5h18m0-2H3a2 2 0 00-2 2v12a2 2 0 002 2h5v2h8v-2h5a2 2 0 002-2V5a2 2 0 00-2-2z",
  plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
  close: "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
  check: "M21 7L9 19l-5.5-5.5 1.41-1.41L9 16.17 19.59 5.59 21 7z",
  drag: "M9 3h2v2H9V3m4 0h2v2h-2V3M9 7h2v2H9V7m4 0h2v2h-2V7m-4 4h2v2H9v-2m4 0h2v2h-2v-2m-4 4h2v2H9v-2m4 0h2v2h-2v-2m-4 4h2v2H9v-2m4 0h2v2h-2v-2z",
};

export function modal(root, title, content, buttons = [], opts = {}) {
  const close = () => back.remove();
  const back = h("div", { class: "modal-back", onmousedown: (e) => { if (e.target === back && !opts.sticky) close(); } },
    h("div", { class: "modal " + (opts.wide ? "wide" : "") },
      h("div", { class: "modal-head" }, h("h2", null, title), iconBtn("M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z", "Schließen", close)),
      h("div", { class: "modal-body" }, content),
      buttons.length ? h("div", { class: "modal-foot" }, buttons.map(([l, fn, cls]) => btn(l, () => fn(close), cls))) : null));
  root.appendChild(back);
  return { close, el: back };
}

/**
 * Right-click menu. items: [label, onClick, cls?] | "-" (separator) | null (skipped).
 * Use: el.addEventListener("contextmenu", (e) => contextMenu(e, [...]))
 */
export function contextMenu(ev, items) {
  ev.preventDefault();
  ev.stopPropagation();
  const host = ev.currentTarget && ev.currentTarget.getRootNode ? ev.currentTarget.getRootNode() : document.body;
  const parent = host.host ? host : document.body;
  const close = () => back.remove();
  const menu = h("div", { class: "cmenu" },
    items.filter(Boolean).map((it) => it === "-"
      ? h("div", { class: "cmenu-sep" })
      : h("button", { class: "cmenu-i " + (it[2] || ""), disabled: !!it[3], onclick: () => { close(); it[1](); } }, it[0])));
  const back = h("div", { class: "cpop-back", onmousedown: (e) => { if (e.target === back) close(); },
    oncontextmenu: (e) => { e.preventDefault(); close(); } }, menu);
  parent.appendChild(back);
  const vw = window.innerWidth, vh = window.innerHeight;
  menu.style.left = ev.clientX + "px"; menu.style.top = ev.clientY + "px";
  requestAnimationFrame(() => {
    const r = menu.getBoundingClientRect();
    if (r.right > vw - 4) menu.style.left = Math.max(4, vw - r.width - 4) + "px";
    if (r.bottom > vh - 4) menu.style.top = Math.max(4, vh - r.height - 4) + "px";
  });
  const key = (e) => { if (e.key === "Escape") { close(); window.removeEventListener("keydown", key); } };
  window.addEventListener("keydown", key);
  return close;
}

/** Attach a context menu built lazily by fn() to an element. */
export function withMenu(el, fn) {
  el.addEventListener("contextmenu", (e) => contextMenu(e, fn()));
  return el;
}

export function toast(root, msg, isError = false) {
  const t = h("div", { class: "toast " + (isError ? "err" : "") }, msg);
  root.appendChild(t);
  setTimeout(() => t.remove(), isError ? 6000 : 2500);
}

/**
 * Copy text to the clipboard – also where the Clipboard API is missing (HA over plain http, iOS in the companion
 * app): falls back to a hidden textarea, and if that fails too, shows the text in a dialog to copy or share.
 */
export async function copyText(root, text, label = "Kopiert") {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      toast(root, label + ": " + text);
      return true;
    }
  } catch (e) { /* not allowed here – try the old way */ }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  Object.assign(ta.style, { position: "fixed", top: "0", left: "0", width: "1px", height: "1px", opacity: "0", fontSize: "16px" });
  document.body.appendChild(ta);
  let ok = false;
  try {
    ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
    ok = document.execCommand("copy");
  } catch (e) { ok = false; }
  ta.remove();
  if (ok) { toast(root, label + ": " + text); return true; }
  const inp = h("input", { value: text, readonly: true, style: { width: "100%", fontSize: "16px", boxSizing: "border-box" }, onfocus: (e) => e.target.select() });
  modal(root, "Link", h("div", null,
    h("p", { class: "muted" }, "Automatisches Kopieren ist hier nicht möglich. Link markieren und kopieren" + (navigator.share ? " oder teilen." : ".")),
    inp), [
    ...(navigator.share ? [["Teilen", () => navigator.share({ url: text }).catch(() => {})]] : []),
    ["Schließen", (c) => c(), "primary"],
  ]);
  setTimeout(() => { inp.focus(); inp.select(); }, 50);
  return false;
}

export function confirmBox(root, message) {
  return new Promise((resolve) => {
    modal(root, "Bitte bestätigen", h("p", null, message), [
      ["Abbrechen", (c) => { c(); resolve(false); }],
      ["OK", (c) => { c(); resolve(true); }, "primary"],
    ]);
  });
}

export function clone(o) { return JSON.parse(JSON.stringify(o)); }

/** "2026-12-24" -> "24.12.2026" */
export function fmtDate(s) { if (!s) return ""; const [y, m, d] = String(s).split("-"); return `${d}.${m}.${y}`; }

/** localStorage (JSON) that never throws: private mode, blocked storage, broken values. */
export function lsGet(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch (e) { return fallback; } }
export function lsSet(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode / full */ } }

export function fmtBytes(b) {
  if (!b && b !== 0) return "";
  if (b < 1024) return b + " B";
  if (b < 1048576) return (b / 1024).toFixed(0) + " KB";
  return (b / 1048576).toFixed(1) + " MB";
}

export const STYLE = `
:host{display:block;height:100%;--bg:var(--primary-background-color,#f5f5f5);--card:var(--card-background-color,#fff);--fg:var(--primary-text-color,#222);--muted:var(--secondary-text-color,#666);--muted:color-mix(in srgb,var(--fg) 78%,var(--card));--line:var(--divider-color,#ddd);--acc:var(--primary-color,#03a9f4);--err:var(--error-color,#db4437);--ok:var(--success-color,#43a047);font-family:var(--paper-font-body1_-_font-family,Roboto,system-ui,sans-serif);color:var(--fg);background:var(--bg)}
*{box-sizing:border-box}
.app{display:flex;flex-direction:column;height:100%}
header{display:flex;align-items:center;gap:12px;padding:0 16px;height:56px;background:var(--app-header-background-color,var(--acc));color:var(--app-header-text-color,#fff);flex-shrink:0}
header h1{font-size:20px;font-weight:400;margin:0;white-space:nowrap;flex:none}
header .appico svg{width:28px;height:28px;fill:currentColor;display:block}
header nav{flex:1;min-width:0;height:100%;background:none;border:0;padding:0;overflow:hidden;align-items:stretch}
header nav button{color:inherit;opacity:.78;border-bottom:3px solid transparent;padding:0 10px;display:flex;align-items:center}
header nav button:hover{opacity:1}
header nav button.on{color:inherit;opacity:1;border-color:currentColor}
header .navsel{display:none;flex:1;min-width:0;max-width:260px;font:inherit;font-size:15px;color:inherit;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.35);border-radius:8px;padding:6px 8px}
header .navsel option{color:#222;background:#fff}
header.notitle h1{display:none}
header.compact nav{visibility:hidden;flex:0 0 0;width:0}
header.compact .navsel{display:block;margin-right:auto}
header.nolabel .hbtn span,header.compact .hbtn span{display:none}
header .hbtn{display:flex;align-items:center;gap:7px;font:inherit;font-size:14px;color:inherit;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.35);border-radius:8px;padding:6px 12px;cursor:pointer;white-space:nowrap}
header .hbtn:hover{background:rgba(255,255,255,.24)}
header .hbtn svg{width:18px;height:18px;fill:currentColor}
@media (max-width:600px){header .hbtn span{display:none}}
header .menu{background:none;border:0;color:inherit;cursor:pointer;padding:6px;display:none}
.update-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 16px;background:color-mix(in srgb,var(--acc) 14%,var(--card));border-bottom:1px solid var(--line);font-size:14px;flex-shrink:0}
.update-bar.restart{background:color-mix(in srgb,var(--err) 14%,var(--card))}
.update-bar>svg{width:20px;height:20px;fill:currentColor;flex-shrink:0}
.update-bar>span{flex:1;min-width:200px}
nav{display:flex;gap:2px;overflow-x:auto;background:var(--card);border-bottom:1px solid var(--line);flex-shrink:0;padding:0 8px}
nav button{background:none;border:0;border-bottom:3px solid transparent;padding:12px 14px;cursor:pointer;color:var(--muted);font-size:14px;white-space:nowrap}
nav button.on{color:var(--acc);border-color:var(--acc)}
main{flex:1;overflow:auto;padding:16px}
.card{background:var(--card);border-radius:12px;padding:16px;margin-bottom:16px;box-shadow:var(--ha-card-box-shadow,0 1px 3px rgba(0,0,0,.12));border:1px solid var(--ha-card-border-color,transparent)}
.card h2,.card h3{margin:0 0 12px;font-weight:500}
.card h2{font-size:18px}.card h3{font-size:15px}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.grow{flex:1}
.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
.grid2{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(320px,1fr))}
.ipair{display:grid;grid-template-columns:1fr 1fr;gap:10px 16px}
.ipair .iph{font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--acc);border-bottom:1px solid var(--line);padding-bottom:4px}
.ipair .en-miss{border-color:#e08a00!important;background:rgba(224,138,0,.08)}
.icols{grid-template-columns:minmax(0,3fr) minmax(220px,2fr)}
.tagwrap{display:flex;flex-direction:column;min-width:0}.tagwrap > input{width:100%;box-sizing:border-box}
.tagsug{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
.tagchip{font:inherit;font-size:12px;border:1px solid var(--line);background:var(--card);color:var(--fg);border-radius:12px;padding:1px 9px;cursor:pointer}
.tagchip:hover{border-color:var(--acc);color:var(--acc)}
@media (max-width:700px){.ipair,.icols{grid-template-columns:1fr}.ipair .iph:nth-child(2){display:none}}
.field{display:flex;flex-direction:column;gap:4px;font-size:13px;min-width:0}
.field .lbl{color:var(--muted);font-size:12px}
.field small{color:var(--muted)}
input,select,textarea{font:inherit;font-size:14px;padding:7px 9px;border:1px solid var(--line);border-radius:6px;background:var(--card);color:var(--fg);min-width:0}
input[type=checkbox]{width:18px;height:18px;padding:0}
input[type=color]{width:38px;height:34px;padding:2px}
textarea{resize:vertical}
.color{display:flex;gap:4px}.color .colortxt{width:110px}
.favbtn{font:inherit;width:34px;border:1px solid var(--line);border-radius:6px;background:var(--card);color:#d9a441;cursor:pointer;font-size:15px}
.favbtn:hover{border-color:var(--acc)}
.cpop-back{position:fixed;inset:0;z-index:1000}
.cpop{position:fixed;width:220px;background:var(--card);color:var(--fg);border:1px solid var(--line);border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.35);padding:10px}
.cpop-l{font-size:12px;color:var(--muted);margin:2px 0 6px}
.cpop-g{display:grid;grid-template-columns:repeat(8,1fr);gap:5px;margin-bottom:8px}
.cpop .sw{width:22px;height:22px;border-radius:5px;border:1px solid rgba(127,127,127,.5);cursor:pointer;padding:0}
.cpop .sw.on{outline:2px solid var(--acc);outline-offset:1px}
.cpop-f{display:flex;gap:6px;justify-content:space-between}
.cmenu{position:fixed;min-width:200px;background:var(--card);color:var(--fg);border:1px solid var(--line);border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,.35);padding:4px;z-index:1001}
.cmenu-i{display:block;width:100%;text-align:left;font:inherit;font-size:14px;background:none;border:0;color:inherit;padding:7px 12px;border-radius:5px;cursor:pointer;white-space:nowrap}
.cmenu-i:hover{background:rgba(3,169,244,.16)}
.cmenu-i.danger{color:var(--err)}
.cmenu-i:disabled{opacity:.4;cursor:default;background:none}
.cmenu-sep{height:1px;background:var(--line);margin:4px 2px}
.tags{display:flex;flex-wrap:wrap;gap:4px;align-items:center;border:1px solid var(--line);border-radius:6px;padding:4px;background:var(--card)}
.tags input{border:0;flex:1;min-width:110px;padding:4px;background:transparent}
.tags input:focus{outline:none}
.mfolder.sub{padding-left:40px;font-size:13px}
.mfolder .chev{display:inline-flex;margin:-4px -4px -4px -6px;padding:2px;border-radius:4px;transition:transform .15s}
.mfolder .chev.open{transform:rotate(90deg)}
.mfolder .chev:hover{background:rgba(127,127,127,.2)}
.mfolder .chev svg{width:18px;height:18px;fill:currentColor}
.fhead{display:flex;align-items:center;gap:6px;margin-top:12px}
.fgroup{max-height:190px;overflow-y:auto;border:1px solid var(--line);border-radius:8px;padding:4px 2px;margin:0 2px 4px}
.fchk{display:flex;align-items:center;gap:8px;padding:4px 8px;border-radius:6px;font-size:13px;cursor:pointer}
.fchk:hover{background:rgba(127,127,127,.12)}
.fchk.zero{opacity:.45}
.fchk .cnt{font-size:12px;color:var(--muted)}
.fchk input{margin:0;accent-color:var(--acc)}
.linkbtn{background:none;border:0;color:var(--acc);cursor:pointer;font-size:12px;padding:0;text-transform:none}
.itemtab th.sortable{cursor:pointer;user-select:none;white-space:nowrap}
.itemtab th.sortable:hover,.itemtab th.sortable.on{color:var(--acc)}
.itemtab .sarr svg{width:14px;height:14px;fill:currentColor;vertical-align:-2px;margin-left:2px}
.itemtab th.colpick{text-align:right;width:1%}
.enbox{border:1px solid var(--divider-color,#444);border-radius:8px;padding:6px 10px;margin:8px 0}
.enbox>summary{display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:500;list-style:none}
.enbox>summary::-webkit-details-marker{display:none}
.enbox>summary svg{width:18px;height:18px;opacity:.8}
.enbox[open]>summary{margin-bottom:6px}
.colpop{position:absolute;z-index:50;min-width:200px;padding:8px;box-shadow:0 6px 24px rgba(0,0,0,.35);margin:0}
.allg{cursor:pointer;min-height:1.2em;font-variant-numeric:tabular-nums}
.allgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px;margin-bottom:8px}
.badge-pill{display:inline-block;background:rgba(255,152,0,.2);color:#ffb74d;border-radius:10px;padding:1px 8px;font-size:11px;font-weight:600}
.tag{display:inline-flex;align-items:center;gap:2px;background:rgba(3,169,244,.18);color:var(--acc);border-radius:12px;padding:2px 4px 2px 10px;font-size:13px}
.tag button{border:0;background:none;color:inherit;cursor:pointer;font-size:15px;line-height:1;padding:0 4px}
.msgline{display:flex;gap:8px;align-items:center;margin-top:10px;padding:8px 12px;border-radius:8px;background:rgba(3,169,244,.10);cursor:pointer;font-size:14px}
.msgline:hover{background:rgba(3,169,244,.18)}
.btn.ib{display:inline-flex;align-items:center;gap:0;height:36px;padding:0 14px 0 0;box-sizing:border-box}
.btn.ib .ib-i{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;flex-shrink:0}
.btn.ib .ico{width:18px;height:18px;fill:currentColor}
.btn.small.ib{height:30px;padding-right:10px}
.btn.small.ib .ib-i{width:28px;height:28px}
.btn.small.ib .ico{width:16px;height:16px}
.btn.save.dirty{background:#c25e00;border-color:#c25e00;color:#fff}
.btn.save.dirty:hover{background:#a85200;border-color:#a85200}
.preslist{padding:8px 10px;border-radius:6px;cursor:pointer;margin-bottom:2px}
.preslist:hover{background:rgba(127,127,127,.10)}
.preslist.on{background:rgba(3,169,244,.15)}
.preslist .nm{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.titleinp{flex:1;font-size:20px;border-color:transparent;background:transparent;padding:4px 6px;min-width:160px}
.titleinp:hover,.titleinp:focus{border-color:var(--line);background:var(--card)}
.camlist{display:flex;flex-direction:column;gap:6px}
.camrow{align-items:flex-start;padding:6px;border:1px solid var(--line);border-radius:6px}
/* action column at the end of a table: as narrow as its buttons, right-aligned (no wasted space) */
tr > td:last-child:has(> .iconbtn, > .btn, > span > .iconbtn, > .macts){width:1%;white-space:nowrap;text-align:right}
table:has(tr > td:last-child > .iconbtn, tr > td:last-child > span > .iconbtn, tr > td:last-child > .macts) th:last-child{width:1%}
tr.dragrow.drop-above td{box-shadow:inset 0 2px 0 var(--acc)}
tr.dragrow.drop-below td{box-shadow:inset 0 -2px 0 var(--acc)}
tr.dragrow.dragging{opacity:.4}
tr.dragrow .handle{cursor:grab;color:var(--muted)}
tr.dragrow .handle .ico{width:20px;height:20px;fill:currentColor}.ii{display:inline-flex;vertical-align:-0.15em;margin-right:4px}.ii .ico{width:1.05em;height:1.05em}.favbtn .ico{width:16px;height:16px}
.dayrow{display:grid;grid-template-columns:110px 1fr auto;align-items:center;gap:12px;min-height:60px;padding:6px 0;border-bottom:1px solid var(--line)}
.dayrow .ivs{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.dayrow .dayacts{display:flex;gap:6px}
.ivchip{display:inline-flex;align-items:center;gap:6px;height:42px;box-sizing:border-box;padding:0 2px 0 8px;border:1px solid var(--line);border-radius:8px;background:rgba(127,127,127,.10)}
.ivchip input[type=time]{padding:4px 6px;width:auto}
.unitinp{display:inline-flex;align-items:center;border:1px solid var(--line);border-radius:6px;background:var(--card);overflow:hidden}
.unitinp input{border:0;width:90px}
.unitinp .unit{padding:0 10px;color:var(--muted);font-size:13px;border-left:1px solid var(--line);align-self:stretch;display:flex;align-items:center}
.btn.sqbtn{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;box-sizing:border-box;color:var(--fg)}
.btn.sqbtn .ico{width:20px;height:20px;fill:currentColor}.ii{display:inline-flex;vertical-align:-0.15em;margin-right:4px}.ii .ico{width:1.05em;height:1.05em}.favbtn .ico{width:16px;height:16px}
.inl{cursor:text;border-radius:4px;padding:1px 3px;margin:-1px -3px}
.inl:hover{background:rgba(3,169,244,.10);outline:1px dashed rgba(3,169,244,.5)}
.inl-edit{font:inherit;padding:3px 6px;width:100%;max-width:260px;box-sizing:border-box}
.ohprev{margin:0;padding:8px 10px;border:1px dashed var(--line);border-radius:6px;font:inherit;font-size:13px;white-space:pre-wrap;min-height:110px;background:rgba(127,127,127,.06)}
.sched{display:inline-block;font-size:11px;padding:1px 7px;border-radius:10px;background:rgba(194,94,0,.22);color:#ffb74d;margin-left:6px;white-space:nowrap}
.pricetab .newp{width:90px;text-align:right}
.pricetab .newp.chg{border-color:#c25e00;background:rgba(194,94,0,.12)}
.pricetab .diff{font-size:12px;white-space:nowrap}
.up{color:#e57373}.dn{color:#81c784}
.subtabs{display:flex;gap:2px;border-bottom:1px solid var(--line);margin:4px 0 14px;overflow-x:auto}
.subtabs button{background:none;border:0;border-bottom:3px solid transparent;padding:8px 14px;cursor:pointer;color:var(--muted);font:inherit;font-size:14px;white-space:nowrap}
.subtabs button.on{color:var(--acc);border-color:var(--acc)}
.card h3.sec{margin:18px 0 8px;font-size:15px;font-weight:500}
.check{display:inline-flex;align-items:center;gap:6px;font-size:14px;cursor:pointer}
.multicheck{display:flex;flex-wrap:wrap;gap:4px 14px}
.btn{font:inherit;font-size:14px;padding:8px 14px;border-radius:6px;border:1px solid var(--acc);background:var(--card);color:var(--fg);cursor:pointer;white-space:nowrap}
.btn:hover{background:rgba(3,169,244,.10)}
.btn.primary{background:var(--acc);color:#fff;border-color:var(--acc)}
.btn.danger{color:var(--err);border-color:var(--err)}
.btn.small{padding:4px 10px;font-size:13px}
.iconbtn{background:none;border:0;padding:4px;cursor:pointer;color:var(--muted);border-radius:50%;display:inline-flex}
.iconbtn:hover{background:rgba(127,127,127,.15);color:var(--fg)}
.iconbtn.danger:hover{color:var(--err)}
.ico{width:20px;height:20px;fill:currentColor}.ii{display:inline-flex;vertical-align:-0.15em;margin-right:4px}.ii .ico{width:1.05em;height:1.05em}.favbtn .ico{width:16px;height:16px}
table{width:100%;border-collapse:collapse;font-size:14px}
th{text-align:left;color:var(--muted);font-weight:500;font-size:12px;padding:6px;border-bottom:1px solid var(--line)}
td{padding:6px;border-bottom:1px solid var(--line);vertical-align:middle}
tr.inactive td{opacity:.45}
.thumb{width:64px;height:40px;object-fit:cover;border-radius:4px;background:#8883;display:block}
.dot{display:inline-block;width:10px;height:10px;border-radius:50%;background:#999}
.dot.on{background:var(--ok)}.dot.off{background:var(--err)}
.zoomtip{position:fixed;z-index:10000;pointer-events:none;background:var(--card-background-color,#fff);padding:4px;border-radius:8px;box-shadow:0 6px 24px #0006}
.zoomtip img{display:block;max-width:360px;max-height:360px;border-radius:5px}
.syncpill{display:inline-flex;align-items:center;gap:4px;padding:2px 9px 2px 6px;border-radius:999px;font-size:12px;font-weight:600;background:rgba(46,204,113,.16);color:var(--ok,#2ecc71);white-space:nowrap}
.syncpill svg{width:15px;height:15px;fill:currentColor}
.syncpill.wait{background:rgba(243,156,18,.16);color:#e67e22}
.syncrole{display:inline-flex;align-items:center;gap:3px;margin-left:6px;font-size:11px;font-weight:600;color:var(--ok,#2ecc71)}
.syncrole svg{width:13px;height:13px;fill:currentColor}
.rwrap{display:flex;flex-direction:column;align-items:center;gap:10px}
.rbox{position:relative;max-width:100%;background:#000;border-radius:10px;overflow:hidden;user-select:none}
.rbox iframe{position:absolute;inset:0;width:100%;height:100%;border:0;pointer-events:none}
.rbox .rzones{position:absolute;inset:0;display:grid;grid-template-columns:1fr 1fr 1fr;cursor:pointer}
.rbox .rzones>div:hover{background:#ffffff14}
.rbox .rinfo{position:absolute;left:0;right:0;bottom:0;background:#000c;color:#fff;font-size:13px;line-height:1.4;padding:8px 12px;pointer-events:none}
.rbox .rinfo small{display:block;color:#bbb;margin-top:2px}
.rbox .rflash{position:absolute;top:0;bottom:0;width:33.3%;display:none;align-items:center;justify-content:center;background:#ffffff22;pointer-events:none}
.rbox .rflash svg{width:56px;height:56px;fill:#fff;filter:drop-shadow(0 1px 3px #000)}
.rbox .rflash.next{display:flex;right:0}.rbox .rflash.prev{display:flex;left:0}
.rbar{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;align-items:center}
.rstat{font-size:13px;text-align:center}
.nrow>span>input{width:100%;box-sizing:border-box}
.pill{display:inline-block;padding:2px 8px;border-radius:10px;background:rgba(127,127,127,.15);font-size:12px;margin:1px}
.pill.acc{background:var(--acc);color:#fff}
.muted{color:var(--muted)}
.mono{font-family:monospace;font-size:12px;word-break:break-all}
.modal-back{position:fixed;inset:0;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;z-index:100;padding:16px}
.modal{background:var(--card);border-radius:12px;max-width:720px;width:100%;max-height:92vh;display:flex;flex-direction:column}
.modal.wide{max-width:1300px}
.modal-head{display:flex;align-items:center;padding:12px 16px;border-bottom:1px solid var(--line)}
.modal-head h2{flex:1;margin:0;font-size:18px;font-weight:500}
.modal-body{padding:16px;overflow:auto}
.modal-foot{display:flex;justify-content:flex-end;gap:8px;padding:12px 16px;border-top:1px solid var(--line)}
.toast{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#323232;color:#fff;padding:12px 20px;border-radius:6px;z-index:200;font-size:14px}
.toast.err{background:var(--err)}
.toast.undo{display:flex;gap:18px;align-items:center}
.toast.undo button{background:none;border:0;color:#9fe0b4;font:inherit;font-weight:600;cursor:pointer;text-transform:uppercase;padding:0}
.search-back{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:150;display:flex;justify-content:center;align-items:flex-start;padding:10vh 16px 0}
.search-box{background:var(--card-background-color,#fff);color:var(--primary-text-color,#222);width:min(680px,100%);border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.35);overflow:hidden}
.search-in{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line)}
.search-in svg{width:22px;height:22px;fill:currentColor;opacity:.6;flex:none}
.search-in input{flex:1;border:0;outline:0;background:none;font:inherit;font-size:17px;color:inherit;padding:6px 0}
.search-list{max-height:60vh;overflow:auto;padding:4px}
.search-hit{display:flex;align-items:center;gap:10px;width:100%;background:none;border:0;border-radius:8px;padding:8px 10px;text-align:left;font:inherit;color:inherit;cursor:pointer}
.search-hit.on{background:rgba(127,127,127,.16)}
.search-hit .st{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.search-hit .ss{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:45%}
.search-hit .pill{flex:none;min-width:84px;text-align:center}
.trwrap{max-height:55vh;overflow:auto}
.trtab{width:100%;border-collapse:collapse;font-size:14px}
.trtab th{text-align:left;font-weight:500;color:var(--muted);padding:6px;border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--card-background-color,#fff)}
.trtab td{padding:6px;border-bottom:1px solid var(--line);vertical-align:top}
.trtab td.de{max-width:280px}
.trai td:first-child,.trai th:first-child{width:28px}
.trtab td input,.trtab td textarea{width:100%;box-sizing:border-box;min-width:220px}
.linkbtn{background:none;border:0;color:var(--acc);font:inherit;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:4px;margin-left:10px;padding:0}
.linkbtn svg{width:15px;height:15px;fill:currentColor}
.linkbtn:disabled{opacity:.5;cursor:wait}
.media-grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(180px,1fr))}
.media-card{border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--card);position:relative}
.media-card img{width:100%;height:120px;object-fit:contain;background:repeating-conic-gradient(#8882 0 25%,transparent 0 50%) 0 0/16px 16px;display:block}
.media-card .info{padding:6px 8px;font-size:12px}
.media-card.sel{outline:3px solid var(--acc)}
.evdlg{display:grid;grid-template-columns:minmax(340px,0.8fr) 1.2fr;gap:24px}
@media (max-width:760px){.evdlg{grid-template-columns:1fr}}
.toggles{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.tgl{font:inherit;font-size:13px;min-width:40px;padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:var(--card);color:var(--fg);cursor:pointer}
.tgl.on{background:var(--acc);border-color:var(--acc);color:#fff}
.pickt{max-height:300px;overflow:auto;border:1px solid var(--line);border-radius:6px}
.pickt table{margin:0}
.pickt th{position:sticky;top:0;background:var(--card);z-index:1}
.mlayout{display:grid;grid-template-columns:220px 1fr;gap:16px;align-items:start}
.mlayout.wide{grid-template-columns:260px 1fr}
@media (max-width:700px){.mlayout,.mlayout.wide{grid-template-columns:1fr}}
.mnav{padding:10px;position:sticky;top:0;max-height:calc(100vh - 140px);overflow-y:auto}
.mnav.mnav-in{padding:0 12px 0 0;border-right:1px solid var(--line);max-height:calc(100vh - 200px)}
.mnav-h{font-size:12px;color:var(--muted);text-transform:uppercase;margin:2px 6px 8px}
.mfolder{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;cursor:pointer;border:2px dashed transparent;font-size:14px}
.mfolder:hover{background:rgba(127,127,127,.12)}
.mfolder.on{background:rgba(3,169,244,.18);color:var(--acc)}
.mfolder.over,.mcontent.over{border-color:var(--acc);background:rgba(3,169,244,.10)}
.mcontent{border:2px dashed transparent}
.mfolder .ico{width:20px;height:20px;fill:currentColor;flex-shrink:0}
.mfolder.fsub{font-size:13px;padding-top:6px;padding-bottom:6px;gap:6px}
.mfolder.fsub .ico{width:18px;height:18px;fill:#e0b44c}
.mfolder.fsub .fname{overflow-wrap:break-word;hyphens:auto;min-width:0;line-height:1.25}
.mfolder .chev.none{visibility:hidden}
.fcrumbs{display:flex;flex-wrap:wrap;align-items:center;gap:2px;margin:0 0 12px;font-size:14px}
.fcrumbs .crumb{padding:4px 8px;border-radius:6px;cursor:pointer;border:2px dashed transparent}
.fcrumbs .crumb:hover{background:rgba(127,127,127,.12)}
.fcrumbs .crumb.cur{font-weight:600;cursor:default}
.fcrumbs .crumb.over{border-color:var(--acc);background:rgba(3,169,244,.10)}
.fcrumbs .sep{color:var(--muted)}
.ftiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px;margin-bottom:14px}
.ftile{display:flex;align-items:center;gap:10px;padding:12px 14px;border:2px solid var(--line);border-radius:10px;cursor:pointer;background:var(--card)}
.ftile:hover{background:rgba(127,127,127,.10)}
.ftile.over{border:2px dashed var(--acc);background:rgba(3,169,244,.10)}
.ftile svg{width:28px;height:28px;fill:#e0b44c;flex-shrink:0}
.ftile b{display:block;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ftile small{color:var(--muted)}
.fpath{color:var(--muted);font-size:12px}
.lgroup{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:500;margin:18px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.lgroup:first-child{margin-top:0}
.lgroup-row td{border-bottom:0;padding:0}
.lgroup-row .lgroup{margin:18px 0 4px}
.lgroup svg{width:20px;height:20px;fill:var(--acc)}
.lgroup .cnt{font-size:12px;color:var(--muted);font-weight:400}
.mfolder .cnt{font-size:12px;color:var(--muted)}
.mlist .mrow{display:flex;align-items:center;gap:10px;padding:4px 6px;border-bottom:1px solid var(--line)}
.mlist .mrow:hover{background:rgba(127,127,127,.08)}
.macts{display:inline-flex;align-items:center}
.seg{display:inline-flex;border:1px solid var(--line);border-radius:6px;overflow:hidden}
.vbtn{background:var(--card);border:0;padding:6px 8px;cursor:pointer;color:var(--muted);display:inline-flex}
.vbtn.on{background:rgba(3,169,244,.2);color:var(--acc)}
.vbtn .ico{width:18px;height:18px;fill:currentColor}
.media-card[draggable=true],.mrow[draggable=true],tr[draggable=true]{cursor:grab}
.drop{border:2px dashed var(--line);border-radius:10px;padding:18px;text-align:center;color:var(--muted);cursor:pointer}
.drop.over{border-color:var(--acc);color:var(--acc)}
.slides .slide{display:flex;align-items:center;gap:8px;padding:6px;border:1px solid var(--line);border-radius:8px;margin-bottom:6px;background:var(--card)}
.slides .slide.off{opacity:.5}
.slides .slide canvas{width:96px;height:54px;border-radius:4px;background:#000;flex-shrink:0}
.slides .slide.dragover{border-color:var(--acc);border-style:dashed}
.handle{cursor:grab;color:var(--muted)}
.cal{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}
.cal .d{min-height:78px;border:1px solid var(--line);border-radius:4px;padding:2px 4px;font-size:11px;overflow:hidden}
.cal .d.other{opacity:.4}.cal .d.today{border-color:var(--acc);border-width:2px}
.cal .h{font-weight:500;text-align:center;font-size:12px;color:var(--muted)}
.pwrtab{width:100%;border-collapse:collapse;font-size:13px}.pwrtab th{text-align:left;font-weight:500;color:var(--muted);font-size:12px;padding:2px 6px}.pwrtab td{padding:3px 6px;border-top:1px solid var(--line)}.pwrtab select{width:100%}
.evplayer{margin-top:18px;padding-top:6px;border-top:1px solid var(--line)}
.tgts{display:flex;flex-direction:column;gap:6px;align-items:stretch;max-width:900px}.tgts>.btn{align-self:flex-start}
.tgt{border:1px solid var(--line);border-radius:6px;padding:6px}
.tgt-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1.2fr) minmax(0,1fr) 34px;gap:6px;align-items:center}
.tgt-row select{width:100%;min-width:0}
.tgt-head{font-size:12px;color:var(--muted);padding:0 7px}
.tgt-all{font-weight:500;padding-left:4px}
.tgt-extra{margin-top:6px}
.psched{display:flex;flex-direction:column;gap:6px;align-items:stretch}.psched>.btn{align-self:flex-start}
.psched-row{display:grid;grid-template-columns:320px 130px 130px minmax(0,1fr) 34px;gap:8px;align-items:center}
.psched-row select{width:100%;min-width:0}.psched-head{font-size:12px;color:var(--muted)}
.cal .dhead{position:relative;min-height:20px;font-size:14px;font-weight:500}
.cal .closedb{position:absolute;left:50%;top:0;transform:translateX(-50%);background:#5c1a1a;color:#f0b4b4;font-size:11px;line-height:1.5;padding:0 9px;border-radius:9px;white-space:nowrap;max-width:70%;overflow:hidden;text-overflow:ellipsis}
.cal .d.closed{background:repeating-linear-gradient(135deg,transparent 0 8px,rgba(120,30,30,.13) 8px 16px)}
.closedb.lg{background:#5c1a1a;color:#f0b4b4;font-size:11px;line-height:1.5;padding:1px 9px;border-radius:9px;white-space:nowrap}
.ev.off,.cal .ev.off{background:#3a3a3a!important;color:#8a8a8a!important}
.cal .ev{display:block;border-radius:4px;padding:2px 6px;margin-top:3px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;font-size:12.5px;line-height:1.35}
.ev.legend{display:inline-block;border-radius:4px;padding:2px 8px;color:#fff;font-size:12.5px;line-height:1.35}
.btn.calnav{display:inline-flex;align-items:center;justify-content:center;padding:4px 6px}
.btn.calnav .ico{width:26px;height:26px;fill:currentColor}
.ev.poster{background:#8e44ad}.ev.highlight{background:#e67e22}.ev.override{background:#c0392b}.ev.theme{background:#16a085}.ev.overlay{background:#2c6fb5}.tagb{display:inline-block;background:#16a085;color:#fff;border-radius:4px;padding:0 6px;font-size:11.5px;line-height:1.5;margin-left:6px;white-space:nowrap}
.pvx{font-size:12px;color:var(--muted);margin-top:2px}
.pvx-head{display:flex;align-items:center;flex-wrap:wrap;gap:2px;cursor:pointer;user-select:none}
.pvx-head:hover{color:var(--fg,#fff)}
.pvx-arrow .ico{width:14px;height:14px;transition:transform .15s}
.pvx-head.open .pvx-arrow .ico{transform:rotate(90deg)}
.pvx-list{padding:2px 0 4px 18px}
.pvx-row{padding:1px 0}.ev.promo_items,.ev.promo_cat{background:#c2185b}
/* layout editor */
.le{display:grid;grid-template-columns:240px 1fr 300px;gap:12px;height:calc(100vh - 150px);min-height:520px}
.le .pane{background:var(--card);border-radius:10px;border:1px solid var(--line);overflow:auto;padding:10px}
.le .center{display:flex;flex-direction:column;overflow:hidden;padding:10px}
.le .stagewrap{flex:1;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;background:repeating-conic-gradient(#8881 0 25%,transparent 0 50%) 0 0/20px 20px;border-radius:6px}
.le .stage{position:relative;box-shadow:0 2px 12px rgba(0,0,0,.35)}
.le .stage canvas{position:absolute;inset:0;width:100%;height:100%}
.le .box{position:absolute;border:1px dashed rgba(0,160,255,.55);cursor:move}
.le .box.sel{border:2px solid #00a0ff}
.le .box .hd{position:absolute;width:12px;height:12px;background:#fff;border:2px solid #00a0ff;border-radius:2px}
.le .layer{display:flex;align-items:center;gap:4px;padding:4px 6px;border-radius:6px;cursor:pointer;font-size:13px}
.le .layer.sel{background:rgba(3,169,244,.18)}
.le .layer .n{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.le .props .field{margin-bottom:8px}
.le .props .two{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.le .props .four{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}
.le .props input{width:100%}
.le .props h4{margin:12px 0 6px;font-size:13px;color:var(--muted);font-weight:500;text-transform:uppercase}
/* photo editor */
.pe{display:grid;grid-template-columns:1fr 280px;gap:16px}
.pe .area{position:relative;display:flex;align-items:center;justify-content:center;background:#111;border-radius:8px;min-height:420px;overflow:hidden;user-select:none}
.pe .area canvas{display:block}
.pe .crop{position:absolute;border:2px solid #fff;box-shadow:0 0 0 9999px rgba(0,0,0,.55);cursor:move}
.pe .crop .hd{position:absolute;width:14px;height:14px;background:#fff;border-radius:2px}
.pe .crop .g{position:absolute;border:0 solid rgba(255,255,255,.35)}
@media(max-width:1100px){.le{grid-template-columns:1fr;height:auto}.le .center{height:60vh}.pe{grid-template-columns:1fr}}
`;
