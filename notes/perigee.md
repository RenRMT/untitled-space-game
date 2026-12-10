# Perigee: the plan

Dec 10, 2026

A one-thumb arcade game beside the others (`perigee/`, code in `src/perigee/`), played on a phone
held upright. The ship hangs in orbit round a body; one tap lets go, and it flies off along its orbit's
tangent. It is caught by the next body it passes close enough to, and the run climbs from one body to the
next, up the screen, for as long as the player keeps catching. A run lasts a minute or three, and
starting another takes one tap.

The name is the low point of an orbit: you score most by being caught as **low** as you dare over
the next body, without hitting it.

## How it differs from the other games

| Game | Played with | Session | What it is about |
| --- | --- | --- | --- |
| The main game | drag, menus | long | an RPG: a ship, a squad, loot, a story |
| Exo Drift (race) | a stick, steering | a race, 2–3 min | driving a line on a planet's surface |
| Cold Start (idle) | menus | minutes a day | building stations that run while away |
| The 4X game | orders on a map | long | moving units and building round bodies |
| Redshift (sim) | menus, the map | 20–40 min | an economy one step ahead of a black hole |
| **Perigee** | **one tap, anywhere** | **1–3 min, endless** | **timing: when to let go of an orbit** |

It is the only game of the six with no steering and no menu in play: timing is all of it.

## What it takes from the others

- **Art**: the planets, stars and asteroids of `src/art/render.js` and the moons of
  `src/art/bodies.js`, drawn in the Pixel style (no other game is drawn in it); the player's ship is
  the main game's own shape (`ArtBlueprints.playerShip`) in a culture's colours (`ArtCulture`).
- **Rarities**: the loot tiers' names and colours (`src/rules/loot.js`) for the cache pods found between bodies.
- **Orbits**: the 4X game's rule that idle things park in orbit round a body; here it is the whole game.
- **Feel**: `Feedback` (vibration) and `Sound` (voices made on the spot, no files), as every game.
- **The UI kit** (`src/ui/kit.js`, Line style) for the title, the hangar and the results.
- **The app shell**: an installable page that plays offline (`perigee/sw.js`, written by
  `npm run perigee:sw`), as the race, the idle game and Redshift are.

## The loop

1. **Orbit.** Caught by a body, the ship circles it at the height it was caught at, at the run's
   speed. Each orbit lasts **hold** seconds (the ring round the body empties as it runs down); then
   the orbit decays and the ship spirals in and is lost.
2. **Let go.** A tap anywhere: the ship leaves along the tangent. A short dotted line ahead of it,
   while it orbits, shows where it would go (the Nav computer makes it longer).
3. **Fly.** Bodies pull a little on a ship flying past (the line shows that too). A flight that has
   caught nothing for a few seconds, or has left the screen's sides or bottom, is lost.
4. **Caught.** Inside a body's capture ring the ship is caught at its closest pass. Caught in the
   lowest third of the ring is a **Perigee**: double score and a combo that grows while they keep
   coming. A pass that touches the body itself is a crash.
5. **Climb.** Every new body is a step up; the camera follows. Scrap floats along the way (a
   magnet pulls it in), and now and then a cache pod in a rarity's colour, worth more.

A **tether** (from the hangar) saves one loss: the ship is pulled back into orbit round the body it
last left (or bounced up off the one it hit) and the run goes on.

## Zones

The climb passes through zones, each a dozen bodies, and then they come round again, harder (faster,
shorter holds, smaller rings):

| Zone | Bodies | What's new |
| --- | --- | --- |
| Inner worlds | terran and desert planets | wide rings, slow: learning to let go |
| The belt | asteroids, small and close | rocks drift across the lanes; touch one and it's a crash |
| Giants | gas giants, far apart | big rings, long flights, strong pull |
| Ice reach | ice planets and moons | bodies swing side to side |
| The dark | rogue planets | small rings, little light, swinging and drifting rocks together |

## Modes

- **Climb**: a new seed every run.
- **Daily**: the day's seed, the same for everyone that day; its best is kept for the day.

## The hangar

Scrap from every run is banked, lost or not, and spent on upgrades of five levels each:

| Upgrade | Does |
| --- | --- |
| Grav lens | capture rings larger |
| Station-keeping | orbits hold longer |
| Nav computer | the dotted line reaches further |
| Scrap magnet | pulls scrap in from further |
| Tether | one more loss saved a run (up to 3) |

Paint jobs (the five cultures' colours: Wedge, Block, Shard, Android, Alien) unlock at heights reached.

## Mobile

- Portrait, one tap anywhere to play; the buttons sit low, in the thumb's reach, clear of the safe areas.
- From the results, **Again** restarts in one tap; there is no loading.
- The run pauses itself when the page is hidden (a call, the app switcher) and waits for a tap.
- Vibration and sound for a catch, a Perigee, scrap, a crash; each can be turned off.
- The canvas draws at most 1.5 device pixels per CSS pixel on touch screens (`core/display.js`).
- It installs as an app and plays offline.
- The rules (`world.js`, `run.js`, `career.js`) run in Node and are tested there (`tests/perigee.js`).

## Later

- Gates every few zones: a choice of two routes (more scrap, or safer).
- A ghost of the day's best run on the Daily.
- More bodies: binaries, a star to slingshot round, comets that cross the screen.
- Missions ("three Perigees in a row") paying scrap, for reasons to return beyond the best.
