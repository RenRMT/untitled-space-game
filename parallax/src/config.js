// Parallax's numbers and tables (parallax/README.md): the ships and what each does for the others, light,
// surveying, the dangers of each kind of place, what things cost and pay, and the goals. Distances are the
// galaxy's world units (its disc is 1,600,000 across from centre to edge), times are seconds.
// ES module (`Config`); also runs in Node.

const Config = (() => {
  // What a ship starts from, before its role and the yard's upgrades. detect: how far off it notices what is dark.
  const SHIP = { speed: 8000, hull: 100, supply: 75, sense: 1, range: 135000, detect: 110000 };

  // Roles: each is multipliers over SHIP and one thing it does for the ships within `aura` of it.
  //   shield: share of a danger's harm that gets through; mend: hull a second; feed: they use no supplies;
  //   light: it carries a light of this radius; immune: dangers don't touch it.
  const ROLES = {
    pathfinder: { label: 'Pathfinder', culture: 'wedge', art: 'fighter-light', speed: 1.3, hull: 0.9, supply: 1, sense: 0.9, range: 1, detect: 1.7, about: 'Quick, and sees dark things from further off.' },
    lens: { label: 'Lens', culture: 'shard', art: 'fighter', speed: 0.95, hull: 0.7, supply: 1, sense: 1.7, range: 1.25, detect: 1, about: 'The best instruments in the fleet, on a thin hull.' },
    tender: { label: 'Tender', culture: 'drifter', art: 'freighter', speed: 0.85, hull: 1.1, supply: 2.6, sense: 0.6, range: 0.9, detect: 0.9, aura: 50000, feed: true, mend: 1.6, about: 'Ships near it use its supplies first, and it mends their hulls.' },
    bulwark: { label: 'Bulwark', culture: 'block', art: 'fighter-heavy', speed: 0.8, hull: 2, supply: 1.2, sense: 0.8, range: 0.95, detect: 0.9, aura: 50000, shield: 0.3, about: 'Stands between the ships near it and whatever is burning them.' },
    lamplighter: { label: 'Lamplighter', culture: 'android', art: 'fighter', speed: 1, hull: 1, supply: 1.3, sense: 1, range: 1, detect: 1.1, aura: 80000, light: 80000, about: 'Carries a light of its own. Ships inside it need no supplies.' },
    choir: { label: 'Choir', culture: 'alien', art: 'fighter-heavy', speed: 1.1, hull: 1, supply: 9, sense: 2.4, range: 1.4, detect: 2, immune: true, about: 'Grown, not built. The dangers of space do not seem to notice it.' },
    world: { label: 'World', culture: 'android', art: null, speed: 0.22, hull: 20, supply: 1, sense: 2.4, range: 1.7, detect: 2, aura: 260000, light: 260000, immune: true, shield: 0.5, mend: 2, about: 'A planet under way. Slow, and a whole harbour of light goes with it.' },
  };
  const FLEET_MAX = 8;
  const START = ['pathfinder', 'lens'];

  // Light: where ships need no supplies and refill them. station: round a system whose stations have joined;
  // nebula: round a charted stellar nursery or open cluster; beacon: what the player raises.
  const LIGHT = { home: [240000, 470000], station: 180000, nebula: 150000, beacon: 200000, refill: 14, mendStation: 5, mendBeacon: 2 };
  // Watching posts that aren't ships: how well they see, and how far.
  const POST = { station: { sense: 0.6, range: 200000 }, beacon: { sense: 0.5, range: 190000 } };
  const BEACON = { cost: 35, growth: 1.14, gap: 70000, flare: { k: 1.7, secs: 35, wait: 120 } };
  const PING = { r: 430000, secs: 5, wait: 75 };

  // Surveying: work for each thing found, at power × (alone + angle × the best angle between two lines of sight).
  // A place that needs `lines` lines gets `few` of its rate until it has them.
  const SURVEY = { work: 15, alone: 0.18, angle: 0.82, few: 0.08, level: [1, 1, 1.3, 1.6, 1.9, 2.4] };

  // The dangers. type: how it hurts (rules.js danger()); r: how far it reaches; dps: hull a second at its worst.
  const DANGERS = {
    'stellar-black-hole': { type: 'gravity', r: 80000, pull: 6200, dps: 9, label: 'Tides', dark: 0.45 },
    smbh: { type: 'gravity', r: 230000, pull: 6000, dps: 10, label: 'Tides' },
    'neutron-star': { type: 'radiation', r: 60000, dps: 3.5, label: 'Radiation', dark: 0.6 },
    'wolf-rayet': { type: 'wind', r: 75000, dps: 2.6, pull: -3200, label: 'Stellar wind' },
    pulsar: { type: 'beam', r: 115000, dps: 15, period: 10, width: 0.17, label: 'Sweeping beam' },
    microquasar: { type: 'beam', r: 170000, dps: 20, period: 46, width: 0.13, label: 'Jets' },
    magnetar: { type: 'pulse', r: 135000, period: 28, secs: 3, hull: 14, supply: 20, stun: 4, label: 'Magnetic flares' },
    'recurrent-nova': { type: 'pulse', r: 110000, period: 75, secs: 2.5, hull: 48, supply: 0, stun: 0, label: 'Outbursts' },
    'supernova-remnant': { type: 'debris', r: 52000, dps: 3, slow: 0.6, label: 'Debris' },
    'kilonova-remnant': { type: 'debris', r: 40000, dps: 4, slow: 0.6, label: 'Debris', dark: 0.8 },
    'molecular-cloud': { type: 'dust', r: 70000, slow: 0.5, drain: 2, blind: 0.4, label: 'Dust', dark: 0.8 },
    'bok-globule': { type: 'dust', r: 22000, slow: 0.5, drain: 2, blind: 0.4, label: 'Dust', dark: 0.7 },
    alien: { type: 'silence', r: 120000, drain: 1.6, label: 'Silence' },
  };
  // Places that only show themselves to three lines of sight or more.
  const LINES = { smbh: 3, 'satellite-galaxy': 3, microquasar: 3, alien: 3 };

  // Kinds the galaxy has more of here than in the main game, so there is something between every two stars.
  const MORE = {
    'stellar-black-hole': [6, 8], 'neutron-star': [4, 6], 'white-dwarf': [6, 8], 'brown-dwarf': [7, 10], 'rogue-planet': [8, 11], 'open-cluster': [5, 7], 'hii-region': [6, 8],
    'molecular-cloud': [6, 8], 'supernova-remnant': [4, 5], 'recurrent-nova': [3, 4], 'variable-star': [5, 7], 'wolf-rayet': [3, 5], magnetar: [2, 3], 'interstellar-object': [4, 6], microquasar: [2, 2], 'kilonova-remnant': [2, 3],
  };

  // What finding each thing pays, in data; a deep-space site's own worth is shared over its findings.
  const PAY = { star: 4, planet: 4, moon: 2, station: 6, belt: 3, nebula: 3, wreck: 5, wonder: 12 };
  const SITE_PAY = {
    smbh: 400, 'nuclear-cluster': 120, 'satellite-galaxy': 160, 'stellar-stream': 40, microquasar: 80, magnetar: 60, 'stellar-black-hole': 60, 'recurrent-nova': 50,
    pulsar: 45, 'neutron-star': 45, 'wolf-rayet': 40, 'interstellar-object': 45, 'hypervelocity-star': 45, 'protoplanetary-disc': 35, 'supernova-remnant': 35, 'kilonova-remnant': 45,
  };
  const SITE_PAY_OTHER = 24;

  const UPGRADES = {
    drives: { label: 'Drives', about: 'Ships fly faster', k: 0.14 },
    stores: { label: 'Stores', about: 'Longer out in the dark', k: 0.22 },
    optics: { label: 'Optics', about: 'Survey from further off', k: 0.12 },
    instruments: { label: 'Instruments', about: 'Surveys go faster', k: 0.25 },
    plating: { label: 'Plating', about: 'Stronger hulls', k: 0.25 },
    lamps: { label: 'Lamps', about: 'Beacons shine further', k: 0.12 },
  };
  const COSTS = [30, 75, 160, 320, 600];
  const SHIP_COST = { base: 110, growth: 1.7 }; // a second ship of a role already met
  const WAKE_COST = 500;

  const RESCUE = { reach: 14000, secs: 5, hull: 0.4, supply: 0.5, tug: 90, safe: 15 };
  const CAPTAIN = { hull: 0.35, ready: 0.85, margin: 1.2 }; // when a captain turns back, and when they go out again

  // The goals, in order: what the guide asks for next, and what it pays.
  //   need(s, C): { n, of } from what C (rules.js counts) says.
  const GOALS = [
    { id: 'line', title: 'Take a line', text: 'Tap a signal, then send both ships to look at it.', pay: 10, need: (c) => [c.found, 1] },
    { id: 'parallax', title: 'Take a parallax', text: 'Two ships on one place, far apart as it sees them. The wider the angle, the faster the survey.', pay: 15, need: (c) => [c.wide, 1] },
    { id: 'first', title: 'Finish a plate', text: 'Chart everything at one place.', pay: 20, need: (c) => [c.done, 1] },
    { id: 'refit', title: 'Refit', text: 'Spend data at the yard.', pay: 15, need: (c) => [c.upgrades, 1] },
    { id: 'beacon', title: 'Push back the dark', text: 'Pick a ship near the edge of the light and raise a beacon where it holds.', pay: 30, need: (c) => [c.beacons, 1] },
    { id: 'three', title: 'Neighbours', text: 'Chart three star systems besides home.', pay: 40, need: (c) => [c.systems, 3] },
    { id: 'ally', title: 'A third pair of eyes', text: 'Chart another culture’s station and they will lend a ship.', pay: 40, need: (c) => [c.met, 3] },
    { id: 'danger', title: 'Look at what bites', text: 'Chart one of the places that hurt ships.', pay: 50, need: (c) => [c.dangers, 1] },
    { id: 'fifteen', title: 'An atlas', text: 'Finish fifteen plates.', pay: 80, need: (c) => [c.done, 15] },
    { id: 'hole', title: 'The shape of nothing', text: 'Chart a black hole.', pay: 80, need: (c) => [c.holes, 1] },
    { id: 'allies', title: 'All hands', text: 'Fly with five cultures.', pay: 120, need: (c) => [c.met, 5] },
    { id: 'quarter', title: 'A quarter of the sky', text: 'Map a quarter of the galaxy.', pay: 120, need: (c) => [Math.floor(c.mapped * 100), 25] },
    { id: 'world', title: 'Wake a world', text: 'Chart a rogue planet, with a Lamplighter in the fleet, and give it engines.', pay: 200, need: (c) => [c.worlds, 1] },
    { id: 'silence', title: 'Those who don’t answer', text: 'Chart an alien system. It takes three lines of sight.', pay: 200, need: (c) => [c.aliens, 1] },
    { id: 'core', title: 'Core A*', text: 'Chart the black hole at the middle of everything. Three lines of sight, from a long way off.', pay: 500, need: (c) => [c.core, 1] },
  ];

  const CULTURES = {
    wedge: { label: 'Wedge', color: '#5fa8ff', names: [['Ilsa', 'Corin', 'Marek', 'Tova', 'Dace', 'Renn'], ['Vasq', 'Halloran', 'Strand', 'Okoro', 'Kade', 'Brandt']] },
    block: { label: 'Block', color: '#e0a030', names: [['Hollis', 'Mabry', 'Ott', 'Senna', 'Grue', 'Pella'], ['Quarry', 'Lindqvist', 'Mott', 'Ferro', 'Dunmore', 'Oakes']] },
    shard: { label: 'Shard', color: '#3fbf6a', names: [['Ysolde', 'Ithiel', 'Saar', 'Venn', 'Aurel', 'Myrrh'], ['Lumine', 'Glasswright', 'Seren', 'Prism', 'Clearwater', 'Ninefold']] },
    drifter: { label: 'Drifters', color: '#d8824a', names: [['Jinx', 'Rook', 'Sable', 'Tamsin', 'Bolt', 'Merle'], ['Halfmoon', 'Rustwater', 'Kett', 'Freeman', 'Scrap', 'Longway']] },
    android: { label: 'Androids', color: '#4fd8ff', names: [['Index', 'Vector', 'Relay', 'Caliper', 'Lumen', 'Tally'], ['Seven', 'Nine', 'Twelve', 'Prime', 'Null', 'Four']] },
    alien: { label: 'Aliens', color: '#c86ad8', names: [['Hollow', 'Slow', 'Many', 'Bright', 'Patient'], ['Tide', 'Bloom', 'Choir', 'Lantern', 'Root']] },
  };
  const SHIP_NAMES = ['Wren', 'Plover', 'Tern', 'Heron', 'Curlew', 'Swift', 'Petrel', 'Dunlin', 'Avocet', 'Godwit', 'Osprey', 'Fulmar', 'Linnet', 'Siskin', 'Knot', 'Ruff'];

  return {
    SHIP, ROLES, FLEET_MAX, START, LIGHT, POST, BEACON, PING, SURVEY, DANGERS, LINES, MORE, PAY, SITE_PAY, SITE_PAY_OTHER, UPGRADES, COSTS, SHIP_COST, WAKE_COST,
    RESCUE, CAPTAIN, GOALS, CULTURES, SHIP_NAMES,
    CALM: 110000, // this far round home, and nothing dangerous reaches it
    GRID: 96, SPAN: 1.4, // the fog's grid: cells across, reaching SPAN × the disc's radius
    AWAY: 3600, // the most time that goes on while the page is closed
  };
})();

export { Config };
