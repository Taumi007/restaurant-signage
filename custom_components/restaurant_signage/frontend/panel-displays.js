// Restaurant Signage – Admin-Panel: Fernseher, Gruppen und Vorschau.
// Methoden von SignagePanel (panel.js), dort per mixin() eingehängt – `this` ist das Panel.
import { h, icon, I, field, sel, check, btn, icoBtn, modal, clone, iconBtn, text, multiCheck, num, confirmBox } from "./ui.js";
import { overlayMode, renderMedia, renderLayout, overlaysFor } from "./render.js";
import { isoDate, MODES, WEEKDAYS, POWER_MODES } from "./panel-shared.js";

export class DisplaysPart {
  // ================================================================== CALENDAR
  // ================================================================== PREVIEW (time machine)
  tab_preview() {
    const now = new Date();
    if (!this.pv) this.pv = { display_id: (this.data.displays[0] || {}).id || "", date: isoDate(now),
      time: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`, manual: false, result: null };
    const pv = this.pv;
    const out = h("div");
    const load = async () => {
      const d = this.data.displays.find((x) => x.id === pv.display_id);
      if (!d) { this.toast("Bitte einen Fernseher wählen"); return; }
      out.innerHTML = ""; out.appendChild(h("p", { class: "muted" }, "Wird berechnet …"));
      try {
        pv.seed = String(Math.floor(Math.random() * 1e9));
        pv.result = await this.api("GET", `/play/${d.token}/playlist?preview=1&at=${encodeURIComponent(pv.date + "T" + (pv.time || "12:00"))}&manual=${pv.manual ? 1 : 0}&seed=${pv.seed}`);
        pv.key = `${pv.display_id}|${pv.date}|${pv.time}|${pv.manual}`;
        showResult();
      } catch (e) { out.innerHTML = ""; out.appendChild(h("p", { class: "muted" }, "Fehler: " + e.message)); }
    };
    const setNow = () => {
      const n = new Date(); pv.date = isoDate(n);
      pv.time = `${String(n.getHours()).padStart(2, "0")}:${String(n.getMinutes()).padStart(2, "0")}`; this.render();
    };
    const showResult = () => {
      out.innerHTML = "";
      const pl = pv.result;
      if (!pl) return;
      const d = this.data.displays.find((x) => x.id === pv.display_id) || {};
      const info = pl.preview || {};
      const layName = (id) => (pl.layouts[id] || this.data.layouts.find((l) => l.id === id) || {}).name || "?";
      const evLabel = (e) => `${e.title} (${(MODES.find(([k]) => k === e.mode) || [0, e.mode])[1]})`;
      const line = (label, ...val) => h("div", { class: "row", style: { gap: "8px", margin: "4px 0", alignItems: "baseline" } },
        h("span", { class: "muted", style: { minWidth: "150px" } }, label), h("span", null, ...val));
      out.appendChild(h("div", { class: "card" },
        h("h3", { style: { marginTop: 0 } }, `${d.name || ""} – ${new Date(pv.date + "T" + pv.time).toLocaleString("de-AT", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}`),
        line("Präsentation", pl.blank ? "Schwarz" : pl.camera ? "Kamera" : h("b", null, pl.presentation.name || "–"), h("span", { class: "muted" }, ` · ${pl.presentation.source}`)),
        line("Öffnungszeiten", `${info.opening || "–"} · ${info.open ? "geöffnet" : "geschlossen"}`),
        line("Fernseher laut Zeitplan", info.power === null || info.power === undefined ? "manuell" : info.power ? "an" : "aus (Vorschau zeigt trotzdem das Programm)"),
        line("Aktive Events", (pl.events || []).length ? pl.events.map(evLabel).join(", ") : "keine"),
        line("Aktive Tags", (pl.themes || []).length ? pl.themes.map((t) => h("span", { class: "tag", style: { paddingRight: "10px", marginRight: "4px" } }, t)) : "keine"),
        line("Overlays", (pl.overlays || []).length ? pl.overlays.map(layName).join(", ") : "keine"),
        line("Folien", (() => { const t = Math.round(pl.slides.reduce((a, x) => a + (x.duration || 0), 0)); return `${pl.slides.length} · ein Durchlauf ≈ ${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")} min`; })())));
      if (!pl.slides.length) return;
      const W = pl.display.width, H = pl.display.height;
      const tw = W >= H ? 300 : 170;
      const grid = h("div", { class: "grid", style: { gridTemplateColumns: `repeat(auto-fill,minmax(${tw}px,1fr))` } });
      const SRC = { presentation: ["Präsentation", ""], poster: ["Eingeschoben", "#8e44ad"], promo: ["Aktion", "#c2185b"], highlight: ["Hervorhebung", "#e67e22"] };
      // pick a layout per slide like the player does (weighted random, never the same twice in a row)
      let lastLay = null;
      for (const sl of pl.slides) {
        const ids = sl.layouts || [];
        if (!ids.length) continue;
        const pool = new Set(ids).size > 1 && lastLay ? ids.filter((x) => x !== lastLay) : ids;
        sl.preview_layout = lastLay = pool[Math.floor(Math.random() * pool.length)];
      }
      pl.slides.forEach((sl, i) => {
        const cv = h("canvas", { style: { width: "100%", height: "auto", aspectRatio: `${W}/${H}`, background: "#000", display: "block", borderRadius: "6px" } });
        const uniq = [...new Set(sl.layouts || [])];
        const src = SRC[(sl.why || {}).src] || ["", ""];
        const name = sl.kind === "media" ? sl.title : sl.kind === "camera" ? "Kamera" : (sl.data && sl.data.name) || (uniq[0] ? layName(uniq[0]) : "");
        const badges = [
          src[1] ? h("span", { class: "pill", style: { background: src[1], color: "#fff" } }, src[0]) : null,
          sl.event && (sl.why || {}).src === "presentation" ? h("span", { class: "pill", style: { background: sl.event.mode === "highlight" ? "#e67e22" : "#c2185b", color: "#fff" } },
            (sl.event.mode === "highlight" ? "Hervorgehoben: " : "Aktion: ") + sl.event.title) : null,
          sl.data && sl.data.on_sale ? h("span", { class: "muted" }, `${sl.data.price} statt ${sl.data.price_regular}`) : null,
        ];
        // only the tags that brought a layout / overlay into the playlist
        const themesLc = (pl.themes || []).map((t) => String(t).toLowerCase());
        const respTags = (id) => ((pl.layouts[id] || {}).tags || []).filter((t) => themesLc.includes(String(t).trim().toLowerCase()));
        const tagBadges = (tags) => tags.map((t) => h("span", { class: "tagb" }, t));
        const expander = (title, ids, hint, tagIds = ids) => {
          const list = h("div", { class: "pvx-list", style: { display: "none" } },
            ids.map((id) => h("div", { class: "pvx-row" }, h("span", null, layName(id)), ...tagBadges(respTags(id)))),
            hint ? h("div", { class: "muted" }, hint) : null);
          const allTags = [...new Set(tagIds.flatMap(respTags))];
          const head = h("div", { class: "pvx-head", onclick: (ev) => {
            ev.stopPropagation(); const open = list.style.display === "none";
            list.style.display = open ? "block" : "none"; head.classList.toggle("open", open);
          } }, h("span", { class: "pvx-arrow" }, icon(I.chev)), h("span", null, title), ...tagBadges(allTags));
          return h("div", { class: "pvx" }, head, list);
        };
        const ovMode = (id) => overlayMode(pl.layouts[id] || {});
        const overlays = sl.kind === "item" && uniq.length && !uniq.every((id) => ovMode(id) === "none") ? (pl.overlays || []) : [];
        const layText = sl.kind === "item" && uniq.length
          ? h("div", null,
            expander(uniq.length > 1 ? `${uniq.length} Layouts im Wechsel · Bild: „${layName(sl.preview_layout)}“` : `Layout „${layName(uniq[0])}“`, uniq.length > 1 ? uniq : [], sl.layout_src, uniq),
            overlays.length ? expander(`${overlays.length} ${overlays.length > 1 ? "Overlays" : "Overlay"} darüber`, overlays, [overlays.length > 1 ? "Alle Overlays werden gleichzeitig über das Layout gelegt." : "", uniq.some((id) => ovMode(id) === "none") ? "Einige Layouts zeigen keine Overlays." : "", uniq.some((id) => ovMode(id) === "static") ? "Einige Layouts zeigen Overlays ohne animierte Effekte." : ""].filter(Boolean).join(" ")) : null)
          : null;
        grid.appendChild(h("div", { class: "card", style: { margin: 0, padding: "10px", cursor: "pointer" }, title: "Klick: Player ab dieser Folie starten", onclick: () => this.previewPlayer(d, pv, i, W, H, sl.preview_layout) },
          h("div", { style: { position: "relative" } }, cv,
            h("span", { style: { position: "absolute", right: "6px", bottom: "6px", background: "#000b", color: "#fff", borderRadius: "10px", padding: "1px 8px", fontSize: "12px" } }, String(i + 1))),
          h("div", { style: { marginTop: "6px" } }, h("b", null, name || "–"), h("span", { class: "muted", style: { fontSize: "12px" } }, ` · ${sl.duration} s`)),
          h("div", { class: "muted", style: { fontSize: "12px" } }, (sl.why || {}).text || ""),
          layText,
          h("div", { class: "row", style: { gap: "4px", flexWrap: "wrap", marginTop: "4px", fontSize: "12px" } }, badges.filter(Boolean))));
        this.lazyDraw(cv, () => this.previewThumb(cv, pl, sl, tw * 2));
      });
      out.appendChild(grid);
    };
    const bar = h("div", { class: "card" },
      h("div", { class: "row", style: { marginBottom: "8px" } }, h("h2", { class: "grow", style: { margin: 0 } }, "Vorschau"),
        h("span", { class: "muted", style: { fontSize: "12px" } }, "Zeigt, was ein Fernseher zu einem beliebigen Zeitpunkt abspielt – mit Kalender, Aktionen, Tags und geplanten Preisen.")),
      h("div", { class: "row", style: { gap: "12px", alignItems: "end", flexWrap: "wrap" } },
        field("Fernseher", sel(pv, "display_id", this.data.displays.map((x) => [x.id, x.name]))),
        field("Datum", h("input", { type: "date", value: pv.date, onchange: (e) => { pv.date = e.target.value; } })),
        field("Uhrzeit", h("input", { type: "time", value: pv.time, onchange: (e) => { pv.time = e.target.value; } })),
        h("div", { style: { paddingBottom: "8px" } }, check(pv, "manual", "Manuelle Auswahl berücksichtigen")),
        h("div", { class: "grow" }),
        btn("Jetzt", setNow),
        icoBtn(I.play, "Vorschau anzeigen", load, "primary")));
    if (pv.result && pv.key === `${pv.display_id}|${pv.date}|${pv.time}|${pv.manual}`) showResult();
    else if (this.data.displays.length) load();
    else out.appendChild(h("p", { class: "muted" }, "Noch kein Fernseher angelegt."));
    return h("div", null, bar, out);
  }

  async previewThumb(canvas, pl, sl, width) {
    const W = pl.display.width, H = pl.display.height, sc = width / W;
    canvas.width = Math.round(W * sc); canvas.height = Math.round(H * sc);
    const ctx = canvas.getContext("2d");
    ctx.scale(sc, sc);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    if (sl.kind === "media") { await renderMedia(ctx, W, H, sl.url, sl.fit, sl.background); return; }
    if (sl.kind === "camera") { ctx.fillStyle = "#223"; ctx.fillRect(0, 0, W, H); ctx.fillStyle = "#fff"; const k = Math.min(W, H) / 48; ctx.translate(W / 2 - 12 * k, H / 2 - 12 * k); ctx.scale(k, k); ctx.fill(new Path2D(I.camera)); return; }
    const lay = pl.layouts[sl.preview_layout || (sl.layouts || [])[0]];
    if (!lay) return;
    const s = Math.min(W / lay.width, H / lay.height);
    ctx.translate((W - lay.width * s) / 2, (H - lay.height * s) / 2);
    ctx.scale(s, s);
    await renderLayout(ctx, lay, sl.data || {}, pl.media || {}, { effects: false, overlays: overlaysFor(lay, (pl.overlays || []).map((id) => pl.layouts[id])) });
  }

  previewPlayer(d, pv, start, W, H, layout) {
    const portrait = H > W;
    const w = portrait ? 420 : 1000;
    const at = `${pv.date}T${pv.time || "12:00"}`;
    const frame = h("iframe", { src: `/signage/${d.token}?at=${encodeURIComponent(at)}&manual=${pv.manual ? 1 : 0}&start=${start}${pv.seed ? "&seed=" + pv.seed : ""}${layout ? "&layout=" + encodeURIComponent(layout) : ""}`,
      style: { width: w + "px", aspectRatio: `${W}/${H}`, border: 0, background: "#000", maxWidth: "100%" } });
    const key = (k) => { try { frame.contentWindow.dispatchEvent(new KeyboardEvent("keydown", { key: k })); frame.focus(); } catch (e) { /* ignore */ } };
    modal(this.root, `Vorschau: ${d.name}`, h("div", { style: { textAlign: "center" } }, frame,
      h("div", { class: "row", style: { justifyContent: "center", gap: "8px", marginTop: "8px" } },
        icoBtn(I.left, "Zurück", () => key("ArrowLeft")), icoBtn(I.play, "Pause / Weiter", () => key(" ")), icoBtn(I.right, "Weiter", () => key("ArrowRight")),
        h("span", { class: "muted", style: { fontSize: "12px" } }, "Im Bild auch mit ← → und Leertaste"))), [], { wide: !portrait });
    setTimeout(() => frame.focus(), 300);
  }

  // ================================================================== DISPLAYS
  tab_displays() {
    return h("div", null,
      h("div", { class: "card" },
        h("div", { class: "row" }, h("h2", { class: "grow", style: { margin: 0 } }, "TV-Gruppen"),
          btn("+ Gruppe", () => this.editGroup({ name: "", power_mode: "opening_hours", schedule: [], presentation_id: "" }), "primary")),
        this.smartTable("groups", [
          { k: "name", l: "Name", fixed: true, sort: (g) => g.name || "", cell: (g) => h("b", null, g.name) },
          { k: "pres", l: "Standard-Präsentation", sort: (g) => (this.data.presentations.find((p) => p.id === g.presentation_id) || {}).name || "",
            cell: (g) => [(this.data.presentations.find((p) => p.id === g.presentation_id) || { name: "– global –" }).name,
              (g.pres_schedule || []).filter((x) => x.presentation_id).map((x) => h("div", { class: "muted", style: { fontSize: "12px" } },
                `${(x.days || []).length ? x.days.map((i) => WEEKDAYS[i]).join(", ") : "täglich"} ${x.from}–${x.to || "24:00"}: ${(this.data.presentations.find((p) => p.id === x.presentation_id) || { name: "?" }).name}`))] },
          { k: "power", l: "Schaltung", sort: (g) => (POWER_MODES.find(([k]) => k === g.power_mode) || [0, g.power_mode])[1], cell: (g) => (POWER_MODES.find(([k]) => k === g.power_mode) || [0, g.power_mode])[1] },
          { k: "tvs", l: "Fernseher", sort: (g) => this.data.displays.filter((d) => d.group_id === g.id).length,
            cell: (g) => this.data.displays.filter((d) => d.group_id === g.id).map((d) => h("span", { class: "pill" }, d.name)) },
        ], this.data.groups, {
          style: { marginTop: "8px" },
          tr: (g) => ({ ondblclick: () => this.editGroup(clone(g)) }),
          actions: (g) => [iconBtn(I.edit, "Bearbeiten", () => this.editGroup(clone(g))), iconBtn(I.del, "Löschen", () => this.remove("groups", g.id, g.name), "danger")],
        })),
      h("div", { class: "card" },
        h("div", { class: "row" }, h("h2", { class: "grow", style: { margin: 0 } }, "Fernseher / Display Casts"),
          btn("+ Fernseher", () => this.editDisplay({ name: `TV ${this.data.displays.length + 1}`, group_id: (this.data.groups[0] || {}).id || "", width: 3840, height: 2160, rotation: 0 }), "primary")),
        (() => {
          const dsOf = (d) => ((this.status || {}).displays || []).find((x) => x.id === d.id) || {};
          const grp = (d) => (this.data.groups.find((g) => g.id === d.group_id) || {}).name;
          return this.smartTable("displays", [
            { k: "online", l: "Online", hl: "", sort: (d) => (dsOf(d).online ? 0 : 1), cell: (d) => h("span", null, h("span", { class: "dot " + (dsOf(d).online ? "on" : "off") }),
              dsOf(d).cast ? h("span", { class: "pill", title: "RemoteLink: PC-Bildschirm wird gezeigt", style: { marginLeft: "6px" } }, "PC: " + dsOf(d).cast.title, " ",
                h("a", { href: "#", onclick: (e) => { e.preventDefault(); e.stopPropagation(); this.action({ action: "stop_cast", display_id: d.id }); } }, "beenden")) : null) },
            { k: "name", l: "Name", fixed: true, sort: (d) => d.name || "", cell: (d) => h("b", null, d.name) },
            { k: "group", l: "Gruppe", sort: (d) => grp(d) || null, cell: (d) => grp(d) || "–" },
            { k: "format", l: "Format", sort: (d) => [d.width * d.height, d.rotation || 0], cell: (d) => [`${d.width}×${d.height}`, d.rotation ? ` ⟳${d.rotation}°` : ""] },
            { k: "url", l: "Player-URL", cell: (d) => [h("span", { class: "mono" }, dsOf(d).url || ""), iconBtn(I.copy, "Kopieren", () => this.copy(dsOf(d).url || ""))] },
            { k: "control", l: "Steuerung", sort: (d) => d.power_entity || null, tdStyle: { fontSize: "12px" },
              cell: (d) => [d.power_entity || h("span", { class: "muted" }, "keine"), d.url_script ? h("div", { class: "muted" }, "URL: " + d.url_script) : null] },
          ], this.data.displays, {
            style: { marginTop: "8px" },
            tr: (d) => ({ ondblclick: () => this.editDisplay(clone(d)) }),
            actions: (d) => [
              iconBtn(I.remote, "Fernbedienung (Live-Bild, Folie zurück/weiter)", () => this.remoteDisplay(d)),
              iconBtn(I.edit, "Bearbeiten", () => this.editDisplay(clone(d))),
              iconBtn(I.del, "Löschen", () => this.remove("displays", d.id, d.name), "danger")],
          });
        })(),
        h("p", { class: "muted", style: { fontSize: "13px" } },
          "Die Player-URL im UniFi Connect beim Display Cast Pro als „Web“-Quelle eintragen. Jeder Fernseher hat seine eigene, geheime URL (keine Anmeldung nötig). Mit ?debug=1 wird eine Info-Einblendung angezeigt.")));
  }

  /** Time plan for the presentation of a group / TV: [{days, from, to, presentation_id}]. */
  presScheduleEditor(obj, fallback) {
    obj.pres_schedule = obj.pres_schedule || [];
    const box = h("div", { class: "psched" });
    const draw = () => {
      box.innerHTML = "";
      if (obj.pres_schedule.length) box.appendChild(h("div", { class: "psched-row psched-head" },
        h("span", null, "Wochentage (keine = täglich)"), h("span", null, "von"), h("span", null, "bis"), h("span", null, "Präsentation"), h("span")));
      obj.pres_schedule.forEach((en, idx) => {
        en.days = (en.days || []).map(Number);
        const wd = h("div", { class: "toggles" });
        const drawWd = () => {
          wd.innerHTML = "";
          WEEKDAYS.forEach((d, i) => wd.appendChild(h("button", { class: "tgl" + (en.days.includes(i) ? " on" : ""), onclick: (ev) => { ev.preventDefault();
            en.days = en.days.includes(i) ? en.days.filter((x) => x !== i) : [...en.days, i].sort(); drawWd();
          } }, d)));
        };
        drawWd();
        box.appendChild(h("div", { class: "psched-row" }, wd,
          text(en, "from", { type: "time" }), text(en, "to", { type: "time" }),
          sel(en, "presentation_id", [["", "Präsentation wählen …"], ...this.presSorted().map((p) => [p.id, this.presLabel(p)])]),
          iconBtn(I.del, "Zeitfenster entfernen", () => { obj.pres_schedule.splice(idx, 1); draw(); }, "danger")));
      });
      box.appendChild(btn("+ Zeitfenster", () => { obj.pres_schedule.push({ days: [], from: "17:00", to: "", presentation_id: "" }); draw(); }, "small"));
      box.appendChild(h("small", { class: "muted", style: { display: "block", marginTop: "4px" } },
        `Außerhalb der Zeitfenster: ${fallback}. „bis“ leer = bis Mitternacht, über Mitternacht (z. B. 17:00–02:00) geht. Die erste passende Zeile gilt; Kalender-Events und manuelle Auswahl haben Vorrang.`));
    };
    draw();
    return box;
  }

  editGroup(g) {
    g.schedule = g.schedule || [];
    const schedBox = h("div");
    const renderSched = () => {
      schedBox.innerHTML = "";
      if (g.power_mode !== "schedule") return;
      g.schedule.forEach((s, idx) => {
        s.days = s.days || [];
        schedBox.appendChild(h("div", { class: "row", style: { padding: "6px 0", borderBottom: "1px solid var(--line)" } },
          multiCheck(s.days, WEEKDAYS.map((d, i) => [i, d]), (v) => (s.days = v)),
          "Ein", text(s, "on", { type: "time" }), "Aus", text(s, "off", { type: "time" }),
          iconBtn(I.del, "Entfernen", () => { g.schedule.splice(idx, 1); renderSched(); }, "danger")));
      });
      schedBox.appendChild(btn("+ Zeitfenster", () => { g.schedule.push({ days: [0, 1, 2, 3, 4, 5, 6], on: "10:00", off: "23:00" }); renderSched(); }, "small"));
    };
    renderSched();
    modal(this.root, g.id ? "Gruppe bearbeiten" : "Neue Gruppe", h("div", null,
      h("div", { class: "grid2" },
        field("Name", text(g, "name", { placeholder: "z. B. Gastraum, Bar, Terrasse" })),
        field("Standard-Präsentation", sel(g, "presentation_id", this.presentationOptions("– globaler Standard –")))),
      h("div", { style: { margin: "6px 0 14px" } }, field("Präsentation nach Uhrzeit (Normalbetrieb)", this.presScheduleEditor(g, "Standard-Präsentation"))),
      h("div", { style: { margin: "0 0 12px" } },
        check(g, "sync", "Fernseher dieser Gruppe synchron"),
        h("div", { class: "muted", style: { fontSize: "12px", marginTop: "2px" } },
          "Alle Fernseher der Gruppe wechseln gleichzeitig auf dieselbe Folie (gleiches Layout, wenn vorhanden). Einer führt, die anderen folgen; fällt er aus, übernimmt der nächste.")),
      field("Ein-/Ausschalten", sel(g, "power_mode", POWER_MODES, { onChange: renderSched })),
      h("small", { class: "muted" }, "Geschaltet wird nur beim Wechsel laut Zeitplan – manuelles Ein/Aus bleibt bis zum nächsten Wechsel bestehen."),
      schedBox), [
      ["Abbrechen", (c) => c()],
      ["Speichern", async (c) => { if (!g.name) { this.toast("Name fehlt", true); return; } await this.save("groups", g); c(); this.render(); }, "primary"],
    ], { wide: true });
  }

  editDisplay(d) {
    const fmt = { v: [`${d.width}x${d.height}`].find((k) => ["3840x2160", "2160x3840", "1920x1080", "1080x1920"].includes(k)) || "custom" };
    const custom = h("div", { class: "row" }, num(d, "width", { width: "100px" }), "×", num(d, "height", { width: "100px" }));
    custom.style.display = fmt.v === "custom" ? "flex" : "none";
    const powerList = this.entityOptions(["switch", "media_player", "light", "input_boolean", "button", "remote"]);
    const scriptList = this.entityOptions(["script"]);
    const ds = ((this.status || {}).displays || []).find((x) => x.id === d.id) || {};
    modal(this.root, d.id ? "Fernseher bearbeiten" : "Neuer Fernseher", h("div", null,
      h("div", { class: "grid2" },
        field("Name", text(d, "name")),
        field("Gruppe", sel(d, "group_id", [["", "– keine –"], ...this.data.groups.map((g) => [g.id, g.name])]))),
      h("div", { class: "grid2" },
        field("Bildformat (Inhalt)", sel(fmt, "v", [["3840x2160", "4K Querformat 16:9"], ["2160x3840", "4K Hochformat 9:16"], ["1920x1080", "Full HD Querformat"], ["1080x1920", "Full HD Hochformat"], ["custom", "Benutzerdefiniert"]], {
          onChange: (v) => { custom.style.display = v === "custom" ? "flex" : "none"; if (v !== "custom") { const [w, hh] = v.split("x").map(Number); d.width = w; d.height = hh; } },
        })),
        field("Drehung der Ausgabe", sel(d, "rotation", [["0", "0° (normal)"], ["90", "90° (TV hochkant, rechts gedreht)"], ["270", "270° (TV hochkant, links gedreht)"], ["180", "180°"]], { onChange: (v) => (d.rotation = Number(v)) }))),
      custom,
      h("small", { class: "muted" }, "Hochformat: Wenn der Display Cast trotzdem quer ausgibt, Drehung 90°/270° wählen – der Player dreht dann den Inhalt."),
      field("Standard-Präsentation (überschreibt Gruppe)", sel(d, "presentation_id", this.presentationOptions("– von Gruppe –"))),
      field("Präsentation nach Uhrzeit (nur für diesen Fernseher, überschreibt Gruppe)", this.presScheduleEditor(d, "Standard-Präsentation dieses Fernsehers bzw. der Gruppe")),
      h("h3", { style: { marginTop: "16px" } }, "Steuerung über Home Assistant (optional)"),
      h("div", { class: "grid2" },
        field("Power-Entität", text(d, "power_entity", { list: powerList, placeholder: "switch.tv_1 / media_player.tv_1" }), "Wird mit homeassistant.turn_on/off geschaltet (Button: nur „press“ beim Einschalten)."),
        field("Skript beim Einschalten", text(d, "on_script", { list: scriptList, placeholder: "script.tv1_ein" }), "Bekommt Variablen: display, url, power"),
        field("Skript beim Ausschalten", text(d, "off_script", { list: scriptList, placeholder: "script.tv1_aus" })),
        field("Skript „URL an Display Cast senden“", text(d, "url_script", { list: scriptList, placeholder: "script.displaycast_url" }), "Bekommt Variablen: url, display"),
        field("Neu-laden-Button des Geräts", text(d, "reload_entity", { list: this.entityOptions(["button"]), placeholder: ds.reload_entity ? `automatisch: ${ds.reload_entity}` : "button.displaycast_reload_web_page" }),
          "Wird gedrückt, wenn „Player neu laden“ den Player nicht direkt erreicht (z. B. Seite hängt). Leer = automatisch vom Gerät der Power-Entität (UniFi Connect „Reload Web Page“).")),
      field("Notizen", text(d, "notes", { multiline: true, rows: 2 })),
      d.id ? h("div", { class: "card", style: { background: "var(--bg)", marginTop: "12px" } },
        h("div", null, h("b", null, "Player-URL: "), h("span", { class: "mono" }, ds.url || "")),
        h("div", { class: "row", style: { marginTop: "8px" } },
          btn("Kopieren", () => this.copy(ds.url || ""), "small"),
          btn("Neue geheime URL erzeugen", async () => { if (await confirmBox(this.root, "Alte URL wird ungültig. Fortfahren?")) { await this.action({ action: "new_token", display_id: d.id }); await this.refresh(); } }, "small"),
          d.url_script ? btn("URL jetzt senden", () => this.action({ action: "send_url", display_id: d.id }), "small") : null,
          btn("Ein", () => this.action({ action: "display_power", display_id: d.id, on: true }), "small"),
          btn("Aus", () => this.action({ action: "display_power", display_id: d.id, on: false }), "small"))) : null), [
      ["Abbrechen", (c) => c()],
      ["Speichern", async (c) => { await this.save("displays", d); c(); this.render(); }, "primary"],
    ], { wide: true });
  }
}
