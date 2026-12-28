// Parallax's rules (parallax/README.md), with no page: the fleet, its light and supplies, surveying by lines of
// sight, the dangers, what data buys, and the goals. The state `s` is plain data but for `s.W` (the World it is
// played in), `s.watch`, `s.events` and what starts with `_`, which pack() leaves out.
//
//   Rules.create(seed) -> s                 a new game
//   Rules.pack(s) -> data, Rules.unpack(data) -> s
//   Rules.step(s, dt)                       dt up to about half a second; what happened is pushed on s.events:
//     { type: 'signal' | 'found' | 'done' | 'joined' | 'lit' | 'arrived' | 'back' | 'out' | 'felt' | 'pulse' |
//       'adrift' | 'rescued' | 'tug' | 'goal' | 'banked' | 'ping' | 'end', ... }
//   Rules.away(s, secs) -> { secs, data, found, done }     time that went by with the page closed: nothing hurts
//   Orders: send(s, id, post) -> bool, recall(s, id), stay(s, id)   post: { key } a place, { ship } one adrift, or { x, y }
//     preview(s, id, post) -> { x, y, route, secs, dark, use, stay, ok, why, danger, target, q, lines }   what sending would mean
//   beaconCost(s), canBeacon(s, id) -> why not | '', beacon(s, id); flare(s, beaconId), callTug(s, id)
//   ping(s, key), pingWait(s, key)
//   cost(s, upgrade), buy(s, upgrade); shipCost(s), hire(s, role); canWake(s, key) -> why not | '', wake(s, key)
//   stats(s, ship), lights(s), litAt(s, x, y), counts(s), goal(s) -> { ...GOALS row, n, of } | null
//   known(s, place) -> 0 unseen, 1 a signal, 2 named, 3 charted; feared(s, place): its danger is on the chart
//   beamAngle(place, t), pulseAt(place, t) -> { in, front }
// ES module (`Rules`); also runs in Node.

import { TAU, angleDiff, clamp, dist } from '../../src/core/math.js';
import { mulberry32, seeded } from '../../src/core/rng.js';
import { Config } from './config.js';
import { World } from './world.js';

const Rules = (() => {
  const { ROLES, SHIP, LIGHT, SURVEY, BEACON, PING, RESCUE, CAPTAIN, GRID, SPAN } = Config;
  const VERSION = 1, TICK = 0.25;

  // ---------- A game ----------
  function create(seed) {
    const W = World.create(seed), home = W.home;
    const near = W.places.filter((p) => p !== home && !p.path).map((p) => dist(p, home)).sort((a, b) => a - b);
    const s = {
      v: VERSION, seed, t: 0, data: 0, earned: 0, ships: [], beacons: [], places: {}, upgrades: {}, met: ['wedge', 'shard'], goal: 0, wide: 0, pings: {}, ids: 1, log: [], ended: false,
      // Home's light reaches past the second nearest place, however this galaxy fell.
      homeLight: Math.round(clamp(near[1] + 40000, ...LIGHT.home)),
      grid: new Uint8Array(GRID * GRID),
    };
    settle(s, W);
    for (const p of W.places) s.places[p.key] = { known: p.dark ? 0 : 1, found: 0, work: 0 };
    s.places[home.key] = { known: 1, found: home.findings.length, work: 0 };
    for (const role of Config.START) enlist(s, role, home);
    for (const l of lights(s)) reveal(s, l.x, l.y, l.r);
    look(s);
    s.events.length = 0;
    return s;
  }
  function settle(s, W) {
    Object.assign(s, { W, events: [], watch: new Map(), _tick: 0, _lights: null, _mapped: null, _rev: 0, _away: false, _fear: [] });
  }
  const pack = (s) => {
    const out = {};
    for (const [k, v] of Object.entries(s)) if (k !== 'W' && k !== 'events' && k !== 'watch' && k !== 'grid' && !k.startsWith('_')) out[k] = v;
    let hex = '';
    for (let i = 0; i < s.grid.length; i += 4) hex += (s.grid[i] | (s.grid[i + 1] << 1) | (s.grid[i + 2] << 2) | (s.grid[i + 3] << 3)).toString(16);
    out.map = hex;
    return JSON.parse(JSON.stringify(out, (k, v) => (k.startsWith('_') ? undefined : v)));
  };
  function unpack(d) {
    const { map, ...s } = JSON.parse(JSON.stringify(d));
    s.grid = new Uint8Array(GRID * GRID);
    for (let i = 0; i < s.grid.length; i++) s.grid[i] = (parseInt(map[i >> 2], 16) >> (i & 3)) & 1;
    settle(s, World.create(s.seed));
    for (const p of s.W.places) s.places[p.key] ||= { known: p.dark ? 0 : 1, found: 0, work: 0 };
    chartFears(s);
    return s;
  }

  // A new ship, with its captain, at a place.
  function enlist(s, role, at, extra = {}) {
    const R = ROLES[role], id = s.ids++, r = seeded(s.seed, `ship${id}`, 0x5419);
    const [first, last] = Config.CULTURES[R.culture].names, pick = (l) => l[Math.floor(r() * l.length)];
    const free = Config.SHIP_NAMES.filter((n) => !s.ships.some((x) => x.name === n));
    const a = r() * TAU, d = role === 'world' ? 0 : 26000;
    const ship = {
      id, role, name: pick(free.length ? free : ['Lark']), captain: { name: `${pick(first)} ${pick(last)}`, seed: Math.floor(r() * 1e9) }, seed: Math.floor(r() * 1e9),
      x: at.x + Math.cos(a) * d, y: at.y + Math.sin(a) * d, dir: a, state: 'hold', post: null, route: [], back: null, carried: 0, stun: 0, tow: 0, tug: 0, hull: 0, supply: 0, ...extra,
    };
    const st = stats(s, ship);
    ship.hull = st.hull; ship.supply = st.supply;
    s.ships.push(ship);
    return ship;
  }

  const boost = (s, id) => 1 + (s.upgrades[id] || 0) * Config.UPGRADES[id].k;
  function stats(s, ship) {
    const R = ROLES[ship.role];
    return {
      speed: SHIP.speed * R.speed * boost(s, 'drives'), hull: SHIP.hull * R.hull * boost(s, 'plating'), supply: SHIP.supply * R.supply * boost(s, 'stores'),
      sense: SHIP.sense * R.sense * boost(s, 'instruments'), range: SHIP.range * R.range * boost(s, 'optics'), detect: SHIP.detect * R.detect,
    };
  }

  // ---------- Places ----------
  const done = (s, p) => s.places[p.key].found >= p.findings.length;
  function known(s, p) { const q = s.places[p.key]; return q.found >= p.findings.length ? 3 : q.found > 0 ? 2 : q.known; }
  const feared = (s, p) => !!p.danger && (s.places[p.key].found > 0 || !!s.places[p.key].felt);
  const posOf = (s, p) => World.at(p, s.t);

  // ---------- Light ----------
  function lights(s) {
    if (!s._lights) {
      const out = [];
      for (const p of s.W.places) {
        if (!p.lit || !done(s, p)) continue;
        out.push({ key: p.key, kind: p.lit, x: p.x, y: p.y, r: p === s.W.home ? s.homeLight : LIGHT[p.lit], mend: p.lit === 'station' ? LIGHT.mendStation : LIGHT.mendBeacon });
      }
      for (const b of s.beacons) out.push({ beacon: b.id, kind: 'beacon', x: b.x, y: b.y, r: LIGHT.beacon * boost(s, 'lamps') * (b.flare > 0 ? BEACON.flare.k : 1), mend: LIGHT.mendBeacon });
      s._lights = out;
    }
    const moving = s.ships.filter((x) => ROLES[x.role].light && x.state !== 'adrift').map((x) => ({ ship: x.id, kind: 'ship', x: x.x, y: x.y, r: ROLES[x.role].light, mend: ROLES[x.role].mend || 0.8 }));
    return moving.length ? [...s._lights, ...moving] : s._lights;
  }
  // The light a point is in: the one that mends best, or null.
  function litAt(s, x, y, L = lights(s)) {
    let best = null;
    for (const l of L) if ((l.x - x) ** 2 + (l.y - y) ** 2 <= l.r * l.r && (!best || l.mend > best.mend)) best = l;
    return best;
  }
  // The nearest lit point a ship could wait at: a little inside a light's edge, and out of what is known to hurt.
  function harbour(s, x, y, not, L = lights(s)) {
    let best = null;
    for (const l of L) {
      if (l.ship === not) continue;
      const d = Math.hypot(l.x - x, l.y - y) || 1;
      for (const f of [0.9, 0.6, 0.3, 0.1]) {
        const k = Math.min(1, (l.r * f) / d), at = { x: l.x + (x - l.x) * k, y: l.y + (y - l.y) * k, out: d * (1 - k) };
        if (best && at.out >= best.out) break;
        if (bitten(s, at)) continue;
        best = at;
        break;
      }
    }
    return best || { x, y, out: 0 };
  }
  // In reach of a danger that is on the chart (and does harm).
  const bitten = (s, at) => s._fear.some((p) => { const c = World.at(p, s.t); return (c.x - at.x) ** 2 + (c.y - at.y) ** 2 < (p.danger.r * 1.03) ** 2; });
  const chartFears = (s) => { s._fear = s.W.places.filter((p) => feared(s, p) && p.danger.type !== 'silence' && p.danger.type !== 'dust'); };

  // ---------- The map: what has been seen ----------
  const cellOf = (s, v) => Math.floor(((v / (s.W.R * SPAN) + 1) / 2) * GRID);
  function reveal(s, x, y, r) {
    const size = (2 * s.W.R * SPAN) / GRID, i0 = cellOf(s, x - r), i1 = cellOf(s, x + r), j0 = cellOf(s, y - r), j1 = cellOf(s, y + r);
    for (let j = Math.max(0, j0); j <= Math.min(GRID - 1, j1); j++) {
      for (let i = Math.max(0, i0); i <= Math.min(GRID - 1, i1); i++) {
        const cx = (i + 0.5) * size - s.W.R * SPAN, cy = (j + 0.5) * size - s.W.R * SPAN;
        if (s.grid[j * GRID + i] || (cx - x) ** 2 + (cy - y) ** 2 > r * r) continue;
        s.grid[j * GRID + i] = 1;
        s._mapped = null; s._rev++;
      }
    }
  }
  function mapped(s) {
    if (s._mapped !== null) return s._mapped;
    let n = 0, of = 0;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      if (Math.hypot((i + 0.5) / GRID * 2 - 1, (j + 0.5) / GRID * 2 - 1) * SPAN > 1) continue;
      of++; n += s.grid[j * GRID + i];
    }
    return (s._mapped = n / of);
  }
  const notice = (s, p) => { if (s.places[p.key].known) return; s.places[p.key].known = 1; s.events.push({ type: 'signal', key: p.key }); };
  // What the ships, the posts and the pings notice.
  function look(s) {
    const eyes = s.ships.filter((x) => x.state !== 'adrift').map((x) => ({ x: x.x, y: x.y, r: stats(s, x).detect }));
    for (const l of lights(s)) if (!l.ship) eyes.push({ x: l.x, y: l.y, r: l.kind === 'nebula' ? l.r * 0.6 : l.r });
    // The lit parts only need marking when a light has changed; ships move.
    for (const e of s._seen === s._lights ? eyes.slice(0, s.ships.length) : eyes) reveal(s, e.x, e.y, e.r * 0.85);
    s._seen = s._lights;
    for (const p of s.W.places) {
      if (s.places[p.key].known || s.places[p.key].gone) continue;
      const at = posOf(s, p), k = (p.danger && p.danger.dark) || 1;
      if (eyes.some((e) => (e.x - at.x) ** 2 + (e.y - at.y) ** 2 < (e.r * k) ** 2)) notice(s, p);
    }
  }

  // ---------- Dangers ----------
  const phase0 = (p) => (p.seed % 997) / 997;
  const beamAngle = (p, t) => phase0(p) * TAU + (TAU * t) / p.danger.period;
  function pulseAt(p, t) {
    const D = p.danger, u = (t + phase0(p) * D.period) % D.period;
    return { in: D.period - u, front: u < D.secs ? (u / D.secs) * D.r : 0, u };
  }
  // What place p's danger does to a ship over dt: { hull, supply, stun, px, py (push, units), slow, drain }.
  function danger(s, p, ship, dt) {
    const D = p.danger, at = posOf(s, p), dx = at.x - ship.x, dy = at.y - ship.y, d = Math.hypot(dx, dy) || 1, k = 1 - d / D.r;
    if (k <= 0) return null;
    const out = { hull: 0, supply: 0, stun: 0, px: 0, py: 0, slow: 1, drain: 1 };
    switch (D.type) {
      case 'gravity': case 'wind': {
        const pull = D.pull * k ** 1.3 * dt;
        out.px = (dx / d) * pull; out.py = (dy / d) * pull;
        out.hull = D.dps * (D.type === 'gravity' ? k * k : k) * dt;
        break;
      }
      case 'radiation': out.hull = (0.4 + D.dps * k) * dt; break;
      case 'beam': {
        const a = Math.atan2(-dy, -dx);
        if (Math.abs(Math.sin(angleDiff(a, beamAngle(p, s.t)))) < D.width) out.hull = D.dps * (0.5 + 0.5 * k) * dt;
        break;
      }
      case 'pulse': {
        const now = pulseAt(p, s.t);
        if (now.u < D.secs + dt && d <= (Math.min(now.u, D.secs) / D.secs) * D.r && d > ((now.u - dt) / D.secs) * D.r) { out.hull = D.hull * (0.6 + 0.4 * k); out.supply = D.supply; out.stun = D.stun; out.pulse = true; }
        break;
      }
      case 'debris': out.slow = D.slow; if (ship.state === 'move') out.hull = D.dps * dt; break;
      case 'dust': out.slow = D.slow; out.drain = D.drain; break;
      default: out.drain = D.drain || 1;
    }
    return out;
  }
  const inDust = (s, x, y) => s.W.places.some((p) => p.danger && p.danger.type === 'dust' && Math.hypot(p.x - x, p.y - y) < p.danger.r);

  // ---------- Orders ----------
  // A way from a to b round the dangers on the chart, as points to fly through, b the last.
  function plan(s, a, b, immune, depth = 0) {
    if (!immune && depth < 4) {
      const L = dist(a, b);
      let worst = null;
      for (const p of s.W.places) {
        if (!feared(s, p) || p.danger.type === 'silence') continue;
        const c = posOf(s, p), r = p.danger.r * 1.04;
        if (dist(a, c) < r || dist(b, c) < r || !L) continue;
        const u = clamp(((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / (L * L), 0, 1), q = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }, d = dist(q, c);
        if (d < r && (!worst || r - d > worst.deep)) worst = { deep: r - d, c, r, q, d };
      }
      if (worst) {
        const { c, r, q, d } = worst, nx = d > 1 ? (q.x - c.x) / d : -(b.y - a.y) / L, ny = d > 1 ? (q.y - c.y) / d : (b.x - a.x) / L;
        const via = { x: c.x + nx * r * 1.22, y: c.y + ny * r * 1.22 };
        return [...plan(s, a, via, false, depth + 1), ...plan(s, via, b, false, depth + 1)];
      }
    }
    return [{ x: b.x, y: b.y }];
  }

  const headed = (x) => (x.route.length ? x.route[x.route.length - 1] : x);
  // Everyone who could watch a point, but one ship: where they are, or are going to be.
  function watchers(s, at, not) {
    const out = [];
    for (const x of s.ships) {
      if (x.id === not || x.state === 'adrift' || (x.back && !x.post)) continue;
      const h = x.back ? x._hold || h0(s, x) : headed(x);
      if (h && dist(h, at) <= stats(s, x).range) out.push(h);
    }
    for (const l of lights(s)) { const P = Config.POST[l.kind]; if (P && dist(l, at) <= P.range) out.push(l); }
    return out;
  }
  const h0 = (s, x) => (x.post && x.post.x !== undefined ? x.post : null);
  const angleAt = (at, a, b) => Math.abs(Math.sin(angleDiff(Math.atan2(a.y - at.y, a.x - at.x), Math.atan2(b.y - at.y, b.x - at.x))));

  // Where a ship should hold to watch a place: a wide angle to the others watching, out of its danger if its
  // instruments reach that far, and not far to go.
  function standoff(s, ship, p) {
    const at = posOf(s, p), st = stats(s, ship), others = watchers(s, at, ship.id), R = ROLES[ship.role];
    const D = p.danger, fear = feared(s, p) && !R.immune && D.type !== 'silence' ? D.r * 1.05 : 0, min = Math.max(16000, Math.min(p.r * 0.7, st.range * 0.5));
    let best = null;
    for (const f of [0.35, 0.55, 0.75, 0.93]) {
      const d = Math.max(min, f * st.range);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU, x = at.x + Math.cos(a) * d, y = at.y + Math.sin(a) * d;
        const q = others.reduce((m, o) => Math.max(m, angleAt(at, { x, y }, o)), 0);
        let v = 2.2 * q - 0.5 * (d / st.range) ** 2 - 0.9 * Math.hypot(x - ship.x, y - ship.y) / 400000;
        if (d < fear) v -= 3;
        if (!litAt(s, x, y)) v -= 0.35 + 0.8 * harbour(s, x, y).out / 300000;
        for (const o of s.W.places) if (o !== p && feared(s, o) && !R.immune && o.danger.type !== 'silence' && Math.hypot(o.x - x, o.y - y) < o.danger.r) v -= 2;
        if (!best || v > best.v) best = { v, x, y };
      }
    }
    return { x: best.x, y: best.y };
  }
  function goalOf(s, ship, post) {
    if (post.x !== undefined) return { x: post.x, y: post.y };
    if (post.ship !== undefined) { const o = s.ships.find((x) => x.id === post.ship), a = Math.atan2(ship.y - o.y, ship.x - o.x); return { x: o.x + Math.cos(a) * 5000, y: o.y + Math.sin(a) * 5000 }; }
    return standoff(s, ship, s.W.byKey.get(post.key));
  }

  // What a way costs a ship: { secs, dark (seconds out of the light), use (supplies, dust and silence counted) }.
  const drains = (s, x, y) => s.W.places.reduce((m, p) => (p.danger && p.danger.drain && !s.places[p.key].gone && Math.hypot(p.x - x, p.y - y) < p.danger.r ? Math.max(m, p.danger.drain / (p.danger.slow || 1)) : m), 1);
  function toll(s, from, route, speed, L) {
    const out = { secs: 0, dark: 0, use: 0 };
    let a = from;
    for (const b of route) {
      const len = dist(a, b), n = Math.max(1, Math.ceil(len / 25000)), t = len / n / speed;
      out.secs += len / speed;
      for (let i = 0; i < n; i++) {
        const x = a.x + (b.x - a.x) * (i + 0.5) / n, y = a.y + (b.y - a.y) * (i + 0.5) / n;
        if (!litAt(s, x, y, L)) { out.dark += t; out.use += t * drains(s, x, y); }
      }
      a = b;
    }
    return out;
  }

  function preview(s, id, post) {
    const ship = s.ships.find((x) => x.id === id), st = stats(s, ship), R = ROLES[ship.role];
    const to = goalOf(s, ship, post), route = plan(s, ship, to, R.immune), L = lights(s).filter((l) => l.ship !== id);
    const own = !!R.light, lit = !!litAt(s, to.x, to.y, L), go = toll(s, ship, route, st.speed, L);
    const back = lit ? 0 : toll(s, to, plan(s, to, harbour(s, to.x, to.y, id, L), R.immune), st.speed, L).use * CAPTAIN.margin + 3;
    const secs = go.secs, dark = go.dark, use = own ? 0 : go.use + back, spare = own || lit ? Infinity : ship.supply - use;
    const reach = own || (go.use < ship.supply * 0.97 && (lit || post.ship !== undefined || st.supply - use >= 8));
    // What is looked at from there, and how well.
    let target = post.key ? s.W.byKey.get(post.key) : null;
    if (!post.key && post.ship === undefined) target = nearest(s, to, st.range);
    if (target && done(s, target)) target = null;
    let q = 0, lines = 0;
    if (target) { const at = posOf(s, target), others = watchers(s, at, id); lines = others.length + 1; q = others.reduce((m, o) => Math.max(m, angleAt(at, to, o)), 0); }
    const hot = R.immune ? null : s.W.places.find((p) => feared(s, p) && dist(posOf(s, p), to) < p.danger.r) || null;
    return { x: to.x, y: to.y, route, secs, dark, use, stay: spare, ok: ship.state !== 'adrift' && reach, why: ship.state === 'adrift' ? 'adrift' : reach ? '' : 'far', danger: hot, target, q, lines };
  }
  function nearest(s, at, range, prefer) {
    let best = null;
    for (const p of s.W.places) {
      const q = s.places[p.key];
      if (!q.known || q.gone || q.found >= p.findings.length) continue;
      const d = dist(posOf(s, p), at);
      if (d > range) continue;
      const v = 1 - d / range + (prefer ? prefer(p) : 0);
      if (!best || v > best.v) best = { v, p };
    }
    return best && best.p;
  }

  function send(s, id, post) {
    const ship = s.ships.find((x) => x.id === id);
    if (!ship || ship.state === 'adrift') return false;
    const pv = preview(s, id, post);
    if (!pv.ok) return false;
    Object.assign(ship, { post: { ...post }, route: pv.route, state: 'move', back: null });
    return true;
  }
  function recall(s, id) {
    const ship = s.ships.find((x) => x.id === id);
    if (!ship || ship.state === 'adrift') return false;
    ship.post = null;
    turnBack(s, ship, 'recall');
    return true;
  }
  // Hold where it is, whatever it was doing.
  function stay(s, id) {
    const ship = s.ships.find((x) => x.id === id);
    if (!ship || ship.state === 'adrift') return false;
    Object.assign(ship, { post: { x: ship.x, y: ship.y }, route: [], state: 'hold', back: null });
    return true;
  }
  function turnBack(s, ship, why) {
    // A hurt ship makes for where it can be mended best; one short of supplies for the nearest light.
    const L = lights(s).filter((l) => l.ship !== ship.id), good = why === 'hull' ? L.filter((l) => l.mend >= LIGHT.mendStation && dist(l, ship) - l.r < ship.supply * stats(s, ship).speed * 0.7) : L;
    const to = harbour(s, ship.x, ship.y, ship.id, good.length ? good : L);
    ship._hold = ship.state === 'hold' ? { x: ship.x, y: ship.y } : headed(ship);
    ship.back = why;
    ship.route = plan(s, ship, to, ROLES[ship.role].immune);
    ship.state = 'move';
    if (why !== 'recall') s.events.push({ type: 'back', id: ship.id, why });
  }

  // ---------- A step ----------
  function step(s, dt) {
    s.t += dt;
    const L = lights(s);
    const hot = s.W.places.filter((p) => p.danger && !s.places[p.key].gone);
    for (const ship of s.ships) moveShip(s, ship, dt, L, hot);
    for (const ship of s.ships) if (ship.state === 'adrift') help(s, ship, dt);
    for (const b of s.beacons) { if (b.wait > 0) b.wait = Math.max(0, b.wait - dt); if (b.flare > 0 && (b.flare -= dt) <= 0) { b.flare = 0; s._lights = null; } }
    for (const [key, g] of Object.entries(s.pings)) {
      if (g.t < PING.secs) {
        g.t += dt;
        const o = s.W.byKey.get(key), r = PING.r * Math.min(1, g.t / PING.secs);
        reveal(s, o.x, o.y, r * 0.96);
        for (const p of s.W.places) if (!s.places[p.key].known && dist(posOf(s, p), o) < r) notice(s, p);
      } else if ((g.wait -= dt) <= 0) delete s.pings[key];
    }
    if ((s._tick += dt) >= TICK) {
      look(s);
      survey(s, s._tick);
      s._tick = 0;
      checkGoals(s);
    }
  }

  function moveShip(s, ship, dt, L, hot) {
    if (ship.state === 'adrift') return;
    const R = ROLES[ship.role], st = stats(s, ship);
    let slow = 1, drain = 1, px = 0, py = 0, hurt = 0, felt = false;
    ship.hot = false;
    if (!R.immune) {
      let shield = 1;
      for (const o of s.ships) { const S = ROLES[o.role]; if (S.shield && o.state !== 'adrift' && dist(o, ship) < S.aura) shield = Math.min(shield, S.shield); }
      for (const p of hot) {
        const e = danger(s, p, ship, dt);
        if (!e) continue;
        slow = Math.min(slow, e.slow); drain = Math.max(drain, e.drain);
        if (s._away || ship.safe > 0) continue;
        px += e.px * (shield < 1 ? 0.6 : 1); py += e.py * (shield < 1 ? 0.6 : 1);
        hurt += e.hull * shield;
        if (e.stun) ship.stun = Math.max(ship.stun, e.stun * shield);
        if (e.supply) ship.supply = Math.max(1, ship.supply - e.supply * shield);
        if (e.hull || e.px || e.py) ship.hot = true;
        if (e.pulse) s.events.push({ type: 'pulse', id: ship.id, key: p.key, hull: e.hull * shield });
        if (!feared(s, p) && (e.hull > 0 || e.slow < 1)) { s.places[p.key].felt = true; chartFears(s); notice(s, p); s.events.push({ type: 'felt', id: ship.id, key: p.key }); if (e.hull > 0) felt = true; }
      }
    }
    if (ship.safe > 0) ship.safe -= dt;
    // Hurt by something nobody knew was there: the captain lays a new course, now that it is on the chart.
    if (felt && !ship.back && !(ship.post && ship.post.ship !== undefined) && !(ship.post && ship.post.key && send(s, ship.id, ship.post))) { ship.post = null; turnBack(s, ship, 'hull'); }
    if (ship.stun > 0) ship.stun = Math.max(0, ship.stun - dt);
    // Flying, and being pulled. Holding, a ship's own thrust answers a gentle pull.
    if (ship.state === 'move' && ship.stun <= 0) {
      let left = st.speed * slow * dt;
      while (left > 0 && ship.route.length) {
        const to = ship.route[0], d = dist(ship, to);
        if (d > 1) ship.dir = Math.atan2(to.y - ship.y, to.x - ship.x);
        if (d <= left) { ship.x = to.x; ship.y = to.y; left -= d; ship.route.shift(); } else { ship.x += Math.cos(ship.dir) * left; ship.y += Math.sin(ship.dir) * left; left = 0; }
      }
      if (!ship.route.length) arrive(s, ship);
    }
    const p = Math.hypot(px, py);
    if (p > 0) { const k = ship.state === 'hold' ? Math.max(0, p - 2600 * dt) / p : 1; ship.x += px * k; ship.y += py * k; }

    // Supplies: refilled in the light, used in the dark, a Tender's first.
    const lit = litAt(s, ship.x, ship.y, L.filter((l) => l.ship !== ship.id));
    ship.lit = !!lit || !!R.light;
    ship.fed = false;
    if (ship.lit) {
      ship.supply = Math.min(st.supply, ship.supply + LIGHT.refill * dt * (R.supply > 2 ? 2 : 1));
      if (lit && !hurt) ship.hull = Math.min(st.hull, ship.hull + lit.mend * dt);
      if (ship.carried) { bank(s, ship.carried); s.events.push({ type: 'banked', id: ship.id, data: ship.carried }); ship.carried = 0; }
    } else {
      const t = s.ships.find((o) => ROLES[o.role].feed && o !== ship && o.state !== 'adrift' && o.supply > 12 && dist(o, ship) < ROLES[o.role].aura);
      if (t) { t.supply -= 0.6 * drain * dt; ship.fed = true; if (!hurt) ship.hull = Math.min(st.hull, ship.hull + ROLES[t.role].mend * dt); } else ship.supply -= drain * dt;
    }
    if (hurt) ship.hull -= hurt;
    if (ship.role === 'world') { ship.hull = st.hull; ship.supply = st.supply; }
    if (ship.hull <= 0 || ship.supply <= 0) {
      const why = ship.hull <= 0 ? 'hull' : 'supply';
      Object.assign(ship, { state: 'adrift', hull: Math.max(0, ship.hull), supply: Math.max(0, ship.supply), route: [], tow: 0, tug: 0, back: null, post: null });
      s.events.push({ type: 'adrift', id: ship.id, why });
      return;
    }
    // The captain's judgement: turn back while there is still enough to do it on, and go out again when mended.
    if (!ship.back && !R.immune) {
      const tow = ship.post && ship.post.ship !== undefined;
      if (ship.hull < st.hull * CAPTAIN.hull && !tow && (ship.hot || !ship.lit)) turnBack(s, ship, 'hull');
      else if (!ship.lit && !ship.fed && (ship._ask = (ship._ask || 0) - dt) <= 0) {
        // The way home is worked out again now and then: sooner, the closer it is to using everything aboard.
        const H = L.filter((l) => l.ship !== ship.id), need = toll(s, ship, plan(s, ship, harbour(s, ship.x, ship.y, ship.id, H), false), st.speed, H).use * CAPTAIN.margin + 3;
        if (ship.supply < need) turnBack(s, ship, 'supply'); else ship._ask = Math.min(1, (ship.supply - need) / 6);
      }
    }
    // Ships bound for the same place wait for each other, so there are two lines of sight when they get there.
    if (ship.back && ship.state === 'hold' && ship.post && ready(s, ship) && !(ship.post.key && s.ships.some((o) => o.back && o.post && o.post.key === ship.post.key && !ready(s, o)))) {
      const post = ship.post, was = ship._hold;
      ship.back = null;
      if (post.key && done(s, s.W.byKey.get(post.key))) ship.post = null;
      else if (post.ship !== undefined && !s.ships.some((o) => o.id === post.ship && o.state === 'adrift')) ship.post = null;
      else if (was && post.key) { ship.route = plan(s, ship, was, R.immune); ship.state = 'move'; s.events.push({ type: 'out', id: ship.id }); } else if (!send(s, ship.id, post)) ship.post = null;
      else s.events.push({ type: 'out', id: ship.id });
    }
  }
  const ready = (s, x) => { const st = stats(s, x); return x.state === 'hold' && x.supply >= st.supply * 0.98 && x.hull >= st.hull * CAPTAIN.ready; };
  function arrive(s, ship) {
    ship.state = 'hold';
    if (!ship.back) s.events.push({ type: 'arrived', id: ship.id });
    if (ship.back === 'recall') ship.back = null;
  }

  // A ship adrift: another alongside takes it in tow; failing that a tug from home, if one was called or nobody is left.
  function help(s, ship, dt) {
    const by = s.ships.find((o) => o.state !== 'adrift' && dist(o, ship) < RESCUE.reach);
    ship.tow = by ? ship.tow + dt * (by.role === 'tender' ? 2 : 1) : 0;
    if (ship.tug > 0 && (ship.tug -= dt) <= 0) {
      const st = stats(s, ship), h = s.W.home;
      Object.assign(ship, { state: 'hold', x: h.x + 20000, y: h.y + 20000, hull: st.hull * RESCUE.hull, supply: st.supply, tug: 0, tow: 0, carried: 0 });
      s.events.push({ type: 'tug', id: ship.id });
      return;
    }
    if (!ship.tug && s.ships.every((o) => o.state === 'adrift' || o.role === 'world')) ship.tug = RESCUE.tug / 3;
    if (ship.tow < RESCUE.secs) return;
    const st = stats(s, ship);
    Object.assign(ship, { state: 'hold', hull: st.hull * RESCUE.hull, supply: Math.max(st.supply * RESCUE.supply, 1), tow: 0, tug: 0, safe: RESCUE.safe });
    by.safe = RESCUE.safe;
    s.events.push({ type: 'rescued', id: ship.id, by: by.id });
    if (by.post && by.post.ship === ship.id) by.post = null;
    for (const x of [ship, by]) if (!litAt(s, x.x, x.y)) turnBack(s, x, 'recall');
  }
  function callTug(s, id) {
    const ship = s.ships.find((x) => x.id === id);
    if (!ship || ship.state !== 'adrift' || ship.tug) return false;
    ship.tug = RESCUE.tug;
    return true;
  }

  function bank(s, n) { s.data += n; s.earned += n; }

  // ---------- Surveying ----------
  function survey(s, dt) {
    const eyes = [];
    for (const x of s.ships) {
      if (x.state !== 'hold' || x.stun > 0 || x.back) continue;
      const st = stats(s, x);
      eyes.push({ ship: x, x: x.x, y: x.y, sense: st.sense * (ROLES[x.role].immune ? 1 : inDust(s, x.x, x.y) ? 0.4 : 1), range: st.range });
    }
    for (const l of lights(s)) { const P = Config.POST[l.kind]; if (P) eyes.push({ post: l, x: l.x, y: l.y, sense: P.sense * boost(s, 'instruments'), range: P.range }); }
    // Ships look at what they were sent to; the rest help whoever is near, or look at what is nearest.
    const watch = new Map(), asked = new Map();
    const put = (p, e) => { if (!watch.has(p.key)) watch.set(p.key, { place: p, eyes: [] }); watch.get(p.key).eyes.push(e); };
    const rest = [];
    for (const e of eyes) {
      const p = e.ship && e.ship.post && e.ship.post.key ? s.W.byKey.get(e.ship.post.key) : null;
      if (p && !done(s, p) && dist(posOf(s, p), e) <= e.range) { put(p, e); asked.set(p.key, (asked.get(p.key) || 0) + 1); } else rest.push(e);
    }
    for (const e of rest.sort((a, b) => !!b.ship - !!a.ship)) {
      const p = nearest(s, e, e.range, (q) => (asked.has(q.key) ? 2 : watch.has(q.key) ? 1 : 0));
      if (p) put(p, e);
    }
    for (const w of watch.values()) {
      const p = w.place, at = posOf(s, p), q = s.places[p.key];
      w.at = { x: at.x, y: at.y }; w.q = 0; w.pair = null;
      let power = 0;
      w.eyes.forEach((e, i) => {
        power += e.sense * (1 - 0.5 * (dist(e, at) / e.range) ** 2);
        for (let j = 0; j < i; j++) { const a = angleAt(at, e, w.eyes[j]); if (a > w.q) { w.q = a; w.pair = [w.eyes[j], e]; } }
      });
      w.lines = w.eyes.length;
      w.rate = power * (SURVEY.alone + SURVEY.angle * w.q) * (w.lines >= p.lines ? 1 : SURVEY.few) / (SURVEY.work * SURVEY.level[p.level]);
      if (w.q > 0.8 && w.eyes.some((e) => e.ship)) s.wide = 1;
      q.work += w.rate * dt;
      while (q.work >= 1 && q.found < p.findings.length) { q.work -= 1; found(s, p, w); }
    }
    s.watch = watch;
  }
  function found(s, p, w) {
    const q = s.places[p.key], f = p.findings[q.found++];
    const ships = w.eyes.filter((e) => e.ship), sent = w.eyes.some((e) => e.post || e.ship.lit) || !ships.length;
    if (sent) bank(s, f.pay); else ships[0].ship.carried += f.pay;
    s.events.push({ type: 'found', key: p.key, id: f.id, pay: f.pay, sent, n: q.found, of: p.findings.length });
    if (p.danger && q.found === 1) chartFears(s);
    if (f.culture && !f.waystation) meet(s, f.culture, p);
    if (q.found < p.findings.length) return;
    q.work = 0; q.at = Math.round(s.t);
    if (p.lit) { s._lights = null; s.events.push({ type: 'lit', key: p.key }); }
    if (p.faction === 'alien') meet(s, 'alien', p);
    s.events.push({ type: 'done', key: p.key });
    for (const x of s.ships) if (x.post && x.post.key === p.key) { x.post = null; if (x.state === 'hold' && !x.lit) turnBack(s, x, 'recall'); }
  }
  // The first station of a culture charted: they lend a ship.
  function meet(s, culture, p) {
    if (s.met.includes(culture)) return;
    s.met.push(culture);
    const role = Object.keys(ROLES).find((id) => id !== 'world' && ROLES[id].culture === culture);
    if (s.ships.length >= Config.FLEET_MAX) return;
    const ship = enlist(s, role, p);
    s.events.push({ type: 'joined', id: ship.id, culture, key: p.key });
  }

  // ---------- What data buys ----------
  const cost = (s, id) => { const n = s.upgrades[id] || 0; return n < Config.COSTS.length ? Config.COSTS[n] : null; };
  function buy(s, id) {
    const c = cost(s, id);
    if (c === null || s.data < c) return false;
    s.data -= c;
    s.upgrades[id] = (s.upgrades[id] || 0) + 1;
    s._lights = null;
    return true;
  }
  const beaconCost = (s) => Math.round(BEACON.cost * BEACON.growth ** s.beacons.length);
  function canBeacon(s, id) {
    const x = s.ships.find((o) => o.id === id);
    if (!x || x.state !== 'hold') return 'The ship has to be holding still';
    if (s.beacons.some((b) => dist(b, x) < BEACON.gap) || lights(s).some((l) => l.key && dist(l, x) < BEACON.gap)) return 'Too close to another light';
    if (s.data < beaconCost(s)) return `Needs ${beaconCost(s)} data`;
    return '';
  }
  function beacon(s, id) {
    if (canBeacon(s, id)) return null;
    const x = s.ships.find((o) => o.id === id), b = { id: s.ids++, x: x.x, y: x.y, flare: 0, wait: 0 };
    s.data -= beaconCost(s);
    s.beacons.push(b);
    s._lights = null;
    s.events.push({ type: 'lit', beacon: b.id });
    return b;
  }
  function flare(s, id) {
    const b = s.beacons.find((x) => x.id === id);
    if (!b || b.wait > 0) return false;
    b.flare = BEACON.flare.secs; b.wait = BEACON.flare.wait;
    s._lights = null;
    return true;
  }
  const pingWait = (s, key) => (s.pings[key] ? Math.max(0, PING.secs - s.pings[key].t) + s.pings[key].wait : 0);
  function ping(s, key) {
    const p = s.W.byKey.get(key);
    if (!p || p.lit !== 'station' || !done(s, p) || s.pings[key]) return false;
    s.pings[key] = { t: 0, wait: PING.wait };
    s.events.push({ type: 'ping', key });
    return true;
  }
  const shipCost = (s) => Math.round(Config.SHIP_COST.base * Config.SHIP_COST.growth ** Math.max(0, s.ships.filter((x) => x.role !== 'world').length - 2));
  const hireable = (s) => Object.keys(ROLES).filter((id) => id !== 'world' && s.met.includes(ROLES[id].culture));
  function hire(s, role) {
    if (!hireable(s).includes(role) || s.ships.length >= Config.FLEET_MAX || s.data < shipCost(s)) return null;
    s.data -= shipCost(s);
    return enlist(s, role, s.W.home, { hired: true });
  }
  function canWake(s, key) {
    const p = s.W.byKey.get(key);
    if (p.kind !== 'rogue-planet' || !done(s, p) || s.places[key].gone) return 'Not a world that can be woken';
    if (!s.met.includes('android')) return 'Only the Androids know how. Find them first';
    if (s.ships.some((x) => x.role === 'world')) return 'One world under way is enough';
    if (s.data < Config.WAKE_COST) return `Needs ${Config.WAKE_COST} data`;
    return '';
  }
  function wake(s, key) {
    if (canWake(s, key)) return null;
    const p = s.W.byKey.get(key);
    s.data -= Config.WAKE_COST;
    s.places[key].gone = true;
    return enlist(s, 'world', p, { name: p.name, planet: key });
  }

  // ---------- The goals ----------
  function counts(s) {
    const c = { found: 0, wide: s.wide, done: 0, systems: 0, beacons: s.beacons.length, met: s.met.length, dangers: 0, holes: 0, aliens: 0, core: 0, wonders: 0, worlds: s.ships.filter((x) => x.role === 'world').length };
    c.upgrades = Object.values(s.upgrades).reduce((a, b) => a + b, 0) + s.ships.filter((x) => x.hired).length;
    c.mapped = mapped(s);
    for (const p of s.W.places) {
      if (p === s.W.home) continue;
      const n = s.places[p.key].found;
      c.found += n;
      if (n) for (let i = 0; i < n; i++) if (p.findings[i].wonder) c.wonders++;
      if (n < p.findings.length) continue;
      c.done++;
      if (p.kind === 'system') c.systems++;
      if (p.danger) c.dangers++;
      if (p.kind === 'stellar-black-hole') c.holes++;
      if (p.faction === 'alien') c.aliens++;
      if (p.kind === 'smbh') c.core = 1;
    }
    return c;
  }
  function goal(s) {
    const G = Config.GOALS[s.goal];
    if (!G) return null;
    const [n, of] = G.need(counts(s));
    return { ...G, n: Math.min(n, of), of };
  }
  function checkGoals(s) {
    const g = goal(s);
    if (!g || g.n < g.of) return;
    s.goal++;
    bank(s, g.pay);
    s.events.push({ type: 'goal', id: g.id, title: g.title, pay: g.pay });
    if (g.id === 'core') { s.ended = true; s.events.push({ type: 'end' }); }
  }

  // The time the page was closed: the same rules in longer steps, with nothing hurting, until nothing is going on.
  function away(s, secs) {
    const from = { data: s.earned, found: counts(s).found, done: counts(s).done }, total = Math.min(secs, Config.AWAY);
    // Who joined and what was reached are left on s.events, to be told; the rest is in the sums.
    const kept = [];
    s._away = true;
    let t = 0;
    for (; t < total; t += 0.5) {
      step(s, 0.5);
      if (!s.watch.size && s.ships.every((x) => x.state === 'hold' && !x.back)) break;
      kept.push(...s.events.filter((e) => ['joined', 'goal', 'end'].includes(e.type)));
      s.events.length = 0;
    }
    s._away = false;
    const to = counts(s), out = { secs: Math.round(t), data: s.earned - from.data, found: to.found - from.found, done: to.done - from.done };
    s.events.push(...kept);
    return out;
  }

  // The random stream the page's words come from, so they differ from ship to ship.
  const voice = (ship, n) => mulberry32(ship.captain.seed + n);

  return {
    create, pack, unpack, step, away, send, recall, stay, preview, beaconCost, canBeacon, beacon, flare, callTug, ping, pingWait, cost, buy, shipCost, hireable, hire, canWake, wake,
    stats, lights, litAt, counts, goal, known, feared, done, beamAngle, pulseAt, posOf, mapped, watchers, angleAt, voice, VERSION,
  };
})();

export { Rules };
