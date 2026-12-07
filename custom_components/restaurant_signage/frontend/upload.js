// Hochladen von Bildern/Videos mit Fortschrittsanzeige (PC-Oberfläche und Smartphone-Seite).
import { h } from "./ui.js";

const API = "/api/restaurant_signage";
export const VIDEO_RE = /\.(mp4|m4v|webm|mov)$/i;
export const isVideoFile = (f) => VIDEO_RE.test(f.name || "") || String(f.type || "").startsWith("video/");
export const fmtDur = (s) => { s = Math.round(+s || 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

// Maße, Länge und ein Standbild (nach ~1 s) eines Videos im Browser ermitteln – der Server braucht dafür kein ffmpeg
export function videoMeta(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file), v = document.createElement("video");
    let done = false;
    const finish = (r) => { if (done) return; done = true; URL.revokeObjectURL(url); v.removeAttribute("src"); v.load(); resolve(r); };
    const base = () => ({ width: v.videoWidth, height: v.videoHeight, duration: isFinite(v.duration) ? v.duration : 0 });
    v.muted = true; v.playsInline = true; v.preload = "auto";
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 0) / 3); };
    v.onseeked = () => {
      try {
        const sc = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight, 1));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(v.videoWidth * sc)); c.height = Math.max(1, Math.round(v.videoHeight * sc));
        c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
        c.toBlob((b) => finish({ ...base(), poster: b }), "image/jpeg", 0.85);
      } catch (e) { finish(base()); }
    };
    v.onerror = () => finish({});
    setTimeout(() => finish(v.readyState ? base() : {}), 15000);
    v.src = url;
  });
}

const mb = (b) => (b / 1048576).toLocaleString("de-AT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Overlay „Hochladen …“ mit Balken, Prozent und Abbrechen. */
export function progressOverlay(root, onCancel) {
  const name = h("div", { class: "upl-name" });
  const bar = h("div", { class: "upl-bar" });
  const info = h("div", { class: "upl-info" });
  const cancel = h("button", { class: "btn", onclick: () => onCancel && onCancel() }, "Abbrechen");
  const el = h("div", { class: "upl-back" },
    h("div", { class: "upl-box" }, h("div", { class: "upl-title" }, "Hochladen …"), name,
      h("div", { class: "upl-track" }, bar), info, h("div", { class: "upl-foot" }, cancel)));
  root.appendChild(el);
  return {
    set(label, loaded, total, step) {
      name.textContent = label;
      const p = total ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
      bar.style.width = p + "%";
      bar.classList.toggle("busy", !!step);
      info.textContent = step || (total ? `${p} % · ${mb(loaded)} von ${mb(total)} MB` : "");
    },
    close() { el.remove(); },
  };
}

async function token(hass) {
  const auth = hass && hass.auth;
  if (!auth) return null;
  try { if (auth.expired) await auth.refreshAccessToken(); } catch (e) { /* ignore */ }
  return auth.accessToken || (auth.data && auth.data.access_token) || null;
}

/** POST mit Fortschritt (XMLHttpRequest – fetch liefert beim Senden keinen Fortschritt). */
function xhrPost(url, body, bearer, onProgress, abortRef) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    abortRef.abort = () => x.abort();
    x.open("POST", url);
    if (bearer) x.setRequestHeader("Authorization", "Bearer " + bearer);
    x.upload.onprogress = (e) => onProgress(e.loaded, e.lengthComputable ? e.total : 0);
    x.upload.onload = () => onProgress(-1, 0);
    x.onload = () => {
      let j = null;
      try { j = JSON.parse(x.responseText); } catch (e) { /* ignore */ }
      if (x.status >= 200 && x.status < 300) resolve(j);
      else reject(new Error((j && j.message) || `${x.status} ${x.statusText}`));
    };
    x.onerror = () => reject(new Error("Verbindung unterbrochen"));
    x.onabort = () => reject(Object.assign(new Error("Abgebrochen"), { aborted: true }));
    x.send(body);
  });
}

/**
 * Dateien hochladen (Bilder werden vom Server optimiert, Videos bekommen ein Standbild).
 * ctx: {hass, root, toast(msg, err)}; liefert die neuen Medien-Einträge.
 */
export async function uploadFiles(ctx, files, kind = "image", extra = {}) {
  const out = [];
  const abortRef = {};
  let cancelled = false;
  const ov = progressOverlay(ctx.root, () => { cancelled = true; abortRef.abort && abortRef.abort(); });
  try {
    for (let i = 0; i < files.length && !cancelled; i++) {
      const f = files[i];
      const label = files.length > 1 ? `${f.name} (${i + 1} von ${files.length})` : f.name;
      const fd = new FormData();
      const vid = isVideoFile(f);
      fd.append("kind", vid ? "video" : kind);
      for (const [k, v] of Object.entries(extra)) fd.append(k, v);
      if (vid) {
        ov.set(label, 0, 0, "Video wird vorbereitet …");
        const meta = await videoMeta(f);
        for (const k of ["width", "height", "duration"]) fd.append(k, String(meta[k] || 0));
        if (meta.poster) fd.append("poster", meta.poster, "poster.jpg");
      }
      fd.append("file", f, f.name);
      ov.set(label, 0, f.size);
      try {
        const res = await xhrPost(API + "/upload", fd, await token(ctx.hass), (loaded, total) => {
          if (loaded < 0) ov.set(label, 1, 1, vid ? "Wird gespeichert …" : "Wird optimiert …");
          else ov.set(label, loaded, total || f.size);
        }, abortRef);
        out.push(res);
      } catch (e) {
        if (e.aborted) break;
        ctx.toast(`${f.name}: ${e.message}`, true);
      }
    }
  } finally { ov.close(); }
  if (cancelled) ctx.toast("Hochladen abgebrochen", true);
  return out;
}

export const UPLOAD_STYLE = `
.upl-back{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:1000;padding:16px}
.upl-box{background:var(--card,#fff);color:var(--fg,#222);border-radius:12px;padding:18px 20px;width:min(420px,100%);box-shadow:0 8px 30px rgba(0,0,0,.3)}
.upl-title{font-weight:600;font-size:16px;margin-bottom:6px}
.upl-name{font-size:13px;color:var(--muted,#666);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.upl-track{height:8px;border-radius:4px;background:color-mix(in srgb,var(--fg,#222) 12%,transparent);overflow:hidden;margin:12px 0 8px}
.upl-bar{height:100%;width:0;background:var(--acc,#03a9f4);transition:width .2s}
.upl-bar.busy{animation:uplpulse 1s ease-in-out infinite alternate}
@keyframes uplpulse{from{opacity:1}to{opacity:.45}}
.upl-info{font-size:13px;font-variant-numeric:tabular-nums}
.upl-foot{display:flex;justify-content:flex-end;margin-top:12px}
.upl-foot button{font:inherit;font-size:15px;padding:8px 16px;border-radius:10px;border:1px solid var(--line,#ccc);background:none;color:inherit;cursor:pointer}
`;
