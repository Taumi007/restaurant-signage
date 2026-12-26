// Restaurant Signage – Admin-Panel: Präsentationen und Folien.
// Methoden von SignagePanel (panel.js), dort per mixin() eingehängt – `this` ist das Panel.
import { clone, h, withMenu, I, ii, iconBtn, lsGet, lsSet, icoBtn, btn, setDirty, field, sel, num, modal, multiCheck, check, confirmBox } from "./ui.js";
import { categoryFields, renderMedia, renderLayout, renderToCanvas, makeZip } from "./render.js";
import { fmtDur } from "./upload.js";
import { iconSvg, TRANSITIONS } from "./panel-shared.js";
import { RANDOM_TRANSITIONS } from "./transitions.js";
import { PARTICLES } from "./particles.js";

const POOL_OPTIONS = TRANSITIONS.filter(([k]) => RANDOM_TRANSITIONS.includes(k));
const particleName = (k) => (PARTICLES.find(([v]) => v === k) || [k, k])[1];

export class PresentationsPart {
  // ================================================================== PRESENTATIONS
  // Overview with own folders (like layouts); the editor is a page of its own (this.presId set).
  tab_presentations() {
    const pres = this.presId && this.data.presentations.find((p) => p.id === this.presId);
    if (pres) return this.presentationPage(pres);
    this.presId = null;
    this.dirtyCheck = null;
    const f = this.presFilter = this.presFilter || { folder: "", q: "" };
    if (f.folder && !this.folders("presentations", "").includes(f.folder)) f.folder = "";
    if (!["grid", "list"].includes(this.presView)) this.presView = "grid";
    const rerender = () => this.render();
    const openFolder = (path) => { f.folder = path; this.render(); };
    const C = "presentations", S = "";
    const openPres = (p) => { this.presId = p.id; this.render(); this.main.scrollTop = 0; };
    const newPres = async () => {
      const p = await this.save(C, { name: "Neue Präsentation", folder: f.folder, shuffle: false, default_duration: this.data.settings.default_duration, default_transition: "", slides: [] });
      openPres(p);
    };
    const folderMenu = (path) => [
      ["Öffnen", () => openFolder(path)],
      ["Neuer Unterordner …", async () => { const p = await this.newFolder(C, S, path); if (p) openFolder(p); }],
      ["Umbenennen …", async () => { const to = await this.renameFolder(C, S, path); if (to && (f.folder === path || f.folder.startsWith(path + "/"))) f.folder = to + f.folder.slice(path.length); this.render(); }],
      "-",
      ["Ordner löschen (Präsentationen bleiben)", async () => { if (await this.deleteFolder(C, S, path)) { if (f.folder === path || f.folder.startsWith(path + "/")) f.folder = this.folderParent(path); this.render(); } }, "danger"],
    ];
    // where a presentation is used (default, groups, TVs, time plans, events)
    const usage = (p) => {
      const u = [];
      for (const g of this.data.groups) {
        if (g.presentation_id === p.id) u.push("Gruppe " + g.name);
        else if ((g.pres_schedule || []).some((x) => x.presentation_id === p.id)) u.push("Gruppe " + g.name + " (Zeitplan)");
      }
      for (const d of this.data.displays) {
        if (d.presentation_id === p.id) u.push(d.name);
        else if ((d.pres_schedule || []).some((x) => x.presentation_id === p.id)) u.push(d.name + " (Zeitplan)");
      }
      const ev = this.data.events.filter((e) => e.presentation_id === p.id || (e.targets || []).some((r) => r.presentation_id === p.id)
        || (e.target_default || {}).presentation_id === p.id);
      if (ev.length) u.push(ev.length === 1 ? "Event " + ev[0].title : `${ev.length} Events`);
      return u;
    };
    const presMenu = (p) => [
      ["Bearbeiten", () => openPres(p)],
      ["Duplizieren", async () => { const c = clone(p); delete c.id; c.name += " (Kopie)"; await this.save(C, c); this.render(); }],
      ["In Ordner verschieben …", () => this.moveDialog(C, p, rerender)],
      ["Als globalen Standard setzen", async () => { await this.api("PUT", "/settings", { default_presentation_id: p.id }); await this.refresh(); }, "", p.id === this.data.settings.default_presentation_id],
      ["Alle Folien als PNG (ZIP)", () => this.exportPresentation(p)],
      "-",
      ["Löschen", async () => { if (await this.remove(C, p.id, p.name)) this.render(); }, "danger"],
    ];
    const firstItemLayout = this.data.layouts.find((l) => l.enabled !== false && (l.purpose || "item") === "item" && l.width >= l.height) || this.data.layouts[0];
    const q = () => f.q.trim().toLowerCase();
    const folderView = () => !q();
    const sorted = this.presSorted();
    const content = h("div");
    const dragEl = (el, p) => {
      el.draggable = true;
      el.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/x-signage-presentation", p.id); e.dataTransfer.effectAllowed = "move"; });
      return el;
    };
    const fill = () => {
      content.innerHTML = "";
      const fv = folderView();
      if (fv) {
        const crumbs = h("div", { class: "fcrumbs" });
        const crumb = (text, path) => {
          const cur = path === f.folder;
          const el = h("span", { class: "crumb" + (cur ? " cur" : ""), onclick: cur ? null : () => openFolder(path) }, text);
          if (!cur) this.folderDrop(el, C, S, path, rerender);
          if (path) withMenu(el, () => folderMenu(path));
          return el;
        };
        crumbs.appendChild(crumb("Präsentationen", ""));
        const parts = f.folder ? f.folder.split("/") : [];
        parts.forEach((name, i) => crumbs.append(h("span", { class: "sep" }, "›"), crumb(name, parts.slice(0, i + 1).join("/"))));
        content.appendChild(crumbs);
        const subs = this.subfolders(C, S, f.folder);
        if (subs.length) content.appendChild(h("div", { class: "ftiles" }, subs.map((p) => {
          const n = this.objsIn(C, S, p, true).length, nf = this.subfolders(C, S, p).length;
          return withMenu(this.folderDrop(h("div", { class: "ftile", title: "Öffnen – Präsentationen hierher ziehen = verschieben. Rechtsklick = Menü.", onclick: () => openFolder(p) },
            iconSvg(I.folder), h("div", { style: { minWidth: 0 } }, h("b", null, this.folderName(p)),
              h("small", null, [n ? `${n} Präsentation${n > 1 ? "en" : ""}` : "leer", nf ? `${nf} Ordner` : ""].filter(Boolean).join(" · ")))),
          C, S, p, rerender), () => folderMenu(p));
        })));
      }
      const list = sorted.filter((p) => (fv ? this.normFolder(p.folder) === f.folder : `${p.name || ""} ${p.folder || ""}`.toLowerCase().includes(q())));
      if (!list.length) {
        if (fv && this.subfolders(C, S, f.folder).length) return;
        content.appendChild(h("p", { class: "muted" }, !fv ? "Nichts gefunden."
          : f.folder ? "Dieser Ordner ist leer. Präsentationen hierher ziehen oder über Rechtsklick → „In Ordner verschieben …“ – oder mit „+ Neu“ direkt hier anlegen."
            : "Noch keine Präsentation – mit „+ Neu“ anlegen."));
        return;
      }
      const thumb = (p, style) => {
        const cv = h("canvas", { width: 384, height: 216, style: { width: "100%", aspectRatio: "16/9", background: "#000", borderRadius: "6px", display: "block", ...style } });
        const s = (p.slides || []).find((x) => x.enabled !== false);
        if (s) this.lazyDraw(cv, () => this.slideThumb(cv, s, firstItemLayout));
        return cv;
      };
      const meta = (p) => {
        const n = (p.slides || []).length, u = usage(p);
        return [`${n} Eintr${n === 1 ? "ag" : "äge"}${p.shuffle ? " · gemischt" : ""}`, u.length ? " · " + u.join(", ") : ""].join("");
      };
      if (this.presView === "grid") {
        const grid = h("div", { class: "grid", style: { gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))" } });
        for (const p of list) {
          grid.appendChild(dragEl(withMenu(h("div", { class: "card", style: { margin: 0, cursor: "pointer" }, onclick: () => openPres(p), title: "Klick = bearbeiten · Ziehen auf einen Ordner = verschieben · Rechtsklick = Menü" },
            thumb(p),
            h("div", { class: "row", style: { marginTop: "8px", alignItems: "flex-start" } },
              h("div", { class: "grow", style: { minWidth: 0 } },
                h("b", null, p.name),
                p.id === this.data.settings.default_presentation_id ? h("span", { class: "pill acc", style: { marginLeft: "6px" } }, "Standard") : null,
                h("div", { class: "muted", style: { fontSize: "12px" } }, meta(p)),
                p.folder && !fv ? h("div", { class: "fpath" }, ii(I.folder, { width: "13px", height: "13px", verticalAlign: "-2px", marginRight: "3px" }), this.folderLabel(p.folder)) : null),
              h("span", { onclick: (e) => e.stopPropagation() }, this.dotsMenu(() => presMenu(p), p.name, true)))), () => presMenu(p)), p));
        }
        content.appendChild(grid);
      } else {
        content.appendChild(this.smartTable("presentations", [
          { k: "preview", l: "Vorschau", hl: "", cell: (p) => thumb(p, { width: "96px", height: "54px" }) },
          { k: "name", l: "Name", fixed: true, sort: (p) => p.name || "", cell: (p) => [h("b", null, p.name),
            p.id === this.data.settings.default_presentation_id ? h("span", { class: "pill acc", style: { marginLeft: "6px" } }, "Standard") : null] },
          { k: "folder", l: "Ordner", sort: (p) => this.folderLabel(p.folder) || null, tdStyle: { fontSize: "12px", color: "var(--muted)" }, cell: (p) => this.folderLabel(p.folder) || "–" },
          { k: "slides", l: "Einträge", sort: (p) => (p.slides || []).length, cell: (p) => (p.slides || []).length },
          { k: "shuffle", l: "Gemischt", sort: (p) => (p.shuffle ? 0 : 1), cell: (p) => (p.shuffle ? "ja" : "–") },
          { k: "usage", l: "Verwendet von", sort: (p) => usage(p).join(", ") || null, tdStyle: { fontSize: "12px" }, cell: (p) => usage(p).join(", ") || h("span", { class: "muted" }, "–") },
        ], list, {
          tr: (p) => ({ style: { cursor: "pointer" }, onclick: (e) => { if (!e.target.closest("button,input,select")) openPres(p); } }),
          actions: (p) => [iconBtn(I.edit, "Bearbeiten", () => openPres(p)), this.dotsMenu(() => presMenu(p), p.name, true)],
          menu: (p) => presMenu(p),
          wrap: dragEl,
        }));
      }
    };
    fill();
    // ---------------------------------------------------------- navigator: folder tree
    const nav = h("div", { class: "card mnav" });
    const fopen = this.presFolderOpen = this.presFolderOpen || lsGet("signage_pres_folders_open", {});
    const root = this.folderDrop(h("div", { class: "mfolder" + (!f.folder && folderView() ? " on" : ""), title: "Präsentationen hierher ziehen = oberste Ebene", onclick: () => { f.q = ""; openFolder(""); } },
      iconSvg("M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z"), h("span", { class: "grow" }, "Alle Präsentationen"), h("span", { class: "cnt" }, this.data.presentations.length)), C, S, "", rerender);
    withMenu(root, () => [["Neuer Ordner …", async () => { const p = await this.newFolder(C, S, ""); if (p) openFolder(p); }]]);
    nav.append(h("div", { class: "mnav-h" }, "Ordner"), root);
    const tree = (parent, depth) => {
      for (const p of this.subfolders(C, S, parent)) {
        const hasKids = this.subfolders(C, S, p).length > 0;
        const isOpen = !!fopen[p] || f.folder.startsWith(p + "/");
        const chev = h("span", { class: "chev" + (isOpen ? " open" : "") + (hasKids ? "" : " none"), title: isOpen ? "Einklappen" : "Ausklappen",
          onclick: (e) => { e.stopPropagation(); if (isOpen) { delete fopen[p]; if (f.folder.startsWith(p + "/")) f.folder = p; } else fopen[p] = 1; lsSet("signage_pres_folders_open", fopen); this.render(); } }, iconSvg(I.chev));
        const el = h("div", { class: "mfolder fsub" + (folderView() && f.folder === p ? " on" : ""), style: { paddingLeft: `${10 + depth * 12}px` },
          title: "Präsentationen hierher ziehen = verschieben. Rechtsklick = Menü.", onclick: () => { f.q = ""; openFolder(p); } },
          chev, iconSvg(I.folder), h("span", { class: "grow fname", lang: "de" }, this.folderName(p)),
          h("span", { class: "cnt" }, this.objsIn(C, S, p, true).length));
        nav.appendChild(withMenu(this.folderDrop(el, C, S, p, rerender), () => folderMenu(p)));
        if (isOpen && hasKids) tree(p, depth + 1);
      }
    };
    tree("", 1);
    const viewBtns = h("span", { class: "seg" }, [["grid", "Raster", "M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z"], ["list", "Liste", "M3 5h2v2H3zm4 0h14v2H7zM3 11h2v2H3zm4 0h14v2H7zM3 17h2v2H3zm4 0h14v2H7z"]].map(([k, l, path]) =>
      h("button", { class: "vbtn" + (this.presView === k ? " on" : ""), title: l, onclick: () => { this.presView = k; this.render(); } }, iconSvg(path))));
    return h("div", { class: "mlayout wide" }, nav, h("div", { class: "card", style: { margin: 0 } },
      h("div", { class: "row", style: { marginBottom: "12px" } },
        h("h2", { class: "grow", style: { margin: 0 } }, f.folder ? this.folderName(f.folder) : "Präsentationen"),
        icoBtn(I.folderPlus, "Ordner", async () => { const p = await this.newFolder(C, S, f.folder); if (p) openFolder(p); }, "", "Neuer Ordner hier"),
        btn("+ Neu", newPres, "primary")),
      h("div", { class: "row", style: { marginBottom: "12px", gap: "8px" } },
        h("input", { type: "search", placeholder: "Suchen (Name, Ordner) …", value: f.q, style: { width: "240px" }, oninput: (e) => { f.q = e.target.value; fill(); } }),
        h("span", { class: "grow" }),
        h("span", { class: "muted", style: { fontSize: "12px" } }, "Klick = bearbeiten · Rechtsklick = Menü"),
        viewBtns),
      content));
  }

  // editor page of one presentation, with a way back to the overview
  presentationPage(pres) {
    const back = () => {
      if (this.isDirty() && !confirm("Ungespeicherte Änderungen verwerfen?")) return;
      this.dirtyCheck = null;
      this.presId = null;
      if (this.presFilter) this.presFilter.folder = this.normFolder(pres.folder);
      this.render();
    };
    const crumbs = h("div", { class: "fcrumbs", style: { margin: 0 } });
    const go = (path) => { if (this.isDirty() && !confirm("Ungespeicherte Änderungen verwerfen?")) return; this.dirtyCheck = null; this.presId = null; this.presFilter = { ...(this.presFilter || { q: "" }), folder: path, q: "" }; this.render(); };
    crumbs.appendChild(h("span", { class: "crumb", onclick: () => go("") }, "Präsentationen"));
    const parts = this.normFolder(pres.folder) ? this.normFolder(pres.folder).split("/") : [];
    parts.forEach((n, i) => crumbs.append(h("span", { class: "sep" }, "›"), h("span", { class: "crumb", onclick: () => go(parts.slice(0, i + 1).join("/")) }, n)));
    crumbs.append(h("span", { class: "sep" }, "›"), h("span", { class: "crumb cur" }, pres.name));
    return h("div", null,
      h("div", { class: "row", style: { marginBottom: "10px", gap: "8px" } },
        icoBtn(I.left, "Zurück", back, "", "Zurück zur Übersicht der Präsentationen"), crumbs),
      this.presentationEditor(clone(pres)));
  }

  presentationEditor(p) {
    p.slides = p.slides || [];
    const slidesBox = h("div", { class: "slides" });
    const origJson = JSON.stringify(p);
    const isDirty = () => JSON.stringify(p) !== origJson;
    this.dirtyCheck = isDirty;
    const saveBtn = btn("Speichern", async () => { await this.save("presentations", p); this.render(); }, "primary");
    const dirty = () => setDirty(saveBtn, isDirty());
    const firstItemLayout = this.data.layouts.find((l) => l.enabled !== false && (l.purpose || "item") === "item" && l.width >= l.height) || this.data.layouts[0];
    const newSlide = (o) => ({ id: Math.random().toString(36).slice(2, 10), layout_id: "", duration: null, transition: "", enabled: true, ...o });
    const add = (slides) => { p.slides.push(...slides); dirty(); renderSlides(); };

    const catItems = (s) => this.data.items.filter((i) => i.category === s.category && i.active !== false && (!s.only_with_image || i.image_id));
    const describe = (s) => {
      if (s.kind === "item") { const i = this.data.items.find((x) => x.id === s.item_id); return i ? ["Produkt", i.name + (i.active === false ? " (inaktiv)" : "")] : ["Produkt", "(gelöscht)"]; }
      if (s.kind === "category") {
        const n = catItems(s).length;
        return ["Kategorie (dynamisch)", `${this.catName(s.category) || "?"} – ${n} Produkte${s.only_with_image ? " mit Foto" : ""}`];
      }
      if (s.kind === "category_list") {
        const cats = this.listCats(s);
        const what = (s.categories || []).length ? cats.map((c) => c.name).join(", ") : s.item_type === "drink" ? "alle Getränke-Kategorien" : s.item_type === "food" ? "alle Speisen-Kategorien" : "alle Kategorien";
        if ((s.categories || []).length === 1) {
          const n = this.data.items.filter((i) => i.category === s.categories[0] && i.active !== false).length;
          return ["Kategorie als Liste", `${this.catName(s.categories[0]) || "?"} – ${n} Produkte`];
        }
        return ["Kategorie als Liste", `${what} – ${cats.length} Kategorie${cats.length === 1 ? "" : "n"}`];
      }
      if (s.kind === "media") { const m = this.mediaById(s.media_id); return [m && m.kind === "video" ? `Video ${fmtDur(m.duration)}` : "Plakat/Bild", m ? m.name : "(gelöscht)"]; }
      if (s.kind === "camera") return ["Kamera", (s.camera_entities || []).map((e) => this.camName(e)).join(", ")];
      if (s.kind === "layout") { const l = this.data.layouts.find((x) => x.id === s.layout_id); return ["Statische Folie", l ? l.name : "?"]; }
      return [s.kind, ""];
    };

    // copy settings of one slide to all others
    const applyAll = (src, what) => {
      for (const t of p.slides) {
        if (t === src) continue;
        if ((what === "layout" || what === "all") && ["item", "category"].includes(t.kind) && ["item", "category"].includes(src.kind)) t.layout_id = src.layout_id || "";
        if (what === "duration" || what === "all") t.duration = src.duration ?? null;
        if (what === "transition" || what === "all") { t.transition = src.transition || ""; t.transition_pool = [...(src.transition_pool || [])]; }
        if (what === "fx" || what === "all") { t.particles = src.particles || ""; t.particles_delay = src.particles_delay ?? null; }
        if (what === "enabled" || what === "all") t.enabled = src.enabled !== false;
      }
      dirty(); renderSlides(); this.toast("Für alle übernommen");
    };

    // Präsentation: Auswahl für „Zufällig“ und Layout-Ordner für die automatische Layoutauswahl
    const presFx = () => {
      if (!Array.isArray(p.transition_pool)) p.transition_pool = [];
      if (!Array.isArray(p.layout_folders)) p.layout_folders = [];
      const folders = [...new Set(["item", "highlight", "list"].flatMap((pu) => (this.layoutFolders ? this.layoutFolders(pu) : [])))].sort();
      const body = h("div", null,
        field("Standard-Übergang „Zufällig“: auf diese Übergänge beschränken (leer = alle zulassen)",
          multiCheck(p.transition_pool, POOL_OPTIONS, (v) => { p.transition_pool = v; dirty(); })),
        h("h4", null, "Layouts"),
        folders.length
          ? field("Zufällige Layouts nur aus diesen Ordnern (leer = alle normalen Layouts)",
            multiCheck(p.layout_folders, folders.map((f) => [f, f]), (v) => { p.layout_folders = v; dirty(); }))
          : h("p", { class: "muted" }, "Es gibt noch keine Layout-Ordner."),
        h("p", { class: "muted", style: { fontSize: "12px" } },
          "Liegt in den gewählten Ordnern kein passendes Layout für ein Produkt, wird wie gewohnt aus allen Layouts gewählt. Layouts mit der Einstellung „Nur in Präsentationen, die diesen Ordner wählen“ erscheinen nur hier."));
      modal(this.root, "Übergänge und Layouts", body, [["Fertig", (c) => c(), "primary"]]);
    };

    // Übergang „Zufällig“ einschränken und Partikeleffekt einer Folie
    const fxLabel = (s) => {
      const parts = [];
      if (s.particles) parts.push(particleName(s.particles));
      if ((s.transition_pool || []).length) parts.push(s.transition_pool.length + " Übergänge");
      return parts.join(" · ") || "Keine";
    };
    const slideFx = (s) => {
      if (!Array.isArray(s.transition_pool)) s.transition_pool = [];
      const body = h("div", null,
        field("Partikeleffekt", sel(s, "particles", PARTICLES, { onChange: dirty })),
        field("Partikel starten nach (s ab Beginn des Übergangs)", num(s, "particles_delay", { step: 0.1, min: 0, placeholder: "0", width: "90px", onChange: dirty })),
        h("p", { class: "muted", style: { fontSize: "12px", marginTop: "-4px" } },
          "Der Übergang bleibt wie eingestellt (auch „Standard“ oder „Zufällig“). Partikel an einzelnen Elementen werden im Layout-Editor bei der Ebene eingestellt."),
        field("Auf diese Übergänge beschränken (nur bei „Zufällig“ – leer = alle zulassen)",
          multiCheck(s.transition_pool, POOL_OPTIONS, (v) => { s.transition_pool = v; dirty(); })));
      modal(this.root, "Effekte der Folie", body, [["Fertig", (c) => { c(); renderSlides(); }, "primary"]]);
    };

    let dragIdx = null;
    const renderSlides = () => {
      slidesBox.innerHTML = "";
      p.slides.forEach((s, idx) => {
        const [kind, label] = describe(s);
        const cv = h("canvas", { width: 192, height: 108 });
        this.lazyDraw(cv, () => this.slideThumb(cv, s, firstItemLayout));
        const layOpts = [["", "Zufällig"], ...this.data.layouts.filter((l) => (s.kind === "category_list" ? l.purpose === "list" : !["static", "overlay", "list", "print"].includes(l.purpose))).map((l) => [l.id, l.name])];
        const moveTo = (to) => { if (to < 0 || to >= p.slides.length) return; const [m] = p.slides.splice(idx, 1); p.slides.splice(to, 0, m); dirty(); renderSlides(); };
        const menu = () => [
          ["Nach oben", () => moveTo(idx - 1), "", idx === 0],
          ["Nach unten", () => moveTo(idx + 1), "", idx === p.slides.length - 1],
          ["An den Anfang", () => moveTo(0), "", idx === 0],
          ["Ans Ende", () => moveTo(p.slides.length - 1), "", idx === p.slides.length - 1],
          "-",
          ["Für alle übernehmen: alle Einstellungen", () => applyAll(s, "all")],
          ["Für alle übernehmen: Layout", () => applyAll(s, "layout"), "", !["item", "category"].includes(s.kind)],
          ["Für alle übernehmen: Dauer", () => applyAll(s, "duration")],
          ["Für alle übernehmen: Übergang", () => applyAll(s, "transition")],
          ["Für alle übernehmen: Partikeleffekt", () => applyAll(s, "fx")],
          ["Für alle übernehmen: " + (s.enabled === false ? "Inaktiv" : "Aktiv"), () => applyAll(s, "enabled")],
          "-",
          ["Duplizieren", () => { p.slides.splice(idx + 1, 0, { ...clone(s), id: Math.random().toString(36).slice(2, 10) }); dirty(); renderSlides(); }],
          [s.enabled === false ? "Aktivieren" : "Deaktivieren", () => { s.enabled = s.enabled === false; dirty(); renderSlides(); }],
          s.kind === "item" ? ["Produkt bearbeiten", () => { const it = this.data.items.find((x) => x.id === s.item_id); if (it) this.editItem(it); }] : null,
          "-",
          ["Entfernen", () => { p.slides.splice(idx, 1); dirty(); renderSlides(); }, "danger"],
        ];
        const row = withMenu(h("div", { class: "slide" + (s.enabled === false ? " off" : ""), draggable: true },
          h("span", { class: "handle" }, iconSvg(I.drag)), cv,
          h("div", { class: "grow", style: { minWidth: "140px" } }, h("div", { class: "muted", style: { fontSize: "11px" } }, kind), h("b", null, label)),
          s.kind === "category" ? h("label", { class: "check", title: "Nur Produkte mit Foto zeigen" }, h("input", { type: "checkbox", checked: !!s.only_with_image,
            onchange: (e) => { s.only_with_image = e.target.checked; dirty(); renderSlides(); } }), "Nur mit Foto") : null,
          (s.kind === "item" || s.kind === "category" || s.kind === "category_list") ? field("Layout", sel(s, "layout_id", layOpts, { onChange: () => { dirty(); renderSlides(); } })) : null,
          s.kind === "media" ? field("Einpassen", sel(s, "fit", [["contain", "Ganz zeigen"], ["cover", "Füllen"]], { onChange: dirty })) : null,
          s.kind === "media" ? field("Hintergrund", sel(s, "background", [["#000000", "Schwarz"], ["blur", "Unscharf"], ["#ffffff", "Weiß"]], { onChange: dirty })) : null,
          field("Dauer (s)", num(s, "duration", { placeholder: s.kind === "media" && this.mediaById(s.media_id)?.kind === "video" ? "Video" : String(p.default_duration || this.data.settings.default_duration), width: "70px", onChange: dirty })),
          field("Übergang", sel(s, "transition", TRANSITIONS, { onChange: () => { dirty(); renderSlides(); } })),
          field("Effekte", btn(fxLabel(s), () => slideFx(s), "small" + (s.particles || (s.transition_pool || []).length ? " primary" : ""))),
          h("label", { class: "check", title: "Aktiv" }, h("input", { type: "checkbox", checked: s.enabled !== false,
            onchange: (e) => { s.enabled = e.target.checked; dirty(); e.target.closest(".slide").classList.toggle("off", !s.enabled); } })),
          iconBtn(I.up, "Nach oben", () => moveTo(idx - 1)),
          iconBtn(I.down, "Nach unten", () => moveTo(idx + 1)),
          iconBtn(I.del, "Entfernen", () => { p.slides.splice(idx, 1); dirty(); renderSlides(); }, "danger"),
          this.dotsMenu(menu, "Mehr", true)), menu);
        row.addEventListener("dragstart", (e) => { dragIdx = idx; e.dataTransfer.effectAllowed = "move"; });
        row.addEventListener("dragover", (e) => { e.preventDefault(); row.classList.add("dragover"); });
        row.addEventListener("dragleave", () => row.classList.remove("dragover"));
        row.addEventListener("drop", (e) => {
          e.preventDefault(); row.classList.remove("dragover");
          if (dragIdx === null || dragIdx === idx) return;
          const [m] = p.slides.splice(dragIdx, 1);
          p.slides.splice(idx, 0, m);
          dragIdx = null; dirty(); renderSlides();
        });
        slidesBox.appendChild(row);
      });
      if (!p.slides.length) slidesBox.appendChild(h("p", { class: "muted" }, "Noch leer – oben über „Produkte“, „Kategorie“ … Folien hinzufügen."));
    };
    renderSlides();

    // ---------------------------------------------------------- shuffle / sort
    const shuffle = () => {
      if (p.slides.length < 2) return;
      for (let i = p.slides.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [p.slides[i], p.slides[j]] = [p.slides[j], p.slides[i]];
      }
      dirty(); renderSlides();
    };
    // products and dynamic categories are sorted; posters, cameras and static slides keep their order at the end
    const sortBy = (what, dir) => {
      const itemOf = (s) => (s.kind === "item" ? this.data.items.find((x) => x.id === s.item_id) : null);
      const key = (s) => {
        if (s.kind === "category") return [0, this.catName(s.category) || "", ""];
        const i = itemOf(s);
        if (i) return [0, this.catName(i.category) || "", i.name || ""];
        return [1, "", ""];
      };
      const keyed = p.slides.map((s, idx) => ({ s, k: key(s), idx }));
      keyed.sort((a, b) => {
        if (a.k[0] !== b.k[0]) return a.k[0] - b.k[0];
        if (a.k[0] === 1) return a.idx - b.idx;
        const c = what === "category"
          ? (a.k[1].localeCompare(b.k[1], "de") || (a.s.kind === "category" ? -1 : b.s.kind === "category" ? 1 : 0) || a.k[2].localeCompare(b.k[2], "de"))
          : (a.k[2].localeCompare(b.k[2], "de") || a.k[1].localeCompare(b.k[1], "de"));
        return c * dir || a.idx - b.idx;
      });
      p.slides = keyed.map((x) => x.s);
      dirty(); renderSlides();
    };
    const sortSel = h("select", { class: "btn", title: "Sortieren", style: { width: "auto" }, onchange: (e) => {
      const v = e.target.value; e.target.value = "";
      if (v) { const [w, d] = v.split(":"); sortBy(w, Number(d)); }
    } }, h("option", { value: "" }, "Sortieren ▾"),
      h("option", { value: "category:1" }, "Nach Kategorie A → Z"), h("option", { value: "category:-1" }, "Nach Kategorie Z → A"),
      h("option", { value: "name:1" }, "Nach Produktname A → Z"), h("option", { value: "name:-1" }, "Nach Produktname Z → A"));

    // ---------------------------------------------------------- add dialogs
    const addProducts = () => {
      const pick = { item_ids: [] };
      modal(this.root, "Produkte hinzufügen", this.itemPickerTable(pick), [
        ["Abbrechen", (c) => c()],
        ["+ Hinzufügen", (c) => {
          const order = this.data.items.filter((i) => pick.item_ids.includes(i.id))
            .sort((a, b) => (this.catSort(a.category) - this.catSort(b.category)) || ((a.sort || 0) - (b.sort || 0)) || a.name.localeCompare(b.name, "de"));
          if (!order.length) { this.toast("Keine Produkte gewählt", true); return; }
          c(); add(order.map((i) => newSlide({ kind: "item", item_id: i.id })));
          this.toast(`${order.length} hinzugefügt – Speichern nicht vergessen`);
        }, "primary"],
      ], { wide: true });
    };
    const addCategory = () => {
      const cats = [...this.data.categories].sort((a, b) => (a.sort || 0) - (b.sort || 0));
      const st = { c: cats[0] ? cats[0].id : "", foto: false };
      modal(this.root, "Produkt-Kategorie hinzufügen (dynamisch)", h("div", null,
        field("Kategorie", sel(st, "c", cats.map((c) => [c.id, `${c.name} (${this.data.items.filter((i) => i.category === c.id && i.active !== false).length} aktive Produkte)`]))),
        h("label", { class: "check" }, h("input", { type: "checkbox", onchange: (e) => { st.foto = e.target.checked; } }), "Nur Produkte mit Foto"),
        h("p", { class: "muted", style: { fontSize: "12px" } }, "Alle aktiven Produkte der Kategorie werden gezeigt – neue oder deaktivierte Produkte werden automatisch berücksichtigt.")), [
        ["Abbrechen", (c) => c()],
        ["+ Hinzufügen", (c) => { if (!st.c) return; c(); add([newSlide({ kind: "category", category: st.c, ...(st.foto ? { only_with_image: true } : {}) })]); }, "primary"],
      ]);
    };
    const addList = () => {
      const cats = [...this.data.categories].sort((a, b) => (a.sort || 0) - (b.sort || 0));
      const st = { mode: "drink", categories: [], split: false };
      const lists = this.data.layouts.filter((l) => l.purpose === "list" && l.enabled !== false);
      const catBox = h("div");
      const draw = () => {
        catBox.innerHTML = "";
        if (st.mode === "pick") catBox.append(multiCheck(st.categories, cats.map((c) => [c.id, `${c.name} (${this.data.items.filter((i) => i.category === c.id && i.active !== false).length})`]), (v) => { st.categories = v; }));
      };
      draw();
      modal(this.root, "Kategorie als Liste hinzufügen", h("div", null,
        lists.length ? null : h("p", { style: { color: "var(--warning-color, #c77700)" } }, ii(I.warn), " Noch kein Layout mit Zweck „Kategorie-Liste“ – unter Layouts anlegen oder importieren, sonst wird nichts gezeigt."),
        field("Welche Kategorien", sel(st, "mode", [["drink", "Alle Getränke-Kategorien"], ["food", "Alle Speisen-Kategorien"], ["all", "Alle Kategorien"], ["pick", "Auswählen …"]], { onChange: draw })),
        catBox,
        h("div", { class: "multicheck", style: { margin: "8px 0" } }, check(st, "split", "Für jede Kategorie ein eigenes Element anlegen (eigene Dauer und eigenes Layout je Kategorie möglich)")),
        h("p", { class: "muted", style: { fontSize: "12px" } }, "Ohne Häkchen: ein Element für alle gewählten Kategorien – neue Kategorien kommen automatisch dazu. Pro Kategorie eine Folie mit allen aktiven Produkten als Liste – passen nicht alle hinein, wird auf mehrere Folien verteilt. Produkte ohne Foto sind hier kein Problem.")), [
        ["Abbrechen", (c) => c()],
        ["+ Hinzufügen", (c) => {
          if (st.mode === "pick" && !st.categories.length) { this.toast("Keine Kategorie gewählt", true); return; }
          const chosen = st.mode === "pick" ? cats.filter((x) => st.categories.includes(x.id))
            : this.listCats({ item_type: ["drink", "food"].includes(st.mode) ? st.mode : "" });
          if (st.split) {
            if (!chosen.length) { this.toast("Keine Kategorie mit aktiven Produkten", true); return; }
            c(); add(chosen.map((x) => newSlide({ kind: "category_list", categories: [x.id], item_type: "" })));
            this.toast(`${chosen.length} Elemente hinzugefügt – Speichern nicht vergessen`);
            return;
          }
          c(); add([newSlide({ kind: "category_list", categories: st.mode === "pick" ? chosen.map((x) => x.id) : [], item_type: ["drink", "food"].includes(st.mode) ? st.mode : "" })]);
        }, "primary"],
      ]);
    };
    const addMedia = async () => { const m = await this.pickMedia("poster", true); if (m) add([newSlide({ kind: "media", media_id: m.id, fit: "contain", background: "#000000" })]); };
    const addStatic = () => {
      const statics = this.data.layouts.filter((l) => l.purpose === "static");
      const body = h("div");
      const st = { folder: "", q: "" };
      const draw = () => {
        body.innerHTML = "";
        const q = st.q.trim().toLowerCase();
        const crumbs = h("div", { class: "fcrumbs" });
        const crumb = (text, path) => h("span", { class: "crumb" + (path === st.folder ? " cur" : ""), onclick: () => { st.folder = path; draw(); } }, text);
        crumbs.appendChild(crumb("Statisch / Plakat", ""));
        const parts = st.folder ? st.folder.split("/") : [];
        parts.forEach((n, i) => crumbs.append(h("span", { class: "sep" }, "›"), crumb(n, parts.slice(0, i + 1).join("/"))));
        const search = h("input", { type: "search", placeholder: "Suchen …", value: st.q, style: { width: "200px", marginLeft: "auto" },
          oninput: (e) => { st.q = e.target.value; const pos = e.target.selectionStart; draw(); const s2 = body.querySelector("input[type=search]"); s2.focus(); s2.setSelectionRange(pos, pos); } });
        body.appendChild(h("div", { class: "row", style: { marginBottom: "4px" } }, q ? h("span", { class: "muted" }, "Suche in allen Ordnern") : crumbs, search));
        if (!q) {
          const subs = this.layoutSubfolders("static", st.folder);
          if (subs.length) body.appendChild(h("div", { class: "ftiles" }, subs.map((p) => {
            const n = this.layoutsIn("static", p, true).length;
            return h("div", { class: "ftile", onclick: () => { st.folder = p; draw(); } }, iconSvg(I.folder),
              h("div", { style: { minWidth: 0 } }, h("b", null, this.folderName(p)), h("small", null, n ? `${n} Layout${n > 1 ? "s" : ""}` : "leer")));
          })));
        }
        const list = statics.filter((l) => (q ? `${l.name || ""} ${l.folder || ""}`.toLowerCase().includes(q) : this.normFolder(l.folder) === st.folder))
          .sort((x, y) => (x.name || "").localeCompare(y.name || "", "de", { sensitivity: "base", numeric: true }));
        const grid = h("div", { class: "grid", style: { gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))" } });
        for (const l of list) {
          const cv = h("canvas", { style: { width: "100%", background: "#000", borderRadius: "6px", aspectRatio: `${l.width}/${l.height}`, maxHeight: "180px", objectFit: "contain" } });
          this.lazyDraw(cv, () => this.thumb(cv, l, { restaurant: this.data.settings.restaurant_name }, 240));
          grid.appendChild(h("div", { class: "card", style: { margin: 0, cursor: "pointer" }, onclick: () => { dlg.close(); add([newSlide({ kind: "layout", layout_id: l.id })]); } },
            cv, h("b", null, l.name), q && l.folder ? h("div", { class: "fpath" }, this.folderLabel(l.folder)) : null));
        }
        if (list.length) body.appendChild(grid);
        else if (q) body.appendChild(h("p", { class: "muted" }, "Nichts gefunden."));
      };
      const dlg = modal(this.root, "Statische Folie hinzufügen", statics.length ? body
        : h("p", { class: "muted" }, "Noch keine Layouts mit Zweck „Statisch“ – unter Layouts anlegen (z. B. eine Happy-Hour-Folie)."), [["Abbrechen", (c) => c()]], { wide: true });
      if (statics.length) draw();
    };
    const addCamera = () => {
      const cams = (this.data.settings.cameras || []).filter((c) => c.entity_id);
      const chosen = new Set();
      const listBox = h("div", { class: "camlist" }, cams.map((c) => h("label", { class: "check camrow" },
        h("input", { type: "checkbox", onchange: (e) => (e.target.checked ? chosen.add(c.entity_id) : chosen.delete(c.entity_id)) }),
        h("span", null, h("b", null, this.camName(c.entity_id)), h("div", { class: "muted mono" }, c.entity_id)))));
      modal(this.root, "Kamera hinzufügen", h("div", null,
        cams.length ? listBox : h("p", { class: "muted" }, "Noch keine Kameras freigegeben – unter Einstellungen → Kameras hinzufügen."),
        cams.length ? h("p", { class: "muted", style: { fontSize: "12px" } }, "Mehrere Kameras werden als Kachelwand gezeigt.") : null), [
        ["Abbrechen", (c) => c()],
        ["+ Hinzufügen", (c) => {
          if (!chosen.size) { this.toast("Keine Kamera gewählt", true); return; }
          c(); add([newSlide({ kind: "camera", camera_entities: [...chosen], duration: 30 })]);
        }, "primary"],
      ]);
    };

    const SHUFFLE = "M14.83 13.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13M14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41z";
    const nameInp = h("input", { class: "titleinp", value: p.name || "", placeholder: "Name der Präsentation", oninput: (e) => { p.name = e.target.value; dirty(); } });
    return h("div", null,
      h("div", { class: "card" },
        h("div", { class: "row" },
          h("span", { class: "grow", style: { display: "flex" } }, nameInp),
          this.dotsMenu(() => [
            ["In Ordner verschieben …", () => {
              if (isDirty()) { this.toast("Bitte zuerst speichern", true); return; }
              this.moveDialog("presentations", this.data.presentations.find((x) => x.id === p.id) || p, () => this.render());
            }],
            ["Als globalen Standard setzen", async () => { await this.api("PUT", "/settings", { default_presentation_id: p.id }); await this.refresh(); }, "", p.id === this.data.settings.default_presentation_id],
            ["Alle Folien als PNG (ZIP)", () => this.exportPresentation(p)],
          ]),
          btn("Löschen", async () => { if (await this.remove("presentations", p.id, p.name)) { this.presId = null; this.render(); } }, "danger"),
          btn("Duplizieren", async () => {
            if (isDirty() && !(await confirmBox(this.root, "Ungespeicherte Änderungen werden nicht mitkopiert. Trotzdem duplizieren?"))) return;
            const c = clone(this.data.presentations.find((x) => x.id === p.id) || p); delete c.id; c.name += " (Kopie)";
            const r = await this.save("presentations", c); this.presId = r.id; this.render();
          }, "act-dup"),
          saveBtn),
        h("div", { class: "row", style: { marginTop: "12px" } },
          field("Standard-Dauer (s)", num(p, "default_duration", { width: "90px", onChange: dirty })),
          field("Standard-Übergang", sel(p, "default_transition", TRANSITIONS, { onChange: dirty })),
          field("Übergänge und Layouts", btn("Einstellen …", () => presFx(), "small")),
          h("span", { style: { paddingTop: "16px" } }, check(p, "shuffle", "Bei jedem Durchlauf zufällige Reihenfolge", { onChange: dirty })),
          h("span", { style: { paddingTop: "16px" } }, this.data.settings.video_mute
            ? h("span", { class: "muted", title: "Einstellungen → Präsentationen" }, "Videos: Ton global aus")
            : check(p, "mute", "Videos mit Ton", { invert: true, onChange: dirty })))),
      h("div", { class: "card" },
        h("div", { class: "row", style: { alignItems: "center" } },
          h("h2", { class: "grow", style: { margin: 0 } }, "Ablauf"),
          icoBtn(SHUFFLE, "Mischen", shuffle, "", "Reihenfolge einmalig zufällig mischen"),
          sortSel),
        h("div", { class: "row", style: { justifyContent: "flex-end", gap: "6px", margin: "10px 0 12px" } },
          btn("+ Produkte", addProducts, "primary small"),
          btn("+ Produkt-Kategorie (dynamisch)", addCategory, "primary small"),
          btn("+ Kategorie als Liste", addList, "primary small"),
          btn("+ Bild / Video", addMedia, "primary small"),
          btn("+ Statische Folie", addStatic, "primary small"),
          btn("+ Kamera", addCamera, "primary small")),
        slidesBox));
  }

  camName(entity) {
    const c = (this.data.settings.cameras || []).find((x) => x.entity_id === entity);
    const st = this._hass && this._hass.states[entity];
    return (c && c.name) || (st && st.attributes.friendly_name) || entity;
  }

  // categories shown by a "category as list" slide (sorted, only those with active products)
  listCats(s) {
    let cats = [...this.data.categories].sort((a, b) => (a.sort || 0) - (b.sort || 0) || String(a.name).localeCompare(String(b.name)));
    if ((s.categories || []).length) cats = cats.filter((c) => s.categories.includes(c.id));
    else if (s.item_type) cats = cats.filter((c) => (c.type || "food") === s.item_type);
    return cats.filter((c) => this.data.items.some((i) => i.category === c.id && i.active !== false));
  }

  // data of a list slide (first page) for thumbnails
  listFields(cat, thumbs = false) {
    const items = this.data.items.filter((i) => i.category === cat.id && i.active !== false)
      .sort((a, b) => (a.sort || 0) - (b.sort || 0) || String(a.name).localeCompare(String(b.name)));
    return { restaurant: this.data.settings.restaurant_name, name: cat.name, category: cat.name, category_description: cat.description || "",
      ...categoryFields(cat), name_en: categoryFields(cat).category_en, description_en: categoryFields(cat).category_description_en,
      description: cat.description || "", items: items.map((i) => this.itemFields(i, thumbs)), page: "", page_no: 1, page_count: 1 };
  }

  async slideThumb(cv, s, defLayout) {
    const ctx = cv.getContext("2d");
    const W = 3840, H = 2160, sc = cv.width / W;
    ctx.scale(sc, sc);
    if (s.kind === "media") { const m = this.mediaById(s.media_id); if (m) await renderMedia(ctx, W, H, this.thumbUrl(m), s.fit || "contain", s.background || "#000"); return; }
    if (s.kind === "camera") { ctx.fillStyle = "#223"; ctx.fillRect(0, 0, W, H); ctx.fillStyle = "#fff"; ctx.translate(W / 2 - 480, H / 2 - 480); ctx.scale(40, 40); ctx.fill(new Path2D(I.camera)); return; }
    let item = null;
    if (s.kind === "item") item = this.data.items.find((i) => i.id === s.item_id);
    if (s.kind === "category") item = this.data.items.find((i) => i.category === s.category && i.active !== false && (!s.only_with_image || i.image_id));
    if (s.kind === "category_list") {
      const lay = this.data.layouts.find((l) => l.id === s.layout_id) || this.data.layouts.find((l) => l.purpose === "list" && l.enabled !== false);
      const cat = this.listCats(s)[0];
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
      if (!lay || !cat) return;
      const f = Math.min(W / lay.width, H / lay.height);
      ctx.translate((W - lay.width * f) / 2, (H - lay.height * f) / 2);
      ctx.scale(f, f);
      await renderLayout(ctx, lay, this.listFields(cat, true), this.thumbMap());
      return;
    }
    const lay = this.data.layouts.find((l) => l.id === s.layout_id) || defLayout;
    if (!lay) return;
    const f = Math.min(W / lay.width, H / lay.height);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    ctx.translate((W - lay.width * f) / 2, (H - lay.height * f) / 2);
    ctx.scale(f, f);
    await renderLayout(ctx, lay, item ? this.itemFields(item, true) : { ...this.specialDayPreview(), restaurant: this.data.settings.restaurant_name }, this.thumbMap());
  }

  async exportPresentation(p) {
    const itemLayouts = this.data.layouts.filter((l) => !["static", "print", "overlay"].includes(l.purpose));
    const st = { layout: (itemLayouts[0] || {}).id || "" };
    modal(this.root, "Präsentation als PNG exportieren", h("div", null,
      h("p", null, "Für Folien mit „Zufällig“ wird dieses Layout verwendet:"),
      sel(st, "layout", itemLayouts.map((l) => [l.id, `${l.name} (${l.width}×${l.height})`]))), [
      ["Abbrechen", (c) => c()],
      ["Exportieren", async (c) => {
        c();
        this.toast("Rendere Folien …");
        const files = [];
        let n = 0;
        const pad = (x) => String(x).padStart(3, "0");
        const addCanvas = async (cv, name) => {
          const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
          files.push({ name: `${pad(++n)}_${name.replace(/[^\w\-äöüÄÖÜß ]+/g, "_")}.png`, data: new Uint8Array(await blob.arrayBuffer()) });
        };
        for (const s of p.slides) {
          if (s.enabled === false) continue;
          let items = [];
          if (s.kind === "item") items = this.data.items.filter((i) => i.id === s.item_id);
          if (s.kind === "category") items = this.data.items.filter((i) => i.category === s.category && i.active !== false && (!s.only_with_image || i.image_id));
          const lay = this.data.layouts.find((l) => l.id === (s.layout_id || st.layout));
          for (const i of items) if (lay) await addCanvas(await renderToCanvas(lay, this.itemFields(i), this.mediaMap(), 1), i.name);
          if (s.kind === "layout" && lay) await addCanvas(await renderToCanvas(this.data.layouts.find((l) => l.id === s.layout_id), { restaurant: this.data.settings.restaurant_name }, this.mediaMap(), 1), lay.name);
        }
        if (!files.length) { this.toast("Keine Folien", true); return; }
        this.download(makeZip(files), `${p.name}.zip`);
      }, "primary"],
    ]);
  }
}
