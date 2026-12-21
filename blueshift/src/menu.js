// Blueshift's screens (blueshift/README.md), built from the UI kit in its Low-poly style: the title with
// the sector to set out from, the pause, a run's results, and the hangar and settings as bottom
// sheets. They show the career and call back; main.js does the changing.
//
//   Menu.title(el, career, { start, play, hangar, settings, sector(n) })     start: the sector chosen
//   Menu.pause(el, run, { resume, settings, quit })
//   Menu.results(el, run, banked, career, { again, hangar, quit })
//   Menu.hangar(career, { buy(id), paint(id), close }), Menu.settings(career, { set(id, value), close })
//                                    -> a Kit.sheet; .update() after a change
// ES module (`Menu`); needs a browser.

import { Kit } from '../../src/ui/kit.js';
import { UI } from '../../src/ui/ui.js';
import { Career } from './career.js';
import { Config } from './config.js';

const Menu = (() => {
  const { h } = UI, fmt = (n) => Math.round(n).toLocaleString('en');

  function show(el, cls, ...children) {
    el.className = `ui bs-screen ${cls}`;
    el.replaceChildren(...children);
    el.hidden = false;
    el.scrollTop = 0;
    const first = el.querySelector('.ui-btn.primary');
    if (first) first.focus({ preventScroll: true });
  }
  const big = (label, onclick, kind = 'primary') => Kit.button(label, onclick, { kind, lg: true, wide: true });
  const gems = (had = []) => h('span', { class: 'bs-medals', role: 'img', 'aria-label': `${had.length} of 3 medals` }, Config.MEDALS.map((m) => h('i', { class: had.includes(m.id) ? 'on' : '' })));
  const afford = (c) => Object.keys(Config.UPGRADES).some((id) => { const p = Career.cost(c, id); return p !== null && p <= c.scrap; });
  const scrapOf = (n) => h('span', { class: 'bs-scrap num' }, h('i', { 'aria-hidden': 'true' }), fmt(n));

  function title(el, c, on) {
    const S = Config.SECTORS, open = Math.min(c.cleared, S.length - 1);
    show(el, 'title',
      h('div', { class: 'bs-top' },
        h('h1', { class: 'bs-word' }, h('span', {}, 'BLUE'), 'SHIFT'),
        c.best ? h('div', { class: 'bs-best' }, h('span', { class: 'ui-label' }, 'Best'), h('span', { class: 'num' }, fmt(c.best))) : h('span', { class: 'bs-tag' }, 'Five sectors. One ship.')),
      h('div', { class: 'bs-fill' }),
      h('div', { class: 'bs-actions' },
        open ? h('div', { class: 'bs-sectors', role: 'group', 'aria-label': 'Set out from' }, S.map((d, n) => h('button', {
          class: `bs-sector${n === on.start ? ' on' : ''}`, type: 'button', disabled: n > open, 'aria-pressed': String(n === on.start), style: { '--c': d.accent },
          'aria-label': n > open ? `Sector ${n + 1}, locked` : `Sector ${n + 1}, ${d.label}`, onclick: () => on.sector(n),
        }, h('b', { class: 'num' }, String(n + 1)), gems(c.medals[n])))) : null,
        h('span', { class: 'bs-from' }, `Sector ${on.start + 1} · ${S[on.start].label}`),
        big('Launch', on.play),
        h('div', { class: 'row' },
          h('div', { class: afford(c) ? 'bs-new' : '' }, big('Hangar', on.hangar, '')),
          big('Settings', on.settings, '')),
        h('div', { class: 'bs-wallet' }, h('span', { class: 'ui-label' }, 'Scrap'), scrapOf(c.scrap))));
  }

  function pause(el, run, on) {
    show(el, 'dim',
      h('div', { class: 'bs-top' }, h('span', { class: 'ui-label' }, 'Paused'), h('span', { class: 'bs-big num' }, fmt(run.score)), h('span', { class: 'bs-tag' }, `Sector ${run.sector + 1} · ${run.def.label}`)),
      h('div', { class: 'bs-fill' }),
      h('div', { class: 'bs-actions' }, big('Resume', on.resume), h('div', { class: 'row' }, big('Settings', on.settings, ''), big('End run', on.quit, ''))));
  }

  function results(el, run, banked, c, on) {
    const row = (label, value) => [h('span', { class: 'ui-label' }, label), h('span', { class: 'num' }, value)];
    const medal = Object.fromEntries(Config.MEDALS.map((m) => [m.id, m.label]));
    show(el, 'dim',
      h('div', { class: 'bs-top' },
        h('span', { class: 'bs-cause' }, run.over ? 'Ship lost' : 'Run ended'),
        h('span', { class: 'bs-tag' }, `Sector ${run.sector + 1} · ${run.def.label}`),
        h('span', { class: 'bs-big num' }, fmt(run.score)),
        banked.best ? h('span', { class: 'bs-record' }, 'New best') : h('span', { class: 'bs-tag' }, `Best ${fmt(c.best)}`),
        h('div', { class: 'bs-table' }, row('Destroyed', fmt(run.kills)), row('Best chain', fmt(run.bestChain)), row('Near misses', fmt(run.grazes)), row('Scrap found', `+${fmt(run.scrap)}`)),
        banked.medals.length ? h('div', { class: 'bs-got' }, banked.medals.slice(0, 6).map((m) => h('span', {}, `Sector ${m.n + 1}: ${medal[m.id]}`))) : null),
      h('div', { class: 'bs-fill' }),
      h('div', { class: 'bs-actions' },
        afford(c) ? h('span', { class: 'bs-from good' }, 'There’s scrap enough for an upgrade') : null,
        big('Fly again', on.again),
        h('div', { class: 'row' }, h('div', { class: afford(c) ? 'bs-new' : '' }, big('Hangar', on.hangar, '')), big('Title', on.quit, '')),
        h('div', { class: 'bs-wallet' }, h('span', { class: 'ui-label' }, 'Scrap'), scrapOf(c.scrap))));
  }

  const sheet = (opts) => { const s = Kit.sheet(opts()); return { ...s, update: () => s.update(opts()) }; };

  function hangar(c, on) {
    return sheet(() => ({
      title: 'Hangar', sub: 'What you fit here stays fitted', tall: true, onClose: on.close,
      body: [
        h('div', { class: 'bs-wallet' }, h('span', { class: 'ui-label' }, 'Scrap'), scrapOf(c.scrap)),
        h('div', { class: 'bs-shop' }, Object.entries(Config.UPGRADES).map(([id, U]) => {
          const n = c.upgrades[id] || 0, price = Career.cost(c, id);
          return h('div', { class: 'bs-item' },
            h('div', { class: 'what' }, h('span', { class: 'name' }, U.label), h('span', { class: 'about' }, U.about), Kit.segments(U.costs.map((_, i) => (i < n ? 'done' : '')))),
            price === null ? Kit.button('Full', null, { disabled: true })
              : h('button', { class: `ui-btn ${c.scrap >= price ? 'primary' : ''}`, type: 'button', disabled: c.scrap < price, 'aria-label': `Fit ${U.label} for ${price} scrap`, onclick: () => on.buy(id) }, scrapOf(price)));
        })),
        Kit.head('Paint'),
        Kit.choices(Career.paints(c).map((p) => ({ id: p.id, label: p.open ? p.label : `Clear ${p.at}`, on: c.paint === p.id, locked: !p.open, title: p.open ? p.label : `Clear sector ${p.at} for ${p.label}` })), on.paint, { label: 'Paint' }),
      ],
    }));
  }

  function settings(c, on) {
    const S = c.settings;
    const pick = (label, id, options) => h('div', { class: 'bs-set' }, h('span', { class: 'name' }, label), Kit.choices(options.map(([v, text]) => ({ id: v, label: text, on: S[id] === v })), (v) => on.set(id, v), { label }));
    const onOff = [[true, 'On'], [false, 'Off']];
    return sheet(() => ({
      title: 'Settings', tall: true, onClose: on.close,
      body: [
        pick('Sound', 'sound', onOff), pick('Music', 'music', onOff), pick('Vibration', 'buzz', onOff),
        pick('Shake and flashes', 'shake', onOff), pick('Slow time when the thumb lifts', 'slow', onOff),
        pick('Drag', 'drag', [[1, '1:1'], [1.2, 'Quick'], [1.6, 'Quicker']]),
        pick('Nova button', 'nova', [['left', 'Left'], ['right', 'Right']]),
      ],
    }));
  }

  return { title, pause, results, hangar, settings };
})();

export { Menu };
