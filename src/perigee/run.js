// A Perigee run (notes/perigee.md): the ship in orbit round a body or flying between them, caught,
// crashed or lost; the score, the combo, the scrap picked up and the tethers left. Pure rules on
// plain data, a fixed step at a time, so a run plays the same in Node (tests/perigee.js) as in the page.
//
//   const s = Run.create({ seed, upgrades: { lens, hold, nav, magnet, tether } })   upgrade levels
//   Run.release(s) -> bool     the tap: leave the orbit along its tangent (false while not in orbit)
//   Run.step(s, dt)            advance the run by dt seconds (in steps of at most Run.DT)
//   Run.preview(s) -> { pts: [{ x, y }], end: 'catch' | 'crash' | 'rock' | null }
//                              where the ship would go if released now, for the Nav computer's line
//   Run.shipPos(s) -> { x, y, angle }   where the ship is and which way it points
//   s.events                   what happened since the caller last emptied it: { type, ... } with type
//     'catch' { n, perigee, points, combo, first }   caught by body n (first: higher than ever)
//     'zone' { index, lap, label }                    a new zone reached
//     'scrap' { value }  'pod' { rarity, value }      picked up
//     'release'  'decay' (the hold ran out)  'tether' { cause }  'over' { cause }
//   s.over, s.cause ('crash' | 'lost' | 'decay' | 'rock'), s.height (bodies climbed), s.score,
//   s.scrap, s.perigees, s.bestCombo, s.tethers
// ES module (`Run`); also runs in Node (the tests).

import { TAU } from '../core/math.js';
import { Config } from './config.js';
import { World } from './world.js';

const Run = (() => {
  const { FLIGHT, SCORE, UPGRADES, WORLD, POD_VALUE } = Config;
  const DT = 1 / 120, W_MAX = 3.4; // the step; the fastest an orbit turns (rad/s), so low orbits stay readable
  const HALF = WORLD.width / 2;
  const lv = (id, n) => UPGRADES[id].levels[Math.max(0, Math.min(UPGRADES[id].levels.length - 1, n | 0))];

  function create({ seed = 1, upgrades = {} } = {}) {
    const world = World.create(seed);
    world.ensure(8);
    const s = {
      seed, world, t: 0, events: [],
      lens: lv('lens', upgrades.lens), holdAdd: lv('hold', upgrades.hold), nav: lv('nav', upgrades.nav),
      magnet: lv('magnet', upgrades.magnet), tethers: lv('tether', upgrades.tether),
      height: 0, score: 0, combo: 0, bestCombo: 0, perigees: 0, scrap: 0, pods: 0,
      taken: new Set(), smashed: new Set(), over: false, cause: null, zone: 0, lap: 0,
      ship: null,
    };
    const b0 = world.bodies[0];
    orbit(s, b0, World.ringOf(b0, s.lens) * 0.7, -Math.PI / 2, 1);
    s.ship.hold = s.ship.holdMax = b0.hold + s.holdAdd + 1.5; // a little longer to start
    return s;
  }

  // The run's speed: by the zone and lap of the highest body reached.
  const speedOf = (s) => { const { index, lap } = Config.zoneAt(s.height); return FLIGHT.speed * (1 + FLIGHT.lapSpeed * lap + FLIGHT.zoneSpeed * index); };

  function orbit(s, b, R, angle, dir) {
    s.ship = { mode: 'orbit', body: b, R: Math.max(R, b.r + FLIGHT.minOrbit), angle, dir, hold: b.hold + s.holdAdd, holdMax: b.hold + s.holdAdd, decay: 0, x: 0, y: 0, vx: 0, vy: 0, flight: 0, from: b };
    placeInOrbit(s);
  }
  function placeInOrbit(s) {
    const sh = s.ship, c = World.pos(sh.body, s.t);
    sh.x = c.x + Math.cos(sh.angle) * sh.R;
    sh.y = c.y + Math.sin(sh.angle) * sh.R;
  }

  function release(s) {
    const sh = s.ship;
    if (s.over || (sh.mode !== 'orbit' && sh.mode !== 'decay')) return false;
    const v = speedOf(s), bv = World.vel(sh.body, s.t), a = sh.angle + (sh.dir * Math.PI) / 2;
    Object.assign(sh, { mode: 'flight', vx: Math.cos(a) * v + bv.x, vy: Math.sin(a) * v + bv.y, flight: 0, from: sh.body, inside: new Set() });
    s.events.push({ type: 'release' });
    return true;
  }

  // The pull of the bodies near (x, y) at time t, but not of `skip` (the body just left).
  function pull(s, x, y, t, skip) {
    let ax = 0, ay = 0;
    for (const b of near(s, y)) {
      if (b === skip) continue;
      const c = World.pos(b, t), dx = c.x - x, dy = c.y - y, d2 = dx * dx + dy * dy, ring = World.ringOf(b, s.lens);
      if (d2 > (ring * FLIGHT.pullReach) ** 2) continue;
      const d = Math.sqrt(d2), a = (FLIGHT.pull * (b.r / 30) ** 2) / Math.max(d2, (b.r * 1.5) ** 2);
      ax += (dx / d) * a; ay += (dy / d) * a;
    }
    return { ax, ay };
  }
  // The bodies that can matter at height y: a few below and above.
  function near(s, y) {
    const out = [], B = s.world.bodies;
    for (let i = Math.max(0, s.height - 3); i < B.length && i <= s.height + 4; i++) if (Math.abs(B[i].y - y) < 600) out.push(B[i]);
    return out;
  }

  // One flight step for a ship-like { x, y, vx, vy, from, inside }: moves it, and says if it was
  // caught or crashed. Shared by the run and the preview.
  function fly(s, f, t, dt) {
    const { ax, ay } = pull(s, f.x, f.y, t, f.from);
    f.vx += ax * dt; f.vy += ay * dt;
    f.x += f.vx * dt; f.y += f.vy * dt;
    for (const b of near(s, f.y)) {
      if (b === f.from) continue;
      const c = World.pos(b, t + dt), dx = f.x - c.x, dy = f.y - c.y, d = Math.hypot(dx, dy), ring = World.ringOf(b, s.lens);
      if (d < b.r + FLIGHT.shipR) return { hit: 'crash', body: b, d };
      if (d > ring) { f.inside.delete(b.n); continue; }
      f.inside.add(b.n);
      const bv = World.vel(b, t + dt), rv = dx * (f.vx - bv.x) + dy * (f.vy - bv.y);
      if (rv >= 0) return { hit: 'catch', body: b, d, dx, dy, ring };
    }
    return null;
  }

  function caught(s, hit) {
    const sh = s.ship, b = hit.body, ring = hit.ring;
    const bv = World.vel(b, s.t), cross = hit.dx * (sh.vy - bv.y) - hit.dy * (sh.vx - bv.x);
    const low = (hit.d - b.r) / Math.max(1, ring - b.r), perigee = low < FLIGHT.perigee;
    orbit(s, b, hit.d, Math.atan2(hit.dy, hit.dx), cross >= 0 ? 1 : -1);
    const first = b.n > s.height;
    let points = 0;
    if (first) {
      s.combo = perigee ? s.combo + 1 : 0;
      s.bestCombo = Math.max(s.bestCombo, s.combo);
      points = SCORE.body * (b.n - s.height) + (perigee ? SCORE.perigee + SCORE.comboStep * Math.min(SCORE.comboMax, s.combo - 1) : 0);
      if (perigee) s.perigees++;
      s.score += points;
      s.height = b.n;
      s.world.ensure(s.height + 8);
      const { index, lap } = Config.zoneAt(b.n);
      if (index !== s.zone || lap !== s.lap) {
        s.zone = index; s.lap = lap;
        s.events.push({ type: 'zone', index, lap, label: Config.ZONES[index].label });
      }
    }
    s.events.push({ type: 'catch', n: b.n, perigee: perigee && first, points, combo: s.combo, first });
  }

  // A loss: a tether saves it (back into orbit round the body left, or bounced up off the one hit),
  // else the run is over.
  function lose(s, cause, body) {
    if (s.tethers > 0) {
      s.tethers--;
      const b = cause === 'crash' && body ? body : s.ship.from;
      orbit(s, b, World.ringOf(b, s.lens) * 0.8, -Math.PI / 2, s.ship.dir || 1);
      s.events.push({ type: 'tether', cause });
      return;
    }
    s.over = true; s.cause = cause;
    s.ship.mode = 'lost';
    s.events.push({ type: 'over', cause });
  }

  function pickups(s) {
    const sh = s.ship, reach = s.magnet, lo = s.height - 2, hi = s.height + 2;
    for (const m of s.world.motes) {
      if (m.gap < lo || m.gap > hi + 1 || s.taken.has(m.id)) continue;
      const dx = sh.x - m.x, dy = sh.y - m.y, d = Math.hypot(dx, dy);
      if (d < FLIGHT.shipR + 7) { s.taken.add(m.id); s.scrap += 1; s.events.push({ type: 'scrap', value: 1 }); continue; }
      if (d < reach) { const k = Math.min(1, (420 * DT) / d); m.x += dx * k; m.y += dy * k; }
    }
    for (const p of s.world.pods) {
      if (p.gap < lo || p.gap > hi + 1 || s.taken.has(p.id)) continue;
      const dx = sh.x - p.x, dy = sh.y - p.y, d = Math.hypot(dx, dy);
      if (d < FLIGHT.shipR + 11) {
        const value = POD_VALUE[p.rarity];
        s.taken.add(p.id); s.scrap += value; s.pods++;
        s.events.push({ type: 'pod', rarity: p.rarity, value });
        continue;
      }
      if (d < reach * 0.6) { const k = Math.min(1, (300 * DT) / d); p.x += dx * k; p.y += dy * k; }
    }
  }

  // A rock (not yet smashed) touching a ship at (x, y) at time t.
  function rockAt(s, x, y, t) {
    for (const k of s.world.rocks) {
      if (k.gap < s.height - 1 || k.gap > s.height + 2 || s.smashed.has(k.id)) continue;
      const p = World.rockPos(k, t);
      if (Math.hypot(x - p.x, y - p.y) < k.r + FLIGHT.shipR) return k;
    }
    return null;
  }

  function rocks(s) {
    const sh = s.ship, k = rockAt(s, sh.x, sh.y, s.t);
    if (k) {
        s.smashed.add(k.id);
        if (s.tethers > 0) { s.tethers--; s.events.push({ type: 'tether', cause: 'rock' }); } // the rock breaks, the ship goes on
        else { s.over = true; s.cause = 'rock'; sh.mode = 'lost'; s.events.push({ type: 'over', cause: 'rock' }); }
    }
  }

  function tick(s, dt) {
    const sh = s.ship;
    if (sh.mode === 'orbit' || sh.mode === 'decay') {
      const b = sh.body, w = Math.min(W_MAX, speedOf(s) / sh.R);
      sh.angle = (sh.angle + sh.dir * w * dt) % TAU;
      if (sh.mode === 'orbit') {
        sh.hold -= dt;
        if (sh.hold <= 0) { sh.mode = 'decay'; sh.decay = 0; sh.R0 = sh.R; s.events.push({ type: 'decay' }); }
      } else {
        sh.decay += dt;
        sh.R = sh.R0 + (b.r - sh.R0) * Math.min(1, sh.decay / FLIGHT.decay);
        if (sh.decay >= FLIGHT.decay) { s.t += dt; return lose(s, 'decay', b); }
      }
      s.t += dt;
      placeInOrbit(s);
    } else if (sh.mode === 'flight') {
      const hit = fly(s, sh, s.t, dt);
      s.t += dt;
      sh.flight += dt;
      if (hit && hit.hit === 'catch') caught(s, hit);
      else if (hit) return lose(s, 'crash', hit.body);
      else if (sh.flight > FLIGHT.maxFlight || Math.abs(sh.x) > HALF + WORLD.margin || sh.y > sh.from.y + World.ringOf(sh.from, s.lens) + WORLD.below) return lose(s, 'lost');
    }
    pickups(s);
    rocks(s);
  }

  function step(s, dt) {
    while (dt > 1e-9 && !s.over) {
      const h = Math.min(DT, dt);
      tick(s, h);
      dt -= h;
    }
  }

  function preview(s) {
    const sh = s.ship;
    if (sh.mode !== 'orbit' && sh.mode !== 'decay') return { pts: [], end: null };
    const v = speedOf(s), bv = World.vel(sh.body, s.t), a = sh.angle + (sh.dir * Math.PI) / 2;
    const f = { x: sh.x, y: sh.y, vx: Math.cos(a) * v + bv.x, vy: Math.sin(a) * v + bv.y, from: sh.body, inside: new Set() };
    const pts = [{ x: f.x, y: f.y }], h = 1 / 60;
    let t = s.t;
    for (let i = 0; i < s.nav / h; i++) {
      const hit = fly(s, f, t, h);
      t += h;
      pts.push({ x: f.x, y: f.y });
      if (hit) return { pts, end: hit.hit };
      if (rockAt(s, f.x, f.y, t)) return { pts, end: 'rock' };
    }
    return { pts, end: null };
  }

  function shipPos(s) {
    const sh = s.ship;
    const angle = sh.mode === 'flight' || sh.mode === 'lost' ? Math.atan2(sh.vy, sh.vx) : sh.angle + (sh.dir * Math.PI) / 2;
    return { x: sh.x, y: sh.y, angle };
  }

  return { DT, create, release, step, preview, shipPos, speedOf };
})();

export { Run };
