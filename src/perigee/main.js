// Perigee (perigee/index.html; serve the repo, e.g. `npm start`, and open /perigee/): a one-thumb
// orbit hopper (notes/perigee.md). This module wires the page: the title (a demo orbit turning
// behind it), a run (Run) stepped a fixed step at a time and drawn between steps (Draw), the tap
// that lets go, the HUD, what the player feels and hears for each event, the pause (by the button,
// Esc, or the page being hidden), the results and the hangar (Menu), and the career's save (Career).
// Query parameters: ?seed= (the climb's; random by default), ?fresh (forget the career).
// ES module; needs a browser.

import { Feedback } from '../core/feedback.js';
import { Sound } from '../core/sound.js';
import { Params, Store } from '../core/store.js';
import { Loot } from '../rules/loot.js';
import { Career } from './career.js';
import { Config } from './config.js';
import { Draw } from './draw.js';
import { Menu } from './menu.js';
import { Run } from './run.js';

const $ = (id) => document.getElementById(id);
if (Params.has('fresh')) Store.remove(Career.KEY);
const career = Career.load();
const save = () => Career.write(career);

// ---------- Feel: a voice and a buzz for each of the run's events ----------
const V = Sound.VOICES;
V['pg-release'] = (v) => { v.noise({ f: 400, to: 1800, dur: 0.16, gain: 0.08 }); v.tone({ f: 260, to: 420, dur: 0.12, gain: 0.07 }); };
V['pg-catch'] = (v) => v.tone({ type: 'triangle', f: 392, to: 523, dur: 0.12, gain: 0.13 });
for (let i = 0; i <= Config.SCORE.comboMax; i++) {
  const f = 523.25 * 2 ** (i / 12 * 2); // a whole tone up for each step of the combo
  V[`pg-perigee-${i}`] = (v) => { v.tone({ type: 'triangle', f, dur: 0.16, gain: 0.15 }); v.tone({ type: 'triangle', f: f * 1.5, dur: 0.22, gain: 0.12, at: 0.07 }); };
}
V['pg-scrap'] = (v) => v.tone({ type: 'square', f: 1320, to: 1760, dur: 0.04, gain: 0.04 });
V['pg-zone'] = (v) => { [392, 523.25, 659.25, 783.99].forEach((f, i) => v.tone({ type: 'triangle', f, dur: 0.3, gain: 0.1, at: i * 0.08 })); };
const BUZZ = { 'pg-catch': 12, perigee: [10, 30, 18], 'loot': 25, 'shields-down': [30, 40, 30], destroyed: [60, 50, 120], 'low-hull': 15 };
function feel(voice, detail = {}, buzz = voice) {
  Sound.play(voice, detail);
  if (career.settings.buzz && BUZZ[buzz]) Feedback.vibrate(BUZZ[buzz]);
}
const applySettings = () => Sound.setVolume(career.settings.sound ? 0.8 : 0);
applySettings();
// Browsers make sound only after a touch: wake the audio on the first one.
addEventListener('pointerdown', () => Sound.unlock(), { capture: true });
addEventListener('keydown', () => Sound.unlock(), { capture: true });

// ---------- The view ----------
const canvas = $('view'), view = Draw.create(canvas);
const paint = () => view.paint(career.paint, 7);
paint();
view.resize();
addEventListener('resize', () => view.resize());

// ---------- State ----------
// 'title' (a demo orbit behind the title), 'play', 'paused', 'ending' (the crash playing out), 'over'.
let mode = 'title', kind = 'climb', run = null, acc = 0, last = 0, time = 0, endT = 0, hintLeft = 0, sheet = null, seedOf = null;
const screen = $('screen');
const RARITY = Object.fromEntries(Loot.RARITIES.map((r) => [r.id, r]));

function demo() {
  run = Run.create({ seed: 4242, upgrades: career.upgrades });
  run.ship.hold = run.ship.holdMax = 1e9;
  view.reset(run);
}

function start(k = kind) {
  kind = k;
  closeSheet();
  const seed = k === 'daily' ? Career.dailySeed() : Params.has('seed') ? Number(Params.get('seed')) || 1 : Math.floor(Math.random() * 1e9);
  seedOf = seed;
  run = Run.create({ seed, upgrades: career.upgrades });
  view.reset(run);
  mode = 'play';
  screen.hidden = true;
  $('hud').hidden = false;
  hintLeft = career.runs < 3 ? 1 : 0; // the hint until the first tap, in the first few runs
  $('hint').hidden = !hintLeft;
  zoneName(Config.ZONES[0].label, k === 'daily' ? `Daily · ${Career.dayKey()}` : 'Zone 1');
  hud(true);
}

function toTitle() {
  closeSheet();
  mode = 'title';
  $('hud').hidden = true;
  $('hint').hidden = true;
  demo();
  Menu.title(screen, career, {
    climb: () => start('climb'), daily: () => start('daily'), hangar: openHangar,
    toggle: (id) => {
      if (id === 'sound') career.settings.sound = career.settings.sound ? 0 : 1;
      else career.settings.buzz = !career.settings.buzz;
      applySettings(); save(); toTitle();
      if (id === 'buzz' && career.settings.buzz) Feedback.vibrate(20);
    },
  });
}

function pause() {
  if (mode !== 'play') return;
  mode = 'paused';
  Menu.pause(screen, run, { resume, restart: () => start(), quit: toTitle });
}
function resume() {
  if (mode !== 'paused') return;
  mode = 'play';
  screen.hidden = true;
  last = performance.now(); // no catching up on the time away
}

function end() {
  mode = 'over';
  const banked = Career.bank(career, run, kind);
  save();
  $('hud').hidden = true;
  $('hint').hidden = true;
  Menu.results(screen, run, banked, career, kind, { again: () => start(), hangar: openHangar, quit: toTitle });
}

function openHangar() {
  sheet = Menu.hangar(career, {
    buy: (id) => { if (Career.buy(career, id)) { save(); feel('pg-catch'); sheet.update(); } },
    paint: (id) => { career.paint = id; save(); paint(); sheet.update(); },
    close: () => { sheet = null; if (mode === 'title') toTitle(); },
  });
}
function closeSheet() { if (sheet) { const s = sheet; sheet = null; s.close(true); } }

// ---------- The HUD ----------
let shown = '';
function hud(force = false) {
  const key = `${run.score}|${run.height}|${run.scrap}|${run.combo}|${run.tethers}`;
  if (!force && key === shown) return;
  shown = key;
  $('hud-score').textContent = run.score.toLocaleString('en');
  $('hud-height').textContent = run.height;
  $('hud-scrap').textContent = run.scrap;
  const combo = $('hud-combo');
  combo.hidden = run.combo < 2;
  combo.textContent = `Perigee ×${run.combo}`;
  const t = $('hud-tethers');
  const max = Config.UPGRADES.tether.levels[career.upgrades.tether || 0];
  t.replaceChildren(...Array.from({ length: max }, (_, i) => Object.assign(document.createElement('i'), { className: i < run.tethers ? 'on' : '' })));
}
let zoneTimer = 0;
function zoneName(label, sub) {
  const el = $('zone');
  el.replaceChildren(document.createTextNode(sub), Object.assign(document.createElement('b'), { textContent: label }));
  el.classList.add('on');
  clearTimeout(zoneTimer);
  zoneTimer = setTimeout(() => el.classList.remove('on'), 1800);
}

// ---------- What happened in a step ----------
function events() {
  const sh = run.ship;
  for (const e of run.events) {
    if (e.type === 'release') feel('pg-release');
    else if (e.type === 'catch') {
      if (!e.first) { feel('pg-catch'); continue; }
      if (e.perigee) {
        feel(`pg-perigee-${Math.min(Config.SCORE.comboMax, e.combo - 1)}`, {}, 'perigee');
        view.words(sh.x, sh.y - 14, e.combo > 1 ? `PERIGEE ×${e.combo}` : 'PERIGEE', '#ffcf5a', true);
        view.burst(sh.x, sh.y, '#ffcf5a', 18);
      } else feel('pg-catch');
      view.words(sh.x, sh.y + 10, `+${e.points}`, '#eef1ff');
    } else if (e.type === 'zone') {
      feel('pg-zone');
      zoneName(e.label, `Zone ${e.index + 1 + e.lap * Config.ZONES.length}${e.lap ? ' · faster' : ''}`);
    } else if (e.type === 'scrap') feel('pg-scrap');
    else if (e.type === 'pod') {
      feel('loot', { rarity: e.rarity }, 'loot');
      view.words(sh.x, sh.y - 12, `${RARITY[e.rarity].name} cache +${e.value}`, RARITY[e.rarity].color);
      view.burst(sh.x, sh.y, RARITY[e.rarity].color, 22);
    } else if (e.type === 'decay') feel('low-hull');
    else if (e.type === 'tether') {
      feel('shields-down');
      view.words(sh.x, sh.y - 14, 'TETHER', '#7df9ff', true);
      view.shake(8);
    } else if (e.type === 'over') {
      feel('destroyed');
      view.burst(sh.x, sh.y, '#ffb347', 40);
      view.burst(sh.x, sh.y, '#fff1d0', 16);
      view.shake(14);
    }
  }
  run.events.length = 0;
}

// ---------- Input: one tap, anywhere on the view ----------
function tap() {
  if (mode !== 'play') return;
  if (Run.release(run) && hintLeft) { hintLeft = 0; $('hint').hidden = true; }
}
canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); tap(); });
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.key === 'Escape') { if (mode === 'play') pause(); else if (mode === 'paused') resume(); return; }
  if ((e.key === ' ' || e.key === 'Enter') && mode === 'play') { e.preventDefault(); tap(); }
});
$('pause-btn').addEventListener('click', pause);
// A call, the app switcher, another tab: the run waits.
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('blur', pause);
addEventListener('pagehide', save);

// ---------- The loop: fixed steps, drawn between ----------
function loop(now) {
  const dt = Math.min(0.1, (now - (last || now)) / 1000);
  last = now;
  time += dt;
  if (mode === 'title') {
    Run.step(run, dt);
    run.ship.hold = run.ship.holdMax;
    run.events.length = 0;
  } else if (mode === 'play' || mode === 'ending') {
    acc += dt;
    while (acc >= Run.DT) { Run.step(run, Run.DT); acc -= Run.DT; }
    events();
    hud();
    if (mode === 'play' && run.over) { mode = 'ending'; endT = 0.9; }
    if (mode === 'ending' && (endT -= dt) <= 0) end();
  }
  const preview = mode === 'play' || mode === 'title' ? Run.preview(run) : null;
  view.frame(run, mode === 'paused' ? 0 : dt, { preview, time });
  requestAnimationFrame(loop);
}

// For the tests in a browser and for poking at it from the console.
window.PG = { get run() { return run; }, get mode() { return mode; }, get seed() { return seedOf; }, career, start, toTitle, pause, resume, tap };

toTitle();
requestAnimationFrame(loop);
