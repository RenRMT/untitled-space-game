// Perigee's view (notes/perigee.md): the climb drawn on one canvas, fitted to the screen's width.
// The bodies are the game's own planets, moons and asteroids (Art, ArtBodies) in the Pixel style,
// which no other game draws in; the ship is the main game's shape (ArtBlueprints.playerShip) in a
// culture's colours. Over them: capture rings (the one held shows its hold running down, the next
// ones their Perigee band), the Nav computer's line, scrap, cache pods, rocks, the ship's trail, and
// what a moment leaves behind (sparks, floating words, a shake).
//
//   const d = Draw.create(canvas)
//   d.resize()                       after the window changes size
//   d.paint(paintId, seed)           the ship's colours (Config.PAINTS)
//   d.frame(run, dt, { preview, time })   draw the run as it is; dt moves the camera and effects
//   d.burst(x, y, color, n), d.words(x, y, text, color, big?), d.shake(amount)   in world units
//   d.reset(run)                     camera straight to the run's start, effects cleared
// ES module (`Draw`); needs a browser.

import { Art } from '../art/render.js';
import { ArtBodies } from '../art/bodies.js';
import { ArtBlueprints } from '../art/blueprints.js';
import { ArtCulture } from '../art/culture.js';
import { ArtUtil } from '../art/util.js';
import { Display } from '../core/display.js';
import { clamp, TAU } from '../core/math.js';
import { mulberry32 } from '../core/rng.js';
import { Loot } from '../rules/loot.js';
import { Config } from './config.js';
import { Run } from './run.js';
import { World } from './world.js';

const Draw = (() => {
  const STYLE = 'pixel', U = ArtUtil;
  const INK = '#7df9ff', WARN = '#ffcf5a', BAD = '#ff5a6e', SCRAP = '#ffcf5a', DIM = '#7d88a8';
  const RARITY = Object.fromEntries(Loot.RARITIES.map((r) => [r.id, r.color]));
  const SHIP_SCALE = 0.8; // the ship's blueprint (about 31 units nose to tail) on the climb's scale

  function culture(id, seed) {
    if (id === 'android' || id === 'alien') return ArtCulture.xeno(seed)[id];
    return ArtCulture.create(ArtCulture.HUMAN.includes(id) ? id : 'wedge', seed, INK);
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d', { alpha: false });
    let W = 0, H = 0, dpr = 1, k = 1;
    const cam = { y: 0, shake: 0 };
    let ship = null, trail = [], sparks = [], texts = [];
    const stars = [0.15, 0.3, 0.55].map((par, i) => {
      const r = mulberry32(91 + i);
      return { par, pts: Array.from({ length: 60 - i * 15 }, () => ({ x: r(), y: r(), a: 0.25 + r() * 0.5, s: i + 1 })) };
    });

    function resize() {
      dpr = Display.dpr();
      W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      // The playfield's width fills the screen; on a wide screen, no more than fits 0.9 of its height.
      k = Math.min(W / Config.WORLD.width, (H * 0.9) / (Config.WORLD.width * 1.3));
    }
    const paint = (id, seed) => { ship = ArtBlueprints.playerShip(culture(id, seed)); };

    // Where the camera wants to be: the body held (or the ship in flight) low on the screen, the way up above it.
    const want = (s) => {
      const sh = s.ship, y = sh.mode === 'flight' || sh.mode === 'lost' ? sh.y : World.pos(sh.body, s.t).y;
      return y - (H * 0.16) / k;
    };
    function reset(s) { cam.y = want(s); cam.shake = 0; trail = []; sparks = []; texts = []; }

    const burst = (x, y, color, n = 14) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, v = 40 + Math.random() * 140;
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.4, t: 0, color });
      }
    };
    const words = (x, y, text, color, big = false) => texts.push({ x, y, text, color, big, t: 0, life: big ? 1.4 : 0.9 });
    const shake = (n) => { cam.shake = Math.max(cam.shake, n); };

    function sky(s) {
      const { index } = Config.zoneAt(s.height), next = Config.ZONES[(index + 1) % Config.ZONES.length];
      const z = Config.ZONES[index], into = (s.height - Config.ZONES.slice(0, index).reduce((a, x) => a + x.bodies, 0) - s.lap * Config.LAP_BODIES) / z.bodies;
      ctx.fillStyle = U.mix(z.sky, next.sky, clamp((into - 0.6) / 0.4, 0, 1));
      ctx.fillRect(0, 0, W, H);
      for (const L of stars) {
        const off = ((-cam.y * k * L.par) % H + H) % H;
        for (const p of L.pts) {
          ctx.fillStyle = `rgba(220, 230, 255, ${p.a})`;
          ctx.fillRect(Math.round(p.x * W), Math.round((p.y * H + off) % H), p.s, p.s);
        }
      }
    }

    function body(b, s, x, y) {
      if (b.kind === 'planet') Art.drawPlanet(ctx, b.art, STYLE, { x, y });
      else if (b.kind === 'moon') ArtBodies.drawMoon(ctx, b.art, STYLE, { x, y });
      else Art.drawAsteroid(ctx, b.art, STYLE, { x, y, spin: s.t * 0.3 + b.seed });
    }

    function rings(s, b, x, y, ring) {
      const sh = s.ship, held = (sh.mode === 'orbit' || sh.mode === 'decay') && sh.body === b;
      const lw = 1.5 / k;
      if (held) {
        const f = sh.mode === 'decay' ? 0 : clamp(sh.hold / sh.holdMax, 0, 1);
        ctx.strokeStyle = U.rgba(INK, 0.18); ctx.lineWidth = lw;
        ctx.beginPath(); ctx.arc(x, y, ring, 0, TAU); ctx.stroke();
        ctx.strokeStyle = f < 0.3 ? (Math.floor(s.t * 8) % 2 ? BAD : WARN) : INK;
        ctx.lineWidth = 3 / k;
        ctx.beginPath(); ctx.arc(x, y, ring, -Math.PI / 2, -Math.PI / 2 + TAU * f); ctx.stroke();
        return;
      }
      if (b.n <= s.height) return; // below: done with
      // The Perigee band: the low part of the ring, where a catch counts double.
      const low = b.r + (ring - b.r) * Config.FLIGHT.perigee;
      const next = b.n === s.height + 1;
      ctx.fillStyle = U.rgba(WARN, next ? 0.1 : 0.05);
      ctx.beginPath(); ctx.arc(x, y, low, 0, TAU); ctx.arc(x, y, b.r, 0, TAU, true); ctx.fill();
      ctx.strokeStyle = U.rgba(WARN, next ? 0.6 : 0.3); ctx.lineWidth = lw;
      ctx.beginPath(); ctx.arc(x, y, low, 0, TAU); ctx.stroke();
      ctx.strokeStyle = U.rgba(INK, b.n === s.height + 1 ? 0.55 : 0.3); ctx.lineWidth = lw;
      ctx.setLineDash([6 / k, 6 / k]);
      ctx.beginPath(); ctx.arc(x, y, ring, s.t * 0.15, s.t * 0.15 + TAU); ctx.stroke();
      ctx.setLineDash([]);
    }

    function pickups(s, top, bottom) {
      for (const m of s.world.motes) {
        if (m.y < top || m.y > bottom || s.taken.has(m.id)) continue;
        const p = 1 + 0.25 * Math.sin(s.t * 5 + m.id);
        ctx.fillStyle = U.rgba(SCRAP, 0.25);
        ctx.beginPath(); ctx.arc(m.x, m.y, 5 * p, 0, TAU); ctx.fill();
        ctx.fillStyle = SCRAP;
        ctx.fillRect(m.x - 1.6, m.y - 1.6, 3.2, 3.2);
      }
      for (const p of s.world.pods) {
        if (p.y < top || p.y > bottom || s.taken.has(p.id)) continue;
        const c = RARITY[p.rarity], a = s.t * 1.5 + p.id;
        ctx.save(); ctx.translate(p.x, p.y);
        ctx.fillStyle = U.rgba(c, 0.22);
        ctx.beginPath(); ctx.arc(0, 0, 11 + Math.sin(s.t * 4) * 1.5, 0, TAU); ctx.fill();
        ctx.rotate(a);
        ctx.fillStyle = c; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1 / k;
        ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(6, 0); ctx.lineTo(0, 6); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      for (const r of s.world.rocks) {
        if (r.y < top || r.y > bottom || s.smashed.has(r.id)) continue;
        const p = World.rockPos(r, s.t);
        ctx.fillStyle = U.rgba(BAD, 0.16 + 0.06 * Math.sin(s.t * 6 + r.id));
        ctx.beginPath(); ctx.arc(p.x, p.y, r.r + Config.FLIGHT.shipR, 0, TAU); ctx.fill();
        Art.drawAsteroid(ctx, r.art, STYLE, { x: p.x, y: p.y, spin: s.t * 0.9 + r.id });
      }
    }

    function line(pv) {
      if (!pv || pv.pts.length < 2) return;
      const c = pv.end === 'catch' ? INK : pv.end ? BAD : DIM;
      ctx.fillStyle = c;
      const n = pv.pts.length;
      for (let i = 4; i < n; i += 4) {
        const p = pv.pts[i], a = 0.9 * (1 - i / n) + 0.15;
        ctx.globalAlpha = a;
        ctx.fillRect(p.x - 1.4, p.y - 1.4, 2.8, 2.8);
      }
      ctx.globalAlpha = 1;
      if (pv.end && pv.end !== 'catch') {
        const p = pv.pts[n - 1];
        ctx.strokeStyle = BAD; ctx.lineWidth = 2 / k;
        ctx.beginPath(); ctx.moveTo(p.x - 5, p.y - 5); ctx.lineTo(p.x + 5, p.y + 5); ctx.moveTo(p.x + 5, p.y - 5); ctx.lineTo(p.x - 5, p.y + 5); ctx.stroke();
      }
    }

    function drawShip(s, time) {
      const sh = s.ship;
      if (sh.mode === 'lost') return;
      const p = Run.shipPos(s);
      for (let i = 1; i < trail.length; i++) {
        ctx.strokeStyle = U.rgba(INK, (i / trail.length) * 0.5);
        ctx.lineWidth = (i / trail.length) * 3;
        ctx.beginPath(); ctx.moveTo(trail[i - 1].x, trail[i - 1].y); ctx.lineTo(trail[i].x, trail[i].y); ctx.stroke();
      }
      if (!ship) return;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(SHIP_SCALE, SHIP_SCALE);
      Art.drawAsset(ctx, ship, STYLE, { angle: p.angle, t: time, thrust: sh.mode === 'flight' ? 0.9 : 0.3 });
      ctx.restore();
    }

    function effects(dt) {
      for (const p of sparks) {
        p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96;
        ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
      }
      ctx.globalAlpha = 1;
      sparks = sparks.filter((p) => p.t < p.life);
    }
    // Words over the world, drawn in screen space so they stay sharp.
    function wordsOver(dt, toScreen) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const w of texts) {
        w.t += dt;
        const f = w.t / w.life, { x, y } = toScreen(w.x, w.y - 30 * f);
        ctx.globalAlpha = clamp(1.4 - f * 1.4, 0, 1);
        ctx.font = `700 ${w.big ? 22 : 15}px 'B612', system-ui, sans-serif`;
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(5, 6, 10, 0.8)';
        ctx.strokeText(w.text, x, y);
        ctx.fillStyle = w.color;
        ctx.fillText(w.text, x, y);
      }
      ctx.globalAlpha = 1;
      texts = texts.filter((w) => w.t < w.life);
    }

    function frame(s, dt, { preview = null, time = 0 } = {}) {
      Art.beginFrame();
      cam.y += (want(s) - cam.y) * (1 - Math.exp(-dt * 3.2));
      cam.shake = Math.max(0, cam.shake - dt * 30);
      const sx = (Math.random() - 0.5) * cam.shake, sy = (Math.random() - 0.5) * cam.shake;
      const sh = s.ship;
      if (sh.mode !== 'lost') { trail.push({ x: sh.x, y: sh.y }); if (trail.length > 22) trail.shift(); }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sky(s);
      // World units, the camera's y at the screen's middle.
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 + sx), dpr * (H / 2 + sy - cam.y * k));
      const half = H / 2 / k, top = cam.y - half - 80, bottom = cam.y + half + 80;
      const B = s.world.bodies;
      for (let i = Math.max(0, s.height - 4); i < B.length && i <= s.height + 6; i++) {
        const b = B[i];
        if (b.y + b.ring < top || b.y - b.ring > bottom) continue;
        const p = World.pos(b, s.t), ring = World.ringOf(b, s.lens);
        rings(s, b, p.x, p.y, ring);
        body(b, s, p.x, p.y);
      }
      pickups(s, top, bottom);
      line(preview);
      drawShip(s, time);
      effects(dt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      wordsOver(dt, (x, y) => ({ x: W / 2 + x * k, y: H / 2 + (y - cam.y) * k }));
    }

    return { resize, paint, frame, burst, words, shake, reset, get scale() { return k; } };
  }

  return { create };
})();

export { Draw };
