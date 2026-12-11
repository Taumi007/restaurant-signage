// QR codes: payloads (text, link, WLAN) and a small encoder (byte mode, versions 1–40, ISO/IEC 18004).
// Used by the layout layer "qr" and the print element "qr".

const ECL = { L: 0, M: 1, Q: 2, H: 3 };
const FORMAT_BITS = [1, 0, 3, 2]; // L M Q H
const ECC_PER_BLOCK = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
];
const NUM_BLOCKS = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
];

const bit = (x, i) => ((x >>> i) & 1) !== 0;

function rawModules(ver) {
  let r = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const n = Math.floor(ver / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (ver >= 7) r -= 36;
  }
  return r;
}
const dataCodewords = (ver, e) => Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[e][ver] * NUM_BLOCKS[e][ver];

function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}
function rsDivisor(degree) {
  const r = new Array(degree).fill(0);
  r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = gfMul(r[j], root);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return r;
}
function rsRemainder(data, div) {
  const r = div.map(() => 0);
  for (const b of data) {
    const f = b ^ r.shift();
    r.push(0);
    div.forEach((c, i) => { r[i] ^= gfMul(c, f); });
  }
  return r;
}

function alignPositions(ver, size) {
  if (ver === 1) return [];
  const n = Math.floor(ver / 7) + 2;
  const step = Math.floor((ver * 8 + n * 3 + 5) / (n * 4 - 4)) * 2;
  const out = [6];
  for (let pos = size - 7; out.length < n; pos -= step) out.splice(1, 0, pos);
  return out;
}

/** Encode text (UTF-8, byte mode). Returns { size, modules: boolean[y][x] } or null when too long. */
export function qrEncode(text, ecl = "M") {
  const e = ECL[ecl] ?? 1;
  const bytes = Array.from(new TextEncoder().encode(String(text || "")));
  let ver = 1;
  for (; ver <= 40; ver++) {
    const need = 4 + (ver <= 9 ? 8 : 16) + bytes.length * 8;
    if (need <= dataCodewords(ver, e) * 8) break;
  }
  if (ver > 40) return null;
  // data bits
  const bits = [];
  const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4);
  put(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  const cap = dataCodewords(ver, e) * 8;
  put(0, Math.min(4, cap - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

  // error correction + interleaving
  const nBlocks = NUM_BLOCKS[e][ver], eccLen = ECC_PER_BLOCK[e][ver];
  const raw = Math.floor(rawModules(ver) / 8);
  const nShort = nBlocks - (raw % nBlocks), shortLen = Math.floor(raw / nBlocks);
  const div = rsDivisor(eccLen);
  const blocks = [];
  for (let i = 0, k = 0; i < nBlocks; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < nShort ? 0 : 1));
    k += dat.length;
    const ecc = rsRemainder(dat, div);
    if (i < nShort) dat.push(0);
    blocks.push(dat.concat(ecc));
  }
  const words = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((b, j) => { if (i !== shortLen - eccLen || j >= nShort) words.push(b[i]); });
  }

  // matrix
  const size = ver * 4 + 17;
  const mod = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, v) => { mod[y][x] = v; fn[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
    }
  }
  const al = alignPositions(ver, size);
  al.forEach((ax, i) => al.forEach((ay, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const drawFormat = (mask) => {
    const d = (FORMAT_BITS[e] << 3) | mask;
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412;
    for (let i = 0; i <= 5; i++) set(8, i, bit(b, i));
    set(8, 7, bit(b, 6)); set(8, 8, bit(b, 7)); set(7, 8, bit(b, 8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(b, i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(b, i));
    set(8, size - 8, true);
  };
  drawFormat(0);
  if (ver >= 7) {
    let r = ver;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (ver << 12) | r;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3), c = Math.floor(i / 3);
      set(a, c, bit(b, i)); set(c, a, bit(b, i));
    }
  }
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - v : v;
      if (!fn[y][x] && i < words.length * 8) { mod[y][x] = bit(words[i >>> 3], 7 - (i & 7)); i++; }
    }
  }

  const MASKS = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  const applyMask = (m) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[m](x, y)) mod[y][x] = !mod[y][x];
  };
  let best = 0, bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    applyMask(m); drawFormat(m);
    const s = penalty(mod, size);
    if (s < bestScore) { bestScore = s; best = m; }
    applyMask(m); // undo (XOR)
  }
  applyMask(best); drawFormat(best);
  return { size, modules: mod, version: ver };
}

function penalty(mod, size) {
  let p = 0, dark = 0;
  const line = (get) => {
    let run = 1;
    const seq = [];
    for (let i = 0; i < size; i++) seq.push(get(i));
    for (let i = 1; i <= size; i++) {
      if (i < size && seq[i] === seq[i - 1]) run++;
      else { if (run >= 5) p += run - 2; run = 1; }
    }
    // finder-like 1011101 with 4 light modules on one side (light outside the symbol counts)
    const at = (k) => (k < 0 || k >= size ? false : seq[k]);
    for (let k = 0; k + 7 <= size; k++) {
      if (at(k) && !at(k + 1) && at(k + 2) && at(k + 3) && at(k + 4) && !at(k + 5) && at(k + 6)) {
        const before = [1, 2, 3, 4].every((d) => !at(k - d)), after = [7, 8, 9, 10].every((d) => !at(k + d));
        if (before || after) p += 40;
      }
    }
  };
  for (let y = 0; y < size; y++) line((x) => mod[y][x]);
  for (let x = 0; x < size; x++) line((y) => mod[y][x]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (mod[y][x]) dark++;
    if (x < size - 1 && y < size - 1) {
      const c = mod[y][x];
      if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) p += 3;
    }
  }
  const total = size * size;
  p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return p;
}

// ------------------------------------------------------------------ payloads

const wifiEsc = (s) => String(s || "").replace(/([\\;,:"])/g, "\\$1");

/** Text encoded in the code of a QR layer / element (fields qr_mode, qr_text, qr_ssid, qr_password, qr_security, qr_hidden). */
export function qrPayload(o) {
  const mode = o.qr_mode || "url";
  if (mode === "wifi") {
    if (!o.qr_ssid) return "";
    const sec = o.qr_security || "WPA";
    return `WIFI:T:${sec};S:${wifiEsc(o.qr_ssid)};${sec === "nopass" ? "" : `P:${wifiEsc(o.qr_password)};`}${o.qr_hidden ? "H:true;" : ""};`;
  }
  let t = String(o.qr_text || "").trim();
  if (mode === "url" && t && !/^[a-z][a-z0-9+.-]*:/i.test(t)) t = "https://" + t;
  return t;
}

/** Short description of a QR content (lists, suggestions). */
export function qrLabel(o) {
  if ((o.qr_mode || "url") === "wifi") return `WLAN „${o.qr_ssid || ""}“`;
  if (o.qr_mode === "image") return "eigenes Bild";
  return String(o.qr_text || "").trim();
}

const cache = new Map();
function cachedEncode(text, ecl) {
  const k = ecl + "\u0000" + text;
  if (!cache.has(k)) {
    if (cache.size > 50) cache.clear();
    cache.set(k, qrEncode(text, ecl));
  }
  return cache.get(k);
}

/**
 * Draw the code into box x/y/w/h (square, centred), dark = color, light = background ("" = transparent).
 * margin: quiet zone in modules. Returns false when there is nothing to draw.
 */
export function drawQR(ctx, text, x, y, w, h, { color = "#000", background = "#fff", margin = 2, ecl = "M" } = {}) {
  const q = text ? cachedEncode(text, ecl) : null;
  if (!q) return false;
  const n = q.size + 2 * margin, side = Math.min(w, h), m = side / n;
  const ox = x + (w - side) / 2, oy = y + (h - side) / 2;
  if (background) { ctx.fillStyle = background; ctx.fillRect(ox, oy, side, side); }
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let r = 0; r < q.size; r++) {
    for (let c = 0; c < q.size; c++) {
      if (!q.modules[r][c]) continue;
      let run = 1;
      while (c + run < q.size && q.modules[r][c + run]) run++;
      // a hair wider so neighbouring modules don't show seams when scaled
      ctx.rect(ox + (margin + c) * m, oy + (margin + r) * m, run * m + 0.02 * m, m + 0.02 * m);
      c += run - 1;
    }
  }
  ctx.fill();
  return true;
}

/** Collect the QR contents used in layouts and print documents (suggestions „vorhandene Inhalte“). */
export function qrSuggestions(data) {
  const out = new Map();
  const add = (o) => {
    if (!o || (o.type !== "qr" && o.k !== "qr") || o.qr_mode === "image") return;
    const p = qrPayload(o);
    if (p && !out.has(p)) out.set(p, { label: qrLabel(o), fields: pickQR(o) });
  };
  for (const l of (data && data.layouts) || []) for (const x of l.layers || []) add(x);
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") { add(v); Object.values(v).forEach(walk); }
  };
  walk((data && (data.print_docs || data.print_documents)) || []);
  return [...out.values()];
}

export const QR_FIELDS = ["qr_mode", "qr_text", "qr_ssid", "qr_password", "qr_security", "qr_hidden"];
export const pickQR = (o) => Object.fromEntries(QR_FIELDS.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

/** The code as SVG markup (print: sharp at any size). Empty string when there is nothing to encode. */
export function qrSvg(text, { color = "#000", background = "#fff", margin = 2, ecl = "M" } = {}) {
  const q = text ? cachedEncode(text, ecl) : null;
  if (!q) return "";
  const n = q.size + 2 * margin;
  let d = "";
  for (let r = 0; r < q.size; r++) {
    for (let c = 0; c < q.size; c++) {
      if (!q.modules[r][c]) continue;
      let run = 1;
      while (c + run < q.size && q.modules[r][c + run]) run++;
      d += `M${c + margin} ${r + margin}h${run}v1h-${run}z`;
      c += run - 1;
    }
  }
  const esc = (s) => String(s).replace(/"/g, "&quot;");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" style="display:block;width:100%;height:100%">`
    + (background ? `<rect width="${n}" height="${n}" style="fill:${esc(background)}"/>` : "")
    + `<path d="${d}" style="fill:${esc(color)}"/></svg>`;
}
