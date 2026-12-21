// Restaurant Signage – Druckkarten-Editor: Hilfen für Seitenleiste, Farben, Druck, Vorlagen und Startseite (Ordner).
// Ohne eigenen Zustand außer den gemeinsamen Objekten (DATA, DOCS, S …); der Editor selbst steht in print-editor.js.
import { mediaTypeLabel, sourceLabel, SIDES_DE, COLOR_DE, stateReasons, STATE_DE } from "./print-direct.js";
import { usedTags, tagKey } from "./tags.js";
import { doc, S, DATA, esc, ROLES, active, seasonal, oAttr, today, fmtN, clone, TPL_KEYS, PRESETS, DOCS, pending, wNum } from "./print-model.js";
import { tentTag, tentText, TENT, tentSfs, BOX, HL } from "./print-blocks.js";
import { MEDIA_URL } from "./urls.js";

export const PXMM = 96 / 25.4;
export function findEl(bid, eid) { const b = doc().blocks.find((x) => x.id === bid); return [b, b && b.els && b.els.find((x) => x.id === eid)]; }
export function syncZoom() {
  document.getElementById("pages").style.setProperty("--z", S.zoom);
  document.getElementById("zoom").value = S.zoom;
  document.getElementById("zoomVal").textContent = Math.round(S.zoom * 100) + " %";
}
export const elIcon = (e) => e.k === "img" ? "i-img" : e.k === "qr" ? "i-qr" : "i-text";
export const num = (k, v, step = 0.5, extra = "") => `<input type="number" step="${step}" data-k="${k}" value="${v ?? ""}" ${extra}>`;
// Farbe exakt eingeben: Hex (#005737) oder RGB (0, 87, 55) – unabhängig vom Farbwähler des Systems
export function parseColor(str) {
  const t = String(str || "").trim();
  let m = t.match(/^#?([0-9a-f]{6})$/i);
  if (m) return "#" + m[1].toLowerCase();
  m = t.match(/^#?([0-9a-f]{3})$/i);
  if (m) return "#" + m[1].toLowerCase().split("").map((c) => c + c).join("");
  m = t.match(/^(?:rgb\()?\s*(\d{1,3})\s*[,; ]\s*(\d{1,3})\s*[,; ]\s*(\d{1,3})\s*\)?$/i);
  if (m && m.slice(1).every((x) => +x <= 255)) return "#" + m.slice(1).map((x) => (+x).toString(16).padStart(2, "0")).join("");
  return null;
}
// nur helle Hintergründe werden in der dunklen Vorschau abgedunkelt (dunkle Farben bleiben farbecht)
export const isLight = (hex) => { const c = parseColor(hex); if (!c) return false; const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45; };
export const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");
export function hexRow(k, hex) {
  const pal = (DATA.settings.palette || []).filter((p) => parseColor(p.color));
  return `<div class="colrow" style="margin-top:6px"><input type="text" data-hex="${k}" value="${hex}" placeholder="#005737 oder 0, 87, 55" title="Hex oder RGB (sRGB) eingeben, Enter übernimmt" style="font-variant-numeric:tabular-nums"></div>
    <div class="hint" style="margin:3px 0 0" data-rgb="${k}">RGB ${rgbOf(hex)}</div>
    ${pal.length ? `<div class="btns" style="margin:6px 0 0">${pal.map((p) => `<button class="btn sm" data-sw="${k}" data-v="${parseColor(p.color)}" title="${esc(p.name || "")} ${parseColor(p.color)}"><span class="sw" style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${parseColor(p.color)}"></span>${esc(p.name || p.color)}</button>`).join("")}</div>` : ""}`;
}
export function colorPick(k, v) {
  const custom = !ROLES[v], hex = custom ? v : ROLES[v][1];
  return `<div class="colrow"><select data-k="${k}" data-color>${Object.entries(ROLES).map(([r, [n]]) => `<option value="${r}"${r === v ? " selected" : ""}>${n}</option>`).join("")}<option value="custom"${custom ? " selected" : ""}>Eigene Farbe …</option></select>
    <input type="color" data-k="${k}" value="${hex}" title="Eigene Farbe wählen"></div>${custom ? hexRow(k, hex) : ""}`;
}
// aufgeklappte Abschnitte der Seitenleiste (gemerkt im Browser)
export const SECS = new Set();
const FIELDISH = ".f,.f2,.f3,.f4,.chk,.colrow,.plist";
function addIcon(h, txt) {
  let ic = h.querySelector(":scope > .ii");
  if (!ic) { ic = document.createElement("span"); ic.className = "ii"; ic.innerHTML = `<svg class="i s"><use href="#i-info"/></svg>`; h.appendChild(ic); }
  ic.dataset.tip = ic.dataset.tip ? ic.dataset.tip + "\n\n" + txt : txt;
}
export function tidy(root) {
  root.querySelectorAll("p.hint:not(.keep)").forEach((p) => {
    const txt = p.textContent.trim().replace(/\s+/g, " ");
    if (!txt) return;
    let t = p.previousElementSibling;
    if (p.classList.contains("top")) t = root.querySelector("h3");
    else if (t && t.matches(FIELDISH)) { t.dataset.tip = t.dataset.tip ? t.dataset.tip + "\n\n" + txt : txt; t.classList.add("tipf"); p.remove(); return; }
    else { while (t && !/^H[34]$/.test(t.tagName)) t = t.previousElementSibling; }
    if (!t) return; // keine passende Stelle: Text bleibt stehen
    addIcon(t, txt); p.remove();
  });
  let cur = null;
  for (const el of [...root.children]) {
    if (el.tagName === "H4") {
      const key = el.textContent.trim(), dt = document.createElement("details"), sm = document.createElement("summary");
      dt.className = "sec"; dt.dataset.sec = key; dt.open = !SECS.has(key);
      el.replaceWith(dt); sm.appendChild(el); dt.appendChild(sm); cur = dt;
      dt.addEventListener("toggle", () => {
        if (dt.open) SECS.delete(key); else SECS.add(key);
        try { localStorage.setItem("signage-print-secs", JSON.stringify([...SECS])); } catch (e) { /* egal */ }
      });
      sm.addEventListener("click", (ev) => { if (ev.target.closest(".ii")) ev.preventDefault(); });
      continue;
    }
    if (el.tagName === "H3" || el.classList.contains("endsec")) { cur = null; continue; }
    if (cur) cur.appendChild(el);
  }
}
export const catOptions = (cur) => DATA.categories.slice().sort((a, c) => (a.sort ?? 0) - (c.sort ?? 0))
  .map((c) => `<option value="${c.id}"${c.id === cur ? " selected" : ""}>${esc(c.name)}</option>`).join("");
export function itemOptions(cur, placeholder) {
  const cats = DATA.categories.slice().sort((a, c) => (a.sort ?? 0) - (c.sort ?? 0));
  const groups = cats.map((c) => {
    const its = DATA.items.filter((i) => i.category === c.id).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    return its.length ? `<optgroup label="${esc(c.name)}">${its.map((i) => `<option value="${i.id}"${i.id === cur ? " selected" : ""}>${esc(i.name)}${i.show_on === "tv" ? " (nur Fernseher)" : !active(i) ? " (inaktiv)" : seasonal(i) ? " (Saison)" : i.no_list ? " (nicht auf Speisekarte)" : ""}</option>`).join("")}</optgroup>` : "";
  }).join("");
  return (placeholder ? `<option value="">${placeholder}</option>` : "") + groups;
}
export function tentPanel(b) {
  const keys = new Map();
  for (const u of usedTags(DATA.items)) keys.set(u.key, u.t);
  for (const k of Object.keys((DATA.settings && DATA.settings.tag_styles) || {})) if (!keys.has(k)) keys.set(k, k);
  const cur = b.ttag ? tagKey(b.ttag) : "", st = tentTag(b);
  const opts = [["", "– kein Tag (nur Freitext) –"], ...[...keys].sort((a, c) => a[1].localeCompare(c[1], "de"))];
  let h = `<label class="f"><span>Tag als Basis (optional)</span><select data-k="b.ttag">${opts.map(([k, n]) => `<option value="${esc(k ? keys.get(k) : "")}"${k === cur ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
  const ph = [tentText({ ...b, text: {} }, "de"), b.ttag ? tentText({ ...b, text: {} }, "en") : ""];
  h += `<div class="f2"><label class="f"><span>Text DE</span><input type="text" data-k="b.text.de" placeholder="${esc(ph[0])}" value="${esc(b.text?.de || "")}"></label>
    <label class="f"><span>Text EN</span><input type="text" data-k="b.text.en" placeholder="${esc(ph[1] || "wie DE")}" value="${esc(b.text?.en || "")}"></label></div>`;
  if (b.ttag) h += `<p class="hint" style="margin-top:-4px">Leer = Name des Tags (Englisch aus den Tag-Einstellungen). Freitext überschreibt ihn (ohne englischen Freitext gilt der deutsche auch für EN).</p>`;
  h += `<label class="chk"><input type="checkbox" data-k="b.bi"${b.bi ? " checked" : ""}>Zweisprachig: zweite Zeile in der anderen Sprache</label>`;
  if (b.bi) h += `<p class="hint" style="margin-top:-4px">Ansicht Deutsch: oben DE, darunter EN. Ansicht Englisch: oben EN, darunter DE.</p>`;
  else h += `<div class="f2"><label class="f"><span>Zweite Zeile DE</span><textarea rows="2" data-k="b.sub.de">${esc(b.sub?.de || "")}</textarea></label>
    <label class="f"><span>Zweite Zeile EN</span><textarea rows="2" data-k="b.sub.en" placeholder="wie DE">${esc(b.sub?.en || "")}</textarea></label></div>`;
  h += `<div class="f2"><label class="f"><span>Schrift Text (pt)</span>${num("b.tfs", b.tfs ?? TENT.tfs, 1)}</label><label class="f"><span>${b.bi ? "Zweite Sprache" : "Zweite Zeile"} (pt)</span>${num("b.sfs", tentSfs(b), 1)}</label></div>`;
  h += `<label class="f"><span>Farbe</span>${colorPick("b.tcol", b.tcol || "green")}</label>`;
  if (b.ttag && st.color) h += `<label class="chk"><input type="checkbox" data-k="b.tagcol"${b.tagcol ? " checked" : ""}>Farbe des Tags verwenden</label>`;
  if (b.ttag && st.path) h += `<label class="chk"><input type="checkbox" data-k="b.icon"${b.icon ? " checked" : ""}>Symbol des Tags vor dem Text</label>`;
  h += `<h4>Karte</h4><div class="f2"><label class="f"><span>Breite (mm)</span>${num("b.cw", b.cw ?? TENT.cw, 1)}</label><label class="f"><span>Höhe gesamt (mm)</span>${num("b.ch", b.ch ?? TENT.ch, 1)}</label></div>`;
  h += `<label class="chk"><input type="checkbox" data-k="b.nocut"${b.nocut ? " checked" : ""}>Ohne Schnittlinie (z. B. bei vorgeschnittenem Papier)</label>`;
  h += `<p class="hint">In der Mitte falten, Falz nach oben aufstellen. Die obere Hälfte steht auf dem Kopf, damit beide Seiten richtig lesbar sind. Die kurzen Striche links und rechts markieren den Falz; die gestrichelte Linie zeigt ihn nur in der Vorschau.</p>`;
  return h;
}
export function imBlock(scope, v, dflt) {
  const ph = (k) => dflt[k] != null ? String(dflt[k]) : "Textstil";
  const f = (k, n) => `<label class="f"><span>${n}</span><input type="number" step="0.1" min="0" data-o="${scope}:im.${k}" value="${v[k] ?? ""}" placeholder="${k === "g" && dflt[k] == null ? "0" : ph(k)}"></label>`;
  return `<h4>Abstand je Produkt (mm)</h4><div class="f3">${f("t", "Vor")}${f("b", "Nach")}${f("g", "Zwischen")}</div>
    <p class="hint" style="margin-top:-4px">„Vor“/„Nach“: fester Abstand über und unter jedem Produkt – gleich, ob es eine Beschreibung hat oder nicht. „Zwischen“: zusätzlicher leerer Bereich nur zwischen zwei Produkten (nicht vor dem ersten, nicht nach dem letzten). ${scope === "d" ? "Gilt für Gerichte, Preislisten und Weine; leer = Abstände aus den Textstilen." : "Leer = Standard aus „Dokument“ bzw. Textstile."}</p>`;
}
// Block-Abstände; leere Felder zeigen grau den Dokument-Standard
export function boxSec(sc, o, title) {
  const dflt = doc().box || {};
  return `<h4>${title}</h4>` + boxFields(sc, o.box || {}, Object.fromEntries(BOX.map(([k]) => [k, String(dflt[k] ?? 0)])));
}
// gemeinsame Felder für Block und Vorlage
export function hlOpts(sc, o) {
  const attr = (k) => oAttr(sc, k);
  const v = (k) => o[k] ?? "";
  const sel = (k, opts) => { const cv = String(o[k] ?? HL[k]) === "alt" ? "altL" : String(o[k] ?? HL[k]); return `<select ${attr(k)}>${opts.map(([x, l]) => `<option value="${x}"${cv === x ? " selected" : ""}>${l}</option>`).join("")}</select>`; };
  const nm = (k, step) => `<input type="number" step="${step}" min="0" ${attr(k)} value="${v(k)}" placeholder="${HL[k]}">`;
  const col = (k) => `<input type="text" ${attr(k)} value="${v(k)}" placeholder="${HL[k]}" style="font-variant-numeric:tabular-nums">`;
  return `<div class="f2"><label class="f"><span>Foto</span>${sel("side", [["L", "Links"], ["R", "Rechts"], ["T", "Oben"], ["altL", "Abwechselnd – links zuerst"], ["altR", "Abwechselnd – rechts zuerst"]])}</label><label class="f"><span>Fotoanteil (%)</span>${nm("iw", 1)}</label></div>
    <p class="hint">Anteil des Fotos an der Breite – bei „Foto oben“ an der Höhe je Produkt.</p>
    <div class="f2"><label class="f"><span>Höhe je Produkt (mm)</span>${nm("rh", 1)}</label><label class="f"><span>Abstand dazwischen (mm)</span>${nm("gap", 0.5)}</label></div>
    <div class="f2"><label class="f"><span>Hintergrund (Hex)</span>${col("bg")}</label><label class="f"><span>Akzent (Hex)</span>${col("ac")}</label></div>
    <h4>Schriftgrößen (pt)</h4>
    <div class="f4"><label class="f"><span>Kategorie</span>${nm("fsC", 0.5)}</label><label class="f"><span>Name</span>${nm("fs", 0.5)}</label><label class="f"><span>Beschreibung</span>${nm("fsD", 0.5)}</label><label class="f"><span>Preis</span>${nm("fsP", 0.5)}</label></div>
    <div class="f4"><label class="f"><span>Tags</span>${nm("fsT", 0.5)}</label></div>
    <p class="hint" style="margin-top:-4px">Schriftarten aus den Textstilen (Überschriften, Beschreibungen, Preise).</p>
    <label class="chk"><input type="checkbox" ${attr("noCat")}${o.noCat ? " checked" : ""}>Kategoriezeile über dem Namen ausblenden</label>
    <label class="chk"><input type="checkbox" ${attr("noTags")}${o.noTags ? " checked" : ""}>Tags ausblenden</label>
    <label class="chk"><input type="checkbox" ${attr("noFade")}${o.noFade ? " checked" : ""}>Ohne Verlauf vom Foto zum Hintergrund (harte Kante)</label>`;
}
export const delBtn = (dup) => `<div class="btns endsec" style="margin-top:12px">${dup ? `<button class="btn sm" data-act="dupBlock"><svg class="i s"><use href="#i-copy"/></svg>Duplizieren</button>` : ""}<button class="btn sm" data-act="del"><svg class="i s"><use href="#i-trash"/></svg>Entfernen</button></div>`;
export const DIRECT_DEFAULT = { copies: 1, sides: "one-sided", color: "color", media_type: "stationery", media_source: "auto" };
export const DIRECT_KEYS = Object.keys(DIRECT_DEFAULT);
export const FALLBACK = {
  "media-type-supported": ["stationery", "stationery-lightweight", "stationery-heavyweight", "cardstock", "photographic-glossy", "photographic-semi-gloss", "photographic-matte", "labels", "envelope"],
  "media-source-supported": ["auto", "tray-1", "tray-2", "manual"],
  "sides-supported": ["one-sided", "two-sided-long-edge", "two-sided-short-edge"],
  "print-color-mode-supported": ["color", "monochrome"],
};
const ymd = () => today();
export const docFileName = (d) => `${ymd()} ${d.name}${S.lang === "en" ? " (EN)" : ""}`.replace(/[\\/:*?"<>|]+/g, "-");
export const LABEL = { media_type: mediaTypeLabel, media_source: sourceLabel, sides: (v) => SIDES_DE[v] || v, color: (v) => COLOR_DE[v] || v };
export const SUPKEY = { media_type: "media-type-supported", media_source: "media-source-supported", sides: "sides-supported", color: "print-color-mode-supported" };
export function printerState(info) {
  if (!info) return { cls: "", html: "Drucker wird abgefragt …" };
  if (info.error) return { cls: "err", html: `<b>Drucker nicht erreichbar</b>${esc(info.error)}` };
  const p = info.printer || {}, rs = stateReasons(p["printer-state-reasons"]);
  const errs = rs.filter((r) => r.level === "error"), warns = rs.filter((r) => r.level === "warning");
  const name = p["printer-make-and-model"] || p["printer-name"] || "Drucker";
  const st = STATE_DE[p["printer-state"]] || "";
  const lines = [...errs, ...warns].map((r) => esc(r.text)).join(" · ");
  return { cls: errs.length || p["printer-is-accepting-jobs"] === false ? "err" : warns.length ? "warn" : "", html: `<b>${esc(name)}${st ? ` – ${esc(st)}` : ""}</b>${lines || "Keine Störung gemeldet."}` };
}
// A4/Letter/Legal sind die größten Formate des Druckers
export const fitsPrinter = (d) => Math.min(d.w, d.h) <= 216.5 && Math.max(d.w, d.h) <= 356.5;
export function setPath(obj, path, v) {
  const ks = path.split(".");
  let o = obj;
  for (const k of ks.slice(0, -1)) o = o[k] = o[k] || {};
  const last = ks[ks.length - 1];
  if (v === "" || v === false) delete o[last]; else o[last] = v;
}
// Vorlage auf alle Blöcke einer Art anwenden. Blöcke, die von der bisherigen Vorlage abweichen (manuell
// eingestellt, z. B. engere Abstände bei Pizza), werden nur nach ausdrücklicher Bestätigung je Einstellung geändert.
export const TPL_LABEL = { box: "Block-Abstände", im: "Abstand je Produkt", desc: "Beschreibungen", flow: "Umbruch", sub: "Kategorie-Untertitel", subPos: "Untertitel-Position",
  bold: "Namen fett", tagx: "Ausgeblendete Tags", tpos: "Position der Tags", bottom: "Am Ende ausrichten", half: "Breite", rh: "Höhe je Produkt", bg: "Hintergrund", ac: "Akzent",
  side: "Foto-Seite", iw: "Fotobreite", fs: "Schriftgröße Name", fsC: "Schriftgröße Kategorie", fsD: "Schriftgröße Beschreibung", fsP: "Schriftgröße Preis", noCat: "Kategoriezeile ausblenden", noTags: "Tags ausblenden", noFade: "Ohne Verlauf", gap: "Abstand dazwischen", noAlg: "Allergene ausgeblendet" };
const BOXN = { mt: "außen oben", mr: "außen rechts", mb: "außen unten", ml: "außen links", pt: "innen oben", pr: "innen rechts", pb: "innen unten", pl: "innen links", t: "vor", b: "nach", g: "zwischen" };
export const tplVal = (v) => v === undefined || v === "" ? "Standard" : v === true ? "ja" : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? (Object.entries(v).map(([k, x]) => `${BOXN[k] || k} ${fmtN(x)}`).join(", ") || "Standard") : String(v).replace(".", ",");
export const tplNorm = (v) => v === undefined || v === "" || v === false || (typeof v === "object" && v && !Object.keys(v).length) ? null : v;
export const sameV = (a, b) => JSON.stringify(tplNorm(a)) === JSON.stringify(tplNorm(b));
export function boxFields(scope, vals, ph) {
  const inp = (k) => `<input type="number" step="0.1" data-o="${scope}:box.${k}" value="${vals[k] ?? ""}"${ph[k] !== undefined ? ` placeholder="${ph[k]}"` : ""}>`;
  const row = (t, ks) => `<div class="hint" style="margin:6px 0 2px">${t}</div><div class="f4">${ks.map(([k, n]) => `<label class="f"><span>${n}</span>${inp(k)}</label>`).join("")}</div>`;
  return row("Außenabstand (margin)", BOX.slice(0, 4)) + row("Innenabstand (padding)", BOX.slice(4));
}
export const insertAt = () => { const a = doc().blocks; return S.sel ? a.findIndex((x) => x.id === S.sel) + 1 : a.length; };
// ---------- Format übertragen ----------
// Text-Elemente: Schrift, Größe, Farbe, Laufweite, Ausrichtung, Großbuchstaben.
// Blöcke gleicher Art: alle Gestaltungs-Einstellungen (wie Vorlagen); andere Art: Abstände (Rahmen, Abstand je Produkt).
export const EL_FMT = ["sty", "fs", "font", "color", "ls", "lh", "align", "upper"], BLK_ANY = ["box", "im"];
export function pickFmt() {
  const [b, e] = findEl(S.sel, S.el);
  if (e) return e.k === "img" ? null : { kind: "el", data: Object.fromEntries(EL_FMT.map((k) => [k, clone(e[k])])) };
  if (!b || ["break", "header"].includes(b.t)) return null;
  return { kind: "blk", t: b.t, data: Object.fromEntries(TPL_KEYS.filter((k) => b[k] !== undefined).map((k) => [k, clone(b[k])])) };
}
export function futureDates(n = 3) {
  const t = today(), set = new Set();
  for (const it of DATA.items) for (const e of it.price_history || []) if (e.valid_from > t) set.add(e.valid_from);
  return [...set].sort().slice(0, n);
}
export const docInfo = (d) => `${PRESETS[d.preset]?.n || "Eigenes Format"} · ${d.w} × ${d.h} mm${d.cols > 1 ? ` · ${d.cols} Spalten` : ""}`;
// Vorschaubilder der Übersicht: {Dokument-ID: Version}; Bild unter media/printthumbs/<id>.webp
export const PTHUMB = {};
export function thumb(d, maxW = 200, maxH = 150) {
  const f = Math.min(maxH / d.h, maxW / d.w), w = Math.round(d.w * f), h = Math.round(d.h * f);
  if (PTHUMB[d.id]) return `<img class="pg" loading="lazy" alt="" style="width:${w}px;height:${h}px" src="${MEDIA_URL}/printthumbs/${encodeURIComponent(d.id)}.webp?v=${PTHUMB[d.id]}">`;
  return `<div class="pg" style="width:${w}px;height:${h}px;grid-template-columns:repeat(${d.cols},1fr)">${"<i></i>".repeat(d.cols)}</div>`;
}
export const normF = (p) => String(p || "").split("/").map((x) => x.trim()).filter(Boolean).join("/");
export const fParent = (p) => { const i = p.lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i); };
export const fName = (p) => p.slice(p.lastIndexOf("/") + 1);
export const fLabel = (p) => normF(p).split("/").join(" › ");
export const ciCmp = (a, b) => a.localeCompare(b, "de", { sensitivity: "base", numeric: true });
export const docsIn = (path, deep) => Object.values(DOCS).filter((d) => normF(d.folder) === path || (deep && (!path || normF(d.folder).startsWith(path + "/"))));
export function setDocFolder(d, f) { f = normF(f); if (f) d.folder = f; else delete d.folder; pending.add(d.id); }
export const FOPEN_KEY = "signage-print-folders-open";
export const fopen = (() => { try { return JSON.parse(localStorage.getItem(FOPEN_KEY) || "{}"); } catch (e) { return {}; } })();
export const LAY = { wl: 290, wr: 340, cl: false, cr: false };
export function applyLayout() {
  const main = document.getElementById("main");
  main.style.setProperty("--wl", LAY.cl ? "38px" : LAY.wl + "px");
  main.style.setProperty("--wr", LAY.cr ? "38px" : LAY.wr + "px");
  document.getElementById("sideL").classList.toggle("cl", LAY.cl);
  document.getElementById("sideR").classList.toggle("cl", LAY.cr);
  try { localStorage.setItem("signage-print-layout", JSON.stringify(LAY)); } catch (e) { /* egal */ }
}
export const fontList = () => DATA.fonts.map((f) => ({ family: f.family, url: `${MEDIA_URL}/fonts/${f.file}`, weight: wNum(f.weight), style: f.style || "normal" }));
