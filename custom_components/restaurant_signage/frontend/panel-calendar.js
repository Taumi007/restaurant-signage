// Restaurant Signage – Admin-Panel: Kalender, Events und Öffnungszeiten.
// Methoden von SignagePanel (panel.js), dort per mixin() eingehängt – `this` ist das Panel.
import { h, withMenu, clone, sel, btn, check, fmtDate, iconBtn, I, field, multiCheck, num, text, tagInput, modal, setDirty } from "./ui.js";
import { num_ } from "./prices.js";
import { WEEKDAYS, isoDate, occursOn, eventSpan, closedReason, evPower, iconSvg, MODES, WEEKDAYS_LONG, specialIntervals } from "./panel-shared.js";

export class CalendarPart {
  tab_calendar() {
    const m = this.calMonth;
    const year = m.getFullYear(), month = m.getMonth();
    const first = new Date(year, month, 1);
    const start = new Date(first);
    start.setDate(1 - ((first.getDay() + 6) % 7));
    const cal = h("div", { class: "cal" }, WEEKDAYS.map((d) => h("div", { class: "h" }, d)));
    const todayIso = isoDate(new Date());
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = isoDate(d);
      // longest events on top, one-day events at the bottom
      const evs = this.data.events.filter((e) => e.enabled !== false && occursOn(e, d))
        .sort((a, b) => eventSpan(b) - eventSpan(a) || String(a.time_from || "").localeCompare(String(b.time_from || "")) || String(a.title).localeCompare(String(b.title)));
      const closed = closedReason(this.data.settings, d);
      cal.appendChild(h("div", { class: "d" + (d.getMonth() !== month ? " other" : "") + (iso === todayIso ? " today" : "") + (closed ? " closed" : ""), ondblclick: () => this.editEvent({ date_from: iso, date_to: iso, mode: "poster", enabled: true, every_n: 4 }) },
        h("div", { class: "dhead" }, h("span", null, d.getDate()), closed ? h("span", { class: "closedb", title: "Restaurant geschlossen" }, closed) : null),
        evs.map((e) => withMenu(h("span", { class: "ev " + e.mode + (closed && !evPower(e).on ? " off" : ""),
          title: `${e.title} ${e.time_from || ""}${e.time_to ? "–" + e.time_to : ""}${closed && !evPower(e).on ? " – läuft nicht (geschlossen, Fernseher aus)" : ""}`, onclick: () => this.editEvent(clone(e)) },
          (e.time_from ? e.time_from + " " : "") + e.title), () => [
          ["Bearbeiten", () => this.editEvent(clone(e))],
          ["Duplizieren", () => this.editEvent({ ...clone(e), id: undefined, title: e.title + " (Kopie)" })],
          ["Deaktivieren", async () => { await this.save("events", { id: e.id, enabled: false }); this.render(); }],
          "-",
          ["Löschen", () => this.remove("events", e.id, e.title), "danger"],
        ]))));
    }
    const pastCount = this.data.events.filter((e) => e.date_to && e.date_to < todayIso).length;
    const rows = [...this.data.events]
      .filter((e) => this.showPastEvents || !(e.date_to && e.date_to < todayIso))
      .sort((a, b) => String(a.date_from || "").localeCompare(String(b.date_from || "")));
    const active = new Set((this.status && this.status.active_events) || []);
    return h("div", null,
      h("div", { class: "card" },
        h("div", { class: "row", style: { marginBottom: "12px" } },
          h("button", { class: "btn calnav", title: "Vorheriger Monat", onclick: () => { this.calMonth = new Date(year, month - 1, 1); this.render(); } }, iconSvg("M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z")),
          sel({ m: month }, "m", ["Jänner", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"].map((n, i) => [i, n]),
            { onChange: (v) => { this.calMonth = new Date(year, Number(v), 1); this.render(); } }),
          h("input", { type: "number", value: year, min: 2000, max: 2100, style: { width: "90px" }, title: "Jahr",
            onchange: (e) => { const y = Number(e.target.value); if (y > 1999 && y < 2101) { this.calMonth = new Date(y, month, 1); this.render(); } } }),
          h("button", { class: "btn calnav", title: "Nächster Monat", onclick: () => { this.calMonth = new Date(year, month + 1, 1); this.render(); } }, iconSvg("M8.59 16.59L10 18l6-6-6-6-1.41 1.41L13.17 12z")),
          btn("Heute", () => { this.calMonth = new Date(); this.render(); }),
          h("span", { class: "grow" }),
          btn("+ Event", () => this.editEvent({ mode: "poster", enabled: true, date_from: todayIso, every_n: 4 }), "primary")),
        cal,
        h("div", { class: "row", style: { marginTop: "8px" } },
          h("small", { class: "muted grow" }, "Doppelklick auf einen Tag legt ein Event an."),
          h("span", { class: "muted", style: { fontSize: "13px" } }, "Legende:"),
          [["poster", "Plakat / Folie"], ["promo_items", "Aktion"], ["highlight", "Hervorhebung"], ["override", "Präsentation"], ["theme", "Tags"], ["overlay", "Overlay"], ["off", "läuft nicht (geschlossen)"]].map(([k, l]) => h("span", { class: "ev legend " + k }, l)),
          h("span", { class: "closedb lg" }, "geschlossen"))),
      h("div", { class: "card" },
        h("div", { class: "row", style: { marginBottom: "8px" } },
          h("h2", { class: "grow", style: { margin: 0 } }, "Alle Events"),
          check({ v: !!this.showPastEvents }, "v", `Vergangene Events anzeigen (${pastCount})`, { onChange: (v) => { this.showPastEvents = v; this.render(); } })),
        rows.length ? null : h("p", { class: "muted" }, "Keine anstehenden Events."),
        this.smartTable("events", [
          { k: "active", l: "Gerade aktiv", hl: "", sort: (e) => (active.has(e.id) ? 0 : 1),
            cell: (e) => h("span", { class: "dot " + (active.has(e.id) ? "on" : ""), title: active.has(e.id) ? "gerade aktiv" : "" }) },
          { k: "title", l: "Titel", fixed: true, sort: (e) => e.title || "",
            cell: (e) => [h("b", null, e.title), evPower(e).on ? h("span", { class: "pill" }, "TVs ein") : null, evPower(e).off ? h("span", { class: "pill" }, "TVs aus") : null] },
          { k: "mode", l: "Art", sort: (e) => (MODES.find(([k]) => k === e.mode) || [0, e.mode])[1],
            cell: (e) => (e.mode === "theme" ? ["Tags ", (e.tags || []).map((t) => h("span", { class: "tag", style: { paddingRight: "10px", marginRight: "2px" } }, t))]
              : e.mode === "overlay" ? ["Overlay: ", (e.overlay_ids || []).map((id) => (this.data.layouts.find((l) => l.id === id) || {}).name).filter(Boolean).join(", ") || "–"] : (MODES.find(([k]) => k === e.mode) || [0, e.mode])[1]) },
          { k: "range", l: "Zeitraum", sort: (e) => [e.date_from || "0000", e.date_to || "9999"],
            cell: (e) => [`${fmtDate(e.date_from) || "∞"} – ${fmtDate(e.date_to) || "∞"}`, (e.weekdays || []).length ? h("div", { class: "muted" }, e.weekdays.map((w) => WEEKDAYS[w]).join(", ")) : null] },
          { k: "time", l: "Zeit", sort: (e) => e.time_from || e.time_to ? `${e.time_from || "00:00"}${e.time_to || "24:00"}` : "",
            cell: (e) => (e.time_from || e.time_to ? `${e.time_from || "00:00"}–${e.time_to || "24:00"}` : "ganztägig") },
          { k: "groups", l: "Gruppen", sort: (e) => ((e.groups || []).length && !(e.targets || []).length ? e.groups.map((g) => (this.data.groups.find((x) => x.id === g) || {}).name).join(", ") : ""),
            cell: (e) => ((e.targets || []).length ? `alle + ${e.targets.length} ${e.targets.length > 1 ? "Ausnahmen" : "Ausnahme"}`
              : (e.groups || []).length ? e.groups.map((g) => (this.data.groups.find((x) => x.id === g) || {}).name).join(", ") : "alle") },
        ], rows, {
          tr: (e) => ({ class: e.enabled === false ? "inactive" : "", ondblclick: () => this.editEvent(clone(e)) }),
          actions: (e) => [iconBtn(I.edit, "Bearbeiten", () => this.editEvent(clone(e))),
            iconBtn(I.copy, "Duplizieren", () => this.editEvent({ ...clone(e), id: undefined, title: e.title + " (Kopie)" })),
            iconBtn(I.del, "Löschen", () => this.remove("events", e.id, e.title), "danger")],
          menu: (e) => [
            ["Bearbeiten", () => this.editEvent(clone(e))],
            ["Duplizieren", () => this.editEvent({ ...clone(e), id: undefined, title: e.title + " (Kopie)" })],
            [e.enabled === false ? "Aktivieren" : "Deaktivieren", async () => { await this.save("events", { id: e.id, enabled: e.enabled === false }); this.render(); }],
            e.date_from ? ["Im Kalender zeigen", () => { const [y, mo] = e.date_from.split("-").map(Number); this.calMonth = new Date(y, mo - 1, 1); this.render(); }] : null,
            "-",
            ["Löschen", () => this.remove("events", e.id, e.title), "danger"],
          ],
        })));
  }

  // single slides (static layouts / images) used in presentations and in other events' posters
  hideableSlides(e) {
    const found = new Map();
    const add = (kind, id, where) => {
      if (!id) return;
      const key = `${kind}:${id}`;
      const obj = kind === "layout" ? (this.data.layouts || []).find((l) => l.id === id) : (this.data.media || []).find((m) => m.id === id);
      if (!obj) return;
      if (!found.has(key)) found.set(key, { key, name: kind === "layout" ? (obj.folder ? this.folderLabel(obj.folder) + " › " : "") + (obj.name || "Layout") : (obj.name || "Bild"), where: new Set() });
      found.get(key).where.add(where);
    };
    for (const p of this.data.presentations || []) for (const sl of p.slides || []) {
      if (sl.kind === "layout") add("layout", sl.layout_id, p.name || "Präsentation");
      if (sl.kind === "media") add("media", sl.media_id, p.name || "Präsentation");
    }
    for (const ev of this.data.events || []) {
      if (ev.id === e.id) continue;
      const entries = ev.entries || (ev.media_ids || []).map((id) => ({ kind: "media", id }));
      for (const en of entries) add(en.kind === "layout" ? "layout" : "media", en.id, ev.title || "Event");
      for (const t of ev.targets || []) for (const en of t.entries || []) add(en.kind === "layout" ? "layout" : "media", en.id, ev.title || "Event");
    }
    // keep already chosen slides selectable even if no longer used anywhere
    for (const k of e.hide_slides || []) { const [kind, id] = k.split(":"); if (!found.has(k)) add(kind, id, "nicht mehr verwendet"); }
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, "de"))
      .map((x) => [x.key, `${x.name} – in ${[...x.where].join(", ")}`]);
  }

  // "Während dieses Events ausblenden": other events / single slides are paused on the TVs where this one runs
  hideOthersBox(e) {
    e.hide_ids = e.hide_ids || [];
    e.hide_slides = e.hide_slides || [];
    const box = h("div");
    const others = this.data.events.filter((x) => x.id !== e.id).sort((a, b) => String(a.title).localeCompare(String(b.title)));
    const draw = () => {
      box.innerHTML = "";
      box.append(field("Während dieses Events ausblenden", sel(e, "hide", [["", "Nichts – andere Events laufen weiter"],
        ["inserts", "Alle anderen eingeblendeten Folien und Aktionen"], ["selected", "Ausgewählte Folien oder Events"]], { onChange: draw })));
      if (e.hide === "selected") {
        const slides = this.hideableSlides(e);
        box.append(h("div", { class: "subhead", style: { margin: "8px 0 4px", fontWeight: "600" } }, "Folien"),
          slides.length ? multiCheck(e.hide_slides, slides, (v) => { e.hide_slides = v; })
            : h("p", { class: "muted" }, "Keine statischen Folien oder Bilder in Präsentationen/Events vorhanden."),
          h("div", { class: "subhead", style: { margin: "10px 0 4px", fontWeight: "600" } }, "Ganze Events"),
          others.length ? multiCheck(e.hide_ids, others.map((x) => [x.id, `${x.title || "Event"}${x.enabled === false ? " (inaktiv)" : ""}`]), (v) => { e.hide_ids = v; })
            : h("p", { class: "muted" }, "Keine anderen Events vorhanden."));
      }
      if (e.hide) box.append(h("small", { class: "muted" }, e.hide === "inserts"
        ? "Plakate/Folien und Aktionen anderer Events pausieren, solange dieses Event auf einem Fernseher läuft. Tags (z. B. Advent-Overlays) und Präsentations-Wechsel bleiben."
        : "Die gewählten Folien verschwinden überall (Präsentationen und Plakate anderer Events), die gewählten Events (jeder Art, auch Tags/Overlays) pausieren – solange dieses Event auf einem Fernseher läuft. So ersetzt z. B. die Weihnachts-Willkommensfolie die normale."));
    };
    draw();
    return h("div", { style: { marginTop: "12px" } }, box);
  }

  editEvent(e) {
    e.weekdays = (e.weekdays || []).map(Number);
    e.groups = e.groups || [];
    // where the event acts: default for all TVs + exceptions per group / TV (older events: groups + power)
    if (!e.target_default) {
      const pg = e.power_groups && typeof e.power_groups === "object" ? e.power_groups : {};
      e.target_default = { content: e.groups.length ? "normal" : "event", power: "" };
      e.targets = [];
      for (const g of this.data.groups) {
        const content = !e.groups.length || e.groups.includes(g.id) ? "event" : "normal";
        const power = pg[g.id] || (e.power_on && !Object.keys(pg).length && (!e.groups.length || e.groups.includes(g.id)) ? "on" : "");
        if (content !== e.target_default.content || power) e.targets.push({ kind: "group", id: g.id, content, power });
      }
      // same power for every group -> belongs to "all TVs"
      const powers = new Set(this.data.groups.map((g) => (e.targets.find((r) => r.id === g.id) || {}).power || ""));
      if (this.data.groups.length && powers.size === 1) {
        e.target_default.power = [...powers][0];
        e.targets = e.targets.map((r) => ({ ...r, power: "" })).filter((r) => r.content !== e.target_default.content);
      }
    }
    e.targets = e.targets || [];
    e.item_ids = e.item_ids || [];
    e.media_ids = e.media_ids || (e.media_id ? [e.media_id] : []);
    // poster events: ordered list of images and static layouts (older events only had media_ids)
    e.entries = e.entries || e.media_ids.map((id) => ({ kind: "media", id }));
    if (e.enabled === undefined) e.enabled = true;
    const sec = (t) => h("h3", { class: "sec", style: { marginTop: "4px" } }, t);

    // ---- where: "all TVs" + exceptions for groups / single TVs
    const targetsBox = h("div", { class: "tgts" });
    const CONTENT = [["event", "Event-Inhalt"], ["normal", "Normales Programm"], ["poster", "Nur eigene Folien …"], ["presentation", "Andere Präsentation …"]];
    const POWER = [["", "Nicht ändern"], ["on", "Einschalten"], ["off", "Ausschalten"]];
    const targetOpts = () => [
      ...this.data.groups.map((g) => ["group:" + g.id, "Gruppe: " + g.name]),
      ...this.data.displays.map((d) => ["display:" + d.id, "Fernseher: " + d.name + ((this.data.groups.find((g) => g.id === d.group_id) || {}).name ? ` (${this.data.groups.find((g) => g.id === d.group_id).name})` : "")]),
    ];
    const drawTargets = () => {
      targetsBox.innerHTML = "";
      const rowExtra = (row) => {
        if (row.content === "poster") { row.entries = row.entries || []; return h("div", { class: "tgt-extra" }, this.entriesEditor(row.entries)); }
        if (row.content === "presentation") return h("div", { class: "tgt-extra" }, sel(row, "presentation_id", [["", "Präsentation wählen …"], ...this.presSorted().map((p) => [p.id, this.presLabel(p)])]));
        return null;
      };
      const line = (label, row, del) => h("div", { class: "tgt" },
        h("div", { class: "tgt-row" }, label,
          sel(row, "content", CONTENT, { onChange: drawTargets }),
          sel(row, "power", POWER),
          del ? iconBtn(I.del, "Ausnahme entfernen", del, "danger") : h("span", { class: "tgt-sp" })),
        rowExtra(row));
      targetsBox.append(h("div", { class: "tgt-row tgt-head" }, h("span", null, "Für"), h("span", null, "Inhalt"), h("span", null, "Fernseher"), h("span")));
      targetsBox.append(line(h("b", { class: "tgt-all" }, "Alle Fernseher"), e.target_default, null));
      e.targets.forEach((row, idx) => {
        const st = { v: `${row.kind}:${row.id}` };
        const usedElsewhere = new Set(e.targets.filter((r) => r !== row).map((r) => `${r.kind}:${r.id}`));
        targetsBox.append(line(sel(st, "v", targetOpts().filter(([k]) => !usedElsewhere.has(k)), { onChange: (v) => { const [k, id] = v.split(":"); row.kind = k; row.id = id; drawTargets(); } }), row,
          () => { e.targets.splice(idx, 1); drawTargets(); }));
      });
      targetsBox.append(btn("+ Ausnahme für Gruppe / Fernseher", () => {
        const used = new Set(e.targets.map((r) => `${r.kind}:${r.id}`));
        const free = targetOpts().find(([k]) => !used.has(k));
        if (!free) { this.toast("Für jede Gruppe und jeden Fernseher gibt es schon eine Zeile"); return; }
        const [k, id] = free[0].split(":");
        e.targets.push({ kind: k, id, content: e.target_default.content === "event" ? "normal" : "event", power: "" });
        drawTargets();
      }, "small"));
    };
    drawTargets();

    // weekday toggle buttons (none pressed = daily)
    const wdBox = h("div", { class: "toggles" });
    const renderWd = () => {
      wdBox.innerHTML = "";
      WEEKDAYS.forEach((d, i) => wdBox.appendChild(h("button", { class: "tgl" + (e.weekdays.includes(i) ? " on" : ""), onclick: (ev) => {
        ev.preventDefault();
        e.weekdays = e.weekdays.includes(i) ? e.weekdays.filter((x) => x !== i) : [...e.weekdays, i].sort();
        renderWd();
      } }, d)));
      wdBox.appendChild(h("span", { class: "muted", style: { fontSize: "12px", marginLeft: "6px" } }, e.weekdays.length ? "" : "täglich"));
    };
    renderWd();

    // overlays chosen directly (event type "Overlay aktivieren"); older events of other types may still have some
    const overlayOpts = () => this.data.layouts.filter((l) => l.purpose === "overlay")
      .map((l) => [l.id, (l.folder ? this.folderLabel(l.folder) + " › " : "") + l.name + (l.enabled === false ? " (inaktiv)" : "")])
      .sort((a, b) => a[1].localeCompare(b[1], "de", { sensitivity: "base", numeric: true }));
    const overlayPicker = () => (overlayOpts().length
      ? field("Overlays", multiCheck(e.overlay_ids, overlayOpts(), (v) => { e.overlay_ids = v; drawLegacy(); }))
      : h("p", { class: "muted" }, "Noch keine Overlays – unter Layouts → „+ Overlay“ anlegen."));
    const legacyBox = h("div");
    const drawLegacy = () => {
      legacyBox.innerHTML = "";
      if (e.mode === "overlay" || !e.overlay_ids.length) return;
      legacyBox.append(h("div", { style: { marginTop: "12px" } },
        field("Overlays während des Events", multiCheck(e.overlay_ids, overlayOpts(), (v) => { e.overlay_ids = v; drawLegacy(); })),
        h("p", { class: "muted", style: { fontSize: "12px", marginTop: "-4px" } },
          "Für Overlays gibt es jetzt die eigene Art „Overlay aktivieren“. Hier gewählte bleiben wirksam; zum Entfernen abhaken.")));
    };
    e.overlay_ids = (e.overlay_ids || []).filter((id) => this.data.layouts.some((l) => l.id === id));
    const modeBox = h("div");
    const renderMode = () => {
      modeBox.innerHTML = "";
      if (e.mode === "poster") {
        const thumbs = this.entriesEditor(e.entries);
        modeBox.append(field("Folien (werden abwechselnd eingeblendet)", thumbs),
          h("div", { class: "grid2", style: { gridTemplateColumns: "1fr 1fr 1fr", marginTop: "8px" } },
            field("Alle n Folien einblenden", num(e, "every_n", { min: 0 }), "0 = einmal pro Durchlauf am Ende"),
            field("Dauer (s)", num(e, "duration", { placeholder: "Standard" })),
            field("Bilder einpassen", sel(e, "fit", [["contain", "Ganz zeigen"], ["cover", "Füllen"]]))));
      } else if (["highlight", "promo_items", "promo_cat"].includes(e.mode)) {
        const promo = e.mode !== "highlight";
        const layOpts = [["", "Automatisch (Aktions-Layouts, sonst normale)"], ...this.data.layouts.filter((l) => !["static", "overlay", "print"].includes(l.purpose)).map((l) => [l.id, l.name])];
        const common = h("div", { class: "grid2", style: { gridTemplateColumns: "1fr 1fr" } },
          field("Aktions-Text ({highlight_label})", text(e, "label", { placeholder: promo ? "z. B. Pizza-Woche" : "z. B. Spargelwochen" })),
          field("Layout", sel(e, "layout_id", layOpts)),
          field(promo ? "Alle n Folien eine Aktionsfolie einschieben" : "Zusätzlich alle n Folien einschieben", num(e, "every_n", { min: 0 }),
            "0 = nur in der laufenden Präsentation markieren; sonst der Reihe nach durch die Produkte"),
          field("Dauer (s)", num(e, "duration", { placeholder: "Standard" })));
        if (!promo) { modeBox.append(common, this.itemPickerTable(e)); }
        else {
          // price
          if (!e.price_mode) e.price_mode = e.mode === "promo_items" ? "fixed" : "fixed";
          if (e.mode === "promo_cat" && e.price_mode === "each") e.price_mode = "fixed";
          e.item_prices = e.item_prices || {};
          if (e.rounding === undefined) e.rounding = 0.1;
          const priceBox = h("div", { style: { marginTop: "10px" } });
          let picker = null;
          const drawPrice = () => {
            priceBox.innerHTML = "";
            const modes = [["fixed", "Ein Aktionspreis für alle"], ...(e.mode === "promo_items" ? [["each", "Eigener Preis pro Produkt"]] : []), ["percent", "Rabatt in %"], ["", "Kein Aktionspreis (nur hervorheben)"]];
            priceBox.append(h("div", { class: "grid2", style: { gridTemplateColumns: "1.4fr 1fr 1fr" } },
              field("Preisanpassung", sel(e, "price_mode", modes, { onChange: () => { drawPrice(); drawItems(); } })),
              e.price_mode === "fixed" ? field("Aktionspreis", num(e, "promo_price", { step: 0.1, placeholder: "z. B. 11" })) : null,
              e.price_mode === "percent" ? field("Rabatt (%)", num(e, "percent", { min: 0, max: 100, placeholder: "z. B. 20" })) : null,
              e.price_mode === "percent" ? field("Runden auf", sel(e, "rounding", [[0.01, "0,01 €"], [0.05, "0,05 €"], [0.1, "0,10 €"], [0.5, "0,50 €"], [1, "1,00 €"]], { onChange: (v) => { e.rounding = Number(v); } })) : null,
              e.price_mode === "each" ? h("p", { class: "muted", style: { fontSize: "12px", alignSelf: "end" } }, "Preis pro Produkt in der Tabelle unten eintragen.") : null));
            priceBox.append(h("p", { class: "muted", style: { fontSize: "12px" } },
              "Auf den Fernsehern: {price} = Aktionspreis, {price_regular} = Normalpreis (z. B. durchgestrichen mit Bedingung „Nur bei Aktionspreis“). Prozent-Rabatte gelten auch für den 2. Preis."));
          };
          const itemsBox = h("div");
          const drawItems = () => {
            itemsBox.innerHTML = "";
            if (e.mode === "promo_items") {
              picker = this.itemPickerTable(e, { prices: e.price_mode === "each" ? e.item_prices : null });
              itemsBox.append(picker);
            } else {
              e.categories = e.categories || []; e.exclude_ids = e.exclude_ids || [];
              const inCats = () => this.data.items.filter((i) => e.categories.includes(i.category));
              picker = this.itemPickerTable(e, {
                key: "exclude_ids", only: inCats, label: "Produkte der gewählten Kategorien – Haken = von der Aktion ausnehmen",
                selLabel: "Nur ausgenommene", unselLabel: "Nur in der Aktion",
                empty: "Oben eine oder mehrere Kategorien wählen.",
                countText: (n) => `${inCats().length - inCats().filter((i) => e.exclude_ids.includes(i.id)).length} in der Aktion · ${n} ausgenommen`,
              });
              itemsBox.append(
                field("Kategorien (neue Produkte sind automatisch dabei)", multiCheck(e.categories,
                  [...this.data.categories].sort((a, b) => (a.sort || 0) - (b.sort || 0)).map((c) => [c.id, c.name]),
                  (v) => { e.categories = v; picker.redraw(); })),
                picker);
            }
          };
          drawPrice(); drawItems();
          modeBox.append(common, priceBox, itemsBox);
        }
      } else if (e.mode === "theme") {
        e.tags = e.tags || [];
        const info = h("div", { style: { marginTop: "10px" } });
        const showInfo = () => {
          info.innerHTML = "";
          const lays = this.data.layouts.filter((l) => this.tagMatch(l, e.tags));
          const prod = lays.filter((l) => (l.purpose || "item") !== "overlay");
          const ovs = this.data.layouts.filter((l) => l.purpose === "overlay" && (this.tagMatch(l, e.tags) || (e.overlay_ids || []).includes(l.id)));
          info.append(
            h("div", { class: "lbl muted", style: { fontSize: "12px" } }, "Während des Events"),
            h("div", null, h("b", null, "Overlays: "), ovs.length ? ovs.map((l) => l.name).join(", ") : h("span", { class: "muted" }, "keine")),
            h("div", null, h("b", null, "Produkt-/Aktions-Layouts: "), prod.length ? prod.map((l) => l.name).join(", ") : h("span", { class: "muted" }, "keine eigenen – die normalen Layouts laufen weiter")));
        };
        showInfo();
        modeBox.append(
          field("Tags", tagInput(e.tags, showInfo, this.allTags(), "z. B. Advent")),
          info,
          h("p", { class: "muted", style: { fontSize: "12px" } },
            "Solange das Event aktiv ist, werden Produkt-Layouts mit diesen Tags verwendet (gibt es keine, die normalen) und alle Overlays mit diesen Tags darübergelegt (Overlays ohne Tags: Art „Overlay aktivieren“). ",
            "Ohne aktive Tags laufen nur Layouts ohne Tag."));
      } else if (e.mode === "overlay") {
        modeBox.append(overlayPicker(),
          h("p", { class: "muted", style: { fontSize: "12px" } },
            "Solange das Event aktiv ist, liegen die angehakten Overlays über jeder Produktfolie – auf den Fernsehern, für die das Event gilt. ",
            "Unabhängig von Tags; neue Overlays brauchen dafür keinen Tag."));
      } else if (e.mode === "override") {
        modeBox.append(
          h("div", { class: "grid2", style: { gridTemplateColumns: "1fr 1fr" } },
            field("Präsentation", sel(e, "presentation_id", this.presentationOptions(null))),
            field("Priorität (höher gewinnt)", num(e, "priority"))),
          h("p", { class: "muted", style: { fontSize: "12px" } }, "Manuelle Auswahl (Select in HA / Übersicht) hat immer Vorrang vor dem Kalender."));
      }
    };
    renderMode();
    drawLegacy();

    const left = h("div", null,
      sec("Wann"),
      h("div", { class: "row", style: { alignItems: "flex-end" } },
        h("span", { class: "grow" }, field("Titel", text(e, "title", { placeholder: "z. B. Weihnachtsfeier Firma X" }))),
        h("span", { style: { paddingBottom: "8px" } }, check(e, "enabled", "Aktiv"))),
      h("div", { class: "grid2", style: { gridTemplateColumns: "1fr 1fr", marginTop: "8px" } },
        field("Datum von", text(e, "date_from", { type: "date" })), field("Datum bis", text(e, "date_to", { type: "date" })),
        field("Zeit von", text(e, "time_from", { type: "time" })), field("Zeit bis", text(e, "time_to", { type: "time" }))),
      h("small", { class: "muted" }, "Leere Felder = unbegrenzt / ganztägig. Zeitfenster über Mitternacht (z. B. 18:00–02:00) werden unterstützt."),
      h("div", { class: "field", style: { marginTop: "10px" } }, h("span", { class: "lbl" }, "Wochentage"), wdBox));
    const playerSec = h("div", { class: "evplayer" },
      sec("Fernseher & Gruppen"),
      targetsBox,
      h("p", { class: "muted", style: { fontSize: "12px", margin: "6px 0 0" } },
        "Die genaueste Zeile gilt: Fernseher vor Gruppe vor „Alle Fernseher“. „Einschalten“ gilt auch außerhalb der Öffnungszeiten, „Ausschalten“ auch während der Öffnungszeiten."));
    const right = h("div", null,
      sec("Einstellungen"),
      field("Art", sel(e, "mode", MODES, { onChange: () => { renderMode(); drawLegacy(); } })),
      h("div", { style: { marginTop: "8px" } }, modeBox),
      legacyBox,
      this.hideOthersBox(e));
    const content = h("div", null, h("div", { class: "evdlg" }, left, right), playerSec);
    modal(this.root, e.id ? "Event bearbeiten" : "Neues Event", content, [
      ...(e.id ? [["Löschen", async (c) => { if (await this.remove("events", e.id, e.title)) c(); }, "danger"]] : []),
      // new event based on the one open now (including changes not saved yet); the original stays as it was
      ...(e.id ? [["Duplizieren", (c) => { c(); this.editEvent({ ...clone(e), id: undefined, title: (e.title || "") + " (Kopie)" }); }]] : []),
      ["Abbrechen", (c) => c()],
      ["Speichern", async (c) => {
        if (!e.title) { this.toast("Titel fehlt", true); return; }
        delete e.media_id;
        if (e.mode === "poster") e.media_ids = e.entries.filter((x) => x.kind === "media").map((x) => x.id);
        // compatibility fields for older versions (groups showing the content, power per group)
        const tg = (g) => e.targets.find((r) => r.kind === "group" && r.id === g.id) || e.target_default;
        e.groups = e.target_default.content === "event" ? [] : this.data.groups.filter((g) => tg(g).content === "event").map((g) => g.id);
        e.power_groups = {};
        for (const g of this.data.groups) if (tg(g).power) e.power_groups[g.id] = tg(g).power;
        e.power_on = evPower(e).on;
        await this.save("events", e); c(); this.render();
      }, "primary"],
    ], { wide: true });
  }

  // filterable / sortable product table with checkboxes (bound to obj.item_ids)
  /**
   * Filterable / sortable product table with checkboxes.
   * opts.key: array of obj holding the checked ids (default item_ids)
   * opts.only: () => item list to show (e.g. products of the chosen categories)
   * opts.prices: object {item_id: price} → extra column with an input for checked rows
   * opts.label / opts.countText: texts
   */
  /** Editable thumbnail list of images / static layouts ([{kind: media|layout, id}]). */
  entriesEditor(list) {
    const thumbs = h("div", { class: "row", style: { alignItems: "flex-start" } });
    const statics = this.data.layouts.filter((l) => l.purpose === "static");
    const addLay = { id: "" };
    const fill = () => {
      thumbs.innerHTML = "";
      list.forEach((en, idx) => {
        const move = (d) => { const j = idx + d; if (j < 0 || j >= list.length) return; [list[idx], list[j]] = [list[j], list[idx]]; fill(); };
        let pic, label;
        if (en.kind === "layout") {
          const lay = this.data.layouts.find((l) => l.id === en.id);
          pic = h("canvas", { class: "thumb", style: { width: "120px", height: "70px", objectFit: "contain", background: "#000" } });
          if (lay) this.thumb(pic, lay, { restaurant: this.data.settings.restaurant_name }, 240);
          label = lay ? "Layout: " + lay.name : "Layout (gelöscht)";
        } else {
          const m = this.mediaById(en.id);
          pic = this.thumbImg(m, { class: "thumb", style: { width: "120px", height: "70px", objectFit: "contain", background: "#000" } });
          label = m ? m.name : "Bild (gelöscht)";
        }
        thumbs.appendChild(withMenu(h("div", { style: { width: "124px" } }, pic,
          h("div", { class: "muted", style: { fontSize: "11px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, title: label }, label),
          h("div", { class: "row", style: { gap: "0" } },
            iconBtn(I.left, "Nach vorne", () => move(-1)),
            iconBtn(I.right, "Nach hinten", () => move(1)),
            iconBtn(I.del, "Entfernen", () => { list.splice(idx, 1); fill(); }, "danger"))), () => [
          ["Nach vorne", () => move(-1), "", idx === 0],
          ["Nach hinten", () => move(1), "", idx === list.length - 1],
          "-",
          ["Entfernen", () => { list.splice(idx, 1); fill(); }, "danger"],
        ]));
      });
      thumbs.appendChild(h("div", { style: { display: "flex", flexDirection: "column", gap: "6px" } },
        btn("+ Bild / Plakat / Video", async () => { const m = await this.pickMedia("poster", true); if (m) { list.push({ kind: "media", id: m.id }); fill(); } }, "small"),
        statics.length
          ? sel(addLay, "id", [["", "+ Statisches Layout …"], ...statics.map((l) => [l.id, (l.folder ? this.folderLabel(l.folder) + " › " : "") + l.name]).sort((x, y) => x[1].localeCompare(y[1], "de", { sensitivity: "base", numeric: true }))], { onChange: (v) => { if (v) { list.push({ kind: "layout", id: v }); addLay.id = ""; fill(); } } })
          : h("span", { class: "muted", style: { fontSize: "12px", maxWidth: "200px" } }, "Für Layouts hier: unter Layouts ein Layout mit Zweck „Statisch“ anlegen.")));
    };
    fill();
    return thumbs;
  }

  /** Share of a layout among the layouts competing with it (same purpose, format and tag group). */
  layoutShare(lay) {
    const purpose = lay.purpose || "item";
    if (lay.enabled === false || ["static", "overlay", "print"].includes(purpose)) return null;
    const asp = (l) => (l.width || 1) / (l.height || 1);
    const tagKey = (l) => [...(l.tags || [])].sort().join("|");
    const all = this.data.layouts.map((l) => (l.id === lay.id ? lay : l));
    if (!lay.id) all.push(lay);
    const pool = all.filter((l) => l.enabled !== false && (l.purpose || "item") === purpose
      && Math.abs(asp(l) - asp(lay)) < 0.15 && tagKey(l) === tagKey(lay));
    const w = (l) => Math.max(1, parseInt(l.weight, 10) || 1);
    const sum = pool.reduce((a, l) => a + w(l), 0);
    const rule = lay.applies_to || {};
    return {
      pct: Math.round((w(lay) / sum) * 100), count: pool.length,
      restricted: !!((rule.types || []).length || (rule.categories || []).length || (rule.exclude_categories || []).length),
      text: `≈ ${Math.round((w(lay) / sum) * 100)} % der ${purpose === "highlight" ? "Aktionsfolien" : "Produktfolien"} im ${asp(lay) >= 1 ? "Querformat" : "Hochformat"}`
        + ((lay.tags || []).length ? ` (Tags ${(lay.tags || []).join(", ")})` : ""),
    };
  }

  itemPickerTable(obj, opts = {}) {
    const key = opts.key || "item_ids";
    obj[key] = obj[key] || [];
    const st = { q: "", category: "", only: "", sort: "category", dir: 1 };
    const box = h("div");
    const info = h("span", { class: "muted", style: { fontSize: "12px" } });
    const draw = () => {
      box.innerHTML = "";
      const chosen = new Set(obj[key]);
      const q = st.q.toLowerCase();
      const list = (opts.only ? opts.only() : this.data.items)
        .filter((i) => !q || `${i.name} ${i.description || ""}`.toLowerCase().includes(q))
        .filter((i) => !st.category || i.category === st.category)
        .filter((i) => !st.only || (st.only === "sel" ? chosen.has(i.id) : !chosen.has(i.id)))
        .sort((a, b) => {
          let r = 0;
          if (st.sort === "name") r = a.name.localeCompare(b.name, "de");
          else if (st.sort === "price") r = (Number(a.price) || 0) - (Number(b.price) || 0);
          else r = (this.catSort(a.category) - this.catSort(b.category)) || ((a.sort || 0) - (b.sort || 0)) || a.name.localeCompare(b.name, "de");
          return r * st.dir;
        });
      const allOn = list.length && list.every((i) => chosen.has(i.id));
      const head = (key, label) => h("th", { style: { cursor: "pointer", userSelect: "none" }, onclick: () => { st.dir = st.sort === key ? -st.dir : 1; st.sort = key; draw(); } },
        label, st.sort === key ? (st.dir > 0 ? " ▲" : " ▼") : "");
      box.appendChild(h("div", { class: "pickt" }, h("table", null,
        h("tr", null,
          h("th", null, h("input", { type: "checkbox", checked: allOn, title: "Alle angezeigten auswählen", onchange: (ev) => {
            const ids = new Set(obj[key]);
            for (const i of list) ev.target.checked ? ids.add(i.id) : ids.delete(i.id);
            obj[key] = [...ids]; draw(); if (opts.onChange) opts.onChange();
          } })),
          head("name", "Produkt"), head("category", "Kategorie"), head("price", "Preis"),
          opts.prices ? h("th", null, "Aktionspreis") : null),
        list.map((i) => h("tr", { class: i.active === false ? "inactive" : "", style: { cursor: "pointer" }, onclick: (ev) => {
          if (ev.target.tagName === "INPUT") return;
          obj[key] = chosen.has(i.id) ? obj[key].filter((x) => x !== i.id) : [...obj[key], i.id]; draw(); if (opts.onChange) opts.onChange();
        } },
          h("td", null, h("input", { type: "checkbox", checked: chosen.has(i.id), onchange: (ev) => {
            obj[key] = ev.target.checked ? [...obj[key], i.id] : obj[key].filter((x) => x !== i.id); draw(); if (opts.onChange) opts.onChange();
          } })),
          h("td", null, i.name), h("td", null, this.catName(i.category)), h("td", { style: { whiteSpace: "nowrap" } }, this.formatPrice(i.price)),
          opts.prices ? h("td", null, chosen.has(i.id) ? h("input", { class: "newp", inputmode: "decimal", style: { width: "90px", textAlign: "right" },
            value: opts.prices[i.id] === undefined || opts.prices[i.id] === null ? "" : String(opts.prices[i.id]).replace(".", ","), placeholder: "Preis",
            onclick: (ev) => ev.stopPropagation(),
            oninput: (ev) => { const v = num_(ev.target.value); if (v === null || isNaN(v)) delete opts.prices[i.id]; else opts.prices[i.id] = v; } }) : null) : null)))));
      if (!list.length) box.appendChild(h("p", { class: "muted" }, opts.empty || "Keine Produkte für diesen Filter."));
      info.textContent = opts.countText ? opts.countText(obj[key].length) : `${obj[key].length} ausgewählt`;
    };
    draw();
    const cats = [["", "Alle Kategorien"], ...[...this.data.categories].sort((a, b) => (a.sort || 0) - (b.sort || 0)).map((c) => [c.id, c.name])];
    const wrap = h("div", { class: "field", style: { marginTop: "8px" } },
      h("span", { class: "lbl" }, opts.label || "Produkte"),
      h("div", { class: "row", style: { gap: "6px", marginBottom: "6px" } },
        h("span", { style: { flex: "1", minWidth: "120px" } }, text(st, "q", { placeholder: "Suchen…", onChange: draw })),
        sel(st, "category", cats, { onChange: draw }),
        sel(st, "only", [["", "Alle"], ["sel", opts.selLabel || "Nur ausgewählte"], ["unsel", opts.unselLabel || "Nur nicht ausgewählte"]], { onChange: draw }),
        info),
      box);
    wrap.redraw = draw;
    return wrap;
  }

  // ================================================================== HOURS
  tab_hours() {
    const s = clone(this.data.settings);
    s.opening_hours = s.opening_hours || {};
    s.special_days = s.special_days || [];
    const daysBox = h("div");
    const renderDays = () => {
      daysBox.innerHTML = "";
      for (let d = 0; d < 7; d++) {
        const list = (s.opening_hours[d] = s.opening_hours[d] || []);
        const prev = (d + 6) % 7; // Monday copies Sunday
        daysBox.appendChild(h("div", { class: "dayrow" },
          h("b", null, WEEKDAYS_LONG[d]),
          h("div", { class: "ivs" },
            list.length ? null : h("span", { class: "muted" }, "Ruhetag"),
            list.map((iv, idx) => h("span", { class: "ivchip" },
              text(iv, "open", { type: "time" }), h("span", { class: "muted" }, "–"), text(iv, "close", { type: "time" }), h("span", { class: "muted" }, "Uhr"),
              iconBtn(I.del, "Zeitraum entfernen", () => { list.splice(idx, 1); renderDays(); }, "danger")))),
          h("div", { class: "dayacts" },
            btn("+ Zeitraum", () => { list.push({ open: "11:00", close: "22:00" }); renderDays(); }, "small"),
            btn(d === 0 ? "wie Sonntag" : "wie Vortag", () => { s.opening_hours[d] = clone(s.opening_hours[prev] || []); renderDays(); }, "small"))));
      }
    };
    renderDays();
    const specBox = h("div");
    const renderSpec = () => {
      specBox.innerHTML = "";
      specBox.appendChild(h("table", null, h("tr", null, ["Datum", "Geschlossen", "Geöffnet", "Grund / Notiz", ""].map((t) => h("th", null, t))),
        s.special_days.map((sd, idx) => {
          if (!sd.intervals) sd.intervals = specialIntervals(sd);
          if (!sd.closed && !sd.intervals.length) sd.intervals.push({ open: "11:00", close: "22:00" });
          return h("tr", null,
            h("td", null, text(sd, "date", { type: "date" })),
            h("td", null, check(sd, "closed", "", { onChange: renderSpec })),
            h("td", null, sd.closed ? h("span", { class: "muted" }, "–") : h("div", { class: "ivs", style: { display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" } },
              sd.intervals.map((iv, j) => h("span", { class: "ivchip" },
                text(iv, "open", { type: "time" }), h("span", { class: "muted" }, "–"), text(iv, "close", { type: "time" }), h("span", { class: "muted" }, "Uhr"),
                sd.intervals.length > 1 ? iconBtn(I.del, "Zeitraum entfernen", () => { sd.intervals.splice(j, 1); renderSpec(); }, "danger") : null)),
              btn("+ Zeitraum", () => { sd.intervals.push({ open: "17:00", close: "22:00" }); renderSpec(); }, "small"))),
            h("td", null, text(sd, "note", { placeholder: "z. B. Heiligabend" })),
            h("td", null, iconBtn(I.del, "Sondertag entfernen", () => { s.special_days.splice(idx, 1); renderSpec(); }, "danger")));
        })));
    };
    renderSpec();
    const saveHours = async () => {
      for (const sd of s.special_days) { const ivs = specialIntervals(sd); sd.open = ivs[0] ? ivs[0].open : ""; sd.close = ivs.length ? ivs.at(-1).close : ""; }
      await this.api("PUT", "/settings", { opening_hours: s.opening_hours, special_days: s.special_days, pre_run_min: s.pre_run_min, post_run_min: s.post_run_min,
        special_days_lead: s.special_days_lead, special_days_window: s.special_days_window, opening_hours_text: s.opening_hours_text || "" });
      await this.refresh(); this.toast("Gespeichert");
    };
    const save1 = btn("Speichern", saveHours, "primary"), save2 = btn("Speichern", saveHours, "primary");
    const hoursState = () => JSON.stringify([s.opening_hours, s.special_days, s.pre_run_min, s.post_run_min, s.special_days_lead, s.special_days_window, s.opening_hours_text || ""]);
    const origHours = hoursState();
    this.dirtyCheck = () => hoursState() !== origHours;
    const mark = () => setTimeout(() => { const d = this.dirtyCheck(); setDirty(save1, d); setDirty(save2, d); });
    const root = h("div", null,
      h("div", { class: "card" }, h("div", { class: "row" }, h("h2", { class: "grow", style: { margin: 0 } }, "Öffnungszeiten"), save1),
        h("p", { class: "muted" }, "Schließzeiten nach Mitternacht (z. B. 02:00) sind möglich. Gruppen mit Modus „Nach Öffnungszeiten“ schalten die Fernseher automatisch."),
        daysBox,
        h("div", { class: "row", style: { marginTop: "12px" } },
          field("Vorlauf (vor Öffnung einschalten)", h("span", { class: "unitinp" }, num(s, "pre_run_min", { min: 0 }), h("span", { class: "unit" }, "Minuten"))),
          field("Nachlauf (nach Schließung ausschalten)", h("span", { class: "unitinp" }, num(s, "post_run_min", { min: 0 }), h("span", { class: "unit" }, "Minuten")))),
        h("h3", { class: "sec" }, "Text auf den Fernsehern"),
        h("p", { class: "muted", style: { fontSize: "13px" } }, "Platzhalter für Text-Ebenen: ",
          h("span", { class: "pill mono" }, "{opening_hours}"), " und ", h("span", { class: "pill mono" }, "{opening_hours_compact}"),
          ". Aufeinanderfolgende Tage mit gleichen Zeiten werden zusammengefasst. Passt das Ergebnis nicht, rechts einen eigenen Text eintragen – er ersetzt dann beide."),
        (() => {
          const autoBox = h("pre", { class: "ohprev" });
          const compactBox = h("pre", { class: "ohprev" });
          const upd = () => {
            const f = this.openingHoursFields({ ...s, opening_hours_text: "" });
            autoBox.textContent = f.opening_hours; compactBox.textContent = f.opening_hours_compact;
          };
          upd();
          daysBox.addEventListener("input", upd); daysBox.addEventListener("change", upd);
          daysBox.addEventListener("click", () => setTimeout(upd));
          return h("div", { class: "grid2", style: { gridTemplateColumns: "1fr 1fr 1.4fr" } },
            field("Automatisch: {opening_hours}", autoBox),
            field("Automatisch: {opening_hours_compact}", compactBox),
            field("Eigener Text (optional, ersetzt beide)", text(s, "opening_hours_text", { multiline: true, rows: 6, placeholder: "z. B.\nMontag und Dienstag:\nRuhetag\nMittwoch bis Sonntag:\n11:30 bis 14:00 und 17:00 bis 22:00" })));
        })()),
      h("div", { class: "card" }, h("div", { class: "row" }, h("h2", { class: "grow", style: { margin: 0 } }, "Sondertage (Feiertage, Betriebsurlaub)"),
        btn("+ Sondertag", () => { s.special_days.push({ date: isoDate(new Date()), closed: true }); renderSpec(); }), save2),
        specBox,
        h("h3", { class: "sec" }, "Anzeige auf den Fernsehern"),
        h("div", { class: "row" },
          field("Ankündigen ab", h("span", { class: "unitinp" }, num(s, "special_days_lead", { min: 0, placeholder: "7" }), h("span", { class: "unit" }, "Tage vorher"))),
          field("Liste umfasst", h("span", { class: "unitinp" }, num(s, "special_days_window", { min: 1, placeholder: "21" }), h("span", { class: "unit" }, "Tage ab heute")))),
        h("p", { class: "muted", style: { fontSize: "13px" } },
          "Liegt ein Sondertag innerhalb der Ankündigungsfrist, wird automatisch der Tag ", h("span", { class: "tag", style: { paddingRight: "10px" } }, "Sondertage"),
          " aktiv – Overlays und Layouts mit diesem Tag erscheinen dann von selbst (ohne Kalender-Event). In Text-Ebenen liefern ",
          h("span", { class: "pill mono" }, "{special_days}"), " und ", h("span", { class: "pill mono" }, "{special_days_with_notes}"),
          " die Liste aller Sondertage im Zeitraum, eine Zeile pro Tag; vergangene Tage fallen automatisch heraus.")));
    // any edit / added or removed row marks the page as unsaved
    root.addEventListener("input", mark);
    root.addEventListener("change", mark);
    root.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b && !b.classList.contains("save")) mark(); });
    return root;
  }
}
