// Blueshift's tables (blueshift/README.md): the ship and its weapons, what there is to shoot, the
// five sectors with their bosses, pickups, scoring, the hangar. Everything to tune is here; the rules
// that read it are run.js (a run), waves.js (what comes when) and career.js (between runs).
// Distances are world units: the playfield is FIELD.w wide whatever the screen, and as tall as the
// screen's shape makes it (FIELD.minH to maxH). Speeds are units a second, times seconds.
// ES module (`Config`); also runs in Node (the tests).

const Config = (() => {
  const FIELD = { w: 360, h: 700, minH: 560, maxH: 800 };

  const PLAYER = {
    r: 4.5, // what a bullet has to touch: much smaller than the ship is drawn
    graze: 22, // a bullet this near, but missing, charges the Nova
    hull: 3, hullMax: 6,
    speed: 280, // on the keyboard; a drag moves the ship as far as the thumb
    invuln: 1.9, // after a hit
    clear: 95, // a hit also clears the bullets this near
    magnet: 46, catch: 20,
  };

  // Weapons, by level (1 to 5): what one volley is. Bullets [dx, angle (0 up), damage].
  const fan = (n, spread, gap, dmg) => Array.from({ length: n }, (_, i) => { const k = n === 1 ? 0 : i / (n - 1) - 0.5; return [k * gap, k * spread, dmg]; });
  const WEAPONS = {
    cannon: { label: 'Cannon', letter: 'C', color: '#ffcf5a', every: 0.125, speed: 760, r: 4, levels: [fan(2, 0, 11, 1), fan(3, 0.14, 14, 1), fan(4, 0.24, 18, 1), fan(5, 0.36, 22, 1.05), fan(7, 0.56, 24, 1.05)] },
    laser: { label: 'Laser', letter: 'L', color: '#ff5a72', every: 0.1, speed: 1050, r: 5, pierce: true, levels: [fan(1, 0, 0, 1.4), fan(1, 0, 0, 2.1), fan(2, 0, 12, 1.4), fan(2, 0, 13, 1.8), fan(3, 0, 26, 1.6)] },
    plasma: { label: 'Plasma', letter: 'P', color: '#c98aff', every: 0.3, speed: 520, r: 8, splash: 36, levels: [fan(1, 0, 0, 4.4), fan(1, 0, 0, 6.6), fan(2, 0.06, 20, 4.6), fan(2, 0.08, 22, 6), fan(3, 0.26, 30, 5.6)] },
  };
  const LEVELS = 5;
  const MISSILE = { every: 1.3, max: 3, dmg: 3.5, speed: 330, turn: 5.5, life: 2.4, r: 5, splash: 22 };

  // The Nova: full at 100. It clears every bullet, hurts everything in view and shields the ship a moment.
  const NOVA = { full: 100, kill: 2.2, graze: 0.7, dmg: 45, invuln: 1.6 };

  // What comes at you. type: the art (ArtBlueprints, ArtTurrets), size: its drawn radius;
  // r: its hit radius; scrap: gems it leaves; fire: { every, first, ... } see Run's shoot().
  const ENEMIES = {
    drone: { type: 'fighter-light', size: 19, r: 13, hp: 3, score: 50, scrap: 1 },
    fighter: { type: 'fighter', size: 25, r: 16, hp: 9, score: 120, scrap: 2, fire: { kind: 'aim', every: 1.7, first: 0.9, v: 165 } },
    gunship: { type: 'fighter-heavy', size: 34, r: 23, hp: 32, score: 350, scrap: 6, fire: { kind: 'fan', n: 3, spread: 0.55, every: 1.9, first: 1, v: 150 }, wreck: true },
    hauler: { type: 'freighter', size: 46, r: 27, hp: 60, score: 500, scrap: 10, fire: { kind: 'ring', n: 10, every: 2.6, first: 1.4, v: 105 }, wreck: true },
    turret: { type: 'turret', size: 22, r: 17, hp: 18, score: 200, scrap: 3, fire: { kind: 'burst', n: 3, every: 2.3, first: 1, v: 175 } },
    dart: { type: 'fighter-light', size: 19, r: 13, hp: 6, score: 100, scrap: 2 },
    rock: { type: 'rock', size: 24, r: 20, hp: 14, score: 60, scrap: 2 },
  };

  // A boss's attacks run one after another within a phase; the next phase starts at `at` of its hull.
  const SECTORS = [
    {
      id: 'reach', label: 'Drifter Reach', culture: 'kitbash', accent: '#d8824a', sky: ['#120b10', '#060509'], planet: 'desert', nebula: 'ember',
      waves: ['vee', 'snake', 'vee', 'rocks', 'line', 'pincer', 'gunship', 'snake', 'rocks', 'line'],
      boss: {
        name: 'The Junk Baron', type: 'freighter', size: 96, r: 48, hp: 420,
        phases: [
          { at: 1, attacks: [{ kind: 'fan', n: 5, spread: 0.9, every: 0.9, dur: 3.6, v: 140 }, { kind: 'rain', every: 0.2, dur: 3, v: 130 }] },
          { at: 0.5, attacks: [{ kind: 'ring', n: 14, every: 1, dur: 3, v: 115 }, { kind: 'adds', wave: 'vee', dur: 1.5 }, { kind: 'fan', n: 7, spread: 1.2, every: 0.8, dur: 3.2, v: 150 }] },
        ],
      },
    },
    {
      id: 'foundry', label: 'Block Foundry', culture: 'block', accent: '#ff9a3c', sky: ['#17120a', '#070604'], planet: 'lava', nebula: 'dust',
      waves: ['turrets', 'pincer', 'hauler', 'line', 'rocks', 'gunship', 'turrets', 'snake', 'darts', 'gunship', 'vee'],
      boss: {
        name: 'Foundry Core', type: 'station-minor', size: 88, r: 56, hp: 640,
        phases: [
          { at: 1, attacks: [{ kind: 'wall', every: 1.15, dur: 4.6, v: 125 }, { kind: 'burst', n: 4, every: 1, dur: 3, v: 190 }] },
          { at: 0.55, attacks: [{ kind: 'beam', n: 2, dur: 2.4 }, { kind: 'wall', every: 1, dur: 4, v: 135 }, { kind: 'ring', n: 18, every: 1, dur: 3, v: 120 }] },
        ],
      },
    },
    {
      id: 'spire', label: 'Shard Spire', culture: 'shard', accent: '#c77dff', sky: ['#120c1e', '#06050c'], planet: 'ice', nebula: 'reflection',
      waves: ['darts', 'snake', 'line', 'pincer', 'gunship', 'darts', 'turrets', 'vee', 'hauler', 'darts', 'line', 'pincer'],
      boss: {
        name: 'The Needle Queen', type: 'fighter-heavy', size: 92, r: 42, hp: 860,
        phases: [
          { at: 1, attacks: [{ kind: 'spiral', arms: 2, every: 0.1, spin: 1.9, dur: 4, v: 130 }, { kind: 'fan', n: 5, spread: 0.5, every: 0.5, dur: 2.6, v: 200 }] },
          { at: 0.6, attacks: [{ kind: 'beam', n: 3, dur: 2.4 }, { kind: 'adds', wave: 'darts', dur: 1.8 }, { kind: 'spiral', arms: 3, every: 0.12, spin: -1.6, dur: 4, v: 125 }] },
          { at: 0.25, attacks: [{ kind: 'ring', n: 20, every: 0.8, dur: 3.2, v: 130 }, { kind: 'fan', n: 9, spread: 1.3, every: 0.7, dur: 2.8, v: 165 }] },
        ],
      },
    },
    {
      id: 'lattice', label: 'Android Lattice', culture: 'android', accent: '#4fd8ff', sky: ['#07131c', '#04070a'], planet: 'blue', nebula: 'ion',
      waves: ['line', 'turrets', 'darts', 'gunship', 'pincer', 'hauler', 'line', 'turrets', 'gunship', 'darts', 'snake', 'gunship'],
      boss: {
        name: 'Monolith 7', type: 'station-major', size: 100, r: 60, hp: 1100,
        phases: [
          { at: 1, attacks: [{ kind: 'wall', every: 0.95, dur: 4, v: 135 }, { kind: 'beam', n: 3, dur: 2.4 }] },
          { at: 0.65, attacks: [{ kind: 'spiral', arms: 4, every: 0.16, spin: 1.2, dur: 4.4, v: 125 }, { kind: 'burst', n: 5, every: 0.9, dur: 3, v: 200 }] },
          { at: 0.3, attacks: [{ kind: 'beam', n: 4, dur: 2.4 }, { kind: 'rain', every: 0.12, dur: 3.4, v: 150 }, { kind: 'ring', n: 22, every: 0.9, dur: 3, v: 125 }] },
        ],
      },
    },
    {
      id: 'hive', label: 'The Hive', culture: 'alien', accent: '#9dff6a', sky: ['#0d1610', '#040805'], planet: 'gas', nebula: 'emission',
      waves: ['snake', 'darts', 'gunship', 'pincer', 'hauler', 'darts', 'line', 'gunship', 'snake', 'turrets', 'hauler', 'pincer', 'gunship'],
      boss: {
        name: 'Hive Mother', type: 'station-major', size: 108, r: 64, hp: 1400,
        phases: [
          { at: 1, attacks: [{ kind: 'spiral', arms: 3, every: 0.12, spin: 2.2, dur: 4, v: 130 }, { kind: 'adds', wave: 'snake', dur: 2 }, { kind: 'rain', every: 0.13, dur: 3, v: 150 }] },
          { at: 0.65, attacks: [{ kind: 'ring', n: 22, every: 0.8, dur: 3.2, v: 125 }, { kind: 'beam', n: 3, dur: 2.4 }, { kind: 'fan', n: 9, spread: 1.4, every: 0.7, dur: 3, v: 170 }] },
          { at: 0.3, attacks: [{ kind: 'spiral', arms: 5, every: 0.18, spin: -1.4, dur: 4.4, v: 130 }, { kind: 'adds', wave: 'darts', dur: 1.8 }, { kind: 'wall', every: 0.9, dur: 3.6, v: 145 }] },
        ],
      },
    },
  ];

  // How much harder sector n is (0 the first; past the last, the five come round again, a lap harder):
  // hp: hulls, v: bullet speed, rate: how often they fire, extra: more in a formation, more: bullets in a
  // fan or a ring, gap: seconds between waves.
  const toughness = (n) => ({ hp: 1 + 0.42 * n, v: Math.min(1.75, 1 + 0.07 * n), rate: Math.min(2.4, 1 + 0.16 * n), extra: Math.min(6, n), more: Math.min(1.8, 1 + 0.1 * n), gap: Math.max(3, 5.4 - 0.35 * n) });
  const sectorAt = (n) => ({ ...SECTORS[n % SECTORS.length], n, lap: Math.floor(n / SECTORS.length) });

  const WAVES = { quick: 0.7, first: 1.6 }; // seconds to the first wave, and to the next once the field is empty
  const SHOW = { warning: 2.4, clear: 3.6 }; // the boss's warning, the sector's results

  // Crates. weight: how likely; the flagged enemy of every third wave drops one.
  const CRATES = {
    power: { label: 'Power up', art: 'engine', color: '#5fd77a', weight: 5 },
    cannon: { label: 'Cannon', art: 'gun', color: '#ffcf5a', weight: 1.5, weapon: true },
    laser: { label: 'Laser', art: 'laser', color: '#ff5a72', weight: 1.5, weapon: true },
    plasma: { label: 'Plasma', art: 'plasma-cannon', color: '#c98aff', weight: 1.5, weapon: true },
    missile: { label: 'Missiles', art: 'missile-launcher', color: '#ff9a3c', weight: 3 },
    hull: { label: 'Hull +1', art: 'shield-generator', color: '#7df9ff', weight: 0 },
    nova: { label: 'Nova charge', art: 'scanner', color: '#ffe66b', weight: 1.5 },
  };
  const DROP_EVERY = 3;

  // The chain: every `per` kills without being hit is ×1 more, to `max`; a hit halves the chain.
  const SCORE = { per: 8, max: 8, gem: 10, graze: 5, crate: 250, sector: 2000, untouched: 3000, sweep: 2000, sweepAt: 0.9 };
  const multOf = (chain) => Math.min(SCORE.max, 1 + Math.floor(chain / SCORE.per));

  // The hangar: what scrap buys, for good.
  const UPGRADES = {
    guns: { label: 'Gun tuning', about: '+10% damage a level', costs: [60, 140, 300, 600, 1000], step: 0.1 },
    hull: { label: 'Hull plating', about: 'One more hit to give', costs: [120, 400, 900], step: 1 },
    nova: { label: 'Nova coils', about: 'Charges 20% faster a level', costs: [80, 200, 450, 800], step: 0.2 },
    magnet: { label: 'Scrap magnet', about: 'Pulls scrap from further off', costs: [50, 120, 260, 500], step: 26 },
    launch: { label: 'Hot start', about: 'Set out with stronger guns', costs: [150, 500], step: 1 },
    missiles: { label: 'Missile racks', about: 'Set out with homing missiles', costs: [200, 700], step: 1 },
  };
  // Paint jobs, in the cultures' colours: open once that many sectors have been cleared.
  const PAINTS = [
    { id: 'legacy', label: 'Original', at: 0 }, { id: 'kitbash', label: 'Drifter', at: 1 }, { id: 'block', label: 'Block', at: 2 },
    { id: 'shard', label: 'Shard', at: 3 }, { id: 'android', label: 'Android', at: 4 }, { id: 'alien', label: 'Alien', at: 5 },
  ];
  const MEDALS = [{ id: 'clear', label: 'Cleared' }, { id: 'sweep', label: 'Clean sweep' }, { id: 'untouched', label: 'Untouched' }];

  return { FIELD, PLAYER, WEAPONS, LEVELS, MISSILE, NOVA, ENEMIES, SECTORS, toughness, sectorAt, WAVES, SHOW, CRATES, DROP_EVERY, SCORE, multOf, UPGRADES, PAINTS, MEDALS };
})();

export { Config };
