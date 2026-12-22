// What comes when (blueshift/README.md): a sector's list of waves (config.js) made into enemies to
// spawn, from the run's own random stream, so a seed always plays the same. A wave is a formation:
// each enemy a kind, a delay, and a path it flies.
//
//   Waves.make(id, { rnd, h, extra }) -> [{ kind, delay, path }]   extra: more of them (tougher sectors)
//   Waves.IDS                        the formations there are
//   Waves.at(path, t) -> { x, y, angle, done }   where that path is t seconds in (angle: the nose's
//                                    heading, PI / 2 down); not for the darts, which chase (run.js)
// Paths:  dive   straight down, weaving
//         swoop  a curve in from one side and out of the other
//         hover  in from the top, a stay while swaying, and out again upward
//         drift  straight down, slowly, turning (rocks, turrets)
//         dart   in from the top, a pause to take aim, then a charge
// ES module (`Waves`); also runs in Node (the tests).

import { lerp, smoothstep } from '../../src/core/math.js';
import { Config } from './config.js';

const Waves = (() => {
  const W = Config.FIELD.w, DOWN = Math.PI / 2;
  const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));

  const FORMATIONS = {
    // Drones in a V, straight down.
    vee({ rnd, extra }) {
      const n = 5 + extra, x = lerp(110, W - 110, rnd()), amp = 15 + rnd() * 25;
      return range(n, (i) => { const k = i - (n - 1) / 2; return { kind: 'drone', delay: Math.abs(k) * 0.24, path: { type: 'dive', x: x + k * 30, amp, w: 1.6, v: 128 } }; });
    },
    // Drones nose to tail along one curve.
    snake({ rnd, h, extra }) {
      const side = rnd() < 0.5 ? -1 : 1, y = lerp(0.12, 0.3, rnd()) * h;
      return range(6 + extra, (i) => ({ kind: 'drone', delay: i * 0.26, path: swoop(side, y, h) }));
    },
    // Two shorter snakes, from both sides at once.
    pincer({ h, extra }) {
      const n = 3 + Math.ceil(extra / 2);
      return [-1, 1].flatMap((side) => range(n, (i) => ({ kind: i === 0 ? 'fighter' : 'drone', delay: i * 0.34, path: swoop(side, 0.16 * h, h, 4.6) })));
    },
    // Fighters abreast, holding their place to shoot.
    line({ rnd, h, extra }) {
      const n = 3 + Math.min(2, extra), y = lerp(0.12, 0.22, rnd()) * h;
      return range(n, (i) => ({ kind: 'fighter', delay: i * 0.3, path: { type: 'hover', x: (W * (i + 1)) / (n + 1), y: y + (i % 2) * 42, amp: 22, w: 1.1, stay: 6.5 } }));
    },
    // Darts: they stop, aim, and charge.
    darts({ rnd, h, extra }) {
      const n = 4 + extra;
      return range(n, (i) => ({ kind: 'dart', delay: i * 0.55, path: { type: 'dart', x: lerp(40, W - 40, rnd()), y: lerp(0.1, 0.24, rnd()) * h } }));
    },
    gunship({ rnd, h, extra }) {
      const x = lerp(110, W - 110, rnd());
      return [
        { kind: 'gunship', delay: 0, path: { type: 'hover', x, y: 0.17 * h, amp: 60, w: 0.7, stay: 10 } },
        ...range(2 + extra, (i) => ({ kind: 'drone', delay: 1 + i * 0.3, path: { type: 'dive', x: i % 2 ? 60 : W - 60, amp: 24, w: 2, v: 135 } })),
      ];
    },
    hauler({ rnd, h, extra }) {
      const x = lerp(120, W - 120, rnd());
      return [
        { kind: 'hauler', delay: 0, path: { type: 'hover', x, y: 0.15 * h, amp: 26, w: 0.5, stay: 12 } },
        ...range(2 + Math.min(1, extra), (i) => ({ kind: 'fighter', delay: 1 + i * 0.4, path: { type: 'hover', x: [55, W - 55, W / 2][i], y: 0.28 * h, amp: 16, w: 1.2, stay: 7 } })),
      ];
    },
    turrets({ rnd, extra }) {
      const n = 2 + Math.min(2, extra), flip = rnd() < 0.5;
      return range(n, (i) => ({ kind: 'turret', delay: i * 1.1, path: { type: 'drift', x: (i % 2 === 0) === flip ? lerp(45, 130, rnd()) : lerp(W - 130, W - 45, rnd()), v: 52 } }));
    },
    rocks({ rnd, extra }) {
      return range(7 + extra, (i) => ({ kind: 'rock', delay: i * 0.45, size: 0.7 + rnd() * 0.8, path: { type: 'drift', x: lerp(24, W - 24, rnd()), v: 85 + rnd() * 55, vx: (rnd() - 0.5) * 34 } }));
    },
  };
  function swoop(side, y, h, dur = 4.2) {
    const x = (k) => (side < 0 ? k : 1 - k) * W;
    return { type: 'swoop', p: [[x(-0.12), y - 60], [x(0.75), y - 10], [x(1.05), h * 0.62], [x(-0.15), h * 0.72]], dur };
  }

  const make = (id, o) => FORMATIONS[id](o);

  function at(p, t) {
    if (p.type === 'dive') return { x: p.x + p.amp * Math.sin(p.w * t), y: -30 + p.v * t, angle: DOWN - Math.cos(p.w * t) * p.amp * 0.008, done: false };
    if (p.type === 'drift') return { x: p.x + (p.vx || 0) * t, y: -40 + p.v * t, angle: DOWN, done: false };
    if (p.type === 'swoop') {
      const u = t / p.dur, v = 1 - u, [a, b, c, d] = p.p;
      const on = (i) => v * v * v * a[i] + 3 * v * v * u * b[i] + 3 * v * u * u * c[i] + u * u * u * d[i];
      const to = (i) => 3 * v * v * (b[i] - a[i]) + 6 * v * u * (c[i] - b[i]) + 3 * u * u * (d[i] - c[i]);
      return { x: on(0), y: on(1), angle: Math.atan2(to(1), to(0)), done: u >= 1 };
    }
    // hover
    const come = 1.3, leave = Math.max(0, t - come - p.stay);
    return {
      x: p.x + p.amp * Math.sin(p.w * Math.max(0, t - come)), y: lerp(-60, p.y, 1 - (1 - smoothstep(0, come, t)) ** 2) - leave * leave * 120,
      angle: DOWN, done: leave > 0 && p.y - leave * leave * 120 < -70,
    };
  }

  return { make, at, IDS: Object.keys(FORMATIONS) };
})();

export { Waves };
