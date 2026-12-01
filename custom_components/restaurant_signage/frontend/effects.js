// Animated layer effects. Used by the player and the layout editor as an overlay above the
// static slide canvas; renderLayout draws a still frame for thumbnails/exports.
// All coordinates are layout pixels; every effect is clipped to its layer rectangle.

export const EFFECTS = [
  ["snow", "Schneefall"], ["sparkle", "Funkeln"], ["confetti", "Konfetti"],
  ["balloons", "Luftballons"], ["bubbles", "Seifenblasen"], ["fireworks", "Feuerwerk"],
];

// per-effect starting values (applied when the effect type is chosen)
export const EFFECT_PRESETS = {
  snow: { density: 60, size: 12, speed: 80, wind: 0, color: "#ffffff", multicolor: false },
  sparkle: { density: 40, size: 18, speed: 80, wind: 0, color: "#fff4c2", multicolor: false },
  confetti: { density: 50, size: 16, speed: 140, wind: 10, color: "#ffffff", multicolor: true },
  balloons: { density: 6, size: 140, speed: 120, wind: 0, color: "#e74c3c", multicolor: true },
  bubbles: { density: 15, size: 40, speed: 70, wind: 0, color: "#bfe9ff", multicolor: false },
  fireworks: { density: 10, size: 300, speed: 100, wind: 0, color: "#ffd166", multicolor: true },
};
export const EFFECT_DEFAULTS = { effect: "snow", ...EFFECT_PRESETS.snow };

// effects whose "density" means "per minute" instead of "per Full-HD area"
export const EFFECT_RATE = new Set(["balloons", "fireworks"]);

const FESTIVE = ["#e74c3c", "#f1c40f", "#2ecc71", "#3498db", "#9b59b6", "#e67e22", "#ff6fb5", "#1abc9c"];
const FHD_AREA = 1920 * 1080;
const sprites = new Map();

// ------------------------------------------------------------------ helpers
function rng(seed) {
  let s = 0;
  for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  s = s || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

function opts(l) {
  const preset = EFFECT_PRESETS[l.effect] || EFFECT_PRESETS.snow;
  const own = Object.fromEntries(Object.entries(l).filter(([, v]) => v !== null && v !== undefined && v !== ""));
  return { ...preset, effect: "snow", ...own };
}

const colorFor = (o, rand) => (o.multicolor ? FESTIVE[Math.floor(rand() * FESTIVE.length)] : o.color);
const areaCount = (o, l, max = 1500) => Math.max(1, Math.min(max, Math.round(Number(o.density) * Math.abs(l.w * l.h) / FHD_AREA)));

function sprite(key, draw) {
  if (sprites.has(key)) return sprites.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  draw(c.getContext("2d"));
  sprites.set(key, c);
  return c;
}

const dotSprite = (color) => sprite("dot" + color, (g) => {
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, color); grd.addColorStop(0.45, color); grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.beginPath(); g.arc(32, 32, 32, 0, Math.PI * 2); g.fill();
});

const starSprite = (color) => sprite("star" + color, (g) => {
  g.translate(32, 32);
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 31 : 4, a = (i * Math.PI) / 4 - Math.PI / 2;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath(); g.fill();
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, 14);
  grd.addColorStop(0, color); grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.fill();
});

const bubbleSprite = (color) => sprite("bubble" + color, (g) => {
  const grd = g.createRadialGradient(32, 32, 20, 32, 32, 31);
  grd.addColorStop(0, "rgba(255,255,255,0.02)"); grd.addColorStop(0.8, color); grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.beginPath(); g.arc(32, 32, 31, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 1.5;
  g.beginPath(); g.arc(32, 32, 29, 0, Math.PI * 2); g.stroke();
  g.fillStyle = "rgba(255,255,255,0.85)";
  g.beginPath(); g.ellipse(22, 20, 7, 4, -0.7, 0, Math.PI * 2); g.fill();
});

// ------------------------------------------------------------------ effect implementations
// each: make(l, o, rand) -> state; step(state, l, o, dt, rand); draw(ctx, state, l, o); still(state, l, o, rand)
const IMPL = {
  // -------------------------------------------------------------- snow
  snow: {
    make(l, o, rand) {
      const ps = [];
      for (let i = 0, n = areaCount(o, l); i < n; i++) {
        const depth = 0.35 + rand() * 0.65; // far flakes are smaller, slower and fainter
        ps.push({ x: l.x + rand() * l.w, y: l.y + rand() * l.h, r: o.size * depth, depth, phase: rand() * 6.3, sway: 0.4 + rand() * 0.8, alpha: 0.35 + depth * 0.6 });
      }
      return { ps };
    },
    step(st, l, o, dt, rand) {
      for (const p of st.ps) {
        p.phase += dt * p.sway;
        p.y += o.speed * p.depth * dt;
        p.x += (o.wind * p.depth + Math.sin(p.phase) * 18 * p.depth) * dt;
        const m = p.r * 2;
        if (p.y - m > l.y + l.h) { p.y = l.y - m; p.x = l.x + rand() * l.w; }
        if (p.x - m > l.x + l.w) p.x = l.x - m; else if (p.x + m < l.x) p.x = l.x + l.w + m;
      }
    },
    draw(ctx, st, l, o) {
      const spr = dotSprite(o.color), base = ctx.globalAlpha;
      for (const p of st.ps) { ctx.globalAlpha = base * p.alpha; ctx.drawImage(spr, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2); }
    },
  },

  // -------------------------------------------------------------- sparkle
  sparkle: {
    make(l, o, rand) {
      const ps = [];
      for (let i = 0, n = areaCount(o, l, 600); i < n; i++) {
        const depth = 0.4 + rand() * 0.6;
        ps.push({ x: l.x + rand() * l.w, y: l.y + rand() * l.h, r: o.size * depth, alpha: 0.4 + depth * 0.6, life: rand(), rate: 0.25 + rand() * 0.6 });
      }
      return { ps };
    },
    step(st, l, o, dt, rand) {
      for (const p of st.ps) {
        p.life += dt * p.rate * (o.speed / 80);
        if (p.life >= 1) { p.life = 0; p.x = l.x + rand() * l.w; p.y = l.y + rand() * l.h; }
      }
    },
    draw(ctx, st, l, o) {
      const spr = starSprite(o.color), base = ctx.globalAlpha;
      for (const p of st.ps) {
        const a = Math.max(0, Math.sin(p.life * Math.PI));
        if (a < 0.02) continue;
        const s = p.r * (0.6 + 0.4 * a);
        ctx.globalAlpha = base * a * p.alpha;
        ctx.drawImage(spr, p.x - s, p.y - s, s * 2, s * 2);
      }
    },
  },

  // -------------------------------------------------------------- confetti
  confetti: {
    make(l, o, rand) {
      const ps = [];
      for (let i = 0, n = areaCount(o, l, 900); i < n; i++) {
        const depth = 0.5 + rand() * 0.5;
        ps.push({
          x: l.x + rand() * l.w, y: l.y + rand() * l.h, w: o.size * depth, h: o.size * depth * (0.4 + rand() * 0.3), depth,
          rot: rand() * 6.3, vr: (rand() - 0.5) * 6, flip: rand() * 6.3, vf: 3 + rand() * 6, phase: rand() * 6.3,
          color: colorFor(o, rand),
        });
      }
      return { ps };
    },
    step(st, l, o, dt, rand) {
      for (const p of st.ps) {
        p.phase += dt * 1.5; p.rot += p.vr * dt; p.flip += p.vf * dt;
        p.y += o.speed * p.depth * dt;
        p.x += (o.wind * p.depth + Math.sin(p.phase) * 30 * p.depth) * dt;
        const m = p.w * 2;
        if (p.y - m > l.y + l.h) { p.y = l.y - m; p.x = l.x + rand() * l.w; }
        if (p.x - m > l.x + l.w) p.x = l.x - m; else if (p.x + m < l.x) p.x = l.x + l.w + m;
      }
    },
    draw(ctx, st) {
      for (const p of st.ps) {
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.flip)); // flip = tumbling paper
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
    },
  },

  // -------------------------------------------------------------- balloons (now and then one floats up)
  balloons: {
    make(l, o, rand) { return { list: [], next: 0.5 + rand() * 2 }; },
    still(st, l, o, rand) {
      for (let i = 0; i < 3; i++) st.list.push(this.spawn(l, o, rand, l.y + l.h * (0.25 + rand() * 0.6)));
    },
    spawn(l, o, rand, y) {
      const s = o.size * (0.75 + rand() * 0.5);
      return { x: l.x + s + rand() * Math.max(1, l.w - 2 * s), y: y ?? l.y + l.h + s * 1.6, s, phase: rand() * 6.3, sway: 0.6 + rand() * 0.6, speed: 0.75 + rand() * 0.5, color: colorFor(o, rand) };
    },
    step(st, l, o, dt, rand) {
      st.next -= dt;
      if (st.next <= 0) {
        st.list.push(this.spawn(l, o, rand));
        st.next = (60 / Math.max(0.2, Number(o.density))) * (0.5 + rand());
      }
      for (const b of st.list) { b.phase += dt * b.sway; b.y -= o.speed * b.speed * dt; b.x += (o.wind + Math.sin(b.phase) * 25) * dt; }
      st.list = st.list.filter((b) => b.y + b.s * 2.5 > l.y);
    },
    draw(ctx, st) {
      for (const b of st.list) {
        const rx = b.s * 0.42, ry = b.s * 0.52, tilt = Math.sin(b.phase) * 0.12;
        ctx.save();
        ctx.translate(b.x, b.y); ctx.rotate(tilt);
        // string
        ctx.strokeStyle = "rgba(255,255,255,0.6)"; ctx.lineWidth = Math.max(1, b.s / 90);
        ctx.beginPath(); ctx.moveTo(0, ry + b.s * 0.06);
        ctx.bezierCurveTo(b.s * 0.12, ry + b.s * 0.45, -b.s * 0.12, ry + b.s * 0.8, b.s * 0.05, ry + b.s * 1.2);
        ctx.stroke();
        // knot
        ctx.fillStyle = b.color;
        ctx.beginPath(); ctx.moveTo(-b.s * 0.05, ry + b.s * 0.07); ctx.lineTo(b.s * 0.05, ry + b.s * 0.07); ctx.lineTo(0, ry - b.s * 0.02); ctx.fill();
        // body with shading
        const g = ctx.createRadialGradient(-rx * 0.35, -ry * 0.4, rx * 0.1, 0, 0, ry * 1.1);
        g.addColorStop(0, "rgba(255,255,255,0.55)"); g.addColorStop(0.25, b.color); g.addColorStop(1, b.color);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha *= 0.25; ctx.fillStyle = "#000";
        ctx.beginPath(); ctx.ellipse(rx * 0.15, ry * 0.2, rx * 0.85, ry * 0.8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    },
  },

  // -------------------------------------------------------------- soap bubbles
  bubbles: {
    make(l, o, rand) {
      const ps = [];
      for (let i = 0, n = areaCount(o, l, 300); i < n; i++) ps.push(this.spawn(l, o, rand, l.y + rand() * l.h));
      return { ps };
    },
    spawn(l, o, rand, y) {
      const r = o.size * (0.4 + rand() * 0.8);
      return { x: l.x + rand() * l.w, y: y ?? l.y + l.h + r, r, phase: rand() * 6.3, sway: 0.5 + rand(), speed: 0.6 + rand() * 0.6, wob: rand() * 6.3 };
    },
    step(st, l, o, dt, rand) {
      for (let i = 0; i < st.ps.length; i++) {
        const p = st.ps[i];
        p.phase += dt * p.sway; p.wob += dt * 3;
        p.y -= o.speed * p.speed * dt;
        p.x += (o.wind + Math.sin(p.phase) * 30) * dt;
        if (p.y + p.r < l.y) st.ps[i] = this.spawn(l, o, rand);
      }
    },
    draw(ctx, st, l, o) {
      const spr = bubbleSprite(o.color);
      for (const p of st.ps) {
        const sx = p.r * (1 + Math.sin(p.wob) * 0.04), sy = p.r * (1 - Math.sin(p.wob) * 0.04);
        ctx.drawImage(spr, p.x - sx, p.y - sy, sx * 2, sy * 2);
      }
    },
  },

  // -------------------------------------------------------------- fireworks
  fireworks: {
    make(l, o, rand) { return { rockets: [], sparks: [], next: 0.3 + rand() }; },
    still(st, l, o, rand) {
      for (let k = 0; k < 2; k++) {
        this.burst(st, l, o, rand, l.x + l.w * (0.25 + rand() * 0.5), l.y + l.h * (0.2 + rand() * 0.3));
        for (let i = 0; i < 25; i++) for (const s of st.sparks) this.moveSpark(s, 0.03);
      }
    },
    burst(st, l, o, rand, x, y) {
      const color = colorFor(o, rand), color2 = rand() < 0.4 ? colorFor(o, rand) : color;
      const n = 60 + Math.floor(rand() * 40), power = o.size * (0.8 + rand() * 0.5);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand() * 0.1, v = power * (0.6 + rand() * 0.4);
        st.sparks.push({ x, y, px: x, py: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: 0.45 + rand() * 0.3, color: i % 2 ? color : color2, w: Math.max(1.5, o.size / 90) });
      }
    },
    moveSpark(s, dt) {
      s.px = s.x; s.py = s.y;
      s.vx *= 1 - 1.2 * dt; s.vy = s.vy * (1 - 1.2 * dt) + 160 * dt; // drag + gravity
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.life -= s.decay * dt;
    },
    step(st, l, o, dt, rand) {
      st.next -= dt;
      if (st.next <= 0) {
        const tx = l.x + l.w * (0.15 + rand() * 0.7), ty = l.y + l.h * (0.12 + rand() * 0.35);
        st.rockets.push({ x: tx + (rand() - 0.5) * l.w * 0.1, y: l.y + l.h, tx, ty, px: tx, py: l.y + l.h });
        st.next = (60 / Math.max(0.2, Number(o.density))) * (0.4 + rand() * 1.2);
      }
      const up = o.speed * 6;
      for (const r of st.rockets) {
        r.px = r.x; r.py = r.y;
        r.y -= up * dt; r.x += (r.tx - r.x) * Math.min(1, dt * 2);
        if (r.y <= r.ty) { r.done = true; this.burst(st, l, o, rand, r.x, r.y); }
      }
      st.rockets = st.rockets.filter((r) => !r.done);
      for (const s of st.sparks) this.moveSpark(s, dt);
      st.sparks = st.sparks.filter((s) => s.life > 0 && s.y < l.y + l.h + 50);
    },
    draw(ctx, st, l, o) {
      const base = ctx.globalAlpha;
      ctx.lineCap = "round";
      for (const r of st.rockets) {
        ctx.globalAlpha = base * 0.9; ctx.strokeStyle = "#ffe9b0"; ctx.lineWidth = Math.max(2, o.size / 80);
        ctx.beginPath(); ctx.moveTo(r.x, r.y + o.size * 0.15); ctx.lineTo(r.x, r.y); ctx.stroke();
      }
      for (const s of st.sparks) {
        ctx.globalAlpha = base * Math.max(0, Math.min(1, s.life * 1.4));
        ctx.strokeStyle = s.color; ctx.lineWidth = s.w;
        // short trail from a few frames back
        ctx.beginPath(); ctx.moveTo(s.x - (s.x - s.px) * 4, s.y - (s.y - s.py) * 4); ctx.lineTo(s.x, s.y); ctx.stroke();
      }
    },
  },
};

function impl(o) { return IMPL[o.effect] || IMPL.snow; }

function drawClipped(ctx, l, fn) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(l.x, l.y, l.w, l.h);
  ctx.clip();
  fn();
  ctx.restore();
}

/** Still frame (thumbnails, PNG export). */
export function drawEffectStatic(ctx, l) {
  const o = opts(l), im = impl(o), rand = rng(l.id || "fx");
  const st = im.make(l, o, rand);
  if (im.still) im.still(st, l, o, rand);
  else if (o.effect === "sparkle") for (const p of st.ps) p.life = 0.15 + rand() * 0.7;
  drawClipped(ctx, l, () => im.draw(ctx, st, l, o));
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
  const state = list.map((l) => {
    const o = opts(l), im = impl(o), rand = rng((l.id || "fx") + Math.random());
    return { l, o, im, rand, st: im.make(l, o, rand) };
  });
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
      s.im.step(s.st, s.l, s.o, dt, s.rand);
      ctx.save();
      ctx.globalAlpha = s.l.opacity === undefined || s.l.opacity === null ? 1 : Number(s.l.opacity);
      drawClipped(ctx, s.l, () => s.im.draw(ctx, s.st, s.l, s.o));
      ctx.restore();
    }
    ctx.restore();
  };
  raf = requestAnimationFrame(frame);
  return { stop() { stopped = true; cancelAnimationFrame(raf); clear(); } };
}
