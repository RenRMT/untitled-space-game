// Blueshift (blueshift/index.html; serve the repo, e.g. `npm start`, and open /blueshift/): a vertical shoot
// 'em up for a phone held upright (blueshift/README.md). This module wires the page: a run (Run) stepped a
// fixed step at a time and drawn (Draw), the thumb, mouse and keyboard, the HUD, what each event
// looks, sounds and feels like (Feel), the screens (Menu), the pause, and the career's save.
// Query parameters: ?seed= (the run's), ?fresh (forget the career), ?sector=1..5 (set out there).
// ES module; needs a browser.

import { Params, Store } from '../../src/core/store.js';
import { Career } from './career.js';
import { Config } from './config.js';
import { Draw } from './draw.js';
import { Feel } from './feel.js';
import { Menu } from './menu.js';
import { Run } from './run.js';

const $ = (id) => document.getElementById(id);
const PENDING = 'blueshift.pending'; // a run left when the app was closed: banked next time
if (Params.has('fresh')) { Store.remove(Career.KEY); Store.remove(PENDING); }
const isNew = !Store.get(Career.KEY);
const career = Career.load(), save = () => Career.write(career);
if (isNew && matchMedia('(prefers-reduced-motion: reduce)').matches) career.settings.shake = false;
const left = Store.getJSON(PENDING);
if (left && Array.isArray(left.cleared)) { Career.bank(career, left); save(); }
Store.remove(PENDING);

const canvas = $('view'), view = Draw.create(canvas), screen = $('screen'), hudEl = $('hud');
let field = view.resize();
function settle() {
  Feel.apply(career.settings);
  view.calm = !career.settings.shake;
  hudEl.dataset.nova = career.settings.nova;
}
settle();
view.paint(career.paint);

// ---------- State ----------
// 'title' (a demo flying itself behind it), 'play', 'count' (3-2-1 after a pause), 'paused', 'ending', 'over'.
let mode = 'title', run = null, acc = 0, last = 0, time = 0, timer = 0, slow = 0, hintLeft = 0, sheet = null, warned = false;
let from = Math.min(career.cleared, Config.SECTORS.length - 1);
if (Params.has('sector')) from = Math.max(0, Math.min(Config.SECTORS.length - 1, Number(Params.get('sector')) - 1 || 0));

function demo() {
  run = Run.create({ seed: 7, sector: from, upgrades: career.upgrades, h: field });
  view.reset(run);
}
function toTitle() {
  mode = 'title';
  hudEl.hidden = true; $('hint').hidden = true;
  banner(null);
  if (!run || run.sector !== from || run.over || hudEl.dataset.run) demo();
  delete hudEl.dataset.run;
  Menu.title(screen, career, { start: from, play: start, hangar, settings, sector: (n) => { from = n; demo(); toTitle(); } });
}
function start() {
  run = Run.create({ seed: Params.has('seed') ? Number(Params.get('seed')) || 1 : Math.floor(Math.random() * 1e9), sector: from, upgrades: career.upgrades, h: field });
  view.reset(run);
  mode = 'play'; acc = 0; slow = 0;
  screen.hidden = true; hudEl.hidden = false; hudEl.dataset.run = '1';
  shown.length = 0;
  held.clear(); keys.clear();
  $('hint').hidden = career.runs >= 3;
  hintLeft = 6;
  Feel.play('tick');
  document.activeElement?.blur();
}
function pause() {
  if (mode !== 'play' && mode !== 'count') return;
  mode = 'paused';
  held.clear(); keys.clear();
  Store.setJSON(PENDING, { score: run.score, scrap: run.scrap, cleared: run.cleared });
  Menu.pause(screen, run, { resume, settings, quit: end });
}
function resume() {
  if (mode !== 'paused') return;
  mode = 'count'; timer = 1.8;
  screen.hidden = true;
}
function end() {
  mode = 'over';
  const banked = Career.bank(career, run);
  save();
  Store.remove(PENDING);
  Store.persist();
  hudEl.hidden = true; $('hint').hidden = true;
  banner(null);
  const again = () => Menu.results(screen, run, banked, career, { again: start, hangar: () => hangar(again), quit: () => { from = Math.min(career.cleared, Config.SECTORS.length - 1); toTitle(); } });
  again();
}
function hangar(back = toTitle) {
  sheet = Menu.hangar(career, {
    buy: (id) => { if (Career.buy(career, id)) { save(); Feel.play('crate'); sheet.update(); } },
    paint: (id) => { career.paint = id; save(); view.paint(id); sheet.update(); },
    close: () => { sheet = null; if (typeof back === 'function') back(); },
  });
}
function settings() {
  sheet = Menu.settings(career, {
    set: (id, v) => { career.settings[id] = v; save(); settle(); Feel.unlock(); sheet.update(); Feel.play('crate'); },
    close: () => { sheet = null; },
  });
}

// ---------- The HUD ----------
const shown = [];
// Runs fn only when what it shows has changed.
const when = (i, value, fn) => { if (shown[i] !== value) { shown[i] = value; fn(value); } };
const icons = {};
function hud() {
  const s = run, W = Config.WEAPONS[s.weapon];
  when(0, s.score, (v) => { $('hud-score').textContent = v.toLocaleString('en'); });
  when(1, `${s.ship.hull}/${s.ship.hullMax}`, () => {
    $('hud-hull').replaceChildren(...Array.from({ length: s.ship.hullMax }, (_, i) => Object.assign(document.createElement('i'), { className: i < s.ship.hull ? 'on' : '' })));
    $('hud-hull').setAttribute('aria-label', `Hull ${s.ship.hull} of ${s.ship.hullMax}`);
    hudEl.classList.toggle('low', s.ship.hull === 1);
  });
  when(2, s.scrap, (v) => { $('hud-scrap').textContent = v; });
  const m = Run.mult(s), per = Config.SCORE.per;
  when(3, m, (v) => { $('hud-mult').textContent = `×${v}`; $('hud-mult').classList.toggle('max', v === Config.SCORE.max); });
  when(4, m === Config.SCORE.max ? 1 : (s.chain % per) / per, (v) => $('hud-chain').style.setProperty('--f', v));
  when(5, Math.floor(s.nova), (v) => { $('nova').style.setProperty('--f', v / Config.NOVA.full); $('nova').classList.toggle('ready', v >= Config.NOVA.full); $('nova').setAttribute('aria-disabled', String(v < Config.NOVA.full)); });
  when(6, `${s.weapon}${s.power}${s.missiles}`, () => {
    $('gun-icon').src = icons[s.weapon] ||= Draw.icon(s.weapon, 34);
    $('gun-name').textContent = W.label;
    $('gun-level').replaceChildren(...Array.from({ length: Config.LEVELS }, (_, i) => Object.assign(document.createElement('i'), { className: i < s.power ? 'on' : '' })));
  });
  const b = s.boss;
  when(7, b ? b.d.name : '', (v) => { $('boss').hidden = !v; $('boss-name').textContent = v; });
  if (b) when(8, Math.ceil((b.hp / b.max) * 200) / 200, (v) => $('boss-bar').style.setProperty('--f', v));
}
let bannerTimer = 0;
function banner(title, sub = '', { tone = '', secs = 2, medals = null } = {}) {
  const el = $('banner');
  clearTimeout(bannerTimer);
  if (title === null) { el.classList.remove('on'); return; }
  el.className = `on ${tone}`;
  const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  el.replaceChildren(make('span', sub), make('b', title));
  if (medals) for (const M of Config.MEDALS) if (medals.includes(M.id)) el.append(make('em', M.label));
  bannerTimer = setTimeout(() => el.classList.remove('on'), secs * 1000);
}

// ---------- What happened in a step ----------
const TINT = { cannon: '#ffe9a8', laser: '#ff8a9c', plasma: '#d3a2ff', missile: '#ffb068' };
function events() {
  const loud = mode !== 'title';
  const feel = (name) => { if (loud) Feel.play(name); };
  for (const e of run.events) {
    if (e.type === 'shot') feel(`shot-${e.weapon}`);
    else if (e.type === 'missile' || e.type === 'gem' || e.type === 'graze') { feel(e.type); if (e.type === 'graze') view.spark(e.x, e.y, '#7df9ff'); }
    else if (e.type === 'hit') { view.spark(e.x, e.y, TINT[e.kind]); if (e.kind === 'plasma') view.ring(e.x, e.y, '#c98aff', 34); feel('hit'); }
    else if (e.type === 'fizz') view.spark(e.x, e.y, '#ffd9e0');
    else if (e.type === 'kill') {
      const large = e.size > 32;
      view.explode(e.x, e.y, e.size, e.kind === 'rock' ? '#8a7866' : run.def.accent);
      view.wreck(e, run.def);
      if (large) { view.shake(7); view.words(e.x, e.y, `+${e.score.toLocaleString('en')}`, '#ffffff'); }
      feel(large ? 'kill-big' : 'kill');
      if (e.up && loud) { view.words(run.ship.x, run.ship.y - 46, `CHAIN ×${e.mult}`, '#7df9ff', true); feel('mult'); }
    } else if (e.type === 'crate') { const c = Config.CRATES[e.kind]; view.words(e.x, e.y - 46, c.label.toUpperCase(), c.color, true); view.ring(e.x, e.y, c.color, 60); feel('crate'); }
    else if (e.type === 'hurt') { view.shake(16); view.flash('#ff4f6d', 0.4); view.explode(e.x, e.y, 20, '#7df9ff'); view.ring(e.x, e.y, '#7df9ff', Config.PLAYER.clear); feel('hurt'); }
    else if (e.type === 'nova') { view.shake(18); view.flash('#dff6ff', 0.7); view.ring(e.x, e.y, '#7df9ff', 700); view.ring(e.x, e.y, '#ffffff', 460); feel('nova'); }
    else if (e.type === 'over') { view.shake(22); view.explode(e.x, e.y, 60, '#d8dde3'); feel('over'); }
    else if (e.type === 'boss-down') { bossDown(e); feel('boss-down'); }
    else if (e.type === 'phase') { view.shake(10); view.flash('#ffffff', 0.3); view.explode(e.x, e.y, 60, run.def.accent); feel('kill-big'); }
    else if (e.type === 'nova-ready') { feel('nova-ready'); }
    else if (e.type === 'beam-on') feel('beam-on');
    if (!loud) continue;
    if (e.type === 'sector') banner(e.label, `Sector ${e.n + 1}`);
    else if (e.type === 'warning') { banner(e.name, 'Warning', { tone: 'warn', secs: 2.4 }); feel('warning'); }
    else if (e.type === 'clear') { banner('Sector clear', `+${e.bonus.toLocaleString('en')}`, { tone: 'good', secs: 3.2, medals: e.medals }); feel('clear'); }
  }
  run.events.length = 0;
}
// A boss goes up in a run of explosions, then the big one.
function bossDown({ x, y, size }) {
  const accent = run.def.accent;
  for (let i = 0; i < 7; i++) setTimeout(() => { view.explode(x + (Math.random() - 0.5) * size * 1.5, y + (Math.random() - 0.5) * size, 34, accent); view.shake(8); }, i * 110);
  setTimeout(() => { view.explode(x, y, 100, accent); view.ring(x, y, '#ffffff', 420); view.flash('#fff1d0', 0.6); view.shake(24); }, 800);
}

// ---------- Input ----------
// A thumb anywhere drags the ship by as far as it moves, so it never has to cover it; with a mouse the
// ship follows the pointer; on a keyboard, arrows or WASD, space for the Nova. held: the thumbs down.
const held = new Map(), keys = new Set();
let touching = matchMedia('(pointer: coarse)').matches; // how the ship is being flown: time slows only for thumbs
const flying = () => mode === 'play' || mode === 'ending';
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  touching = e.pointerType !== 'mouse';
  if (!touching) return;
  held.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* gone already */ }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    touching = false;
    if (flying() && !run.over) { const w = view.toWorld(e.clientX, e.clientY); Run.move(run, w.x - run.ship.x, w.y - run.ship.y); $('hint').hidden = true; }
    return;
  }
  const p = held.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y, first = held.keys().next().value === e.pointerId;
  p.x = e.clientX; p.y = e.clientY;
  if (!flying() || run.over || !first) return; // two thumbs don't add up
  const k = career.settings.drag / view.scale;
  Run.move(run, dx * k, dy * k);
  if (Math.hypot(dx, dy) > 2) $('hint').hidden = true;
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => held.delete(e.pointerId));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
const nova = () => { if (mode === 'play') Run.nova(run); };
$('nova').addEventListener('pointerdown', (e) => { e.preventDefault(); nova(); });
$('pause').addEventListener('click', pause);

const MOVES = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
addEventListener('keydown', (e) => {
  if (sheet) return;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'paused') resume(); else pause(); return; }
  if (mode !== 'play') return;
  if (MOVES[e.code]) { keys.add(e.code); touching = false; $('hint').hidden = true; e.preventDefault(); }
  if (e.code === 'Space' && !e.repeat) { e.preventDefault(); nova(); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
function steer(dt) {
  let x = 0, y = 0;
  for (const code of keys) { x += MOVES[code][0]; y += MOVES[code][1]; }
  const l = Math.hypot(x, y);
  if (l) Run.move(run, (x / l) * Config.PLAYER.speed * dt, (y / l) * Config.PLAYER.speed * dt);
}
// Browsers make sound only after a touch.
for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, () => Feel.unlock(), { capture: true });

function resize() { field = view.resize(); if (run) Run.resize(run, field); }
addEventListener('resize', resize);
// A call, the app switcher, another tab: the run waits.
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('blur', pause);
addEventListener('pagehide', pause);

// ---------- The loop: fixed steps, drawn after ----------
function loop(now) {
  const real = Math.min(0.1, (now - (last || now)) / 1000);
  last = now;
  let dt = real;
  if (mode === 'title') {
    // The demo: a ship that can't be hurt, weaving.
    run.ship.safe = Math.max(run.ship.safe, 0.05);
    const to = Config.FIELD.w * (0.5 + 0.3 * Math.sin(time * 0.9));
    Run.move(run, (to - run.ship.x) * Math.min(1, dt * 3), (field * 0.62 - run.ship.y) * Math.min(1, dt * 2));
  }
  if (mode === 'count') {
    timer -= real;
    const n = Math.ceil(timer / 0.6);
    if (timer <= 0) { mode = 'play'; banner(null); warned = false; } else if (warned !== n) { warned = n; banner(String(n), 'Ready', { secs: 1 }); Feel.play('tick'); }
  }
  // With no thumb down time all but stops: a breath, and a chance to put the thumb somewhere better.
  const idle = mode === 'play' && touching && career.settings.slow && !held.size && run.phase !== 'clear';
  slow += ((idle ? 1 : 0) - slow) * Math.min(1, real * 9);
  dt *= 1 - 0.82 * slow;
  time += dt;
  if (mode === 'title' || flying()) {
    if (mode === 'play') steer(dt);
    acc += dt;
    while (acc >= Run.DT) { Run.step(run, Run.DT); acc -= Run.DT; }
    events();
    if (mode !== 'title') hud();
    if (hintLeft > 0 && (hintLeft -= dt) <= 0) $('hint').hidden = true;
    if (mode === 'title' && run.phase === 'boss' && run.boss && run.boss.t > 20) demo();
    if (mode === 'play' && run.over) { mode = 'ending'; timer = 1.6; }
    else if (mode === 'ending' && (timer -= real) <= 0) end();
  }
  Feel.music(real, { sector: run.sector, boss: !!run.boss || run.phase === 'warning', on: mode === 'play' });
  view.frame(run, mode === 'paused' || mode === 'count' ? 0 : dt, { time, slow });
  requestAnimationFrame(loop);
}

// For trying things from the console, and for the browser checks.
window.BS = { get run() { return run; }, get mode() { return mode; }, get slow() { return slow; }, career, view, start, pause, resume };

toTitle();
requestAnimationFrame(loop);
