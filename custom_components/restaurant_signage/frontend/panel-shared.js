// Restaurant Signage – Admin-Panel: gemeinsame Konstanten und Hilfsfunktionen.
import { priceEntryAt, num_, plannedPrices as plannedAt, priceHist } from "./prices.js";

export const API = "/api/restaurant_signage";
export const MEDIA_URL = "/restaurant_signage_media";
export const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
export const WEEKDAYS_LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
export const TRANSITIONS = [["", "Standard"], ["fade", "Überblenden"], ["slide", "Schieben ←"], ["slideup", "Schieben ↑"], ["zoom", "Zoom"], ["kenburns", "Ken Burns (langsamer Zoom)"], ["cut", "Harter Schnitt"]];
export const MODES = [["theme", "Tags aktivieren (Layouts & Overlays)"], ["overlay", "Overlay aktivieren"], ["poster", "Plakat / Folie einblenden"],
  ["promo_items", "Aktion (Produkte)"], ["promo_cat", "Aktion (Kategorie)"], ["highlight", "Produkt hervorheben"], ["override", "Präsentation ersetzen"]];
export const MEDIA_KINDS = [["image", "Produktfoto"], ["poster", "Plakat"], ["logo", "Logo / Grafik"], ["background", "Hintergrund"]];
export const POWER_MODES = [["opening_hours", "Nach Öffnungszeiten (+ Vor-/Nachlauf)"], ["schedule", "Eigener Zeitplan"], ["always", "Immer an"], ["manual", "Nur manuell"]];
export const TABS = [
  ["overview", "Übersicht"], ["items", "Speisekarte"], ["media", "Medien"], ["layouts", "Layouts"],
  ["presentations", "Präsentationen"], ["calendar", "Kalender"], ["preview", "Vorschau"], ["hours", "Öffnungszeiten"],
  ["displays", "Fernseher"], ["settings", "Einstellungen"],
];


// ------------------------------------------------------------------ helpers
// Austrian allergen codes (LMIV)
export const ALLERGENS = { A: "Glutenhaltiges Getreide", B: "Krebstiere", C: "Eier", D: "Fisch", E: "Erdnüsse", F: "Soja", G: "Milch / Laktose",
  H: "Schalenfrüchte", L: "Sellerie", M: "Senf", N: "Sesam", O: "Sulfite", P: "Lupinen", R: "Weichtiere" };
/** "A, C, g" / "A,C" / "ACG" -> {codes:["A","C","G"], extra:[...free text], text:"A, C, G"} */
export function parseAllergens(s) {
  const codes = new Set(), extra = [];
  for (const tok of String(s || "").split(/[,;/]+/).map((t) => t.trim()).filter(Boolean)) {
    if (/^[A-Za-z]$/.test(tok) && ALLERGENS[tok.toUpperCase()]) codes.add(tok.toUpperCase());
    else if (/^[A-Za-z](\s+[A-Za-z])+$/.test(tok) && tok.split(/\s+/).every((c) => ALLERGENS[c.toUpperCase()])) tok.split(/\s+/).forEach((c) => codes.add(c.toUpperCase()));
    else if (/^[A-Za-z]{2,}$/.test(tok) && tok === tok.toUpperCase() && [...tok].every((c) => ALLERGENS[c])) [...tok].forEach((c) => codes.add(c));
    else if (/^(keine|-|–)$/i.test(tok)) continue;
    else extra.push(tok);
  }
  const ordered = Object.keys(ALLERGENS).filter((c) => codes.has(c));
  return { codes: ordered, extra, text: formatAllergens(ordered, extra.join(", ")) };
}
export function formatAllergens(codes, extra) {
  const order = Object.keys(ALLERGENS);
  return [...[...codes].sort((a, b) => order.indexOf(a) - order.indexOf(b)), ...String(extra || "").split(",").map((t) => t.trim()).filter(Boolean)].join(", ");
}

export function iconSvg(path) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ico");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", path); s.appendChild(p);
  return s;
}
// ---------------------------------------------------------------- price versions (shared rules: prices.js / prices.py)
export function todayIso() { return isoDate(new Date()); }
export function priceAt(it, iso) {
  const cur = priceEntryAt(it, iso);
  return cur ? { price: num_(cur.price), price2: num_(cur.price2), entry: cur } : { price: num_(it.price), price2: num_(it.price2), entry: null };
}
export const plannedPrices = (it, iso = todayIso()) => plannedAt(it, iso);
export function setPriceEntry(it, entry) {
  it.price_history = [...priceHist(it).filter((e) => e.valid_from !== entry.valid_from), entry].sort((a, b) => a.valid_from.localeCompare(b.valid_from));
}
export function syncPrice(it, iso = todayIso()) { const p = priceAt(it, iso); if (p.entry) { it.price = p.price; it.price2 = p.price2; } }

/** Reason why the restaurant is closed on day d ("Ruhetag", note of the special day, "geschlossen"), or "". */
export function closedReason(settings, d) {
  const iso = isoDate(d);
  const sp = (settings.special_days || []).find((x) => x.date === iso);
  if (sp) return sp.closed || !specialIntervals(sp).length ? (sp.note || "geschlossen") : "";
  const ivs = ((settings.opening_hours || {})[String((d.getDay() + 6) % 7)] || []).filter((iv) => iv.open && iv.close);
  return ivs.length ? "" : "Ruhetag";
}
export function specialIntervals(x) {
  if ((x.intervals || []).length) return x.intervals.filter((iv) => iv.open && iv.close);
  return x.open && x.close ? [{ open: x.open, close: x.close }] : [];
}
export function hoursPhrase(ivs) {
  const p = ivs.map((iv) => `${iv.open} bis ${iv.close}`);
  return p.length < 3 ? p.join(" und ") : p.slice(0, -1).join(", ") + " und " + p.at(-1);
}
export function isoDate(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
/** Does an event switch TVs on / off (any group)? */
export function evPower(e) {
  const pg = e.target_default ? [e.target_default.power, ...(e.targets || []).map((r) => r.power)].filter(Boolean)
    : e.power_groups && Object.keys(e.power_groups).length ? Object.values(e.power_groups) : (e.power_on ? ["on"] : []);
  return { on: pg.includes("on"), off: pg.includes("off") };
}
/** Total length of an event in days (open-ended events count as endless). */
export function eventSpan(e) {
  if (!e.date_from || !e.date_to) return 1e6;
  return Math.round((new Date(e.date_to + "T12:00") - new Date(e.date_from + "T12:00")) / 86400000) + 1;
}
export function occursOn(e, d) {
  const iso = isoDate(d);
  if (e.date_from && iso < e.date_from) return false;
  if (e.date_to && iso > e.date_to) return false;
  const wd = (d.getDay() + 6) % 7;
  if ((e.weekdays || []).length && !e.weekdays.map(Number).includes(wd)) return false;
  return true;
}
export function parseCsv(txt) {
  const delim = (txt.split("\n")[0].match(/;/g) || []).length >= (txt.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) {
      if (c === '"' && txt[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur.replace(/\r$/, "")); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
