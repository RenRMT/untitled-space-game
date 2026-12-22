// What Blueshift sounds and feels like (blueshift/README.md): a voice for each of the run's events, a short
// loop of music, and a buzz, all through the shared Sound (made on the spot, no files) and Feedback.
//
//   Feel.apply(settings)            sound, music and vibration as the player has them
//   Feel.play(event, detail?)       that event's voice and buzz ('kill' by size, 'crate', 'hurt', ...)
//   Feel.music(dt, { sector, boss, on })   call every frame; plays the loop's next notes when due
// ES module (`Feel`); needs a browser to be heard.

import { Feedback } from '../../src/core/feedback.js';
import { Sound } from '../../src/core/sound.js';

const Feel = (() => {
  const V = Sound.VOICES;
  V['bs-shot-cannon'] = (v) => v.tone({ type: 'square', f: 880, to: 420, dur: 0.05, gain: 0.018 });
  V['bs-shot-laser'] = (v) => v.tone({ type: 'sawtooth', f: 1500, to: 700, dur: 0.06, gain: 0.016 });
  V['bs-shot-plasma'] = (v) => v.tone({ f: 330, to: 140, dur: 0.14, gain: 0.07 });
  V['bs-missile'] = (v) => v.noise({ f: 500, to: 2200, dur: 0.2, gain: 0.05 });
  V['bs-hit'] = (v) => v.noise({ f: 2600, q: 2, dur: 0.03, gain: 0.05 });
  V['bs-kill'] = (v) => { v.noise({ f: 1700, to: 200, dur: 0.18, gain: 0.16 }); v.tone({ type: 'square', f: 240, to: 60, dur: 0.14, gain: 0.05 }); };
  V['bs-kill-big'] = (v) => { v.noise({ f: 1500, to: 80, dur: 0.55, gain: 0.3 }); v.tone({ type: 'sawtooth', f: 150, to: 34, dur: 0.5, gain: 0.12 }); };
  V['bs-gem'] = (v) => v.tone({ type: 'triangle', f: 1320, to: 1760, dur: 0.05, gain: 0.05 });
  V['bs-graze'] = (v) => v.tone({ f: 2100, to: 2600, dur: 0.03, gain: 0.03 });
  V['bs-crate'] = (v) => [523.25, 783.99, 1046.5].forEach((f, i) => v.tone({ type: 'triangle', f, dur: 0.18, gain: 0.13, at: i * 0.06 }));
  V['bs-mult'] = (v) => [659.25, 987.77].forEach((f, i) => v.tone({ type: 'triangle', f, dur: 0.12, gain: 0.08, at: i * 0.05 }));
  V['bs-nova'] = (v) => { v.noise({ f: 200, to: 5000, dur: 0.5, gain: 0.3 }); v.tone({ type: 'sawtooth', f: 60, to: 500, dur: 0.4, gain: 0.14 }); v.noise({ f: 2400, to: 60, dur: 0.9, gain: 0.26, at: 0.35 }); };
  V['bs-ready'] = (v) => [440, 554.37, 659.25, 880].forEach((f, i) => v.tone({ type: 'triangle', f, dur: 0.16, gain: 0.1, at: i * 0.05 }));
  V['bs-warning'] = (v) => { for (const at of [0, 0.5, 1]) v.tone({ type: 'sawtooth', f: 330, to: 247, dur: 0.36, gain: 0.11, at }); };
  V['bs-beam'] = (v) => { v.tone({ type: 'sawtooth', f: 180, to: 90, dur: 0.7, gain: 0.14 }); v.noise({ f: 900, dur: 0.6, gain: 0.12 }); };
  V['bs-clear'] = (v) => [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => v.tone({ type: 'triangle', f, dur: 0.4, gain: 0.13, at: 0.5 + i * 0.1 }));
  V['bs-tick'] = (v) => v.tone({ type: 'triangle', f: 660, dur: 0.08, gain: 0.1 });

  // The music: eighths of a bass line, a kick and a hat, a lead that comes in for the bosses.
  const ROOTS = [55, 49, 58.27, 51.91, 46.25], BASS = [0, 0, 12, 0, 3, 0, 10, 7], LEAD = [24, 27, 31, 27, 34, 31, 27, 26], TURN = [0, 0, -4, -2];
  const note = (root, semis) => root * 2 ** (semis / 12);
  let beat = 0, due = 0, bar = {};
  V['bs-music'] = (v) => {
    const { i, f, boss } = bar;
    v.tone({ type: 'sawtooth', f: note(f, BASS[i % 8]), dur: 0.17, gain: 0.055 });
    if (i % 4 === 0 || (boss && i % 2 === 0)) v.tone({ f: 120, to: 42, dur: 0.13, gain: 0.16 });
    if (i % 2) v.noise({ f: 7000, q: 1.5, dur: 0.03, gain: 0.03 });
    if (boss || i % 16 >= 12) v.tone({ type: 'triangle', f: note(f, LEAD[(i * (boss ? 1 : 3)) % 8] + (boss ? 0 : 12)), dur: 0.15, gain: 0.032 });
  };
  function music(dt, { sector, boss, on }) {
    if (!on || !settings.music) { due = 0; return; }
    if ((due -= dt) > 0) return;
    due = Math.max(due + (boss ? 0.2 : 0.235), 0.05);
    bar = { i: beat, f: note(ROOTS[sector % ROOTS.length], TURN[Math.floor(beat / 16) % 4]), boss };
    beat = (beat + 1) % 64;
    Sound.play('bs-music');
  }

  const BUZZ = { hurt: [60, 40, 90], nova: [20, 30, 120], crate: 18, 'kill-big': 22, 'nova-ready': [12, 40, 12], 'boss-down': [80, 60, 80, 60, 200], over: [120, 60, 240], warning: [40, 80, 40] };
  const VOICE = { hurt: 'hit-hull', over: 'destroyed', 'boss-down': 'destroyed', 'nova-ready': 'bs-ready', 'beam-on': 'bs-beam' };
  const GAP = { shot: 0.11, hit: 0.06, kill: 0.05, gem: 0.05, graze: 0.05 }; // seconds between two of the same
  const last = {};
  let settings = { music: true, buzz: true };
  function apply(s) { settings = s; Sound.setVolume(s.sound ? 0.8 : 0); }
  function play(event, detail = {}) {
    const now = performance.now() / 1000, gap = GAP[event.split('-')[0]] || 0;
    if (gap && now - (last[event] || 0) < gap) return;
    last[event] = now;
    Sound.play(VOICE[event] || `bs-${event}`, detail);
    if (settings.buzz && BUZZ[event]) Feedback.vibrate(BUZZ[event]);
  }
  return { apply, play, music, unlock: () => Sound.unlock() };
})();

export { Feel };
