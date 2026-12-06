// Tags der Produkte (z. B. scharf, vegan, alkoholfrei). Farbe, Symbol und englischer Text kommen aus den
// Einstellungen (settings.tag_styles, Schlüssel = Tag in Kleinbuchstaben) – nichts ist fest eingebaut.
// Symbole: Material Design Icons aus Home Assistant ("mdi:chili-hot"); die Zeichnung (path) wird mitgespeichert,
// damit Druck und Fernseher sie auch ohne Home Assistant darstellen können.

/** Tags eines Produkts als Liste (Feld „tags“: Text mit Komma/Strichpunkt oder Liste). */
export const tagList = (v) => (Array.isArray(v) ? v : String(v || "").split(/[,;]/)).map((t) => String(t).trim()).filter(Boolean);
export const tagKey = (t) => String(t || "").trim().toLowerCase();
/** Darstellung eines Tags: { color, icon, path, en } (leer = nichts festgelegt). */
export const tagStyle = (settings, t) => ((settings && settings.tag_styles) || {})[tagKey(t)] || {};
const cleanPath = (p) => String(p || "").replace(/[^0-9a-zA-Z .,-]/g, "");
/** Symbol als SVG-Text (für innerHTML), "" ohne Symbol. */
export const tagIconSvg = (st, cls = "ti") => st && st.path
  ? `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${cleanPath(st.path)}"/></svg>` : "";
/** Tags eines Produkts für die Fernseher ({tag_list} der Datenfelder) – gleich wie engine.tag_list. */
export function tagItems(item, settings) {
  const st = (settings && settings.tag_styles) || {}, seen = new Set(), out = [];
  for (const t of tagList(item && item.tags)) {
    const k = tagKey(t);
    if (seen.has(k)) continue;
    seen.add(k);
    const s = st[k] || {};
    out.push({ key: k, t, en: s.en || t, color: s.color || "", path: s.path || "" });
  }
  return out;
}
/** Alle Tags der Produkte: [{ key, t (Schreibweise), n (Anzahl) }], häufigste zuerst. */
export function usedTags(items) {
  const m = new Map();
  for (const it of items || []) for (const t of new Set(tagList(it.tags))) {
    const k = tagKey(t), o = m.get(k);
    m.set(k, { key: k, t: o ? o.t : t, n: (o ? o.n : 0) + 1 });
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.t.localeCompare(b.t, "de"));
}
/** Vorschläge für den Symbolwähler. */
export const TAG_ICON_HINTS = ["mdi:chili-mild", "mdi:chili-hot", "mdi:leaf", "mdi:sprout", "mdi:barley-off", "mdi:glass-cocktail-off", "mdi:fish", "mdi:cow", "mdi:pig", "mdi:star", "mdi:heart", "mdi:home"];
/** Zeichnung eines HA-Symbols holen (über <ha-icon>, nur innerhalb von Home Assistant). "" = nicht gefunden. */
export async function mdiPath(icon) {
  if (!icon || !customElements.get("ha-icon")) return "";
  const el = document.createElement("ha-icon");
  el.style.cssText = "position:fixed;left:-99px;top:-99px;width:24px;height:24px";
  el.icon = icon;
  document.body.appendChild(el);
  try {
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 75));
      const svg = el.shadowRoot && el.shadowRoot.querySelector("ha-svg-icon");
      const p = svg && (svg.path || (svg.shadowRoot && svg.shadowRoot.querySelector("path")?.getAttribute("d")));
      if (p) return p;
    }
    return "";
  } finally { el.remove(); }
}
