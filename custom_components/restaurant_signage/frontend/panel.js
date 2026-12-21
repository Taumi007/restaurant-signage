// Restaurant Signage – admin panel (Home Assistant custom panel).
// Grundgerüst: Daten, Speichern, Navigation, Suche. Die Bereiche (Speisekarte, Medien, Layouts …) liegen in panel-*.js
// und werden unten per mixin() als Methoden eingehängt.
import { toast, h, confirmBox, setPalette, STYLE, icon, I, icoBtn, iconBtn, clone, modal, field, text, num, contextMenu, ii, lsGet, lsSet, withMenu, copyText } from "./ui.js";
import { englishItemFields, categoryFields, setOpening, loadFonts } from "./render.js";
import { tagItems } from "./tags.js";
import { formatPrice, PRICE_FROM } from "./prices.js";
import { groupSpecialDays, rangeLabel } from "./specialdays.js";
import { uploadFiles, UPLOAD_STYLE } from "./upload.js";
import { specialIntervals, hoursPhrase, parseAllergens, TABS, iconSvg } from "./panel-shared.js";
import { OverviewPart } from "./panel-overview.js";
import { ItemsPart } from "./panel-items.js";
import { MediaPart } from "./panel-media.js";
import { FoldersPart } from "./panel-folders.js";
import { LayoutsPart } from "./panel-layouts.js";
import { PresentationsPart } from "./panel-presentations.js";
import { CalendarPart } from "./panel-calendar.js";
import { DisplaysPart } from "./panel-displays.js";
import { SettingsPart } from "./panel-settings.js";
import { API, MEDIA_URL } from "./urls.js";

class SignagePanel extends HTMLElement {
  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    try { this.tab = localStorage.getItem("signage_tab") || "overview"; } catch (e) { this.tab = "overview"; }
    this.data = null;
    this.status = null;
    this.editor = null;
    this.calMonth = new Date();
    this.itemFilter = { q: "", type: "", category: "", active: "", tags: [], badges: [], allergens: [], photos: [], english: [], planned: [] };
    this.mediaFilter = "";
    this.presId = null;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._started) {
      this._started = true;
      this.init();
    }
  }
  set narrow(v) { this._narrow = v; }
  set panel(v) { this._panel = v; }

  // ------------------------------------------------------------------ infrastructure
  async api(method, path, body, isForm = false) {
    const init = { method };
    if (body !== undefined) {
      init.body = isForm ? body : JSON.stringify(body);
      if (!isForm) init.headers = { "Content-Type": "application/json" };
    }
    const r = await this._hass.fetchWithAuth(API + path, init);
    if (!r.ok) {
      let msg = r.status + " " + r.statusText;
      try { const j = await r.json(); msg = j.message || msg; } catch (e) { /* ignore */ }
      throw new Error(msg);
    }
    const ct = r.headers.get("content-type") || "";
    return ct.includes("json") ? r.json() : r.blob();
  }

  toast(msg, err) { toast(this.root, msg, err); }

  download(blob, name) {
    const a = h("a", { href: URL.createObjectURL(blob), download: name });
    this.root.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  // image of a medium (videos: their still frame / poster)
  mediaUrl(m) { return !m ? "" : m.kind === "video" ? (m.poster ? `${MEDIA_URL}/${m.poster}` : "") : `${MEDIA_URL}/${m.optimized || m.original}`; }
  videoUrl(m) { return m && m.kind === "video" ? `${MEDIA_URL}/${m.optimized}` : ""; }
  // small preview (max. 480 px, created by the server); falls back to the full image if missing
  thumbUrl(m) {
    if (!m) return "";
    if (!m.optimized || /\.svg$/i.test(m.optimized)) return this.mediaUrl(m);
    return `${MEDIA_URL}/thumbs/${m.optimized.replace(/\.[^.]+$/, "")}.webp`;
  }
  thumbImg(m, attrs = {}) {
    const full = this.mediaUrl(m);
    const img = h("img", { loading: "lazy", decoding: "async", ...attrs, src: this.thumbUrl(m),
      onerror: (e) => { if (e.target.src.indexOf("/thumbs/") >= 0) e.target.src = full; } });
    if (String(attrs.class || "").split(" ").includes("thumb")) this.hoverZoom(img, m);
    return img;
  }

  // small thumbnail: enlarged in a tooltip after resting the mouse on it for a moment
  hoverZoom(el, m) {
    let timer = null;
    const hide = () => { clearTimeout(timer); if (this._zoom) this._zoom.remove(); };
    const show = () => {
      if (!el.isConnected) return;
      const tip = this._zoom || (this._zoom = h("div", { class: "zoomtip" }));
      const img = h("img", { alt: "", src: this.thumbUrl(m), onerror: (e) => { if (e.target.src !== this.mediaUrl(m)) e.target.src = this.mediaUrl(m); } });
      const place = () => {
        const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
        let left = r.right + 12;
        if (left + tw > window.innerWidth - 8) left = Math.max(8, r.left - tw - 12);
        const top = Math.min(Math.max(8, r.top + r.height / 2 - th / 2), window.innerHeight - th - 8);
        tip.style.left = left + "px"; tip.style.top = top + "px";
      };
      img.onload = place;
      tip.innerHTML = "";
      tip.appendChild(img);
      this.root.appendChild(tip);
      place();
    };
    el.addEventListener("mouseenter", () => { clearTimeout(timer); timer = setTimeout(show, 350); });
    el.addEventListener("mouseleave", hide);
    el.addEventListener("mousedown", hide);
  }
  mediaById(id) { return this.data.media.find((m) => m.id === id); }
  mediaMap() {
    const map = {};
    for (const m of this.data.media) map[m.id] = this.mediaUrl(m);
    return map;
  }
  thumbMap() {
    const map = {};
    for (const m of this.data.media) map[m.id] = this.thumbUrl(m);
    return map;
  }
  // run fn once the element scrolls into view (keeps long lists light, esp. on phones)
  lazyDraw(el, fn) {
    if (!("IntersectionObserver" in window)) { fn(); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); fn(); }
    }, { rootMargin: "200px" });
    io.observe(el);
  }
  fontList() {
    return this.data.fonts.map((f) => ({ family: f.family, url: `${MEDIA_URL}/fonts/${f.file}`, weight: f.weight, style: f.style }));
  }
  catName(id) { return (this.data.categories.find((c) => c.id === id) || {}).name || ""; }

  formatPrice(v) { return formatPrice(v, this.data.settings); }

  // same rules as the server (engine.py): list special days of the window if one lies within the lead time
  specialDayFields() {
    const s = this.data.settings;
    const lead = Number(s.special_days_lead ?? 7), win = Math.max(lead, Number(s.special_days_window ?? 21));
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return new Date(y, m - 1, d); };
    const all = (s.special_days || []).map((x) => ({ x, d: day(x.date) })).filter(({ d }) => !isNaN(d));
    const days = all.filter(({ d }) => d >= today && (d - today) / 86400000 <= win).sort((a, b) => a.d - b.d);
    if (!days.some(({ d }) => (d - today) / 86400000 <= lead)) return { special_days: "", special_days_with_notes: "" };
    const lbl = (d, y) => `${["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][d.getDay()]}, ${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${y ? d.getFullYear() : ""}`;
    const hrs = (x) => { const ivs = x.closed ? [] : specialIntervals(x); return ivs.length ? "geöffnet von " + hoursPhrase(ivs) : "geschlossen"; };
    const grp = groupSpecialDays(all, days, (x) => `${hrs(x)}|${String(x.note || "").trim()}`);
    return {
      special_days: grp.map((g) => `${rangeLabel(g, lbl)} - ${hrs(g.x)}`).join("\n"),
      special_days_with_notes: grp.map((g) => `${rangeLabel(g, lbl)} - ${hrs(g.x)}${g.x.note ? " - " + g.x.note : ""}`).join("\n"),
    };
  }
  openingHoursFields(settings = this.data.settings) {
    const LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"], SHORT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
    const hours = settings.opening_hours || {};
    const sig = [0, 1, 2, 3, 4, 5, 6].map((d) => (hours[d] || hours[String(d)] || []).filter((iv) => iv.open && iv.close));
    const key = (d) => JSON.stringify(sig[d].map((iv) => [iv.open, iv.close]));
    const groups = [];
    for (let d = 0; d < 7; d++) {
      if (groups.length && key(groups[groups.length - 1].at(-1)) === key(d)) groups[groups.length - 1].push(d);
      else groups.push([d]);
    }
    const name = (g, short) => { const n = short ? SHORT : LONG; return g.length === 1 ? n[g[0]] : g.length === 2 ? `${n[g[0]]}${short ? "/" : " und "}${n[g[1]]}` : `${n[g[0]]}${short ? "–" : " bis "}${n[g.at(-1)]}`; };
    const txt = (g, short) => { const ivs = sig[g[0]]; if (!ivs.length) return "Ruhetag"; return short ? ivs.map((iv) => `${iv.open}–${iv.close}`).join(", ") : hoursPhrase(ivs); };
    const manual = String(settings.opening_hours_text || "").trim();
    return {
      opening_hours: manual || groups.map((g) => `${name(g, false)}:\n${txt(g, false)}`).join("\n"),
      opening_hours_compact: manual || groups.map((g) => `${name(g, true)}: ${txt(g, true)}`).join("\n"),
    };
  }
  // editor/thumbnail preview: real list if special days are coming up, otherwise an example
  specialDayPreview() {
    const f = this.specialDayFields();
    const oh = this.openingHoursFields();
    if (f.special_days) return { ...f, ...oh };
    return { ...oh, special_days: "Do, 24.12.2026 - geöffnet von 11:00 bis 14:00\nFr, 25.12.2026 - geschlossen",
      special_days_with_notes: "Do, 24.12.2026 - geöffnet von 11:00 bis 14:00 - Heiligabend\nFr, 25.12.2026 - geschlossen - Christtag" };
  }

  itemFields(item, thumbs = false) {
    const img = this.mediaById(item.image_id);
    return {
      ...this.specialDayPreview(),
      id: item.id, name: item.name || "", description: item.description || "",
      origin: item.origin || "", long_description: item.long_description || "",
      ...englishItemFields(item), ...categoryFields(this.data.categories.find((c) => c.id === item.category)),
      tag_list: tagItems(item, this.data.settings),
      type: { food: "Speisen", drink: "Getränke" }[item.type] || item.type || "",
      category: this.catName(item.category), price: this.formatPrice(item.price), price_raw: item.price,
      price_regular: "", price2_regular: "", on_sale: false,
      price_label: item.price_label || "", price2: this.formatPrice(item.price2), price2_label: item.price2_label || "",
      price_from: item.price_from ? PRICE_FROM.de : "", price_from_en: item.price_from ? PRICE_FROM.en : "",
      allergens: parseAllergens(item.allergens).text, tags: item.tags || "", badge: item.badge || "",
      image: img ? (thumbs ? this.thumbUrl(img) : this.mediaUrl(img)) : "", restaurant: this.data.settings.restaurant_name || "",
      highlighted: false, highlight_label: "",
    };
  }

  async save(coll, obj) {
    try {
      const res = await this.api("POST", `/c/${coll}`, obj);
      await this.refresh(false);
      this.toast("Gespeichert");
      return res;
    } catch (e) { this.toast("Fehler: " + e.message, true); throw e; }
  }

  async remove(coll, id, label) {
    if (!(await confirmBox(this.root, `„${label}“ löschen? Es bleibt 30 Tage im Papierkorb (Einstellungen → Papierkorb) und kann wiederhergestellt werden.`))) return false;
    const r = await this.api("DELETE", `/c/${coll}/${id}`);
    await this.refresh();
    this.undoToast(`„${label}“ gelöscht`, r && r.trash_id);
    return true;
  }

  // toast with "Rückgängig" (restores from the trash)
  undoToast(msg, trashId) {
    const t = h("div", { class: "toast undo" }, h("span", null, msg),
      trashId ? h("button", { onclick: async () => { t.remove(); await this.restoreTrash(trashId); } }, "Rückgängig") : null);
    this.root.appendChild(t);
    setTimeout(() => t.remove(), 9000);
  }

  async restoreTrash(id) {
    try {
      const r = await this.api("POST", "/action", { action: "trash_restore", id });
      await this.refresh();
      this.toast("Wiederhergestellt");
      return r;
    } catch (e) { this.toast(e.message, true); return null; }
  }

  async action(body) {
    try {
      const res = await this.api("POST", "/action", body);
      this.status = res.status;
      setOpening(res.status && res.status.opening);
      this.render();
      return res;
    } catch (e) { this.toast(e.message, true); }
  }

  // reload / identify: say whether the TVs got it at once (socket) or only at their next poll
  async playerAction(body) {
    const res = await this.action(body);
    if (!res) return;
    const n = res.reached || 0;
    if (body.action === "identify") this.toast(n ? `Name wird auf ${n} Fernseher${n > 1 ? "n" : ""} angezeigt` : "Kein Fernseher direkt verbunden", !n);
    else this.toast(n ? `${n} Player ${body.hard ? "hart " : ""}neu geladen` : "Kein Player direkt verbunden – lädt bei der nächsten Abfrage neu");
  }

  // manual presentation choice in the overview: keep the local copy in sync, then reload data + status
  async selectPresentation(target, obj, value) {
    const res = await this.action({ action: "select", target, id: obj.id, value });
    if (!res) return;
    const local = (this.data[target] || []).find((x) => x.id === obj.id);
    if (local) local.select_override = value || "auto";
    await this.refresh(false).catch(() => {});
    if (!this.editor) this.render();
  }

  async upload(files, kind = "image", extra = {}) {
    const out = await uploadFiles({ hass: this._hass, root: this.root, toast: (m, e) => this.toast(m, e) }, files, kind, extra);
    await this.refresh(false);
    if (out.length) this.toast(`${out.length} Datei(en) hochgeladen`);
    return out;
  }

  async refresh(rerender = true) {
    const res = await this.api("GET", "/data");
    this.data = res.data;
    setPalette(this.data.settings.palette);
    this.status = res.status;
    setOpening(res.status && res.status.opening);
    this.version = res.version;
    this.checkLive(res.live);
    if (rerender && !this.editor) this.render();
  }

  async init() {
    const style = h("style", null, STYLE + UPLOAD_STYLE);
    this.main = h("main");
    this.nav = h("nav");
    this.navSel = h("select", { class: "navsel", title: "Bereich", onchange: (e) => { const v = e.target.value; e.target.value = this.tab; this.setTab(v); } });
    this.titleEl = h("h1", null, "Restaurant Signage");
    this.updateBar = h("div", { class: "update-bar", style: "display:none" });
    this.root.append(style, h("div", { class: "app" },
      h("header", null,
        h("button", { class: "menu", onclick: () => this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })) }, icon(I.menu)),
        h("span", { class: "appico", title: "Restaurant Signage" }, icon("M21 3H3c-1.11 0-2 .89-2 2v12a2 2 0 0 0 2 2h5v2h8v-2h5a2 2 0 0 0 2-2V5c0-1.11-.9-2-2-2m0 14H3V5h18M16 11l-7 4V7")),
        this.titleEl, this.nav, this.navSel,
        h("button", { class: "hbtn sbtn", title: "Suchen in Produkten, Layouts, Präsentationen, Events … (Strg+K)", onclick: () => this.openSearch() },
          icon(I.search), h("span", null, "Suchen")),
        h("button", { class: "hbtn", title: "Speisekarten, Flyer und Aushänge zum Drucken gestalten – öffnet in einem eigenen Tab und aktualisiert sich live bei Produktänderungen",
          onclick: () => window.open("/restaurant-signage-print", "signage-print") }, icon(I.print), h("span", null, "Druckkarten-Editor"))),
      this.updateBar, this.phoneHint(), this.main));
    this.header = this.root.querySelector("header");
    if (!this._keyK) {
      this._keyK = (e) => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key && e.key.toLowerCase() === "k" && this.isConnected && this.offsetParent !== null) {
          e.preventDefault(); e.stopPropagation(); this.openSearch();
        }
      };
      window.addEventListener("keydown", this._keyK, true);
    }
    new ResizeObserver(() => this.fitHeader()).observe(this.header);
    try {
      await this.refresh();
      await loadFonts(this.fontList());
    } catch (e) {
      this.main.textContent = "Fehler beim Laden: " + e.message;
    }
    let ticks = 0;
    this._poll = setInterval(async () => {
      ticks++;
      const busy = this.tab !== "overview" || this.editor || this.root.querySelector(".modal-back");
      if (busy && ticks % 6) return; // elsewhere only check for updates once a minute
      try {
        const st = await this.api("GET", "/status");
        this.checkLive(st.live);
        setOpening(st.opening);
        if (!busy) { this.status = st; this.render(); }
      } catch (e) { /* ignore */ }
    }, 10000);
  }

  // Auf dem Handy: Hinweis auf die eigene Smartphone-Seite (ausblendbar)
  phoneHint() {
    let off = false;
    try { off = localStorage.getItem("signage_phone_hint") === "off"; } catch (e) { /* ignore */ }
    if (off || Math.min(window.innerWidth, screen.width || 9999) > 760) return null;
    const bar = h("div", { class: "update-bar" }, icon(I.phone), h("span", null, "Für das Handy gibt es eine eigene, einfachere Ansicht."),
      icoBtn(I.right, "Öffnen", () => { location.href = "/restaurant-signage-mobile"; }, "primary"),
      iconBtn("M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z", "Nicht mehr anzeigen", () => {
        try { localStorage.setItem("signage_phone_hint", "off"); } catch (e) { /* ignore */ }
        bar.remove();
      }));
    return bar;
  }

  // Notice when a (HACS) update has been installed: new UI files only need a reload, new Python code a restart.
  checkLive(live) {
    if (!live) return;
    if (this.assets === undefined) this.assets = live.assets;
    const ver = live.disk_version && live.disk_version !== this.version ? " " + live.disk_version : "";
    let mode = null;
    if (live.restart_needed) mode = "restart";
    else if (live.assets !== this.assets) mode = "reload";
    if (mode === this._liveMode) return;
    this._liveMode = mode;
    const bar = this.updateBar;
    bar.innerHTML = "";
    bar.className = "update-bar" + (mode === "restart" ? " restart" : "");
    bar.style.display = mode ? "" : "none";
    if (mode === "restart") {
      bar.append(icon(I.warn), h("span", null,
        `Update${ver} installiert – damit es vollständig greift, Home Assistant neu starten. Die Displays laufen bis dahin normal weiter.`));
    } else if (mode === "reload") {
      bar.append(icon(I.refresh), h("span", null, `Neue Oberfläche${ver} verfügbar – kein Neustart nötig.`),
        icoBtn(I.refresh, "Neu laden", () => { if (this.confirmLeave()) location.reload(); }, "primary"));
    }
  }

  disconnectedCallback() {
    clearInterval(this._poll);
    if (this._keyK) { window.removeEventListener("keydown", this._keyK, true); this._keyK = null; }
  }

  connectedCallback() {
    if (this.header && !this._keyK) {
      this._keyK = (e) => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key && e.key.toLowerCase() === "k" && this.isConnected && this.offsetParent !== null) {
          e.preventDefault(); e.stopPropagation(); this.openSearch();
        }
      };
      window.addEventListener("keydown", this._keyK, true);
    }
  }

  // ================================================================== global search (Strg+K)
  searchEntries() {
    const D = this.data;
    const cat = (id) => (D.categories.find((c) => c.id === id) || {}).name || "";
    const go = (tab, fn) => {
      if (this.tab !== tab) { this.setTab(tab); if (this.tab !== tab) return; }
      if (fn) setTimeout(fn, 30);
    };
    const E = [];
    const add = (kind, title, sub, extra, run) => E.push({ kind, title: title || "–", sub: sub || "", hay: [kind, title, sub, extra].join(" "), run });
    for (const i of D.items) add("Produkt", i.name, [cat(i.category), i.price != null && i.price !== "" ? this.formatPrice(i.price) : "", i.active === false ? "inaktiv" : ""].filter(Boolean).join(" · "),
      [i.name_en, i.description, i.description_en, i.tags, i.origin, i.badge].join(" "), () => go("items", () => this.editItem(i)));
    for (const c of D.categories) add("Kategorie", c.name, c.type === "drink" ? "Getränke" : "Speisen", [c.name_en, c.subtitle].join(" "),
      () => { this.itemsTab = "items"; this.itemFilter.category = c.id; this.itemFilter.type = ""; if (this.tab === "items") this.render(); else go("items"); });
    for (const l of D.layouts) add("Layout", l.name, [l.purpose === "overlay" ? "Overlay" : "", `${l.width}×${l.height}`, l.enabled === false ? "inaktiv" : ""].filter(Boolean).join(" · "),
      (l.tags || []).join(" "), () => go("layouts", () => this.openLayout(l)));
    for (const p of D.presentations) add("Präsentation", p.name, `${(p.slides || []).length} Einträge`, "",
      () => { this.presId = p.id; if (this.tab === "presentations") this.render(); else go("presentations"); });
    for (const e of D.events) add("Event", e.title, [e.date_from, e.time_from && `${e.time_from}–${e.time_to || ""}`, e.enabled === false ? "inaktiv" : ""].filter(Boolean).join(" · "),
      [e.description, (e.tags || []).join?.(" ")].join(" "), () => go("calendar", () => this.editEvent(clone(e))));
    for (const m of D.media) add("Medium", m.name, m.kind === "font" ? "Schrift" : m.width ? `${m.width}×${m.height}` : "", m.tags || "", () => go("media", () => this.editMediaMeta(m)));
    for (const d of D.displays) add("Fernseher", d.name, `${d.width}×${d.height}`, "", () => go("displays", () => this.editDisplay(clone(d))));
    for (const g of D.groups) add("Gruppe", g.name, "TV-Gruppe", "", () => go("displays", () => this.editGroup(clone(g))));
    for (const d of D.print_docs || []) if (d.id !== "pd__settings") add("Druckdokument", d.name, "öffnet den Druckkarten-Editor", "", () => window.open("/restaurant-signage-print", "signage-print"));
    for (const [k, l] of TABS) add("Bereich", l, "", "", () => go(k));
    for (const [k, l] of [["general", "Allgemein"], ["pres", "Präsentationen"], ["colors", "Farben"], ["tags", "Tags"], ["guest", "Gäste-Speisekarte"], ["cams", "Kameras"], ["notify", "Benachrichtigungen"],
      ["exim", "Export / Import / Sicherung"], ["trash", "Papierkorb"], ["ha", "Home Assistant"]])
      add("Einstellungen", l, "", k === "exim" ? "Backup CSV" : k === "general" ? "Übersetzung KI" : "", () => { this.settingsTab = k; if (this.tab === "settings") this.render(); else go("settings"); });
    return E;
  }

  openSearch() {
    if (!this.data || this.root.querySelector(".search-back")) return;
    const norm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const entries = this.searchEntries().map((e) => ({ ...e, nt: norm(e.title), nh: norm(e.hay) }));
    const input = h("input", { type: "search", placeholder: "Suchen … (Produkt, Layout, Präsentation, Event, Fernseher, Einstellung)" });
    const list = h("div", { class: "search-list" });
    let hits = [], cur = 0;
    const close = () => back.remove();
    const run = (e) => { close(); e.run(); };
    const draw = () => {
      const q = norm(input.value).trim(), words = q.split(/\s+/).filter(Boolean);
      hits = !words.length ? [] : entries.filter((e) => words.every((w) => e.nh.includes(w)))
        .map((e) => ({ e, sc: (e.nt.startsWith(q) ? 0 : e.nt.includes(q) ? 1 : words.every((w) => e.nt.includes(w)) ? 2 : 3) * 1000 + e.nt.length }))
        .sort((a, b) => a.sc - b.sc).slice(0, 40).map((x) => x.e);
      cur = Math.min(cur, Math.max(0, hits.length - 1));
      list.innerHTML = "";
      if (words.length && !hits.length) list.appendChild(h("div", { class: "muted", style: { padding: "12px" } }, "Nichts gefunden."));
      if (!words.length) list.appendChild(h("div", { class: "muted", style: { padding: "12px", fontSize: "13px" } }, "Tippen zum Suchen · ↑/↓ wählen · Enter öffnen · Esc schließen"));
      hits.forEach((e, i) => list.appendChild(h("button", { class: "search-hit" + (i === cur ? " on" : ""), onmousemove: () => { if (cur !== i) { cur = i; mark(); } }, onclick: () => run(e) },
        h("span", { class: "pill" }, e.kind), h("span", { class: "grow st" }, e.title), h("span", { class: "muted ss" }, e.sub))));
    };
    const mark = () => [...list.children].forEach((c, i) => c.classList.toggle("on", i === cur));
    input.addEventListener("input", () => { cur = 0; draw(); });
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown") { ev.preventDefault(); cur = Math.min(cur + 1, hits.length - 1); mark(); list.children[cur]?.scrollIntoView({ block: "nearest" }); }
      else if (ev.key === "ArrowUp") { ev.preventDefault(); cur = Math.max(cur - 1, 0); mark(); list.children[cur]?.scrollIntoView({ block: "nearest" }); }
      else if (ev.key === "Enter") { ev.preventDefault(); if (hits[cur]) run(hits[cur]); }
      else if (ev.key === "Escape") { ev.preventDefault(); close(); }
    });
    const back = h("div", { class: "search-back", onmousedown: (ev) => { if (ev.target === back) close(); } },
      h("div", { class: "search-box" }, h("div", { class: "search-in" }, icon(I.search), input), list));
    this.root.appendChild(back);
    draw();
    input.focus();
  }

  setTab(t) {
    if (!this.confirmLeave()) return;
    this.closeEditor();
    if (t === "presentations" && this.tab === "presentations") { this.presId = null; this.dirtyCheck = null; }
    this.tab = t;
    try { localStorage.setItem("signage_tab", t); } catch (e) { /* private mode */ }
    this.render();
    this.main.scrollTop = 0;
  }

  closeEditor() {
    if (this.editor && this.editor.cleanup) this.editor.cleanup();
    this.editor = null;
  }

  // true if the current page (or open editor) differs from its saved state
  isDirty() {
    if (this.editor) return !!(this.editor.isDirty && this.editor.isDirty());
    return !!(this.dirtyCheck && this.dirtyCheck());
  }
  confirmLeave(msg = "Ungespeicherte Änderungen verwerfen?") {
    return !this.isDirty() || confirm(msg);
  }

  // Titelleiste: Reiter neben dem App-Icon; Name nur bei genug Platz, sonst Auswahlliste
  fitHeader() {
    const hd = this.header;
    if (!hd) return;
    hd.classList.remove("notitle", "nolabel", "compact");
    const over = () => this.nav.scrollWidth > this.nav.clientWidth + 1;
    for (const c of ["notitle", "nolabel", "compact"]) { if (!over()) break; hd.classList.add(c); }
  }

  render() {
    if (!this.data) return;
    this.nav.innerHTML = "";
    for (const [k, l] of TABS) this.nav.appendChild(h("button", { class: this.tab === k ? "on" : "", onclick: () => this.setTab(k) }, l));
    this.navSel.innerHTML = "";
    for (const [k, l] of TABS) this.navSel.appendChild(h("option", { value: k, selected: this.tab === k }, l));
    this.fitHeader();
    if (this.editor) return;
    const scroll = this.main.scrollTop;
    this.main.innerHTML = "";
    const fn = this["tab_" + this.tab] || this.tab_overview;
    this.dirtyCheck = null; // pages with a save button register their own check while rendering
    try {
      this.main.appendChild(fn.call(this));
    } catch (e) {
      console.error(e);
      this.main.appendChild(h("pre", null, String(e.stack || e)));
    }
    this.main.scrollTop = scroll;
  }

  entityOptions(domains) {
    const ids = Object.keys(this._hass.states || {}).filter((e) => domains.includes(e.split(".")[0])).sort();
    const id = "dl-" + domains.join("-");
    let dl = this.root.getElementById(id);
    if (!dl) {
      dl = h("datalist", { id });
      this.root.appendChild(dl);
    }
    dl.innerHTML = "";
    for (const e of ids) dl.appendChild(h("option", { value: e }, this._hass.states[e].attributes.friendly_name || e));
    return id;
  }

  // " · öffnet morgen um 11:00" / " · geöffnet bis 22:30"
  nextChangeText(st) {
    if (!st.next_change) return "";
    const t = new Date(st.next_change);
    const now = new Date();
    const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diff = Math.round((day0(t) - day0(now)) / 86400000);
    const hm = t.toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" });
    let when;
    if (diff === 0) when = `um ${hm}`;
    else if (diff === 1) when = `morgen um ${hm}`;
    else if (diff === 2) when = `übermorgen um ${hm}`;
    else when = `${t.toLocaleDateString("de-AT", { weekday: "short", day: "2-digit", month: "2-digit" })} um ${hm}`;
    if (st.open) return diff === 0 ? ` · geöffnet bis ${hm}` : ` · geöffnet bis ${when.replace(/^um /, "")}`;
    return ` · öffnet ${when}`;
  }

  presentationOptions(withEmpty = "– Standard –") {
    const opts = this.presSorted().map((p) => [p.id, this.presLabel(p)]);
    return withEmpty ? [["", withEmpty], ...opts] : opts;
  }

  selectOptions() {
    return [["auto", "Automatisch (Zeitplan)"], ...this.presSorted().map((p) => [p.id, this.presLabel(p)]),
      ...(this.data.settings.cameras || []).map((c) => ["camera:" + c.entity_id, "Kamera: " + (c.name || c.entity_id)]),
      ["blank", "Schwarz"]];
  }

  // ================================================================== OVERVIEW
  // ticker message popup; group = null → all TVs
  messageDialog(group) {
    const st = this.status || {};
    const cur = (st.messages || {})[group ? group.id : "*"];
    const m = { text: cur ? cur.text : "", minutes: cur && cur.until ? Math.max(1, Math.round((cur.until * 1000 - Date.now()) / 60000)) : 10 };
    const send = (body) => this.action({ action: "message", ...body, groups: group ? [group.id] : undefined });
    modal(this.root, "Laufschrift – " + (group ? group.name : "alle Fernseher"), h("div", null,
      field("Text", text(m, "text", { placeholder: "z. B. Heute Live-Musik ab 20 Uhr!" })),
      h("div", { class: "row", style: { marginTop: "8px" } },
        field("Anzeigedauer (Minuten, leer = bis zum Entfernen)", num(m, "minutes", { min: 1, width: "120px" }))),
      h("p", { class: "muted", style: { fontSize: "12px" } }, group
        ? "Gilt nur für diese Gruppe und hat dort Vorrang vor der Laufschrift für alle."
        : "Gilt für alle Fernseher; eine eigene Laufschrift einer Gruppe hat dort Vorrang.")), [
      ...(cur ? [["Entfernen", (c) => { c(); send({ text: "" }); }, "danger"]] : []),
      ["Abbrechen", (c) => c()],
      ["Anzeigen", (c) => {
        if (!m.text.trim()) { this.toast("Text fehlt", true); return; }
        c(); send({ text: m.text.trim(), duration: m.minutes ? m.minutes * 60 : null });
      }, "primary"],
    ]);
  }

  // "⋮" button opening a menu
  dotsMenu(items, title = "Mehr", inRow = false) {
    return h("button", { class: inRow ? "iconbtn" : "btn sqbtn", title, onclick: (e) => contextMenu(e, items()) },
      iconSvg("M12 8a2 2 0 110-4 2 2 0 010 4m0 6a2 2 0 110-4 2 2 0 010 4m0 6a2 2 0 110-4 2 2 0 010 4z"));
  }

  messageLine(msg, onEdit) {
    if (!msg) return null;
    const until = msg.until ? " · bis " + new Date(msg.until * 1000).toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" }) : "";
    return h("div", { class: "msgline", onclick: onEdit, title: "Bearbeiten" }, ii(I.megaphone), h("span", { class: "grow" }, msg.text), h("span", { class: "muted" }, until));
  }

  /**
   * Table with sortable headers and a column chooser (like the product table).
   * cols: [{k, l, cell(r), sort?(r), fixed?, hidden? (off by default), nowrap?, tdStyle?}]
   * opts: {actions?(r), tr?(r) -> attrs, wrap?(tr, r), menu?(r), defaultOrder?(a, b), empty?, style?}
   * Column choice and sort order are remembered per table (localStorage, per browser).
   */
  smartTable(key, cols, rows, opts = {}) {
    const KC = `signage_tbl_${key}_cols`, KS = `signage_tbl_${key}_sort`;
    const defaults = cols.filter((c) => !c.hidden).map((c) => c.k);
    let shownKeys = lsGet(KC, defaults).filter((k) => cols.some((c) => c.k === k));
    for (const c of cols) if (c.fixed && !shownKeys.includes(c.k)) shownKeys.push(c.k);
    let sortBy = lsGet(KS, { k: "", dir: 1 });
    const empty = (v) => v === null || v === undefined || v === "";
    const cmp = (x, y) => {
      if (empty(x)) return empty(y) ? 0 : 1;
      if (empty(y)) return -1;
      if (Array.isArray(x)) { for (let n = 0; n < x.length; n++) { const r = cmp(x[n], y[n]); if (r) return r; } return 0; }
      return typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "de", { sensitivity: "base", numeric: true });
    };
    const box = h("div", { class: "tblwrap", style: opts.style || null });
    const draw = () => {
      box.innerHTML = "";
      const sc = sortBy.k && cols.find((c) => c.k === sortBy.k && c.sort);
      const order = (part) => {
        const list = [...part];
        if (opts.defaultOrder) list.sort(opts.defaultOrder);
        if (sc) list.sort((a, b) => { const va = sc.sort(a), vb = sc.sort(b); return empty(va) || empty(vb) ? cmp(va, vb) : cmp(va, vb) * sortBy.dir; });
        return list;
      };
      // optional groups ([[head, rows], …]): a heading row per group, sorted within the group
      const parts = opts.groups ? opts.groups.map(([head, part]) => [head, order(part)]) : [[null, order(rows)]];
      const list = parts.flatMap(([, part]) => part);
      const shown = cols.filter((c) => shownKeys.includes(c.k));
      const th = (c) => (c.sort ? h("th", { class: "sortable" + (sortBy.k === c.k ? " on" : ""), title: "Klicken zum Sortieren",
        onclick: () => {
          sortBy = sortBy.k !== c.k ? { k: c.k, dir: 1 } : sortBy.dir === 1 ? { k: c.k, dir: -1 } : { k: "", dir: 1 };
          lsSet(KS, sortBy); draw();
        } }, c.l, sortBy.k === c.k ? h("span", { class: "sarr" }, iconSvg(sortBy.dir === 1 ? I.up : I.down)) : null) : h("th", null, c.hl ?? c.l));
      const picker = (anchor) => {
        const old = this.root.querySelector(".colpop"); if (old) { old.remove(); return; }
        const pop = h("div", { class: "colpop card" }, h("div", { class: "mnav-h" }, "Spalten"),
          cols.filter((c) => !c.fixed).map((c) => h("label", { class: "fchk" },
            h("input", { type: "checkbox", checked: shownKeys.includes(c.k), onchange: (e) => {
              shownKeys = e.target.checked ? cols.map((x) => x.k).filter((k) => k === c.k || shownKeys.includes(k)) : shownKeys.filter((k) => k !== c.k);
              lsSet(KC, shownKeys); draw();
            } }), h("span", { class: "grow" }, c.l || c.pl))),
          h("button", { class: "linkbtn", onclick: () => { shownKeys = [...defaults]; lsSet(KC, shownKeys); pop.remove(); draw(); } }, "Standard wiederherstellen"));
        const r = anchor.getBoundingClientRect(), hr = this.root.host.getBoundingClientRect();
        pop.style.top = `${r.bottom - hr.top + 4}px`; pop.style.right = `${hr.right - r.right}px`;
        this.root.appendChild(pop);
        const close = (e) => { if (!e.composedPath().includes(pop) && !e.composedPath().includes(anchor)) { pop.remove(); window.removeEventListener("pointerdown", close, true); } };
        setTimeout(() => window.addEventListener("pointerdown", close, true));
      };
      const COLS_ICON = "M3 5v14h18V5H3m2 2h4v10H5V7m6 0h2v10h-2V7m4 0h4v10h-4V7z";
      box.appendChild(h("table", { class: "itemtab" + (opts.cls ? " " + opts.cls : "") },
        h("tr", null, shown.map(th), h("th", { class: "colpick" }, iconBtn(COLS_ICON, "Spalten ein-/ausblenden", (e) => picker(e.currentTarget)))),
        parts.map(([head, part]) => [
          head ? h("tr", { class: "lgroup-row" }, h("td", { colspan: shown.length + 1 }, opts.groupHead(head, part.length))) : null,
          part.map((r) => {
          let tr = h("tr", opts.tr ? opts.tr(r) : null,
            shown.map((c) => h("td", { style: { ...(c.nowrap ? { whiteSpace: "nowrap" } : {}), ...(c.tdStyle || {}) } }, c.cell(r))),
            h("td", { style: { whiteSpace: "nowrap" } }, opts.actions ? opts.actions(r) : null));
          if (opts.menu) tr = withMenu(tr, () => opts.menu(r));
          if (opts.wrap) tr = opts.wrap(tr, r) || tr;
          return tr;
        })])));
      if (!list.length && opts.empty) box.appendChild(h("p", { class: "muted" }, opts.empty));
      if (opts.after) opts.after(box, list);
    };
    draw();
    return box;
  }

  copy(t) {
    copyText(this.root, t);
  }
}

/** Methoden der Bereichs-Klassen in SignagePanel übernehmen (gleicher Name zweimal = Fehler beim Laden). */
function mixin(target, ...parts) {
  for (const part of parts) {
    for (const k of Object.getOwnPropertyNames(part.prototype)) {
      if (k === "constructor") continue;
      if (Object.prototype.hasOwnProperty.call(target.prototype, k)) throw new Error(`SignagePanel.${k} doppelt (${part.name})`);
      Object.defineProperty(target.prototype, k, Object.getOwnPropertyDescriptor(part.prototype, k));
    }
  }
}
mixin(SignagePanel, OverviewPart, ItemsPart, MediaPart, FoldersPart, LayoutsPart, PresentationsPart, CalendarPart, DisplaysPart, SettingsPart);

customElements.define("restaurant-signage-panel", SignagePanel);
