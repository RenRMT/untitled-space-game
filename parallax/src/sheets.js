// Parallax's sheets and screens (parallax/README.md), built from the UI kit in its Line style. They show the game
// and call back; main.js does the changing.
//
//   Sheets.create(s, plates, on) -> { plate(key), atlas(), yard(), log(), settings(values), update(), close(), isOpen }
//     on: { buy(id), hire(role), look(key), set(id, value), fresh(), closed() }
//   Sheets.title(el, { saved, play, fresh })     the title over the chart; saved: a line about the game kept, or null
// ES module (`Sheets`); needs a browser.

import { Kit } from '../../src/ui/kit.js';
import { UI } from '../../src/ui/ui.js';
import { Config } from './config.js';
import { Rules } from './rules.js';
import { World } from './world.js';

const Sheets = (() => {
  const { h } = UI, fmt = (n) => Math.round(n).toLocaleString('en');
  const data = (n) => h('span', { class: 'px-data num' }, h('i', { 'aria-hidden': 'true' }), fmt(n));
  const width = () => Math.min(window.innerWidth, 560) - 34;

  function create(s, plates, on) {
    let open = null, make = null, row = null;
    function show(fn) {
      make = fn; row = null;
      open = Kit.sheet({ ...fn(), onClose: () => { open = null; make = null; on.closed(); } });
    }
    const update = () => { if (open && open.isOpen) open.update({ ...make() }); };

    // ---------- One place's page ----------
    function plate(key, back) {
      const p = s.W.byKey.get(key);
      let drawn = -1, page = null;
      show(() => {
        const q = s.places[key], n = q.found, all = p.findings.length;
        if (drawn !== n) { page = plates.plate(p, n, width(), p.kind === 'system' ? Math.round(width() * 1.02) : Math.round(width() * 0.72)); drawn = n; }
        return {
          title: n ? p.name : 'Unknown signal', kicker: n ? World.label(p.kind) : null, kickerColor: 'var(--cyan)', tall: true,
          sub: n ? `${p.faction ? `${Config.CULTURES[p.faction].label} space · ` : ''}${n} of ${all} charted` : 'Nobody has looked yet',
          body: [
            page,
            p.danger && Rules.feared(s, p) ? h('div', { class: 'px-warn' }, h('b', {}, p.danger.label), ` ${DANGER[p.danger.type]}`) : null,
            p.lines > 2 ? h('div', { class: 'px-warn quiet' }, h('b', {}, `${p.lines} lines of sight`), ' It hardly shows itself to fewer.') : null,
            h('div', { class: 'px-finds' }, p.findings.slice(0, n).map((f) => find(p, f))),
            n < all ? h('p', { class: 'ui-empty' }, `${all - n} more to find`) : null,
          ],
          foot: back ? [Kit.button('Back to the atlas', atlas, { kind: 'ghost', wide: true })] : null,
        };
      });
    }
    function find(p, f) {
      const land = f.k === 'planet' || f.k === 'moon', id = `${p.key}/${f.id}`, isOpen = row === id;
      const inner = [
        plates.thumb(p, f, 46),
        h('span', { class: 'what' }, h('span', { class: 'name' }, f.name, f.wonder ? h('em', {}, f.wonder) : null), h('span', { class: 'kind' }, f.what), h('span', { class: 'note' }, f.note)),
        land ? h('span', { class: 'chev', 'aria-hidden': 'true' }, isOpen ? '▴' : '▾') : null,
      ];
      const cls = `px-find${f.wonder ? ' wonder' : ''}`;
      if (!land) return h('div', { class: cls }, inner);
      return [
        h('button', { class: cls, type: 'button', 'aria-expanded': String(isOpen), onclick: () => { row = isOpen ? null : id; update(); } }, inner),
        isOpen ? h('figure', { class: 'px-close' }, plates.ground(f, width(), 130), h('figcaption', {}, 'From low orbit')) : null,
      ];
    }

    // ---------- The atlas ----------
    function atlas() {
      show(() => {
        const c = Rules.counts(s), P = s.W.places, kinds = new Map();
        for (const p of P) { if (!kinds.has(p.kind)) kinds.set(p.kind, []); kinds.get(p.kind).push(p); }
        const wonders = P.flatMap((p) => p.findings.slice(0, s.places[p.key].found).filter((f) => f.wonder).map((f) => ({ p, f })));
        const order = [...kinds].sort((a, b) => (b[0] === 'system') - (a[0] === 'system') || b[1].filter((p) => s.places[p.key].found).length - a[1].filter((p) => s.places[p.key].found).length);
        return {
          title: 'Atlas', sub: `${c.done + 1} of ${P.length} plates finished`, tall: true,
          body: [
            h('div', { class: 'px-sums' }, sum(`${(c.mapped * 100).toFixed(1)}%`, 'of the disc seen'), sum(fmt(c.found), 'things charted'), sum(fmt(wonders.length), 'wonders')),
            wonders.length ? [Kit.head('Wonders', h('span', { class: 'aside' }, String(wonders.length))), h('div', { class: 'px-finds' }, wonders.map(({ p, f }) => h('button', { class: 'px-find wonder', type: 'button', onclick: () => plate(p.key, true) }, plates.thumb(p, f, 46), h('span', { class: 'what' }, h('span', { class: 'name' }, f.wonder), h('span', { class: 'kind' }, `${f.name}, ${p.name}`), h('span', { class: 'note' }, f.note)))))] : null,
            order.map(([kind, list]) => {
              const got = list.filter((p) => s.places[p.key].found);
              return [
                Kit.head(got.length ? World.label(kind) : 'Not seen yet', h('span', { class: 'aside' }, `${list.filter((p) => Rules.done(s, p)).length} / ${list.length}`)),
                got.length ? h('div', { class: 'px-grid' }, got.map((p) => h('button', { class: `px-tile${Rules.done(s, p) ? '' : ' part'}`, type: 'button', onclick: () => plate(p.key, true) }, plates.placeThumb(p, 64), h('span', {}, p.name)))) : null,
              ];
            }),
          ].flat(3).filter(Boolean),
        };
      });
    }
    const sum = (v, l) => h('div', {}, h('b', { class: 'num' }, v), h('span', {}, l));

    // ---------- The yard ----------
    function yard() {
      show(() => ({
        title: 'Yard', sub: 'Everything is paid for in data', tall: true,
        body: [
          h('div', { class: 'px-purse' }, h('span', { class: 'ui-label' }, 'Data'), data(s.data)),
          Kit.head('Refits for the whole fleet'),
          Object.entries(Config.UPGRADES).map(([id, U]) => {
            const n = s.upgrades[id] || 0, c = Rules.cost(s, id);
            return h('div', { class: 'px-buy' },
              h('div', { class: 'what' }, h('span', { class: 'name' }, U.label), h('span', { class: 'note' }, `${U.about}${n ? ` · +${Math.round(n * U.k * 100)}%` : ''}`), Kit.segments(Config.COSTS.map((_, i) => (i < n ? 'done' : '')))),
              c === null ? Kit.button('Full', null, { disabled: true }) : price(c, `Refit ${U.label}`, () => on.buy(id)));
          }),
          Kit.head('Another ship', h('span', { class: 'aside' }, `${s.ships.length} of ${Config.FLEET_MAX}`)),
          Object.entries(Config.ROLES).filter(([id]) => id !== 'world').map(([id, R]) => {
            const met = s.met.includes(R.culture);
            return h('div', { class: `px-buy${met ? '' : ' unmet'}` },
              plates.roleThumb(id, 46),
              h('div', { class: 'what' }, h('span', { class: 'name' }, met ? R.label : 'Somebody not met yet'), h('span', { class: 'note' }, met ? R.about : `Chart one of the ${Config.CULTURES[R.culture].label}’ ${id === 'choir' ? 'systems' : 'stations'}.`)),
              met ? (s.ships.length >= Config.FLEET_MAX ? Kit.button('Full', null, { disabled: true }) : price(Rules.shipCost(s), `Commission a ${R.label}`, () => on.hire(id))) : null);
          }),
        ].flat(),
      }));
    }
    const price = (c, aria, fn) => h('button', { class: `ui-btn${s.data >= c ? ' primary' : ''}`, type: 'button', disabled: s.data < c, 'aria-label': `${aria} for ${c} data`, onclick: fn }, data(c));

    // ---------- The log, the settings ----------
    function log() {
      show(() => ({
        title: 'Log', sub: 'What is next, and what has happened', tall: true,
        body: [
          s.goal < Config.GOALS.length ? [Kit.head('Next'), goalRow(Config.GOALS[s.goal], Rules.goal(s))] : null,
          Kit.head('What has happened'),
          s.log.length ? h('ul', { class: 'px-log' }, [...s.log].reverse().map((l) => h('li', {}, h('span', { class: 'num' }, clock(l.t)), h('span', { class: l.tone || '' }, l.text)))) : h('p', { class: 'ui-empty' }, 'Nothing yet'),
          s.goal ? [Kit.head('Goals reached', h('span', { class: 'aside' }, `${s.goal} of ${Config.GOALS.length}`)), Config.GOALS.slice(0, s.goal).map((G) => goalRow(G, null)).reverse()] : null,
        ].flat(2).filter(Boolean),
      }));
    }
    const goalRow = (G, now) => h('div', { class: 'px-goal' }, Kit.check(now ? 'open' : 'done'), h('div', {}, h('b', {}, G.title), now ? h('span', {}, G.text) : null), now ? h('span', { class: 'num' }, `${now.n}/${now.of}`) : null);
    let asking = false;
    function settings(values) {
      asking = false;
      const pick = (label, id, options) => h('div', { class: 'px-set' }, h('span', {}, label), Kit.choices(options.map(([v, text]) => ({ id: v, label: text, on: values[id] === v })), (v) => { on.set(id, v); update(); }, { label }));
      const onOff = [[true, 'On'], [false, 'Off']];
      show(() => ({
        title: 'Settings', sub: `Galaxy ${s.seed}`, tall: true,
        body: [
          pick('Sound', 'sound', onOff), pick('Vibration', 'buzz', onOff), pick('Less motion', 'calm', onOff),
          Kit.head('How it goes'),
          h('ul', { class: 'px-how' }, HOW.map(([b, t]) => h('li', {}, h('b', {}, b), ` ${t}`))),
          Kit.head('Another galaxy'),
          h('p', { class: 'ui-note' }, 'A new one, all dark. This one and everything charted in it is let go.'),
          asking ? h('div', { class: 'px-row' }, Kit.button('Let it go', on.fresh, { kind: 'warn' }), Kit.button('Keep it', () => { asking = false; update(); }, { kind: 'ghost' })) : Kit.button('New galaxy', () => { asking = true; update(); }, { kind: 'ghost', wide: true }),
        ],
      }));
    }

    return { plate, atlas, yard, log, settings, update, close() { if (open) open.close(); }, get isOpen() { return !!open; } };
  }

  const clock = (t) => `${Math.floor(t / 3600) ? `${Math.floor(t / 3600)}:` : ''}${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const DANGER = {
    gravity: 'It pulls ships in, and pulls them apart. Look from outside the ring.', wind: 'It pushes ships away and scours their hulls.', radiation: 'It eats at a hull the whole time a ship is inside.',
    beam: 'Hold where the beam has just been, or a long way off.', pulse: 'Quiet between bursts. The ring closes as the next one comes.', debris: 'Slow going, and hard on a moving hull. Holding still does no harm.',
    dust: 'Ships are slow in it, use more supplies and see little.', silence: 'Supplies go faster here. Nobody knows why.',
  };
  const HOW = [
    ['Look.', 'Ships that hold still survey what is near. One alone is slow. Two that see it from different sides are many times faster: best at a right angle.'],
    ['Stay in the light.', 'Out of it, ships use supplies. Captains turn back in time, refill and go out again by themselves.'],
    ['Push it outward.', 'Raise beacons. Charted stations, stellar nurseries and open clusters shine too.'],
    ['Mind the rings.', 'Red rings are dangers on the chart, and ships fly round them. The ones not on the chart yet are found the hard way.'],
    ['Help each other.', 'A ship that is lost drifts until another comes alongside. Every culture’s ship does something for the ships near it.'],
    ['Drag.', 'Drag from the chosen ship to try out places to hold, and the angles they give.'],
  ];

  function title(el, { saved, play, fresh }) {
    el.className = 'ui px-title';
    el.replaceChildren(
      h('div', { class: 'top' }, h('h1', {}, 'Parallax'), h('p', {}, 'The galaxy is dark. Two ships, looking from two sides, can chart it.')),
      h('div', { class: 'fill' }),
      h('div', { class: 'acts' }, saved ? h('p', { class: 'num' }, saved) : null, Kit.button(saved ? 'Go on' : 'Set out', play, { kind: 'primary', lg: true, wide: true }), saved ? null : Kit.button('Another galaxy', fresh, { kind: 'ghost', wide: true })));
    el.hidden = false;
    el.querySelector('.primary').focus({ preventScroll: true });
  }

  return { create, title, data, fmt, clock };
})();

export { Sheets };
