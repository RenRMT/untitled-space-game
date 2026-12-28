// Parallax's drawings (parallax/README.md): everything the galaxy holds in the Line art, each drawn once onto a
// canvas of its own and kept, so the map can scale and turn it every frame.
//
//   Plates.create(world) -> plates
//     plates.frame()                          a new frame: at most a couple of new drawings are made in one
//     plates.ship(ship) -> canvas | null      nose to the right; null: not drawn yet, come back next frame
//     plates.place(place, px) -> canvas | null    a deep-space site (or a system's star) about px across
//     plates.thing(place, finding, now?) -> canvas | null    one finding
//     plates.img(canvas maker, size, cls) ... plates.thumb(place, finding, size), plates.shipThumb(ship, size),
//       plates.placeThumb(place, size), plates.roleThumb(role, size), plates.face(ship, size) -> <canvas> for the panels
//     plates.plate(place, found, w, h) -> <canvas>     a system or a site as its page in the atlas has it
//     plates.ground(finding, w, h) -> <canvas> | null  a strip of a planet's or moon's surface
// ES module (`Plates`); needs a browser.

import { ArtBlueprints } from '../../src/art/blueprints.js';
import { ArtBodies } from '../../src/art/bodies.js';
import { ArtCrew } from '../../src/art/crew.js';
import { ArtCulture } from '../../src/art/culture.js';
import { ArtPortraits } from '../../src/art/portraits.js';
import { Art } from '../../src/art/render.js';
import { ArtSites } from '../../src/art/sites.js';
import { ArtSurface } from '../../src/art/surface.js';
import { TAU } from '../../src/core/math.js';
import { mulberry32 } from '../../src/core/rng.js';
import { Config } from './config.js';

const Plates = (() => {
  const STYLE = 'line', INK = '#7df9ff', SKY = '#05060a';
  const KEEP = 150; // drawings kept
  const PER_FRAME = 2; // new ones made in a frame

  function create(world) {
    const cultures = ArtCulture.forGalaxy(world.galaxy);
    const byName = { wedge: cultures.of(0), block: cultures.of(1), shard: cultures.of(2), android: cultures.of(3), drifter: cultures.pirates, alien: cultures.alien };
    const kept = new Map();
    let left = PER_FRAME;

    function make(px, draw, h = px) {
      const c = document.createElement('canvas');
      c.width = Math.round(px); c.height = Math.round(h);
      const g = c.getContext('2d');
      g.translate(c.width / 2, c.height / 2);
      draw(g, c.width, c.height);
      return c;
    }
    // now: draw it whatever the frame has spent (the panels).
    function get(key, px, draw, now) {
      const had = kept.get(key);
      if (had) { kept.delete(key); kept.set(key, had); return had; }
      if (!now && left <= 0) return null;
      left--;
      const c = make(px, draw);
      kept.set(key, c);
      if (kept.size > KEEP) kept.delete(kept.keys().next().value);
      return c;
    }

    // ---------- What is drawn, each about (0, 0) in S px ----------
    const asset = (bp) => (g, S) => { const k = (S * 0.47) / (bp.radius || 100); g.scale(k, k); Art.drawAsset(g, bp, STYLE, { angle: 0, t: 0, force: true }); };
    const star = (st) => (g, S) => Art.drawStar(g, { ...st, r: S * 0.24, x: 0, y: 0 }, STYLE, { t: 0, force: true });
    const planet = (p) => (g, S) => { const k = (S * (p.ring ? 0.23 : 0.44)) / p.r; g.scale(k, k); Art.drawPlanet(g, { ...p, x: 0, y: 0 }, STYLE, { force: true }); };
    const moon = (m) => (g, S) => { const k = (S * 0.44) / m.r; g.scale(k, k); ArtBodies.drawMoon(g, { ...m, x: 0, y: 0 }, STYLE, { force: true }); };
    const nebula = (n) => (g, S) => { g.scale(S / 128, S / 128); ArtBodies.drawNebula(g, { type: n.type, seed: n.seed, x: -60, y: -60, w: 120, h: 120, scale: 60 }, STYLE, { texel: 2, force: true }); };
    const belt = (b) => (g, S) => {
      const r = mulberry32(b.seed), types = Art.ASTEROID_TYPES;
      for (let i = 0; i < 7; i++) {
        const a = -0.75 + i * 0.22, R = S * 0.62, rr = S * (0.05 + r() * 0.075);
        Art.drawAsteroid(g, { type: types[Math.floor(r() * types.length)], r: rr, seed: Math.floor(r() * 1e6), x: 0, y: 0 }, STYLE, { x: Math.sin(a) * R + (r() - 0.5) * S * 0.08, y: S * 0.36 - Math.cos(a) * R * 0.62 + (r() - 0.5) * S * 0.14, force: true });
      }
    };
    // The few kinds the shared art has no drawing for: crowds of stars.
    function crowd(g, S, site) {
      const r = mulberry32(site.seed), stream = site.kind === 'stellar-stream', core = site.kind === 'nuclear-cluster';
      const color = stream ? '201, 184, 255' : core ? '255, 226, 168' : '216, 208, 255';
      for (let i = 0; i < (core ? 420 : 260); i++) {
        let x, y;
        if (stream) { const u = r() * 2 - 1; x = u * S * 0.46; y = (0.35 * u * u - 0.12) * S + (r() - 0.5) * S * 0.09; } else {
          const a = r() * TAU, d = r() ** (core ? 1.7 : 1.2) * S * 0.46, bend = core ? 0 : d / S * 5;
          x = Math.cos(a) * d; y = Math.sin(a) * d * (core ? 1 : 0.55);
          if (!core && i % 3) { const arm = (i % 2) * Math.PI + bend + (r() - 0.5) * 0.7; x = Math.cos(arm) * d; y = Math.sin(arm) * d * 0.55; }
        }
        g.fillStyle = `rgba(${color}, ${0.3 + r() * 0.7})`;
        const s = S * (r() < 0.06 ? 0.012 : 0.006);
        g.beginPath(); g.arc(x, y, Math.max(0.5, s), 0, TAU); g.fill();
      }
    }
    const site = (si) => (g, S) => {
      if (!ArtSites.KINDS[si.kind]) { crowd(g, S, si); return; }
      const k = (S * 0.44) / si.r;
      g.scale(k, k);
      ArtSites.draw(g, si, STYLE, { force: true });
    };
    // A world under way: the planet, in a ring of engines.
    const woken = (key) => (g, S) => {
      const p = world.byKey.get(key);
      g.save(); site(p.site)(g, S * 0.86); g.restore();
      g.strokeStyle = '#4fd8ff'; g.lineWidth = S * 0.012;
      g.beginPath(); g.ellipse(0, 0, S * 0.13, S * 0.4, 0, 0, TAU); g.stroke();
      for (const y of [-0.34, -0.17, 0, 0.17, 0.34]) { const x = -S * 0.13 * Math.sqrt(Math.max(0, 1 - (y / 0.4) ** 2)); g.fillStyle = SKY; g.fillRect(x - S * 0.09, y * S - S * 0.03, S * 0.09, S * 0.06); g.strokeRect(x - S * 0.09, y * S - S * 0.03, S * 0.09, S * 0.06); }
    };

    const shipArt = (ship) => (ship.role === 'world' ? woken(ship.planet) : asset(ArtBlueprints.create(Config.ROLES[ship.role].art, byName[Config.ROLES[ship.role].culture], ship.seed)));
    const station = (f) => ArtBlueprints.create(f.ref.size === 'major' ? 'station-major' : 'station-minor', byName[f.culture], f.ref.seed);
    function thingArt(p, f) {
      switch (f.k) {
        case 'star': return star(f.ref);
        case 'planet': return planet(f.ref);
        case 'moon': return moon(f.ref);
        case 'station': return asset(station(f));
        case 'belt': return belt(f.ref);
        case 'nebula': return nebula(f.ref);
        case 'wreck': return asset(ArtBlueprints.create(f.ref.type, cultures.of(f.wculture), f.ref.seed));
        default: return site(p.site);
      }
    }
    const placeArt = (p) => (p.kind === 'system' ? star(world.galaxy.systems[p.system].star) : site(p.site));

    const ship = (x) => get(`ship${x.id}`, x.role === 'world' ? 192 : 96, shipArt(x));
    const place = (p, px) => { const big = px > 110; return get(`${p.key}${big ? '+' : ''}`, big ? 420 : 120, placeArt(p)) || kept.get(p.key) || null; };
    const thing = (p, f, now) => get(`${p.key}/${f.k === 'fact' ? 'f' : f.id}`, 120, thingArt(p, f), now);

    // ---------- For the panels ----------
    const DPR = () => Math.min(2, window.devicePixelRatio || 1);
    function el(src, w, h = w, cls = 'px-thumb') {
      const c = make(w * DPR(), (g, W, H) => { const k = Math.min(W / src.width, H / src.height); g.drawImage(src, (-src.width * k) / 2, (-src.height * k) / 2, src.width * k, src.height * k); }, h * DPR());
      c.className = cls; c.style.width = `${w}px`; c.style.height = `${h}px`;
      c.setAttribute('aria-hidden', 'true');
      return c;
    }
    const thumb = (p, f, size = 48) => el(thing(p, f, true), size);
    const shipThumb = (x, size = 44) => el(get(`ship${x.id}`, x.role === 'world' ? 192 : 96, shipArt(x), true), size);
    const roleThumb = (role, size = 48) => el(get(`role${role}`, 120, asset(ArtBlueprints.create(Config.ROLES[role].art, byName[Config.ROLES[role].culture], 4711)), true), size);
    const placeThumb = (p, size = 48) => el(get(p.key, 120, placeArt(p), true), size);
    function face(x, size = 52) {
      const culture = Config.ROLES[x.role].culture;
      return el(get(`face${x.captain.seed}`, 160, (g, S) => { g.fillStyle = '#0b0e14'; g.fillRect(-S / 2, -S / 2, S, S); g.scale(S / 100, S / 100); ArtPortraits.draw(g, ArtCrew.create(x.captain.seed, byName[culture]), STYLE, { texel: 2 }); }, true), size, size, 'px-face');
    }

    // A page of the atlas. A system: its star at the top, its planets down the page in order, each on its orbit's
    // arc with its moons and stations beside it, what isn't found yet dashed. A site: its drawing, large.
    function plate(p, found, w, h) {
      const k = DPR();
      const c = make(w * k, (g) => {
        g.scale(k, k); g.translate(-w / 2, -h / 2);
        if (p.kind !== 'system') {
          const S = Math.min(w, h) * 0.98, art = make(S * k, site(p.site));
          g.globalAlpha = 0.25 + 0.75 * (found / p.findings.length);
          g.drawImage(art, (w - S) / 2, (h - S) / 2, S, S);
          return;
        }
        const has = (f) => f.id < found, F = p.findings, planets = F.filter((f) => f.k === 'planet'), sx = w * 0.5, sy = -h * 0.02, first = h * 0.27, gap = (h * 0.93 - first) / Math.max(1, planets.length - 0.4);
        for (const f of F.filter((x) => x.k === 'nebula' && has(x))) { g.globalAlpha = 0.6; g.drawImage(make(h * 0.7 * k, nebula(f.ref)), w * (f.id % 2 ? 0.02 : 0.45), h * 0.34, h * 0.6, h * 0.6); g.globalAlpha = 1; }
        const sun = make(h * 0.62 * k, star(F[0].ref));
        g.drawImage(sun, sx - h * 0.31, sy - h * 0.31, h * 0.62, h * 0.62);
        // Planets alternate sides, so there is room for their moons.
        const at = new Map();
        const mark = (x, y, r) => { g.strokeStyle = 'rgba(125, 249, 255, 0.35)'; g.lineWidth = 1; g.setLineDash([2, 3]); g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); g.setLineDash([]); };
        planets.forEach((f, i) => {
          const R = first + gap * i, a = Math.PI / 2 + (i % 2 ? 1 : -1) * Math.min(0.62, (w * (0.13 + 0.05 * (i % 3))) / R), x = sx + Math.cos(a) * R, y = sy + Math.sin(a) * R;
          g.strokeStyle = has(f) ? 'rgba(125, 249, 255, 0.3)' : 'rgba(125, 249, 255, 0.14)'; g.lineWidth = 1; g.setLineDash(has(f) ? [] : [2, 5]);
          g.beginPath(); g.arc(sx, sy, R, 0.05, Math.PI - 0.05); g.stroke(); g.setLineDash([]);
          const S = Math.min(gap * 0.95, 26 + f.ref.r * 0.09);
          at.set(f.ref.id, { x, y, S, n: 0, side: i % 2 ? -1 : 1 });
          if (has(f)) g.drawImage(make(S * (f.ref.ring ? 1.7 : 1) * k, planet(f.ref)), x - (S * (f.ref.ring ? 1.7 : 1)) / 2, y - (S * (f.ref.ring ? 1.7 : 1)) / 2, S * (f.ref.ring ? 1.7 : 1), S * (f.ref.ring ? 1.7 : 1)); else mark(x, y, S * 0.4);
        });
        const beside = (o, S) => { const x = o.x - o.side * (o.S * 0.75 + 14 + o.n * 21), y = o.y + (o.n % 2 ? 5 : -5); o.n++; return [x - S / 2, y - S / 2]; };
        let loose = 0;
        for (const f of F) {
          if (f.k === 'moon') { const o = at.get(f.ref.parent), [x, y] = beside(o, 13); if (has(f)) g.drawImage(make(13 * k, moon(f.ref)), x, y, 13, 13); else mark(x + 6, y + 6, 4); } else if (f.k === 'station' || f.k === 'wreck') {
            if (!has(f)) continue;
            const o = f.k === 'station' && f.ref.planet !== undefined ? at.get(f.ref.planet) : null, S = f.ref.size === 'major' ? 26 : 20;
            const [x, y] = o ? beside(o, S) : [(loose % 2 ? w - 34 : 10), h * 0.16 + Math.floor(loose / 2) * 34];
            if (!o) loose++;
            g.drawImage(make(S * k, thingArt(p, f)), x, y, S, S);
          } else if (f.k === 'belt' && has(f)) {
            const R = first + gap * 1.5, r = mulberry32(f.ref.seed);
            g.fillStyle = 'rgba(178, 157, 132, 0.8)';
            for (let i = 0; i < 70; i++) { const a = 0.1 + r() * (Math.PI - 0.2), q = R + (r() - 0.5) * 9; g.fillRect(sx + Math.cos(a) * q, sy + Math.sin(a) * q, 1.4, 1.4); }
          }
        }
      }, h * k);
      c.className = 'px-plate'; c.style.width = `${w}px`; c.style.height = `${h}px`;
      c.setAttribute('role', 'img'); c.setAttribute('aria-label', p.name);
      return c;
    }

    function ground(f, w, h) {
      if (f.k !== 'planet' && f.k !== 'moon') return null;
      const src = get(`ground${f.ref.seed}${f.ref.type}`, 1, () => {}, true);
      if (!src.done) {
        const W = ArtSurface.generate(f.k === 'moon' ? ArtSurface.moonSurface(f.ref.type) : f.ref.type, f.ref.seed, { w: 8, h: 4, cover: 0.35 }), im = ArtSurface.render(W, STYLE, { dpr: 1 });
        const k = Math.max(w / im.w, h / im.h);
        src.done = make(w * 1.5, (g) => { g.scale(1.5, 1.5); g.fillStyle = SKY; g.fillRect(-w / 2, -h / 2, w, h); g.drawImage(im.canvas, (-im.w * k) / 2, (-im.h * k) / 2, im.w * k, im.h * k); }, h * 1.5);
      }
      return el(src.done, w, h, 'px-ground');
    }

    return { frame() { left = PER_FRAME; }, ship, place, thing, thumb, shipThumb, roleThumb, placeThumb, face, plate, ground, el };
  }

  return { create, INK, SKY };
})();

export { Plates };
