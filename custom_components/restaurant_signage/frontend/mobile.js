// Restaurant Signage – Smartphone-Seite: Bedienung der Fernseher, Speisekarte, Kalender, Öffnungszeiten, Medien.
// Eigene, schlanke Oberfläche für kleine Bildschirme (kein Layout- oder Druckkarten-Editor).
import { h, icon, I, toast, clone } from "./ui.js";
import { formatPrice, formatNumber, plannedPrices, num_ } from "./prices.js";
import { uploadFiles, isVideoFile, fmtDur, UPLOAD_STYLE } from "./upload.js";

const API = "/api/restaurant_signage";
const MEDIA_URL = "/restaurant_signage_media";
const WD = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const WD_LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const DESKTOP = "M21 16H3V4h18m0-2H3c-1.11 0-2 .89-2 2v12a2 2 0 002 2h7v2H8v2h8v-2h-2v-2h7a2 2 0 002-2V4c0-1.11-.9-2-2-2z";
const TABS = [["now", "Jetzt", I.tv], ["menu", "Karte", I.food], ["cal", "Kalender", I.cal], ["hours", "Zeiten", I.clock], ["media", "Medien", I.image]];
const MODES = { theme: "Tags aktivieren", overlay: "Overlay aktivieren", poster: "Plakat / Folie", promo_items: "Aktion (Produkte)", promo_cat: "Aktion (Kategorie)",
  highlight: "Produkt hervorheben", override: "Präsentation ersetzen" };
const MEDIA_KINDS = [["image", "Produktfotos"], ["poster", "Plakate"], ["logo", "Logos"], ["background", "Hintergründe"], ["video", "Videos"]];
const DURATIONS = [["10", "10 Minuten"], ["30", "30 Minuten"], ["60", "1 Stunde"], ["120", "2 Stunden"], ["240", "4 Stunden"], ["", "Bis zum Entfernen"]];

const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const todayIso = () => isoDate(new Date());
const fmtDate = (s) => { if (!s) return ""; const [y, m, d] = s.split("-"); return `${d}.${m}.${y}`; };
const dayLabel = (iso) => { const [y, m, d] = iso.split("-").map(Number); const dt = new Date(y, m - 1, d); return `${["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][dt.getDay()]}, ${fmtDate(iso)}`; };
const specialIntervals = (x) => ((x.intervals || []).length ? x.intervals.filter((iv) => iv.open && iv.close) : x.open && x.close ? [{ open: x.open, close: x.close }] : []);
const numTxt = (v) => (v === null || v === undefined || v === "" ? "" : String(v).replace(".", ","));

// ------------------------------------------------------------------ kleine Bausteine
function fld(label, el, hint) {
  return h("label", { class: "fld" }, h("span", { class: "lbl" }, label), el, hint ? h("small", null, hint) : null);
}
function inp(obj, key, opts = {}) {
  return h("input", { type: opts.type || "text", value: obj[key] ?? "", placeholder: opts.placeholder || "", inputmode: opts.inputmode,
    enterkeyhint: "done", oninput: (e) => { obj[key] = e.target.value; opts.onChange && opts.onChange(e.target.value); } });
}
function area(obj, key, rows = 3, placeholder = "") {
  const el = h("textarea", { rows, placeholder, oninput: (e) => { obj[key] = e.target.value; } });
  el.value = obj[key] ?? "";
  return el;
}
function choose(obj, key, options, onChange) {
  return h("select", { onchange: (e) => { obj[key] = e.target.value; onChange && onChange(e.target.value); } },
    options.map(([v, l]) => h("option", { value: v, selected: String(obj[key] ?? "") === String(v) }, l)));
}
function sw(on, onChange, label) {
  const box = h("input", { type: "checkbox", checked: !!on, onchange: (e) => onChange(e.target.checked) });
  return h("label", { class: "sw", onclick: (e) => e.stopPropagation() }, box, h("span", { class: "knob" }), label ? h("span", { class: "swl" }, label) : null);
}
function b(label, onClick, cls = "", ico = null) {
  return h("button", { class: "b " + cls, onclick: onClick }, ico ? icon(ico) : null, label ? h("span", null, label) : null);
}
function chip(label, on, onClick) { return h("button", { class: "chip" + (on ? " on" : ""), onclick: onClick }, label); }

class SignageMobile extends HTMLElement {
  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    try { this.tab = localStorage.getItem("signage_m_tab") || "now"; } catch (e) { this.tab = "now"; }
    if (!TABS.some(([k]) => k === this.tab)) this.tab = "now";
    this.data = null;
    this.status = null;
    this.f = { q: "", type: "", cat: "", off: false };
    this.mediaKind = "image";
    this.showPast = false;
    this.scroll = {};
    this.sheets = 0;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._started) { this._started = true; this.init(); }
  }
  set narrow(v) { this._narrow = v; }
  set panel(v) { this._panel = v; }

  // ------------------------------------------------------------------ Infrastruktur
  async api(method, path, body) {
    const init = { method };
    if (body !== undefined) { init.body = JSON.stringify(body); init.headers = { "Content-Type": "application/json" }; }
    const r = await this._hass.fetchWithAuth(API + path, init);
    if (!r.ok) {
      let msg = r.status + " " + r.statusText;
      try { const j = await r.json(); msg = j.message || msg; } catch (e) { /* ignore */ }
      throw new Error(msg);
    }
    return r.json();
  }
  toast(msg, err) { toast(this.root, msg, err); }
  ctx() { return { hass: this._hass, root: this.root, toast: (m, e) => this.toast(m, e) }; }
  fmt(v) { return formatPrice(v, this.data.settings); }
  mediaById(id) { return id ? this.data.media.find((m) => m.id === id) : null; }
  mediaUrl(m) { return !m ? "" : m.kind === "video" ? (m.poster ? `${MEDIA_URL}/${m.poster}` : "") : `${MEDIA_URL}/${m.optimized || m.original}`; }
  videoUrl(m) { return m && m.kind === "video" ? `${MEDIA_URL}/${m.optimized}` : ""; }
  thumbUrl(m) { return !m ? "" : !m.optimized ? this.mediaUrl(m) : `${MEDIA_URL}/thumbs/${m.optimized.replace(/\.[^.]+$/, "")}.webp`; }
  thumb(m, cls = "th") {
    if (!m) return h("div", { class: cls + " empty" }, icon(I.image));
    const full = this.mediaUrl(m);
    return h("img", { class: cls, loading: "lazy", decoding: "async", src: this.thumbUrl(m), alt: "",
      onerror: (e) => { if (e.target.src.indexOf("/thumbs/") >= 0 && full) e.target.src = full; } });
  }
  catName(id) { return (this.data.categories.find((c) => c.id === id) || {}).name || ""; }

  async refresh() {
    const res = await this.api("GET", "/data");
    const changed = !this.data || res.data.version !== this.data.version;
    this.data = res.data;
    this.status = res.status;
    return changed;
  }
  async save(coll, obj, msg = "Gespeichert") {
    try {
      const r = await this.api("POST", `/c/${coll}`, obj);
      await this.refresh();
      this.render();
      if (msg) this.toast(msg);
      return r;
    } catch (e) { this.toast("Fehler: " + e.message, true); return null; }
  }
  async del(coll, id, label) {
    if (!(await this.ask(`„${label}“ löschen? Es bleibt 30 Tage im Papierkorb und kann am PC wiederhergestellt werden.`, "Löschen", true))) return false;
    try {
      await this.api("DELETE", `/c/${coll}/${id}`);
      await this.refresh();
      this.render();
      this.toast(`„${label}“ gelöscht`);
      return true;
    } catch (e) { this.toast(e.message, true); return false; }
  }
  async act(body) {
    try {
      const r = await this.api("POST", "/action", body);
      if (r && r.status) this.status = r.status;
      this.render();
      return r;
    } catch (e) { this.toast(e.message, true); return null; }
  }
  async upload(files, kind = "image", extra = {}) {
    const out = await uploadFiles(this.ctx(), files, kind, extra);
    if (out.length) { await this.refresh(); this.toast(out.length > 1 ? `${out.length} Dateien hochgeladen` : "Hochgeladen"); }
    return out;
  }
  filePicker(accept, multiple, onFiles) {
    const input = h("input", { type: "file", accept, multiple, style: { display: "none" },
      onchange: () => { const fs = [...input.files]; input.remove(); if (fs.length) onFiles(fs); } });
    this.root.appendChild(input);
    input.click();
  }

  // ------------------------------------------------------------------ Dialoge
  /** Vollbild-Blatt von unten: Kopf mit Abbrechen / Titel / Sichern. onSave → false = offen lassen. */
  sheet(title, body, { onSave, saveLabel = "Sichern", cancelLabel = "Abbrechen" } = {}) {
    let back;
    const close = () => { back.classList.add("out"); this.sheets--; setTimeout(() => back.remove(), 180); };
    const saveBtn = onSave ? h("button", { class: "hb pri", onclick: async () => {
      saveBtn.disabled = true;
      try { if ((await onSave()) !== false) close(); } finally { saveBtn.disabled = false; }
    } }, saveLabel) : h("span", { class: "hb ph" });
    back = h("div", { class: "sh-back" },
      h("div", { class: "sh" },
        h("div", { class: "sh-head" }, h("button", { class: "hb", onclick: close }, onSave ? cancelLabel : "Schließen"), h("div", { class: "sh-title" }, title), saveBtn),
        h("div", { class: "sh-body" }, body)));
    this.root.appendChild(back);
    this.sheets++;
    return { close, el: back };
  }
  ask(message, okLabel = "OK", danger = false) {
    return new Promise((resolve) => {
      const done = (v) => { back.remove(); resolve(v); };
      const back = h("div", { class: "ask-back", onclick: (e) => { if (e.target === back) done(false); } },
        h("div", { class: "ask" }, h("p", null, message),
          h("div", { class: "ask-foot" }, b("Abbrechen", () => done(false)), b(okLabel, () => done(true), danger ? "danger" : "pri"))));
      this.root.appendChild(back);
    });
  }

  // ------------------------------------------------------------------ Aufbau
  async init() {
    this.main = h("main");
    this.nav = h("nav", { class: "tabs" });
    this.pill = h("span", { class: "pill" });
    this.app = h("div", { class: "app" });
    this.root.append(h("style", null, CSS + UPLOAD_STYLE), this.app);
    this.app.append(
      h("header", null,
        h("button", { class: "ib", title: "Menü", onclick: () => this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })) }, icon(I.menu)),
        h("div", { class: "title" }, "Signage"), this.pill,
        h("button", { class: "ib", title: "Vollansicht (PC)", onclick: () => { location.href = "/restaurant-signage"; } }, icon(DESKTOP))),
      this.main, this.nav);
    this.fitHeight();
    this.watchHeight(true);
    this.main.addEventListener("scroll", () => { this.scroll[this.tab] = this.main.scrollTop; }, { passive: true });
    try {
      await this.refresh();
      this.render();
    } catch (e) {
      this.main.textContent = "Fehler beim Laden: " + e.message;
    }
    this._poll = setInterval(() => this.poll(), 15000);
    this._vis = () => { if (!document.hidden) this.poll(true); };
    document.addEventListener("visibilitychange", this._vis);
  }
  async poll(full = false) {
    if (document.hidden || !this.data) return;
    try {
      if (full || this.tab !== "now") {
        if (this.sheets || this.tab === "hours") return;
        if (await this.refresh()) this.render();
        return;
      }
      const st = await this.api("GET", "/status");
      this.status = st;
      if (!this.sheets) this.render();
      else this.renderPill();
    } catch (e) { /* offline – beim nächsten Mal */ }
  }
  // Höhe = sichtbarer Bereich ab Oberkante des Panels abzüglich des Rands, den HA unten selbst setzt.
  // 100dvh allein ist auf dem iPhone zu hoch (HA polstert das Panel um Notch/Home-Indikator) –
  // dann scrollt das ganze Panel samt Navigationsleiste statt nur des Inhalts.
  fitHeight() {
    if (!this.app) return;
    let pt = 0, pb = 0;
    const par = this.parentElement || (this.getRootNode() && this.getRootNode().host);
    if (par) { try { const cs = getComputedStyle(par); pt = parseFloat(cs.paddingTop) || 0; pb = parseFloat(cs.paddingBottom) || 0; } catch (e) { /* ignore */ } }
    this.app.classList.toggle("ha-pad", pt > 0 || pb > 0);
    const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    const top = this.getBoundingClientRect().top;
    const hgt = Math.round(vh - Math.max(0, top) - pb);
    if (hgt > 200) this.app.style.setProperty("--app-h", hgt + "px");
  }
  watchHeight(on) {
    if (!this._fitH) { this._fitH = () => { cancelAnimationFrame(this._fitRaf); this._fitRaf = requestAnimationFrame(() => this.fitHeight()); }; }
    const f = on ? "addEventListener" : "removeEventListener";
    window[f]("resize", this._fitH);
    window[f]("orientationchange", this._fitH);
    if (window.visualViewport) window.visualViewport[f]("resize", this._fitH);
    if (on) setTimeout(this._fitH, 300);
  }
  disconnectedCallback() {
    this.watchHeight(false);
    clearInterval(this._poll);
    if (this._vis) document.removeEventListener("visibilitychange", this._vis);
    this._started = false;
  }
  connectedCallback() {
    if (this._hass && !this._started && this.main) {
      this._started = true;
      this._poll = setInterval(() => this.poll(), 15000);
      document.addEventListener("visibilitychange", this._vis);
      this.watchHeight(true);
      this.poll(true);
    }
  }

  setTab(t) {
    this.tab = t;
    try { localStorage.setItem("signage_m_tab", t); } catch (e) { /* ignore */ }
    this.render();
    if (t !== "hours") this.refresh().then((ch) => { if (ch && this.tab === t && !this.sheets) this.render(); }).catch(() => {});
  }
  renderPill() {
    const st = this.status || {};
    this.pill.className = "pill " + (st.open ? "open" : "closed");
    this.pill.textContent = st.open ? "Geöffnet" : "Geschlossen";
  }
  render() {
    if (!this.data) return;
    this.renderPill();
    this.nav.innerHTML = "";
    for (const [k, l, ico] of TABS) {
      const dirty = k === "hours" && this.hoursDirty();
      this.nav.appendChild(h("button", { class: (this.tab === k ? "on" : "") + (dirty ? " dirty" : ""), onclick: () => this.setTab(k) }, icon(ico), h("span", null, l)));
    }
    const keep = this.scroll[this.tab] || 0;
    this.main.innerHTML = "";
    try {
      this.main.appendChild(this["tab_" + this.tab]());
    } catch (e) {
      console.error(e);
      this.main.appendChild(h("pre", null, String(e.stack || e)));
    }
    this.main.scrollTop = keep;
  }

  // ================================================================== JETZT (Fernseher bedienen)
  // presentations with folder path, sorted (folders are made on the PC)
  presOpts() {
    const label = (p) => (p.folder ? String(p.folder).split("/").filter(Boolean).join(" › ") + " › " : "") + (p.name || "");
    return this.data.presentations.map((p) => [p.id, label(p)]).sort((a, b) => a[1].localeCompare(b[1], "de", { sensitivity: "base", numeric: true }));
  }

  selectOptions() {
    return [["auto", "Automatisch (Zeitplan)"], ...this.presOpts(),
      ...(this.data.settings.cameras || []).map((c) => ["camera:" + c.entity_id, "Kamera: " + (c.name || c.entity_id)]), ["blank", "Schwarz"]];
  }
  nextChangeText(st) {
    if (!st.next_change) return "";
    const t = new Date(st.next_change), now = new Date();
    const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diff = Math.round((day0(t) - day0(now)) / 86400000);
    const hm = t.toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" });
    const when = diff === 0 ? hm : diff === 1 ? `morgen ${hm}` : `${t.toLocaleDateString("de-AT", { weekday: "short", day: "2-digit", month: "2-digit" })} ${hm}`;
    return st.open ? `Geöffnet bis ${when}` : `Öffnet ${when}`;
  }
  async choose(target, obj, value) {
    const r = await this.act({ action: "select", target, id: obj.id, value });
    if (!r) return;
    obj.select_override = value || "auto";
    this.refresh().then(() => { if (!this.sheets) this.render(); }).catch(() => {});
  }
  messageSheet(group) {
    const st = this.status || {};
    const cur = (st.messages || {})[group ? group.id : "*"];
    const m = { text: cur ? cur.text : "", minutes: "30" };
    const body = h("div", null,
      fld("Text", area(m, "text", 3, "z. B. Heute Live-Musik ab 20 Uhr!")),
      fld("Anzeigen für", choose(m, "minutes", DURATIONS)),
      h("p", { class: "muted small" }, group ? `Nur für die Gruppe „${group.name}“.` : "Für alle Fernseher (eine eigene Laufschrift einer Gruppe hat dort Vorrang)."),
      cur ? b("Laufschrift entfernen", async () => { dlg.close(); await this.act({ action: "message", text: "", groups: group ? [group.id] : undefined }); this.toast("Entfernt"); }, "danger wide") : null);
    const dlg = this.sheet("Laufschrift" + (group ? " – " + group.name : ""), body, { saveLabel: "Anzeigen", onSave: async () => {
      if (!m.text.trim()) { this.toast("Text fehlt", true); return false; }
      await this.act({ action: "message", text: m.text.trim(), duration: m.minutes ? Number(m.minutes) * 60 : null, groups: group ? [group.id] : undefined });
      this.toast("Laufschrift läuft");
      return true;
    } });
  }
  displaySheet(d) {
    const st = this.status || { displays: [] };
    const ds = st.displays.find((x) => x.id === d.id) || {};
    const pick = { v: d.select_override || "auto" };
    const body = h("div", null,
      this.remoteBox(d),
      h("div", { class: "kv" },
        h("span", null, "Status"), h("b", null, h("span", { class: "dot " + (ds.online ? "on" : "off") }), ds.online ? "online" : "offline"),
        h("span", null, "Läuft gerade"), h("b", null, ds.blank ? "Schwarz" : (ds.presentation && ds.presentation.name) || "–"),
        ds.presentation ? [h("span", null, "Quelle"), h("span", null, `${ds.presentation.source} · ${ds.slides} Folien`)] : null,
        h("span", null, "Zuletzt gesehen"), h("span", null, ds.last_seen ? new Date(ds.last_seen * 1000).toLocaleString("de-AT") : "noch nie")),
      fld("Präsentation an diesem Fernseher", choose(pick, "v", this.selectOptions(), (v) => this.choose("displays", d, v))),
      h("div", { class: "two" },
        b("Einschalten", () => this.act({ action: "display_power", display_id: d.id, on: true }).then(() => this.toast("Eingeschaltet")), "", I.power),
        b("Ausschalten", () => this.act({ action: "display_power", display_id: d.id, on: false }).then(() => this.toast("Ausgeschaltet")), "", I.power)),
      h("div", { class: "two" },
        b("Neu laden", () => this.act({ action: "reload", display_id: d.id }).then((r) => r && this.toast(r.reached ? "Player wird neu geladen" : "Lädt bei der nächsten Abfrage neu")), "", I.refresh),
        b("Identifizieren", () => this.act({ action: "identify", display_id: d.id }).then((r) => r && this.toast(r.reached ? "Name wird angezeigt" : "Fernseher nicht direkt verbunden", !r.reached)), "", I.tv)));
    this.sheet(d.name, body);
  }
  /** Live-Bild des Fernsehers: links tippen = Folie zurück, rechts = weiter, Mitte = Infos ein/aus. */
  remoteBox(d) {
    const st = { info: false, image: "", now: null, online: true };
    const img = h("img", { class: "rimg", alt: "" });
    const ph = h("div", { class: "rph" }, "Verbinde mit dem Fernseher …");
    const info = h("div", { class: "rinfo" });
    const flash = h("div", { class: "rflash" });
    const box = h("div", { class: "remote", style: { aspectRatio: `${d.width || 16} / ${d.height || 9}` } }, img, ph, info, flash);
    const draw = () => {
      const n = st.now, i = (n && n.info) || {};
      img.style.display = st.image ? "block" : "none";
      ph.style.display = st.image ? "none" : "flex";
      ph.textContent = !st.online ? "Fernseher ist offline" : !n ? "Verbinde mit dem Fernseher …"
        : i.blank ? "Fernseher zeigt Schwarz" : i.camera ? "Fernseher zeigt Kamerabilder" : "Kein Bild";
      info.style.display = st.info && n ? "block" : "none";
      info.innerHTML = "";
      if (n) {
        info.append(...[
          h("b", null, i.count ? `Folie ${i.index} / ${i.count}` : "–", i.paused ? " · pausiert" : ""),
          i.title ? h("div", null, i.title) : null,
          i.layout ? h("div", null, `Layout „${i.layout}“`) : null,
          i.presentation ? h("div", null, i.presentation) : null,
          i.why ? h("small", null, i.why) : null].filter(Boolean));
      }
    };
    const load = async () => {
      if (!box.isConnected) { clearInterval(timer); return; }
      try {
        const r = await this.api("POST", "/action", { action: "remote_now", display_id: d.id });
        st.online = r.online;
        st.now = r.now;
        const im = (r.now && r.now.image) || "";
        if (im !== st.image) { st.image = im; if (im) img.src = im; }
        draw();
      } catch (e) { /* offline – nächster Versuch */ }
    };
    const send = async (cmd) => {
      flash.className = "rflash " + cmd;
      flash.innerHTML = "";
      flash.appendChild(icon(I.chev));
      setTimeout(() => { flash.className = "rflash"; }, 450);
      try {
        await this.api("POST", "/action", { action: "remote", display_id: d.id, cmd });
        setTimeout(load, 1600);
      } catch (e) { this.toast(e.message, true); }
    };
    box.addEventListener("click", (e) => {
      const r = box.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
      if (x < 1 / 3) send("prev");
      else if (x > 2 / 3) send("next");
      else { st.info = !st.info; draw(); }
    });
    const timer = setInterval(load, 1500);
    draw();
    setTimeout(load, 50);
    return h("div", null, box, h("p", { class: "muted small rhint" }, "Links tippen: Folie zurück · rechts: weiter · Mitte: Infos"));
  }
  tab_now() {
    const st = this.status || { displays: [], groups: [] };
    const msgs = st.messages || {};
    const wrap = h("div");
    const msgLine = (msg, group) => msg ? h("button", { class: "msg", onclick: () => this.messageSheet(group) }, icon(I.megaphone), h("span", { class: "grow" }, msg.text),
      msg.until ? h("small", null, "bis " + new Date(msg.until * 1000).toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" })) : null) : null;
    wrap.append(h("div", { class: "card" },
      h("div", { class: "big" }, h("span", { class: "dot " + (st.open ? "on" : "off") }), st.open ? "Geöffnet" : "Geschlossen"),
      h("div", { class: "muted" }, [st.today ? "Heute: " + st.today : "", this.nextChangeText(st)].filter(Boolean).join(" · ")),
      msgLine(msgs["*"], null),
      h("div", { class: "two" },
        b("Alle ein", () => this.act({ action: "all_power", on: true }).then(() => this.toast("Alle eingeschaltet")), "pri", I.power),
        b("Alle aus", () => this.act({ action: "all_power", on: false }).then(() => this.toast("Alle ausgeschaltet")), "", I.power)),
      b("Laufschrift für alle", () => this.messageSheet(null), "wide", I.megaphone)));
    const dispRow = (d) => {
      const ds = st.displays.find((x) => x.id === d.id) || {};
      return h("button", { class: "drow", onclick: () => this.displaySheet(d) },
        h("span", { class: "dot " + (ds.online ? "on" : "off") }),
        h("span", { class: "grow" }, h("b", null, d.name, ds.sync_role ? h("span", { class: "syncrole" }, icon(I.sync), ds.sync_role === "leader" ? "führt" : "folgt") : null),
          h("small", null, ds.blank ? "Schwarz" : (ds.presentation && ds.presentation.name) || "–")),
        icon(I.chev));
    };
    for (const g of this.data.groups) {
      const gs = st.groups.find((x) => x.id === g.id) || {};
      const pick = { v: g.select_override || "auto" };
      const evs = (gs.events || []).filter((e) => e.mode !== "theme");
      const displays = this.data.displays.filter((d) => d.group_id === g.id);
      wrap.append(h("div", { class: "card" },
        h("div", { class: "row" }, h("h2", { class: "grow" }, g.name, g.sync ? (() => {
          const n = displays.filter((d) => (st.displays.find((x) => x.id === d.id) || {}).sync_role).length;
          return h("span", { class: "syncpill" + (n >= 2 ? "" : " wait") }, icon(I.sync), n >= 2 ? `Synchron · ${n}/${displays.length}` : "Synchron · wartet");
        })() : null),
          sw(gs.power, (on) => this.act({ action: "group_power", group_id: g.id, on }).then(() => this.toast(on ? "Eingeschaltet" : "Ausgeschaltet")))),
        h("div", { class: "muted small" }, gs.desired === null || gs.desired === undefined ? "Manuell geschaltet" : `Laut Zeitplan: ${gs.desired ? "an" : "aus"}`),
        fld("Präsentation", choose(pick, "v", this.selectOptions(), (v) => this.choose("groups", g, v))),
        evs.length ? h("div", { class: "chips" }, h("small", { class: "muted" }, "Events:"), evs.map((e) => h("span", { class: "tagp" }, e.title))) : null,
        (gs.tags || []).length ? h("div", { class: "chips" }, h("small", { class: "muted" }, "Tags:"), gs.tags.map((t) => h("span", { class: "tagp" }, t))) : null,
        msgLine(msgs[g.id], g),
        displays.length ? h("div", { class: "drows" }, displays.map(dispRow)) : h("p", { class: "muted small" }, "Keine Fernseher in dieser Gruppe."),
        h("div", { class: "two" },
          b("Laufschrift", () => this.messageSheet(g), "", I.megaphone),
          b("Neu laden", () => this.act({ action: "reload", group_id: g.id }).then((r) => r && this.toast(r.reached ? `${r.reached} Player neu geladen` : "Lädt bei der nächsten Abfrage neu")), "", I.refresh))));
    }
    const loose = this.data.displays.filter((d) => !this.data.groups.some((g) => g.id === d.group_id));
    if (loose.length) wrap.append(h("div", { class: "card" }, h("h2", null, "Ohne Gruppe"), h("div", { class: "drows" }, loose.map(dispRow))));
    if (!this.data.displays.length) wrap.append(h("div", { class: "card muted" }, "Noch keine Fernseher angelegt (am PC unter „Fernseher“)."));
    return wrap;
  }

  // ================================================================== SPEISEKARTE
  tab_menu() {
    const f = this.f;
    const cats = [...this.data.categories].sort((a, b) => (a.sort || 0) - (b.sort || 0));
    const list = h("div");
    const count = h("small", { class: "muted" });
    const catBox = h("div", { class: "chips scroll" });
    const drawCats = () => {
      catBox.innerHTML = "";
      const shown = cats.filter((c) => !f.type || (c.type || "food") === f.type);
      if (f.cat && !shown.some((c) => c.id === f.cat)) f.cat = "";
      catBox.append(chip("Alle", !f.cat, () => { f.cat = ""; drawCats(); drawList(); }),
        ...shown.map((c) => chip(c.name, f.cat === c.id, () => { f.cat = f.cat === c.id ? "" : c.id; drawCats(); drawList(); })));
    };
    const drawList = () => {
      list.innerHTML = "";
      const q = f.q.trim().toLowerCase();
      const items = this.data.items.filter((i) => (!f.type || (i.type || "food") === f.type) && (!f.cat || i.category === f.cat)
        && (!f.off || i.active === false)
        && (!q || [i.name, i.name_en, i.description, i.tags, i.badge].some((x) => String(x || "").toLowerCase().includes(q))));
      count.textContent = `${items.length} ${items.length === 1 ? "Produkt" : "Produkte"}`;
      const order = new Map(cats.map((c, i) => [c.id, i]));
      const groups = new Map();
      for (const it of items) {
        const k = order.has(it.category) ? it.category : "";
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(it);
      }
      const keys = [...groups.keys()].sort((a, b) => (order.has(a) ? order.get(a) : 1e6) - (order.has(b) ? order.get(b) : 1e6));
      for (const k of keys) {
        list.append(h("div", { class: "ghead" }, k ? this.catName(k) : "Ohne Kategorie"));
        list.append(h("div", { class: "card flush" }, groups.get(k).map((it) => this.itemRow(it))));
      }
      if (!items.length) list.append(h("p", { class: "muted center" }, "Keine Produkte gefunden."));
    };
    const search = h("input", { type: "search", placeholder: "Suchen …", value: f.q, enterkeyhint: "search",
      oninput: (e) => { f.q = e.target.value; drawList(); } });
    const seg = h("div", { class: "seg" }, [["", "Alle"], ["food", "Speisen"], ["drink", "Getränke"]].map(([k, l]) =>
      h("button", { class: f.type === k ? "on" : "", onclick: () => { f.type = k; this.render(); } }, l)));
    drawCats(); drawList();
    return h("div", null,
      this.printDocs().length ? h("div", { style: "margin-bottom:22px" }, b("Druckkarten ansehen", () => this.printDocsSheet(), "wide", I.print)) : null,
      h("div", { class: "filters" }, search, seg, catBox,
        h("div", { class: "row" }, count, h("span", { class: "grow" }), sw(f.off, (v) => { f.off = v; drawList(); }, "Nur inaktive"))),
      list,
      h("button", { class: "fab", title: "Neues Produkt", onclick: () => this.editItem(null) }, icon(I.plus)));
  }
  // Druckdokumente aus dem Druckkarten-Editor (ohne den Eintrag mit den Editor-Einstellungen)
  printDocs() {
    // nach Ordner (oberste Ebene zuerst), dann Name – Ordner wie im Druckkarten-Editor
    const cmp = (a, b) => String(a || "").localeCompare(String(b || ""), "de", { sensitivity: "base", numeric: true });
    return (this.data.print_docs || []).filter((d) => d.id !== "pd__settings" && d.kind !== "settings")
      .sort((a, b) => (!!a.folder - !!b.folder) || cmp(a.folder, b.folder) || cmp(a.name, b.name));
  }
  // Öffnet ein Dokument in der Leseansicht des Druckkarten-Editors (nur ansehen, Sprache, Hell/Dunkel)
  openPrintDoc(id) {
    history.pushState(null, "", `/restaurant-signage-print?view=${encodeURIComponent(id)}`);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }
  printDocsSheet() {
    let dlg = null;
    const groups = new Map();
    for (const d of this.printDocs()) {
      const f = String(d.folder || "").split("/").map((x) => x.trim()).filter(Boolean).join(" › ");
      if (!groups.has(f)) groups.set(f, []);
      groups.get(f).push(d);
    }
    const body = h("div", null, [...groups].map(([f, docs]) => h("div", { style: { marginBottom: "14px" } },
      f ? h("div", { class: "lbl", style: { display: "flex", alignItems: "center", gap: "6px", margin: "0 2px 6px" } }, icon(I.folder), f) : null,
      h("div", { class: "card flush" }, docs.map((d) =>
        h("div", { class: "irow", onclick: () => { dlg.close(); this.openPrintDoc(d.id); } },
          h("div", { class: "th empty" }, icon(I.print)),
          h("div", { class: "grow" }, h("div", { class: "iname" }, d.name || "(ohne Name)"),
            h("div", { class: "isub" }, `${d.w} × ${d.h} mm${d.cols > 1 ? ` · ${d.cols} Spalten` : ""}`)),
          icon(I.chev)))))));
    dlg = this.sheet("Druckkarten", h("div", null, h("p", { class: "muted small" }, "Nur ansehen – bearbeitet wird am PC im Druckkarten-Editor."), body));
  }
  itemRow(it) {
    const s = this.data.settings;
    const prices = [[it.price, it.price_label], [it.price2, it.price2_label]].filter(([p]) => p !== null && p !== undefined && p !== "")
      .map(([p, l]) => (it.price_from ? "ab " : "") + formatPrice(p, s) + (l ? " / " + l : "")).join(" · ");
    const planned = plannedPrices(it, todayIso());
    return h("div", { class: "irow" + (it.active === false ? " off" : ""), onclick: () => this.editItem(it) },
      this.thumb(this.mediaById(it.image_id)),
      h("div", { class: "grow" },
        h("div", { class: "iname" }, it.name || "(ohne Name)", it.badge ? h("span", { class: "badge" }, it.badge) : null),
        h("div", { class: "isub" }, prices || h("span", { class: "muted" }, "kein Preis"),
          planned.length ? h("span", { class: "plan" }, " · ab " + fmtDate(planned[0].valid_from) + ": " + formatPrice(planned[0].price, s)) : null)),
      sw(it.active !== false, async (on) => {
        it.active = on;
        await this.save("items", { id: it.id, active: on }, on ? `„${it.name}“ aktiv` : `„${it.name}“ ausgeblendet`);
      }));
  }
  editItem(item) {
    const isNew = !item;
    const src = item || { type: this.f.type || "food", category: this.f.cat || "", active: true };
    const KEYS = ["name", "description", "price", "price_label", "price2", "price2_label", "price_from", "type", "category", "tags", "badge",
      "allergens", "active", "image_id", "name_en", "description_en"];
    const o = {};
    for (const k of KEYS) o[k] = src[k] ?? "";
    o.price = formatNumber(src.price, { ...this.data.settings, decimal_separator: "," }); o.price2 = formatNumber(src.price2, { ...this.data.settings, decimal_separator: "," });
    o.active = src.active !== false; o.price_from = !!src.price_from;
    if (!o.type) o.type = "food";

    const photo = h("div", { class: "photo" });
    const drawPhoto = () => {
      photo.innerHTML = "";
      const m = this.mediaById(o.image_id);
      photo.append(m ? h("img", { class: "pimg", src: this.thumbUrl(m), onerror: (e) => { e.target.src = this.mediaUrl(m); } }) : h("div", { class: "pimg empty" }, icon(I.camera), h("span", null, "Kein Foto")),
        h("div", { class: "pbtns" },
          b("Foto hochladen", () => this.filePicker("image/*", false, async ([file]) => {
            const [res] = await this.upload([file], "image", o.name ? { name: o.name } : {});
            if (res) { o.image_id = res.id; drawPhoto(); }
          }), "pri", I.camera),
          b("Aus Medien", async () => { const m2 = await this.pickMedia("image"); if (m2) { o.image_id = m2.id; drawPhoto(); } }, "", I.image),
          m ? b("Entfernen", () => { o.image_id = ""; drawPhoto(); }, "danger") : null));
    };
    drawPhoto();
    const cats = [...this.data.categories].sort((a, b) => (a.sort || 0) - (b.sort || 0));
    const planned = item ? plannedPrices(item, todayIso()) : [];
    const body = h("div", null,
      photo,
      fld("Name", inp(o, "name", { placeholder: "z. B. Pizza Margherita" })),
      fld("Beschreibung", area(o, "description", 2)),
      h("div", { class: "two" }, fld("Preis", inp(o, "price", { inputmode: "decimal", placeholder: "0,00" })), fld("Einheit", inp(o, "price_label", { placeholder: "z. B. 0,5 l" }))),
      h("div", { class: "two" }, fld("Preis 2", inp(o, "price2", { inputmode: "decimal" })), fld("Einheit 2", inp(o, "price2_label", { placeholder: "z. B. 1/4 l" }))),
      planned.length ? h("p", { class: "note" }, "Geplante Preisänderung: ", planned.map((p) => `ab ${fmtDate(p.valid_from)} ${this.fmt(p.price)}${num_(p.price2) !== null ? " / " + this.fmt(p.price2) : ""}`).join(", "),
        ". Eine Änderung hier gilt ab heute bis dahin.") : null,
      h("div", { class: "line" }, sw(o.price_from, (v) => { o.price_from = v; }, "Preis „ab“ (verschiedene Sorten)")),
      h("div", { class: "two" },
        fld("Typ", choose(o, "type", [["food", "Speisen"], ["drink", "Getränke"]])),
        fld("Kategorie", choose(o, "category", [["", "– keine –"], ...cats.map((c) => [c.id, c.name])]))),
      fld("Tags", inp(o, "tags", { placeholder: "vegan, scharf" }), "Mit Komma trennen"),
      h("div", { class: "two" }, fld("Badge", inp(o, "badge", { placeholder: "NEU" })), fld("Allergene", inp(o, "allergens", { placeholder: "A, C, G" }))),
      h("div", { class: "line" }, sw(o.active, (v) => { o.active = v; }, "Aktiv (wird angezeigt)")),
      h("details", { class: "more" }, h("summary", null, "Englisch"),
        fld("Name (EN)", inp(o, "name_en")), fld("Beschreibung (EN)", area(o, "description_en", 2))),
      item ? b("Produkt löschen", async () => { if (await this.del("items", item.id, item.name || "Produkt")) dlg.close(); }, "danger wide", I.del) : null,
      item ? h("p", { class: "muted small center" }, "Preisverlauf, Langtexte und weitere Angaben am PC.") : null);
    const dlg = this.sheet(isNew ? "Neues Produkt" : "Produkt", body, { onSave: async () => {
      if (!String(o.name).trim()) { this.toast("Name fehlt", true); return false; }
      for (const k of ["price", "price2"]) {
        if (String(o[k]).trim() !== "" && isNaN(num_(o[k]))) { this.toast("Preis ist keine Zahl", true); return false; }
      }
      const val = { ...o, price: num_(String(o.price).trim()), price2: num_(String(o.price2).trim()), name: String(o.name).trim() };
      let payload;
      if (isNew) {
        payload = Object.fromEntries(Object.entries(val).filter(([, v]) => v !== "" && v !== null));
        payload.active = val.active;
      } else {
        payload = { id: item.id };
        for (const k of KEYS) {
          const before = k === "price" || k === "price2" ? num_(item[k]) : k === "active" ? item.active !== false : k === "price_from" ? !!item.price_from : item[k] ?? "";
          if (JSON.stringify(before) !== JSON.stringify(val[k])) payload[k] = val[k];
        }
        if (Object.keys(payload).length === 1) return true;
      }
      return !!(await this.save("items", payload));
    } });
  }

  /** Medium auswählen (mit Hochladen); kind = Startordner. */
  pickMedia(kind = "image", allowVideo = false) {
    return new Promise((resolve) => {
      const st = { kind };
      let done = false;
      const finish = (m) => { if (done) return; done = true; dlg.close(); resolve(m); };
      const grid = h("div", { class: "mgrid" });
      const chips = h("div", { class: "chips scroll" });
      const fill = () => {
        chips.innerHTML = "";
        chips.append(...MEDIA_KINDS.filter(([k]) => allowVideo || k !== "video").map(([k, l]) => chip(l, st.kind === k, () => { st.kind = k; fill(); })));
        grid.innerHTML = "";
        const list = this.data.media.filter((m) => (m.kind || "image") === st.kind).slice().reverse();
        for (const m of list) grid.append(h("button", { class: "mcell", onclick: () => finish(m) }, this.thumb(m, "mimg"),
          m.kind === "video" ? h("span", { class: "vbadge" }, fmtDur(m.duration)) : null, h("span", { class: "mname" }, m.name)));
        if (!list.length) grid.append(h("p", { class: "muted center" }, "Noch nichts in diesem Ordner."));
      };
      const up = b(allowVideo ? "Foto / Video hochladen" : "Foto hochladen", () => this.filePicker(allowVideo ? "image/*,video/*" : "image/*", false, async (files) => {
        const res = await this.upload(files, st.kind === "video" ? "image" : st.kind);
        if (res[0]) finish(this.mediaById(res[0].id) || res[0]);
      }), "pri wide", I.camera);
      const dlg = this.sheet("Auswählen", h("div", null, up, chips, grid));
      const close0 = dlg.close;
      dlg.close = () => { close0(); if (!done) { done = true; resolve(null); } };
      dlg.el.querySelector(".sh-head .hb").onclick = () => dlg.close();
      fill();
    });
  }

  // ================================================================== KALENDER
  tab_cal() {
    const today = todayIso();
    const active = new Set((this.status && this.status.active_events) || []);
    const past = this.data.events.filter((e) => e.date_to && e.date_to < today);
    const rows = this.data.events.filter((e) => this.showPast || !(e.date_to && e.date_to < today))
      .sort((a, b) => (active.has(b.id) ? 1 : 0) - (active.has(a.id) ? 1 : 0) || String(a.date_from || "").localeCompare(String(b.date_from || "")));
    const card = (e) => {
      const range = e.date_from && e.date_to && e.date_from === e.date_to ? dayLabel(e.date_from)
        : `${e.date_from ? fmtDate(e.date_from) : "offen"} – ${e.date_to ? fmtDate(e.date_to) : "offen"}`;
      const time = e.time_from || e.time_to ? `${e.time_from || "00:00"}–${e.time_to || "24:00"}` : "ganztägig";
      return h("div", { class: "erow " + (e.mode || "") + (e.enabled === false ? " off" : ""), onclick: () => this.editEvent(e) },
        h("div", { class: "grow" },
          h("div", { class: "iname" }, active.has(e.id) ? h("span", { class: "dot on", title: "Gerade aktiv" }) : null, e.title || "(ohne Titel)"),
          h("div", { class: "isub" }, `${range} · ${time}`),
          h("div", { class: "isub muted" }, MODES[e.mode] || e.mode || "", (e.weekdays || []).length ? " · " + e.weekdays.map((w) => WD[w]).join(", ") : "")),
        sw(e.enabled !== false, (on) => this.save("events", { id: e.id, enabled: on }, on ? "Aktiviert" : "Deaktiviert")));
    };
    // die nächsten 14 Tage: geschlossene Tage auf einen Blick
    const strip = h("div", { class: "strip" });
    for (let i = 0; i < 14; i++) {
      const d = new Date(); d.setDate(d.getDate() + i);
      const iso = isoDate(d);
      const evs = this.data.events.filter((e) => e.enabled !== false && (!e.date_from || iso >= e.date_from) && (!e.date_to || iso <= e.date_to)
        && (!(e.weekdays || []).length || e.weekdays.map(Number).includes((d.getDay() + 6) % 7)));
      const closed = this.closedReason(d);
      strip.append(h("div", { class: "sday" + (closed ? " closed" : "") + (i === 0 ? " today" : ""), title: closed || evs.map((e) => e.title).join(", ") },
        h("small", null, WD[(d.getDay() + 6) % 7]), h("b", null, d.getDate()),
        h("span", { class: "sdots" }, evs.slice(0, 3).map((e) => h("i", { class: e.mode || "" })))));
    }
    return h("div", null,
      h("div", { class: "card" }, h("div", { class: "muted small" }, "Nächste 14 Tage (rot = geschlossen)"), strip),
      rows.length ? h("div", { class: "card flush" }, rows.map(card)) : h("p", { class: "muted center" }, "Keine anstehenden Events."),
      past.length ? h("div", { class: "line center" }, sw(this.showPast, (v) => { this.showPast = v; this.render(); }, `Vergangene anzeigen (${past.length})`)) : null,
      h("button", { class: "fab", title: "Neues Event", onclick: () => this.editEvent(null) }, icon(I.plus)));
  }
  closedReason(d) {
    const s = this.data.settings, iso = isoDate(d);
    const sp = (s.special_days || []).find((x) => x.date === iso);
    if (sp) return sp.closed || !specialIntervals(sp).length ? (sp.note || "geschlossen") : "";
    const ivs = ((s.opening_hours || {})[String((d.getDay() + 6) % 7)] || []).filter((iv) => iv.open && iv.close);
    return ivs.length ? "" : "Ruhetag";
  }
  editEvent(ev) {
    const isNew = !ev;
    const e = isNew ? { title: "", enabled: true, mode: "poster", date_from: todayIso(), date_to: "", time_from: "", time_to: "", weekdays: [], every_n: 4 } : clone(ev);
    e.weekdays = (e.weekdays || []).map(Number);
    e.entries = e.entries || (e.media_ids || (e.media_id ? [e.media_id] : [])).map((id) => ({ kind: "media", id }));
    const simple = isNew || ["poster", "override"].includes(e.mode);
    const o = { every_n: numTxt(e.every_n ?? ""), duration: numTxt(e.duration ?? ""), priority: numTxt(e.priority ?? "") };

    const wdBox = h("div", { class: "wds" });
    const drawWd = () => {
      wdBox.innerHTML = "";
      WD.forEach((d, i) => wdBox.append(h("button", { class: "wd" + (e.weekdays.includes(i) ? " on" : ""), onclick: () => {
        e.weekdays = e.weekdays.includes(i) ? e.weekdays.filter((x) => x !== i) : [...e.weekdays, i].sort();
        drawWd();
      } }, d)));
      wdBox.append(h("small", { class: "muted" }, e.weekdays.length ? "" : "täglich"));
    };
    drawWd();
    const modeBox = h("div");
    const drawMode = () => {
      modeBox.innerHTML = "";
      if (e.mode === "poster") {
        const listBox = h("div", { class: "entries" });
        const drawEntries = () => {
          listBox.innerHTML = "";
          e.entries.forEach((en, idx) => {
            const m = en.kind === "media" ? this.mediaById(en.id) : null;
            const lay = en.kind === "layout" ? this.data.layouts.find((l) => l.id === en.id) : null;
            const move = (d) => { const j = idx + d; if (j < 0 || j >= e.entries.length) return; [e.entries[idx], e.entries[j]] = [e.entries[j], e.entries[idx]]; drawEntries(); };
            listBox.append(h("div", { class: "ent" },
              en.kind === "layout" ? h("div", { class: "th empty" }, icon(I.tv)) : this.thumb(m),
              h("div", { class: "grow" }, h("div", { class: "iname" }, lay ? "Layout: " + lay.name : m ? m.name : "(gelöscht)"),
                m && m.kind === "video" ? h("div", { class: "isub" }, "Video " + fmtDur(m.duration)) : null),
              h("button", { class: "ib", title: "Nach oben", onclick: () => move(-1) }, icon(I.up)),
              h("button", { class: "ib", title: "Nach unten", onclick: () => move(1) }, icon(I.down)),
              h("button", { class: "ib danger", title: "Entfernen", onclick: () => { e.entries.splice(idx, 1); drawEntries(); } }, icon(I.close))));
          });
          if (!e.entries.length) listBox.append(h("p", { class: "muted small" }, "Noch keine Folie."));
        };
        drawEntries();
        modeBox.append(h("div", { class: "lbl" }, "Folien (werden abwechselnd eingeblendet)"), listBox,
          b("Bild / Plakat / Video hinzufügen", async () => { const m = await this.pickMedia("poster", true); if (m) { e.entries.push({ kind: "media", id: m.id }); drawEntries(); } }, "wide", I.plus),
          h("div", { class: "two" },
            fld("Alle n Folien", inp(o, "every_n", { inputmode: "numeric" }), "0 = einmal pro Durchlauf"),
            fld("Dauer (Sek.)", inp(o, "duration", { inputmode: "decimal", placeholder: "Standard" }))));
      } else if (e.mode === "override") {
        modeBox.append(fld("Präsentation", choose(e, "presentation_id", [["", "Bitte wählen …"], ...this.presOpts()])),
          fld("Priorität (höher gewinnt)", inp(o, "priority", { inputmode: "numeric" })));
      } else {
        modeBox.append(h("p", { class: "note" }, `Art: ${MODES[e.mode] || e.mode}. Produkte, Preise und Tags dieses Events bitte am PC bearbeiten – Titel, Zeitraum und Aktiv lassen sich hier ändern.`));
      }
    };
    drawMode();
    const where = !isNew && ((e.targets || []).length || (e.groups || []).length)
      ? h("p", { class: "muted small" }, "Gilt nicht für alle Fernseher gleich – Ausnahmen am PC einstellbar.") : null;
    const body = h("div", null,
      fld("Titel", inp(e, "title", { placeholder: "z. B. Weihnachtsfeier Firma X" })),
      h("div", { class: "line" }, sw(e.enabled !== false, (v) => { e.enabled = v; }, "Aktiv")),
      h("div", { class: "two" }, fld("Von", inp(e, "date_from", { type: "date" })), fld("Bis", inp(e, "date_to", { type: "date" }))),
      h("div", { class: "two" }, fld("Zeit von", inp(e, "time_from", { type: "time" })), fld("Zeit bis", inp(e, "time_to", { type: "time" }))),
      h("small", { class: "muted" }, "Leer = unbegrenzt bzw. ganztägig."),
      h("div", { class: "lbl", style: { marginTop: "12px" } }, "Wochentage"), wdBox,
      simple ? fld("Art", choose(e, "mode", [["poster", "Plakat / Folie einblenden"], ["override", "Präsentation ersetzen"]], drawMode)) : null,
      modeBox, where,
      ev ? b("Event löschen", async () => { if (await this.del("events", ev.id, ev.title || "Event")) dlg.close(); }, "danger wide", I.del) : null);
    const dlg = this.sheet(isNew ? "Neues Event" : "Event", body, { onSave: async () => {
      if (!String(e.title || "").trim()) { this.toast("Titel fehlt", true); return false; }
      if (e.date_from && e.date_to && e.date_to < e.date_from) { this.toast("„Bis“ liegt vor „Von“", true); return false; }
      const n = (v) => (String(v).trim() === "" ? null : num_(v));
      const p = { title: e.title.trim(), enabled: e.enabled !== false, date_from: e.date_from || "", date_to: e.date_to || "",
        time_from: e.time_from || "", time_to: e.time_to || "", weekdays: e.weekdays };
      if (e.mode === "poster") {
        Object.assign(p, { mode: "poster", entries: e.entries, media_ids: e.entries.filter((x) => x.kind === "media").map((x) => x.id), every_n: n(o.every_n) ?? 0, duration: n(o.duration) });
      } else if (e.mode === "override") {
        if (!e.presentation_id) { this.toast("Präsentation wählen", true); return false; }
        Object.assign(p, { mode: "override", presentation_id: e.presentation_id, priority: n(o.priority) });
      }
      if (isNew) Object.assign(p, { target_default: { content: "event", power: "" }, targets: [], groups: [], power_groups: {}, power_on: false, item_ids: [] });
      else p.id = ev.id;
      return !!(await this.save("events", p));
    } });
  }

  // ================================================================== ÖFFNUNGSZEITEN
  hoursBase() {
    const s = this.data.settings;
    const oh = clone(s.opening_hours || {});
    for (let d = 0; d < 7; d++) oh[d] = oh[d] || [];
    const sds = clone(s.special_days || []);
    for (const sd of sds) if (!sd.intervals) sd.intervals = specialIntervals(sd);
    return { opening_hours: oh, special_days: sds };
  }
  hoursDirty() { return !!this.hd && JSON.stringify(this.hd) !== JSON.stringify(this.hoursBase()); }
  tab_hours() {
    if (!this.hd) this.hd = this.hoursBase();
    const s = this.hd;
    const bar = h("div", { class: "savebar" });
    const upd = () => {
      const d = this.hoursDirty();
      bar.classList.toggle("show", d);
      const tab = this.nav.querySelector("button:nth-child(4)");
      if (tab) tab.classList.toggle("dirty", d);
    };
    const ivRow = (list, idx, redraw, canDel = true) => {
      const iv = list[idx];
      return h("div", { class: "iv" }, inp(iv, "open", { type: "time" }), h("span", { class: "muted" }, "–"), inp(iv, "close", { type: "time" }),
        canDel ? h("button", { class: "ib danger", title: "Zeitraum entfernen", onclick: () => { list.splice(idx, 1); redraw(); } }, icon(I.close)) : h("span", { class: "ibph" }));
    };
    const week = h("div");
    const drawWeek = () => {
      week.innerHTML = "";
      for (let d = 0; d < 7; d++) {
        const list = s.opening_hours[d];
        week.append(h("div", { class: "day" },
          h("div", { class: "row" }, h("b", { class: "grow" }, WD_LONG[d]), list.length ? null : h("span", { class: "muted" }, "Ruhetag"),
            h("button", { class: "ib", title: "Zeitraum hinzufügen", onclick: () => { list.push(list.length ? { open: "17:00", close: "22:00" } : { open: "11:00", close: "22:00" }); drawWeek(); upd(); } }, icon(I.plus))),
          list.map((_, i) => ivRow(list, i, () => { drawWeek(); upd(); }))));
      }
    };
    drawWeek();
    const spec = h("div");
    const today = todayIso();
    const drawSpec = () => {
      spec.innerHTML = "";
      const idxs = s.special_days.map((x, i) => i).filter((i) => !s.special_days[i].date || s.special_days[i].date >= today)
        .sort((a, b) => String(s.special_days[a].date).localeCompare(String(s.special_days[b].date)));
      for (const i of idxs) {
        const sd = s.special_days[i];
        if (!sd.intervals) sd.intervals = specialIntervals(sd);
        const redraw = () => { drawSpec(); upd(); };
        spec.append(h("div", { class: "day" },
          h("div", { class: "row" }, h("span", { class: "grow" }, inp(sd, "date", { type: "date" })),
            h("button", { class: "ib danger", title: "Sondertag entfernen", onclick: () => { s.special_days.splice(i, 1); redraw(); } }, icon(I.del))),
          h("div", { class: "line" }, sw(sd.closed, (v) => { sd.closed = v; if (!v && !sd.intervals.length) sd.intervals.push({ open: "11:00", close: "22:00" }); redraw(); }, "Geschlossen")),
          sd.closed ? null : [sd.intervals.map((_, j) => ivRow(sd.intervals, j, redraw, sd.intervals.length > 1)),
            b("Zeitraum", () => { sd.intervals.push({ open: "17:00", close: "22:00" }); redraw(); }, "small", I.plus)],
          inp(sd, "note", { placeholder: "Grund, z. B. Heiligabend" })));
      }
      if (!idxs.length) spec.append(h("p", { class: "muted small" }, "Keine anstehenden Sondertage."));
    };
    drawSpec();
    const doSave = async () => {
      for (const sd of s.special_days) {
        const ivs = sd.closed ? [] : specialIntervals(sd);
        sd.open = ivs[0] ? ivs[0].open : ""; sd.close = ivs.length ? ivs.at(-1).close : "";
      }
      try {
        await this.api("PUT", "/settings", { opening_hours: s.opening_hours, special_days: s.special_days });
        this.hd = null;
        await this.refresh();
        this.render();
        this.toast("Öffnungszeiten gespeichert");
      } catch (err) { this.toast("Fehler: " + err.message, true); }
    };
    bar.append(h("span", { class: "grow" }, "Nicht gespeichert"),
      b("Verwerfen", () => { this.hd = null; this.render(); }), b("Speichern", doSave, "pri", I.check));
    const root = h("div", null,
      h("div", { class: "ghead" }, "Wochenzeiten"),
      h("div", { class: "card" }, week, h("p", { class: "muted small" }, "Schließzeiten nach Mitternacht (z. B. 02:00) sind möglich.")),
      h("div", { class: "row ghead" }, h("span", { class: "grow" }, "Sondertage"),
        b("Sondertag", () => { s.special_days.push({ date: today, closed: true, intervals: [], note: "" }); drawSpec(); upd(); }, "small", I.plus)),
      h("div", { class: "card" }, spec,
        h("p", { class: "muted small" }, "Feiertage, Betriebsurlaub oder geänderte Zeiten – werden auf den Fernsehern rechtzeitig angekündigt.")),
      bar);
    for (const ev of ["input", "change"]) root.addEventListener(ev, () => setTimeout(upd));
    setTimeout(upd);
    return root;
  }

  // ================================================================== MEDIEN
  tab_media() {
    const kind = this.mediaKind;
    const list = this.data.media.filter((m) => (m.kind || "image") === kind).slice().reverse();
    const grid = h("div", { class: "mgrid" }, list.map((m) => h("button", { class: "mcell", onclick: () => this.mediaSheet(m) },
      this.thumb(m, "mimg"), m.kind === "video" ? h("span", { class: "vbadge" }, fmtDur(m.duration)) : null, h("span", { class: "mname" }, m.name))));
    const upload = () => this.filePicker(kind === "video" ? "video/*" : "image/*,video/*", true, async (files) => {
      const res = await this.upload(files, kind === "video" ? "image" : kind);
      if (res.length && files.every(isVideoFile)) this.mediaKind = "video";
      this.render();
    });
    return h("div", null,
      h("div", { class: "chips scroll" }, MEDIA_KINDS.map(([k, l]) => chip(l, kind === k, () => { this.mediaKind = k; this.scroll.media = 0; this.render(); }))),
      list.length ? grid : h("p", { class: "muted center" }, "Noch nichts in diesem Ordner."),
      h("button", { class: "fab", title: "Hochladen", onclick: upload }, icon(I.plus)));
  }
  mediaUsage(id) {
    const uses = [];
    for (const i of this.data.items) if (i.image_id === id) uses.push("Produkt " + i.name);
    for (const l of this.data.layouts) if (l.background_media_id === id || (l.layers || []).some((x) => x.media_id === id)) uses.push("Layout " + l.name);
    for (const p of this.data.presentations) if ((p.slides || []).some((s) => s.media_id === id)) uses.push("Präsentation " + p.name);
    for (const e of this.data.events) if ((e.media_ids || []).includes(id) || e.media_id === id) uses.push("Event " + e.title);
    return uses;
  }
  mediaSheet(m) {
    const o = { name: m.name || "", kind: m.kind || "image" };
    const vid = m.kind === "video";
    const prev = vid
      ? h("video", { class: "mprev", src: this.videoUrl(m), poster: this.mediaUrl(m), controls: true, muted: true, playsinline: true, preload: "metadata" })
      : h("img", { class: "mprev", src: this.mediaUrl(m) });
    const uses = this.mediaUsage(m.id);
    const body = h("div", null, prev,
      h("p", { class: "muted small" }, [`${m.width || "?"}×${m.height || "?"}`, vid ? fmtDur(m.duration) : "", m.bytes ? `${(m.bytes / 1048576).toFixed(1).replace(".", ",")} MB` : ""].filter(Boolean).join(" · ")),
      fld("Name", inp(o, "name")),
      vid ? null : fld("Ordner", choose(o, "kind", MEDIA_KINDS.filter(([k]) => k !== "video"))),
      uses.length ? h("p", { class: "note" }, "Verwendet in: " + uses.join(", ")) : null,
      b("Löschen", async () => {
        if (uses.length && !(await this.ask(`Wird noch verwendet (${uses.join(", ")}). Trotzdem löschen?`, "Weiter", true))) return;
        if (await this.del("media", m.id, m.name)) dlg.close();
      }, "danger wide", I.del));
    const dlg = this.sheet(vid ? "Video" : "Bild", body, { onSave: async () => {
      if (prev.pause) prev.pause();
      if (o.name === m.name && o.kind === (m.kind || "image")) return true;
      return !!(await this.save("media", { id: m.id, name: o.name, kind: vid ? "video" : o.kind }));
    } });
  }
}

const CSS = `
:host{display:block;height:100%;--bg:var(--primary-background-color,#f2f2f2);--card:var(--card-background-color,#fff);--fg:var(--primary-text-color,#222);
--muted:color-mix(in srgb,var(--fg) 62%,var(--card));--line:var(--divider-color,#e0e0e0);--acc:var(--primary-color,#005028);--err:var(--error-color,#db4437);--ok:#2ecc71;
font-family:var(--paper-font-body1_-_font-family,Roboto,system-ui,-apple-system,sans-serif);color:var(--fg);background:var(--bg);-webkit-tap-highlight-color:transparent}
*{box-sizing:border-box}
.app{display:flex;flex-direction:column;height:100%;height:var(--app-h,100dvh);overflow:hidden;position:relative}
/* HA polstert das Panel selbst (Notch/Home-Indikator) – dann keine eigenen Sicherheitsränder mehr */
.app.ha-pad header{padding-top:6px}
.app.ha-pad nav.tabs{padding-bottom:0}
header{display:flex;align-items:center;gap:6px;padding:calc(env(safe-area-inset-top,0px) + 6px) 8px 6px;background:var(--app-header-background-color,var(--acc));color:var(--app-header-text-color,#fff);flex-shrink:0}
header .title{font-size:19px;font-weight:500;flex:1;padding-left:4px}
.ico{width:22px;height:22px;fill:currentColor;flex-shrink:0}
.ib{border:0;background:none;color:inherit;width:40px;height:40px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;padding:0;flex-shrink:0;cursor:pointer}
.ib:active{background:color-mix(in srgb,currentColor 15%,transparent)}
.ib.danger{color:var(--err)}
.ibph{width:40px}
.pill{font-size:12px;font-weight:600;padding:3px 10px;border-radius:99px;background:rgba(255,255,255,.2)}
.pill.open::before,.pill.closed::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:var(--ok)}
.pill.closed::before{background:#ff6b5e}
main{flex:1;min-height:0;position:relative;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 12px 96px;overscroll-behavior:contain}
nav.tabs{display:flex;background:var(--card);border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom,0px);flex-shrink:0}
nav.tabs button{flex:1;border:0;background:none;color:var(--muted);display:flex;flex-direction:column;align-items:center;gap:2px;padding:7px 0 6px;font-size:11px;position:relative;cursor:pointer}
nav.tabs button.on{color:var(--acc)}
nav.tabs button.dirty::after{content:"";position:absolute;top:6px;right:calc(50% - 16px);width:8px;height:8px;border-radius:50%;background:#f39c12}
.card{background:var(--card);border-radius:14px;padding:14px;margin-bottom:12px;box-shadow:0 1px 2px rgba(0,0,0,.06)}
.card.flush{padding:0;overflow:hidden}
h2{font-size:18px;margin:0;font-weight:600}
.row{display:flex;align-items:center;gap:8px}
.grow{flex:1;min-width:0}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
.remote{position:relative;width:100%;background:#000;border-radius:10px;overflow:hidden;margin-bottom:6px;user-select:none;-webkit-user-select:none;cursor:pointer;touch-action:manipulation}
.remote .rimg{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.remote .rph{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#bbb;font-size:14px;padding:12px;text-align:center}
.remote .rinfo{position:absolute;left:0;right:0;bottom:0;background:#000c;color:#fff;font-size:13px;line-height:1.35;padding:8px 10px}
.remote .rinfo small{display:block;color:#bbb;margin-top:2px}
.remote .rflash{position:absolute;top:0;bottom:0;width:33%;display:none;align-items:center;justify-content:center;background:#ffffff22;pointer-events:none}
.remote .rflash svg{width:48px;height:48px;fill:#fff;filter:drop-shadow(0 1px 3px #000)}
.remote .rflash.next{display:flex;right:0}
.remote .rflash.prev{display:flex;left:0}
.remote .rflash.prev svg{transform:rotate(180deg)}
.rhint{margin:0 0 12px;text-align:center}
.muted{color:var(--muted)}
.small{font-size:13px}
.center{text-align:center}
.big{font-size:22px;font-weight:600;display:flex;align-items:center;gap:10px}
.dot{display:inline-block;width:10px;height:10px;border-radius:50%;background:#bbb;flex-shrink:0;margin-right:6px}
.dot.on{background:var(--ok)}
.syncpill{display:inline-flex;align-items:center;gap:4px;margin-left:8px;padding:2px 9px 2px 6px;border-radius:999px;font-size:12px;font-weight:600;background:rgba(46,204,113,.16);color:var(--ok);vertical-align:middle}
.syncpill svg{width:15px;height:15px;fill:currentColor}
.syncpill.wait{background:rgba(243,156,18,.16);color:#e67e22}
.syncrole{display:inline-flex;align-items:center;gap:3px;margin-left:6px;font-size:11px;font-weight:600;color:var(--ok)}
.syncrole svg{width:13px;height:13px;fill:currentColor}
.dot.off{background:#e74c3c}
.b{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 16px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--fg);font-size:15px;font-weight:500;cursor:pointer;margin-top:10px}
.b:active{filter:brightness(.92)}
.b.pri{background:var(--acc);border-color:var(--acc);color:#fff}
.b.danger{color:var(--err);border-color:color-mix(in srgb,var(--err) 40%,var(--line))}
.b.wide{display:flex;width:100%}
.b.small{min-height:34px;padding:0 12px;font-size:14px;margin-top:6px}
.b .ico{width:20px;height:20px}
.two .b{margin-top:0}
.card>.two:last-child{margin-top:12px}
.fld{display:flex;flex-direction:column;gap:4px;margin-top:12px;min-width:0}
.lbl,.fld .lbl{font-size:13px;color:var(--muted);font-weight:500}
.fld small{font-size:12px;color:var(--muted)}
input,select,textarea{font:inherit;font-size:16px;color:var(--fg);background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px;width:100%;min-height:44px;-webkit-appearance:none;appearance:none}
select{background-image:linear-gradient(45deg,transparent 50%,var(--muted) 50%),linear-gradient(135deg,var(--muted) 50%,transparent 50%);background-position:calc(100% - 18px) 50%,calc(100% - 13px) 50%;background-size:5px 5px;background-repeat:no-repeat;padding-right:30px}
input[type=date],input[type=time]{min-width:0}
textarea{resize:vertical;min-height:70px}
input:focus,select:focus,textarea:focus{outline:2px solid color-mix(in srgb,var(--acc) 50%,transparent);border-color:var(--acc)}
.sw{display:inline-flex;align-items:center;gap:10px;cursor:pointer;flex-shrink:0}
/* Bezug für das unsichtbare Kästchen: sonst zählt es zur ganzen Seite und macht sie (am iPhone) scrollbar */
.sw{position:relative}
.sw input{position:absolute;left:0;top:0;opacity:0;width:1px;height:1px;min-height:0}
.sw .knob{width:50px;height:30px;border-radius:15px;background:color-mix(in srgb,var(--fg) 22%,var(--card));position:relative;transition:background .2s;flex-shrink:0}
.sw .knob::after{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s}
.sw input:checked+.knob{background:var(--ok)}
.sw input:checked+.knob::after{transform:translateX(20px)}
.swl{font-size:15px}
.line{margin-top:12px;display:flex;align-items:center}
.line.center{justify-content:center}
.chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:10px}
.chips.scroll{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin:10px -12px 0;padding:0 12px 2px}
.chips.scroll::-webkit-scrollbar{display:none}
.chip{border:1px solid var(--line);background:var(--card);color:var(--fg);border-radius:99px;padding:7px 14px;font-size:14px;white-space:nowrap;cursor:pointer;flex-shrink:0}
.chip.on{background:var(--acc);border-color:var(--acc);color:#fff}
.tagp{font-size:12px;padding:3px 9px;border-radius:99px;background:color-mix(in srgb,var(--acc) 14%,var(--card))}
.msg{display:flex;align-items:center;gap:8px;width:100%;margin-top:10px;padding:10px 12px;border-radius:10px;border:0;background:color-mix(in srgb,#f39c12 16%,var(--card));color:var(--fg);font-size:14px;text-align:left;cursor:pointer}
.msg .ico{width:18px;height:18px;color:#d68910}
.drows{margin-top:10px;border-top:1px solid var(--line)}
.drow{display:flex;align-items:center;gap:8px;width:100%;padding:11px 2px;border:0;border-bottom:1px solid var(--line);background:none;color:var(--fg);text-align:left;font-size:15px;cursor:pointer}
.drow small{display:block;color:var(--muted);font-size:13px}
.drow .ico{color:var(--muted)}
.kv{display:grid;grid-template-columns:auto 1fr;gap:8px 14px;font-size:14px;align-items:center}
.kv>span:nth-child(odd){color:var(--muted)}
.filters{position:sticky;top:-12px;z-index:2;background:var(--bg);margin:-12px -12px 6px;padding:12px 12px 8px}
.filters input[type=search]{border-radius:22px;padding-left:16px}
.filters>.row{margin-top:10px}
.seg{display:flex;background:color-mix(in srgb,var(--fg) 8%,var(--card));border-radius:10px;padding:3px;margin-top:10px}
.seg button{flex:1;border:0;background:none;color:var(--fg);padding:8px 0;border-radius:8px;font-size:14px;cursor:pointer}
.seg button.on{background:var(--card);box-shadow:0 1px 3px rgba(0,0,0,.15);font-weight:600}
.ghead{font-size:13px;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;margin:16px 4px 6px}
.ghead.row{text-transform:none;letter-spacing:0;font-size:15px}
.ghead .b{margin-top:0}
.irow,.erow{display:flex;align-items:center;gap:12px;padding:10px 12px;border-bottom:1px solid var(--line);cursor:pointer}
.irow:last-child,.erow:last-child{border-bottom:0}
.irow:active,.erow:active{background:color-mix(in srgb,var(--fg) 5%,var(--card))}
.irow.off .th,.irow.off .grow,.erow.off .grow{opacity:.45}
.th{width:48px;height:48px;border-radius:8px;object-fit:cover;flex-shrink:0;background:color-mix(in srgb,var(--fg) 8%,var(--card))}
.th.empty{display:flex;align-items:center;justify-content:center;color:var(--muted)}
.th.empty .ico{width:20px;height:20px}
.iname{font-size:15px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;align-items:center;gap:6px}
.isub{font-size:13px;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.plan{color:#d68910}
.badge{font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;background:#f4b223;color:#231f20}
.erow{border-left:4px solid #999}
.erow.poster{border-left-color:#3498db}.erow.override{border-left-color:#9b59b6}.erow.theme{border-left-color:#16a085}.erow.overlay{border-left-color:#2c6fb5}
.erow.promo_items,.erow.promo_cat{border-left-color:#e67e22}.erow.highlight{border-left-color:#f1c40f}
.strip{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:8px}
.sday{display:flex;flex-direction:column;align-items:center;padding:5px 0 4px;border-radius:8px;background:color-mix(in srgb,var(--fg) 5%,var(--card));font-size:15px}
.sday small{font-size:10px;color:var(--muted)}
.sday.today{outline:2px solid var(--acc)}
.sday.closed{background:color-mix(in srgb,#e74c3c 18%,var(--card));color:#c0392b}
.sdots{display:flex;gap:2px;height:6px;margin-top:2px}
.sdots i{width:6px;height:6px;border-radius:50%;background:#999}
.sdots i.poster{background:#3498db}.sdots i.override{background:#9b59b6}.sdots i.theme{background:#16a085}.sdots i.overlay{background:#2c6fb5}.sdots i.promo_items,.sdots i.promo_cat{background:#e67e22}.sdots i.highlight{background:#f1c40f}
.fab{position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + 76px);width:58px;height:58px;border-radius:18px;border:0;background:var(--acc);color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;z-index:5;cursor:pointer}
.fab .ico{width:28px;height:28px}
.sh-back{position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:50;display:flex;align-items:flex-end;animation:fade .18s}
.sh-back.out{opacity:0;transition:opacity .18s}
.sh{background:var(--bg);width:100%;max-width:640px;margin:0 auto;height:calc(100% - env(safe-area-inset-top,0px) - 14px);border-radius:16px 16px 0 0;display:flex;flex-direction:column;animation:up .22s ease-out}
.sh-head{display:flex;align-items:center;gap:6px;padding:8px 6px;border-bottom:1px solid var(--line);background:var(--card);border-radius:16px 16px 0 0}
.sh-title{flex:1;text-align:center;font-weight:600;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hb{border:0;background:none;color:var(--acc);font-size:16px;padding:8px 10px;min-width:92px;text-align:left;cursor:pointer}
.hb.pri{font-weight:700;text-align:right}
.hb.ph{display:inline-block}
.hb:disabled{opacity:.4}
.sh-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:4px 14px calc(env(safe-area-inset-bottom,0px) + 30px)}
@keyframes up{from{transform:translateY(100%)}to{transform:none}}
@keyframes fade{from{opacity:0}to{opacity:1}}
.ask-back{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:80;display:flex;align-items:center;justify-content:center;padding:24px}
.ask{background:var(--card);border-radius:14px;padding:18px;max-width:400px;width:100%}
.ask p{margin:0 0 6px;font-size:15px;line-height:1.4}
.ask-foot{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.photo{display:flex;gap:12px;align-items:center;margin-top:12px}
.pimg{width:110px;height:110px;border-radius:12px;object-fit:cover;flex-shrink:0;background:color-mix(in srgb,var(--fg) 8%,var(--card))}
.pimg.empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;color:var(--muted);font-size:12px}
.pbtns{display:flex;flex-direction:column;gap:0;flex:1}
.pbtns .b{margin-top:6px;min-height:38px}
.note{font-size:13px;padding:10px 12px;border-radius:10px;background:color-mix(in srgb,#f39c12 14%,var(--card));margin:12px 0 0}
details.more{margin-top:14px;background:var(--card);border-radius:12px;padding:4px 12px 12px}
details.more summary{padding:10px 0 4px;font-weight:500;cursor:pointer}
.wds{display:flex;gap:4px;align-items:center;flex-wrap:wrap;margin-top:6px}
.wd{width:40px;height:40px;border-radius:50%;border:1px solid var(--line);background:var(--card);color:var(--fg);font-size:13px;cursor:pointer}
.wd.on{background:var(--acc);border-color:var(--acc);color:#fff}
.entries{margin-top:6px}
.ent{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)}
.ent .ib{width:34px;height:34px}
.day{padding:10px 0;border-bottom:1px solid var(--line)}
.day:last-of-type{border-bottom:0}
.day>input{margin-top:8px}
.day .row b{font-size:15px}
.iv{display:grid;grid-template-columns:1fr auto 1fr 40px;gap:6px;align-items:center;margin-top:6px}
.savebar{position:fixed;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + 52px);display:none;align-items:center;gap:8px;padding:8px 12px;background:var(--card);border-top:1px solid var(--line);box-shadow:0 -2px 10px rgba(0,0,0,.08);z-index:6}
.savebar.show{display:flex}
.savebar .b{margin-top:0;min-height:40px}
.mgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:12px}
.mgrid>p{grid-column:1/-1}
.mcell{position:relative;border:0;padding:0;background:none;color:var(--fg);text-align:left;cursor:pointer;min-width:0}
.mimg{width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px;display:block;background:color-mix(in srgb,var(--fg) 8%,var(--card))}
.mimg.empty{display:flex;align-items:center;justify-content:center;color:var(--muted)}
.mname{display:block;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:3px 2px 0}
.vbadge{position:absolute;top:5px;right:5px;background:rgba(0,0,0,.65);color:#fff;font-size:11px;padding:1px 6px;border-radius:6px}
.mprev{width:100%;max-height:50vh;object-fit:contain;background:#000;border-radius:10px;margin-top:12px;display:block}
.toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 80px);background:#323232;color:#fff;padding:10px 18px;border-radius:22px;font-size:14px;z-index:200;max-width:calc(100% - 32px);box-shadow:0 3px 12px rgba(0,0,0,.3)}
.toast.err{background:#c0392b}
pre{white-space:pre-wrap;font-size:12px}
`;

customElements.define("restaurant-signage-mobile", SignageMobile);
