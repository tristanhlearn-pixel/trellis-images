// Accurate 2D DualSense (front view + top-edge view) drawn as SVG line art from measured geometry.
// Mirrors the live pad state and highlights target controls.
import { FRONT, FRONT_DASH, EDGE } from './dsgeom.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 571, HF = 378.4, HE = 235.5, GAP = 40;
const pts = (a, dx = 0, dy = 0) => { let s = ''; for (let i = 0; i < a.length; i += 2) s += (a[i] + dx).toFixed(1) + ',' + (a[i + 1] + dy).toFixed(1) + ' '; return s; };
function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
const poly = (a, cls, parent, dy = 0, closed = true) => el(closed ? 'polygon' : 'polyline', { points: pts(a, 0, dy), class: cls }, parent);

// face / stick centers (front view units)
const FACE = { triangle: [462.9, 67.0], circle: [504.8, 108.9], cross: [462.9, 150.9], square: [420.9, 108.9] };
const FR = 18.9;
const STICK = { l: [193.9, 186.7], r: [376.9, 186.7] };
const SPK = [[264.2, 145.3], [274.8, 145.3], [285.4, 145.3], [296.0, 145.3], [306.7, 145.3], [269.5, 154.3], [280.1, 154.3], [290.7, 154.3], [301.3, 154.3]];

// split an edge-view trigger outline into the L2 (back) and L1 (front) parts at the seam line y
function splitTrigger(a, seamY, botY = 150) {
  const top = [], bot = [];
  for (let i = 0; i < a.length; i += 2) { const y = a[i + 1]; if (y <= seamY) top.push(a[i], y); else if (y <= botY) bot.push(a[i], y); }
  return [top, bot];
}

export function createController2D(container, opts = {}) {
  const showEdge = opts.edge !== false;
  const H = showEdge ? HF + GAP + HE : HF;
  const svg = el('svg', { viewBox: `-14 -14 ${W + 28} ${H + 28}`, class: 'ds2d' });
  container.appendChild(svg);
  const parts = {}; // name -> array of groups
  const add = (name, g) => { (parts[name] = parts[name] || []).push(g); return g; };
  const grp = (name, parent) => add(name, el('g', { class: 'ctl' }, parent));

  // ---------- FRONT ----------
  const F = el('g', {}, svg);
  poly(FRONT.body, 'body', F);
  poly(FRONT.seamL, 'ln', F, 0, false); poly(FRONT.seamR, 'ln', F, 0, false);
  poly(FRONT.line106, 'ln', F, 0, false);
  // bumpers (top humps), closed against the body edge
  poly(FRONT.l1, 'b', grp('l1', F)); poly(FRONT.r1, 'b', grp('r1', F));
  // lightbar strips: the gap along both sides of the touchpad
  const tp = FRONT.tpad; const lbL = [], lbR = [];
  for (let i = 0; i < tp.length; i += 2) { const x = tp[i], y = tp[i + 1]; if (y > 14 && y < 112) { if (x < W / 2) lbL.push(x - 5.5, y); else lbR.push(x + 5.5, y); } }
  lbL.sort((a, b) => 0); // keep order
  const light = [poly(lbL, 'light', F, 0, false), poly(lbR, 'light', F, 0, false)];
  poly(FRONT.tpadLow, 'ln', F, 0, false);
  const tg = grp('touchpad', F); poly(FRONT.tpad, 'b tp', tg);
  poly(FRONT.cornerL, 'ln', F, 0, false); poly(FRONT.cornerR, 'ln', F, 0, false);
  const touchDots = [0, 1].map(() => el('circle', { r: 9, class: 'finger', visibility: 'hidden' }, F));
  poly(FRONT.create, 'b', grp('create', F)); poly(FRONT.options, 'b', grp('options', F));
  for (const d of ['up', 'down', 'left', 'right']) {
    const g = grp(d, F); poly(FRONT[d], 'b', g);
    // small arrow glyph pointing outward
    const a = FRONT[d]; let cx = 0, cy = 0, n = a.length / 2; for (let i = 0; i < a.length; i += 2) { cx += a[i]; cy += a[i + 1]; }
    cx /= n; cy /= n; const v = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[d];
    const ox = cx + v[0] * 3, oy = cy + v[1] * 3, s = 5;
    el('polygon', { points: `${ox + v[0] * s},${oy + v[1] * s} ${ox - v[0] * s + v[1] * s},${oy - v[1] * s + v[0] * s} ${ox - v[0] * s - v[1] * s},${oy - v[1] * s - v[0] * s}`, class: 'sym fillsym' }, g);
  }
  for (const k in FACE) {
    const [x, y] = FACE[k]; const g = grp(k, F);
    el('circle', { cx: x, cy: y, r: FR, class: 'b' }, g);
    const s = el('g', { class: 'sym ' + k }, g);
    if (k === 'triangle') el('polygon', { points: `${x},${y - 8.5} ${x + 8.5},${y + 6} ${x - 8.5},${y + 6}` }, s);
    if (k === 'circle') el('circle', { cx: x, cy: y, r: 8 }, s);
    if (k === 'square') el('rect', { x: x - 7, y: y - 7, width: 14, height: 14 }, s);
    if (k === 'cross') { el('line', { x1: x - 7, y1: y - 7, x2: x + 7, y2: y + 7 }, s); el('line', { x1: x + 7, y1: y - 7, x2: x - 7, y2: y + 7 }, s); }
  }
  for (const d of FRONT_DASH) el('polyline', { points: pts(d), class: 'dash' }, F);
  const caps = {};
  for (const side of ['l', 'r']) {
    const [x, y] = STICK[side];
    el('circle', { cx: x, cy: y, r: 37.45, class: 'well' }, F);
    const g = el('g', { class: 'ctl' }, F); add(side + '3', g); add(side + 'stick', g);
    el('circle', { cx: x, cy: y, r: 33.6, class: 'b' }, g);
    el('circle', { cx: x, cy: y, r: 21.1, class: 'ln' }, g);
    caps[side] = g;
  }
  for (const [x, y] of SPK) el('circle', { cx: x, cy: y, r: 3.05, class: 'ln' }, F);
  const psg = grp('ps', F); poly(FRONT.ps1, 'b', psg); poly(FRONT.ps2, 'b', psg); poly(FRONT.ps3, 'b', psg);
  // invisible larger hit target so the PS highlight reads well
  el('circle', { cx: 285.4, cy: 182, r: 22, class: 'halo' }, psg);
  const mg = grp('mute', F); poly(FRONT.mute, 'b', mg);
  const muteLed = poly(FRONT.mute, 'muteled', F); muteLed.style.display = 'none';
  poly(FRONT.jack, 'ln', F);

  // ---------- TOP EDGE ----------
  if (showEdge) {
    const E = el('g', { transform: `translate(0 ${HF + GAP})` }, svg);
    el('text', { x: W / 2, y: -12, class: 'cap' }, E).textContent = 'Top edge';
    poly(EDGE.body, 'body', E);
    for (const k of ['lobeL', 'lobeR', 'top', 'curveL', 'curveR', 'tp2']) poly(EDGE[k], 'ln', E, 0, false);
    poly(EDGE.tp1, 'ln', E);
    poly(EDGE.usb, 'ln', E);
    const seamL = EDGE.lineL[1], seamR = EDGE.lineR[1];
    const trigPoly = (a) => { const q = []; let cx = 0, cy = 0; for (let i = 0; i < a.length; i += 2) if (a[i + 1] <= 150) { q.push([a[i], a[i + 1]]); cx += a[i]; cy += a[i + 1]; }
      cx /= q.length; cy /= q.length; q.sort((u, v) => Math.atan2(u[1] - cy, u[0] - cx) - Math.atan2(v[1] - cy, v[0] - cx)); return q.flat(); };
    const tL = trigPoly(EDGE.trigL), tR = trigPoly(EDGE.trigR);
    const trig = {};
    const uid = Math.random().toString(36).slice(2, 7);
    for (const [name, a, seam] of [['l2', tL, seamL], ['l1', tL, seamL], ['r2', tR, seamR], ['r1', tR, seamR]]) {
      const top = name[1] === '2';
      const id = 'c' + name + uid;
      const cp = el('clipPath', { id }, E);
      el('rect', top ? { x: 0, y: -20, width: W, height: seam + 20 } : { x: 0, y: seam, width: W, height: 200 }, cp);
      const g = grp(name, E); g.setAttribute('clip-path', `url(#${id})`);
      poly(a, 'b' + (top ? ' trig' : ''), g);
      if (top) {
        const id2 = 'f' + name + uid; const cp2 = el('clipPath', { id: id2 }, E); poly(a, '', cp2);
        let ymin = 1e9; for (let i = 1; i < a.length; i += 2) ymin = Math.min(ymin, a[i]);
        const r = el('rect', { x: 0, y: seam, width: W, height: 0, class: 'afill', 'clip-path': `url(#${id2})` }, g);
        trig[name] = { r, ymin, ymax: seam };
        poly(a, 'b outl', g);
      }
      const cx = name[0] === 'l' ? 120 : W - 120;
      el('text', { x: cx, y: top ? seam - 30 : seam + 50, class: 'lbl' }, g).textContent = name.toUpperCase();
    }
    poly(EDGE.trigL, 'ln', E, 0, false); poly(EDGE.trigR, 'ln', E, 0, false);
    poly(EDGE.lineL, 'ln', E, 0, false); poly(EDGE.lineR, 'ln', E, 0, false);
    for (const k of ['baseL', 'baseR']) poly(EDGE[k], 'ln', E, 0, false);
    for (const [k, n] of [['stemL', 'l3'], ['capL', 'l3'], ['stemR', 'r3'], ['capR', 'r3']]) poly(EDGE[k], 'b', grp(n, E));
    for (const k of ['left', 'right', 'up', 'down', 'triangle', 'cross', 'circle', 'square']) poly(EDGE[k], 'b', grp(k, E));
    poly(EDGE.slot, 'ln', E);
    svg._trig = trig;
  }
  // labels for L1/R1 on front humps
  el('text', { x: 108, y: 20, class: 'lbl' }, F).textContent = 'L1';
  el('text', { x: W - 108, y: 20, class: 'lbl' }, F).textContent = 'R1';

  // touchpad mapping
  let tb = null;
  { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < tp.length; i += 2) { x0 = Math.min(x0, tp[i]); x1 = Math.max(x1, tp[i]); y0 = Math.min(y0, tp[i + 1]); y1 = Math.max(y1, tp[i + 1]); } tb = { x0, x1, y0, y1 }; }
  // optional mouse "finger" on the touchpad (testing / no-touch fallback)
  if (opts.onTouch) {
    const tpEl = parts.touchpad[0];
    const toLocal = (ev) => { const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; const q = p.matrixTransform(svg.getScreenCTM().inverse()); return [Math.max(0, Math.min(1, (q.x - tb.x0) / (tb.x1 - tb.x0))), Math.max(0, Math.min(1, (q.y - tb.y0) / (tb.y1 - tb.y0)))]; };
    let down = false;
    tpEl.addEventListener('pointerdown', (e) => { down = true; tpEl.setPointerCapture(e.pointerId); opts.onTouch(true, ...toLocal(e)); });
    tpEl.addEventListener('pointermove', (e) => { if (down) opts.onTouch(true, ...toLocal(e)); });
    tpEl.addEventListener('pointerup', () => { down = false; opts.onTouch(false, 0, 0); });
  }

  let targets = new Set();
  const BTN = ['cross', 'circle', 'square', 'triangle', 'l1', 'r1', 'l2', 'r2', 'up', 'down', 'left', 'right', 'create', 'options', 'ps', 'touchpad', 'mute', 'l3', 'r3'];
  const state = {};
  return {
    el: svg,
    highlight(names) {
      targets = new Set(names || []);
      for (const k in parts) for (const g of parts[k]) g.classList.toggle('tgt', targets.has(k));
    },
    setLight(r, g, b) { for (const l of light) l.style.stroke = `rgb(${r},${g},${b})`; },
    setState(pad) {
      if (!pad) return;
      for (const n of BTN) {
        const on = n === 'l2' ? pad.l2v > 0.04 || pad.down('l2') : n === 'r2' ? pad.r2v > 0.04 || pad.down('r2') : pad.down(n);
        if (state[n] !== on) { state[n] = on; for (const g of parts[n] || []) g.classList.toggle('on', on); }
      }
      const k = 11;
      caps.l.setAttribute('transform', `translate(${(pad.lx * k).toFixed(1)} ${(pad.ly * k).toFixed(1)})`);
      caps.r.setAttribute('transform', `translate(${(pad.rx * k).toFixed(1)} ${(pad.ry * k).toFixed(1)})`);
      for (const side of ['l', 'r']) { const mv = Math.hypot(pad[side + 'x'], pad[side + 'y']) > 0.2; caps[side].classList.toggle('moved', mv); }
      if (svg._trig) for (const n of ['l2', 'r2']) {
        const t = svg._trig[n], v = n === 'l2' ? pad.l2v : pad.r2v, h = (t.ymax - t.ymin) * v;
        t.r.setAttribute('y', (t.ymax - h).toFixed(1)); t.r.setAttribute('height', h.toFixed(1));
      }
      const touch = pad.touch || [];
      for (let i = 0; i < 2; i++) {
        const t = touch[i], d = touchDots[i];
        if (t && t.active) { d.setAttribute('cx', tb.x0 + t.x * (tb.x1 - tb.x0)); d.setAttribute('cy', tb.y0 + t.y * (tb.y1 - tb.y0)); d.setAttribute('visibility', 'visible'); }
        else d.setAttribute('visibility', 'hidden');
      }
      if (pad.lightColor) { const c = pad.lightColor; const key = c.join(); if (key !== state._lc) { state._lc = key; this.setLight(c[0], c[1], c[2]); } }
      muteLed.style.display = pad.muteLed ? '' : 'none';
    },
    view() {}, update() {},
    destroy() { svg.remove(); },
  };
}
