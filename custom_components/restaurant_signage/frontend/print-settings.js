// Restaurant Signage – Druckkarten-Editor: Einstellungen (eigene Seite neben der Dokumentliste).
// Papierformate mit Textstilen und Block-Vorlagen, Standards für neue Dokumente, Direkt-Druck, Druckerei (CMYK), Allergene.
// Gespeichert im Eintrag pd__settings (PSET); die CMYK-Werte der Hausfarben in den Signage-Einstellungen (Palette).
import { PSET, PRESETS, BUILTIN_FMT, applyFormats, DATA, DOCS, esc, fmtN, clone, ALG, fmtName, TPL_TYPES } from "./print-model.js";
import { usedTags, tagStyle, tagIconSvg } from "./tags.js";
import { ciCmp, normF, fLabel, DIRECT_DEFAULT } from "./print-tools.js";
import { mediaTypeLabel, sourceLabel, COLOR_DE, SIDES_DE } from "./print-direct.js";

// editierbare Werte eines Formats
const FMT_KEYS = ["n", "w", "h", "cols", "colGap", "margin", "scale", "lh", "rules", "folds"];
const SECTIONS = [
  ["fmt", "Papierformate", "i-page"],
  ["tpl", "Block-Vorlagen", "i-tpl"],
  ["new", "Neue Dokumente", "i-plus"],
  ["direct", "Direkt-Druck", "i-print"],
  ["cmyk", "Druckerei (CMYK)", "i-cmyk"],
  ["alg", "Allergene", "i-warn"],
];
const num = (attr, v, step = 1, extra = "") => `<input type="number" step="${step}" ${attr} value="${v ?? ""}" ${extra}>`;
const chk = (attr, on, label) => `<label class="chk"><input type="checkbox" ${attr}${on ? " checked" : ""}>${label}</label>`;
const ico = (i) => `<svg class="i s"><use href="#${i}"/></svg>`;

/**
 * api: { root, saveSettings, flash, dlg, tplEditor(g), printSetup(), stylesSaved(pk), fixedStyles(pk), fmtGroup(pk),
 *        saveSignageSettings(patch), onBack(), currentFolder() }
 */
export function printSettings(api) {
  let sec = "fmt", openFmt = null;
  const root = () => document.getElementById("pset");
  const save = (msg) => { applyFormats(); api.saveSettings(); if (msg) api.flash(msg); };
  const docsWith = (k) => Object.values(DOCS).filter((d) => d.preset === k);

  function render() {
    const el = root();
    if (!el) return;
    el.querySelector("#psnav").innerHTML = `<div class="nh">Einstellungen</div>` + SECTIONS.map(([k, n, i]) =>
      `<div class="hf${k === sec ? " on" : ""}" data-sec="${k}"><svg class="i s fo"><use href="#${i}"/></svg><span class="fn">${n}</span></div>`).join("");
    el.querySelectorAll("[data-sec]").forEach((n) => { n.onclick = () => { sec = n.dataset.sec; render(); }; });
    const body = el.querySelector("#psbody");
    body.innerHTML = `<div class="pset">${({ fmt: fmtSec, tpl: tplSec, new: newSec, direct: directSec, cmyk: cmykSec, alg: algSec })[sec]()}</div>`;
    ({ fmt: bindFmt, tpl: bindTpl, new: bindNew, direct: bindDirect, cmyk: bindCmyk, alg: bindAlg })[sec](body);
  }

  /* ---------- Papierformate ---------- */
  const isMod = (k) => BUILTIN_FMT[k] && PSET.formats && PSET.formats[k] && Object.keys(PSET.formats[k]).length;
  function fmtSec() {
    const hidden = new Set(PSET.fmtHidden || []);
    const rows = Object.entries(PRESETS).filter(([k]) => k !== "own").map(([k, p]) => {
      const n = docsWith(k).length, badges = [
        !BUILTIN_FMT[k] ? "eigenes" : isMod(k) ? "geändert" : "",
        api.stylesSaved(k) ? "eigene Textstile" : "",
        hidden.has(k) ? "ausgeblendet" : "",
      ].filter(Boolean).map((b) => `<span class="bdg">${b}</span>`).join("");
      return `<div class="psrow${openFmt === k ? " open" : ""}" data-fk="${esc(k)}"><div class="pshead" data-fopen="${esc(k)}">
        <svg class="i s chv"><use href="#i-chev"/></svg><b>${esc(p.n)}</b>${badges}<span class="grow"></span>
        <span class="muted">${fmtN(p.w)} × ${fmtN(p.h)} mm${p.cols > 1 ? ` · ${p.cols} Spalten` : ""} · ${n ? `${n} Dokument${n === 1 ? "" : "e"}` : "nicht verwendet"}</span></div>
        ${openFmt === k ? fmtForm(k, p) : ""}</div>`;
    }).join("");
    return `<h2>Papierformate</h2>
      <p class="hint">Formate für neue Dokumente (Dokument → Format → Vorlage). Jedes Format hat eigene Textstile und Block-Vorlagen. Änderungen gelten für neue Dokumente; bestehende lassen sich unten im Format übertragen.</p>
      <div class="btns" style="margin:0 0 12px"><button class="btn sm" data-fnew>${ico("i-plus")}Neues Format</button></div>
      <div class="pslist">${rows}</div>`;
  }
  function fmtForm(k, p) {
    const m = p.margin || {}, hidden = (PSET.fmtHidden || []).includes(k), n = docsWith(k).length, g = api.fmtGroup(k);
    const ownTpl = g === "a4" ? Object.keys(PSET.templates || {}).length : Object.keys((PSET.fmtTpl || {})[g] || {}).length;
    return `<div class="psform">
      <label class="f"><span>Name</span><input type="text" data-fv="n" value="${esc(p.n)}"></label>
      <div class="f4"><label class="f"><span>Breite (mm)</span>${num('data-fv="w"', p.w, 0.25, 'min="20"')}</label><label class="f"><span>Höhe (mm)</span>${num('data-fv="h"', p.h, 0.25, 'min="20"')}</label>
        <label class="f"><span>Spalten</span>${num('data-fv="cols"', p.cols, 1, 'min="1" max="8"')}</label><label class="f"><span>Spaltenabstand (mm)</span>${num('data-fv="colGap"', p.colGap ?? 8, 0.5, 'min="0"')}</label></div>
      <div class="f4">${[["t", "Rand oben"], ["r", "Rand rechts"], ["b", "Rand unten"], ["l", "Rand links"]].map(([mk, ml]) => `<label class="f"><span>${ml} (mm)</span>${num(`data-fm="${mk}"`, m[mk], 0.5, 'min="0"')}</label>`).join("")}</div>
      <div class="f4"><label class="f"><span>Zeilenabstand</span>${num('data-fv="lh"', p.lh || 1.28, 0.02, 'min="0.9" max="2"')}</label>
        ${api.fixedStyles(k) || api.stylesSaved(k) ? "" : `<label class="f"><span>Textgröße (Faktor zu A4)</span>${num('data-fv="scale"', p.scale ?? 1, 0.01, 'min="0.2" max="3"')}</label>`}</div>
      ${chk('data-fv="rules"', p.rules, "Trennlinien zwischen Spalten")}${chk('data-fv="folds"', p.folds, "Falzlinien anzeigen (nur Vorschau)")}
      ${chk("data-fshow", !hidden, "Bei „Neues Dokument“ und im Dokument zur Auswahl anbieten")}
      <h4>Textstile</h4>
      <p class="hint" style="margin-top:0">${api.stylesSaved(k) ? "Eigene Textstile gespeichert (aus einem Dokument übernommen)." : api.fixedStyles(k) ? "Eingebaute Textstile wie A4." : "Eingebaute Textstile, aus A4 umgerechnet mit dem Faktor oben."} Ändern: ein Dokument in diesem Format öffnen, Reiter „Textstile“ anpassen und dort „Als Standard für dieses Format speichern“.</p>
      ${api.stylesSaved(k) ? `<div class="btns" style="margin:0 0 8px"><button class="btn sm" data-fstyreset>${ico("i-reset")}Eingebaute Textstile verwenden</button></div>` : ""}
      <h4>Block-Vorlagen</h4>
      <p class="hint" style="margin-top:0">${g === "a4" ? "A4 hoch und quer teilen sich die allgemeinen Vorlagen (Grundlage aller Formate)." : ownTpl ? `Eigener Satz: ${ownTpl} Blockart${ownTpl === 1 ? "" : "en"} angepasst.` : "Aus den allgemeinen Vorlagen (A4) umgerechnet."}</p>
      <div class="btns" style="margin:0 0 8px"><button class="btn sm" data-ftpl>${ico("i-tpl")}Block-Vorlagen bearbeiten …</button></div>
      <div class="btns endsec" style="margin-top:12px">
        <button class="btn sm" data-fcopy>${ico("i-copy")}Als neues Format kopieren</button>
        ${n ? `<button class="btn sm" data-fapply title="Größe, Spalten, Ränder, Zeilenabstand und Linien auf alle ${n} Dokumente in diesem Format übertragen (Inhalt und Textstile bleiben)">${ico("i-sync")}Auf ${n} Dokument${n === 1 ? "" : "e"} übertragen</button>` : ""}
        ${BUILTIN_FMT[k] ? (isMod(k) ? `<button class="btn sm" data-freset>${ico("i-reset")}Eingebaute Werte</button>` : "") : `<button class="btn sm" data-fdel>${ico("i-trash")}Löschen</button>`}
      </div></div>`;
  }
  // Format k speichern: eingebaute nur als Abweichung, eigene vollständig
  function storeFmt(k, p) {
    const vals = Object.fromEntries(FMT_KEYS.filter((x) => p[x] !== undefined).map((x) => [x, clone(p[x])]));
    PSET.formats = { ...(PSET.formats || {}) };
    if (BUILTIN_FMT[k]) {
      const diff = Object.fromEntries(Object.entries(vals).filter(([x, v]) => JSON.stringify(v) !== JSON.stringify(BUILTIN_FMT[k][x] ?? (x === "colGap" ? 8 : x === "lh" ? 1.28 : x === "rules" || x === "folds" ? false : undefined))));
      if (Object.keys(diff).length) PSET.formats[k] = diff; else delete PSET.formats[k];
    } else PSET.formats[k] = vals;
    if (!Object.keys(PSET.formats).length) delete PSET.formats;
  }
  function bindFmt(body) {
    body.querySelectorAll("[data-fopen]").forEach((n) => { n.onclick = () => { openFmt = openFmt === n.dataset.fopen ? null : n.dataset.fopen; render(); }; });
    body.querySelector("[data-fnew]").onclick = () => newFormat(null);
    const k = openFmt, p = k && PRESETS[k], form = k && [...body.querySelectorAll("[data-fk]")].find((n) => n.dataset.fk === k)?.querySelector(".psform");
    if (!form) return;
    let t = null;
    const later = () => { clearTimeout(t); t = setTimeout(() => { storeFmt(k, p); save(); }, 500); };
    form.querySelectorAll("[data-fv]").forEach((inp) => inp.addEventListener(inp.type === "checkbox" ? "change" : "input", () => {
      const key = inp.dataset.fv;
      if (inp.type === "checkbox") p[key] = inp.checked;
      else if (key === "n") { if (!inp.value.trim()) return; p.n = inp.value.trim(); }
      else { const v = +String(inp.value).replace(",", "."); if (inp.value === "" || isNaN(v)) return; p[key] = key === "cols" ? Math.max(1, Math.round(v)) : v; }
      later();
      if (key === "n" || key === "w" || key === "h" || key === "cols") { const hd = form.parentElement.querySelector(".pshead .muted"); if (hd) hd.textContent = `${fmtN(p.w)} × ${fmtN(p.h)} mm${p.cols > 1 ? ` · ${p.cols} Spalten` : ""}`; if (key === "n") form.parentElement.querySelector(".pshead b").textContent = p.n; }
    }));
    form.querySelectorAll("[data-fm]").forEach((inp) => inp.addEventListener("input", () => {
      const v = +String(inp.value).replace(",", "."); if (inp.value === "" || isNaN(v)) return;
      p.margin = { ...(p.margin || {}), [inp.dataset.fm]: v }; later();
    }));
    form.querySelector("[data-fshow]").onchange = (ev) => {
      const s = new Set(PSET.fmtHidden || []);
      if (ev.target.checked) s.delete(k); else s.add(k);
      PSET.fmtHidden = [...s]; if (!PSET.fmtHidden.length) delete PSET.fmtHidden;
      save(); render();
    };
    const on = (sel, fn) => { const b = form.querySelector(sel); if (b) b.onclick = fn; };
    on("[data-ftpl]", () => api.tplEditor(k));
    on("[data-fstyreset]", () => { if (!confirm(`Eigene Textstile von „${p.n}“ verwerfen? Bestehende Dokumente behalten ihre Textstile.`)) return; delete PSET.fmtSty[k]; if (!Object.keys(PSET.fmtSty).length) delete PSET.fmtSty; save("Eingebaute Textstile werden verwendet"); render(); });
    on("[data-fcopy]", () => newFormat(k));
    on("[data-freset]", () => { if (!confirm(`„${BUILTIN_FMT[k].n}“ auf die eingebauten Werte zurücksetzen?`)) return; delete PSET.formats[k]; if (!Object.keys(PSET.formats).length) delete PSET.formats; save("Eingebaute Werte wiederhergestellt"); render(); });
    on("[data-fdel]", () => {
      const n = docsWith(k).length;
      if (!confirm(`Format „${p.n}“ löschen?${n ? ` ${n} Dokument(e) behalten Größe und Ränder, gelten danach als „Eigenes Format“.` : ""}`)) return;
      delete PSET.formats[k]; if (!Object.keys(PSET.formats).length) delete PSET.formats;
      if (PSET.fmtSty) delete PSET.fmtSty[k];
      if (PSET.fmtTpl) delete PSET.fmtTpl[k];
      PSET.fmtHidden = (PSET.fmtHidden || []).filter((x) => x !== k);
      openFmt = null; save("Format gelöscht"); render();
    });
    on("[data-fapply]", () => {
      const ds = docsWith(k);
      if (!confirm(`Größe (${fmtN(p.w)} × ${fmtN(p.h)} mm), Spalten, Ränder, Zeilenabstand und Linien von „${p.n}“ auf ${ds.length} Dokument(e) übertragen?\n\n${ds.map((d) => "· " + d.name).join("\n")}`)) return;
      for (const d of ds) { Object.assign(d, { w: p.w, h: p.h, cols: p.cols, colGap: p.colGap ?? 8, rules: !!p.rules, folds: !!p.folds, lh: p.lh || 1.28, margin: { ...p.margin } }); api.docChanged(d); }
      api.flash(`Format auf ${ds.length} Dokument(e) übertragen`);
    });
  }
  function newFormat(from) {
    const src = from ? PRESETS[from] : { n: "Neues Format", w: 210, h: 297, cols: 1, colGap: 8, margin: { t: 12, r: 12, b: 12, l: 12 }, scale: 1, lh: 1.28 };
    const k = "f_" + Math.random().toString(36).slice(2, 8);
    const p = Object.fromEntries(FMT_KEYS.filter((x) => src[x] !== undefined).map((x) => [x, clone(src[x])]));
    p.n = from ? `${src.n} (Kopie)` : src.n;
    // ohne eigene Textstile: Faktor so wählen, dass die Texte wie im Ursprungsformat aussehen
    if (from) p.scale = api.styleScale(from);
    PSET.formats = { ...(PSET.formats || {}), [k]: p };
    if (from && api.stylesSaved(from)) PSET.fmtSty = { ...PSET.fmtSty, [k]: clone(PSET.fmtSty[from]) };
    if (from && PSET.fmtTpl && PSET.fmtTpl[api.fmtGroup(from)] && api.fmtGroup(from) !== "a4") PSET.fmtTpl = { ...PSET.fmtTpl, [k]: clone(PSET.fmtTpl[api.fmtGroup(from)]) };
    openFmt = k; save("Format angelegt"); render();
    const inp = root().querySelector(`[data-fk="${k}"] [data-fv="n"]`); if (inp) { inp.focus(); inp.select(); }
  }

  /* ---------- Block-Vorlagen ---------- */
  function tplSec() {
    const groups = [["a4", "Allgemein · A4 hoch und quer", "Grundlage für alle Formate ohne eigenen Satz (umgerechnet auf deren Textgröße)."]];
    for (const [k, p] of Object.entries(PRESETS)) if (k !== "own" && api.fmtGroup(k) === k) groups.push([k, p.n, ""]);
    return `<h2>Block-Vorlagen</h2>
      <p class="hint">So werden neu eingefügte Blöcke (Gerichte, Preislisten, Weine, Highlights, Empfehlungen, Hinweise, Zwischenüberschriften) angelegt – je Format. Bestehende Blöcke ändern sich nicht; im Dokument „Auf Standard zurücksetzen“ oder im Vorlagen-Editor „Auf alle Blöcke anwenden“.</p>
      <div class="pslist">${groups.map(([g, n, hint]) => {
        const stored = g === "a4" ? PSET.templates || {} : (PSET.fmtTpl || {})[g] || {}, cnt = Object.keys(stored).length;
        return `<div class="psrow"><div class="pshead"><b>${esc(n)}</b>${cnt ? `<span class="bdg">${cnt} Blockart${cnt === 1 ? "" : "en"} angepasst</span>` : ""}<span class="grow"></span>
          <span class="muted">${g === "a4" ? "" : cnt ? "eigener Satz" : "aus Allgemein"}</span>
          <button class="btn sm" data-tpl="${esc(g)}">${ico("i-tpl")}Bearbeiten …</button>
          ${g !== "a4" && cnt ? `<button class="tb" data-tpldel="${esc(g)}" title="Eigenen Satz löschen – dann gelten wieder die allgemeinen Vorlagen">${ico("i-trash")}</button>` : ""}</div>
          ${hint ? `<p class="hint" style="margin:0 12px 10px">${hint}</p>` : ""}</div>`;
      }).join("")}</div>
      <p class="hint">Vorlagen gibt es für: ${TPL_TYPES.length} Blockarten. Im Dokument: Block auswählen → „Als Vorlage speichern“.</p>`;
  }
  function bindTpl(body) {
    body.querySelectorAll("[data-tpl]").forEach((b) => { b.onclick = () => api.tplEditor(b.dataset.tpl === "a4" ? "a4p" : b.dataset.tpl); });
    body.querySelectorAll("[data-tpldel]").forEach((b) => { b.onclick = () => {
      const g = b.dataset.tpldel;
      if (!confirm(`Eigene Block-Vorlagen für „${fmtName(g)}“ löschen? Dann gelten die allgemeinen Vorlagen.`)) return;
      delete PSET.fmtTpl[g]; save("Vorlagen gelöscht"); render();
    }; });
  }

  /* ---------- Neue Dokumente ---------- */
  const nd = () => PSET.newDoc || {};
  function newSec() {
    const o = nd(), tags = usedTags(DATA.items), on = new Set(o.tags || []);
    const folders = [...new Set([...(PSET.folders || []), ...Object.values(DOCS).map((d) => normF(d.folder)).filter(Boolean)])].sort(ciCmp);
    return `<h2>Neue Dokumente</h2>
      <p class="hint">Standardwerte für „Neues Dokument“. Bestehende Dokumente ändern sich nicht.</p>
      <label class="f"><span>Format</span><select data-nd="preset">${Object.entries(PRESETS).filter(([k]) => k !== "own" && !(PSET.fmtHidden || []).includes(k)).map(([k, p]) => `<option value="${esc(k)}"${(o.preset || "a4p") === k ? " selected" : ""}>${esc(p.n)}</option>`).join("")}</select></label>
      <label class="f"><span>Ordner</span><select data-nd="folder"><option value="">Der gerade geöffnete Ordner der Übersicht</option><option value="/"${o.folder === "/" ? " selected" : ""}>Oberste Ebene</option>${folders.map((f) => `<option value="${esc(f)}"${o.folder === f ? " selected" : ""}>${esc(fLabel(f))}</option>`).join("")}</select></label>
      ${chk('data-nd="empty"', !o.empty, "Mit Inhalt füllen (Titelseite und alle Kategorien) – vorausgewählt")}
      <h4>Tags</h4>
      <p class="hint" style="margin-top:0">Welche Tags neben dem Produktnamen gedruckt werden. Leer = nur „alkoholfrei“.</p>
      ${tags.length ? `<div class="plist">${tags.map((x) => { const s = tagStyle(DATA.settings, x.t); return `<label><input type="checkbox" data-ndtag="${esc(x.key)}"${on.has(x.key) ? " checked" : ""}><span class="tag" style="margin-left:0${s.color ? `;color:${esc(s.color)}` : ""}">${tagIconSvg(s)}${esc(x.t)}</span><small>${x.n}</small></label>`; }).join("")}</div>` : `<p class="hint">Noch keine Tags an Produkten.</p>`}
      ${chk('data-nd="tagIcons"', o.tagIcons, "Symbol vor dem Tag drucken")}
      <label class="f"><span>Position der Tags</span><select data-nd="tagPos"><option value="">Direkt nach dem Namen</option><option value="right"${o.tagPos === "right" ? " selected" : ""}>Rechtsbündig (vor Größe/Preis)</option></select></label>
      <h4>Drucken</h4>
      <label class="f"><span>Auflösung der Signage-Layouts</span><select data-nd="dpi">${[[300, "300 dpi (Standard)"], [600, "600 dpi"], [1200, "1200 dpi"]].map(([v, n]) => `<option value="${v}"${+(o.dpi || 300) === v ? " selected" : ""}>${n}</option>`).join("")}</select></label>
      ${chk('data-nd="direct"', o.direct, "Direkt-Druck erlauben (nur bis A4)")}`;
  }
  function bindNew(body) {
    const set = (k, v) => { const o = { ...nd() }; if (v === "" || v === false || v == null) delete o[k]; else o[k] = v; PSET.newDoc = o; if (!Object.keys(o).length) delete PSET.newDoc; save(); };
    body.querySelectorAll("[data-nd]").forEach((inp) => { inp.onchange = () => {
      const k = inp.dataset.nd;
      if (k === "empty") set(k, !inp.checked);
      else if (inp.type === "checkbox") set(k, inp.checked);
      else if (k === "dpi") set(k, +inp.value === 300 ? "" : +inp.value);
      else set(k, k === "preset" && inp.value === "a4p" ? "" : inp.value);
    }; });
    body.querySelectorAll("[data-ndtag]").forEach((inp) => { inp.onchange = () => {
      const s = new Set(nd().tags || []);
      if (inp.checked) s.add(inp.dataset.ndtag); else s.delete(inp.dataset.ndtag);
      set("tags", s.size ? [...s] : "");
    }; });
  }

  /* ---------- Direkt-Druck ---------- */
  function directSec() {
    const g = PSET.direct || {}, d = { ...DIRECT_DEFAULT, ...(g.defaults || {}) };
    const on = Object.values(DOCS).filter((x) => x.direct && x.direct.on).sort((a, b) => ciCmp(a.name, b.name));
    const loaded = Object.entries(g.loaded || {});
    return `<h2>Direkt-Druck</h2>
      <p class="hint">Ohne Druckdialog an den Bürodrucker (IPP), nur bis A4. Je Dokument einschaltbar unter Dokument → Direkt-Druck; dort lassen sich die Werte auch überschreiben.</p>
      <table class="pstab">
        <tr><th>Drucker</th><td>${esc(g.uri || "automatisch (Drucker-Integration in Home Assistant)")}</td></tr>
        <tr><th>Normalpapier</th><td>${esc(mediaTypeLabel(d.media_type))}</td></tr>
        <tr><th>Fach</th><td>${esc(sourceLabel(d.media_source))}</td></tr>
        <tr><th>Farbe · Seiten</th><td>${esc(COLOR_DE[d.color] || d.color)} · ${esc(SIDES_DE[d.sides] || d.sides)}</td></tr>
        <tr><th>Kopien (Vorschlag)</th><td>${+d.copies || 1}</td></tr>
        <tr><th>Auflösung</th><td>${+(g.dpi || 300)} dpi</td></tr>
        ${loaded.length ? `<tr><th>Zuletzt eingelegt</th><td>${loaded.map(([s, m]) => `${esc(sourceLabel(s))}: ${esc(mediaTypeLabel(m))}`).join("<br>")}</td></tr>` : ""}
      </table>
      <div class="btns" style="margin:10px 0 14px"><button class="btn sm" data-psetup>${ico("i-print")}Drucker & Standardwerte bearbeiten …</button></div>
      <h4>Dokumente mit Direkt-Druck (${on.length})</h4>
      ${on.length ? `<ul class="psul">${on.map((x) => `<li>${esc(x.name)}${x.folder ? ` <span class="muted">· ${esc(fLabel(x.folder))}</span>` : ""}</li>`).join("")}</ul>` : `<p class="hint">Noch keines.</p>`}`;
  }
  function bindDirect(body) { body.querySelector("[data-psetup]").onclick = () => api.printSetup(); }

  /* ---------- Druckerei (CMYK) ---------- */
  const CMYK = ["C", "M", "Y", "K"];
  const parseCmyk = (s) => { const v = String(s || "").trim().split(/[\s,;/]+/).filter(Boolean).map(Number); return v.length === 4 && v.every((x) => x >= 0 && x <= 100) ? v : null; };
  function cmykSec() {
    const pal = (DATA.settings && DATA.settings.palette) || [];
    return `<h2>Druckerei (CMYK)</h2>
      <p class="hint">„Druckerei (CMYK)“ im Dokument wandelt die Browser-PDF nach CMYK um. Farben aus dieser Liste werden exakt mit den Werten hier ausgegeben (z. B. das Antonio-Grün wie im Logo), alle anderen automatisch umgerechnet, Schwarz wird reines K. Die Farben selbst stehen in Signage → Einstellungen → Farben (sie gelten auch für die Fernseher).</p>
      ${pal.length ? `<table class="pstab cmyk"><tr><th></th><th>Farbe</th>${CMYK.map((c) => `<th>${c} %</th>`).join("")}<th></th></tr>${pal.map((p, i) => {
        const v = parseCmyk(p.cmyk) || ["", "", "", ""];
        return `<tr data-pi="${i}"><td><span class="sw" style="background:${esc(p.color)}"></span></td><td><b>${esc(p.name || p.color)}</b><br><span class="muted">${esc(p.color)}</span></td>
          ${v.map((x, j) => `<td>${num(`data-cm="${j}"`, x, 1, 'min="0" max="100" placeholder="auto"')}</td>`).join("")}<td><span class="muted" data-cmst>${p.cmyk ? "" : "automatisch"}</span></td></tr>`;
      }).join("")}</table>
      <div class="btns" style="margin:10px 0"><button class="btn sm primary" data-cmsave disabled>Speichern</button></div>
      <p class="hint">Alle vier Felder leer = automatisch umrechnen. Die Werte bekommst du von der Druckerei bzw. aus dem Logo-Handbuch (z. B. Grün 100 / 0 / 90 / 60).</p>` : `<p class="hint">Noch keine Farben in der Palette (Signage → Einstellungen → Farben).</p>`}
      ${profSec()}`;
  }
  function profSec() {
    const p = (DATA.settings && DATA.settings.print_profile) || null;
    return `<h3 style="margin-top:22px">Druckprofil für Fotos</h3>
      <p class="hint">Mit einem Druckprofil (ICC) bietet „Druckerei (CMYK)“ eine zweite Fassung an: Fotos und alle Farben ohne eigene CMYK-Werte werden farbrichtig für dieses Profil umgerechnet, das Profil wird als Ausgabebedingung in die PDF geschrieben. Hausfarben und Schwarz bleiben wie oben. Hochladen lässt sich eine ICC-Datei (.icc/.icm) oder direkt eine Original-Datei der Designerin (.ai/.pdf) – das eingebettete Profil wird herausgelöst.</p>
      ${p ? `<p><b>${esc(p.name)}</b><br><span class="muted">${esc([p.file, p.date, p.size ? fmtN(Math.round(p.size / 1024)) + " kB" : ""].filter(Boolean).join(" · "))}</span></p>` : `<p class="muted">Kein Druckprofil hinterlegt.</p>`}
      <div class="btns"><label class="btn sm"><input type="file" accept=".icc,.icm,.ai,.pdf" hidden data-profup>${ico("i-upload")}${p ? "Anderes Profil laden" : "Profil laden"}</label>
        ${p ? `<button class="btn sm" data-profdel>${ico("i-trash")}Entfernen</button>` : ""}</div>`;
  }
  function bindCmyk(body) {
    const up = body.querySelector("[data-profup]"), del = body.querySelector("[data-profdel]");
    up.onchange = async () => {
      const f = up.files[0]; up.value = "";
      if (!f) return;
      api.flash("Profil wird gelesen …");
      try { const p = await api.uploadProfile(f); api.flash(`Druckprofil „${p.name}“ gespeichert`); render(); }
      catch (e) { api.flash(e.message); }
    };
    if (del) del.onclick = async () => {
      try { await api.removeProfile(); api.flash("Druckprofil entfernt"); render(); } catch (e) { api.flash("Entfernen fehlgeschlagen: " + e.message); }
    };
    const sb = body.querySelector("[data-cmsave]");
    if (!sb) return;
    body.querySelectorAll("[data-cm]").forEach((inp) => inp.addEventListener("input", () => { sb.disabled = false; }));
    sb.onclick = async () => {
      const pal = clone((DATA.settings && DATA.settings.palette) || []);
      let bad = 0;
      body.querySelectorAll("tr[data-pi]").forEach((tr) => {
        const vals = [...tr.querySelectorAll("[data-cm]")].map((i) => i.value.trim());
        const p = pal[+tr.dataset.pi];
        if (vals.every((x) => x === "")) { delete p.cmyk; return; }
        const v = vals.map((x) => Math.round(+x.replace(",", ".")));
        if (vals.some((x) => x === "") || v.some((x) => isNaN(x) || x < 0 || x > 100)) { bad++; tr.classList.add("bad"); return; }
        tr.classList.remove("bad");
        p.cmyk = v.join(" ");
      });
      if (bad) { api.flash("Bitte alle vier Werte (0–100) eintragen oder alle leer lassen"); return; }
      sb.disabled = true;
      try { await api.saveSignageSettings({ palette: pal }); DATA.settings.palette = pal; api.flash("CMYK-Werte gespeichert"); render(); }
      catch (e) { sb.disabled = false; api.flash("Speichern fehlgeschlagen: " + e.message); }
    };
  }

  /* ---------- Allergene ---------- */
  function algSec() {
    const a = PSET.alg || {}, act = DATA.items.filter((i) => i.active !== false && i.show_on !== "tv");
    const withA = act.filter((i) => String(i.allergens || "").trim() && !/^(keine|-|–)$/i.test(String(i.allergens).trim())).length;
    const none = act.filter((i) => i.allergens_none).length;
    const docsOwn = Object.values(DOCS).filter((d) => d.alg);
    return `<h2>Allergene</h2>
      <p class="hint">Allergen-Buchstaben (A–R) nach dem Produktnamen in Gerichten, Preislisten und Weinen. Die Angaben kommen aus den Produkten in Signage. Stand: ${withA} von ${act.length} gedruckten Produkten haben Allergene eingetragen${none ? `, ${none} sind als „keine Allergene“ markiert` : ""}.</p>
      ${chk("data-algon", a.on, "Allergene in allen Dokumenten drucken")}
      <label class="f"><span>Darstellung</span><select data-algfmt><option value="">Hochgestellt, klein (Schnitzel<sup>A,C,G</sup>)</option><option value="paren"${a.fmt === "paren" ? " selected" : ""}>In Klammern (Schnitzel (A, C, G))</option></select></label>
      <p class="hint">Einzelne Dokumente können das unter Dokument → Allergene überschreiben${docsOwn.length ? ` (zurzeit: ${docsOwn.map((d) => `${esc(d.name)} – ${d.alg === "on" ? "an" : "aus"}`).join(", ")})` : ""}, einzelne Blöcke unter „Auswahl“ ausblenden.</p>
      <h4>Legende</h4>
      <p class="hint" style="margin-top:0">In ein Textfeld (z. B. Rückseite oder Fußzeile) über „Datenfeld einfügen“: <b>{allergen_legend_line}</b> fortlaufend oder <b>{allergen_legend}</b> eine Zeile je Allergen – auf English in englischer Sprache.</p>
      <div class="pslegend">${Object.entries(ALG.de).map(([k, v]) => `<b>${k}</b> ${esc(v)}`).join(" · ")}</div>`;
  }
  function bindAlg(body) {
    const set = (k, v) => { const o = { ...(PSET.alg || {}) }; if (!v) delete o[k]; else o[k] = v; PSET.alg = o; if (!Object.keys(o).length) delete PSET.alg; save(k === "on" ? (v ? "Allergene werden gedruckt" : "Allergene werden nicht gedruckt") : ""); };
    body.querySelector("[data-algon]").onchange = (e) => set("on", e.target.checked);
    body.querySelector("[data-algfmt]").onchange = (e) => set("fmt", e.target.value);
  }

  return {
    render,
    open(s) { if (s) sec = s; render(); },
  };
}
