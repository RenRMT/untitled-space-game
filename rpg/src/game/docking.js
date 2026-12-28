// Docking (stop near a station, dock, trade, launch) and jump gates (jump to the system at the
// other end), and the action registry every interaction adds to (flight/interactions.js).
// Part of the flight view; src/main.js starts it.

import { Clock } from '../../../src/core/clock.js';
import { Feedback } from '../../../src/core/feedback.js';
import { Store } from '../../../src/core/store.js';
import { Entities } from '../flight/entities.js';
import { Interactions } from '../flight/interactions.js';
import { Economy } from '../../../src/rules/economy.js';
import { Goods } from '../../../src/rules/goods.js';
import { Reputation } from '../rules/reputation.js';
import { Factions } from '../../../src/world/factions.js';
import { SystemMap } from '../ui/map.js';
import { StationMenu } from '../ui/station.js';
import { cargo, hold, news, repairs, saveCargo } from './cargo.js';
import { drag } from './input.js';
import { missionDocked, missionViews } from './missions.js';
import { artStyle } from './options.js';
import { vendor } from './vendor.js';
import { checkMilestones, pilotView } from './progress.js';
import { wanted } from './traffic.js';
import { outfitting, placeShip } from './outfitting.js';
import { chooseReward, rewardViews } from './rewards.js';
import { select } from './selection.js';
import { programs, repairSquad } from './squad.js';
import { SHIP, autopilot, inFight, notify, particles, setMode, ship } from './state.js';
import { startWarp, warp } from './warp.js';
import { SAME_PILOT, samePilotGame, world } from './world.js';
import { storyDone } from './jobs.js';
import { dockBlock } from './structures.js';

// ---------- Docking: stop near a station, dock, trade, launch ----------

export const DOCK = { range: 320, maxSpeed: 150 }; // range: world units beyond the station's radius
export let docked = null; // { station } while docked; flight is paused and the station menu is open

// Whether the player may dock at a station: not where its owner counts them Hostile
// (rules/reputation.js; the androids' waystations turn no one away).
export function canDock(station) {
  const razed = dockBlock(station);
  if (razed) return razed;
  const owner = ownerOf(station);
  if (Reputation.refuses(cargo.rep, owner)) return { ok: false, reason: `Refused · ${Factions.get(owner).name.replace(/^The /, '')} hostile` };
  return { ok: true, reason: '' };
}
const ownerOf = (station) => (station.station || station).owner;

// Distance from the ship to an object's edge.
export const gapTo = (e) => Math.hypot(ship.x - e.x, ship.y - e.y) - e.radius;
export const shipSpeed = () => Math.hypot(ship.vx, ship.vy);

// What the player can do with things in space (flight/interactions.js): each action is added next to its
// code below. Its state ({ ok, label, inRange }) is what the context menu's button shows; inRange
// is false while the ship has to come closer first.
export const actions = Interactions.create({ gap: gapTo, speed: shipSpeed });

// A station's market as the station menu sees it: its goods at their stockpiles now, and buying or
// selling one unit, which moves the stockpile and so the price (rules/economy.js). How its owner
// regards the player widens or narrows the spread (rules/reputation.js); regard: { owner, tier,
// shift } for the Trade tab to say so.
export function marketAt(station) {
  const seed = world.galaxy.seed;
  const owner = ownerOf(station);
  const m = {
    get regard() {
      const f = Factions.get(owner);
      return f ? { owner: f.name, tier: Reputation.tier(Reputation.regard(cargo.rep, owner)).label, shift: Reputation.priceShift(cargo.rep, owner) } : null;
    },
    get goods() { return Economy.market(seed, station, cargo.market, Clock.now(), Reputation.priceShift(cargo.rep, owner)).goods; },
    good: (kind) => m.goods.find((g) => g.kind === kind),
    buy(kind) {
      const g = m.good(kind);
      if (!g || g.buy === null || g.left < 1 || !hold.buy(kind, g.buy, Goods.type(kind).name)) return false;
      Economy.trade(cargo.market, seed, station, kind, -1, Clock.now());
      return true;
    },
    sell(kind) {
      const g = m.good(kind);
      if (!g || !hold.sell(kind, g.sell)) return false;
      Economy.trade(cargo.market, seed, station, kind, 1, Clock.now());
      return true;
    },
  };
  return m;
}

export function dock(station) {
  if (docked || inFight() || !actions.state('dock', station).ok) return;
  Feedback.emit('docked');
  select(null);
  autopilot.key = null;
  docked = { station };
  // A lost ship is towed back to the last station it docked at.
  cargo.home = { x: station.x, y: station.y, radius: station.radius, name: station.name };
  checkMilestones(); // the pilot's log: systems visited, and anything else reached since (before the news is read)
  missionDocked(station);
  repairSquad();
  saveCargo();
  ship.vx = ship.vy = 0;
  ship.targetSpeed = 0;
  ship.thrust = 0;
  drag.active = false;
  particles.length = 0;
  vendor.at(station);
  setMode('docked', true);
  StationMenu.open({
    station: {
      name: station.name, subtitle: Entities.stationSubtitle(station), color: station.color,
      culture: station.art.culture.lineage, ink: station.art.culture.pal.line, // the screen's look (ui/station.js)
    },
    market: marketAt(station),
    hold,
    ship: SHIP,
    outfitting,
    vendor,
    pilot: pilotView,
    get kit() { return cargo.kit; },
    shipyard: station.market.type === 'capital', // hulls: at a capital's shipyard
    repairs,
    squad: programs,
    missions: {
      list: () => missionViews(station), wanted,
      // With the story told: the way on (ui/station.js epilogue).
      storyDone, samePilot: () => { if (!window.confirm(SAME_PILOT)) return false; launch(); samePilotGame(); return true; },
    },
    rewards: { list: rewardViews, choose: chooseReward }, // gear rewards to choose (game/rewards.js)
    tab: null, // the last tab used
    news: news.splice(0), // what finished since the last dock, shown once
    artStyle: artStyle.value, // item icons; the style can't change while docked
    onLaunch: launch,
  });
}

// Back to space just outside the station, on the side the ship came in from, at rest.

export function launch() {
  const st = docked.station;
  Store.persist(); // a tap on Launch: a good moment to ask the browser to keep the save
  docked = null;
  vendor.at(null);
  StationMenu.close();
  setMode('docked', false);
  const a = Math.atan2(ship.y - st.y, ship.x - st.x);
  const d = st.radius + 180;
  placeShip(st.x + Math.cos(a) * d, st.y + Math.sin(a) * d, a);
  notify(`Launched from ${st.name}`, 2.5);
  Feedback.emit('launched');
}

// ---------- Jump gates: stop by a gate and jump to the system at its other end ----------

export const GATE = { range: 260, maxSpeed: 220 }; // range: world units beyond the gate's radius

// Through the gate (or wormhole): out of the linked one on its side toward its star, at rest, after
// the jump's sequence (game/warp.js).
export function jump(gate) {
  if (docked || inFight() || warp.on || !actions.state('jump', gate).ok) return;
  const there = world.scene.gates[gate.gate.link];
  select(null);
  startWarp(gate, there, () => {
    notify(`Through to ${world.galaxy.systems[there.gate.system]?.name || 'the far side'}`, 3);
    SystemMap.setPlayer(ship.x, ship.y);
  });
}

// Wiring, run once every module has loaded (src/main.js).
export function init() {
  actions.add({ id: 'dock', kind: 'station', verb: 'Dock', key: 'f', range: () => DOCK.range, maxSpeed: () => DOCK.maxSpeed, allowed: canDock, hold: true, run: dock });
  actions.add({
    id: 'jump', kind: 'gate', verb: 'Jump', key: 'j', range: () => GATE.range, maxSpeed: () => GATE.maxSpeed, run: jump,
  });
}
