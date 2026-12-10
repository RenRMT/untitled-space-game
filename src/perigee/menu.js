// Perigee's screens (notes/perigee.md), built from the UI kit (Line style) into #screen: the title,
// the pause, a run's results, and the hangar as a bottom sheet. Each takes the career and what its
// buttons do; none changes the career itself, main.js does.
//
//   Menu.title(el, career, { climb, daily, hangar, toggle(id) })
//   Menu.pause(el, run, { resume, restart, quit })
//   Menu.results(el, run, banked, career, mode, { again, hangar, quit })
//   Menu.hangar(career, { buy(id), paint(id), close }) -> sheet   (Kit.sheet; .update() after a purchase)
// ES module (`Menu`); needs a browser.

import { Kit } from '../ui/kit.js';
import { UI } from '../ui/ui.js';
import { Career } from './career.js';
import { Config } from './config.js';

const Menu = (() => {
  const { h } = UI;
  const CAUSE = { crash: 'Crashed', lost: 'Lost in the void', decay: 'Orbit decayed', rock: 'Hit a rock' };
  const fmt = (n) => Math.round(n).toLocaleString('en');

  function show(el, dim, ...children) {
    el.className = `ui pg-screen${dim ? ' dim' : ''}`;
    el.replaceChildren(...children);
    el.hidden = false;
    const first = el.querySelector('.ui-btn.primary');
    if (first) first.focus({ preventScroll: true });
  }

  const big = (label, sub, onclick, kind = 'primary') => {
    const b = Kit.button(label, onclick, { kind, lg: true, wide: true });
    if (sub) b.append(h('span', { class: 'pg-btn-sub' }, sub));
    return b;
  };

  function title(el, c, on) {
    const today = Career.dayKey();
    const daily = c.daily.day === today && c.daily.score ? `Best today ${fmt(c.daily.score)}` : 'Same for all';
    show(el, false,
      h('div', { class: 'pg-top' },
        h('h1', { class: 'pg-word' }, 'PERI', h('span', {}, 'GEE')),
        h('span', { class: 'pg-tagline' }, 'One tap. Let go. Fly low.'),
        c.runs ? h('div', { class: 'pg-bests' },
          h('div', { class: 'pg-best' }, h('span', { class: 'ui-label' }, 'Best height'), h('span', { class: 'num' }, fmt(c.best))),
          h('div', { class: 'pg-best' }, h('span', { class: 'ui-label' }, 'Best score'), h('span', { class: 'num' }, fmt(c.bestScore)))) : null),
      h('div', { class: 'pg-fill' }),
      h('div', { class: 'pg-actions' },
        big('Climb', null, on.climb),
        h('div', { class: 'row' },
          big('Daily', daily, on.daily, 'ghost'),
          big('Hangar', `${fmt(c.scrap)} scrap`, on.hangar, 'ghost')),
        h('div', { class: 'pg-toggles' },
          Kit.choices([{ id: 'sound', label: c.settings.sound ? 'Sound on' : 'Sound off', on: !!c.settings.sound }], on.toggle, { label: 'Sound' }),
          Kit.choices([{ id: 'buzz', label: c.settings.buzz ? 'Vibration on' : 'Vibration off', on: !!c.settings.buzz }], on.toggle, { label: 'Vibration' }))));
  }

  function pause(el, run, on) {
    show(el, true,
      h('div', { class: 'pg-top' },
        h('span', { class: 'ui-label' }, 'Paused'),
        h('span', { class: 'pg-big' }, fmt(run.score)),
        h('span', { class: 'ui-tag' }, `Height ${run.height} · ${Config.zoneAt(run.height).zone.label}`)),
      h('div', { class: 'pg-fill' }),
      h('div', { class: 'pg-actions' },
        big('Resume', null, on.resume),
        h('div', { class: 'row' }, big('Restart', null, on.restart, 'ghost'), big('Quit', null, on.quit, 'ghost'))));
  }

  function results(el, run, banked, c, mode, on) {
    const isNew = mode === 'daily' ? banked.dailyBest : banked.best;
    const row = (label, value, cls = '') => [h('span', { class: 'ui-label' }, label), h('span', { class: `num ${cls}` }, value)];
    show(el, true,
      h('div', { class: 'pg-top' },
        h('span', { class: 'pg-cause' }, CAUSE[run.cause] || 'Run over'),
        h('span', { class: 'ui-label' }, `${mode === 'daily' ? 'Daily · ' : ''}${Config.zoneAt(run.height).zone.label}`),
        h('span', { class: 'pg-big' }, fmt(run.score)),
        isNew ? h('span', { class: 'ui-tag pg-new' }, mode === 'daily' ? 'Best today' : 'New best height') : null,
        h('div', { class: 'pg-table' },
          row('Height', fmt(run.height)),
          row('Perigees', fmt(run.perigees)),
          row('Best combo', run.bestCombo ? `×${run.bestCombo}` : '—'),
          row('Scrap found', `+${fmt(run.scrap)}`, 'scrap'),
          row('Score bonus', `+${fmt(banked.bonus)}`, 'scrap'),
          row('Scrap banked', fmt(c.scrap), 'scrap'))),
      h('div', { class: 'pg-fill' }),
      h('div', { class: 'pg-actions' },
        big('Again', mode === 'daily' ? 'The same climb' : 'A new climb', on.again),
        h('div', { class: 'row' }, big('Hangar', null, on.hangar, 'ghost'), big('Title', null, on.quit, 'ghost'))));
  }

  function hangar(c, on) {
    const body = () => [
      h('div', { class: 'pg-wallet' }, h('span', { class: 'ui-label' }, 'Scrap'), h('span', { class: 'num' }, fmt(c.scrap))),
      h('div', { class: 'pg-shop' }, Object.entries(Config.UPGRADES).map(([id, U]) => {
        const n = c.upgrades[id] || 0, price = Career.cost(c, id);
        return h('div', { class: 'pg-item' },
          h('span', { class: 'name' }, U.label),
          h('span', { class: 'about' }, U.about),
          Kit.segments(U.costs.map((_, i) => (i < n ? 'done' : i === n ? 'open' : ''))),
          price === null ? Kit.button('Max', null, { kind: 'ghost', disabled: true })
            : Kit.button('Fit', () => on.buy(id), { kind: c.scrap >= price ? 'primary' : 'ghost', price, disabled: c.scrap < price, aria: `Fit ${U.label} for ${price} scrap` }));
      })),
      Kit.head('Paint'),
      Kit.choices(Career.paints(c).map((p) => ({ id: p.id, label: p.label, on: c.paint === p.id, locked: !p.open, title: p.open ? p.label : `Reach height ${p.at}` })), on.paint, { label: 'Paint' }),
    ];
    const opts = () => ({ title: 'Hangar', sub: 'Scrap from every run is banked here', body: body(), tall: true, onClose: on.close });
    const s = Kit.sheet(opts());
    return { ...s, update: () => s.update(opts()) };
  }

  return { title, pause, results, hangar };
})();

export { Menu };
