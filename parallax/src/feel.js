// What Parallax sounds and feels like (parallax/README.md): quiet voices made on the spot by the shared Sound,
// and a buzz for what matters. Things found climb a scale, so a survey plays itself out as a tune.
//
//   Feel.apply(settings), Feel.play(event, n?), Feel.unlock()      n: how far along the survey is
// ES module (`Feel`); needs a browser to be heard.

import { Feedback } from '../../src/core/feedback.js';
import { Sound } from '../../src/core/sound.js';

const Feel = (() => {
  const V = Sound.VOICES, SCALE = [0, 2, 4, 7, 9]; // pentatonic: any order of them sounds right together
  let step = 0, settings = { sound: true, buzz: true };
  const hz = (n) => 293.66 * 2 ** ((SCALE[n % 5] + 12 * Math.floor(n / 5)) / 12);
  V['px-found'] = (v) => { v.tone({ type: 'triangle', f: hz(step % 12), dur: 0.5, gain: 0.11 }); v.tone({ f: hz(step % 12) * 2, dur: 0.9, gain: 0.03, at: 0.03 }); };
  V['px-done'] = (v) => [0, 2, 4, 5, 7].forEach((n, i) => v.tone({ type: 'triangle', f: hz(n), dur: 0.8, gain: 0.09, at: i * 0.09 }));
  V['px-goal'] = (v) => [4, 5, 7, 9].forEach((n, i) => v.tone({ type: 'triangle', f: hz(n), dur: 0.9, gain: 0.1, at: i * 0.13 }));
  V['px-joined'] = (v) => { for (const n of [0, 3, 5]) v.tone({ f: hz(n), dur: 1.6, gain: 0.08 }); v.tone({ type: 'triangle', f: hz(8), dur: 1.2, gain: 0.08, at: 0.35 }); };
  V['px-signal'] = (v) => { v.tone({ f: 1174, dur: 0.12, gain: 0.05 }); v.tone({ f: 1174, dur: 0.25, gain: 0.025, at: 0.18 }); };
  V['px-order'] = (v) => v.tone({ type: 'triangle', f: 440, to: 660, dur: 0.12, gain: 0.09 });
  V['px-tap'] = (v) => v.tone({ type: 'triangle', f: 660, dur: 0.05, gain: 0.05 });
  V['px-no'] = (v) => v.tone({ type: 'triangle', f: 220, to: 165, dur: 0.2, gain: 0.1 });
  V['px-lit'] = (v) => { v.tone({ f: 146.8, to: 293.66, dur: 1.1, gain: 0.12 }); v.tone({ type: 'triangle', f: 587, dur: 1.2, gain: 0.05, at: 0.5 }); };
  V['px-ping'] = (v) => { v.tone({ f: 880, dur: 1.4, gain: 0.12 }); v.tone({ f: 880, dur: 1.2, gain: 0.04, at: 0.5 }); };
  V['px-pulse'] = (v) => { v.noise({ f: 300, to: 60, dur: 0.7, gain: 0.3 }); v.tone({ f: 70, to: 35, dur: 0.6, gain: 0.2 }); };
  V['px-felt'] = (v) => { for (const at of [0, 0.24]) v.tone({ type: 'sawtooth', f: 196, to: 147, dur: 0.2, gain: 0.08, at }); };
  V['px-adrift'] = (v) => { v.tone({ type: 'sawtooth', f: 220, to: 41, dur: 1.4, gain: 0.14 }); v.noise({ f: 700, to: 80, dur: 1, gain: 0.18 }); };
  V['px-rescued'] = (v) => [0, 4, 7].forEach((n, i) => v.tone({ f: hz(n), dur: 0.9, gain: 0.1, at: i * 0.16 }));

  const BUZZ = { done: [15, 40, 15], goal: [20, 50, 20, 50, 40], joined: [30, 60, 60], felt: [40, 40, 40], pulse: 60, adrift: [120, 60, 200], rescued: [20, 40, 60], order: 10, lit: 30 };
  const GAP = { signal: 1.2, pulse: 0.5, found: 0.08, felt: 1 }, last = {};
  function apply(s) { settings = s; Sound.setVolume(s.sound ? 0.8 : 0); }
  function play(event, n = 0) {
    const t = performance.now() / 1000;
    if (GAP[event] && t - (last[event] ?? -9) < GAP[event]) return;
    last[event] = t; step = n;
    Sound.play(`px-${event}`);
    if (settings.buzz && BUZZ[event]) Feedback.vibrate(BUZZ[event]);
  }
  return { apply, play, unlock: () => Sound.unlock() };
})();

export { Feel };
