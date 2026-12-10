// Perigee's world (notes/perigee.md): the bodies of a climb, one above the other, and what floats
// between them (scrap, cache pods, drifting rocks), generated from the run's seed as the climb goes
// up, so the same seed always gives the same climb (the Daily is the day's seed for everyone).
// World units: x across (0 the middle of the screen, Config.WORLD.width across), y down as on a
// canvas, so the climb goes towards -y.
//
//   const w = World.create(seed)
//   w.ensure(n)                generate up to body n (and everything below it)
//   w.bodies[n]                { n, kind: 'planet' | 'moon' | 'asteroid', type, x0, y, r, ring, hold,
//                                swing: { amp, w, ph } | null, seed, zone (index), lap, art }
//   w.motes                    [{ id, x, y, gap }]  scrap: 1 each
//   w.pods                     [{ id, x, y, gap, rarity }]  a cache: Config.POD_VALUE[rarity]
//   w.rocks                    [{ id, x0, y, vx, r, gap, art }]  drifting across the lanes; wrap at the sides
//   World.pos(body, t) -> { x, y }       where a body is at run time t (swinging side to side)
//   World.vel(body, t) -> { x, y }       how fast it is moving
//   World.rockPos(rock, t) -> { x, y }
//   World.ringOf(body, lens) -> radius   its capture ring with the Grav lens (Config.UPGRADES.lens)
// ES module (`World`); also runs in Node (the tests).

import { clamp, TAU } from '../core/math.js';
import { seeded, weightedPick } from '../core/rng.js';
import { Config } from './config.js';

const World = (() => {
  const { WORLD, LAP, RARITY_ODDS } = Config;
  const HALF = WORLD.width / 2;

  const pos = (b, t) => (b.swing ? { x: b.x0 + b.swing.amp * Math.sin(b.swing.w * t + b.swing.ph), y: b.y } : { x: b.x0, y: b.y });
  const vel = (b, t) => (b.swing ? { x: b.swing.amp * b.swing.w * Math.cos(b.swing.w * t + b.swing.ph), y: 0 } : { x: 0, y: 0 });
  const span = WORLD.width + 60; // rocks wrap across the screen and a little past it
  const rockPos = (k, t) => ({ x: ((((k.x0 + k.vx * t + span / 2) % span) + span) % span) - span / 2, y: k.y });
  const ringOf = (b, lens = 1) => b.r + (b.ring - b.r) * lens;

  // The body at the start of a climb: a terran world, wide ring, nothing moving.
  function first(seed) {
    const r = seeded(seed, 0, 0xb0d1);
    return body(0, 'planet', 'terran', 0, 0, 30, Config.ZONES[0], 0, Math.floor(r() * 1e9), null);
  }

  function body(n, kind, type, x0, y, r, zone, lap, seed, swing) {
    const ringK = Math.max(LAP.ringMin, 1 - LAP.ring * lap);
    const ring = r + (r * zone.ring + zone.ringAdd - r) * ringK;
    const hold = Math.max(LAP.holdMin, zone.hold * (1 - LAP.hold * lap));
    const art = kind === 'planet' ? { type, r, seed, ring: type === 'gas' && seed % 3 === 0 }
      : kind === 'moon' ? { type, r, seed }
        : { type, r, seed, elong: 0.1 + (seed % 5) * 0.06 };
    return { n, kind, type, x0, y, r, ring, hold, swing, seed, zone: Config.ZONES.indexOf(zone), lap, art };
  }

  function create(seed) {
    const w = { seed, bodies: [first(seed)], motes: [], pods: [], rocks: [] };
    let ids = 0;

    // The next body above the last, and what floats in the gap between them.
    function grow() {
      const n = w.bodies.length, prev = w.bodies[n - 1];
      const r = seeded(seed, n, 0xc11b);
      const { zone, lap } = Config.zoneAt(n);
      const [kind, type] = weightedPick(zone.kinds, r()).split(':');
      const rad = zone.r[0] + r() * (zone.r[1] - zone.r[0]);
      const gap = zone.gap[0] + r() * (zone.gap[1] - zone.gap[0]);
      // Across: anywhere in the zone's spread, but never further sideways than the gap is tall, so a
      // throw along a tangent can always reach it.
      const reach = HALF * zone.spread;
      let x = (r() * 2 - 1) * reach;
      x = clamp(x, prev.x0 - gap * 0.9, prev.x0 + gap * 0.9);
      const swings = r() < zone.swing;
      const amp = swings ? Math.min(zone.swingAmp, HALF - Math.abs(x) - rad * 0.5) : 0;
      const swing = amp > 8 ? { amp, w: 0.45 + r() * 0.45, ph: r() * TAU } : null;
      const b = body(n, kind, type, x, prev.y - gap, rad, zone, lap, Math.floor(r() * 1e9), swing);
      b.y = Math.min(b.y, prev.y - prev.ring - b.ring - 12); // rings never overlap
      w.bodies.push(b);

      // Scrap: a short run of motes along the way from the one below, past its ring and short of this one's.
      const motes = 3 + Math.floor(r() * 4), bend = (r() * 2 - 1) * 40;
      const a = { x: prev.x0, y: prev.y - prev.ring }, c = { x: b.x0, y: b.y + b.ring };
      for (let i = 0; i < motes; i++) {
        const f = (i + 1) / (motes + 1), side = Math.sin(f * Math.PI) * bend;
        w.motes.push({ id: ids++, x: a.x + (c.x - a.x) * f + side, y: a.y + (c.y - a.y) * f, gap: n });
      }
      // A cache pod now and then, off the straight way.
      if (r() < 0.16 + 0.02 * lap) {
        const rarity = weightedPick(RARITY_ODDS, r());
        w.pods.push({ id: ids++, x: clamp((r() * 2 - 1) * HALF * 0.85, -HALF + 20, HALF - 20), y: (a.y + c.y) / 2 + (r() - 0.5) * 40, gap: n, rarity });
      }
      // Rocks drifting across the lanes.
      let rocks = zone.rocks + lap * 0.15;
      while (r() < rocks) {
        rocks -= 1;
        const rr = 6 + r() * 5, y = a.y + (c.y - a.y) * (0.25 + r() * 0.5);
        const types = ['stony', 'carbon', 'metal'];
        w.rocks.push({ id: ids++, x0: (r() * 2 - 1) * HALF, y, vx: (r() < 0.5 ? -1 : 1) * (35 + r() * 40 + lap * 10), r: rr, gap: n, art: { type: types[Math.floor(r() * 3)], r: rr, seed: Math.floor(r() * 9973) } });
      }
    }

    w.ensure = (n) => { while (w.bodies.length <= n) grow(); };
    return w;
  }

  return { create, pos, vel, rockPos, ringOf };
})();

export { World };
