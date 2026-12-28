# Gathering under hazards: the plan

Oct 22, 2026

**Decision (October 2026):** the game is no longer about fighting. The loop is short trips out to
gather under environmental hazards, on planet and moon surfaces too, then back to base to collect
what production made, research, and set up the next trip. The long goal is restoring the jump gate
to reach the next solar system. This note is the design reference; the code follows it phase by
phase (see Phases at the end).

What was decided:

- **Mining runs on the real-time combat rules.** Asteroids and gas pockets have an integrity bar.
  The ship's tools fire at a locked rock on their own while it's in range and in arc, so mining is
  about positioning, as real-time combat was.
- **Collisions:** hitting an asteroid, a station, or a wall or obstacle on a surface costs shield,
  then hull, by how hard you hit.
- **Stations:** one per process. The android waystation is home: it posts every station's
  missions, and is where you restore the other stations and the gate.
- **The squad becomes drones.** The gambit programs stay; `attack` now means mine.
- **Failure:** when a meter runs out, the ship is towed home and its cargo stays where it was lost,
  as a cache to go back for.
- **Mining is active** (decided after phase 3, built as phase 4): many small nodes that break in
  about a second, a fresh field on every landing, and tools that pick their own next target, so a
  run is about flying fast through the richest ground. Pickings are richer where and when it's
  dangerous (by the site, near vents and storm pockets, on the day side), so the hazards themselves
  set how long a run lasts: there's no run timer.

The showcase system (`src/world/galaxy.js`) already has what this needs: every planet and moon
type, all of which can be landed on, one asteroid field and one nebula, one station of each type
plus the waystation HD-1863, and a gate switched on and off by `gatesOnline()` (`rpg/src/game/cargo.js`).

## Phase 1, as built

- **Rocks are passive combatants** (`rules/mining.js` `stats`, `integrity`, `material`): integrity
  6 per unit of radius for rock, 2 for gas; no shields, engine, guns or lock. `combat-realtime.js`
  skips steering, locking and firing for a `passive` enemy, and leaving one is flying out past lock
  range. `game/combat.js` `extract` starts a session (always real time), or adds a tapped rock to
  the one under way; a broken rock goes to `game/mining.js` `rockBroken`, which drops what it held.
  The old countdown mining is gone.
- **Tools** keep the ids of the weapons they were, so saves need no change: the pulse laser is the
  Mining laser (rock ×1, gas ×0.25), the heavy cannon the Fracture drill (rock ×1.5, short range,
  from Mk II), the beam turret the Gas siphon (gas only, all round, now from Mk I). A tool's `vs`
  also has `ship`, and the siphon's is 0, so it sits out the fights still in the game. The
  computer's `miningRate` scales damage to rocks. A new Courier carries a siphon in its second mount.
- **Collisions** (`flight/collide.js`, `game/collisions.js`, `game/landing.js` `fly`): the ship
  bounces off asteroids and station cores, and a hit faster than `safe` (150; 80 on a surface)
  knocks it, shields first. Shields outside a fight are `guard` in `game/combat.js`, recharging
  after 3 s clear. A hull knocked to nothing outside a fight loses the ship (`wreck`: the hold
  spills, then a tow home); on a surface, the ship takes off and is lost in orbit. Drones don't
  collide yet.
- **Pirates are switched off, not removed** (`notes/archived-systems.md`): no packs or ambushes in
  the showcase system, and the Combat setting is out of the menu. `?pirates` brings them back,
  which the opening missions' tests use.

## Phase 2, as built

- **Rules** (`rules/hazards.js`, pure and seeded, on flight time): the star's heat by
  (4000 / distance)², 20 a second at that distance; a ship sheds 6 a second, so heat builds only
  inside about 7,300 units (the lava planet's orbit) and sheds everywhere else. Thrust adds a
  little. Gas giants have a radiation belt from 150 to 1,100 units outside the planet, 6 a second
  in the thick of it, with two gaps of 0.7 radians placed by the planet's seed. Every moon gives
  radiation up close (2 a second, 4 round a giant), fading out 350 units from its surface.
  **Stations shelter their approaches** (no belt or moon radiation within 800), because some
  stations orbit inside a giant's belt.
- **Flares:** one in each 200 s stretch of flight time, at a seeded moment; a 15 s warning, then an
  8 s wave of heat and radiation, stronger closer to the star (×0.4 to ×3), unless a planet, moon
  or asteroid of radius 24 or more lies between the star and the ship.
- **Ion storms:** one 30 s storm in each 150 s stretch per nebula. Inside it, a wind pushes the ship
  and the sensors stop.
- **Meters** (`game/hazards.js`): heat (not saved, sheds), radiation (`cargo.rad`, saved, cleared
  by docking), fuel (`cargo.fuel`, saved; tanks by hull, the Courier's 100). Thrust burns 0.5 a
  second at full; map travel burns one per 2,500 units, and an empty tank drops out of cruise.
  Full heat or radiation loses the ship (`wreck`). An empty tank leaves it adrift, engine dead, and
  calls a tow after 6 s. The tow cools, decontaminates and leaves a quarter tank; the hold stays
  where the ship was lost (it no longer picks it back up while waiting for the tow).
- **Refuelling** at any station (the Ship tab, beside the hull): hydrazine aboard first, then
  hydrazine in storage (25 fuel a unit), then fuel bought at 6 credits a unit.
- **Shown:** the belts as bands with their gaps, shadows behind the bodies while a flare comes, an
  orange glow in the wave when exposed, a warning line at the top of the HUD (flare countdown,
  sheltered or exposed, storm, out of fuel), and gauges at the bottom left (hull, shield, heat,
  radiation, fuel) that appear as each needs watching. Warnings sound off as meters pass 60/85%
  heat, 50/75/90% radiation and 25/10% fuel, with the 'hazard' vibration.

## Phase 3, as built

- **The scan:** a planet's or moon's card (`game/selection.js` describe, `game/surface-run.js`
  `siteScan`) names its hazard in a word (Heat, Dust storms, Mild, Cold, Storm pockets, Radiation),
  and its detail line says the hazard, the deposit goods, the time to sunrise and the take-off fuel.
- **Rules** (`rules/hazards.js` `surface`, pure, on flight time, which now runs on while landed):
  each body type's heat (always, and more by day), radiation, gravity, fuel burn and deposits. The
  day: 240 s, the last 80 of it in sunlight, seeded per body. Heat by day outpaces the 6 a second a
  ship sheds on the lava planet (+15 net), the desert (+9) and the moons (+4); the Terran, ice and
  gas worlds stay mild. The lava planet is a little hot even by night (+1).
  - lava: vents (the glowing `hole` props) add up to 30 heat a second over them;
  - desert: a 25 s dust storm in each 100 s stretch: the ship drifts with a 60 a second wind
    (whatever the engine does, into cliffs too) and the view darkens away from the ship;
  - moons: 0.8 radiation a second, 1.6 round a giant;
  - ice: thrust burns fuel twice as fast;
  - gas giants: touching a storm pocket burns 12 hull a second (shields first).
- **Deposits** (`rules/mining.js` `deposits`, `depositYield`): 7 per site, on open ground
  (`ArtSurface.open`: not blocked, above the sea, clear of holes and tall props), apart and clear of
  the landing spot, seeded by the body. Each holds 2–4 units of one of the body's goods. They're
  passive targets in the same extraction session as asteroids (`game/combat.js` `extract`, with
  `pilot()` the surface craft while landed), without the squad. A tap or E locks them; the gas
  giants' are siphoned. Worked out, a deposit stays so (`cargo.mined[bodyKey]`) and leaves its goods
  lying beside it.
- **New raw goods,** found only on surfaces (`Goods.SURFACE_RAW`: never stocked by markets or found
  in wrecks): tungsten (lava; the Fracture drill from Mk III), rare earths (desert; the survey
  scanner from Mk III), titanium ore (grey and rust moons; the deflector from Mk III) and sulfur (the
  volcanic moon; EMP charges). The other bodies hold the space goods: iron and silicates on the
  Terran planet, deuterium on the ice planet, the ice moon and (siphoned) the gas giants.
- **Surface caches** (`cargo.surfaceDrops[bodyKey]`): what deposits leave, what's jettisoned and the
  hold of a ship lost there, drawn on the surface and its minimap, picked up by flying over them.
- **Taking off** costs `Hazards.takeoffFuel(gravity, holdFill)`: (3 + 7 × how full the hold is) ×
  gravity (0.3 on a moon, 1.6 on a gas giant). Short of it, Take off (and flying out past the rim) is
  refused with its reason; Jettison drops the cheapest cargo until it's enough, and with not even
  enough for an empty hold, Call a tow gives the ship up.
- **Lost on a surface** (heat or radiation full, the hull gone, a tow called): the hold stays there,
  the ship climbs out and is towed home as in space.
- **Shown:** deposits as crystal clusters (swirls on gas giants) in their good's colour, the tools'
  field of fire and beams, the lock's brackets and the deposit's integrity, the day side's glare,
  the dust, and HUD lines for sunrise or the day side, a storm, the take-off fuel and deposits left.
- Drones stay in orbit for now.

## Phase 4, as built

- **Many small nodes** (`rules/mining.js` `deposits`): 18 × the site's `rich` (`rules/hazards.js`
  `surface`: Terran 1, ice 1.25, desert, gas giants and moons 1.5, a giant's moon and lava 2), radius
  8–13, 70 apart, 160 clear of the landing spot. A node's integrity is 1.3 per unit of radius with no
  floor (10–17), about a second's work for the starting laser.
- **A fresh field on every landing:** the field is seeded by the body and a number picked on landing
  (`surfaceRun.field`; `nextField` sets it for the tests). `cargo.mined` is gone (save migration 18).
- **Risk pays:** nodes gather by the lava's vents and the gas giants' storm pockets (fully within 30
  units of the rim, none past 110, else 40% of the picks are kept), and those within half that are
  rich (+1 unit, a pulsing halo). On a world whose day is hot, a node broken on the day side gives +1
  (the HUD says `YIELD +1`). A node otherwise leaves 1 unit. The scan line and the HUD show the yield
  (×`rich`), and the HUD the hold.
- **The tools on their own** (`game/mining.js` `autoMine`): when the target is gone, or one they
  picked is out of their range, the best rock in reach is next (its distance, doubled if it isn't in
  a working tool's arc), and one more stays joined, so a session runs on when a rock breaks
  (`game/combat.js` `joinRock`; `focusOn(id, false)` picks without making it manual). A rock picked
  by hand is kept. Nothing is picked with the hold full.
  - On a surface it runs whenever landed, picking nodes within 240 units, so the ship flies from
    cluster to cluster. E and a tap still work.
  - In space it runs only inside a session started with Mine or Siphon, over the asteroids and gas
    pockets posed nearby (tools' range + 120), so a session chains on through a field until the ship
    flies off.
- **Quicker locks:** the player locks onto a rock in a quarter of its computer's lock time
  (`RealtimeCombat.config.rockLock`, `lockTime(s)`).
- **Shards** (`Mining.shards`, `shardYield`; `game/mining.js` `shards`): an asteroid of radius 18 or
  more breaks into 3–6 shards (radius 5–9) 30–70 units out from its edge. They're asteroids with
  `shard: true`: not saved, not solid, crumbling after 120 s left alone, with a drop at 0.6 × the
  asteroid's chance. Rock integrity is down from 6 to 4 per unit of radius.
- **Magnet pickup on surfaces:** what lies within 120 units is pulled to the ship at its speed + 260
  a second while the hold has room, and picked up within 30.
- **Faster on the ground:** the surface top speed is up from 0.4 to 0.5 of the ship's.

## Phase 5, as built

- **Utility slots** (`rules/loadout.js`): a new slot type beside the tool mounts and systems, two on
  the Courier, Corvette and Gunship, three on the Hauler, none on NPC hulls. They start empty. Four
  lines go in them, Mk I–V, each doing one thing, so filling the slots is a choice about the run:
  - **Radiator** (`cool`): +3 to +9 heat shed a second, on top of the ship's 6 (`Hazards.shed`), so
    the day side of a hot world and the inner system take longer to cook the ship;
  - **Radiation shielding** (`radGuard`): stops 30–62% of the radiation coming in
    (`Hazards.radTaken`); two stack, each stopping its share of what the other lets through;
  - **Auxiliary tank** (`fuel`): +40 to +130 fuel;
  - **Cargo pod** (`cargo`): +6 to +18 hold. A pod can't come out while the hold needs its room.
  Mk I is assembled from steel pipe and carbon fibre; from Mk III the radiator takes titanium and
  the shielding tungsten (so the surface goods feed the gear that lets you stay down longer). Mk II
  and up by blueprint, with refinements, under a new **Utility** research group. No mods fit them.
- **The siphon line** was already in from phase 1 (the Gas siphon, Mk I–V).
- **Field consumables** (`rules/abilities.js` `FIELD`, `fieldReady`, `fieldUse`; `game/field.js`;
  `ui/field-bar.js`): a column of buttons up the right of the HUD, one per consumable in the kit,
  its charges under its icon, dimmed while it's cooling down or wouldn't help; keys 1–6 too. Out
  flying, mining, and on a surface; not docked, in a fight with ships (its panel has the fight's
  abilities) or waiting for a tow.
  - repair nanites (+30% hull) and shield cells (shields full), as in a fight;
  - **coolant flush** (−50 heat; from deuterium and steel pipe);
  - **radiation purge** (−35 radiation; carbon fibre and hydrazine);
  - **fuel canister** (+30 fuel; hydrazine and steel pipe);
  - **seismic charge** (40 damage to the rock the tools are on, not gas; sulfur and steel pipe).
  The four new ones are `on: 'self'`: never used in a fight, nor offered to a squad `use` line.
- **EMP charges and jammer pods stay** as they were, parked with the pirates (the fights the
  `?pirates` tests still play use them), so the seismic charge and coolant flush are new rather than
  renamed, and there's no save migration: a loadout without utility slots reads them as empty.
- **No panel while mining:** the combat panel no longer pops up for a mining session (in space or on
  a surface). The rock shows its own lock and integrity, the HUD the hull and shield gauges and the
  field bar. Mining sets its own `mining` mode instead of `in-combat`: the context menu and the map
  wait for it, but the settings and factions buttons stay.

## The core loop rework (October 2026)

A review of the loop against games built on the same push-your-luck idea (Dredge, Subnautica, Deep
Rock Galactic, Dome Keeper, Lethal Company) found it had the parts but not the tension:
- the Courier's hold fills on one landing, so the hold, not a hazard, ends every run;
- what danger pays can be taken safely: the tools reach 650, a vent's heat 40;
- being lost is free (the tow cools and decontaminates);
- most hazards are meters to watch, not things to react to.

The loop should work at three scales:
- **moment:** dodge, and choose the node worth it;
- **landing:** calm, then greed, then the danger closing in, then a heavy take-off;
- **trip:** several landings between docks, all of the hold at stake ("one more, or home?").

The steps, each playable on its own:
1. **A dash** (done, below).
2. **Fuel as what bold moves cost:** dashes, take-off and map travel, not plain thrust; refuelled
   on docking.
3. **Hazards on a rhythm, to dodge:** vents that erupt, storm pockets that drift and strike, dust
   fronts that roll in, sunrise sweeping over the ground.
4. **Greed:** rich nodes inside the hazards' reach, holding the rarer good; less per landing, so a
   trip takes two or three.
5. **Loss that stings but can be won back:** a tow fee, radiation kept until docking, caches that
   lose some of what they hold.
6. **Smoother heat cliffs, and goods of their own for the ice and gas worlds.**

### Step 1, as built: the dash

- **A flick** (`game/input.js`): a drag let go within 0.2 s, at least 28 px long, dashes the way it
  went. The drag's own steering is undone: the ship keeps its course, and in Direct mode letting go
  still stops it. Space dashes the way the ship points.
- **The burst** (`flight/flight.js` `dash`, `DASH`): 2.5 × top speed (on a surface, of its surface
  speed), coasting for 0.12 s (about 195 units in space, 100 on a surface), then on at the velocity
  it had before, so it's a sidestep. A hit mid-dash ends it at once, the bounce kept (at most half
  the top speed), so steering comes straight back. 2 s to come back, drawn as a ring round the
  ship. (First built at 0.25 s and slowing by the engine afterwards: far too long a slide; and on a
  surface it never ended, since the dash ticked only in space's update.)
- **Its cost** (`game/dash.js`, `Hazards.config.fuel.dash`): 2 fuel, × the site's fuel burn (twice
  on the ice planet). Not docked, landing, jumping, wrecked, in the introduction or in a fight with
  ships.
- **Through harm:** for the burst and 0.15 s after (`dashSafe`), a collision bounces without harm,
  and a storm pocket doesn't burn.

### Step 2, as built: fuel is what bold moves cost

- **Flying is free** (`rules/hazards.js` `config.fuel`, `game/hazards.js`, `game/surface-run.js`):
  thrust no longer burns fuel, in space or on a surface. Fuel goes on dashes (2, twice on the ice
  planet), taking off (gravity × how full the hold is, as before) and map travel (one per 2,500
  units).
- **An empty tank no longer strands the ship in space:** it flies on, but can't dash or cruise
  (the HUD says so). On a surface it still can't take off: Jettison or Call a tow, as before.
- **Docking refuels on its own** (`game/docking.js` `refuelled`, `game/cargo.js` `fuelling.refuel`):
  hydrazine aboard, then in storage, then credits, with a notice of what it took. Short of credits,
  a warning, and the tank tops up on launch with what was earned meanwhile. The Refuel button is
  gone; the Ship tab shows the tank, Full or Tops up on launch.
- The ice planet's cold now doubles what dashes cost, rather than all thrust.

### Step 3a, as built: bursts to dodge

Two hazards now come in bursts with a warning first, so the dash has something to dodge. (The dust
storm as a front and the sunrise sweeping over the ground are step 3b.)
- **The rhythm** (`rules/hazards.js` `pulse`): each vent or storm pocket has its own period, seeded by
  the body and where it is; a warning, then the burst, at the end of each period. Pure and on
  flight time, like the flares, so a test can find one.
- **Vents erupt** (`Hazards.eruption`, `config.surface.erupt`): every 6 to 10 s, a 1.5 s warning,
  then for 1.2 s heat (40 a second) and a blast to the hull (25 a second, shields first) across 55
  units past the rim. Hovering over a vent between eruptions heats less than before (12 a second,
  down from 30): the danger is now the burst.
- **Lightning strikes round storm pockets** (`Hazards.strike`, `config.surface.strike`): every 4 to
  7 s a ring (radius 45) marks a spot 25 to 120 past the pocket's rim, then after 1.2 s the bolt
  hits a ship inside it for 30 (shields first). Each strike lands somewhere new.
- **Mid-dash neither does harm** (`dashSafe`, game/dash.js).
- **Shown** (`game/surface-run.js` `drawBursts`): a vent's reach as a faint dashed ring while calm,
  lit with a ring closing in on the vent as the eruption comes, ablaze while it erupts; a strike's
  ring with a ring closing in on its spot, then the bolt. A HUD line and a notice (once a landing)
  when one is coming where the ship is; the scan names them.

### Step 3b, as built: weather that moves over the ground

The day and the desert's dust storms no longer switch on everywhere at once: each moves across the
site its own way (seeded by the body), so where the ship is matters, and it can be seen coming.
- **The sunrise sweeps** (`rules/hazards.js` `daylight(site, t, at)`, `sun`, `config.surface.day.sweep`):
  the line of sunrise crosses the ground at 40 units a second, far slower than a ship, with the
  lit band (80 s of day, 3,200 units deep) behind it. Just ahead of the line it's still night, so
  the day side can be outrun, and parts of a site can be lit while others are dark. The HUD gives
  the sunrise countdown at the ship and the way it comes from, and by day how far the nearest night
  is and which way (`nightWay`: ahead of the line, or back past the sunset line).
- **Dust storms are fronts** (`dustFront`, `dust(site, t, at)`, `config.surface.dust`): once a 100 s
  period, a front 1,800 units deep crosses the whole site in 40 s (about 155 units a second, from
  2,200 before the landing spot to 2,200 past it), blowing the way it moves. A ship staying put is
  in it for about 12 s. The HUD counts it down with the way it comes from (inside: how long until
  it has passed), with a notice as it nears.
- **Drawn on the ground** (`game/surface-run.js` `drawMovingWeather`): the lit band in a warm wash
  with its sunrise edge bright (on worlds whose day is hot; this replaces the full-screen glare),
  and the front as a dark wall with a light leading edge. Inside a storm, the murk over the view
  stays as it was.
- Positions are from the landing spot (`sitePos`); `daylight` and `dust` without one are the spot
  itself, as before.

## Phase 6 design: stations per process, logistics as automation

Decided October 2026, after looking at how other games split services between places (Dredge's
specialist ports, Elite's engineers and remote workshop, Death Stranding's network, Stardew's
community centre) and how they automate transport (Factorio's and Mindustry's push, Anno's and
OpenTTD's routes, Dyson Sphere Program's supply and demand, X4's station managers):

- **Decide here, goods go where you send them.** Every dock refuels, repairs, buys and sells from the
  hold, fits gear and kit already owned, moves goods between the hold and *its own* stock, and shows
  every order, route and the lab. Placing or changing orders, queuing research and setting where a
  station's output goes happen only at that station.
- **One process per station** (`Industry.PROCESS`, `Recipes.BAYS`):

  | Station (type) | Process | Makes | Research queued there |
  |---|---|---|---|
  | Waystation (waystation) | bench | Mk I gear, consumables | logic, the lab, restoration |
  | Ore works (mining camp) | ore | steel pipe, carbon fibre | mining tools |
  | Volatiles works (minor) | volatiles | hydrazine | siphon, tanks, radiators |
  | Transport hub (new) | logistics | — | haulers, routes |
  | Salvage yard | recycle | components into refined goods | scanners |
  | Fabricator (major hub) | parts | electronics | shielding, shields, mods |
  | Shipyard (capital) | shipyard + bench | Mk II+ gear, mods, gate segments | hulls, cargo, utility |

- **Stock is local to each station.** Orders read and write their own station's stock, so goods have
  to be moved: first by hand in the hold, then by a station's **shuttle** (its output pushed to a
  destination set there), then by **routes** set up at the transport hub (stops that load and
  unload, with "keep at least" reserves, since Anno's routes strip what they load from). Haulers
  are drawn flying but are cosmetic: travel time is their only cost. Deliveries are events in the
  same settle as runs, so time offline still comes out exact.
- **Stations are restored** at the waystation with goods from its stock and credits (Stardew's
  bundles), in order: the waystation and ore works are online at the start; then the ore works'
  shuttle, the volatiles works, the transport hub, the salvage yard, the fabricator and the
  shipyard. Each restored station brings its shuttle.

Built in steps: 6a processes, 6b stock per station, 6c restoration, 6d shuttles and routes, 6e the
logistics screens, 6f research per station and market specialties.

### Step 6a, as built: processes instead of stages

- `Recipes.BAYS` are the six processes (ore, volatiles, recycle, parts, bench, shipyard), each with a
  `step` (refine, parts, assemble) that sets its column in the production pipeline. A recipe's
  `bay` names its process: Mk I gear and consumables at the bench, Mk II+ gear and mods at the
  shipyard, electronics at the fabricator, hydrazine at the volatiles works.
- `Industry.PROCESS[type]` is a list (the capital has the shipyard and a bench); `processes(type)`
  and `canMake` read it. Every recipe is made at some station (tested).
- Migration 19 cancels orders a station no longer makes, putting the inputs of the run under way
  back in storage.
- New glyphs for the processes (ORE, VOL, RCY, FAB, BEN, SHY).

### Step 6b, as built: a stock at each station

- `Industry` state is `{ stock: { [station key]: counts }, orders, seq }`. An order's runs take from
  and put into its own station's stock; `deposit`, `withdraw`, `used`, `reserved` and `free` take a
  station key, and an emptied stock is dropped. Room is per station: 100, plus the storage racks.
  Orders at different stations never compete for inputs.
- `lineage(state, recipe, known, key)` adds the source `away`: an order at another station makes it,
  so it has to be carried. Pipeline links between stations are `away` (drawn dotted, "carried to").
- The Production tab shows **Stock here**; an input made elsewhere is ⇢ (a dashed wire), its sheet
  saying to take it from that station's stock into the hold. Store all on the Trade tab stores into
  this station's stock. A slot sheet names the station whose stock has the gear waiting.
- Refuelling draws hydrazine from the stock of the station docked at (`fuelling.at`).
- Migration 20 moves the one storage to the waystation's stock (`HOME_STOCK`, placed under the
  waystation's key by `readIndustry`). Migrations 12 and 19 work on the old form directly.

### Step 6c, as built: restoring stations, and the transport hub

- **Projects** (`rules/restoration.js`, pure): the waystation and the mining camp are online from the
  start; six projects follow, each needing the one before: the ore works' shuttle (steel pipe, carbon
  fibre), the volatiles works (adds deuterium), the transport hub (adds hydrazine), the salvage yard
  (titanium from the moons), the fabricator (rare earths from the desert) and the shipyard
  (electronics, tungsten from the lava world). Each but the hub brings its station's shuttle.
- **Restoring** (`game/restoration.js`): at the waystation, a Restoration section on top of its
  Production tab lists the projects (Done, Ready, Short, Later) with what each still needs; Restore
  takes the goods from the waystation's stock and the credits. `cargo.restored` holds the ids.
  Every online station trusts the player (loyalty 1, `trustOnline`), so it takes orders at once.
- **Offline** stations still dock, refuel, repair, trade and keep a stock, but take no orders (the
  Production tab says to restore them at the waystation) and sell no hulls; on the map they're
  faded (`SystemMap.offline`). Hulls are sold only at the shipyard (the capital), once restored.
- **The transport hub** is a new station type (`'transport hub'`, an outpost named after the system,
  "... Transit"), placed from its own stream in the middle system (0.3–0.6 of the radius) so the rest
  of the system stays where it was. On in the showcase system (`stations.transport`).
- Migration 21: a game under way counts every project done up to the last station type it was
  using (an order there, or trust), so nothing it had stops (`restoredByUse`).

### Step 6d, as built: shuttles and routes, settled with the runs

- **Routes** (`rules/logistics.js`, pure): a loop of stops, each with what a hauler unloads there,
  what it loads (`'all'`, `'made'`: what the station's orders make, or kinds with a count a visit)
  and what the stop keeps (never loaded below it), and the travel time to the next stop. A hauler
  carries 12 at 300 units a second (a leg at least 20 s). At a stop it unloads what fits, loads, and
  flies on; having moved nothing, it still flies on if another stop has something for it, else it
  waits there until the stocks change. A full stock makes it wait with its load; nothing is lost.
- **A station's shuttle** is a two-stop route (`Industry.setShuttle`): load what its orders make,
  unload all of it at the station it's sent to.
- **In the settle** (`rules/industry.js`): hauler arrivals are events beside order runs (runs first
  on a tie), and `kick` starts runs and wakes waiting haulers until nothing changes, so settling in
  one step or many still comes out the same (tested, with a shuttle). A delivery goes in the log
  (`Industry.delivered`), shown as "Delivered ·" news and, while away, "Delivered while away".
- **Lineage** knows routes: an input made at another station and brought by a route is `route`, not
  `away`; pipeline links carried by a route are `routed`.
- Removing a route puts what its haulers carry into the stock where each is, or is flying to.
- Routes are saved with the industry (`Logistics.read` checks them; one shuttle per station).

### Step 6e, as built: the logistics screens, and haulers in space

- **Shuttle** (Production tab, at a station whose shuttle is restored): "Send what's made here to" a
  row of the stations online (or Nowhere), set only while docked there; under it where the shuttle
  is and what it carries. A station that will get a shuttle later says so.
- **Routes** (Production tab): at the transport hub, once restored, the routes with their stops and
  haulers, Remove, and New route (two at first: `ROUTES` in `game/industry.js`, more by the hub's
  research in 6f). The New route sheet adds stops in order, each with Load (nothing, what it makes,
  everything), Unload (nothing, everything) and Keep at least (none, 5, 10, 25 of every kind:
  `keep['*']`). Legs are timed by the distance between the stations. Elsewhere the routes are listed
  read-only, with "Routes are set up at the transport hub".
- **Haulers in space** (`game/draw-world.js` `drawHaulers`, from `industry.haulerSpots`): small
  arrowheads flying between their stops on the real clock (amber when loaded), parked beside the
  station they wait at. Only for show. **On the map** routes are dashed loops through their stops.

### Step 6f, as built: research per station, and market specialties

- **Research is queued at the station of its kind** (`Research.CATEGORIES[].station`,
  `stationOf`): drone programs, the production upgrades and the lab at the waystation; the laser
  and drill at the ore works; the siphon, radiator and tank at the volatiles works; the scanner at
  the salvage yard; shields, radiation shielding, the computer, mods and other recipes at the
  fabricator; the drive, cargo pod and hull refits at the shipyard; logistics at the transport hub.
  The lab queue stays one, global. Elsewhere a package's sheet shows it, with "Queued at the ...".
  (`game/lab.js` `status` adds `away`; with ?dev anywhere.)
- **The transport hub's research** (Logistics): Route planning I and II (+1 route each) and a
  Second hauler (+1 hauler on each new route), paid with steel pipe, hydrazine and drive components.
- **Market specialties** (`rules/economy.js` PROFILES): the volatiles works sells deuterium and
  hydrazine cheap, the fabricator electronics (and stocks every category), the transport hub a
  little of everything; the ore works, salvage yard, shipyard and waystation as before.

## Hazards at a glance, as built (October 2026)

What a meter says, and how urgent it is, had been text and gauges: heat at 60% came as a gauge, a log
notice and a HUD line, and never said what you act on, which is how fast it's changing. A look at
how other games show this (No Man's Sky's hazard bar with drain arrows and no number, Subnautica's
oxygen and voice warnings, Dredge's one eye icon, Elite's heat % and fogged canopy, Dead Space's
spine, Lethal Company's near-empty HUD, S.T.A.L.K.E.R.'s grain) found three layers, and no game in
the genre with every meter as a number all the time:
- **a glance:** a small icon, only while it matters, giving the state and the direction;
- **urgency near the limit:** the screen, the sound and the vibration change;
- **events once:** text when something happens, not as a level passes a step.
The kinds of meter want different things: the hazards (heat, radiation) are timers, so the trend
and the seconds left; fuel is a budget, so what it buys; hull and shield are buffers.

- **Status icons** (`game/hud.js` `drawStatus`, `rules/status.js`): bottom left, in place of the
  gauges, each a line icon (`ui/glyphs.js`: HEAT, RAD, FUEL, HUL, SHD, HLD, drawn on the canvas from
  `Glyphs.standalone`) with a small gauge:
  - heat and radiation: ▲, ▲▲ (past 4% of the max a second) or ▼, from the meter's own rate smoothed
    over half a second (`trackMeters`, in space and on a surface alike); once the limit is 20 s off
    or less, the seconds left take the arrows' place;
  - fuel: five pips for the dashes left once five or fewer are (`dashFuel`: twice on the ice
    planet), else the gauge and ×n; on a surface the gauge with the take-off cost marked, red when
    the tank is short of it;
  - calm, then amber past a meter's first warning step, then red and pulsing at the last.
- **The log carries events:** the steps between (heat 60%, radiation 50 and 75%, fuel 25%) only
  vibrate; the last (heat 85%, radiation 90%, fuel 10%) still gets a notice. The shields breaking is
  a new event (a notice and a vibration).
- **On the screen** (`game/screen-fx.js`, `rules/screen-fx.js`), each its own look, so they're told
  apart without colour, growing from the first warning step to the limit:
  - heat: a warm glow in from the edges, breathing, turning red;
  - radiation: grain over everything (noise tiles made once), with lines of static near the limit;
  - the hull below 50, 25 and 10%: cracks in the corners, a few more at each step, seeded and kept
    until a repair;
  - the shields breaking: a crackle along the edges for a moment, then a faint flicker every few
    seconds while they're down;
  - low fuel on the ship: below 25% the engine flame sputters, choking more often as it empties.
  With reduced motion nothing breathes, flickers or crawls.
- **The camera while mining** leads the ship as in plain flight (`game/update.js`: the fight's
  framing only in a fight with ships).

## 1. Extraction: real-time combat pointed at rocks

The real-time mode (`rpg/src/combat/combat-realtime.js` on `rpg/src/combat/combat-core.js`) already does
most of this. It changes from "ship against ships" to "ship and drones against rocks":

- **Targets** are asteroids and gas pockets, made with `CombatCore.combatant`:
  - their **integrity** is their hull: it scales with size (`Entities.asteroidSize`: small, medium,
    large) and with type;
  - they have no shields and no evasion, and they never shoot back;
  - their AI is replaced by a passive pose (they tumble where they are, as now).
- **Lock and fire** stay as they are:
  - tap or long-press a rock (the existing `hold` action on asteroids) to lock it, within the
    scanner's `lockRange`, after the computer's `lockTime`;
  - tools fire on their own while the rock is in range and in arc;
  - the hit chance keeps its range and motion penalties, so a drifting ship misses more.
- **Tools replace weapons.** Weapon slots become **tool slots** (same slot count, same Mk I–V lines,
  same `range` and `arc`). Each tool has a **material factor**, so the choice of tool matters:

  | Tool (the line it was) | Range / arc | Rock | Gas |
  |---|---|---|---|
  | Mining laser (pulse laser) | long, forward 60° | 1.0 | 0.2 |
  | Fracture drill (autocannon) | short, forward 40°, high damage | 1.4 | 0 |
  | Gas siphon (new line) | short, 360° | 0 | 1.0 |

  The damage step multiplies by the factor for the target's material; `look` and `arcs` (the
  field-of-fire wedge) stay.
- **Breaking a rock** works as destroying a ship does: `shipDestroyed`-style loot is left floating
  (`Mining.yieldOf` / `Mining.gasOf` decide what), and the rock stays gone (the existing `removed`
  keys). A large rock also breaks into **shards** (phase 4): a handful of small, low-integrity
  rocks drifting apart, each with a smaller chance of a drop, that the session chains through.
- **A session** starts with the first lock and ends when nothing locked remains in range. More rocks
  join as they are locked (`join`). There is no escape timer and no leash. Locking a rock takes a
  quarter of the computer's lock time, and a session started by hand chains on its own: when the
  target breaks or drifts out of the tools' reach, the next rock in reach (ahead of the tools first,
  then the nearest) joins and is locked. Flying past rocks never starts a session by itself in space.
- **Hazards during mining:** you sit near a rock while hazards build up. Mining in a gas giant's
  belt or on a moon means radiation climbs the whole time, so tool choice and Mk are about time spent
  exposed.
- **The rounds mode goes:** mining needs positioning. The Combat setting and `combat/combat.js` are
  removed; `CombatCore` keeps the shared parts.
- **What happens on screen** stays: beams, sparks, damage numbers that add up (`addDamage`), the
  wedge, brackets closing in as the lock comes on. The integrity bar uses the combat panel's bar,
  slimmed down to the target's name, integrity and lock.
- The old mining countdown (`game/mining.js` startMining / finishMining) is replaced. `burst`,
  `chips` and debris particles stay for effects.

## 2. Collisions

New pure module **`src/flight/collide.js`**, Node-testable:
- `Collide.resolve(body, radius, obstacle) -> { hit, normalSpeed }`: circle against circle.
  - The ship is pushed out along the contact normal.
  - Its velocity along the normal is reflected and scaled by `RESTITUTION` (about 0.3), and a little
    is lost along the surface as friction.
- `Collide.damage(normalSpeed) -> points`: zero below `SAFE` (a gentle bump, so docking and
  approaches never hurt; above `GATE.maxSpeed` and the approach speeds). Above that it rises
  steeply, linear or squared, tuned by test.

Applied in **space** (`game/update.js`, after the flight step):
- **What's solid:** asteroids, stations and gates, found with `Scene.near(x, y, range)`. Planets and
  moons are not: they're for landing.
- **Damage:** `CombatCore.applyDamage` on the ship, so shields go first and then hull, with
  `Feedback.emit('impact')`, a spark `burst` and the damage number.

Applied on **surfaces** (`game/landing.js` `fly()`):
- `fly()` already stops the ship on whichever axis `ArtSurface.blocked` refuses. The speed it loses
  there becomes `normalSpeed`, and the same damage rule applies to cliffs, tall props and storm
  pockets. A small bounce instead of a dead stop makes it read as a hit.

**Shields outside fights:** the ship needs a lasting shield meter, `cargo.shield` beside
`cargo.hull`. It recharges after `shieldDelay` (3 s) without a hit, as in real-time combat, so
collisions and hazards are absorbed the same way.

Drones skip collisions for now: their formation flying doesn't avoid rocks. They can get them once
they steer round obstacles.

## 3. Ship meters (the source of tension)

| Meter | Drains | Recovers | Existing hook |
|---|---|---|---|
| Shield | collisions, flying debris, storm pockets | on its own 3 s after the last hit; shield cells | the real-time shield, made to last |
| Hull | collisions past the shield, hazards | repair at a dock, repair nanites | `cargo.hull`, `repairs` |
| Heat | near the star, the day side of a surface, lava, hard thrust | sheds on its own out of heat; coolant flush | new |
| Radiation | gas-giant belts, flares, **moons** | only at a dock or with a radiation purge charge (it accumulates) | new |
| Fuel | thrust, taking off (gravity × how full the hold is) | refuelled with **hydrazine** at a dock | hydrazine already exists as a good |

When hull, heat or radiation reaches its limit, the ship is disabled. When fuel runs out, the ship
drifts, and you can call a tow. In both cases the existing `playerDestroyed()` / `towHome()`
(`game/combat.js:272,291`) run. They already spill the hold into saved `cargo.drops`, so caches in
space work today. Caches on surfaces are new (§6).

## 4. Hazards and resources by place

Each body type has one main hazard and something worth landing for. **Moons all carry radiation**,
strongest round the gas giants.

| Place | Main hazard | Resource (new raw goods marked *) |
|---|---|---|
| Asteroid field | collisions; fragments from rocks you break | iron, silicates (existing) |
| Nebula | ion storm: no minimap or scanner, the ship drifts | deuterium (existing gas pockets) |
| Inner space / flares | heat; flares you shelter from in a shadow | — |
| Lava planet | heat, worst on the day side | tungsten* |
| Desert planet | dust storms (short visibility, wind pushing you into walls) | rare earths* |
| Terran planet | mild (the first landing to learn on) | water* |
| Ice planet | cold: fuel burns faster | volatile ice* |
| Gas / blue giant | storm pockets (the existing `tall` props) to collide with; radiation belts around them | helium-3* (siphoned from the cloud deck) |
| Moons (grey, rust, dark, ice, sulfur) | radiation | one each: regolith titanium*, iron oxide*, carbon*, water ice*, sulfur* (start with 2–3 of them) |

**Yield by place** (phase 4): each surface has a richness, `rich`, that sets how many nodes its
field holds (18 × `rich`) and what it's worth going there: Terran ×1, ice ×1.25, desert, gas giants
and moons ×1.5, a giant's moon ×2, lava ×2. Inside a field, nodes gather near the hazard props (the
lava's vents, the gas giants' storm pockets) and those are rich (+1 unit). On a world whose day is
hot, every node broken on the day side gives +1 unit.

Every new good needs a recipe that uses it, so it is never a dead end. The rule from
`notes/industry.md` ("every good has a source and a sink") stays, and the test that checks it covers
the new goods.

## 5. Stations: one per process, the waystation as home

Map onto the existing station types (`station.market.type`). `Industry.STAGE` already ties each type
to one stage, so this mostly renames them and widens what each does.

| Station (existing type) | Process | Market sells | Makes | Researches |
|---|---|---|---|---|
| **Waystation HD-1863** (home) | — | hydrazine, repairs | — | drone programs (logic packages) |
| Mining camp | Ore works | iron, silicates | metals and minerals refined | ore yield, laser and drill lines |
| Minor station | Volatiles works | deuterium, water | gas and ice refined, hydrazine | fuel, siphon line, radiators |
| Salvage yard | Recycling | derelict components | components recycled | caches, scanners |
| Major hub | Fabricator | parts | electronics, shielding, radiators | radiation gear, shield line |
| Capital | Shipyard / assembler | — | tools, gear, consumables, drones, **gate segments** | hulls, cargo, the gate |

The **waystation** is the single home beat:
- **Mission board** for every station. Each job names the station it's for, pays in that station's
  material and raises loyalty there. The jobs system (`story/jobs.js`, `game/jobs.js`) and loyalty
  (`cargo.loyalty`) already exist.
- **Restoration projects:** repair or unlock a process station by delivering materials to storage
  and paying. At the start, only the waystation and one process station (the ore works) are online.
- **The gate project:** a few stages, each needing goods from a harder zone, with the last one
  needing material from the gas giants' moons.
- **Drone bay:** program the drones (the Squad tab).

Storage stays shared (`Industry` storage), so production keeps working however many stations there
are. **Research becomes per station.** Each package gets a `station` (process) field and can be
queued only while docked there. **The lab queue stays global**, so lab time is still one budget to
spend.

## 6. The surface run (`game/landing.js`)

- **Scan before landing:** a planet's context menu shows the site's hazard and its deposit types,
  from `Hazards.surface`.
- **Deposits** are extraction targets like rocks: seeded points in open tiles (test them with
  `ArtSurface.blocked`), each with an integrity bar. They're locked and broken by the same session
  as in space, with the session's ship pose taken from `landing.craft`.
  - **The tool in the hard slot:** the drill is short-ranged, so you hover close among obstacles,
    and collisions matter there.
  - **Active mining** (phase 4): many small nodes (18–36 by the site's richness, about a second
    each to break), a fresh field seeded on every landing (nothing is saved per body). While landed
    the tools target on their own: the next node in reach, ahead of them first, then the nearest.
    A tap or E still picks one by hand. What a node leaves is pulled in to the ship as it passes
    (a magnet, as for drops in space). A run ends when the hazards push the ship off (the day side,
    vents, radiation, fuel) or the hold is full.
- **The surface clock:** the day side moves across the site. Inside it, heat climbs fast. The
  countdown to it is on the HUD.
- **Biome hazards:**
  - lava: hot vents (the glowing `hole` props) burn;
  - desert: dust storms (darker view, wind added to `fly()`);
  - gas: storm pockets as obstacles that damage;
  - moons: steady radiation;
  - ice: fuel burns faster.
- **Taking off** costs `takeoffFuel`. Without enough fuel, Take off is refused with its reason, and
  "Jettison" drops items as a surface cache.
- **Surface caches:** `cargo.surfaceDrops[bodyKey]`, drawn on that surface, collected when you fly
  over them. A ship lost on a surface leaves its hold there.

## 7. Drones (`rules/logic.js`, `game/squad.js`)

The logic barely changes, because mining is now "attack":
- **Subjects:** enemy is replaced by **rock** and **gas** (and **item** for floating drops). Ally,
  self and leader stay. Picks (nearest, weakest = least integrity left, strongest) work unchanged.
- **Actions:**
  - **attack** keeps its intent and is labelled **Mine** (or Siphon);
  - **collect** (fly to items) and **return** (to the ship, unloading into the hold) are new;
  - guard and follow stay;
  - `use(skill)` stays for consumables.
- **Conditions:** heat %, radiation %, hold %; `hazard.flare` and `hazard.storm` in place of
  `fight.*`; distance stays.
- **`logicContext`** in `game/squad.js` gets its candidates from the session's targets plus nearby
  rocks (`nearbyEntities`). `setOrders` is unchanged.
- **Drones' own meters:** a drone left in a belt overheats and is disabled until the next dock.
- **Packages:** Combat and Tactics become Gathering and Hazards; Core and Maintenance stay.
  `Logic.read` already keeps old lines that no longer check, switched off, so old saves still load.
- **Phase one is drones in space;** drones on surfaces come later. With active mining (phase 4)
  their `attack` works the same small nodes and shards, so a few drones keep pace with the ship.

## 8. New modules and changes

- **`src/rules/hazards.js`** (pure). What a place does to the ship:
  - `exposure(system, x, y, t)`: rates per second for heat and radiation;
  - nebula: the ion storm flag;
  - `flares(seed, t)`: the seeded schedule on real time;
  - `shadowed(system, x, y)`: whether something lies on the line from the star to the ship;
  - `surface(bodyType, seed)`: the biome's hazard, rates, surface clock, gravity and deposit types;
  - `takeoffFuel(gravity, holdFill)`.
- **`src/flight/collide.js`** (pure): §2.
- **`src/game/hazards.js`:** each frame, applies exposure and collisions to the meters (scaled down
  by fitted gear), raises warnings (`notify`, `Feedback.emit`) and disables the ship when a meter
  runs out. It also carries the ship-loss and tow code.
- **`rpg/src/game/combat.js` becomes `rpg/src/game/extraction.js`:** sessions against rocks, events into
  effects, loot. Engaging, ambushes, aggro, foe markers and fleeing are removed.
- **Rules:**
  - `rules/loadout.js`: weapon lines become tool lines (factor per material), plus the siphon line.
  - `rules/abilities.js`: repair nanites and shield cell stay; EMP becomes a **seismic charge**
    (burst damage to a rock); jammer becomes **coolant flush**; **radiation purge** and **fuel
    canister** are added. Used from HUD buttons.
  - `rules/mods.js`: weapon mods carry over as tool mods.
- **HUD:** five compact meters in `game/hud.js` and the surface HUD, plus the flare and sunrise
  countdowns.
- **Removed:**
  - `rpg/src/combat/combat.js` (rounds) and the Combat setting;
  - pirates and ambushes (`world/security.js`, packs in `world/solar-system.js`);
  - schematics from pirates, enemy AI in `combat-realtime.js`, and `rules/reputation.js` pirate
    passage.
  - `notes/archived-systems.md` gets an entry for combat.

## 9. Saves

A step at the end of `CARGO_MIGRATIONS` (`game/cargo.js`):
- fitted weapons become the tools of the same line and Mk (an id map);
- EMP charges and jammer pods become seismic charges and coolant flushes;
- `cargo.shield` and the new meters start full or empty;
- the starting set of stations online: the waystation and the ore works;
- the gate starts offline, and a save that had the gates online gets the gate project as done.
- active mining (phase 4): `cargo.mined` (deposits worked out per body) is dropped, since every
  landing seeds a fresh field.

---

## Phases (each one playable on its own)

1. **Mining as real-time combat, and collisions.** *(done: see Phase 1, as built; pirates and the
   rounds mode are switched off rather than removed)*
   - Rocks and gas pockets as passive combatants with integrity; tools with material factors.
   - Remove pirates and the rounds mode.
   - Collisions in space and on surfaces; the lasting shield meter.
   - This alone is playable, with today's production and research.
2. **Hazards in space.** *(done: see Phase 2, as built)* `rules/hazards.js` with star heat, flares and shadows, radiation belts and
   moons; heat, radiation and fuel meters (fuel from hydrazine); disabled ship → tow home with its
   cargo cached.
3. **Surface run.** *(done: see Phase 3, as built)* Deposits as targets, the surface clock, biome
   hazards (lava, moons, desert first), takeoff fuel, surface caches, the scan before landing. 3–4
   new raw goods with recipes.
4. **Active mining.** *(done: see Phase 4, as built)* Many small surface nodes, a fresh field each landing, richer by hazard (the
   site, near vents and pockets, the day side); tools that target on their own; magnet pickup on
   surfaces; quicker locks on rocks; asteroids that break into shards, chained through.
5. **Gear and consumables for hazards.** *(done: see Phase 5, as built; EMP and jammer stay with
   the pirates)* Siphon line, radiator, shielding, tank and cargo pod; field consumables on the HUD.
   With active mining, the cargo pod and the tank directly lengthen a run.
6. **Stations per process and the waystation as home.** *(done: see Phase 6 design and steps 6a–6f)* Station
   roles, local stock and logistics, restoration projects, research per station. (The mission board
   at the waystation, with job steps that land and sample in place of fight, moves to later.)
7. **Drones.** New subjects, actions and packages; `logicContext` from the world; drone meters.
8. **The gate.** The staged gate project at the waystation that turns on `gatesOnline()`. A second
   system for the gate to lead to (`Galaxy.generate` already has the multi-system shape: `systems`,
   `links`).
