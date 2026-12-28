// The galaxy Parallax charts (parallax/README.md): the main game's own (src/world/galaxy.js, the same spiral,
// systems and deep-space sites), read as a list of places, each with the things there are to find at it.
//
//   World.create(seed) -> { seed, galaxy, R, places, byKey, home }
//     place: { key, kind ('system' or a DeepSpace kind), name, x, y, r, lines, danger, dark, lit, level,
//              findings, system?, site?, path? }
//       danger: Config.DANGERS entry or null; dark: not seen until a ship is close; lines: lines of sight needed
//       lit: 'station' | 'nebula' | null, the light it gives once charted
//       finding: { id, k, name, what, note, pay, ref, culture?, wonder? }   k: star, planet, moon, station,
//         belt, nebula, wreck, or fact (a deep-space site's)
//   World.at(place, t) -> { x, y }        where it is (a few move)
//   World.label(kind) -> 'Black hole'
// ES module (`World`); also runs in Node.

import { hashInt, mulberry32, seedToInt } from '../../src/core/rng.js';
import { DeepSpace } from '../../src/world/deep-space.js';
import { Factions } from '../../src/world/factions.js';
import { Galaxy } from '../../src/world/galaxy.js';
import { SolarSystem } from '../../src/world/solar-system.js';
import { Config } from './config.js';

const World = (() => {
  const STAR = { M: 'Red dwarf', K: 'Orange star', G: 'Yellow star', A: 'White star', B: 'Blue giant' };
  const PLANET = {
    lava: ['Lava world', ['The night side glows.', 'Its crust turns over every few centuries.', 'Seas of slag, and weather to match.', 'One plate, cracked right through.']],
    desert: ['Desert world', ['Dunes a kilometre high, walking east.', 'Dry riverbeds from a wetter age.', 'Salt flats bright enough to signal with.', 'One storm, older than the charts.']],
    terran: ['Living world', ['Clouds, coasts, and something green.', 'Rain on the night side.', 'Shallow seas, warm at the edges.', 'Two continents that don’t quite fit together.']],
    ice: ['Ice world', ['Ridges where the ice has healed.', 'Geysers along the equator.', 'Smooth as glass at one pole.', 'An ocean under it, by the way it wobbles.']],
    gas: ['Gas giant', ['Bands in nine colours.', 'A storm with a smaller storm inside it.', 'It hums, on the long wavelengths.', 'More moons than were worth numbering.']],
    blue: ['Ice giant', ['Winds faster than sound.', 'It rolls round its orbit on its side.', 'Diamond rain, if the models hold.', 'Pale, quiet, and very cold.']],
  };
  const MOON = { grey: 'Cratered moon', ice: 'Ice moon', rust: 'Rust moon', dark: 'Dark moon', sulfur: 'Sulphur moon' };
  // Rare things on a planet or moon; each is somewhere in a galaxy once at most.
  const WONDERS = {
    lava: [['Glass forest', 'Trees of volcanic glass, grown a drip at a time.'], ['Fire tide', 'The lava comes in and goes out, twice a day, with no moon to pull it.'], ['The foundry', 'Moulds the size of ships. All of them empty.']],
    desert: [['Drowned city', 'Straight streets under the sand. Nobody’s records mention it.'], ['Singing dunes', 'Four notes, and lately a fifth.'], ['The long wall', 'It goes all the way round, and there is no gate.'], ['Sundial', 'One stone, a mountain high, and still right to the minute.']],
    terran: [['Lit shoals', 'Something in the sea answers our running lights.'], ['One tree', 'It covers a continent. We flew over it for an hour.'], ['The empty harbour', 'Built for ships like ours, long before there were any.']],
    ice: [['Frozen fleet', 'Eleven hulls in the ice, nose to tail, as if they had been queuing.'], ['Lamp under ice', 'A light, forty kilometres down, going slowly on and off.'], ['Blue cathedral', 'A cave you could park a station in, and every sound comes back in tune.'], ['The library', 'Marks on every cliff face. No two are the same.']],
    gas: [['Sky whales', 'Slow shapes in the cloud tops, each the size of a station.'], ['The staircase', 'Seven storms in a row, each half the size of the last.'], ['Lightning choir', 'It strikes in rounds, like people singing.'], ['Balloon reef', 'A drifting forest that has never touched ground.']],
    blue: [['The bell', 'The whole planet rings, once every nine hours.'], ['Diamond snow', 'It falls for a thousand kilometres and never lands.'], ['The still eye', 'One calm place, exactly round, in the worst weather on the chart.']],
    moon: [['Old footprints', 'One set. They go out and don’t come back.'], ['The garden', 'Rows of stones, raked not long ago.'], ['Hollow moon', 'It weighs a tenth of what it should.'], ['A message', 'Cut into the far side, for someone looking from two places at once.'], ['Second shadow', 'It casts two. There is one sun.'], ['The bench', 'Just the one, facing the best view we’ve found so far.']],
  };
  // What a survey of each deep-space kind turns up, first to last; {name} words come from the site's data.
  const FACTS = {
    smbh: [['The horizon', 'Four million suns, and no light from any of them.'], ['The disc', 'Gas falling in for longer than there have been ships.'], ['The jets', 'Two of them, right through the galaxy.'], ['The orbits', 'Everything on the chart goes round this. Now the chart does too.']],
    'nuclear-cluster': [['The crowd', 'Stars so close that night never falls.'], ['Old light', 'Most of them are older than the arms.'], ['The gap', 'A clear lane, swept by something in the middle.']],
    'open-cluster': [['The nursery’s children', 'A handful of stars born together, not yet parted.'], ['Bright enough to steer by', 'With this on the chart, ships can find their way by it.']],
    'globular-cluster': [['A ball of old stars', 'Hundreds of thousands, and hardly a planet among them.'], ['Its age', 'Nearly as old as anything gets.'], ['Its orbit', 'It has been through the disc many times, and will again.']],
    'hii-region': [['Glowing gas', 'Lit from inside by stars a few million years old.'], ['Pillars', 'Dense fingers where the next ones are forming.'], ['Bright enough to steer by', 'With this on the chart, ships can find their way by it.']],
    'molecular-cloud': [['A hole in the stars', 'Not a gap: something in the way.'], ['Cold cores', 'A few degrees above nothing, and slowly falling in.']],
    'bok-globule': [['A dark knot', 'A star, some day. Not yet.'], ['A heartbeat', 'The first warmth at the middle.']],
    'protoplanetary-disc': [['A young star', 'Still wearing its dust.'], ['Gaps', 'Lanes swept clear, and a planet in each.'], ['The snow line', 'Where ice starts to stick. Giants begin here.']],
    'supernova-remnant': [['The shell', 'Still going outward.'], ['Filaments', 'Iron and oxygen, sorted by speed.'], ['The date', 'Somebody’s ancestors saw this in daylight.']],
    'kilonova-remnant': [['Heavy dust', 'Two dead stars met here.'], ['Gold', 'A few planets’ worth, spread very thin.']],
    pulsar: [['The tick', 'Steadier than any clock aboard.'], ['The beams', 'Two of them, sweeping. Best kept out of.']],
    'neutron-star': [['A city-sized star', 'Heavier than most suns.'], ['A quiet one', 'No pulse. It would have been easy to fly into.']],
    magnetar: [['The field', 'It pulls at the iron in the crew.'], ['The flares', 'The crust cracks, and everything nearby goes dark.']],
    'stellar-black-hole': [['Bent light', 'The stars behind it are in the wrong places.'], ['The mass', 'Worked out from how hard it pulled.'], ['The edge', 'Measured from two sides, and from no closer than that.']],
    microquasar: [['A star being eaten', 'Slowly, and from one side.'], ['The jets', 'They swing round. Watch where they point.'], ['The disc', 'Hot enough to shine in every band we have.']],
    'white-dwarf': [['An ember', 'What’s left when a star like most stars is finished.'], ['The outer layers', 'Blown off, and still leaving.']],
    'recurrent-nova': [['Two stars', 'One is stealing from the other.'], ['The rhythm', 'It bursts, and then starts saving up again.'], ['The next one', 'Predicted to the second. Be elsewhere.']],
    'wolf-rayet': [['A star coming apart', 'Losing a planet’s worth of itself every year.'], ['The bubble', 'Its own wind, piled up around it.']],
    'variable-star': [['The pulse', 'Brighter, dimmer, brighter.'], ['A measuring stick', 'Its rhythm gives its distance. The whole chart just got truer.']],
    'brown-dwarf': [['Not quite a star', 'Warm to the touch, if you could touch it.'], ['Its weather', 'Clouds of hot sand.']],
    'rogue-planet': [['A planet with no sun', 'Thrown out of somewhere, long ago.'], ['Its heat', 'Still warm at the core. It could be woken.']],
    'interstellar-object': [['A stranger', 'Not from any system on the chart.'], ['Its course', 'Worked back to a star that isn’t there any more.']],
    'hypervelocity-star': [['A runaway', 'Flung out by the core.'], ['Its course', 'It will leave the galaxy, and take its light with it.']],
    'stellar-stream': [['A thread of stars', 'All that’s left of a small galaxy.'], ['Its path', 'Twice round the halo, and thinning.']],
    'satellite-galaxy': [['Another galaxy', 'A small one, falling in.'], ['Its stars', 'Few heavy elements. An early draft.'], ['The way there', 'Now there is a chart that goes beyond the rim.']],
  };
  const DATA = {
    pulsar: (s) => `Turns once every ${s.spin.toFixed(2)} s.`, 'protoplanetary-disc': (s) => `${s.proplyds} more discs close by.`,
    'supernova-remnant': (s) => `About ${Math.round(s.age / 100) * 100} years old.`, 'kilonova-remnant': (s) => `Rich in ${(s.heavy || []).join(' and ')}.`,
    'globular-cluster': (s) => (s.pulsar ? 'A pulsar ticks inside it.' : ''), 'brown-dwarf': (s) => `Class ${s.cls}, ${s.moons ? `${s.moons} moon${s.moons > 1 ? 's' : ''}` : 'no moons'}.`,
    'rogue-planet': (s) => (s.ocean ? 'There is an ocean under the ice.' : ''), 'interstellar-object': (s) => ({ comet: 'A comet, still shedding.', cigar: 'Ten times as long as it is wide.', shard: 'A splinter of something larger.' }[s.form] || ''),
    'stellar-black-hole': (s) => (s.mass === 'heavy' ? 'One of the heavy ones.' : 'Light, as they go.'), 'variable-star': (s) => `Period ${s.period} days.`, 'open-cluster': (s) => `${s.members.length} bright members.`,
  };
  const STATION = { capital: 'Capital', major: 'Major station', minor: 'Station', 'mining camp': 'Mining camp', 'salvage yard': 'Salvage yard', 'transport hub': 'Transport hub', observatory: 'Observatory' };

  const label = (kind) => (kind === 'system' ? 'Star system' : DeepSpace.KINDS[kind].label);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function systemFindings(s, r, left) {
    const out = [], P = Config.PAY;
    const add = (f) => out.push({ id: out.length, ...f });
    add({ k: 'star', name: s.star.name, what: STAR[s.star.cls] || 'Star', note: `${s.planets.length} planets, ${s.region.label.split(' · ')[0].toLowerCase() === 'home system' ? 'and home' : `in ${s.region.label.split(' · ')[0].replace(/^The/, 'the')}`}.`, pay: P.star, ref: s.star });
    const wonder = (type, chance) => (r() < chance && left[type].length ? left[type].splice(Math.floor(r() * left[type].length), 1)[0] : null);
    for (const p of s.planets) {
      const [what, notes] = PLANET[p.type], w = wonder(p.type, 0.09), moons = s.moons.filter((m) => m.parent === p.id);
      add({ k: 'planet', name: p.name, what: p.ring ? `${what}, ringed` : what, note: w ? w[1] : notes[Math.floor(r() * notes.length)], pay: P.planet + (w ? P.wonder : 0), ref: p, wonder: w ? w[0] : null });
      for (const m of moons) {
        const mw = wonder('moon', 0.03);
        add({ k: 'moon', name: m.name, what: MOON[m.type] || 'Moon', note: mw ? mw[1] : `Goes round ${p.name}.`, pay: P.moon + (mw ? P.wonder : 0), ref: m, wonder: mw ? mw[0] : null });
      }
    }
    for (const st of s.stations) {
      const culture = Factions.ofCulture(SolarSystem.CULTURES[st.culture].lineage).id;
      add({ k: 'station', name: st.name, what: `${Config.CULTURES[culture].label} · ${st.waystation ? 'Waystation' : STATION[st.market.type] || cap(st.market.type)}`, note: st.waystation ? 'Its doors are always open.' : 'They have put up a light for us.', pay: P.station, ref: st, culture, waystation: !!st.waystation });
    }
    for (const b of s.belts) add({ k: 'belt', name: b.name || `${s.name} Belt`, what: 'Asteroid belt', note: 'A planet that never got round to it.', pay: P.belt, ref: { seed: Math.floor(r() * 1e9) } });
    for (const n of s.nebulae.slice(0, 2)) add({ k: 'nebula', name: n.name, what: `${cap(n.type)} nebula`, note: 'Thin enough to fly through, thick enough to get lost in.', pay: P.nebula, ref: n });
    for (const w of s.wrecks.slice(0, 2)) add({ k: 'wreck', name: 'Derelict', what: 'Wreck', note: r() < 0.5 ? 'Its log stops in the middle of a word.' : 'No crew aboard, and no boats either. They got away.', pay: P.wreck, ref: w, wculture: w.culture });
    return out;
  }
  function siteFindings(s) {
    const facts = FACTS[s.kind] || [['Something', 'Nobody has a word for it yet.']], pay = Config.SITE_PAY[s.kind] || Config.SITE_PAY_OTHER;
    return facts.map(([name, note], id) => {
      const more = id === facts.length - 1 && DATA[s.kind] ? DATA[s.kind](s) : '';
      return { id, k: 'fact', name, what: label(s.kind), note: more ? `${note} ${more}` : note, pay: Math.round(pay / facts.length), ref: s };
    });
  }

  function create(seed) {
    const galaxy = Galaxy.generate(seed, { galaxy: { deep: { counts: Config.MORE } } }), places = [], base = seedToInt(seed);
    const left = Object.fromEntries(Object.entries(WONDERS).map(([type, list]) => [type, [...list]]));
    for (const s of galaxy.systems) {
      const alien = s.faction === 'alien';
      places.push({
        key: `y${s.index}`, kind: 'system', name: s.name, x: s.origin.x, y: s.origin.y, r: s.radius, level: s.level, faction: s.faction, system: s.index, seed: s.star.seed,
        danger: alien ? Config.DANGERS.alien : null, lines: alien ? Config.LINES.alien : 2, dark: true, lit: s.stations.length ? 'station' : null,
        findings: systemFindings(s, mulberry32(hashInt(base, s.index, 0x9a11)), left),
      });
    }
    const home = places[0];
    for (const s of galaxy.sites) {
      // Nothing that hurts reaches the home system: the first minutes are for learning to look.
      if (Config.DANGERS[s.kind] && Math.hypot(s.x - home.x, s.y - home.y) < Config.DANGERS[s.kind].r + Config.CALM) continue;
      places.push({
        key: s.key, kind: s.kind, name: s.name, x: s.x, y: s.y, r: s.kind === 'stellar-stream' ? 60000 : s.r, level: s.zone === 'core' ? 3 : 2, faction: null, site: s, seed: s.seed, path: s.path,
        danger: Config.DANGERS[s.kind] || null, lines: Config.LINES[s.kind] || 2, dark: !s.visible, lit: s.kind === 'hii-region' || s.kind === 'open-cluster' ? 'nebula' : null,
        findings: siteFindings(s),
      });
    }
    return { seed, galaxy, R: galaxy.shape.R, places, byKey: new Map(places.map((p) => [p.key, p])), home };
  }

  const at = (p, t) => (p.path ? DeepSpace.positionAt(p.site, t) : p);

  return { create, at, label, STAR };
})();

export { World };
