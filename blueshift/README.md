# Blueshift

A vertical shoot 'em up for a phone held upright, played with one thumb. `npm start` at the root of the
repo, then open `/blueshift/`. No build step, no dependencies; it installs as an app and plays offline.

## How it plays

- **Drag anywhere** to fly. The ship moves by as much as the thumb does, so the thumb never covers it.
  The guns fire by themselves. Lift the thumb and time slows almost to a stop.
- Only the **white dot** on the ship can be hit. A hit costs one hull, clears the bullets nearby and
  leaves the ship safe for a moment.
- **Near misses** and kills charge the **Nova** (the corner button): it clears every bullet and hurts
  everything in view.
- Enemies in a green ring drop a **crate**: more power, another gun (Cannon spreads, Laser goes
  through, Plasma bursts), homing missiles, a hull, or Nova charge.
- Kills without being hit build a **chain**, up to ×8 on every score. A hit halves it.
- **Five sectors**, each with one of the galaxy's cultures and a boss with phases; then they come round
  again, harder. A sector gives up to three medals: cleared, clean sweep (90% destroyed), untouched.
- **Scrap** is kept after every run and buys lasting upgrades in the hangar. A run can start from any
  sector reached, and paint jobs unlock with sectors cleared.

With a mouse the ship follows the pointer. On a keyboard: arrows or WASD, space for the Nova, Esc or P to
pause. Settings: sound, music, vibration, shake and flashes, the slowed time, drag speed, and which corner
the Nova button is in. `?sector=3` sets out from a sector, `?seed=` fixes the run, `?fresh` forgets the career.

## The code

| File | What it holds |
| --- | --- |
| `src/config.js` | every number and table: the ship, guns, enemies, sectors, bosses, crates, scoring, the hangar |
| `src/waves.js` | the formations and the paths they fly |
| `src/run.js` | a run, a fixed step at a time: movement, fire, hits, bosses, pickups |
| `src/career.js` | what lasts between runs, and its save (`blueshift.career`) |
| `src/draw.js` | the view |
| `src/feel.js` | sounds, music, vibration |
| `src/menu.js`, `src/blueshift.css` | the screens |
| `src/main.js` | the page: input, the HUD, what each event shows, the loop |
| `sw.js`, `manifest.webmanifest`, `icons/` | the installed app |

The rules (`config`, `waves`, `run`, `career`) know nothing of the page and run in Node. What is drawn is the
repo's own art in its Low-poly style: the cultures' ships, stations, turrets and wrecks, planets, nebulae,
asteroids and equipment (`src/art/`), with the menus from its UI kit (`src/ui/kit.js`, `kit-lowpoly.css`). The
game imports only `src/core`, `src/art`, `src/rules` and the kit (ESLint checks).

- **A formation:** a function in `FORMATIONS` (`waves.js`), then its name in a sector's `waves`.
- **A sector:** an entry in `SECTORS` (`config.js`): a culture, a sky, its waves, a boss and its attacks.
- **Balance:** `PLAY=5 ONLY=none node tests/blueshift.js` plays runs with a scripted player that reacts about as
  fast as a person (`REACT=20` is slower) and prints how far each got, with no upgrades, some and all.
- After adding or removing a file: `npm run blueshift:sw`. Tests: `npm run test:blueshift`.
