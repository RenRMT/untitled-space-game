// A run of Blueshift (blueshift/README.md): the ship, what comes at it and everything they fire, a
// fixed step (DT) at a time. No drawing and no page: what happened is left in run.events for main.js
// to show, play and buzz, and is the same for the same seed and the same moves (the tests play it).
//
//   Run.create({ seed, sector, upgrades, h }) -> run   sector: where to set out (0 the first)
//   Run.step(run, dt)            one step (Run.DT)
//   Run.move(run, dx, dy)        the ship by that much, kept in the field (a drag, a key held)
//   Run.nova(run) -> bool        set the Nova off, if it's charged
//   Run.resize(run, h)           the field's height, when the screen turns or its bars come and go
//   run.phase                    'waves', 'warning' (a boss is coming), 'boss', 'clear' (the sector's
//                                results), then the next sector's 'waves'; run.over ends it
//   run.events: [{ type, ... }]  shot, hit, kill, bang, gem, crate, graze, hurt, nova, nova-ready,
//                                wave, warning, boss, phase, boss-down, clear, sector, beam, over
// ES module (`Run`); also runs in Node (the tests).

import { angleDiff, clamp, TAU } from '../../src/core/math.js';
import { mulberry32, weightedPick } from '../../src/core/rng.js';
import { Config } from './config.js';
import { Waves } from './waves.js';

const Run = (() => {
  const DT = 1 / 60;
  const { FIELD, PLAYER, WEAPONS, LEVELS, MISSILE, NOVA, ENEMIES, SCORE, CRATES, SHOW, UPGRADES } = Config;
  const W = FIELD.w, DOWN = Math.PI / 2;
  const level = (up, id) => (up[id] || 0) * UPGRADES[id].step;

  function create({ seed = 1, sector = 0, upgrades = {}, h = FIELD.h } = {}) {
    const hull = Math.min(PLAYER.hullMax, PLAYER.hull + level(upgrades, 'hull'));
    const s = {
      seed, rnd: mulberry32(seed >>> 0), t: 0, h, over: false, events: [],
      ship: { x: W / 2, y: h * 0.78, vx: 0, hull, hullMax: hull, safe: 2, cool: 0, missileCool: 0 },
      weapon: 'cannon', power: clamp(1 + level(upgrades, 'launch') + Math.min(2, sector), 1, LEVELS), missiles: level(upgrades, 'missiles'),
      boost: 1 + level(upgrades, 'guns'), novaRate: 1 + level(upgrades, 'nova'), magnet: PLAYER.magnet + level(upgrades, 'magnet'),
      nova: NOVA.full / 2, score: 0, scrap: 0, chain: 0, bestChain: 0, kills: 0, grazes: 0, cleared: [],
      enemies: [], shots: [], bullets: [], gems: [], crates: [], beams: [], queue: [], boss: null, ids: 0,
    };
    enter(s, sector);
    return s;
  }
  const emit = (s, type, o) => s.events.push({ type, ...o });
  const mult = (s) => Config.multOf(s.chain);
  const score = (s, n, x, y) => { const got = Math.round(n * mult(s)); s.score += got; return got; };

  function enter(s, n) {
    Object.assign(s, {
      sector: n, def: Config.sectorAt(n), hard: Config.toughness(n), phase: 'waves', wave: 0, wait: Config.WAVES.first, timer: 0,
      tally: { came: 0, killed: 0, hits: 0 }, boss: null, queue: [],
    });
    emit(s, 'sector', { n, label: s.def.label });
  }

  function move(s, dx, dy) {
    const p = s.ship;
    p.x = clamp(p.x + dx, 14, W - 14);
    p.y = clamp(p.y + dy, s.h * 0.12, s.h - 26);
  }
  function resize(s, h) { s.ship.y = clamp(s.ship.y + h - s.h, 40, h - 26); s.h = h; }

  // ---------- What comes ----------
  function spawn(s, spec) {
    const d = ENEMIES[spec.kind], size = spec.size || 1;
    const e = {
      id: ++s.ids, kind: spec.kind, path: spec.path, t: 0, x: spec.path.x ?? -60, y: -60, angle: DOWN, r: d.r * size, size: d.size * size, seed: Math.floor(s.rnd() * 4),
      hp: d.hp * size * s.hard.hp, flash: 0, cool: d.fire ? d.fire.first * (0.8 + s.rnd() * 0.4) : 0, drop: !!spec.drop, burst: 0,
    };
    e.max = e.hp;
    s.enemies.push(e);
    if (spec.kind !== 'rock') s.tally.came++;
  }
  function wave(s, id, drop) {
    const list = Waves.make(id, { rnd: s.rnd, h: s.h, extra: s.hard.extra });
    // The one that carries a crate: the toughest, or the last of a flight of equals.
    if (drop) list.reduce((a, b) => (ENEMIES[b.kind].hp >= ENEMIES[a.kind].hp ? b : a)).drop = true;
    s.queue.push(...list.map((o) => ({ ...o, delay: o.delay + 0.01 })));
  }
  function queue(s, dt) {
    for (const o of s.queue) if ((o.delay -= dt) <= 0) spawn(s, o);
    s.queue = s.queue.filter((o) => o.delay > 0);
  }

  function pace(s, dt) {
    if (s.phase === 'waves') {
      const empty = !s.enemies.length && !s.queue.length;
      s.wait -= dt;
      if (empty) s.wait = Math.min(s.wait, s.wave ? Config.WAVES.quick : Config.WAVES.first);
      if (s.wave < s.def.waves.length) {
        if (s.wait > 0) return;
        wave(s, s.def.waves[s.wave], s.wave % Config.DROP_EVERY === 1);
        s.wave++;
        s.wait = s.hard.gap;
        emit(s, 'wave', { n: s.wave });
      } else if (empty) { s.phase = 'warning'; s.timer = SHOW.warning; emit(s, 'warning', { name: s.def.boss.name }); }
    } else if (s.phase === 'warning') {
      if ((s.timer -= dt) <= 0) {
        const d = s.def.boss, hp = d.hp * (1 + 0.8 * s.def.lap);
        s.boss = { id: ++s.ids, boss: true, d, x: W / 2, y: -d.size, r: d.r, size: d.size, hp, max: hp, t: 0, flash: 0, angle: DOWN, stage: 0, turn: 0, attack: null, rest: 1.6, seed: 1 };
        s.phase = 'boss';
        emit(s, 'boss', { name: d.name });
      }
    } else if (s.phase === 'clear' && (s.timer -= dt) <= 0) {
      s.ship.hull = Math.min(s.ship.hullMax, s.ship.hull + 1);
      enter(s, s.sector + 1);
    }
  }

  // ---------- Enemy fire ----------
  const bullet = (s, x, y, a, v, kind = 0, r = 5) => s.bullets.push({ x, y, vx: Math.cos(a) * v * s.hard.v, vy: Math.sin(a) * v * s.hard.v, r, kind, grazed: false });
  const aim = (s, o) => Math.atan2(s.ship.y - o.y, s.ship.x - o.x);
  function shoot(s, o, f, k = 0) {
    const a = aim(s, o), n = f.n && Math.round(f.n * s.hard.more);
    if (f.kind === 'aim') bullet(s, o.x, o.y, a, f.v);
    else if (f.kind === 'fan') for (let i = 0; i < n; i++) bullet(s, o.x, o.y, a + (i / (n - 1) - 0.5) * f.spread, f.v, 1);
    else if (f.kind === 'ring') for (let i = 0; i < n; i++) bullet(s, o.x, o.y, ((i + (k % 2) / 2) / n) * TAU, f.v, 2, 5.5);
    else if (f.kind === 'burst') bullet(s, o.x, o.y, a, f.v, 1);
  }

  function enemies(s, dt) {
    for (const e of s.enemies) {
      e.t += dt;
      e.flash = Math.max(0, e.flash - dt);
      const d = ENEMIES[e.kind], p = e.path;
      if (p.type === 'dart') dart(s, e, dt);
      else {
        const at = Waves.at(p, e.t);
        e.x = at.x; e.y = at.y; e.angle = e.kind === 'turret' ? aim(s, e) : at.angle; e.gone = at.done;
      }
      if (e.y > s.h + 50 || e.x < -120 || e.x > W + 120) e.gone = true;
      // Nothing fires from off the field, from below, or right on top of the ship.
      const clear = e.y > 10 && e.y < s.ship.y - 60 && e.y < s.h * 0.72 && e.x > 0 && e.x < W;
      if (d.fire && clear) {
        e.cool -= dt * s.hard.rate;
        if (e.cool <= 0) {
          shoot(s, e, d.fire, e.id);
          if (d.fire.kind === 'burst' && ++e.burst % d.fire.n) e.cool = 0.14; else e.cool = d.fire.every;
        }
      }
      if (!e.gone && Math.hypot(e.x - s.ship.x, e.y - s.ship.y) < e.r * 0.8 + PLAYER.r && s.ship.safe <= 0) { hurt(s); damage(s, e, 20); }
    }
    s.enemies = s.enemies.filter((e) => !e.gone && !e.dead);
  }
  function dart(s, e, dt) {
    const come = 0.9, look = 0.75;
    if (e.t < come + look) {
      const k = Math.min(1, e.t / come);
      e.x = e.path.x; e.y = -40 + (e.path.y + 40) * (1 - (1 - k) ** 2);
      if (e.t < come + look * 0.6) e.angle += clamp(angleDiff(aim(s, e), e.angle), -7 * dt, 7 * dt);
      e.aiming = e.t > come * 0.8;
    } else {
      e.aiming = false;
      const v = Math.min(430, 80 + (e.t - come - look) * 900) * s.hard.v;
      e.x += Math.cos(e.angle) * v * dt; e.y += Math.sin(e.angle) * v * dt;
      if (e.y < -60) e.gone = true;
    }
  }

  // ---------- The boss ----------
  function boss(s, dt) {
    const b = s.boss;
    if (!b) return;
    b.t += dt;
    b.flash = Math.max(0, b.flash - dt);
    const home = 90 + b.size * 0.9, in0 = Math.min(1, b.t / 1.8);
    b.x = W / 2 + Math.sin(Math.max(0, b.t - 1.8) * 0.55) * 78;
    b.y = -b.size + (home + b.size) * (1 - (1 - in0) ** 3) + Math.sin(b.t * 1.1) * 7;
    if (Math.hypot(b.x - s.ship.x, b.y - s.ship.y) < b.r * 0.85 + PLAYER.r && s.ship.safe <= 0) hurt(s);
    if (in0 < 1) return;
    const phases = b.d.phases, next = phases[b.stage + 1];
    if (next && b.hp / b.max <= next.at) {
      b.stage++; b.turn = 0; b.attack = null; b.rest = 1.3;
      sweep(s, b.x, b.y, 1e4); // a new phase starts with a clean sky
      emit(s, 'phase', { x: b.x, y: b.y });
    }
    if (!b.attack) {
      if ((b.rest -= dt) > 0) return;
      const list = phases[b.stage].attacks, d = list[b.turn++ % list.length];
      b.attack = { d, t: 0, k: 0, spin: s.rnd() * TAU };
      if (d.kind === 'adds') wave(s, d.wave, b.turn % 2 === 0);
      if (d.kind === 'beam') beams(s, d);
    }
    const a = b.attack, d = a.d;
    a.t += dt;
    if (d.every) while (a.t >= a.k * d.every && a.k * d.every < d.dur) { volley(s, b, a, d); a.k++; }
    if (a.t >= d.dur) { b.attack = null; b.rest = 0.9 / s.hard.rate; }
  }
  function volley(s, b, a, d) {
    const y = b.y + b.r * 0.5;
    if (d.kind === 'fan' || d.kind === 'ring') shoot(s, { x: b.x, y }, d, a.k);
    else if (d.kind === 'burst') for (let i = 0; i < d.n; i++) for (const k of [-1, 1]) { const o = { x: b.x + k * b.r * 0.8, y }; bullet(s, o.x, o.y, aim(s, o), d.v * (1 - i * 0.07), 1); }
    else if (d.kind === 'spiral') for (let i = 0; i < d.arms; i++) bullet(s, b.x, b.y, a.spin + a.t * d.spin + (i / d.arms) * TAU, d.v, 2);
    else if (d.kind === 'rain') bullet(s, 12 + s.rnd() * (W - 24), -10, DOWN + (s.rnd() - 0.5) * 0.3, d.v * (0.8 + s.rnd() * 0.5));
    else if (d.kind === 'wall') { // a row across the field with one way through, near enough to the last to reach
      a.gap = clamp((a.gap ?? s.ship.x) + (s.rnd() - 0.5) * 190, 50, W - 50);
      for (let x = 10; x < W; x += 20) if (Math.abs(x - a.gap) > 38) bullet(s, x, -10, DOWN, d.v, 1);
    }
  }
  // Beams down the field: a thin line first (warn), then the beam; one always where the ship is.
  function beams(s, d) {
    const lane = W / 6, mine = clamp(Math.floor(s.ship.x / lane), 0, 5), at = [mine], rest = [0, 1, 2, 3, 4, 5].filter((i) => i !== mine);
    while (at.length < d.n) at.push(...rest.splice(Math.floor(s.rnd() * rest.length), 1));
    for (const i of at) s.beams.push({ x: (i + 0.5) * lane, w: 40, warn: 1.1, live: 0.8 });
    emit(s, 'beam', {});
  }

  // ---------- The ship's fire ----------
  function guns(s, dt) {
    const p = s.ship, w = WEAPONS[s.weapon];
    if (s.phase === 'clear') return;
    p.cool -= dt;
    if (p.cool <= 0) {
      p.cool += w.every;
      for (const [dx, a, dmg] of w.levels[s.power - 1]) s.shots.push({ kind: s.weapon, x: p.x + dx, y: p.y - 18, vx: Math.sin(a) * w.speed, vy: -Math.cos(a) * w.speed, r: w.r, dmg: dmg * s.boost, splash: w.splash, hit: w.pierce ? new Set() : null });
      emit(s, 'shot', { weapon: s.weapon });
    }
    if (s.missiles && (p.missileCool -= dt) <= 0 && targets(s).length) {
      p.missileCool = MISSILE.every;
      for (let i = 0; i < s.missiles; i++) {
        const k = i % 2 ? 1 : -1, a = -DOWN + k * (0.7 + 0.25 * Math.floor(i / 2));
        s.shots.push({ kind: 'missile', x: p.x + k * 10, y: p.y, a, vx: Math.cos(a) * 200, vy: Math.sin(a) * 200, r: MISSILE.r, dmg: MISSILE.dmg * s.boost, splash: MISSILE.splash, life: MISSILE.life });
      }
      emit(s, 'missile', {});
    }
  }
  const targets = (s) => (s.boss ? [s.boss, ...s.enemies] : s.enemies).filter((e) => !e.dead && e.y > -8);
  function shots(s, dt) {
    const list = targets(s);
    for (const b of s.shots) {
      if (b.kind === 'missile') {
        let best = null, near = Infinity;
        for (const e of list) { if (e.dead) continue; const d = Math.hypot(e.x - b.x, e.y - b.y); if (d < near) { near = d; best = e; } }
        if (best) b.a += clamp(angleDiff(Math.atan2(best.y - b.y, best.x - b.x), b.a), -MISSILE.turn * dt, MISSILE.turn * dt);
        b.vx = Math.cos(b.a) * MISSILE.speed; b.vy = Math.sin(b.a) * MISSILE.speed;
        if ((b.life -= dt) <= 0) b.gone = true;
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y < -20 || b.y > s.h + 20 || b.x < -20 || b.x > W + 20) { b.gone = true; continue; }
      for (const e of list) {
        if (e.dead || (b.hit && b.hit.has(e.id)) || Math.abs(e.x - b.x) > e.r + b.r || Math.hypot(e.x - b.x, e.y - b.y) > e.r + b.r) continue;
        emit(s, 'hit', { x: b.x, y: b.y, kind: b.kind });
        damage(s, e, b.dmg);
        if (b.splash) for (const o of list) if (o !== e && !o.dead && Math.hypot(o.x - b.x, o.y - b.y) < b.splash + o.r) damage(s, o, b.dmg / 2);
        if (b.hit) b.hit.add(e.id); else { b.gone = true; break; }
      }
    }
    s.shots = s.shots.filter((b) => !b.gone);
  }

  function damage(s, e, n) {
    if (e.dead || (e.boss && e.t < 1.8)) return;
    e.hp -= n;
    e.flash = 0.07;
    if (e.hp > 0) return;
    e.dead = true;
    if (e.boss) { bossDown(s, e); return; }
    const d = ENEMIES[e.kind], was = mult(s);
    if (e.kind !== 'rock') { s.kills++; s.tally.killed++; s.chain++; s.bestChain = Math.max(s.bestChain, s.chain); }
    charge(s, NOVA.kill);
    const got = score(s, d.score, e.x, e.y);
    gems(s, e.x, e.y, d.scrap);
    if (e.drop) crate(s, e.x, e.y);
    emit(s, 'kill', { x: e.x, y: e.y, kind: e.kind, size: e.size, seed: e.seed, angle: e.angle, score: got, mult: mult(s), up: mult(s) > was });
  }
  function bossDown(s, b) {
    const { tally, ship } = s;
    s.boss = null; s.enemies = []; s.queue = []; s.beams = [];
    sweep(s, b.x, b.y, 1e4);
    gems(s, b.x, b.y, 30 + 8 * s.sector);
    const medals = ['clear'];
    if (tally.came && tally.killed / tally.came >= SCORE.sweepAt) medals.push('sweep');
    if (!tally.hits) medals.push('untouched');
    const bonus = SCORE.sector * (s.sector + 1) + (medals.includes('sweep') ? SCORE.sweep : 0) + (medals.includes('untouched') ? SCORE.untouched : 0);
    s.score += bonus;
    s.cleared.push({ n: s.sector, medals });
    s.phase = 'clear'; s.timer = SHOW.clear;
    ship.safe = Math.max(ship.safe, SHOW.clear + 1.5);
    emit(s, 'boss-down', { x: b.x, y: b.y, size: b.size });
    emit(s, 'clear', { n: s.sector, label: s.def.label, medals, bonus, share: tally.came ? tally.killed / tally.came : 1 });
  }

  // ---------- Bullets, gems, crates and the ship ----------
  function charge(s, n) {
    const was = s.nova;
    s.nova = Math.min(NOVA.full, s.nova + n * s.novaRate);
    if (was < NOVA.full && s.nova >= NOVA.full) emit(s, 'nova-ready', {});
  }
  // Bullets within r of a point gone, leaving a gem for every few of them.
  function sweep(s, x, y, r, pay = 4) {
    let n = 0;
    s.bullets = s.bullets.filter((b) => {
      if (Math.hypot(b.x - x, b.y - y) > r) return true;
      if (++n % pay === 0 && b.y > 0 && b.y < s.h) gems(s, b.x, b.y, 1);
      emit(s, 'fizz', { x: b.x, y: b.y });
      return false;
    });
  }
  function gems(s, x, y, n) {
    while (n > 0) {
      const v = n >= 12 ? 5 : 1, a = s.rnd() * TAU, u = 30 + s.rnd() * 90;
      s.gems.push({ x, y, vx: Math.cos(a) * u, vy: Math.sin(a) * u - 30, v, t: 0, id: ++s.ids });
      n -= v;
    }
  }
  function crate(s, x, y) {
    const hurtBy = s.ship.hullMax - s.ship.hull;
    const kind = weightedPick(Object.entries(CRATES).map(([id, c]) => {
      if (id === 'hull') return [id, hurtBy * 3];
      if (id === 'power' || id === s.weapon) return [id, s.power < LEVELS ? c.weight : 0];
      if (id === 'missile') return [id, s.missiles < MISSILE.max ? c.weight : 0];
      return [id, c.weight];
    }), s.rnd());
    s.crates.push({ kind, x: clamp(x, 24, W - 24), y: Math.max(20, y), vx: (s.rnd() < 0.5 ? -1 : 1) * 38, t: 0 });
  }
  function open(s, kind) {
    const c = CRATES[kind];
    if (kind === 'power') s.power = Math.min(LEVELS, s.power + 1);
    else if (c.weapon) { if (s.weapon === kind) s.power = Math.min(LEVELS, s.power + 1); else s.weapon = kind; }
    else if (kind === 'missile') s.missiles = Math.min(MISSILE.max, s.missiles + 1);
    else if (kind === 'hull') s.ship.hull = Math.min(s.ship.hullMax, s.ship.hull + 1);
    else if (kind === 'nova') charge(s, 40);
    score(s, SCORE.crate);
    emit(s, 'crate', { kind, x: s.ship.x, y: s.ship.y });
  }

  function hurt(s) {
    const p = s.ship;
    if (p.safe > 0 || s.over) return;
    p.hull--;
    p.safe = PLAYER.invuln;
    s.chain = Math.floor(s.chain / 2);
    s.tally.hits++;
    sweep(s, p.x, p.y, PLAYER.clear, 1e9);
    emit(s, 'hurt', { x: p.x, y: p.y, hull: p.hull });
    if (p.hull <= 0) { s.over = true; emit(s, 'over', { x: p.x, y: p.y }); } else if (s.power > 1 && s.power > Math.min(3, 1 + s.sector)) s.power--;
  }
  function nova(s) {
    if (s.over || s.nova < NOVA.full || s.phase === 'clear') return false;
    s.nova = 0;
    s.ship.safe = Math.max(s.ship.safe, NOVA.invuln);
    sweep(s, s.ship.x, s.ship.y, 1e4);
    s.beams = [];
    emit(s, 'nova', { x: s.ship.x, y: s.ship.y });
    for (const e of targets(s)) damage(s, e, NOVA.dmg * s.boost * (1 + 0.15 * s.sector));
    s.enemies = s.enemies.filter((e) => !e.dead);
    return true;
  }

  function bullets(s, dt) {
    const p = s.ship;
    for (const b of s.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y > s.h + 12 || b.y < -40 || b.x < -12 || b.x > W + 12) { b.gone = true; continue; }
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (p.safe > 0 || s.over) continue;
      if (d < b.r * 0.75 + PLAYER.r) { b.gone = true; b.struck = true; } else if (d < PLAYER.graze + b.r && !b.grazed) {
        b.grazed = true; s.grazes++; score(s, SCORE.graze); charge(s, NOVA.graze);
        emit(s, 'graze', { x: b.x, y: b.y });
      }
    }
    const struck = s.bullets.some((b) => b.struck);
    s.bullets = s.bullets.filter((b) => !b.gone);
    if (struck) hurt(s);
    for (const b of s.beams) {
      if (b.warn > 0) { if ((b.warn -= dt) <= 0) emit(s, 'beam-on', {}); continue; }
      b.live -= dt;
      if (Math.abs(b.x - p.x) < b.w / 2 && p.safe <= 0) hurt(s);
    }
    s.beams = s.beams.filter((b) => b.live > 0);
  }
  function loot(s, dt) {
    const p = s.ship, pull = s.phase === 'clear' ? 1e4 : s.magnet;
    for (const g of s.gems) {
      g.t += dt;
      const dx = p.x - g.x, dy = p.y - g.y, d = Math.hypot(dx, dy) || 1;
      if ((d < pull || g.held) && g.t > 0.25 && !s.over) { g.held = true; const v = 260 + g.t * 160; g.vx = (dx / d) * v; g.vy = (dy / d) * v; }
      else { g.vx *= 1 - 2.2 * dt; g.vy += (62 - g.vy) * 2.2 * dt; }
      g.x += g.vx * dt; g.y += g.vy * dt;
      if (!g.held) g.x = clamp(g.x, 6, W - 6);
      if (d < PLAYER.catch && g.t > 0.2 && !s.over) { g.gone = true; s.scrap += g.v; score(s, SCORE.gem * g.v); emit(s, 'gem', { v: g.v }); }
      else if (g.y > s.h + 14) g.gone = true;
    }
    s.gems = s.gems.filter((g) => !g.gone);
    for (const c of s.crates) {
      c.t += dt;
      c.x += c.vx * dt; c.y += (s.phase === 'clear' ? 140 : 48) * dt;
      if (c.x < 22 || c.x > W - 22) { c.vx = -c.vx; c.x = clamp(c.x, 22, W - 22); }
      if (Math.hypot(c.x - p.x, c.y - p.y) < 34 && !s.over) { c.gone = true; open(s, c.kind); } else if (c.y > s.h + 30) c.gone = true;
    }
    s.crates = s.crates.filter((c) => !c.gone);
  }

  function step(s, dt = DT) {
    s.t += dt;
    s.ship.safe = Math.max(0, s.ship.safe - dt);
    if (!s.over) { pace(s, dt); guns(s, dt); }
    queue(s, dt);
    enemies(s, dt);
    boss(s, dt);
    shots(s, dt);
    s.enemies = s.enemies.filter((e) => !e.dead);
    bullets(s, dt);
    loot(s, dt);
  }

  return { DT, create, step, move, nova, resize, mult };
})();

export { Run };
