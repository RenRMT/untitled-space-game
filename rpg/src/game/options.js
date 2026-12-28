// The flight view's settings (art style, movement, sound; ui/settings.js shows them), the combat mode, the hull
// art per ship class, the Settings button and the keyboard shortcuts.
// Part of the flight view; src/main.js starts it.

import { ArtBlueprints } from '../../../src/art/blueprints.js';
import { ArtCulture } from '../../../src/art/culture.js';
import { Art } from '../../../src/art/render.js';
import { RealtimeCombat } from '../combat/combat-realtime.js';
import { Combat } from '../combat/combat.js';
import { Feedback } from '../../../src/core/feedback.js';
import { Sound } from '../../../src/core/sound.js';
import { Store } from '../../../src/core/store.js';
import { Theme } from '../../../src/core/theme.js';
import { FactionsMenu } from '../ui/factions.js';
import { SystemMap } from '../ui/map.js';
import { Settings } from '../ui/settings.js';
import { Security } from '../../../src/world/security.js';
import { cargo } from './cargo.js';
import { actions, docked } from './docking.js';
import { drag, showHints } from './input.js';
import { landing } from './landing.js';
import { invalidate } from './loop.js';
import { frameList, select, selected } from './selection.js';
import { autopilot, inFight, notify, setMode, ship } from './state.js';
import { warp } from './warp.js';
import { world } from './world.js';

// A saved choice among `options` (core/store.js; a URL parameter of the same name overrides the saved
// one); onChange runs after every change.
export function setting(key, options, fallback, onChange) {
  const s = { value: Store.choice(key, options, fallback) };
  s.set = (v) => { if (!options.includes(v)) return; s.value = v; Store.set(key, v); if (onChange) onChange(v); };
  s.cycle = () => s.set(options[(options.indexOf(s.value) + 1) % options.length]);
  return s;
}

// The game's art styles: Line and Low-poly. art/render.js keeps Pixel and Flat (and the variants)
// for its own iteration, but they aren't offered here; a saved choice of either falls back to Line.
// The menus follow the art style: each has its own UI kit (ui/kit-line.css, ui/kit-lowpoly.css).
export const ART_STYLES = ['line', 'lowpoly'];
export const STYLE_LIST = Art.STYLES.filter((s) => ART_STYLES.includes(s.id));
export const artStyle = setting('style', ART_STYLES, 'line', () => applyUiStyle());

// The menus' style, on <html data-ui>, and the canvas's number font with it (core/theme.js). The
// fonts are asked for at once, so canvas text doesn't wait for a menu to use them.
export function applyUiStyle() {
  const id = artStyle.value;
  document.documentElement.setAttribute('data-ui', id);
  Theme.setStyle(id);
  if (document.fonts && document.fonts.load) for (const w of [400, 700]) document.fonts.load(`${w} 12px ${Theme.mono}`).catch(() => {});
  invalidate();
}

// Cruise: the ship holds the set speed after you let go (tap to stop).
// Direct: the ship only moves while you drag, with no drift, and stops when you let go.
// Both turn and change speed by the engine's numbers (flight/flight.js).
// Switching stops the ship, so it doesn't carry on under rules it wasn't set with.
export const MOVE_MODES = ['cruise', 'direct'];
export const moveMode = setting('move', MOVE_MODES, 'cruise', () => { ship.targetSpeed = 0; autopilot.key = null; });

// Combat: turn-based on a timeline (combat/combat.js, 'rounds'), the game's one combat mode. Real
// time (combat/combat-realtime.js) is the engine under it, and no longer something a player can
// switch to. set() is for the tests, which still run the engine on its own.
export const COMBAT = { rounds: Combat.mode, realtime: RealtimeCombat.mode };
export const COMBAT_MODES = Object.keys(COMBAT);
export const combatMode = { value: 'rounds' };
combatMode.set = (v) => { if (COMBAT_MODES.includes(v)) combatMode.value = v; };

// A conversation's question answered ({ ask: key, options }):
// the setting it asks about, by its saved key, takes the chosen value.
export const SETTINGS = { style: artStyle, move: moveMode };
export function chooseSetting(key, value) {
  if (SETTINGS[key]) SETTINGS[key].set(value);
}

// Accessibility (Settings' Accessibility group): text size, palette, flashes and motion, haptics.
// Each is applied at once and on load (applyAccess).
export const TEXT_SIZES = ['100', '115', '130'];
export const textSize = setting('textsize', TEXT_SIZES, '100', () => applyAccess());
export const PALETTES = ['standard', 'safe'];
export const palette = setting('palette', PALETTES, 'standard', () => applyAccess());
const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const MOTIONS = ['full', 'reduce'];
export const motion = setting('motion', MOTIONS, prefersReduced ? 'reduce' : 'full', () => applyAccess());
// Sound (core/sound.js): off, low or full. Its voices answer the same events as the vibration.
export const SOUNDS = ['off', 'low', 'full'];
export const SOUND_VOLUME = { off: 0, low: 0.35, full: 0.8 };
export const sound = setting('sound', SOUNDS, 'low', (v) => Sound.setVolume(SOUND_VOLUME[v]));
export const HAPTICS = ['on', 'off'];
export const haptics = setting('haptics', HAPTICS, 'on');
// The security levels' colours in each palette (world/security.js), lawless to high.
const SECURITY_COLORS = {
  standard: ['#ff5a6e', '#ffcf5a', '#b6ff8a'],
  safe: ['#ff4fd8', '#ffd84a', '#7fd0ff'],
};
export function applyAccess() {
  const k = Number(textSize.value) / 100;
  Theme.setScale(k);
  Theme.setPalette(palette.value);
  Security.LEVELS.forEach((l, i) => { l.color = SECURITY_COLORS[palette.value][i]; });
  const root = document.documentElement;
  root.style.setProperty('--ui-scale', String(k));
  root.setAttribute('data-palette', palette.value);
  root.setAttribute('data-textsize', textSize.value);
  root.setAttribute('data-motion', motion.value);
  Art.clearCache(); // sprites drawn in the old colours
  applyUiStyle();
}
export const reducedMotion = () => motion.value === 'reduce';

// What a vibration says, per game event (core/feedback.js): short for small things, longer and
// broken up for warnings. Hits are kept to one buzz in HIT_GAP seconds, so a burst of fire isn't
// one long rattle.
export const BUZZ = {
  hit: [12], 'hit-hull': [30], 'shields-down': [30, 40, 30], 'low-hull': [70, 50, 70], locked: [8], targeted: [15, 35, 15],
  destroyed: [180], won: [15, 40, 15], mined: [12], docked: [10], launched: [10], bump: [6], hazard: [20, 60, 20], skill: [8],
  // Loot, by its rarity (game/cargo.js): the rarer, the longer it rings.
  'loot-common': [6], 'loot-uncommon': [10], 'loot-rare': [15, 30, 15], 'loot-epic': [25, 40, 25, 40, 50], 'loot-legendary': [40, 40, 40, 40, 140],
};
const HIT_GAP = 0.15;
let lastHit = 0;
function buzz(event, detail) {
  if (haptics.value !== 'on') return;
  if (event === 'hit') {
    const now = performance.now() / 1000;
    if (now - lastHit < HIT_GAP) return;
    lastHit = now;
    Feedback.vibrate(BUZZ[detail.hull ? 'hit-hull' : 'hit']);
  } else if (event === 'loot') Feedback.vibrate(BUZZ[`loot-${detail.rarity}`] || BUZZ['loot-common']);
  else if (BUZZ[event]) Feedback.vibrate(BUZZ[event]);
}

export const ART_HINT = {
  line: 'Neon outlines on the dark.',
  lowpoly: 'Faceted shapes with flat lighting.',
};

// The controls, as the Controls section of Settings lists them (and the flight hints show them).
export const CONTROLS = {
  cruise: ['Drag to fly', 'Double-tap to stop', 'Tap a thing for its actions'],
  direct: ['Hold and drag to fly', 'Let go to stop', 'Tap a thing for its actions'],
};

// The menu pauses flight but keeps drawing it, so a new art style shows behind the panel.
export const settingsBtn = document.getElementById('settings-btn');
// The factions menu (ui/factions.js): how each faction regards the player. It pauses flight like
// the settings menu.
export const factionsBtn = document.getElementById('factions-btn');
export function toggleFactions() {
  if (FactionsMenu.isOpen) { FactionsMenu.close(); return; }
  if (inFight() || docked) return;
  SystemMap.close();
  Settings.close();
  FactionsMenu.open(cargo.rep, new Set(world.galaxy.stations.map((st) => st.owner)));
}

// How each hull the player can fly is drawn: fixed designs in the original ship's colours (the
// legacy culture, a Wedge lineage), growing with the hull: the Courier a light fighter, the
// Corvette a fighter, the Gunship a heavy fighter.
export const HULL_ART = {
  courier: () => ArtBlueprints.create('fighter-light', ArtCulture.legacy, 3),
  hauler: () => ArtBlueprints.create('freighter', ArtCulture.legacy, 7),
  corvette: () => ArtBlueprints.create('fighter', ArtCulture.legacy, 11),
  gunship: () => ArtBlueprints.create('fighter-heavy', ArtCulture.legacy, 29),
};

// Wiring, run once every module has loaded (src/main.js).
export function init() {
  Settings.add({
    id: 'style', label: 'Art style', shortcut: 'V',
    choices: STYLE_LIST.map((s) => ({ value: s.id, label: s.label, hint: ART_HINT[s.id] })),
    get: () => artStyle.value, set: (v) => artStyle.set(v),
  });
  Settings.add({
    id: 'move', label: 'Movement', shortcut: 'C',
    choices: [
      { value: 'cruise', label: 'Cruise', hint: 'Keeps your speed after you let go. Double-tap empty space to stop.' },
      { value: 'direct', label: 'Direct', hint: 'Moves only while you drag, with no drift. Let go to brake to a stop.' },
    ],
    get: () => moveMode.value, set: (v) => moveMode.set(v),
  });
  if (Sound.available) {
    Settings.add({
      id: 'sound', label: 'Sound',
      choices: [
        { value: 'off', label: 'Off', hint: 'No sound.' },
        { value: 'low', label: 'Low', hint: 'Quiet effects: hits, skills, loot, docking.' },
        { value: 'full', label: 'Full', hint: 'The same effects, louder.' },
      ],
      get: () => sound.value, set: (v) => { sound.set(v); Sound.unlock(); Sound.play('locked'); },
    });
  }
  Settings.add({
    id: 'controls', label: 'Controls', group: 'Help',
    note: () => CONTROLS[moveMode.value].join(' · '),
    action: { label: 'Show hints in flight', run: showHints },
  });
  Settings.add({
    id: 'textsize', label: 'Text size', group: 'Accessibility',
    choices: TEXT_SIZES.map((v) => ({ value: v, label: `${v}%`, hint: v === '100' ? 'The standard size.' : 'Text, buttons and panels are drawn larger.' })),
    get: () => textSize.value, set: (v) => textSize.set(v),
  });
  Settings.add({
    id: 'palette', label: 'Colours', group: 'Accessibility',
    choices: [
      { value: 'standard', label: 'Standard', hint: 'Red for hostile, green for good.' },
      { value: 'safe', label: 'Colour-safe', hint: 'Magenta for hostile, pale yellow for good, blue for high security: told apart without red and green.' },
    ],
    get: () => palette.value, set: (v) => palette.set(v),
  });
  Settings.add({
    id: 'motion', label: 'Flashes and motion', group: 'Accessibility',
    choices: [
      { value: 'full', label: 'Full', hint: 'Gate jumps and a lost ship white out the screen; panels slide in.' },
      { value: 'reduce', label: 'Reduced', hint: 'A soft fade instead of white-outs, and no sliding panels.' },
    ],
    get: () => motion.value, set: (v) => motion.set(v),
  });
  if (Feedback.canVibrate) {
    Settings.add({
      id: 'haptics', label: 'Vibration', group: 'Accessibility',
      choices: [
        { value: 'on', label: 'On', hint: 'A short buzz when you are hit, locked on or low on hull.' },
        { value: 'off', label: 'Off', hint: 'No vibration.' },
      ],
      get: () => haptics.value, set: (v) => { haptics.set(v); if (v === 'on') Feedback.vibrate(BUZZ.locked); },
    });
  }
  Feedback.on(buzz);
  // Sound: a page may only make it once the player has touched it, so the first tap or key wakes it.
  Sound.setVolume(SOUND_VOLUME[sound.value]);
  Feedback.on((event, detail) => { Sound.play(event, detail); });
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => Sound.unlock(), { passive: true });
  applyAccess();
  // The factions, map and settings buttons stay above all three (index.html): a second tap closes
  // what the first opened, and each one swaps the others' menus for its own.
  settingsBtn.addEventListener('click', () => {
    if (Settings.isOpen) { Settings.close(); return; }
    if (inFight() || docked) return;
    SystemMap.close();
    FactionsMenu.close();
    Settings.open();
  });
  factionsBtn.addEventListener('click', toggleFactions);
  // The map's own handler (ui/map.js) toggles it; the menus block the map, so a tap on the map
  // button with one open closes it and then opens the map.
  document.getElementById('map-btn').addEventListener('click', () => {
    if (Settings.isOpen || FactionsMenu.isOpen) { Settings.close(); FactionsMenu.close(); SystemMap.open(); }
  });
  FactionsMenu.onToggle = (open) => {
    setMode('factions', open);
    factionsBtn.setAttribute('aria-expanded', String(open));
    if (open) drag.active = false;
  };
  Settings.onToggle = (open) => {
    setMode('settings', open); // no map on top of the menu
    invalidate(); // a changed setting shows behind the panel
    settingsBtn.setAttribute('aria-expanded', String(open));
    if (open) drag.active = false;
  };
  // Keyboard shortcuts. An action's key (F to dock, E to mine: see `actions` below) acts on the
  // selected object, or else on the nearest one in reach.
  window.addEventListener('keydown', (e) => {
    if (SystemMap.isOpen || docked || warp.on || (landing.on && landing.phase !== 'surface')) return;
    // With no buttons showing them any more, the V and C shortcuts say what they switched to.
    if (e.key === 'v' || e.key === 'V') { artStyle.cycle(); notify(`Art style: ${STYLE_LIST.find((s) => s.id === artStyle.value).label}`); }
    if (e.key === 'r' || e.key === 'R') toggleFactions();
    if (e.key === 'c' || e.key === 'C') { moveMode.cycle(); notify(`Movement: ${moveMode.value === 'cruise' ? 'Cruise' : 'Direct'}`); }
    if (e.key === 'Escape') select(null);
    // Several actions can share a key (E mines an asteroid or collects gas): the first that has a
    // target acts.
    if (landing.on) return; // on a planet's surface: nothing to act on
    for (const a of actions.forKeys(e.key)) {
      const target = actions.target(a, selected && selected.e, frameList);
      if (target) { a.run(target); break; }
    }
  });
  ship.art = HULL_ART.courier();
}
