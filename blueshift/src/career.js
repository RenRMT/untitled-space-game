// What lasts between runs of Blueshift (blueshift/README.md): the scrap banked, the hangar's upgrades, how
// far the player has got, each sector's medals, the best score, the paint and the settings. Saved
// under `blueshift.career` (the main game's backup leaves it alone: src/game/world.js).
//
//   Career.load() -> career              the saved one, filled in from a fresh one
//   Career.write(career)
//   Career.bank(career, run) -> { best, scrap, medals: [{ n, id }] }   a run's end, once: its scrap banked, bests
//                                        and new medals kept (medals: those not had before)
//   Career.cost(career, id) -> scrap | null    an upgrade's next level (null: at the top)
//   Career.buy(career, id) -> bool
//   Career.paints(career) -> [{ id, label, at, open }]
// ES module (`Career`); also runs in Node (the tests), where nothing is saved.

import { Save } from '../../src/core/save.js';
import { Store } from '../../src/core/store.js';
import { Config } from './config.js';

const Career = (() => {
  const KEY = 'blueshift.career';
  const STEPS = []; // bringing an older save up to date, one step a version (none yet)
  const fresh = () => ({
    version: STEPS.length, runs: 0, scrap: 0, best: 0, cleared: 0, // cleared: how many sectors in a row, so the furthest start
    medals: {}, upgrades: Object.fromEntries(Object.keys(Config.UPGRADES).map((id) => [id, 0])), paint: 'legacy',
    settings: { sound: true, music: true, buzz: true, shake: true, slow: true, drag: 1.2, nova: 'left' },
  });

  function load() {
    const d = Store.getJSON(KEY, null), base = fresh();
    if (!d || typeof d !== 'object') return base;
    const c = Save.migrate(d, STEPS);
    return { ...base, ...c, medals: { ...c.medals }, upgrades: { ...base.upgrades, ...c.upgrades }, settings: { ...base.settings, ...c.settings } };
  }
  const write = (c) => Store.setJSON(KEY, c);

  function bank(c, run) {
    c.runs++;
    c.scrap += run.scrap;
    const best = run.score > c.best;
    c.best = Math.max(c.best, run.score);
    const medals = [];
    for (const { n, medals: got } of run.cleared) {
      c.cleared = Math.max(c.cleared, n + 1);
      const had = c.medals[n] || [];
      for (const id of got) if (!had.includes(id)) medals.push({ n, id });
      c.medals[n] = [...new Set([...had, ...got])];
    }
    return { best, scrap: run.scrap, medals };
  }

  function cost(c, id) {
    const n = c.upgrades[id] || 0, { costs } = Config.UPGRADES[id];
    return n < costs.length ? costs[n] : null;
  }
  function buy(c, id) {
    const price = cost(c, id);
    if (price === null || c.scrap < price) return false;
    c.scrap -= price;
    c.upgrades[id] = (c.upgrades[id] || 0) + 1;
    return true;
  }
  const paints = (c) => Config.PAINTS.map((p) => ({ ...p, open: c.cleared >= p.at }));

  return { KEY, fresh, load, write, bank, cost, buy, paints };
})();

export { Career };
