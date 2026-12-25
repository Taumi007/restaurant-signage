// Restaurant Signage – Druckkarten-Editor (Speisekarten, Flyer, Aushänge).
// Eigenes HA-Panel ohne Seitenleisten-Eintrag, läuft in einem iframe (embed_iframe) -> eigenes Dokument:
// globale Styles, @page und window.print() betreffen nur die Karte. Daten live über restaurant_signage/subscribe.
import { englishItemFields, categoryFields, renderToCanvas, loadFonts } from "./render.js";
import { buildPdf, rasterPage, fontCss as embedFontCss, mediaTypeLabel, sourceLabel, COLOR_DE, SIDES_DE } from "./print-direct.js";
import { qrSvg, qrPayload, qrLabel, qrSuggestions, QR_FIELDS } from "./qr.js";
import { formatPrice, PRICE_FROM } from "./prices.js";
import { usedTags, tagKey, tagItems, tagStyle, tagIconSvg, tagList } from "./tags.js";
import { CSS, SYMBOLS, MARKUP } from "./print-ui.js";
import { RO, S, RO_KEY, today, DATA, mediaUrl, wNum, WN, doc, TX_PROPS, STY, TXS, clone, st, PRESETS, newId, PB, numberIds, itemsOf, firstLogo, r5, SID, curFmt, DEF_TPL, scaleTpl, TPL_OVR, TPL_KEYS, pending, saveUi, hist, DOCS, payload, SRV_KEYS, esc, active, tr, T, norm, priceAt, fp, TX, oSel, HALF, oChk, colorOf, ffCss, fillVars, colorCss, missingEn, changedAt, fmtDate, VAR_BTNS, TPL_TYPES, dsFields, tagxFields, ROLES, oAttr, swatch, fmtN, bindOpts, insVar, fmtName, HIST, thumbUrl, CB, srvKeys, dropNulls, VIEW_ID, PSET, applyFormats, fmtChoices, fmtGroup } from "./print-model.js";
import { printSettings } from "./print-settings.js";
import { LISTS, layById, descOf, nameTags, priceTable, txtCss, renderTent, hlv, fontCss, hlTags, hlPrice, tileBase, TILES, tileMm, PREVIEW_DPI, printLays, imOf, blkStyle, layout, alignCols, wrapDesc, drawVLines, GSEL, TYPES, tentTexts, TXT_T, ptFields, docTags, tentTag } from "./print-blocks.js";
import { num, isLight, PXMM, findEl, syncZoom, elIcon, SECS, LAY, applyLayout, tidy, hexRow, delBtn, catOptions, tentPanel, itemOptions, boxSec, hlOpts, imBlock, colorPick, DIRECT_DEFAULT, DIRECT_KEYS, FALLBACK, SUPKEY, LABEL, fontList, docFileName, fitsPrinter, printerState, boxFields, setPath, rgbOf, parseColor, tplNorm, sameV, TPL_LABEL, tplVal, insertAt, EL_FMT, BLK_ANY, pickFmt, ciCmp, normF, fLabel, docInfo, futureDates, fParent, setDocFolder, fName, docsIn, fopen, FOPEN_KEY, thumb, PTHUMB } from "./print-tools.js";
import { API, ORIGINAL_URL } from "./urls.js";

const MM = 96 / 25.4;

class PrintEditor extends HTMLElement {
  set hass(hass) {
    this._hass = hass;
    try {
      const dark = hass.themes ? hass.themes.darkMode !== false : true;
      if (!RO) document.documentElement.dataset.theme = dark ? "dark" : "light";
      const st = getComputedStyle(document.querySelector("home-assistant") || (window.parent !== window && window.parent.document.querySelector("home-assistant")) || document.documentElement);
      const acc = st.getPropertyValue("--primary-color").trim();
      if (acc) document.documentElement.style.setProperty("--ui-accent", acc);
    } catch (e) { /* Theme nicht lesbar – Standardfarben */ }
    if (!this._started) {
      this._started = true;
      startEditor(this, () => this._hass);
    }
  }
  set narrow(v) { this._narrow = v; }
  set panel(v) { this._panel = v; }
  set route(v) { this._route = v; }
  disconnectedCallback() { if (this._cleanup) this._cleanup(); }
}
if (!customElements.get("restaurant-signage-print")) customElements.define("restaurant-signage-print", PrintEditor);

function startEditor(host, getHass) {
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);
  document.title = "Druckkarten-Editor";
  host.innerHTML = `<div class="loading">Lade Daten …</div>`;
  const ws = (msg) => getHass().callWS(msg);

  /* ---------- Daten ---------- */
  let byId = {}, catById = {}, mediaById = {};
  try { Object.assign(S, JSON.parse(localStorage.getItem("signage-print-ui") || "{}")); } catch (e) { /* ignore */ }
  if (RO) {
    S.guides = false; S.tab = "sel";
    try { const v = JSON.parse(localStorage.getItem(RO_KEY) || "{}"); if (v.lang) S.lang = v.lang; S.mode = v.mode || "light"; } catch (e) { S.mode = "light"; }
  }
  if (!S.keepDate) S.date = today();
  S.sel = null; S.el = null;

  function index() {
    byId = Object.fromEntries(DATA.items.map((i) => [i.id, i]));
    catById = Object.fromEntries(DATA.categories.map((c) => [c.id, c]));
    mediaById = Object.fromEntries(DATA.media.map((m) => [m.id, m]));
    buildFonts();
  }
  const imgSrc = (id) => mediaUrl(mediaById[id]);

  /* ---------- Schriften, Farben, Textstile ---------- */
  let FONTS = [], R = "sans-serif|400|normal", B = "sans-serif|700|normal";
  function buildFonts() {
    const seen = new Set();
    FONTS = [];
    for (const f of DATA.fonts) {
      const key = `${f.family}|${wNum(f.weight)}|${f.style || "normal"}`;
      if (seen.has(key)) continue;
      seen.add(key);
      FONTS.push([key, `${f.family} ${WN[wNum(f.weight)] || wNum(f.weight)}${f.style === "italic" ? " Italic" : ""}`]);
    }
    FONTS.sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
    FONTS.push(["sans-serif|400|normal", "Systemschrift (serifenlos)"], ["sans-serif|700|normal", "Systemschrift fett"], ["serif|400|normal", "Systemschrift mit Serifen"]);
    const fams = new Set(DATA.fonts.map((f) => f.family));
    const base = fams.has("Frutiger LT Std") ? "Frutiger LT Std" : "sans-serif";
    R = `${base}|400|normal`; B = `${base}|700|normal`;
  }
  // Standardwerte wie auf der Titelseite der Speisekarte A4, für andere Formate im Verhältnis der Beschreibungsgröße
  function txStyles(f = 1) {
    const z = (v) => Math.round(v * f * 10) / 10, t = (size, color = "ink", upper = false, ls = 0) => ({ size: z(size), font: R, color, ls, lh: 1.45, upper });
    return { tx_title: t(22, "green", true, 0.04), tx_sub: t(17), tx_body: t(14), tx_hours: t(14), tx_small: t(12) };
  }
  // wirksame Werte eines Textfelds: eigene Werte vor Textstil
  function elStyle(e, d = doc()) {
    const st = e.sty && d && d.styles && d.styles[e.sty];
    const o = {};
    for (const [ek, sk] of TX_PROPS) o[ek] = e[ek] !== undefined && e[ek] !== "" ? e[ek] : st ? st[sk] : undefined;
    o.fs = o.fs || 10; o.font = o.font || R; o.color = o.color || "ink"; o.lh = +o.lh || 1.45;
    return o;
  }
  // Tags: etwas kleiner als der Name, mit Rahmen, kleingeschrieben (wie bisher fest eingestellt)
  const tagSty = (name) => ({ size: Math.round(name.size * 0.65 * 10) / 10, font: R, color: "green", before: 0, after: 0, upper: false, frame: true });
  // fehlende Textstile (z. B. „Tags“ in älteren oder per API angelegten Dokumenten) aus den Standardwerten ergänzen
  function fillStyles(d) {
    if (!d || d.kind === "settings") return;
    if (!d.styles || typeof d.styles !== "object") d.styles = {};
    const def = stylesOf(d.preset);
    for (const k of [...Object.keys(STY), ...Object.keys(TXS)]) if (!d.styles[k]) d.styles[k] = k === "tag" ? tagSty(d.styles.name || def.name) : clone(def[k]);
  }
  function stylesFor(scale) {
    const s = (v) => Math.round(v * scale * 10) / 10;
    return withTag({
      h: st(s(12.5), B, "green", s(5.5), s(1.4), true), info: st(s(7.8), R, "green", 0, s(1.6)),
      name: st(s(8.6), B, "ink", 0, s(2.4)), item: st(s(8.6), R, "ink", 0, s(1)), desc: st(s(8.4), R, "ink"),
      price: st(s(8.6), R, "ink"), unit: st(s(7.8), R, "muted"), origin: st(s(8.4), R, "ink"), long: st(s(7.8), R, "muted"),
      note: st(s(8), R, "muted", s(3), 0),
    });
  }
  function withTag(o) { o.tag = tagSty(o.name); return o; }

  // Eingebaute Textstile für A4 (abgestimmt an der Speisekarte A4); andere Formate skaliert aus stylesFor
  const A4_STY = () => withTag({
    h: st(21.5, B, "green", 14, 4, true), info: st(11.5, R, "green"),
    name: st(14.5, B, "ink"), item: st(14, R, "ink"), desc: st(13, R, "ink", -1, 0),
    price: st(14.5, R, "ink"), unit: st(13.6, B.replace(/\|normal$/, "|italic"), "green"), origin: st(14, R, "ink"), long: st(11.5, R, "muted"),
    note: st(14, R, "ink"),
  });
  // Schaukasten A0: jede Spalte ist etwa so breit wie eine A4-Seite – daher dieselben Textstile wie A4
  const PRESET_STY = { a4p: A4_STY, a4l2: A4_STY, a0sk: A4_STY, tent: A4_STY };
  // eingebaut: A4-Familie fest, sonst aus A4 mit dem Faktor des Formats (Druck-Einstellungen → Papierformate)
  const PRESET_STY_SCALE = (pk) => (PRESET_STY[pk] && !(SET.formats && SET.formats[pk] && SET.formats[pk].scale) ? null : PRESETS[pk]?.scale || 1);
  const builtinStyles = (pk) => { const sc = PRESET_STY_SCALE(pk), o = sc === null ? PRESET_STY[pk]() : stylesFor(sc); return Object.assign(o, txStyles(o.desc.size / 13)); };
  // gespeicherte Textstile des Formats (aus einem Dokument übernommen) vor den eingebauten
  const stylesOf = (pk) => { const o = builtinStyles(pk), own = SET.fmtSty && SET.fmtSty[pk]; if (own) for (const k of Object.keys(o)) if (own[k]) o[k] = clone(own[k]); return o; };

  /* ---------- Dokumente ---------- */
  const txt = (x, y, w, de, en, o = {}) => ({ k: "text", x, y, w, text: { de, en }, fs: 9.5, font: R, color: "ink", align: "center", ...o });
  function mkDoc(name, pk, blocks) {
    const p = PRESETS[pk] || PRESETS.a4p, nd = SET.newDoc || {};
    const d = { id: newId("pd_"), name, preset: pk, w: p.w, h: p.h, cols: p.cols, colGap: p.colGap ?? 8, rules: !!p.rules, folds: !!p.folds, foldMarks: !!p.foldMarks, lh: p.lh || 1.28, margin: { ...p.margin }, styles: stylesOf(pk), tags: clone(nd.tags || []), blocks };
    // Standards für neue Dokumente (Druck-Einstellungen)
    if (nd.tagIcons) d.tagIcons = true;
    if (nd.tagPos) d.tagPos = nd.tagPos;
    if (nd.dpi) d.dpi = nd.dpi;
    if (nd.direct && Math.min(p.w, p.h) <= 216.5 && Math.max(p.w, p.h) <= 356.5) d.direct = { on: true };
    return d;
  }
  // Tischaufsteller: je Seite zwei Karten, als Vorschlag die Fleisch-/Fisch-Tags (sonst Schwein und Rind)
  function tentDoc(name) {
    const st = (DATA.settings && DATA.settings.tag_styles) || {}, used = new Map(usedTags(DATA.items).map((u) => [u.key, u.t]));
    let tags = ["Schwein", "Rind", "Geflügel", "Fisch", "Meeresfrüchte"].filter((t) => used.has(tagKey(t)) || st[tagKey(t)]).map((t) => used.get(tagKey(t)) || t);
    if (!tags.length) tags = ["Schwein", "Rind"];
    const blocks = [];
    tags.forEach((t, i) => { if (i && i % 2 === 0) blocks.push(PB()); blocks.push({ t: "tent", ttag: t }); });
    const d = mkDoc(name, "tent", blocks);
    numberIds(d);
    return d;
  }
  // Startdokument: Titelseite + alle Kategorien (Speisen mit Beschreibung, Getränke als Preisliste)
  function defaultDoc(name = "Speisekarte", pk = "a4p") {
    if (pk === "tent") return tentDoc(name);
    const p = PRESETS[pk];
    const cats = DATA.categories.slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).filter((c) => itemsOf(c.id).length);
    const blocks = [{ t: "free", name: "Titelseite", els: [
      { k: "img", src: firstLogo(), x: r5(p.w * 0.25), y: r5(p.h * 0.1), w: r5(p.w * 0.5) },
      txt(r5(p.w * 0.1), r5(p.h * 0.4), r5(p.w * 0.8), "Speisekarte", "Menu", { fs: 16, color: "green", upper: true, font: B, ls: 0.04 }),
    ] }, PB()];
    let type = null;
    for (const c of cats) {
      if (type && c.type !== type) blocks.push(PB());
      type = c.type;
      blocks.push({ t: c.type === "drink" ? "list" : "dishes", cat: c.id });
    }
    const d = mkDoc(name, pk, blocks);
    numberIds(d);
    return d;
  }
  const SET = PSET; // Druck-Einstellungen (pd__settings), gemeinsam mit print-blocks.js / print-settings.js
  const tplStored = (g) => (g === "a4" ? SET.templates : (SET.fmtTpl || {})[g]) || {};
  // A4 = allgemeine Vorlagen: Grundlage (umgerechnet) für jedes Format ohne eigenen Satz
  const defTpl = (t, g = curFmt()) => { const base = g === "a4" ? DEF_TPL[t] : (SET.templates || {})[t] || DEF_TPL[t]; return base && (g === "a4" ? clone(base) : scaleTpl(base, tplFactor(g))); };
  // Verhältnis der Textgrößen dieses Formats zu A4 (Beschreibung des Format-Textstils zu A4 13 pt)
  const tplFactor = (g) => stylesOf(g).desc.size / A4_STY().desc.size;
  const tplOf = (t, g = curFmt()) => tplStored(g)[t] || defTpl(t, g) || {};
  function setTplSet(g, tpls) {
    if (g === "a4") SET.templates = tpls;
    else { SET.fmtTpl = { ...(SET.fmtTpl || {}), [g]: tpls }; if (!Object.keys(tpls).length) delete SET.fmtTpl[g]; }
  }
  // Vorlage auf einen (neuen) Block anwenden; Inhalt (Kategorie, Produkte, Text) bleibt
  function applyTpl(b, resetFirst) {
    const tp = tplOf(b.t);
    if (resetFirst) for (const k of TPL_OVR) delete b[k];
    for (const k of resetFirst ? TPL_OVR : TPL_KEYS) if (tp[k] !== undefined && tp[k] !== "" && !(k === "box" && !Object.keys(tp.box || {}).length)) b[k] = clone(tp[k]);
    return b;
  }

  /* ---------- Vorschaubilder der Übersicht: erste Seite, beim Verlassen eines geänderten Dokuments ---------- */
  const thumbDirty = new Set();
  let thumbsLoaded = false;
  async function loadThumbs() {
    try { Object.assign(PTHUMB, await ws({ type: "restaurant_signage/print_thumbs" })); thumbsLoaded = true; } catch (e) { /* ohne Vorschauen */ }
  }
  async function captureThumb(id) {
    const d = DOCS[id], page = document.querySelector("#pages .page"), app = document.getElementById("app");
    if (!d || !page) return;
    const wasDark = desk.classList.contains("dark");
    app.classList.add("behind"); desk.classList.remove("dark"); host.classList.add("rasterize");
    try {
      if (document.fonts) await document.fonts.ready;
      const dpi = Math.min(96, (480 * 25.4) / Math.max(d.w, d.h));
      const c = await rasterPage(page, d.w, d.h, dpi, await embedFontCss(fontList(), [page]));
      const res = await ws({ type: "restaurant_signage/print_thumb", doc_id: id, image: c.toDataURL("image/jpeg", 0.85) });
      c.width = c.height = 0;
      PTHUMB[id] = res.v; thumbDirty.delete(id);
    } catch (e) { console.warn("Vorschaubild", e); }
    finally { host.classList.remove("rasterize"); if (wasDark) desk.classList.add("dark"); app.classList.remove("behind"); }
  }
  // zurück zur Übersicht: Übersicht sofort zeigen, die Seite dahinter für das Vorschaubild rastern
  async function leaveDoc() {
    const id = S.doc, app = document.getElementById("app");
    const need = !RO && DOCS[id] && (thumbDirty.has(id) || (thumbsLoaded && !PTHUMB[id]));
    const job = need ? captureThumb(id) : null;
    showView("home");
    if (!job) return;
    app.hidden = false;
    await job;
    if (S.view === "home") app.hidden = true;
    renderGrid();
  }

  let saveTimer = null, saveState = "ok";
  function saveSettings() { if (RO) return; pending.add(SID); setStatus("dirty"); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 700); }
  function save() {
    saveUi();
    if (RO || !S.doc) return;
    pending.add(S.doc);
    thumbDirty.add(S.doc);
    setStatus("dirty");
    hist(); clearTimeout(histTimer); histTimer = setTimeout(checkpoint, 400); undoBtns();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 700);
  }
  async function flush() {
    clearTimeout(saveTimer);
    if (RO) { pending.clear(); return; }
    const ids = [...pending].filter((id) => DOCS[id] || id === SID);
    pending.clear();
    if (!ids.length) { setStatus("ok"); return; }
    setStatus("saving");
    try {
      const objs = ids.map((id) => (id === SID ? SET : DOCS[id]));
      await ws({ type: "restaurant_signage/upsert", collection: "print_docs", items: objs.map(payload) });
      for (const o of objs) for (const k of Object.keys(o)) (SRV_KEYS[o.id] || (SRV_KEYS[o.id] = new Set())).add(k);
      setStatus(pending.size ? "dirty" : "ok");
    } catch (e) {
      ids.forEach((id) => pending.add(id));
      setStatus("error", e.message);
    }
  }
  let histTimer = null, dragging = false;
  function checkpoint() {
    clearTimeout(histTimer); histTimer = null;
    if (dragging) { histTimer = setTimeout(checkpoint, 400); return; }
    if (!S.doc || !DOCS[S.doc]) return;
    const H = hist(), cur = JSON.stringify(doc());
    if (H.u[H.u.length - 1] !== cur) { H.u.push(cur); if (H.u.length > 200) H.u.shift(); H.r.length = 0; }
    undoBtns();
  }
  function undoBtns() {
    const H = S.doc && DOCS[S.doc] ? hist() : { u: [], r: [] };
    const u = document.getElementById("undoBtn"), r = document.getElementById("redoBtn");
    if (u) u.disabled = H.u.length < 2 && !histTimer;
    if (r) r.disabled = !H.r.length;
  }
  function stepHist(dir) {
    if (histTimer) checkpoint();
    const H = hist();
    if (dir < 0) { if (H.u.length < 2) return; H.r.push(H.u.pop()); }
    else { if (!H.r.length) return; H.u.push(H.r.pop()); }
    DOCS[S.doc] = JSON.parse(H.u[H.u.length - 1]);
    const d = doc();
    if (S.sel && !d.blocks.some((b) => b.id === S.sel)) S.sel = S.el = null;
    if (S.el && !d.blocks.some((b) => (b.els || []).some((x) => x.id === S.el))) S.el = null;
    render();
    clearTimeout(histTimer); histTimer = null; undoBtns();
  }

  function setStatus(s, msg) {
    saveState = s;
    const el = document.getElementById("status");
    if (!el) return;
    const live = liveOk ? `<span class="status live" title="Produkte, Kategorien und Preise werden automatisch aktualisiert"><svg class="i s"><use href="#i-sync"/></svg>Live</span>` : "";
    const txt = { ok: "Gespeichert", dirty: "Ungespeichert …", saving: "Speichert …", error: "Fehler beim Speichern" }[s];
    el.innerHTML = `${live}<span title="${esc(msg || "")}" style="${s === "error" ? "color:var(--ui-err)" : ""}">${txt}</span>`;
  }
  window.addEventListener("beforeunload", (e) => { if (pending.size || saveState === "saving") { flush(); e.preventDefault(); e.returnValue = ""; } });

  /* ---------- Blöcke ---------- */
  function blockItems(b) {
    if (b.t === "hl" || b.t === "lay") return (b.ids || []).map((id) => byId[id]).filter((i) => i && active(i));
    let list = b.ids ? b.ids.map((id) => id === "|" ? { gap: true } : byId[id]).filter((i) => i && (i.gap || active(i))) : itemsOf(b.cat);
    if (b.range) list = list.slice(b.range[0] || 0, b.range[1] ?? 9999);
    return list.filter((i) => i.gap || !(b.exclude || []).includes(i.id));
  }
  // Zustand eines Blocks: gezeigt/möglich, abgewählt (orange), gelöscht/fehlend (rot)
  function blockHealth(b) {
    const out = { shown: 0, total: 0, off: [], gone: [], state: "ok" };
    if (b.t === "rec") {
      if (!b.item) return null;
      const it = byId[b.item];
      out.total = 1; out.shown = active(it) ? 1 : 0;
      if (!it) out.gone.push("Produkt " + b.item + " (gelöscht)"); else if (!active(it)) out.off.push(it.name + (it.show_on === "tv" ? " (nur Fernseher)" : " (inaktiv)"));
    } else if (LISTS.includes(b.t) || b.t === "hl" || b.t === "lay") {
      if (b.t === "lay" && b.lay && !layById(b.lay)) out.gone.push("Druck-Layout gelöscht");
      out.shown = blockItems(b).filter((i) => !i.gap).length;
      if (b.ids) {
        const refs = b.ids.filter((id) => id !== "|");
        out.total = refs.length;
        for (const id of refs) { const it = byId[id]; if (!it) out.gone.push(`Produkt ${id} (gelöscht)`); else if (!active(it)) out.off.push(it.name + (it.show_on === "tv" ? " (nur Fernseher)" : " (inaktiv)")); }
        for (const id of b.exclude || []) if (byId[id] && refs.includes(id) && active(byId[id])) out.off.push(byId[id].name + " (abgewählt)");
      } else {
        if (b.cat && !catById[b.cat]) out.gone.push("Kategorie gelöscht");
        let base = itemsOf(b.cat);
        if (b.range) base = base.slice(b.range[0] || 0, b.range[1] ?? 9999);
        out.total = base.length;
        for (const it of base) if ((b.exclude || []).includes(it.id)) out.off.push(it.name + " (abgewählt)");
      }
    } else return null;
    out.state = out.gone.length ? "err" : out.off.length || out.shown < out.total ? "warn" : "ok";
    return out;
  }
  // alle Probleme eines Dokuments (für Import-Hinweis)
  function docProblems(d) {
    return d.blocks.map((b) => [b, blockHealth(b)]).filter(([, x]) => x && x.state === "err");
  }
  function commonUnit(b) {
    const its = blockItems(b).filter((i) => !i.gap);
    const u = its.map((i) => i.price2 == null ? tr(i, "price_label") : null);
    return u.length && u.every((x) => x && x === u[0]) ? u[0] : null;
  }
  // Kopfzeile: [Titel-HTML, Infotext]; kurze Zusätze (Antipaste, ca. 300 g) bleiben in der Zeile, längere Infotexte kommen darunter
  function catHead(b) {
    if (b.title && (b.title.de || b.title.en)) return [esc(T(b.title)), ""];
    const c = catById[b.cat];
    if (!c) return ["", ""];
    let sub = tr(c, "subtitle");
    const unit = commonUnit(b);
    if (b.sub === "no" || (b.sub !== "yes" && unit && norm(unit) === norm(sub))) sub = "";
    if (!sub) return [esc(tr(c, "name")), ""];
    if (sub.length > 18 || b.subPos === "below") return [esc(tr(c, "name")), esc(sub)];
    return [/\d/.test(sub) ? `${esc(tr(c, "name"))}<small>${esc(sub)}</small>` : `${esc(tr(c, "name"))} – ${esc(sub)}`, ""];
  }

  function renderBlock(b) {
    const its = blockItems(b);
    const [ht, info] = LISTS.includes(b.t) ? catHead(b) : ["", ""];
    const h = `<div class="h2">${ht}</div>${info ? `<div class="h2i">${info}</div>` : ""}`;
    const empty = LISTS.includes(b.t) && !its.some((i) => !i.gap) ? `<div class="empty">Keine aktiven Produkte</div>` : "";
    if (b.t === "dishes") return h + empty + its.filter((i) => !i.gap).map((it) => { const p = priceAt(it), d = descOf(b, it);
      return `<div class="dish${b.flow === "full" ? " flow" : ""}"><span class="n">${nameTags(b, it)}</span><span class="p">${fp(it, p.p)}</span>${d ? `<span class="d">${esc(d)}</span>` : ""}</div>`; }).join("");
    if (b.t === "list") return h + empty + priceTable(b, its);
    if (b.t === "wine") return h + empty + its.filter((i) => !i.gap).map((it) => { const p = priceAt(it), lt = tr(it, "long_description") || tr(it, "description");
      const u1 = tr(it, "price_label"), two = p.p2 != null, u2 = two ? tr(it, "price2_label") : "";
      const wu = its.some((i) => !i.gap && (tr(i, "price_label") || (i.price2 != null && tr(i, "price2_label"))));
      const ws = wu ? ' style="grid-template-columns:1fr auto auto"' : "";
      const o = tr(it, "origin") ? `<span class="o">${esc(tr(it, "origin"))}</span>` : "";
      return `<div class="wine${b.flow === "full" ? " flow" : ""}"${ws}><span class="n">${nameTags(b, it)}</span>${wu ? `<span class="u">${esc(u1)}</span>` : ""}<span class="p">${fp(it, p.p)}</span>` +
        (two ? (b.flow === "full" ? "<span></span>" : o || "<span></span>") + (wu ? `<span class="u">${esc(u2)}</span>` : "") + `<span class="p">${fp(it, p.p2)}</span>` + (b.flow === "full" ? o : "") : o) + `${lt ? `<span class="l">${esc(lt)}</span>` : ""}</div>`; }).join("");
    if (b.t === "rec") return `<div class="rec"><span class="rt"${txtCss(b)}>${esc(TX(b.text))}</span><span class="p">${active(byId[b.item]) ? fp(byId[b.item], priceAt(byId[b.item]).p) : ""}</span></div>`;
    if (b.t === "hl") return renderHl(b);
    if (b.t === "lay") return renderLay(b);
    if (b.t === "note") return `<div class="note"${txtCss(b)}>${esc(TX(b.text))}</div>`;
    if (b.t === "head") return `<div class="h3"${txtCss(b)}>${esc(TX(b.text))}</div>`;
    if (b.t === "tent") return renderTent(b);
    return "";
  }
  // Eigene Inhalte im Highlight-Block (überschreiben Name, Beschreibung, Preis, Foto des Produkts) – nur bei höchstens einem Produkt
  const hlOvOk = (b) => (b.ids || []).filter((id) => id !== "|").length <= 1;
  const hlOvAny = (b) => !!(b.ovName?.de || b.ovName?.en || b.ovDesc?.de || b.ovDesc?.en || b.ovPrice || b.ovImg);
  function renderHl(b) {
    let its = blockItems(b);
    const ov = hlOvOk(b);
    if (!its.length && ov && hlOvAny(b)) its = [null]; // ganz ohne Produkt, nur eigene Inhalte
    if (!its.length) return `<div class="empty">Highlight: Produkt auswählen (Auswahl → Produkte) oder eigene Inhalte eintragen</div>`;
    const side = hlv(b, "side");
    const title = b.title && (b.title.de || b.title.en) ? `<div class="h2">${esc(T(b.title))}</div>` : "";
    return title + `<div class="hl" style="--hbg:${hlv(b, "bg")};--hac:${hlv(b, "ac")};--iw:${hlv(b, "iw")}%;--hfs:${hlv(b, "fs")}pt;--hfc:${hlv(b, "fsC")}pt;--hfd:${hlv(b, "fsD")}pt;--hft:${hlv(b, "fsT")}pt;--hfp:${hlv(b, "fsP")}pt;--hgap:${hlv(b, "gap")}mm">` + its.map((it, n) => {
      const m = (ov && b.ovImg && mediaById[b.ovImg]) || (it && mediaById[it.image_id]), src = m ? mediaUrl(m) : "", top = side === "T", right = !top && (side === "R" || ((side === "alt" || side === "altL") && n % 2 === 1) || (side === "altR" && n % 2 === 0));
      const cat = it && catById[it.category];
      const name = (ov && T(b.ovName)) || (it ? tr(it, "name") : "");
      const d = b.noDesc ? "" : (ov && T(b.ovDesc)) || (it ? tr(it, "description") : "");
      const price = b.noPrice ? "" : ov && b.ovPrice ? esc(b.ovPrice) : it ? hlPrice(it, priceAt(it).p) : "";
      const pos = b.imX != null || b.imY != null ? `;background-position:${b.imX ?? 50}% ${b.imY ?? 50}%` : "";
      return `<div class="hlr${top ? " t" : right ? " r" : ""}${src ? "" : " noimg"}${b.noFade ? " nf" : ""}" style="height:${hlv(b, "rh")}mm">${src ? `<div class="im" style="background-image:url('${src}')${pos}"></div>` : ""}
        <div class="tx">${b.noCat ? "" : `<div class="c" style="${fontCss("h")}">${esc(T(b.cl) || (cat ? tr(cat, "name") : ""))}</div>`}<div class="n" style="${fontCss("h", 700)}">${esc(name)}</div><div class="ln"></div>${it ? hlTags(b, it) : ""}${d ? `<div class="d" style="${fontCss("desc", 400)}">${esc(d)}</div>` : ""}${price ? `<div class="p" style="${fontCss("price", 800)}">${price}</div>` : ""}</div></div>`;
    }).join("") + `</div>`;
  }
  /* ---------- Block „Signage-Layout“: Druck-Layouts aus dem Layout-Editor (1200 dpi) als Bild je Produkt ---------- */
  let HI = null;           // beim Drucken: Grundschlüssel → URL in Druckauflösung
  const tileVer = () => String(dataVersion);
  function renderLay(b) {
    const L = layById(b.lay);
    if (!L) return `<div class="empty">Signage-Layout: Druck-Layout wählen (Auswahl)</div>`;
    const its = blockItems(b);
    if (!its.length) return `<div class="empty">Signage-Layout „${esc(L.name)}“: Produkte auswählen (Auswahl → Produkte)</div>`;
    const cols = Math.max(1, Math.round(+b.cols || 1)), L2 = layById(b.lay2);
    return `<div class="lay" style="grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${b.gap ?? 3}mm">` + its.map((it, n) => {
      const l = (n % 2 === 1 && L2) || L, k = tileBase(l, it), t = TILES.get(k);
      const ok = t && t.ver === tileVer();
      return `<div class="lt${ok ? "" : " wait"}" data-lk="${esc(k)}" data-lay="${l.id}" data-it="${it.id}" style="aspect-ratio:${l.width}/${l.height}">${t ? `<img src="${t.url}" alt="">` : ""}</div>`;
    }).join("") + `</div>`;
  }
  // Datenfelder wie in der Signage (Name, Beschreibung, Preis am Stichtag, Tags …), Englisch bei EN
  function layData(it, hi) {
    const s = DATA.settings || {}, cat = catById[it.category], p = priceAt(it), m = mediaById[it.image_id];
    const pr = (v) => v == null || v === "" ? "" : formatPrice(v, s.currency ? s : { ...s, currency: "€", currency_position: "after" });
    const f = {
      id: it.id, name: it.name || "", description: it.description || "", origin: it.origin || "", long_description: it.long_description || "",
      ...englishItemFields(it), ...categoryFields(cat), tag_list: tagItems(it, s),
      type: { food: "Speisen", drink: "Getränke" }[it.type] || it.type || "", category: cat ? cat.name || "" : "",
      price: pr(p.p), price_raw: p.p, price2: pr(p.p2), price_label: it.price_label || "", price2_label: it.price2_label || "",
      price_regular: "", price2_regular: "", on_sale: false, highlighted: false, highlight_label: "",
      price_from: it.price_from ? PRICE_FROM.de : "", price_from_en: it.price_from ? PRICE_FROM.en : "",
      allergens: it.allergens || "", tags: it.tags || "", badge: it.badge || "", restaurant: s.restaurant_name || "",
      image: m ? (hi && m.original ? `${ORIGINAL_URL}/${m.original}` : mediaUrl(m)) : "",
    };
    if (S.lang === "en") {
      for (const k of ["name", "description", "origin", "long_description", "price_label", "price2_label"]) f[k] = f[k + "_en"];
      f.category = f.category_en; f.price_from = f.price_from_en;
      f.tag_list = f.tag_list.map((t) => ({ ...t, t: t.en || t.t }));
    }
    return f;
  }
  // rendert ein Layout in px Breite; zu große Leinwände (Speichergrenze des Browsers) werden schrittweise verkleinert
  async function renderTile(l, it, px, hi) {
    const media = {};
    for (const m of DATA.media) media[m.id] = hi && m.original ? `${ORIGINAL_URL}/${m.original}` : mediaUrl(m);
    let scale = Math.min(px / l.width, Math.sqrt(160e6 / (l.width * l.height)));
    for (let i = 0; i < 4; i++, scale *= 0.7) {
      try {
        const cv = await renderToCanvas(l, layData(it, hi), media, scale, { effects: false });
        const blob = await new Promise((res) => cv.toBlob(res, "image/jpeg", hi ? 0.95 : 0.9));
        const w = cv.width;
        cv.width = cv.height = 0;
        if (blob) return { url: URL.createObjectURL(blob), px: w };
      } catch (e) { console.warn("Signage-Layout: Rendern fehlgeschlagen", e); }
    }
    return null;
  }
  let tileJob = 0;
  async function fillTiles() {
    const job = ++tileJob;
    if (document.fonts) await document.fonts.ready;
    const root = document.getElementById("pages");
    if (!root) return;
    for (const n of [...root.querySelectorAll(".lt[data-lk]")]) {
      if (job !== tileJob) return; // neuer Durchlauf hat begonnen
      if (!n.isConnected) continue;
      const k = n.dataset.lk, t = TILES.get(k), need = Math.ceil(tileMm(n) * PREVIEW_DPI / 25.4);
      if (t && t.ver === tileVer() && t.px >= need * 0.95) { n.classList.remove("wait"); continue; }
      const l = layById(n.dataset.lay), it = byId[n.dataset.it];
      if (!l || !it) continue;
      const ver = tileVer(), r = await renderTile(l, it, need, false);
      if (!r) continue;
      const old = TILES.get(k);
      TILES.set(k, { ver, ...r });
      root.querySelectorAll(`.lt[data-lk="${window.CSS.escape(k)}"]`).forEach((x) => {
        let img = x.querySelector("img");
        if (!img) { img = document.createElement("img"); img.alt = ""; x.appendChild(img); }
        if (!HI) img.src = r.url;
        x.classList.remove("wait");
      });
      if (old && old.url !== r.url) setTimeout(() => URL.revokeObjectURL(old.url), 2000);
    }
  }
  // vor dem Drucken: alle Signage-Layouts in Druckauflösung rendern (mit Fortschritt, abbrechbar)
  async function hiResTiles() {
    const nodes = [...document.querySelectorAll("#pages .lt[data-lk]")];
    if (!nodes.length) return null;
    const dpi = +(doc().dpi || 300);
    let stop = false;
    const ov = document.createElement("div");
    ov.className = "rbusy";
    ov.innerHTML = `<div><b>Signage-Layouts für den Druck rendern (${dpi} dpi) …</b><progress max="${nodes.length}" value="0"></progress><div class="btns" style="margin-top:10px"><button class="btn sm">Abbrechen</button></div></div>`;
    ov.querySelector("button").onclick = () => { stop = true; };
    host.appendChild(ov);
    const bar = ov.querySelector("progress"), done = new Map();
    HI = new Map();
    if (document.fonts) await document.fonts.ready;
    for (const [i, n] of nodes.entries()) {
      if (stop) break;
      const k = n.dataset.lk, px = Math.ceil(tileMm(n) * dpi / 25.4), key = `${k}|${px}`;
      let url = done.get(key);
      if (!url) {
        const l = layById(n.dataset.lay), it = byId[n.dataset.it];
        const r = l && it ? await renderTile(l, it, px, true) : null;
        url = r && r.url;
        if (url) done.set(key, url);
      }
      if (url) {
        const img = n.querySelector("img") || n.appendChild(Object.assign(document.createElement("img"), { alt: "" }));
        img.src = url;
        HI.set(k + "|" + i, url);
        await img.decode().catch(() => {});
      }
      bar.value = i + 1;
      await new Promise((r) => setTimeout(r));
    }
    ov.remove();
    if (stop) { restoreTiles(); return false; }
    return true;
  }
  // nach dem Drucken: wieder die leichten Vorschaubilder (Druckauflösung braucht viel Speicher)
  function restoreTiles() {
    const urls = HI ? [...new Set(HI.values())] : [];
    HI = null;
    document.querySelectorAll("#pages .lt[data-lk]").forEach((n) => { const t = TILES.get(n.dataset.lk), img = n.querySelector("img"); if (img && t) img.src = t.url; });
    setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 3000);
  }
  function layPanel(b) {
    const ls = printLays(), fmm = (v) => String(Math.round((v / (1200 / 25.4)) * 10) / 10).replace(".", ",");
    const opt = (v, none) => `<option value="">${none}</option>` + ls.map((l) => `<option value="${l.id}"${l.id === v ? " selected" : ""}>${esc(l.name)} (${fmm(l.width)} × ${fmm(l.height)} mm)</option>`).join("");
    let h = ls.length ? "" : `<p class="hint top">Noch keine Druck-Layouts. In der Signage unter „Layouts“ → „+ Druck-Layout“ anlegen (Vorlagen: DIN hoch/quer, Drittel, Viertel, Highlight).</p>`;
    h += `<label class="f"><span>Druck-Layout</span><select data-k="b.lay">${opt(b.lay || "", "– wählen –")}</select></label>`;
    h += `<label class="f"><span>Jedes 2. Produkt mit (z. B. Foto rechts)</span><select data-k="b.lay2">${opt(b.lay2 || "", "– gleiches Layout –")}</select></label>`;
    h += psumHtml(b);
    h += `<div class="f2"><label class="f"><span>Nebeneinander</span>${num("b.cols", b.cols || 1, 1, 'min="1" max="6"')}</label><label class="f"><span>Abstand (mm)</span>${num("b.gap", b.gap ?? 3, 0.5, 'min="0"')}</label></div>`;
    h += `<label class="f"><span>Breite</span>${oSel("b", "half", HALF, b.half)}</label>` + oChk("b", "bottom", "Am Spalten-/Seitenende ausrichten", b.bottom);
    h += `<p class="hint">Gestaltet wird im Layout-Editor der Signage (Zweck „Druck-Layout“, 1200 dpi); Änderungen dort und an den Produkten erscheinen hier automatisch. Das Layout wird auf die Breite skaliert – Höhe nach Seitenverhältnis. Druckauflösung: Dokument → Drucken.</p>`;
    return h;
  }

  const blk = (b) => {
    const im = imOf(b);
    let st0 = blkStyle(b);
    if (im) { const v = `--it:${im.t}mm;--ib:${im.b}mm;--ig:${im.g}mm;`; st0 = st0 ? st0.replace(' style="', ` style="${v}`) : ` style="${v}"`; }
    return `<div class="blk${S.sel === b.id && !S.el ? " sel" : ""}${im ? " im" : ""}" data-id="${b.id}"${st0}>${renderBlock(b)}</div>`;
  };
  function renderBody(bs) {
    let out = "", i = 0;
    while (i < bs.length) {
      if (bs[i].half) {
        const g = [];
        while (i < bs.length && bs[i].half) g.push(bs[i++]);
        out += `<div class="halves"><div>${g.filter((b) => b.half === "L").map(blk).join("")}</div><div>${g.filter((b) => b.half === "R").map(blk).join("")}</div></div>`;
      } else out += blk(bs[i++]);
    }
    return out;
  }
  function freeEls(b) {
    return (b.els || []).map((e) => {
      const freeR = e.k === "img" && e.free && e.h;
      const pos = `left:${e.x}mm;top:${e.y}mm;width:${e.w}mm;${freeR ? `height:${e.h}mm;` : ""}`;
      const sel = (S.el === e.id ? " sel" : "") + (freeR ? " free-r" : "");
      if (e.k === "qr") {
        let inner;
        if (e.qr_mode === "image") inner = imgSrc(e.src) ? `<img src="${imgSrc(e.src)}" alt="">` : `<div class="ph">QR-Bild wählen</div>`;
        else inner = qrSvg(qrPayload(e), { color: colorOf(e.color || "#000000"), background: e.qr_clear ? "" : "#fff", margin: e.qr_margin ?? 2, ecl: e.qr_ecl || "M" }) || `<div class="ph">QR-Inhalt eingeben</div>`;
        return `<div class="el qr${sel}" data-el="${e.id}" data-b="${b.id}" style="${pos}height:${e.w}mm">${inner}<span class="rz"></span></div>`;
      }
      if (e.k === "img") {
        const src = imgSrc(e.src), dark = e.srcDark && imgSrc(e.srcDark) ? `<img class="l-dark" src="${imgSrc(e.srcDark)}" alt="">` : "";
        const inner = src ? `<img class="${dark ? "l-light" : ""}" src="${src}" alt="">${dark}` : `<div class="ph">Bild wählen</div>`;
        return `<div class="el${sel}" data-el="${e.id}" data-b="${b.id}" style="${pos}">${inner}<span class="rz"></span></div>`;
      }
      const es = elStyle(e), [ff, fw, fs] = es.font.split("|");
      return `<div class="el${sel}" data-el="${e.id}" data-b="${b.id}" style="${pos}font-family:${ffCss(ff)};font-weight:${fw};font-style:${fs};font-size:${es.fs}pt;line-height:${es.lh};color:${colorOf(es.color)};text-align:${e.align};letter-spacing:${es.ls || 0}em;${es.upper ? "text-transform:uppercase;" : ""}">${esc(fillVars(T(e.text) || e.text.de))}<span class="rz"></span></div>`;
    }).join("") + `<div class="guide"></div><div class="guide h"></div>`;
  }

  /* ---------- Seitenaufbau: Seiten → Spalten → Blöcke ---------- */
  function docCss(d) {
    let css = "", dk = "";
    for (const [k, [, sel]] of Object.entries(STY)) {
      const s = d.styles[k], [ff, fw, fst] = s.font.split("|");
      const scoped = sel.split(",").map((x) => `.page ${x.trim()}`).join(",");
      const tt = s.upper ? "uppercase" : k === "tag" && s.case !== "asis" ? "lowercase" : "none";
      css += `${scoped}{font-family:${ffCss(ff)};font-weight:${fw};font-style:${fst};font-size:${s.size}pt;color:${colorCss(s.color, false)};text-transform:${tt}}\n`;
      dk += `.desk.dark ${scoped.replace(/,/g, ",.desk.dark ")}{color:${colorCss(s.color, true)}}\n`;
    }
    const s = d.styles;
    css += `.page{font-family:${ffCss(R.split("|")[0])}}
.page .h2{margin:${s.h.before}mm 0 ${s.h.after}mm}
.page .h2:has(+ .h2i){margin-bottom:${+s.info.before || 0}mm}
.page .h2i{margin:0 0 ${Math.round(((+s.h.after || 0) + (+s.info.after || 0)) * 100) / 100}mm}
.page .body > .blk:first-child .h2,.page .body > .halves > div > .blk:first-child .h2{margin-top:0}
.page .dish,.page .wine{margin:0;padding:${+s.name.before || 0}mm 0 ${+s.name.after || 0}mm}
.page .dish:last-child,.page .wine:last-child{padding-bottom:0;margin-bottom:${+s.name.after || 0}mm}
.page .dish .d{margin:${s.desc.before}mm 0 ${s.desc.after}mm}
.page .pt{row-gap:${Math.round((+s.item.before + +s.item.after) * 100) / 100}mm;padding-top:${+s.item.before || 0}mm;margin-bottom:${Math.round((+s.item.after + 1) * 100) / 100}mm}
.page .pt .hd,.page .pt .h0{margin:var(--hdb,${+s.unit.before || 0}mm) 0 var(--hda,${+s.unit.after || 0}mm)}
.page .pt .hd{color:var(--hdc,${colorCss(s.unit.color, false)})}
.page .wine .o{margin:${s.origin.before}mm 0 ${s.origin.after}mm}
.page .wine .l{margin:${s.long.before}mm 0 ${s.long.after}mm}
.page .note,.page .rec{margin:${s.note.before}mm 0 ${s.note.after}mm}
.page .body > .blk:first-child > .note,.page .body > .blk:first-child > .rec{margin-top:0}
.page{--pw:${(s.price.size * 1.45).toFixed(1)}mm}
${s.tag && s.tag.frame === false ? ".page .tag{border-color:transparent;padding:0;margin-left:1.2mm}\n.page .tgs .tag + .tag{margin-left:1.6mm}\n" : ""}`;
    dk += `.desk.dark .page .pt .hd{color:var(--hdc,${colorCss(s.unit.color, true)})}\n`;
    return css + `@media screen{${dk}}`;
  }
  let overflow = new Set();
  function renderPages() {
    const d = doc(), el = document.getElementById("pages");
    document.getElementById("pagesize").textContent = `@media print{@page{size:${d.w}mm ${d.h}mm;margin:0}}`;
    document.getElementById("docstyle").textContent = docCss(d);
    const { pages, header } = layout();
    const vars = `width:${d.w}mm;height:${d.h}mm;line-height:${d.lh || 1.28};--mt:${d.margin.t}mm;--mr:${d.margin.r}mm;--mb:${d.margin.b}mm;--ml:${d.margin.l}mm;--cg:${d.cols > 1 ? d.colGap : 0}mm`;
    const panelW = d.w / d.cols;
    el.innerHTML = pages.map((pg, pi) => {
      const cols = Array.from({ length: d.cols }, (_, ci) => pg.cols[ci] || []);
      let frees = "";
      const colHtml = cols.map((bs, ci) => {
        const fr = bs.filter((b) => b.t === "free"), rest = bs.filter((b) => b.t !== "free");
        fr.forEach((b) => { frees += `<div class="free${S.sel === b.id && !S.el ? " sel" : ""}" data-id="${b.id}" style="left:${ci * panelW}mm;width:${panelW}mm">${freeEls(b)}</div>`; });
        const main = rest.filter((b) => !b.bottom), foot = rest.filter((b) => b.bottom);
        const tents = main.length && main.every((b) => b.t === "tent");
        return `<div class="col" data-k="${pi}-${ci}"><div class="body${tents ? " tents" : ""}">${renderBody(main)}</div>${foot.length ? `<div class="foot">${foot.map(blk).join("")}</div>` : ""}</div>`;
      }).join("");
      const head = pi === 0 && header ? `<div class="head${isLight(header.bg) ? " light" : ""}" data-id="${header.id}" style="height:${header.h}mm;--hbg:${header.bg}"><div class="free" style="left:0;right:0" data-id="${header.id}">${freeEls(header)}</div></div>` : "";
      const folds = d.folds ? Array.from({ length: d.cols - 1 }, (_, i) => `<div class="fold" style="left:${(i + 1) * panelW}mm"></div>`).join("") : "";
      // Falzmarken: kurze Striche am oberen/unteren Papierrand an jeder Falzposition (werden gedruckt)
      const marks = d.foldMarks ? Array.from({ length: d.cols - 1 }, (_, i) => `<div class="fmark t" style="left:${(i + 1) * panelW}mm"></div><div class="fmark b" style="left:${(i + 1) * panelW}mm"></div>`).join("") : "";
      return `<div class="pwrap"><div class="pnum">${pi + 1}</div><div class="page" style="${vars}">${head}<div class="cols${d.rules ? " rules" : ""}" style="grid-template-columns:repeat(${d.cols},minmax(0,1fr))">${colHtml}</div>${frees}${folds}${marks}</div></div>`;
    }).join("");
    alignCols(el);
    wrapDesc(el);
    overflow = new Set();
    el.querySelectorAll(".col").forEach((c) => { const b = c.querySelector(".body"); if (b.scrollHeight > b.clientHeight + 2) { c.classList.add("over"); overflow.add(c.dataset.k); } });
    overWarn();
    el.querySelectorAll(".blk[data-id]").forEach((n) => n.addEventListener("click", (e) => { e.stopPropagation(); select(n.dataset.id, null, false); }));
    el.querySelectorAll(".free").forEach((n) => n.addEventListener("pointerdown", (e) => { if (e.target.closest(".el")) return; e.stopPropagation(); select(n.dataset.id, null, false); }));
    el.querySelectorAll(".el").forEach(bindDrag);
    drawVLines(el);
    drawGuides();
    fillTiles();
  }

  // Überlauf: Hinweis in der Leiste (Klick springt hin)
  function overPages() { return [...new Set([...overflow].map((k) => +k.split("-")[0] + 1))]; }
  function overText() {
    const ps = overPages(), d = doc();
    if (!ps.length) return "";
    const cols = [...overflow].map((k) => k.split("-").map(Number));
    const one = d.cols > 1 && cols.length === 1 ? ` (Spalte ${cols[0][1] + 1})` : "";
    return ps.length === 1 ? `Seite ${ps[0]}${one} läuft über` : `Seiten ${ps.join(", ")} laufen über`;
  }
  function overWarn() {
    const bt = document.getElementById("overWarn");
    if (!bt) return;
    const t = overText();
    bt.hidden = !t;
    bt.querySelector("span").textContent = t; bt.title = t ? `Achtung: ${t} – was nicht auf die Seite passt, fehlt im Ausdruck. Klick zeigt die Stelle.` : "";
    bt.title = "Inhalt passt nicht auf die Seite und wird abgeschnitten – Klick zeigt die Stelle";
  }

  /* ---------- Abstände anzeigen (wie Formatierungszeichen, aber für das Layout) ---------- */
  function drawGuides(scope) {
    (scope || document.getElementById("pages")).querySelectorAll(".gl").forEach((g) => g.remove());
    document.getElementById("ptools") && document.getElementById("tbGuides").classList.toggle("on", !!S.guides);
    if (!scope) deskNote();
    if (!S.guides && !scope) return;
    (scope || document.getElementById("pages")).querySelectorAll(".page").forEach((page) => {
      const pr = page.getBoundingClientRect(), sc = pr.width / page.offsetWidth || 1;
      let out = "";
      const box = (x, y, w, h, cls) => { if (w > 0.3 && h > 0.3) out += `<div class="${cls}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px"></div>`; };
      let n = 0;
      for (const [sel] of GSEL) for (const e of page.querySelectorAll(sel)) {
        if (e.closest(".free, .head")) continue;
        const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
        const x = (r.left - pr.left) / sc, y = (r.top - pr.top) / sc, w = r.width / sc, hh = r.height / sc;
        const m = ["Top", "Right", "Bottom", "Left"].map((k) => parseFloat(cs["margin" + k]) || 0);
        const p = ["Top", "Right", "Bottom", "Left"].map((k) => parseFloat(cs["padding" + k]) || 0);
        const id = "g" + (n++); e.dataset.g = id;
        // Außenabstand (orange) um den Rahmen herum
        if (m[0] > 0) box(x, y - m[0], w, m[0], "m"); if (m[2] > 0) box(x, y + hh, w, m[2], "m");
        if (m[3] > 0) box(x - m[3], y, m[3], hh, "m"); if (m[1] > 0) box(x + w, y, m[1], hh, "m");
        // Innenabstand (grün) innerhalb des Rahmens
        if (p[0]) box(x, y, w, p[0], "p"); if (p[2]) box(x, y + hh - p[2], w, p[2], "p");
        if (p[3]) box(x, y + p[0], p[3], hh - p[0] - p[2], "p"); if (p[1]) box(x + w - p[1], y + p[0], p[1], hh - p[0] - p[2], "p");
        out += `<div class="c${e.classList.contains("blk") ? " blkc" : ""}" data-g="${id}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px"></div>`;
        // Zeilenabstand (violett) in Rastern (Preislisten)
        const rg = parseFloat(cs.rowGap) || 0;
        if (cs.display === "grid" && rg > 0) {
          const rows = new Map();
          for (const c of e.children) { const cr = c.getBoundingClientRect(); const t = Math.round((cr.top - pr.top) / sc); const b0 = (cr.bottom - pr.top) / sc; rows.set(t, Math.max(rows.get(t) || 0, b0)); }
          const ts = [...rows.keys()].sort((a, b) => a - b);
          for (let i = 0; i + 1 < ts.length; i++) { const bot = rows.get(ts[i]); box(x + p[3], bot, w - p[3] - p[1], Math.min(rg, ts[i + 1] - bot), "g"); }
        }
      }
      const g = document.createElement("div"); g.className = "gl"; g.innerHTML = out; page.appendChild(g);
    });
  }
  let hovG = null;
  function guideInfo(ev, force) {
    const tip = document.getElementById("ginfo");
    if ((!S.guides && !force) || !ev) { tip.style.display = "none"; if (hovG) hovG.classList.remove("hov"); hovG = null; return; }
    let e = null, def = null;
    for (let n = ev.target; n && n.closest && n.closest(".page"); n = n.parentElement) {
      def = GSEL.find(([sel]) => n.matches(sel)); if (def && n.dataset.g) { e = n; break; }
    }
    if (hovG) hovG.classList.remove("hov"); hovG = null;
    if (!e) { tip.style.display = "none"; return; }
    const page = e.closest(".page"), c = page.querySelector(`.gl [data-g="${e.dataset.g}"]`);
    if (c) { c.classList.add("hov"); hovG = c; }
    const cs = getComputedStyle(e), mm = (v) => (parseFloat(v) / PXMM).toFixed(1).replace(".", ",").replace(",0", "");
    const four = (k) => ["Top", "Right", "Bottom", "Left"].map((s2) => mm(cs[k + s2])).join(" / ");
    let name = def[1];
    if (e.classList.contains("blk")) { const b = doc().blocks.find((x) => x.id === e.dataset.id) || (tplSample && tplSample.id === e.dataset.id ? tplSample : null); if (b) name += ": " + esc(blockLabel(b)) + ((b.box && Object.keys(b.box).length) ? " (eigene Abstände)" : ""); }
    const rg = parseFloat(cs.rowGap) || 0;
    tip.innerHTML = `<b>${name}</b><br><span class="k">Außen</span> ${four("margin")} mm<br><span class="k">Innen</span> ${four("padding")} mm` +
      (cs.display === "grid" && rg ? `<br><span class="k">Zeilen</span> ${mm(cs.rowGap)} mm` : "") + `<br><span class="k">Höhe</span> ${mm(e.getBoundingClientRect().height / ((page.getBoundingClientRect().width / page.offsetWidth) || 1))} mm` +
      `<br><span class="k">${esc(def[2])}</span>` + `<br><span class="k">Reihenfolge: oben / rechts / unten / links</span>`;
    tip.style.display = "block";
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = Math.min(window.innerWidth - tw - 8, ev.clientX + 16) + "px";
    tip.style.top = Math.min(window.innerHeight - th - 8, ev.clientY + 16) + "px";
  }

  /* ---------- Freie Elemente: ziehen, Größe ändern ---------- */
  function bindDrag(node) {
    node.addEventListener("pointerdown", (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const [b, e] = findEl(node.dataset.b, node.dataset.el);
      if (!e) return;
      if (S.el !== e.id) select(b.id, e.id, false);
      const n = document.querySelector(`.el[data-el="${e.id}"]`), hostEl = n.parentElement;
      if (histTimer) checkpoint(); // Stand vor dem Ziehen festhalten
      dragging = true;
      const resize = ev.target.classList.contains("rz");
      const z = S.zoom * MM, sx = ev.clientX, sy = ev.clientY, o = { x: e.x, y: e.y, w: e.w, h: e.h };
      const W = hostEl.clientWidth / MM, H = hostEl.clientHeight / MM;
      const gv = hostEl.querySelector(".guide:not(.h)"), gh = hostEl.querySelector(".guide.h");
      n.setPointerCapture(ev.pointerId);
      let moved = false;
      const move = (m) => {
        moved = true;
        const dx = (m.clientX - sx) / z, dy = (m.clientY - sy) / z;
        if (resize) {
          e.w = Math.max(5, Math.round((o.w + dx) * 2) / 2); n.style.width = e.w + "mm";
          if (e.k === "img" && e.free && o.h) { e.h = Math.max(3, Math.round((o.h + dy) * 2) / 2); n.style.height = e.h + "mm"; } // frei: Breite und Höhe
          return;
        }
        let x = Math.round((o.x + dx) * 2) / 2, y = Math.round((o.y + dy) * 2) / 2;
        const hmm = n.offsetHeight / MM, cx = x + e.w / 2, cy = y + hmm / 2;
        const snapX = Math.abs(cx - W / 2) < 2, snapY = Math.abs(cy - H / 2) < 2;
        if (snapX) x = Math.round((W / 2 - e.w / 2) * 10) / 10;
        if (snapY) y = Math.round((H / 2 - hmm / 2) * 10) / 10;
        gv.style.display = snapX ? "block" : "none"; gv.style.left = W / 2 + "mm";
        gh.style.display = snapY ? "block" : "none"; gh.style.top = H / 2 + "mm";
        e.x = x; e.y = y; n.style.left = x + "mm"; n.style.top = y + "mm";
      };
      const up = () => {
        n.removeEventListener("pointermove", move); n.removeEventListener("pointerup", up);
        dragging = false;
        gv.style.display = gh.style.display = "none";
        if (moved) { save(); inspector(); }
      };
      n.addEventListener("pointermove", move); n.addEventListener("pointerup", up);
    });
  }
  const onKey = (ev) => {
    if (ev.key === "Escape" && document.querySelector(".menu")) { document.querySelectorAll(".menu").forEach((m) => m.remove()); return; }
    if (S.view !== "edit") return;
    // Strg/Cmd+P: wie „Drucken / PDF“ (Signage-Layouts vorher in Druckauflösung rendern)
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && ev.key.toLowerCase() === "p") { ev.preventDefault(); document.getElementById("exportBtn").click(); return; }
    if (ev.key === "Escape" && painter) { painter = null; syncFmt(); return; }
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && /^[zy]$/i.test(ev.key)) {
      const t = document.activeElement;
      if (t && (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && !["checkbox", "range", "color"].includes(t.type)))) return; // Textfelder: eigenes Rückgängig
      ev.preventDefault(); stepHist(ev.key.toLowerCase() === "y" || ev.shiftKey ? 1 : -1); return;
    }
    if (!S.el || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    const [b, e] = findEl(S.sel, S.el);
    if (!e) return;
    const stp = ev.shiftKey ? 5 : 0.5, k = ev.key;
    if (k === "ArrowLeft") e.x -= stp; else if (k === "ArrowRight") e.x += stp; else if (k === "ArrowUp") e.y -= stp; else if (k === "ArrowDown") e.y += stp;
    else if (k === "Delete" || k === "Backspace") { b.els = b.els.filter((x) => x !== e); S.el = null; render(); return; }
    else return;
    ev.preventDefault(); render();
  };

  /* ---------- Zoom ---------- */
  let desk;
  function setZoom(z, cx, cy) {
    z = Math.min(3, Math.max(0.05, z));
    const r = desk.getBoundingClientRect();
    cx = cx ?? r.left + r.width / 2; cy = cy ?? r.top + r.height / 2;
    const px = desk.scrollLeft + cx - r.left, py = desk.scrollTop + cy - r.top, f = z / S.zoom;
    S.zoom = z; syncZoom();
    desk.scrollLeft = px * f - (cx - r.left); desk.scrollTop = py * f - (cy - r.top);
    saveUi();
  }

  /* ---------- Gliederung ---------- */
  function blockLabel(b) {
    if (b.t === "free") return b.name || "Freie Fläche";
    if (b.t === "header") return "Kopfbereich";
    if (b.t === "rec" || b.t === "note" || b.t === "head") return T(b.text) || TYPES[b.t].n;
    if (b.t === "tent") { const x = tentTexts(b); return "Tischaufsteller: " + x.main + (x.alt ? " / " + x.alt : ""); }
    if (b.t === "hl") return T(b.title) || "Highlight: " + (blockItems(b).map((i) => i.name).join(", ") || "kein Produkt");
    if (b.t === "lay") return `${(layById(b.lay) || {}).name || "Signage-Layout"}: ` + (blockItems(b).map((i) => i.name).join(", ") || "kein Produkt");
    const tmp = document.createElement("div");
    tmp.innerHTML = catHead(b)[0].replace(/<small>/, " ");
    const t = tmp.textContent || (b.ids ? "Eigene Auswahl" : "(Kategorie fehlt)");
    return b.range && !b.ids ? `${t} (${(b.range[0] || 0) + 1}–${Math.min(b.range[1] ?? 9999, itemsOf(b.cat).length)})` : t;
  }
  const elLabel = (e) => e.k === "qr" ? "QR: " + (qrLabel(e) || "leer") : e.k === "img" ? (mediaById[e.src] ? mediaById[e.src].name : "Bild") : (T(e.text) || e.text.de || "Text").split("\n")[0];
  function blockMeta(b) {
    const out = [];
    const hl = blockHealth(b);
    if (hl) {
      const tip = hl.state === "ok" ? `${hl.shown} von ${hl.total} Produkten` : [hl.gone.length ? "Fehlt:\n" + hl.gone.join("\n") : "", hl.off.length ? "Nicht gezeigt:\n" + hl.off.join("\n") : ""].filter(Boolean).join("\n\n");
      out.push(`<span class="cnt ${hl.state}" title="${esc(tip)}">${hl.shown}/${hl.total}</span>`);
    }
    if (LISTS.includes(b.t)) {
      const its = blockItems(b).filter((i) => !i.gap);
      if (b.ids && new Set(its.map((i) => i.category)).size > 1) out.push(`<svg class="i s" style="color:var(--ui-accent)"><title>Produkte aus mehreren Kategorien</title><use href="#i-link"/></svg>`);
      if (S.lang === "en") { const miss = its.filter((i) => missingEn(i, "name") || missingEn(i, "description")).length; if (miss) out.push(`<span class="badge warn" title="Englischer Text fehlt">EN ${miss}</span>`); }
      if (its.some(changedAt)) out.push(`<span class="badge info" title="Preise am gewählten Datum geändert">neu</span>`);
    }
    if (b.bottom) out.push(`<span class="m">unten</span>`);
    if (b.box && Object.keys(b.box).length) out.push(`<svg class="i s" style="color:var(--ui-muted)"><title>Eigene Abstände</title><use href="#i-guides"/></svg>`);
    return out.join("");
  }
  function renderOutline() {
    const d = doc(), el = document.getElementById("outline");
    let p = 0, c = 0, html = "", started = false;
    const lab = () => d.cols > 1 ? (c === 0 ? `Seite ${p + 1} · Spalte 1` : `Spalte ${c + 1}`) : `Seite ${p + 1}`;
    const over = () => overflow.has(`${p}-${c}`) ? `<span class="badge err">läuft über</span>` : "";
    d.blocks.forEach((b, idx) => {
      if (b.t === "break") {
        if (b.k === "page") { p++; c = 0; } else c++;
        html += `<div class="row pb${b.k === "page" ? " pg" : ""}${overflow.has(`${p}-${c}`) ? " err" : ""}${S.sel === b.id ? " sel" : ""}" draggable="true" data-idx="${idx}" data-id="${b.id}"><svg class="i s grip"><use href="#i-grip"/></svg><span>${lab()}</span>${over()}<span class="line"></span></div>`;
        return;
      }
      if (!started && b.t !== "header") { started = true; html += `<div class="row pb pg${overflow.has("0-0") ? " err" : ""}"><span>${lab()}</span>${over()}<span class="line"></span></div>`; }
      const ty = TYPES[b.t] || TYPES.note, fixed = b.t === "header";
      html += `<div class="row${S.sel === b.id && !S.el ? " sel" : ""}${b.half ? " half" : ""}" draggable="${!fixed}" data-idx="${idx}" data-id="${b.id}">
        <svg class="i s grip"><use href="#i-grip"/></svg><svg class="i" style="color:var(--ui-muted)"><use href="#${b.half ? "i-half" : ty.i}"/></svg>
        <span class="t" title="${esc(ty.n)}">${esc(blockLabel(b))}</span>${blockMeta(b)}</div>`;
      if (b.els) html += b.els.map((e) => `<div class="row sub${S.el === e.id ? " sel" : ""}" data-id="${b.id}" data-el="${e.id}"><svg class="i s"><use href="#${elIcon(e)}"/></svg><span class="t">${esc(elLabel(e))}</span></div>`).join("");
    });
    el.innerHTML = html;
    el.querySelectorAll(".row[data-id]").forEach((r) => {
      r.addEventListener("click", () => select(r.dataset.id, r.dataset.el || null, true));
      if (r.getAttribute("draggable") !== "true") return;
      r.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/plain", r.dataset.idx); r.style.opacity = 0.4; });
      r.addEventListener("dragend", () => { r.style.opacity = ""; });
    });
    el.querySelectorAll(".row[data-idx]").forEach((r) => {
      r.addEventListener("dragover", (e) => { e.preventDefault(); r.classList.add("drop-before"); });
      r.addEventListener("dragleave", () => r.classList.remove("drop-before"));
      r.addEventListener("drop", (e) => {
        e.preventDefault(); r.classList.remove("drop-before");
        const from = +e.dataTransfer.getData("text/plain"), to = +r.dataset.idx, arr = doc().blocks;
        if (isNaN(from) || from === to || arr[to].t === "header") return;
        const [m] = arr.splice(from, 1);
        arr.splice(from < to ? to - 1 : to, 0, m);
        render();
      });
    });
  }

  /* ---------- Rechte Seitenleiste ---------- */
  const fontSel = (k, v) => {
    const opts = FONTS.some(([f]) => f === v) ? FONTS : [[v, v.split("|")[0] + " (nicht installiert)"], ...FONTS];
    return `<select data-k="${k}">${opts.map(([f, n]) => `<option value="${esc(f)}"${f === v ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  };
  // Seitenleiste aufräumen: Erklärtexte werden Tooltips (am Feld beim Überfahren, allgemeine als Info-Symbol an
  // der Überschrift), Abschnitte (h4) werden einklappbar – der Zustand bleibt beim Wechsel zwischen Elementen.
  try { JSON.parse(localStorage.getItem("signage-print-secs") || "[]").forEach((k) => SECS.add(k)); } catch (e) { /* egal */ }
  let tipEl = null, tipTimer = null, tipFor = null;
  function initTips() {
    tipEl = document.createElement("div"); tipEl.className = "tip"; host.appendChild(tipEl);
    const hide = () => { clearTimeout(tipTimer); tipFor = null; tipEl.style.display = "none"; };
    host.addEventListener("mouseover", (ev) => {
      const n = ev.target.closest && ev.target.closest("[data-tip]");
      if (n === tipFor) return;
      hide();
      if (!n) return;
      tipFor = n;
      tipTimer = setTimeout(() => {
        if (!n.isConnected) return;
        tipEl.textContent = n.dataset.tip; tipEl.style.display = "block";
        const r = n.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
        let x = r.left - w - 10, y = r.top;                       // bevorzugt links neben dem Feld (Seitenleiste rechts)
        if (x < 8) { x = Math.min(window.innerWidth - w - 8, Math.max(8, r.left)); y = r.bottom + 6; }
        if (y + h > window.innerHeight - 8) y = Math.max(8, window.innerHeight - h - 8);
        tipEl.style.left = x + "px"; tipEl.style.top = y + "px";
      }, n.classList.contains("ii") ? 120 : 450);
    });
    host.addEventListener("pointerdown", hide);
    host.addEventListener("mouseleave", hide);
  }

  let lastSel = null;
  function inspector() {
    if (S.sel && S.sel !== lastSel && LAY.cr) { LAY.cr = false; applyLayout(); }
    lastSel = S.sel;
    document.querySelectorAll("#tabs button[data-v]").forEach((b) => b.classList.toggle("on", b.dataset.v === S.tab));
    const el = document.getElementById("insp");
    const sc = el.parentElement.scrollTop, openD = el.querySelector("details.sty[open]");
    if (openD) S.openSty = openD.dataset.sty;
    el.innerHTML = S.tab === "doc" ? docPanel() : S.tab === "sty" ? styPanel() : selPanel();
    tidy(el);
    bindInputs(el);
    if (prodRefresh) prodRefresh();
    el.parentElement.scrollTop = sc;
  }
  function selPanel() {
    const b = doc().blocks.find((x) => x.id === S.sel);
    if (!b) return `<h3>Auswahl</h3><p class="hint keep">Block oder Element in der Gliederung oder direkt in der Vorschau anklicken.</p>
      <p class="hint keep">Blöcke per Ziehen in der Gliederung umsortieren. Seiten- und Spaltenumbrüche sind eigene Zeilen.</p>
      <p class="hint keep">Freie Flächen (Titelseite, Rückseite, Kopfbereich): Elemente frei ziehen, blauer Punkt rechts unten ändert die Breite. Pfeiltasten verschieben um 0,5 mm, mit Umschalt um 5 mm.</p>
      <p class="hint keep">Zoom: Strg/Cmd + Mausrad. Mausrad scrollt, mit Umschalt seitlich.</p>
      <p class="hint keep">Produkte, Preise und Kategorien kommen live aus der Signage – Änderungen dort erscheinen hier sofort, mit den Preisen zum gewählten Datum.</p>`;
    const ty = TYPES[b.t] || TYPES.note;
    if (S.el) { const e = (b.els || []).find((x) => x.id === S.el); if (e) return elPanel(b, e); }
    let h = `<h3><svg class="i"><use href="#${ty.i}"/></svg>${esc(ty.n)}</h3>`;
    if (b.t === "free" || b.t === "header") {
      if (b.t === "free") h += `<label class="f"><span>Name</span><input type="text" data-k="b.name" value="${esc(b.name || "")}"></label><p class="hint">Füllt die ganze Spalte bzw. Seite (randlos). Position der Elemente in mm ab der linken oberen Ecke.</p>`;
      if (b.t === "header") h += `<div class="colrow" style="gap:10px;margin-bottom:10px"><label class="f" style="flex:1;margin:0"><span>Höhe (mm)</span>${num("b.h", b.h, 1)}</label><label class="f" style="margin:0"><span>Hintergrund</span><input type="color" data-k="b.bg" value="${b.bg}"></label></div>${hexRow("b.bg", b.bg)}<div style="height:10px"></div>`;
      h += `<h4>Elemente</h4>` + b.els.map((e) => `<div class="row sub" data-pick="${e.id}" style="margin-left:0"><svg class="i s"><use href="#${elIcon(e)}"/></svg><span class="t">${esc(elLabel(e))}</span></div>`).join("");
      h += `<div class="btns" style="margin-top:10px"><button class="btn sm" data-act="addText"><svg class="i s"><use href="#i-text"/></svg>Text hinzufügen</button><button class="btn sm" data-act="addImg"><svg class="i s"><use href="#i-img"/></svg>Bild hinzufügen</button><button class="btn sm" data-act="addQr"><svg class="i s"><use href="#i-qr"/></svg>QR-Code hinzufügen</button></div>`;
      return h + delBtn();
    }
    if (b.t === "break") return `<h3><svg class="i"><use href="#${b.k === "page" ? "i-break" : "i-colbreak"}"/></svg>${b.k === "page" ? "Seitenumbruch" : "Spaltenumbruch"}</h3>
      <label class="f"><span>Art</span><select data-k="b.k"><option value="page"${b.k === "page" ? " selected" : ""}>Neue Seite</option><option value="col"${b.k === "col" ? " selected" : ""}>Neue Spalte</option></select></label>` + delBtn();
    if (LISTS.includes(b.t)) {
      const cat = catById[b.cat];
      h += `<div class="f2"><label class="f"><span>Überschrift DE</span><input type="text" data-k="b.title.de" placeholder="${esc(cat?.name || "")}" value="${esc(b.title?.de || "")}"></label>
            <label class="f"><span>Überschrift EN</span><input type="text" data-k="b.title.en" placeholder="${esc(cat?.name_en || "")}" value="${esc(b.title?.en || "")}"></label></div>`;
      h += `<label class="f"><span>Darstellung</span><select data-k="b.t">${LISTS.map((t) => `<option value="${t}"${t === b.t ? " selected" : ""}>${TYPES[t].n}</option>`).join("")}</select></label>`;
      h += `<label class="f"><span>Produkte</span><select data-k="src"><option value="cat"${!b.ids ? " selected" : ""}>Alle aus Kategorie (automatisch, auch neue)</option><option value="ids"${b.ids ? " selected" : ""}>Eigene Auswahl</option></select></label>`;
      if (!b.ids) {
        const all = itemsOf(b.cat), ex = b.exclude || [];
        h += `<label class="f"><span>Kategorie</span><select data-k="b.cat">${catOptions(b.cat)}</select></label>`;
        const nOn = all.filter((it) => !ex.includes(it.id)).length;
        h += `<div class="f"><span>Enthaltene Produkte</span><div class="psum"><span>${nOn === all.length ? `Alle ${all.length}` : `${nOn} von ${all.length}`}</span><button class="btn sm" data-act="prodDlg"><svg class="i s"><use href="#i-list"/></svg>Auswählen …</button></div></div>`;
        h += `<div class="f2"><label class="f"><span>Ab Produkt Nr.</span><input type="number" min="1" step="1" data-k="r.from" value="${b.range ? (b.range[0] || 0) + 1 : ""}" placeholder="1"></label>
          <label class="f"><span>Bis Produkt Nr.</span><input type="number" min="1" step="1" data-k="r.to" value="${b.range && b.range[1] != null && b.range[1] < 9999 ? b.range[1] : ""}" placeholder="alle"></label></div>
          <p class="hint" style="margin-top:-4px">Lange Kategorien aufteilen: denselben Block zweimal anlegen (z. B. 1–15 und ab 16) und dazwischen einen Spalten- oder Seitenumbruch.</p>`;
      } else {
        h += psumHtml(b);
      }
      h += `<label class="f"><span>Wort am Namensanfang weglassen</span><input type="text" data-k="b.strip" placeholder="z. B. Spaghetti" value="${esc(b.strip || "")}"></label>`;
      const sub = !!cat?.subtitle && !(b.title && (b.title.de || b.title.en));
      h += optFields(b.t, b, "b", { sub, subHint: sub ? `<p class="hint" style="margin-top:-4px">„${esc(cat.subtitle)}“ – automatisch: kurze Zusätze in der Überschrift, längere Infotexte in der Zeile darunter, weg wenn gleich der Größe.</p>` : "" });
      h += `<p class="hint top">Preise kommen live aus den Produkten (Stand ${fmtDate(S.date)}). Texte ändert man am Produkt in der Signage, nicht in der Karte.</p>`;
    } else if (b.t === "hl") {
      h += hlFields(b);
    } else if (b.t === "lay") {
      h += layPanel(b);
    } else if (b.t === "tent") {
      h += tentPanel(b);
    } else {
      h += `<label class="f"><span>Text DE</span><textarea rows="2" data-k="b.text.de">${esc(b.text?.de || "")}</textarea></label><label class="f"><span>Text EN (leer = deutscher Text)</span><textarea rows="2" data-k="b.text.en">${esc(b.text?.en || "")}</textarea></label>` + VAR_BTNS;
      if (b.t === "rec") h += `<label class="f"><span>Preis von Produkt</span><select data-k="b.item">${itemOptions(b.item, "Kein Preis")}</select></label>`;
      h += optFields(b.t, b, "b");
    }
    if (!["free", "header", "break"].includes(b.t)) {
      const own = b.box && Object.keys(b.box).length;
      h += boxSec("b", b, "Abstände dieses Blocks (mm)");
      h += `<p class="hint">Leer = Standard aus „Dokument → Block-Abstände“ (grau angezeigt).</p>${own ? `<div class="btns"><button class="btn sm" data-act="resetBox"><svg class="i s"><use href="#i-reset"/></svg>Abstände auf Standard</button></div>` : ""}`;
      if (TPL_TYPES.includes(b.t)) h += `<h4>Vorlage</h4><div class="btns"><button class="btn sm" data-act="resetTpl" title="Darstellung (Abstände, Beschreibungen, Umbruch, Breite …) wie bei einem neu eingefügten Block; Kategorie, Produkte und Texte bleiben"><svg class="i s"><use href="#i-reset"/></svg>Auf Standard zurücksetzen</button><button class="btn sm" data-act="saveTpl" title="Darstellung dieses Blocks als Vorlage für neue Blöcke dieser Art speichern"><svg class="i s"><use href="#i-tpl"/></svg>Als Vorlage speichern</button></div>`;
    }
    return h + delBtn(true);
  }
  // Produktauswahl im Popup (Platz in der Seitenleiste sparen); in der Seitenleiste nur eine Zusammenfassung
  function psumHtml(b) {
    const ids = (b.ids || []).filter((id) => id !== "|"), bad = ids.filter((id) => !byId[id] || !active(byId[id])).length;
    return `<div class="f"><span>${b.t === "hl" || b.t === "lay" ? "Produkte" : "Auswahl (auch aus anderen Kategorien)"}</span><div class="psum"><span>${ids.length ? `${ids.length} Produkt${ids.length === 1 ? "" : "e"}` : "Noch keines"}${bad ? ` <span class="badge warn">${bad} inaktiv/gelöscht</span>` : ""}</span><button class="btn sm" data-act="prodDlg"><svg class="i s"><use href="#i-list"/></svg>Auswählen …</button></div></div>`;
  }
  function prodHtml(b) {
    if (!b.ids) {
      const all = itemsOf(b.cat), ex = b.exclude || [];
      return `<p class="hint keep" style="margin-top:0">Häkchen weg = in dieser Karte weglassen. Neue Produkte der Kategorie „${esc(catById[b.cat]?.name || "")}“ kommen automatisch dazu.</p>
        <div class="btns" style="margin-bottom:8px"><button class="btn sm" data-exall>Alle</button><button class="btn sm" data-exnone>Keine</button></div>
        <div class="plist">${all.map((it, n) => `<label><input type="checkbox" data-ex="${it.id}"${ex.includes(it.id) ? "" : " checked"}>${esc(it.name)}<small>${n + 1}</small></label>`).join("") || `<span class="hint">Keine aktiven Produkte</span>`}</div>`;
    }
    const hl = b.t === "hl" || b.t === "lay";
    return `<p class="hint keep" style="margin-top:0">${hl ? (b.t === "lay" ? "Ein Layout je Produkt, Reihenfolge wie hier." : "Ein Abschnitt je Produkt, Reihenfolge wie hier.") : "Auch aus anderen Kategorien, Reihenfolge wie hier. „Abstand“ beginnt eine neue Tabelle."}</p>
      <div class="plist">${b.ids.map((id, n) => {
        if (id === "|") return `<div class="pr gap">— Abstand / neue Tabelle —<button class="x" data-act="rmId" data-i="${n}" title="Entfernen"><svg class="i s"><use href="#i-x"/></svg></button></div>`;
        const it = byId[id];
        return `<div class="pr">${it ? esc(it.name) + (active(it) ? "" : ` <span class="badge warn">inaktiv</span>`) + (hl && !mediaById[it.image_id] ? ` <span class="badge warn">ohne Foto</span>` : "") : `<span class="badge err">gelöscht</span>`}<small>${esc(it ? catById[it.category]?.name || "" : "")}</small>
          <button class="x" data-act="mvId" data-i="${n}" title="Nach oben"><svg class="i s"><use href="#i-up"/></svg></button><button class="x" data-act="rmId" data-i="${n}" title="Entfernen"><svg class="i s"><use href="#i-x"/></svg></button></div>`;
      }).join("") || `<span class="hint">Noch kein Produkt</span>`}</div>
      <label class="f" style="margin-top:10px"><span>Produkt hinzufügen</span><select data-act-sel="addId">${itemOptions("", "Produkt wählen …")}</select></label>
      ${hl ? "" : `<div class="btns"><button class="btn sm" data-act="addGap">Abstand einfügen</button></div>`}`;
  }
  let prodRefresh = null;
  function prodDlg(b) {
    const bk = dlg(`Produkte – ${esc(blockLabel(b))}`, `<div class="pdl"></div>`, [["Fertig", "primary"]]);
    const body = bk.querySelector(".pdl");
    const fill = () => {
      if (!bk.isConnected || !doc().blocks.includes(b)) { prodRefresh = null; bk.remove(); return; }
      const pl = body.querySelector(".plist"), sc = pl ? pl.scrollTop : 0;
      body.innerHTML = prodHtml(b);
      bindInputs(body);
      const ea = body.querySelector("[data-exall]"), en = body.querySelector("[data-exnone]");
      if (ea) ea.onclick = () => { delete b.exclude; save(); renderPages(); renderOutline(); inspector(); };
      if (en) en.onclick = () => { b.exclude = itemsOf(b.cat).map((i) => i.id); save(); renderPages(); renderOutline(); inspector(); };
      const npl = body.querySelector(".plist"); if (npl) npl.scrollTop = sc;
    };
    prodRefresh = fill;
    fill();
  }
  function hlFields(b) {
    let h = `<div class="f2"><label class="f"><span>Überschrift DE (optional)</span><input type="text" data-k="b.title.de" value="${esc(b.title?.de || "")}" placeholder="z. B. Unsere Empfehlung"></label><label class="f"><span>Überschrift EN</span><input type="text" data-k="b.title.en" value="${esc(b.title?.en || "")}"></label></div>`;
    h += `<p class="hint" style="margin-top:-4px">Ein Abschnitt je Produkt mit großem Foto, Kategorie, Name, Beschreibung und Preis – wie das Signage-Layout „Antonio (Foto links)“. Foto und Texte kommen vom Produkt.</p>`;
    h += psumHtml(b);
    h += `<div class="f2"><label class="f"><span>Kategoriezeile DE</span><input type="text" data-k="b.cl.de" value="${esc(b.cl?.de || "")}" placeholder="leer = Kategorie des Produkts"></label><label class="f"><span>Kategoriezeile EN</span><input type="text" data-k="b.cl.en" value="${esc(b.cl?.en || "")}"></label></div>`;
    h += `<h4>Eigene Inhalte</h4>`;
    if (!hlOvOk(b)) h += `<p class="hint">Eigene Texte und eigenes Foto gibt es nur bei einem einzelnen Produkt (oder ganz ohne Produkt).</p>`;
    else {
      const it = blockItems(b)[0], mi = b.ovImg && mediaById[b.ovImg], pm = it && mediaById[it.image_id];
      h += `<p class="hint" style="margin-top:-4px">Leere Felder nehmen die Werte des Produkts. Ohne Produkt erscheint nur, was hier steht – z. B. für „Verschiedene Flaschenweine“.</p>`;
      h += `<div class="f2"><label class="f"><span>Name DE</span><input type="text" data-k="b.ovName.de" value="${esc(b.ovName?.de || "")}" placeholder="${esc(it ? it.name || "" : "")}"></label><label class="f"><span>Name EN</span><input type="text" data-k="b.ovName.en" value="${esc(b.ovName?.en || "")}" placeholder="${esc(it ? it.name_en || "" : "")}"></label></div>`;
      h += `<label class="f"><span>Beschreibung DE</span><textarea rows="2" data-k="b.ovDesc.de" placeholder="${esc(it ? it.description || "" : "")}">${esc(b.ovDesc?.de || "")}</textarea></label>`;
      h += `<label class="f"><span>Beschreibung EN</span><textarea rows="2" data-k="b.ovDesc.en" placeholder="${esc(it ? it.description_en || "" : "")}">${esc(b.ovDesc?.en || "")}</textarea></label>`;
      h += `<label class="f"><span>Preis (Text)</span><input type="text" data-k="b.ovPrice" value="${esc(b.ovPrice || "")}" placeholder="${it ? "leer = Preis des Produkts" : "z. B. ab 24,00 €"}"></label>`;
      h += `<label class="chk"><input type="checkbox" data-k="b.noDesc"${b.noDesc ? " checked" : ""}>Beschreibung ausblenden</label><label class="chk"><input type="checkbox" data-k="b.noPrice"${b.noPrice ? " checked" : ""}>Preis ausblenden</label>`;
      h += `<div class="f"><span>Foto</span><div class="imgprev">${mi ? `<img src="${mediaUrl(mi)}" alt="">` : pm ? `<img src="${mediaUrl(pm)}" alt="">` : `<span class="hint">Kein Foto</span>`}</div>
        <div class="btns"><button class="btn sm" data-act="hlImg"><svg class="i s"><use href="#i-img"/></svg>${mi ? "Anderes Foto …" : "Eigenes Foto wählen …"}</button>${mi ? `<button class="btn sm" data-act="hlImgDel"><svg class="i s"><use href="#i-x"/></svg>${it ? "Produktfoto verwenden" : "Foto entfernen"}</button>` : ""}</div></div>`;
    }
    h += `<div class="f2"><label class="f"><span>Bildausschnitt waagrecht (%)</span><input type="number" min="0" max="100" step="5" data-k="b.imX" value="${b.imX ?? ""}" placeholder="50"></label><label class="f"><span>Bildausschnitt senkrecht (%)</span><input type="number" min="0" max="100" step="5" data-k="b.imY" value="${b.imY ?? ""}" placeholder="50"></label></div>`;
    h += `<p class="hint" style="margin-top:-4px">0 = linker bzw. oberer Rand des Fotos sichtbar, 100 = rechter bzw. unterer, 50 = Mitte. Das Foto füllt die Fläche weiterhin automatisch aus.</p>`;
    return h + optFields("hl", b, "b");
  }
  // Darstellungs-Optionen – dieselben Felder in „Auswahl“ (sc "b") und in den Block-Vorlagen (sc "t").
  // sub: Kategorie-Untertitel anbieten (im Block nur, wenn die Kategorie einen hat), subHint: Erklärung darunter
  function optFields(t, o, sc, { sub = true, subHint = "" } = {}) {
    const bottom = oChk(sc, "bottom", "Am Spalten-/Seitenende ausrichten", o.bottom);
    if (t === "hl") return hlOpts(sc, o) + bottom;
    if (TXT_T.includes(t)) return txtFields(t, o, sc) + `<label class="f"><span>Breite</span>${oSel(sc, "half", HALF, o.half)}</label>` + bottom;
    const lst = LISTS.includes(t);
    let h = "";
    if (lst && sub) h += `<div class="f2"><label class="f"><span>Kategorie-Untertitel</span>${oSel(sc, "sub", [["", "Automatisch"], ["yes", "Anzeigen"], ["no", "Ausblenden"]], o.sub)}</label><label class="f"><span>Position</span>${oSel(sc, "subPos", [["", "Automatisch"], ["below", "Zeile darunter"]], o.subPos)}</label></div>${subHint}`;
    h += `<label class="f"><span>Breite</span>${oSel(sc, "half", HALF, o.half)}</label>`;
    if (t === "dishes" || t === "wine") h += `<label class="f"><span>${t === "wine" ? "Herkunft & Langtext umbrechen" : "Beschreibung umbrechen"}</span>${oSel(sc, "flow", [["", "Vor dem Preis"], ["full", "Bis unter den Preis"]], o.flow)}</label>`;
    if (t === "dishes" || t === "list") h += `<label class="f"><span>Produktbeschreibungen</span>${oSel(sc, "desc", [["", "Anzeigen"], ["no", "Ausblenden"]], o.desc)}</label>`;
    if (t === "list" && o.desc !== "no") h += dsFields(o, sc);
    if (t === "list") h += ptFields(o, sc);
    if (lst) h += tagxFields(o, sc);
    if (lst) h += oChk(sc, "noAlg", "Allergene in diesem Block ausblenden", o.noAlg);
    if (t === "list") h += oChk(sc, "bold", "Produktnamen fett", o.bold);
    h += bottom;
    if (lst) h += imBlock(sc, o.im || {}, doc().im || {});
    return h;
  }
  function txtFields(t, o, sc) {
    const def = t === "head" ? "Hinweise & Empfehlungen (Zwischenüberschrift)" : "Hinweise & Empfehlungen";
    const opts = [["", `Standard: ${def}`], ...Object.entries(STY).filter(([k]) => k !== "tag").map(([k, [n]]) => [k, n]), ...Object.entries(TXS).map(([k, n]) => [k, "Textfelder: " + n])];
    const st = doc().styles[o.tsty || "note"] || {};
    const fonts = [["", "Wie Textstil"], ...FONTS];
    const cols = [["", "Wie Textstil"], ...Object.entries(ROLES).map(([r, [n]]) => [r, n])];
    return `<h4>Schrift</h4><label class="f"><span>Textstil</span>${oSel(sc, "tsty", opts, o.tsty)}</label>
      <div class="f2"><label class="f"><span>Größe (pt)</span><input type="number" step="0.1" min="1" ${oAttr(sc, "tfs")} value="${o.tfs ?? ""}" placeholder="${st.size ?? ""}"></label><label class="f"><span>Farbe</span>${oSel(sc, "tcol", cols, o.tcol)}</label></div>
      <label class="f"><span>Schrift</span>${oSel(sc, "tfont", fonts, o.tfont)}</label>
      <p class="hint">Textstil z. B. „Gerichte & Weine: Namen“, damit eine Empfehlung wie ein Gericht aussieht. Größe, Schrift und Farbe überschreiben den Textstil nur für diesen Block (leer = wie Textstil). Der Preis einer Empfehlung kommt immer aus dem Textstil „Preise“.</p>`;
  }
  function elPanel(b, e) {
    let h = `<h3><svg class="i"><use href="#${elIcon(e)}"/></svg>${e.k === "img" ? "Bild" : e.k === "qr" ? "QR-Code" : "Text"} <span style="text-transform:none;font-weight:400">in „${esc(blockLabel(b))}“</span></h3>`;
    h += `<div class="f3"><label class="f"><span>X (mm)</span>${num("e.x", e.x)}</label><label class="f"><span>Y (mm)</span>${num("e.y", e.y)}</label><label class="f"><span>Breite (mm)</span>${num("e.w", e.w)}</label></div>`;
    if (e.k === "img") {
      h += `<label class="chk"><input type="checkbox" data-act="lockRatio"${e.free ? "" : " checked"}>Seitenverhältnis sperren (Original)</label>`;
      if (e.free) h += `<div class="f3"><label class="f"><span>Höhe (mm)</span>${num("e.h", e.h || 0)}</label></div>`;
      else h += `<p class="hint">Die Höhe ergibt sich aus dem Bild. Ohne Sperre lassen sich Breite und Höhe getrennt ziehen (Bild wird verzerrt).</p>`;
    }
    h += `<div class="btns"><button class="btn sm" data-act="centerX">Horizontal zentrieren</button><button class="btn sm" data-act="centerY">Vertikal zentrieren</button></div>`;
    if (e.k === "qr") h += qrPanel(e);
    else if (e.k === "img") {
      h += `<div class="imgprev">${imgSrc(e.src) ? `<img src="${imgSrc(e.src)}" alt="">` : `<span class="hint">Kein Bild</span>`}</div>
        <div class="btns"><button class="btn sm" data-act="pickImg"><svg class="i s"><use href="#i-img"/></svg>Bild wählen …</button></div>
        <h4>Variante für die dunkle Vorschau</h4>
        <div class="imgprev">${imgSrc(e.srcDark) ? `<img src="${imgSrc(e.srcDark)}" alt="">` : `<span class="hint">Keine – das normale Bild wird verwendet</span>`}</div>
        <div class="btns"><button class="btn sm" data-act="pickDark"><svg class="i s"><use href="#i-moon"/></svg>Helle Variante wählen …</button>${e.srcDark ? `<button class="btn sm" data-act="noDark"><svg class="i s"><use href="#i-x"/></svg>Entfernen</button>` : ""}</div>
        <p class="hint">Bilder kommen aus der Medienbibliothek der Signage. Die Variante ist nur für die dunkle Vorschau (z. B. weißes Logo) – gedruckt wird immer das normale Bild.</p>`;
    } else {
      h += `<label class="f"><span>Text DE</span><textarea rows="3" data-k="e.text.de">${esc(e.text.de || "")}</textarea></label>`;
      h += `<label class="f"><span>Text EN (leer = deutscher Text)</span><textarea rows="3" data-k="e.text.en">${esc(e.text.en || "")}</textarea></label>` + VAR_BTNS;
      const es = elStyle(e), own = (k) => e.sty && e[k] !== undefined && e[k] !== "" ? " ow" : "";
      const ovr = e.sty ? TX_PROPS.filter(([k]) => e[k] !== undefined && e[k] !== "").length : 0;
      h += `<label class="f"><span>Textstil</span><select data-elsty><option value="">Keiner (nur eigene Werte)</option>${Object.entries(TXS).map(([k, n]) => `<option value="${k}"${e.sty === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>`;
      if (e.sty) h += `<p class="hint keep" style="margin-top:-2px">${ovr ? `${ovr} eigene${ovr === 1 ? "r Wert überschreibt" : " Werte überschreiben"} den Textstil (markiert).` : "Alle Werte kommen aus dem Textstil – Änderungen hier gelten nur für dieses Textfeld."}</p>${ovr ? `<div class="btns" style="margin:0 0 8px"><button class="btn sm" data-act="elStyReset"><svg class="i s"><use href="#i-reset"/></svg>Auf Textstil zurücksetzen</button></div>` : ""}`;
      h += `<div class="f2"><label class="f${own("fs")}"><span>Größe (pt)</span>${num("e.fs", es.fs, 0.1)}</label><label class="f${own("font")}"><span>Schrift</span>${fontSel("e.font", es.font)}</label></div>`;
      h += `<div class="f${own("color")}"><span>Farbe</span>${colorPick("e.color", es.color)}</div><div class="f2"><label class="f${own("ls")}"><span>Laufweite (em)</span>${num("e.ls", es.ls || 0, 0.01)}</label><label class="f${own("lh")}"><span>Zeilenhöhe</span>${num("e.lh", es.lh, 0.05, 'min="0.8"')}</label></div>`;
      h += `<div class="f"><span>Ausrichtung</span><div class="seg" style="width:max-content">${[["left", "i-al"], ["center", "i-ac"], ["right", "i-ar"]].map(([v, i]) => `<button data-act="align" data-v="${v}" class="${e.align === v ? "on" : ""}"><svg class="i s"><use href="#${i}"/></svg></button>`).join("")}</div></div>`;
      h += `<label class="chk${own("upper")}"><input type="checkbox" data-k="e.upper"${es.upper ? " checked" : ""}>Großbuchstaben</label>`;
    }
    h += `<div class="btns" style="margin-top:12px"><button class="btn sm" data-act="dupEl"><svg class="i s"><use href="#i-copy"/></svg>Duplizieren</button><button class="btn sm" data-act="delEl"><svg class="i s"><use href="#i-trash"/></svg>Entfernen</button></div>`;
    return h;
  }
  function qrPanel(e) {
    const m = e.qr_mode || "url", opt = (v, n, cur) => `<option value="${v}"${cur === v ? " selected" : ""}>${n}</option>`;
    const sug = qrSuggestions({ layouts: DATA.layouts, print_docs: Object.values(DOCS) }).filter((x) => qrPayload(x.fields) !== qrPayload(e));
    let h = `<label class="f"><span>Inhalt</span><select data-k="e.qr_mode">${opt("url", "Link (Webseite)", m)}${opt("text", "Freitext", m)}${opt("wifi", "WLAN-Zugang", m)}${opt("image", "Eigenes Bild (extern erzeugter Code)", m)}</select></label>`;
    if (sug.length && m !== "image") h += `<label class="f"><span>Vorhandenen Inhalt übernehmen</span><select data-qrsug><option value="">– aus anderen Layouts / Druckkarten –</option>${sug.map((x, i) => `<option value="${i}">${esc(x.label)}</option>`).join("")}</select></label>`;
    if (m === "url") h += `<label class="f"><span>Adresse</span><input type="text" data-k="e.qr_text" value="${esc(e.qr_text || "")}" placeholder="www.beispiel.at"></label>`;
    if (m === "text") h += `<label class="f"><span>Text</span><textarea rows="3" data-k="e.qr_text">${esc(e.qr_text || "")}</textarea></label>`;
    if (m === "wifi") {
      const sec = e.qr_security || "WPA";
      h += `<label class="f"><span>Netzwerkname (SSID)</span><input type="text" data-k="e.qr_ssid" value="${esc(e.qr_ssid || "")}"></label>
        <div class="f2"><label class="f"><span>Verschlüsselung</span><select data-k="e.qr_security">${opt("WPA", "WPA/WPA2/WPA3", sec)}${opt("WEP", "WEP", sec)}${opt("nopass", "offen (kein Passwort)", sec)}</select></label>
        ${sec === "nopass" ? "" : `<label class="f"><span>Passwort</span><input type="text" data-k="e.qr_password" value="${esc(e.qr_password || "")}"></label>`}</div>
        <label class="chk"><input type="checkbox" data-k="e.qr_hidden"${e.qr_hidden ? " checked" : ""}>Verstecktes Netzwerk</label>`;
    }
    if (m === "image") {
      h += `<div class="imgprev">${imgSrc(e.src) ? `<img src="${imgSrc(e.src)}" alt="">` : `<span class="hint">Kein Bild</span>`}</div>
        <div class="btns"><button class="btn sm" data-act="pickImg"><svg class="i s"><use href="#i-img"/></svg>Bild wählen …</button></div>
        <p class="hint">Für Codes, die woanders erzeugt wurden (z. B. Bewertungs- oder Zahlungs-Codes). Bild vorher unter Signage → Medien hochladen.</p>`;
    } else {
      h += `<div class="f"><span>Farbe</span>${colorPick("e.color", e.color || "#000000")}</div>
        <div class="f2"><label class="f"><span>Ruhezone (Kästchen)</span>${num("e.qr_margin", e.qr_margin ?? 2, 1, 'min="0" max="8"')}</label>
        <label class="f"><span>Fehlerkorrektur</span><select data-k="e.qr_ecl">${[["L", "niedrig (7 %)"], ["M", "mittel (15 %)"], ["Q", "hoch (25 %)"], ["H", "sehr hoch (30 %)"]].map(([v, n]) => opt(v, n, e.qr_ecl || "M")).join("")}</select></label></div>
        <label class="chk"><input type="checkbox" data-k="e.qr_clear"${e.qr_clear ? " checked" : ""}>Ohne weißen Hintergrund</label>
        <p class="hint">Dunkle Farbe auf hellem Grund scannt am sichersten. Kleinste sinnvolle Größe: etwa 2 cm.${(() => { const t = qrPayload(e); return t ? ` Codierter Inhalt: <code>${esc(t)}</code>` : ""; })()}</p>`;
    }
    return h;
  }
  /* ---------- Direkt-Druck (per IPP über Home Assistant) ---------- */
  const confirmOverflow = async () => !overflow.size || new Promise((res) => {
    const bk = dlg("Achtung: Inhalt wird abgeschnitten", `<p style="margin-top:0"><svg class="i" style="color:var(--ui-warn);vertical-align:-4px"><use href="#i-warn"/></svg> ${esc(overText())} – was nicht mehr auf die Seite passt, fehlt im Ausdruck.</p>`, [
      ["Abbrechen", "", () => res(false)], ["Trotzdem drucken", "primary", () => res(true)]]);
    bk.querySelector("[data-close]").addEventListener("click", () => res(false));
    bk.addEventListener("click", (ev) => { if (ev.target === bk) res(false); });
  });
  const gDirect = () => (SET.direct = SET.direct || {});
  const globalDirect = () => ({ ...DIRECT_DEFAULT, ...(gDirect().defaults || {}) });
  /** Wirksame Einstellungen eines Dokuments: global, einzelne Werte im Dokument überschrieben. */
  const directOpts = (d) => { const r = globalDirect(), o = d.direct || {}; for (const k of DIRECT_KEYS) if (o[k] !== undefined && o[k] !== "") r[k] = o[k]; return r; };
  async function apiAction(body) {
    const r = await getHass().fetchWithAuth(API + "/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message || "HTTP " + r.status);
    return j;
  }
  let PRN = null; // letzte Antwort von printer_info
  async function printerInfo(force) {
    if (PRN && !force && Date.now() - PRN.at < 60000) return PRN;
    try { PRN = { ...(await apiAction({ action: "printer_info", uri: gDirect().uri || "" })), at: Date.now() }; }
    catch (e) { PRN = { error: e.message, at: Date.now(), candidates: [] }; }
    return PRN;
  }
  const supList = (k) => ((PRN && PRN.printer && PRN.printer[k] && PRN.printer[k].length) ? PRN.printer[k] : FALLBACK[k]).filter((v) => typeof v === "string");
  function optSelect(attr, key, cur, inherit) {
    const list = supList(SUPKEY[key]);
    const vals = cur && !list.includes(cur) ? [cur, ...list] : list;
    return `<select ${attr}>${inherit !== undefined ? `<option value="">Standard (${esc(LABEL[key](inherit))})</option>` : ""}${vals.map((v) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(LABEL[key](v))}</option>`).join("")}</select>`;
  }
  /** Druckerzustand als Text + Hinweise. */
  /** Was laut Drucker in einem Fach liegt (media-col-ready), sonst was wir zuletzt eingelegt haben. */
  function loadedPaper(source) {
    const ready = (PRN && PRN.printer && PRN.printer["media-col-ready"]) || [];
    const hit = ready.find((m) => m && typeof m === "object" && m["media-source"] === source && m["media-type"]);
    const ours = (gDirect().loaded || {})[source];
    return { printer: hit ? hit["media-type"] : "", ours: ours || globalDirect().media_type };
  }

  async function renderPdf(d, onProgress, shouldStop, dpi, quality) {
    await flush();
    const wasDark = desk.classList.contains("dark");
    desk.classList.remove("dark");
    host.classList.add("rasterize");
    let hi = null;
    try {
      hi = await hiResTiles();
      if (hi === false) return null;
      const pages = [...document.querySelectorAll("#pages .page")];
      return await buildPdf(pages, { wMm: d.w, hMm: d.h, dpi: dpi || +(gDirect().dpi || 300), quality, fonts: fontList(), title: docFileName(d), onProgress, shouldStop });
    } finally {
      host.classList.remove("rasterize");
      if (wasDark) desk.classList.add("dark");
      if (hi) restoreTiles();
    }
  }

  async function directPrint() {
    const d = doc();
    if (!d.direct || !d.direct.on) return;
    if (!fitsPrinter(d)) { flash(`${d.w} × ${d.h} mm ist größer als A4 – bitte über „Drucken / PDF“`); return; }
    if (!(await confirmOverflow())) return;
    const o = directOpts(d);
    const bk = dlg(`Direkt-Druck: ${esc(d.name)}`, `<div class="pinfo" data-pst>Drucker wird abgefragt …</div>
      <label class="f"><span>Anzahl Kopien</span><input type="number" min="1" max="999" step="1" data-copies value="${+o.copies || 1}" style="width:110px"></label>
      <p class="hint" style="margin-top:-2px">${esc(mediaTypeLabel(o.media_type))} · ${esc(sourceLabel(o.media_source))} · ${esc(COLOR_DE[o.color] || o.color)} · ${esc(SIDES_DE[o.sides] || o.sides)} · ${d.w} × ${d.h} mm${S.lang === "en" ? " · Englisch" : ""}</p>
      <div data-paper></div>
      <p class="hint">Preise gültig am ${esc(fmtDate(S.date))}. Datei: „${esc(docFileName(d))}“</p>`, [
      ["Abbrechen", ""],
      ["Drucken", "primary", (b) => { const n = Math.max(1, Math.min(999, Math.round(+b.querySelector("[data-copies]").value || 1))); runDirect(d, { ...o, copies: n }); }],
    ]);
    const inp = bk.querySelector("[data-copies]");
    inp.focus(); inp.select();
    inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter") bk.querySelector('[data-b="1"]').click(); });
    const info = await printerInfo(true);
    if (!bk.isConnected) return;
    const st = printerState(info), box = bk.querySelector("[data-pst]");
    box.className = "pinfo " + st.cls; box.innerHTML = st.html;
    const lp = loadedPaper(o.media_source), want = o.media_type;
    const differs = lp.printer ? lp.printer !== want : lp.ours !== want;
    if (differs) {
      bk.querySelector("[data-paper]").innerHTML = `<div class="pinfo warn"><b>Anderes Papier einlegen</b>Bitte <b style="display:inline">${esc(mediaTypeLabel(want))}</b> in ${esc(sourceLabel(o.media_source))} einlegen${lp.printer ? ` (Drucker meldet dort: ${esc(mediaTypeLabel(lp.printer))})` : ` (zuletzt: ${esc(mediaTypeLabel(lp.ours))})`}.</div>`;
    }
  }

  async function runDirect(d, o) {
    let stop = false;
    const ov = document.createElement("div");
    ov.className = "rbusy";
    ov.innerHTML = `<div><b data-t>Seiten werden für den Druck aufbereitet …</b><progress max="1" value="0"></progress><div class="btns" style="margin-top:10px"><button class="btn sm">Abbrechen</button></div></div>`;
    ov.querySelector("button").onclick = () => { stop = true; };
    const bar = ov.querySelector("progress"), t = ov.querySelector("[data-t]");
    let pdf = null;
    try {
      pdf = await renderPdf(d, (i, n) => { if (!ov.isConnected) host.appendChild(ov); bar.max = n; bar.value = i; t.textContent = `Seite ${Math.min(i + 1, n)} von ${n} wird aufbereitet …`; }, () => stop);
    } catch (e) { ov.remove(); dlg("Direkt-Druck fehlgeschlagen", `<p>Die Seiten konnten nicht aufbereitet werden: ${esc(e.message || String(e))}</p><p class="hint">„Drucken / PDF“ funktioniert weiterhin.</p>`, [["OK", "primary"]]); return; }
    if (!pdf) { ov.remove(); return; }
    if (!ov.isConnected) host.appendChild(ov);
    t.textContent = `An den Drucker senden (${Math.round(pdf.size / 1024)} kB) …`;
    ov.querySelector("button").style.display = "none";
    const fd = new FormData();
    fd.append("options", JSON.stringify({ ...o, uri: gDirect().uri || "", width_mm: d.w, height_mm: d.h, job_name: docFileName(d) }));
    fd.append("pdf", pdf, docFileName(d) + ".pdf");
    let res;
    try {
      const r = await getHass().fetchWithAuth(API + "/print", { method: "POST", body: fd });
      res = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(res.message || "HTTP " + r.status);
    } catch (e) {
      ov.remove();
      dlg("Direkt-Druck fehlgeschlagen", `<p>${esc(e.message)}</p><p class="hint">Drucker eingeschaltet und im Netz? Adresse prüfen unter Dokument → Direkt-Druck → „Drucker & Standardwerte“.</p>`, [["OK", "primary"]]);
      return;
    }
    ov.remove();
    // gedruckt: Zeitpunkt merken, eingelegtes Papier merken
    d.printed = new Date().toISOString();
    save();
    const g = gDirect();
    g.loaded = { ...(g.loaded || {}), [o.media_source]: o.media_type };
    saveSettings();
    const normal = globalDirect().media_type;
    flash(`An den Drucker gesendet: ${o.copies} × „${d.name}“${res.job_id ? ` (Auftrag ${res.job_id})` : ""}`);
    if (o.media_type !== normal) {
      dlg("Danach wieder Normalpapier einlegen", `<p style="margin-top:0">Nach dem Druck bitte wieder <b>${esc(mediaTypeLabel(normal))}</b> in ${esc(sourceLabel(o.media_source))} einlegen.</p>`, [
        ["Später", ""],
        ["Ist erledigt", "primary", () => { g.loaded = { ...(g.loaded || {}), [o.media_source]: normal }; saveSettings(); }],
      ]);
    }
  }

  /** Globale Druckeinstellungen: Drucker, Standardwerte, Auflösung, eingelegtes Papier. */
  async function printSetup() {
    const g = gDirect(), w = { uri: g.uri || "", dpi: g.dpi || 300, ...globalDirect() };
    const body = () => {
      const cands = (PRN && PRN.candidates) || [];
      return `<div class="pinfo ${printerState(PRN).cls}" data-pst>${printerState(PRN).html}</div>
      <label class="f"><span>Drucker-Adresse (IPP)</span><input type="text" data-w="uri" value="${esc(w.uri)}" placeholder="${esc(cands[0] ? cands[0].uri : "ipp://192.168.1.20/ipp/print")}"></label>
      <p class="hint" style="margin-top:-4px">${cands.length ? `Leer = automatisch: ${cands.map((c) => `${esc(c.name)} (${esc(c.uri)})`).join(", ")} – gefunden über die Drucker-Integration in Home Assistant.` : "Kein Drucker in Home Assistant gefunden – Adresse eintragen."}</p>
      <div class="btns" style="margin:0 0 10px"><button class="btn sm" data-test>Verbindung prüfen</button></div>
      <h4>Standardwerte für den Direkt-Druck</h4>
      <div class="f2"><label class="f"><span>Papiersorte (Normalpapier)</span>${optSelect('data-w="media_type"', "media_type", w.media_type)}</label>
      <label class="f"><span>Fach</span>${optSelect('data-w="media_source"', "media_source", w.media_source)}</label></div>
      <div class="f2"><label class="f"><span>Farbe</span>${optSelect('data-w="color"', "color", w.color)}</label>
      <label class="f"><span>Seiten</span>${optSelect('data-w="sides"', "sides", w.sides)}</label></div>
      <div class="f2"><label class="f"><span>Kopien</span><input type="number" min="1" max="999" data-w="copies" value="${+w.copies || 1}"></label>
      <label class="f"><span>Auflösung</span><select data-w="dpi">${[[300, "300 dpi (Standard)"], [600, "600 dpi (feiner, langsamer)"]].map(([v, n]) => `<option value="${v}"${+w.dpi === v ? " selected" : ""}>${n}</option>`).join("")}</select></label></div>
      <p class="hint">Die Papiersorte hier gilt als „Normalpapier“: Druckt ein Dokument auf anderem Papier, kommt vorher „Bitte … einlegen“ und danach „Wieder Normalpapier einlegen“. Die Liste der Papiersorten und Fächer meldet der Drucker selbst${PRN && PRN.printer ? "" : " (Drucker nicht erreicht – allgemeine Liste)"}.</p>`;
    };
    const bk = dlg("Drucker & Standardwerte", body(), [
      ["Abbrechen", ""],
      ["Speichern", "primary", (b) => {
        b.querySelectorAll("[data-w]").forEach((i) => { w[i.dataset.w] = i.value; });
        g.uri = w.uri.trim();
        g.dpi = +w.dpi || 300;
        g.defaults = { copies: Math.max(1, Math.round(+w.copies || 1)), sides: w.sides, color: w.color, media_type: w.media_type, media_source: w.media_source };
        saveSettings(); flash("Druckeinstellungen gespeichert"); inspector();
      }],
    ]);
    const mb = bk.querySelector(".mb");
    const refresh = async () => {
      mb.querySelectorAll("[data-w]").forEach((i) => { w[i.dataset.w] = i.value; });
      const keep = g.uri; g.uri = w.uri.trim();
      await printerInfo(true);
      g.uri = keep;
      if (!bk.isConnected) return;
      mb.innerHTML = body(); bind();
    };
    const bind = () => { mb.querySelector("[data-test]").onclick = refresh; };
    bind();
    if (!PRN || Date.now() - PRN.at > 60000) refresh();
  }

  function directPanel(d) {
    const o = d.direct || {}, g = globalDirect();
    let h = `<h4>Direkt-Druck</h4><label class="chk"><input type="checkbox" data-direct="on"${o.on ? " checked" : ""}>Direkt-Druck für dieses Dokument erlauben</label>`;
    if (!o.on) return h + `<p class="hint">Dann erscheint oben „Direkt-Druck“: ohne Druckdialog an den Drucker, nur die Anzahl Kopien wird abgefragt. Für große Formate (Schaukasten) ausgeschaltet lassen.</p><div class="btns" style="margin:0 0 8px"><button class="btn sm" data-act="printSetup"><svg class="i s"><use href="#i-print"/></svg>Drucker & Standardwerte …</button></div>`;
    if (!fitsPrinter(d)) h += `<div class="pinfo warn">${d.w} × ${d.h} mm ist größer als A4 – der Drucker kann das nicht direkt drucken.</div>`;
    h += `<div class="f2"><label class="f"><span>Kopien (Vorschlag)</span><input type="number" min="1" max="999" data-direct="copies" value="${esc(o.copies ?? "")}" placeholder="${g.copies}"></label>
      <label class="f"><span>Papiersorte</span>${optSelect('data-direct="media_type"', "media_type", o.media_type || "", g.media_type)}</label></div>
      <div class="f2"><label class="f"><span>Fach</span>${optSelect('data-direct="media_source"', "media_source", o.media_source || "", g.media_source)}</label>
      <label class="f"><span>Farbe</span>${optSelect('data-direct="color"', "color", o.color || "", g.color)}</label></div>
      <label class="f"><span>Seiten</span>${optSelect('data-direct="sides"', "sides", o.sides || "", g.sides)}</label>
      <p class="hint">Leer bzw. „Standard“ = globale Einstellung. Das Format (${d.w} × ${d.h} mm) kommt aus dem Dokument.${d.printed ? ` Zuletzt direkt gedruckt: ${esc(new Date(d.printed).toLocaleString("de-AT", { dateStyle: "short", timeStyle: "short" }))}.` : ""}</p>
      <div class="btns" style="margin:0 0 8px"><button class="btn sm" data-act="printSetup"><svg class="i s"><use href="#i-print"/></svg>Drucker & Standardwerte …</button></div>`;
    if (!PRN) printerInfo().then(() => { if (S.tab === "doc" || document.querySelector("[data-direct]")) inspector(); });
    return h;
  }

  function docPanel() {
    const d = doc();
    return `<h3>Dokument</h3><label class="f"><span>Name</span><input type="text" data-k="d.name" value="${esc(d.name)}"></label>
      <h4>Format</h4>
      <label class="f"><span>Vorlage</span><select data-act-sel="preset">${fmtChoices(d.preset).map(([k, p]) => `<option value="${k}"${k === d.preset ? " selected" : ""}>${p.n}</option>`).join("")}</select></label>
      <div class="f2"><label class="f"><span>Breite (mm)</span>${num("d.w", d.w, 1)}</label><label class="f"><span>Höhe (mm)</span>${num("d.h", d.h, 1)}</label></div>
      <div class="f2"><label class="f"><span>Spalten</span>${num("d.cols", d.cols, 1, 'min="1" max="8"')}</label><label class="f"><span>Spaltenabstand (mm)</span>${num("d.colGap", d.colGap, 0.5)}</label></div>
      <label class="chk"><input type="checkbox" data-k="d.rules"${d.rules ? " checked" : ""}>Trennlinien zwischen Spalten (werden gedruckt)</label>
      <label class="chk"><input type="checkbox" data-k="d.folds"${d.folds ? " checked" : ""}>Falzlinien anzeigen (nur Vorschau)</label>
      <label class="chk"><input type="checkbox" data-k="d.foldMarks"${d.foldMarks ? " checked" : ""}>Falzmarken drucken (kurze Striche oben und unten an den Spaltengrenzen)</label>
      <label class="f"><span>Zeilenabstand (Faktor der Schriftgröße)</span>${num("d.lh", d.lh || 1.28, 0.02, 'min="0.9" max="2"')}</label>
      <h4>Seitenränder (mm)</h4>
      <div class="f4">${[["t", "Oben"], ["r", "Rechts"], ["b", "Unten"], ["l", "Links"]].map(([k, n]) => `<label class="f"><span>${n}</span>${num("d.margin." + k, d.margin[k], 1)}</label>`).join("")}</div>
      <p class="hint">Freie Flächen (Titelseite, Rückseite) sind randlos und ignorieren die Ränder.</p>
      <h4>Block-Abstände (Standard, mm)</h4>
      ${boxFields("d", d.box || {}, {})}
      <p class="hint">Gilt für alle Blöcke im Fließtext (Gerichte, Preislisten, Weine, Hinweise …). Einzelne Blöcke können das unter „Auswahl“ überschreiben. Zum Prüfen: „Abstände“ in der Leiste über der Vorschau.</p>
      ${imBlock("d", d.im || {}, {})}
      <h4>Tags</h4>
      <p class="hint" style="margin-top:0">Welche Tags der Produkte neben dem Namen gedruckt werden (Gerichte, Preislisten, Weine). Einzelne Blöcke können sie ausblenden. Farbe, Symbol und englischer Text: Signage → Einstellungen → Tags.</p>
      ${(() => { const on = docTags(), all = usedTags(DATA.items); return all.length ? `<div class="plist">${all.map((x) => { const st = tagStyle(DATA.settings, x.t);
        return `<label><input type="checkbox" data-dtag="${esc(x.key)}"${on.has(x.key) ? " checked" : ""}><span class="tag" style="margin-left:0${st.color ? `;color:${esc(st.color)}` : ""}">${tagIconSvg(st)}${esc(x.t)}</span><small>${x.n}</small></label>`; }).join("")}</div>` : `<p class="hint">Noch keine Tags an Produkten.</p>`; })()}
      <label class="chk"><input type="checkbox" data-k="d.tagIcons"${d.tagIcons ? " checked" : ""}>Symbol vor dem Text drucken</label>
      <label class="f"><span>Position</span><select data-k="d.tagPos"><option value="">Direkt nach dem Namen</option><option value="right"${d.tagPos === "right" ? " selected" : ""}>Rechtsbündig (vor Größe/Preis)</option></select></label>
      <h4>Allergene</h4>
      <label class="f"><span>Allergen-Buchstaben nach dem Namen</span><select data-k="d.alg"><option value="">Wie in den Einstellungen (${(SET.alg || {}).on ? "drucken" : "nicht drucken"})</option><option value="on"${d.alg === "on" ? " selected" : ""}>Drucken</option><option value="off"${d.alg === "off" ? " selected" : ""}>Nicht drucken</option></select></label>
      <p class="hint" style="margin-top:-4px">Legende als Datenfeld in einem Textfeld: {allergen_legend_line}. Darstellung: Druckkarten → Einstellungen → Allergene.</p>
      <h4>Drucken</h4>
      <label class="f"><span>Auflösung der Signage-Layouts</span><select data-k="d.dpi">${[[300, "300 dpi (Standard)"], [600, "600 dpi"], [1200, "1200 dpi (sehr große Dateien, langsam)"]].map(([v, n]) => `<option value="${v}"${+(d.dpi || 300) === v ? " selected" : ""}>${n}</option>`).join("")}</select></label>
      <p class="hint" style="margin-top:-4px">Blöcke „Signage-Layout“ werden vor dem Drucken in dieser Auflösung gerendert (Fotos in Originalgröße). Die Vorschau nutzt 150 dpi.</p>
      <p class="hint top">„Drucken / PDF“ öffnet den Druckdialog des Browsers. Für eine PDF-Datei als Ziel „Als PDF speichern“ wählen, Ränder „Keine“, Skalierung 100 % und „Hintergrundgrafiken“ einschalten. Der Dateiname ist schon vorgeschlagen (Datum + Dokumentname).</p>
      ${directPanel(d)}
      <p class="hint top">Duplizieren, Löschen, Export und Import: in der Dokumentliste (Pfeil links oben).</p>`;
  }
  function styPanel() {
    const d = doc();
    let h = `<h3>Textstile</h3><p class="hint" style="margin-top:-4px">Gilt für alle Texte dieses Typs im ganzen Dokument „${esc(d.name)}“. Abstände in mm.</p>`;
    h += Object.entries(STY).map(([k, [n]]) => {
      const s = d.styles[k];
      return `<details class="sty" data-sty="${k}"${S.openSty === k ? " open" : ""}><summary><span class="sw" style="background:${swatch(s.color)}"></span>${n}<span class="v">${fmtN(s.size)} pt</span></summary><div class="in">
        <div class="f"><span>Größe (pt)</span><div class="sizerow"><input type="range" min="3" max="30" step="0.1" data-k="s.${k}.size" value="${s.size}">${num(`s.${k}.size`, s.size, 0.1, 'min="1" max="200"')}</div></div>
        <label class="f"><span>Schrift</span>${fontSel(`s.${k}.font`, s.font)}</label><div class="f"><span>Farbe</span>${colorPick(`s.${k}.color`, s.color)}</div>
        ${k === "tag" ? `<label class="f"><span>Schreibweise</span><select data-k="s.tag.tcase"><option value="lower"${!s.upper && s.case !== "asis" ? " selected" : ""}>klein (vegan)</option><option value="asis"${!s.upper && s.case === "asis" ? " selected" : ""}>wie eingegeben (Vegan)</option><option value="upper"${s.upper ? " selected" : ""}>GROSS (VEGAN)</option></select></label>
        <label class="chk"><input type="checkbox" data-k="s.tag.frame"${s.frame !== false ? " checked" : ""}>Rahmen</label>
        <p class="hint">Die Farbe gilt für Tags ohne eigene Farbe (Tag-Farben: Signage → Einstellungen → Tags).</p>` : `<div class="f2"><label class="f"><span>Abstand vor</span>${num(`s.${k}.before`, s.before, 0.1)}</label><label class="f"><span>Abstand nach</span>${num(`s.${k}.after`, s.after, 0.1)}</label></div>
        <label class="chk"><input type="checkbox" data-k="s.${k}.upper"${s.upper ? " checked" : ""}>Großbuchstaben</label>`}
        ${k === "name" ? `<p class="hint">Abstand nach = Abstand zwischen den Gerichten.</p>` : k === "item" ? `<p class="hint">Abstand nach = Zeilenabstand in Preislisten.</p>` : ""}
      </div></details>`;
    }).join("");
    const used = (k) => d.blocks.reduce((n, b) => n + (b.els || []).filter((x) => x.sty === k).length, 0);
    h += `<h4>Textfelder</h4><p class="hint keep" style="margin-top:0">Für Texte auf freien Flächen und im Kopfbereich (Titelseite, Rückseite …). Ein Textfeld wählt seinen Stil unter „Auswahl“ und kann dort einzelne Werte überschreiben.</p>`;
    h += Object.entries(TXS).map(([k, n]) => {
      const s = d.styles[k], u = used(k);
      return `<details class="sty" data-sty="${k}"${S.openSty === k ? " open" : ""}><summary><span class="sw" style="background:${swatch(s.color)}"></span>${n}<small style="margin-left:6px;color:var(--ui-muted)">${u ? u + "×" : ""}</small><span class="v">${fmtN(s.size)} pt</span></summary><div class="in">
        <div class="f"><span>Größe (pt)</span><div class="sizerow"><input type="range" min="3" max="80" step="0.1" data-k="s.${k}.size" value="${s.size}">${num(`s.${k}.size`, s.size, 0.1, 'min="1" max="400"')}</div></div>
        <label class="f"><span>Schrift</span>${fontSel(`s.${k}.font`, s.font)}</label><div class="f"><span>Farbe</span>${colorPick(`s.${k}.color`, s.color)}</div>
        <div class="f2"><label class="f"><span>Laufweite (em)</span>${num(`s.${k}.ls`, s.ls || 0, 0.01)}</label><label class="f"><span>Zeilenhöhe</span>${num(`s.${k}.lh`, s.lh || 1.45, 0.05, 'min="0.8"')}</label></div>
        <label class="chk"><input type="checkbox" data-k="s.${k}.upper"${s.upper ? " checked" : ""}>Großbuchstaben</label>
      </div></details>`;
    }).join("");
    h += `<p class="hint top">Weitere Schriften in der Signage unter Einstellungen → Schriften hochladen.</p>`;
    const fk = PRESETS[d.preset] && d.preset !== "own" ? d.preset : "";
    h += `<div class="btns" style="margin-top:12px"><button class="btn sm" data-act="resetSty" title="${fk ? `Textstile des Formats „${esc(PRESETS[fk].n)}“` : "Eingebaute Textstile"}"><svg class="i s"><use href="#i-reset"/></svg>Alle Textstile auf Standard</button>${fk ? `<button class="btn sm" data-act="saveFmtSty" title="Neue Dokumente im Format „${esc(PRESETS[fk].n)}“ bekommen diese Textstile (Druckkarten → Einstellungen → Papierformate)"><svg class="i s"><use href="#i-tpl"/></svg>Als Standard für dieses Format speichern</button>` : ""}</div>`;
    return h;
  }
  function bindInputs(root) {
    const d = doc(), b = d.blocks.find((x) => x.id === S.sel), e = b && b.els && b.els.find((x) => x.id === S.el);
    root.querySelectorAll("details.sty").forEach((x) => x.addEventListener("toggle", () => {
      if (!x.isConnected) return; // verspätetes Ereignis eines bereits ersetzten Abschnitts
      if (x.open) { S.openSty = x.dataset.sty; root.querySelectorAll("details.sty").forEach((o) => o !== x && (o.open = false)); }
    }));
    root.querySelectorAll("[data-ex]").forEach((inp) => inp.addEventListener("change", () => {
      const ex = new Set(b.exclude || []);
      if (inp.checked) ex.delete(inp.dataset.ex); else ex.add(inp.dataset.ex);
      if (ex.size) b.exclude = [...ex]; else delete b.exclude;
      save(); renderPages(); renderOutline(); inspector();
    }));
    root.querySelectorAll("[data-dtag]").forEach((inp) => inp.addEventListener("change", () => {
      const on = docTags();
      if (inp.checked) on.add(inp.dataset.dtag); else on.delete(inp.dataset.dtag);
      d.tags = [...on]; // leere Liste bleibt stehen (= keine Tags), fehlt sie, wird das Dokument übernommen (migrateTags)
      save(); renderPages(); renderOutline();
    }));
    root.querySelectorAll("[data-direct]").forEach((inp) => inp.addEventListener("change", () => {
      const k = inp.dataset.direct, dd = (d.direct = d.direct || {});
      if (k === "on") dd.on = inp.checked;
      else if (k === "copies") { if (inp.value === "") delete dd.copies; else dd.copies = Math.max(1, Math.round(+inp.value || 1)); }
      else if (inp.value === "") delete dd[k]; else dd[k] = inp.value;
      save(); syncTop(); if (k === "on") inspector();
    }));
    root.querySelectorAll("[data-qrsug]").forEach((sl) => sl.addEventListener("change", () => {
      const x = qrSuggestions({ layouts: DATA.layouts, print_docs: Object.values(DOCS) }).filter((o) => qrPayload(o.fields) !== qrPayload(e))[+sl.value];
      if (!x || !e) return;
      for (const k of QR_FIELDS) delete e[k];
      Object.assign(e, x.fields);
      save(); renderPages(); renderOutline(); inspector();
    }));
    // Textfeld mit Textstil: nach dem Ändern eines Werts die Markierung „eigener Wert“ aktualisieren
    root.querySelectorAll('[data-k^="e."]:not([data-k^="e.text"])').forEach((inp) => inp.addEventListener("change", () => { if (e && e.sty) setTimeout(inspector); }));
    root.querySelectorAll("[data-k]").forEach((inp) => {
      const evn = ["range", "text", "number", "color"].includes(inp.type) || inp.tagName === "TEXTAREA" ? "input" : "change";
      inp.addEventListener(evn, () => {
        const k = inp.dataset.k;
        let v = inp.type === "checkbox" ? inp.checked : inp.value;
        if (inp.hasAttribute("data-color") && v === "custom") v = inp.parentElement.querySelector("input[type=color]").value;
        if ((inp.type === "number" || inp.type === "range") && k[0] !== "r") v = v === "" ? 0 : +v;
        const [scope, ...rest] = k.split("."), path = rest.join(".");
        if (k === "src") { if (v === "ids") { b.ids = blockItems(b).filter((i) => !i.gap).map((i) => i.id); delete b.exclude; delete b.range; } else delete b.ids; }
        else if (scope === "r") {
          const from = Math.max(0, (+root.querySelector('[data-k="r.from"]').value || 1) - 1), to = root.querySelector('[data-k="r.to"]').value;
          if (!from && !to) delete b.range; else b.range = [from, to ? +to : 9999];
        }
        else if (scope === "b") {
          if (path === "t" || path === "k") b[path] = v;
          else if (path === "cat") { b.cat = v; delete b.exclude; delete b.range; }
          else if (b.t === "tent" && path === "ttag") {
            // Freitext, der nur der alte Tag-Name bzw. der frühere Platzhalter „Text“ war, macht dem neuen Tag Platz
            const oldSt = tentTag(b), olds = new Set(["Text", b.ttag, oldSt.en].filter(Boolean));
            for (const l of ["de", "en"]) if (b.text && olds.has(String(b.text[l] || "").trim())) delete b.text[l];
            if (b.text && !b.text.de && !b.text.en) delete b.text;
            setPath(b, path, v);
          }
          else setPath(b, path, v);
          if (b.title && !b.title.de && !b.title.en) delete b.title;
          if (b.cl && !b.cl.de && !b.cl.en) delete b.cl;
          for (const k of ["ovName", "ovDesc"]) if (b[k] && !b[k].de && !b[k].en) delete b[k];
          if (b.ovPrice === "") delete b.ovPrice;
          for (const k of ["imX", "imY"]) if (path === k) { if (inp.value === "") delete b[k]; else b[k] = Math.max(0, Math.min(100, +inp.value)); }
          for (const k of ["noDesc", "noPrice"]) if (b[k] === false) delete b[k];
        }
        else if (scope === "e") {
          if (path.startsWith("text")) e.text[path.split(".")[1]] = v;
          else if (e.sty && ["fs", "ls", "lh"].includes(path) && inp.value === "") delete e[path];
          else if (path === "ls" || path === "upper" || path === "lh") e[path] = v;
          else setPath(e, path, v);
        }
        else if (scope === "d") { if (["rules", "folds", "foldMarks", "tagIcons"].includes(path)) d[path] = v; else setPath(d, path, v); if (path === "cols") d.cols = Math.max(1, Math.min(8, Math.round(v) || 1)); }
        else if (scope === "s") {
          const [sk, prop] = path.split(".");
          if (prop === "tcase") { d.styles[sk].upper = v === "upper"; if (v === "asis") d.styles[sk].case = "asis"; else delete d.styles[sk].case; }
          else d.styles[sk][prop] = v;
          root.querySelectorAll(`[data-k="${k}"]`).forEach((o) => { if (o !== inp && o.type !== "checkbox" && !(o.tagName === "SELECT" && prop === "color")) o.value = prop === "color" && o.type === "color" ? swatch(v) : v; });
          const sum = root.querySelector(`details[data-sty="${sk}"] summary`);
          if (sum) { sum.querySelector(".v").textContent = fmtN(d.styles[sk].size) + " pt"; sum.querySelector(".sw").style.background = swatch(d.styles[sk].color); }
          if (prop === "color" && inp.type === "color") { const s = inp.parentElement.querySelector("select"); if (s) s.value = "custom"; }
        }
        if (scope === "e" && path === "color") {
          if (inp.type === "color") { const s = inp.parentElement.querySelector("select"); if (s) s.value = "custom"; }
          else { const c = inp.parentElement.querySelector("input[type=color]"); if (c) c.value = swatch(v); }
        }
        if (inp.type === "color") {
          const t = root.querySelector(`[data-hex="${k}"]`), r = root.querySelector(`[data-rgb="${k}"]`);
          if (t && document.activeElement !== t) t.value = v;
          if (r) r.textContent = "RGB " + rgbOf(v);
        }
        save(); renderPages(); renderOutline();
        if (scope === "e" && ["qr_mode", "qr_security"].includes(path)) inspector();
        if (k === "b.bi") inspector();
        if (evn === "change" && inp.tagName === "SELECT" && (k === "src" || scope === "b" || scope === "d" || ((scope === "s" || scope === "e") && inp.hasAttribute("data-color")))) inspector();
      });
    });
    bindOpts(root, { b, d }, (re) => { save(); renderPages(); renderOutline(); if (re) inspector(); });
    const colorInput = (k) => root.querySelector(`input[type=color][data-k="${k}"]`);
    const applyColor = (k, hex) => { const c = colorInput(k); if (c) { c.value = hex; c.dispatchEvent(new Event("input")); } };
    root.querySelectorAll("[data-hex]").forEach((t) => {
      const go = () => { const hex = parseColor(t.value); t.style.borderColor = hex || !t.value ? "" : "var(--ui-err)"; if (hex) applyColor(t.dataset.hex, hex); };
      t.addEventListener("change", go);
      t.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); });
      t.addEventListener("input", () => { if (/^#[0-9a-f]{6}$/i.test(t.value.trim())) go(); });
    });
    root.querySelectorAll("[data-sw]").forEach((bt) => { bt.onclick = () => applyColor(bt.dataset.sw, bt.dataset.v); });
    const ps = root.querySelector("[data-act-sel=preset]");
    if (ps) ps.onchange = () => {
      const p = PRESETS[ps.value];
      Object.assign(d, { preset: ps.value, w: p.w, h: p.h, cols: p.cols, colGap: p.colGap ?? 8, rules: !!p.rules, folds: !!p.folds, foldMarks: !!p.foldMarks, margin: { ...p.margin } });
      if (p.lh) d.lh = p.lh;
      render();
    };
    const es = root.querySelector("[data-elsty]");
    if (es && e) es.onchange = () => {
      if (es.value) { e.sty = es.value; for (const [k] of TX_PROPS) delete e[k]; } // Stil übernehmen: eigene Werte weg
      else { const cur = elStyle(e); for (const [k] of TX_PROPS) e[k] = cur[k]; delete e.sty; } // Werte bleiben als eigene stehen
      render();
    };
    const iv = root.querySelector("[data-insvar]");
    if (iv) iv.onchange = () => { if (!iv.value) return; insVar(e || b, iv.value); iv.value = ""; render(); };
    const ai = root.querySelector("[data-act-sel=addId]");
    if (ai) ai.onchange = () => { if (ai.value) { b.ids.push(ai.value); render(); } };
    root.querySelectorAll("[data-pick]").forEach((r) => { r.onclick = () => select(S.sel, r.dataset.pick, true); });
    root.querySelectorAll("[data-act]").forEach((btn) => { btn.onclick = () => {
      const a = btn.dataset.act;
      if (a === "del") { d.blocks.splice(d.blocks.indexOf(b), 1); S.sel = null; }
      else if (a === "dupBlock") { dupBlock(b); return; }
      else if (a === "prodDlg") { prodDlg(b); return; }
      else if (a === "addText") { const ne = { id: newId("e"), k: "text", x: 10, y: 20, w: 80, text: { de: "Neuer Text", en: "" }, sty: "tx_body", align: "left", ...(b.t === "header" ? { color: "white" } : {}) }; b.els.push(ne); S.el = ne.id; }
      else if (a === "addImg") { const ne = { id: newId("e"), k: "img", src: "", x: 10, y: 4, w: 30 }; b.els.push(ne); S.el = ne.id; render(); pickMedia((id) => { ne.src = id; render(); }); return; }
      else if (a === "printSetup") { printSetup(); return; }
      else if (a === "addQr") { const ne = { id: newId("e"), k: "qr", qr_mode: "url", qr_text: "", x: 10, y: 10, w: 25 }; b.els.push(ne); S.el = ne.id; }
      else if (a === "pickImg") { pickMedia((id) => { e.src = id; render(); }); return; }
      else if (a === "hlImg") { pickMedia((id) => { b.ovImg = id; render(); }); return; }
      else if (a === "hlImgDel") delete b.ovImg;
      else if (a === "pickDark") { pickMedia((id) => { e.srcDark = id; render(); }); return; }
      else if (a === "noDark") delete e.srcDark;
      else if (a === "resetBox") delete b.box;
      else if (a === "resetTpl") applyTpl(b, true);
      else if (a === "saveTpl") {
        const tp = {}; for (const k of TPL_KEYS) if (b[k] !== undefined && b[k] !== "") tp[k] = clone(b[k]);
        if (b.text && (b.t === "note" || b.t === "head" || b.t === "rec") && tplOf(b.t).text) tp.text = tplOf(b.t).text;
        setTplSet(curFmt(), { ...tplStored(curFmt()), [b.t]: tp }); saveSettings(); flash(`Vorlage „${TYPES[b.t].n}“ für ${fmtName(curFmt())} gespeichert`); return;
      }
      else if (a === "lockRatio") {
        if (btn.checked) { delete e.free; delete e.h; }
        else { const n = document.querySelector(`.el[data-el="${e.id}"]`); e.free = true; e.h = Math.max(3, Math.round((n ? n.offsetHeight / MM : e.w) * 2) / 2); }
      }
      else if (a === "centerX") { const hostEl = document.querySelector(`.free[data-id="${b.id}"]`); if (hostEl) e.x = Math.round((hostEl.clientWidth / MM - e.w) / 2 * 10) / 10; }
      else if (a === "centerY") {
        const hostEl = document.querySelector(`.free[data-id="${b.id}"]`), n = document.querySelector(`.el[data-el="${e.id}"]`);
        if (hostEl && n) e.y = Math.round((hostEl.clientHeight - n.offsetHeight) / 2 / MM * 10) / 10;
      }
      else if (a === "insVar") insVar(e || b, btn.dataset.v);
      else if (a === "align") e.align = btn.dataset.v;
      else if (a === "elStyReset") { for (const [k] of TX_PROPS) delete e[k]; }
      else if (a === "dupEl") { const ne = clone(e); ne.id = newId("e"); ne.y += 8; b.els.push(ne); S.el = ne.id; }
      else if (a === "delEl") { b.els = b.els.filter((x) => x !== e); S.el = null; }
      else if (a === "rmId") b.ids.splice(+btn.dataset.i, 1);
      else if (a === "mvId") { const i = +btn.dataset.i; if (i > 0) b.ids.splice(i - 1, 0, ...b.ids.splice(i, 1)); }
      else if (a === "addGap") b.ids.push("|");
      else if (a === "resetSty") d.styles = stylesOf(d.preset);
      else if (a === "saveFmtSty") {
        if (!confirm(`Textstile von „${d.name}“ als Standard für das Format „${PRESETS[d.preset].n}“ speichern? Gilt für neue Dokumente und „Auf Standard“.`)) return;
        SET.fmtSty = { ...(SET.fmtSty || {}), [d.preset]: clone(d.styles) }; saveSettings(); flash(`Textstile für ${PRESETS[d.preset].n} gespeichert`); return;
      }
      render();
    }; });
  }

  /* ---------- Einstellungen (eigene Seite) ---------- */
  const PS = printSettings({
    saveSettings, flash, tplEditor, printSetup: () => printSetup(), fmtGroup,
    stylesSaved: (pk) => !!(SET.fmtSty && SET.fmtSty[pk]),
    fixedStyles: (pk) => PRESET_STY_SCALE(pk) === null,
    // Faktor für stylesFor(), der die Textgrößen des Ursprungsformats ergibt (Basis: Beschreibung 8,4 pt)
    styleScale: (pk) => Math.round((stylesOf(pk).desc.size / stylesFor(1).desc.size) * 100) / 100,
    docChanged: (d) => { pending.add(d.id); thumbDirty.add(d.id); delete HIST[d.id]; setStatus("dirty"); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 700); },
    saveSignageSettings: (patch) => ws({ type: "restaurant_signage/settings", settings: patch }),
    uploadProfile: async (file) => {
      const fd = new FormData(); fd.append("file", file, file.name);
      const r = await getHass().fetchWithAuth(API + "/print/profile", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || "HTTP " + r.status);
      DATA.settings.print_profile = j; return j;
    },
    removeProfile: async () => {
      const r = await getHass().fetchWithAuth(API + "/print/profile", { method: "DELETE" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      delete DATA.settings.print_profile;
    },
  });

  /* ---------- Bildauswahl aus der Medienbibliothek ---------- */
  function dlg(title, body, buttons, wide) {
    const back = document.createElement("div");
    back.className = "modal-back";
    back.innerHTML = `<div class="modal"${wide ? ` style="width:calc(100vw - 40px);max-width:none"` : ""}><div class="mh"><b>${title}</b><button class="btn sm" data-close><svg class="i s"><use href="#i-x"/></svg></button></div><div class="mb">${body}</div>
      ${buttons.length ? `<div class="mf">${buttons.map(([l, cls], i) => `<button class="btn ${cls || ""}" data-b="${i}">${l}</button>`).join("")}</div>` : ""}</div>`;
    const close = () => back.remove();
    back.addEventListener("click", (ev) => { if (ev.target === back) close(); });
    back.querySelector("[data-close]").onclick = close;
    back.querySelectorAll("[data-b]").forEach((bt) => { bt.onclick = () => { const r = buttons[+bt.dataset.b][2]; if (!r || r(back) !== false) close(); }; });
    host.appendChild(back);
    return back;
  }

  /* ---------- Gäste-Speisekarte: Dokument als PDF veröffentlichen ---------- */
  const PUB_DPI = 150, PUB_Q = 0.8; // Bildschirm/Handy: scharf genug, Datei bleibt klein
  const LANG_DE = { de: "Deutsch", en: "Englisch" };
  const fmtTs = (v) => new Date(v).toLocaleString("de-AT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  let PUB = {};
  const loadPub = async () => {
    try { const r = await getHass().fetchWithAuth(API + "/publish"); if (r.ok) PUB = (await r.json()).pdf || {}; } catch (e) { /* offline: ohne Angaben */ }
  };
  // Gäste-PDF: je Sprache Einträge {valid_from, file, doc_name, date, bytes, version}; gezeigt wird der späteste gültige
  const pubList = (lang) => (Array.isArray(PUB[lang]) ? PUB[lang] : []);
  const pubActive = (lang) => pubList(lang).filter((e) => e.valid_from <= today()).pop();
  async function publishDlg() {
    await loadPub();
    const d = doc(), lang = S.lang === "en" ? "en" : "de", t = today(), gm = (DATA.settings && DATA.settings.guest_menu) || {};
    const vf = S.date > t ? S.date : t, act = pubActive(lang), fut = futureDates(3).filter((x) => x !== vf);
    const row = (e) => {
      const on = act && e.valid_from === act.valid_from;
      return `<div class="vrow"><div style="flex:1;min-width:0"><b>${on ? "Online" : `Ab ${esc(fmtDate(e.valid_from))}`}</b>
        <span class="badge ${on ? "info" : "warn"}">${on ? "aktuell" : "geplant"}</span>
        <div class="hint">${esc(e.doc_name || e.doc_id)} · veröffentlicht ${esc(fmtTs(e.date))} · ${Math.round((e.bytes || 0) / 1024)} kB${e.kind === "img" ? " · Bild-PDF" : ""}</div></div>
        <button class="ib" data-rm="${esc(e.valid_from)}" title="Zurücknehmen"><svg class="i s"><use href="#i-trash"/></svg></button></div>`;
    };
    const list = pubList(lang).filter((e) => !act || e.valid_from >= act.valid_from);
    const bk = dlg(`Als Gäste-Speisekarte veröffentlichen: ${esc(d.name)}`, `
      <div class="vlist" style="margin-bottom:12px">${list.length ? list.map(row).join("") : `<p class="hint" style="margin:0">Für ${LANG_DE[lang]} ist noch keine PDF veröffentlicht.</p>`}</div>
      ${vf === t
        ? `<p style="margin-top:0">Diese Fassung (${LANG_DE[lang]}, Preise von heute) wird <b>sofort</b> die Gäste-Speisekarte als PDF und ersetzt die aktuelle.</p>`
        : `<p style="margin-top:0">Diese Fassung (${LANG_DE[lang]}, Preise ab ${esc(fmtDate(vf))}) erscheint <b>am ${esc(fmtDate(vf))} automatisch</b> auf der Gäste-Speisekarte. Bis dahin bleibt die aktuelle online.</p>`}
      ${S.date < t ? `<div class="pinfo warn"><b>Vorschau-Datum liegt in der Vergangenheit</b>Die PDF zeigt die Preise vom ${esc(fmtDate(S.date))}, gilt aber ab heute. Oben das Datum auf heute stellen.</div>` : ""}
      ${vf === t && fut.length ? `<p class="hint">Geplante Preisänderung am ${fut.map((x) => esc(fmtDate(x))).join(", ")}: oben das Datum darauf stellen und noch einmal veröffentlichen, dann wechselt die PDF an dem Tag von selbst.</p>` : ""}
      ${gm.enabled ? "" : `<div class="pinfo warn"><b>Gäste-Speisekarte ist ausgeschaltet</b>Die PDF wird gespeichert, ist aber erst erreichbar, wenn die Gäste-Speisekarte in den Einstellungen eingeschaltet ist.</div>`}
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b>1.</b> <button class="btn" data-print><svg class="i s"><use href="#i-print"/></svg>Drucken / PDF</button>
        <span class="hint">als Ziel „Als PDF speichern“ wählen</span></div>
      <p style="margin:10px 0 6px"><b>2.</b> Die gespeicherte PDF hier ablegen:</p>
      <label class="cmyk-drop" data-drop><input type="file" accept="application/pdf,.pdf" hidden data-file>
        <svg class="i"><use href="#i-pub"/></svg><span>PDF hierher ziehen oder <u>auswählen</u></span></label>
      <div class="pinfo" data-pst style="display:none"></div>
      <p class="hint">So bleibt der Text in der PDF echter Text: scharf, durchsuchbar und klein. Der Stand des Dokuments wird als Version „Veröffentlicht“ gespeichert. Für ${lang === "de" ? "Englisch oben auf English" : "Deutsch oben auf Deutsch"} umschalten und noch einmal veröffentlichen.
        Ohne Druckdialog geht es mit <a href="#" data-img style="color:inherit">Seiten als Bild erzeugen</a> (größer, Text nicht durchsuchbar).</p>`, [["Schließen", ""]]);
    const box = bk.querySelector("[data-pst]"), drop = bk.querySelector("[data-drop]"), inp = bk.querySelector("[data-file]");
    const go = (src) => { box.style.display = ""; runPublish(d, lang, vf, src, box, bk); };
    bk.querySelector("[data-print]").onclick = () => browserPrint();
    bk.querySelector("[data-img]").onclick = (e) => { e.preventDefault(); go(null); };
    bk.querySelectorAll("[data-rm]").forEach((b) => { b.onclick = async () => {
      const at = b.dataset.rm;
      if (!confirm(`Veröffentlichung ${at <= t ? "(aktuell online)" : `ab ${fmtDate(at)}`} zurücknehmen? ` + (at <= t ? "Die Gäste-Speisekarte zeigt dann keine PDF mehr in dieser Sprache." : "Die aktuelle PDF bleibt dann auch nach diesem Tag online."))) return;
      if (await unpublish(lang, at)) { bk.remove(); publishDlg(); }
    }; });
    inp.onchange = () => { if (inp.files[0]) go(inp.files[0]); inp.value = ""; };
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); if (e.dataTransfer.files[0]) go(e.dataTransfer.files[0]); });
    return bk;
  }

  async function unpublish(lang, valid_from) {
    try {
      const r = await cmykFetch(API + "/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ remove: true, lang, valid_from }) }, "Zurücknehmen");
      PUB = (await r.json()).pdf || {};
      flash(`Veröffentlichung (${LANG_DE[lang]}) zurückgenommen`);
      return true;
    } catch (e) { dlg("Zurücknehmen fehlgeschlagen", `<p>${esc(e.message)}</p>`, [["OK", "primary"]]); return false; }
  }

  let publishing = false;
  // src: vom Browser gespeicherte Text-PDF (File) oder null = Seiten hier als Bild erzeugen
  async function runPublish(d, lang, vf, src, box, bk) {
    if (publishing) return;
    if (!src && !(await confirmOverflow())) return;
    publishing = true;
    const status = (txt, part) => { box.className = "pinfo"; box.innerHTML = `<b>${esc(txt)}</b>${part != null ? `<div class="cmyk-bar"><i style="width:${Math.round(part * 100)}%"></i></div>` : ""}`; };
    const drop = bk.querySelector("[data-drop]");
    drop.classList.add("busy");
    try {
      let buf;
      if (src) {
        buf = await src.arrayBuffer();
        if (new TextDecoder().decode(new Uint8Array(buf, 0, 5)) !== "%PDF-") throw new Error("Das ist keine PDF-Datei.");
      } else {
        status("Seiten werden aufbereitet …", 0);
        const pdf = await renderPdf(d, (i, n) => status(`Seite ${Math.min(i + 1, n)} von ${n} wird aufbereitet …`, i / n), () => !bk.isConnected, PUB_DPI, PUB_Q);
        if (!pdf) { if (bk.isConnected) status("Abgebrochen"); return; }
        buf = await pdf.arrayBuffer();
      }
      const job = Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, "0")).join("");
      const n = Math.max(1, Math.ceil(buf.byteLength / CMYK_CHUNK));
      for (let i = 0; i < n; i++) {
        status(`Hochladen … ${Math.round(Math.min((i + 1) * CMYK_CHUNK, buf.byteLength) / 1024)} von ${Math.round(buf.byteLength / 1024)} kB`, i / n);
        await cmykFetch(`${API}/print/cmyk/${job}?i=${i}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: buf.slice(i * CMYK_CHUNK, (i + 1) * CMYK_CHUNK) }, "Hochladen");
      }
      status("Wird veröffentlicht …", null);
      const r = await cmykFetch(API + "/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ job, doc_id: d.id, lang, valid_from: vf, kind: src ? "text" : "img" }) }, "Veröffentlichen");
      PUB = (await r.json()).pdf || {};
      if (bk.isConnected) bk.remove();
      flash(`„${d.name}“ als Gäste-Speisekarte (${LANG_DE[lang]}) ${vf === today() ? "veröffentlicht" : `ab ${fmtDate(vf)} geplant`} – ${Math.round(buf.byteLength / 1024)} kB`);
    } catch (e) {
      if (bk.isConnected) { box.className = "pinfo err"; box.innerHTML = `<b>Veröffentlichen fehlgeschlagen</b>${esc(e instanceof Event ? "Ein Bild oder eine Schrift konnte nicht geladen werden – Seite neu laden und noch einmal versuchen." : e.message || String(e))}`; }
    } finally {
      publishing = false;
      drop.classList.remove("busy");
    }
  }

  /* ---------- Versionen eines Dokuments ---------- */
  const V_KIND = { auto: ["Automatisch", ""], manual: ["Gespeichert", "info"], published: ["Veröffentlicht", "info"], restore: ["Vor Wiederherstellung", "warn"] };
  async function versionsDlg() {
    await loadPub();
    const d = doc();
    const bk = dlg(`Versionen: ${esc(d.name)}`, `
      <p style="margin-top:0" class="hint">Vor Änderungen wird der bisherige Stand automatisch gesichert (höchstens alle 30 Minuten, die letzten 40 bleiben).
        Gespeicherte und veröffentlichte Versionen bleiben, bis sie gelöscht werden. Beim Wiederherstellen wird der aktuelle Stand vorher ebenfalls gesichert.</p>
      <div class="row" style="display:flex;gap:8px;align-items:flex-end"><label class="f" style="flex:1;margin:0"><span>Aktuellen Stand als Version speichern</span><input type="text" data-vname placeholder="Name, z. B. Winterkarte 2026" maxlength="120"></label>
        <button class="btn" data-vsave><svg class="i s"><use href="#i-plus"/></svg>Speichern</button></div>
      <div class="vlist" data-vlist><div class="hint">Wird geladen …</div></div>`, [["Schließen", ""]], false);
    const list = bk.querySelector("[data-vlist]");
    const call = (o) => ws({ type: "restaurant_signage/doc_versions", doc_id: d.id, ...o });
    const pubTs = new Set(["de", "en"].map(pubActive).filter((p) => p && p.doc_id === d.id).map((p) => p.version));
    const draw = async () => {
      let vs;
      try { vs = (await call({ action: "list" })).versions || []; } catch (e) { list.innerHTML = `<div class="pinfo err"><b>Versionen nicht lesbar</b>${esc(e.message)}</div>`; return; }
      if (!vs.length) { list.innerHTML = `<div class="hint">Noch keine Versionen – die erste entsteht bei der nächsten Änderung oder mit „Speichern“.</div>`; return; }
      list.innerHTML = vs.map((v) => {
        const [kl, kc] = V_KIND[v.kind] || [v.kind, ""];
        const live = pubTs.has(v.ts) ? ` <span class="badge info">aktuell online</span>` : "";
        return `<div class="vrow" data-ts="${v.ts}"><div class="vt"><b>${esc(v.label || fmtTs(v.ts))}</b><span>${esc(fmtTs(v.ts))} · ${Math.max(1, Math.round((v.bytes || 0) / 1024))} kB</span></div>
          <span class="badge ${kc}">${esc(kl)}</span>${live}
          <button class="btn sm" data-v="restore" title="Dokument auf diesen Stand zurücksetzen"><svg class="i s"><use href="#i-undo"/></svg>Wiederherstellen</button>
          ${v.kind === "auto" ? `<button class="btn sm" data-v="keep" title="Diese Version mit Namen dauerhaft behalten"><svg class="i s"><use href="#i-plus"/></svg>Behalten</button>`
            : `<button class="btn sm" data-v="delete" title="Version löschen"><svg class="i s"><use href="#i-trash"/></svg></button>`}</div>`;
      }).join("");
      list.querySelectorAll("[data-v]").forEach((b) => { b.onclick = () => act(b.dataset.v, +b.closest(".vrow").dataset.ts, vs.find((x) => x.ts === +b.closest(".vrow").dataset.ts)); });
    };
    const act = async (what, ts, v) => {
      try {
        if (what === "restore") {
          const ok = await new Promise((res) => {
            const c = dlg("Version wiederherstellen", `<p style="margin-top:0">„${esc(d.name)}“ wird auf den Stand vom <b>${esc(fmtTs(ts))}</b> zurückgesetzt. Der aktuelle Stand wird vorher als Version gesichert.</p>`,
              [["Abbrechen", "", () => res(false)], ["Wiederherstellen", "primary", () => res(true)]]);
            c.querySelector("[data-close]").addEventListener("click", () => res(false));
          });
          if (!ok) return;
          await flush();
          const nd = await call({ action: "restore", ts });
          srvKeys(nd); dropNulls(nd);
          DOCS[d.id] = nd; delete HIST[d.id]; thumbDirty.add(d.id);
          bk.remove();
          render(false);
          flash(`Stand vom ${fmtTs(ts)} wiederhergestellt`);
          return;
        }
        if (what === "keep") {
          const name = prompt("Name für diese Version:", v && v.label ? v.label : `Stand ${fmtTs(ts)}`);
          if (name === null) return;
          await call({ action: "update", ts, label: name, keep: true });
        } else if (what === "delete") {
          if (!confirm(`Version „${v && v.label ? v.label : fmtTs(ts)}“ löschen?`)) return;
          await call({ action: "delete", ts });
        }
        draw();
      } catch (e) { flash("Fehler: " + e.message); }
    };
    bk.querySelector("[data-vsave]").onclick = async () => {
      const inp = bk.querySelector("[data-vname]");
      try { await flush(); await call({ action: "save", label: inp.value.trim() || `Stand ${fmtTs(Date.now())}` }); inp.value = ""; draw(); }
      catch (e) { flash("Fehler: " + e.message); }
    };
    draw();
  }

  /* ---------- Vorlagen-Editor: wie sehen neu eingefügte Blöcke aus ---------- */
  let tplSample = null;
  function sampleBlock(t, tp, catId) {
    const cats = DATA.categories.slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    const withItems = (pred) => cats.find((c) => pred(c) && itemsOf(c.id).length >= 2) || cats.find((c) => itemsOf(c.id).length) || {};
    let b;
    if (catId && ["dishes", "list", "wine"].includes(t) && cats.some((c) => c.id === catId)) b = { t, cat: catId };
    else if (t === "dishes") b = { t, cat: withItems((c) => c.type !== "drink" && itemsOf(c.id).some((i) => i.description)).id, range: [0, 3] };
    else if (t === "list") b = { t, cat: withItems((c) => c.type === "drink").id, range: [0, 4] };
    else if (t === "wine") { const ws = DATA.items.filter((i) => active(i) && i.origin).slice(0, 2); b = ws.length ? { t, ids: ws.map((i) => i.id), title: { de: "Weine", en: "Wines" } } : { t, cat: withItems(() => true).id, range: [0, 2] }; }
    else if (t === "hl") { const its = DATA.items.filter((i) => active(i) && mediaById[i.image_id]).slice(0, 2); b = { t, ids: (its.length ? its : DATA.items.filter(active).slice(0, 2)).map((i) => i.id) }; }
    else if (t === "rec") { const it = DATA.items.find((i) => active(i)); b = { t, item: it ? it.id : "", text: { de: "Dazu empfehlen wir …", en: "" } }; }
    else if (t === "note") b = { t, text: { de: "Hinweis", en: "" } };
    else b = { t, text: { de: "Zwischenüberschrift", en: "" } };
    b.id = "tplsample";
    for (const k of TPL_KEYS) if (tp[k] !== undefined && tp[k] !== "") b[k] = clone(tp[k]);
    if (tp.text && (tp.text.de || tp.text.en)) b.text = clone(tp.text);
    return b;
  }
  // aus den Einstellungen (ohne geöffnetes Dokument): Vorschau mit einem Hilfsdokument im gewünschten Format, das nie gespeichert wird
  function tplEditor(pk) {
    if (pk && (S.view !== "edit" || !doc() || curFmt() !== fmtGroup(pk))) { withTempDoc(pk, () => tplEditor()); return; }
    const g = curFmt(), dflt = Object.fromEntries(TPL_TYPES.filter((t) => DEF_TPL[t]).map((t) => [t, defTpl(t, g)]));
    const work = { ...dflt, ...clone(tplStored(g)) };
    const same = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b || {});
    let cur = (S.sel && TPL_TYPES.includes((doc().blocks.find((x) => x.id === S.sel) || {}).t)) ? doc().blocks.find((x) => x.id === S.sel).t : "dishes";
    const back = dlg(`Block-Vorlagen – ${fmtName(g)}`, `<div class="tpl"><div class="tpl-l"></div><div class="tsp" data-c="c1"></div><div class="tpl-m"></div><div class="tsp" data-c="c2"></div><div class="tpl-r"><div class="tpl-cat"></div><div class="tpl-pv"></div></div></div>`, [
      ["Abbrechen"],
      ["Speichern", "primary", () => { for (const k of Object.keys(work)) if (dflt[k] ? same(work[k], dflt[k]) : !Object.keys(work[k]).length) delete work[k]; setTplSet(g, work); saveSettings(); flash("Vorlagen gespeichert"); }],
    ], true);
    const L = back.querySelector(".tpl-l"), M = back.querySelector(".tpl-m"), PV = back.querySelector(".tpl-pv"), G = back.querySelector(".tpl");
    const CB = back.querySelector(".tpl-cat"), pvCat = {};
    // Auswahl der Beispiel-Kategorie über der Vorschau (nur für die Vorschau, wird nicht gespeichert)
    const catBar = () => {
      if (CB.dataset.t === cur) return;
      CB.dataset.t = cur;
      if (!["dishes", "list", "wine"].includes(cur)) { CB.innerHTML = ""; return; }
      const cats = DATA.categories.slice().sort((a, c) => (a.sort ?? 0) - (c.sort ?? 0)).filter((c) => itemsOf(c.id).length);
      CB.innerHTML = `<label class="f tpl-catf"><span>Beispiel-Kategorie</span><select><option value="">Automatisch</option>${cats.map((c) => `<option value="${esc(c.id)}"${pvCat[cur] === c.id ? " selected" : ""}>${esc(c.name || c.id)}</option>`).join("")}</select></label>`;
      CB.querySelector("select").onchange = (ev) => { pvCat[cur] = ev.target.value; preview(); };
    };
    // Spaltenbreiten (ziehbar, gemerkt)
    let cw = {}; try { cw = JSON.parse(localStorage.getItem("signage-print-tplcols") || "{}"); } catch (e) { cw = {}; }
    const applyCw = () => { if (cw.c1) G.style.setProperty("--c1", cw.c1 + "px"); if (cw.c2) G.style.setProperty("--c2", cw.c2 + "px"); };
    applyCw();
    back.querySelectorAll(".tsp").forEach((sp) => sp.addEventListener("pointerdown", (ev) => {
      ev.preventDefault(); sp.setPointerCapture(ev.pointerId); sp.classList.add("drag");
      const k = sp.dataset.c, prev = sp.previousElementSibling, x0 = ev.clientX, w0 = prev.getBoundingClientRect().width;
      const mv = (e2) => { cw[k] = Math.max(160, Math.min(900, Math.round(w0 + e2.clientX - x0))); applyCw(); };
      const up = () => { sp.classList.remove("drag"); sp.removeEventListener("pointermove", mv); sp.removeEventListener("pointerup", up); try { localStorage.setItem("signage-print-tplcols", JSON.stringify(cw)); } catch (e) { /* egal */ } preview(); };
      sp.addEventListener("pointermove", mv); sp.addEventListener("pointerup", up);
    }));
    const preview = () => {
      const tp = work[cur] || {}, d = doc();
      catBar();
      tplSample = sampleBlock(cur, tp, pvCat[cur]);
      // echte Spaltenbreite und derselbe Zoom wie in der Hauptansicht – sieht aus wie auf der Seite
      const w = Math.max(20, (d.w - d.margin.l - d.margin.r - (d.cols - 1) * d.colGap) / d.cols);
      PV.innerHTML = `<div class="page" style="width:${w + 8}mm;height:auto;line-height:${d.lh || 1.28}"><div class="cols" style="padding:4mm"><div class="col"><div class="body" style="overflow:visible">${tplSample.half ? `<div class="halves"><div>${tplSample.half === "L" ? blk(tplSample) : ""}</div><div>${tplSample.half === "R" ? blk(tplSample) : ""}</div></div>` : blk(tplSample)}</div></div></div></div>`;
      PV.style.zoom = S.zoom;
      alignCols(PV);
      wrapDesc(PV);
      drawVLines(PV);
      drawGuides(PV);
    };
    const list = () => {
      L.innerHTML = TPL_TYPES.map((t) => `<button class="row${t === cur ? " on" : ""}" data-tt="${t}"><svg class="i s"><use href="#${TYPES[t].i}"/></svg><span class="t">${TYPES[t].n}</span>${same(work[t], dflt[t]) ? "" : `<span class="m">angepasst</span>`}</button>`).join("");
      L.querySelectorAll("[data-tt]").forEach((bt) => { bt.onclick = () => { cur = bt.dataset.tt; form(); }; });
    };
    const form = () => {
      const tp = work[cur] || (work[cur] = {});
      list();
      let h = `<h3 style="margin-top:0">${TYPES[cur].n}</h3><p class="hint">So wird ein neu eingefügter Block dieser Art in Dokumenten im Format „${esc(fmtName(g))}“ angelegt. Bestehende Blöcke ändern sich nicht – dort „Auf Standard zurücksetzen“. Vorschau in Spaltenbreite und Zoom des aktuellen Dokuments.</p>`;
      if (["rec", "note", "head"].includes(cur)) h += `<label class="f"><span>Standardtext DE</span><input type="text" data-tx="de" value="${esc(tp.text?.de || "")}" placeholder="${esc(sampleBlock(cur, {}).text.de)}"></label><label class="f"><span>Standardtext EN</span><input type="text" data-tx="en" value="${esc(tp.text?.en || "")}"></label>`;
      h += optFields(cur, tp, "t");
      h += boxSec("t", tp, "Abstände (mm)");
      h += `<p class="hint">Leer = Block-Abstände des Dokuments. Textgrößen und Abstände der Texte selbst: Reiter „Textstile“.</p>`;
      const nAll = doc().blocks.filter((x) => x.t === cur).length;
      h += `<div class="btns endsec" style="margin-top:10px"><button class="btn sm" data-treset title="${g === "a4" ? "Eingebaute Standardwerte dieser Blockart" : "Allgemeine Vorlage (A4), auf dieses Format umgerechnet"}"><svg class="i s"><use href="#i-reset"/></svg>${g === "a4" ? "Eingebauter Standard" : "Allgemeine Vorlage"}</button><button class="btn sm" data-tall${nAll ? "" : " disabled"} title="Alle ${nAll} Blöcke dieser Art im Dokument „${esc(doc().name)}“ auf diese Vorlage setzen. Blöcke mit eigenen Einstellungen (abweichend von der bisherigen Vorlage) werden aufgelistet und nur nach Bestätigung geändert. Kategorie, Produkte und Texte bleiben."><svg class="i s"><use href="#i-tpl"/></svg>Auf alle Blöcke anwenden (${nAll})</button></div>`;
      M.innerHTML = h;
      tidy(M);
      bindOpts(M, { t: tp }, (re) => { if (re) form(); else { preview(); list(); } });
      M.querySelectorAll("[data-tx]").forEach((inp) => inp.addEventListener("input", () => {
        tp.text = { ...(tp.text || {}), [inp.dataset.tx]: inp.value };
        if (!tp.text.de && !tp.text.en) delete tp.text;
        preview();
      }));
      M.querySelector("[data-treset]").onclick = () => { work[cur] = clone(dflt[cur] || {}); form(); };
      M.querySelector("[data-tall]").onclick = () => applyTplAll(cur, work[cur] || {});
      preview();
    };
    PV.addEventListener("mousemove", (e) => guideInfo(e, true));
    PV.addEventListener("mouseleave", () => guideInfo(null));
    const obs = new MutationObserver(() => { if (!back.isConnected) { tplSample = null; guideInfo(null); obs.disconnect(); } });
    obs.observe(host, { childList: true });
    form();
  }

  function withTempDoc(pk, fn) {
    const prev = S.doc, tmp = mkDoc("Vorlagen-Vorschau", pk, []);
    tmp.id = "pd__tplpreview"; DOCS[tmp.id] = tmp; S.doc = tmp.id;
    document.getElementById("docstyle").textContent = docCss(tmp);
    fn();
    const obs = new MutationObserver(() => {
      if (host.querySelector(".modal-back")) return;
      obs.disconnect();
      delete DOCS[tmp.id]; delete HIST[tmp.id]; pending.delete(tmp.id);
      S.doc = prev;
      if (S.view === "edit" && doc()) renderPages(); else if (S.view === "settings") PS.render();
    });
    obs.observe(host, { childList: true });
  }

  function applyTplAll(t, tpNew) {
    const tpOld = tplOf(t), bs = doc().blocks.filter((x) => x.t === t);
    const setK = (x, k) => { if (tplNorm(tpNew[k]) === null) delete x[k]; else x[k] = clone(tpNew[k]); };
    const plain = [], own = [];
    for (const x of bs) {
      const diff = TPL_OVR.filter((k) => !sameV(x[k], tpOld[k]) && !sameV(x[k], tpNew[k]));
      (diff.length ? own : plain).push([x, diff]);
    }
    const done = (nOwn) => {
      save(); renderPages(); renderOutline(); inspector();
      flash(`Vorlage angewendet: ${plain.length} Block/Blöcke${nOwn ? `, dazu ${nOwn} Einstellung(en) in angepassten Blöcken` : ""}`);
    };
    // Blöcke ohne eigene Einstellungen: komplett auf die neue Vorlage
    for (const [x] of plain) for (const k of TPL_OVR) setK(x, k);
    if (!own.length) { done(0); return; }
    // angepasste Blöcke: nur Einstellungen, die dort nicht überschrieben sind, automatisch; der Rest auf Nachfrage
    for (const [x, diff] of own) for (const k of TPL_OVR) if (!diff.includes(k)) setK(x, k);
    save(); renderPages(); renderOutline(); inspector();
    const body = `<p style="margin-top:0"><svg class="i" style="color:var(--ui-warn);vertical-align:-4px"><use href="#i-warn"/></svg> ${own.length} Block/Blöcke haben eigene Einstellungen, die von der bisherigen Vorlage abweichen. Diese bleiben erhalten – außer du hakst sie hier an.</p>
      ${plain.length ? `<p class="hint">${plain.length} Block/Blöcke ohne eigene Einstellungen wurden bereits übernommen.</p>` : ""}
      ${own.map(([x, diff], i) => `<div class="ovr"><b>${esc(blockLabel(x))}</b>${diff.map((k) => `<label class="chk"><input type="checkbox" data-ov="${i}:${k}"><span>${TPL_LABEL[k] || k}: <span class="hint">eigen</span> ${esc(tplVal(x[k]))} → <span class="hint">Vorlage</span> ${esc(tplVal(tpNew[k]))}</span></label>`).join("")}</div>`).join("")}
      <div class="btns" style="margin-top:8px"><button class="btn sm" data-ovall>Alle anhaken</button><button class="btn sm" data-ovnone>Keine</button></div>`;
    const bk = dlg("Vorlage anwenden: eigene Einstellungen", body, [
      ["Eigene Einstellungen behalten", "", () => done(0)],
      ["Angehakte übernehmen", "primary", (back) => {
        const pick = [...back.querySelectorAll("[data-ov]:checked")].map((c) => c.dataset.ov.split(":"));
        for (const [i, k] of pick) setK(own[+i][0], k);
        done(pick.length);
      }],
    ], true);
    bk.querySelector(".modal").style.width = "min(860px, calc(100vw - 40px))";
    bk.querySelector("[data-ovall]").onclick = () => bk.querySelectorAll("[data-ov]").forEach((c) => { c.checked = true; });
    bk.querySelector("[data-ovnone]").onclick = () => bk.querySelectorAll("[data-ov]").forEach((c) => { c.checked = false; });
  }

  /* ---------- Drucken / PDF über den Druckdialog des Browsers (Text und Vektoren bleiben erhalten) ---------- */
  async function browserPrint() {
    if (!(await confirmOverflow())) return false;
    await flush();
    if (document.fonts) await document.fonts.ready;
    const hi = await hiResTiles();
    if (hi === false) return false;
    // Dateiname beim „Als PDF speichern“: Druckdatum + Dokumentname. Chrome nimmt den Titel der obersten
    // Seite – der Editor läuft im iframe von Home Assistant, daher auch dort setzen (gleiche Herkunft).
    const name = docFileName(doc());
    const docs = [document];
    try { if (window.top !== window && window.top.document) docs.push(window.top.document); } catch (e) { /* fremde Herkunft */ }
    const titles = docs.map((d) => d.title);
    docs.forEach((d) => { d.title = name; });
    window.print();
    docs.forEach((d, i) => { d.title = titles[i]; });
    if (hi) restoreTiles();
    return true;
  }

  /* ---------- PDF für die Druckerei: Browser-PDF (RGB) in Home Assistant nach CMYK umwandeln ---------- */
  // Übertragung in Stücken: der Fernzugang (Nabu Casa) bricht große Einzelanfragen ab („Failed to fetch“).
  const CMYK_CHUNK = 2 * 1024 * 1024;
  const cmykProfile = () => (DATA.settings && DATA.settings.print_profile) || null;
  function cmykDlg() {
    const d = doc(), prof = cmykProfile();
    const bk = dlg(`PDF für die Druckerei (CMYK): ${esc(d.name)}`, `
      <p style="margin-top:0"><b>1.</b> Druckdialog öffnen und als PDF speichern:</p>
      <ul class="hint" style="margin:-4px 0 8px;padding-left:20px">
        <li>Ziel: <b>Als PDF speichern</b></li>
        <li>Papierformat: ${d.w} × ${d.h} mm (wird vorgegeben) · Ränder: <b>Keine</b> · Skalierung: Standard / 100 %</li>
        <li><b>Hintergrundgrafiken</b> einschalten</li>
      </ul>
      <button class="btn" data-step1><svg class="i"><use href="#i-print"/></svg>Druckdialog öffnen</button>
      <p style="margin:16px 0 6px"><b>2.</b> Die gespeicherte PDF hier ablegen – Home Assistant wandelt sie nach CMYK um:</p>
      ${prof ? `<div class="cmyk-vars">
        <label class="chk"><input type="checkbox" data-var="s" checked>CMYK (einfache Umrechnung)</label>
        <label class="chk"><input type="checkbox" data-var="p" checked>CMYK mit Druckprofil „${esc(prof.name)}“</label></div>` : ""}
      <label class="cmyk-drop" data-drop><input type="file" accept="application/pdf,.pdf" hidden data-file>
        <svg class="i"><use href="#i-cmyk"/></svg><span>PDF hierher ziehen oder <u>auswählen</u></span></label>
      <div data-res></div>
      <p class="hint">Schrift und Logos bleiben Vektoren. Das Format entspricht genau der sichtbaren Fläche (ohne Beschnitt und Schnittmarken). Hausfarben wie das Antonio-Grün werden mit den CMYK-Werten aus Druckkarten → Einstellungen → Druckerei umgerechnet, Schwarz und Grau werden reines K.${prof ? " Mit Druckprofil werden Fotos und alle übrigen Farben farbrichtig für dieses Profil umgerechnet, und das Profil wird als Ausgabebedingung in die PDF geschrieben." : " Für Fotos kann in Druckkarten → Einstellungen → Druckerei ein Druckprofil hinterlegt werden."}</p>`, [["Schließen", ""]]);
    bk.querySelector("[data-step1]").onclick = () => browserPrint();
    const drop = bk.querySelector("[data-drop]"), inp = bk.querySelector("[data-file]"), res = bk.querySelector("[data-res]");
    let busy = false;
    const take = async (f) => {
      if (!f || busy) return;
      const vars = prof ? [...bk.querySelectorAll("[data-var]:checked")].map((c) => c.dataset.var) : ["s"];
      if (!vars.length) { res.innerHTML = `<div class="pinfo err"><b>Nichts ausgewählt</b>Bitte mindestens eine Fassung ankreuzen.</div>`; return; }
      busy = true; drop.classList.add("busy");
      try { await convertCmyk(d, f, res, vars); } finally { busy = false; drop.classList.remove("busy"); }
    };
    inp.onchange = () => { take(inp.files[0]); inp.value = ""; };
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); take(e.dataTransfer.files[0]); });
  }

  // Anfrage mit Wiederholung bei Verbindungsabbruch oder Gateway-Fehler (Fernzugang)
  async function cmykFetch(url, opt, what) {
    let last;
    for (let n = 0; n < 4; n++) {
      if (n) await new Promise((ok) => setTimeout(ok, 1000 * 2 ** (n - 1)));
      let r;
      try { r = await getHass().fetchWithAuth(url, opt); } catch (e) { last = e; continue; }
      if (r.ok) return r;
      if ([502, 503, 504].includes(r.status)) { last = new Error("HTTP " + r.status); continue; }
      const j = await r.json().catch(() => ({}));
      throw new Error(j.message || "HTTP " + r.status);
    }
    throw new Error(`${what}: Verbindung zu Home Assistant abgebrochen (${(last && last.message) || "unbekannt"}).`);
  }

  async function convertCmyk(d, file, box, vars) {
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") { box.innerHTML = `<div class="pinfo err"><b>Keine PDF-Datei</b>Bitte die im Druckdialog gespeicherte PDF ablegen.</div>`; return; }
    const base = file.name.replace(/\.pdf$/i, "") || docFileName(d);
    const prof = cmykProfile();
    const job = Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, "0")).join("");
    const url = `${API}/print/cmyk/${job}`;
    const mb = (n) => (n / 1048576).toLocaleString("de-AT", { maximumFractionDigits: 1 });
    const status = (txt, part) => { box.innerHTML = `<div class="pinfo"><b>${esc(txt)}</b>${part != null ? `<div class="cmyk-bar"><i style="width:${Math.round(part * 100)}%"></i></div>` : ""}</div>`; };
    const out = [];
    try {
      const buf = await file.arrayBuffer(), n = Math.max(1, Math.ceil(buf.byteLength / CMYK_CHUNK));
      for (let i = 0; i < n; i++) {
        status(`Hochladen … ${mb(Math.min((i + 1) * CMYK_CHUNK, buf.byteLength))} von ${mb(buf.byteLength)} MB`, i / n);
        await cmykFetch(`${url}?i=${i}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: buf.slice(i * CMYK_CHUNK, (i + 1) * CMYK_CHUNK) }, "Hochladen");
      }
      for (const v of vars) {
        const label = v === "p" ? `mit Profil ${prof ? prof.short || prof.name : ""}` : "einfach";
        status(`Wird umgewandelt (${label}) …`, null);
        const r = await cmykFetch(API + "/print/cmyk", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ job, w_mm: d.w, h_mm: d.h, title: base, profile: v === "p" }) }, "Umwandeln");
        const j = await r.json(), parts = [], cnt = Math.max(1, Math.ceil(j.size / j.chunk));
        for (let i = 0; i < cnt; i++) {
          status(`Herunterladen (${label}) … ${mb(Math.min((i + 1) * j.chunk, j.size))} von ${mb(j.size)} MB`, i / cnt);
          parts.push(await (await cmykFetch(`${url}?i=${i}&v=${v}`, {}, "Herunterladen")).arrayBuffer());
        }
        const blob = new Blob(parts, { type: "application/pdf" });
        if (blob.size !== j.size) throw new Error("Die heruntergeladene Datei ist unvollständig – bitte noch einmal versuchen.");
        const name = `${base} CMYK${v === "p" ? " " + ((prof && prof.short) || "Profil") : ""}.pdf`;
        out.push([name, j.report || {}, blob]);
      }
    } catch (e) {
      showCmyk(box, out, `<div class="pinfo err"><b>Umwandlung fehlgeschlagen</b>${esc(e.message || String(e))}</div>`);
      return;
    } finally {
      getHass().fetchWithAuth(url, { method: "DELETE" }).catch(() => {});
    }
    showCmyk(box, out, "");
    // Eine Fassung: gleich speichern. Mehrere: je ein Knopf – Browser und die Home-Assistant-App verarbeiten
    // mehrere automatische Downloads hintereinander nicht zuverlässig (zweimal dieselbe Datei).
    if (out.length === 1) saveBlob(out[0][2], out[0][0]);
  }

  function saveBlob(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; host.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
  }

  function showCmyk(box, out, extra) {
    box.innerHTML = out.map(cmykReport).join("") + extra;
    box.querySelectorAll("[data-dl]").forEach((b) => { const [name, , blob] = out[+b.dataset.dl]; b.onclick = () => saveBlob(blob, name); });
  }

  function cmykReport([name, rep], i, all) {
    const warn = [...(rep.warnings || [])];
    if (rep.rgb_left) warn.push(`${rep.rgb_left} Stelle(n) konnten nicht umgewandelt werden und sind noch RGB.`);
    const sz = rep.size_mm ? `${rep.size_mm[0]} × ${rep.size_mm[1]} mm` : "";
    const facts = [rep.pages ? `${rep.pages} Seite(n)` : "", sz, `${rep.colors || 0} Farbangaben`, `${rep.images || 0} Bild(er)`, rep.shadings ? `${rep.shadings} Verläufe` : ""].filter(Boolean).join(" · ");
    const many = all.length > 1;
    return `<div class="pinfo ${warn.length ? "warn" : ""}">${many ? `<button class="btn sm primary" data-dl="${i}" style="float:right;margin-left:10px"><svg class="i s"><use href="#i-download"/></svg>Herunterladen</button>` : ""}<b>${many ? "Fertig" : "Gespeichert"}: „${esc(name)}“</b>${esc(facts)} – alles in CMYK${rep.profile ? `, Profil ${esc(rep.profile)}` : ""}.${warn.length ? `<ul style="margin:6px 0 0;padding-left:18px">${warn.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}</div>`;
  }

  /* ---------- Export / Import (Standardeinstellungen, optional Dokumente) ---------- */
  function download(name, obj) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: "application/json" }));
    a.download = name; host.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  const XKEYS = ["templates", "fmtTpl", "fmtSty", "formats", "fmtHidden", "newDoc", "alg"];
  function exportDlg() {
    const docs = Object.values(DOCS);
    dlg("Druckkarten exportieren", `<p class="hint" style="margin-top:0">Die Datei (JSON) lässt sich auf einem anderen System im Druckkarten-Editor wieder importieren. Bilder und Schriften sind nicht enthalten – die kommen aus der Signage (Medien-/Layout-Export).</p>
      <label class="chk"><input type="checkbox" checked disabled>Einstellungen (Papierformate, Textstile und Block-Vorlagen, Standards, Allergene)</label>
      <h4>Dokumente</h4>${docs.map((d) => `<label class="chk"><input type="checkbox" data-xd="${d.id}"${d.id === S.doc ? " checked" : ""}>${esc(d.name)} <span class="hint">· ${d.w}×${d.h} mm</span></label>`).join("")}`, [
      ["Abbrechen"],
      ["Exportieren", "primary", (back) => {
        const ids = [...back.querySelectorAll("[data-xd]:checked")].map((c) => c.dataset.xd);
        flush();
        const stamp = new Date().toISOString().slice(0, 10);
        download(`druckkarten-${ids.length ? "dokumente" : "einstellungen"}-${stamp}.json`, { format: "restaurant-signage-print", v: 1, settings: Object.fromEntries(XKEYS.filter((k) => SET[k] !== undefined).map((k) => [k, SET[k]])), docs: ids.map((id) => DOCS[id]) });
      }],
    ]);
  }
  function importFile() {
    const fi = document.createElement("input");
    fi.type = "file"; fi.accept = ".json,application/json";
    fi.onchange = async () => {
      const f = fi.files[0]; if (!f) return;
      let data;
      try { data = JSON.parse(await f.text()); } catch (e) { dlg("Import", `<p>Datei ist kein gültiges JSON: ${esc(e.message)}</p>`, [["OK", "primary"]]); return; }
      if (!data || data.format !== "restaurant-signage-print") { dlg("Import", `<p>Das ist keine Druckkarten-Exportdatei.</p>`, [["OK", "primary"]]); return; }
      const docs = (data.docs || []).filter((d) => d && d.id && Array.isArray(d.blocks));
      dlg("Druckkarten importieren", `<label class="chk"><input type="checkbox" data-is checked>Einstellungen (Papierformate, Textstile und Block-Vorlagen, Standards, Allergene) übernehmen</label>
        ${docs.length ? `<h4>Dokumente</h4>${docs.map((d) => `<label class="chk"><input type="checkbox" data-id="${esc(d.id)}" checked>${esc(d.name)}${DOCS[d.id] ? ` <span class="badge warn">ersetzt vorhandenes</span>` : ` <span class="badge info">neu</span>`}</label>`).join("")}` : `<p class="hint">Keine Dokumente in der Datei.</p>`}`, [
        ["Abbrechen"],
        ["Importieren", "primary", (back) => {
          if (back.querySelector("[data-is]").checked && data.settings) { for (const k of XKEYS) if (data.settings[k] !== undefined || k === "templates" || k === "fmtTpl") SET[k] = clone(data.settings[k] || {}); applyFormats(); saveSettings(); }
          const take = [...back.querySelectorAll("[data-id]:checked")].map((c) => c.dataset.id);
          const got = docs.filter((d) => take.includes(d.id));
          for (const d of got) { DOCS[d.id] = clone(d); fillStyles(DOCS[d.id]); migrateTags(DOCS[d.id]); delete HIST[d.id]; pending.add(d.id); }
          if (got.length) S.doc = got[0].id;
          S.sel = S.el = null;
          render(false); flush();
          importReport(got);
        }],
      ]);
    };
    fi.click();
  }
  // nach dem Import: fehlende Produkte/Kategorien melden (gleiche Badges wie in der Gliederung)
  function importReport(docs) {
    const rows = docs.flatMap((d) => docProblems(d).map(([b, x]) => `<li><b>${esc(d.name)}</b> – ${esc(blockLabel(b))}: ${esc(x.gone.join(", "))}</li>`));
    const warn = docs.flatMap((d) => d.blocks.map((b) => blockHealth(b)).filter((x) => x && x.state === "warn")).length;
    if (!rows.length) { flash(`Import fertig${docs.length ? ` – ${docs.length} Dokument(e)` : ""}, alle Produkte vorhanden`); return; }
    dlg("Import: Produkte fehlen", `<p style="margin-top:0">In diesem System fehlen Produkte oder Kategorien, die in den importierten Dokumenten verwendet werden. Die Blöcke sind in der Gliederung rot markiert.</p><ul>${rows.join("")}</ul>${warn ? `<p class="hint">Zusätzlich ${warn} Block/Blöcke mit abgewählten oder inaktiven Produkten (orange).</p>` : ""}`, [["OK", "primary"]]);
  }

  // Format-Filter der Medienauswahl: Vorauswahl Vektor (SVG bleibt im PDF Vektor, Hausfarben werden exakt CMYK)
  const PICK_FMT = [["vector", "Vektor (SVG)"], ["pixel", "Pixel"], ["", "Alle"]];
  const isVec = (m) => /\.svg$/i.test(m.optimized || m.original || "");
  function pickMedia(cb) {
    const order = { logo: 0, poster: 1, image: 2, background: 3 };
    const all = DATA.media.filter((m) => m.optimized || m.original).sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || String(a.name).localeCompare(String(b.name)));
    const back = document.createElement("div");
    back.className = "modal-back";
    const kinds = { logo: "Logos & Grafiken", poster: "Plakate", image: "Produktfotos", background: "Hintergründe" };
    let fmt = all.some(isVec) ? "vector" : "";
    back.innerHTML = `<div class="modal"><div class="mh"><b>Bild aus der Medienbibliothek</b>
      <span class="seg" data-fmt>${PICK_FMT.map(([k, l]) => `<button data-f="${k}">${l}</button>`).join("")}</span>
      <button class="btn sm" data-up><svg class="i s"><use href="#i-upload"/></svg>Hochladen …</button><button class="btn sm" data-close><svg class="i s"><use href="#i-x"/></svg></button></div><div class="mb"></div></div>`;
    const close = () => back.remove();
    const fill = () => {
      back.querySelectorAll("[data-f]").forEach((bt) => bt.classList.toggle("on", bt.dataset.f === fmt));
      const list = all.filter((m) => !fmt || (fmt === "vector") === isVec(m));
      let html = "";
      for (const k of Object.keys(kinds)) {
        const ms = list.filter((m) => m.kind === k);
        if (!ms.length) continue;
        html += `<h4 style="margin:6px 0 8px;color:var(--ui-accent);font-size:12.5px;text-transform:uppercase">${kinds[k]}</h4><div class="mgrid">${ms.map((m) =>
          `<button data-mid="${m.id}" title="${esc(m.name)}"><img loading="lazy" src="${thumbUrl(m)}" alt=""><span>${esc(m.name)}</span></button>`).join("")}</div>`;
      }
      if (!all.length) html += `<p class="hint">Die Medienbibliothek ist leer. Logo mit „Hochladen …“ hinzufügen.</p>`;
      else if (!list.length) html += `<p class="hint">Keine Bilder in diesem Format. Oben auf „Alle“ stellen.</p>`;
      const mb = back.querySelector(".mb");
      mb.innerHTML = html;
      mb.querySelectorAll("[data-mid]").forEach((bt) => { bt.onclick = () => { close(); cb(bt.dataset.mid); }; });
    };
    back.querySelectorAll("[data-f]").forEach((bt) => { bt.onclick = () => { fmt = bt.dataset.f; fill(); }; });
    fill();
    back.addEventListener("click", (ev) => { if (ev.target === back) close(); });
    back.querySelector("[data-close]").onclick = close;
    back.querySelector("[data-up]").onclick = () => {
      const fi = document.getElementById("fileIn");
      fi.onchange = async () => {
        const f = fi.files[0];
        fi.value = "";
        if (!f) return;
        const fd = new FormData();
        fd.append("file", f);
        fd.append("kind", "logo");
        try {
          const r = await getHass().fetchWithAuth(API + "/upload", { method: "POST", body: fd });
          if (!r.ok) throw new Error(r.status + " " + r.statusText);
          const m = await r.json();
          DATA.media.push(m); index();
          close(); cb(m.id);
        } catch (err) { alert("Hochladen fehlgeschlagen: " + err.message); }
      };
      fi.click();
    };
    host.appendChild(back);
  }

  /* ---------- Block hinzufügen ---------- */
  function addMenu(anchor) {
    document.querySelectorAll(".menu").forEach((m) => m.remove());
    const r = anchor.getBoundingClientRect();
    const m = document.createElement("div");
    m.className = "menu";
    m.style.left = Math.max(8, r.left) + "px";
    m.style.top = r.bottom + 6 + "px";
    const firstCat = (DATA.categories.slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))[0] || {}).id || "";
    const opts = [
      ["dishes", () => ({ t: "dishes", cat: firstCat })],
      ["list", () => ({ t: "list", cat: firstCat })],
      ["wine", () => ({ t: "wine", cat: firstCat })],
      ["hl", () => ({ t: "hl", ids: [] })],
      ["lay", () => ({ t: "lay", lay: (printLays()[0] || {}).id || "", ids: [], cols: 1 })],
      ["rec", () => ({ t: "rec", item: "", text: { de: "Dazu empfehlen wir …", en: "" } })],
      ["note", () => ({ t: "note", text: { de: "Hinweis", en: "" } })],
      ["tent", () => ({ t: "tent" })],
      ["head", () => ({ t: "head", text: { de: "Zwischenüberschrift", en: "" } })],
      ["free", () => ({ t: "free", name: "Freie Fläche", els: [txt(10, 20, 60, "Text", "", { align: "left" })] })],
    ];
    if (!doc().blocks.some((b) => b.t === "header")) opts.push(["header", () => ({ t: "header", h: 30, bg: "#005737", els: [txt(10, 8, 120, "Titel", "", { fs: 24, color: "white", align: "left", font: B })] })]);
    m.innerHTML = opts.map(([t], i) => `<button data-i="${i}"><svg class="i s"><use href="#${TYPES[t].i}"/></svg>${TYPES[t].n}</button>`).join("")
      + `<div class="msep"></div><button data-br="page"><svg class="i s"><use href="#i-break"/></svg>Seitenumbruch</button>`
      + (doc().cols > 1 ? `<button data-br="col"><svg class="i s"><use href="#i-colbreak"/></svg>Spaltenumbruch</button>` : "");
    m.querySelectorAll("[data-br]").forEach((bt) => { bt.onclick = () => { m.remove(); addB(bt.dataset.br === "col" ? CB() : PB()); }; });
    m.querySelectorAll("[data-i]").forEach((bt) => { bt.onclick = () => { m.remove(); const nb = opts[+bt.dataset.i][1](); if (nb.t === "header") { nb.id = newId("b"); nb.els.forEach((e) => { e.id = newId("e"); }); doc().blocks.unshift(nb); S.sel = nb.id; S.el = null; render(); } else addB(nb); }; });
    host.appendChild(m);
    setTimeout(() => document.addEventListener("pointerdown", function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("pointerdown", off); } }), 0);
  }
  // Kontextmenü (Rechtsklick) in Gliederung und Vorschau
  function ctxMenu(x, y, onItem) {
    document.querySelectorAll(".menu").forEach((m) => m.remove());
    const d = doc(), [b, e] = findEl(S.sel, S.el);
    const act = (a) => () => { const n = document.querySelector(`#insp [data-act="${a}"]`); if (n) n.click(); };
    const items = [];
    const sep = () => items.push(null);
    const add = (label, icon, fn, on = true) => items.push([label, icon, fn, on]);
    const fakeAnchor = { getBoundingClientRect: () => ({ left: x, bottom: y }) };
    if (onItem && e) {
      add("Duplizieren", "i-copy", () => document.getElementById("tbDup").click());
      add("Horizontal zentrieren", "i-ac", act("centerX"));
      add("Vertikal zentrieren", "i-ac", act("centerY"));
      sep(); add("Entfernen", "i-trash", () => document.getElementById("tbDel").click());
    } else if (onItem && b) {
      const i = d.blocks.indexOf(b);
      add("Block danach einfügen …", "i-plus", () => addMenu(fakeAnchor));
      add("Seitenumbruch danach", "i-break", () => addB(PB()));
      add("Spaltenumbruch danach", "i-colbreak", () => addB(CB()));
      sep();
      add("Nach oben", "i-up", () => moveBlock(-1), i > 0 && b.t !== "header" && d.blocks[i - 1].t !== "header");
      add("Nach unten", "i-down", () => moveBlock(1), i < d.blocks.length - 1 && b.t !== "header");
      if (b.t !== "header" && b.t !== "break") add("Duplizieren", "i-copy", () => dupBlock(b));
      if (TPL_TYPES.includes(b.t)) {
        sep();
        add("Auf Standard zurücksetzen", "i-reset", act("resetTpl"));
        add("Als Vorlage speichern", "i-tpl", act("saveTpl"));
        if (b.box && Object.keys(b.box).length) add("Abstände auf Standard", "i-guides", act("resetBox"));
      }
      sep(); add("Entfernen", "i-trash", () => document.getElementById("tbDel").click());
    } else {
      add("Block einfügen …", "i-plus", () => addMenu(fakeAnchor));
      add("Seitenumbruch", "i-break", () => addB(PB()));
      add("Spaltenumbruch", "i-colbreak", () => addB(CB()));
      sep();
      add(S.guides ? "Abstände ausblenden" : "Abstände anzeigen", "i-guides", () => document.getElementById("tbGuides").click());
      add("Vorlagen …", "i-tpl", () => tplEditor());
    }
    while (items.length && items[items.length - 1] === null) items.pop();
    const m = document.createElement("div");
    m.className = "menu ctx";
    m.innerHTML = items.map((it, n) => it === null ? `<div class="msep"></div>` : `<button data-i="${n}"${it[3] ? "" : " disabled"}><svg class="i s"><use href="#${it[1]}"/></svg>${it[0]}</button>`).join("");
    m.querySelectorAll("button").forEach((bt) => { bt.onclick = () => { m.remove(); items[+bt.dataset.i][2](); }; });
    host.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, window.innerWidth - r.width - 8) + "px";
    m.style.top = Math.min(y, window.innerHeight - r.height - 8) + "px";
    const off = (ev) => { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("pointerdown", off, true); document.removeEventListener("keydown", esc2, true); } };
    const esc2 = (ev) => { if (ev.key === "Escape") { m.remove(); document.removeEventListener("pointerdown", off, true); document.removeEventListener("keydown", esc2, true); } };
    setTimeout(() => { document.addEventListener("pointerdown", off, true); document.addEventListener("keydown", esc2, true); }, 0);
  }
  const addB = (b) => { if (TPL_TYPES.includes(b.t)) { applyTpl(b); const tt = tplOf(b.t).text; if (tt && (tt.de || tt.en) && b.text) b.text = clone(tt); } b.id = newId("b"); (b.els || []).forEach((e) => { e.id = newId("e"); }); doc().blocks.splice(insertAt(), 0, b); S.sel = b.id; S.el = null; S.tab = "sel"; render(); };

  function dupBlock(b) {
    const d = doc(), nb = clone(b); nb.id = newId("b"); (nb.els || []).forEach((e) => { e.id = newId("e"); });
    d.blocks.splice(d.blocks.indexOf(b) + 1, 0, nb); S.sel = nb.id; S.el = null; render();
  }
  function moveBlock(dir) {
    const a = doc().blocks, i = a.findIndex((x) => x.id === S.sel), j = i + dir;
    if (i < 0 || j < 0 || j >= a.length || a[i].t === "header" || a[j].t === "header") return;
    [a[i], a[j]] = [a[j], a[i]]; render();
  }
  let painter = null;
  function syncFmt() {
    const n = document.getElementById("tbFmt");
    if (n) n.classList.toggle("on", !!painter);
    if (desk) desk.classList.toggle("painting", !!painter);
    const ol = document.getElementById("outline"); if (ol) ol.classList.toggle("painting", !!painter);
  }
  function applyFmt(bid, eid) {
    const [b, e] = findEl(bid, eid);
    if (!b) return false;
    if (painter.kind === "el") {
      if (!e || e.k === "img") return false;
      for (const k of EL_FMT) { if (painter.data[k] === undefined) delete e[k]; else e[k] = clone(painter.data[k]); }
    } else {
      if (eid || ["break", "header"].includes(b.t)) return false;
      for (const k of b.t === painter.t ? TPL_OVR : BLK_ANY) { if (painter.data[k] === undefined) delete b[k]; else b[k] = clone(painter.data[k]); }
    }
    if (!painter.sticky) painter = null;
    S.sel = bid; S.el = eid || null;
    render(); syncFmt(); flash("Format übertragen");
    return true;
  }
  function startFmt(sticky) {
    painter = pickFmt();
    if (painter) painter.sticky = sticky;
    else flash("Zuerst einen Block oder Text auswählen, dessen Format übertragen werden soll");
    syncFmt();
  }
  function syncTools() {
    const a = doc() ? doc().blocks : [], i = a.findIndex((x) => x.id === S.sel), b = a[i];
    const set = (id, on) => { const n = document.getElementById(id); if (n) n.disabled = !on; };
    set("tbFmt", !!painter || (b && !["break", "header"].includes(b.t) && !(S.el && (findEl(S.sel, S.el)[1] || {}).k === "img")) || (b && b.t === "header" && S.el && (findEl(S.sel, S.el)[1] || {}).k !== "img"));
    set("tbUp", b && !S.el && i > 0 && b.t !== "header" && a[i - 1].t !== "header");
    set("tbDown", b && !S.el && i < a.length - 1 && b.t !== "header");
    set("tbDup", b && b.t !== "header" && b.t !== "break" || (b && S.el));
    set("tbDel", !!b);
  }

  function select(id, elId, scroll) {
    S.sel = id; S.el = elId; S.tab = "sel"; renderOutline(); inspector(); syncTools();
    document.querySelectorAll("#pages .blk, #pages .free").forEach((n) => n.classList.toggle("sel", n.dataset.id === id && !elId));
    document.querySelectorAll("#pages .el").forEach((n) => n.classList.toggle("sel", n.dataset.el === elId));
    if (scroll) { const n = document.querySelector(elId ? `#pages [data-el="${elId}"]` : `#pages [data-id="${id}"]`); if (n) n.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }); }
    else { const r = document.querySelector(`#outline [data-id="${id}"]${elId ? `[data-el="${elId}"]` : ":not([data-el])"}`); if (r) r.scrollIntoView({ block: "nearest" }); }
  }

  /* ---------- Kopfleiste ---------- */
  function syncTop() {
    document.querySelectorAll("#langSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === S.lang));
    document.querySelectorAll("#modeSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === S.mode));
    const db = document.getElementById("dateBtn");
    db.querySelector("span").textContent = `Preise: ${S.date === today() ? "Heute" : fmtDate(S.date)}`;
    db.classList.toggle("on", S.date !== today());
    syncZoom();
    desk.classList.toggle("dark", S.mode === "dark");
    deskNote();
    const d = doc();
    if (RO) {
      // nach Ordnern gruppiert (oberste Ebene zuerst)
      const grp = new Map();
      for (const x of Object.values(DOCS).sort((a, b) => (!!a.folder - !!b.folder) || ciCmp(normF(a.folder), normF(b.folder)) || ciCmp(a.name, b.name))) {
        const f = fLabel(x.folder || ""); if (!grp.has(f)) grp.set(f, []); grp.get(f).push(x);
      }
      const opt = (x) => `<option value="${esc(x.id)}"${x.id === d.id ? " selected" : ""}>${esc(x.name)}</option>`;
      document.getElementById("docTitle").innerHTML = `<select id="roDoc" aria-label="Dokument">${[...grp].map(([f, xs]) => f ? `<optgroup label="${esc(f)}">${xs.map(opt).join("")}</optgroup>` : xs.map(opt).join("")).join("")}</select>`;
      document.documentElement.dataset.theme = S.mode === "dark" ? "dark" : "light";
    } else document.getElementById("docTitle").innerHTML = `<span title="${esc(d.name)}">${esc(d.name)}</span><small>${esc(docInfo(d))}</small>`;
    document.getElementById("directBtn").style.display = d.direct && d.direct.on ? "" : "none";
  }
  // Preise gültig am: Heute, die nächsten geplanten Preisänderungen und ein Kalender
  function datePop(anchor) {
    document.querySelectorAll(".menu").forEach((m) => m.remove());
    const r = anchor.getBoundingClientRect(), m = document.createElement("div");
    m.className = "menu dpop";
    const t = today(), fut = futureDates(6);
    const row = (d, l, sub) => `<button data-d="${d}" class="${d === S.date ? "on" : ""}"><svg class="i s"><use href="#${d === t ? "i-sun" : "i-sync"}"/></svg>${l}${sub ? `<span class="hint" style="margin-left:auto">${sub}</span>` : ""}</button>`;
    m.innerHTML = row(t, "Heute", "aktuelle Preise")
      + (fut.length ? `<div class="dh">Geplante Preisänderungen</div>` + fut.map((d) => row(d, fmtDate(d), "ab diesem Tag")).join("") : "")
      + `<div class="msep"></div><div class="dh">Anderes Datum</div><div class="dcal"><input type="date" value="${S.date}"></div>`;
    const pick = (d) => { m.remove(); S.date = d || t; S.keepDate = S.date !== t; render(false); };
    m.querySelectorAll("[data-d]").forEach((b) => { b.onclick = () => pick(b.dataset.d); });
    m.querySelector("input").onchange = (e) => pick(e.target.value);
    host.appendChild(m);
    m.style.top = r.bottom + 6 + "px";
    m.style.left = Math.max(8, Math.min(r.right - m.offsetWidth, window.innerWidth - m.offsetWidth - 8)) + "px";
    setTimeout(() => document.addEventListener("pointerdown", function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("pointerdown", off); } }), 0);
  }

  /* ---------- Startseite: Dokumentliste ---------- */
  function showView(v) {
    if (v === "edit" && !DOCS[S.doc]) v = "home";
    S.view = v; S.sel = S.el = null; painter = null;
    document.getElementById("home").hidden = v !== "home";
    document.getElementById("pset").hidden = v !== "settings";
    document.getElementById("app").hidden = v !== "edit";
    document.querySelectorAll(".menu").forEach((m) => m.remove());
    if (v === "edit") { render(false); requestAnimationFrame(() => { desk.scrollTop = 0; }); } else if (v === "settings") { flush(); PS.render(); } else { flush(); renderHome(); }
  }
  const openDoc = (id) => { S.doc = id; S.tab = "sel"; saveUi(); showView("edit"); };
  /* ---------- Ordner der Dokumente (wie Layouts/Präsentationen) ----------
     d.folder = "Speisekarten/Sommer"; leere Ordner bleiben in den Editor-Einstellungen (SET.folders) erhalten. */
  function allFolders() {
    const set = new Set();
    const add = (p) => { const parts = normF(p).split("/").filter(Boolean); for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join("/")); };
    for (const d of Object.values(DOCS)) add(d.folder);
    for (const p of SET.folders || []) add(p);
    return [...set].sort((a, b) => { const x = a.split("/"), y = b.split("/"); for (let i = 0; i < Math.min(x.length, y.length); i++) { const c = ciCmp(x[i], y[i]); if (c) return c; } return x.length - y.length; });
  }
  const subF = (parent) => allFolders().filter((p) => fParent(p) === parent);
  function saveFolderList(list) { SET.folders = [...new Set(list.map(normF).filter(Boolean))].sort(ciCmp); saveSettings(); }
  function openFolder(p) { S.hf = normF(p); S.hq = ""; saveUi(); renderHome(); }
  function moveDoc(id, f) {
    const d = DOCS[id]; if (!d) return;
    f = normF(f);
    if (normF(d.folder) === f) return;
    const old = normF(d.folder);
    if (old && !(SET.folders || []).includes(old)) saveFolderList([...(SET.folders || []), old]); // verlassener Ordner bleibt
    setDocFolder(d, f); flush();
    flash(`„${d.name}“ → ${f ? fLabel(f) : "oberste Ebene"}`);
    renderHome();
  }
  function askName(title, label, value, hint, ok) {
    const bk = dlg(esc(title), `<label class="f"><span>${esc(label)}</span><input type="text" value="${esc(value || "")}"></label>${hint ? `<p class="hint">${esc(hint)}</p>` : ""}`,
      [["Abbrechen"], ["OK", "primary", (back) => ok(back.querySelector("input").value)]]);
    const inp = bk.querySelector("input"); inp.focus(); inp.select();
    inp.onkeydown = (ev) => { if (ev.key === "Enter") bk.querySelector(".mf .primary").click(); };
  }
  function newFolderDlg(parent) {
    askName(parent ? `Neuer Ordner in „${fLabel(parent)}“` : "Neuer Ordner", "Name", "", "Mit / lassen sich mehrere Ebenen auf einmal anlegen, z. B. „Aktionen/Sommer“.", (v) => {
      const n = normF(v); if (!n) return false;
      const path = parent ? `${parent}/${n}` : n;
      saveFolderList([...allFolders(), path]); openFolder(path);
    });
  }
  function renameFolder(path) {
    askName("Ordner umbenennen", "Name", fName(path), "", (v) => {
      const n = normF(v); if (!n || n === fName(path)) return;
      const par = fParent(path), to = par ? `${par}/${n}` : n;
      const map = (p) => (p === path ? to : p.startsWith(path + "/") ? to + p.slice(path.length) : p);
      for (const d of docsIn(path, true)) setDocFolder(d, map(normF(d.folder)));
      saveFolderList(allFolders().map(map)); flush();
      if (S.hf === path || (S.hf || "").startsWith(path + "/")) S.hf = map(S.hf);
      saveUi(); renderHome();
    });
  }
  function deleteFolder(path) {
    const n = docsIn(path, true).length, par = fParent(path);
    if (!confirm(`Ordner „${fName(path)}“ löschen?` + (n ? ` ${n === 1 ? "Das Dokument" : `Die ${n} Dokumente`} darin (samt Unterordnern) ${n === 1 ? "kommt" : "kommen"} nach „${par ? fLabel(par) : "oberste Ebene"}“ – es wird kein Dokument gelöscht.` : ""))) return;
    const map = (p) => (p === path ? par : p.startsWith(path + "/") ? (par ? par + "/" : "") + p.slice(path.length + 1) : p);
    for (const d of docsIn(path, true)) setDocFolder(d, map(normF(d.folder)));
    saveFolderList(allFolders().filter((p) => p !== path).map(map)); flush();
    if (S.hf === path || (S.hf || "").startsWith(path + "/")) S.hf = par;
    saveUi(); renderHome();
  }
  function moveDlg(d) {
    const cur = normF(d.folder);
    const bk = dlg(`„${esc(d.name)}“ verschieben`, `<label class="f"><span>Ordner</span><select data-f><option value="">– oberste Ebene –</option>${allFolders().map((p) => `<option value="${esc(p)}"${p === cur ? " selected" : ""}>${"   ".repeat(p.split("/").length - 1)}${esc(fName(p))}</option>`).join("")}</select></label>
      <label class="f"><span>Neuer Ordner darin (optional)</span><input type="text" data-n placeholder="z. B. Sommer"></label><p class="hint">Tipp: Dokumente lassen sich auch direkt auf einen Ordner ziehen.</p>`,
      [["Abbrechen"], ["Verschieben", "primary", (back) => {
        const base = back.querySelector("[data-f]").value, extra = normF(back.querySelector("[data-n]").value);
        const to = extra ? (base ? `${base}/${extra}` : extra) : base;
        if (extra) saveFolderList([...allFolders(), to]);
        moveDoc(d.id, to);
      }]]);
    bk.querySelector("[data-f]").focus();
  }
  function folderMenu(ev, path) {
    ev.preventDefault();
    document.querySelectorAll(".menu").forEach((m) => m.remove());
    const m = document.createElement("div");
    m.className = "menu ctx";
    const items = [["i-fplus", "Neuer Ordner …", () => newFolderDlg(path)]];
    if (path) items.push(["i-text", "Umbenennen …", () => renameFolder(path)], ["i-trash", "Ordner löschen …", () => deleteFolder(path)]);
    m.innerHTML = items.map(([i, l], k) => `<button data-k="${k}"><svg class="i s"><use href="#${i}"/></svg>${l}</button>`).join("");
    m.querySelectorAll("button").forEach((b) => { b.onclick = () => { m.remove(); items[+b.dataset.k][2](); }; });
    host.appendChild(m);
    m.style.left = Math.min(ev.clientX, window.innerWidth - m.offsetWidth - 8) + "px";
    m.style.top = Math.min(ev.clientY, window.innerHeight - m.offsetHeight - 8) + "px";
    setTimeout(() => document.addEventListener("pointerdown", function off(e2) { if (!m.contains(e2.target)) { m.remove(); document.removeEventListener("pointerdown", off); } }), 0);
  }
  // Ablageziel für gezogene Dokumente
  function dropTarget(el, path) {
    el.addEventListener("dragover", (e) => { if (![...e.dataTransfer.types].includes("text/x-pdoc")) return; e.preventDefault(); el.classList.add("over"); });
    el.addEventListener("dragleave", () => el.classList.remove("over"));
    el.addEventListener("drop", (e) => {
      el.classList.remove("over");
      const id = e.dataTransfer.getData("text/x-pdoc"), to = typeof path === "function" ? path() : path;
      if (!id || to === null) return;
      e.preventDefault(); e.stopPropagation(); moveDoc(id, to);
    });
  }
  function renderNav() {
    const nav = document.getElementById("hnav"), cur = DOCS && S.hq ? null : normF(S.hf);
    let h = `<div class="nh">Ordner</div><div class="hf${cur === "" ? " on" : ""}" data-f=""><svg class="i s fo" style="color:var(--ui-muted)"><use href="#i-grid"/></svg><span class="fn">Alle Dokumente</span><span class="cnt">${Object.keys(DOCS).length}</span></div>`;
    const tree = (parent, depth) => {
      for (const p of subF(parent)) {
        const kids = subF(p).length > 0, open = !!fopen[p] || (cur || "").startsWith(p + "/");
        h += `<div class="hf${cur === p ? " on" : ""}" data-f="${esc(p)}" style="padding-left:${8 + depth * 14}px" title="Dokumente hierher ziehen = verschieben · Rechtsklick = Menü">
          <span class="chv${open ? " open" : ""}${kids ? "" : " none"}" data-chv="${esc(p)}"><svg class="i"><use href="#i-chev"/></svg></span>
          <svg class="i fo"><use href="#i-folder"/></svg><span class="fn">${esc(fName(p))}</span><span class="cnt">${docsIn(p, true).length}</span></div>`;
        if (open && kids) tree(p, depth + 1);
      }
    };
    tree("", 0);
    nav.innerHTML = h;
    nav.querySelectorAll(".hf").forEach((el) => {
      const p = el.dataset.f;
      el.onclick = () => openFolder(p);
      el.oncontextmenu = (ev) => folderMenu(ev, p);
      dropTarget(el, p);
    });
    nav.querySelectorAll("[data-chv]").forEach((c) => { c.onclick = (ev) => {
      ev.stopPropagation(); const p = c.dataset.chv;
      if (fopen[p] || (S.hf || "").startsWith(p + "/")) { delete fopen[p]; if ((S.hf || "").startsWith(p + "/")) S.hf = p; } else fopen[p] = 1;
      try { localStorage.setItem(FOPEN_KEY, JSON.stringify(fopen)); } catch (e) { /* egal */ }
      renderNav(); renderGrid();
    }; });
    nav.oncontextmenu = (ev) => { if (!ev.target.closest(".hf")) folderMenu(ev, ""); };
  }
  function renderHead() {
    const el = document.getElementById("hhead"), cur = normF(S.hf);
    if (cur && !allFolders().includes(cur)) S.hf = "";
    const parts = normF(S.hf) ? normF(S.hf).split("/") : [];
    el.innerHTML = `${parts.length ? `<div class="crumbs"><a data-c="">Alle Dokumente</a>${parts.map((n, i) => `<span>›</span><a data-c="${esc(parts.slice(0, i + 1).join("/"))}">${esc(n)}</a>`).join("")}</div>` : ""}
      <h2><svg class="i"><use href="#${parts.length ? "i-folder" : "i-grid"}"/></svg>${esc(parts.length ? parts[parts.length - 1] : "Alle Dokumente")}</h2>
      <input type="search" id="hq" placeholder="Suchen (Name, Ordner) …" value="${esc(S.hq || "")}">
      <div class="seg" id="hView" title="Ansicht"><button data-v="list"${hview === "list" ? ' class="on"' : ""}><svg class="i s"><use href="#i-list"/></svg>Liste</button><button data-v="grid"${hview === "grid" ? ' class="on"' : ""}><svg class="i s"><use href="#i-grid"/></svg>Kacheln</button></div>
      <button class="btn" id="hNewF"><svg class="i s"><use href="#i-fplus"/></svg>Neuer Ordner</button>
      ${parts.length ? `<button class="tb" id="hRenF" title="Ordner umbenennen"><svg class="i s"><use href="#i-text"/></svg></button><button class="tb" id="hDelF" title="Ordner löschen"><svg class="i s"><use href="#i-trash"/></svg></button>` : ""}`;
    el.querySelectorAll("[data-c]").forEach((a) => { a.onclick = () => openFolder(a.dataset.c); dropTarget(a, a.dataset.c); });
    el.querySelector("#hq").oninput = (e) => { S.hq = e.target.value; renderNav(); renderGrid(); };
    el.querySelectorAll("#hView button").forEach((b) => { b.onclick = () => { hview = b.dataset.v; try { localStorage.setItem(HVIEW_KEY, hview); } catch (e) { /* egal */ } renderGrid(); }; });
    el.querySelector("#hNewF").onclick = () => newFolderDlg(normF(S.hf));
    const rf = el.querySelector("#hRenF"); if (rf) rf.onclick = () => renameFolder(normF(S.hf));
    const df = el.querySelector("#hDelF"); if (df) df.onclick = () => deleteFolder(normF(S.hf));
  }
  function renderHome() {
    if (!document.getElementById("hnav")) return;
    renderHead(); renderNav(); renderGrid();
  }
  const HVIEW_KEY = "signage-print-home-view";
  let hview = (() => { try { return localStorage.getItem(HVIEW_KEY) || "list"; } catch (e) { return "list"; } })();
  function renderGrid() {
    const el = document.getElementById("dgrid"), cur = normF(S.hf), q = (S.hq || "").trim().toLowerCase();
    const byName = (a, b) => ciCmp(a.name, b.name);
    const docs = q ? Object.values(DOCS).filter((d) => d.name.toLowerCase().includes(q) || normF(d.folder).toLowerCase().includes(q)).sort((a, b) => ciCmp(normF(a.folder), normF(b.folder)) || byName(a, b))
      : docsIn(cur, false).sort(byName);
    const folders = q ? [] : subF(cur);
    const vb = document.querySelectorAll("#hView button"); vb.forEach((b) => b.classList.toggle("on", b.dataset.v === hview));
    const fHtml = folders.map((p) => `<div class="fcard" data-fc="${esc(p)}" title="Öffnen · Dokumente hierher ziehen = verschieben · Rechtsklick = Menü"><svg class="i"><use href="#i-folder"/></svg><div><b>${esc(fName(p))}</b><span>${docsIn(p, true).length} Dokument${docsIn(p, true).length === 1 ? "" : "e"}${subF(p).length ? ` · ${subF(p).length} Ordner` : ""}</span></div></div>`).join("");
    const acts = `<button class="tb" data-mv title="In Ordner verschieben"><svg class="i s"><use href="#i-folder"/></svg></button>
        <button class="tb" data-ren title="Umbenennen"><svg class="i s"><use href="#i-text"/></svg></button>
        <button class="tb" data-dup title="Duplizieren"><svg class="i s"><use href="#i-copy"/></svg></button>
        <button class="tb" data-del title="Löschen"><svg class="i s"><use href="#i-trash"/></svg></button>`;
    const nBlk = (d) => d.blocks.filter((b) => b.t !== "break").length;
    const fpath = (d) => q && normF(d.folder) ? `<span class="fpath">${esc(fLabel(d.folder))}</span>` : "";
    const dHtml = hview === "grid" ? docs.map((d) => `<div class="dcard" data-d="${d.id}" draggable="true">
      <button class="th" data-open title="Bearbeiten">${thumb(d)}</button>
      <div class="inf" data-open><b title="${esc(d.name)}">${esc(d.name)}</b><span>${esc(docInfo(d))}<br>${nBlk(d)} Blöcke</span>${fpath(d)}</div>
      <div class="act"><button class="tb txt" data-open><svg class="i s"><use href="#i-edit"/></svg>Bearbeiten</button><div class="spacer"></div>${acts}</div></div>`).join("")
      : docs.map((d) => `<div class="drow" data-d="${d.id}" draggable="true">
      <button class="th" data-open title="Bearbeiten">${thumb(d, 56, 48)}</button>
      <div class="inf" data-open><b>${esc(d.name)}</b><span>${esc(docInfo(d))} · ${nBlk(d)} Blöcke</span>${fpath(d)}</div>
      <div class="act">${acts}</div></div>`).join("");
    const empty = `<div class="hempty">${q ? "Nichts gefunden." : Object.keys(DOCS).length ? "Dieser Ordner ist leer – Dokumente hierher ziehen oder „Neues Dokument“ anlegen." : "Noch kein Dokument – „Neues Dokument“ anlegen."}</div>`;
    el.innerHTML = (fHtml ? `<div class="dsec">Ordner</div><div class="frow">${fHtml}</div>` : "")
      + (docs.length ? `${fHtml ? '<div class="dsec">Dokumente</div>' : ""}<div class="${hview === "grid" ? "dtiles" : "dlist"}">${dHtml}</div>` : (fHtml ? "" : empty));
    el.querySelectorAll("[data-fc]").forEach((c) => { const p = c.dataset.fc; c.onclick = () => openFolder(p); c.oncontextmenu = (ev) => folderMenu(ev, p); dropTarget(c, p); });
    el.querySelectorAll("[data-d]").forEach((c) => {
      const id = c.dataset.d, d = DOCS[id];
      c.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/x-pdoc", id); e.dataTransfer.effectAllowed = "move"; c.style.opacity = .5; });
      c.addEventListener("dragend", () => { c.style.opacity = ""; });
      c.querySelectorAll("[data-open]").forEach((b) => { b.onclick = () => openDoc(id); });
      c.querySelector("[data-mv]").onclick = () => moveDlg(d);
      c.querySelector("[data-dup]").onclick = () => { const nd = clone(d); nd.id = newId("pd_"); nd.name += " (Kopie)"; DOCS[nd.id] = nd; pending.add(nd.id); flush(); renderHome(); };
      c.querySelector("[data-ren]").onclick = () => askName("Umbenennen", "Name", d.name, "", (v) => { v = v.trim(); if (!v) return false; d.name = v; pending.add(id); flush(); renderHome(); });
      c.querySelector("[data-del]").onclick = () => {
        if (!confirm(`Dokument „${d.name}“ löschen?`)) return;
        delete DOCS[id]; delete HIST[id]; pending.delete(id);
        ws({ type: "restaurant_signage/delete", collection: "print_docs", ids: [id] }).catch((err) => setStatus("error", err.message));
        if (S.doc === id) S.doc = Object.keys(DOCS)[0] || null;
        renderHome();
      };
    });
    // Raster bleibt bestehen und wird nur neu befüllt: Ablegen-Empfänger nur einmal anhängen, Ziel ist der offene Ordner
    if (!el.dataset.drop) { el.dataset.drop = "1"; dropTarget(el, () => (S.hq ? null : normF(S.hf))); }
  }
  function newDocDlg() {
    const bk = dlg("Neues Dokument", `<label class="f"><span>Name</span><input type="text" data-n value="Speisekarte"></label>
      <label class="f"><span>Format</span><select data-p>${fmtChoices((SET.newDoc || {}).preset || "a4p").map(([k, p]) => `<option value="${k}"${k === ((SET.newDoc || {}).preset || "a4p") ? " selected" : ""}>${esc(p.n)}</option>`).join("")}</select></label>
      <label class="chk"><input type="checkbox" data-fill${(SET.newDoc || {}).empty ? "" : " checked"}>Mit Inhalt füllen (Titelseite und alle Kategorien – bei Tischaufstellern Karten für die Fleisch-/Fisch-Tags)</label>
      <p class="hint">Textstile und Block-Vorlagen kommen aus dem gewählten Format. Alles lässt sich danach ändern. Standardwerte: Einstellungen → Neue Dokumente.</p>`, [["Abbrechen"], ["Anlegen", "primary", (back) => {
      const name = back.querySelector("[data-n]").value.trim() || "Neues Dokument", pk = back.querySelector("[data-p]").value;
      const d = back.querySelector("[data-fill]").checked ? defaultDoc(name, pk) : mkDoc(name, pk, []);
      if (d.blocks.length) { const prev = S.doc; S.doc = d.id; DOCS[d.id] = d; d.blocks.forEach((b) => { if (TPL_TYPES.includes(b.t)) applyTpl(b); }); S.doc = prev; }
      const nf = (SET.newDoc || {}).folder || "", f = nf === "/" ? "" : nf || normF(S.hf);
      if (f) d.folder = f;
      DOCS[d.id] = d; pending.add(d.id); flush(); openDoc(d.id);
    }]]);
    bk.querySelector("[data-n]").select();
  }

  /* ---------- Seitenleisten: einklappen und Breite ziehen (gemerkt) ---------- */
  try { Object.assign(LAY, JSON.parse(localStorage.getItem("signage-print-layout") || "{}")); } catch (e) { /* egal */ }
  function initSides() {
    host.querySelectorAll("[data-side]").forEach((b) => { b.onclick = () => { const k = b.dataset.side === "l" ? "cl" : "cr"; LAY[k] = !LAY[k]; applyLayout(); }; });
    host.querySelectorAll("[data-rsz]").forEach((h) => h.addEventListener("pointerdown", (ev) => {
      ev.preventDefault(); h.setPointerCapture(ev.pointerId); h.classList.add("drag");
      const left = h.dataset.rsz === "l", k = left ? "wl" : "wr", x0 = ev.clientX, w0 = LAY[k];
      const mv = (e2) => { LAY[k] = Math.max(200, Math.min(640, Math.round(w0 + (left ? 1 : -1) * (e2.clientX - x0)))); applyLayout(); };
      const up = () => { h.classList.remove("drag"); h.removeEventListener("pointermove", mv); h.removeEventListener("pointerup", up); };
      h.addEventListener("pointermove", mv); h.addEventListener("pointerup", up);
    }));
    applyLayout();
  }

  let flashTimer = null, flashMsg = "";
  function deskNote() {
    const el = document.getElementById("deskNote");
    if (flashMsg) { el.className = "flash"; el.innerHTML = `<svg class="i s"><use href="#i-sync"/></svg>${esc(flashMsg)}`; return; }
    el.className = "";
    if (S.guides) { el.innerHTML = `<span class="legend on"><svg class="i s"><use href="#i-guides"/></svg>Abstände:<i class="lm"></i>Außen<i class="lp"></i>Innen<i class="lg"></i>Zeilen<i class="lc"></i>Inhalt · Element zeigen für Details</span>`; return; }
    el.innerHTML = "";
  }
  function flash(msg) {
    flashMsg = msg; deskNote();
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { flashMsg = ""; deskNote(); }, 4000);
  }
  function render(persist = true) {
    if (S.view !== "edit" || !DOCS[S.doc]) { if (persist) save(); else saveUi(); renderHome(); return; }
    if (S.doc && DOCS[S.doc]) hist(); if (persist) save(); else saveUi(); syncTop(); renderPages(); renderOutline(); inspector(); undoBtns(); syncTools(); }

  /* ---------- Live-Aktualisierung ---------- */
  let liveOk = false, unsub = null, reloadTimer = null, dataVersion = null;
  async function loadData(colls) {
    const res = await ws({ type: "restaurant_signage/data", collections: colls, compact: false });
    for (const k of colls) if (k in res) DATA[k] = res[k];
    dataVersion = res.version;
    index();
    return res;
  }
  async function reloadProducts() {
    try {
      await loadData(["items", "categories", "media", "fonts", "settings", "layouts"]);
      await loadFonts(fontList());
      if (S.view === "settings") { const ae = document.activeElement; if (!(ae && ae.closest && ae.closest("#pset") && /INPUT|SELECT/.test(ae.tagName))) PS.render(); return; }
      if (S.view !== "edit") { renderHome(); return; }
      renderPages(); renderOutline(); syncTop();
      const ae = document.activeElement;
      if (!(ae && ae.closest && ae.closest("#insp") && /INPUT|TEXTAREA|SELECT/.test(ae.tagName))) inspector();
      const t = new Date();
      flash(`Produktdaten aktualisiert (${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")})`);
    } catch (e) { console.warn("Signage-Druck: Aktualisierung fehlgeschlagen", e); }
  }
  async function subscribe() {
    try {
      unsub = await getHass().connection.subscribeMessage((ev) => {
        if (ev && ev.version === dataVersion) return;
        clearTimeout(reloadTimer);
        reloadTimer = setTimeout(reloadProducts, 400);
      }, { type: "restaurant_signage/subscribe" });
      liveOk = true;
    } catch (e) {
      // ältere Integration ohne subscribe: alle 30 s nach einer neuen Datenversion sehen
      liveOk = false;
      const poll = setInterval(async () => {
        try { const r = await ws({ type: "restaurant_signage/data", collections: ["settings"] }); if (r.version !== dataVersion) reloadProducts(); } catch (err) { /* ignore */ }
      }, 30000);
      unsub = () => clearInterval(poll);
    }
    setStatus(saveState);
  }

  // Dokumente aus der Zeit vor den Tags: bisher wurde nur „alkoholfrei“ gekennzeichnet (in Preislisten, außer in
  // überwiegend alkoholfreien Kategorien bzw. mit „Nie“) – das wird einmalig in Freigabe + Ausblenden übersetzt
  function migrateTags(d) {
    if (d.tags !== undefined || d.kind === "settings") return false;
    const old = "alkoholfrei", has = (i) => tagList(i.tags).some((t) => tagKey(t) === old);
    d.tags = [old];
    for (const b of d.blocks || []) {
      if (b.t !== "list") { delete b.tag; continue; }
      const all = (b.ids ? b.ids.map((id) => byId[id]).filter(Boolean) : itemsOf(b.cat));
      if (b.tag === "never" || (b.tag !== "always" && all.length && all.filter(has).length / all.length >= 0.5)) b.tagx = [old];
      delete b.tag;
    }
    return true;
  }
  function migrateTplTags() {
    const tp = (SET.templates || {}).list;
    if (!tp || tp.tag === undefined) return;
    if (tp.tag === "never") tp.tagx = ["alkoholfrei"];
    delete tp.tag;
  }

  /* ---------- Start ---------- */
  (async () => {
    let res;
    try {
      res = await loadData(["items", "categories", "media", "fonts", "settings", "layouts", "print_docs"]);
    } catch (e) {
      host.innerHTML = `<div class="loading">Fehler beim Laden: ${esc(e.message)}</div>`;
      return;
    }
    host.innerHTML = SYMBOLS + MARKUP;
    desk = document.getElementById("desk");
    for (const d of res.print_docs || []) { srvKeys(d); dropNulls(d); if (d.id === SID || d.kind === "settings") Object.assign(SET, d); else DOCS[d.id] = d; }
    applyFormats();
    for (const d of Object.values(DOCS)) { fillStyles(d); if (migrateTags(d)) pending.add(d.id); }
    migrateTplTags();
    if (!Object.keys(DOCS).length) {
      const d = defaultDoc();
      DOCS[d.id] = d;
      pending.add(d.id);
    }
    if (!DOCS[S.doc]) S.doc = Object.keys(DOCS)[0];

    document.getElementById("langSeg").querySelectorAll("button").forEach((b) => { b.onclick = () => { S.lang = b.dataset.v; render(false); }; });
    document.getElementById("modeSeg").querySelectorAll("button").forEach((b) => { b.onclick = () => { S.mode = b.dataset.v; render(false); }; });
    document.querySelectorAll("#tabs button[data-v]").forEach((b) => { b.onclick = () => { S.tab = b.dataset.v; saveUi(); inspector(); }; });
    document.getElementById("dateBtn").onclick = (ev) => datePop(ev.currentTarget);
    document.getElementById("backBtn").onclick = () => leaveDoc();
    document.getElementById("hNew").onclick = () => newDocDlg();
    document.getElementById("hExport").onclick = () => exportDlg();
    document.getElementById("hImport").onclick = () => importFile();
    document.getElementById("hSettings").onclick = () => showView("settings");
    document.getElementById("psBack").onclick = () => showView("home");
    initSides();
    initTips();
    document.getElementById("directBtn").onclick = () => directPrint();
    document.getElementById("exportBtn").onclick = () => browserPrint();
    document.getElementById("cmykBtn").onclick = () => cmykDlg();
    document.getElementById("pubBtn").onclick = () => publishDlg();
    document.getElementById("versBtn").onclick = () => versionsDlg();
    document.getElementById("addBlock").onclick = (ev) => addMenu(ev.currentTarget);
    document.getElementById("zoom").oninput = (e) => setZoom(+e.target.value);
    document.getElementById("fit").onclick = () => { setZoom((desk.clientWidth - 160) / (doc().w * MM)); desk.scrollLeft = 0; };
    desk.addEventListener("wheel", (e) => {
      if (!(e.ctrlKey || e.metaKey)) return; // normales Rad: scrollen (mit Umschalt bzw. Trackpad auch seitlich)
      e.preventDefault();
      setZoom(S.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0018)), e.clientX, e.clientY);
    }, { passive: false });
    desk.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".page")) return;
      S.sel = S.el = null; renderOutline(); inspector();
      document.querySelectorAll("#pages .sel").forEach((n) => n.classList.remove("sel"));
    });
    if (!RO) document.addEventListener("keydown", onKey);
    const fb = document.getElementById("tbFmt");
    fb.onclick = () => { if (painter) { painter = null; syncFmt(); } else startFmt(false); };
    fb.ondblclick = () => startFmt(true);
    // Ziel anklicken (Vorschau oder Gliederung): vor allen anderen Klick-/Zieh-Handlern abfangen
    desk.addEventListener("pointerdown", (ev) => {
      if (!painter) return;
      const n = ev.target.closest("#pages .el, #pages .blk[data-id]");
      ev.preventDefault(); ev.stopPropagation();
      if (!n || !applyFmt(n.dataset.b || n.dataset.id, n.dataset.el)) { if (!n) { painter = null; syncFmt(); } else flash("Format passt nicht zu diesem Element"); }
    }, true);
    desk.addEventListener("click", (ev) => { if (ev.target.closest("#pages") && document.getElementById("desk").classList.contains("painting")) ev.stopPropagation(); }, true);
    document.getElementById("outline").addEventListener("click", (ev) => {
      if (!painter) return;
      const r = ev.target.closest("[data-id]");
      if (!r) return;
      ev.preventDefault(); ev.stopPropagation();
      if (!applyFmt(r.dataset.id, r.dataset.el)) flash("Format passt nicht zu diesem Element");
    }, true);
    document.getElementById("undoBtn").onclick = () => stepHist(-1);
    document.getElementById("tbUp").onclick = () => moveBlock(-1);
    document.getElementById("tbDown").onclick = () => moveBlock(1);
    document.getElementById("tbDup").onclick = () => {
      const [b, e] = findEl(S.sel, S.el);
      if (e) { const ne = clone(e); ne.id = newId("e"); ne.y += 8; b.els.push(ne); S.el = ne.id; render(); return; }
      const bb = doc().blocks.find((x) => x.id === S.sel); if (bb) dupBlock(bb);
    };
    document.getElementById("tbDel").onclick = () => {
      const d = doc(), [b, e] = findEl(S.sel, S.el);
      if (e) { b.els = b.els.filter((x) => x !== e); S.el = null; render(); return; }
      if (b) { d.blocks.splice(d.blocks.indexOf(b), 1); S.sel = null; render(); }
    };
    document.getElementById("overWarn").onclick = () => {
      const k = [...overflow][0]; const n = k && document.querySelector(`#pages .col[data-k="${k}"]`);
      if (n) n.scrollIntoView({ behavior: "smooth", block: "end" });
    };
    document.getElementById("tbTpl").onclick = () => tplEditor();
    host.addEventListener("contextmenu", (ev) => {
      const row = ev.target.closest("#outline .row[data-id], #outline .row[data-el]");
      const elN = ev.target.closest("#pages .el[data-el]");
      const blkN = ev.target.closest("#pages .blk[data-id], #pages .free[data-id], #pages .head[data-id]");
      const inPages = ev.target.closest("#pages, #desk");
      if (!row && !elN && !blkN && !inPages) return;
      ev.preventDefault();
      if (row) select(row.dataset.id, row.dataset.el || null);
      else if (elN) select(elN.dataset.b, elN.dataset.el);
      else if (blkN) select(blkN.dataset.id, null);
      ctxMenu(ev.clientX, ev.clientY, !!(row || elN || blkN));
    });
    document.getElementById("tbGuides").onclick = () => { S.guides = !S.guides; saveUi(); drawGuides(); guideInfo(null); };
    document.getElementById("zoomIn").onclick = () => setZoom(Math.round(S.zoom * 1.2 * 20) / 20);
    document.getElementById("zoomOut").onclick = () => setZoom(Math.round(S.zoom / 1.2 * 20) / 20);
    desk.addEventListener("mousemove", (e) => { if (S.guides) guideInfo(e); });
    desk.addEventListener("mouseleave", () => guideInfo(null));
    document.getElementById("redoBtn").onclick = () => stepHist(1);
    host._cleanup = () => { document.removeEventListener("keydown", onKey); if (unsub) unsub(); flush(); };

    if (RO) setupReadOnly();
    else { S.view = "home"; showView("home"); loadThumbs().then(() => { if (S.view === "home") renderGrid(); }); }
    if (pending.size) flush();
    await subscribe();
    await loadFonts(fontList());
    if (document.fonts) await document.fonts.ready;
    if (S.view === "edit") { renderPages(); renderOutline(); }
    if (RO) fitWidth();
  })();

  /* ---------- Leseansicht (Handy) ---------- */
  function fitWidth() {
    const d = doc(); if (!d || !desk) return;
    const z = (desk.clientWidth - 4) / (d.w * MM + 28);
    S.zoom = Math.min(3, Math.max(0.05, z)); syncZoom(); desk.scrollLeft = 0;
  }
  function setupReadOnly() {
    document.getElementById("app").classList.add("ro");
    const rz = document.getElementById("roZoom"); rz.hidden = false;
    document.getElementById("backBtn").parentElement.appendChild(rz); // Zoom in die Titelzeile: mehr Platz für die Karte
    const lb = document.querySelector('#modeSeg button[data-v="light"]'); if (lb) lb.lastChild.textContent = "Hell";
    document.getElementById("modeSeg").title = "Hell oder dunkel anzeigen";
    const fe = document.getElementById("exportBtn").parentElement; if (fe) fe.style.display = "none";
    document.title = "Druckkarten";
    S.doc = DOCS[VIEW_ID] ? VIEW_ID : (Object.values(DOCS).sort((a, b) => a.name.localeCompare(b.name, "de"))[0] || {}).id;
    // Nichts auswählen, verschieben oder bearbeiten: Zeiger-/Kontextereignisse auf den Seiten abfangen (Scrollen bleibt)
    for (const ev of ["pointerdown", "mousedown", "click", "dblclick", "contextmenu"]) desk.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === "contextmenu" || ev === "dblclick") e.preventDefault(); }, true);
    document.getElementById("backBtn").title = "Zurück zu Signage Handy";
    document.getElementById("backBtn").onclick = () => {
      try {
        const w = window.parent;
        w.history.pushState(null, "", "/restaurant-signage-mobile");
        w.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      } catch (e) { location.href = "/restaurant-signage-mobile"; }
    };
    document.getElementById("docTitle").addEventListener("change", (e) => {
      if (e.target.id !== "roDoc" || !DOCS[e.target.value]) return;
      S.doc = e.target.value; render(false); fitWidth(); desk.scrollTop = 0;
      try { const w = window.parent, u = new URL(w.location.href); u.searchParams.set("view", S.doc); w.history.replaceState(w.history.state, "", u.pathname + u.search); } catch (err) { /* ignore */ }
    });
    document.getElementById("roFit").onclick = () => fitWidth();
    document.getElementById("roIn").onclick = () => setZoom(S.zoom * 1.25);
    document.getElementById("roOut").onclick = () => setZoom(S.zoom / 1.25);
    let rt = null;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(fitWidth, 150); });
    showView("edit");
    fitWidth();
  }
}
