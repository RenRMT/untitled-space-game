// Node checks for Parallax (parallax/, parallax/README.md). No dependencies: `node tests/parallax.js`
// (ONLY=text runs the tests whose names include it); `node tests/run.js` runs every game's.
// PLAY=seed,minutes has the scripted player play that galaxy that long and says how it went (for tuning);
// SAVE=file keeps the game it ends with, as the page saves it.

import assert from 'node:assert';
import fs from 'node:fs';
import { Config } from '../parallax/src/config.js';
import { Rules } from '../parallax/src/rules.js';
import { World } from '../parallax/src/world.js';
import * as AppSw from '../tools/app-sw.js';
import { finish, test } from './harness.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const run = (s, secs, each = () => {}) => { const log = []; for (let t = 0; t < secs; t += 0.1) { Rules.step(s, 0.1); log.push(...s.events); s.events.length = 0; if (each(s)) break; } return log; };
const at = (s, key) => s.W.byKey.get(key), done = (s, p) => Rules.done(s, p);
const place = (s, test1) => s.W.places.find(test1);
// A ship put somewhere, holding, as if it had flown there.
const put = (x, to) => Object.assign(x, { x: to.x, y: to.y, state: 'hold', route: [], back: null });
// A beacon there, so ships near it can stay.
function lamp(s, q) { s.beacons.push({ id: 900 + s.beacons.length, x: q.x, y: q.y, flare: 0, wait: 0 }); s._lights = null; }
function chart(s, p) { Object.assign(s.places[p.key], { known: 1, found: p.findings.length, work: 0 }); s._lights = null; }

// ---------- A scripted player ----------
// Every five seconds: helps ships adrift, sends idle ships together to the nearest thing they can reach, raises
// a beacon toward it when they can't, and spends the rest.
function player(s) {
  const free = (x) => x.state === 'hold' && !x.back && x.role !== 'world' && (!x.post || (x.post.key ? done(s, at(s, x.post.key)) : x.post.ship === undefined));
  const danger = (q) => s.W.places.some((p) => p.danger && Rules.feared(s, p) && dist(Rules.posOf(s, p), q) < p.danger.r);
  const bound = new Set();
  return () => {
    for (const x of s.ships) {
      if (x.state !== 'adrift' || s.ships.some((o) => o.post && o.post.ship === x.id)) continue;
      const near = s.ships.filter((o) => o.state !== 'adrift' && o.role !== 'world').sort((a, b) => dist(a, x) - dist(b, x));
      if (!near.find((o) => Rules.send(s, o.id, { ship: x.id }))) Rules.callTug(s, x.id);
    }
    if (s.data >= Rules.beaconCost(s)) for (const x of s.ships) if (!x.lit && x.state === 'hold' && !x.back && !danger(x) && Rules.beacon(s, x.id)) { if (bound.delete(x.id)) x.post = null; }
    const next = Object.keys(Config.UPGRADES).filter((id) => Rules.cost(s, id) !== null).sort((a, b) => Rules.cost(s, a) - Rules.cost(s, b))[0];
    if (next && !(s.goal >= 4 && !s.beacons.length) && s.data > Rules.cost(s, next) + Rules.beaconCost(s)) Rules.buy(s, next);
    if (s.ships.length < 5 && s.data > Rules.shipCost(s) + 60) Rules.hire(s, Rules.hireable(s)[s.ships.length % Rules.hireable(s).length]);
    if (s.data >= Config.WAKE_COST) for (const p of s.W.places) if (!Rules.canWake(s, p.key)) Rules.wake(s, p.key);
    const idle = s.ships.filter(free), team = idle.slice(0, 3);
    if (idle.length < Math.min(2, s.ships.length)) return;
    const open = s.W.places.filter((p) => p.lines <= idle.length && Rules.known(s, p) && !done(s, p) && !s.places[p.key].gone && !s.ships.some((x) => x.post && x.post.key === p.key))
      .map((p) => [p, dist(Rules.posOf(s, p), team[0])]).sort((a, b) => a[1] - b[1]).map((a) => a[0]);
    const to = open.slice(0, 12).find((p) => team.filter((x) => Rules.preview(s, x.id, { key: p.key }).ok).length >= Math.min(2, team.length));
    if (to) { for (const x of team) { bound.delete(x.id); Rules.send(s, x.id, { key: to.key }); } return; }
    if (!open[0]) { for (const l of Rules.lights(s)) if (l.key) Rules.ping(s, l.key); return; }
    const x = team[0], c = Rules.posOf(s, open[0]);
    for (const f of [0.9, 0.75, 0.6, 0.45, 0.3, 0.2]) {
      const q = { x: x.x + (c.x - x.x) * f, y: x.y + (c.y - x.y) * f };
      if (s.beacons.every((b) => dist(b, q) > 75000) && !danger(q) && !Rules.litAt(s, q.x, q.y) && Rules.send(s, x.id, q)) { bound.add(x.id); break; }
    }
  };
}
function play(seed, minutes, tell = () => {}) {
  const s = Rules.create(seed), think = player(s), log = [];
  for (let n = 0; s.t < minutes * 60; n++) {
    Rules.step(s, 0.1);
    for (const e of s.events) { log.push({ ...e, t: s.t }); tell(s, e); }
    s.events.length = 0;
    if (n % 50 === 0) think();
  }
  return { s, log };
}
if (process.env.PLAY) {
  const [seed, minutes = 60] = process.env.PLAY.split(',').map(Number), t0 = Date.now();
  const { s, log } = play(seed, minutes, (g, e) => { if (['goal', 'joined', 'end'].includes(e.type)) console.log(`${(g.t / 60).toFixed(1).padStart(6)} min  ${e.type} ${e.title || e.culture || ''}`); });
  const c = Rules.counts(s), n = (type) => log.filter((e) => e.type === type).length;
  console.log(`seed ${seed}, ${minutes} min: ${c.done} plates, ${c.systems} systems, ${(c.mapped * 100).toFixed(0)}% seen, ${s.earned} data earned, ${s.ships.length} ships, ${s.beacons.length} beacons, ${c.upgrades} refits, adrift ${n('adrift')} (${n('rescued')} rescued, ${n('tug')} tugs), next goal ${Rules.goal(s) ? Rules.goal(s).title : 'none'} (${Date.now() - t0} ms)`);
  if (process.env.SAVE) fs.writeFileSync(process.env.SAVE, JSON.stringify({ at: Date.now(), game: Rules.pack(s) }));
}

test('parallax world: a seed gives one galaxy, every place with things to find, and a safe start', () => {
  for (const seed of [1, 2, 3]) {
    const a = World.create(seed), b = World.create(seed);
    const brief = (W) => W.places.map((p) => [p.key, p.kind, p.name, p.x, p.y, p.findings.map((f) => f.name)]);
    assert.deepStrictEqual(brief(a), brief(b));
    assert(a.places.length > 120, `${a.places.length} places`);
    assert.strictEqual(new Set(a.places.map((p) => p.key)).size, a.places.length);
    assert(new Set(a.places.map((p) => p.kind)).size >= 20, 'plenty of kinds');
    for (const p of a.places) {
      assert(p.findings.length > 0 && p.findings.every((f, i) => f.id === i && f.name && f.what && f.pay > 0), `${p.key} ${p.kind}`);
      if (p.danger) assert(dist(p, a.home) - p.danger.r >= Config.CALM * 0.99, `${p.kind} reaches home`);
    }
    const wonders = a.places.flatMap((p) => p.findings.filter((f) => f.wonder).map((f) => f.wonder));
    assert(wonders.length >= 5 && new Set(wonders).size === wonders.length, `${wonders.length} wonders, no two the same`);
    assert(a.places.some((p) => p.kind === 'smbh') && a.places.some((p) => p.faction === 'alien') && a.places.some((p) => p.kind === 'rogue-planet'), 'every goal can be reached');
  }
  assert.notDeepStrictEqual(World.create(1).places.map((p) => p.x), World.create(2).places.map((p) => p.x));
});

test('parallax start: every galaxy has something to look at within the light of home', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const s = Rules.create(seed), ok = s.W.places.filter((p) => Rules.known(s, p) === 1 && p.lines < 3 && s.ships.every((x) => Rules.preview(s, x.id, { key: p.key }).ok));
    assert(ok.length >= 2, `seed ${seed}: ${ok.length}`);
  }
});

test('parallax survey: two ships at a right angle are far faster than one, and than two side by side', () => {
  const rate = (angles) => {
    const s = Rules.create(4), p = place(s, (q) => q.kind === 'system' && q !== s.W.home && q.lines === 2 && q.findings.length > 4 && !s.W.places.some((o) => o !== q && dist(o, q) < (o.danger ? 60000 + o.danger.r : 60000)));
    lamp(s, { x: p.x + 195000, y: p.y }); // light for the ships, too far off to be another pair of eyes
    s.ships.forEach((x, i) => { if (angles[i] === undefined) put(x, s.W.home); else { put(x, { x: p.x + 40000 * Math.cos(angles[i]), y: p.y + 40000 * Math.sin(angles[i]) }); x.post = { key: p.key }; } });
    run(s, 0.4);
    return s.watch.get(p.key).rate;
  };
  const one = rate([0]), beside = rate([0, 0.05]), wide = rate([0, Math.PI / 2]), across = rate([0, Math.PI]);
  assert(wide > one * 5, `${wide} against ${one}`);
  assert(wide > beside * 3, `${wide} against ${beside} side by side`);
  assert(wide > across * 3, 'opposite sides are one line, not two');
});

test('parallax survey: a place that asks for three lines of sight hardly shows itself to two', () => {
  const s = Rules.create(3), p = place(s, (q) => q.kind === 'smbh');
  const spot = (a) => ({ x: p.x + p.danger.r * 0.85 * Math.cos(a), y: p.y + p.danger.r * 0.85 * Math.sin(a) });
  s.upgrades.optics = 5; s.data = 1e5;
  for (const a of [0, 1.5, 3]) lamp(s, { x: p.x + 330000 * Math.cos(a), y: p.y + 330000 * Math.sin(a) });
  assert(Rules.hire(s, 'lens'));
  s.ships.forEach((x, i) => { put(x, i < 2 ? spot(i * 1.5) : s.W.home); x.post = { key: p.key }; });
  run(s, 0.4);
  const two = s.watch.get(p.key).rate;
  put(s.ships[2], spot(3));
  run(s, 0.4);
  assert(s.watch.get(p.key).rate > two * 8, `${s.watch.get(p.key).rate} against ${two}`);
});

test('parallax data: what is found in the dark is aboard until the ship is back in the light', () => {
  const s = Rules.create(2), x = s.ships[1];
  // The nearest place out of the light.
  const p = s.W.places.filter((q) => q.lines === 2 && dist(q, s.W.home) > s.homeLight + 40000 && !q.danger).sort((a, b) => dist(a, s.W.home) - dist(b, s.W.home))[0];
  s.places[p.key].known = 1;
  put(x, { x: p.x + 30000, y: p.y }); x.post = { key: p.key }; x.supply = 70;
  s.places[p.key].work = 0.999;
  put(s.ships[0], { x: p.x, y: p.y + 30000 }); s.ships[0].post = { key: p.key };
  const log = run(s, 1), first = log.find((e) => e.type === 'found');
  assert(first && !first.sent);
  const paid = (l) => l.filter((e) => e.type === 'goal').reduce((m, e) => m + e.pay, 0);
  assert.strictEqual(s.data, paid(log), 'only what the goals pay');
  const holder = s.ships.find((o) => o.carried);
  const n = holder.carried, had = s.data;
  assert(n >= first.pay);
  s.ships.forEach((x2) => { x2.post = null; put(x2, s.W.home); });
  const back = run(s, 0.2);
  assert.strictEqual(holder.carried, 0);
  assert.strictEqual(s.data, had + paid(back) + back.filter((e) => e.type === 'banked').reduce((m, e) => m + e.data, 0) + back.filter((e) => e.type === 'found' && e.sent).reduce((m, e) => m + e.pay, 0));
});

test('parallax captains: a ship left looking at something in the dark goes back for supplies and out again, by itself', () => {
  const s = Rules.create(1), x = s.ships[0], home = s.W.home;
  // A little past the edge of the light, where nothing is dangerous.
  let post = null;
  for (let a = 0; a < 6.28 && !post; a += 0.2) { const q = { x: home.x + (s.homeLight + 60000) * Math.cos(a), y: home.y + (s.homeLight + 60000) * Math.sin(a) }; if (!s.W.places.some((p) => p.danger && dist(p, q) < p.danger.r + 150000) && Rules.preview(s, x.id, q).ok) post = q; }
  assert(post);
  assert(Rules.send(s, x.id, post));
  const log = run(s, 420).filter((e) => e.id === x.id);
  assert(log.some((e) => e.type === 'back' && e.why === 'supply'), 'went back');
  assert(log.filter((e) => e.type === 'out').length >= 1, 'and out again');
  assert(!log.some((e) => e.type === 'adrift'));
});

test('parallax reach: a place too far from the light can\'t be ordered, and a beacon brings it nearer', () => {
  const s = Rules.create(5), x = s.ships[0], far = [...s.W.places].sort((a, b) => dist(b, s.W.home) - dist(a, s.W.home))[0];
  s.places[far.key].known = 1;
  assert.deepStrictEqual([Rules.preview(s, x.id, { key: far.key }).ok, Rules.preview(s, x.id, { key: far.key }).why, Rules.send(s, x.id, { key: far.key })], [false, 'far', false]);
  assert(Rules.canBeacon(s, x.id), 'not on top of another light');
  put(x, { x: far.x + 160000, y: far.y }); s.data = 100;
  const cost = Rules.beaconCost(s);
  assert.strictEqual(Rules.canBeacon(s, x.id), '');
  assert(Rules.beacon(s, x.id));
  assert.strictEqual(s.data, 100 - cost);
  assert(Rules.beaconCost(s) > cost, 'each costs more');
  assert(Rules.litAt(s, x.x, x.y));
  assert(Rules.preview(s, x.id, { key: far.key }).ok);
});

test('parallax dangers: each hurts what sits in it, a Bulwark takes the edge off, and the Choir doesn\'t notice', () => {
  const harm = (kind, role, guard) => {
    const s = Rules.create(6), p = place(s, (q) => q.kind === kind), x = s.ships[0];
    if (!p) return null;
    chart(s, p); s.places[p.key].found = 1; // on the chart, so nobody sets a new course
    x.role = role; const st = Rules.stats(s, x);
    Object.assign(x, { hull: st.hull, supply: st.supply });
    if (guard) { s.ships[1].role = 'bulwark'; Object.assign(s.ships[1], { hull: 1e4 }); }
    const spot = { x: p.x + p.danger.r * 0.35, y: p.y };
    run(s, 12, () => { x.supply = st.supply; if (x.state !== 'adrift') { put(x, spot); x.post = null; } put(s.ships[1], guard ? { x: spot.x + 9000, y: spot.y } : s.W.home); s.ships[1].supply = 50; });
    return st.hull - x.hull;
  };
  for (const kind of ['stellar-black-hole', 'neutron-star', 'wolf-rayet', 'smbh']) {
    const bare = harm(kind, 'pathfinder', false), kept = harm(kind, 'pathfinder', true);
    assert(bare > 5, `${kind}: ${bare}`);
    assert(kept < bare * 0.6, `${kind}: ${kept} behind a Bulwark, ${bare} without`);
    assert.strictEqual(harm(kind, 'choir', false), 0, kind);
  }
});

test('parallax courses: once a danger is on the chart, ships fly round it', () => {
  const s = Rules.create(2), p = place(s, (q) => q.kind === 'stellar-black-hole'), x = s.ships[0], d = p.danger.r * 2.2;
  put(x, { x: p.x - d, y: p.y });
  lamp(s, { x: p.x - d, y: p.y }); lamp(s, { x: p.x + d, y: p.y });
  const to = { x: p.x + d, y: p.y + 100 };
  assert.strictEqual(Rules.preview(s, x.id, to).route.length, 1, 'straight through what nobody has seen');
  s.places[p.key].found = 1; s.places[p.key].known = 1;
  const again = Rules.unpack(Rules.pack(s)), route = [again.ships[0], ...Rules.preview(again, x.id, to).route];
  assert(route.length > 2);
  for (let i = 1; i < route.length; i++) for (let k = 0; k <= 1; k += 0.05) assert(dist({ x: route[i - 1].x + (route[i].x - route[i - 1].x) * k, y: route[i - 1].y + (route[i].y - route[i - 1].y) * k }, p) > p.danger.r * 0.98, 'inside the ring');
});

test('parallax rescue: a ship adrift is brought back by another alongside, or by a tug that leaves its data behind', () => {
  const s = Rules.create(1), [a, b] = s.ships;
  Object.assign(a, { state: 'adrift', supply: 0, x: s.W.home.x + s.homeLight * 1.1, y: s.W.home.y, carried: 12, route: [] });
  assert(!Rules.send(s, a.id, { x: 0, y: 0 }), 'it takes no orders');
  assert(Rules.send(s, b.id, { ship: a.id }));
  const log = run(s, 200, () => a.state !== 'adrift');
  assert(log.some((e) => e.type === 'rescued' && e.id === a.id && e.by === b.id));
  assert.strictEqual(a.carried, 12);
  Object.assign(a, { state: 'adrift', supply: 0, x: s.W.home.x + s.homeLight * 2, y: s.W.home.y, tow: 0, tug: 0 });
  put(b, s.W.home); b.post = null;
  assert(Rules.callTug(s, a.id));
  assert(run(s, Config.RESCUE.tug + 1).some((e) => e.type === 'tug'));
  assert.deepStrictEqual([a.state, a.carried], ['hold', 0]);
});

test('parallax fleet: charting a culture\'s station brings a ship; more are bought; a rogue planet is woken and carries its light', () => {
  const s = Rules.create(1), p = place(s, (q) => q.findings.some((f) => f.culture === 'android' && !f.waystation));
  const n = p.findings.findIndex((f) => f.culture === 'android' && !f.waystation);
  Object.assign(s.places[p.key], { known: 1, found: n, work: 0.999 });
  lamp(s, p);
  s.ships.forEach((x, i) => { put(x, { x: p.x + (i ? 30000 : 0), y: p.y + (i ? 0 : 30000) }); x.post = { key: p.key }; });
  assert(run(s, 1).some((e) => e.type === 'joined' && e.culture === 'android'));
  assert.strictEqual(s.ships[2].role, 'lamplighter');
  const w = place(s, (q) => q.kind === 'rogue-planet');
  assert(Rules.canWake(s, w.key), 'not before it is charted');
  chart(s, w); s.data = Config.WAKE_COST + Rules.shipCost(s);
  assert(Rules.hire(s, 'lens'));
  assert.strictEqual(Rules.hire(s, 'choir'), null, 'not before they are met');
  const v = Rules.wake(s, w.key);
  assert(v && s.data === 0);
  assert.strictEqual(Rules.wake(s, w.key), null);
  assert(Rules.litAt(s, v.x + 200000, v.y), 'light goes with it');
  assert(Rules.send(s, v.id, { x: v.x + 300000, y: v.y }));
  run(s, 60);
  assert(v.x > w.x + 50000 && v.state !== 'adrift');
});

test('parallax save: a game packed and unpacked goes on exactly as it would have; closed for a day, it is an hour further and nobody is hurt', () => {
  const { s } = play(3, 8);
  // Given something that takes longer than an hour to look at, so there is something to go on with.
  const big = place(s, (q) => q.kind === 'smbh');
  s.places[big.key].known = 1; lamp(s, { x: big.x + big.danger.r, y: big.y });
  put(s.ships[1], { x: big.x + big.danger.r + 9000, y: big.y }); s.ships[1].post = { key: big.key };
  s.upgrades.optics = 5;
  const copy = Rules.unpack(JSON.parse(JSON.stringify(Rules.pack(s))));
  assert.deepStrictEqual(Rules.pack(copy), Rules.pack(s));
  assert(JSON.stringify(Rules.pack(s)).length < 40000);
  const hull = copy.ships.map((x) => x.hull), before = copy.t, was = Rules.counts(copy);
  const got = Rules.away(copy, 86400);
  assert(copy.t - before <= Config.AWAY + 1 && copy.t - before > Config.AWAY * 0.9);
  copy.ships.forEach((x, i) => assert(x.hull >= hull[i] - 1e-6));
  assert.strictEqual(Rules.counts(copy).found - was.found, got.found);
});

test('parallax play: the same orders give the same game, and a simple player gets on, slowly', () => {
  const a = play(2, 15), b = play(2, 15);
  assert.deepStrictEqual(Rules.pack(a.s), Rules.pack(b.s));
  const c = Rules.counts(a.s);
  assert(a.s.goal >= 5, `goal ${a.s.goal}`);
  assert(c.done >= 6 && c.done < 60, `${c.done} plates`);
  assert(a.log.filter((e) => e.type === 'adrift').length <= 6);
});

test('parallax offline: parallax/sw.js keeps every file Parallax loads (npm run parallax:sw), the manifest and its icons among them', () => {
  const files = AppSw.appFiles('parallax');
  for (const f of ['./', 'manifest.webmanifest', 'src/main.js', 'src/parallax.css', 'icons/icon-512.png', 'icons/icon-180.png', '../src/ui/kit-line.css', '../src/world/galaxy.js']) assert(files.includes(f), f);
  assert(!files.some((f) => /\/(rpg|race|idle|sim|4x|perigee|blueshift|flight)\//.test(f) || f.endsWith('sw.js')), 'nothing of the other games, and not the worker itself');
  const { current, wanted } = AppSw.check('parallax');
  assert.strictEqual(current, wanted, 'parallax/sw.js: the file list is out of date: npm run parallax:sw');
});

finish('parallax');
