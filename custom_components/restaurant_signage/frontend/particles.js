// Partikeleffekte für Folien und einzelne Ebenen (Player): Konfetti, Feuerwerk, Funken, Goldstaub …
// Ein Lauf zeichnet auf eine eigene Zeichenfläche über der Folie und endet von selbst, wenn alle Partikel
// verglüht sind. Koordinaten in Display-Pixeln (CSS-Pixel der Bühne); `unit` skaliert Größen und
// Geschwindigkeiten auf die Bühnenbreite (Bezug 1200 px).

export const PARTICLES = [
  ["", "Keine"],
  ["fireworks", "Feuerwerk"],
  ["finale", "Feuerwerk-Finale"],
  ["willow", "Goldregen (Trauerweide)"],
  ["sparks", "Funkenwisch"],
  ["sparkler", "Wunderkerze (läuft um den Rand)"],
  ["waterfall", "Funkenregen"],
  ["shooting", "Sternschnuppen"],
  ["glitter", "Glitzern"],
  ["gold", "Goldstaub-Wirbel"],
  ["cannons", "Konfetti-Kanonen"],
  ["confetti", "Konfetti-Knall"],
];
// für einzelne Ebenen sinnvoll (bezogen auf den Rahmen der Ebene)
export const LAYER_PARTICLES = PARTICLES.filter(([k]) => ["", "sparkler", "glitter", "sparks", "gold", "confetti", "fireworks", "waterfall"].includes(k));

const PAPER = ["#e63946", "#f4a261", "#ffd166", "#2a9d8f", "#4cc9f0", "#b5179e", "#ffffff", "#06d6a0", "#ff70a6", "#8338ec"];
const FIRE = ["#ffd166", "#ff6b6b", "#4cc9f0", "#c77dff", "#80ffdb", "#ffffff", "#ff9f1c", "#f15bb5"];
const GOLD = ["#ffd98a", "#ffcf6b", "#fff1c4", "#ffb347"];
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];

/**
 * canvas: Zeichenfläche über der Bühne (Pixelgröße = Bühne × scale()).
 * scale(): aktueller Faktor Display-Pixel -> Canvas-Pixel. size(): {w, h} der Bühne in Display-Pixeln.
 */
export function createParticles(canvas, scale, size) {
  let parts = [], emit = [], raf = 0, last = 0;
  const timers = new Set();

  function frame(ts) {
    const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000)); last = ts;
    const g = canvas.getContext("2d"), k = scale(), { w: W, h: H } = size();
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(k, 0, 0, k, 0, 0);
    emit = emit.filter((e) => { e.age += dt; if (e.age >= 0) e.f(e, dt); return e.age < e.dur; });
    const add = [];
    for (const q of parts) {
      q.age += dt;
      if (q.age < 0) continue;
      const fade = Math.max(0, Math.min(1, (q.life - q.age) / (q.fadeT || 0.6)));
      try { STEP[q.k](g, q, dt, fade, add); } catch (e) { q.age = q.life; } // ein fehlerhaftes Partikel darf den Lauf nicht anhalten
    }
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    parts = parts.filter((q) => q.age < q.life && q.y < H * 1.3 && q.y > -H && q.x > -W * 0.5 && q.x < W * 1.5).concat(add);
    if (parts.length || emit.length) raf = requestAnimationFrame(frame);
    else { raf = 0; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); }
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  // ------------------------------------------------------------------ Bausteine
  const spark = (o) => ({ k: "spark", g: 300, drag: 1.2, s: 2, age: 0, life: 1, tail: 0.035, ...o });
  function burst(x, y, u, c, n, kind = "peony") {
    parts.push({ k: "flash", x, y, r: 260 * u, age: 0, life: 0.45 });
    const c2 = Math.random() < 0.4 ? pick(FIRE) : c;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2 + rnd(-0.05, 0.05);
      const sp = (kind === "ring" ? rnd(380, 420) : rnd(90, 440)) * u;
      if (kind === "willow") {
        parts.push({ k: "trail", x, y, vx: Math.cos(a) * sp * 0.75, vy: Math.sin(a) * sp * 0.75, g: 95 * u, drag: 0.9, c: pick(GOLD), s: rnd(1.4, 2.2) * u, age: 0, life: rnd(2.4, 3.4), fadeT: 1.4, hist: [] });
      } else {
        parts.push(spark({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 170 * u, drag: 1.4, c: Math.random() < 0.15 ? "#ffffff" : (j % 3 ? c : c2),
          s: rnd(1.6, 3) * u, life: rnd(1.1, 1.9), crackle: kind === "crackle" && Math.random() < 0.5 }));
      }
    }
  }
  function rocket(x, u, H, delay, c, kind, top) {
    const peak = top ?? rnd(0.12, 0.4) * H;          // Explosionshöhe
    const vy = -Math.sqrt(2 * 620 * u * Math.max(40 * u, H - peak));
    parts.push({ k: "rocket", x, y: H + 10, vx: rnd(-50, 50) * u, vy, g: 620 * u, c, kind, u, age: -delay, life: 4 });
  }
  function paper(x, y, ang, sp, u, drag) {
    const shape = Math.random();
    parts.push({ k: "paper", x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, c: pick(PAPER),
      shape: shape < 0.62 ? "rect" : shape < 0.82 ? "dot" : "strip",
      w: rnd(5, 10) * u, h: rnd(3, 6) * u, rot: rnd(0, 6.3), vr: rnd(-9, 9), ph: rnd(0, 6.3), vph: rnd(5, 13), ph2: rnd(0, 6.3), vph2: rnd(3, 8),
      drag: drag ?? rnd(0.12, 0.45), wob: rnd(60, 160) * u, gy: rnd(650, 900) * u, age: 0, life: rnd(4, 6), fadeT: 1 });
  }

  // ------------------------------------------------------------------ Effekte (rect in Display-Pixeln)
  const KINDS = {
    fireworks(r, u) {
      [0, 0.3, 0.55, 0.85, 1.2].forEach((d, j) => rocket(r.x + rnd(0.15, 0.85) * r.w, u, r.y + r.h, d, FIRE[j % FIRE.length], j === 2 ? "ring" : j === 4 ? "willow" : "peony", r.y + rnd(0.08, 0.4) * r.h));
    },
    finale(r, u) {
      for (let j = 0; j < 16; j++) rocket(r.x + rnd(0.08, 0.92) * r.w, u, r.y + r.h, j * 0.17 + rnd(0, 0.1), pick(FIRE), pick(["peony", "peony", "ring", "willow", "crackle"]), r.y + rnd(0.06, 0.45) * r.h);
    },
    willow(r, u) {
      [0, 0.4, 0.8].forEach((d, j) => rocket(r.x + (0.25 + j * 0.25) * r.w + rnd(-40, 40) * u, u, r.y + r.h, d, "#ffd98a", "willow", r.y + rnd(0.1, 0.25) * r.h));
    },
    sparks(r, u) {
      emit.push({ age: 0, dur: 1.6, f: (e) => {
        const t = Math.min(1, e.age / e.dur), ez = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2, p = -0.2 + 1.4 * ez;
        const n = Math.max(3, Math.round(9 * r.h / size().h));
        for (let j = 0; j < n; j++) {
          const y = r.y + rnd(0, r.h), x = r.x + r.w * p - (y - r.y - r.h / 2) * 0.176;
          parts.push(spark({ x, y, vx: rnd(-420, -60) * u, vy: rnd(-260, 120) * u, g: 520 * u, drag: 1.1,
            c: Math.random() < 0.3 ? "#ffffff" : (Math.random() < 0.5 ? "#ffd166" : "#ff9f43"), s: rnd(1.4, 2.6) * u, life: rnd(0.5, 1.1) }));
        }
      } });
    },
    sparkler(r, u) {
      const per = 2 * (r.w + r.h), pad = 6 * u;
      const at = (d) => {
        d = ((d % per) + per) % per;
        if (d < r.w) return [r.x + d, r.y - pad];
        if ((d -= r.w) < r.h) return [r.x + r.w + pad, r.y + d];
        if ((d -= r.h) < r.w) return [r.x + r.w - d, r.y + r.h + pad];
        d -= r.w; return [r.x - pad, r.y + r.h - d];
      };
      emit.push({ age: 0, dur: 2.4, f: (e) => {
        const t = Math.min(1, e.age / e.dur), ez = 1 - Math.pow(1 - t, 1.6), [x, y] = at(per * ez);
        parts.push({ k: "glow", x, y, r: 16 * u, age: 0, life: 0.12 });
        for (let j = 0; j < 5; j++) {
          const a = rnd(0, 6.3), sp = rnd(60, 340) * u;
          parts.push(spark({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 260 * u, drag: 2.2, c: Math.random() < 0.4 ? "#ffffff" : "#ffe3a3",
            s: rnd(1, 1.8) * u, life: rnd(0.25, 0.6), tail: 0.05, crackle: Math.random() < 0.25 }));
        }
      } });
    },
    waterfall(r, u) {
      emit.push({ age: 0, dur: 2.6, f: (e, dt) => {
        const n = Math.round(r.w / (6 * u) * dt * 6);
        for (let j = 0; j < n; j++) {
          parts.push(spark({ x: r.x + rnd(0, r.w), y: r.y + rnd(-4, 4) * u, vx: rnd(-25, 25) * u, vy: rnd(0, 60) * u, g: 420 * u, drag: 0.6,
            c: Math.random() < 0.25 ? "#ffffff" : pick(GOLD), s: rnd(1, 2) * u, life: rnd(0.9, 1.6), tail: 0.05, flicker: true }));
        }
      } });
    },
    shooting(r, u) {
      for (let j = 0; j < 7; j++) {
        const sp = rnd(1100, 1600) * u, a = Math.PI - rnd(0.35, 0.6); // Winkel nach links, sin > 0 = abwärts
        // von rechts oben nach links unten
        parts.push({ k: "star", x: r.x + rnd(0.35, 1.1) * r.w, y: r.y + rnd(-0.1, 0.35) * r.h, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          len: rnd(140, 260) * u, s: rnd(1.6, 2.8) * u, age: -j * rnd(0.18, 0.4), life: rnd(0.8, 1.2), fadeT: 0.3 });
      }
    },
    glitter(r, u) {
      emit.push({ age: 0, dur: 2.6, f: (e, dt) => {
        const n = Math.max(1, Math.round((r.w * r.h) / (90000 * u * u) * dt * 30));
        for (let j = 0; j < n; j++) parts.push({ k: "glint", x: r.x + rnd(0, r.w), y: r.y + rnd(0, r.h), s: rnd(6, 16) * u, age: 0, life: rnd(0.5, 0.9), fadeT: 0.9 });
      } });
    },
    gold(r, u) {
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, R = Math.max(r.w, r.h) * 0.75, n = Math.round(Math.min(480, 120 + R / u * 0.5));
      for (let j = 0; j < n; j++) parts.push({ k: "gold", cx, cy, x: cx, y: cy, ax: r.w / Math.max(r.w, r.h), ay: r.h / Math.max(r.w, r.h), rr: rnd(0.55, 1.2) * R, a: rnd(0, 6.3),
        va: rnd(2.5, 4.5), s: rnd(1.2, 3.2) * u, out: rnd(0.3, 1.1) * R, age: 0, life: rnd(2.2, 3), tw: rnd(0, 6.3) });
    },
    cannons(r, u) {
      for (let pulse = 0; pulse < 3; pulse++) {
        const d = pulse * 0.14;
        emit.push({ age: -d, dur: 0.12, f: () => {
          for (let j = 0; j < 40; j++) {
            paper(r.x - 10 * u, r.y + r.h + 10 * u, rnd(-1.32, -0.72), rnd(1150, 2100) * u, u);
            paper(r.x + r.w + 10 * u, r.y + r.h + 10 * u, rnd(-2.42, -1.82), rnd(1150, 2100) * u, u);
          }
        } });
      }
    },
    confetti(r, u) {
      const cx = r.x + r.w / 2, cy = r.y + r.h * 0.55;
      for (let j = 0; j < 320; j++) {
        paper(cx + rnd(-20, 20) * u, cy, rnd(0, 6.3), rnd(250, 1300) * u, u);
        parts[parts.length - 1].vy -= 320 * u;
      }
    },
  };

  // ------------------------------------------------------------------ Zeichnen je Partikelart
  const STEP = {
    paper(g, q, dt, fade) {
      q.vy += q.gy * dt; const d = Math.pow(q.drag, dt); q.vx *= d; q.vy *= d;
      q.vx += Math.sin(q.ph) * q.wob * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt; q.ph += q.vph * dt; q.ph2 += q.vph2 * dt;
      g.save(); g.globalAlpha = fade; g.translate(q.x, q.y); g.rotate(q.rot);
      g.scale(0.35 + 0.65 * Math.abs(Math.cos(q.ph2)), Math.cos(q.ph)); // taumelt in beide Richtungen: kein starres Trapez
      g.fillStyle = q.c;
      if (q.shape === "dot") { g.beginPath(); g.arc(0, 0, q.h * 0.7, 0, 6.3); g.fill(); }
      else if (q.shape === "strip") g.fillRect(-q.w, -q.h * 0.2, q.w * 2, q.h * 0.4);
      else g.fillRect(-q.w / 2, -q.h / 2, q.w, q.h);
      g.restore();
    },
    rocket(g, q, dt, fade, add) {
      q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt;
      add.push(spark({ x: q.x, y: q.y, vx: rnd(-30, 30) * q.u, vy: rnd(20, 80) * q.u, g: 60 * q.u, drag: 2, c: "#ffcf8a", s: 1.4 * q.u, life: rnd(0.3, 0.6) }));
      if (q.vy > -60 * q.u) { q.age = q.life; burst(q.x, q.y, q.u, q.c, q.kind === "willow" ? 90 : q.kind === "ring" ? 70 : 130, q.kind); }
    },
    spark(g, q, dt, fade) {
      q.vy += q.g * dt; const d = Math.pow(1 / (1 + q.drag), dt); q.vx *= d; q.vy *= d; q.x += q.vx * dt; q.y += q.vy * dt;
      let a = fade;
      if (q.flicker) a *= 0.5 + 0.5 * Math.random();
      if (q.crackle && q.age > q.life * 0.6) a *= Math.random() < 0.5 ? 1 : 0.1;
      g.globalCompositeOperation = "lighter"; g.globalAlpha = a; g.strokeStyle = q.c; g.lineWidth = q.s; g.lineCap = "round";
      g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x - q.vx * q.tail, q.y - q.vy * q.tail); g.stroke();
      g.globalCompositeOperation = "source-over";
    },
    trail(g, q, dt, fade) {
      q.vy += q.g * dt; const d = Math.pow(1 / (1 + q.drag), dt); q.vx *= d; q.vy *= d; q.x += q.vx * dt; q.y += q.vy * dt;
      q.hist.push(q.x, q.y); if (q.hist.length > 28) q.hist.splice(0, 2);
      g.globalCompositeOperation = "lighter"; g.strokeStyle = q.c; g.lineCap = "round";
      for (let i = 2; i < q.hist.length; i += 2) {
        g.globalAlpha = fade * (i / q.hist.length) * 0.9; g.lineWidth = q.s * (0.4 + 0.6 * i / q.hist.length);
        g.beginPath(); g.moveTo(q.hist[i - 2], q.hist[i - 1]); g.lineTo(q.hist[i], q.hist[i + 1]); g.stroke();
      }
      g.globalCompositeOperation = "source-over";
    },
    flash(g, q) {
      const r = q.r * (0.15 + q.age / q.life), gr = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
      gr.addColorStop(0, `rgba(255,240,210,${0.5 * (1 - q.age / q.life)})`); gr.addColorStop(1, "rgba(255,240,210,0)");
      g.globalCompositeOperation = "lighter"; g.globalAlpha = 1; g.fillStyle = gr; g.beginPath(); g.arc(q.x, q.y, r, 0, 6.3); g.fill();
      g.globalCompositeOperation = "source-over";
    },
    glow(g, q) {
      const gr = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, q.r);
      gr.addColorStop(0, "rgba(255,255,255,0.95)"); gr.addColorStop(0.3, "rgba(255,226,150,0.6)"); gr.addColorStop(1, "rgba(255,200,100,0)");
      g.globalCompositeOperation = "lighter"; g.globalAlpha = 1; g.fillStyle = gr; g.beginPath(); g.arc(q.x, q.y, q.r, 0, 6.3); g.fill();
      g.globalCompositeOperation = "source-over";
    },
    star(g, q, dt, fade) {
      q.x += q.vx * dt; q.y += q.vy * dt;
      const m = Math.hypot(q.vx, q.vy), tx = q.x - (q.vx / m) * q.len, ty = q.y - (q.vy / m) * q.len;
      const gr = g.createLinearGradient(q.x, q.y, tx, ty);
      gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.2, "rgba(190,225,255,0.55)"); gr.addColorStop(1, "rgba(150,200,255,0)");
      g.globalCompositeOperation = "lighter"; g.globalAlpha = fade; g.strokeStyle = gr; g.lineWidth = q.s; g.lineCap = "round";
      g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(tx, ty); g.stroke();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(q.x, q.y, q.s * 1.3, 0, 6.3); g.fill();
      g.globalCompositeOperation = "source-over";
    },
    glint(g, q, dt, fade) {
      const t = q.age / q.life, s = q.s * Math.sin(Math.PI * t);
      g.globalCompositeOperation = "lighter"; g.globalAlpha = fade; g.fillStyle = "#fff6d8";
      g.beginPath();
      g.moveTo(q.x, q.y - s); g.quadraticCurveTo(q.x, q.y, q.x + s * 0.35, q.y); g.quadraticCurveTo(q.x, q.y, q.x, q.y + s);
      g.quadraticCurveTo(q.x, q.y, q.x - s * 0.35, q.y); g.quadraticCurveTo(q.x, q.y, q.x, q.y - s); g.fill();
      g.beginPath();
      g.moveTo(q.x - s * 0.7, q.y); g.quadraticCurveTo(q.x, q.y, q.x, q.y - s * 0.12); g.quadraticCurveTo(q.x, q.y, q.x + s * 0.7, q.y);
      g.quadraticCurveTo(q.x, q.y, q.x, q.y + s * 0.12); g.quadraticCurveTo(q.x, q.y, q.x - s * 0.7, q.y); g.fill();
      g.globalCompositeOperation = "source-over";
    },
    gold(g, q, dt, fade) {
      if (q.age < 0.9) { q.rr *= Math.pow(0.03, dt); q.a += q.va * dt * (1 + 1.5 * q.age); }
      else { q.rr += q.out * dt * Math.max(0.2, 1.6 - (q.age - 0.9)); q.a += q.va * 0.15 * dt; }
      q.x = q.cx + Math.cos(q.a) * q.rr * q.ax; q.y = q.cy + Math.sin(q.a) * q.rr * q.ay;
      g.globalCompositeOperation = "lighter"; g.globalAlpha = fade * (0.55 + 0.45 * Math.sin(q.tw + q.age * 14));
      g.fillStyle = q.age < 0.9 ? "#ffd98a" : "#fff1c4"; g.beginPath(); g.arc(q.x, q.y, q.s, 0, 6.3); g.fill();
      g.globalCompositeOperation = "source-over";
    },
  };

  return {
    /** kind aus PARTICLES; rect {x, y, w, h} in Display-Pixeln (leer = ganze Bühne); delay in ms */
    run(kind, rect, delay = 0) {
      const fn = KINDS[kind];
      if (!fn) return;
      const go = () => {
        const { w, h } = size(), u = w / 1200;
        fn(rect || { x: 0, y: 0, w, h }, u);
        kick();
      };
      if (delay > 0) { const t = setTimeout(() => { timers.delete(t); go(); }, delay); timers.add(t); } else go();
    },
    /** geplante Starts verwerfen (laufende Partikel verglühen) */
    cancel() { for (const t of timers) clearTimeout(t); timers.clear(); },
    stop() {
      this.cancel(); parts = []; emit = [];
      if (raf) cancelAnimationFrame(raf); raf = 0;
      const g = canvas.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
