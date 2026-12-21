// Restaurant Signage – Druckkarten-Editor: Daten, Texte und Datenfelder, Schriften/Farben/Textstile, Formate, Block-Vorlagen, Speichern.
// Ohne eigenen Zustand außer den gemeinsamen Objekten (DATA, DOCS, S …); der Editor selbst steht in print-editor.js.
import { priceEntryAt, formatNumber, PRICE_FROM } from "./prices.js";
import { tagKey } from "./tags.js";
import { MEDIA_URL } from "./urls.js";
import { groupSpecialDays, rangeLabel } from "./specialdays.js";

// Leseansicht (von „Signage Handy“): /restaurant-signage-print?view=<Dokument-ID> – kein Editor, nur ansehen,
// Sprache und Hell/Dunkel wechseln. Die Adresse steht im übergeordneten Fenster (Panel läuft im iframe).
export const VIEW_ID = (() => {
  for (const w of [window.parent, window]) {
    try { const q = new URLSearchParams(w.location.search); if (q.has("view")) return q.get("view") || ""; } catch (e) { /* anderes Fenster */ }
  }
  return null;
})();
export const RO = VIEW_ID !== null;
export const RO_KEY = "signage-print-view";

export const DATA = { items: [], categories: [], media: [], fonts: [], settings: {}, layouts: [] };
export let DOCS = {};
export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export const S = { doc: null, lang: "de", date: today(), mode: "dark", zoom: 0.75, sel: null, el: null, tab: "sel", guides: false };
// „Erscheint auf: nur Fernseher“ wird nie gedruckt; Saisonprodukte nur, wenn sie ausdrücklich ausgewählt sind (z. B. Aktionsflyer)
export const active = (i) => i && i.active !== false && i.show_on !== "tv";
export const seasonal = (i) => (i.seasons || []).some((r) => r && (r.from || r.to));
// no_list („Nicht auf Speisekarte“): nie in Kategorielisten, nur einzeln (Highlight, Produktauswahl)
export const itemsOf = (cat) => DATA.items.filter((i) => i.category === cat && active(i) && !seasonal(i) && !i.no_list).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
export const tr = (o, k) => (S.lang === "en" && o && o[k + "_en"]) || (o && o[k]) || "";
export const missingEn = (o, k) => S.lang === "en" && o && o[k] && !o[k + "_en"];
export function priceAt(it) {
  if (!it) return { p: null, p2: null };
  const e = priceEntryAt(it, S.date);
  return e ? { p: e.price, p2: e.price2 } : { p: it.price, p2: it.price2 };
}
export const changedAt = (it) => { const t = today(); return (it.price_history || []).some((e) => e.valid_from > t && e.valid_from <= S.date); };
const fmt = (v) => formatNumber(v, DATA.settings);
// Preis mit „ab“/„from“, wenn am Produkt „Preis ab“ gesetzt ist
export const fp = (it, v) => v == null || v === "" ? "" : (it && it.price_from ? `<span class="pf">${PRICE_FROM[S.lang] || PRICE_FROM.de}</span> ` : "") + fmt(v);
export const fmtN = (v) => String(+(+v).toFixed(2)).replace(".", ",");
export const fmtDate = (d) => d.split("-").reverse().join(".");
// Datenfelder in Texten: {stand} = Datum „Preise gültig am“, {heute} = Tag des Drucks
const MON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dateTxt = (iso) => { const [y, m, d] = iso.split("-"); return S.lang === "en" ? `${+d} ${MON_EN[+m - 1]} ${y}` : `${d}.${m}.${y}`; };
// Öffnungszeiten und Sondertage aus Signage → Einstellungen (wie im Layout-Editor) – ändern sich die Zeiten dort,
// ändert sich der gedruckte Text automatisch. Englisch, wenn die Vorschau auf English steht.
const DAYS = { de: ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"], en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] };
const DSH = { de: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] };
const ivsOf = (x) => ((x.intervals || []).length ? x.intervals.filter((iv) => iv.open && iv.close) : x.open && x.close ? [{ open: x.open, close: x.close }] : []);
const joinAnd = (p, and) => (p.length < 3 ? p.join(` ${and} `) : p.slice(0, -1).join(", ") + ` ${and} ` + p.at(-1));
function hourVars() {
  const set = DATA.settings || {}, L = S.lang === "en" ? "en" : "de", en = L === "en";
  const and = en ? "and" : "und", to = en ? "to" : "bis", closed = en ? "Closed" : "Ruhetag";
  const hours = set.opening_hours || {};
  const sig = [0, 1, 2, 3, 4, 5, 6].map((d) => (hours[d] || hours[String(d)] || []).filter((iv) => iv.open && iv.close));
  const key = (d) => JSON.stringify(sig[d].map((iv) => [iv.open, iv.close]));
  const groups = [];
  for (let d = 0; d < 7; d++) { if (groups.length && key(groups.at(-1).at(-1)) === key(d)) groups.at(-1).push(d); else groups.push([d]); }
  const name = (g, short, amp) => { const n = short ? DSH[L] : DAYS[L]; return g.length === 1 ? n[g[0]] : g.length === 2 ? `${n[g[0]]}${short ? "/" : amp ? " & " : ` ${and} `}${n[g[1]]}` : `${n[g[0]]}${short ? "–" : ` ${to} `}${n[g.at(-1)]}`; };
  const phrase = (ivs) => joinAnd(ivs.map((iv) => `${iv.open} ${to} ${iv.close}`), and);
  const dot = (t) => String(t).replace(":", ".");
  const openG = groups.filter((g) => sig[g[0]].length), shutG = groups.filter((g) => !sig[g[0]].length);
  const manual = String(set.opening_hours_text || "").trim();
  const out = {
    opening_hours: manual || groups.map((g) => `${name(g)}:\n${sig[g[0]].length ? phrase(sig[g[0]]) : closed}`).join("\n"),
    opening_hours_compact: manual || groups.map((g) => `${name(g, true)}: ${sig[g[0]].length ? sig[g[0]].map((iv) => `${iv.open}–${iv.close}`).join(", ") : closed}`).join("\n"),
    // wie auf der Karte üblich: geöffnete Tage zuerst, Ruhetage am Ende
    opening_hours_line: manual || [
      ...openG.map((g) => `${name(g, false, true)} ${joinAnd(sig[g[0]].map((iv) => `${dot(iv.open)} – ${dot(iv.close)}${en ? "" : " Uhr"}`), and)}`),
      ...shutG.map((g) => (en ? `Closed ${name(g, false, true)}` : `${name(g, false, true)} Ruhetag`)),
    ].join("\n"),
    restaurant: set.restaurant_name || "",
  };
  // Sondertage ab heute im Zeitfenster der Einstellungen (nur, wenn einer innerhalb der Vorlaufzeit liegt)
  const lead = Number(set.special_days_lead ?? 7), win = Math.max(lead, Number(set.special_days_window ?? 21));
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const day = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return new Date(y, m - 1, d); };
  const all = (set.special_days || []).map((x) => ({ x, d: day(x.date) })).filter(({ d }) => !isNaN(d));
  const days = all.filter(({ d }) => d >= t0 && (d - t0) / 864e5 <= win).sort((a, b) => a.d - b.d);
  const show = days.some(({ d }) => (d - t0) / 864e5 <= lead);
  const lbl = (d, y) => `${DSH[L][(d.getDay() + 6) % 7]}, ${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${y ? d.getFullYear() : ""}`;
  const hrs = (x) => { const ivs = x.closed ? [] : ivsOf(x); return ivs.length ? (en ? "open " : "geöffnet von ") + phrase(ivs) : en ? "closed" : "geschlossen"; };
  const grp = groupSpecialDays(all, days, (x) => `${hrs(x)}|${String(x.note || "").trim()}`);
  out.special_days = show ? grp.map((g) => `${rangeLabel(g, lbl)} - ${hrs(g.x)}`).join("\n") : "";
  out.special_days_with_notes = show ? grp.map((g) => `${rangeLabel(g, lbl)} - ${hrs(g.x)}${g.x.note ? " - " + g.x.note : ""}`).join("\n") : "";
  return out;
}
const VARS = ["stand", "heute", "opening_hours_line", "opening_hours", "opening_hours_compact", "special_days", "special_days_with_notes", "restaurant"];
export const fillVars = (t) => {
  const str = String(t || "");
  if (!str.includes("{")) return str;
  let hv = null;
  return str.replace(/\{([a-z_]+)\}/g, (m, k) => k === "stand" ? dateTxt(S.date) : k === "heute" ? dateTxt(today()) : VARS.includes(k) ? (hv = hv || hourVars())[k]
    : k === "allergen_legend" ? algLegend(false) : k === "allergen_legend_line" ? algLegend(true) : m);
};
export const TX = (o) => fillVars(T(o));
const VAR_OPTS = [
  ["stand", "Stand (Datum „Preise gültig am“)"], ["heute", "Heute (Tag des Drucks)"],
  ["opening_hours_line", "Öffnungszeiten (eine Zeile je Tagesgruppe)"], ["opening_hours", "Öffnungszeiten (Tage, darunter Zeiten)"],
  ["opening_hours_compact", "Öffnungszeiten (kompakt)"], ["special_days", "Sondertage (Liste)"], ["special_days_with_notes", "Sondertage mit Grund (Liste)"],
  ["restaurant", "Restaurantname"], ["allergen_legend_line", "Allergen-Legende (fortlaufend)"], ["allergen_legend", "Allergen-Legende (eine Zeile je Allergen)"],
];
export const VAR_BTNS = `<label class="f"><span>Datenfeld einfügen</span><select data-insvar><option value="">+ Datenfeld einfügen …</option>${VAR_OPTS.map(([k, n]) => `<option value="${k}">${n}  {${k}}</option>`).join("")}</select></label>
  <p class="hint">Datenfelder werden beim Anzeigen und Drucken ersetzt. Öffnungszeiten und Sondertage kommen aus Signage → Einstellungen → Öffnungszeiten und ändern sich dort automatisch mit – auf English in englischer Sprache.</p>`;
// Datenfeld ans Textende setzen; mehrzeilige Felder (Öffnungszeiten, Sondertage) in eine eigene Zeile
export function insVar(o, k) {
  const v = `{${k}}`, nl = /^(opening|special|allergen)/.test(k);
  o.text = o.text || { de: "", en: "" };
  for (const l of ["de", "en"]) if (l === "de" || o.text.en) { const cur = (o.text[l] || "").replace(/\s*$/, ""); o.text[l] = cur ? cur + (nl ? "\n" : " ") + v : v; }
}
export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const T = (o) => !o ? "" : (S.lang === "en" ? (o.en || o.de) : o.de) || "";
export const norm = (s) => String(s || "").replace(/\s+/g, "").toLowerCase();
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const mediaUrl = (m) => m ? `${MEDIA_URL}/${m.optimized || m.original}` : "";
export const thumbUrl = (m) => !m ? "" : m.optimized && !/\.svg$/i.test(m.optimized) ? `${MEDIA_URL}/thumbs/${m.optimized.replace(/\.[^.]+$/, "")}.webp` : mediaUrl(m);
const GENERIC = new Set(["sans-serif", "serif", "monospace", "system-ui"]);
export const ffCss = (ff) => GENERIC.has(ff) ? ff : `'${ff.replace(/'/g, "")}', sans-serif`;
export const wNum = (w) => { const v = String(w || "400").toLowerCase(); return v === "normal" ? "400" : v === "bold" ? "700" : v; };
export const WN = { 100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black", 950: "ExtraBlack" };
export const ROLES = { ink: ["Text", "#1d1d1b", "#ebe8e1"], green: ["Akzent (Grün)", "#005737", "#97d6ad"], muted: ["Grau", "#5a5657", "#b4bbb6"], gold: ["Gold", "#f9b304", "#f2c35e"], white: ["Weiß", "#ffffff", "#ffffff"] };
export const colorCss = (c, dark) => ROLES[c] ? (c === "white" ? "#fff" : `var(--${c})`) : dark ? `color-mix(in oklab, ${c} 45%, #fff)` : c;
export const colorOf = (c) => ROLES[c] ? (c === "white" ? "#fff" : `var(--${c})`) : c;
export const swatch = (c) => ROLES[c] ? ROLES[c][1] : c;
export const STY = {
  h: ["Kategorie-Überschriften", ".h2"],
  info: ["Kategorie-Infotext", ".h2i"],
  name: ["Gerichte & Weine: Namen", ".dish .n, .wine .n"],
  item: ["Preislisten: Namen", ".pt .nm"],
  desc: ["Beschreibungen", ".dish .d, .pt .ds"],
  price: ["Preise", ".dish .p, .pt .p, .wine .p, .rec .p"],
  unit: ["Größen / Spaltenköpfe", ".pt .hd, .pt .u, .wine .u, .h2 small"],
  origin: ["Wein-Herkunft", ".wine .o"],
  long: ["Wein-Langtext", ".wine .l"],
  note: ["Hinweise & Empfehlungen", ".note, .rec .rt, .h3"],
  tag: ["Tags (neben dem Namen)", ".tag"],
};
// Textstile für Textfelder (Titelseite, Rückseite, Kopfbereich): ein Textfeld wählt einen Stil und kann einzelne
// Werte (Größe, Schrift, Farbe, Laufweite, Zeilenhöhe, Großbuchstaben) selbst überschreiben
export const TXS = {
  tx_title: "Titel", tx_sub: "Untertitel", tx_body: "Fließtext", tx_hours: "Öffnungszeiten", tx_small: "Kleingedrucktes",
};
export const TX_PROPS = [["fs", "size"], ["font", "font"], ["color", "color"], ["ls", "ls"], ["lh", "lh"], ["upper", "upper"]];
export const st = (size, font, color, before = 0, after = 0, upper = false) => ({ size, font, color, before, after, upper });
export const PRESETS = {
  a4p: { n: "A4 hoch", w: 210, h: 297, cols: 1, margin: { t: 17, r: 18, b: 14, l: 20 }, scale: 1 },
  a4l2: { n: "A4 quer, 2 Spalten", w: 297, h: 210, cols: 2, margin: { t: 14, r: 14, b: 12, l: 14 }, scale: .85, rules: true },
  fly3: { n: "Flyer A4 quer, 3 Spalten (Wickelfalz)", w: 297, h: 210, cols: 3, colGap: 16, margin: { t: 10, r: 8, b: 8, l: 8 }, scale: .66, folds: true, foldMarks: true },
  sk: { n: "Schaukasten A4 quer, 5 Spalten", w: 297, h: 210, cols: 5, colGap: 7, margin: { t: 5, r: 7, b: 4, l: 7 }, scale: .57, rules: true, lh: 1.16 },
  a0sk: { n: "Schaukasten A0 quer, 5 Spalten", w: 1189, h: 841, cols: 5, colGap: 28, margin: { t: 20, r: 28, b: 16, l: 28 }, scale: 1, rules: true },
  a3p: { n: "A3 hoch (Aushang)", w: 297, h: 420, cols: 2, margin: { t: 20, r: 20, b: 18, l: 20 }, scale: 1.2, rules: true },
  a5p: { n: "Tischaufsteller A5 hoch", w: 148, h: 210, cols: 1, margin: { t: 14, r: 12, b: 12, l: 12 }, scale: .85 },
  a6p: { n: "Tischaufsteller A6 hoch", w: 105, h: 148, cols: 1, margin: { t: 10, r: 9, b: 9, l: 9 }, scale: .7 },
  dl: { n: "DL hoch (99 × 210 mm)", w: 99, h: 210, cols: 1, margin: { t: 12, r: 9, b: 10, l: 9 }, scale: .75 },
  tent: { n: "Tischaufsteller-Karten 12 × 10 cm (2 je A4)", w: 210, h: 297, cols: 1, margin: { t: 10, r: 10, b: 10, l: 10 }, scale: 1 },
  own: { n: "Eigenes Format …", w: 200, h: 200, cols: 1, margin: { t: 12, r: 12, b: 12, l: 12 }, scale: .8 },
};
// eingebaute Formate (unverändert); wirksam sind PRESETS = eingebaut + Änderungen + eigene Formate aus den Druck-Einstellungen
export const BUILTIN_FMT = JSON.parse(JSON.stringify(PRESETS));
export const newId = (p) => p + Math.random().toString(36).slice(2, 9);
export const PB = () => ({ t: "break", k: "page" }), CB = () => ({ t: "break", k: "col" });
export function numberIds(d) { d.blocks.forEach((b) => { b.id = b.id || newId("b"); (b.els || []).forEach((e) => { e.id = e.id || newId("e"); }); }); }
export const r5 = (v) => Math.round(v * 2) / 2;
export const firstLogo = () => (DATA.media.find((m) => m.kind === "logo") || {}).id || "";
export const doc = () => DOCS[S.doc];
// Standardeinstellungen des Editors (Vorlagen für neue Blöcke) – als eigener Eintrag in print_docs gespeichert
export const SID = "pd__settings";
export const TPL_TYPES = ["dishes", "list", "wine", "hl", "rec", "note", "head"];
// Darstellungs-Optionen eines Blocks (gleich für Seitenleiste, Vorlagen und Format übertragen).
// num = Zahl (leer = Standard), str = Auswahl/Text (leer = Standard), bool = Standard aus, on = Standard an
const OPTS = {
  box: { "*": "num" }, im: { "*": "num" }, desc: "str", flow: "str", sub: "str", subPos: "str", bold: "bool", tagx: "list", tpos: "str", bottom: "bool", half: "str",
  dpos: "str", ds: { size: "num", indent: "num", top: "num", lh: "num", color: "str", bold: "bool", italic: "bool", upper: "bool" },
  sg: "num", sl: "num", hdB: "num", hdA: "num", hc: "str",
  vl: { on: "on", mode: "str", color: "str", w: "num", style: "str", from: "str", ot: "num", ub: "num", dx: "num" },
  mg: "on", ca: "on", cwMin: "num", cwMax: "num", cg: "num", sp: "num", dwrap: "on",
  rh: "num", bg: "str", ac: "str", side: "str", iw: "num", fs: "num", fsC: "num", fsD: "num", fsP: "num", noCat: "bool", noTags: "bool", noFade: "bool", gap: "num",
  tsty: "str", tfs: "num", tfont: "str", tcol: "str", noAlg: "bool",
};
export const TPL_KEYS = Object.keys(OPTS);
// Beim Überschreiben (Auf Standard, Vorlage auf alle, Format übertragen) bleibt die Breite immer, wie sie ist –
// halbe Spalten sind immer Absicht (Seitenaufteilung). Für neu eingefügte Blöcke gilt die Vorlage.
export const TPL_KEEP = ["half"], TPL_OVR = TPL_KEYS.filter((k) => !TPL_KEEP.includes(k));
// Eingebaute Block-Vorlagen (gelten, solange keine eigene gespeichert ist; abgestimmt auf A4)
export const DEF_TPL = {
  dishes: { im: { g: 4.5 } },
  list: { im: { g: 1 }, ds: { indent: 3, size: 12, top: 0, color: "muted", italic: true }, dpos: "inline", sg: 5, vl: { w: 1 } },
  wine: { im: { g: 5 }, flow: "full" },
  hl: { gap: 8.5, iw: 58 },
  rec: { box: { mt: 5 } },
  note: { box: { mt: 5 }, bottom: true },
};
const optType = (path) => path.split(".").reduce((t, k) => (t && typeof t === "object" ? t[k] || t["*"] : undefined), OPTS);
// Wert setzen; undefined = Eintrag entfernen, leere Unterobjekte (ds, vl, box, im) verschwinden mit
function setOpt(obj, path, v) {
  const ks = path.split("."), last = ks.pop(), chain = [];
  let o = obj;
  for (const k of ks) { o[k] = { ...(o[k] || {}) }; chain.push([o, k]); o = o[k]; }
  if (v === undefined) delete o[last]; else o[last] = v;
  for (const [par, k] of chain.reverse()) if (!Object.keys(par[k]).length) delete par[k];
}
// Eingabefeld -> gespeicherter Wert (null = ungültige Eingabe, nichts ändern)
function optVal(type, inp) {
  if (type === "bool") return inp.checked || undefined;
  if (type === "on") return inp.checked ? undefined : false;
  const raw = inp.value.trim();
  if (type === "num") { const r = raw.replace(",", "."); return r === "" ? undefined : isNaN(+r) ? null : +r; }
  return raw === "" ? undefined : raw;
}
// Liste (z. B. ausgeblendete Tags): ein Häkchen je Wert (value)
function listVal(obj, path, inp) {
  const cur = new Set(path.split(".").reduce((o, k) => (o || {})[k], obj) || []);
  if (inp.checked) cur.add(inp.value); else cur.delete(inp.value);
  return cur.size ? [...cur] : undefined;
}
// Tags dieses Blocks ausblenden (nur im Dokument freigegebene)
export function tagxFields(o, sc) {
  const dt = doc().tags || [], ex = new Set((o.tagx || []).map(tagKey));
  if (!dt.length) return `<p class="hint">Tags (z. B. scharf, vegan): unter „Dokument → Tags“ freigeben.</p>`;
  return `<label class="f"><span>Position der Tags</span>${oSel(sc, "tpos", [["", "Wie im Dokument"], ["inline", "Direkt nach dem Namen"], ["right", "Rechtsbündig"]], o.tpos)}</label>
    <div class="f"><span>Tags in diesem Block ausblenden</span><div class="btns" style="margin:2px 0 4px">${dt.map((k) =>
    `<label class="chk" style="margin:0"><input type="checkbox" ${oAttr(sc, "tagx")} value="${esc(k)}"${ex.has(k) ? " checked" : ""}>${esc(k)}</label>`).join("")}</div></div>`;
}
// Felder mit data-o="scope:pfad" (bzw. data-ocol für die Farbwähler) an scopes[scope] binden.
// after(neuZeichnen): neu zeichnen nach Auswahlfeldern und Farbwahl (abhängige Felder), sonst nur Vorschau
export function bindOpts(root, scopes, after) {
  root.querySelectorAll("[data-o]").forEach((inp) => {
    const [sc, path] = inp.dataset.o.split(":"), type = optType(path), re = inp.tagName === "SELECT";
    inp.addEventListener(re || inp.type === "checkbox" ? "change" : "input", () => {
      let v = type === "list" ? listVal(scopes[sc], path, inp) : optVal(type, inp);
      if (v === null) return;
      if (typeof v === "number" && inp.min !== "" && v < +inp.min) { v = +inp.min; inp.value = v; }
      if (sc === "d" && path.startsWith("box.") && v === 0) v = undefined; // Dokument-Standard 0 = kein Eintrag
      setOpt(scopes[sc], path, v);
      after(re);
    });
  });
  root.querySelectorAll("[data-ocol]").forEach((inp) => inp.addEventListener("change", () => {
    const [sc, path] = inp.dataset.ocol.split(":");
    setOpt(scopes[sc], path, inp.value);
    after(true);
  }));
}
export const oAttr = (sc, k) => `data-o="${sc}:${k}"`;
export const oSel = (sc, k, opts, v) => `<select ${oAttr(sc, k)}>${opts.map(([o, l]) => `<option value="${o}"${(v ?? "") === o ? " selected" : ""}>${l}</option>`).join("")}</select>`;
export const oChk = (sc, k, label, on) => `<label class="chk"><input type="checkbox" ${oAttr(sc, k)}${on ? " checked" : ""}>${label}</label>`;
export const HALF = [["", "Volle Breite"], ["L", "Halbe Breite – linke Spalte"], ["R", "Halbe Breite – rechte Spalte"]];
// Beschreibung in Preislisten (Block und Vorlage)
export function dsFields(o, sc) {
  const s = o.ds || {}, cv = s.color || "", custom = cv && !ROLES[cv], ph = doc().styles.desc;
  const nf = (k, l, st, p, mn) => `<label class="f"><span>${l}</span><input type="number" step="${st}"${mn != null ? ` min="${mn}"` : ""} ${oAttr(sc, "ds." + k)} value="${s[k] ?? ""}" placeholder="${p}"></label>`;
  return `<h4>Beschreibung</h4><label class="f"><span>Position</span>${oSel(sc, "dpos", [["", "Unter dem Produktnamen"], ["inline", "Neben dem Produktnamen"]], o.dpos)}</label>
    ${o.dpos === "inline" ? oChk(sc, "dwrap", "Passt sie nicht in die Zeile: unter den Namen setzen", o.dwrap !== false) : ""}
    <div class="f2">${nf("size", "Größe (pt)", 0.1, ph.size, 0)}${nf("indent", "Einzug links (mm)", 0.1, 0)}</div>
    <div class="f2">${nf("top", "Abstand zum Namen (mm)", 0.1, 0)}${nf("lh", "Zeilenhöhe", 0.05, "wie Dokument", 0.8)}</div>
    <div class="f"><span>Farbe</span><div class="colrow"><select ${oAttr(sc, "ds.color")}><option value="">Wie Textstil „Beschreibungen“</option>${Object.entries(ROLES).map(([r, [n]]) => `<option value="${r}"${r === cv ? " selected" : ""}>${n}</option>`).join("")}${custom ? `<option value="${esc(cv)}" selected>Eigene: ${esc(cv)}</option>` : ""}</select><input type="color" data-ocol="${sc}:ds.color" value="${swatch(cv || ph.color)}" title="Eigene Farbe wählen"></div></div>
    <div class="btns" style="margin:4px 0 8px">${[["bold", "Fett"], ["italic", "Kursiv"], ["upper", "Großbuchstaben"]].map(([k, l]) => `<label class="chk" style="margin:0"><input type="checkbox" ${oAttr(sc, "ds." + k)}${s[k] ? " checked" : ""}>${l}</label>`).join("")}</div>`;
}
// Block-Vorlagen je Format: A4 hoch und quer teilen sich einen Satz (SET.templates, wie bisher),
// jedes andere Format hat einen eigenen (SET.fmtTpl[preset]). Eingebauter Standard: A4-Werte, umgerechnet.
export const fmtGroup = (pk) => !pk || pk === "a4p" || pk === "a4l2" || !PRESETS[pk] ? "a4" : pk;
export const fmtName = (g) => g === "a4" ? "A4 (hoch und quer)" : PRESETS[g].n;
export const curFmt = () => fmtGroup(doc()?.preset);
const SCALE_K = new Set(["im", "box", "size", "indent", "top", "sg", "gap", "rh"]);
export function scaleTpl(o, f, scale = false) {
  if (typeof o === "number") return scale ? Math.round(o * f * 10) / 10 : o;
  if (!o || typeof o !== "object" || Array.isArray(o)) return clone(o);
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, scaleTpl(v, f, scale || SCALE_K.has(k))]));
}
// ----- Speichern: Bedienzustand lokal, Dokumente in Home Assistant (verzögert)
export const saveUi = () => { if (RO) { try { localStorage.setItem(RO_KEY, JSON.stringify({ lang: S.lang, mode: S.mode })); } catch (e) { /* ignore */ } return; } try {
  localStorage.setItem("signage-print-ui", JSON.stringify({ lang: S.lang, date: S.date, keepDate: S.keepDate, mode: S.mode, zoom: S.zoom, doc: S.doc, tab: S.tab, guides: S.guides, hf: S.hf || "" }));
} catch (e) { /* ignore */ } };
export const pending = new Set();
// Oberste Felder, die der Server je Dokument kennt: Der Server führt beim Speichern nur mitgeschickte Felder
// zusammen – ein lokal gelöschtes Feld (z. B. tagPos „Direkt nach dem Namen“) muss daher als null mitgehen,
// sonst kommt beim nächsten Öffnen der alte Wert zurück.
export const SRV_KEYS = {};
export const srvKeys = (o) => { SRV_KEYS[o.id] = new Set(Object.keys(o)); };
export function payload(o) {
  const p = { ...o };
  for (const k of SRV_KEYS[o.id] || []) if (!(k in p) || p[k] === undefined) p[k] = null;
  return p;
}
// null-Felder (gelöschte Werte) beim Laden entfernen, damit Standardwerte wieder greifen
export const dropNulls = (o) => { for (const k of Object.keys(o)) if (o[k] === null) delete o[k]; return o; };
// ----- Rückgängig / Wiederholen: Schnappschüsse je Dokument, nachdem eine Änderung zur Ruhe gekommen ist
export const HIST = {};
export const hist = (id = S.doc) => HIST[id] || (HIST[id] = { u: [JSON.stringify(DOCS[id])], r: [] });

// ----- Druck-Einstellungen (Eintrag pd__settings in print_docs) – ein gemeinsames Objekt für Editor und Blöcke.
// templates / fmtTpl: Block-Vorlagen · fmtSty: Textstile je Format · formats: geänderte und eigene Papierformate
// fmtHidden: im Auswahlmenü ausgeblendete Formate · newDoc: Standards neuer Dokumente · alg: Allergene · direct: Direkt-Druck
export const PSET = { id: SID, kind: "settings", templates: {} };
/** PRESETS aus den eingebauten Formaten und den Druck-Einstellungen neu aufbauen (Reihenfolge: eingebaut, eigene, „Eigenes Format …“). */
export function applyFormats() {
  const own = PSET.formats || {};
  for (const k of Object.keys(PRESETS)) delete PRESETS[k];
  for (const [k, p] of Object.entries(BUILTIN_FMT)) if (k !== "own") PRESETS[k] = { ...clone(p), ...clone(own[k] || {}), builtin: true };
  for (const [k, p] of Object.entries(own)) if (!BUILTIN_FMT[k] && p && +p.w && +p.h) PRESETS[k] = { cols: 1, colGap: 8, margin: { t: 12, r: 12, b: 12, l: 12 }, scale: 1, ...clone(p) };
  PRESETS.own = clone(BUILTIN_FMT.own);
}
/** Formate für Auswahlmenüs: ohne ausgeblendete (das aktuelle bleibt immer wählbar). */
export const fmtChoices = (cur) => Object.entries(PRESETS).filter(([k]) => k === cur || !(PSET.fmtHidden || []).includes(k));

// ----- Allergene (Codes A–R nach österreichischer Allergeninformationsverordnung, wie in der Gäste-Speisekarte)
export const ALG = {
  de: { A: "Glutenhaltiges Getreide", B: "Krebstiere", C: "Eier", D: "Fisch", E: "Erdnüsse", F: "Soja", G: "Milch / Laktose", H: "Schalenfrüchte",
    L: "Sellerie", M: "Senf", N: "Sesam", O: "Sulfite", P: "Lupinen", R: "Weichtiere" },
  en: { A: "Cereals containing gluten", B: "Crustaceans", C: "Eggs", D: "Fish", E: "Peanuts", F: "Soy", G: "Milk / lactose", H: "Tree nuts",
    L: "Celery", M: "Mustard", N: "Sesame", O: "Sulphites", P: "Lupin", R: "Molluscs" },
};
/** Allergene drucken? Dokument (d.alg "on"/"off") vor Druck-Einstellungen (alg.on). */
export const algOn = (d) => (d && d.alg ? d.alg === "on" : !!(PSET.alg && PSET.alg.on));
export const algCodes = (it) => !it || it.allergens_none ? [] : [...new Set(String(it.allergens || "").split(/[,;\s]+/).map((x) => x.trim().toUpperCase()).filter((x) => ALG.de[x]))];
function algLegend(line) {
  const L = ALG[S.lang === "en" ? "en" : "de"], parts = Object.entries(L).map(([k, v]) => `${k} ${v}`);
  return line ? parts.join(" · ") : parts.join("\n");
}
