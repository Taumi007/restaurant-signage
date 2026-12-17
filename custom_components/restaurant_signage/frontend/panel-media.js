// Restaurant Signage – Admin-Panel: Medien und Schriften.
// Methoden von SignagePanel (panel.js), dort per mixin() eingehängt – `this` ist das Panel.
import { h, modal, sel, fmtBytes, FMT_FILTERS, fmtOk, isVector, iconBtn, I, withMenu, text, btn, field, confirmBox, FONT_WEIGHTS, weightLabel } from "./ui.js";
import { loadFonts } from "./render.js";
import { openPhotoEditor } from "./photo-editor.js";
import { fmtDur, isVideoFile } from "./upload.js";
import { MEDIA_KINDS, iconSvg } from "./panel-shared.js";
import { MEDIA_URL, ORIGINAL_URL } from "./urls.js";

export class MediaPart {
  // ================================================================== MEDIA
  pickMedia(kind, allowVideo = false) {
    return new Promise((resolve) => {
      let dlg;
      const grid = h("div", { class: "media-grid" });
      const st = { kind: kind || "" };
      const ofKind = (m) => (allowVideo || m.kind !== "video") && (!st.kind || (m.kind || "image") === st.kind);
      // Vorauswahl Vektor, sobald es für diese Art SVG-Dateien gibt (Logos)
      st.fmt = this.data.media.some((m) => ofKind(m) && isVector(m)) ? "vector" : "";
      const fill = () => {
        grid.innerHTML = "";
        const list = this.data.media.filter((m) => ofKind(m) && fmtOk(m, st.fmt)).slice().reverse();
        for (const m of list) {
          grid.appendChild(h("div", { class: "media-card", style: { cursor: "pointer" }, onclick: () => { dlg.close(); resolve(m); } },
            this.thumbImg(m), h("div", { class: "info" }, m.kind === "video" ? `${m.name} · Video ${fmtDur(m.duration)}` : m.name)));
        }
        if (!list.length) grid.appendChild(h("p", { class: "muted" }, st.fmt ? "Keine Dateien dieser Art in diesem Format. Format auf „Alle“ stellen." : "Noch keine Dateien dieser Art."));
      };
      const drop = this.dropZone(async (files) => {
        const res = await this.upload(allowVideo ? files : files.filter((f) => !isVideoFile(f)), st.kind === "video" ? "image" : st.kind || "image");
        if (res.length === 1) { dlg.close(); resolve(this.mediaById(res[0].id) || res[0]); return; }
        fill();
      }, true, allowVideo ? "image/*,video/*" : "image/*");
      dlg = modal(this.root, allowVideo ? "Bild oder Video auswählen" : "Bild auswählen", h("div", null,
        h("div", { class: "row", style: { marginBottom: "12px" } }, h("span", { class: "muted" }, "Art:"),
          sel(st, "kind", [["", "Alle"], ...MEDIA_KINDS, ...(allowVideo ? [["video", "Videos"]] : [])], { onChange: fill }),
          h("span", { class: "muted" }, "Format:"), sel(st, "fmt", FMT_FILTERS, { onChange: fill })),
        drop, h("div", { style: { height: "12px" } }), grid), [["Abbrechen", (c) => { c(); resolve(null); }]], { wide: true });
      fill();
    });
  }

  dropZone(onFiles, multiple = true, accept = "image/*") {
    const input = h("input", { type: "file", accept, multiple, style: { display: "none" }, onchange: () => { onFiles([...input.files]); input.value = ""; } });
    const z = h("div", { class: "drop", onclick: () => input.click() }, "Dateien hierher ziehen oder klicken zum Hochladen (JPG, PNG, WebP … werden automatisch optimiert; Logos als SVG bleiben Vektorgrafik)", input);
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
    const isSvg = (m) => /\.svg$/i.test(m.optimized || "");
    const dlUrl = (m) => isVid(m) ? this.videoUrl(m) : `${ORIGINAL_URL}/${m.original}`;
    const openM = async (m) => { if (isVid(m)) this.playVideo(m); else if (isSvg(m)) window.open(this.mediaUrl(m), "_blank"); else if (await openPhotoEditor(this, m)) this.refresh(); };
    const actions = (m, used) => h("span", { class: "macts" },
      isVid(m) ? iconBtn(VIDEO_ICON, "Abspielen", () => this.playVideo(m)) : isSvg(m) ? null : iconBtn(I.edit, "Zuschneiden / bearbeiten", () => openM(m)),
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
}
