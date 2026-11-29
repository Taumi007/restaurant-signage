// Basic photo editor: crop / rotate / flip / brightness / contrast / saturation.
import { h, field, num, sel, check, modal, fmtBytes } from "./ui.js";

export const ORIGINAL_URL = "/restaurant_signage_original";

function aspectPresets(data) {
  const list = [
    ["free", "Frei"], ["1.7778", "16:9 Querformat"], ["1.3333", "4:3"], ["1.5", "3:2"], ["1", "1:1 Quadrat"],
    ["0.75", "3:4"], ["0.5625", "9:16 Hochformat"],
  ];
  for (const lay of data.layouts || []) {
    for (const l of lay.layers || []) {
      if (l.type === "image" && (l.source || "item") === "item" && l.w > 0 && l.h > 0) {
        list.push([`L:${l.w}x${l.h}`, `Layout „${lay.name}“ – ${l.name || "Foto"} (${l.w}×${l.h})`]);
      }
    }
  }
  return list;
}

export function openPhotoEditor(app, media) {
  return new Promise((resolve) => {
    const edit = media.edit || {};
    const st = {
      rotate: edit.rotate || 0,
      flip_h: !!edit.flip_h,
      flip_v: !!edit.flip_v,
      brightness: edit.brightness ?? 1,
      contrast: edit.contrast ?? 1,
      saturation: edit.saturation ?? 1,
      sharpness: edit.sharpness ?? 1,
      aspect: edit.aspect || "free",
      exact: !!(edit.width && edit.height),
      width: edit.width || null,
      height: edit.height || null,
      quality: edit.quality || app.data.settings.image_quality || 82,
      format: edit.format || "webp",
      max_long_edge: edit.max_long_edge || app.data.settings.image_max_long_edge || 3840,
    };
    let crop = edit.crop ? { ...edit.crop } : null;
    const img = new Image();
    const canvas = h("canvas");
    const cropBox = h("div", { class: "crop" });
    const wrap = h("div", { style: { position: "relative", overflow: "hidden" } }, canvas, cropBox);
    const area = h("div", { class: "area" }, wrap);
    const info = h("div", { class: "muted", style: { fontSize: "12px", marginTop: "6px" } });
    let scale = 1;

    for (const pos of ["nw", "ne", "sw", "se"]) {
      const hd = h("div", { class: "hd", "data-h": pos });
      hd.style[pos.includes("n") ? "top" : "bottom"] = "-7px";
      hd.style[pos.includes("w") ? "left" : "right"] = "-7px";
      hd.style.cursor = pos === "nw" || pos === "se" ? "nwse-resize" : "nesw-resize";
      cropBox.appendChild(hd);
    }
    // rule-of-thirds grid
    for (const g of [["33.3%", null], ["66.6%", null], [null, "33.3%"], [null, "66.6%"]]) {
      const line = h("div", { class: "g" });
      if (g[0]) Object.assign(line.style, { left: g[0], top: 0, bottom: 0, borderLeftWidth: "1px" });
      else Object.assign(line.style, { top: g[1], left: 0, right: 0, borderTopWidth: "1px" });
      cropBox.appendChild(line);
    }

    const rotatedSize = () => (st.rotate % 180 === 0 ? [img.width, img.height] : [img.height, img.width]);
    const aspectValue = () => {
      if (st.aspect === "free") return null;
      if (st.aspect.startsWith("L:")) {
        const [w, hh] = st.aspect.slice(2).split("x").map(Number);
        return w / hh;
      }
      return Number(st.aspect);
    };

    function fitCrop() {
      const [rw, rh] = rotatedSize();
      const a = aspectValue();
      if (!a) { crop = { x: 0, y: 0, w: rw, h: rh }; return; }
      let w = rw, hh = rw / a;
      if (hh > rh) { hh = rh; w = rh * a; }
      crop = { x: (rw - w) / 2, y: (rh - hh) / 2, w, h: hh };
    }

    function draw() {
      const [rw, rh] = rotatedSize();
      const maxW = Math.min(900, (app.root.host?.clientWidth || 1200) - 420);
      scale = Math.min(Math.max(320, maxW) / rw, 560 / rh);
      canvas.width = Math.round(rw * scale);
      canvas.height = Math.round(rh * scale);
      wrap.style.width = canvas.width + "px";
      wrap.style.height = canvas.height + "px";
      const ctx = canvas.getContext("2d");
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((st.rotate * Math.PI) / 180);
      ctx.scale(st.flip_h ? -1 : 1, st.flip_v ? -1 : 1);
      const dw = img.width * scale, dh = img.height * scale;
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
      canvas.style.filter = `brightness(${st.brightness}) contrast(${st.contrast}) saturate(${st.saturation})`;
      placeCrop();
    }

    function placeCrop() {
      if (!crop) fitCrop();
      Object.assign(cropBox.style, {
        left: crop.x * scale + "px", top: crop.y * scale + "px",
        width: crop.w * scale + "px", height: crop.h * scale + "px",
      });
      let outW = Math.round(crop.w), outH = Math.round(crop.h);
      if (st.exact && st.width && st.height) { outW = st.width; outH = st.height; }
      else if (Math.max(outW, outH) > st.max_long_edge) {
        const f = st.max_long_edge / Math.max(outW, outH);
        outW = Math.round(outW * f); outH = Math.round(outH * f);
      }
      info.textContent = `Original ${img.width}×${img.height} (${fmtBytes(media.orig_bytes)}) · Ausschnitt ${Math.round(crop.w)}×${Math.round(crop.h)} · Ausgabe ≈ ${outW}×${outH} ${st.format.toUpperCase()}`;
    }

    // drag / resize
    let drag = null;
    cropBox.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      cropBox.setPointerCapture(e.pointerId);
      drag = { mode: e.target.dataset.h || "move", sx: e.clientX, sy: e.clientY, c: { ...crop } };
    });
    cropBox.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const [rw, rh] = rotatedSize();
      const dx = (e.clientX - drag.sx) / scale, dy = (e.clientY - drag.sy) / scale;
      const c = { ...drag.c };
      const a = aspectValue();
      if (drag.mode === "move") {
        c.x = Math.max(0, Math.min(rw - c.w, c.x + dx));
        c.y = Math.max(0, Math.min(rh - c.h, c.y + dy));
      } else {
        const west = drag.mode.includes("w"), north = drag.mode.includes("n");
        let w = c.w + (west ? -dx : dx);
        let hh = c.h + (north ? -dy : dy);
        if (a) hh = w / a;
        w = Math.max(20, w); hh = Math.max(20, hh);
        let x = west ? c.x + c.w - w : c.x;
        let y = north ? c.y + c.h - hh : c.y;
        if (x < 0 || y < 0 || x + w > rw || y + hh > rh) return; // stay inside
        Object.assign(c, { x, y, w, h: hh });
      }
      crop = c;
      placeCrop();
    });
    cropBox.addEventListener("pointerup", () => (drag = null));

    const rerender = () => draw();
    const presets = aspectPresets(app.data);
    const controls = h("div", null,
      field("Seitenverhältnis", sel(st, "aspect", presets, {
        onChange: (v) => {
          if (v.startsWith("L:")) {
            const [w, hh] = v.slice(2).split("x").map(Number);
            st.exact = true; st.width = w; st.height = hh;
            exactBox.querySelector("input").checked = true;
            wIn.value = w; hIn.value = hh;
          }
          fitCrop(); placeCrop();
        },
      })),
      h("div", { class: "row", style: { margin: "8px 0" } },
        h("button", { class: "btn small", onclick: () => { st.rotate = (st.rotate + 270) % 360; crop = null; draw(); } }, "⟲ 90°"),
        h("button", { class: "btn small", onclick: () => { st.rotate = (st.rotate + 90) % 360; crop = null; draw(); } }, "⟳ 90°"),
        check(st, "flip_h", "↔", { onChange: rerender }),
        check(st, "flip_v", "↕", { onChange: rerender })),
      ...[["brightness", "Helligkeit"], ["contrast", "Kontrast"], ["saturation", "Sättigung"], ["sharpness", "Schärfe"]].map(
        ([k, l]) => {
          const out = h("span", { class: "muted" }, Number(st[k]).toFixed(2));
          return field(h("span", null, l, " ", out), h("input", {
            type: "range", min: k === "sharpness" ? 0 : 0.3, max: k === "sharpness" ? 3 : 1.8, step: 0.02, value: st[k],
            oninput: (e) => { st[k] = Number(e.target.value); out.textContent = st[k].toFixed(2); if (k !== "sharpness") draw(); },
          }));
        }),
      h("h4", null, "Ausgabe"),
      field("Format", sel(st, "format", [["webp", "WebP (empfohlen)"], ["jpeg", "JPEG"], ["png", "PNG"]], { onChange: placeCrop })),
      field("Qualität (1–100)", num(st, "quality", { min: 1, max: 100 })),
      field("Max. lange Kante (px)", num(st, "max_long_edge", { min: 200, max: 8000, onChange: placeCrop })),
    );
    const exactBox = check(st, "exact", "Exakte Zielgröße", { onChange: placeCrop });
    const wIn = num(st, "width", { placeholder: "Breite", width: "100px", onChange: placeCrop });
    const hIn = num(st, "height", { placeholder: "Höhe", width: "100px", onChange: placeCrop });
    controls.append(exactBox, h("div", { class: "row", style: { flexWrap: "nowrap" } }, wIn, "×", hIn),
      h("small", { class: "muted" }, "Tipp: Fotos werden im Layout zusätzlich automatisch passend (cover) eingepasst."));

    const content = h("div", { class: "pe" }, h("div", null, area, info), controls);
    const dlg = modal(app.root, `Foto bearbeiten – ${media.name}`, content, [
      ["Zurücksetzen", () => {
        Object.assign(st, { rotate: 0, flip_h: false, flip_v: false, brightness: 1, contrast: 1, saturation: 1, sharpness: 1, aspect: "free", exact: false });
        crop = null; draw();
      }],
      ["Abbrechen", (close) => { close(); resolve(null); }],
      ["Speichern & optimieren", async (close) => {
        const opts = {
          rotate: st.rotate, flip_h: st.flip_h, flip_v: st.flip_v,
          crop: { x: Math.round(crop.x), y: Math.round(crop.y), w: Math.round(crop.w), h: Math.round(crop.h) },
          brightness: st.brightness, contrast: st.contrast, saturation: st.saturation, sharpness: st.sharpness,
          quality: st.quality, format: st.format, max_long_edge: st.max_long_edge, aspect: st.aspect,
        };
        if (st.exact && st.width && st.height) { opts.width = st.width; opts.height = st.height; }
        try {
          const res = await app.api("POST", `/media/${media.id}/process`, opts);
          app.toast(`Gespeichert: ${res.width}×${res.height}, ${fmtBytes(res.bytes)}`);
          close();
          resolve(res);
        } catch (e) { app.toast(String(e), true); }
      }, "primary"],
    ], { wide: true, sticky: true });

    img.onload = () => { draw(); };
    img.onerror = () => { area.textContent = "Original konnte nicht geladen werden."; };
    img.src = `${ORIGINAL_URL}/${media.original}`;
    void dlg;
  });
}
