// Step builders for the guided controller lessons. A step: { say, target[], hint, check(pad, dt, s, ctx) -> bool, ... }
import { glyph } from '../core/ui.js';
export const G = glyph;
const NAME = { cross: 'Cross ✕', circle: 'Circle ○', square: 'Square □', triangle: 'Triangle △', up: 'Up', down: 'Down', left: 'Left', right: 'Right', l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', l3: 'L3', r3: 'R3' };
export const nameOf = (b) => NAME[b] || b;

export const anyBtn = (say, hint) => ({ say, hint: hint || 'Press any button on the controller to keep going.', target: [], check: (p) => !!p.anyPressed() });
export const info = (say, extra = {}) => ({ say: say + `<br><span class="small dim">Press ${G('cross')} to continue</span>`, target: ['cross'], hint: `Press ${G('cross')}, the bottom button of the four shapes on the right.`, check: (p) => p.pressed('cross'), ...extra });

export const press = (b, say, hint, times = 1) => ({
  say, hint: hint || say, target: [b], wrongTip: true,
  check(p, dt, s, ctx) { if (p.pressed(b)) { s.n = (s.n || 0) + 1; if (s.n < times) { ctx.sfx.play('tick'); ctx.toast(`${s.n} of ${times}`); p.rumble(0.3, 0, 60); } } return (s.n || 0) >= times; },
});
// random sequence of buttons from a set
export const sequence = (set, count, sayFn, intro) => ({
  say: intro, target: [], wrongTip: true,
  init(s, ctx, api) { s.seq = []; let last = ''; for (let i = 0; i < count; i++) { let b; do { b = set[Math.floor(Math.random() * set.length)]; } while (b === last); s.seq.push(b); last = b; } s.i = 0; s.t = 0; api.target([s.seq[0]]); },
  hintFn: (s) => sayFn(s.seq[s.i]),
  check(p, dt, s, ctx, api) {
    s.t += dt;
    if (s.t > 1.6 && !s.spoke) { s.spoke = true; api.say(sayFn(s.seq[s.i])); }
    if (p.pressed(s.seq[s.i])) {
      s.i++; ctx.sfx.play('ok'); p.rumble(0.3, 0, 60);
      if (s.i >= s.seq.length) return true;
      api.target([s.seq[s.i]]); api.say(sayFn(s.seq[s.i])); s.spoke = true;
    }
    return false;
  },
});
export const hold = (bs, sec, say, hint) => ({
  say, hint: hint || say, target: bs,
  check(p, dt, s, ctx, api) { if (bs.every((b) => p.down(b))) s.t = (s.t || 0) + dt; else s.t = 0; api.meter(Math.min(1, (s.t || 0) / sec)); return s.t >= sec; },
  meter: true,
});
const DIRV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const stickAlong = (p, side, dir) => { const v = DIRV[dir]; return p[side + 'x'] * v[0] + p[side + 'y'] * v[1]; };
export const stick = (side, dir, say, hint) => ({
  say, hint: hint || say, target: [side + 'stick'],
  check(p, dt, s) { if (stickAlong(p, side[0], dir) > 0.7) s.t = (s.t || 0) + dt; else s.t = 0; return s.t > 0.25; },
});
export const sticks2 = (dl, dr, say, hint) => ({
  say, hint: hint || say, target: ['lstick', 'rstick'],
  check(p, dt, s) { if (stickAlong(p, 'l', dl) > 0.65 && stickAlong(p, 'r', dr) > 0.65) s.t = (s.t || 0) + dt; else s.t = 0; return s.t > 0.3; },
});
export const spin = (side, say, hint) => ({
  say, hint: hint || say, target: [side + 'stick'], meter: true,
  check(p, dt, s, ctx, api) {
    const x = p[side[0] + 'x'], y = p[side[0] + 'y'];
    if (Math.hypot(x, y) > 0.6) { const a = Math.atan2(y, x); if (s.a != null) { let d = a - s.a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; s.sum = (s.sum || 0) + d; } s.a = a; }
    else s.a = null;
    const f = Math.min(1, Math.abs(s.sum || 0) / (Math.PI * 1.8)); api.meter(f); return f >= 1;
  },
});
export const trigBand = (side, lo, hi, sec, say, hint) => ({
  say, hint: hint || say, target: [side], meter: true, band: [lo, hi],
  check(p, dt, s, ctx, api) { const v = side === 'l2' ? p.l2v : p.r2v; api.meter(v); if (v >= lo && v <= hi) { s.t = (s.t || 0) + dt; if (!s.r) { s.r = 1; } } else s.t = 0; return s.t >= sec; },
});
export const trigFull = (side, say, hint, effect) => ({
  say, hint: hint || say, target: [side], meter: true,
  init(s, ctx) { if (effect) ctx.pad.setTrigger(side === 'l2' ? 'left' : 'right', effect.mode, effect.opts); },
  cleanup(s, ctx) { ctx.pad.setTrigger(side === 'l2' ? 'left' : 'right', 'off'); },
  check(p, dt, s, ctx, api) { const v = side === 'l2' ? p.l2v : p.r2v; api.meter(v); if (v > 0.93) { p.rumble(side === 'l2' ? 0 : 0.7, side === 'l2' ? 0.8 : 0, 250); return true; } return false; },
});
export const touchStep = (say, hint) => ({
  say, hint: hint || say, target: ['touchpad'], when: (p) => p.hasTouch,
  check(p, dt, s) { if (p.touch[0] && p.touch[0].active) s.t = (s.t || 0) + dt; else s.t = 0; return s.t > 0.4; },
});
export const swipe = (dir, say, hint) => ({
  say, hint: hint || say, target: ['touchpad'], when: (p) => p.hasTouch,
  check(p, dt, s) {
    const t = p.touch[0];
    if (t && t.active) { if (s.x0 == null) s.x0 = t.x; const dx = t.x - s.x0; if ((dir === 'right' && dx > 0.3) || (dir === 'left' && dx < -0.3)) return true; }
    else s.x0 = null;
    return false;
  },
});
export const tilt = (first, say, hint) => ({
  say, hint: hint || say, target: [], when: (p) => p.hasMotion, meter: true,
  check(p, dt, s, ctx, api) {
    const ax = p.accel.x; api.meter(Math.min(1, Math.abs(ax) / 0.4));
    if (first) { if (Math.abs(ax) > 0.4) { s.t = (s.t || 0) + dt; ctx.vars.tiltSign = Math.sign(ax); } else s.t = 0; }
    else { if (ax * (ctx.vars.tiltSign || 1) < -0.4) s.t = (s.t || 0) + dt; else s.t = 0; }
    return s.t > 0.3;
  },
});
// a control we can't always detect: require it when detectable, else let ✕ confirm
export const showMe = (b, say, detectable) => ({
  target: [b], allowOptions: b === 'options',
  sayFn: (p) => detectable(p) ? say : say.replace(/Press it.*$/, '') + `<br><span class="small dim">Found it? Press ${G('cross')} to continue</span>`,
  hint: say,
  check(p) { return p.pressed(b) || (!detectable(p) && p.pressed('cross')); },
});
