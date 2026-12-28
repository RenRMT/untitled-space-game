# Parallax

A slow game of charting a dark galaxy with a small fleet, for a phone held upright. `npm start` at the root of
the repo, then open `/parallax/`. No build step, no dependencies; it installs as an app and plays offline.

There is nobody to fight. What is against the fleet is space itself: distance, the dark, black holes, flares,
beams and dust.

## How it plays

- **Look from two sides.** The chart shows signals. Tap one and send ships: holding still near it, they survey
  it and its plate fills in, one thing at a time. One line of sight hardly gets anywhere. Two do, and the closer
  the angle between them is to a right angle, the faster. The strangest places need three.
- **Light.** Inside a gold ring ships refill and mend. Outside it they live on their supplies. Their captains turn back in
  time, wait for each other, and go out again by themselves. Beacons push the light outward; charted stations,
  stellar nurseries and open clusters shine too. A flare throws a beacon's light further for a while.
- **Dangers.** Black holes pull, pulsars and microquasars sweep beams round, magnetars and novae burst on a beat,
  winds, radiation, debris and dust do the rest. An unknown one is found the hard way. Once it is on the chart it
  has a red ring, a countdown if it has a beat, and courses go round it.
- **Help.** A ship that runs out of hull or supplies drifts until another comes alongside, or a tug fetches it (and
  what it had aboard is lost). Nothing is lost for good.
- **Allies.** The first station charted of each culture lends a ship, and each does something for those near it: a
  Tender feeds and mends, a Bulwark shields, a Lamplighter carries a light. Stations and beacons survey what is in
  sight of them, and a charted station can ping: whatever dark thing is near answers.
- **Worlds.** With the Androids aboard, a charted rogue planet can be woken and flown: slow, untouchable, and a
  harbour of light wherever it goes.
- **Data** is what everything found pays, once the ship is back in the light. It buys refits, ships and beacons.
- Fifteen goals lead from the first signal to Core A*. After it the galaxy stays open until it is all charted.

Drag to move the chart, pinch to zoom, tap to choose. Drag from the chosen ship to try out places to hold: the
line shows the time, the supplies and the angle before the finger lifts. The 1× button makes it 3×. With a mouse:
the wheel zooms; keys 1 to 8 choose ships, space changes the pace, Esc lets go. Up to an hour goes on while the page
is closed, and nothing gets hurt in it.

`?seed=` picks the galaxy a new game begins in, `?fresh` forgets the saved one, `?data=500` starts with that much.

## The code

| File | What it holds |
| --- | --- |
| `src/config.js` | every number and table: ships, light, surveying, dangers, prices, goals |
| `src/world.js` | a galaxy from a seed (the repo's own generator, with more in deep space), and what there is to find at each place |
| `src/rules.js` | the game: flying, light and supplies, surveying, dangers, captains, rescue, goals, the save |
| `src/plates.js` | the pictures: plates, portraits, ships, thumbnails, a planet's surface from low orbit |
| `src/map.js` | the chart |
| `src/sheets.js` | plates, atlas, yard, log, settings, title |
| `src/feel.js` | sounds, vibration |
| `src/main.js`, `src/parallax.css` | the page: touches, the card, the fleet, what the captains say, the loop |
| `sw.js`, `manifest.webmanifest`, `icons/` | the installed app |

`config`, `world` and `rules` know nothing of the page and run in Node. What is drawn is the repo's own art in its
Line style (`src/art/`), with the menus from its UI kit (`src/ui/kit.js`, `kit-line.css`). The game imports only
`src/core`, `src/art`, `src/world`, `src/rules` and the kit (ESLint checks).

- **A ship:** a row in `ROLES`; its culture's first charted station brings it.
- **A danger:** a row in `DANGERS` by the kind of place; a new `type` needs its case in `danger()` (`rules.js`), its
  mark on the chart (`map.js`) and a line in `sheets.js`.
- **A wonder or a fact:** `WONDERS` and `FACTS` in `world.js`. The save holds how many things were found at each place, so
  add to the end of a kind's facts.
- **Balance:** `ONLY=none PLAY=5,45 node tests/parallax.js` has a scripted player play galaxy 5 for 45 minutes and says
  when each goal fell.
- After adding or removing a file: `npm run parallax:sw`. Tests: `npm run test:parallax`.
