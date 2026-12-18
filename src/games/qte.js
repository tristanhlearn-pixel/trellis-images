// Quick-Time Trainer — big button prompts with PlayStation glyphs.
// Canvas 2D, PS5-style: dark navy, crisp white system text, light pop-in / ring feedback. Misses just retry.

const BG = '#0a0f1c';
const PANEL = '#141c2e';
const KEY = '#1c2840';
const FG = '#ffffff';
const DIM = '#9aa6bf';
const GREEN = '#4fd18b';
const GOLD = '#f2c94c';
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const COL = { cross: '#7aa7e8', circle: '#ef6b6b', square: '#e48ed1', triangle: '#5fd0a8' };
const NAME = {
  cross: 'Cross', circle: 'Circle', square: 'Square', triangle: 'Triangle',
  l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', l3: 'L3', r3: 'R3',
  up: 'Up', down: 'Down', left: 'Left', right: 'Right',
};
const FACE = ['cross', 'circle', 'square', 'triangle'];
const DPAD = ['up', 'down', 'left', 'right'];
const ALL = [...FACE, 'l1', 'r1', 'l2', 'r2', 'l3', 'r3', ...DPAD];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (a) => a[(Math.random() * a.length) | 0];
const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const easeOut = (t) => 1 - (1 - t) * (1 - t);

// Prompt factories
const P = {
  press: (btn) => ({ type: 'press', btn }),
  hold: (btn, dur = 1.2) => ({ type: 'hold', btn, dur }),
  mash: (btn, count = 8) => ({ type: 'mash', btn, count }),
  flick: (stick, dir) => ({ type: 'flick', stick, dir }),
  trigger: (side) => ({ type: 'trigger', side }),
  combo: (btns) => ({ type: 'combo', btns }),
  seq: (steps) => ({ type: 'seq', steps }),
  timing: (btn, period = 1.6) => ({ type: 'timing', btn, period }),
  rotate: (stick, turns = 1) => ({ type: 'rotate', stick, turns }),
};
const randSeq = (n, pool) => { const s = []; for (let i = 0; i < n; i++) { let b; do { b = pick(pool); } while (b === s[i - 1]); s.push(b); } return s; };

const LEVELS = [
  { name: 'Shape Buttons', desc: 'Press ✕ ○ □ △ one at a time. Lots of time.', win: 8, P: 1.2, count: 8,
    gen: () => P.press(pick(FACE)) },
  { name: 'Shoulders & D-pad', desc: 'L1, R1 and the arrow buttons join in.', win: 6, P: 1.0, count: 10,
    gen: () => P.press(pick([...FACE, 'l1', 'r1', ...DPAD])) },
  { name: 'Hold & Tap', desc: 'Hold a button to fill the ring, or tap fast to fill the bar.', win: 8, P: 0.9, count: 10,
    gen: () => pick([() => P.hold(pick(FACE), 1.2), () => P.mash(pick(FACE), 8), () => P.press(pick(FACE))])() },
  { name: 'Sticks', desc: 'Flick the sticks, spin them, and click them in.', win: 7, P: 0.9, count: 10,
    gen: () => pick([() => P.flick(pick(['l', 'r']), pick(DPAD)), () => P.rotate(pick(['l', 'r'])), () => P.press(pick(['l3', 'r3']))])() },
  { name: 'Triggers & Combos', desc: 'Squeeze triggers fully and press two buttons together.', win: 6, P: 0.8, count: 10,
    gen: () => pick([() => P.trigger(pick(['l2', 'r2'])), () => P.combo(pick([['l1', 'r1'], ['l2', 'r2'], ['cross', 'square'], ['l1', 'cross']]))])() },
  { name: 'Timing', desc: 'Press when the shrinking ring meets the button.', win: 0, P: 0.8, count: 8,
    gen: () => P.timing(pick(FACE), 1.7) },
  { name: 'Sequences', desc: 'Press 3 or 4 buttons in order.', win: 8, P: 0.8, count: 8,
    gen: () => P.seq(randSeq(3 + ((Math.random() * 2) | 0), [...FACE, 'l1', 'r1'])) },
  { name: 'Fast Mix', desc: 'Everything, quicker. You\'ve got this!', win: 3.5, P: 0.6, count: 14,
    gen: () => pick([
      () => P.press(pick([...FACE, 'l1', 'r1', ...DPAD])), () => P.hold(pick(FACE), 0.8), () => P.mash(pick(FACE), 10),
      () => P.flick(pick(['l', 'r']), pick(DPAD)), () => P.trigger(pick(['l2', 'r2'])), () => P.combo(['l1', 'r1']),
      () => ({ ...P.seq(randSeq(4 + ((Math.random() * 2) | 0), FACE)), win: 6 }), () => ({ ...P.timing(pick(FACE), 1.3), win: 0 }),
      () => P.rotate(pick(['l', 'r'])),
    ])() },
];

const LESSON = [
  [P.press('cross'), 'On the right are four shape buttons. Press Cross, the X at the bottom.'],
  [P.press('circle'), 'Now press Circle, the one on the right.'],
  [P.press('square'), 'Square is on the left of the four. Press it.'],
  [P.press('triangle'), 'And Triangle is at the top. Press it.'],
  [P.hold('cross', 1.5), 'Some games ask you to hold a button. Hold Cross down until the ring fills.'],
  [P.mash('cross', 8), 'Now tap Cross again and again, as fast as is comfortable, to fill the bar.'],
  [P.flick('l', 'up'), 'The sticks tilt. Push the left stick up, then let go.'],
  [P.flick('r', 'right'), 'Now push the right stick to the right.'],
  [P.press('r1'), 'R1 is the small button on top, on the right. Press R1.'],
  [P.trigger('r2'), 'R2 is the trigger just below it, under your finger. Squeeze it all the way.'],
  [P.seq(['cross', 'circle', 'triangle']), 'Last one: press these three in order, one at a time.'],
];

function makeView(root) {
  const c = document.createElement('canvas');
  c.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;background:' + BG;
  root.appendChild(c);
  const g = c.getContext('2d', { alpha: false });
  const v = { c, g, W: 1920, H: 1080, s: 1, cw: -1, ch: -1 };
  v.fit = () => {
    const cw = root.clientWidth || window.innerWidth;
    const ch = root.clientHeight || window.innerHeight;
    if (cw === v.cw && ch === v.ch) return;
    v.cw = cw; v.ch = ch;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    c.width = Math.max(1, Math.round(cw * dpr));
    c.height = Math.max(1, Math.round(ch * dpr));
    v.s = c.height / 1080;
    v.W = c.width / v.s;
  };
  v.begin = () => {
    v.fit();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = BG; g.fillRect(0, 0, c.width, c.height);
    g.setTransform(v.s, 0, 0, v.s, 0, 0);
  };
  v.fit();
  return v;
}

export default {
  id: 'qte',
  title: 'Quick-Time Trainer',
  icon: '⚡',
  blurb: 'Press the button on screen — learn every button on the controller.',
  levels: LEVELS.map((l) => ({ name: l.name, desc: l.desc })),

  start(ctx, { mode = 'free', level = 0, capSec = 240, onComplete = () => {} } = {}) {
    const pad = ctx.pad;
    const lesson = mode === 'lesson';
    const L = LEVELS[clamp(level | 0, 0, LEVELS.length - 1)];
    const view = makeView(ctx.root);
    const g = view.g;

    const say = (t) => { try { ctx.coach && ctx.coach.say(t); } catch (e) {} };
    const sfx = (n) => { try { ctx.sfx && ctx.sfx.play(n); } catch (e) {} };
    const rumble = (a, b, ms) => { try { pad.rumble && pad.rumble(a, b, ms); } catch (e) {} };
    const down = (n) => { try { return !!pad.down(n); } catch (e) { return false; } };
    const pressed = (n) => { try { return !!pad.pressed(n); } catch (e) { return false; } };

    let time = 0, idx = 0, cur = null, curT = 0, gap = 0, done = false, completed = false, endTimer = 0, resultT = 0, result = null;
    let fb = null; // {text, sub, color, t}
    let hint = '', hintT = 0;
    let rings = [];
    const scores = [];
    let retries = 0, triHold = 0, stuckT = 0, offerRetry = false;
    const total = lesson ? LESSON.length : L.count;

    function text(str, x, y, size, color = FG, align = 'center', weight = 400, base = 'alphabetic') {
      g.font = weight + ' ' + size + 'px ' + FONT;
      g.fillStyle = color; g.textAlign = align; g.textBaseline = base;
      g.fillText(str, x, y);
    }
    function rrect(x, y, w, h, r) {
      g.beginPath();
      g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
    }

    // ---- glyphs ----
    function faceSymbol(name, x, y, s) {
      g.strokeStyle = COL[name]; g.lineWidth = Math.max(3, s * 0.11); g.lineCap = 'round'; g.lineJoin = 'round';
      const k = s * 0.42;
      g.beginPath();
      if (name === 'cross') { g.moveTo(x - k, y - k); g.lineTo(x + k, y + k); g.moveTo(x + k, y - k); g.lineTo(x - k, y + k); }
      else if (name === 'circle') g.arc(x, y, k * 1.05, 0, Math.PI * 2);
      else if (name === 'square') g.rect(x - k * 0.9, y - k * 0.9, k * 1.8, k * 1.8);
      else if (name === 'triangle') { g.moveTo(x, y - k * 1.05); g.lineTo(x + k * 1.1, y + k * 0.8); g.lineTo(x - k * 1.1, y + k * 0.8); g.closePath(); }
      g.stroke(); g.lineCap = 'butt';
    }
    function arrow(x, y, dir, s, color = FG) {
      const a = { up: -Math.PI / 2, down: Math.PI / 2, left: Math.PI, right: 0 }[dir];
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = color;
      g.beginPath(); g.moveTo(s, 0); g.lineTo(-s * 0.5, -s * 0.8); g.lineTo(-s * 0.5, s * 0.8); g.closePath(); g.fill();
      g.restore();
    }
    // Draws a button glyph centered at x,y; s = radius-ish size. state: 0 normal, 1 held/active, 2 done
    function glyph(name, x, y, s, state = 0) {
      const fill = state === 2 ? '#1f4a36' : state === 1 ? '#34466a' : KEY;
      const edge = state === 2 ? GREEN : state === 1 ? FG : '#3a4866';
      g.lineWidth = Math.max(2, s * 0.05); g.strokeStyle = edge; g.fillStyle = fill;
      if (FACE.includes(name)) {
        g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill(); g.stroke();
        faceSymbol(name, x, y, s);
      } else if (name === 'l1' || name === 'r1') {
        rrect(x - s * 1.25, y - s * 0.6, s * 2.5, s * 1.2, s * 0.3); g.fill(); g.stroke();
        text(NAME[name], x, y + 2, s * 0.75, FG, 'center', 600, 'middle');
      } else if (name === 'l2' || name === 'r2') {
        rrect(x - s * 1.0, y - s * 0.95, s * 2.0, s * 1.9, s * 0.45); g.fill(); g.stroke();
        text(NAME[name], x, y + 2, s * 0.75, FG, 'center', 600, 'middle');
      } else if (DPAD.includes(name)) {
        rrect(x - s * 0.9, y - s * 0.9, s * 1.8, s * 1.8, s * 0.25); g.fill(); g.stroke();
        arrow(x, y, name, s * 0.5);
      } else if (name === 'l3' || name === 'r3') {
        g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill(); g.stroke();
        g.strokeStyle = '#3a4866'; g.beginPath(); g.arc(x, y, s * 0.72, 0, Math.PI * 2); g.stroke();
        text(NAME[name], x, y + 2, s * 0.6, FG, 'center', 600, 'middle');
      }
    }
    function stickGlyph(stick, x, y, s, dir, state = 0) {
      g.lineWidth = Math.max(2, s * 0.05);
      g.fillStyle = state ? '#34466a' : KEY; g.strokeStyle = state === 2 ? GREEN : '#3a4866';
      g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill(); g.stroke();
      g.strokeStyle = '#3a4866'; g.beginPath(); g.arc(x, y, s * 0.72, 0, Math.PI * 2); g.stroke();
      text(stick.toUpperCase(), x, y + 2, s * 0.6, FG, 'center', 600, 'middle');
      if (dir) {
        const off = s * 1.45;
        const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
        arrow(x + d[0] * off, y + d[1] * off, dir, s * 0.38, GOLD);
      }
    }

    // ---- prompt lifecycle ----
    function stickXY(st) { return st === 'l' ? [pad.lx || 0, pad.ly || 0] : [pad.rx || 0, pad.ry || 0]; }
    function stickDir(x, y) { return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up'); }

    function begin(retry = false) {
      if (lesson) {
        const [p, line] = LESSON[idx];
        cur = { ...p };
        say((retry ? 'Let\'s try again. ' : '') + line);
      } else cur = L.gen();
      cur.win = cur.win != null ? cur.win : (lesson ? 0 : L.win);
      cur.prog = 0; cur.i = 0; cur.held = 0; cur.armed = false; cur.start = null; cur.ang = null; cur.acc = 0;
      curT = 0; stuckT = 0; offerRetry = false;
    }

    function gradeRT(rt) {
      const p = lesson ? 1.5 : L.P;
      if (rt <= p) return ['Perfect!', 100, GOLD];
      if (rt <= p * 2) return ['Great!', 75, GREEN];
      return ['Good', 50, FG];
    }

    function success(g3, msText) {
      const [label, pts, col] = g3;
      scores.push(pts);
      fb = { text: label, sub: msText, color: col, t: 0 };
      rings.push({ t: 0, color: col });
      sfx('success'); rumble(0.35, 0.45, 110);
      cur = null;
      idx++;
      gap = lesson ? 1.3 : 0.75;
    }

    function retry(why) {
      retries++;
      hint = why; hintT = 1.8;
      sfx('tick');
      Object.assign(cur, { prog: 0, i: 0, held: 0, armed: false, start: null, ang: null, acc: 0 });
      curT = 0;
    }

    function wrong(btn, want) {
      if (btn === 'options' || btn === 'ps' || !NAME[btn]) return;
      hint = 'That was ' + NAME[btn] + ' — look for ' + want;
      hintT = 1.6;
      sfx('bump'); rumble(0.15, 0, 60);
    }

    function updatePrompt(dt) {
      curT += dt; stuckT += dt;
      const c = cur;
      const any = (() => { try { return pad.anyPressed(); } catch (e) { return null; } })();
      if (c.win && curT > c.win && c.type !== 'timing') { retry('Out of time — no problem, try again!'); return; }

      switch (c.type) {
        case 'press':
          if (pressed(c.btn)) success(gradeRT(curT), Math.round(curT * 1000) + ' ms');
          else if (any) wrong(any, NAME[c.btn]);
          break;
        case 'hold':
          if (down(c.btn)) {
            if (c.start == null) c.start = curT;
            c.prog += dt / c.dur;
            if (Math.random() < dt * 8) rumble(0.1, 0, 60);
            if (c.prog >= 1) success(gradeRT(c.start), 'held ' + c.dur.toFixed(1) + ' s');
          } else {
            if (c.prog > 0.05) { hint = 'Keep holding until the ring is full'; hintT = 1.4; }
            c.prog = Math.max(0, c.prog - dt * 2);
            if (any && any !== c.btn) wrong(any, NAME[c.btn]);
          }
          break;
        case 'mash':
          if (pressed(c.btn)) {
            c.i++; rumble(0.2, 0.1, 40); sfx('tick');
            if (c.start == null) c.start = curT;
            if (c.i >= c.count) success(gradeRT(Math.max(0, curT - c.count * 0.15)), c.count + ' taps in ' + (curT - c.start).toFixed(1) + ' s');
          } else if (any) wrong(any, NAME[c.btn]);
          break;
        case 'flick': {
          const [x, y] = stickXY(c.stick);
          const [ox, oy] = stickXY(c.stick === 'l' ? 'r' : 'l');
          const m = Math.hypot(x, y);
          if (!c.armed) { if (m < 0.35) c.armed = true; break; }
          if (m > 0.7) {
            const d = stickDir(x, y);
            if (d === c.dir) success(gradeRT(curT), Math.round(curT * 1000) + ' ms');
            else { hint = 'That was ' + d.toUpperCase() + ' — try ' + c.dir.toUpperCase(); hintT = 1.6; c.armed = false; }
          } else if (Math.hypot(ox, oy) > 0.7 && hintT <= 0) {
            hint = 'Use the ' + (c.stick === 'l' ? 'LEFT' : 'RIGHT') + ' stick'; hintT = 1.6;
          }
          break;
        }
        case 'trigger': {
          const v = c.side === 'l2' ? (pad.l2v || 0) : (pad.r2v || 0);
          c.prog = Math.max(c.prog * 0.9, v);
          if (v >= 0.92) success(gradeRT(curT), Math.round(curT * 1000) + ' ms');
          else if (any && any !== c.side) wrong(any, NAME[c.side]);
          break;
        }
        case 'combo':
          if (c.btns.every(down)) success(gradeRT(curT), Math.round(curT * 1000) + ' ms');
          else if (any && !c.btns.includes(any)) wrong(any, c.btns.map((b) => NAME[b]).join(' + '));
          break;
        case 'seq':
          if (any && NAME[any]) {
            if (any === c.steps[c.i]) {
              c.i++; sfx('tick'); rumble(0.2, 0.1, 50);
              if (c.i >= c.steps.length) success(gradeRT(curT / c.steps.length), (curT).toFixed(1) + ' s total');
            } else if (c.i > 0) {
              c.i = 0; hint = 'Oops — start again from the first one'; hintT = 1.6; sfx('bump');
            } else wrong(any, NAME[c.steps[0]]);
          }
          break;
        case 'timing': {
          const ph = curT / c.period;
          if (ph > 1.35) { curT = 0; c.loops = (c.loops || 0) + 1; break; }
          if (pressed(c.btn)) {
            const err = curT - c.period;
            const a = Math.abs(err);
            const ms = (err >= 0 ? '+' : '−') + Math.round(a * 1000) + ' ms';
            if (a < 0.07) success(['Perfect!', 100, GOLD], ms);
            else if (a < 0.15) success(['Great!', 75, GREEN], ms);
            else if (a < 0.26) success(['Good', 50, FG], ms);
            else retry(err < 0 ? 'A little early — wait for the ring to touch' : 'A little late — try again');
          } else if (any) wrong(any, NAME[c.btn]);
          break;
        }
        case 'rotate': {
          const [x, y] = stickXY(c.stick);
          if (Math.hypot(x, y) > 0.6) {
            const a = Math.atan2(y, x);
            if (c.ang != null) {
              let d = a - c.ang;
              while (d > Math.PI) d -= Math.PI * 2;
              while (d < -Math.PI) d += Math.PI * 2;
              c.acc += d;
            }
            c.ang = a;
            if (c.start == null) c.start = curT;
          } else c.ang = null;
          c.prog = Math.abs(c.acc) / (Math.PI * 2 * c.turns);
          if (c.prog >= 1) success(gradeRT(Math.max(0, curT - 0.8 * c.turns)), (curT).toFixed(1) + ' s');
          break;
        }
      }
    }

    function finish() {
      done = true; resultT = 0;
      const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
      const stars = lesson ? 3 : avg >= 85 ? 3 : avg >= 60 ? 2 : 1;
      const perfect = scores.filter((s) => s === 100).length;
      result = { stars, score: scores.reduce((a, b) => a + b, 0),
        summary: (lesson ? 'Lesson complete · ' : '') + scores.length + ' prompts · ' + perfect + ' perfect' + (retries ? ' · ' + retries + ' retries' : '') };
      endTimer = lesson ? 4 : 3;
      sfx('levelup');
      say(lesson ? 'Brilliant! You have learned presses, holds, taps, sticks, triggers and sequences.' :
        stars === 3 ? 'Superb reactions!' : stars === 2 ? 'Nicely done!' : 'Well done for finishing!');
    }

    // ---- drawing ----
    function drawPrompt() {
      const c = cur, W = view.W, cx = W / 2, cy = 470;
      const pop = easeOutBack(clamp(curT / 0.28, 0, 1)) || 0.001;
      const s = 120 * (c.type === 'timing' ? 1 : pop);
      let label = '';
      g.globalAlpha = clamp(curT / 0.15, 0, 1);
      switch (c.type) {
        case 'press':
          glyph(c.btn, cx, cy, s, down(c.btn) ? 1 : 0);
          label = 'Press ' + NAME[c.btn];
          break;
        case 'hold':
          ring(cx, cy, s + 34, c.prog, GREEN);
          glyph(c.btn, cx, cy, s, down(c.btn) ? 1 : 0);
          label = 'Hold ' + NAME[c.btn];
          break;
        case 'mash':
          glyph(c.btn, cx, cy - 20, s, down(c.btn) ? 1 : 0);
          bar(cx, cy + 170, 700, c.i / c.count, GREEN);
          label = 'Tap ' + NAME[c.btn] + ' fast';
          break;
        case 'flick':
          stickGlyph(c.stick, cx, cy, s * 0.95, c.dir, 0);
          label = 'Push ' + (c.stick === 'l' ? 'left' : 'right') + ' stick ' + c.dir.toUpperCase();
          break;
        case 'trigger':
          glyph(c.side, cx - 120, cy, s * 0.9, c.prog > 0.1 ? 1 : 0);
          vbar(cx + 120, cy, 60, 260, c.prog);
          label = 'Squeeze ' + NAME[c.side] + ' all the way';
          break;
        case 'combo': {
          const n = c.btns.length, sp = 330;
          c.btns.forEach((b, i) => glyph(b, cx + (i - (n - 1) / 2) * sp, cy, s * 0.85, down(b) ? 1 : 0));
          text('+', cx, cy + 20, 90, DIM, 'center', 300, 'middle');
          label = 'Press ' + c.btns.map((b) => NAME[b]).join(' + ') + ' together';
          break;
        }
        case 'seq': {
          const n = c.steps.length, sp = Math.min(260, 1400 / n);
          c.steps.forEach((b, i) => {
            const x = cx + (i - (n - 1) / 2) * sp;
            glyph(b, x, cy, s * 0.7 * (i === c.i ? 1.12 : 1), i < c.i ? 2 : i === c.i ? 1 : 0);
            text(String(i + 1), x, cy + s * 0.7 + 70, 34, i === c.i ? FG : DIM, 'center', 600);
          });
          label = 'Press in order';
          break;
        }
        case 'timing': {
          const ph = curT / c.period;
          const R = 120 + (360 - 120) * (1 - ph);
          g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 4;
          g.beginPath(); g.arc(cx, cy, 140, 0, Math.PI * 2); g.stroke();
          glyph(c.btn, cx, cy, 120, 0);
          if (R > 60) {
            const near = Math.abs(ph - 1) < 0.08;
            g.strokeStyle = near ? GOLD : FG; g.lineWidth = 8;
            g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
          }
          label = 'Press ' + NAME[c.btn] + ' when the ring touches';
          break;
        }
        case 'rotate':
          ring(cx, cy, s + 70, Math.min(1, c.prog), GREEN);
          stickGlyph(c.stick, cx, cy, s * 0.95, null, c.ang != null ? 1 : 0);
          spinArrow(cx, cy, s + 30);
          label = 'Spin the ' + (c.stick === 'l' ? 'left' : 'right') + ' stick in a circle';
          break;
      }
      g.globalAlpha = 1;
      text(label, cx, 800, 64, FG, 'center', 600);
      if (c.win) {
        const left = clamp(1 - curT / c.win, 0, 1);
        g.fillStyle = '#26324a'; rrect(cx - 400, 850, 800, 12, 6); g.fill();
        g.fillStyle = left < 0.25 ? GOLD : FG; rrect(cx - 400, 850, Math.max(12, 800 * left), 12, 6); g.fill();
      }
    }
    function ring(x, y, r, p, col) {
      g.strokeStyle = '#26324a'; g.lineWidth = 16;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
      if (p > 0) {
        g.strokeStyle = col; g.lineCap = 'round';
        g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(p, 0, 1)); g.stroke();
        g.lineCap = 'butt';
      }
    }
    function bar(cx, y, w, p, col) {
      g.fillStyle = '#26324a'; rrect(cx - w / 2, y - 18, w, 36, 18); g.fill();
      if (p > 0) { g.fillStyle = col; rrect(cx - w / 2, y - 18, Math.max(36, w * clamp(p, 0, 1)), 36, 18); g.fill(); }
    }
    function vbar(x, y, w, h, p) {
      g.fillStyle = '#26324a'; rrect(x - w / 2, y - h / 2, w, h, 12); g.fill();
      const fh = h * clamp(p, 0, 1);
      if (fh > 2) { g.fillStyle = p >= 0.92 ? GREEN : FG; rrect(x - w / 2, y + h / 2 - fh, w, fh, 12); g.fill(); }
      g.strokeStyle = GOLD; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x - w / 2 - 10, y - h / 2 + h * 0.08); g.lineTo(x + w / 2 + 10, y - h / 2 + h * 0.08); g.stroke();
    }
    function spinArrow(x, y, r) {
      const a0 = time * 2.5;
      g.strokeStyle = GOLD; g.lineWidth = 6;
      g.beginPath(); g.arc(x, y, r, a0, a0 + Math.PI * 1.4); g.stroke();
      const a = a0 + Math.PI * 1.4;
      const hx = x + Math.cos(a) * r, hy = y + Math.sin(a) * r;
      g.save(); g.translate(hx, hy); g.rotate(a + Math.PI / 2);
      g.fillStyle = GOLD; g.beginPath(); g.moveTo(14, 0); g.lineTo(-8, -12); g.lineTo(-8, 12); g.closePath(); g.fill();
      g.restore();
    }
    function star(x, y, r, col) {
      g.fillStyle = col; g.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + (i * Math.PI) / 5;
        g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.closePath(); g.fill();
    }

    function draw() {
      view.begin();
      const W = view.W;
      g.fillStyle = PANEL; g.fillRect(0, 0, W, 150);
      text(lesson ? 'Quick-Time Trainer · Lesson' : 'Quick-Time Trainer · ' + L.name, 48, 66, 44, FG, 'left', 600);
      const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
      text('Prompt ' + Math.min(idx + 1, total) + ' of ' + total + (scores.length ? '     Score ' + scores.reduce((a, b) => a + b, 0) + '     Average ' + avg : ''),
        48, 118, 34, DIM, 'left');
      text(lesson ? 'Misses just retry · Hold △ to restart step' : 'Misses just retry — take your time', W - 48, 76, 30, DIM, 'right', 400, 'middle');
      // progress dots
      const dw = Math.min(40, 900 / total);
      for (let i = 0; i < total; i++) {
        g.fillStyle = i < idx ? GREEN : i === idx ? FG : '#2c3850';
        g.beginPath(); g.arc(W / 2 - ((total - 1) * dw) / 2 + i * dw, 200, 8, 0, Math.PI * 2); g.fill();
      }
      if (cur && !done) drawPrompt();
      for (const r of rings) {
        const p = r.t / 0.45;
        g.globalAlpha = 1 - p; g.strokeStyle = r.color; g.lineWidth = 10 * (1 - p) + 2;
        g.beginPath(); g.arc(W / 2, 470, 140 + 160 * easeOut(p), 0, Math.PI * 2); g.stroke();
      }
      g.globalAlpha = 1;
      if (fb && !cur && !done) {
        const a = clamp(1 - (fb.t - 0.5) / 0.4, 0, 1), sc = easeOutBack(clamp(fb.t / 0.25, 0, 1));
        g.globalAlpha = a;
        text(fb.text, W / 2, 500, 120 * Math.max(sc, 0.01), fb.color, 'center', 700, 'middle');
        text(fb.sub, W / 2, 620, 44, DIM, 'center');
        g.globalAlpha = 1;
      }
      if (hintT > 0 && !done) {
        g.globalAlpha = clamp(hintT / 0.3, 0, 1);
        text(hint, W / 2, 920, 44, GOLD, 'center', 600);
        g.globalAlpha = 1;
      }
      if (lesson && triHold > 0) {
        g.strokeStyle = COL.triangle; g.lineWidth = 8;
        g.beginPath(); g.arc(W - 120, 260, 50, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (triHold / 1.5)); g.stroke();
        text('Restart', W - 120, 340, 30, COL.triangle, 'center');
      }
      if (done && result) {
        const a = easeOut(clamp(resultT / 0.4, 0, 1));
        g.globalAlpha = a;
        const y0 = 320 + (1 - a) * 30;
        g.fillStyle = PANEL; rrect(W / 2 - 560, y0, 1120, 400, 24); g.fill();
        text(lesson ? 'Lesson complete' : 'Level complete', W / 2, y0 + 100, 64, FG, 'center', 600);
        for (let i = 0; i < 3; i++) {
          const on = i < result.stars;
          const pop = clamp((resultT - 0.3 - i * 0.18) / 0.3, 0, 1);
          star(W / 2 + (i - 1) * 110, y0 + 200, 44 * (on ? Math.max(easeOutBack(pop), 0.001) : 1), on ? GOLD : '#2c3850');
        }
        text(result.summary, W / 2, y0 + 320, 38, DIM, 'center');
        g.globalAlpha = 1;
      }
    }

    if (!lesson) say(L.name + '. ' + L.desc.replace(/[✕○□△]/g, ''));
    begin();

    return {
      update(dt) {
        dt = Math.min(dt || 0, 0.1);
        time += dt;
        if (hintT > 0) hintT -= dt;
        if (fb) fb.t += dt;
        for (let i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t >= 0.45) rings.splice(i, 1); }

        if (done) {
          resultT += dt; endTimer -= dt;
          if (endTimer <= 0 && !completed) { completed = true; onComplete(result); }
          draw(); return;
        }
        if (lesson && time >= capSec) {
          cur = null; say('That\'s plenty for now — great work!');
          finish(); draw(); return;
        }
        if (lesson && cur) {
          // hold triangle to restart the step (a quick triangle press still counts as an answer)
          const needsTri = cur.type === 'press' && cur.btn === 'triangle' || cur.type === 'seq' && cur.steps[cur.i] === 'triangle';
          if (down('triangle') && !needsTri) {
            triHold += dt;
            if (triHold >= 1.5) { triHold = 0; sfx('whoosh'); begin(true); }
          } else triHold = 0;
          if (!offerRetry && stuckT > 25) {
            offerRetry = true;
            say('Take your time. ' + LESSON[idx][1] + ' You can also hold Triangle to start this step again.');
          }
        }

        if (cur) updatePrompt(dt);
        else {
          gap -= dt;
          if (gap <= 0) { if (idx >= total) finish(); else begin(); }
        }
        draw();
      },
      destroy() {
        try { pad.rumble && pad.rumble(0, 0, 0); } catch (e) {}
        try { ctx.coach && ctx.coach.hide(); } catch (e) {}
        if (view.c.parentNode) view.c.parentNode.removeChild(view.c);
        rings = []; cur = null;
      },
    };
  },
};
