// Parallax's chart (parallax/README.md): the galaxy on one canvas, dark until it is seen, drawn in the Line style.
// Zoomed out it is the whole spiral, zoomed in a system's planets go round and the ships have their shapes.
//
//   Chart.create(canvas, s, plates) -> chart
//     chart.draw(now, dt, { sel, focus, preview, calm })   sel: a ship's id; focus: { key } | { ship } | { beacon } | { x, y };
//                                    preview: Rules.preview's answer with `from` (a ship), drawn as the course to come
//     chart.pick(x, y, { ships }) -> { ship } | { key } | { beacon } | null      what is under a point of the screen
//     chart.toWorld(x, y), chart.toScreen(x, y)
//     chart.go({ x, y }, zoom?), chart.fit()       ease there; zoom: px per world unit; fit: the whole galaxy
//     chart.pan(dx, dy), chart.zoom(k, x, y)       at once, round a point of the screen
//     chart.inset(top, bottom), chart.resize(), chart.pulse(x, y, color, r?)   r in world units: a ring going out
//     chart.k, chart.near (a zoom to look at one place with)
// ES module (`Chart`); needs a browser.

import { Display } from '../../src/core/display.js';
import { TAU, clamp, dist, lerp, smoothstep } from '../../src/core/math.js';
import { mulberry32 } from '../../src/core/rng.js';
import { Theme } from '../../src/core/theme.js';
import { Config } from './config.js';
import { Rules } from './rules.js';

const Chart = (() => {
  const INK = '125, 249, 255', LAMP = '255, 214, 140', RED = '255, 90, 110', CHALK = '#e9eef2', AMBER = '#ffcf5a', DIM = 'rgba(160, 178, 210, 0.85)';
  const STAR = { M: '#ffb08a', K: '#ffd27a', G: '#fff1c4', A: '#e6eeff', B: '#a8c8ff' };
  const { GRID, SPAN } = Config, GLOW = 420;

  function create(canvas, s, plates) {
    const ctx = canvas.getContext('2d', { alpha: false }), W0 = s.W, R = W0.R;
    let W = 1, H = 1, dpr = 1, top = 0, bottom = 0, now = 0;
    const cam = { x: W0.home.x, y: W0.home.y, k: 0.0006 }, want = { ...cam };
    const pulses = [];
    const specks = (() => { const r = mulberry32(7919); return Array.from({ length: 150 }, () => ({ x: r(), y: r(), a: 0.1 + r() * 0.35, s: r() < 0.1 ? 1.5 : 0.9, d: 0.02 + r() * 0.1 })); })();

    const midY = () => top + (H - top - bottom) / 2;
    const toScreen = (x, y) => ({ x: W / 2 + (x - cam.x) * cam.k, y: midY() + (y - cam.y) * cam.k });
    const toWorld = (x, y) => ({ x: cam.x + (x - W / 2) / cam.k, y: cam.y + (y - midY()) / cam.k });
    const out = () => Math.min(W, H - top - bottom) / (2 * R * 1.12), limits = () => [out() * 0.7, 0.0052];

    function resize() {
      dpr = Display.dpr(); W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    function go(at, k) { want.x = at.x; want.y = at.y; if (k) want.k = clamp(k, ...limits()); }
    const fit = () => go({ x: 0, y: 0 }, out());
    function hold() { want.x = clamp(want.x, -R * 1.5, R * 1.5); want.y = clamp(want.y, -R * 1.5, R * 1.5); }
    function pan(dx, dy) { want.x = cam.x -= dx / cam.k; want.y = cam.y -= dy / cam.k; want.k = cam.k; hold(); }
    function zoom(f, x, y) {
      const at = toWorld(x, y), k = clamp(cam.k * f, ...limits());
      cam.k = want.k = k;
      cam.x = want.x = at.x - (x - W / 2) / k; cam.y = want.y = at.y - (y - midY()) / k;
      hold();
    }

    // ---------- The galaxy's glow, and the part of it that has been seen ----------
    let glow = null, seen = null, seenOf = -1;
    function layers() {
      if (!glow) {
        glow = document.createElement('canvas'); glow.width = glow.height = GLOW;
        const g = glow.getContext('2d'), img = g.createImageData(GLOW, GLOW), F = W0.galaxy.space;
        for (let j = 0; j < GLOW; j++) for (let i = 0; i < GLOW; i++) {
          const x = ((i + 0.5) / GLOW * 2 - 1) * SPAN * R, y = ((j + 0.5) / GLOW * 2 - 1) * SPAN * R, o = (j * GLOW + i) * 4;
          const d = Math.min(1.4, W0.galaxy.shape.density(x, y)), dust = F.dustAt(x, y), warm = Math.exp(-((Math.hypot(x, y) / (0.3 * R)) ** 2));
          img.data[o] = 130 + 120 * warm; img.data[o + 1] = 160 + 50 * warm; img.data[o + 2] = 255 - 120 * warm;
          img.data[o + 3] = Math.round(Math.min(1, d * 0.6) * (1 - 0.7 * dust) * 255);
        }
        g.putImageData(img, 0, 0);
      }
      // Drawn again when more has been seen, a few times a second at most.
      if (!seen || (s._rev !== seenOf && now - seen.at > 300)) {
        const mask = document.createElement('canvas'); mask.width = mask.height = GRID;
        const g = mask.getContext('2d'), img = g.createImageData(GRID, GRID);
        for (let i = 0; i < s.grid.length; i++) img.data[i * 4 + 3] = s.grid[i] ? 255 : 0;
        g.putImageData(img, 0, 0);
        seen ||= document.createElement('canvas'); seen.width = seen.height = GLOW; seen.at = now;
        const q = seen.getContext('2d');
        // Faint ink under everything seen, so the seen part reads even where there are no stars.
        q.fillStyle = `rgba(${INK}, 0.045)`; q.fillRect(0, 0, GLOW, GLOW);
        q.drawImage(glow, 0, 0);
        q.globalCompositeOperation = 'destination-in'; q.imageSmoothingEnabled = true;
        q.drawImage(mask, 0, 0, GLOW, GLOW);
        q.globalCompositeOperation = 'source-over';
        seenOf = s._rev;
      }
      return [glow, seen];
    }

    // ---------- Light: each one's glow, and the outline of all of them together ----------
    let halo = null;
    function lamp() {
      if (halo) return halo;
      halo = document.createElement('canvas'); halo.width = halo.height = 256;
      const g = halo.getContext('2d'), f = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      f.addColorStop(0, `rgba(${LAMP}, 0.2)`); f.addColorStop(0.6, `rgba(${LAMP}, 0.08)`); f.addColorStop(1, `rgba(${LAMP}, 0.03)`);
      g.fillStyle = f; g.beginPath(); g.arc(128, 128, 128, 0, TAU); g.fill();
      return halo;
    }
    function drawLights(L) {
      for (const l of L) { const p = toScreen(l.x, l.y), r = l.r * cam.k; if (p.x + r > 0 && p.y + r > 0 && p.x - r < W && p.y - r < H) ctx.drawImage(lamp(), p.x - r, p.y - r, r * 2, r * 2); }
      ctx.strokeStyle = `rgba(${LAMP}, 0.5)`; ctx.lineWidth = 1;
      ctx.beginPath();
      for (const l of L) {
        const p = toScreen(l.x, l.y), r = l.r * cam.k, n = 96, near = L.filter((o) => o !== l && dist(o, l) < o.r + l.r);
        if (p.x + r < 0 || p.y + r < 0 || p.x - r > W || p.y - r > H) continue;
        let on = false;
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * TAU, x = l.x + Math.cos(a) * l.r, y = l.y + Math.sin(a) * l.r;
          if (near.some((o) => (o.x - x) ** 2 + (o.y - y) ** 2 < o.r * o.r)) { on = false; continue; }
          const q = toScreen(x, y);
          if (on) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y);
          on = true;
        }
      }
      ctx.stroke();
      // The network: a line between every two fixed lights that reach each other.
      const F = L.filter((l) => !l.ship);
      ctx.strokeStyle = `rgba(${LAMP}, 0.2)`;
      ctx.beginPath();
      F.forEach((a, i) => { for (let j = 0; j < i; j++) { const b = F[j]; if (dist(a, b) < Math.max(a.r, b.r) * 1.25) { const p = toScreen(a.x, a.y), q = toScreen(b.x, b.y); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); } } });
      ctx.stroke();
    }

    // ---------- Dangers that are on the chart ----------
    const ring = (p, r, dash) => { ctx.setLineDash(dash || []); ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0, r), 0, TAU); ctx.stroke(); ctx.setLineDash([]); };
    function drawDanger(o, p) {
      const D = o.danger, r = D.r * cam.k;
      if (p.x + r < 0 || p.y + r < 0 || p.x - r > W || p.y - r > H || r < 3) return;
      ctx.lineWidth = 1; ctx.strokeStyle = `rgba(${RED}, 0.5)`;
      ring(p, r, [2, 5]);
      if (D.type === 'gravity' || D.type === 'wind') {
        for (let i = 0; i < 4; i++) { const u = ((now / 5000 + i / 4) % 1), k = D.type === 'gravity' ? 1 - u : u; ctx.strokeStyle = `rgba(${RED}, ${0.4 * Math.sin(u * Math.PI)})`; ring(p, r * k); }
      } else if (D.type === 'beam') {
        const a = Rules.beamAngle(o, s.t);
        ctx.fillStyle = `rgba(${RED}, 0.16)`; ctx.strokeStyle = `rgba(${RED}, 0.7)`;
        for (const b of [a, a + Math.PI]) { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, r, b - D.width, b + D.width); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      } else if (D.type === 'pulse') {
        const u = Rules.pulseAt(o, s.t);
        if (u.front) { ctx.lineWidth = 2.5; ctx.strokeStyle = `rgba(${RED}, 0.95)`; ring(p, u.front * cam.k); ctx.lineWidth = 1; }
        // How long until the next: the ring closes as it comes.
        ctx.strokeStyle = `rgba(${RED}, 0.8)`; ctx.beginPath(); ctx.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - u.in / D.period)); ctx.stroke();
        if (r > 26) { ctx.fillStyle = `rgba(${RED}, 0.95)`; ctx.font = Theme.font(11); ctx.textAlign = 'center'; ctx.fillText(u.front ? 'NOW' : `${Math.ceil(u.in)} s`, p.x, p.y - r - 6); }
      } else {
        // Radiation, debris, dust and silence: hatched, as the art shades things.
        ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.clip();
        ctx.strokeStyle = `rgba(${D.type === 'dust' ? '160, 136, 112' : D.type === 'silence' ? '200, 106, 216' : RED}, 0.22)`;
        ctx.beginPath();
        const step = D.type === 'radiation' ? 7 : 11;
        for (let i = -r * 2; i < r * 2; i += step) { ctx.moveTo(p.x + i - r, p.y + r); ctx.lineTo(p.x + i + r, p.y - r); }
        ctx.stroke(); ctx.restore();
      }
    }

    // ---------- Places ----------
    let shown = [];
    const boxes = [];
    // A label, left out where it would cover another.
    function name(text, x, y, color, px = 10, must = false) {
      ctx.font = Theme.font(px); ctx.textAlign = 'center';
      const half = ctx.measureText(text).width / 2 + 3, b = [x - half, y - px, x + half, y + 3];
      if (!must && boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return;
      boxes.push(b);
      ctx.fillStyle = color; ctx.fillText(text, x, y);
    }
    function drawPlace(o, p, focus) {
      const q = s.places[o.key], n = Rules.known(s, o), k = cam.k;
      const near = n === 1 && !Rules.litAt(s, o.x, o.y) ? 0.6 : 1;
      let r = 5;
      if (n === 1) {
        // A signal: a light with no name yet.
        const b = 0.65 + 0.35 * Math.sin(now / 500 + o.seed);
        ctx.strokeStyle = `rgba(${INK}, ${near * b})`; ctx.lineWidth = 1.2;
        const d = 4.5;
        ctx.beginPath(); ctx.moveTo(p.x, p.y - d); ctx.lineTo(p.x + d, p.y); ctx.lineTo(p.x, p.y + d); ctx.lineTo(p.x - d, p.y); ctx.closePath(); ctx.stroke();
        ctx.fillStyle = `rgba(${INK}, ${near * b})`; ctx.fillRect(p.x - 0.8, p.y - 0.8, 1.6, 1.6);
      } else if (o.kind === 'system') r = drawSystem(o, p, q.found);
      else {
        const big = 2 * o.r * k * 1.14, small = clamp(k * 26000, 16, 46), S = Math.max(small, big), art = plates.place(o, S);
        if (art) { ctx.globalAlpha = n === 3 ? 1 : 0.65; ctx.drawImage(art, p.x - S / 2, p.y - S / 2, S, S); ctx.globalAlpha = 1; } else { ctx.strokeStyle = `rgba(${INK}, 0.7)`; ring(p, 4); }
        r = S / 2;
      }
      if (n === 2 || (n === 1 && s.watch.has(o.key))) {
        // How much of it has been charted: a segment for each thing there is to find.
        const R1 = r + 6, m = o.findings.length, gap = Math.min(0.12, 1.2 / m);
        ctx.lineWidth = 2;
        for (let i = 0; i < m; i++) {
          const a = -Math.PI / 2 + (i / m) * TAU, b = a + TAU / m - gap, f = i < q.found ? 1 : i === q.found ? Math.min(1, q.work) : 0;
          ctx.strokeStyle = `rgba(${INK}, 0.22)`; ctx.beginPath(); ctx.arc(p.x, p.y, R1, a, b); ctx.stroke();
          if (f) { ctx.strokeStyle = i < q.found ? '#b6ff8a' : AMBER; ctx.beginPath(); ctx.arc(p.x, p.y, R1, a, a + (b - a) * f); ctx.stroke(); }
        }
        ctx.lineWidth = 1;
        r += 6;
      }
      if (focus) { ctx.strokeStyle = CHALK; ctx.lineWidth = 1.2; const a = (now / 5000) % TAU; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.arc(p.x, p.y, r + 7, a, a + TAU); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1; }
      shown.push({ key: o.key, x: p.x, y: p.y, r: Math.max(16, Math.min(r, 60)) });
      if (n > 1 && (focus || k > out() * 2.4 || o === W0.home)) name(o.name.toUpperCase(), p.x, p.y + r + 14, n === 3 ? DIM : `rgba(${INK}, 0.9)`, 10, focus);
      if (s.pings[o.key] && s.pings[o.key].t < Config.PING.secs) { const u = s.pings[o.key].t / Config.PING.secs; ctx.strokeStyle = `rgba(${INK}, ${1 - u * 0.8})`; ctx.lineWidth = 1.5; ring(p, Config.PING.r * u * k); ctx.lineWidth = 1; }
    }
    // A system: its star alone from afar; its orbits and whatever has been found on them as the view comes in.
    function drawSystem(o, p, found) {
      const sys = W0.galaxy.systems[o.system], k = cam.k, open = smoothstep(22, 60, o.r * k), F = o.findings, col = STAR[sys.star.cls];
      const S = clamp(o.r * k * 0.75, 15, 90), art = plates.place(o, 60);
      if (art) ctx.drawImage(art, p.x - S / 2, p.y - S / 2, S, S); else { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, TAU); ctx.fill(); }
      if (open < 0.02) return Math.max(6, S * 0.34);
      ctx.globalAlpha = open;
      const at = new Map(), t = s.t;
      for (const f of F) {
        if (f.k !== 'planet') continue;
        const b = f.ref, R1 = b.orbit * k * 1.1, has = f.id < found;
        ctx.strokeStyle = `rgba(${INK}, ${has ? 0.28 : 0.12})`; ring(p, R1, has ? null : [2, 5]);
        if (!has) continue;
        const a = b.angle + (TAU * t) / (b.period * 0.35), x = p.x + Math.cos(a) * R1, y = p.y + Math.sin(a) * R1, d = clamp(b.r * k * 22, 7, 26) * (b.ring ? 1.8 : 1), img = plates.thing(o, f);
        at.set(b.id, { x, y, d, n: 0 });
        if (img) ctx.drawImage(img, x - d / 2, y - d / 2, d, d);
      }
      for (const f of F) {
        if (f.id >= found || (f.k !== 'moon' && f.k !== 'station')) continue;
        const h = f.k === 'moon' ? at.get(f.ref.parent) : f.ref.planet !== undefined ? at.get(f.ref.planet) : null;
        const d = f.k === 'moon' ? clamp(o.r * k * 0.035, 2.5, 7) : clamp(o.r * k * 0.085, 5, 17);
        let x, y;
        if (h) { h.n++; const a = f.ref.angle + t * 0.12 / h.n, q = h.d * 0.55 + 3 + h.n * d * 0.62; x = h.x + Math.cos(a) * q; y = h.y + Math.sin(a) * q; } else { x = p.x + (f.ref.x - sys.origin.x) * k * 1.1; y = p.y + (f.ref.y - sys.origin.y) * k * 1.1; }
        const img = plates.thing(o, f);
        if (img) ctx.drawImage(img, x - d / 2, y - d / 2, d, d);
      }
      ctx.globalAlpha = 1;
      return lerp(Math.max(6, S * 0.34), o.r * k, open);
    }

    // ---------- Lines of sight: the picture the game is named for ----------
    function drawWatch(w, calm) {
      const at = toScreen(w.at.x, w.at.y), sight = (e) => toScreen(e.x, e.y);
      if (w.pair) {
        // The two that see it from furthest apart, and the ground between them.
        const [a, b] = w.pair.map(sight);
        ctx.save();
        ctx.beginPath(); ctx.moveTo(at.x, at.y); ctx.lineTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.closePath();
        ctx.fillStyle = `rgba(${INK}, ${0.02 + 0.07 * w.q})`; ctx.fill();
        ctx.restore();
        ctx.strokeStyle = `rgba(${INK}, 0.25)`; ctx.setLineDash([2, 4]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
      }
      for (const e of w.eyes) {
        const p = sight(e), strong = w.pair && w.pair.includes(e);
        ctx.strokeStyle = `rgba(${e.ship ? INK : LAMP}, ${strong ? 0.75 : 0.35})`; ctx.lineWidth = strong ? 1.2 : 0.8;
        ctx.setLineDash([7, 5]); ctx.lineDashOffset = calm ? 0 : (now / 40) % 12;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(at.x, at.y); ctx.stroke();
      }
      ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.lineWidth = 1;
      if (w.pair) angle(at, ...w.pair.map(sight), w.q);
    }
    // The angle between two lines at a place, written beside it.
    function angle(at, a, b, q) {
      let a0 = Math.atan2(a.y - at.y, a.x - at.x), d = Math.atan2(b.y - at.y, b.x - at.x) - a0;
      while (d > Math.PI) d -= TAU;
      while (d < -Math.PI) d += TAU;
      if (d < 0) { a0 += d; d = -d; }
      const r = clamp(Math.min(Math.hypot(a.x - at.x, a.y - at.y), Math.hypot(b.x - at.x, b.y - at.y)) * 0.4, 14, 44), good = q > 0.8 ? '#b6ff8a' : q > 0.45 ? AMBER : `rgb(${RED})`;
      ctx.strokeStyle = good; ctx.beginPath(); ctx.arc(at.x, at.y, r, a0, a0 + d); ctx.stroke();
      const m = a0 + d / 2, x = at.x + Math.cos(m) * (r + 16), y = at.y + Math.sin(m) * (r + 13) + 4;
      ctx.font = Theme.font(11); ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = Theme.color.bg;
      const text = `${Math.round((d * 180) / Math.PI)}°`;
      ctx.strokeText(text, x, y); ctx.fillStyle = good; ctx.fillText(text, x, y); ctx.lineWidth = 1;
    }

    // ---------- Ships ----------
    const SIZE = () => clamp(cam.k * 30000, 20, 46);
    // Where each ship is drawn: ships on top of each other are fanned out, so each can be tapped.
    function spread() {
      const spots = [];
      for (const x of s.ships) {
        const p = toScreen(x.x, x.y), d = SIZE() * 0.8;
        for (let i = 0; i < 8 && spots.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < d * 0.8); i++) { const a = x.id * 2.4 + i; p.x += Math.cos(a) * d * 0.6; p.y += Math.sin(a) * d * 0.6; }
        spots.push({ ...p, ship: x });
      }
      return spots;
    }
    function drawShip(x, p, sel, focus, named = true) {
      const S = x.role === 'world' ? Math.max(38, SIZE() * 1.5) : SIZE(), st = Rules.stats(s, x), adrift = x.state === 'adrift', art = plates.ship(x);
      if (x.route.length) {
        ctx.strokeStyle = x.back ? `rgba(${LAMP}, 0.7)` : `rgba(${INK}, 0.6)`; ctx.setLineDash([3, 5]);
        ctx.beginPath(); ctx.moveTo(p.x, p.y);
        for (const q of x.route) { const e = toScreen(q.x, q.y); ctx.lineTo(e.x, e.y); }
        ctx.stroke(); ctx.setLineDash([]);
        const e = toScreen(x.route[x.route.length - 1].x, x.route[x.route.length - 1].y);
        ring(e, 3);
      }
      const aura = Config.ROLES[x.role].aura;
      if (aura && !Config.ROLES[x.role].light && (sel || focus)) { ctx.strokeStyle = 'rgba(182, 255, 138, 0.45)'; ring(p, aura * cam.k, [2, 4]); }
      ctx.save(); ctx.translate(p.x, p.y);
      if (adrift) ctx.globalAlpha = 0.55 + 0.35 * Math.sin(now / 250);
      ctx.fillStyle = 'rgba(5, 6, 10, 0.6)'; ctx.beginPath(); ctx.arc(0, 0, S * 0.5, 0, TAU); ctx.fill();
      if (x.role !== 'world') ctx.rotate(adrift ? now / 3000 : x.dir);
      if (art) ctx.drawImage(art, -S / 2, -S / 2, S, S);
      if (x.state === 'move' && x.role !== 'world') { const f = S * (0.2 + 0.12 * Math.sin(now / 60 + x.id)); ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-S * 0.44, -2); ctx.lineTo(-S * 0.44 - f, 0); ctx.lineTo(-S * 0.44, 2); ctx.stroke(); ctx.lineWidth = 1; }
      ctx.restore();
      // Hull to the left, supplies to the right, only once either is short.
      const h = x.hull / st.hull, u = x.supply / st.supply;
      if (!adrift && (h < 0.98 || u < 0.98)) {
        const r = S * 0.5 + 3, bar = (f, side, col) => { ctx.strokeStyle = 'rgba(120, 130, 150, 0.35)'; ctx.lineWidth = 2; const a = side > 0 ? -0.7 : Math.PI - 0.7; ctx.beginPath(); ctx.arc(p.x, p.y, r, a, a + 1.4); ctx.stroke(); ctx.strokeStyle = col; ctx.beginPath(); if (side > 0) ctx.arc(p.x, p.y, r, 0.7 - 1.4 * f, 0.7); else ctx.arc(p.x, p.y, r, Math.PI - 0.7, Math.PI - 0.7 + 1.4 * f); ctx.stroke(); };
        bar(clamp(h, 0, 1), -1, h < 0.4 ? `rgb(${RED})` : '#b6ff8a'); bar(clamp(u, 0, 1), 1, u < 0.3 ? `rgb(${RED})` : AMBER); ctx.lineWidth = 1;
      }
      if (sel) { ctx.strokeStyle = AMBER; ctx.lineWidth = 1.4; ring(p, S * 0.5 + 8, [4, 4]); ctx.lineWidth = 1; }
      if (adrift) { ctx.strokeStyle = `rgb(${RED})`; const u2 = (now / 1600) % 1; ctx.globalAlpha = 1 - u2; ring(p, S * 0.5 + u2 * 30); ctx.globalAlpha = 1; }
      if (named || adrift) name(adrift ? `${x.name} · ADRIFT` : x.name, p.x, p.y - S * 0.5 - (sel ? 13 : 8), adrift ? `rgb(${RED})` : sel ? AMBER : CHALK, 11, sel);
      shown.push({ ship: x.id, x: p.x, y: p.y, r: Math.max(22, S * 0.6) });
    }

    function drawPreview(pv) {
      const c = pv.ok ? AMBER : `rgb(${RED})`, a = toScreen(pv.from.x, pv.from.y), e = toScreen(pv.x, pv.y);
      ctx.strokeStyle = c; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); for (const q of pv.route) { const p = toScreen(q.x, q.y); ctx.lineTo(p.x, p.y); } ctx.stroke();
      ctx.setLineDash([]); ring(e, 6); ctx.beginPath(); ctx.moveTo(e.x - 9, e.y); ctx.lineTo(e.x + 9, e.y); ctx.moveTo(e.x, e.y - 9); ctx.lineTo(e.x, e.y + 9); ctx.stroke();
      ctx.lineWidth = 1;
      if (pv.target) {
        const at = Rules.posOf(s, pv.target), t = toScreen(at.x, at.y), others = Rules.watchers(s, at, pv.from.id);
        ctx.strokeStyle = 'rgba(255, 207, 90, 0.6)'; ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(t.x, t.y); ctx.stroke();
        const best = others.reduce((m, o) => { const v = Rules.angleAt(at, pv, o); return !m || v > m.v ? { v, o } : m; }, null);
        if (best) { const o = toScreen(best.o.x, best.o.y); ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(t.x, t.y); ctx.stroke(); ctx.setLineDash([]); angle(t, e, o, best.v); }
      }
    }

    // ---------- A frame ----------
    function draw(at, dt, { sel = null, focus = null, preview = null, calm = false, bare = false } = {}) {
      now = at;
      plates.frame();
      const e = 1 - Math.exp(-dt * 6), k1 = cam.k * (want.k / cam.k) ** e, ox = (want.x - cam.x) * cam.k * (1 - e), oy = (want.y - cam.y) * cam.k * (1 - e);
      cam.k = k1; cam.x = want.x - ox / k1; cam.y = want.y - oy / k1;
      shown = []; boxes.length = 0;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = Theme.color.bg; ctx.fillRect(0, 0, W, H);
      // Specks at different depths, that move less the further off they are.
      const m = (v, n) => ((v % n) + n) % n;
      for (const q of specks) { ctx.fillStyle = `rgba(233, 238, 242, ${q.a})`; ctx.fillRect(m(q.x * W - cam.x * 0.0006 * q.d, W), m(q.y * H - cam.y * 0.0006 * q.d, H), q.s, q.s); }
      const [all, lit] = layers(), o = toScreen(-SPAN * R, -SPAN * R), size = 2 * SPAN * R * cam.k, fade = 1 - 0.55 * smoothstep(out() * 3, 0.004, cam.k);
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = 0.17; ctx.drawImage(all, o.x, o.y, size, size);
      ctx.globalAlpha = 0.85 * fade; ctx.drawImage(lit, o.x, o.y, size, size);
      ctx.globalAlpha = 1;

      const L = Rules.lights(s);
      drawLights(L);
      const list = [];
      for (const pl of W0.places) {
        const q = s.places[pl.key];
        if ((!q.known && !q.found) || q.gone) continue;
        const w = Rules.posOf(s, pl), p = toScreen(w.x, w.y), r = Math.max(90, (pl.danger ? pl.danger.r : pl.r) * cam.k);
        if (p.x < -r || p.y < -r || p.x > W + r || p.y > H + r) continue;
        list.push([pl, p]);
      }
      for (const [pl, p] of list) if (Rules.feared(s, pl)) drawDanger(pl, p);
      list.sort((a, b) => b[0].r - a[0].r); // the wide ones under what is inside them
      const isFocus = (pl) => focus && focus.key === pl.key;
      for (const [pl, p] of list) if (isFocus(pl)) drawPlace(pl, p, true);
      for (const [pl, p] of list) if (!isFocus(pl)) drawPlace(pl, p, false);
      for (const w of s.watch.values()) drawWatch(w, calm);
      for (const b of s.beacons) {
        const p = toScreen(b.x, b.y), on = focus && focus.beacon === b.id, r = 5 + (b.flare > 0 ? 2 * Math.sin(now / 90) : 0);
        ctx.strokeStyle = `rgb(${LAMP})`; ctx.fillStyle = Theme.color.bg; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(p.x, p.y - r - 2); ctx.lineTo(p.x + r, p.y + r); ctx.lineTo(p.x - r, p.y + r); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + now / 9000; ctx.moveTo(p.x + Math.cos(a) * (r + 5), p.y + Math.sin(a) * (r + 5)); ctx.lineTo(p.x + Math.cos(a) * (r + 8), p.y + Math.sin(a) * (r + 8)); } ctx.stroke();
        if (on) { ctx.strokeStyle = CHALK; ring(p, r + 13, [4, 4]); }
        ctx.lineWidth = 1;
        shown.push({ beacon: b.id, x: p.x, y: p.y, r: 16 });
      }
      if (focus && focus.x !== undefined && !preview) { const p = toScreen(focus.x, focus.y); ctx.strokeStyle = AMBER; ring(p, 7, [2, 3]); }
      if (preview) drawPreview(preview);
      if (!bare) {
        const spots = spread();
        // The chosen ship's name comes first: one right beside it goes without, and seen from far out so do all the others.
        const c = spots.find((q) => q.ship.id === sel), far = cam.k < out() * 1.6;
        for (const q of spots) if (q !== c) drawShip(q.ship, q, false, focus && focus.ship === q.ship.id, !far && !(c && Math.abs(c.x - q.x) < 60 && Math.abs(c.y - q.y) < 26));
        if (c) drawShip(c.ship, c, true, false);
      }
      for (let i = pulses.length - 1; i >= 0; i--) {
        const q = pulses[i], u = (now - q.at) / 1400;
        if (u >= 1) { pulses.splice(i, 1); continue; }
        const p = toScreen(q.x, q.y); ctx.strokeStyle = q.color; ctx.globalAlpha = 1 - u; ctx.lineWidth = 2; ring(p, q.r ? q.r * cam.k * Math.min(1, u * 1.3) : 8 + u * 44); ctx.globalAlpha = 1; ctx.lineWidth = 1;
      }
    }

    // What is under a point: ships before beacons before places, the nearest of each.
    function pick(x, y, { ships = true } = {}) {
      let best = null;
      for (const q of shown) {
        if (q.ship !== undefined && !ships) continue;
        const d = Math.hypot(q.x - x, q.y - y), rank = q.ship !== undefined ? 0 : q.beacon !== undefined ? 1 : 2;
        if (d > q.r + 6) continue;
        const v = rank * 30 + d;
        if (!best || v < best.v) best = { v, q };
      }
      if (!best) return null;
      const { ship, beacon, key } = best.q;
      return ship !== undefined ? { ship } : beacon !== undefined ? { beacon } : { key };
    }
    const pulse = (x, y, color, r) => { if (pulses.length < 12) pulses.push({ x, y, color, r, at: now }); };
    function inset(t, b) { top = t; bottom = b; }

    resize();
    return { draw, pick, toWorld, toScreen, go, fit, pan, zoom, inset, resize, pulse, get k() { return cam.k; }, get out() { return out(); }, near: 0.0013 };
  }

  return { create };
})();

export { Chart };
