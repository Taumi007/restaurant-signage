// Restaurant Signage – Admin-Panel: Übersicht: Fernseher-Tabelle, Fernbedienung eines Fernsehers.
// Methoden von SignagePanel (panel.js), dort per mixin() eingehängt – `this` ist das Panel.
import { h, ii, I, icoBtn, btn, sel, iconBtn, modal } from "./ui.js";

export class OverviewPart {
  tab_overview() {
    const st = this.status || { displays: [], groups: [] };
    const msgs = st.messages || {};
    const tagPills = (tags) => (tags || []).map((t) => h("span", { class: "tag", style: { paddingRight: "10px", marginRight: "4px" } }, t));
    const wrap = h("div");
    wrap.append(
      h("div", { class: "card" },
        h("div", { class: "row" },
          h("h2", { class: "grow", style: { margin: 0 } }, ii(I.dot, { color: st.open ? "#2ecc71" : "#e74c3c" }), st.open ? "Geöffnet" : "Geschlossen",
            h("span", { class: "muted", style: { fontSize: "14px", marginLeft: "12px" } }, "Heute: " + (st.today || "") + this.nextChangeText(st))),
          this.dotsMenu(() => [
            ["Alle Player neu laden", () => this.playerAction({ action: "reload" })],
            ["Alle Player hart neu laden (Zwischenspeicher leeren)", () => this.playerAction({ action: "reload", hard: true })],
            ["Alle Fernseher identifizieren", () => this.playerAction({ action: "identify" })],
            ["Zeitplan für alle anwenden", () => this.action({ action: "apply_schedule" })],
            ["Laufschrift für alle …", () => this.messageDialog(null)],
            Object.keys(msgs).length ? ["Alle Laufschriften entfernen", () => this.action({ action: "message", text: "" }), "danger"] : null,
          ], "Alle Fernseher"),
          icoBtn(I.megaphone, "Laufschrift", () => this.messageDialog(null)),
          btn("Alle aus", () => this.action({ action: "all_power", on: false })),
          btn("Alle ein", () => this.action({ action: "all_power", on: true }), "primary")),
        this.messageLine(msgs["*"], () => this.messageDialog(null))),
    );
    const groupCard = (g) => {
      const gs = st.groups.find((x) => x.id === g.id) || {};
      const gsel = { v: g.select_override || "auto" };
      const displays = this.data.displays.filter((d) => d.group_id === g.id);
      return h("div", { class: "card" },
        h("div", { class: "row" },
          h("h2", { style: { margin: 0 } }, g.name),
          this.syncPill(g, st),
          h("span", { class: "grow", style: { fontSize: "14px" } },
            (gs.tags || []).length ? h("span", { style: { marginRight: "14px" } }, h("span", { class: "muted" }, "Tags: "), tagPills(gs.tags)) : null,
            (gs.events || []).some((e) => e.mode !== "theme")
              ? h("span", null, h("span", { class: "muted" }, "Events: "), (gs.events || []).filter((e) => e.mode !== "theme").map((e) => e.title).join(", "))
              : null),
          h("span", { class: "muted" }, gs.desired === null || gs.desired === undefined ? "manuell" : `Zeitplan: ${gs.desired ? "an" : "aus"}`),
          h("span", { class: "muted" }, "Präsentation:"),
          sel(gsel, "v", this.selectOptions(), { onChange: (v) => this.selectPresentation("groups", g, v) }),
          this.dotsMenu(() => [
            ["Player dieser Gruppe neu laden", () => this.playerAction({ action: "reload", group_id: g.id })],
            ["Fernseher dieser Gruppe identifizieren", () => this.playerAction({ action: "identify", group_id: g.id })],
            ["Zeitplan anwenden", () => this.action({ action: "apply_schedule", group_id: g.id })],
            ["Laufschrift für diese Gruppe …", () => this.messageDialog(g)],
            msgs[g.id] ? ["Laufschrift dieser Gruppe entfernen", () => this.action({ action: "message", text: "", groups: [g.id] }), "danger"] : null,
          ], "Gruppe " + g.name),
          icoBtn(I.power, gs.power ? "Ein" : "Aus", () => this.action({ action: "group_power", group_id: g.id, on: !gs.power }), gs.power ? "primary" : "")),
        this.messageLine(msgs[g.id], () => this.messageDialog(g)),
        displays.length ? this.displayTable(displays, st) : h("p", { class: "muted" }, "Keine Fernseher in dieser Gruppe."));
    };
    for (const g of this.data.groups) wrap.appendChild(groupCard(g));
    const loose = this.data.displays.filter((d) => !this.data.groups.some((g) => g.id === d.group_id));
    if (loose.length) wrap.appendChild(h("div", { class: "card" }, h("h2", null, "Ohne Gruppe"), this.displayTable(loose, st)));
    if (!this.data.displays.length) wrap.appendChild(h("div", { class: "card" }, "Noch keine Fernseher angelegt – siehe Reiter „Fernseher“."));
    return wrap;
  }

  displayTable(displays, st) {
    const dsOf = (d) => st.displays.find((x) => x.id === d.id) || {};
    const menu = (d) => {
      const ds = dsOf(d);
      return [
        ["Fernbedienung", () => this.remoteDisplay(d)],
        ["Im Browser öffnen (wie der Fernseher)", () => window.open(`/signage/${d.token}?preview=1&mirror=1`, "_blank")],
        ["Player-URL kopieren", () => this.copy(ds.url || "")],
        "-",
        ["Einschalten", () => this.action({ action: "display_power", display_id: d.id, on: true })],
        ["Ausschalten", () => this.action({ action: "display_power", display_id: d.id, on: false })],
        d.url_script ? ["URL an den Display Cast senden", () => this.action({ action: "send_url", display_id: d.id })] : null,
        "-",
        ["Player neu laden", () => this.playerAction({ action: "reload", display_id: d.id })],
        ["Player hart neu laden (Zwischenspeicher leeren)", () => this.playerAction({ action: "reload", display_id: d.id, hard: true })],
        ["Identifizieren (Name anzeigen)", () => this.playerAction({ action: "identify", display_id: d.id })],
      ];
    };
    const playing = (d) => { const ds = dsOf(d); return ds.blank ? "Schwarz" : (ds.presentation && ds.presentation.name) || null; };
    return this.smartTable("overview_displays", [
      { k: "online", l: "Online", hl: "", sort: (d) => (dsOf(d).online ? 0 : 1),
        cell: (d) => { const ds = dsOf(d); return h("span", { class: "dot " + (ds.online ? "on" : "off"),
          title: !ds.online ? "offline" : ds.socket ? "online – direkt verbunden (Befehle kommen sofort an)" : "online – nur Abfrage (Befehle mit Verzögerung)" }); } },
      { k: "name", l: "Fernseher", fixed: true, sort: (d) => d.name || "",
        cell: (d) => { const role = dsOf(d).sync_role; return [h("b", null, d.name),
          role ? h("span", { class: "syncrole", title: role === "leader" ? "Synchron – gibt den Takt vor" : "Synchron – folgt" }, ii(I.sync), role === "leader" ? "führt" : "folgt") : null,
          h("div", { class: "muted", style: { fontSize: "12px" } }, `${d.width}×${d.height}${d.rotation ? " · ⟳" + d.rotation + "°" : ""}`)]; } },
      { k: "playing", l: "Läuft gerade", sort: playing, tdStyle: { fontSize: "13px" },
        cell: (d) => { const ds = dsOf(d); return [
          ds.blank ? h("span", null, ii(I.eyeoff), "Schwarz") : h("span", null, ii(I.play), (ds.presentation && ds.presentation.name) || "–"),
          h("div", { class: "muted", style: { fontSize: "12px" } }, ds.presentation ? `${ds.presentation.source} · ${ds.slides} Folien` : "")]; } },
      { k: "select", l: "Auswahl", sort: (d) => d.select_override || "auto",
        cell: (d) => { const dsel = { v: d.select_override || "auto" }; return sel(dsel, "v", this.selectOptions(), { onChange: (v) => this.selectPresentation("displays", d, v) }); } },
      { k: "seen", l: "Zuletzt gesehen", nowrap: true, sort: (d) => -(dsOf(d).last_seen || 0) || null, tdStyle: { fontSize: "12px", color: "var(--muted)" },
        cell: (d) => { const ds = dsOf(d); return ds.last_seen ? new Date(ds.last_seen * 1000).toLocaleString("de-AT") : "noch nie"; } },
    ], displays, {
      style: { marginTop: "10px" },
      menu,
      actions: (d) => [
        iconBtn(I.remote, "Fernbedienung (Live-Bild, Folie zurück/weiter)", () => this.remoteDisplay(d)),
        iconBtn(I.copy, "Player-URL kopieren", () => this.copy(dsOf(d).url || "")),
        this.dotsMenu(() => menu(d), d.name, true)],
    });
  }

  // indicator of a synchronised group: how many of its TVs take part right now
  syncPill(g, st) {
    if (!g.sync) return null;
    const ds = (st.displays || []).filter((x) => this.data.displays.some((d) => d.id === x.id && d.group_id === g.id));
    const n = ds.filter((x) => x.sync_role).length, total = ds.length;
    const ok = n >= 2;
    return h("span", { class: "syncpill" + (ok ? "" : " wait"),
      title: ok ? `${n} von ${total} Fernsehern wechseln gleichzeitig` : "Synchron eingeschaltet – wartet auf mindestens zwei direkt verbundene Fernseher" },
      ii(I.sync), ok ? `Synchron · ${n}/${total}` : "Synchron · wartet");
  }

  /** Remote control: live picture (mirror of the TV), click left = back, right = next, middle = info. */
  remoteDisplay(d) {
    const portrait = d.height > d.width !== (d.rotation % 180 !== 0);
    const w = portrait ? 380 : 900;
    const st = { info: false, now: null, online: true };
    const frame = h("iframe", { src: `/signage/${d.token}?preview=1&mirror=1` });
    const info = h("div", { class: "rinfo" });
    const flash = h("div", { class: "rflash" });
    const send = async (cmd) => {
      if (cmd === "prev" || cmd === "next") {
        flash.className = "rflash " + cmd;
        flash.innerHTML = "";
        flash.appendChild(ii(cmd === "next" ? I.chev : I.chevl));
        setTimeout(() => { flash.className = "rflash"; }, 450);
      }
      try {
        await this.api("POST", "/action", cmd === "prev" || cmd === "next" ? { action: "remote", display_id: d.id, cmd } : { action: "player_cmd", display_id: d.id, cmd });
        setTimeout(load, 1600);
      } catch (e) { this.toast(e.message, true); }
    };
    const zones = h("div", { class: "rzones" },
      h("div", { title: "Folie zurück", onclick: () => send("prev") }),
      h("div", { title: "Infos ein/aus", onclick: () => { st.info = !st.info; draw(); } }),
      h("div", { title: "Nächste Folie", onclick: () => send("next") }));
    const box = h("div", { class: "rbox", style: { width: w + "px", aspectRatio: portrait ? "9/16" : "16/9" } }, frame, zones, info, flash);
    const stat = h("div", { class: "muted rstat" });
    const pauseBtn = h("span");
    const draw = () => {
      const n = st.now, i = (n && n.info) || {};
      const ds = ((this.status || {}).displays || []).find((x) => x.id === d.id) || {};
      stat.textContent = !st.online ? "Fernseher ist offline"
        : [i.count ? `Folie ${i.index} / ${i.count}` : "", i.paused ? "pausiert" : "", i.presentation || "",
          ds.sync_role ? (ds.sync_role === "leader" ? "synchron, gibt den Takt vor" : "synchron, folgt") : ""].filter(Boolean).join(" · ") || "Verbinde …";
      info.style.display = st.info && n ? "block" : "none";
      info.innerHTML = "";
      if (n) info.append(...[
        h("b", null, i.count ? `Folie ${i.index} / ${i.count}` : "–", i.paused ? " · pausiert" : ""),
        i.title ? h("div", null, i.title) : null,
        i.layout ? h("div", null, `Layout „${i.layout}“`) : null,
        i.presentation ? h("div", null, i.presentation) : null,
        i.why ? h("small", null, i.why) : null].filter(Boolean));
      pauseBtn.innerHTML = "";
      pauseBtn.appendChild(i.paused ? icoBtn(I.play, "Fortsetzen", () => send("resume")) : icoBtn(I.pause, "Pause", () => send("pause")));
    };
    const load = async () => {
      if (!box.isConnected) { clearInterval(timer); return; }
      try {
        const r = await this.api("POST", "/action", { action: "remote_now", display_id: d.id });
        st.online = r.online;
        st.now = r.now;
        draw();
      } catch (e) { /* next try */ }
    };
    const bar = h("div", { class: "rbar" },
      icoBtn(I.chevl, "Zurück", () => send("prev")),
      pauseBtn,
      icoBtn(I.chev, "Weiter", () => send("next"), "primary"),
      iconBtn(I.info, "Infos ein/aus", () => { st.info = !st.info; draw(); }),
      iconBtn(I.refresh, "Player neu laden", () => this.playerAction({ action: "reload", display_id: d.id })),
      iconBtn(I.tv, "Identifizieren (Name am Fernseher anzeigen)", () => this.playerAction({ action: "identify", display_id: d.id })),
      iconBtn(I.power, "Einschalten", () => this.action({ action: "display_power", display_id: d.id, on: true })),
      iconBtn(I.eyeoff, "Ausschalten", () => this.action({ action: "display_power", display_id: d.id, on: false })));
    const timer = setInterval(load, 1500);
    draw();
    setTimeout(load, 50);
    modal(this.root, "Fernbedienung: " + d.name, h("div", { class: "rwrap" }, box, stat, bar,
      h("small", { class: "muted" }, "Im Bild klicken: links = Folie zurück, rechts = weiter, Mitte = Infos. Das Bild läuft synchron mit dem Fernseher.")), [], { wide: !portrait });
  }
}
