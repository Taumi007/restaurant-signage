// Restaurant Signage – Druckkarten-Editor: Blöcke als HTML (Kopf, Preislisten, Tabellen, Tischaufsteller, Highlights) und Seitenaufbau.
// Ohne eigenen Zustand außer den gemeinsamen Objekten (DATA, DOCS, S …); der Editor selbst steht in print-editor.js.
import { formatPrice, PRICE_FROM } from "./prices.js";
import { tagKey, tagStyle, tagList, tagIconSvg } from "./tags.js";
import { doc, ffCss, colorOf, tr, DATA, S, esc, oAttr, ROLES, swatch, fp, priceAt, fillVars, TX, PSET, algOn, algCodes } from "./print-model.js";

export const TYPES = {
  free: { n: "Freie Fläche (Logo, Texte, Bilder)", i: "i-cover" },
  header: { n: "Kopfbereich über alle Spalten", i: "i-headr" },
  dishes: { n: "Gerichte mit Beschreibung", i: "i-dish" },
  list: { n: "Preisliste (Größen automatisch)", i: "i-list" },
  wine: { n: "Wein mit Herkunft & Langtext", i: "i-wine" },
  rec: { n: "Empfehlung mit Produktpreis", i: "i-star" },
  hl: { n: "Highlight mit Produktfoto", i: "i-spot" },
  lay: { n: "Signage-Layout (Druck-Layout)", i: "i-lay" },
  note: { n: "Hinweistext", i: "i-note" },
  tent: { n: "Tischaufsteller-Karte (gefaltet)", i: "i-tent" },
  head: { n: "Zwischenüberschrift", i: "i-head" },
  break: { n: "Umbruch", i: "i-break" },
};
export const LISTS = ["dishes", "list", "wine"];
// Hinweise, Empfehlungen, Zwischenüberschriften: anderer Textstil (z. B. wie Gerichtenamen) und eigene Werte
export const TXT_T = ["rec", "note", "head"];
export function txtCss(b) {
  if (!b.tsty && !b.tfs && !b.tfont && !b.tcol) return "";
  const st = (b.tsty && doc().styles[b.tsty]) || {};
  const size = b.tfs || st.size, font = b.tfont || st.font, color = b.tcol || st.color;
  let css = "";
  if (font) { const [ff, fw, fst] = font.split("|"); css += `font-family:${ffCss(ff)};font-weight:${fw};font-style:${fst};`; }
  if (size) css += `font-size:${size}pt;`;
  if (color) css += `color:${colorOf(color)};`;
  if (b.tsty) css += `text-transform:${st.upper ? "uppercase" : "none"};letter-spacing:${st.ls || 0}em;`;
  return ` style="${css}"`;
}
function itemName(b, it) {
  let n = tr(it, "name");
  if (b.strip) n = n.replace(new RegExp("^" + b.strip.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s+", "i"), "");
  return n;
}
// ----- Tags (Kennzeichnungen neben dem Namen): im Dokument freigegeben (d.tags), im Block ausblendbar (b.tagx)
export const docTags = () => new Set((doc().tags || []).map(tagKey));
const tagLabels = (t) => [t, tagStyle(DATA.settings, t).en || ""].filter(Boolean).map((x) => x.toLowerCase());
const tagText = (t) => (S.lang === "en" && tagStyle(DATA.settings, t).en) || t;
// Tags, die neben dem Namen stehen: freigegeben, nicht ausgeblendet und nicht schon im Namen enthalten
function shownTags(b, it) {
  const allow = docTags(), ex = new Set((b.tagx || []).map(tagKey)), nm = tr(it, "name").toLowerCase(), seen = new Set();
  return tagList(it.tags).filter((t) => {
    const k = tagKey(t);
    if (seen.has(k) || !allow.has(k) || ex.has(k) || tagLabels(t).some((l) => nm.includes(l))) return false;
    seen.add(k); return true;
  });
}
// Position der Tags: Block (tpos) > Dokument (tagPos); "right" = rechtsbündig in der Namensspalte
const tagRight = (b) => (b.tpos || doc().tagPos) === "right";
function tagsHtml(b, it) {
  const h = shownTags(b, it).map((t) => {
    const st = tagStyle(DATA.settings, t);
    return `<span class="tag"${st.color ? ` style="color:${esc(st.color)}"` : ""}>${doc().tagIcons ? tagIconSvg(st) : ""}${esc(tagText(t))}</span>`;
  }).join("");
  return h && tagRight(b) ? `<span class="tgs">${h}</span>` : h;
}
// Name mit Tags: rechtsbündig stehen sie vorne (float), damit sie in der ersten Zeile rechts landen
export const nameTags = (b, it) => { const t = tagsHtml(b, it), n = esc(itemName(b, it)) + algHtml(b, it); return tagRight(b) ? t + n : n + t; };
// Allergen-Codes nach dem Namen (Druck-Einstellungen → Allergene, im Dokument überschreibbar; je Block ausblendbar)
function algHtml(b, it) {
  if (b.noAlg || !algOn(doc())) return "";
  const c = algCodes(it);
  if (!c.length) return "";
  return (PSET.alg || {}).fmt === "paren" ? `<span class="alg p">(${c.join(", ")})</span>` : `<span class="alg">${c.join(",")}</span>`;
}
// Beschreibung, die nur einen freigegebenen Tag wiederholt (z. B. „Alkoholfrei“), entfällt
export function descOf(b, it) {
  if (b.desc === "no") return "";
  const d = tr(it, "description"), allow = docTags();
  return d && tagList(it.tags).some((t) => allow.has(tagKey(t)) && tagLabels(t).includes(d.trim().toLowerCase())) ? "" : d;
}
// Beschreibung in Preislisten: eigene Schrift je Block (leer = Textstil „Beschreibungen“)
function dsStyle(b) {
  const o = b.ds || {}, st0 = [];
  if (o.size) st0.push(`font-size:${o.size}pt`);
  if (o.color) st0.push(`color:${colorOf(o.color)}`);
  if (o.bold) st0.push("font-weight:700");
  if (o.italic) st0.push("font-style:italic");
  if (o.indent != null && o.indent !== "") st0.push(`margin-left:${o.indent}mm`);
  if (o.top != null && o.top !== "" && b.dpos !== "inline") st0.push(`margin-top:${o.top}mm`);
  if (o.lh) st0.push(`line-height:${o.lh}`);
  if (o.upper) st0.push("text-transform:uppercase");
  return st0.length ? ` style="${st0.join(";")}"` : "";
}
function nameCell(b, it) {
  const tag = tagsHtml(b, it), d = descOf(b, it);
  const o = b.ds || {}, dw = b.dpos === "inline" && b.dwrap !== false
    ? ` data-dw="1" data-bi="${o.indent != null && o.indent !== "" ? +o.indent : 0}" data-bt="${o.top != null && o.top !== "" ? +o.top : ""}"` : "";
  const nm = esc(itemName(b, it)) + algHtml(b, it);
  return `<span class="nm${b.bold ? " b" : ""}">${tagRight(b) ? tag + nm : nm + tag}${d ? `<span class="ds${b.dpos === "inline" ? "" : " bl"}"${dw}${dsStyle(b)}>${esc(d)}</span>` : ""}</span>`;
}
// Spaltenlinien der Preisliste: Standard an, nur zwischen Preisspalten, Akzentfarbe, 0,4 pt, vom Spaltenkopf bis zur letzten Zeile
const VL0 = { on: true, mode: "prices", color: "green", w: 0.4, style: "solid", from: "head", ot: 0, ub: 0 };
const HC0 = "green"; // Standardfarbe der Spaltenköpfe
const vlOf = (b) => ({ ...VL0, ...Object.fromEntries(Object.entries(b.vl || {}).filter(([, v]) => v !== "" && v != null)) });
// Felder „Tabellen & Spaltenlinien“ (sc = "b" Block, "t" Vorlage)
export function ptFields(o, sc) {
  const attr = (k) => oAttr(sc, k);
  const v = vlOf(o), raw = o.vl || {}, cv = raw.color || "", custom = cv && !ROLES[cv], st = doc().styles.unit;
  const hc = o.hc || "", hcCustom = hc && hc !== "style" && !ROLES[hc];
  const n = (k, val, ph, step = 0.1, min) => `<input type="number" step="${step}"${min != null ? ` min="${min}"` : ""} ${attr(k)} value="${val ?? ""}" placeholder="${ph}">`;
  return `<h4>Tabellen & Spaltenköpfe</h4>
    <p class="hint" style="margin-top:0">Eine Tabelle = Gruppe mit eigenen Spaltenköpfen (z. B. 0,33 l | 0,5 l). Abstände in mm, leer = automatisch.</p>
    <label class="chk"><input type="checkbox" ${attr("mg")}${o.mg !== false ? " checked" : ""}>Einzelgrößen in passende Spalte einordnen</label>
    <p class="hint" style="margin-top:-6px">Produkte mit nur 0,3 l oder nur 0,5 l kommen in die Tabelle „0,3 l | 0,5 l“; andere Größen stehen separat darunter.</p>
    <label class="chk"><input type="checkbox" ${attr("ca")}${o.ca !== false ? " checked" : ""}>Spaltenbreiten aller Tabellen angleichen</label>
    <div class="f2"><label class="f"><span>Spaltenbreite min (mm)</span>${n("cwMin", o.cwMin, "auto", 0.1, 0)}</label><label class="f"><span>Spaltenbreite max (mm)</span>${n("cwMax", o.cwMax, "auto", 0.1, 0)}</label></div>
    <div class="f2"><label class="f"><span>Spaltenabstand (mm)</span>${n("cg", o.cg, 4, 0.1, 0)}</label><label class="f"><span>Zwischenspalte Preise (pt)</span>${n("sp", o.sp, 10, 0.5, 0)}</label></div>
    <p class="hint" style="margin-top:-4px">Zwischenspalte: zusätzliche leere Spalte zwischen den zwei Preisen bzw. Größe und Preis (0 = keine); die Linie steht in ihrer Mitte.</p>
    <div class="f2"><label class="f"><span>Zwischen Tabellen (mm)</span>${n("sg", o.sg, "automatisch")}</label><label class="f"><span>Nach der letzten (mm)</span>${n("sl", o.sl, "automatisch")}</label></div>
    <p class="hint" style="margin-top:-4px">Gemessen von der letzten Produktzeile bis zur nächsten Tabelle bzw. zum nächsten Inhalt.</p>
    <div class="f2"><label class="f"><span>Köpfe: vor (mm)</span>${n("hdB", o.hdB, st.before || 0)}</label><label class="f"><span>Köpfe: nach (mm)</span>${n("hdA", o.hdA, st.after || 0)}</label></div>
    <div class="f"><span>Farbe Spaltenköpfe</span><div class="colrow"><select ${attr("hc")}><option value="">Akzent (Standard)</option><option value="style"${hc === "style" ? " selected" : ""}>Wie Textstil</option>${Object.entries(ROLES).filter(([r]) => r !== HC0).map(([r, [nm]]) => `<option value="${r}"${r === hc ? " selected" : ""}>${nm}</option>`).join("")}${hcCustom ? `<option value="${esc(hc)}" selected>Eigene: ${esc(hc)}</option>` : ""}</select><input type="color" data-ocol="${sc}:hc" value="${swatch(hc && hc !== "style" ? hc : HC0)}" title="Eigene Farbe wählen"></div></div>
    <h4>Linien zwischen den Spalten</h4>
    <label class="chk"><input type="checkbox" ${attr("vl.on")}${v.on ? " checked" : ""}>Linie anzeigen</label>
    <label class="f"><span>Wo</span><select ${attr("vl.mode")}><option value="prices"${v.mode !== "all" ? " selected" : ""}>Nur zwischen Preisspalten (zwei Größen)</option><option value="all"${v.mode === "all" ? " selected" : ""}>Zwischen allen Spalten</option></select></label>
    <div class="f2"><label class="f"><span>Dicke (pt)</span>${n("vl.w", raw.w, VL0.w, 0.05, 0)}</label><label class="f"><span>Art</span><select ${attr("vl.style")}>${[["solid", "Durchgezogen"], ["dashed", "Gestrichelt"], ["dotted", "Gepunktet"]].map(([k, l]) => `<option value="${k}"${v.style === k ? " selected" : ""}>${l}</option>`).join("")}</select></label></div>
    <label class="f"><span>Länge ab</span><select ${attr("vl.from")}><option value="head"${v.from !== "items" ? " selected" : ""}>Spaltenkopf</option><option value="items"${v.from === "items" ? " selected" : ""}>Erster Produktzeile (ohne Köpfe)</option></select></label>
    <label class="f"><span>Versatz horizontal +/− (mm)</span>${n("vl.dx", raw.dx, 0)}</label>
    <div class="f2"><label class="f"><span>Länge oben +/− (mm)</span>${n("vl.ot", raw.ot, 0)}</label><label class="f"><span>Länge unten +/− (mm)</span>${n("vl.ub", raw.ub, 0)}</label></div>
    <p class="hint" style="margin-top:-4px">Positiv verlängert, negativ kürzt die Linie.</p>
    <div class="f"><span>Farbe</span><div class="colrow"><select ${attr("vl.color")}><option value="">Akzent (Standard)</option>${Object.entries(ROLES).filter(([r]) => r !== VL0.color).map(([r, [nm]]) => `<option value="${r}"${r === cv ? " selected" : ""}>${nm}</option>`).join("")}${custom ? `<option value="${esc(cv)}" selected>Eigene: ${esc(cv)}</option>` : ""}</select><input type="color" data-ocol="${sc}:vl.color" value="${swatch(v.color)}" title="Eigene Farbe wählen"></div></div>`;
}
// Größe vergleichbar machen: Groß/klein egal, Leerzeichen egal, Komma = Punkt, "0,30" = "0,3", Liter/Ltr = l
const normU = (l) => String(l || "").toLowerCase().replace(/\s+/g, "").replace(/,/g, ".")
  .replace(/^(\d+)\.(\d*?)0+(?=\D|$)/, (m, a, c) => c ? `${a}.${c}` : a).replace(/(liter|ltr\.?)$/, "l");
export function priceTable(b, its) {
  const segs = [[]];
  its.forEach((i) => i.gap ? segs.push([]) : segs[segs.length - 1].push(i));
  const parts = [];
  const vl = vlOf(b), num0 = (v) => v !== undefined && v !== null && v !== "" && !isNaN(+v), merge = b.mg !== false;
  const cwAttr = b.ca !== false || num0(b.cwMin) || num0(b.cwMax) ? ` data-cw="${esc(b.id || "")}" data-ca="${b.ca !== false ? 1 : 0}" data-mn="${num0(b.cwMin) ? +b.cwMin : ""}" data-mx="${num0(b.cwMax) ? +b.cwMax : ""}"` : "";
  // one section ("Bereich"): cols = grid columns, pb = boundary index between two price columns (0 = none)
  const sect = (cols, inner, pb, sp) => parts.push({ cols, inner, pb, sp });
  // Zwischenspalte zwischen den Preisspalten (bzw. Größe und Preis), Breite in pt, 0 = keine
  const spW = num0(b.sp) ? Math.max(0, +b.sp) : 10, SP = spW ? `<span class="sp"></span>` : "", c3 = spW ? `1fr auto ${spW}pt auto` : "1fr auto auto";
  let out = "";
  for (const seg of segs) {
    // Tabellen mit zwei Größen (Spaltenköpfe), Größen tolerant verglichen ("0,3l" = "0,3 L" = "0,30 l")
    const two = new Map(), rest = [];
    for (const it of seg) {
      const l1 = tr(it, "price_label"), l2 = it.price2 != null ? tr(it, "price2_label") : "";
      if (!l2) continue;
      const key = `${normU(l1)}|${normU(l2)}`;
      if (!two.has(key)) two.set(key, { l1, l2, n1: normU(l1), n2: normU(l2), rows: [], cnt: 0 });
      two.get(key).cnt++;
    }
    for (const it of seg) {
      const l1 = tr(it, "price_label"), l2 = it.price2 != null ? tr(it, "price2_label") : "";
      if (l2) { two.get(`${normU(l1)}|${normU(l2)}`).rows.push({ it, c: 0 }); continue; }
      // Einzelgröße: in die passende Tabelle mit den meisten Zwei-Größen-Produkten (Gleichstand: die erste) –
      // Spalte 1 oder 2, die andere Zelle bleibt leer. So bestimmt die Sortierung nur die Reihenfolge der Tabellen.
      const n = normU(l1);
      const g = merge && n ? [...two.values()].filter((x) => x.n1 === n || x.n2 === n).reduce((a, x) => (!a || x.cnt > a.cnt ? x : a), null) : null;
      if (g) g.rows.push({ it, c: g.n1 === n ? 1 : 2 }); else rest.push(it);
    }
    const pc = (it, v) => `<span class="p">${fp(it, v)}</span>`;
    for (const g of two.values()) {
      sect(c3, `<span class="h0"></span><span class="hd">${esc(g.l1)}</span>${SP}<span class="hd">${esc(g.l2)}</span>` +
        g.rows.map(({ it, c }) => { const p = priceAt(it); return nameCell(b, it) + (c === 0 ? pc(it, p.p) + SP + pc(it, p.p2) : c === 1 ? pc(it, p.p) + SP + pc(it, null) : pc(it, null) + SP + pc(it, p.p)); }).join(""), 2, spW ? 2 : 0);
    }
    if (rest.length) {
      const g = rest;
      const units = g.map((i) => tr(i, "price_label"));
      // gleiche Größe überall → eigener Spaltenkopf; neben einer Zwei-Größen-Tabelle stehen Ausreißer mit Größe links vom Preis
      const same = !two.size && units.every((u) => u && normU(u) === normU(units[0]));
      if (same) {
        sect("1fr auto", `<span class="h0"></span><span class="hd">${esc(units[0])}</span>` +
          g.map((it) => nameCell(b, it) + `<span class="p">${fp(it, priceAt(it).p)}</span>`).join(""), 0);
      } else if (units.some(Boolean)) {
        sect(c3, g.map((it) => nameCell(b, it) + `<span class="u">${esc(tr(it, "price_label"))}</span>${SP}<span class="p">${fp(it, priceAt(it).p)}</span>`).join(""), 0, spW ? 2 : 0);
      } else {
        sect("1fr auto", g.map((it) => nameCell(b, it) + `<span class="p">${fp(it, priceAt(it).p)}</span>`).join(""), 0);
      }
    }
  }
  parts.forEach((x, i) => {
    const st0 = [`grid-template-columns:${x.cols}`];
    const last = i === parts.length - 1;
    if (num0(b.sg)) { if (i) st0.push(`margin-top:${+b.sg}mm!important`, "padding-top:0!important"); else st0.push("margin-top:0!important"); if (!last) st0.push("margin-bottom:0!important"); }
    if (last && num0(b.sl)) st0.push(`margin-bottom:${+b.sl}mm!important`);
    const hc = b.hc || HC0;
    if (hc !== "style") st0.push(`--hdc:${colorOf(hc)}`);
    if (num0(b.hdB)) st0.push(`--hdb:${+b.hdB}mm`);
    if (num0(b.hdA)) st0.push(`--hda:${+b.hdA}mm`);
    if (num0(b.cg)) st0.push(`column-gap:${+b.cg}mm`);
    let attrs = x.sp ? ` data-sp="${x.sp}"` : "";
    if (vl.on && (vl.mode === "all" || x.pb)) {
      st0.push(`--vlc:${colorOf(vl.color)}`, `--vlw:${+vl.w || 0.4}pt`, `--vls:${vl.style || "solid"}`);
      attrs += ` data-vl="${vl.mode === "all" ? "all" : x.pb}" data-vf="${vl.from === "items" ? "items" : "head"}" data-vo="${+vl.ot || 0}" data-vu="${+vl.ub || 0}" data-dx="${+vl.dx || 0}"`;
    }
    out += `<div class="pt"${attrs}${cwAttr} style="${st0.join(";")}">${x.inner}</div>`;
  });
  return out;
}
// Spaltenbreiten der Tabellen eines Blocks angleichen (von rechts gezählt: Preis, Preis/Größe …) und auf min/max begrenzen
// „Neben dem Namen“: passt die Beschreibung nicht mehr in die Zeile (Umbruch), steht sie stattdessen unter dem Namen
export function wrapDesc(scope) {
  (scope || document.getElementById("pages")).querySelectorAll(".ds[data-dw]").forEach((ds) => {
    const rs = ds.getClientRects();
    if (rs.length < 2) return;
    ds.classList.add("bl");
    ds.style.marginLeft = `${+ds.dataset.bi || 0}mm`;
    if (ds.dataset.bt !== "") ds.style.marginTop = `${+ds.dataset.bt}mm`;
  });
}
export function alignCols(scope) {
  const MM = 96 / 25.4, by = new Map();
  (scope || document.getElementById("pages")).querySelectorAll(".pt[data-cw]").forEach((pt) => {
    if (!by.has(pt.dataset.cw)) by.set(pt.dataset.cw, []);
    by.get(pt.dataset.cw).push(pt);
  });
  for (const pts of by.values()) {
    const d0 = pts[0].dataset, al = d0.ca === "1", mn = +d0.mn || 0, mx = +d0.mx || 0;
    const ws = pts.map((pt) => getComputedStyle(pt).gridTemplateColumns.split(" ").map(parseFloat).filter((v) => !isNaN(v)).slice(1));
    const common = [];
    for (const w of ws) w.forEach((x, i) => { const j = w.length - i; common[j] = Math.max(common[j] || 0, x); });
    pts.forEach((pt, n) => {
      const w = ws[n];
      const spI = +pt.dataset.sp || 0;
      const cols = w.map((x, i) => { if (spI && i === spI - 1) return `${x.toFixed(2)}px`; let v = al ? common[w.length - i] : x; if (mn) v = Math.max(v, mn * MM); if (mx) v = Math.min(v, mx * MM); return `${v.toFixed(2)}px`; });
      pt.style.gridTemplateColumns = ["1fr", ...cols].join(" ");
      pt.dataset.al = "1";
    });
  }
}
// Spaltenlinien: mittig zwischen dem sichtbaren Inhalt zweier Spalten (rechter Rand der linken, linker Rand der rechten),
// senkrecht vom Spaltenkopf (oder der ersten Produktzeile) bis zur letzten Zeile, plus Über-/Unterlänge in mm
function measurePt(pt) {
  const cs = getComputedStyle(pt);
  const tracks = cs.gridTemplateColumns.split(" ").map(parseFloat).filter((v) => !isNaN(v));
  const gap = parseFloat(cs.columnGap) || 0, pl = parseFloat(cs.paddingLeft) || 0;
  const starts = []; { let x = pl; tracks.forEach((w) => { starts.push(x); x += w + gap; }); }
  const pr = pt.getBoundingClientRect(), sc = pr.width / (pt.offsetWidth || 1) || 1;
  const bl = parseFloat(cs.borderLeftWidth) || 0;
  const ink = tracks.map(() => ({ l: Infinity, r: -Infinity }));
  let top = Infinity, top1 = Infinity, bot = -Infinity;
  const rg = document.createRange();
  for (const c of pt.children) {
    if (c.tagName === "I" || c.classList.contains("sp")) continue;
    const col = Math.max(0, starts.findIndex((x, i) => c.offsetLeft < (starts[i + 1] ?? Infinity) - 0.5));
    const head = c.classList.contains("hd") || c.classList.contains("h0");
    if (head) top = Math.min(top, c.offsetTop); else { top1 = Math.min(top1, c.offsetTop); bot = Math.max(bot, c.offsetTop + c.offsetHeight); }
    if (!c.textContent.trim()) continue;
    // nur Textknoten messen – Block-Elemente (z. B. Beschreibung darunter) wären sonst so breit wie die Spalte
    const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let t = tw.nextNode(); t; t = tw.nextNode()) if (t.data.trim()) { rg.selectNodeContents(t); for (const r of rg.getClientRects()) {
      if (!r.width) continue;
      ink[col].l = Math.min(ink[col].l, (r.left - pr.left) / sc - bl);
      ink[col].r = Math.max(ink[col].r, (r.right - pr.left) / sc - bl);
    } }
  }
  return { tracks, starts, ink, top, top1, bot };
}
// Spaltenlinien: mittig zwischen dem sichtbaren Inhalt zweier Spalten (rechter Rand der linken, linker Rand der rechten).
// Bei angeglichenen Tabellen zählt der Inhalt aller Tabellen des Blocks – die Linie steht dann überall an derselben Stelle.
// Senkrecht vom Spaltenkopf (oder der ersten Produktzeile) bis zur letzten Zeile, plus Über-/Unterlänge in mm.
export function drawVLines(scope) {
  const MM = 96 / 25.4, root = scope || document.getElementById("pages");
  root.querySelectorAll(".pt > i.vl").forEach((x) => x.remove());
  const pts = [...root.querySelectorAll(".pt[data-vl], .pt[data-al]")];
  const M = new Map(pts.map((pt) => [pt, measurePt(pt)]));
  const agg = new Map(); // Block → Spalte (von rechts gezählt) → {l, r}
  for (const [pt, m] of M) {
    if (pt.dataset.al !== "1") continue;
    if (!agg.has(pt.dataset.cw)) agg.set(pt.dataset.cw, []);
    const A = agg.get(pt.dataset.cw), n = m.tracks.length;
    m.ink.forEach((k, i) => { const j = n - 1 - i; A[j] = A[j] || { l: Infinity, r: -Infinity }; A[j].l = Math.min(A[j].l, k.l); A[j].r = Math.max(A[j].r, k.r); });
  }
  for (const [pt, m] of M) {
    if (!pt.dataset.vl) continue;
    const { tracks, starts, top, top1, bot } = m, n = tracks.length;
    if (n < 2 || !isFinite(top1)) continue;
    const A = pt.dataset.al === "1" ? agg.get(pt.dataset.cw) : null;
    const ink = A ? tracks.map((_, i) => A[n - 1 - i]) : m.ink;
    const y0 = (pt.dataset.vf === "items" || !isFinite(top) ? top1 : Math.min(top, top1)) - (+pt.dataset.vo || 0) * MM;
    const y1 = bot + (+pt.dataset.vu || 0) * MM;
    const mode = pt.dataset.vl, spI = +pt.dataset.sp || 0, dx = (+pt.dataset.dx || 0) * MM, xs = [];
    for (let i = 0; i < n - 1; i++) {
      if (spI && (i === spI - 1 || i === spI)) continue; // Grenzen an der Zwischenspalte: Linie steht in deren Mitte
      if (!(mode === "all" || (!spI && +mode === i + 1))) continue;
      const a = ink[i] && isFinite(ink[i].r) ? ink[i].r : starts[i] + tracks[i], z = ink[i + 1] && isFinite(ink[i + 1].l) ? ink[i + 1].l : starts[i + 1];
      xs.push((a + z) / 2);
    }
    if (spI) xs.push(starts[spI] + tracks[spI] / 2);
    let html = "";
    for (const x of xs) html += `<i class="vl" style="left:${(x + dx).toFixed(2)}px;top:${y0.toFixed(2)}px;height:${Math.max(0, y1 - y0).toFixed(2)}px"></i>`;
    pt.insertAdjacentHTML("beforeend", html);
  }
}
// Tischaufsteller-Karte: Bogen (Standard 12 × 10 cm) wird in der Mitte gefaltet und als Zelt aufgestellt.
// Beide Hälften gleich, die obere steht auf dem Kopf – die Oberkanten der Schrift zeigen zum Falz.
export const TENT = { cw: 120, ch: 100, tfs: 40, sfs: 16, isz: 1 };
export const tentTag = (b) => (b.ttag ? tagStyle(DATA.settings, b.ttag) : {});
// Text in einer Sprache: Freitext > Name des Tags (EN aus den Tag-Einstellungen) > deutscher Freitext > „Text“.
// „Text“ war früher der vorbelegte Freitext – mit Tag zählt er als leer, damit der Tag greift.
export function tentText(b, lang) {
  const st = tentTag(b), t = b.text || {}, own = (l) => { const v = String(t[l] || "").trim(); return v === "Text" && b.ttag ? "" : v; };
  return fillVars(own(lang) || (lang === "en" ? own("de") : "") || (b.ttag ? (lang === "en" && st.en) || b.ttag : "") || "Text");
}
export const tentSfs = (b) => +b.sfs || (b.bi ? 24 : TENT.sfs);
export function tentTexts(b) {
  const st = tentTag(b), other = S.lang === "en" ? "de" : "en";
  const main = tentText(b, S.lang), alt = b.bi ? tentText(b, other) : "";
  return { main, alt: alt === main ? "" : alt, sub: b.bi ? "" : TX(b.sub), st };
}
export function renderTent(b) {
  const { main, alt, sub, st } = tentTexts(b), v = (k) => +b[k] || TENT[k];
  const col = b.tagcol && st.color ? st.color : colorOf(b.tcol || "green");
  const nf = doc().styles.name.font.split("|"), df = doc().styles.desc.font.split("|");
  const icon = b.icon && st.path ? `<span class="ic" style="font-size:${v("tfs") * v("isz")}pt">${tagIconSvg(st, "tic")}</span>` : "";
  const half = (r) => `<div class="tp${r ? " r" : ""}"><div class="tt" style="font-family:${ffCss(nf[0])};font-weight:${nf[1]};font-style:${nf[2]};font-size:${v("tfs")}pt;color:${col}">${icon}<span>${esc(main)}</span></div>${alt ? `<div class="tt ta" style="font-family:${ffCss(nf[0])};font-weight:${nf[1]};font-style:${nf[2]};font-size:${tentSfs(b)}pt;color:${col}">${esc(alt)}</div>` : ""}${sub ? `<div class="ts" style="font-family:${ffCss(df[0])};font-weight:${df[1]};font-style:${df[2]};font-size:${tentSfs(b)}pt">${esc(sub)}</div>` : ""}</div>`;
  return `<div class="tent${b.nocut ? " nocut" : ""}" style="width:${v("cw")}mm;height:${v("ch")}mm">${half(true)}${half(false)}<i class="fm l"></i><i class="fm r"></i><i class="fl"></i></div>`;
}
// Highlight: je Produkt ein Abschnitt mit großem Foto (wie Signage-Layout „Antonio (Foto links)“)
export const HL = { rh: 80, bg: "#005737", ac: "#f9b304", side: "L", iw: 50, fs: 22, fsC: 9, fsD: 9.5, fsT: 8, fsP: 23, gap: 0 };
// Preis im Highlight immer mit Währung (Einstellungen, sonst €)
export const hlPrice = (it, v) => { if (v == null || v === "") return ""; const s = DATA.settings || {}; const t = formatPrice(v, s.currency ? s : { ...s, currency: "€", currency_position: "after" }); return (it && it.price_from ? `<span class="pf">${PRICE_FROM[S.lang] || PRICE_FROM.de}</span> ` : "") + esc(t); };
// Tags im Highlight: alle Tags des Produkts als Pillen mit Symbol (außer im Block ausgeblendet)
export const hlTags = (b, it) => { if (b.noTags) return ""; const ex = new Set((b.tagx || []).map(tagKey)), seen = new Set(); const h = tagList(it.tags).filter((t) => { const k = tagKey(t); if (seen.has(k) || ex.has(k)) return false; seen.add(k); return true; }).map((t) => { const st = tagStyle(DATA.settings, t); return `<span${st.color ? ` style="--tc:${esc(st.color)}"` : ""}>${tagIconSvg(st)}${esc(tagText(t))}</span>`; }).join(""); return h ? `<div class="tg" style="${fontCss("desc", 700)}">${h}</div>` : ""; };
export const hlv = (b, k) => b[k] ?? HL[k];
export function fontCss(sk, w) {
  const st0 = doc().styles[sk];
  if (!st0) return "";
  const [ff, fw, fs] = st0.font.split("|");
  return `font-family:${ffCss(ff)};font-weight:${w || fw};font-style:${fs};`;
}
export const printLays = () => (DATA.layouts || []).filter((l) => l.purpose === "print");
export const layById = (id) => id && (DATA.layouts || []).find((l) => l.id === id);
export const PREVIEW_DPI = 150;
export const TILES = new Map(); // Grundschlüssel → { ver, px, url } (Vorschau)
export const tileBase = (l, it) => `${l.id}|${it.id}|${S.lang}|${S.date}`;
// Breite einer Kachel in mm (aus dem Seitenaufbau, unabhängig vom Zoom)
export function tileMm(n) {
  const pg = n.closest(".page");
  return pg && pg.offsetWidth ? (n.offsetWidth / pg.offsetWidth) * doc().w : 100;
}
// Abstand je Produkt (gleichmäßig, egal ob mit oder ohne Beschreibung): Block > Dokument
export const imOf = (b) => { if (!["dishes", "list", "wine"].includes(b.t)) return null; const v = b.im || doc().im; return v && (v.t != null || v.b != null || v.g != null) ? { t: +v.t || 0, b: +v.b || 0, g: +v.g || 0 } : null; };
// Außen-/Innenabstand je Block: Dokument-Standard (d.box), pro Block überschreibbar (b.box)
export const BOX = [["mt", "Oben"], ["mr", "Rechts"], ["mb", "Unten"], ["ml", "Links"], ["pt", "Oben"], ["pr", "Rechts"], ["pb", "Unten"], ["pl", "Links"]];
const boxOf = (b) => { const d = doc().box || {}, o = (b && b.box) || {}; return Object.fromEntries(BOX.map(([k]) => [k, +(o[k] ?? d[k] ?? 0) || 0])); };
export const blkStyle = (b) => {
  const x = boxOf(b);
  if (!BOX.some(([k]) => x[k])) return "";
  const f = (v) => Math.round(v * 100) / 100;
  return ` style="margin:${f(x.mt)}mm ${f(x.mr - 1.2)}mm ${f(x.mb)}mm ${f(x.ml - 1.2)}mm;padding:${f(x.pt)}mm ${f(x.pr + 1.2)}mm ${f(x.pb)}mm ${f(x.pl + 1.2)}mm"`;
};
export function layout() {
  const pages = [{ cols: [[]] }];
  let header = null;
  for (const b of doc().blocks) {
    if (b.t === "header") { header = b; continue; }
    const pg = pages[pages.length - 1];
    if (b.t === "break") { if (b.k === "page") pages.push({ cols: [[]] }); else pg.cols.push([]); continue; }
    pg.cols[pg.cols.length - 1].push(b);
  }
  return { pages, header };
}
export const GSEL = [
  [".cols", "Satzspiegel", "Innenabstand = Seitenränder (Dokument → Seitenränder)"],
  [".col .foot", "Fußbereich der Spalte", "Blöcke mit „unten“"],
  [".blk", "Block", "Abstände im Block (Auswahl → Abstände) bzw. Standard (Dokument → Block-Abstände)"],
  [".h2", "Kategorie-Überschrift", "Textstil „Kategorie-Überschriften“: Abstand vor/nach"],
  [".h2i", "Kategorie-Infotext", "Textstil „Kategorie-Infotext“"],
  [".hlr", "Highlight-Abschnitt", "Höhe je Produkt, Foto und Farben: Auswahl → Highlight"],
  [".dish", "Gericht", "Textstil „Gerichte & Weine: Namen“: Abstand vor/nach"],
  [".dish .d", "Beschreibung", "Textstil „Beschreibungen“"],
  [".wine", "Wein", "Textstil „Gerichte & Weine: Namen“: Abstand vor/nach"],
  [".wine .o", "Wein-Herkunft", "Textstil „Wein-Herkunft“"],
  [".wine .l", "Wein-Langtext", "Textstil „Wein-Langtext“"],
  [".pt", "Preisliste", "Textstil „Preislisten: Namen“: Abstand vor (oben, zwischen den Zeilen) und nach (zwischen den Zeilen, unten + 1 mm)"],
  [".pt > span", "Preislisten-Zelle", "Zeilenabstand = Abstand vor + nach von „Preislisten: Namen“"],
  [".note", "Hinweis", "Textstil „Hinweise & Empfehlungen“"],
  [".rec", "Empfehlung", "Textstil „Hinweise & Empfehlungen“"],
  [".h3", "Zwischenüberschrift", "fest: 2 mm vor, 1 mm nach"],
];
