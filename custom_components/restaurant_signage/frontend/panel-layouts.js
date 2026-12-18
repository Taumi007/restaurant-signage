// Restaurant Signage – Admin-Panel: Layouts: Übersicht, Import/Export, Vorschaubilder.
// Methoden von SignagePanel (panel.js), dort per mixin() eingehängt – `this` ist das Panel.
import { h, clone, iconBtn, I, withMenu, ii, lsGet, lsSet, icoBtn, btn, sel, modal } from "./ui.js";
import { renderLayout, mirrorLayout } from "./render.js";
import { layoutEditor } from "./layout-editor.js";
import { printTemplates, toMm } from "./print-templates.js";
import { iconSvg } from "./panel-shared.js";
import { MEDIA_URL, ORIGINAL_URL } from "./urls.js";

export class LayoutsPart {
  tab_layouts() {
    const PURPOSE = { item: "Produkt", highlight: "Aktion", list: "Liste", static: "Statisch", overlay: "Overlay", print: "Druck" };
    const tagPills = (lay) => (lay.tags || []).map((t) => h("span", { class: "tag", style: { paddingRight: "10px", marginLeft: "4px", fontSize: "11px" } }, t));
    const VIEWS = [
      ["grid", "Raster", "M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z"],
      ["list", "Liste", "M3 5h2v2H3zm4 0h14v2H7zM3 11h2v2H3zm4 0h14v2H7zM3 17h2v2H3zm4 0h14v2H7z"],
    ];
    const f = this.layoutFilter = this.layoutFilter || { format: "", purpose: "", active: "", tag: "" };
    if (typeof f.folder !== "string") f.folder = "";
    if (typeof f.q !== "string") f.q = "";
    if (f.folder && (!f.purpose || !this.layoutFolders(f.purpose).includes(f.folder))) f.folder = "";
    const rerender = () => this.render();
    const openFolder = (path) => { f.folder = path; this.render(); };
    const folderMenu = (purpose, path) => [
      ["Öffnen", () => { f.purpose = purpose; f.tag = ""; openFolder(path); }],
      ["Neuer Unterordner …", async () => { const p = await this.newLayoutFolder(purpose, path); if (p) { f.purpose = purpose; f.tag = ""; openFolder(p); } }],
      ["Umbenennen …", async () => { const to = await this.renameLayoutFolder(purpose, path); if (to && (f.folder === path || f.folder.startsWith(path + "/"))) f.folder = to + f.folder.slice(path.length); this.render(); }],
      ["Exportieren …", () => this.exportLayouts(this.layoutsIn(purpose, path, true))],
      "-",
      ["Ordner löschen (Layouts bleiben)", async () => { if (await this.deleteLayoutFolder(purpose, path)) { if (f.folder === path || f.folder.startsWith(path + "/")) f.folder = this.folderParent(path); this.render(); } }, "danger"],
    ];
    if (!VIEWS.some(([k]) => k === this.layoutView)) this.layoutView = "grid";
    const fmtKey = (l) => `${l.width}x${l.height}${l.purpose === "print" ? "p" : ""}`;
    // sort: format (landscape first, larger first), then name A–Z
    const fmtRank = (l) => [(l.width >= l.height ? 0 : 1), -(l.width * l.height)];
    const sorted = [...this.data.layouts].sort((a, b) => {
      const ra = fmtRank(a), rb = fmtRank(b);
      return (ra[0] - rb[0]) || (ra[1] - rb[1]) || (a.name || "").localeCompare(b.name || "", "de", { sensitivity: "base" });
    });
    const formats = [];
    for (const l of sorted) if (!formats.some(([k]) => k === fmtKey(l))) formats.push([fmtKey(l), this.formatLabel(l.width, l.height, l.purpose)]);
    const sample = this.data.items.find((i) => i.image_id) || this.data.items[0];
    const content = h("div");
    const dup = async (lay) => { const c = clone(lay); delete c.id; c.name += " (Kopie)"; await this.save("layouts", c); this.render(); };
    const dupMirror = async (lay, axis) => {
      const c = clone(mirrorLayout(lay, axis)); delete c.id; delete c.mirrored;
      c.name += axis === "h" ? " (gespiegelt)" : " (gespiegelt oben/unten)";
      await this.save("layouts", c); this.render();
    };
    const layMenu = (lay) => [
      ["Bearbeiten", () => this.openLayout(lay)],
      ["Duplizieren", () => dup(lay)],
      ["Gespiegelte Kopie (links ↔ rechts)", () => dupMirror(lay, "h")],
      ["Gespiegelte Kopie (oben ↔ unten)", () => dupMirror(lay, "v")],
      ["In Ordner verschieben …", () => this.moveLayoutDialog(lay, rerender)],
      ["Exportieren …", () => this.exportLayouts([lay])],
      "-",
      [lay.enabled === false ? "Aktivieren (Zufallsauswahl)" : "Deaktivieren", async () => { await this.save("layouts", { id: lay.id, enabled: lay.enabled === false }); this.render(); }],
      ["Zweck: Produkt", async () => { await this.save("layouts", { id: lay.id, purpose: "item", folder: "" }); this.render(); }, "", (lay.purpose || "item") === "item"],
      ["Zweck: Aktion", async () => { await this.save("layouts", { id: lay.id, purpose: "highlight", folder: "" }); this.render(); }, "", lay.purpose === "highlight"],
      ["Zweck: Kategorie-Liste", async () => { await this.save("layouts", { id: lay.id, purpose: "list", folder: "" }); this.render(); }, "", lay.purpose === "list"],
      ["Zweck: Statisch", async () => { await this.save("layouts", { id: lay.id, purpose: "static", folder: "" }); this.render(); }, "", lay.purpose === "static"],
      ["Zweck: Overlay (Deko für Tags)", async () => { await this.save("layouts", { id: lay.id, purpose: "overlay", folder: "" }); this.render(); }, "", lay.purpose === "overlay"],
      ["Zweck: Druck-Layout (Druckkarten)", async () => { await this.save("layouts", { id: lay.id, purpose: "print", dpi: 1200, folder: "" }); this.render(); }, "", lay.purpose === "print"],
      "-",
      ["Löschen", () => this.remove("layouts", lay.id, lay.name), "danger"],
    ];
    const actions = (lay) => h("span", { style: { whiteSpace: "nowrap" } },
      iconBtn(I.edit, "Bearbeiten", () => this.openLayout(lay)),
      iconBtn(I.copy, "Duplizieren", () => dup(lay)),
      iconBtn(I.download, "Exportieren (mit Bildern und Schriften)", () => this.exportLayouts([lay])),
      iconBtn(I.del, "Löschen", () => this.remove("layouts", lay.id, lay.name), "danger"));
    let shown = [];
    const preview = (lay, width, style) => {
      const cv = h("canvas", { style: { borderRadius: "6px", background: "#000", aspectRatio: `${lay.width}/${lay.height}`, objectFit: "contain", ...style } });
      const listCat = () => this.data.categories.find((c) => sample && c.id === sample.category && this.listCats({ categories: [c.id] }).length)
        || this.listCats({ item_type: "drink" })[0] || this.listCats({})[0];
      this.lazyDraw(cv, () => this.thumb(cv, lay, lay.purpose === "list" && listCat() ? this.listFields(listCat(), true) : sample ? this.itemFields(sample, true) : {}, width));
      return cv;
    };
    const PURPOSES = [
      ["item", "Produkt-Layouts", "M8.1 13.34l2.83-2.83L3.91 3.5a4 4 0 000 5.66l4.19 4.18m6.78-1.81c1.53.71 3.68.21 5.27-1.38 1.91-1.91 2.28-4.65.81-6.12-1.46-1.46-4.2-1.1-6.12.81-1.59 1.59-2.09 3.74-1.38 5.27L3.7 19.87l1.41 1.41L12 14.41l6.88 6.88 1.41-1.41L13.41 13l1.47-1.47z"],
      ["highlight", "Aktions-Layouts", I.star],
      ["list", "Kategorie-Listen", "M3 5h2v2H3zm4 0h14v2H7zM3 11h2v2H3zm4 0h14v2H7zM3 17h2v2H3zm4 0h14v2H7z"],
      ["static", "Statisch / Plakat", I.image],
      ["overlay", "Overlays", "M12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27M12 18.54l-7.38-5.73L3 14.07l9 7 9-7-1.63-1.27L12 18.54z"],
      ["print", "Druck-Layouts", I.print],
    ];
    const ALL_ICON = "M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z", TAG_ICON = "M5.5 7A1.5 1.5 0 117 5.5 1.5 1.5 0 015.5 7m15.91 4.58l-9-9A2 2 0 0011 2H4a2 2 0 00-2 2v7a2 2 0 00.59 1.42l9 9A2 2 0 0013 22a2 2 0 001.41-.59l7-7A2 2 0 0022 13a2 2 0 00-.59-1.42z";
    const q = () => f.q.trim().toLowerCase();
    const folderView = () => !!f.purpose && !f.tag && !q();
    const fill = () => {
      content.innerHTML = "";
      const fv = folderView();
      if (fv) content.appendChild(folderHead());
      const list = shown = sorted.filter((l) => (!f.format || fmtKey(l) === f.format)
        && (!fv || this.normFolder(l.folder) === f.folder)
        && (!q() || `${l.name || ""} ${l.folder || ""}`.toLowerCase().includes(q()))
        && (!f.purpose || (l.purpose || "item") === f.purpose)
        && (!f.active || (f.active === "yes" ? l.enabled !== false : l.enabled === false))
        && (!f.tag || (f.tag === "__none" ? !(l.tags || []).length : this.tagMatch(l, [f.tag]))));
      if (!list.length) {
        if (fv && this.layoutSubfolders(f.purpose, f.folder).length) return;
        content.appendChild(h("p", { class: "muted" }, fv && f.folder && !this.layoutsIn(f.purpose, f.folder, true).length
          ? "Dieser Ordner ist leer. Layouts hierher ziehen (aus der Liste auf einen Ordner links oder oben) oder über Rechtsklick → „In Ordner verschieben …“."
          : "Keine Layouts für diesen Filter."));
        return;
      }
      // "Alle": grouped by purpose, otherwise one flat list
      const groups = f.purpose || f.tag ? [[null, list]]
        : PURPOSES.map(([k, label, ico]) => [[label, ico], list.filter((l) => (l.purpose || "item") === k)]).filter(([, g]) => g.length);
      const groupHead = (head, n) => h("h3", { class: "lgroup" }, iconSvg(head[1]), head[0], h("span", { class: "cnt" }, n));
      if (this.layoutView === "list" && groups[0][0]) {
        // one table (aligned columns) with a heading row per group
        content.appendChild(renderPart(list, groups, groupHead));
        return;
      }
      for (const [head, part] of groups) {
        if (head) content.appendChild(groupHead(head, part.length));
        content.appendChild(renderPart(part));
      }
    };
    // breadcrumb + sub folders of the open folder
    const folderHead = () => {
      const purpose = f.purpose;
      const label = PURPOSES.find(([k]) => k === purpose)[1];
      const crumbs = h("div", { class: "fcrumbs" });
      const crumb = (text, path) => {
        const cur = path === f.folder;
        const el = h("span", { class: "crumb" + (cur ? " cur" : ""), onclick: cur ? null : () => openFolder(path) }, text);
        if (!cur) this.layoutDrop(el, purpose, path, rerender);
        if (path) withMenu(el, () => folderMenu(purpose, path));
        return el;
      };
      crumbs.appendChild(crumb(label, ""));
      const parts = f.folder ? f.folder.split("/") : [];
      parts.forEach((name, i) => crumbs.append(h("span", { class: "sep" }, "›"), crumb(name, parts.slice(0, i + 1).join("/"))));
      const wrap = h("div", null, crumbs);
      const subs = this.layoutSubfolders(purpose, f.folder);
      if (subs.length) {
        const tiles = h("div", { class: "ftiles" });
        for (const p of subs) {
          const n = this.layoutsIn(purpose, p, true).length, nf = this.layoutSubfolders(purpose, p).length;
          tiles.appendChild(withMenu(this.layoutDrop(h("div", { class: "ftile", title: "Öffnen – Layouts hierher ziehen = verschieben. Rechtsklick = Menü.", onclick: () => openFolder(p) },
            iconSvg(I.folder), h("div", { style: { minWidth: 0 } }, h("b", null, this.folderName(p)),
              h("small", null, [n ? `${n} Layout${n > 1 ? "s" : ""}` : "leer", nf ? `${nf} Ordner` : ""].filter(Boolean).join(" · ")))),
          purpose, p, rerender), () => folderMenu(purpose, p)));
        }
        wrap.appendChild(tiles);
      }
      return wrap;
    };
    const renderPart = (list, groups, groupHead) => {
      const content = h("div", { class: "lpart" });
      if (this.layoutView === "grid") {
        const grid = h("div", { class: "grid", style: { gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))" } });
        for (const lay of list) {
          grid.appendChild(withMenu(h("div", { class: "card", style: { margin: 0, cursor: "pointer" }, ondblclick: () => this.openLayout(lay) },
            preview(lay, 300, { width: "100%", maxHeight: "300px" }),
            h("div", { class: "row", style: { marginTop: "8px" } },
              h("div", { class: "grow" }, h("b", null, lay.name), h("br"),
                h("span", { class: "muted", style: { fontSize: "12px" } }, `${this.formatLabel(lay.width, lay.height, lay.purpose)} · ${PURPOSE[lay.purpose || "item"]}${lay.enabled === false ? " · inaktiv" : ""}`), tagPills(lay),
                lay.folder && !folderView() ? h("div", { class: "fpath" }, ii(I.folder, { width: "13px", height: "13px", verticalAlign: "-2px", marginRight: "3px" }), this.folderLabel(lay.folder)) : null),
              actions(lay))), () => layMenu(lay)));
        }
        content.appendChild(grid);
      } else {
        const dragRow = (el, lay) => {
          el.draggable = true;
          el.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/x-signage-layout", lay.id); e.dataTransfer.effectAllowed = "move"; });
          return el;
        };
        content.appendChild(this.smartTable("layouts", [
          { k: "preview", l: "Vorschau", hl: "", cell: (lay) => preview(lay, 120, { height: "48px", width: "auto", display: "block" }) },
          { k: "name", l: "Name", fixed: true, sort: (lay) => lay.name || "", cell: (lay) => h("b", null, lay.name) },
          { k: "format", l: "Format", nowrap: true, sort: (lay) => [lay.width / lay.height, lay.width], cell: (lay) => this.formatLabel(lay.width, lay.height, lay.purpose) },
          { k: "purpose", l: "Zweck", sort: (lay) => PURPOSE[lay.purpose || "item"], cell: (lay) => PURPOSE[lay.purpose || "item"] },
          { k: "folder", l: "Ordner", sort: (lay) => this.folderLabel(lay.folder) || null, tdStyle: { fontSize: "12px", color: "var(--muted)" }, cell: (lay) => this.folderLabel(lay.folder) || "–" },
          { k: "tags", l: "Tags", sort: (lay) => (lay.tags || []).join(", ") || null, cell: (lay) => tagPills(lay) },
          { k: "enabled", l: "Aktiv", sort: (lay) => (lay.enabled === false ? 1 : 0),
            cell: (lay) => h("input", { type: "checkbox", checked: lay.enabled !== false, title: "Aktiv (wird in der Zufallsauswahl verwendet)",
              onchange: async (e) => { await this.save("layouts", { id: lay.id, enabled: e.target.checked }); } }) },
          { k: "weight", l: "Gewichtung", sort: (lay) => Number(lay.weight || 1), cell: (lay) => lay.weight || 1 },
          { k: "share", l: "Anteil", nowrap: true, sort: (lay) => { const sh = this.layoutShare(lay); return sh ? sh.pct : null; },
            cell: (lay) => {
              const sh = this.layoutShare(lay);
              return sh ? h("span", { title: sh.text + (sh.restricted ? " – eingeschränkt auf bestimmte Kategorien/Typen, dort entsprechend mehr" : "") },
                `${sh.pct} %${sh.restricted ? " *" : ""}`) : "–";
            } },
        ], list, {
          tr: (lay) => ({ class: lay.enabled === false ? "inactive" : "", ondblclick: () => this.openLayout(lay) }),
          actions: (lay) => actions(lay),
          menu: (lay) => layMenu(lay),
          wrap: dragRow,
          groups, groupHead,
        }));
      }
      [...content.querySelectorAll(":scope > .grid > .card")].forEach((el, i) => {
        el.draggable = true;
        el.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/x-signage-layout", list[i].id); e.dataTransfer.effectAllowed = "move"; });
      });
      return content;
    };
    fill();
    const viewBtns = h("span", { class: "seg" }, VIEWS.map(([k, l, path]) =>
      h("button", { class: "vbtn" + (this.layoutView === k ? " on" : ""), title: l, onclick: () => { this.layoutView = k; this.render(); } }, iconSvg(path))));
    // ---------------------------------------------------------- navigator (like the media folders)
    const nav = h("div", { class: "card mnav" });
    const navItem = (on, ico, label, n, onclick, purpose) => {
      const el = h("div", { class: "mfolder" + (on ? " on" : ""), onclick }, iconSvg(ico), h("span", { class: "grow" }, label), h("span", { class: "cnt" }, n));
      if (purpose) {
        el.title = "Layout hierher ziehen = Zweck ändern (oberste Ebene)";
        this.layoutDrop(el, purpose, "", rerender);
        withMenu(el, () => [["Neuer Ordner …", async () => { const p = await this.newLayoutFolder(purpose, ""); if (p) { f.purpose = purpose; f.tag = ""; openFolder(p); } }]]);
      }
      return el;
    };
    const pick = (purpose, tag) => { f.purpose = purpose; f.tag = tag; f.folder = ""; this.render(); };
    // folder tree below the selected purpose (open/closed remembered per browser)
    const fopen = this.layFolderOpen = this.layFolderOpen || lsGet("signage_layout_folders_open", {});
    const tree = (purpose, parent, depth) => {
      for (const p of this.layoutSubfolders(purpose, parent)) {
        const hasKids = this.layoutSubfolders(purpose, p).length > 0;
        const isOpen = !!fopen[purpose + ":" + p] || f.folder.startsWith(p + "/");
        const chev = h("span", { class: "chev" + (isOpen ? " open" : "") + (hasKids ? "" : " none"), title: isOpen ? "Einklappen" : "Ausklappen",
          onclick: (e) => { e.stopPropagation(); if (isOpen) { delete fopen[purpose + ":" + p]; if (f.folder.startsWith(p + "/")) f.folder = p; } else fopen[purpose + ":" + p] = 1; lsSet("signage_layout_folders_open", fopen); this.render(); } }, iconSvg(I.chev));
        const el = h("div", { class: "mfolder fsub" + (f.purpose === purpose && !f.tag && f.folder === p ? " on" : ""), style: { paddingLeft: `${10 + depth * 12}px` },
          title: "Layouts hierher ziehen = verschieben. Rechtsklick = Menü.", onclick: () => { f.purpose = purpose; f.tag = ""; openFolder(p); } },
          chev, iconSvg(I.folder), h("span", { class: "grow fname", lang: "de" }, this.folderName(p)),
          h("span", { class: "cnt" }, this.layoutsIn(purpose, p, true).length));
        nav.appendChild(withMenu(this.layoutDrop(el, purpose, p, rerender), () => folderMenu(purpose, p)));
        if (isOpen && hasKids) tree(purpose, p, depth + 1);
      }
    };
    nav.append(h("div", { class: "mnav-h" }, "Zweck"),
      navItem(!f.purpose && !f.tag, ALL_ICON, "Alle (gruppiert)", this.data.layouts.length, () => pick("", "")));
    for (const [k, label, ico] of PURPOSES) {
      nav.appendChild(navItem(f.purpose === k && !f.folder, ico, label, this.data.layouts.filter((l) => (l.purpose || "item") === k).length, () => pick(k, ""), k));
      if (f.purpose === k && !f.tag) tree(k, "", 1);
    }
    const tags = this.allTags().filter((t) => this.data.layouts.some((l) => this.tagMatch(l, [t])));
    if (tags.length) {
      nav.append(h("div", { class: "mnav-h", style: { marginTop: "14px" } }, "Tags"),
        navItem(f.tag === "__none", TAG_ICON, "Ohne Tag", this.data.layouts.filter((l) => !(l.tags || []).length).length, () => pick("", "__none")),
        ...tags.map((t) => navItem(f.tag === t, TAG_ICON, t, this.data.layouts.filter((l) => this.tagMatch(l, [t])).length, () => pick("", t))));
    }
    const title = f.tag ? (f.tag === "__none" ? "Layouts ohne Tag" : `Tag: ${f.tag}`)
      : f.purpose ? (f.folder ? this.folderName(f.folder) : PURPOSES.find(([k]) => k === f.purpose)[1]) : "Layouts";
    const inFolder = (purpose) => (f.purpose === purpose ? f.folder : "");
    return h("div", { class: "mlayout wide" }, nav, h("div", { class: "card", style: { margin: 0 } },
      h("div", { class: "row", style: { marginBottom: "12px" } },
        h("h2", { class: "grow", style: { margin: 0 } }, title),
        this.dotsMenu(() => [
          ["Angezeigte Layouts exportieren …", () => this.exportLayouts(shown)],
          ["Alle Layouts exportieren …", () => this.exportLayouts(sorted)],
          "-",
          ["Layouts importieren …", () => this.importLayouts()],
        ], "Import / Export"),
        f.purpose && !f.tag ? icoBtn(I.folderPlus, "Ordner", async () => { const p = await this.newLayoutFolder(f.purpose, f.folder); if (p) openFolder(p); }, "", "Neuer Ordner hier") : null,
        btn("+ Querformat", () => this.openLayout({ name: "Neues Layout", width: 3840, height: 2160, background: "#111111", purpose: f.purpose === "static" ? "static" : "item", folder: inFolder(f.purpose === "static" ? "static" : "item"), enabled: true, weight: 1, layers: [] }), "primary"),
        btn("+ Hochformat", () => this.openLayout({ name: "Neues Hochformat", width: 2160, height: 3840, background: "#111111", purpose: f.purpose === "static" ? "static" : "item", folder: inFolder(f.purpose === "static" ? "static" : "item"), enabled: true, weight: 1, layers: [] }), "primary"),
        btn("+ Overlay", () => this.openLayout({ name: "Neues Overlay", width: 3840, height: 2160, background: "", purpose: "overlay", folder: inFolder("overlay"), enabled: true, tags: [], layers: [] }), "primary"),
        btn("+ Druck-Layout", () => this.newPrintLayout(), "primary")),
      h("div", { class: "row", style: { marginBottom: "12px", gap: "8px" } },
        h("input", { type: "search", placeholder: "Suchen (Name, Ordner) …", value: f.q, style: { width: "220px" },
          oninput: (e) => { f.q = e.target.value; fill(); } }),
        sel(f, "format", [["", "Alle Formate"], ...formats], { onChange: fill }),
        sel(f, "active", [["", "Aktiv und inaktiv"], ["yes", "Nur aktive (Zufallsauswahl)"], ["no", "Nur inaktive"]], { onChange: fill }),
        h("span", { class: "grow" }),
        h("span", { class: "muted", style: { fontSize: "12px" } }, "Aktive Produkt-Layouts wechseln sich zufällig ab. Rechtsklick = Menü."),
        viewBtns),
      content));
  }

  // ------------------------------------------------------------------ layout export / import
  // File format: JSON with the layouts plus every image and font they use (base64), so a layout
  // can be moved to another Home Assistant without re-assigning anything.
  async exportLayouts(layouts) {
    if (!layouts.length) { this.toast("Keine Layouts", true); return; }
    const mediaIds = new Set(), families = new Set();
    for (const l of layouts) {
      if (l.background_media_id) mediaIds.add(l.background_media_id);
      for (const x of l.layers || []) {
        if (x.media_id) mediaIds.add(x.media_id);
        if (x.type === "text" && x.font_family) families.add(x.font_family);
        for (const c of x.type === "list" ? x.columns || [] : []) if (c.font_family) families.add(c.font_family);
      }
    }
    const name = layouts.length === 1 ? (layouts[0].name || "layout").replace(/[^\wäöüÄÖÜß -]+/g, "_") : `layouts-${layouts.length}`;
    await this.exportPack(layouts, [...mediaIds].map((id) => this.mediaById(id)).filter(Boolean),
      this.data.fonts.filter((x) => families.has(x.family)), `${name}.signage-layout.json`);
  }

  // Package file (JSON, base64): layouts + images (original files) + fonts. The same format is used for
  // pure media / font packages (layouts: []), imported via importLayouts().
  async exportPack(layouts, media, fonts, filename) {
    const toB64 = async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(url + ": " + r.status);
      const buf = new Uint8Array(await r.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return btoa(bin);
    };
    const out = { type: "restaurant-signage-layouts", version: 1, exported: new Date().toISOString(), layouts: clone(layouts), media: [], fonts: [] };
    if (media.length + fonts.length > 3) this.toast(`Packe ${[media.length ? `${media.length} Bild(er)` : "", fonts.length ? `${fonts.length} Schrift(en)` : ""].filter(Boolean).join(" und ")} …`);
    try {
      for (const m of media) {
        out.media.push({ id: m.id, name: m.name, kind: m.kind || "image", filename: m.filename || m.original, data: await toB64(`${ORIGINAL_URL}/${m.original}`) });
      }
      for (const f of fonts) {
        out.fonts.push({ family: f.family, weight: f.weight, style: f.style, filename: f.filename || f.file, data: await toB64(`${MEDIA_URL}/fonts/${f.file}`) });
      }
    } catch (e) { this.toast("Export fehlgeschlagen: " + e.message, true); return; }
    for (const l of out.layouts) delete l.id;
    this.download(new Blob([JSON.stringify(out)], { type: "application/json" }), filename);
  }

  async exportMedia(media, fonts, name) {
    if (!media.length && !fonts.length) { this.toast("Nichts zu exportieren", true); return; }
    await this.exportPack([], media, fonts, `${name.replace(/[^\wäöüÄÖÜß -]+/g, "_")}.signage-media.json`);
  }

  importLayouts() {
    const input = h("input", { type: "file", accept: ".json,application/json", multiple: true, style: { display: "none" } });
    input.onchange = async () => {
      let n = 0, nm = 0, nf = 0;
      for (const file of input.files) {
        try {
          const pack = JSON.parse(await file.text());
          if (pack.type !== "restaurant-signage-layouts" || !Array.isArray(pack.layouts)) throw new Error("keine Layout-Exportdatei");
          const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          // fonts: only add families that are missing here
          for (const f of pack.fonts || []) {
            if (this.data.fonts.some((x) => x.family === f.family && String(x.weight) === String(f.weight) && x.style === f.style)) continue;
            await this.upload([new File([fromB64(f.data)], f.filename || f.family + ".ttf")], "font", { family: f.family, weight: f.weight, style: f.style });
            nf++;
          }
          // images: upload and remember new ids
          const idMap = {};
          for (const m of pack.media || []) {
            const bytes = fromB64(m.data);
            const same = this.data.media.find((x) => x.name === m.name && x.orig_bytes === bytes.length);
            if (same) { idMap[m.id] = same.id; continue; } // already here (e.g. imported before)
            const [res] = await this.upload([new File([bytes], m.filename || m.name + ".png")], m.kind || "image", { name: m.name });
            if (res) { idMap[m.id] = res.id; nm++; }
          }
          for (const l of pack.layouts) {
            const lay = clone(l);
            delete lay.id;
            if (lay.background_media_id) lay.background_media_id = idMap[lay.background_media_id] || "";
            for (const x of lay.layers || []) if (x.media_id) x.media_id = idMap[x.media_id] || "";
            if (this.data.layouts.some((x) => x.name === lay.name)) lay.name += " (Import)";
            await this.api("POST", "/c/layouts", lay);
            n++;
          }
        } catch (e) { this.toast(`${file.name}: ${e.message}`, true); }
      }
      input.remove();
      await this.refresh();
      const parts = [n ? `${n} Layout(s)` : "", nm ? `${nm} Bild(er)` : "", nf ? `${nf} Schrift(en)` : ""].filter(Boolean);
      this.toast(parts.length ? parts.join(", ") + " importiert" : "Nichts Neues – alles schon vorhanden");
    };
    this.root.appendChild(input);
    input.click();
  }

  async thumb(canvas, layout, data, width) {
    const scale = width / layout.width;
    canvas.width = Math.round(layout.width * scale);
    canvas.height = Math.round(layout.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    await renderLayout(ctx, layout, data, this.thumbMap(), { placeholders: true });
  }

  /** Neues Druck-Layout (1200 dpi) aus einer Vorlage – Vorschau mit einem Produkt mit Foto. */
  newPrintLayout() {
    const fams = new Set(this.data.fonts.map((f) => f.family));
    const font = fams.has("Frutiger LT Std") ? "Frutiger LT Std" : "sans-serif";
    const tpls = printTemplates(font);
    const sample = this.data.items.find((i) => i.image_id && i.description) || this.data.items.find((i) => i.image_id) || this.data.items[0];
    const grid = h("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))", gap: "12px" } });
    let close = () => {};
    for (const [, label, make] of tpls) {
      const lay = make();
      const cv = h("canvas", { style: { width: "100%", aspectRatio: `${lay.width}/${lay.height}`, maxHeight: "240px", objectFit: "contain", background: "#eee", borderRadius: "4px" } });
      this.lazyDraw(cv, () => this.thumb(cv, lay, sample ? this.itemFields(sample, true) : {}, 400));
      grid.appendChild(h("button", { class: "card", style: { margin: 0, padding: "8px", cursor: "pointer", textAlign: "left", display: "flex", flexDirection: "column", gap: "6px" },
        onclick: () => { close(); this.openLayout(make()); } },
      cv, h("b", { style: { fontSize: "13px" } }, label),
      h("span", { class: "muted", style: { fontSize: "12px" } }, `${String(toMm(lay.width)).replace(".", ",")} × ${String(toMm(lay.height)).replace(".", ",")} mm`)));
    }
    close = modal(this.root, "Neues Druck-Layout", h("div", null,
      h("p", { class: "muted", style: { marginTop: 0 } }, "Druck-Layouts werden in 1200 dpi gestaltet und im Druckkarten-Editor über den Block „Signage-Layout“ verwendet. Halbierte DIN-Blätter haben dasselbe Seitenverhältnis – z. B. lassen sich 4 Produkte im Raster aus „DIN quer · 1 Produkt“ zusammensetzen."),
      grid), [["Abbrechen", (c) => c()]], { wide: true }).close;
  }

  openLayout(lay) {
    this.closeEditor();
    this.main.innerHTML = "";
    this.editor = layoutEditor(this, lay, {
      onSave: async (l) => { const res = await this.save("layouts", l); l.id = res.id; },
      onClose: () => { this.closeEditor(); this.render(); },
    });
    this.main.appendChild(this.editor);
  }
}
