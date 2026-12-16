// Restaurant Signage – admin panel (Home Assistant custom panel).
import {
  h, field, text, num, sel, check, color, multiCheck, btn, iconBtn, I, modal, toast, confirmBox, copyText, clone, fmtBytes, STYLE, setPalette,
  contextMenu, withMenu, tagInput, setDirty, ACT, icoBtn, ii, icon, FONT_WEIGHTS, weightLabel,
} from "./ui.js";
import { renderToCanvas, renderLayout, renderMedia, loadFonts, makeZip, overlaysFor, overlayMode, setOpening, englishItemFields, categoryFields } from "./render.js";
import { layoutEditor } from "./layout-editor.js";
import { printTemplates, toMm } from "./print-templates.js";
import { tagList as tagsOfV, tagKey, tagStyle, tagItems, usedTags as usedTagsOf, mdiPath, TAG_ICON_HINTS } from "./tags.js";
import { num_, priceHist, priceEntryAt, plannedPrices as plannedAt, formatPrice, PRICE_FROM } from "./prices.js";
import { openPhotoEditor, ORIGINAL_URL } from "./photo-editor.js";
import { isVideoFile, fmtDur, uploadFiles, UPLOAD_STYLE } from "./upload.js";

const API = "/api/restaurant_signage";
const MEDIA_URL = "/restaurant_signage_media";
const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const WEEKDAYS_LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const TRANSITIONS = [["", "Standard"], ["fade", "Überblenden"], ["slide", "Schieben ←"], ["slideup", "Schieben ↑"], ["zoom", "Zoom"], ["kenburns", "Ken Burns (langsamer Zoom)"], ["cut", "Harter Schnitt"]];
const MODES = [["theme", "Tags aktivieren (Layouts & Overlays)"], ["overlay", "Overlay aktivieren"], ["poster", "Plakat / Folie einblenden"],
  ["promo_items", "Aktion (Produkte)"], ["promo_cat", "Aktion (Kategorie)"], ["highlight", "Produkt hervorheben"], ["override", "Präsentation ersetzen"]];
const MEDIA_KINDS = [["image", "Produktfoto"], ["poster", "Plakat"], ["logo", "Logo / Grafik"], ["background", "Hintergrund"]];
const POWER_MODES = [["opening_hours", "Nach Öffnungszeiten (+ Vor-/Nachlauf)"], ["schedule", "Eigener Zeitplan"], ["always", "Immer an"], ["manual", "Nur manuell"]];
const TABS = [
  ["overview", "Übersicht"], ["items", "Speisekarte"], ["media", "Medien"], ["layouts", "Layouts"],
  ["presentations", "Präsentationen"], ["calendar", "Kalender"], ["preview", "Vorschau"], ["hours", "Öffnungszeiten"],
  ["displays", "Fernseher"], ["settings", "Einstellungen"],
];

class SignagePanel extends HTMLElement {
  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.tab = localStorage.getItem("signage_tab") || "overview";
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
    if (!m.optimized) return this.mediaUrl(m);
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
    const days = (s.special_days || []).map((x) => ({ x, d: day(x.date) }))
      .filter(({ d }) => !isNaN(d) && d >= today && (d - today) / 86400000 <= win).sort((a, b) => a.d - b.d);
    if (!days.some(({ d }) => (d - today) / 86400000 <= lead)) return { special_days: "", special_days_with_notes: "" };
    const lbl = (d) => `${["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][d.getDay()]}, ${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
    const hrs = (x) => { const ivs = x.closed ? [] : specialIntervals(x); return ivs.length ? "geöffnet von " + hoursPhrase(ivs) : "geschlossen"; };
    return {
      special_days: days.map(({ x, d }) => `${lbl(d)} - ${hrs(x)}`).join("\n"),
      special_days_with_notes: days.map(({ x, d }) => `${lbl(d)} - ${hrs(x)}${x.note ? " - " + x.note : ""}`).join("\n"),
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
    localStorage.setItem("signage_tab", t);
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

  /**
   * Table with sortable headers and a column chooser (like the product table).
   * cols: [{k, l, cell(r), sort?(r), fixed?, hidden? (off by default), nowrap?, tdStyle?}]
   * opts: {actions?(r), tr?(r) -> attrs, wrap?(tr, r), menu?(r), defaultOrder?(a, b), empty?, style?}
   * Column choice and sort order are remembered per table (localStorage, per browser).
   */
  smartTable(key, cols, rows, opts = {}) {
    const ls = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
    const KC = `signage_tbl_${key}_cols`, KS = `signage_tbl_${key}_sort`;
    const defaults = cols.filter((c) => !c.hidden).map((c) => c.k);
    let shownKeys = ls(KC, defaults).filter((k) => cols.some((c) => c.k === k));
    for (const c of cols) if (c.fixed && !shownKeys.includes(c.k)) shownKeys.push(c.k);
    let sortBy = ls(KS, { k: "", dir: 1 });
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
    const ls = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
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
    const whereOf = (i) => [i.show_on === "tv" ? "nur TV" : i.show_on === "print" ? "nur Druck" : "",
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
    let cols = ls("signage_item_cols", DEFAULT_COLS).filter((k) => COLS.some((c) => c.k === k));
    // 1.27.0b3: "2. Preis" is shown by default – add it once to column sets saved before
    if (ls("signage_item_cols_v", 0) < 2) {
      if (!cols.includes("price2")) cols.splice(cols.includes("price") ? cols.indexOf("price") + 1 : cols.length, 0, "price2");
      try { localStorage.setItem("signage_item_cols", JSON.stringify(cols)); localStorage.setItem("signage_item_cols_v", "2"); } catch (e) { /* ignore */ }
    }
    if (!cols.includes("name")) cols.unshift("name");
    let sortBy = ls("signage_item_sort", { k: "", dir: 1 });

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
    const open = this.itemNavOpen = this.itemNavOpen || ls("signage_item_nav_open", {});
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
      if (!this.priceSort) { try { this.priceSort = JSON.parse(localStorage.getItem("signage_price_sort")) || null; } catch (e) { /* ignore */ } }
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
          try { localStorage.setItem("signage_price_sort", JSON.stringify(this.priceSort)); } catch (e) { /* ignore */ }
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

  // ================================================================== MEDIA
  pickMedia(kind, allowVideo = false) {
    return new Promise((resolve) => {
      let dlg;
      const grid = h("div", { class: "media-grid" });
      const st = { kind: kind || "" };
      const fill = () => {
        grid.innerHTML = "";
        const list = this.data.media.filter((m) => (allowVideo || m.kind !== "video") && (!st.kind || (m.kind || "image") === st.kind)).slice().reverse();
        for (const m of list) {
          grid.appendChild(h("div", { class: "media-card", style: { cursor: "pointer" }, onclick: () => { dlg.close(); resolve(m); } },
            this.thumbImg(m), h("div", { class: "info" }, m.kind === "video" ? `${m.name} · Video ${fmtDur(m.duration)}` : m.name)));
        }
        if (!list.length) grid.appendChild(h("p", { class: "muted" }, "Noch keine Dateien dieser Art."));
      };
      const drop = this.dropZone(async (files) => {
        const res = await this.upload(allowVideo ? files : files.filter((f) => !isVideoFile(f)), st.kind === "video" ? "image" : st.kind || "image");
        if (res.length === 1) { dlg.close(); resolve(this.mediaById(res[0].id) || res[0]); return; }
        fill();
      }, true, allowVideo ? "image/*,video/*" : "image/*");
      dlg = modal(this.root, allowVideo ? "Bild oder Video auswählen" : "Bild auswählen", h("div", null,
        h("div", { class: "row", style: { marginBottom: "12px" } }, h("span", { class: "muted" }, "Art:"),
          sel(st, "kind", [["", "Alle"], ...MEDIA_KINDS, ...(allowVideo ? [["video", "Videos"]] : [])], { onChange: fill })),
        drop, h("div", { style: { height: "12px" } }), grid), [["Abbrechen", (c) => { c(); resolve(null); }]], { wide: true });
      fill();
    });
  }

  dropZone(onFiles, multiple = true, accept = "image/*") {
    const input = h("input", { type: "file", accept, multiple, style: { display: "none" }, onchange: () => { onFiles([...input.files]); input.value = ""; } });
    const z = h("div", { class: "drop", onclick: () => input.click() }, "Dateien hierher ziehen oder klicken zum Hochladen (JPG, PNG, WebP … werden automatisch optimiert)", input);
    z.addEventListener("dragover", (e) => { e.preventDefault(); z.classList.add("over"); });
    z.addEventListener("dragleave", () => z.classList.remove("over"));
    z.addEventListener("drop", (e) => { e.preventDefault(); z.classList.remove("over"); onFiles([...e.dataTransfer.files]); });
    return z;
  }

  // ================================================================== MEDIA (folders per media kind)
  tab_media() {
    const FOLDER_ICON = "M10 4H4a2 2 0 00-2 2v12a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2h-8l-2-2z";
    const FONT_ICON = "M9.6 14h4.8l-2.4-6.4M11 3h2l5.5 14h-2.25l-1.12-3H8.87l-1.12 3H5.5z";
    const VIEWS = [
      ["grid", "Raster", "M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z"],
      ["list", "Liste", "M3 5h2v2H3zm4 0h14v2H7zM3 11h2v2H3zm4 0h14v2H7zM3 17h2v2H3zm4 0h14v2H7z"],
      ["details", "Details", "M3 4h18v2H3zM3 9h4v2H3zm6 0h12v2H9zM3 14h4v2H3zm6 0h12v2H9zM3 19h4v2H3zm6 0h12v2H9z"],
    ];
    const VIDEO_ICON = "M4 4h16a2 2 0 012 2v12a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2zm6 4v8l6-4z";
    const folders = [...MEDIA_KINDS, ["video", "Videos"], ["fonts", "Schriftarten"]];
    if (!folders.some(([k]) => k === this.mediaFolder)) this.mediaFolder = "image";
    if (!VIEWS.some(([k]) => k === this.mediaView)) this.mediaView = "grid";
    const folder = this.mediaFolder;
    const kindOf = (m) => m.kind || "image";
    const f = this.mediaQuery = this.mediaQuery || { q: "", category: "", assigned: "" };

    const uploadTo = async (files, kind) => {
      const imgs = files.filter((x) => /\.(jpe?g|png|webp|gif|bmp|tiff?)$/i.test(x.name) || (x.type || "").startsWith("image/") || isVideoFile(x));
      if (!imgs.length) { this.toast("Keine Bild- oder Videodateien", true); return; }
      // Videos landen immer im Ordner „Videos“, Bilder nie
      const onlyVid = imgs.every(isVideoFile);
      await this.upload(imgs, kind === "video" ? "image" : kind);
      this.mediaFolder = onlyVid ? "video" : kind === "video" ? "image" : kind;
      this.render();
    };
    // a drop of files uploads them; a drop of a media card moves it into the folder
    const makeDrop = (el, kind, onEnter) => {
      el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("over"); if (onEnter) onEnter(); });
      el.addEventListener("dragleave", (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove("over"); });
      el.addEventListener("drop", async (e) => {
        e.preventDefault(); el.classList.remove("over");
        const mid = e.dataTransfer.getData("text/x-signage-media");
        if (mid) {
          const m = this.mediaById(mid);
          if (m && kindOf(m) !== kind && (kindOf(m) === "video") === (kind === "video")) { await this.save("media", { id: mid, kind }); this.toast(`„${m.name}“ verschoben`); this.render(); }
          return;
        }
        if (e.dataTransfer.files.length) await uploadTo([...e.dataTransfer.files], kind);
      });
    };

    // ---------------------------------------------------------- navigator
    const nav = h("div", { class: "card mnav" }, h("div", { class: "mnav-h" }, "Ordner"));
    for (const [k, label] of folders) {
      const n = k === "fonts" ? this.data.fonts.length : this.data.media.filter((m) => kindOf(m) === k).length;
      const item = h("div", { class: "mfolder" + (k === folder ? " on" : ""), onclick: () => { this.mediaFolder = k; this.render(); },
        title: k === "fonts" ? "" : "Dateien hierher ziehen = als „" + label + "“ hochladen; Bilder hierher ziehen = verschieben" },
        iconSvg(k === "fonts" ? FONT_ICON : k === "video" ? VIDEO_ICON : FOLDER_ICON), h("span", { class: "grow" }, label), h("span", { class: "cnt" }, n));
      if (k !== "fonts") makeDrop(item, k);
      nav.appendChild(item);
    }
    const totalOrig = this.data.media.reduce((t, m) => t + (m.orig_bytes || 0), 0);
    const totalOpt = this.data.media.reduce((t, m) => t + (m.bytes || 0), 0);
    nav.appendChild(h("div", { class: "muted", style: { fontSize: "12px", marginTop: "12px" } },
      `${this.data.media.length} Bilder · Original ${fmtBytes(totalOrig)} → optimiert ${fmtBytes(totalOpt)}`));

    if (folder === "fonts") return h("div", { class: "mlayout" }, nav, this.fontsCard());

    // ---------------------------------------------------------- folder content
    const label = (folders.find(([k]) => k === folder) || [0, folder])[1];
    const itemsByMedia = {};
    for (const i of this.data.items) if (i.image_id) (itemsByMedia[i.image_id] = itemsByMedia[i.image_id] || []).push(i);
    const content = h("div");
    const fileInput = h("input", { type: "file", accept: folder === "video" ? "video/*,.mp4,.m4v,.webm,.mov" : "image/*", multiple: true, style: { display: "none" },
      onchange: () => { uploadTo([...fileInput.files], folder); fileInput.value = ""; } });

    const isVid = (m) => m.kind === "video";
    const dlUrl = (m) => isVid(m) ? this.videoUrl(m) : `${ORIGINAL_URL}/${m.original}`;
    const openM = async (m) => { if (isVid(m)) this.playVideo(m); else if (await openPhotoEditor(this, m)) this.refresh(); };
    const actions = (m, used) => h("span", { class: "macts" },
      isVid(m) ? iconBtn(VIDEO_ICON, "Abspielen", () => this.playVideo(m)) : iconBtn(I.edit, "Zuschneiden / bearbeiten", () => openM(m)),
      iconBtn("M3 17.25V21h18v-2H5.5l-2.5-1.75M14 3l7 7-9 9H5v-7l9-9z", isVid(m) ? "Umbenennen" : "Umbenennen / Ordner", () => this.editMediaMeta(m)),
      h("a", { href: dlUrl(m), download: m.filename || m.original || m.optimized, target: "_blank", class: "iconbtn", title: "Original herunterladen" }, iconSvg(I.download)),
      iconBtn(I.del, "Löschen", () => this.remove("media", m.id, m.name + (used ? " (wird verwendet!)" : "")), "danger"));
    const draggableCard = (el, m) => {
      el.draggable = true;
      el.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/x-signage-media", m.id); e.dataTransfer.effectAllowed = "move"; });
      el.addEventListener("dblclick", () => openM(m));
      return withMenu(el, () => {
        const used = this.mediaUsage(m.id);
        return [
          [isVid(m) ? "Abspielen" : "Zuschneiden / bearbeiten", () => openM(m)],
          ["Umbenennen", () => this.editMediaMeta(m)],
          ["Original herunterladen", () => { const a = h("a", { href: dlUrl(m), download: m.filename || m.original || m.optimized }); this.root.appendChild(a); a.click(); a.remove(); }],
          "-",
          ...MEDIA_KINDS.filter(([k]) => k !== kindOf(m) && !isVid(m)).map(([k, lbl]) => [`Verschieben nach „${lbl}“`, async () => { await this.save("media", { id: m.id, kind: k }); this.toast(`„${m.name}“ verschoben`); this.render(); }]),
          used ? "-" : null,
          used ? [`Verwendet in: ${used.length > 60 ? used.slice(0, 57) + "…" : used}`, () => {}, "", true] : null,
          "-",
          ["Löschen", () => this.remove("media", m.id, m.name + (used ? " (wird verwendet!)" : "")), "danger"],
        ];
      });
    };

    const fill = () => {
      content.innerHTML = "";
      const q = f.q.toLowerCase();
      const list = this.data.media.filter((m) => kindOf(m) === folder)
        .filter((m) => !q || `${m.name} ${m.filename || ""}`.toLowerCase().includes(q))
        .filter((m) => {
          if (folder !== "image") return true;
          const its = itemsByMedia[m.id] || [];
          if (f.assigned === "yes" && !its.length) return false;
          if (f.assigned === "no" && its.length) return false;
          if (f.category && !its.some((i) => i.category === f.category)) return false;
          return true;
        })
        .slice().reverse();
      if (!list.length) {
        content.appendChild(h("div", { class: "drop", onclick: () => fileInput.click() },
          this.data.media.some((m) => kindOf(m) === folder) ? "Keine Treffer für den Filter." : `Noch keine Dateien in „${label}“. Dateien hierher ziehen oder klicken zum Hochladen.`));
        return;
      }
      const view = this.mediaView;
      if (view === "grid") {
        const grid = h("div", { class: "media-grid" });
        for (const m of list) {
          const used = this.mediaUsage(m.id);
          const saving = m.orig_bytes ? Math.round((1 - m.bytes / m.orig_bytes) * 100) : 0;
          grid.appendChild(draggableCard(h("div", { class: "media-card" },
            this.thumbImg(m, { title: m.filename || "", draggable: false }),
            h("div", { class: "info" },
              h("b", null, m.name), h("br"),
              h("span", { class: "muted" }, isVid(m) ? `${m.width}×${m.height} · ${fmtDur(m.duration)} · ${fmtBytes(m.bytes)}` : `${m.width}×${m.height} · ${fmtBytes(m.bytes)}`, saving > 0 ? ` (−${saving}%)` : ""), h("br"),
              used ? h("span", { class: "pill acc", title: used }, "verwendet") : h("span", { class: "pill" }, "unbenutzt"),
              h("div", { class: "row", style: { gap: "0", marginTop: "4px" } }, actions(m, used)))), m));
        }
        content.appendChild(grid);
      } else if (view === "list") {
        const box = h("div", { class: "mlist" });
        for (const m of list) {
          const used = this.mediaUsage(m.id);
          box.appendChild(draggableCard(h("div", { class: "mrow" },
            this.thumbImg(m, { class: "thumb", draggable: false }),
            h("span", { class: "grow", style: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, h("b", null, m.name)),
            used ? h("span", { class: "pill acc", title: used }, "verwendet") : null,
            actions(m, used)), m));
        }
        content.appendChild(box);
      } else {
        content.appendChild(this.smartTable("media_" + folder, [
          { k: "thumb", l: "Vorschau", hl: "", cell: (m) => this.thumbImg(m, { class: "thumb", draggable: false }) },
          { k: "name", l: "Name", fixed: true, sort: (m) => m.name || "", cell: (m) => h("b", null, m.name) },
          { k: "file", l: "Datei", sort: (m) => m.filename || null, tdStyle: { fontSize: "12px", wordBreak: "break-all", color: "var(--muted)" }, cell: (m) => m.filename || "" },
          { k: "dims", l: "Maße", nowrap: true, sort: (m) => (m.width || 0) * (m.height || 0) || null, cell: (m) => `${m.width}×${m.height}` },
          { k: "size", l: "Größe", nowrap: true, sort: (m) => m.bytes || null,
            cell: (m) => [fmtBytes(m.bytes), h("div", { class: "muted", style: { fontSize: "12px" } }, "Original " + fmtBytes(m.orig_bytes || 0))] },
          { k: "used", l: "Verwendet in", sort: (m) => this.mediaUsage(m.id) || null, tdStyle: { fontSize: "12px" }, cell: (m) => this.mediaUsage(m.id) || h("span", { class: "muted" }, "–") },
        ], list, {
          actions: (m) => actions(m, this.mediaUsage(m.id)),
          wrap: (tr, m) => draggableCard(tr, m),
        }));
      }
    };

    const viewBtns = h("span", { class: "seg" }, VIEWS.map(([k, l, path]) =>
      h("button", { class: "vbtn" + (this.mediaView === k ? " on" : ""), title: l, onclick: () => { this.mediaView = k; this.render(); } }, iconSvg(path))));
    const cats = [["", "Alle Kategorien"], ...this.data.categories.map((c) => [c.id, c.name])];
    const toolbar = h("div", { class: "row", style: { marginBottom: "12px", gap: "8px" } },
      h("h2", { style: { margin: "0 8px 0 0" } }, label),
      h("span", { style: { flex: "1", minWidth: "140px" } }, text(f, "q", { placeholder: "Suchen…", onChange: fill })),
      folder === "image" ? sel(f, "category", cats, { onChange: fill }) : null,
      folder === "image" ? sel(f, "assigned", [["", "Alle Fotos"], ["yes", "Einem Produkt zugeordnet"], ["no", "Nicht zugeordnet"]], { onChange: fill }) : null,
      viewBtns,
      this.dotsMenu(() => [
        [`Ordner „${label}“ exportieren …`, () => this.exportMedia(this.data.media.filter((m) => kindOf(m) === folder), [], `Medien-${label}`)],
        ["Alle Medien und Schriften exportieren …", () => this.exportMedia(this.data.media, this.data.fonts, "Medien-alle")],
        "-",
        ["Paket importieren …", () => this.importLayouts()],
      ], "Export / Import"),
      btn("Hochladen", () => fileInput.click(), "primary"),
      fileInput);
    const pane = h("div", { class: "card mcontent" }, toolbar,
      h("p", { class: "muted", style: { fontSize: "12px", margin: "-4px 0 10px" } },
        "Dateien hierher ziehen = als „" + label + "“ hochladen. Bilder auf einen Ordner links ziehen = verschieben."),
      content);
    makeDrop(pane, folder);
    fill();
    return h("div", { class: "mlayout" }, nav, pane);
  }

  // Video in einem Fenster abspielen (Medien → Videos)
  playVideo(m) {
    const v = h("video", { src: this.videoUrl(m), controls: true, autoplay: true, muted: true, playsinline: true, poster: this.mediaUrl(m),
      style: { width: "100%", maxHeight: "70vh", background: "#000", borderRadius: "6px", display: "block" } });
    const dlg = modal(this.root, m.name, h("div", null, v,
      h("p", { class: "muted", style: { fontSize: "12px", margin: "8px 0 0" } },
        `${m.width}×${m.height} · ${fmtDur(m.duration)} · ${fmtBytes(m.bytes)} · ${m.filename || ""}`)), [["Schließen", (c) => { v.pause(); c(); }]], { wide: true });
    return dlg;
  }

  mediaUsage(id) {
    const uses = [];
    for (const i of this.data.items) if (i.image_id === id) uses.push("Produkt " + i.name);
    for (const l of this.data.layouts) if (l.background_media_id === id || (l.layers || []).some((x) => x.media_id === id)) uses.push("Layout " + l.name);
    for (const p of this.data.presentations) if ((p.slides || []).some((s) => s.media_id === id)) uses.push("Präsentation " + p.name);
    for (const e of this.data.events) if ((e.media_ids || []).includes(id) || e.media_id === id) uses.push("Event " + e.title);
    return uses.join(", ");
  }

  editMediaMeta(m) {
    const o = { id: m.id, name: m.name, kind: m.kind || "image" };
    modal(this.root, "Medium", h("div", { class: "grid2" }, field("Name", text(o, "name")), m.kind === "video" ? null : field("Ordner", sel(o, "kind", MEDIA_KINDS))), [
      ["Abbrechen", (c) => c()], ["Speichern", async (c) => { await this.save("media", o); c(); this.render(); }, "primary"],
    ]);
  }

  async reoptimizeAll(list) {
    if (!(await confirmBox(this.root, `${list.length} Bilder mit den aktuellen Qualitätseinstellungen (${this.data.settings.image_quality}, max. ${this.data.settings.image_max_long_edge}px) neu optimieren? Zuschnitte bleiben erhalten.`))) return;
    let n = 0;
    for (const m of list) {
      const opts = { ...(m.edit || {}) };
      delete opts.quality; delete opts.max_long_edge;
      try { await this.api("POST", `/media/${m.id}/process`, opts); n++; } catch (e) { this.toast(m.name + ": " + e.message, true); }
    }
    await this.refresh();
    this.toast(`${n} Bilder optimiert`);
  }

  fontsCard() {
    const st = { family: "", weight: "400", style: "normal" };
    const weightSel = sel(st, "weight", FONT_WEIGHTS);
    const styleSel = sel(st, "style", [["normal", "Normal"], ["italic", "Kursiv"]]);
    // guess weight / style from the file name (e.g. "CormorantGaramond-SemiBoldItalic.ttf")
    const input = h("input", { type: "file", accept: ".ttf,.otf,.woff,.woff2", onchange: () => {
      const n = ((input.files[0] || {}).name || "").toLowerCase().replace(/[\s_-]/g, "");
      const guess = [["extralight", "200"], ["ultralight", "200"], ["thin", "100"], ["light", "300"], ["medium", "500"], ["semibold", "600"], ["demibold", "600"],
        ["extrabold", "800"], ["ultrabold", "800"], ["black", "900"], ["heavy", "900"], ["bold", "700"]].find(([k]) => n.includes(k));
      st.weight = guess ? guess[1] : "400"; weightSel.value = st.weight;
      st.style = /italic|oblique/.test(n) ? "italic" : "normal"; styleSel.value = st.style;
    } });
    return h("div", { class: "card" },
      h("div", { class: "row" }, h("h2", { class: "grow", style: { margin: 0 } }, "Schriftarten (selbst gehostet)"),
        btn("Alle exportieren", () => this.exportMedia([], this.data.fonts, "Schriftarten")),
        btn("Paket importieren", () => this.importLayouts())),
      h("p", { class: "muted" }, "TTF/OTF/WOFF/WOFF2 hochladen. Für fett/kursiv einfach die jeweilige Datei mit gleichem Familiennamen und passender Stärke hochladen."),
      h("div", { class: "row" },
        field("Familienname", text(st, "family", { placeholder: "z. B. Playfair Display" })),
        field("Stärke", weightSel),
        field("Stil", styleSel),
        field("Datei", input),
        btn("Hochladen", async () => {
          if (!input.files[0]) { this.toast("Datei wählen", true); return; }
          const fam = st.family || input.files[0].name.replace(/\.[^.]+$/, "").replace(/[-_ ]((extra|ultra|semi|demi)?(thin|light|regular|medium|bold|black|heavy)|italic|oblique)+$/i, "");
          await this.upload([input.files[0]], "font", { family: fam, weight: st.weight, style: st.style });
          await loadFonts(this.fontList());
          this.render();
        }, "primary")),
      this.smartTable("fonts", [
        { k: "family", l: "Familie", fixed: true, sort: (f) => f.family || "", cell: (f) => f.family },
        { k: "weight", l: "Stärke", sort: (f) => Number(f.weight) || 400, cell: (f) => weightLabel(f.weight) },
        { k: "style", l: "Stil", sort: (f) => f.style || "normal", cell: (f) => (f.style === "italic" ? "Kursiv" : "Normal") },
        { k: "preview", l: "Vorschau", cell: (f) => h("span", { style: { fontFamily: `"${f.family}"`, fontWeight: f.weight, fontStyle: f.style, fontSize: "20px" } }, "Pizza Margherita 12,90 €") },
      ], this.data.fonts, {
        style: { marginTop: "12px" },
        defaultOrder: (a, b) => String(a.family).localeCompare(String(b.family), "de") || (Number(a.weight) - Number(b.weight)) || String(a.style).localeCompare(String(b.style)),
        actions: (f) => [
          h("a", { href: `${MEDIA_URL}/fonts/${f.file}`, download: f.filename || f.file, class: "iconbtn", title: "Datei herunterladen (TTF/OTF …)" }, iconSvg(I.download)),
          iconBtn(I.pack, "Als Paket exportieren (mit Familie, Stärke, Stil – für den Import auf einem anderen System)", () => this.exportMedia([], [f], `Schrift-${f.family}-${f.weight}${f.style === "italic" ? "-kursiv" : ""}`)),
          iconBtn(I.del, "Löschen", () => this.remove("fonts", f.id, f.family), "danger")],
      }));
  }

  // ================================================================== LAYOUTS
  // tags used anywhere (layouts and theme events), for suggestions
  allTags() {
    const set = new Map();
    for (const o of [...this.data.layouts, ...this.data.events]) {
      for (const t of o.tags || []) if (!set.has(t.toLowerCase())) set.set(t.toLowerCase(), t);
    }
    return [...set.values()].sort((a, b) => a.localeCompare(b, "de"));
  }
  tagMatch(obj, tags) {
    const want = new Set((tags || []).map((t) => t.toLowerCase()));
    return (obj.tags || []).some((t) => want.has(t.toLowerCase()));
  }

  formatLabel(w, hgt, purpose) {
    if (purpose === "print") return `Druck ${String(toMm(w)).replace(".", ",")} × ${String(toMm(hgt)).replace(".", ",")} mm`;
    const names = { "3840x2160": "4K Querformat", "2160x3840": "4K Hochformat", "1920x1080": "Full HD Querformat", "1080x1920": "Full HD Hochformat" };
    return names[`${w}x${hgt}`] || `${w}×${hgt} ${w >= hgt ? "Querformat" : "Hochformat"}`;
  }

  // ------------------------------------------------------------------ own folders (layouts per purpose, presentations)
  // obj.folder = "Events/Weihnachten/Weihnachtsfeiern". Folders are also kept in the settings
  // (layout_folders[purpose], presentation_folders[""]) so that empty ones survive.
  // coll: "layouts" | "presentations"; scope: purpose of the layouts, "" for presentations
  normFolder(p) { return String(p || "").split("/").map((x) => x.trim()).filter(Boolean).join("/"); }
  folderParent(p) { const i = p.lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i); }
  folderName(p) { return p.slice(p.lastIndexOf("/") + 1); }
  folderLabel(p) { return this.normFolder(p).split("/").join(" › "); }
  folderObjs(coll, scope) {
    return coll === "layouts" ? this.data.layouts.filter((l) => (l.purpose || "item") === scope) : this.data[coll];
  }
  folderStore(coll) { return coll === "layouts" ? "layout_folders" : "presentation_folders"; }
  folders(coll, scope) {
    const set = new Set();
    const add = (p) => { const parts = this.normFolder(p).split("/").filter(Boolean); for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join("/")); };
    for (const o of this.folderObjs(coll, scope)) add(o.folder);
    for (const p of ((this.data.settings[this.folderStore(coll)] || {})[scope] || [])) add(p);
    const ci = (a, b) => a.localeCompare(b, "de", { sensitivity: "base", numeric: true });
    return [...set].sort((a, b) => {
      const x = a.split("/"), y = b.split("/");
      for (let i = 0; i < Math.min(x.length, y.length); i++) { const c = ci(x[i], y[i]); if (c) return c; }
      return x.length - y.length;
    });
  }
  subfolders(coll, scope, parent) { return this.folders(coll, scope).filter((p) => this.folderParent(p) === parent); }
  objsIn(coll, scope, path, deep = false) {
    return this.folderObjs(coll, scope).filter((o) => this.normFolder(o.folder) === path || (deep && path && this.normFolder(o.folder).startsWith(path + "/")));
  }
  async saveFolders(coll, scope, list) {
    const key = this.folderStore(coll);
    const all = { ...(this.data.settings[key] || {}) };
    all[scope] = [...new Set(list.map((p) => this.normFolder(p)).filter(Boolean))].sort();
    await this.api("PUT", "/settings", { [key]: all });
    this.data.settings[key] = all;
  }
  async patchColl(coll, items) {
    if (items.length) await this._hass.callWS({ type: "restaurant_signage/upsert", collection: coll, items });
    await this.refresh(false);
  }
  askText(title, label, value = "", hint = "") {
    return new Promise((resolve) => {
      const inp = h("input", { type: "text", value, style: { width: "100%" } });
      let done = false;
      const finish = (v, c) => { if (done) return; done = true; c(); resolve(v); };
      const dlg = modal(this.root, title, h("div", null, field(label, inp), hint ? h("p", { class: "muted", style: { fontSize: "12px" } }, hint) : null), [
        ["Abbrechen", (c) => finish(null, c)],
        ["OK", (c) => finish(inp.value, c), "primary"],
      ]);
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") finish(inp.value, dlg.close); if (e.key === "Escape") finish(null, dlg.close); });
      setTimeout(() => { inp.focus(); inp.select(); }, 30);
    });
  }
  async newFolder(coll, scope, parent) {
    const name = this.normFolder(await this.askText(parent ? `Neuer Ordner in „${this.folderLabel(parent)}“` : "Neuer Ordner", "Name",
      "", "Mit / lassen sich mehrere Ebenen auf einmal anlegen, z. B. „Weihnachten/Weihnachtsfeiern“."));
    if (!name) return null;
    const path = parent ? `${parent}/${name}` : name;
    await this.saveFolders(coll, scope, [...this.folders(coll, scope), path]);
    return path;
  }
  async renameFolder(coll, scope, path) {
    const name = this.normFolder(await this.askText("Ordner umbenennen", "Name", this.folderName(path)));
    if (!name || name === this.folderName(path)) return null;
    const parent = this.folderParent(path);
    const to = parent ? `${parent}/${name}` : name;
    const map = (p) => (p === path ? to : p.startsWith(path + "/") ? to + p.slice(path.length) : p);
    const folders = this.folders(coll, scope).map(map);
    await this.patchColl(coll, this.objsIn(coll, scope, path, true).map((o) => ({ id: o.id, folder: map(this.normFolder(o.folder)) })));
    await this.saveFolders(coll, scope, folders);
    this.toast(`Ordner heißt jetzt „${name}“`);
    return to;
  }
  async deleteFolder(coll, scope, path) {
    const n = this.objsIn(coll, scope, path, true).length;
    const parent = this.folderParent(path);
    const what = coll === "layouts" ? ["Layout", "Layouts"] : ["Präsentation", "Präsentationen"];
    if (!(await confirmBox(this.root, `Ordner „${this.folderName(path)}“ löschen?` + (n
      ? ` ${n === 1 ? `Die ${what[0]}` : `Die ${n} ${what[1]}`} darin (samt Unterordnern) ${n === 1 ? "kommt" : "kommen"} nach „${parent ? this.folderLabel(parent) : "oberste Ebene"}“ – es wird nichts anderes gelöscht.` : "")))) return false;
    const map = (p) => (p === path ? parent : p.startsWith(path + "/") ? (parent ? parent + "/" : "") + p.slice(path.length + 1) : p);
    const folders = this.folders(coll, scope).filter((p) => p !== path).map(map);
    await this.patchColl(coll, this.objsIn(coll, scope, path, true).map((o) => ({ id: o.id, folder: map(this.normFolder(o.folder)) })));
    await this.saveFolders(coll, scope, folders);
    return true;
  }
  // move an object into a folder (layouts also into another purpose); keeps the folder it leaves
  async moveToFolder(coll, obj, scope, folder) {
    const from = coll === "layouts" ? obj.purpose || "item" : "", old = this.normFolder(obj.folder);
    folder = this.normFolder(folder);
    if (from === scope && old === folder) return;
    const known = (this.data.settings[this.folderStore(coll)] || {})[from] || [];
    if (old && !known.includes(old)) await this.saveFolders(coll, from, this.folders(coll, from));
    await this.save(coll, coll === "layouts" ? { id: obj.id, purpose: scope, folder } : { id: obj.id, folder });
    if (folder && !this.folders(coll, scope).includes(folder)) await this.saveFolders(coll, scope, [...this.folders(coll, scope), folder]);
    this.toast(`„${obj.name}“ → ${folder ? this.folderLabel(folder) : "oberste Ebene"}`);
  }
  moveDialog(coll, obj, after) {
    const scope = coll === "layouts" ? obj.purpose || "item" : "";
    const st = { v: this.normFolder(obj.folder) };
    const opts = [["", "– oberste Ebene –"], ...this.folders(coll, scope).map((p) => [p, "  ".repeat(p.split("/").length - 1) + this.folderName(p)])];
    const nameInp = h("input", { type: "text", placeholder: "optional: neuer Unterordner darin" });
    modal(this.root, `„${obj.name}“ verschieben`, h("div", null,
      field("Ordner", sel(st, "v", opts)),
      field("Neuer Ordner", nameInp),
      h("p", { class: "muted", style: { fontSize: "12px" } }, "Tipp: Lässt sich auch direkt auf einen Ordner ziehen.")), [
      ["Abbrechen", (c) => c()],
      ["Verschieben", async (c) => {
        const extra = this.normFolder(nameInp.value);
        c();
        await this.moveToFolder(coll, obj, scope, [st.v, extra].filter(Boolean).join("/"));
        if (after) after();
      }, "primary"],
    ]);
  }
  // drag target: dropping a card / row moves it into this folder (layouts: and purpose)
  folderDrop(el, coll, scope, folder, after) {
    const type = coll === "layouts" ? "text/x-signage-layout" : "text/x-signage-presentation";
    el.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes(type)) { e.preventDefault(); el.classList.add("over"); } });
    el.addEventListener("dragleave", (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove("over"); });
    el.addEventListener("drop", async (e) => {
      e.preventDefault(); el.classList.remove("over");
      const obj = this.data[coll].find((o) => o.id === e.dataTransfer.getData(type));
      if (obj) { await this.moveToFolder(coll, obj, scope, folder); after(); }
    });
    return el;
  }
  // layout wrappers (also used by the layout editor)
  layoutFolders(purpose) { return this.folders("layouts", purpose); }
  layoutSubfolders(purpose, parent) { return this.subfolders("layouts", purpose, parent); }
  layoutsIn(purpose, path, deep = false) { return this.objsIn("layouts", purpose, path, deep); }
  newLayoutFolder(purpose, parent) { return this.newFolder("layouts", purpose, parent); }
  renameLayoutFolder(purpose, path) { return this.renameFolder("layouts", purpose, path); }
  deleteLayoutFolder(purpose, path) { return this.deleteFolder("layouts", purpose, path); }
  moveLayoutDialog(lay, after) { this.moveDialog("layouts", lay, after); }
  layoutDrop(el, purpose, folder, after) { return this.folderDrop(el, "layouts", purpose, folder, after); }
  // presentations: name with folder path (for selects), sorted
  presLabel(p) { return (p.folder ? this.folderLabel(p.folder) + " › " : "") + (p.name || ""); }
  presSorted() {
    return [...this.data.presentations].sort((a, b) => this.presLabel(a).localeCompare(this.presLabel(b), "de", { sensitivity: "base", numeric: true }));
  }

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
    const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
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
    const layMenu = (lay) => [
      ["Bearbeiten", () => this.openLayout(lay)],
      ["Duplizieren", () => dup(lay)],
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
    const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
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
        if (what === "transition" || what === "all") t.transition = src.transition || "";
        if (what === "enabled" || what === "all") t.enabled = src.enabled !== false;
      }
      dirty(); renderSlides(); this.toast("Für alle übernommen");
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
          field("Übergang", sel(s, "transition", TRANSITIONS, { onChange: dirty })),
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
            { k: "online", l: "Online", hl: "", sort: (d) => (dsOf(d).online ? 0 : 1), cell: (d) => h("span", { class: "dot " + (dsOf(d).online ? "on" : "off") }) },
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
        iconBtn(I.up, "Nach oben", () => { if (idx > 0) { [s.palette[idx - 1], s.palette[idx]] = [s.palette[idx], s.palette[idx - 1]]; mark(); renderPalette(); } }),
        iconBtn(I.down, "Nach unten", () => { if (idx < s.palette.length - 1) { [s.palette[idx + 1], s.palette[idx]] = [s.palette[idx], s.palette[idx + 1]]; mark(); renderPalette(); } }),
        iconBtn(I.del, "Entfernen", () => { s.palette.splice(idx, 1); mark(); renderPalette(); }, "danger"))));
      if (!s.palette.length) palBox.appendChild(h("p", { class: "muted" }, "Noch keine Farben."));
      palBox.appendChild(btn("+ Farbe", () => { s.palette.push({ color: "#d9a441", name: "" }); mark(); renderPalette(); }, "small"));
    };
    renderPalette();
    const colors = h("div", null,
      sec("Favoriten"),
      h("p", { class: "muted" }, "Firmen- und Akzentfarben. Sie stehen in jedem Farbwähler über den Stern-Button bzw. im Farbmenü des Layout-Editors zur Auswahl."),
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
      h("p", null, ["reload_players", "show_message", "set_item", "set_presentation", "set_power", "apply_schedule", "import_backup"].map((x) => h("span", { class: "pill mono" }, "restaurant_signage." + x))),
      h("p", { class: "muted" }, "Version " + (this.version || "")));

    // ---------------------------------------------------------- tabs
    const TABS = [["general", "Allgemein", general], ["pres", "Präsentationen", pres], ["colors", "Farben", colors], ["tags", "Tags", tagsEl],
      ["guest", "Gäste-Speisekarte", guestEl], ["cams", "Kameras", cams], ["notify", "Benachrichtigungen", notify], ["exim", "Export / Import / Sicherung", exim], ["trash", "Papierkorb", trash], ["ha", "Home Assistant", ha]];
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

  // ================================================================== Gäste-Speisekarte
  // Öffentliche Seite für das Handy der Gäste. Nur mit geheimem Schlüssel erreichbar; die Restaurant-Website
  // reicht sie per Proxy weiter (Anleitung: docs/gaeste-speisekarte.md), damit die HA-Adresse geheim bleibt.
  guestSettings(s, mark, sec) {
    const g = s.guest_menu = Object.assign({ enabled: false, key: "", exclude_cats: [], hide_tags: ["nicht auf Speisekarte"], images: true, logo: "" }, s.guest_menu || {});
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
        field("Logo in der Kopfzeile", sel(g, "logo", [["", "kein Logo – Restaurantname anzeigen"],
          ...this.data.media.filter((m) => m.kind !== "video" && m.kind !== "font" && m.optimized).sort((a, b) => String(a.name).localeCompare(String(b.name), "de")).map((m) => [m.id, m.name || m.id])], { onChange: mark }),
          "Ein Bild aus den Medien. Die Kopfzeile wird dann hell, damit dunkle Logos lesbar sind.")),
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
      h("p", { class: "muted" }, "Sicherung als ZIP in einen Ordner auf dem Home-Assistant-Rechner (z. B. per SMB im Ordner „share“ abholen). Ältere Sicherungen werden automatisch entfernt."),
      check(s, "backup_enabled", "Automatisch sichern", { onChange: mark }),
      h("div", { class: "grid2", style: { marginTop: "8px" } },
        field("Wie oft", sel(s, "backup_every", [["1", "Täglich"], ["7", "Wöchentlich"], ["30", "Monatlich"]], { onChange: mark })),
        field("Uhrzeit", text(s, "backup_time", { type: "time" })),
        field("Ordner", text(s, "backup_dir", { placeholder: "/share/signage-backups" }), "Erlaubt: /share/…, /media/…, www/…"),
        field("Anzahl behalten", num(s, "backup_keep", { min: 1 }))),
      h("div", { class: "multicheck", style: { flexDirection: "column", alignItems: "flex-start", gap: "8px", marginTop: "10px" } },
        check(s, "backup_media", "Bilder und Schriften einschließen", { onChange: mark }),
        check(s, "backup_originals", "Auch Originalfotos (deutlich größer)", { onChange: mark }),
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
            field("Farbe (Android)", text(o, "color", { placeholder: "#005028" })),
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

// ------------------------------------------------------------------ helpers
// Austrian allergen codes (LMIV)
const ALLERGENS = { A: "Glutenhaltiges Getreide", B: "Krebstiere", C: "Eier", D: "Fisch", E: "Erdnüsse", F: "Soja", G: "Milch / Laktose",
  H: "Schalenfrüchte", L: "Sellerie", M: "Senf", N: "Sesam", O: "Sulfite", P: "Lupinen", R: "Weichtiere" };
/** "A, C, g" / "A,C" / "ACG" -> {codes:["A","C","G"], extra:[...free text], text:"A, C, G"} */
function parseAllergens(s) {
  const codes = new Set(), extra = [];
  for (const tok of String(s || "").split(/[,;/]+/).map((t) => t.trim()).filter(Boolean)) {
    if (/^[A-Za-z]$/.test(tok) && ALLERGENS[tok.toUpperCase()]) codes.add(tok.toUpperCase());
    else if (/^[A-Za-z](\s+[A-Za-z])+$/.test(tok) && tok.split(/\s+/).every((c) => ALLERGENS[c.toUpperCase()])) tok.split(/\s+/).forEach((c) => codes.add(c.toUpperCase()));
    else if (/^[A-Za-z]{2,}$/.test(tok) && tok === tok.toUpperCase() && [...tok].every((c) => ALLERGENS[c])) [...tok].forEach((c) => codes.add(c));
    else if (/^(keine|-|–)$/i.test(tok)) continue;
    else extra.push(tok);
  }
  const ordered = Object.keys(ALLERGENS).filter((c) => codes.has(c));
  return { codes: ordered, extra, text: formatAllergens(ordered, extra.join(", ")) };
}
function formatAllergens(codes, extra) {
  const order = Object.keys(ALLERGENS);
  return [...[...codes].sort((a, b) => order.indexOf(a) - order.indexOf(b)), ...String(extra || "").split(",").map((t) => t.trim()).filter(Boolean)].join(", ");
}

function iconSvg(path) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ico");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", path); s.appendChild(p);
  return s;
}
// ---------------------------------------------------------------- price versions (shared rules: prices.js / prices.py)
function todayIso() { return isoDate(new Date()); }
function priceAt(it, iso) {
  const cur = priceEntryAt(it, iso);
  return cur ? { price: num_(cur.price), price2: num_(cur.price2), entry: cur } : { price: num_(it.price), price2: num_(it.price2), entry: null };
}
const plannedPrices = (it, iso = todayIso()) => plannedAt(it, iso);
function setPriceEntry(it, entry) {
  it.price_history = [...priceHist(it).filter((e) => e.valid_from !== entry.valid_from), entry].sort((a, b) => a.valid_from.localeCompare(b.valid_from));
}
function syncPrice(it, iso = todayIso()) { const p = priceAt(it, iso); if (p.entry) { it.price = p.price; it.price2 = p.price2; } }

/** Reason why the restaurant is closed on day d ("Ruhetag", note of the special day, "geschlossen"), or "". */
function closedReason(settings, d) {
  const iso = isoDate(d);
  const sp = (settings.special_days || []).find((x) => x.date === iso);
  if (sp) return sp.closed || !specialIntervals(sp).length ? (sp.note || "geschlossen") : "";
  const ivs = ((settings.opening_hours || {})[String((d.getDay() + 6) % 7)] || []).filter((iv) => iv.open && iv.close);
  return ivs.length ? "" : "Ruhetag";
}
function specialIntervals(x) {
  if ((x.intervals || []).length) return x.intervals.filter((iv) => iv.open && iv.close);
  return x.open && x.close ? [{ open: x.open, close: x.close }] : [];
}
function hoursPhrase(ivs) {
  const p = ivs.map((iv) => `${iv.open} bis ${iv.close}`);
  return p.length < 3 ? p.join(" und ") : p.slice(0, -1).join(", ") + " und " + p.at(-1);
}
function isoDate(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
function fmtDate(s) { if (!s) return ""; const [y, m, d] = s.split("-"); return `${d}.${m}.${y}`; }
/** Does an event switch TVs on / off (any group)? */
function evPower(e) {
  const pg = e.target_default ? [e.target_default.power, ...(e.targets || []).map((r) => r.power)].filter(Boolean)
    : e.power_groups && Object.keys(e.power_groups).length ? Object.values(e.power_groups) : (e.power_on ? ["on"] : []);
  return { on: pg.includes("on"), off: pg.includes("off") };
}
/** Total length of an event in days (open-ended events count as endless). */
function eventSpan(e) {
  if (!e.date_from || !e.date_to) return 1e6;
  return Math.round((new Date(e.date_to + "T12:00") - new Date(e.date_from + "T12:00")) / 86400000) + 1;
}
function occursOn(e, d) {
  const iso = isoDate(d);
  if (e.date_from && iso < e.date_from) return false;
  if (e.date_to && iso > e.date_to) return false;
  const wd = (d.getDay() + 6) % 7;
  if ((e.weekdays || []).length && !e.weekdays.map(Number).includes(wd)) return false;
  return true;
}
function parseCsv(txt) {
  const delim = (txt.split("\n")[0].match(/;/g) || []).length >= (txt.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) {
      if (c === '"' && txt[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur.replace(/\r$/, "")); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

customElements.define("restaurant-signage-panel", SignagePanel);

