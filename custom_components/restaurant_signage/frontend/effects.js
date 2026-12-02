// Animated layer effects. Used by the player and the layout editor as an overlay above the
// static slide canvas; renderLayout draws a still frame for thumbnails/exports.
// All coordinates are layout pixels; every effect is clipped to its layer rectangle.

export const EFFECTS = [
  ["snow", "Schneefall"], ["sparkle", "Funkeln"], ["confetti", "Konfetti"],
  ["balloons", "Luftballons"], ["bubbles", "Seifenblasen"], ["fireworks", "Feuerwerk"],
  ["leaves", "Herbstlaub"], ["petals", "Rosenblätter"], ["hearts", "Herzen"],
  ["lights", "Lichterkette"], ["steam", "Dampf"], ["shine", "Glanz-Streifen"],
  ["bunny", "Ostern: Osterhase"], ["eggs", "Ostern: rollende Eier"], ["chick", "Ostern: Küken mit Eierhut"],
];

// per-effect starting values (applied when the effect type is chosen)
export const EFFECT_PRESETS = {
  snow: { density: 60, size: 12, speed: 80, wind: 0, color: "#ffffff", multicolor: false },
  sparkle: { density: 40, size: 18, speed: 80, wind: 0, color: "#fff4c2", multicolor: false },
  confetti: { density: 50, size: 16, speed: 140, wind: 10, color: "#ffffff", multicolor: true },
  balloons: { density: 6, size: 140, speed: 120, wind: 0, color: "#e74c3c", multicolor: true },
  bubbles: { density: 15, size: 40, speed: 70, wind: 0, color: "#bfe9ff", multicolor: false },
  fireworks: { density: 10, size: 300, speed: 100, wind: 0, color: "#ffd166", multicolor: true },
  leaves: { density: 25, size: 40, speed: 90, wind: 25, color: "#d35400", multicolor: true },
  petals: { density: 30, size: 26, speed: 70, wind: 15, color: "#e84a6f", multicolor: false },
  hearts: { density: 20, size: 34, speed: 70, wind: 0, color: "#e8344e", multicolor: false },
  lights: { density: 24, size: 22, speed: 60, wind: 0, color: "#ffd27a", multicolor: true },
  steam: { density: 12, size: 90, speed: 50, wind: 0, color: "#ffffff", multicolor: false },
  shine: { density: 6, size: 120, speed: 100, wind: 0, color: "#ffffff", multicolor: false },
  bunny: { density: 2, size: 420, speed: 100, wind: 0, color: "#f2ede6", multicolor: false },
  eggs: { density: 3, size: 140, speed: 100, wind: 0, color: "#f4a6c1", multicolor: true },
  chick: { density: 3, size: 220, speed: 100, wind: 0, color: "#ffd84a", multicolor: false },
};
export const EFFECT_DEFAULTS = { effect: "snow", ...EFFECT_PRESETS.snow };

// effects whose "density" means "per minute" instead of "per Full-HD area"
export const EFFECT_RATE = new Set(["balloons", "fireworks", "bunny", "eggs", "chick"]);

// effects that can take position/size/shape from another layer (e.g. shine over a price badge)
export const EFFECT_TARGETABLE = new Set(["shine", "steam", "sparkle"]);

/** Effects bound to another layer ("target") take its rectangle and shape. */
export function resolveEffectLayers(layers) {
  const list = layers || [];
  return list.map((l) => {
    if (l.type !== "effect" || !l.target) return l;
    const t = list.find((x) => x.id === l.target && x.type !== "effect");
    if (!t) return l;
    const shape = t.type === "ellipse" ? "ellipse" : "rect";
    const radius = t.type === "rect" || t.type === "image" ? Number(t.radius) || 0 : 0;
    return { ...l, x: Math.min(t.x, t.x + t.w), y: Math.min(t.y, t.y + t.h), w: Math.abs(t.w), h: Math.abs(t.h), _shape: shape, _radius: radius };
  });
}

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
      this.launch(st, l, o, rand);
      const r = st.rockets[st.rockets.length - 1];
      for (let t = 0; t < (-r.vy / r.g) * 0.55; t += 1 / 30) this.moveRocket(st, r, o, 1 / 30, rand);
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
    // gravity for rockets: scaled to the layer height, "speed" changes the tempo (100 = ~1 s climb)
    gravity(l, o) { const k = Math.max(0.2, Number(o.speed) || 100) / 100; return Math.max(200, l.h) * 1.25 * k * k; },
    // ballistic launch: from the bottom edge towards an apex at (tx, ty); explodes shortly after the apex
    launch(st, l, o, rand) {
      const g = this.gravity(l, o);
      const tx = l.x + l.w * (0.15 + rand() * 0.7), ty = l.y + l.h * (0.12 + rand() * 0.33);
      // launched at a slant (towards the middle) so the path is a visible arc
      const dir = tx < l.x + l.w / 2 ? -1 : 1;
      const x0 = Math.min(l.x + l.w, Math.max(l.x, tx + dir * l.w * (0.1 + rand() * 0.18))), y0 = l.y + l.h;
      const vy = -Math.sqrt(2 * g * (y0 - ty)), tApex = -vy / g;
      st.rockets.push({ x: x0, y: y0, vx: (tx - x0) / tApex, vy, g, fuse: 0.22 + rand() * 0.22, trail: [], ember: 0 });
    },
    moveRocket(st, r, o, dt, rand) {
      r.trail.push([r.x, r.y]); if (r.trail.length > 22) r.trail.shift();
      r.vx += (Number(o.wind) || 0) * 0.3 * dt; r.vx *= 1 - 0.08 * dt;
      r.vy += r.g * dt; r.x += r.vx * dt; r.y += r.vy * dt;
      if (r.vy > 0) r.fuse -= dt; // past the apex: sinks a little, then bursts
      r.ember -= dt;
      if (r.ember <= 0 && r.vy < 0) { // glowing crumbs falling off the rising shell
        r.ember = 0.025;
        st.sparks.push({ x: r.x, y: r.y, px: r.x, py: r.y, vx: (rand() - 0.5) * 40 - r.vx * 0.05, vy: 20 + rand() * 30, life: 0.7, decay: 1.6 + rand(), color: "#ffcf8a", w: Math.max(1, o.size / 160) });
      }
    },
    step(st, l, o, dt, rand) {
      st.next -= dt;
      if (st.next <= 0) {
        this.launch(st, l, o, rand);
        st.next = (60 / Math.max(0.2, Number(o.density))) * (0.4 + rand() * 1.2);
      }
      for (const r of st.rockets) {
        this.moveRocket(st, r, o, dt, rand);
        if (r.fuse <= 0) { r.done = true; this.burst(st, l, o, rand, r.x, r.y); }
      }
      st.rockets = st.rockets.filter((r) => !r.done);
      for (const s of st.sparks) this.moveSpark(s, dt);
      st.sparks = st.sparks.filter((s) => s.life > 0 && s.y < l.y + l.h + 50);
    },
    draw(ctx, st, l, o) {
      const base = ctx.globalAlpha;
      ctx.lineCap = "round";
      const w = Math.max(2, o.size / 80);
      for (const r of st.rockets) {
        // fading trail along the real flight path
        const pts = [...r.trail, [r.x, r.y]];
        for (let i = 1; i < pts.length; i++) {
          const t = i / (pts.length - 1);
          ctx.globalAlpha = base * t * 0.85; ctx.strokeStyle = "#ffd9a0"; ctx.lineWidth = w * (0.4 + t * 0.6);
          ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
        }
        // glowing shell
        const gr = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, w * 4);
        gr.addColorStop(0, "rgba(255,250,230,1)"); gr.addColorStop(0.35, "rgba(255,214,140,0.7)"); gr.addColorStop(1, "rgba(255,190,100,0)");
        ctx.globalAlpha = base; ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(r.x, r.y, w * 4, 0, Math.PI * 2); ctx.fill();
      }
      for (const s of st.sparks) {
        ctx.globalAlpha = base * Math.max(0, Math.min(1, s.life * 1.4));
        ctx.strokeStyle = s.color; ctx.lineWidth = s.w;
        // short trail from a few frames back
        ctx.beginPath(); ctx.moveTo(s.x - (s.x - s.px) * 4, s.y - (s.y - s.py) * 4); ctx.lineTo(s.x, s.y); ctx.stroke();
      }
    },
  },

  // -------------------------------------------------------------- autumn leaves (tumbling in 3D)
  leaves: {
    make(l, o, rand) {
      const ps = [];
      for (let i = 0, n = areaCount(o, l, 400); i < n; i++) {
        const depth = 0.5 + rand() * 0.5;
        ps.push({
          x: l.x + rand() * l.w, y: l.y + rand() * l.h, s: o.size * depth, depth,
          rot: rand() * 6.3, vr: (rand() - 0.5) * 2.5, fx: rand() * 6.3, vfx: 1.5 + rand() * 2.5, fy: rand() * 6.3, vfy: 1 + rand() * 2,
          phase: rand() * 6.3, sway: 0.5 + rand() * 0.7,
          color: o.multicolor ? ["#c0392b", "#d35400", "#e67e22", "#f39c12", "#b8860b", "#8e5a2b", "#a93226"][Math.floor(rand() * 7)] : o.color,
        });
      }
      return { ps };
    },
    step(st, l, o, dt, rand) {
      for (const p of st.ps) {
        p.phase += dt * p.sway; p.rot += p.vr * dt; p.fx += p.vfx * dt; p.fy += p.vfy * dt;
        p.y += o.speed * p.depth * (0.75 + 0.25 * Math.sin(p.phase * 2)) * dt;
        p.x += (o.wind * p.depth + Math.sin(p.phase) * 45 * p.depth) * dt;
        const m = p.s * 1.5;
        if (p.y - m > l.y + l.h) { p.y = l.y - m; p.x = l.x + rand() * l.w; }
        if (p.x - m > l.x + l.w) p.x = l.x - m; else if (p.x + m < l.x) p.x = l.x + l.w + m;
      }
    },
    draw(ctx, st) {
      for (const p of st.ps) {
        const cx = Math.cos(p.fx), cy = Math.cos(p.fy);
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.scale(cx, 0.35 + 0.65 * Math.abs(cy)); // two axes = 3D tumbling
        const s = p.s;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.5);
        ctx.bezierCurveTo(s * 0.45, -s * 0.35, s * 0.4, s * 0.25, 0, s * 0.5);
        ctx.bezierCurveTo(-s * 0.4, s * 0.25, -s * 0.45, -s * 0.35, 0, -s * 0.5);
        ctx.fill();
        ctx.strokeStyle = "rgba(0,0,0,0.25)"; ctx.lineWidth = Math.max(1, s / 30);
        ctx.beginPath(); ctx.moveTo(0, -s * 0.45); ctx.lineTo(0, s * 0.65); // vein + stem
        ctx.moveTo(0, -s * 0.1); ctx.lineTo(s * 0.18, -s * 0.25); ctx.moveTo(0, s * 0.1); ctx.lineTo(-s * 0.18, -s * 0.05);
        ctx.stroke();
        // darker back side when flipped
        if (cx < 0) { ctx.globalAlpha *= 0.25; ctx.fillStyle = "#000"; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.3, s * 0.45, 0, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
    },
  },

  // -------------------------------------------------------------- rose petals / hearts (share the tumbling motion)
  petals: {
    make(l, o, rand) { return IMPL.leaves.make(l, { ...o, multicolor: false }, rand); },
    step(st, l, o, dt, rand) { IMPL.leaves.step(st, l, { ...o, wind: o.wind }, dt * 0.85, rand); },
    draw(ctx, st, l, o) {
      for (const p of st.ps) {
        const cx = Math.cos(p.fx), cy = Math.cos(p.fy), s = p.s;
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(cx, 0.4 + 0.6 * Math.abs(cy));
        const g = ctx.createRadialGradient(0, s * 0.15, s * 0.05, 0, 0, s * 0.6);
        g.addColorStop(0, "rgba(255,255,255,0.35)"); g.addColorStop(0.35, o.color); g.addColorStop(1, o.color);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.5);
        ctx.bezierCurveTo(s * 0.55, s * 0.2, s * 0.45, -s * 0.45, 0, -s * 0.35);
        ctx.bezierCurveTo(-s * 0.45, -s * 0.45, -s * 0.55, s * 0.2, 0, s * 0.5);
        ctx.fill();
        ctx.restore();
      }
    },
  },
  hearts: {
    make(l, o, rand) { return IMPL.leaves.make(l, { ...o, multicolor: false }, rand); },
    step(st, l, o, dt, rand) {
      // hearts float upwards gently
      for (const p of st.ps) {
        p.phase += dt * p.sway; p.fx += p.vfx * dt * 0.5;
        p.y -= o.speed * p.depth * dt;
        p.x += (o.wind * p.depth + Math.sin(p.phase) * 30 * p.depth) * dt;
        const m = p.s * 1.5;
        if (p.y + m < l.y) { p.y = l.y + l.h + m; p.x = l.x + rand() * l.w; }
      }
    },
    draw(ctx, st, l, o) {
      const base = ctx.globalAlpha;
      for (const p of st.ps) {
        const s = p.s;
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(Math.sin(p.phase) * 0.25); ctx.scale(Math.cos(p.fx) * 0.25 + 0.75, 1);
        ctx.globalAlpha = base * (0.5 + p.depth * 0.5);
        ctx.fillStyle = o.color;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.45);
        ctx.bezierCurveTo(-s * 0.7, -s * 0.05, -s * 0.35, -s * 0.6, 0, -s * 0.22);
        ctx.bezierCurveTo(s * 0.35, -s * 0.6, s * 0.7, -s * 0.05, 0, s * 0.45);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.beginPath(); ctx.ellipse(-s * 0.2, -s * 0.2, s * 0.08, s * 0.05, -0.6, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    },
  },

  // -------------------------------------------------------------- string of lights along the top edge
  lights: {
    make(l, o, rand) {
      const n = Math.max(3, Math.round(Number(o.density) * l.w / 1920));
      const gap = l.w / n, sag = Math.min(l.h * 0.3, gap * 0.9);
      const bulbs = [];
      for (let i = 0; i < n; i++) {
        const x = l.x + gap * (i + 0.5);
        const seg = (i % 3 + 0.5) / 3; // position inside the sagging segment of 3 bulbs
        const y = l.y + o.size * 0.6 + Math.sin(seg * Math.PI) * sag * 0.5;
        bulbs.push({ x, y, phase: rand() * 6.3, rate: 0.6 + rand() * 0.8, color: o.multicolor ? ["#ff5a5a", "#ffd166", "#06d6a0", "#4cc9f0", "#f78cff"][i % 5] : o.color });
      }
      return { bulbs, gap, sag, t: 0 };
    },
    step(st, l, o, dt) { st.t += dt * (o.speed / 60); },
    still(st) { st.t = 1.3; },
    draw(ctx, st, l, o) {
      const base = ctx.globalAlpha;
      // wire: sagging arcs between hooks every 3 bulbs
      ctx.strokeStyle = "rgba(40,40,40,0.9)"; ctx.lineWidth = Math.max(2, o.size / 8);
      ctx.beginPath();
      const span = st.gap * 3, top = l.y + o.size * 0.2;
      ctx.moveTo(l.x, top);
      for (let x = l.x; x < l.x + l.w; x += span) ctx.quadraticCurveTo(x + span / 2, top + st.sag, x + span, top);
      ctx.stroke();
      for (const b of st.bulbs) {
        const glow = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(st.t * 2 * b.rate + b.phase));
        const r = o.size * 0.5;
        ctx.globalAlpha = base * glow * 0.55;
        ctx.drawImage(dotSprite(b.color), b.x - r * 3, b.y + r - r * 3, r * 6, r * 6);
        ctx.globalAlpha = base;
        ctx.fillStyle = "#333"; ctx.fillRect(b.x - r * 0.35, b.y - r * 0.55, r * 0.7, r * 0.55); // socket
        ctx.globalAlpha = base * (0.55 + 0.45 * glow);
        ctx.fillStyle = b.color;
        ctx.beginPath(); ctx.ellipse(b.x, b.y + r * 0.7, r * 0.45, r * 0.75, 0, 0, Math.PI * 2); ctx.fill();
      }
    },
  },

  // -------------------------------------------------------------- steam rising from the bottom of the area
  steam: {
    make(l, o, rand) {
      const ps = [];
      for (let i = 0, n = Math.max(3, Math.round(Number(o.density))); i < n; i++) ps.push(this.spawn(l, o, rand, rand()));
      return { ps };
    },
    spawn(l, o, rand, age = 0) {
      return { x: l.x + l.w * (0.2 + rand() * 0.6), age, life: 2.5 + rand() * 2, drift: (rand() - 0.5) * 30, phase: rand() * 6.3, r0: o.size * (0.4 + rand() * 0.4) };
    },
    step(st, l, o, dt, rand) {
      for (let i = 0; i < st.ps.length; i++) {
        const p = st.ps[i];
        p.age += dt / p.life * (o.speed / 50);
        p.phase += dt;
        if (p.age >= 1) st.ps[i] = this.spawn(l, o, rand);
      }
    },
    still(st, l, o, rand) { st.ps.forEach((p, i) => { p.age = (i + 0.5) / st.ps.length; }); },
    draw(ctx, st, l, o) {
      const spr = dotSprite(o.color), base = ctx.globalAlpha;
      for (const p of st.ps) {
        const y = l.y + l.h - p.age * l.h;
        const x = p.x + p.drift * p.age + Math.sin(p.phase * 1.3 + p.age * 4) * l.w * 0.05;
        const r = p.r0 * (0.6 + p.age * 1.6);
        ctx.globalAlpha = base * 0.16 * Math.sin(p.age * Math.PI);
        ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
      }
    },
  },

  // -------------------------------------------------------------- shine sweeping over the area every n seconds
  shine: {
    make(l, o, rand) { return { t: rand() * 2 }; },
    still(st, l, o) { st.t = this.cycle(o) - this.sweep(l, o) * 0.45; },
    cycle(o) { return Math.max(1, Number(o.density)); },
    sweep(l, o) { return (l.w + l.h + Number(o.size) * 2) / Math.max(20, Number(o.speed) * 20); },
    step(st, l, o, dt) { st.t += dt; },
    draw(ctx, st, l, o) {
      const cycle = this.cycle(o), dur = this.sweep(l, o);
      const tIn = (st.t % cycle) - (cycle - dur);
      if (tIn < 0) return;
      const band = Number(o.size);
      const travel = l.w + l.h + band * 2;
      const pos = -band + (tIn / dur) * travel; // along the diagonal
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.transform(1, 0, -0.45, 1, 0, 0); // slanted band
      const g = ctx.createLinearGradient(pos - band / 2, 0, pos + band / 2, 0);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, o.color); g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.globalAlpha *= 0.55;
      ctx.fillStyle = g;
      ctx.fillRect(pos - band / 2, -l.h, band, l.h * 3);
      ctx.restore();
    },
  },

  // -------------------------------------------------------------- Easter: bunny peeks up, hops onto the edge and out sideways
  bunny: {
    make(l, o, rand) { return { list: [], next: 1 + rand() * 3 }; },
    still(st, l, o, rand) { st.list.push({ x: l.x + l.w * 0.3, phase: "hop", t: 0.3, dir: 1, y0: 0, hopT: 0.25 }); },
    step(st, l, o, dt, rand) {
      st.next -= dt;
      const S = Number(o.size), sp = Number(o.speed) / 100;
      if (st.next <= 0 && !st.list.length) {
        st.list.push({ x: l.x + S * 0.6 + rand() * Math.max(1, l.w - S * 1.2), phase: "peek", t: 0, dir: rand() < 0.5 ? -1 : 1, hopT: 0 });
        st.next = (60 / Math.max(0.1, Number(o.density))) * (0.6 + rand() * 0.8);
      }
      for (const b of st.list) {
        b.t += dt * sp;
        if (b.phase === "peek" && b.t > 3.2) { b.phase = "hop"; b.t = 0; b.hopT = 0; }
        if (b.phase === "hop") { b.hopT += dt * sp * 1.6; b.x += b.dir * S * 0.9 * dt * sp; }
      }
      st.list = st.list.filter((b) => b.x > l.x - S && b.x < l.x + l.w + S);
    },
    // vertical offset below the bottom edge (0 = standing on the edge)
    lift(b, S) {
      if (b.phase === "peek") {
        if (b.t < 1) return S * 1.25 - (S * 0.75) * easeOut(b.t);          // rise until head+ears show
        if (b.t < 2.2) return S * 0.5 + Math.sin((b.t - 1) * 6) * S * 0.015; // look around
        return S * 0.5 * (1 - easeOut((b.t - 2.2) / 1));                    // jump up onto the edge
      }
      return -Math.abs(Math.sin(b.hopT * Math.PI)) * S * 0.25;              // hopping
    },
    draw(ctx, st, l, o) {
      const S = Number(o.size), bottom = l.y + l.h;
      for (const b of st.list) {
        const y = bottom + this.lift(b, S);
        const tilt = b.phase === "hop" ? b.dir * 0.12 : Math.sin(b.t * 3) * 0.04;
        const look = b.phase === "peek" && b.t > 1 && b.t < 2.2 ? Math.sin((b.t - 1) * 3) * 0.06 : b.dir * 0.03;
        drawBunny(ctx, b.x, y, S, tilt, look, o.color);
      }
    },
  },

  // -------------------------------------------------------------- Easter: decorated egg rolling along the bottom
  eggs: {
    make(l, o, rand) { return { list: [], next: 0.5 + rand() * 3 }; },
    still(st, l, o, rand) { st.list.push(this.spawn(l, o, rand, l.x + l.w * 0.6)); },
    spawn(l, o, rand, x) {
      const dir = rand() < 0.5 ? -1 : 1, S = Number(o.size) * (0.8 + rand() * 0.4);
      const c = o.multicolor ? ["#f4a6c1", "#a0d8ef", "#b5e48c", "#ffd166", "#cdb4db", "#ff9f80"][Math.floor(rand() * 6)] : o.color;
      return { x: x ?? (dir > 0 ? l.x - S : l.x + l.w + S), dir, S, rot: rand() * 6.3, color: c, deco: Math.floor(rand() * 3) };
    },
    step(st, l, o, dt, rand) {
      st.next -= dt;
      if (st.next <= 0) { st.list.push(this.spawn(l, o, rand)); st.next = (60 / Math.max(0.1, Number(o.density))) * (0.6 + rand() * 0.8); }
      const v = Number(o.speed) * 2.2;
      for (const e of st.list) { e.x += e.dir * v * dt; e.rot += e.dir * v * dt / (e.S * 0.38); }
      st.list = st.list.filter((e) => e.x > l.x - e.S * 1.5 && e.x < l.x + l.w + e.S * 1.5);
    },
    draw(ctx, st, l) {
      const bottom = l.y + l.h;
      for (const e of st.list) {
        const rx = e.S * 0.38, ry = e.S * 0.5;
        // centre height so the rolling egg keeps touching the ground
        const reach = Math.sqrt((rx * Math.sin(e.rot)) ** 2 + (ry * Math.cos(e.rot)) ** 2);
        drawEgg(ctx, e.x, bottom - reach, rx, ry, e.rot, e.color, e.deco);
      }
    },
  },

  // -------------------------------------------------------------- Easter: chick with eggshell hat peeking in at the edges
  chick: {
    make(l, o, rand) { return { list: [], next: 1 + rand() * 3 }; },
    still(st, l) { st.list.push({ edge: "bottom", pos: 0.7, t: 1.5 }); },
    step(st, l, o, dt, rand) {
      st.next -= dt;
      if (st.next <= 0 && st.list.length < 2) {
        st.list.push({ edge: ["bottom", "left", "right", "bottom"][Math.floor(rand() * 4)], pos: 0.15 + rand() * 0.7, t: 0, blink: rand() * 3 });
        st.next = (60 / Math.max(0.1, Number(o.density))) * (0.6 + rand() * 0.8);
      }
      for (const c of st.list) c.t += dt * Number(o.speed) / 100;
      st.list = st.list.filter((c) => c.t < 4.5);
    },
    draw(ctx, st, l, o) {
      const S = Number(o.size);
      for (const c of st.list) {
        // out: 0 = hidden behind the edge, 1 = fully peeking
        const out = c.t < 0.8 ? easeOut(c.t / 0.8) : c.t < 3.6 ? 1 : 1 - easeOut((c.t - 3.6) / 0.9);
        const hidden = S * 0.95, shown = S * 0.25;
        const d = hidden - (hidden - shown) * out; // distance of the chick's base beyond the edge
        ctx.save();
        if (c.edge === "bottom") { ctx.translate(l.x + l.w * c.pos, l.y + l.h + d); }
        else if (c.edge === "left") { ctx.translate(l.x - d, l.y + l.h * c.pos); ctx.rotate(Math.PI / 2); }
        else { ctx.translate(l.x + l.w + d, l.y + l.h * c.pos); ctx.rotate(-Math.PI / 2); }
        const blink = ((c.t + (c.blink || 0)) % 2.2) < 0.12;
        drawChick(ctx, S, Math.sin(c.t * 4) * 0.05, blink, o.color);
        ctx.restore();
      }
    },
  },
};


// ------------------------------------------------------------------ Easter drawings (origin = bottom centre)
function easeOut(t) { t = Math.max(0, Math.min(1, t)); return 1 - (1 - t) * (1 - t); }

function drawBunny(ctx, x, y, S, tilt, look, fur) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(tilt);
  const outline = "rgba(90,70,60,0.55)", pink = "#f4a7b9", lw = Math.max(1.5, S / 120);
  ctx.lineWidth = lw; ctx.strokeStyle = outline;
  const ell = (cx, cy, rx, ry, fill, rot = 0) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); };
  // ears
  ell(-S * 0.09, -S * 0.98, S * 0.06, S * 0.2, fur, -0.12 + look);
  ell(S * 0.09, -S * 0.98, S * 0.06, S * 0.2, fur, 0.12 + look);
  ctx.strokeStyle = "transparent";
  ell(-S * 0.09, -S * 0.97, S * 0.03, S * 0.14, pink, -0.12 + look);
  ell(S * 0.09, -S * 0.97, S * 0.03, S * 0.14, pink, 0.12 + look);
  ctx.strokeStyle = outline;
  // body, feet, belly
  ell(0, -S * 0.3, S * 0.27, S * 0.3, fur);
  ctx.strokeStyle = "transparent"; ell(0, -S * 0.26, S * 0.16, S * 0.2, "#ffffff"); ctx.strokeStyle = outline;
  ell(-S * 0.14, -S * 0.03, S * 0.11, S * 0.05, fur);
  ell(S * 0.14, -S * 0.03, S * 0.11, S * 0.05, fur);
  // head
  ctx.save(); ctx.rotate(look);
  ell(0, -S * 0.68, S * 0.21, S * 0.19, fur);
  ctx.strokeStyle = "transparent";
  ell(-S * 0.12, -S * 0.62, S * 0.04, S * 0.025, "rgba(244,167,185,0.7)");
  ell(S * 0.12, -S * 0.62, S * 0.04, S * 0.025, "rgba(244,167,185,0.7)");
  ell(-S * 0.075, -S * 0.71, S * 0.03, S * 0.038, "#2b2018");
  ell(S * 0.075, -S * 0.71, S * 0.03, S * 0.038, "#2b2018");
  ell(-S * 0.065, -S * 0.725, S * 0.01, S * 0.012, "#fff");
  ell(S * 0.085, -S * 0.725, S * 0.01, S * 0.012, "#fff");
  ell(0, -S * 0.64, S * 0.025, S * 0.018, pink);
  ctx.strokeStyle = outline; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.moveTo(0, -S * 0.62); ctx.quadraticCurveTo(-S * 0.03, -S * 0.59, -S * 0.05, -S * 0.6);
  ctx.moveTo(0, -S * 0.62); ctx.quadraticCurveTo(S * 0.03, -S * 0.59, S * 0.05, -S * 0.6); ctx.stroke();
  ctx.beginPath(); // whiskers
  for (const s of [-1, 1]) for (const k of [-1, 0, 1]) { ctx.moveTo(s * S * 0.06, -S * 0.635); ctx.lineTo(s * S * 0.2, -S * 0.64 + k * S * 0.025); }
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawEgg(ctx, x, y, rx, ry, rot, color, deco) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  const path = () => { ctx.beginPath(); ctx.moveTo(0, -ry); ctx.bezierCurveTo(rx * 1.1, -ry, rx * 1.15, ry, 0, ry); ctx.bezierCurveTo(-rx * 1.15, ry, -rx * 1.1, -ry, 0, -ry); };
  path(); ctx.fillStyle = color; ctx.fill();
  ctx.save(); path(); ctx.clip();
  const accent = ["#ffffff", "#e76f51", "#2a9d8f"][deco], accent2 = "rgba(255,255,255,0.8)";
  ctx.fillStyle = accent; ctx.strokeStyle = accent; ctx.lineWidth = ry * 0.08;
  if (deco === 0) { // zigzag band + dots
    ctx.beginPath(); for (let i = -6; i <= 6; i++) ctx.lineTo(i * rx * 0.25, (i % 2 ? -1 : 1) * ry * 0.1); ctx.stroke();
    ctx.fillStyle = accent2; for (const [dx, dy] of [[-0.4, -0.5], [0.35, -0.45], [0, -0.65], [-0.3, 0.5], [0.35, 0.55]]) { ctx.beginPath(); ctx.arc(dx * rx, dy * ry, ry * 0.07, 0, 6.3); ctx.fill(); }
  } else if (deco === 1) { // stripes
    for (const dy of [-0.45, 0, 0.45]) ctx.fillRect(-rx * 1.2, dy * ry - ry * 0.06, rx * 2.4, ry * 0.12);
  } else { // waves
    for (const dy of [-0.35, 0.35]) { ctx.beginPath(); for (let i = -12; i <= 12; i++) ctx.lineTo(i * rx * 0.1, dy * ry + Math.sin(i) * ry * 0.06); ctx.stroke(); }
  }
  ctx.restore();
  const g = ctx.createRadialGradient(-rx * 0.35, -ry * 0.4, 0, 0, 0, ry * 1.1);
  g.addColorStop(0, "rgba(255,255,255,0.45)"); g.addColorStop(0.4, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,0.18)");
  path(); ctx.fillStyle = g; ctx.fill();
  ctx.restore();
}

function drawChick(ctx, S, wobble, blink, yellow) {
  ctx.save();
  ctx.rotate(wobble);
  const r = S * 0.36, cy = -r;
  // body
  const g = ctx.createRadialGradient(-r * 0.3, cy - r * 0.3, r * 0.1, 0, cy, r);
  g.addColorStop(0, "#fff6b0"); g.addColorStop(1, yellow);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, cy, r, 0, Math.PI * 2); ctx.fill();
  // wings
  ctx.fillStyle = "rgba(230,170,20,0.55)";
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * r * 0.85, cy + r * 0.25, r * 0.22, r * 0.4, s * 0.5, 0, Math.PI * 2); ctx.fill(); }
  // eyes
  ctx.fillStyle = "#2b2018";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    if (blink) ctx.ellipse(s * r * 0.3, cy - r * 0.1, r * 0.1, r * 0.02, 0, 0, Math.PI * 2);
    else ctx.ellipse(s * r * 0.3, cy - r * 0.1, r * 0.08, r * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!blink) { ctx.fillStyle = "#fff"; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * r * 0.3 + r * 0.03, cy - r * 0.15, r * 0.03, 0, 6.3); ctx.fill(); } }
  // cheeks + beak
  ctx.fillStyle = "rgba(255,140,120,0.55)";
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * r * 0.52, cy + r * 0.12, r * 0.12, r * 0.07, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = "#f39c12";
  ctx.beginPath(); ctx.moveTo(-r * 0.12, cy + r * 0.05); ctx.lineTo(r * 0.12, cy + r * 0.05); ctx.lineTo(0, cy + r * 0.28); ctx.closePath(); ctx.fill();
  // eggshell hat with zigzag rim
  ctx.save();
  ctx.translate(r * 0.05, cy - r * 0.72); ctx.rotate(-0.18);
  const hw = r * 0.62, hh = r * 0.55;
  ctx.fillStyle = "#fffaf0"; ctx.strokeStyle = "rgba(150,120,90,0.6)"; ctx.lineWidth = Math.max(1.5, S / 140);
  ctx.beginPath();
  ctx.moveTo(-hw, 0);
  ctx.bezierCurveTo(-hw, -hh * 1.4, hw, -hh * 1.4, hw, 0);
  const teeth = 7;
  for (let i = 1; i <= teeth; i++) ctx.lineTo(hw - (2 * hw * i) / teeth, (i % 2 ? hh * 0.28 : 0));
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function impl(o) { return IMPL[o.effect] || IMPL.snow; }

function drawClipped(ctx, l, fn) {
  ctx.save();
  ctx.beginPath();
  if (l._shape === "ellipse") ctx.ellipse(l.x + l.w / 2, l.y + l.h / 2, l.w / 2, l.h / 2, 0, 0, Math.PI * 2);
  else if (l._radius && ctx.roundRect) ctx.roundRect(l.x, l.y, l.w, l.h, Math.min(l._radius, l.w / 2, l.h / 2));
  else ctx.rect(l.x, l.y, l.w, l.h);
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
