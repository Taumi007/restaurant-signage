// Animated layer effects (snow, sparkle). Used by the player and the layout editor as an
// overlay above the static slide canvas; renderLayout draws a still frame for thumbnails/exports.

export const EFFECTS = [["snow", "Schneefall"], ["sparkle", "Funkeln"]];

export const EFFECT_DEFAULTS = { effect: "snow", density: 60, size: 12, speed: 80, wind: 0, color: "#ffffff" };

const FHD_AREA = 1920 * 1080;
const sprites = new Map();

// soft round dot, cached per colour
function dotSprite(color) {
  const key = "dot" + color;
  if (sprites.has(key)) return sprites.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, color);
  grd.addColorStop(0.45, color);
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.globalAlpha = 1;
  g.beginPath(); g.arc(32, 32, 32, 0, Math.PI * 2); g.fill();
  sprites.set(key, c);
  return c;
}

// four-pointed glint, cached per colour
function starSprite(color) {
  const key = "star" + color;
  if (sprites.has(key)) return sprites.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.translate(32, 32);
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 31 : 4;
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, 14);
  grd.addColorStop(0, color);
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.fill();
  sprites.set(key, c);
  return c;
}

function rng(seed) {
  let s = 0;
  for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  s = s || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

function opts(l) { return { ...EFFECT_DEFAULTS, ...Object.fromEntries(Object.entries(l).filter(([, v]) => v !== null && v !== undefined && v !== "")) }; }

function particleCount(o, l) {
  return Math.max(1, Math.min(1500, Math.round(Number(o.density) * Math.abs(l.w * l.h) / FHD_AREA)));
}

function makeParticles(l, rand) {
  const o = opts(l);
  const n = particleCount(o, l);
  const size = Math.max(1, Number(o.size));
  const ps = [];
  for (let i = 0; i < n; i++) {
    const depth = 0.35 + rand() * 0.65; // far flakes are smaller, slower and fainter
    ps.push({
      x: l.x + rand() * l.w, y: l.y + rand() * l.h,
      r: size * depth, depth,
      phase: rand() * Math.PI * 2, sway: 0.4 + rand() * 0.8,
      alpha: 0.35 + depth * 0.6,
      life: rand(), rate: 0.25 + rand() * 0.6,
    });
  }
  return ps;
}

function drawParticles(ctx, l, ps, t) {
  const o = opts(l);
  ctx.save();
  ctx.beginPath();
  ctx.rect(l.x, l.y, l.w, l.h);
  ctx.clip();
  const base = ctx.globalAlpha;
  if (o.effect === "sparkle") {
    const spr = starSprite(o.color);
    for (const p of ps) {
      const a = Math.max(0, Math.sin(p.life * Math.PI)); // 0 → 1 → 0
      if (a < 0.02) continue;
      const s = p.r * 2.2 * (0.6 + 0.4 * a);
      ctx.globalAlpha = base * a * p.alpha;
      ctx.drawImage(spr, p.x - s, p.y - s, s * 2, s * 2);
    }
  } else {
    const spr = dotSprite(o.color);
    for (const p of ps) {
      const s = p.r;
      ctx.globalAlpha = base * p.alpha;
      ctx.drawImage(spr, p.x - s, p.y - s, s * 2, s * 2);
    }
  }
  ctx.restore();
}

function step(l, ps, dt, rand) {
  const o = opts(l);
  const speed = Number(o.speed);
  if (o.effect === "sparkle") {
    for (const p of ps) {
      p.life += dt * p.rate * (speed / 80);
      if (p.life >= 1) { p.life = 0; p.x = l.x + rand() * l.w; p.y = l.y + rand() * l.h; }
    }
    return;
  }
  const wind = Number(o.wind) || 0;
  for (const p of ps) {
    p.phase += dt * p.sway;
    p.y += speed * p.depth * dt;
    p.x += (wind * p.depth + Math.sin(p.phase) * 18 * p.depth) * dt;
    const m = p.r * 2;
    if (p.y - m > l.y + l.h) { p.y = l.y - m; p.x = l.x + rand() * l.w; }
    if (p.x - m > l.x + l.w) p.x = l.x - m;
    else if (p.x + m < l.x) p.x = l.x + l.w + m;
  }
}

/** Still frame (thumbnails, PNG export, editor without animation). */
export function drawEffectStatic(ctx, l) {
  const rand = rng(l.id || "fx");
  const ps = makeParticles(l, rand);
  if (opts(l).effect === "sparkle") for (const p of ps) p.life = 0.15 + rand() * 0.7;
  drawParticles(ctx, l, ps, 0);
}

/**
 * Run effect layers of a layout on an overlay canvas.
 * transform(ctx) must map layout coordinates onto the canvas. Returns { stop() }.
 * Runs at max ~30 fps to stay light on the Display Cast.
 */
export function runEffects(canvas, layers, transform) {
  const list = layers.filter((l) => l.type === "effect" && l.visible !== false);
  const ctx = canvas.getContext("2d");
  const clear = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); };
  clear();
  if (!list.length) return { stop() {} };
  const state = list.map((l) => { const rand = rng((l.id || "fx") + Math.random()); return { l, rand, ps: makeParticles(l, rand) }; });
  let raf = 0, last = 0, stopped = false;
  const frame = (ts) => {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    if (last && ts - last < 32) return;
    const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0;
    last = ts;
    clear();
    ctx.save();
    transform(ctx);
    for (const s of state) {
      step(s.l, s.ps, dt, s.rand);
      ctx.save();
      ctx.globalAlpha = s.l.opacity === undefined || s.l.opacity === null ? 1 : Number(s.l.opacity);
      drawParticles(ctx, s.l, s.ps, ts);
      ctx.restore();
    }
    ctx.restore();
  };
  raf = requestAnimationFrame(frame);
  return { stop() { stopped = true; cancelAnimationFrame(raf); clear(); } };
}
