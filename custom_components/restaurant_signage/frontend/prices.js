// Preise im Frontend (Signage-Oberfläche und Druckkarten) – gleiche Regeln wie prices.py / engine.format_price
export const num_ = (v) => (v === null || v === undefined || v === "" ? null : Number(String(v).replace(",", ".")));

/** Gültige Preisversionen (valid_from = JJJJ-MM-TT), nach Datum sortiert. */
export function priceHist(it) {
  return [...((it && it.price_history) || [])].filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(String(e.valid_from)))
    .sort((a, b) => String(a.valid_from).localeCompare(String(b.valid_from)));
}
/** Preisversion, die am Tag iso gilt (null = keine, dann gelten price/price2 am Produkt). */
export function priceEntryAt(it, iso) {
  let cur = null;
  for (const e of priceHist(it)) if (e.valid_from <= iso) cur = e;
  return cur;
}
/** Geplante Preisversionen nach dem Tag iso. */
export const plannedPrices = (it, iso) => priceHist(it).filter((e) => e.valid_from > iso);

/** Zahl nach den Einstellungen (Nachkommastellen, Dezimaltrennzeichen), ohne Währung. */
export function formatNumber(v, s) {
  if (v === null || v === undefined || v === "") return "";
  const n = Number(String(v).replace(",", "."));
  if (isNaN(n)) return String(v);
  const t = n.toFixed(Number(s.decimals ?? 2));
  return (s.decimal_separator || ",") === "," ? t.replace(".", ",") : t;
}
/** Preis mit Währung (falls in den Einstellungen gesetzt). */
export function formatPrice(v, s) {
  const t = formatNumber(v, s);
  if (!t || !s.currency) return t;
  return s.currency_position === "before" ? `${s.currency} ${t}` : `${t} ${s.currency}`;
}
/** Wort vor dem Preis bei „Preis ab“ (z. B. verschiedene Sorten). */
export const PRICE_FROM = { de: "ab", en: "from" };
