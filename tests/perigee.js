// Node checks for Perigee (perigee/, src/perigee/, notes/perigee.md). No dependencies:
// `node tests/perigee.js` (ONLY=text runs the tests whose names include it); `node tests/run.js` runs every game's.

import assert from 'node:assert';
import { Career } from '../src/perigee/career.js';
import { Config } from '../src/perigee/config.js';
import { Run } from '../src/perigee/run.js';
import { World } from '../src/perigee/world.js';
import * as AppSw from '../tools/app-sw.js';
import { finish, test } from './harness.js';

// A player who sees far ahead: lets go when the line ends in a catch higher up, and steers clear of rocks.
function play(seed, { upgrades = {}, limit = 240, see = 2.5 } = {}) {
  const s = Run.create({ seed, upgrades }), nav = s.nav, log = [];
  while (!s.over && s.t < limit) {
    if (s.ship.mode === 'orbit' || s.ship.mode === 'decay') {
      s.nav = see;
      const p = Run.preview(s);
      s.nav = nav;
      if (p.end === 'catch' && p.pts[p.pts.length - 1].y < s.ship.body.y - 50) Run.release(s);
    }
    Run.step(s, Run.DT);
    log.push(...s.events);
    s.events.length = 0;
  }
  return { s, log };
}

test('perigee zones: zoneAt walks the zones in order and comes round again a lap later', () => {
  assert.strictEqual(Config.zoneAt(0).zone.id, 'inner');
  let n = 0;
  for (const z of Config.ZONES) {
    assert.strictEqual(Config.zoneAt(n).zone, z);
    assert(Config.zoneAt(n).first);
    assert.strictEqual(Config.zoneAt(n + z.bodies - 1).zone, z);
    n += z.bodies;
  }
  assert.strictEqual(n, Config.LAP_BODIES);
  assert.deepStrictEqual([Config.zoneAt(n).zone.id, Config.zoneAt(n).lap], ['inner', 1]);
});

test('perigee world: the same seed gives the same climb; bodies go up, inside the screen, rings never overlapping', () => {
  const a = World.create(7), b = World.create(7), c = World.create(8);
  a.ensure(150); b.ensure(150); c.ensure(150);
  assert.deepStrictEqual(a.bodies, b.bodies);
  assert.deepStrictEqual(a.motes, b.motes);
  assert.notDeepStrictEqual(a.bodies.map((x) => x.x0), c.bodies.map((x) => x.x0));
  const half = Config.WORLD.width / 2;
  for (let seed = 1; seed <= 20; seed++) {
    const w = World.create(seed);
    w.ensure(130);
    w.bodies.forEach((x, i) => {
      assert.strictEqual(x.n, i);
      assert(x.ring > x.r, 'a ring wider than the body');
      assert(x.hold >= Config.LAP.holdMin);
      for (const t of [0, 1.3, 7.7]) assert(Math.abs(World.pos(x, t).x) + x.r * 0.5 <= half + 1e-9, `inside the screen (seed ${seed}, body ${i})`);
      if (!i) return;
      const p = w.bodies[i - 1];
      assert(x.y < p.y, 'each body above the last');
      assert(p.y - x.y >= x.ring + p.ring - 1e-9, `rings apart (seed ${seed}, body ${i})`);
      assert(Math.abs(x.x0 - p.x0) <= (p.y - x.y) * 0.9 + 1e-9, 'never further sideways than the gap is tall');
    });
    assert(w.motes.length >= 3 * 130, 'scrap in every gap');
    for (const k of w.rocks) assert(Config.zoneAt(k.gap).zone.rocks > 0 || Config.zoneAt(k.gap).lap > 0, 'rocks only where the zone has them');
  }
});

test('perigee run: starts in orbit round the first body; a tap sends it off along the tangent at the run\'s speed', () => {
  const s = Run.create({ seed: 3 });
  assert.strictEqual(s.ship.mode, 'orbit');
  assert.strictEqual(s.ship.body.n, 0);
  Run.step(s, 0.4);
  const { x, y, angle } = Run.shipPos(s);
  assert(Run.release(s));
  assert.strictEqual(s.ship.mode, 'flight');
  assert.strictEqual(Run.release(s), false, 'no letting go in flight');
  const v = Math.hypot(s.ship.vx, s.ship.vy);
  assert(Math.abs(v - Run.speedOf(s)) < 1e-6);
  assert(Math.abs(Math.atan2(s.ship.vy, s.ship.vx) - angle) < 1e-9, 'along the tangent');
  assert(Math.abs(Math.hypot(x - 0, y - 0) - s.ship.from.r - (s.ship.R - s.ship.from.r)) < 1e-6);
});

test('perigee run: an orbit left alone runs down its hold, spirals in and ends the run', () => {
  const s = Run.create({ seed: 4 }), hold = s.ship.hold;
  Run.step(s, hold - 0.05);
  assert.strictEqual(s.ship.mode, 'orbit');
  Run.step(s, 0.1);
  assert.strictEqual(s.ship.mode, 'decay');
  assert(s.events.some((e) => e.type === 'decay'));
  Run.step(s, Config.FLIGHT.decay + 0.1);
  assert(s.over);
  assert.strictEqual(s.cause, 'decay');
});

test('perigee run: a flight that catches nothing is lost; a tether puts the ship back in orbit round the body it left', () => {
  // Let go at the moment the tangent points straight down: nothing to catch below.
  const down = (s) => { while (Math.abs(Math.sin(Run.shipPos(s).angle) - 1) > 0.02) Run.step(s, Run.DT); Run.release(s); };
  const s = Run.create({ seed: 5 });
  down(s);
  Run.step(s, Config.FLIGHT.maxFlight + 0.5);
  assert(s.over);
  assert.strictEqual(s.cause, 'lost');
  const t = Run.create({ seed: 5, upgrades: { tether: 1 } });
  assert.strictEqual(t.tethers, 1);
  down(t);
  Run.step(t, Config.FLIGHT.maxFlight + 0.5);
  assert(!t.over);
  assert.strictEqual(t.tethers, 0);
  assert(t.events.some((e) => e.type === 'tether' && e.cause === 'lost'));
  assert.strictEqual(t.ship.mode, 'orbit');
  assert.strictEqual(t.ship.body.n, 0);
});

test('perigee run: the preview\'s end comes true, and a player who reads it climbs zone after zone', () => {
  for (const seed of [1, 2, 3]) {
    const s = Run.create({ seed });
    Run.step(s, 0.2);
    s.nav = 3;
    let p = Run.preview(s);
    while (p.end !== 'catch') { Run.step(s, Run.DT); p = Run.preview(s); }
    Run.release(s);
    Run.step(s, p.pts.length / 60 + 0.1);
    assert(s.events.some((e) => e.type === 'catch'), `caught where the line said (seed ${seed})`);
  }
  for (let seed = 1; seed <= 8; seed++) {
    const { s, log } = play(seed);
    assert(s.height >= Config.ZONES[0].bodies + 2, `past the first zone (seed ${seed}: ${s.height}, ${s.cause})`);
    assert(log.some((e) => e.type === 'zone' && e.index === 1), 'into the belt');
    assert(s.scrap > s.height / 2, 'scrap picked up on the way');
    assert(s.score >= s.height * Config.SCORE.body);
  }
});

test('perigee run: a catch low over the body is a Perigee, and Perigees in a row build a combo', () => {
  let seen = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const { s, log } = play(seed, { limit: 120 });
    const catches = log.filter((e) => e.type === 'catch' && e.first);
    seen += catches.filter((e) => e.perigee).length;
    assert.strictEqual(s.perigees, catches.filter((e) => e.perigee).length);
    for (let i = 1; i < catches.length; i++) {
      if (catches[i].perigee) assert.strictEqual(catches[i].combo, (catches[i - 1].perigee ? catches[i - 1].combo : 0) + 1);
      else assert.strictEqual(catches[i].combo, 0);
    }
    assert.strictEqual(s.bestCombo, Math.max(0, ...catches.map((e) => e.combo)));
  }
  assert(seen > 10, 'Perigees happen');
});

test('perigee run: a larger Grav lens means larger rings; the Nav computer a longer line', () => {
  const a = Run.create({ seed: 9 }), b = Run.create({ seed: 9, upgrades: { lens: 5, nav: 5 } });
  const body = a.world.bodies[1];
  assert(World.ringOf(body, b.lens) > World.ringOf(body, a.lens));
  assert(Run.preview(b).pts.length > Run.preview(a).pts.length);
});

test('perigee career: a run banks its scrap and bests; upgrades cost scrap and stop at the top; the Daily keeps its day', () => {
  const c = Career.fresh();
  let r = Career.bank(c, { height: 12, score: 150, scrap: 60 }, 'climb');
  assert(r.best);
  assert.deepStrictEqual([r.scrap, r.bonus], [75, 15], 'a tenth of the score on top');
  assert.strictEqual(c.scrap, 75);
  assert(Career.buy(c, 'lens'));
  assert.strictEqual(c.upgrades.lens, 1);
  assert.strictEqual(c.scrap, 75 - Config.UPGRADES.lens.costs[0]);
  assert(!Career.buy(c, 'lens'), 'not enough scrap');
  c.scrap = 1e6;
  while (Career.buy(c, 'tether'));
  assert.strictEqual(c.upgrades.tether, Config.UPGRADES.tether.costs.length);
  assert.strictEqual(Career.cost(c, 'tether'), null);
  r = Career.bank(c, { height: 5, score: 40, scrap: 0 }, 'daily', new Date('2026-12-10T08:00:00Z'));
  assert(!r.best && r.dailyBest);
  assert.deepStrictEqual(c.daily, { day: '2026-12-10', best: 5, score: 40 });
  r = Career.bank(c, { height: 3, score: 20, scrap: 0 }, 'daily', new Date('2026-12-10T20:00:00Z'));
  assert(!r.dailyBest);
  r = Career.bank(c, { height: 2, score: 10, scrap: 0 }, 'daily', new Date('2026-12-11T08:00:00Z'));
  assert(r.dailyBest, 'a new day, a new best');
  assert.strictEqual(Career.dailySeed(new Date('2026-12-10T23:00:00Z')), 20261210);
  assert.deepStrictEqual(Career.paints(c).filter((p) => p.open).map((p) => p.id), ['android']);
  assert.strictEqual(c.runs, 4);
});

test('perigee career: a save missing newer fields is filled in from a fresh one', () => {
  const c = Career.load(); // nothing saved in Node: a fresh one
  assert.deepStrictEqual(c, Career.fresh());
});

test('perigee offline: perigee/sw.js keeps every file Perigee loads (npm run perigee:sw), the manifest and its icons among them', () => {
  const files = AppSw.appFiles('perigee');
  for (const f of ['./', 'manifest.webmanifest', '../src/perigee/main.js', '../src/perigee/perigee.css', '../src/ui/kit-line.css', '../assets/perigee-icon-512.png', '../assets/perigee-icon-180.png']) assert(files.includes(f), f);
  assert(!files.some((f) => /\/(game|race|idle|sim|4x|flight|world)\//.test(f) || f.endsWith('sw.js')), 'nothing of the other games, and not the worker itself');
  const { current, wanted } = AppSw.check('perigee');
  assert.strictEqual(current, wanted, 'perigee/sw.js: the file list is out of date: npm run perigee:sw');
});

finish('perigee');
