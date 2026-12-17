// Foe roles: the part each hostile ship of a pack plays, so a pack is more than a few copies of one
// ship and a fight asks whom to shoot first (the MMO "trash pack": kill the healer, interrupt the
// caster). Every role but the raider is shown in its name ("Medic B") and telegraphs what it does on
// the timeline (combat/combat.js), and every telegraph is cancelled the same way: break its shields.
// - raider: the plain gunship, as every pirate was before;
// - lancer: charges heavy shots twice as often (from tier 1, in packs of three or more),
// - medic: a little frailer; when a packmate is hurt it charges a repair in place of a volley, and
//   mends a share of its hull (from tier 2, in packs of two or more),
// - guardian: sturdier, softer hitting; when a packmate's shields are low it charges a shield
//   restore in place of a volley (from tier 3, in packs of three or more).
// Roles come in one at a time as a pilot goes out (tier 1, 2, 3), so each is met and learnt alone.
// The aliens fly the same roles under their own names (ALIEN).
//
//   FoeRoles.ROLES[id]      { id, name, code, note, mods: { hull, shield, damage }, heavy?, act?, share? }
//   FoeRoles.assign(pack) -> Map(key -> role id)   a pack: [{ key, tier, elite?, android?, faction? }];
//                            the same ships always get the same roles, whichever of them is attacked
//   FoeRoles.name(role, alien) -> its name ('' for the raider: the ship keeps its own)
//   FoeRoles.apply(stats, role) -> stats   the role's sturdiness and firepower on a ship's stats
// ES module (`FoeRoles`); also runs in Node (the tests).

import { hashInt, seedToInt } from '../core/rng.js';

const FoeRoles = (() => {
  const ROLES = {
    raider: { name: '', code: 'RDR', note: '', mods: { hull: 1, shield: 1, damage: 1 } },
    lancer: { name: 'Lancer', code: 'LNC', note: 'charges heavy shots twice as often', mods: { hull: 1, shield: 1, damage: 1 }, heavy: 0.6, from: 1, pack: 3 },
    medic: { name: 'Medic', code: 'MED', note: 'repairs a hurt packmate in place of firing', mods: { hull: 0.85, shield: 1, damage: 0.8 }, act: 'repair', share: 0.3, from: 2, pack: 2 },
    guardian: { name: 'Guardian', code: 'GRD', note: 'restores a packmate\'s shields in place of firing', mods: { hull: 1.25, shield: 1.3, damage: 0.7 }, act: 'shield', from: 3, pack: 3 },
  };
  for (const [id, r] of Object.entries(ROLES)) r.id = id;
  const ALIEN = { lancer: 'Spear', medic: 'Mender', guardian: 'Bulwark' };
  const name = (role, alien = false) => (alien ? ALIEN[role] : ROLES[role]?.name) || '';

  // One ship of each role a pack has room for, the support roles first, each on the ship whose hash
  // is lowest among those left: plain ships only (a named elite or android keeps its own part).
  function assign(pack) {
    const out = new Map(), plain = pack.filter((e) => !e.elite && !e.android && !e.boss);
    for (const e of pack) out.set(e.key, 'raider');
    const tier = Math.max(1, ...pack.map((e) => e.tier || 1)), n = pack.length;
    const left = plain.map((e) => ({ e, h: hashInt(seedToInt(String(e.key)), 0xf0e5, 7) })).sort((a, b) => a.h - b.h);
    for (const id of ['medic', 'guardian', 'lancer']) {
      const r = ROLES[id];
      if (tier < r.from || n < r.pack || !left.length) continue;
      out.set(left.shift().e.key, id);
    }
    return out;
  }

  function apply(stats, role) {
    const r = ROLES[role];
    if (!r || role === 'raider') return stats;
    const m = r.mods;
    return {
      ...stats, role, hull: Math.round(stats.hull * m.hull), shield: Math.round(stats.shield * m.shield), firepower: stats.firepower * m.damage,
      weapons: stats.weapons.map((w) => ({ ...w, damage: w.damage * m.damage })),
    };
  }

  return { ROLES, ALIEN, assign, name, apply };
})();

export { FoeRoles };
