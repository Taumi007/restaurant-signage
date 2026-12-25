// Direktdruck: Seiten der Druckkarte im Browser rastern, als PDF zusammenstellen und an Home Assistant schicken
// (der schickt sie per IPP an den Drucker). Außerdem Papiersorten/Fächer mit deutschen Namen.
import htmlToImage from "./vendor/html-to-image.js";

const PX_PER_MM = 96 / 25.4;

// ------------------------------------------------------------------ fonts

const fontCache = new Map();
async function dataUrl(url) {
  if (!fontCache.has(url)) {
    fontCache.set(url, fetch(url).then((r) => (r.ok ? r.blob() : null)).then((b) => b && new Promise((res) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = () => res(null);
      fr.readAsDataURL(b);
    })).catch(() => null));
  }
  return fontCache.get(url);
}

/** @font-face rules (als data:-URLs) für die Schriften, die in den Seiten vorkommen. */
export async function fontCss(fonts, pages) {
  const used = new Set();
  for (const p of pages) {
    for (const n of [p, ...p.querySelectorAll("*")]) {
      for (const f of getComputedStyle(n).fontFamily.split(",")) used.add(f.trim().replace(/^["']|["']$/g, "").toLowerCase());
    }
  }
  const rules = await Promise.all((fonts || []).filter((f) => f.url && used.has(String(f.family).toLowerCase())).map(async (f) => {
    const src = await dataUrl(f.url);
    return src ? `@font-face{font-family:"${f.family}";src:url(${src});font-weight:${f.weight || "normal"};font-style:${f.style || "normal"}}` : "";
  }));
  return rules.join("\n");
}

// ------------------------------------------------------------------ raster + PDF

/** Eine Seite (DOM-Knoten, Größe in mm) in der gewünschten Auflösung als Canvas. */
export async function rasterPage(node, wMm, hMm, dpi, fontEmbedCSS) {
  const width = wMm * PX_PER_MM, height = hMm * PX_PER_MM;
  return htmlToImage.toCanvas(node, {
    width, height, pixelRatio: dpi / 96, backgroundColor: "#ffffff", fontEmbedCSS, cacheBust: false,
    style: { zoom: "1", transform: "none", margin: "0", boxShadow: "none", outline: "none" },
    filter: (n) => !(n.classList && (n.classList.contains("rz") || n.classList.contains("guide") || n.classList.contains("fold")
      || n.classList.contains("pnum") || n.classList.contains("ph"))),
  });
}

const enc = new TextEncoder();

/** PDF aus JPEG-Seiten (jede Seite ein Bild in voller Seitengröße). */
export function pdfFromJpegs(pages, wMm, hMm, title = "") {
  const W = (wMm * 72) / 25.4, H = (hMm * 72) / 25.4, f = (v) => v.toFixed(2);
  const parts = [], offsets = [];
  let size = 0;
  const push = (x) => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (n, body) => { offsets[n] = size; push(`${n} 0 obj\n`); body(); push("\nendobj\n"); };
  push("%PDF-1.4\n%"); push(new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // Binär-Markierung
  const n = pages.length, kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  const pdfStr = (s) => "(" + String(s).replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7e]/g, "?") + ")";
  obj(1, () => push(`<< /Type /Catalog /Pages 2 0 R >>`));
  obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`));
  pages.forEach((pg, i) => {
    const po = 3 + i * 3, co = po + 1, io = po + 2;
    const content = `q ${f(W)} 0 0 ${f(H)} 0 0 cm /Im0 Do Q`;
    obj(po, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(W)} ${f(H)}] /Resources << /XObject << /Im0 ${io} 0 R >> >> /Contents ${co} 0 R >>`));
    obj(co, () => { push(`<< /Length ${content.length} >>\nstream\n`); push(content); push("\nendstream"); });
    obj(io, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${pg.w} /Height ${pg.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpeg.length} >>\nstream\n`);
      push(pg.jpeg); push("\nendstream");
    });
  });
  const info = 3 + n * 3;
  obj(info, () => push(`<< /Title ${pdfStr(title)} /Producer (Restaurant Signage) >>`));
  const xref = size;
  let x = `xref\n0 ${info + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= info; i++) x += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  push(x + `trailer\n<< /Size ${info + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

async function canvasJpeg(c, q = 0.92) {
  const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", q));
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
}

/** Alle Seiten rastern -> PDF-Blob. onProgress(i, n); shouldStop() bricht ab (null). */
export async function buildPdf(pageNodes, { wMm, hMm, dpi = 300, quality = 0.92, fonts = [], title = "", onProgress, shouldStop } = {}) {
  if (document.fonts) await document.fonts.ready;
  const css = await fontCss(fonts, pageNodes);
  const out = [];
  for (let i = 0; i < pageNodes.length; i++) {
    if (shouldStop && shouldStop()) return null;
    if (onProgress) onProgress(i, pageNodes.length);
    const c = await rasterPage(pageNodes[i], wMm, hMm, dpi, css);
    out.push(await canvasJpeg(c, quality));
    c.width = c.height = 0; // Speicher freigeben
  }
  if (onProgress) onProgress(pageNodes.length, pageNodes.length);
  return pdfFromJpegs(out, wMm, hMm, title);
}

// ------------------------------------------------------------------ names for the printer's keywords

const MEDIA_TYPE_DE = {
  stationery: "Normalpapier", "stationery-lightweight": "Leichtes Papier", "stationery-heavyweight": "Schweres Papier",
  "stationery-coated": "Gestrichenes Papier", "stationery-letterhead": "Briefpapier", "stationery-preprinted": "Vorgedruckt",
  "stationery-prepunched": "Vorgelocht", "stationery-colored": "Farbiges Papier", "stationery-recycled": "Recyclingpapier",
  "stationery-inkjet": "Inkjet-Papier", "stationery-bond": "Bond", cardstock: "Karton", labels: "Etiketten",
  envelope: "Umschlag", transparency: "Folie", "photographic-glossy": "Foto glänzend", "photographic-semi-gloss": "Foto seidenmatt",
  "photographic-matte": "Foto matt", "photographic-high-gloss": "Foto hochglänzend", photographic: "Fotopapier",
  "com.hp.ecosmart-lite": "HP EcoSMART Lite", "com.hp.recycled": "Recyclingpapier", "com.hp.bond": "Bond",
  "com.hp.rough": "Raues Papier", "com.hp.colored": "Farbiges Papier", "com.hp.letterhead": "Briefpapier",
  "com.hp.preprinted": "Vorgedruckt", "com.hp.prepunched": "Vorgelocht", "com.hp.film-opaque": "Folie (opak)",
  "com.hp.matte-brochure": "Broschüre matt", "com.hp.glossy-brochure": "Broschüre glänzend",
};
const SOURCE_DE = {
  auto: "Automatisch", main: "Hauptfach", manual: "Manuelle Zufuhr", "by-pass-tray": "Mehrzweckfach / Einzelblatt",
  alternate: "Zusatzfach", "large-capacity": "Großraumfach", bottom: "Unteres Fach", top: "Oberes Fach",
};

/** Deutscher Name einer Papiersorte (IPP media-type), z. B. com.hp.heavy-111-130gsm -> „Schwer 111–130 g“. */
export function mediaTypeLabel(k) {
  if (!k) return "";
  if (MEDIA_TYPE_DE[k]) return MEDIA_TYPE_DE[k];
  const m = /^com\.hp\.(.*?)-?(\d+)-(\d+)gsm$/.exec(k);
  if (m) {
    const words = { light: "Leicht", "intermediate": "Mittel", mid: "Mittel", midweight: "Mittelschwer", heavy: "Schwer", "extra-heavy": "Extra schwer",
      "heavy-glossy": "Schwer glänzend", "extra-heavy-glossy": "Extra schwer glänzend", "midweight-glossy": "Mittelschwer glänzend",
      "light-glossy": "Leicht glänzend", cardstock: "Karton", "cardstock-glossy": "Karton glänzend", "heavy-rough": "Schwer rau", "heavy-paperboard": "Karton" };
    return `${words[m[1]] || m[1].replace(/-/g, " ")} ${m[2]}–${m[3]} g`;
  }
  return k.replace(/^com\.\w+\./, "").replace(/-/g, " ");
}
export function sourceLabel(k) {
  if (!k) return "";
  if (SOURCE_DE[k]) return SOURCE_DE[k];
  const m = /^tray-(\d+)$/.exec(k);
  return m ? `Fach ${m[1]}` : k.replace(/-/g, " ");
}
export const SIDES_DE = { "one-sided": "Einseitig", "two-sided-long-edge": "Beidseitig (lange Kante)", "two-sided-short-edge": "Beidseitig (kurze Kante)" };
export const COLOR_DE = { color: "Farbe", monochrome: "Schwarz-Weiß", auto: "Automatisch" };

const REASONS_DE = {
  "media-empty": "Papier leer", "media-needed": "Papier einlegen", "media-jam": "Papierstau", "media-low": "Papier geht zur Neige",
  "toner-empty": "Toner leer", "toner-low": "Toner fast leer", "marker-supply-empty": "Toner leer", "marker-supply-low": "Toner fast leer",
  "door-open": "Klappe offen", "cover-open": "Abdeckung offen", "input-tray-missing": "Papierfach fehlt", "output-area-full": "Ausgabefach voll",
  offline: "offline", paused: "angehalten", shutdown: "ausgeschaltet", "connecting-to-device": "verbindet", "other": "Störung",
};
/** printer-state-reasons -> [{text, level: error|warning|report}] (ohne „none“). */
export function stateReasons(list) {
  return (list || []).filter((r) => r && r !== "none").map((r) => {
    const m = /^(.*?)(?:-(error|warning|report))?$/.exec(r);
    const base = m[1], level = m[2] || "error";
    const key = Object.keys(REASONS_DE).find((k) => base === k || base.startsWith(k + "-"));
    return { text: key ? REASONS_DE[key] : base.replace(/-/g, " "), level, raw: r };
  }).filter((r) => r.level !== "report");
}
export const STATE_DE = { 3: "bereit", 4: "druckt gerade", 5: "gestoppt" };
