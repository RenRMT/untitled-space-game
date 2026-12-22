// Blueshift's view (blueshift/README.md): a run drawn on one canvas in the Low-poly style. Ships, bosses,
// turrets, wrecks, rocks, planets and nebulae are the repo's own procedural art (src/art), each sector's
// enemies in its culture's design; bullets, gems and sparks are small facets made here once and
// stamped, so a full screen of them stays cheap on a phone.
//
//   const d = Draw.create(canvas)
//   d.resize() -> h                  fit the window; the field's height in world units (FIELD.minH to maxH)
//   d.paint(id)                      the ship's colours (Config.PAINTS)
//   d.reset(run)                     a new run: effects cleared
//   d.frame(run, dt, { time, slow }) draw it as it is; dt moves the sky and the effects
//   d.toWorld(px, py) -> { x, y }, d.scale    screen pixels to the field
//   d.explode(x, y, size, color), d.wreck(kill), d.spark(x, y, color), d.ring(x, y, color, r)
//   d.words(x, y, text, color, big?), d.shake(n), d.flash(color, a), d.calm (true: no shake, no flash)
//   Draw.icon(crate, px) -> url      a crate's picture for the HUD
// ES module (`Draw`); needs a browser.

import { ArtBlueprints } from '../../src/art/blueprints.js';
import { ArtBodies } from '../../src/art/bodies.js';
import { ArtCulture } from '../../src/art/culture.js';
import { ItemIcons } from '../../src/art/icons.js';
import { Art } from '../../src/art/render.js';
import { ArtTurrets } from '../../src/art/turrets.js';
import { ArtUtil } from '../../src/art/util.js';
import { Display } from '../../src/core/display.js';
import { clamp, TAU } from '../../src/core/math.js';
import { mulberry32 } from '../../src/core/rng.js';
import { Config } from './config.js';

const Draw = (() => {
  const STYLE = 'lowpoly', U = ArtUtil, { FIELD, ENEMIES, WEAPONS, CRATES } = Config, DOWN = Math.PI / 2;
  const SHIP = 1.25; // the ship's blueprint (31 units nose to tail) in the field
  // Building a ship's sprite for one heading takes most of a phone's frame, so there are fewer headings
  // than the main game has, and one is built every BUILD frames at most; until then the nearest stands in.
  const TURNS = 16, BUILD = 3;
  Art.config.buckets = TURNS;
  const SPARKS = 240; // at most, so a chain of explosions can't slow a phone
  const SHOT = { cannon: ['#ffe9a8', 5, 17], laser: ['#ff8a9c', 4, 30], plasma: ['#d3a2ff', 15, 19], missile: ['#ffd0a0', 6, 13] };
  const BULLETS = ['#ff3d7a', '#ff4a2a', '#e45bff']; // aimed, spread, rings: one look for each way to come, none near the gems' gold or green

  const cultures = {};
  function culture(id, accent = '#9aa4b8') {
    if (id === 'legacy') return ArtCulture.legacy;
    return (cultures[id] ||= id === 'android' || id === 'alien' ? ArtCulture.xeno(7)[id]
      : id === 'kitbash' ? ArtCulture.kitbash(ArtCulture.HUMAN.map((l, i) => ArtCulture.create(l, 11 + i, accent)), 23, accent)
        : ArtCulture.create(id, 7, accent));
  }
  const prints = new Map();
  const keep = (key, make) => { if (!prints.has(key)) prints.set(key, make()); return prints.get(key); };
  const print = (type, c, seed) => keep(`${type}|${c.lineage}|${seed}`, () => (type === 'turret' ? ArtTurrets.create('gun', c, seed) : ArtBlueprints.create(type, c, seed)));
  const wreckOf = (type, c, seed) => keep(`w|${type}|${c.lineage}|${seed}`, () => ArtBlueprints.wreck(print(type, c, seed), seed + 1));
  // Two looks of each ship, so a formation isn't a row of clones and the sprite cache stays small.
  const look = (e) => 1 + (e.seed % 2);

  // A small sprite painted once: draw(ctx) in world units, w by h.
  function stamp(w, h, k, draw) {
    const cv = document.createElement('canvas'), pad = 2;
    cv.width = Math.ceil((w + pad * 2) * k); cv.height = Math.ceil((h + pad * 2) * k);
    const c = cv.getContext('2d');
    c.setTransform(k, 0, 0, k, cv.width / 2, cv.height / 2);
    draw(c);
    return { cv, w: cv.width / k, h: cv.height / k };
  }
  const poly = (c, pts, fill) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fillStyle = fill; c.fill(); };
  // A faceted gem: its outline fanned from a point up and left of the middle, each face lit by where it looks.
  function gem(c, pts, color, core) {
    poly(c, pts.map(([x, y]) => [x * 1.22, y * 1.22]), '#0a0810');
    const top = [-0.12 * pts[0][0], 0];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length], a = Math.atan2(p[1] + q[1], p[0] + q[0]);
      const lit = Math.cos(a - (-DOWN - 0.65));
      poly(c, [p, q, top], lit > 0 ? U.mix(color, '#ffffff', lit * 0.5) : U.shade(color, 1 + lit * 0.4));
    });
    if (core) poly(c, pts.map(([x, y]) => [x * 0.42, y * 0.42]), core);
  }
  const ngon = (n, rx, ry, turn = 0) => Array.from({ length: n }, (_, i) => { const a = turn + (i / n) * TAU; return [Math.cos(a) * rx, Math.sin(a) * ry]; });

  function create(canvas) {
    const ctx = canvas.getContext('2d', { alpha: false });
    let W = 0, H = 0, dpr = 1, k = 1, left = 0, h = FIELD.h;
    let stamps = null, stampK = 0, ship = null, sky = null, nextSky = null, jobs = [], scroll = 0, lean = 0, lastX = 0;
    let made = -1, tick = 0; // the sector last prepared for; frames
    let sparks = [], bits = [], rings = [], texts = [], shaking = 0, flashing = null;
    const view = { calm: false };

    function resize() {
      dpr = Display.dpr();
      W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      // The field fills a phone's width; on a wide screen it is a column down the middle.
      k = Math.min(W / FIELD.w, H / FIELD.minH);
      h = clamp(H / k, FIELD.minH, FIELD.maxH);
      left = (W - FIELD.w * k) / 2;
      if (Math.abs(stampK - k * dpr) > 0.01) {
        stampK = k * dpr;
        stamps = {
          shots: Object.fromEntries(Object.entries(SHOT).map(([id, [c, w, l]]) => [id, stamp(w * 1.3, l * 1.3, stampK, (g) => {
            if (id === 'plasma') gem(g, ngon(6, w / 2, l / 2, DOWN), c, '#ffffff');
            else { poly(g, [[0, -l / 2], [-w / 2, 0], [0, l / 2]], U.mix(c, '#ffffff', 0.55)); poly(g, [[0, -l / 2], [w / 2, 0], [0, l / 2]], c); }
          })])),
          bullets: BULLETS.map((c, i) => stamp(16, 16, stampK, (g) => gem(g, i === 0 ? ngon(4, 6.4, 6.4) : i === 1 ? ngon(3, 7.2, 7.2) : ngon(6, 6.2, 6.2), c, '#fff6ea'))),
          gems: [stamp(12, 14, stampK, (g) => gem(g, ngon(4, 3.6, 5, DOWN), '#ffc64a')), stamp(20, 22, stampK, (g) => gem(g, ngon(6, 6, 7.6, DOWN), '#7dffb0'))],
        };
        made = -1;
      }
      return h;
    }
    const put = (s, x, y, a = 0) => {
      if (a) { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.drawImage(s.cv, -s.w / 2, -s.h / 2, s.w, s.h); ctx.restore(); } else ctx.drawImage(s.cv, x - s.w / 2, y - s.h / 2, s.w, s.h);
    };

    // ---------- The sky: a gradient, the sector's nebula and planet, stars, each slower the further off ----------
    const stars = [14, 34, 80].map((v, i) => { const r = mulberry32(31 + i); return { v, s: 0.9 + i * 0.55, pts: Array.from({ length: 46 - i * 13 }, () => [r() * FIELD.w, r(), 0.25 + r() * 0.55]) }; });
    function heavens(def) {
      const r = mulberry32(def.n * 77 + 5), cloudH = 760, q = 0.8; // the nebula once onto a canvas of its own, a little soft
      const cloud = document.createElement('canvas');
      cloud.width = FIELD.w * q; cloud.height = cloudH * q;
      const g = cloud.getContext('2d');
      g.scale(q, q);
      ArtBodies.drawNebula(g, { type: def.nebula, seed: 40 + def.n, x: -60, y: 0, w: FIELD.w + 120, h: cloudH, scale: 210 }, STYLE, { force: true });
      const R = 74 + r() * 34;
      return {
        n: def.n, cloud, cloudH, x: r() < 0.5 ? 60 : FIELD.w - 60, planet: { type: def.planet, r: R, seed: 11 + def.n * 7, ...(def.n % 2 ? { ring: true } : {}) },
      };
    }
    function drawSky(s, dt) {
      const def = s.def;
      if (!sky || sky.n !== def.n) sky = nextSky && nextSky.n === def.n ? nextSky : heavens(def);
      scroll += dt * (s.phase === 'clear' ? 3.2 : 1);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, def.sky[0]); g.addColorStop(1, def.sky[1]);
      ctx.fillStyle = g; ctx.fillRect(-20, -20, FIELD.w + 40, h + 40);
      const span = Math.max(h, sky.cloudH) + 160;
      ctx.globalAlpha = 0.5;
      ctx.drawImage(sky.cloud, 0, ((scroll * 9 + 420) % span) - sky.cloudH, FIELD.w, sky.cloudH);
      ctx.drawImage(sky.cloud, 0, ((scroll * 9 + 420) % span) - sky.cloudH + span, FIELD.w, sky.cloudH);
      ctx.globalAlpha = 1;
      const far = h + 420;
      Art.drawPlanet(ctx, sky.planet, STYLE, { x: sky.x, y: ((scroll * 13 + 330) % far) - 200 });
      // Dimmed, so nothing behind can be taken for something to dodge.
      ctx.fillStyle = U.rgba(def.sky[1], 0.42); ctx.fillRect(-20, -20, FIELD.w + 40, h + 40);
      ctx.fillStyle = '#dfe8ff';
      for (const L of stars) for (const [x, y, a] of L.pts) {
        ctx.globalAlpha = a;
        const len = L.s * (L.v > 60 ? 3.4 : 1);
        ctx.fillRect(x, (y * h + scroll * L.v) % h, L.s, len);
      }
      ctx.globalAlpha = 1;
    }

    // ---------- Things ----------
    function thing(bp, size, o, flash, seed = 0) {
      const u = size / bp.bodyRadius;
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.scale(u, u);
      Art.drawAsset(ctx, bp, STYLE, { angle: o.angle, t: o.t + seed, thrust: o.thrust ?? 0.5, spin: o.spin || 0 });
      if (flash > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.75; Art.drawAsset(ctx, bp, STYLE, { angle: o.angle, t: o.t + seed, spin: o.spin || 0 }); }
      ctx.restore();
    }
    // A faint light behind a ship, in its sector's colour, so the dark hulls stand off the sky.
    const glows = {};
    function glow(c) {
      if (glows[c]) return glows[c];
      const cv = document.createElement('canvas'), g = cv.getContext('2d');
      cv.width = cv.height = 64;
      const f = g.createRadialGradient(32, 32, 4, 32, 32, 32);
      f.addColorStop(0, U.rgba(c, 0.34)); f.addColorStop(0.6, U.rgba(c, 0.12)); f.addColorStop(1, U.rgba(c, 0));
      g.fillStyle = f; g.fillRect(0, 0, 64, 64);
      return (glows[c] = cv);
    }
    const rocks = new Map();
    const rockArt = (e) => { const key = `${e.seed}|${Math.round(e.size / 5)}`; if (!rocks.has(key)) rocks.set(key, { type: ['stony', 'carbon', 'metal', 'ice'][e.seed], r: Math.round(e.size / 5) * 5, seed: 3 + e.seed }); return rocks.get(key); };
    function enemy(s, e) {
      if (e.drop) { // what carries a crate shows it
        ctx.strokeStyle = U.rgba('#5fd77a', 0.55 + 0.3 * Math.sin(e.t * 8)); ctx.lineWidth = 2;
        ctx.beginPath(); ngon(6, e.size + 7, e.size + 7, e.t).forEach(([x, y], i) => (i ? ctx.lineTo(e.x + x, e.y + y) : ctx.moveTo(e.x + x, e.y + y))); ctx.closePath(); ctx.stroke();
      }
      if (e.aiming) { // where a dart is about to go
        ctx.strokeStyle = U.rgba('#ff4f6d', 0.3 + 0.3 * Math.sin(e.t * 30)); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(e.angle) * 900, e.y + Math.sin(e.angle) * 900); ctx.stroke();
      }
      if (e.kind === 'rock') {
        Art.drawAsteroid(ctx, rockArt(e), STYLE, { x: e.x, y: e.y, spin: e.t * (0.5 + e.seed * 0.2) });
        return;
      }
      const d = ENEMIES[e.kind], G = e.size * 1.7;
      ctx.drawImage(glow(s.def.accent), e.x - G, e.y - G, G * 2, G * 2);
      thing(print(d.type, culture(s.def.culture, s.def.accent), look(e)), e.size, { x: e.x, y: e.y, angle: e.angle, t: e.t, thrust: e.kind === 'turret' ? 0 : 0.6 }, e.flash, e.id);
      if (e.hp < e.max && e.max > 20) bar(e.x, e.y - e.size - 6, 34, e.hp / e.max);
    }
    function bar(x, y, w, f) {
      ctx.fillStyle = 'rgba(5, 6, 10, 0.7)'; ctx.fillRect(x - w / 2, y, w, 4);
      ctx.fillStyle = '#ff8a5a'; ctx.fillRect(x - w / 2 + 1, y + 1, (w - 2) * clamp(f, 0, 1), 2);
    }
    const bossArt = (def) => print(def.boss.type, culture(def.culture, def.accent), 1);
    function boss(s, b) {
      ctx.drawImage(glow(s.def.accent), b.x - b.size * 1.5, b.y - b.size * 1.5, b.size * 3, b.size * 3);
      const dying = b.hp / b.max < 0.25 ? 1 : 0;
      thing(bossArt(s.def), b.size, { x: b.x + dying * Math.sin(b.t * 50), y: b.y, angle: DOWN, t: b.t, spin: b.t * 0.35, thrust: 0.4 }, b.flash);
    }

    function player(s, time, dt) {
      const p = s.ship;
      if (s.over) return;
      const vx = dt > 0 ? (p.x - lastX) / dt : 0;
      lastX = p.x;
      lean += (clamp(vx / 500, -1, 1) * 0.3 - lean) * Math.min(1, dt * 12);
      if (p.safe > 0) {
        ctx.fillStyle = U.rgba('#7df9ff', 0.1 + 0.05 * Math.sin(time * 10)); ctx.strokeStyle = U.rgba('#7df9ff', clamp(p.safe, 0, 0.8)); ctx.lineWidth = 1.6;
        ctx.beginPath(); ngon(8, 29, 29, time).forEach(([x, y], i) => (i ? ctx.lineTo(p.x + x, p.y + y) : ctx.moveTo(p.x + x, p.y + y))); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.save();
      ctx.translate(p.x, p.y); ctx.scale(SHIP, SHIP);
      Art.drawAsset(ctx, ship, STYLE, { angle: -DOWN + lean, t: time, thrust: 0.9 });
      ctx.restore();
      if (p.cool > WEAPONS[s.weapon].every * 0.6 && s.phase !== 'clear') poly(ctx, [[p.x - 5, p.y - 22], [p.x, p.y - 34], [p.x + 5, p.y - 22]], U.rgba(WEAPONS[s.weapon].color, 0.75));
      // The part that can be hit.
      ctx.fillStyle = '#0a0810'; ctx.beginPath(); ctx.arc(p.x, p.y, 4.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, TAU); ctx.fill();
    }

    function beam(b) {
      if (b.warn > 0) {
        ctx.fillStyle = U.rgba('#ff4f6d', 0.1 + 0.08 * Math.sin(b.warn * 24)); ctx.fillRect(b.x - b.w / 2, 0, b.w, h);
        ctx.fillStyle = '#ff4f6d'; ctx.fillRect(b.x - 1, 0, 2, h);
        return;
      }
      const w = b.w * Math.min(1, b.live * 8);
      for (const [f, c] of [[1, '#b3203f'], [0.72, '#ff4f6d'], [0.34, '#ffe3d8']]) { ctx.fillStyle = c; ctx.fillRect(b.x - (w * f) / 2, 0, w * f, h); }
    }
    function crate(c) {
      const d = CRATES[c.kind], y = c.y + Math.sin(c.t * 3) * 3, hex = (r) => ngon(6, r, r, DOWN).map(([px, py]) => [c.x + px, y + py]);
      poly(ctx, hex(23 + Math.sin(c.t * 6)), U.rgba(d.color, 0.28));
      poly(ctx, hex(18.5), d.color); poly(ctx, hex(16), '#1b2028');
      const img = iconImage(c.kind, 26);
      ctx.drawImage(img, c.x - 13, y - 13, 26, 26);
      ctx.font = "700 10px 'Chakra Petch', sans-serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(5, 6, 10, 0.85)'; ctx.strokeText(d.label, c.x, y + 29); ctx.fillStyle = d.color; ctx.fillText(d.label, c.x, y + 29);
    }

    // ---------- Effects ----------
    // A burst of shards: flat triangles in two tones, spinning as they go.
    function explode(x, y, size, color) {
      const n = Math.min(26, 6 + size * 0.35);
      for (let i = 0; i < n && sparks.length < SPARKS; i++) {
        const a = Math.random() * TAU, v = (30 + Math.random() * 130) * (0.6 + size / 50);
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.35 + Math.random() * 0.5, r: 2 + Math.random() * (2 + size * 0.09), a, w: (Math.random() - 0.5) * 14, c: [color, '#ffb347', '#fff1d0', '#5a5f6a'][i % 4] });
      }
      ring(x, y, '#ffd9a0', size * 1.7);
    }
    const spark = (x, y, c) => { if (sparks.length < SPARKS) { const a = -DOWN + (Math.random() - 0.5) * 2.4, v = 50 + Math.random() * 90; sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.18 + Math.random() * 0.14, r: 2.2, a, w: 9, c }); } };
    const ring = (x, y, c, r) => rings.push({ x, y, c, r, t: 0 });
    function wreck(e, def) {
      if (ENEMIES[e.kind].wreck) bits.push({ bp: wreckOf(ENEMIES[e.kind].type, culture(def.culture, def.accent), look(e)), x: e.x, y: e.y, size: e.size, angle: e.angle, t: 0 });
    }
    const words = (x, y, text, c, big = false) => { if (texts.length > 9) texts.shift(); texts.push({ x: clamp(x, big ? 74 : 40, FIELD.w - (big ? 74 : 40)), y: Math.max(70, y), text, c, big, t: 0, life: big ? 1.2 : 0.7 }); };
    function effects(dt) {
      for (const p of sparks) {
        p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 2 * dt; p.vy *= 1 - 2 * dt; p.a += p.w * dt;
        const f = 1 - p.t / p.life, r = p.r * (0.4 + 0.6 * f), c = Math.cos(p.a) * r, q = Math.sin(p.a) * r;
        if (f <= 0) continue;
        ctx.globalAlpha = Math.min(1, f * 2);
        poly(ctx, [[p.x + c, p.y + q], [p.x - q, p.y + c], [p.x - c * 0.8 + q * 0.5, p.y - q * 0.8 - c * 0.5]], p.c);
      }
      sparks = sparks.filter((p) => p.t < p.life);
      for (const r of rings) {
        r.t += dt * 2.6;
        const f = 1 - r.t;
        if (f <= 0) continue;
        ctx.globalAlpha = f; ctx.strokeStyle = r.c; ctx.lineWidth = 1 + 5 * f;
        const R = r.r * (1 - f * f);
        ctx.beginPath(); ngon(10, R, R, r.r).forEach(([x, y], i) => (i ? ctx.lineTo(r.x + x, r.y + y) : ctx.moveTo(r.x + x, r.y + y))); ctx.closePath(); ctx.stroke();
      }
      rings = rings.filter((r) => r.t < 1);
      ctx.globalAlpha = 1;
    }
    function wrecks(dt) {
      for (const b of bits) {
        b.t += dt; b.y += 46 * dt;
        ctx.globalAlpha = clamp(1.6 - b.t, 0, 1);
        thing(b.bp, b.size, { x: b.x, y: b.y, angle: b.angle, t: b.t, thrust: 0 }, 0);
      }
      ctx.globalAlpha = 1;
      bits = bits.filter((b) => b.t < 1.6);
    }
    function wording(dt) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const w of texts) {
        w.t += dt;
        const f = w.t / w.life, y = w.y - 26 * f;
        ctx.globalAlpha = clamp(2 - f * 2, 0, 1);
        ctx.font = `700 ${w.big ? 19 : 12}px 'Chakra Petch', sans-serif`;
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(5, 6, 10, 0.8)'; ctx.strokeText(w.text, w.x, y);
        ctx.fillStyle = w.c; ctx.fillText(w.text, w.x, y);
      }
      ctx.globalAlpha = 1;
      texts = texts.filter((w) => w.t < w.life);
    }

    // Sprites a sector will need, built one at a time before it opens (behind the title, or while the last
    // one's results show), so nothing hitches when it appears:
    // each ship nose down, the boss, the wrecks, then the drones and fighters at every heading (they fly
    // the curves).
    function prepare(def) {
      const c = culture(def.culture, def.accent), off = document.createElement('canvas').getContext('2d');
      const warm = (bp, size, angle = DOWN) => { const u = size / bp.bodyRadius; off.setTransform(k * dpr * u, 0, 0, k * dpr * u, 0, 0); Art.drawAsset(off, bp, STYLE, { angle, force: true }); };
      const list = [() => { if (!sky || sky.n !== def.n) nextSky = heavens(def); }];
      for (const seed of [1, 2]) for (const d of Object.values(ENEMIES)) if (d.type !== 'rock') list.push(() => warm(print(d.type, c, seed), d.size));
      list.push(() => warm(bossArt(def), def.boss.size));
      for (const seed of [1, 2]) for (const d of Object.values(ENEMIES)) if (d.wreck) list.push(() => warm(wreckOf(d.type, c, seed), d.size));
      for (const id of ['drone', 'fighter']) for (let i = 0; i < TURNS; i++) for (const seed of [1, 2]) list.push(() => warm(print(ENEMIES[id].type, c, seed), ENEMIES[id].size, (i / TURNS) * TAU));
      jobs = list;
    }

    function frame(s, dt, { time = 0, slow = 0 } = {}) {
      Art.beginFrame();
      const coming = s.phase === 'clear' ? s.sector + 1 : s.sector;
      if (made !== coming) { made = coming; prepare(Config.sectorAt(coming)); }
      const build = ++tick % BUILD === 0;
      if (build && jobs.length) jobs.shift()();
      Art.config.buildBudgetMs = build && !jobs.length ? 1 : 0;
      shaking = Math.max(0, shaking - dt * 26);
      const j = view.calm ? 0 : shaking, sx = (Math.random() - 0.5) * j, sy = (Math.random() - 0.5) * j;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#05060a'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.beginPath(); ctx.rect(left * dpr, 0, FIELD.w * k * dpr, canvas.height); ctx.clip();
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (left + sx), dpr * sy);
      drawSky(s, dt);
      wrecks(dt);
      for (const b of s.beams) beam(b);
      for (const e of s.enemies) if (e.y > -70) enemy(s, e);
      if (s.boss) boss(s, s.boss);
      for (const g of s.gems) put(stamps.gems[g.v > 1 ? 1 : 0], g.x, g.y);
      for (const c of s.crates) crate(c);
      for (const b of s.shots) put(stamps.shots[b.kind], b.x, b.y, b.kind === 'plasma' || !b.vx ? 0 : Math.atan2(b.vy, b.vx) + DOWN);
      player(s, time, dt);
      effects(dt);
      // Last, over everything: what must be seen to be dodged.
      for (const b of s.bullets) put(stamps.bullets[b.kind], b.x, b.y, b.kind === 1 ? Math.atan2(b.vy, b.vx) : 0);
      wording(dt);
      if (slow > 0.01) { ctx.fillStyle = `rgba(20, 60, 90, ${0.22 * slow})`; ctx.fillRect(-20, -20, FIELD.w + 40, h + 40); }
      if (flashing) {
        flashing.a -= dt * 1.8;
        if (flashing.a <= 0) flashing = null; else { ctx.fillStyle = U.rgba(flashing.c, view.calm ? flashing.a * 0.25 : flashing.a); ctx.fillRect(-20, -20, FIELD.w + 40, h + 40); }
      }
      ctx.restore();
    }

    return Object.assign(view, {
      resize, frame, explode, spark, ring, wreck, words,
      paint(id) { ship = ArtBlueprints.playerShip(culture(id, '#7df9ff')); },
      reset(s) { sparks = []; bits = []; rings = []; texts = []; shaking = 0; flashing = null; lean = 0; lastX = s.ship.x; },
      shake(n) { shaking = Math.max(shaking, n); },
      flash(c, a = 0.5) { flashing = { c, a }; },
      toWorld: (px, py) => ({ x: (px - left) / k, y: py / k }),
      get scale() { return k; }, get left() { return left; },
    });
  }

  // ---------- Crates' pictures: the repo's equipment, and its gun turret for the cannon ----------
  const pictures = new Map();
  function iconImage(id, px) {
    const art = CRATES[id].art;
    if (art !== 'gun') return ItemIcons.image(art, STYLE, px);
    const key = `${px}|${window.devicePixelRatio}`;
    if (!pictures.has(key)) {
      const q = Math.min(window.devicePixelRatio || 1, 3), cv = document.createElement('canvas');
      cv.width = cv.height = Math.round(px * q);
      const g = cv.getContext('2d'), bp = print('turret', culture('wedge', '#ffcf5a'), 1), u = (cv.width / 2) * 0.95 / bp.bodyRadius;
      g.setTransform(u, 0, 0, u, cv.width / 2, cv.height / 2);
      Art.drawAsset(g, bp, STYLE, { angle: -DOWN, t: 0.4, keep: false });
      pictures.set(key, cv);
    }
    return pictures.get(key);
  }
  const icon = (id, px) => iconImage(id, px).toDataURL();

  return { create, icon };
})();

export { Draw };
