// Perigee's tables (notes/perigee.md): the world's size, the ship's flight, the zones the climb
// passes through, the hangar's upgrades and the paint jobs. Every number the rules use is here, so
// tuning is one file.
//
//   Config.WORLD      the playfield: its width in world units (the camera fits it to the screen)
//   Config.FLIGHT     the ship: speed, the pull of bodies, how long a flight may last
//   Config.SCORE      points for a body reached, a Perigee, the combo
//   Config.ZONES      [{ id, label, bodies, ... }] in climbing order; they come round again, harder
//   Config.zoneAt(n)  -> { zone, lap, index } for the n-th body of a climb (0: the start)
//   Config.UPGRADES   { id: { label, about, levels: [values], costs: [scrap] } }
//   Config.PAINTS     [{ id, label, at }]: a culture's colours, unlocked at a height reached
//   Config.RARITY_ODDS  [[rarity id, weight]] for the cache pods
// ES module (`Config`); also runs in Node (the tests).

const Config = (() => {
  const WORLD = {
    width: 360, // world units across the screen
    margin: 40, // how far past either side a flight may go before it is lost
    below: 120, // ... and below the camera's bottom edge
  };

  const FLIGHT = {
    speed: 200, // the ship's speed (world units/s) in the first lap
    lapSpeed: 0.12, // × more each time the zones come round
    zoneSpeed: 0.03, // × more each zone within a lap
    pull: 2.6e5, // gravity: acceleration = pull × r² / d² … scaled by the body's size (see Run)
    pullReach: 2.2, // bodies pull only within this × their capture ring
    maxFlight: 3.2, // seconds a flight may last without being caught
    shipR: 5, // the ship's size for hitting things
    decay: 0.9, // seconds of spiralling in once an orbit's hold has run out
    perigee: 0.36, // caught in the lowest this share of the ring (between the surface and its edge)
    minOrbit: 10, // the lowest orbit above a body's surface
  };

  const SCORE = { body: 10, perigee: 10, comboStep: 5, comboMax: 8 };

  // Each zone: how many bodies, what they are, how far apart (gap, world units up), the capture ring
  // (ring: × the body's radius, plus ringAdd), the hold (seconds), side-to-side swing (share of the
  // bodies that swing, and how far), and rocks drifting across the lanes.
  const ZONES = [
    {
      id: 'inner', label: 'Inner worlds', bodies: 12, sky: '#0a0d1c',
      kinds: [['planet:terran', 4], ['planet:desert', 3], ['moon:grey', 2], ['moon:rust', 1]],
      r: [22, 34], gap: [170, 210], spread: 0.55, ring: 1.9, ringAdd: 26, hold: 4.2, swing: 0, swingAmp: 0, rocks: 0,
    },
    {
      id: 'belt', label: 'The belt', bodies: 12, sky: '#120c0a',
      kinds: [['asteroid:stony', 3], ['asteroid:metal', 2], ['asteroid:carbon', 2], ['moon:dark', 1]],
      r: [12, 18], gap: [150, 185], spread: 0.75, ring: 2.6, ringAdd: 22, hold: 3.6, swing: 0.2, swingAmp: 40, rocks: 0.45,
    },
    {
      id: 'giants', label: 'Giants', bodies: 10, sky: '#140d07',
      kinds: [['planet:gas', 5], ['planet:lava', 1], ['moon:sulfur', 1]],
      r: [38, 52], gap: [240, 290], spread: 0.6, ring: 1.6, ringAdd: 26, hold: 3.6, swing: 0.25, swingAmp: 30, rocks: 0.2,
    },
    {
      id: 'ice', label: 'Ice reach', bodies: 12, sky: '#071220',
      kinds: [['planet:ice', 4], ['moon:ice', 3], ['moon:grey', 1]],
      r: [18, 30], gap: [180, 220], spread: 0.7, ring: 1.9, ringAdd: 20, hold: 3.2, swing: 0.6, swingAmp: 55, rocks: 0.2,
    },
    {
      id: 'dark', label: 'The dark', bodies: 12, sky: '#040408',
      kinds: [['planet:rogue-ice', 2], ['planet:rogue-dark', 2], ['moon:dark', 2]],
      r: [18, 28], gap: [190, 230], spread: 0.8, ring: 1.7, ringAdd: 18, hold: 2.8, swing: 0.5, swingAmp: 50, rocks: 0.5,
    },
  ];
  const LAP_BODIES = ZONES.reduce((s, z) => s + z.bodies, 0);
  // Each lap after the first: holds a share shorter, rings a share smaller (never below the floors).
  const LAP = { hold: 0.12, ring: 0.08, holdMin: 1.6, ringMin: 0.7 };

  function zoneAt(n) {
    const lap = Math.floor(n / LAP_BODIES);
    let k = n % LAP_BODIES, index = 0;
    while (k >= ZONES[index].bodies) { k -= ZONES[index].bodies; index++; }
    return { zone: ZONES[index], lap, index, first: k === 0 };
  }

  const UPGRADES = {
    lens: { label: 'Grav lens', about: 'Capture rings larger', code: 'cap', levels: [1, 1.08, 1.16, 1.24, 1.32, 1.4], costs: [40, 90, 180, 320, 520] },
    hold: { label: 'Station-keeping', about: 'Orbits hold longer', code: 'hld', levels: [0, 0.5, 1, 1.5, 2, 2.5], costs: [40, 90, 180, 320, 520] },
    nav: { label: 'Nav computer', about: 'The flight line reaches further', code: 'nav', levels: [0.45, 0.65, 0.85, 1.05, 1.3, 1.6], costs: [30, 70, 140, 260, 420] },
    magnet: { label: 'Scrap magnet', about: 'Pulls scrap in from further', code: 'mag', levels: [26, 40, 54, 68, 82, 96], costs: [30, 70, 140, 260, 420] },
    tether: { label: 'Tether', about: 'Saves one loss a run', code: 'tth', levels: [0, 1, 2, 3], costs: [150, 400, 900] },
  };

  const PAINTS = [
    { id: 'android', label: 'Android', at: 0 },
    { id: 'wedge', label: 'Wedge', at: 15 },
    { id: 'block', label: 'Block', at: 30 },
    { id: 'shard', label: 'Shard', at: 45 },
    { id: 'alien', label: 'Alien', at: 60 },
  ];

  const RARITY_ODDS = [['uncommon', 60], ['rare', 28], ['epic', 10], ['legendary', 2]];
  const POD_VALUE = { uncommon: 10, rare: 20, epic: 40, legendary: 100 };

  return { WORLD, FLIGHT, SCORE, ZONES, LAP_BODIES, LAP, zoneAt, UPGRADES, PAINTS, RARITY_ODDS, POD_VALUE };
})();

export { Config };
