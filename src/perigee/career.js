// Perigee's career (notes/perigee.md): what lasts between runs. The scrap banked, the hangar's
// upgrade levels, the best height and score, the Daily's best for its day, the paint job, the
// settings, and the run count; saved under `perigee.` keys (the main game's backup leaves them alone).
//
//   Career.load() -> career            the saved one, brought up to date (Save.migrate), or a new one
//   Career.write(career)
//   Career.bank(career, run, mode) -> { best, dailyBest, scrap, bonus }   a run's end: the scrap picked
//                                      up and a bonus of a tenth of the score banked, bests kept
//                                      (best / dailyBest: true when this run set it)
//   Career.cost(career, id) -> scrap | null   the next level's price (null at the top)
//   Career.buy(career, id) -> bool     spend scrap on an upgrade's next level
//   Career.paints(career) -> [{ id, label, at, open }]
//   Career.dailySeed(date?) -> seed    the day's (UTC): 20261210 for 10 Dec 2026
//   Career.dayKey(date?) -> '2026-12-10'
// ES module (`Career`); also runs in Node (the tests), where nothing is saved.

import { Save } from '../core/save.js';
import { Store } from '../core/store.js';
import { Config } from './config.js';

const Career = (() => {
  const KEY = 'perigee.career';
  const fresh = () => ({
    version: STEPS.length, scrap: 0, upgrades: { lens: 0, hold: 0, nav: 0, magnet: 0, tether: 0 },
    best: 0, bestScore: 0, runs: 0, paint: 'android', daily: { day: '', best: 0, score: 0 },
    settings: { sound: 1, buzz: true }, seen: false,
  });
  // Steps bringing an older save up to date, one per version (none yet past the first).
  const STEPS = [];

  function load() {
    const d = Store.getJSON(KEY, null);
    if (!d || typeof d !== 'object') return fresh();
    const c = Save.migrate(d, STEPS), base = fresh();
    return { ...base, ...c, upgrades: { ...base.upgrades, ...c.upgrades }, daily: { ...base.daily, ...c.daily }, settings: { ...base.settings, ...c.settings } };
  }
  const write = (c) => Store.setJSON(KEY, c);

  const dayKey = (date = new Date()) => date.toISOString().slice(0, 10);
  const dailySeed = (date = new Date()) => Number(dayKey(date).replace(/-/g, ''));

  function bank(c, run, mode, date = new Date()) {
    c.runs++;
    const bonus = Math.floor(run.score / 10);
    c.scrap += run.scrap + bonus;
    const best = run.height > c.best;
    c.best = Math.max(c.best, run.height);
    c.bestScore = Math.max(c.bestScore, run.score);
    let dailyBest = false;
    if (mode === 'daily') {
      const day = dayKey(date);
      if (c.daily.day !== day) c.daily = { day, best: 0, score: 0 };
      dailyBest = run.score > c.daily.score;
      if (dailyBest) c.daily = { day, best: run.height, score: run.score };
    }
    return { best, dailyBest, scrap: run.scrap + bonus, bonus };
  }

  function cost(c, id) {
    const U = Config.UPGRADES[id], n = c.upgrades[id] || 0;
    return n < U.costs.length ? U.costs[n] : null;
  }
  function buy(c, id) {
    const price = cost(c, id);
    if (price === null || c.scrap < price) return false;
    c.scrap -= price;
    c.upgrades[id] = (c.upgrades[id] || 0) + 1;
    return true;
  }

  const paints = (c) => Config.PAINTS.map((p) => ({ ...p, open: c.best >= p.at }));

  return { KEY, load, write, bank, cost, buy, paints, dailySeed, dayKey, fresh };
})();

export { Career };
