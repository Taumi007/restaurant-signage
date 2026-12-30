// Restaurant Signage – Admin-Panel: Einstellungen: Gäste-Speisekarte, KI, Sicherung, Papierkorb, Tags, Benachrichtigungen.
// Methoden von SignagePanel (panel.js), dort per mixin() eingehängt – `this` ist das Panel.
import { clone, setDirty, btn, h, field, text, sel, num, check, color, iconBtn, I, confirmBox, copyText, multiCheck, modal, fmtBytes, ii } from "./ui.js";
import { tagStyle, usedTags as usedTagsOf, mdiPath, TAG_ICON_HINTS } from "./tags.js";
import { TRANSITIONS, iconSvg } from "./panel-shared.js";

export class SettingsPart {
  // ================================================================== SETTINGS
  tab_settings() {
    const s = clone(this.data.settings);
    s.cameras = s.cameras || [];
    s.ticker_style = s.ticker_style || {};
    s.palette = s.palette || [];
    s.notify_targets = s.notify_targets || [];
    s.notify_rules = s.notify_rules || [];
    let dirty = false;
    const origSettings = JSON.stringify(s);
    this.dirtyCheck = () => JSON.stringify(s) !== origSettings;
    const mark = () => setTimeout(() => { dirty = this.dirtyCheck(); setDirty(saveBtn, dirty); });
    const saveSettings = async () => {
      const body = clone(s);
      delete body.opening_hours; delete body.special_days;
      body.cameras = body.cameras.filter((c) => c.entity_id);
      body.palette = body.palette.filter((p) => p.color);
      body.notify_targets = body.notify_targets.filter((t) => t.service);
      body.backup_every = Number(body.backup_every) || 7;
      for (const r of body.notify_rules) if (r.opts && r.opts.actions) r.opts.actions = r.opts.actions.filter((x) => x.title);
      await this.api("PUT", "/settings", body);
      dirty = false;
      await this.refresh(false);
      setDirty(saveBtn, false);
      this.render();
      this.toast("Gespeichert");
    };
    const saveBtn = btn("Speichern", saveSettings, "primary");
    // any edit inside the page marks it dirty
    const watch = (el) => { el.addEventListener("input", mark); el.addEventListener("change", mark); return el; };
    const sec = (title) => h("h3", { class: "sec" }, title);

    // ---------------------------------------------------------- Allgemein
    const general = h("div", null,
      h("div", { class: "grid2" }, field("Restaurantname (Platzhalter {restaurant})", text(s, "restaurant_name"))),
      sec("Zahlen, Formate, Währung"),
      h("div", { class: "grid2" },
        field("Dezimaltrennzeichen", sel(s, "decimal_separator", [[",", "Komma"], [".", "Punkt"]])),
        field("Nachkommastellen", num(s, "decimals", { min: 0, max: 3 })),
        field("Währung", text(s, "currency")),
        field("Währungsposition", sel(s, "currency_position", [["after", "12,90 €"], ["before", "€ 12,90"]]))),
      sec("Player"),
      h("div", { class: "grid2" },
        field("Basis-URL für Player-Links", text(s, "base_url", { placeholder: "http://192.168.1.10:8123" }), "Leer = interne HA-URL. Die Display Casts müssen diese Adresse erreichen."),
        field("Abfrageintervall der Player (s)", num(s, "poll_interval", { min: 5 }))),
      h("div", { class: "multicheck", style: { flexDirection: "column", alignItems: "flex-start", gap: "8px", marginTop: "10px" } },
        check(s, "blank_when_off", "Bildschirm schwarz, wenn Gruppe „aus“ (falls der TV selbst nicht abschaltbar ist)"),
        check(s, "send_url_on_power_on", "Beim Einschalten URL-Skript ausführen")),
      sec("Übersetzung (KI)"),
      this.aiSettings(s),
      sec("Bilder"),
      h("div", { class: "grid2" },
        field("Max. lange Kante (px)", num(s, "image_max_long_edge")),
        field("WebP-Qualität (1–100)", num(s, "image_quality", { min: 1, max: 100 }))),
      h("div", { class: "row", style: { marginTop: "10px" } },
        btn("Alle Bilder neu optimieren", () => {
          if (dirty) { this.toast("Bitte zuerst speichern, damit die neuen Werte verwendet werden", true); return; }
          this.reoptimizeAll(this.data.media);
        }),
        h("span", { class: "muted", style: { fontSize: "12px" } }, "Wendet Qualität und max. Kantenlänge auf alle vorhandenen Bilder an. Zuschnitte bleiben erhalten.")));

    // ---------------------------------------------------------- Präsentationen
    const pres = h("div", { class: "grid2" },
      field("Globale Standard-Präsentation", sel(s, "default_presentation_id", this.presentationOptions("– keine –"))),
      field("Standard-Übergang", sel(s, "default_transition", TRANSITIONS.slice(1))),
      field("Standard-Dauer pro Folie (s)", num(s, "default_duration", { min: 2 })),
      field("Übergangsdauer (s)", num(s, "transition_duration", { step: 0.1 })),
      h("div", { style: { gridColumn: "1 / -1" } }, check(s, "video_mute", "Videos mit Ton abspielen (global; einzelne Präsentationen können stumm geschaltet werden)", { invert: true })));

    // ---------------------------------------------------------- Farben
    const palBox = h("div");
    const renderPalette = () => {
      palBox.innerHTML = "";
      s.palette.forEach((p, idx) => palBox.appendChild(h("div", { class: "row", style: { marginBottom: "6px" } },
        color(p, "color", { onChange: mark }),
        h("span", { style: { flex: "1", minWidth: "160px" } }, text(p, "name", { placeholder: "Name, z. B. Firmenfarbe" })),
        p.cmyk ? h("span", { class: "muted", style: { fontSize: "12px", whiteSpace: "nowrap" }, title: "CMYK für die Druckerei – ändern unter Druckkarten → Einstellungen → Druckerei (CMYK)" }, `CMYK ${p.cmyk}`) : null,
        iconBtn(I.up, "Nach oben", () => { if (idx > 0) { [s.palette[idx - 1], s.palette[idx]] = [s.palette[idx], s.palette[idx - 1]]; mark(); renderPalette(); } }),
        iconBtn(I.down, "Nach unten", () => { if (idx < s.palette.length - 1) { [s.palette[idx + 1], s.palette[idx]] = [s.palette[idx], s.palette[idx + 1]]; mark(); renderPalette(); } }),
        iconBtn(I.del, "Entfernen", () => { s.palette.splice(idx, 1); mark(); renderPalette(); }, "danger"))));
      if (!s.palette.length) palBox.appendChild(h("p", { class: "muted" }, "Noch keine Farben."));
      palBox.appendChild(btn("+ Farbe", () => { s.palette.push({ color: "#d9a441", name: "" }); mark(); renderPalette(); }, "small"));
    };
    renderPalette();
    const colors = h("div", null,
      sec("Favoriten"),
      h("p", { class: "muted" }, "Firmen- und Akzentfarben. Sie stehen in jedem Farbwähler über den Stern-Button bzw. im Farbmenü des Layout-Editors zur Auswahl. Wie eine Farbe im PDF für die Druckerei ausgegeben wird (CMYK-Werte), steht unter Druckkarten → Einstellungen → Druckerei (CMYK)."),
      palBox,
      sec("Laufschrift"),
      h("div", { class: "row" },
        field("Hintergrund", color(s.ticker_style, "background", { onChange: mark })),
        field("Textfarbe", color(s.ticker_style, "color", { onChange: mark })),
        field("Schriftgröße (px)", num(s.ticker_style, "size"))));

    // ---------------------------------------------------------- Kameras
    const camBox = h("div");
    const camStates = () => Object.keys(this._hass?.states || {}).filter((e) => e.startsWith("camera.")).sort()
      .map((e) => [e, `${this._hass.states[e].attributes.friendly_name || e} (${e})`]);
    const cameraPicker = (c) => {
      if (customElements.get("ha-entity-picker")) {
        const ep = document.createElement("ha-entity-picker");
        ep.hass = this._hass;
        ep.value = c.entity_id || "";
        ep.includeDomains = ["camera"];
        ep.allowCustomEntity = false;
        ep.label = "Kamera";
        ep.style.minWidth = "320px";
        ep.addEventListener("value-changed", (e) => { c.entity_id = e.detail.value || ""; mark(); });
        return ep;
      }
      const opts = camStates();
      if (c.entity_id && !opts.some(([v]) => v === c.entity_id)) opts.unshift([c.entity_id, c.entity_id + " (nicht gefunden)"]);
      return sel(c, "entity_id", [["", "– Kamera wählen –"], ...opts], { onChange: mark });
    };
    const renderCams = () => {
      camBox.innerHTML = "";
      s.cameras.forEach((c, idx) => camBox.appendChild(h("div", { class: "row", style: { marginBottom: "8px" } },
        cameraPicker(c),
        text(c, "name", { placeholder: "Anzeigename (optional)" }),
        iconBtn(I.del, "Entfernen", () => { s.cameras.splice(idx, 1); mark(); renderCams(); }, "danger"))));
      if (!s.cameras.length) camBox.appendChild(h("p", { class: "muted" }, "Noch keine Kameras freigegeben."));
      camBox.appendChild(btn("+ Kamera", () => { s.cameras.push({ entity_id: "", name: "" }); renderCams(); }, "small"));
    };
    renderCams();
    // HA loads its entity picker lazily; pull it in via the card helpers, then redraw
    if (!customElements.get("ha-entity-picker") && window.loadCardHelpers) {
      window.loadCardHelpers().then(async (helpers) => {
        const card = await helpers.createCardElement({ type: "entities", entities: [] });
        if (card.constructor.getConfigElement) await card.constructor.getConfigElement();
        await customElements.whenDefined("ha-entity-picker");
        renderCams();
      }).catch(() => {});
    }
    const cams = h("div", null,
      sec("Freigegebene Kameras"),
      h("p", { class: "muted" }, "Nur freigegebene Kameras können an Gruppen/Fernsehern als „Kamera“ gewählt werden und sind über die Player-URL erreichbar."),
      camBox);

    // ---------------------------------------------------------- Export / Import
    const importInput = h("input", { type: "file", accept: ".zip,.json" });
    const exOpts = { originals: false };
    const exim = h("div", null,
      this.backupSettings(s, mark, sec),
      sec("Speisekarte als Tabelle (CSV)"),
      h("p", { class: "muted" }, "Produkte, Preise und Texte zum Bearbeiten in Excel – Trennzeichen Semikolon."),
      h("div", { class: "row" },
        btn("Exportieren als CSV", () => this.exportCsv()),
        btn("Importieren aus CSV …", () => this.importCsv())),
      sec("Export"),
      h("div", { class: "row" },
        btn("Komplett-Export als Datei nach /share", () => this.exportToShare(exOpts), "primary"),
        check(exOpts, "originals", "Originalfotos einschließen (groß)")),
      h("p", { class: "muted" }, "Wird direkt auf dem Home-Assistant-Rechner gespeichert (z. B. per SMB im Ordner „share“ abholen) – ohne Größenlimit. Am anderen System die Datei nach /share legen und den Dienst ",
        h("span", { class: "pill mono" }, "restaurant_signage.import_backup"), " mit dem Pfad aufrufen."),
      h("div", { class: "row" },
        btn("Komplett-Export herunterladen", () => this.exportFile(`/export${exOpts.originals ? "" : "?originals=0"}`, "signage-export.zip")),
        btn("Nur Konfiguration (ZIP)", () => this.exportFile("/export?media=0", "signage-config.zip")),
        btn("JSON", () => this.exportFile("/export?format=json", "signage-config.json"))),
      sec("Import"),
      h("div", { class: "row" },
        importInput,
        btn("Importieren (ersetzt alles!)", async () => {
          if (!importInput.files[0]) { this.toast("Datei wählen", true); return; }
          if (!(await confirmBox(this.root, "Die gesamte aktuelle Konfiguration wird ersetzt. Vorher exportieren! Fortfahren?"))) return;
          const fd = new FormData(); fd.append("file", importInput.files[0]);
          try { await this.api("POST", "/import", fd, true); await this.refresh(); this.toast("Import erfolgreich"); } catch (e) { this.toast(/413|too large/i.test(e.message) ? "Datei zu groß für den Upload. ZIP nach /share kopieren und Dienst restaurant_signage.import_backup mit path: /share/<datei>.zip aufrufen." : e.message, true); }
        }, "danger")),
      h("p", { class: "muted" }, "Große Exporte (über ca. 16 MB): ZIP nach /share kopieren und den Dienst ", h("span", { class: "pill mono" }, "restaurant_signage.import_backup"), " mit path: /share/<datei>.zip aufrufen."));

    // ---------------------------------------------------------- Benachrichtigungen
    const notify = this.notifySettings(s, mark, sec);
    const tagsEl = this.tagSettings(s, mark, sec);
    const guestEl = this.guestSettings(s, mark, sec);

    // ---------------------------------------------------------- Papierkorb
    const trash = this.trashSettings(sec);

    // ---------------------------------------------------------- Home Assistant
    const ha = h("div", null,
      sec("Entitäten"),
      h("p", null, "Schalter je Gruppe (TV ein/aus), Select je Gruppe und Fernseher (Präsentation), Buttons für Schnellaktionen, Sensoren (aktuelle Präsentation, Player online, Geöffnet), eine Vorschau-Kamera und ein Kalender."),
      sec("Dienste"),
      h("p", null, ["reload_players", "show_message", "set_item", "set_presentation", "set_power", "apply_schedule", "import_backup", "cast_pc", "stop_cast"].map((x) => h("span", { class: "pill mono" }, "restaurant_signage." + x))),
      h("p", { class: "muted" }, "Version " + (this.version || "")));

    // ---------------------------------------------------------- RemoteLink
    const remotelink = this.remotelinkSettings(s, sec);

    // ---------------------------------------------------------- tabs
    const TABS = [["general", "Allgemein", general], ["pres", "Präsentationen", pres], ["colors", "Farben", colors], ["tags", "Tags", tagsEl],
      ["guest", "Gäste-Speisekarte", guestEl], ["cams", "Kameras", cams], ["notify", "Benachrichtigungen", notify], ["exim", "Export / Import / Sicherung", exim], ["trash", "Papierkorb", trash], ["remotelink", "RemoteLink", remotelink], ["ha", "Home Assistant", ha]];
    if (!TABS.some(([k]) => k === this.settingsTab)) this.settingsTab = "general";
    const body = h("div");
    const tabBar = h("div", { class: "subtabs" });
    const show = () => {
      tabBar.innerHTML = "";
      for (const [k, label] of TABS) tabBar.appendChild(h("button", { class: this.settingsTab === k ? "on" : "", onclick: () => { this.settingsTab = k; show(); } }, label));
      body.innerHTML = "";
      body.appendChild(TABS.find(([k]) => k === this.settingsTab)[2]);
      saveBtn.style.visibility = this.settingsTab === "trash" ? "hidden" : "";
    };
    for (const [, , el] of TABS) watch(el);
    show();
    return h("div", { class: "card" },
      h("div", { class: "row" }, h("h2", { class: "grow", style: { margin: 0 } }, "Einstellungen"), saveBtn),
      tabBar, body);
  }

  // ================================================================== RemoteLink
  // Die App RemoteLink zeigt den Bildschirm eines PCs auf einem Fernseher. Sie meldet sich mit einem eigenen
  // Kopplungsschlüssel an, der nur das darf (remotelink.py). Er wird nur gehasht gespeichert und einmal angezeigt.
  remotelinkSettings(s, sec) {
    const box = h("div");
    const base = (s.base_url || location.origin).replace(/\/+$/, "");
    // Zustand des Schlüssels nicht in `s`: der wird beim Speichern gesendet (der Server ignoriert ihn dort)
    const st = { on: !!s.remotelink_key_hash, created: s.remotelink_key_created };
    const call = async (action) => {
      try { return await this.api("POST", "/action", { action }); } catch (e) { this.toast(e.message, true); return null; }
    };
    const apply = (info) => {
      st.on = !!info.enabled; st.created = info.created;
      if (!st.on) { delete this.data.settings.remotelink_key_hash; delete this.data.settings.remotelink_key_created; }
      else { this.data.settings.remotelink_key_hash = "x"; this.data.settings.remotelink_key_created = info.created; }
      draw();
    };
    const draw = () => {
      box.innerHTML = "";
      const on = st.on;
      const since = st.created ? new Date(st.created * 1000).toLocaleDateString("de-AT") : "";
      const showKey = (key) => modal(this.root, "Neuer Kopplungsschlüssel", h("div", null,
        h("p", null, "In RemoteLink unter „Fernseher“ eintragen. Der Schlüssel wird nur jetzt angezeigt; danach lässt er sich nur durch einen neuen ersetzen."),
        h("div", { class: "row" }, h("span", { class: "pill mono", style: { userSelect: "all", wordBreak: "break-all" } }, key),
          iconBtn(I.copy, "Kopieren", () => copyText(this.root, key))),
        h("p", null, h("b", null, "Adresse von Home Assistant: "), h("span", { class: "mono" }, base))),
        [["Fertig", (c) => c(), "primary"]], { sticky: true });
      const create = async () => {
        if (on && !(await confirmBox(this.root, "Der bisherige Schlüssel funktioniert danach nicht mehr. Neuen Schlüssel erzeugen?"))) return;
        const res = await call("remotelink_key");
        if (!res || !res.key) return;
        apply(res.info);
        showKey(res.key);
      };
      const off = async () => {
        if (!(await confirmBox(this.root, "RemoteLink abschalten? Laufende Übertragungen werden beendet, die App wird abgewiesen."))) return;
        const res = await call("remotelink_off");
        if (res) apply(res.info);
      };
      box.append(
        h("p", null, on ? `Eingeschaltet, Schlüssel erzeugt am ${since}.` : "Abgeschaltet: Es gibt keinen Kopplungsschlüssel, die App wird abgewiesen."),
        h("div", { class: "row" },
          btn(on ? "Neuen Schlüssel erzeugen" : "Schlüssel erzeugen und einschalten", create, on ? "" : "primary"),
          on ? btn("Abschalten", off, "danger") : null));
    };
    draw();
    return h("div", null,
      sec("RemoteLink"),
      h("p", { class: "muted" }, "Mit der App RemoteLink lässt sich der Bildschirm eines Windows-PCs als Vollbild auf einem Fernseher zeigen. Die Signage läuft darunter weiter und erscheint wieder, sobald die Übertragung endet. Die App braucht dafür einen eigenen Kopplungsschlüssel; er erlaubt nur, Fernseher aufzulisten und PC-Bilder zu zeigen oder zu beenden."),
      box,
      sec("Darstellung am Fernseher"),
      h("div", { class: "grid2" },
        field("Während der Übertragung", sel(s, "remotelink_mode", [["switch", "Ganz auf das PC-Bild umschalten"], ["overlay", "PC-Bild über die angehaltene Signage legen"]]),
          "Umschalten gibt den Speicher der Präsentation frei (empfohlen); danach lädt die Signage neu, das dauert einige Sekunden. Darüberlegen kehrt sofort zurück."),
        field("Übertragung endet spätestens nach (Stunden)", num(s, "remotelink_max_hours", { min: 0, step: 0.5 }), "0 = ohne Begrenzung. Gilt für neue Übertragungen.")),
      sec("Automationen"),
      h("p", null, h("span", { class: "pill mono" }, "restaurant_signage.cast_pc"), " zeigt einen PC (Adresse und Port) auf einem Fernseher; der PC fragt vorher nach. ",
        h("span", { class: "pill mono" }, "restaurant_signage.stop_cast"), " beendet die Übertragung."),
      sec("Ton auf Sonos"),
      h("p", { class: "muted" }, "In der App lässt sich statt des Fernsehers ein Sonos-Lautsprecher als Tonziel wählen (Sonos-Integration nötig). Home Assistant merkt sich vorher, was der Lautsprecher bzw. seine Gruppe gespielt hat, und stellt das nach der Übertragung wieder her. Sonos puffert einige Sekunden – für Musik und Vorträge geeignet, für Videos nicht lippensynchron."),
      h("p", { class: "muted" }, "Die Display Casts müssen den PC direkt erreichen (Standard-Port 5980), bei Ton auf Sonos auch der Lautsprecher."));
  }

  // ================================================================== Gäste-Speisekarte
  // Öffentliche Seite für das Handy der Gäste. Nur mit geheimem Schlüssel erreichbar; die Restaurant-Website
  // reicht sie per Proxy weiter (Anleitung: docs/gaeste-speisekarte.md), damit die HA-Adresse geheim bleibt.
  guestSettings(s, mark, sec) {
    const g = s.guest_menu = Object.assign({ enabled: false, key: "", exclude_cats: [], hide_tags: ["nicht auf Speisekarte"], images: true, logo: "", logo_dark: "" }, s.guest_menu || {});
    const logoOpts = this.data.media.filter((m) => m.kind !== "video" && m.kind !== "font" && m.optimized).sort((a, b) => String(a.name).localeCompare(String(b.name), "de")).map((m) => [m.id, m.name || m.id]);
    const newKey = () => {
      const b = crypto.getRandomValues(new Uint8Array(24));
      return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    };
    const linkBox = h("div");
    const drawLink = () => {
      linkBox.innerHTML = "";
      if (!g.key) { linkBox.appendChild(h("p", { class: "muted" }, "Noch kein Schlüssel – beim Einschalten wird einer erzeugt.")); return; }
      const url = `${location.origin}/signage-menu/${g.key}/`;
      linkBox.append(
        field("Geheime Adresse (nur für den Proxy der Website)", h("div", { class: "row", style: { gap: "6px", flexWrap: "nowrap" } },
          h("input", { type: "text", readonly: true, value: url, class: "mono", style: { flex: "1", minWidth: "0" }, onfocus: (e) => e.target.select() }),
          iconBtn(I.copy, "Kopieren", () => copyText(this.root, url)),
          btn("Testen", () => window.open(url, "_blank", "noopener"))),
          "Diese Adresse nicht an Gäste weitergeben und nicht als QR-Code drucken: Sie enthält die Home-Assistant-Adresse. Gäste bekommen die Adresse der Website, die per Proxy hierher weiterreicht."),
        h("div", { class: "row", style: { marginTop: "6px" } },
          btn("Neuen Schlüssel erzeugen", async () => {
            if (!await confirmBox(this.root, "Neuen Schlüssel erzeugen? Die bisherige Adresse funktioniert danach nicht mehr – der Proxy der Website muss auf die neue Adresse umgestellt werden.")) return;
            g.key = newKey(); drawLink(); mark();
          })));
    };
    const cats = [...this.data.categories].sort((a, b) => ((a.type === "drink") - (b.type === "drink")) || (a.sort || 0) - (b.sort || 0));
    const allTags = [...new Set(this.data.items.flatMap((i) => String(i.tags || "").split(/[,;]/).map((t) => t.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b, "de"));
    const hideLow = () => new Set((g.hide_tags || []).map((t) => String(t).trim().toLowerCase()));
    drawLink();
    return h("div", null,
      h("p", { class: "muted", style: { marginTop: 0 } }, "Speisekarte fürs Handy der Gäste (z. B. per QR-Code am Tisch): Speisen und Getränke mit Fotos, Tags, Allergenen und Preisen, Deutsch/Englisch, immer aktuell aus den Produktdaten. Es erscheint, was auch gedruckt würde: aktive Produkte, nicht „nur Fernseher“, in der Saison."),
      h("div", { class: "multicheck", style: { flexDirection: "column", alignItems: "flex-start", gap: "8px" } },
        check(g, "enabled", "Gäste-Speisekarte aktiv", { onChange: (on) => { if (on && !g.key) { g.key = newKey(); drawLink(); } mark(); } }),
        check(g, "images", "Produktfotos zeigen", { onChange: mark })),
      h("div", { class: "grid2", style: { marginTop: "10px" } },
        field("Logo in der Kopfzeile", sel(g, "logo", [["", "kein Logo – Restaurantname anzeigen"], ...logoOpts], { onChange: mark }),
          "Ein Bild aus den Medien. Die Kopfzeile wird dann hell, damit dunkle Logos lesbar sind."),
        field("Logo im Dunkelmodus", sel(g, "logo_dark", [["", "wie oben"], ...logoOpts], { onChange: mark }),
          "Für Handys im Dunkelmodus (dunkle Kopfzeile), z. B. die Negativ-Variante des Logos.")),
      sec("Adresse"),
      linkBox,
      sec("Kategorien ausblenden"),
      multiCheck(g.exclude_cats, cats.map((c) => [c.id, c.name + (c.type === "drink" ? " (Getränk)" : "")]), (v) => { g.exclude_cats = v; mark(); }),
      sec("Produkte mit diesen Tags ausblenden"),
      multiCheck(allTags.filter((t) => hideLow().has(t.toLowerCase())), allTags.map((t) => [t, t]), (v) => { g.hide_tags = v; mark(); }),
      h("p", { class: "muted" }, "Diese Tags werden auch bei den übrigen Produkten nicht angezeigt (z. B. „nicht auf Speisekarte“)."));
  }

  // ================================================================== AI translation
  aiSettings(s) {
    const dl = h("datalist", { id: "dl-ai-task" });
    const status = h("small", { class: "muted" }, "Prüfe …");
    this.api("POST", "/action", { action: "translate_info" }).then((r) => {
      for (const e of r.entities || []) dl.appendChild(h("option", { value: e }, this._hass.states[e]?.attributes?.friendly_name || e));
      status.textContent = r.available ? `KI verfügbar${(r.entities || []).length ? ` (${r.entities.length} AI-Task-Entität(en))` : ""} · ${r.missing} Textfelder ohne Englisch`
        : "Keine KI eingerichtet – in Home Assistant eine Integration mit „AI Task“ hinzufügen (z. B. OpenAI, Google Gemini, Anthropic, Ollama).";
    }).catch(() => { status.textContent = ""; });
    return h("div", null, dl,
      h("div", { class: "grid2" },
        field("AI-Task-Entität", text(s, "ai_task_entity", { placeholder: "leer = Standard von Home Assistant", list: "dl-ai-task" }),
          "Für „Englisch per KI vorschlagen“ (Speisekarte und Produkt-Dialog). Die Vorschläge werden vor dem Speichern angezeigt.")),
      status);
  }

  async aiTranslate(body) {
    return this.api("POST", "/action", { action: "translate", ...body });
  }

  // dialog: suggestions for all missing English texts (or those of the shown category)
  translateDialog() {
    const f = this.itemFilter || {};
    const catItems = f.category && f.category !== "__none" ? this.data.items.filter((i) => i.category === f.category).map((i) => i.id) : null;
    const st = { scope: catItems ? "cat" : "all", cats: true };
    const box = h("div");
    const info = h("p", { class: "muted" });
    const ids = () => (st.scope === "cat" ? catItems : null);
    const loadInfo = () => this.api("POST", "/action", { action: "translate_info", ids: ids(), categories: st.cats }).then((r) => {
      info.textContent = r.available ? `${r.missing} Textfelder ohne englische Übersetzung.` : "Keine KI eingerichtet – in Home Assistant eine Integration mit „AI Task“ hinzufügen (z. B. OpenAI, Google Gemini, Anthropic, Ollama).";
      runBtn.disabled = !r.available || !r.missing;
    }).catch((e) => { info.textContent = e.message; });
    const runBtn = btn("Vorschläge holen", async () => {
      runBtn.disabled = true;
      box.innerHTML = "";
      box.appendChild(h("p", null, "Die KI übersetzt … das kann bis zu einer Minute dauern."));
      try {
        const r = await this.aiTranslate({ ids: ids(), categories: st.cats });
        showResult(r);
      } catch (e) { box.innerHTML = ""; box.appendChild(h("p", { style: { color: "var(--err)" } }, e.message)); }
      runBtn.disabled = false;
    }, "primary");
    const showResult = (r) => {
      box.innerHTML = "";
      const rows = r.suggestions.map((sg) => ({ ...sg, on: true }));
      if (!rows.length) { box.appendChild(h("p", null, "Keine Vorschläge.")); return; }
      const table = h("table", { class: "trtab trai" },
        h("tr", null, h("th"), h("th", null, "Produkt / Kategorie"), h("th", null, "Feld"), h("th", null, "Deutsch"), h("th", null, "Englisch (Vorschlag)")),
        rows.map((x) => h("tr", null,
          h("td", null, h("input", { type: "checkbox", checked: true, onchange: (e) => { x.on = e.target.checked; upd(); } })),
          h("td", null, x.obj), h("td", { class: "muted" }, x.label), h("td", { class: "muted de" }, x.de),
          h("td", null, h(x.de.length > 60 ? "textarea" : "input", { value: x.en, rows: 3, oninput: (e) => { x.en = e.target.value; } }, x.de.length > 60 ? x.en : null)))));
      const apply = btn("", async () => {
        const by = { items: new Map(), categories: new Map() };
        for (const x of rows.filter((y) => y.on && y.en.trim())) {
          const m = by[x.coll];
          if (!m.has(x.id)) m.set(x.id, { id: x.id });
          m.get(x.id)[x.field + "_en"] = x.en.trim();
        }
        try {
          for (const coll of ["items", "categories"]) if (by[coll].size) await this.api("POST", `/c/${coll}`, [...by[coll].values()]);
          dlg.close(); await this.refresh();
          this.toast(`${rows.filter((y) => y.on).length} Übersetzungen übernommen${r.remaining ? ` – noch ${r.remaining} offen, Dialog erneut öffnen` : ""}`);
        } catch (e) { this.toast(e.message, true); }
      }, "primary");
      const upd = () => { apply.textContent = `Übernehmen (${rows.filter((y) => y.on).length})`; };
      upd();
      box.append(...[
        r.remaining ? h("p", { class: "muted" }, `${r.checked} Felder übersetzt, ${r.remaining} weitere beim nächsten Durchgang.`) : null,
        h("div", { class: "row", style: { marginBottom: "8px" } },
          btn("Alle anhaken", () => { rows.forEach((x) => (x.on = true)); table.querySelectorAll("input[type=checkbox]").forEach((c) => (c.checked = true)); upd(); }, "small"),
          btn("Keine", () => { rows.forEach((x) => (x.on = false)); table.querySelectorAll("input[type=checkbox]").forEach((c) => (c.checked = false)); upd(); }, "small"),
          h("span", { class: "grow" }), apply),
        h("div", { class: "trwrap" }, table)].filter(Boolean));
    };
    const content = h("div", null,
      h("p", null, "Die KI schlägt englische Texte für Felder ohne Übersetzung vor. Italienische Namen bleiben, deutsche werden übersetzt. Du prüfst und änderst die Vorschläge vor dem Übernehmen."),
      h("div", { class: "row" },
        catItems ? sel(st, "scope", [["cat", `Nur Kategorie „${this.catName(f.category)}“`], ["all", "Alle Produkte"]], { onChange: loadInfo }) : null,
        check(st, "cats", "Kategorien mit übersetzen", { onChange: loadInfo }), runBtn),
      info, box);
    const dlg = modal(this.root, "Englisch per KI vorschlagen", content, [], { wide: true });
    loadInfo();
  }

  // ================================================================== automatic backup (settings tab "Export / Import")
  backupSettings(s, mark, sec) {
    const stBox = h("div", { class: "muted", style: { fontSize: "13px", margin: "8px 0" } }, "…");
    const listBox = h("div");
    const fmtTs = (t) => t ? new Date(t * 1000).toLocaleString("de-AT", { dateStyle: "short", timeStyle: "short" }) : "–";
    const act = async (body, busy, done) => {
      this.toast(busy);
      try { const r = await this.api("POST", "/action", body); this.toast(done(r)); return r; }
      catch (e) { this.toast(e.message, true); return null; }
      finally { load(); }
    };
    const load = () => this.api("POST", "/action", { action: "backup_info" }).then((r) => {
      const b = r.state || {};
      const files = r.files || [];
      const pool = r.pool || { files: 0, bytes: 0 };
      const zipBytes = files.reduce((n, f) => n + (f.bytes || 0), 0);
      stBox.innerHTML = "";
      stBox.append(
        h("div", null, "Letzte Sicherung: ", h("b", null, fmtTs(b.last_ok)), b.last_bytes ? ` (${fmtBytes(b.last_bytes)}` +
          (b.last_added_files != null ? `, ${b.last_added_files} neue Mediendatei(en), ${fmtBytes(b.last_added_bytes || 0)}` : "") + ")" : ""),
        b.last_error ? h("div", { style: { color: "var(--err)" } }, `Letzter Fehler (${fmtTs(b.last_try)}): ${b.last_error}`) : null,
        files.length ? h("div", null, `${files.length} Sicherung(en) im Ordner: ${fmtBytes(zipBytes)}`,
          pool.files ? ` + gemeinsamer Medienordner ${fmtBytes(pool.bytes)} (${pool.files} Dateien)` : "",
          ` = ${fmtBytes(zipBytes + pool.bytes)}`) : h("div", null, "Noch keine automatische Sicherung im Ordner."));
      listBox.innerHTML = "";
      if (!files.length) return;
      const kind = (f) => f.broken ? "beschädigt" : !f.auto ? "vollständig (eigenständig)" : f.incremental ? "inkrementell" : "vollständig";
      listBox.appendChild(h("table", { class: "trtab" },
        h("tr", null, h("th", null, "Sicherung"), h("th", null, "Art"), h("th", null, "ZIP"), h("th", null, "Medien"), h("th")),
        files.map((f) => h("tr", null,
          h("td", null, fmtTs(f.time), h("div", { class: "muted mono", style: { fontSize: "11px" } }, f.name)),
          h("td", null, kind(f)),
          h("td", null, fmtBytes(f.bytes || 0)),
          h("td", null, f.incremental ? [`${f.media_files} Dateien, ${fmtBytes(f.media_bytes || 0)}`,
            h("div", { class: "muted" }, f.added_files ? `davon neu: ${f.added_files} (${fmtBytes(f.added_bytes || 0)})` : "keine neuen")] : "im ZIP"),
          h("td", { style: { whiteSpace: "nowrap" } },
            f.incremental ? btn("Vollständige ZIP", () => act({ action: "backup_standalone", name: f.name }, "Vollständige ZIP wird erstellt …",
              (r) => `Gespeichert: ${r.path} (${fmtBytes(r.bytes || 0)})`), "small") : null,
            f.broken ? null : btn("Wiederherstellen", async () => {
              if (!(await confirmBox(this.root, `Die gesamte aktuelle Konfiguration wird durch die Sicherung vom ${fmtTs(f.time)} ersetzt. Fortfahren?`))) return;
              if (await act({ action: "backup_restore", name: f.name }, "Wiederherstellung läuft …", () => "Sicherung wiederhergestellt")) await this.refresh();
            }, "small danger"))))));
    }).catch(() => { stBox.textContent = ""; });
    load();
    s.backup_every = String(s.backup_every ?? 7);
    return h("div", null,
      sec("Automatische Sicherung"),
      h("p", { class: "muted" }, "Sicherung als ZIP in einen Ordner, z. B. eine Netzwerkfreigabe (Home Assistant: Einstellungen › System › Speicher, Verwendung „Freigabe“, dann /share/<Name>). Ältere Sicherungen werden automatisch entfernt. Bilder, Originale, Schriften und Videos sind nicht im Home-Assistant-Backup – fehlen sie, holt Signage sie automatisch aus dieser Sicherung zurück und erzeugt die optimierten Bilder neu."),
      check(s, "backup_enabled", "Automatisch sichern", { onChange: mark }),
      check(s, "backup_on_change", "Zusätzlich einige Minuten nach jeder Änderung sichern (bei Fehler alle 30 Minuten neuer Versuch)", { onChange: mark }),
      h("div", { class: "grid2", style: { marginTop: "8px" } },
        field("Wie oft", sel(s, "backup_every", [["1", "Täglich"], ["7", "Wöchentlich"], ["30", "Monatlich"]], { onChange: mark })),
        field("Uhrzeit", text(s, "backup_time", { type: "time" })),
        field("Ordner", text(s, "backup_dir", { placeholder: "/share/signage-backups" }), "Erlaubt: /share/…, /media/…, www/…"),
        field("Anzahl behalten", num(s, "backup_keep", { min: 1 }))),
      h("div", { class: "multicheck", style: { flexDirection: "column", alignItems: "flex-start", gap: "8px", marginTop: "10px" } },
        check(s, "backup_media", "Bilder und Schriften einschließen", { onChange: mark }),
        check(s, "backup_originals", "Originalfotos sichern (nötig, um Bilder nach Datenverlust zurückzuholen)", { onChange: mark }),
        check(s, "backup_optimized", "Auch optimierte Bilder sichern (lassen sich aus den Originalen neu erzeugen)", { onChange: mark }),
        check(s, "backup_incremental", "Inkrementell: Bilder nur einmal im Unterordner „media“ speichern, jede Sicherung enthält nur Daten und neue/geänderte Fotos", { onChange: mark }),
        check(s, "backup_notify", "Bei Fehler benachrichtigen (an alle Empfänger aus „Benachrichtigungen“)", { onChange: mark })),
      h("p", { class: "muted" }, "Inkrementelle Sicherungen lassen sich jede für sich wiederherstellen, solange der Unterordner „media“ daneben liegt. Für einen Umzug „Vollständige ZIP“ wählen – sie enthält alle Bilder und braucht den Medienordner nicht."),
      stBox,
      h("div", { class: "row" }, btn("Jetzt sichern", async () => {
        if (this.dirtyCheck && this.dirtyCheck()) { this.toast("Bitte zuerst speichern", true); return; }
        await act({ action: "backup_now" }, "Sicherung läuft …", (r) => `Gesichert: ${r.path} (${fmtBytes(r.bytes || 0)}` +
          (r.added_files != null ? `, ${r.added_files} neue Mediendatei(en)` : "") + ")");
      })),
      listBox);
  }

  // ================================================================== trash (settings tab)
  trashSettings(sec) {
    const LBL = { items: "Produkt", categories: "Kategorie", layouts: "Layout", presentations: "Präsentation", events: "Event", media: "Medium",
      fonts: "Schrift", displays: "Fernseher", groups: "Gruppe", print_docs: "Druckdokument" };
    const box = h("div");
    const draw = () => {
      box.innerHTML = "";
      const list = [...(this.data.trash || [])].sort((a, b) => b.deleted_at - a.deleted_at);
      if (!list.length) { box.appendChild(h("p", { class: "muted" }, "Der Papierkorb ist leer.")); return; }
      const act = async (body, msg) => {
        try { await this.api("POST", "/action", body); await this.refresh(false); draw(); this.toast(msg); } catch (e) { this.toast(e.message, true); }
      };
      box.append(
        h("div", { class: "row", style: { marginBottom: "8px" } }, h("span", { class: "grow muted" }, `${list.length} Einträge`),
          btn("Papierkorb leeren", async () => {
            if (await confirmBox(this.root, `Alle ${list.length} Einträge endgültig löschen? Bilder und Schriften werden dabei auch von der Festplatte entfernt.`)) act({ action: "trash_delete", all: true }, "Papierkorb geleert");
          }, "small danger")),
        h("table", { class: "trtab" },
          h("tr", null, h("th", null, "Art"), h("th", null, "Name"), h("th", null, "Gelöscht"), h("th", null, "Bleibt noch"), h("th")),
          list.map((t) => {
            const o = t.obj || {}, days = Math.max(0, Math.ceil(30 - (Date.now() / 1000 - t.deleted_at) / 86400));
            return h("tr", null,
              h("td", null, h("span", { class: "pill" }, LBL[t.coll] || t.coll)),
              h("td", null, o.name || o.title || o.id),
              h("td", { class: "muted" }, new Date(t.deleted_at * 1000).toLocaleString("de-AT", { dateStyle: "short", timeStyle: "short" })),
              h("td", { class: "muted" }, `${days} Tag(e)`),
              h("td", { style: { whiteSpace: "nowrap", textAlign: "right" } },
                btn("Wiederherstellen", async () => { if (await this.restoreTrash(t.id)) draw(); }, "small"),
                iconBtn(I.del, "Endgültig löschen", async () => {
                  if (await confirmBox(this.root, `„${o.name || o.title || o.id}“ endgültig löschen?`)) act({ action: "trash_delete", ids: [t.id] }, "Endgültig gelöscht");
                }, "danger")));
          })));
    };
    draw();
    return h("div", null,
      sec("Papierkorb"),
      h("p", { class: "muted" }, "Gelöschte Produkte, Kategorien, Layouts, Präsentationen, Events, Medien, Fernseher und Druckdokumente bleiben 30 Tage hier und werden danach automatisch endgültig gelöscht."),
      box);
  }

  // ================================================================== NOTIFICATIONS (settings tab)
  // Tag als Pille in Farbe und mit Symbol aus Einstellungen → Tags
  tagPill(t, style = {}) {
    const st = tagStyle(this.data.settings, t), c = /^#[0-9a-f]{6}$/i.test(st.color || "") ? st.color : "";
    const ic = st.path ? iconSvg(st.path) : null;
    if (ic) { ic.style.cssText = "width:1.15em;height:1.15em;fill:currentColor;margin-right:2px"; }
    return h("span", { class: "tag", style: { ...style, ...(c ? { color: c, background: c + "26" } : {}) } }, ic, t);
  }

  tagSettings(s, mark, sec) {
    s.tag_styles = s.tag_styles || {};
    const box = h("div");
    // HA lädt seinen Symbolwähler erst bei Bedarf; über die Karten-Helfer nachladen, dann neu zeichnen
    if (!customElements.get("ha-icon-picker") && window.loadCardHelpers) {
      window.loadCardHelpers().then(async (helpers) => {
        const card = await helpers.createCardElement({ type: "button", entity: "sun.sun" });
        if (card.constructor.getConfigElement) { const ed = await card.constructor.getConfigElement(); ed.hass = this._hass; ed.setConfig && ed.setConfig({ type: "button", entity: "sun.sun" }); }
        await Promise.race([customElements.whenDefined("ha-icon-picker"), new Promise((r) => setTimeout(r, 4000))]);
        if (customElements.get("ha-icon-picker")) draw();
      }).catch(() => {});
    }
    const draw = () => {
      box.innerHTML = "";
      const used = usedTagsOf(this.data.items), keys = new Set(used.map((x) => x.key));
      const rows = [...used, ...Object.keys(s.tag_styles).filter((k) => !keys.has(k)).map((k) => ({ key: k, t: k, n: 0 }))];
      if (!rows.length) { box.appendChild(h("p", { class: "muted" }, "Noch keine Tags an Produkten (Produkt bearbeiten → Tags).")); return; }
      const tb = h("table", { class: "itemtab" }, h("tr", null, h("th", null, "Tag"), h("th", null, "Produkte"), h("th", null, "Farbe"), h("th", null, "Symbol"), h("th", null, "Englisch"), h("th", null, "Vorschau")));
      for (const r of rows) {
        const st = s.tag_styles[r.key] || {};
        const put = () => { const c = { ...st }; for (const k of Object.keys(c)) if (!c[k]) delete c[k]; if (Object.keys(c).length) s.tag_styles[r.key] = c; else delete s.tag_styles[r.key]; mark(); };
        const pv = h("span");
        const prev = () => { pv.innerHTML = ""; const keep = this.data.settings.tag_styles; this.data.settings.tag_styles = s.tag_styles; pv.appendChild(this.tagPill(r.t, { paddingRight: "10px" })); this.data.settings.tag_styles = keep; };
        const setIcon = async (v) => { st.icon = v || ""; st.path = v ? await mdiPath(v) : ""; if (v && !st.path) this.toast(`Symbol „${v}“ nicht gefunden`, true); put(); prev(); };
        let pick;
        if (customElements.get("ha-icon-picker")) {
          pick = document.createElement("ha-icon-picker");
          pick.hass = this._hass; pick.value = st.icon || ""; pick.style.minWidth = "220px";
          pick.addEventListener("value-changed", (e) => setIcon(e.detail.value));
        } else {
          pick = h("input", { type: "text", value: st.icon || "", placeholder: "mdi:…", list: "rs-tag-icons", style: { width: "180px" } });
          pick.addEventListener("change", () => setIcon(pick.value.trim()));
        }
        const col = h("span", { style: { display: "inline-flex", gap: "6px", alignItems: "center" } },
          h("input", { type: "color", value: /^#[0-9a-f]{6}$/i.test(st.color || "") ? st.color : "#039be5", oninput: (e) => { st.color = e.target.value; put(); prev(); } }),
          h("button", { type: "button", class: "btn small", title: "Keine eigene Farbe", onclick: () => { st.color = ""; put(); draw(); } }, "–"));
        const en = h("input", { type: "text", value: st.en || "", placeholder: r.t, style: { width: "140px" }, oninput: (e) => { st.en = e.target.value.trim(); put(); } });
        tb.appendChild(h("tr", null, h("td", null, h("b", null, r.t)), h("td", null, String(r.n)), h("td", null, col), h("td", null, pick), h("td", null, en), h("td", null, pv)));
        prev();
      }
      box.appendChild(tb);
      box.appendChild(h("datalist", { id: "rs-tag-icons" }, ...TAG_ICON_HINTS.map((v) => h("option", { value: v }))));
    };
    draw();
    return h("div", null, sec("Tags der Produkte"),
      h("p", { class: "muted" }, "Farbe, Symbol (aus den Home-Assistant-Symbolen) und englischer Text je Tag. Gilt für die Produktliste hier und für die Druckkarten (dort im Dokument wählbar, welche Tags gedruckt werden)."),
      box);
  }

  notifySettings(s, mark, sec) {
    const uid = (p) => p + Math.random().toString(36).slice(2, 9);
    const NT = {
      event_start: { label: "Event beginnt", title: "{event}", message: "„{event}“ beginnt in {minuten} Minuten ({start} Uhr).", lead: 15,
        ph: ["event", "start", "ende", "zeit", "datum", "wochentag", "minuten", "beschreibung"] },
      event_end: { label: "Event endet", title: "{event}", message: "„{event}“ endet in {minuten} Minuten ({ende} Uhr).", lead: 15,
        ph: ["event", "start", "ende", "zeit", "datum", "wochentag", "minuten", "beschreibung"] },
      event_ahead: { label: "Event am Vortag ankündigen", title: "Morgen: {event}", message: "{wochentag}, {datum}: „{event}“ {zeit}.", at: "18:00", days_ahead: 1,
        ph: ["event", "start", "ende", "zeit", "datum", "wochentag", "wann", "beschreibung"] },
      price_change: { label: "Geplante Preisumstellung", title: "Preisumstellung {wann}", message: "Am {datum} gelten neue Preise für {anzahl} Produkt(e): {produkte}", at: "09:00", days_ahead: 1,
        ph: ["datum", "wochentag", "wann", "anzahl", "produkte"] },
      display_off: { label: "Fernseher offline", title: "{display} offline", message: "Der Fernseher „{display}“ meldet sich seit {minuten} Minuten nicht.", delay: 10,
        ph: ["display", "minuten"] },
      daily: { label: "Tageszusammenfassung", title: "Heute im {restaurant}", message: "{oeffnungszeiten}\nEvents: {events}\nPreisänderungen: {preise}\nFernseher: {fernseher}", at: "10:00",
        ph: ["datum", "wochentag", "oeffnungszeiten", "events", "anzahl_events", "preise", "fernseher"] },
    };
    const LEVELS = [["normal", "Normal"], ["passive", "Leise (ohne Ton/Aufwecken)"], ["time-sensitive", "Dringlich (zeitkritisch, durchbricht Fokus)"],
      ["critical", "Kritisch (Ton auch bei Lautlos)"]];
    const dl = "dl-notify-services";
    const listEl = h("datalist", { id: dl });
    this.api("POST", "/action", { action: "notify_services" }).then((r) => {
      for (const e of [...(r.services || []), ...(r.entities || []), "persistent_notification.create"]) listEl.appendChild(h("option", { value: e }));
    }).catch(() => {});
    const test = async (rule, targets) => {
      try {
        const r = await this.api("POST", "/action", { action: "notify_test", rule, targets: targets || s.notify_targets.filter((t) => t.service) });
        this.toast(`Testnachricht gesendet (${r.sent})`);
      } catch (e) { this.toast(e.message, true); }
    };

    // ---- recipients
    const tgtBox = h("div");
    const drawTargets = () => {
      tgtBox.innerHTML = "";
      s.notify_targets.forEach((t, idx) => tgtBox.appendChild(h("div", { class: "row nrow", style: { marginBottom: "8px" } },
        h("span", { style: { flex: "1", minWidth: "140px" } }, text(t, "name", { placeholder: "Name, z. B. Handy Chef" })),
        h("span", { style: { flex: "2", minWidth: "220px" } }, text(t, "service", { placeholder: "notify.mobile_app_…", list: dl })),
        btn("Test", () => test({ trigger: "", title: "Restaurant Signage", message: `Testnachricht von Restaurant Signage an „${t.name || t.service}“`, targets: [] },
          [{ ...t, id: t.id }]), "small"),
        iconBtn(I.del, "Entfernen", () => { s.notify_targets.splice(idx, 1); for (const r of s.notify_rules) r.targets = (r.targets || []).filter((x) => x !== t.id); mark(); drawTargets(); drawRules(); }, "danger"))));
      if (!s.notify_targets.length) tgtBox.appendChild(h("p", { class: "muted" }, "Noch keine Empfänger."));
      tgtBox.appendChild(btn("+ Empfänger", () => { s.notify_targets.push({ id: uid("nt_"), name: "", service: "" }); mark(); drawTargets(); drawRules(); }, "small"));
    };

    // ---- rules
    const open = new Set();
    const rulesBox = h("div");
    const multi = (obj, key, options, onChange) => multiCheck(obj[key] || [], options, (v) => { obj[key] = v; mark(); onChange && onChange(); });
    const ruleBody = (r) => {
      const d = NT[r.trigger] || NT.event_start;
      r.opts = r.opts || {};
      const o = r.opts;
      o.actions = o.actions || [];
      const evOpts = this.data.events.map((e) => [e.id, e.title || "Event"]);
      const dispOpts = this.data.displays.map((x) => [x.id, x.name || "TV"]);
      const tgtOpts = s.notify_targets.map((t) => [t.id, t.name || t.service || "?"]);
      const trigFields = [];
      if (r.trigger === "event_start" || r.trigger === "event_end")
        trigFields.push(field("Vorlauf (Minuten, 0 = genau dann)", num(r, "lead", { min: 0, placeholder: String(d.lead) })));
      if (["event_ahead", "price_change", "daily"].includes(r.trigger))
        trigFields.push(field("Uhrzeit", text(r, "at", { type: "time", placeholder: d.at })));
      if (r.trigger === "event_ahead" || r.trigger === "price_change")
        trigFields.push(field("Tage vorher", sel(r, "days_ahead", (r.trigger === "price_change" ? [["0", "am selben Tag"]] : []).concat([["1", "1 Tag vorher (morgen)"], ["2", "2 Tage vorher"], ["3", "3 Tage vorher"], ["7", "1 Woche vorher"]]),
          { onChange: () => { r.days_ahead = Number(r.days_ahead); mark(); } })));
      if (r.trigger === "display_off")
        trigFields.push(field("Melden nach (Minuten offline)", num(r, "delay", { min: 1, placeholder: String(d.delay) })));
      const actBox = h("div");
      const drawActs = () => {
        actBox.innerHTML = "";
        o.actions.forEach((a, i) => actBox.appendChild(h("div", { class: "row nrow", style: { marginBottom: "6px" } },
          h("span", { style: { flex: "1" } }, text(a, "title", { placeholder: "Beschriftung, z. B. Öffnen" })),
          h("span", { style: { flex: "2" } }, text(a, "uri", { placeholder: "Link (optional), z. B. /restaurant-signage" })),
          iconBtn(I.del, "Entfernen", () => { o.actions.splice(i, 1); mark(); drawActs(); }, "danger"))));
        if (o.actions.length < 3) actBox.appendChild(btn("+ Aktion", () => { o.actions.push({ title: "", uri: "" }); mark(); drawActs(); }, "small"));
      };
      drawActs();
      const msgArea = text(r, "message", { multiline: true, rows: 3, placeholder: d.message });
      const chips = h("div", { class: "row", style: { gap: "4px", marginTop: "4px" } }, h("span", { class: "muted", style: { fontSize: "12px" } }, "Platzhalter:"),
        [...d.ph, "restaurant"].map((p) => h("span", { class: "pill mono", style: { cursor: "pointer" }, title: "In die Nachricht einfügen",
          onclick: () => { const v = r.message || ""; const at = msgArea.selectionStart ?? v.length; r.message = v.slice(0, at) + `{${p}}` + v.slice(at); msgArea.value = r.message; mark(); msgArea.focus(); } }, `{${p}}`)));
      return h("div", { style: { padding: "4px 0 8px" } },
        h("div", { class: "grid2" },
          field("Auslöser", sel(r, "trigger", Object.entries(NT).map(([k, v]) => [k, v.label]), { onChange: (v) => {
            const old = Object.values(NT).find((x) => x.title === r.title && x.message === r.message);
            if (!r.title && !r.message || old) { r.title = NT[v].title; r.message = NT[v].message; }
            if (!r.name || Object.values(NT).some((x) => x.label === r.name)) r.name = NT[v].label;
            for (const k of ["lead", "at", "days_ahead", "delay"]) if ((r[k] === undefined || r[k] === null || r[k] === "") && NT[v][k] !== undefined) r[k] = NT[v][k];
            if (v === "display_off" && r.only_open === undefined) { r.only_open = true; r.recover = true; }
            mark(); drawRules();
          } })),
          ...trigFields),
        r.trigger === "display_off" ? h("div", { class: "multicheck", style: { margin: "8px 0" } },
          check(r, "only_open", "Nur während der Öffnungszeit und wenn der TV eingeschaltet sein soll", { onChange: mark }),
          check(r, "recover", "Auch melden, wenn er wieder online ist", { onChange: mark })) : null,
        r.trigger.startsWith("event") ? field("Nur für diese Events (keins gewählt = alle)", evOpts.length ? multi(r, "event_ids", evOpts) : h("span", { class: "muted" }, "Keine Events angelegt")) : null,
        r.trigger === "display_off" ? field("Nur diese Fernseher (keiner gewählt = alle)", multi(r, "display_ids", dispOpts)) : null,
        field("Empfänger (keiner gewählt = alle)", tgtOpts.length ? multi(r, "targets", tgtOpts) : h("span", { class: "muted" }, "Zuerst oben Empfänger anlegen")),
        field("Titel", text(r, "title", { placeholder: d.title })),
        field("Nachricht", msgArea), chips,
        h("div", { class: "grid2", style: { marginTop: "8px" } },
          field("Ruhezeit von", text(r, "quiet_from", { type: "time" }), "In dieser Zeit wird nichts gesendet (außer „Kritisch“)."),
          field("Ruhezeit bis", text(r, "quiet_to", { type: "time" }))),
        h("details", { class: "enbox", open: !!(o.level && o.level !== "normal") || Object.keys(o).some((k) => !["level", "actions"].includes(k) && o[k]) },
          h("summary", null, ii(I.cog), h("span", { class: "grow" }, "Optionen für die Companion App"),
            h("span", { class: "muted", style: { fontSize: "12px" } }, (LEVELS.find(([k]) => k === (o.level || "normal")) || LEVELS[0])[1])),
          h("div", { class: "grid2" },
            field("Dringlichkeit", sel(o, "level", LEVELS, { onChange: mark })),
            field("Kanal (Android)", text(o, "channel", { placeholder: "z. B. Signage Alarm" }), "Ton/Vibration je Kanal in den Android-Einstellungen."),
            field("Tag (ersetzt ältere gleiche Nachricht)", text(o, "tag", { placeholder: "automatisch je Regel/Event" })),
            field("Gruppe", text(o, "group", { placeholder: "z. B. signage" })),
            field("Bei Klick öffnen (URL/Pfad)", text(o, "url", { placeholder: "/restaurant-signage" })),
            field("Bild (URL)", text(o, "image", { placeholder: "/local/… oder /api/…" })),
            field("Icon (Android, mdi:…)", text(o, "icon", { placeholder: "mdi:television" })),
            field("Farbe (Android)", text(o, "color", { placeholder: "#005737" })),
            field("Automatisch entfernen nach (s)", num(o, "timeout", { min: 0, onChange: mark }))),
          h("div", { class: "multicheck", style: { margin: "8px 0" } },
            check(o, "sticky", "Bleibt nach Antippen bestehen (sticky)", { onChange: mark }),
            check(o, "persistent", "Nicht wegwischbar (Android, persistent)", { onChange: mark })),
          field("Aktions-Buttons (max. 3)", actBox)),
        h("div", { class: "row", style: { marginTop: "8px" } },
          btn("Testnachricht senden", () => test(r), "small"),
          h("span", { class: "muted", style: { fontSize: "12px" } }, "Mit Beispielwerten, an die gewählten Empfänger – auch ungespeichert.")));
    };
    const drawRules = () => {
      rulesBox.innerHTML = "";
      s.notify_rules.forEach((r, idx) => {
        const isOpen = open.has(r.id);
        const d = NT[r.trigger] || {};
        const head = h("div", { class: "row", style: { cursor: "pointer" }, onclick: (e) => { if (e.target.closest("input,button,label")) return; isOpen ? open.delete(r.id) : open.add(r.id); drawRules(); } },
          ii(I.chev, { transform: isOpen ? "rotate(90deg)" : "", transition: ".15s" }),
          check(r, "enabled", "", { onChange: mark }),
          h("b", { class: "grow" }, r.name || d.label || "Regel"),
          h("span", { class: "pill" }, d.label || r.trigger),
          iconBtn(I.copy, "Duplizieren", () => { const c = clone(r); c.id = uid("nr_"); c.name = (r.name || d.label || "") + " (Kopie)"; s.notify_rules.splice(idx + 1, 0, c); open.add(c.id); mark(); drawRules(); }),
          iconBtn(I.del, "Entfernen", async () => { if (await confirmBox(this.root, `Regel „${r.name || d.label}“ entfernen?`)) { s.notify_rules.splice(idx, 1); mark(); drawRules(); } }, "danger"));
        rulesBox.appendChild(h("div", { class: "card", style: { padding: "10px 14px", margin: "0 0 10px", opacity: r.enabled === false ? 0.6 : 1 } },
          head, isOpen ? h("div", null, field("Name", text(r, "name", { placeholder: d.label })), ruleBody(r)) : null));
      });
      if (!s.notify_rules.length) rulesBox.appendChild(h("p", { class: "muted" }, "Noch keine Regeln."));
      const add = { trigger: "event_start" };
      rulesBox.appendChild(h("div", { class: "row" }, sel(add, "trigger", Object.entries(NT).map(([k, v]) => [k, v.label])),
        btn("+ Regel", () => {
          const d = NT[add.trigger];
          const r = { id: uid("nr_"), name: d.label, enabled: true, trigger: add.trigger, targets: [], title: d.title, message: d.message, opts: {} };
          for (const k of ["lead", "at", "days_ahead", "delay"]) if (d[k] !== undefined) r[k] = d[k];
          if (add.trigger === "display_off") { r.only_open = true; r.recover = true; }
          s.notify_rules.push(r); open.add(r.id); mark(); drawRules();
        }, "small")));
    };
    drawTargets();
    drawRules();
    return h("div", null, listEl,
      sec("Empfänger"),
      h("p", { class: "muted" }, "Benachrichtigungsdienste (notify.mobile_app_… der Companion App, Telegram …) oder Notify-Entitäten. Ohne Auswahl in einer Regel geht sie an alle Empfänger."),
      tgtBox,
      sec("Regeln"),
      h("p", { class: "muted" }, "Wann was gesendet wird. Titel und Nachricht mit Platzhaltern in geschweiften Klammern. Jede Nachricht wird pro Anlass nur einmal gesendet."),
      rulesBox);
  }

  async exportToShare(opts) {
    this.toast("Export läuft … (bei vielen Fotos bis zu einigen Minuten)");
    try {
      const r = await this._hass.callWS({ type: "call_service", domain: "restaurant_signage", service: "export_backup",
        service_data: { originals: !!opts.originals }, return_response: true });
      const res = (r && r.response) || {};
      this.toast(`Export gespeichert: ${res.path || "/share"} (${fmtBytes(res.bytes || 0)}, ${res.files ?? 0} Dateien)`);
    } catch (e) { this.toast("Export fehlgeschlagen: " + (e.message || e), true); }
  }

  async exportFile(path, name) {
    try { this.download(await this.api("GET", path), name); } catch (e) { this.toast(e.message, true); }
  }
}
