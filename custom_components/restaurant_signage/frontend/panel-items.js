// Restaurant Signage – Admin-Panel: Speisekarte: Produkte, Kategorien, Preise, Allergene, CSV.
// Methoden von SignagePanel (panel.js), dort per mixin() eingehängt – `this` ist das Panel.
import { h, ii, I, fmtDate, lsGet, lsSet, iconBtn, withMenu, clone, text, sel, icoBtn, btn, field, modal, setDirty, num, fmtBytes, check, confirmBox } from "./ui.js";
import { renderToCanvas } from "./render.js";
import { PRICE_FROM, num_, priceHist } from "./prices.js";
import { openPhotoEditor } from "./photo-editor.js";
import { plannedPrices, parseAllergens, ALLERGENS, iconSvg, formatAllergens, todayIso, priceAt, syncPrice, isoDate, setPriceEntry, parseCsv } from "./panel-shared.js";

export class ItemsPart {
  // ================================================================== ITEMS
  // food/drink: the product's own type, else that of its category
  itemType(i) {
    const c = this.data.categories.find((x) => x.id === i.category);
    return i.type || (c && c.type) || "food";
  }

  tab_items() {
    const f = this.itemFilter;
    const FKEYS = ["planned", "tags", "badges", "allergens", "photos", "english"];
    for (const k of FKEYS) if (!Array.isArray(f[k])) f[k] = [];
    // planned price changes: one option per date (valid_from in the future), "__none" = nothing planned
    const plannedKeys = (i) => { const d = plannedPrices(i).map((e) => e.valid_from); return d.length ? d : ["__none"]; };
    const hasPhoto = (i) => !!(i.image_id && this.mediaById(i.image_id));
    const tagsOf = (i) => String(i.tags || "").split(/[,;]/).map((t) => t.trim()).filter(Boolean);
    const badgeOf = (i) => String(i.badge || "").trim();
    // English: complete when name and every filled German text (description, long text) has a translation
    const enState = (i) => (i.name_en && (!i.description || i.description_en) && (!i.long_description || i.long_description_en) ? "yes" : "no");
    const allergenKeys = (i) => {
      const a = parseAllergens(i.allergens);
      if (a.codes.length || a.extra.length) return [...a.codes, ...a.extra];
      return [i.allergens_none ? "__none" : "__unset"];
    };
    const ci = (a, b) => a.localeCompare(b, "de", { sensitivity: "base" });

    // ---------------------------------------------------------------- columns (remembered on this PC)
    const priceCell = (i, key, labelKey) => h("div", null,
      this.inline(
        h("div", { class: key === "price2" && !i.price2 ? "muted" : "" }, i[key] || i[key] === 0 ? (i.price_from ? PRICE_FROM.de + " " : "") + this.formatPrice(i[key]) : "–"),
        { kind: "price", value: i[key], onSave: (v) => this.saveField("items", i.id, { [key]: v }) }),
      i[labelKey] ? h("div", { class: "muted", style: { fontSize: "11px", lineHeight: "1.2" } }, i[labelKey]) : null);
    // geplante Preisänderung direkt in der jeweiligen Preisspalte
    const schedIn = (i, k) => plannedPrices(i).filter((e) => num_(e[k]) !== null).map((e) => h("div", null, h("span", { class: "sched", style: { marginLeft: 0 }, title: "Geplante Preisänderung" + (e.label ? " – " + e.label : "") },
      ii(I.clock), `ab ${fmtDate(e.valid_from).slice(0, 6)}: ${this.formatPrice(e[k])}`)));
    const dm = (v) => (v ? v.slice(8, 10).replace(/^0/, "") + "." + v.slice(5, 7).replace(/^0/, "") + "." + v.slice(2, 4) : "…");
    const whereOf = (i) => [i.show_on === "tv" ? "nur TV" : i.show_on === "print" ? "nur Druck" : "", i.no_list ? "nicht auf Speisekarte" : "", i.featured ? "hervorgehoben" : "",
      ...(i.seasons || []).filter((r) => r && (r.from || r.to)).map((r) => `${dm(r.from)}–${dm(r.to)}`)].filter(Boolean).join(" · ");
    const COLS = [
      { k: "photo", l: "Foto", sort: (i) => (hasPhoto(i) ? 0 : 1),
        cell: (i) => { const m = this.mediaById(i.image_id); return m ? this.thumbImg(m, { class: "thumb" }) : h("div", { class: "thumb" }); } },
      { k: "name", l: "Name", fixed: true, sort: (i) => i.name || "",
        cell: (i) => [
          this.inline(h("b", null, i.name), { value: i.name, onSave: (v) => this.saveField("items", i.id, { name: v }) }),
          cols.includes("price") ? null : plannedPrices(i).map((e) => h("span", { class: "sched", title: "Geplante Preisänderung" + (e.label ? " – " + e.label : "") },
            ii(I.clock), `ab ${fmtDate(e.valid_from).slice(0, 6)}: ${this.formatPrice(e.price)}${num_(e.price2) !== null ? " / " + this.formatPrice(e.price2) : ""}`)),
          cols.includes("description") ? null : h("div", { class: "muted", style: { fontSize: "12px" } }, (i.description || "").slice(0, 80))] },
      { k: "description", l: "Beschreibung", sort: (i) => i.description || "", cell: (i) => h("div", { class: "muted", style: { fontSize: "13px", maxWidth: "320px" } }, i.description || "") },
      { k: "name_en", l: "Name (EN)", sort: (i) => i.name_en || null,
        cell: (i) => this.inline(h("div", { class: i.name_en ? "" : "muted" }, i.name_en || "–"), { value: i.name_en || "", onSave: (v) => this.saveField("items", i.id, { name_en: v }) }) },
      { k: "description_en", l: "Beschreibung (EN)", sort: (i) => i.description_en || null, cell: (i) => h("div", { class: "muted", style: { fontSize: "13px", maxWidth: "320px" } }, i.description_en || "") },
      { k: "origin", l: "Herkunft", sort: (i) => i.origin || null, cell: (i) => h("div", { class: "muted", style: { fontSize: "13px", maxWidth: "240px" } }, i.origin || "") },
      { k: "long_description", l: "Langtext", sort: (i) => i.long_description || null,
        cell: (i) => h("div", { class: "muted", title: i.long_description || "", style: { fontSize: "13px", maxWidth: "320px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, i.long_description || "") },
      { k: "category", l: "Kategorie", sort: (i) => [this.catSort(i.category), i.sort || 0],
        cell: (i) => this.inline(h("div", null, this.catName(i.category) || "–"), { kind: "select", value: i.category || "",
          options: [["", "– ohne –"], ...[...this.data.categories].sort((a, b) => (a.sort || 0) - (b.sort || 0)).map((c) => [c.id, c.name])],
          onSave: (v) => this.saveField("items", i.id, { category: v }) }) },
      { k: "type", l: "Typ", sort: (i) => this.itemType(i), cell: (i) => (this.itemType(i) === "drink" ? "Getränk" : "Speise") },
      { k: "price", l: "Preis", nowrap: true, sort: (i) => num_(i.price), cell: (i) => [priceCell(i, "price", "price_label"), schedIn(i, "price")] },
      { k: "price2", l: "2. Preis", nowrap: true, sort: (i) => num_(i.price2), cell: (i) => [priceCell(i, "price2", "price2_label"), schedIn(i, "price2")] },
      { k: "allergens", l: "Allergene", sort: (i) => { const a = parseAllergens(i.allergens); return a.codes.length || a.extra.length ? a.text : i.allergens_none ? "-" : null; },
        cell: (i) => {
          const a = parseAllergens(i.allergens);
          const txt = a.codes.length || a.extra.length ? a.text : i.allergens_none ? "–" : "";
          const el = h("div", { class: "allg", title: a.codes.map((c) => `${c} – ${ALLERGENS[c]}`).join("\n") || (i.allergens_none ? "Enthält keine Allergene" : "Nicht gesetzt") }, txt);
          el.addEventListener("dblclick", (e) => { e.stopPropagation(); this.allergenPopover(el, i); });
          return el;
        } },
      { k: "tags", l: "Tags", sort: (i) => tagsOf(i).join(", ") || null, cell: (i) => tagsOf(i).map((t) => this.tagPill(t, { paddingRight: "10px", marginRight: "4px", fontSize: "11px" })) },
      { k: "badge", l: "Badge", sort: (i) => badgeOf(i) || null, cell: (i) => (badgeOf(i) ? h("span", { class: "badge-pill" }, badgeOf(i)) : "") },
      { k: "sort", l: "Sortierung", sort: (i) => num_(i.sort), cell: (i) => (i.sort ?? "") },
      { k: "where", l: "Wo & wann", sort: (i) => whereOf(i) || null, cell: (i) => whereOf(i) },
      { k: "active", l: "Aktiv", sort: (i) => (i.active === false ? 1 : 0),
        cell: (i) => h("input", { type: "checkbox", checked: i.active !== false, onchange: (e) => this.save("items", { id: i.id, active: e.target.checked }) }) },
    ];
    const DEFAULT_COLS = ["photo", "name", "category", "price", "price2", "allergens", "tags", "badge", "where", "active"];
    let cols = lsGet("signage_item_cols", DEFAULT_COLS).filter((k) => COLS.some((c) => c.k === k));
    // 1.27.0b3: "2. Preis" is shown by default – add it once to column sets saved before
    if (lsGet("signage_item_cols_v", 0) < 2) {
      if (!cols.includes("price2")) cols.splice(cols.includes("price") ? cols.indexOf("price") + 1 : cols.length, 0, "price2");
      lsSet("signage_item_cols", cols); lsSet("signage_item_cols_v", 2);
    }
    if (!cols.includes("name")) cols.unshift("name");
    let sortBy = lsGet("signage_item_sort", { k: "", dir: 1 });

    // ---------------------------------------------------------------- filtering
    const matches = (i, skip) => {
      const q = f.q.toLowerCase();
      if (f.type && this.itemType(i) !== f.type) return false;
      if (f.category && (f.category === "__none" ? this.data.categories.some((c) => c.id === i.category) : i.category !== f.category)) return false;
      if (f.active && (f.active === "yes" ? i.active === false : i.active !== false)) return false;
      if (q && !`${i.name} ${i.description} ${i.origin || ""} ${i.long_description || ""} ${i.name_en || ""} ${i.description_en || ""} ${i.tags || ""} ${i.badge || ""}`.toLowerCase().includes(q)) return false;
      if (skip !== "tags" && f.tags.length && !tagsOf(i).some((t) => f.tags.includes(t))) return false;
      if (skip !== "badges" && f.badges.length && !f.badges.includes(badgeOf(i) || "__none")) return false;
      if (skip !== "allergens" && f.allergens.length && !allergenKeys(i).some((a) => f.allergens.includes(a))) return false;
      if (skip !== "photos" && f.photos.length && !f.photos.includes(hasPhoto(i) ? "yes" : "no")) return false;
      if (skip !== "english" && f.english.length && !f.english.includes(enState(i))) return false;
      if (skip !== "planned" && f.planned.length && !plannedKeys(i).some((d) => f.planned.includes(d))) return false;
      return true;
    };
    const defaultOrder = (a, b) => (this.catSort(a.category) - this.catSort(b.category)) || ((a.sort || 0) - (b.sort || 0)) || ci(a.name, b.name);
    const cmp = (x, y) => {
      if (x === null || x === undefined || x === "") return (y === null || y === undefined || y === "") ? 0 : 1; // empty always last
      if (y === null || y === undefined || y === "") return -1;
      if (Array.isArray(x)) { for (let n = 0; n < x.length; n++) { const r = cmp(x[n], y[n]); if (r) return r; } return 0; }
      return typeof x === "number" ? x - y : ci(String(x), String(y));
    };

    // ---------------------------------------------------------------- table
    const listBox = h("div", { class: "tblwrap" });
    const countInfo = h("span", { class: "muted", style: { fontSize: "13px" } });
    const renderList = () => {
      listBox.innerHTML = "";
      let items = this.data.items.filter((i) => matches(i)).sort(defaultOrder);
      const sc = sortBy.k && COLS.find((c) => c.k === sortBy.k);
      if (sc) items = items.sort((a, b) => { const va = sc.sort(a), vb = sc.sort(b); const empty = (v) => v === null || v === undefined || v === ""; if (empty(va) || empty(vb)) return cmp(va, vb); return cmp(va, vb) * sortBy.dir; });
      countInfo.textContent = `${items.length} von ${this.data.items.length} Produkten`;
      const shown = COLS.filter((c) => cols.includes(c.k));
      // Sortieren per Ziehen: in einer Kategorie und ohne Spaltensortierung; danach 10, 20, 30 … neu nummeriert
      const canDrag = !!f.category && !sortBy.k;
      const inCat = (i) => f.category === "__none" ? !i.category : i.category === f.category;
      let dragId = null;
      const moveItem = async (fromId, toId, after) => {
        const arr = this.data.items.filter(inCat).sort(defaultOrder);
        const from = arr.findIndex((x) => x.id === fromId);
        if (from < 0 || fromId === toId) return;
        const [m] = arr.splice(from, 1);
        let to = toId === null ? (after ? arr.length : 0) : arr.findIndex((x) => x.id === toId) + (after ? 1 : 0);
        arr.splice(Math.max(0, to), 0, m);
        const changed = arr.map((x, n) => ({ x, sort: (n + 1) * 10 })).filter(({ x, sort }) => x.sort !== sort).map(({ x, sort }) => ({ id: x.id, sort }));
        if (!changed.length) return;
        try { await this.api("POST", "/c/items", changed); } catch (e) { this.toast(e.message, true); }
        await this.refresh();
      };
      const dragRow = (tr, i) => {
        if (!canDrag) return tr;
        tr.classList.add("dragrow"); tr.draggable = true;
        tr.addEventListener("dragstart", (e) => { dragId = i.id; e.dataTransfer.effectAllowed = "move"; tr.classList.add("dragging"); });
        tr.addEventListener("dragend", () => tr.classList.remove("dragging"));
        const below = (e) => e.clientY > tr.getBoundingClientRect().top + tr.offsetHeight / 2;
        tr.addEventListener("dragover", (e) => { e.preventDefault(); const b = below(e); tr.classList.toggle("drop-above", !b); tr.classList.toggle("drop-below", b); });
        tr.addEventListener("dragleave", () => tr.classList.remove("drop-above", "drop-below"));
        tr.addEventListener("drop", (e) => { e.preventDefault(); const b = below(e); tr.classList.remove("drop-above", "drop-below"); if (dragId) moveItem(dragId, i.id, b); dragId = null; });
        return tr;
      };
      const th = (c) => h("th", { class: "sortable" + (sortBy.k === c.k ? " on" : ""), title: "Klicken zum Sortieren",
        onclick: () => {
          sortBy = sortBy.k !== c.k ? { k: c.k, dir: 1 } : sortBy.dir === 1 ? { k: c.k, dir: -1 } : { k: "", dir: 1 };
          lsSet("signage_item_sort", sortBy); renderList();
        } }, c.l, sortBy.k === c.k ? h("span", { class: "sarr" }, iconSvg(sortBy.dir === 1 ? I.up : I.down)) : null);
      listBox.appendChild(h("table", { class: "itemtab" },
        h("tr", null, canDrag ? h("th", { style: { width: "1%" } }) : null, shown.map(th), h("th", { class: "colpick" }, iconBtn(COLS_ICON, "Spalten ein-/ausblenden", (e) => colPicker(e.currentTarget)))),
        items.map((i) => withMenu(dragRow(h("tr", { class: i.active === false ? "inactive" : "", ondblclick: () => this.editItem(i) },
          canDrag ? h("td", { class: "handle", title: "Ziehen zum Sortieren" }, iconSvg(I.drag)) : null,
          shown.map((c) => h("td", { style: c.nowrap ? { whiteSpace: "nowrap" } : null }, c.cell(i))),
          h("td", { style: { whiteSpace: "nowrap" } },
            iconBtn(I.edit, "Bearbeiten", () => this.editItem(i)),
            iconBtn(I.copy, "Duplizieren", () => this.editItem({ ...clone(i), id: undefined, name: i.name + " (Kopie)" })),
            iconBtn(I.download, "Plakat als PNG", () => this.exportItemPng(i)),
            iconBtn(I.del, "Löschen", () => this.remove("items", i.id, i.name), "danger"))), i), () => {
          const m = this.mediaById(i.image_id);
          return [
            ["Bearbeiten", () => this.editItem(i)],
            ["Duplizieren", () => this.editItem({ ...clone(i), id: undefined, name: i.name + " (Kopie)" })],
            [i.active === false ? "Aktivieren" : "Deaktivieren (ausverkauft)", async () => { await this.save("items", { id: i.id, active: i.active === false }); this.render(); }],
            ["Allergene setzen …", (e) => this.allergenPopover(null, i)],
            canDrag ? "-" : null,
            canDrag ? ["Ganz nach oben", () => moveItem(i.id, null, false)] : null,
            canDrag ? ["Ganz nach unten", () => moveItem(i.id, null, true)] : null,
            "-",
            ["Plakat als PNG", () => this.exportItemPng(i)],
            m ? ["Foto bearbeiten / zuschneiden", async () => { if (await openPhotoEditor(this, m)) this.refresh(); }] : null,
            "-",
            ["Löschen", () => this.remove("items", i.id, i.name), "danger"],
          ];
        }))));
      if (!items.length) listBox.appendChild(h("p", { class: "muted" }, "Keine Produkte für diese Auswahl."));
      else if (!canDrag) listBox.appendChild(h("p", { class: "muted", style: { fontSize: "12px" } }, f.category ? "Zum Sortieren per Ziehen die Spaltensortierung aufheben (Spaltenkopf klicken, bis kein Pfeil mehr steht)." : "Reihenfolge ändern: links eine Kategorie wählen, dann Produkte am Griff ziehen."));
    };
    const COLS_ICON = "M3 5v14h18V5H3m2 2h4v10H5V7m6 0h2v10h-2V7m4 0h4v10h-4V7z";
    const colPicker = (anchor) => {
      const old = this.root.querySelector(".colpop"); if (old) { old.remove(); return; }
      const pop = h("div", { class: "colpop card" }, h("div", { class: "mnav-h" }, "Spalten"),
        COLS.filter((c) => !c.fixed).map((c) => h("label", { class: "fchk" },
          h("input", { type: "checkbox", checked: cols.includes(c.k), onchange: (e) => {
            cols = e.target.checked ? COLS.map((x) => x.k).filter((k) => k === c.k || cols.includes(k)) : cols.filter((k) => k !== c.k);
            lsSet("signage_item_cols", cols); renderList();
          } }), h("span", { class: "grow" }, c.l))),
        h("button", { class: "linkbtn", onclick: () => { cols = [...DEFAULT_COLS]; lsSet("signage_item_cols", cols); pop.remove(); renderList(); } }, "Standard wiederherstellen"));
      const r = anchor.getBoundingClientRect(), hr = this.root.host.getBoundingClientRect();
      pop.style.top = `${r.bottom - hr.top + 4}px`; pop.style.right = `${hr.right - r.right}px`;
      this.root.appendChild(pop);
      const close = (e) => { if (!e.composedPath().includes(pop) && !e.composedPath().includes(anchor)) { pop.remove(); window.removeEventListener("pointerdown", close, true); } };
      setTimeout(() => window.addEventListener("pointerdown", close, true));
    };

    // ---------------------------------------------------------------- navigator
    const nav = h("div", { class: "card mnav" });
    const open = this.itemNavOpen = this.itemNavOpen || lsGet("signage_item_nav_open", {});
    const count = (pred) => this.data.items.filter(pred).length;
    const pick = (type, category) => { f.type = type; f.category = category; this.render(); };
    const TYPE_ICON = { food: "M8.1 13.34l2.83-2.83L3.91 3.5a4 4 0 000 5.66l4.19 4.18m6.78-1.81c1.53.71 3.68.21 5.27-1.38 1.91-1.91 2.28-4.65.81-6.12-1.46-1.46-4.2-1.1-6.12.81-1.59 1.59-2.09 3.74-1.38 5.27L3.7 19.87l1.41 1.41L12 14.41l6.88 6.88 1.41-1.41L13.41 13l1.47-1.47z",
      drink: "M7.5 7l-2-2h13l-2 2M11 13v6H6v2h12v-2h-5v-6l8-8V3H3v2l8 8z" };
    nav.append(h("div", { class: "mnav-h" }, "Typ"),
      h("div", { class: "mfolder" + (!f.type && !f.category ? " on" : ""), onclick: () => pick("", "") },
        iconSvg("M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z"), h("span", { class: "grow" }, "Alle Produkte"), h("span", { class: "cnt" }, this.data.items.length)));
    const sortedCats = [...this.data.categories].sort((a, b) => (a.sort || 0) - (b.sort || 0));
    for (const [type, label] of [["food", "Speisen"], ["drink", "Getränke"]]) {
      const cats = sortedCats.filter((c) => (c.type || "food") === type);
      const isOpen = !!open[type];
      const chev = h("span", { class: "chev" + (isOpen ? " open" : ""), title: isOpen ? "Einklappen" : "Ausklappen",
        onclick: (e) => { e.stopPropagation(); open[type] = !isOpen; lsSet("signage_item_nav_open", open); this.render(); } }, iconSvg(I.chev));
      nav.append(h("div", { class: "mfolder" + (f.type === type && !f.category ? " on" : ""), onclick: () => pick(type, "") },
        chev, iconSvg(TYPE_ICON[type]), h("span", { class: "grow" }, label), h("span", { class: "cnt" }, count((i) => this.itemType(i) === type))));
      if (isOpen) for (const c of cats) nav.append(h("div", { class: "mfolder sub" + (f.category === c.id ? " on" : ""), onclick: () => pick("", c.id) },
        h("span", { class: "grow" }, c.name), h("span", { class: "cnt" }, count((i) => i.category === c.id))));
    }
    const noCat = count((i) => !this.data.categories.some((c) => c.id === i.category));
    if (noCat) nav.append(h("div", { class: "mfolder" + (f.category === "__none" ? " on" : ""), onclick: () => pick("", "__none") },
      iconSvg(I.warn), h("span", { class: "grow" }, "Ohne Kategorie"), h("span", { class: "cnt" }, noCat)));

    // combinable filters: OR within a group, AND between groups (counts respect the other groups)
    const group = (key, title, options) => {
      if (!options.length) return null;
      const sel = f[key];
      const box = h("div", { class: "fgroup" }, options.map(([v, l, hint]) => {
        const n = this.data.items.filter((i) => matches(i, key) && ({ tags: () => tagsOf(i).includes(v), badges: () => (badgeOf(i) || "__none") === v,
          allergens: () => allergenKeys(i).includes(v), photos: () => (hasPhoto(i) ? "yes" : "no") === v, english: () => enState(i) === v,
          planned: () => plannedKeys(i).includes(v) })[key]()).length;
        return h("label", { class: "fchk" + (n ? "" : " zero"), title: hint || "" },
          h("input", { type: "checkbox", checked: sel.includes(v), onchange: (e) => {
            f[key] = e.target.checked ? [...sel, v] : sel.filter((x) => x !== v); this.render(); } }),
          h("span", { class: "grow" }, l), h("span", { class: "cnt" }, n));
      }));
      return [h("div", { class: "mnav-h fhead" }, h("span", { class: "grow" }, title),
        sel.length ? h("button", { class: "linkbtn", onclick: () => { f[key] = []; this.render(); } }, "zurücksetzen") : null), box];
    };
    const allTags = [...new Set(this.data.items.flatMap(tagsOf))].sort(ci);
    const allBadges = [...new Set(this.data.items.map(badgeOf).filter(Boolean))].sort(ci);
    const extraAllergens = [...new Set(this.data.items.flatMap((i) => parseAllergens(i.allergens).extra))].sort(ci);
    const plannedDates = [...new Map(this.data.items.flatMap((i) => plannedPrices(i)).map((e) => [e.valid_from, e.label || ""])).entries()].sort((a, b) => a[0].localeCompare(b[0]));
    f.planned = f.planned.filter((d) => d === "__none" || plannedDates.some(([x]) => x === d)); // past dates drop out
    const anyFilter = FKEYS.some((k) => f[k].length);
    nav.append(h("div", { class: "mnav-h fhead", style: { marginTop: "16px" } }, h("span", { class: "grow" }, "Filter"),
      anyFilter ? h("button", { class: "linkbtn", onclick: () => { for (const k of FKEYS) f[k] = []; this.render(); } }, "alle zurücksetzen") : null));
    nav.append(...[
      plannedDates.length ? group("planned", "Preisänderung vorgemerkt", [...plannedDates.map(([d, l]) => [d, `ab ${fmtDate(d)}${l ? " – " + l : ""}`, "Produkte mit geplantem Preis ab diesem Tag"]),
        ["__none", "keine geplant"]]) : null,
      group("tags", "Tags", allTags.map((t) => [t, t])),
      group("badges", "Badges", [...allBadges.map((b) => [b, b]), ["__none", "keine"]]),
      group("allergens", "Allergene", [...Object.entries(ALLERGENS).map(([c, n]) => [c, `${c} – ${n}`]), ...extraAllergens.map((x) => [x, x]),
        ["__none", "keine (geprüft)", "Produkt enthält nachweislich keine Allergene"], ["__unset", "nicht gesetzt", "Allergene wurden noch nicht eingetragen"]]),
      group("photos", "Foto", [["yes", "Mit Foto"], ["no", "Ohne Foto"]]),
      group("english", "Englisch", [["yes", "übersetzt", "Name und alle Texte haben eine englische Fassung"], ["no", "Übersetzung fehlt", "Name, Beschreibung oder Langtext ohne englische Fassung"]]),
    ].flat().filter(Boolean));

    // ---------------------------------------------------------------- page
    const tab = ["cats", "prices"].includes(this.itemsTab) ? this.itemsTab : "items";
    const tabBar = h("div", { class: "subtabs" },
      [["items", "Speisen & Getränke"], ["cats", "Kategorien"], ["prices", "Preise ändern"]].map(([k, l]) =>
        h("button", { class: tab === k ? "on" : "", onclick: () => { this.itemsTab = k; this.render(); } }, l)));
    const head = null;
    if (tab === "cats") return this.categoriesCard(head, tabBar);
    if (tab === "prices") return this.pricesCard(head, tabBar);
    const title = f.category ? (f.category === "__none" ? "Ohne Kategorie" : this.catName(f.category)) : f.type === "drink" ? "Getränke" : f.type === "food" ? "Speisen" : "Alle Produkte";
    const wrap = h("div", { style: { minWidth: 0 } },
      h("div", { class: "row", style: { margin: "0 0 12px" } },
        h("h3", { style: { margin: 0 } }, title), countInfo,
        h("span", { class: "grow" }),
        h("span", { style: { minWidth: "220px" } }, text(f, "q", { placeholder: "Suchen…", onChange: renderList })),
        sel(f, "active", [["", "Aktiv und inaktiv"], ["yes", "Nur aktive"], ["no", "Nur inaktive (ausverkauft)"]], { onChange: renderList }),
        icoBtn(I.globe, "Englisch (KI) …", () => this.translateDialog(), "", "Fehlende englische Texte per KI vorschlagen lassen und prüfen"),
        btn("+ Produkt", () => this.editItem({ type: f.type || (f.category && (this.data.categories.find((c) => c.id === f.category) || {}).type) || "food", active: true, category: f.category === "__none" ? "" : f.category || "" }), "primary")),
      listBox);
    renderList();
    nav.classList.remove("card");
    nav.classList.add("mnav-in");
    return h("div", { class: "card", style: { margin: 0 } }, head, tabBar, h("div", { class: "mlayout" }, nav, wrap));
  }

  // allergens in the product dialog: summary line, expands to the check list
  allergenField(it) {
    const a = parseAllergens(it.allergens);
    const st = { codes: new Set(a.codes), extra: a.extra.join(", ") };
    const sync = () => { it.allergens = formatAllergens([...st.codes], st.extra); if (it.allergens) it.allergens_none = false; summary.textContent = summaryText(); };
    const summaryText = () => (it.allergens ? it.allergens : it.allergens_none ? "Enthält keine Allergene" : "Nicht gesetzt");
    const summary = h("span", { class: "muted" }, "");
    const boxes = Object.entries(ALLERGENS).map(([c, n]) => {
      const cb = h("input", { type: "checkbox", checked: st.codes.has(c), onchange: (e) => { e.target.checked ? st.codes.add(c) : st.codes.delete(c); if (e.target.checked) noneBox.checked = false; sync(); } });
      return h("label", { class: "fchk" }, cb, h("span", null, `${c} – ${n}`));
    });
    const noneBox = h("input", { type: "checkbox", checked: !!it.allergens_none && !it.allergens, onchange: (e) => {
      it.allergens_none = e.target.checked;
      if (e.target.checked) { st.codes.clear(); st.extra = ""; extraInput.value = ""; boxes.forEach((b) => (b.querySelector("input").checked = false)); }
      sync();
    } });
    const extraInput = text(st, "extra", { placeholder: "Weitere Angaben, z. B. Spuren von Nüssen", onChange: sync });
    const body = h("div", { style: { display: "none", marginTop: "6px" } },
      h("label", { class: "fchk", style: { fontWeight: 500 } }, noneBox, h("span", null, "Enthält keine Allergene")),
      h("div", { class: "allgrid" }, boxes), extraInput);
    const toggle = h("button", { class: "linkbtn", type: "button", onclick: () => { const o = body.style.display === "none"; body.style.display = o ? "" : "none"; toggle.textContent = o ? "zuklappen" : "bearbeiten"; } }, "bearbeiten");
    summary.textContent = summaryText();
    return h("div", { class: "field" }, h("span", { class: "lbl" }, "Allergene"), h("div", { class: "row", style: { gap: "10px" } }, summary, toggle), body);
  }

  // allergen check list (table double click / context menu): codes + "enthält keine"
  allergenPopover(anchor, item) {
    const a = parseAllergens(item.allergens);
    const st = { codes: new Set(a.codes), none: !!item.allergens_none && !a.codes.length && !a.extra.length };
    const boxes = Object.entries(ALLERGENS).map(([c, n]) => h("label", { class: "fchk" },
      h("input", { type: "checkbox", checked: st.codes.has(c), onchange: (e) => { e.target.checked ? st.codes.add(c) : st.codes.delete(c); if (e.target.checked) { st.none = false; noneBox.checked = false; } } }),
      h("span", null, `${c} – ${n}`)));
    const noneBox = h("input", { type: "checkbox", checked: st.none, onchange: (e) => { st.none = e.target.checked; if (st.none) { st.codes.clear(); boxes.forEach((b) => (b.querySelector("input").checked = false)); } } });
    const extra = { v: a.extra.join(", ") };
    const content = h("div", null,
      h("label", { class: "fchk", style: { fontWeight: 500, marginBottom: "8px" } }, noneBox, h("span", null, "Enthält keine Allergene")),
      h("div", { class: "allgrid" }, boxes),
      field("Weitere Angaben (optional)", text(extra, "v", { placeholder: "z. B. Spuren von Nüssen" })));
    modal(this.root, `Allergene: ${item.name}`, content, [
      ["Abbrechen", (close) => close()],
      ["Speichern", async (close) => {
        const txt = formatAllergens([...st.codes], extra.v);
        await this.save("items", { id: item.id, allergens: txt, allergens_none: !txt && st.none });
        close(); this.render();
      }, "primary"],
    ]);
  }

  /**
   * Inline editing: double click on el turns it into an input/select.
   * Enter or leaving the field saves via onSave(value) (may be async), Esc cancels.
   * kind: "text" | "price" | "select" (options: [[value, label]]).
   */
  inline(el, { kind = "text", value, options = [], onSave, title = "Doppelklick zum Bearbeiten" }) {
    el.classList.add("inl");
    el.title = title;
    el.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      if (el.querySelector(".inl-edit")) return;
      const prev = [...el.childNodes];
      let done = false;
      const input = kind === "select"
        ? h("select", { class: "inl-edit" }, options.map(([v, l]) => h("option", { value: v }, l)))
        : h("input", { class: "inl-edit", type: "text", inputmode: kind === "price" ? "decimal" : "text" });
      input.value = kind === "price" ? (value === null || value === undefined ? "" : String(value).replace(".", this.data.settings.decimal_separator || ",")) : (value ?? "");
      const restore = () => { el.innerHTML = ""; el.append(...prev); };
      const finish = async (save) => {
        if (done) return;
        done = true;
        if (!save) { restore(); return; }
        let v = input.value;
        if (kind === "price") {
          v = v.trim() === "" ? null : Number(v.replace(/\s/g, "").replace(",", "."));
          if (v !== null && isNaN(v)) { this.toast("Ungültiger Preis", true); restore(); return; }
        } else if (kind === "text") {
          v = v.trim();
          if (!v) { restore(); return; }
        }
        if (v === value || (kind === "select" && String(v) === String(value))) { restore(); return; }
        try { await onSave(v); } catch (err) { this.toast(err.message, true); restore(); }
      };
      input.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") { ev.preventDefault(); finish(true); }
        else if (ev.key === "Escape") { ev.preventDefault(); finish(false); }
      });
      input.addEventListener("blur", () => finish(true));
      if (kind === "select") input.addEventListener("change", () => finish(true));
      input.addEventListener("click", (ev) => ev.stopPropagation());
      el.innerHTML = "";
      el.appendChild(input);
      input.focus();
      if (input.select) input.select();
    });
    return el;
  }

  async saveField(coll, id, patch) {
    await this.save(coll, { id, ...patch });
    this.render();
  }

  // ================================================================== PRICE VERSIONS
  pricesCard(head, tabBar) {
    const plannedIn = (i, k) => plannedPrices(i, todayIso()).filter((e) => num_(e[k]) !== null).map((e) => h("div", null, h("span", { class: "sched", style: { marginLeft: 0 }, title: "Geplante Preisänderung" + (e.label ? " – " + e.label : "") },
      ii(I.clock), `ab ${fmtDate(e.valid_from).slice(0, 6)}: ${this.formatPrice(e[k])}`)));
    const f = this.priceFilter = this.priceFilter || { q: "", type: "", category: "" };
    const edits = this.priceEdits = this.priceEdits || {}; // {item_id: {price, price2}} as typed
    const today = todayIso();
    const saveBtn = btn("Neue Preise übernehmen …", () => this.applyPricesDialog(), "primary act-save");
    const changes = () => this.data.items.filter((i) => {
      const e = edits[i.id]; if (!e) return false;
      const cur = priceAt(i, today);
      return (e.price !== undefined && e.price !== null && e.price !== cur.price) || (e.price2 !== undefined && e.price2 !== null && e.price2 !== cur.price2);
    });
    this.dirtyCheck = () => changes().length > 0;
    const info = h("span", { class: "muted", style: { fontSize: "13px" } });
    const refreshState = () => { const n = changes().length; setDirty(saveBtn, n > 0); saveBtn.disabled = !n; info.textContent = n ? `${n} Produkt(e) mit neuen Preisen · leere Felder bleiben unverändert` : "Neue Preise eintragen – leere Felder bleiben unverändert. Enter springt ins nächste Feld."; };
    const dec = Number(this.data.settings.decimals ?? 2);
    const fmtIn = (v) => (v === null || v === undefined ? "" : Number(v).toFixed(dec).replace(".", this.data.settings.decimal_separator || ","));
    const diffTxt = (cur, nv) => {
      if (nv === null || nv === undefined || cur === null || !cur || nv === cur) return "";
      const d = ((nv - cur) / cur) * 100;
      return h("span", { class: d > 0 ? "up" : "dn" }, `${d > 0 ? "+" : ""}${d.toFixed(1).replace(".", ",")} %`);
    };
    const listBox = h("div");
    const draw = () => {
      listBox.innerHTML = "";
      const q = f.q.toLowerCase();
      const items = this.data.items
        .filter((i) => (!f.category || i.category === f.category) && (!f.type || this.itemType(i) === f.type) && (!q || i.name.toLowerCase().includes(q)))
        .sort((a, b) => (this.catSort(a.category) - this.catSort(b.category)) || ((a.sort || 0) - (b.sort || 0)) || a.name.localeCompare(b.name, "de"));
      // sortable headers (like the product table); empty values always last
      if (!this.priceSort) this.priceSort = lsGet("signage_price_sort", null);
      const ps = this.priceSort || { k: "", dir: 1 };
      const SK = {
        name: (i) => i.name || "", cat: (i) => [this.catSort(i.category), i.sort || 0],
        price: (i) => priceAt(i, today).price, price2: (i) => priceAt(i, today).price2,
        np: (i) => (edits[i.id] || {}).price ?? null, np2: (i) => (edits[i.id] || {}).price2 ?? null,
      };
      if (ps.k && SK[ps.k]) {
        const emp = (v) => v === null || v === undefined || v === "";
        const c = (x, y) => (Array.isArray(x) ? (x[0] - y[0]) || (x[1] - y[1]) : typeof x === "number" ? x - y : String(x).localeCompare(String(y), "de", { sensitivity: "base" }));
        items.sort((a, b) => { const x = SK[ps.k](a), y = SK[ps.k](b); if (emp(x) || emp(y)) return emp(x) ? (emp(y) ? 0 : 1) : -1; return c(x, y) * ps.dir; });
      }
      const HEAD = [["Produkt", "name"], ["Kategorie", "cat"], ["Preis aktuell", "price"], ["Neuer Preis", "np"], [""], ["2. Preis aktuell", "price2"], ["Neuer 2. Preis", "np2"], [""]];
      const inputs = [];
      const cell = (i, key, cur) => {
        const e = edits[i.id] || {};
        const diff = h("td", { class: "diff" }, diffTxt(cur, e[key]));
        const inp = h("input", { class: "newp" + (e[key] !== undefined && e[key] !== null && e[key] !== cur ? " chg" : ""), inputmode: "decimal",
          value: fmtIn(e[key]), placeholder: cur === null ? "–" : fmtIn(cur),
          oninput: (ev) => {
            const v = ev.target.value.trim() === "" ? null : Number(ev.target.value.replace(/\s/g, "").replace(",", "."));
            edits[i.id] = { ...(edits[i.id] || {}), [key]: v === null || isNaN(v) ? null : v };
            ev.target.classList.toggle("chg", v !== null && !isNaN(v) && v !== cur);
            diff.innerHTML = ""; const d = diffTxt(cur, edits[i.id][key]); if (d) diff.appendChild(d);
            refreshState();
          },
          onkeydown: (ev) => { if (ev.key === "Enter") { ev.preventDefault(); const k = inputs.indexOf(ev.target); if (inputs[k + 1]) inputs[k + 1].focus(); } } });
        inputs.push(inp);
        return [h("td", null, inp), diff];
      };
      listBox.appendChild(h("table", { class: "pricetab itemtab" },
        h("tr", null, HEAD.map(([t, k]) => (k ? h("th", { class: "sortable" + (ps.k === k ? " on" : ""), title: "Klicken zum Sortieren", onclick: () => {
          this.priceSort = ps.k !== k ? { k, dir: 1 } : ps.dir === 1 ? { k, dir: -1 } : { k: "", dir: 1 };
          lsSet("signage_price_sort", this.priceSort);
          draw();
        } }, t, ps.k === k ? h("span", { class: "sarr" }, iconSvg(ps.dir === 1 ? I.up : I.down)) : null) : h("th", null, t)))),
        items.map((i) => {
          const cur = priceAt(i, today);
          return h("tr", { class: i.active === false ? "inactive" : "" },
            h("td", null, h("b", null, i.name)),
            h("td", null, this.catName(i.category)),
            h("td", { style: { whiteSpace: "nowrap" } }, cur.price === null ? "–" : this.formatPrice(cur.price), i.price_label ? h("span", { class: "muted" }, ` ${i.price_label}`) : null, plannedIn(i, "price")),
            ...cell(i, "price", cur.price),
            h("td", { style: { whiteSpace: "nowrap" } }, cur.price2 === null ? h("span", { class: "muted" }, "–") : this.formatPrice(cur.price2), i.price2_label ? h("span", { class: "muted" }, ` ${i.price2_label}`) : null, plannedIn(i, "price2")),
            ...cell(i, "price2", cur.price2));
        })));
    };
    draw();
    refreshState();
    const planDates = [...new Set(this.data.items.flatMap((i) => plannedPrices(i, today).map((e) => e.valid_from)))].sort();
    const cats = [["", "Alle Kategorien"], ...[...this.data.categories].sort((a, b) => (a.sort || 0) - (b.sort || 0)).map((c) => [c.id, c.name])];
    return h("div", { class: "card" },
      head, tabBar,
      h("div", { class: "row", style: { margin: "0 0 12px" } },
        h("span", { class: "grow" }, text(f, "q", { placeholder: "Suchen…", onChange: draw })),
        sel(f, "type", [["", "Speisen und Getränke"], ["food", "Nur Speisen"], ["drink", "Nur Getränke"]], { onChange: draw }),
        sel(f, "category", cats, { onChange: draw }),
        btn("Eingaben verwerfen", () => { for (const k of Object.keys(edits)) delete edits[k]; this.render(); }),
        planDates.length ? btn("Geplante Umstellung verschieben …", () => this.movePlannedDialog()) : null,
        saveBtn),
      info, listBox);
  }

  // alle Produkte mit einer geplanten Preisumstellung an Datum X auf ein anderes Datum verschieben
  movePlannedDialog() {
    const today = todayIso();
    const byDate = new Map();
    for (const i of this.data.items) for (const e of plannedPrices(i, today)) { if (!byDate.has(e.valid_from)) byDate.set(e.valid_from, []); byDate.get(e.valid_from).push(i); }
    const dates = [...byDate.keys()].sort();
    if (!dates.length) { this.toast("Keine geplanten Preisumstellungen"); return; }
    const st = { from: dates[0], to: "" };
    const info = h("div", { class: "muted", style: { fontSize: "13px", marginTop: "8px" } });
    const upd = () => {
      const its = byDate.get(st.from) || [];
      const clash = st.to ? its.filter((i) => priceHist(i).some((e) => e.valid_from === st.to)) : [];
      info.innerHTML = "";
      info.append(`${its.length} Produkt(e): ${its.slice(0, 12).map((i) => i.name).join(", ")}${its.length > 12 ? " …" : ""}`,
        st.to && st.to <= today ? h("div", { style: { color: "var(--err)", marginTop: "6px" } }, "Das neue Datum liegt nicht in der Zukunft – die Preise gelten dann sofort.") : "",
        clash.length ? h("div", { style: { color: "var(--err)", marginTop: "6px" } }, `${clash.length} Produkt(e) haben am neuen Datum schon einen Preis – der wird durch den verschobenen ersetzt: ${clash.map((i) => i.name).join(", ")}`) : "");
    };
    const content = h("div", null,
      h("div", { class: "grid2", style: { gridTemplateColumns: "1fr 1fr" } },
        field("Geplante Umstellung am", sel(st, "from", dates.map((d) => [d, `${fmtDate(d)} (${byDate.get(d).length} Produkte)`]), { onChange: upd })),
        field("Verschieben auf", text(st, "to", { type: "date", onChange: upd }))),
      info);
    upd();
    modal(this.root, "Geplante Preisumstellung verschieben", content, [
      ["Abbrechen", (c) => c()],
      ["Verschieben", async (c) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(st.to)) { this.toast("Neues Datum wählen", true); return; }
        if (st.to === st.from) { c(); return; }
        const payload = (byDate.get(st.from) || []).map((i) => {
          const it = clone(i);
          const moved = priceHist(it).filter((e) => e.valid_from === st.from).map((e) => ({ ...e, valid_from: st.to }));
          it.price_history = [...priceHist(it).filter((e) => e.valid_from !== st.from && e.valid_from !== st.to), ...moved].sort((a, b) => a.valid_from.localeCompare(b.valid_from));
          syncPrice(it);
          return { id: it.id, price_history: it.price_history, price: it.price, price2: it.price2 };
        });
        try { await this.api("POST", "/c/items", payload); } catch (e) { this.toast(e.message, true); return; }
        c(); await this.refresh();
        this.toast(`${payload.length} Produkt(e) von ${fmtDate(st.from)} auf ${fmtDate(st.to)} verschoben`);
      }, "primary"],
    ]);
  }

  applyPricesDialog() {
    const today = todayIso();
    const edits = this.priceEdits || {};
    const changed = this.data.items.map((i) => {
      const e = edits[i.id] || {}; const cur = priceAt(i, today);
      const np = e.price !== undefined && e.price !== null && e.price !== cur.price ? e.price : null;
      const np2 = e.price2 !== undefined && e.price2 !== null && e.price2 !== cur.price2 ? e.price2 : null;
      return np === null && np2 === null ? null : { i, cur, np, np2 };
    }).filter(Boolean);
    if (!changed.length) return;
    const next1 = new Date(); next1.setMonth(next1.getMonth() + 1, 1);
    const st = { when: "date", date: isoDate(next1), label: "" };
    const nPrices = changed.reduce((t, c) => t + (c.np !== null) + (c.np2 !== null), 0);
    const arrow = (a, b) => (b === null ? h("span", { class: "muted" }, "–") : `${a === null ? "–" : this.formatPrice(a)} → ${this.formatPrice(b)}`);
    const dateInp = text(st, "date", { type: "date" });
    const radio = (v, label, extra) => h("label", { class: "check", style: { display: "flex", margin: "8px 0", alignItems: "center" } },
      h("input", { type: "radio", name: "pwhen", checked: st.when === v, onchange: () => { st.when = v; dateInp.disabled = v !== "date"; } }), h("span", null, label), extra || null);
    modal(this.root, "Ab wann gelten die neuen Preise?", h("div", null,
      h("p", null, `${nPrices} Preis(e) bei ${changed.length} Produkt(en) werden geändert.`),
      radio("now", "Sofort (ab heute)"),
      radio("date", "Ab Stichtag:", h("span", { style: { marginLeft: "8px" } }, dateInp, h("span", { class: "muted", style: { marginLeft: "8px" } }, "ab 00:00 Uhr dieses Tages"))),
      field("Bezeichnung (optional, für den Preisverlauf)", text(st, "label", { placeholder: "z. B. Preisanpassung 2027" })),
      h("table", { style: { marginTop: "12px" } },
        h("tr", null, ["Produkt", "Preis", "2. Preis"].map((t) => h("th", null, t))),
        changed.map((c) => h("tr", null, h("td", null, c.i.name), h("td", null, arrow(c.cur.price, c.np)), h("td", null, arrow(c.cur.price2, c.np2))))),
      h("p", { class: "muted", style: { fontSize: "12px" } }, "Bis zum Stichtag bleiben die aktuellen Preise sichtbar. Geplante Änderungen sind mit Uhr-Symbol markiert und lassen sich im Produkt unter „Preisverlauf“ bearbeiten oder verwerfen.")), [
      ["Abbrechen", (c) => c()],
      ["Speichern", async (close) => {
        const from = st.when === "now" ? today : st.date;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(from || "")) { this.toast("Datum fehlt", true); return; }
        if (from < today) { this.toast("Der Stichtag liegt in der Vergangenheit", true); return; }
        const payload = changed.map(({ i, np, np2 }) => {
          const it = clone(i);
          const base = priceAt(it, from); // values valid on that day (keeps the other price)
          setPriceEntry(it, { valid_from: from, price: np !== null ? np : base.price, price2: np2 !== null ? np2 : base.price2, label: st.label || "" });
          return { id: it.id, price_history: it.price_history };
        });
        try { await this.api("POST", "/c/items", payload); } catch (e) { this.toast(e.message, true); return; }
        this.priceEdits = {};
        close();
        await this.refresh();
        this.toast(from === today ? "Neue Preise gelten ab sofort" : `Neue Preise ab ${fmtDate(from)} geplant`);
      }, "primary"],
    ]);
  }

  // price history section of the product dialog (it = working copy)
  priceHistoryBox(it) {
    const box = h("div");
    const today = todayIso();
    const editEntry = (entry) => {
      const e = { ...entry, valid_from: entry.valid_from || entry._date || "" };
      modal(this.root, entry.valid_from ? "Geplante Preisänderung bearbeiten" : "Preisänderung planen", h("div", { class: "grid2", style: { gridTemplateColumns: "1fr 1fr" } },
        field("Gültig ab (00:00 Uhr)", text(e, "valid_from", { type: "date" })),
        field("Bezeichnung", text(e, "label", { placeholder: "z. B. Preisanpassung 2027" })),
        field("Preis", num(e, "price", { step: 0.1 })),
        field("2. Preis", num(e, "price2", { step: 0.1 }))), [
        ["Abbrechen", (c) => c()],
        ["Übernehmen", (c) => {
          if (!e.valid_from || e.valid_from <= today) { this.toast("Datum muss in der Zukunft liegen", true); return; }
          if (entry.valid_from && entry.valid_from !== e.valid_from) it.price_history = priceHist(it).filter((x) => x.valid_from !== entry.valid_from);
          setPriceEntry(it, { valid_from: e.valid_from, price: num_(e.price), price2: num_(e.price2), label: e.label || "" });
          c(); draw();
        }, "primary"],
      ]);
    };
    const draw = () => {
      box.innerHTML = "";
      const hist = priceHist(it).reverse();
      const cur = priceAt(it, today).entry;
      box.append(
        hist.length ? h("table", null,
          h("tr", null, ["Gültig ab", "Preis", "2. Preis", "Bezeichnung", ""].map((t) => h("th", null, t))),
          hist.map((e) => {
            const planned = e.valid_from > today, isCur = e === cur;
            return h("tr", { class: !planned && !isCur ? "muted" : "" },
              h("td", null, planned ? h("b", null, fmtDate(e.valid_from)) : fmtDate(e.valid_from),
                planned ? h("span", { class: "sched" }, ii(I.clock), "geplant") : isCur ? h("span", { class: "pill acc", style: { marginLeft: "6px" } }, "aktuell") : null),
              h("td", null, num_(e.price) === null ? "–" : this.formatPrice(e.price)),
              h("td", null, num_(e.price2) === null ? "–" : this.formatPrice(e.price2)),
              h("td", null, e.label || ""),
              h("td", null, planned ? [iconBtn(I.edit, "Bearbeiten", () => editEntry(e)),
                iconBtn(I.del, "Verwerfen", () => { it.price_history = priceHist(it).filter((x) => x !== e); draw(); }, "danger")] : null));
          })) : h("p", { class: "muted" }, "Noch kein Preisverlauf – er entsteht beim ersten Speichern."),
        h("div", { class: "row", style: { marginTop: "8px" } },
          btn("+ Preisänderung planen", () => {
            const t = new Date(); t.setDate(t.getDate() + 1);
            editEntry({ valid_from: "", price: num_(it.price), price2: num_(it.price2), label: "", _date: isoDate(t) });
          }, "small")));
    };
    draw();
    return box;
  }

  catSort(id) { const c = this.data.categories.find((x) => x.id === id); return c ? (c.sort || 0) : 9999; }

  categoriesCard(head, tabBar) {
    const cats = [...this.data.categories].sort((a, b) => (a.sort || 0) - (b.sort || 0));
    let dragIdx = null;
    // after every move: renumber 10, 20, 30 … in the new order (keeps the data model / older versions working)
    const reorder = async (from, to) => {
      if (from === to) return;
      const [m] = cats.splice(from, 1);
      cats.splice(to, 0, m);
      const changed = cats.map((c, i) => ({ c, sort: (i + 1) * 10 })).filter(({ c, sort }) => c.sort !== sort).map(({ c, sort }) => ({ id: c.id, sort }));
      if (changed.length) {
        try { await this.api("POST", "/c/categories", changed); } catch (e) { this.toast(e.message, true); }
        await this.refresh();
      }
    };
    const rows = cats.map((c, idx) => {
      const tr = withMenu(h("tr", { class: "dragrow", draggable: true, ondblclick: () => this.editCategory(clone(c)) },
        h("td", { class: "handle", title: "Ziehen zum Sortieren", style: { width: "1%" } }, iconSvg(I.drag)),
        h("td", null, this.inline(h("b", null, c.name), { value: c.name, onSave: (v) => this.saveField("categories", c.id, { name: v }) }),
          c.subtitle ? h("div", { class: "muted", style: { fontSize: "12px" } }, c.subtitle) : null),
        h("td", null, this.inline(h("span", { class: c.name_en ? "" : "muted" }, c.name_en || "–"), { value: c.name_en || "", onSave: (v) => this.saveField("categories", c.id, { name_en: v }) })),
        h("td", null, this.inline(h("span", null, c.type === "drink" ? "Getränke" : "Speisen"), { kind: "select", value: c.type || "food",
          options: [["food", "Speisen"], ["drink", "Getränke"]], onSave: (v) => this.saveField("categories", c.id, { type: v }) })),
        h("td", null, this.data.items.filter((i) => i.category === c.id).length),
        h("td", null, iconBtn(I.up, "Nach oben", () => reorder(idx, idx - 1 < 0 ? 0 : idx - 1)),
          iconBtn(I.down, "Nach unten", () => reorder(idx, Math.min(cats.length - 1, idx + 1))),
          iconBtn(I.edit, "Bearbeiten", () => this.editCategory(clone(c))),
          iconBtn(I.del, "Löschen", () => this.remove("categories", c.id, c.name), "danger"))), () => [
        ["Bearbeiten", () => this.editCategory(clone(c))],
        ["Produkte dieser Kategorie anzeigen", () => { this.itemsTab = "items"; this.itemFilter.category = c.id; this.render(); }],
        ["Neues Produkt in dieser Kategorie", () => this.editItem({ type: c.type || "food", active: true, category: c.id })],
        "-",
        ["Ganz nach oben", () => reorder(idx, 0), "", idx === 0],
        ["Ganz nach unten", () => reorder(idx, cats.length - 1), "", idx === cats.length - 1],
        "-",
        ["Löschen", () => this.remove("categories", c.id, c.name), "danger"],
      ]);
      tr.addEventListener("dragstart", (e) => { dragIdx = idx; e.dataTransfer.effectAllowed = "move"; tr.classList.add("dragging"); });
      tr.addEventListener("dragend", () => tr.classList.remove("dragging"));
      const below = (e) => e.clientY > tr.getBoundingClientRect().top + tr.offsetHeight / 2;
      tr.addEventListener("dragover", (e) => {
        e.preventDefault();
        const b = below(e);
        tr.classList.toggle("drop-above", !b); tr.classList.toggle("drop-below", b);
      });
      tr.addEventListener("dragleave", () => tr.classList.remove("drop-above", "drop-below"));
      tr.addEventListener("drop", (e) => {
        e.preventDefault();
        const b = below(e);
        tr.classList.remove("drop-above", "drop-below");
        if (dragIdx === null) return;
        // insert above or below this row; after removing the dragged row, later indices shift by one
        const target = b ? idx + 1 : idx;
        reorder(dragIdx, dragIdx < target ? target - 1 : target);
        dragIdx = null;
      });
      return tr;
    });
    return h("div", { class: "card" },
      head,
      tabBar,
      h("div", { class: "row", style: { margin: "0 0 8px" } },
        h("span", { class: "muted grow", style: { fontSize: "13px" } }, "Reihenfolge per Ziehen (⠿) oder mit den Pfeilen ändern – sie gilt für Speisekarte, Sortierung nach Kategorie und CSV."),
        btn("+ Kategorie", () => this.editCategory({ type: "food", sort: (cats.length + 1) * 10 }), "primary")),
      h("table", null,
        h("tr", null, ["", "Name", "Englisch", "Typ", "Produkte", ""].map((t) => h("th", null, t))),
        rows));
  }

  editCategory(c) {
    modal(this.root, c.id ? "Kategorie bearbeiten" : "Neue Kategorie", h("div", { class: "grid2" },
      field("Name", text(c, "name")), field("Typ", sel(c, "type", [["food", "Speisen"], ["drink", "Getränke"]])),
      field("Sortierung", num(c, "sort")),
      field("Untertitel ({category_subtitle})", text(c, "subtitle", { placeholder: "z. B. Antipaste, ca. 300 g, 2 cl" })),
      field("Beschreibung (für Listen-Layouts: {category_description})", text(c, "description", { placeholder: "z. B. Aus dem Keller des Hauses" })),
      h("div", { style: { gridColumn: "1 / -1" } }, this.englishBox(c, [
        ["name", "Name (EN)", {}], ["subtitle", "Untertitel (EN) – nur wenn abweichend", {}], ["description", "Beschreibung (EN)", {}]]))), [
      ["Abbrechen", (close) => close()],
      ["Speichern", async (close) => { await this.save("categories", c); close(); this.render(); }, "primary"],
    ]);
  }

  // collapsible "Englisch" section; the German text is shown as hint/placeholder
  englishBox(obj, defs) {
    const filled = defs.filter(([k]) => obj[k + "_en"]).length;
    const box = h("details", { class: "enbox", open: filled > 0 },
      h("summary", null, iconSvg(I.globe), h("span", { class: "grow" }, "Englisch"),
        h("span", { class: "muted", style: { fontSize: "12px" } }, filled ? `${filled} von ${defs.length} Feldern übersetzt` : "noch nicht übersetzt")),
      ...defs.map(([k, label, opts]) => field(label, text(obj, k + "_en", { ...opts, placeholder: obj[k] ? `DE: ${obj[k]}` : "" }))));
    return box;
  }

  /** „Erscheint auf“ (Fernseher/Druck) und Saison-Zeiträume eines Produkts. */
  seasonBox(it) {
    const box = h("div");
    const iso = (d) => d.toISOString().slice(0, 10);
    const nextYear = (v) => { if (!v) return ""; const d = new Date(v + "T12:00:00"); d.setFullYear(d.getFullYear() + 1); return iso(d); };
    const render = () => {
      box.innerHTML = "";
      const list = (it.seasons = (it.seasons || []).filter((r) => r));
      const today = iso(new Date());
      const rows = list.map((r, i) => {
        const state = !r.from && !r.to ? "" : (r.to && r.to < today) ? "vorbei" : (r.from && r.from > today) ? "kommt" : "läuft";
        return h("div", { class: "row", style: { gap: "8px", alignItems: "center", marginBottom: "6px", flexWrap: "wrap" } },
          h("span", { class: "muted" }, "von"), text(r, "from", { type: "date" }),
          h("span", { class: "muted" }, "bis"), text(r, "to", { type: "date" }),
          state ? h("span", { class: "pill" + (state === "läuft" ? " ok" : "") }, state) : null,
          iconBtn(I.copy, "Duplizieren (ein Jahr später)", () => { list.splice(i + 1, 0, { from: nextYear(r.from), to: nextYear(r.to) }); render(); }),
          iconBtn(I.del, "Zeitraum entfernen", () => { list.splice(i, 1); render(); }));
      });
      box.append(
        field("Erscheint auf", sel(it, "show_on", [["", "Fernseher und Druck"], ["tv", "nur Fernseher (wird nie gedruckt)"], ["print", "nur Druck (nie auf den Fernsehern)"]], { onChange: render })),
        check(it, "no_list", "Nicht auf Speisekarte"),
        h("p", { class: "muted", style: { fontSize: "12px", margin: "2px 0 8px" } }, "Fehlt in den Kategorien der Druckkarten, in der Gäste-Speisekarte und in den Kategorie-Folien der Fernseher. Weiter möglich: Highlight-Block und Produktauswahl im Druck, Kalender-Events, „Dauerhaft hervorheben“."),
        check(it, "featured", "Dauerhaft hervorheben"),
        h("p", { class: "muted", style: { fontSize: "12px", margin: "2px 0 6px" } }, "Eigene Folie auf den Fernsehern, etwa jede 4. Folie, mit den Aktions-Layouts – ohne Preisänderung und ohne Kalender-Event."),
        field("Text der Hervorhebung", text(it, "featured_label", { placeholder: "leer = ohne Badge, z. B. Neu" })),
        h("div", { class: "field" }, h("span", { class: "lbl" }, "Saison (Zeiträume mit Jahr)")),
        ...rows,
        h("div", { class: "row", style: { gap: "8px", marginBottom: "4px" } },
          btn("+ Zeitraum hinzufügen", () => { list.push({ from: today, to: "" }); render(); }, "small")),
        h("p", { class: "muted", style: { fontSize: "12px", margin: "4px 0 0" } }, list.length
          ? "Saisonprodukt: auf den Fernsehern nur in diesen Zeiträumen. In Speisekarten-Listen wird es nie gedruckt, lässt sich aber ausdrücklich auswählen (z. B. Aktionsflyer, Highlight)."
          : "Ohne Zeitraum: ganzjährig. Mehrere Zeiträume möglich, z. B. Advent und Ostern."));
    };
    render();
    return box;
  }

  editItem(item) {
    const it = clone(item);
    const imgBox = h("div");
    const renderImg = () => {
      imgBox.innerHTML = "";
      const m = this.mediaById(it.image_id);
      imgBox.append(...[
        m ? this.thumbImg(m, { loading: "eager", style: { maxWidth: "100%", maxHeight: "220px", borderRadius: "6px", display: "block" } })
          : h("div", { class: "drop" }, "Kein Foto"),
        h("div", { class: "row", style: { marginTop: "8px" } },
          btn("Foto wählen / hochladen", async () => {
            const sel_ = await this.pickMedia("image");
            if (sel_) { it.image_id = sel_.id; renderImg(); }
          }, "small"),
          m ? btn("Zuschneiden / bearbeiten", async () => {
            const res = await openPhotoEditor(this, m);
            if (res) { await this.refresh(false); renderImg(); }
          }, "small") : null,
          m ? btn("Entfernen", () => { it.image_id = ""; renderImg(); }, "small danger") : null),
        m ? h("small", { class: "muted" }, `${m.width}×${m.height} · ${fmtBytes(m.bytes)} (Original ${fmtBytes(m.orig_bytes)})`) : null].filter(Boolean));
    };
    renderImg();
    if (it.active === undefined) it.active = true;
    const catOpts = [["", "– keine –"], ...this.data.categories.map((c) => [c.id, `${c.name} (${c.type === "drink" ? "Getränke" : "Speisen"})`])];
    // Abschnitt 1: Texte Deutsch | Englisch nebeneinander – leere englische Felder bei befülltem deutschen Text orange
    const enMarks = [];
    const markEn = () => enMarks.forEach(([k, el]) => el.classList.toggle("en-miss", !!String(it[k] || "").trim() && !String(it[k + "_en"] || "").trim()));
    const enEls = {};
    const pair = (k, label, opts = {}, enHint = "") => {
      const de = text(it, k, { ...opts, onChange: markEn });
      const en = text(it, k + "_en", { ...opts, placeholder: enHint, onChange: markEn });
      enMarks.push([k, en]);
      enEls[k] = en;
      return [field(label, de), field(label, en)];
    };
    const aiBtn = h("button", { type: "button", class: "linkbtn", title: "Leere englische Felder per KI ausfüllen (vor dem Speichern prüfen)", onclick: async () => {
      aiBtn.disabled = true; aiBtn.lastChild.textContent = "KI übersetzt …";
      try {
        const r = await this.aiTranslate({ items: [{ ...it, id: it.id || "new" }], ids: [it.id || "new"], categories: false });
        let n = 0;
        for (const x of r.suggestions) {
          if (String(it[x.field + "_en"] || "").trim()) continue;
          it[x.field + "_en"] = x.en;
          if (enEls[x.field]) enEls[x.field].value = x.en;
          n++;
        }
        markEn();
        this.toast(n ? `${n} Feld(er) vorgeschlagen – bitte prüfen` : "Nichts zu übersetzen");
      } catch (e) { this.toast(e.message, true); }
      aiBtn.disabled = false; aiBtn.lastChild.textContent = "Per KI vorschlagen";
    } }, ii(I.globe), h("span", null, "Per KI vorschlagen"));
    const texts = h("div", { class: "ipair" },
      h("div", { class: "iph" }, "Deutsch"), h("div", { class: "iph" }, "Englisch", aiBtn),
      ...pair("name", "Name"),
      ...pair("description", "Beschreibung (kurz)", { multiline: true, rows: 3 }),
      ...pair("origin", "Herkunft / Produzent", { placeholder: "z. B. Cantina Zeni, Gardaland, Veneto" }, "nur wenn abweichend"),
      ...pair("long_description", "Langtext (Werbetext)", { multiline: true, rows: 4 }));
    markEn();
    // Tags mit Vorschlägen aus bereits verwendeten Tags (gegen Tippfehler)
    const tagList = (v) => String(v || "").split(/[,;]/).map((t) => t.trim()).filter(Boolean);
    const usedTags = (() => { const m = new Map(); for (const x of this.data.items) for (const t of tagList(x.tags)) { const k = t.toLowerCase(); m.set(k, { t: m.get(k)?.t || t, n: (m.get(k)?.n || 0) + 1 }); } return [...m.values()].sort((a, b) => b.n - a.n || a.t.localeCompare(b.t, "de")); })();
    const tagSug = h("div", { class: "tagsug" });
    const tagIn = text(it, "tags", { placeholder: "vegan, scharf", onChange: () => renderSug() });
    const renderSug = () => {
      tagSug.innerHTML = "";
      const parts = String(it.tags || "").split(/[,;]/), frag = parts[parts.length - 1].trim().toLowerCase();
      const have = new Set(tagList(it.tags).map((t) => t.toLowerCase()));
      const cand = usedTags.filter(({ t }) => !have.has(t.toLowerCase()) || (frag && t.toLowerCase() === frag))
        .filter(({ t }) => !frag || t.toLowerCase().includes(frag)).filter(({ t }) => t.toLowerCase() !== frag).slice(0, 14);
      for (const { t, n } of cand) tagSug.appendChild(h("button", { type: "button", class: "tagchip", title: `${n}× verwendet`, onclick: () => {
        const ps = String(it.tags || "").split(/[,;]/).map((x) => x.trim());
        if (frag) ps.pop(); else if (ps.length && !ps[ps.length - 1]) ps.pop();
        it.tags = [...ps.filter(Boolean), t].join(", ");
        tagIn.value = it.tags; renderSug(); tagIn.focus();
      } }, "+ " + t));
      if (frag && !usedTags.some(({ t }) => t.toLowerCase() === frag) && usedTags.some(({ t }) => t.toLowerCase().startsWith(frag.slice(0, 3)))) tagSug.prepend(h("span", { class: "muted", style: { fontSize: "12px" } }, `„${frag}“ ist neu – Tippfehler?`));
    };
    renderSug();
    const content = h("div", null,
      h("h3", { class: "sec", style: { marginTop: 0 } }, "Texte"),
      texts,
      h("h3", { class: "sec" }, "Einordnung & Preise"),
      h("div", { class: "grid2 icols" },
        h("div", null,
          h("div", { class: "grid2", style: { gridTemplateColumns: "1fr 1fr" } },
            field("Typ", sel(it, "type", [["food", "Speisen"], ["drink", "Getränke"]])),
            field("Kategorie", sel(it, "category", catOpts))),
          h("div", { class: "grid2", style: { gridTemplateColumns: "1fr 1fr 1fr", marginTop: "12px" } },
            field("Preis (aktuell)", num(it, "price", { step: 0.1 })), field("Einheit / Größe", text(it, "price_label", { placeholder: "z. B. 0,5 l" })), field("Einheit (EN)", enEls.price_label = text(it, "price_label_en", { placeholder: "nur wenn abweichend" })),
            field("Preis 2 (aktuell)", num(it, "price2", { step: 0.1 })), field("Einheit 2", text(it, "price2_label", { placeholder: "z. B. 1/4 l" })), field("Einheit 2 (EN)", enEls.price2_label = text(it, "price2_label_en", { placeholder: "nur wenn abweichend" }))),
          h("div", { style: { marginTop: "8px" } }, check(it, "price_from", "Preis „ab“ (z. B. verschiedene Sorten) – Speisekarte: „ab 4,00“ / „from 4.00“"))),
        h("div", null, h("div", { class: "field" }, h("span", { class: "lbl" }, "Foto")), imgBox)),
      h("h3", { class: "sec" }, "Weitere Angaben"),
      h("div", { class: "grid2", style: { gridTemplateColumns: "2fr 1fr 1fr" } },
        field("Tags", h("div", { class: "tagwrap" }, tagIn, tagSug)),
        field("Badge", text(it, "badge", { placeholder: "NEU" })), field("Sortierung", num(it, "sort"))),
      this.allergenField(it),
      check(it, "active", "Aktiv (wird angezeigt)", { invert: false }),
      h("h3", { class: "sec" }, "Wo & wann"), this.seasonBox(it),
      h("h3", { class: "sec" }, "Preisverlauf"), this.priceHistoryBox(it));
    if (it.active === undefined) it.active = true;
    const orig = { price: num_(item.price), price2: num_(item.price2) };
    modal(this.root, it.id ? "Produkt bearbeiten" : "Neues Produkt", content, [
      ["Abbrechen", (close) => close()],
      ["Speichern", async (close) => {
        if (!it.name) { this.toast("Name fehlt", true); return; }
        // a changed current price counts as a change from today (keeps the history consistent)
        if (num_(it.price) !== orig.price || num_(it.price2) !== orig.price2 || !(it.price_history || []).length) {
          setPriceEntry(it, { valid_from: todayIso(), price: num_(it.price), price2: num_(it.price2), label: item.id ? "Direkte Änderung" : "Erstanlage" });
        }
        it.seasons = (it.seasons || []).filter((r) => r && (r.from || r.to));
        if (it.seasons.some((r) => r.from && r.to && r.from > r.to)) { this.toast("Saison: „von“ liegt nach „bis“", true); return; }
        syncPrice(it);
        await this.save("items", it); close(); this.render();
      }, "primary"],
    ], { wide: true });
  }

  async exportItemPng(item) {
    const layouts = this.data.layouts.filter((l) => l.purpose !== "static");
    if (!layouts.length) { this.toast("Kein Layout vorhanden", true); return; }
    const st = { layout: layouts[0].id };
    modal(this.root, "Plakat als PNG", field("Layout", sel(st, "layout", layouts.map((l) => [l.id, `${l.name} (${l.width}×${l.height})`]))), [
      ["Abbrechen", (c) => c()],
      ["Exportieren", async (c) => {
        const lay = this.data.layouts.find((l) => l.id === st.layout);
        const cv = await renderToCanvas(lay, this.itemFields(item), this.mediaMap(), 1);
        cv.toBlob((b) => this.download(b, `${item.name}.png`), "image/png");
        c();
      }, "primary"],
    ]);
  }

  exportCsv() {
    const cols = ["id", "name", "description", "origin", "long_description", "name_en", "description_en", "origin_en", "long_description_en", "price_label_en", "price2_label_en", "type", "category", "price", "price_label", "price2", "price2_label", "allergens", "tags", "badge", "active", "sort"];
    const esc = (v) => { const s = v === null || v === undefined ? "" : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [cols.join(";")];
    for (const i of this.data.items) lines.push(cols.map((c) => esc(c === "category" ? this.catName(i.category) : c === "allergens" && !i.allergens && i.allergens_none ? "-" : i[c])).join(";"));
    this.download(new Blob(["﻿" + lines.join("\n")], { type: "text/csv" }), "speisekarte.csv");
  }

  importCsv() {
    const input = h("input", { type: "file", accept: ".csv,text/csv" });
    input.onchange = async () => {
      const txt = await input.files[0].text();
      const rows = parseCsv(txt.replace(/^﻿/, ""));
      if (rows.length < 2) { this.toast("Leere Datei", true); return; }
      const head = rows[0].map((x) => x.trim().toLowerCase());
      const catByName = Object.fromEntries(this.data.categories.map((c) => [c.name.toLowerCase(), c.id]));
      const newCats = [];
      const items = [];
      for (const r of rows.slice(1)) {
        if (!r.some((x) => x.trim())) continue;
        const o = {};
        head.forEach((k, i) => (o[k] = r[i] !== undefined ? r[i].trim() : ""));
        const it = { ...o };
        if (!it.id) delete it.id;
        for (const k of ["price", "price2", "sort"]) it[k] = o[k] === "" || o[k] === undefined ? null : Number(String(o[k]).replace(",", "."));
        it.active = !["0", "false", "nein", "no"].includes(String(o.active || "").toLowerCase());
        if (o.allergens !== undefined) {
          const none = /^(-|–|keine)$/i.test(String(o.allergens).trim());
          it.allergens = none ? "" : parseAllergens(o.allergens).text;
          it.allergens_none = none;
        }
        it.type = ["drink", "getränk", "getränke"].includes(String(o.type || "").toLowerCase()) ? "drink" : "food";
        const cn = String(o.category || "").trim();
        if (cn) {
          let cid = catByName[cn.toLowerCase()];
          if (!cid) {
            cid = "cat_" + Math.random().toString(36).slice(2, 8);
            catByName[cn.toLowerCase()] = cid;
            newCats.push({ id: cid, name: cn, type: it.type, sort: 100 + newCats.length * 10 });
          }
          it.category = cid;
        }
        items.push(it);
      }
      if (!(await confirmBox(this.root, `${items.length} Produkte importieren/aktualisieren (${newCats.length} neue Kategorien)? Bestehende Produkte mit gleicher ID werden aktualisiert.`))) return;
      if (newCats.length) await this.api("POST", "/c/categories", newCats);
      await this.api("POST", "/c/items", items);
      await this.refresh();
      this.toast("Import abgeschlossen");
    };
    input.click();
  }
}
