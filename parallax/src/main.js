// Parallax (parallax/index.html; serve the repo, e.g. `npm start`, and open /parallax/): chart a dark galaxy with a
// small fleet (parallax/README.md). This module wires the page: the rules (Rules) stepped and drawn (Chart), the
// touches, the card for what is chosen, the fleet along the bottom, what the captains say, the sheets, and the save.
// Query parameters: ?seed= (a galaxy to begin with), ?fresh (forget the saved game), ?data= (start with that much, to try things).
// ES module; needs a browser.

import { Params, Store } from '../../src/core/store.js';
import { Theme } from '../../src/core/theme.js';
import { Kit } from '../../src/ui/kit.js';
import { UI } from '../../src/ui/ui.js';
import { Chart } from './map.js';
import { Config } from './config.js';
import { Feel } from './feel.js';
import { Plates } from './plates.js';
import { Rules } from './rules.js';
import { Sheets } from './sheets.js';
import { World } from './world.js';

const { h } = UI, $ = (id) => document.getElementById(id);
const KEY = 'parallax.save', PREFS = 'parallax.settings';
Theme.setStyle('line');
if (Params.has('fresh')) { Store.remove(KEY); Params.delete('fresh'); }
const prefs = { sound: true, buzz: true, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, ...Store.getJSON(PREFS, {}) };
Feel.apply(prefs);

// ---------- The game: the one kept, or a new one ----------
let s = null, kept = null;
const raw = Store.getJSON(KEY);
if (raw && raw.game) {
  try { s = Rules.unpack(raw.game); kept = raw; } catch (e) { Store.set(`${KEY}.damaged`, JSON.stringify(raw)); s = null; }
}
if (!s) s = Rules.create(Params.has('seed') ? Number(Params.get('seed')) || Params.get('seed') : 1 + Math.floor(Math.random() * 999999));
if (Params.has('data')) s.data += Number(Params.get('data')) || 0;
let leaving = false;
function save() { if (!leaving && playing) Store.setJSON(KEY, { at: Date.now(), game: Rules.pack(s) }); }
function another() {
  leaving = true;
  Store.remove(KEY);
  Params.delete('seed');
  location.reload();
}

const canvas = $('view'), plates = Plates.create(s.W), chart = Chart.create(canvas, s, plates);
let playing = false, pace = 1, sel = (s.ships.find((x) => x.state !== 'adrift') || s.ships[0]).id, focus = null, preview = null, drag = null;
const shipOf = (id) => s.ships.find((x) => x.id === id), placeOf = (key) => s.W.byKey.get(key);
const nameOf = (p) => (s.places[p.key].found ? p.name : 'the signal');

const sheets = Sheets.create(s, plates, {
  buy: (id) => { if (Rules.buy(s, id)) { Feel.play('lit'); save(); sheets.update(); } },
  hire: (role) => { const x = Rules.hire(s, role); if (x) { Feel.play('joined'); say(`${x.name} is ready at ${s.W.home.name}`, { ship: x, big: true, title: x.captain.name }); fleet(true); save(); sheets.update(); } },
  set: (id, v) => { prefs[id] = v; Store.setJSON(PREFS, prefs); Feel.apply(prefs); Feel.unlock(); Feel.play('tap'); },
  fresh: another, closed: () => { cardKey = ''; },
});

// ---------- What is said ----------
const VOICE = {
  felt: { gravity: ['Something is pulling at us. Coming about.', 'The stars ahead are bent. Backing off.'], radiation: ['The hull’s singing. Laying a new course.'], beam: ['That was a beam. We’ll watch it from further off.'], pulse: ['Everything went white for a moment.'], debris: ['There’s wreckage of a star all over here.'], wind: ['It’s like flying into a gale.'], dust: ['Can’t see our own bow in this.'] },
  hull: ['We’re coming home with what’s left of her.', 'She won’t take more of this. Turning back.'],
  adriftHull: ['Engines gone. We’re all right, but we’re not going anywhere.'], adriftSupply: ['Lights are out. We’ll wait.'],
  rescued: ['Never so glad to see anyone.', 'Tow line’s on. Thank you.'],
  joined: { drifter: 'You’re the ones putting lamps up? We’ll carry the oil.', block: 'You need something solid in front of you. That’s us.', android: 'We have kept a light on for a long time. May we bring it along?', alien: '( a chord, very low, and then the lights come on )', wedge: 'Reporting.', shard: 'We would like to see.' },
};
const calls = $('calls');
const pickOf = (list) => list[Math.floor(Math.random() * list.length)];
function say(text, { ship = null, title = null, tone = null, big = false, secs = big ? 6 : 3.4, quiet = false } = {}) {
  s.log.push({ t: Math.round(s.t), text: title && ship ? `${title}: ${text}` : text, ...(tone ? { tone } : {}) });
  if (s.log.length > 80) s.log.shift();
  if (quiet || !playing) return;
  const el = h('div', { class: `px-call${big ? ' big' : ''}`, style: tone ? { '--tone': tone === 'bad' ? 'var(--hostile)' : 'var(--good)' } : undefined }, big && ship ? plates.face(ship, 46) : null, h('span', {}, title ? h('b', {}, title) : null, text));
  calls.append(el);
  const most = calls.querySelector('.big') ? 3 : 4;
  while (calls.children.length > most) calls.firstChild.remove();
  setTimeout(() => { el.classList.add('gone'); setTimeout(() => el.remove(), 450); }, secs * 1000);
}
const captain = (x, text, tone) => say(text, { ship: x, title: `${x.captain.name}, ${x.name}`, tone, big: true });

function events() {
  for (const e of s.events) {
    const x = e.id !== undefined && e.type !== 'found' && e.type !== 'goal' ? shipOf(e.id) : null, p = e.key ? placeOf(e.key) : null, at = p ? Rules.posOf(s, p) : x;
    switch (e.type) {
      case 'signal': Feel.play('signal'); chart.pulse(at.x, at.y, '#7df9ff'); break;
      case 'found': {
        const f = p.findings[e.id];
        Feel.play('found', e.n);
        chart.pulse(at.x, at.y, f.wonder ? '#ffcf5a' : '#b6ff8a');
        if (e.id === 0 && p.kind !== 'system') say(`${p.name}: ${World.label(p.kind).toLowerCase()}`, { title: null });
        else if (f.wonder) say(f.note, { title: `Wonder: ${f.wonder}`, big: true, tone: 'good' });
        else say(`${f.name} · ${f.what} · +${f.pay}${e.sent ? '' : ' aboard'}`, { secs: 2.4 });
        break;
      }
      case 'done': Feel.play('done'); chart.pulse(at.x, at.y, '#b6ff8a', p.r * 2); say(`${p.name} is charted`, { tone: 'good', big: true, title: 'Plate finished' }); if (sel && focus && focus.key === p.key) cardKey = ''; break;
      case 'lit': Feel.play('lit'); if (p) { const l = Rules.lights(s).find((q) => q.key === p.key); if (l) chart.pulse(p.x, p.y, '#ffd68c', l.r); say(p.lit === 'station' ? `${p.name} has put up a light for us` : `Ships can steer by ${p.name} now`, { quiet: false }); } break;
      case 'joined': Feel.play('joined'); fleet(true); captain(x, VOICE.joined[e.culture]); break;
      case 'felt': Feel.play('felt'); captain(x, pickOf(VOICE.felt[p.danger.type] || ['Something’s wrong here.']), 'bad'); break;
      case 'pulse': Feel.play('pulse'); chart.pulse(x.x, x.y, '#ff5a6e'); say(`${x.name} was caught by ${nameOf(p)}: −${Math.round(e.hull)} hull`, { tone: 'bad' }); break;
      case 'back': if (e.why === 'hull') captain(x, pickOf(VOICE.hull), 'bad'); else say(`${x.name} is going back for supplies`, { secs: 2.4 }); break;
      case 'adrift': Feel.play('adrift'); if (sel === x.id) { sel = (s.ships.find((o) => o.state !== 'adrift') || x).id; previewAt = 0; } fleet(true); captain(x, pickOf(e.why === 'hull' ? VOICE.adriftHull : VOICE.adriftSupply), 'bad'); break;
      case 'rescued': Feel.play('rescued'); captain(x, pickOf(VOICE.rescued), 'good'); break;
      case 'tug': Feel.play('rescued'); say(`A tug has brought ${x.name} home`, { tone: 'good' }); break;
      case 'banked': say(`${x.name} is back in the light with ${e.data} data`, { tone: 'good', secs: 2.4 }); break;
      case 'goal': Feel.play('goal'); say(`${e.title} · +${e.pay} data`, { title: 'Goal reached', tone: 'good', big: true }); break;
      case 'end': say('The middle of the galaxy is on the chart, and everything on the chart goes round it. The rest is still out there, whenever you like.', { title: 'Core A*', big: true, tone: 'good', secs: 16 }); chart.fit(); break;
      default:
    }
  }
  s.events.length = 0;
}

// ---------- What is chosen: the card over the fleet ----------
let cardKey = '', previewAt = 0;
function choose(f, look = false) {
  focus = f; preview = null; cardKey = ''; previewAt = 0;
  if (f && f.ship !== undefined && shipOf(f.ship).state !== 'adrift') sel = f.ship;
  if (look && f) {
    const at = f.ship !== undefined ? shipOf(f.ship) : f.key ? Rules.posOf(s, placeOf(f.key)) : f.beacon !== undefined ? s.beacons.find((b) => b.id === f.beacon) : f;
    chart.go(at, Math.max(chart.k, chart.out * 3.2));
  }
  fleet();
  card();
}
const postOf = (f) => (f.key ? { key: f.key } : f.ship !== undefined ? { ship: f.ship } : { x: f.x, y: f.y });
const secs = (n) => (n >= 90 ? `${Math.floor(n / 60)} min ${Math.round(n % 60)} s` : `${Math.max(1, Math.round(n))} s`);
// The next ship with nothing to do, after the one just sent.
const idle = (x) => x.state === 'hold' && !x.back && (!x.post || (x.post.key && Rules.done(s, placeOf(x.post.key))) || x.post.x !== undefined);
function order(id, post) {
  if (!Rules.send(s, id, post)) { Feel.play('no'); return false; }
  Feel.play('order');
  const next = s.ships.find((x) => x.id !== id && idle(x) && x.role !== 'world');
  if (next && post.key && post.x === undefined) sel = next.id;
  preview = null; previewAt = 0; cardKey = '';
  fleet(); card(); save();
  return true;
}
function everyone(key) {
  let n = 0;
  const p = placeOf(key), at = Rules.posOf(s, p);
  // The nearest go first, so the others choose their angles by them.
  for (const x of [...s.ships].sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))) if (x.state !== 'adrift' && x.role !== 'world' && !(x.post && x.post.key === key) && Rules.send(s, x.id, { key })) n++;
  Feel.play(n ? 'order' : 'no');
  if (n) { preview = null; cardKey = ''; fleet(); card(); save(); }
}

// What sending the chosen ship there would mean, in a line.
function facts(pv) {
  if (!pv) return [];
  if (!pv.ok) return [h('span', { class: 'bad' }, pv.why === 'far' ? 'Too far from the light to get back. Raise a beacon nearer.' : 'It can’t go anywhere now.')];
  const out = [secs(pv.secs)];
  if (pv.dark > 1) out.push(' · ', pv.stay === Infinity ? `${secs(pv.dark)} in the dark` : `can stay ${secs(Math.max(0, pv.stay))}`);
  if (pv.target) {
    const deg = Math.round((Math.asin(Math.min(1, pv.q)) * 180) / Math.PI);
    if (pv.target.lines > pv.lines) out.push(' · ', h('span', { class: 'mid' }, `needs ${pv.target.lines} ships, ${pv.lines} so far`));
    else out.push(' · ', h('span', { class: pv.q > 0.8 ? 'good' : 'mid' }, `${deg}° apart`));
  }
  if (pv.danger) out.push(' · ', h('span', { class: 'bad' }, pv.danger.danger.label.toLowerCase()));
  return out;
}
const btn = (label, fn, o = {}) => Kit.button(label, fn, o);
function status(x) {
  if (x.state === 'adrift') return x.tow ? 'tow line on' : x.tug ? `tug in ${Math.ceil(x.tug)} s` : 'adrift';
  if (x.stun > 0) return 'dark, restarting';
  if (x.back === 'supply') return x.state === 'move' ? 'low, going back' : x.supply < Rules.stats(s, x).supply * 0.98 ? 'refilling' : 'waiting';
  if (x.back === 'hull') return x.state === 'move' ? 'hurt, going back' : x.hull < Rules.stats(s, x).hull * Config.CAPTAIN.ready ? 'mending' : 'waiting';
  if (x.state === 'move') return x.post && x.post.ship !== undefined ? 'to the rescue' : 'under way';
  for (const w of s.watch.values()) if (w.eyes.some((e) => e.ship === x)) return 'surveying';
  return x.lit ? 'ready' : 'holding';
}
function card() {
  const el = $('card'), f = focus, x = shipOf(sel);
  if (!f) { if (!el.hidden) { el.hidden = true; cardKey = ''; inset(); } return; }
  const parts = [];
  let title, sub, art = null, line = [], acts = [];
  const canSend = x && x.state !== 'adrift';
  if (f.key) {
    const p = placeOf(f.key), q = s.places[f.key], n = q.found, all = p.findings.length, w = s.watch.get(f.key), there = x && x.post && x.post.key === f.key;
    if (q.gone) { choose(null); return; }
    title = n ? p.name : 'Unknown signal';
    sub = n >= all ? `${World.label(p.kind)} · charted` : n ? `${World.label(p.kind)} · ${n} of ${all} charted` : p.dark ? 'Something dark. Send someone to look.' : 'A light with no name. Send someone to look.';
    art = n ? () => plates.placeThumb(p, 44) : null;
    if (n < all) {
      if (w && w.eyes.some((e) => e.ship) && (there || !canSend)) {
        const left = (all - n - q.work) / Math.max(1e-4, w.rate);
        line = [w.lines < p.lines ? h('span', { class: 'bad' }, `${w.lines} of ${p.lines} lines of sight`) : `${w.lines} ${w.lines > 1 ? 'lines' : 'line'} of sight`, ' · ', left > 3600 ? 'hardly moving' : `about ${secs(left)} left`];
      } else if (there) line = [`${x.name} is on its way`];
      else line = canSend ? facts(preview) : [];
      if (canSend && !there) acts.push(btn(`Send ${x.name}`, () => order(sel, { key: f.key }), { kind: 'primary', disabled: !!preview && !preview.ok }));
      const rest = s.ships.filter((o) => o.state !== 'adrift' && o.role !== 'world' && !(o.post && o.post.key === f.key));
      if (rest.length > 1) acts.push(btn('Send all', () => everyone(f.key)));
    } else {
      line = [p.lit === 'station' ? 'Its light reaches ships near it.' : p.lit ? 'Ships steer by it.' : `${all} things on its plate.`];
      if (p.lit === 'station') { const t = Rules.pingWait(s, f.key); acts.push(btn(t ? `Ping ${Math.ceil(t)} s` : 'Ping', () => { if (Rules.ping(s, f.key)) { Feel.play('ping'); cardKey = ''; card(); } }, { kind: t ? '' : 'primary', disabled: !!t, title: 'A long call into the dark: whatever is near answers' })); }
      if (p.kind === 'rogue-planet') { const why = Rules.canWake(s, f.key); line = [why || 'Its core is warm. With engines, it could fly.']; acts.push(btn('Wake it', () => { const v = Rules.wake(s, f.key); if (v) { Feel.play('joined'); chart.pulse(v.x, v.y, '#ffd68c', Config.ROLES.world.light); captain(v, `${v.name} is under way. All of it.`); choose({ ship: v.id }); fleet(true); save(); } }, { kind: 'primary', price: Config.WAKE_COST, disabled: !!why })); }
    }
    if (n) acts.push(btn('Plate', () => sheets.plate(f.key), { kind: 'ghost' }));
  } else if (f.ship !== undefined) {
    const o = shipOf(f.ship), R = Config.ROLES[o.role];
    title = o.name; sub = `${R.label} · ${o.captain.name}`; art = () => plates.face(o, 44);
    if (o.state === 'adrift') {
      line = [o.tug ? `A tug reaches it in ${Math.ceil(o.tug)} s` : 'It needs another ship alongside', o.carried ? `, and has ${o.carried} data aboard` : ''];
      const help = canSend && x !== o ? x : s.ships.find((v) => v.state !== 'adrift' && v.role !== 'world');
      if (help) acts.push(btn(`Send ${help.name}`, () => { if (order(help.id, { ship: o.id })) sel = help.id; }, { kind: 'primary', disabled: help.post && help.post.ship === o.id }));
      if (!o.tug) acts.push(btn('Call a tug', () => { Rules.callTug(s, o.id); Feel.play('tap'); cardKey = ''; card(); }, { title: 'It comes from home, and what is aboard is lost' }));
    } else {
      const st = Rules.stats(s, o), why = Rules.canBeacon(s, o.id);
      line = [`Hull ${Math.ceil(o.hull)}/${Math.round(st.hull)}`, ' · ', o.role === 'world' ? 'a light of its own' : `supplies ${Math.ceil(o.supply)}/${Math.round(st.supply)}`, ' · ', status(o), o.carried ? ` · ${o.carried} data aboard` : ''];
      parts.push(h('div', { class: 's about' }, R.about));
      if (o.role !== 'world') acts.push(btn('Raise a beacon', () => { const b = Rules.beacon(s, o.id); if (b) { chart.pulse(b.x, b.y, '#ffd68c', Config.LIGHT.beacon); choose({ beacon: b.id }); save(); } else Feel.play('no'); }, { kind: why ? '' : 'primary', price: Rules.beaconCost(s), disabled: !!why, title: why }));
      if (o.state === 'move' && !o.back) acts.push(btn('Hold here', () => { Rules.stay(s, o.id); Feel.play('order'); cardKey = ''; card(); }));
      if (!o.lit || (o.post && o.post.key)) acts.push(btn('Come back', () => { Rules.recall(s, o.id); Feel.play('order'); cardKey = ''; card(); save(); }));
    }
  } else if (f.beacon !== undefined) {
    const b = s.beacons.find((v) => v.id === f.beacon);
    title = 'Beacon'; sub = 'A light, and a pair of eyes'; line = [b.flare > 0 ? `Flaring for ${Math.ceil(b.flare)} s` : 'A flare throws its light much further for a while.'];
    acts.push(btn(b.wait > 0 ? `Flare ${Math.ceil(b.wait)} s` : 'Flare', () => { if (Rules.flare(s, b.id)) { Feel.play('lit'); cardKey = ''; card(); } }, { kind: b.wait > 0 ? '' : 'primary', disabled: b.wait > 0 }));
  } else {
    title = 'Open space'; sub = preview && preview.target ? `In sight of ${nameOf(preview.target)}` : 'Nothing known in sight of here'; line = facts(preview);
    if (canSend) acts.push(btn(`Hold ${x.name} here`, () => order(sel, { x: f.x, y: f.y }), { kind: 'primary', disabled: !!preview && !preview.ok }));
  }
  // Rebuilt only when something on it reads differently, so a press is never lost to a redraw.
  const text = (n) => (n && n.textContent !== undefined ? `${n.textContent}${n.className}${n.disabled}` : String(n));
  const key = [title, sub, ...line.map(text), ...acts.map(text)].join('|');
  if (key === cardKey) return;
  const frame = `${title}|${sub}|${acts.map(text).join('|')}`;
  if (!el.hidden && el.dataset.frame === frame && cardKey) el.querySelector('.facts').replaceChildren(...line);
  else {
    el.dataset.frame = frame;
    el.replaceChildren(h('div', { class: 'top' }, art ? art() : null, h('div', {}, h('div', { class: 't' }, title), h('div', { class: 's' }, sub))), ...parts, h('div', { class: 'facts' }, line), h('div', { class: 'acts' }, acts),
      h('button', { class: 'ui-iconbtn shut', type: 'button', 'aria-label': 'Close', onclick: () => choose(null) }, '×'));
  }
  cardKey = key;
  if (el.hidden) { el.hidden = false; }
  inset();
}

// ---------- The fleet along the bottom ----------
const chips = new Map();
function fleet(rebuild = false) {
  const box = $('fleet');
  if (rebuild || chips.size !== s.ships.length) {
    chips.clear();
    box.replaceChildren(...s.ships.map((x) => {
      const hull = h('i'), sup = h('i'), st = h('span', { class: 'st' });
      const el = h('button', { class: 'px-ship', type: 'button', onclick: () => { Feel.play('tap'); const again = focus && focus.ship === x.id; if (focus && focus.ship === undefined && focus.beacon === undefined && x.state !== 'adrift' && sel !== x.id) { sel = x.id; preview = null; previewAt = 0; cardKey = ''; fleet(); card(); } else if (again) choose({ ship: x.id }, true); else choose({ ship: x.id }); } },
        plates.shipThumb(x, 34), h('span', { class: 'n' }, x.name), h('span', { class: 'bar', title: 'Hull' }, hull), h('span', { class: 'bar sup', title: 'Supplies' }, sup), st);
      chips.set(x.id, { el, hull, sup, st, was: '' });
      return el;
    }));
  }
  for (const x of s.ships) {
    const c = chips.get(x.id), st = Rules.stats(s, x), a = Math.max(0, Math.round((x.hull / st.hull) * 40) / 40), b = Math.max(0, Math.round((x.supply / st.supply) * 40) / 40), text = status(x), key = `${a}${b}${text}${sel === x.id}`;
    if (c.was === key) continue;
    c.was = key;
    c.hull.style.setProperty('--f', a); c.sup.style.setProperty('--f', b);
    c.hull.parentNode.classList.toggle('low', a < 0.4); c.sup.parentNode.classList.toggle('low', b < 0.25);
    c.st.textContent = text;
    c.el.setAttribute('aria-pressed', String(sel === x.id));
    c.el.classList.toggle('trouble', x.state === 'adrift');
    c.el.classList.toggle('idle', text === 'ready' || text === 'holding');
  }
}

let headKey = '';
function head() {
  const g = Rules.goal(s), m = `${(Rules.mapped(s) * 100).toFixed(1)}%`, up = Object.keys(Config.UPGRADES).some((id) => { const c = Rules.cost(s, id); return c !== null && c <= s.data; });
  const key = `${Math.round(s.data)}${m}${g ? g.id + g.n : ''}${up}${chart.k > chart.out * 1.6}`;
  if (key === headKey) return;
  headKey = key;
  $('data').textContent = Sheets.fmt(s.data); $('seen').textContent = m;
  $('goal').hidden = !g;
  if (g) $('goal').replaceChildren(h('b', {}, g.title), h('span', {}, g.text), g.of > 1 ? h('span', { class: 'num' }, `${g.n}/${g.of}`) : '');
  $('nav-yard').classList.toggle('new', up);
  $('nav-view').textContent = chart.k > chart.out * 1.6 ? 'Galaxy' : 'Fleet';
}
function inset() { chart.inset(playing ? $('head').offsetHeight - 10 : 0, playing ? $('foot').offsetHeight : 0); }

$('menu').onclick = () => { Feel.play('tap'); sheets.settings(prefs); };
$('goal').onclick = () => { Feel.play('tap'); sheets.log(); };
$('nav-atlas').onclick = () => { Feel.play('tap'); sheets.atlas(); };
$('nav-yard').onclick = () => { Feel.play('tap'); sheets.yard(); };
$('nav-log').onclick = () => { Feel.play('tap'); sheets.log(); };
$('nav-view').onclick = () => { Feel.play('tap'); if (chart.k > chart.out * 1.6) chart.fit(); else chart.go(shipOf(sel) || s.W.home, chart.out * 4); };
$('pace').onclick = () => { pace = pace === 1 ? 3 : 1; $('pace').textContent = `${pace}×`; $('pace').classList.toggle('fast', pace > 1); Feel.play('tap'); };

// ---------- Touch, mouse, keys ----------
// One finger pans, two pinch; a tap chooses; a drag that starts on the chosen ship lays a course and tries it out.
const fingers = new Map();
let moved = false, spread = 0;
canvas.addEventListener('pointerdown', (e) => {
  if (!playing || e.button) return;
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* gone already */ }
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  if (fingers.size === 1) {
    moved = false;
    const at = chart.pick(e.clientX, e.clientY), x = at && at.ship !== undefined ? shipOf(at.ship) : null;
    drag = x && x.id === sel && x.state !== 'adrift' ? { id: x.id } : null;
  } else { drag = null; preview = null; spread = 0; moved = true; }
});
canvas.addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId);
  if (!f) return;
  const dx = e.clientX - f.x, dy = e.clientY - f.y;
  f.x = e.clientX; f.y = e.clientY;
  if (!moved && Math.hypot(f.x - f.x0, f.y - f.y0) < 9) return;
  if (fingers.size === 1) {
    if (drag) { if (!moved) { moved = true; focus = null; card(); } drag.at = target(f.x, f.y); previewAt = 0; } else chart.pan(moved ? dx : f.x - f.x0, moved ? dy : f.y - f.y0);
    moved = true;
  } else if (fingers.size === 2) {
    const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    chart.pan(dx / 2, dy / 2);
    if (spread) chart.zoom(d / spread, (a.x + b.x) / 2, (a.y + b.y) / 2);
    spread = d;
  }
});
// Where a dragged course ends: a place near the finger that still wants looking at, a ship adrift, or just there.
function target(x, y) {
  const at = chart.pick(x, y);
  if (at && at.ship !== undefined && at.ship !== drag.id && shipOf(at.ship).state === 'adrift') return { ship: at.ship };
  return chart.toWorld(x, y);
}
function release(e) {
  const f = fingers.get(e.pointerId);
  if (!f) return;
  fingers.delete(e.pointerId);
  spread = 0;
  if (fingers.size) return;
  if (drag && drag.at) {
    const id = drag.id, post = drag.at, back = Math.hypot(f.x - f.x0, f.y - f.y0) < 26;
    drag = null; preview = null;
    if (e.type !== 'pointercancel' && !back) order(id, post);
    return;
  }
  drag = null;
  if (moved || e.type === 'pointercancel') return;
  const at = chart.pick(e.clientX, e.clientY);
  Feel.play('tap');
  if (at) choose(at); else if (focus && (focus.x === undefined || !shipOf(sel))) choose(null); else choose(chart.toWorld(e.clientX, e.clientY));
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (playing) chart.zoom(Math.exp(-e.deltaY * 0.0014), e.clientX, e.clientY); }, { passive: false });
addEventListener('keydown', (e) => {
  if (!playing || sheets.isOpen || e.metaKey || e.ctrlKey) return;
  const n = Number(e.key);
  if (n >= 1 && s.ships[n - 1]) { const on = focus && focus.ship === undefined; if (on) { sel = s.ships[n - 1].id; previewAt = 0; cardKey = ''; } else choose({ ship: s.ships[n - 1].id }); } else if (e.key === 'Escape') choose(null);
  else if (e.key === ' ' && document.activeElement === document.body) { e.preventDefault(); $('pace').click(); }
});
for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, () => Feel.unlock(), { capture: true });
addEventListener('resize', () => { chart.resize(); inset(); if (!playing) chart.fit(); });

// ---------- The loop ----------
let last = 0, slow = 0, saved = 0;
function loop(now) {
  const dt = Math.min(0.1, (now - (last || now)) / 1000);
  last = now;
  if (playing) {
    let left = dt * pace;
    while (left > 1e-6) { const d = Math.min(0.1, left); Rules.step(s, d); left -= d; }
    if (s.events.length) events();
  }
  // What a course would mean is worked out a few times a second while it is being considered.
  if (playing && now - previewAt > 160) {
    previewAt = now;
    const x = shipOf(sel), post = drag && drag.at ? drag.at : focus && focus.beacon === undefined && focus.ship === undefined ? postOf(focus) : null;
    const wants = post && x && x.state !== 'adrift' && !(post.key && (Rules.done(s, placeOf(post.key)) || (x.post && x.post.key === post.key)));
    preview = wants ? { ...Rules.preview(s, x.id, post), from: x } : null;
  }
  if (playing && now - slow > 200) { slow = now; head(); fleet(); card(); if (sheets.isOpen) refresh(); }
  if (playing && now - saved > 10000) { saved = now; save(); }
  chart.draw(now, dt, { sel: playing ? sel : null, focus, preview, calm: prefs.calm, bare: !playing });
  requestAnimationFrame(loop);
}
// An open sheet follows the game, but only when what it shows has changed.
let sheetWas = '';
function refresh() { const k = `${s.data}|${Rules.counts(s).found}|${s.ships.length}|${s.goal}`; if (k !== sheetWas) { sheetWas = k; sheets.update(); } }

function play() {
  playing = true;
  $('title').hidden = true; $('head').hidden = false; $('foot').hidden = false;
  fleet(true); head(); inset();
  chart.go(s.W.home, Math.min(0.0011, (canvas.clientWidth * 0.46) / s.homeLight));
  Feel.play('done');
  Store.persist();
  if (kept) {
    const gone = (Date.now() - kept.at) / 1000;
    if (gone > 20) { catchUp(gone); }
    kept = null;
  } else {
    // The nearest thing to look at, chosen already, so the first press is there to be made.
    const near = s.W.places.filter((p) => Rules.known(s, p) === 1 && !p.path && !p.dark).map((p) => ({ p, d: Math.hypot(p.x - s.W.home.x, p.y - s.W.home.y) })).sort((a, b) => a.d - b.d)[0];
    captain(s.ships[0], 'There’s something out there. Shall we go and look? Two of us would see it better.');
    if (near) choose({ key: near.p.key });
  }
  save();
}
function catchUp(gone) {
  const got = Rules.away(s, gone);
  if (got.found) say(`${got.found} thing${got.found > 1 ? 's' : ''} charted, ${got.done} plate${got.done === 1 ? '' : 's'} finished, +${got.data} data`, { title: 'While you were away', big: true, tone: 'good', secs: 9 });
}
// Out of sight, the game stops; back again, the fleet has got on with it.
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); save(); } else if (hiddenAt && playing) { const gone = (Date.now() - hiddenAt) / 1000; hiddenAt = 0; last = 0; if (gone > 20) catchUp(gone); }
});
addEventListener('pagehide', save);

// For trying things from the console, and for the browser checks.
window.PX = { s, Rules, chart, sheets, choose, order, play, get sel() { return sel; }, get focus() { return focus; }, get preview() { return preview; } };

chart.fit();
const c0 = kept ? Rules.counts(s) : null;
Sheets.title($('title'), { saved: c0 ? `${(c0.mapped * 100).toFixed(1)}% seen · ${c0.done} plate${c0.done === 1 ? '' : 's'} · ${s.ships.length} ships` : null, play, fresh: another });
requestAnimationFrame(loop);
