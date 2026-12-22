// Node checks for Blueshift (blueshift/, blueshift/README.md). No dependencies: `node tests/blueshift.js`
// (ONLY=text runs the tests whose names include it); `node tests/run.js` runs every game's.
// PLAY=n plays n runs with the scripted player and prints how far each got (for tuning).

import assert from 'node:assert';
import { Career } from '../blueshift/src/career.js';
import { Config } from '../blueshift/src/config.js';
import { Run } from '../blueshift/src/run.js';
import { Waves } from '../blueshift/src/waves.js';
import * as AppSw from '../tools/app-sw.js';
import { finish, test } from './harness.js';

const W = Config.FIELD.w;

// A scripted player: of a few places nearby it moves toward the one with the least coming at it,
// preferring to be under something to shoot, or a crate. see: how far ahead it looks (s). It makes up
// its mind only every REACT steps, about as fast as a person does.
const REACT = Number(process.env.REACT) || 14;
function steer(s, see = 0.7) {
  const p = s.ship, V = 260;
  if (s.mind && s.mind.n-- > 0) { Run.move(s, s.mind.x, s.mind.y); return; }
  let best = null, least = Infinity;
  for (const [ux, uy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
    let risk = 0;
    for (let t = 0.05; t <= see; t += 0.08) {
      const x = Math.max(14, Math.min(W - 14, p.x + ux * V * Math.min(t, 0.25))), y = Math.max(s.h * 0.4, Math.min(s.h - 26, p.y + uy * V * Math.min(t, 0.25)));
      for (const b of s.bullets) { const d = Math.hypot(b.x + b.vx * t - x, b.y + b.vy * t - y); if (d < 24) risk += (24 - d) * (1.2 - t); }
      for (const e of s.enemies) { const d = Math.hypot(e.x - x, e.y - y) - e.r; if (d < 40) risk += (40 - d) * 0.6; }
      for (const b of s.beams) if (Math.abs(b.x - x) < b.w / 2 + 8) risk += 12;
    }
    const goal = s.crates[0] || s.boss || s.enemies.filter((e) => e.y > 0).sort((a, b) => b.y - a.y)[0] || { x: W / 2 };
    risk += Math.abs(p.x + ux * 60 - goal.x) * 0.02 + Math.abs(p.y + uy * 60 - (s.crates[0] ? s.crates[0].y : s.h * 0.8)) * 0.015;
    if (risk < least) { least = risk; best = [ux, uy]; }
  }
  s.mind = { x: best[0] * V * Run.DT, y: best[1] * V * Run.DT, n: REACT - 1 };
  Run.move(s, s.mind.x, s.mind.y);
  if (s.nova >= Config.NOVA.full && (least > 60 || s.boss)) Run.nova(s);
}
function play(opts, { limit = 600, until = () => false, move = steer } = {}) {
  const s = Run.create(opts), log = [];
  let most = 0;
  while (!s.over && s.t < limit && !until(s)) {
    if (move) move(s);
    Run.step(s);
    most = Math.max(most, s.bullets.length);
    log.push(...s.events);
    s.events.length = 0;
  }
  return { s, log, most };
}

if (process.env.PLAY) {
  for (const up of [{}, { guns: 2, hull: 1, magnet: 1, launch: 1 }, { guns: 5, hull: 3, nova: 4, magnet: 4, launch: 2, missiles: 2 }]) {
    for (let seed = 1; seed <= Number(process.env.PLAY); seed++) {
      const { s, most } = play({ seed, upgrades: up }, { limit: 900 });
      console.log(`${JSON.stringify(up).slice(0, 30).padEnd(30)} seed ${seed}: sector ${s.sector + 1} wave ${s.wave}${s.boss ? ' boss' : ''}, ${Math.round(s.t)} s, score ${s.score}, scrap ${s.scrap}, chain ${s.bestChain}, ${s.weapon} ${s.power} m${s.missiles}, most bullets ${most}, medals ${s.cleared.map((c) => c.medals.length).join('')}`);
    }
  }
}

test('blueshift tables: every sector names formations, enemies and attacks that exist, its boss with phases in order', () => {
  for (const S of Config.SECTORS) {
    for (const w of S.waves) assert(Waves.IDS.includes(w), `${S.id}: ${w}`);
    const at = S.boss.phases.map((p) => p.at);
    assert.strictEqual(at[0], 1);
    assert.deepStrictEqual(at, [...at].sort((a, b) => b - a));
    for (const a of S.boss.phases.flatMap((p) => p.attacks)) {
      assert(a.dur > 0 && ['fan', 'ring', 'burst', 'spiral', 'rain', 'wall', 'beam', 'adds'].includes(a.kind), a.kind);
      if (a.wave) assert(Waves.IDS.includes(a.wave), a.wave);
    }
  }
  assert.strictEqual(Config.sectorAt(5).id, Config.SECTORS[0].id, 'they come round again');
  assert.strictEqual(Config.sectorAt(5).lap, 1);
  for (const w of Object.values(Config.WEAPONS)) assert.strictEqual(w.levels.length, Config.LEVELS);
});

test('blueshift waves: every formation comes into the field and leaves it, at any height of screen', () => {
  for (const h of [Config.FIELD.minH, Config.FIELD.maxH]) for (const id of Waves.IDS) for (const extra of [0, 4]) {
    for (const e of Waves.make(id, { rnd: () => 0.37, h, extra })) {
      assert(Config.ENEMIES[e.kind], e.kind);
      if (e.path.type === 'dart') { assert(e.path.x > 0 && e.path.x < W); continue; }
      let seen = false, gone = false;
      for (let t = 0; t < 25 && !gone; t += 0.05) {
        const p = Waves.at(e.path, t);
        if (p.x > 0 && p.x < W && p.y > 0 && p.y < h) seen = true;
        gone = p.done || p.y > h + 50;
      }
      assert(seen && gone, `${id}: ${e.kind} seen ${seen}, gone ${gone}`);
    }
  }
});

test('blueshift run: the same seed and moves play the same; another seed does not', () => {
  const go = (seed) => { const { s } = play({ seed }, { limit: 30 }); return [s.score, s.ship.x, s.enemies.length, s.bullets.length, s.scrap]; };
  assert.deepStrictEqual(go(5), go(5));
  assert.notDeepStrictEqual(go(5), go(6));
});

test('blueshift run: the ship stays in the field however far it is dragged', () => {
  const s = Run.create({ h: 640 });
  Run.move(s, 9999, 9999);
  assert(s.ship.x < W && s.ship.y < 640);
  Run.move(s, -9999, -9999);
  assert(s.ship.x > 0 && s.ship.y > 0);
  Run.move(s, 0, 9999);
  Run.resize(s, 560);
  assert(s.ship.y < 560, 'a shorter screen keeps the ship on it');
});

test('blueshift run: a hit takes one hull, clears the bullets nearby, halves the chain and leaves the ship safe a moment', () => {
  const s = Run.create({}), p = s.ship;
  p.safe = 0; s.chain = 21;
  const at = (dx) => ({ x: p.x + dx, y: p.y, vx: 0, vy: 0, r: 5, kind: 0 });
  s.bullets.push(at(0), at(3), at(60), at(150));
  Run.step(s);
  assert.strictEqual(p.hull, Config.PLAYER.hull - 1, 'two bullets at once are one hit');
  assert.strictEqual(s.chain, 10);
  assert.strictEqual(s.bullets.length, 1);
  s.bullets.push(at(0));
  Run.step(s);
  assert.strictEqual(p.hull, Config.PLAYER.hull - 1, 'safe after a hit');
  for (let i = 0; i < 2; i++) { p.safe = 0; s.bullets.push(at(0)); Run.step(s); }
  assert(s.over && p.hull === 0);
});

test('blueshift run: a near miss charges the Nova once a bullet', () => {
  const s = Run.create({}), p = s.ship;
  p.safe = 0;
  const was = s.nova;
  s.bullets.push({ x: p.x + 18, y: p.y, vx: 0, vy: 0, r: 5, kind: 0 });
  Run.step(s); Run.step(s);
  assert.strictEqual(s.grazes, 1);
  assert(Math.abs(s.nova - was - Config.NOVA.graze) < 1e-9);
  assert.strictEqual(p.hull, p.hullMax);
});

test('blueshift Nova: only when charged; it clears the bullets and destroys the small ones', () => {
  const s = Run.create({});
  assert(!Run.nova(s), 'half charged');
  while (!s.enemies.some((e) => e.y > 20)) Run.step(s);
  s.bullets.push({ x: 10, y: 10, vx: 0, vy: 0, r: 5, kind: 0 });
  s.nova = Config.NOVA.full;
  const seen = s.enemies.filter((e) => e.y > 0).length, kills = s.kills;
  assert(Run.nova(s));
  assert.strictEqual(s.bullets.length, 0);
  assert.strictEqual(s.kills - kills, seen);
  assert.strictEqual(Run.nova(s), false);
});

test('blueshift crates: power stops at the top, a weapon swaps and then strengthens, a hull is mended', () => {
  const s = Run.create({}), take = (kind) => { s.crates.push({ kind, x: s.ship.x, y: s.ship.y, vx: 0, t: 0 }); Run.step(s); };
  for (let i = 0; i < 9; i++) take('power');
  assert.strictEqual(s.power, Config.LEVELS);
  s.power = 2;
  take('laser');
  assert.deepStrictEqual([s.weapon, s.power], ['laser', 2]);
  take('laser');
  assert.deepStrictEqual([s.weapon, s.power], ['laser', 3]);
  for (let i = 0; i < 9; i++) take('missile');
  assert.strictEqual(s.missiles, Config.MISSILE.max);
  s.ship.hull = 1;
  for (let i = 0; i < 9; i++) take('hull');
  assert.strictEqual(s.ship.hull, s.ship.hullMax);
});

test('blueshift sectors: with the ship kept from harm, all five and a sixth play through, each with its boss and results', () => {
  const { s, log, most } = play({ seed: 3, upgrades: { guns: 5 } }, { limit: 1500, until: (r) => { r.ship.safe = 1; return r.sector === 6; } });
  assert.strictEqual(s.sector, 6, `stuck in sector ${s.sector + 1} (${s.phase})`);
  assert.strictEqual(log.filter((e) => e.type === 'boss').length, 6);
  assert.deepStrictEqual(s.cleared.map((c) => c.n), [0, 1, 2, 3, 4, 5]);
  for (const c of s.cleared) assert(c.medals.includes('clear') && c.medals.includes('untouched'));
  assert(most < 260, `${most} bullets at once is too many to draw on a phone`);
  for (const b of s.bullets) assert(Number.isFinite(b.x + b.y));
});

test('blueshift balance: a fresh ship flown with some care gets past the first sector more often than not; one left alone does not', () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  const past = seeds.filter((seed) => play({ seed }, { limit: 400, until: (r) => r.sector > 0 }).s.sector > 0).length;
  assert(past >= 4, `${past} of ${seeds.length} got past the first sector`);
  const idle = seeds.filter((seed) => play({ seed }, { limit: 400, move: null, until: (r) => r.sector > 0 }).s.sector > 0).length;
  assert(idle <= 2, `${idle} got past it without moving`);
});

test('blueshift career: a run banks its scrap, its best and its medals once; upgrades cost scrap and stop at the top', () => {
  const c = Career.fresh();
  const run = { scrap: 90, score: 5000, cleared: [{ n: 0, medals: ['clear', 'sweep'] }] };
  let r = Career.bank(c, run);
  assert(r.best);
  assert.deepStrictEqual(r.medals, [{ n: 0, id: 'clear' }, { n: 0, id: 'sweep' }]);
  assert.strictEqual(c.cleared, 1);
  r = Career.bank(c, { ...run, score: 100, cleared: [{ n: 0, medals: ['clear', 'untouched'] }] });
  assert(!r.best);
  assert.deepStrictEqual(r.medals, [{ n: 0, id: 'untouched' }]);
  assert.strictEqual(c.medals[0].length, 3);
  assert.strictEqual(c.scrap, 180);
  assert(Career.buy(c, 'guns'));
  assert.strictEqual(c.scrap, 180 - Config.UPGRADES.guns.costs[0]);
  c.scrap = 1e6;
  for (const id of Object.keys(Config.UPGRADES)) { while (Career.buy(c, id)); assert.strictEqual(Career.cost(c, id), null); }
  const s = Run.create({ upgrades: c.upgrades });
  assert.strictEqual(s.ship.hull, Config.PLAYER.hullMax);
  assert.deepStrictEqual([s.power, s.missiles], [3, 2]);
  assert.deepStrictEqual(Career.paints(c).filter((p) => p.open).map((p) => p.id), ['legacy', 'kitbash']);
  assert.deepStrictEqual(Career.load(), Career.fresh(), 'nothing saved in Node');
});

test('blueshift offline: blueshift/sw.js keeps every file Blueshift loads (npm run blueshift:sw), the manifest and its icons among them', () => {
  const files = AppSw.appFiles('blueshift');
  for (const f of ['./', 'manifest.webmanifest', 'src/main.js', 'src/blueshift.css', 'icons/icon-512.png', 'icons/icon-180.png', '../src/ui/kit-lowpoly.css', '../src/art/render.js']) assert(files.includes(f), f);
  assert(!files.some((f) => /\/(game|race|idle|sim|4x|perigee|flight|world)\//.test(f) || f.endsWith('sw.js')), 'nothing of the other games, and not the worker itself');
  const { current, wanted } = AppSw.check('blueshift');
  assert.strictEqual(current, wanted, 'blueshift/sw.js: the file list is out of date: npm run blueshift:sw');
});

finish('blueshift');
