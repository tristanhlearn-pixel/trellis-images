// Aim Trainer — right stick aims, R2 shoots, L2 steadies.
// Canvas 2D, PS5-style: dark navy, crisp white system text, light pop-in / ring / particle feedback.

const BG = '#0a0f1c';
const PANEL = '#141c2e';
const FG = '#ffffff';
const DIM = '#9aa6bf';
const BLUE = '#3d7df0';
const RED = '#e05555';
const GREEN = '#4fd18b';
const GOLD = '#f2c94c';
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const TRI = '#5fd0a8';

const LEVELS = [
  { name: 'Big & Easy', desc: 'Huge targets that stay still. No timer.', r: 130, speed: 0, count: 8, assist: 1.0 },
  { name: 'Here & There', desc: 'Medium targets in random places.', r: 95, speed: 0, count: 10, assist: 0.9 },
  { name: 'Slow Movers', desc: 'Targets drift slowly. Follow them and shoot.', r: 85, speed: 110, count: 10, assist: 0.85 },
  { name: 'Smaller & Faster', desc: 'Smaller targets that move faster.', r: 60, speed: 240, count: 12, assist: 0.75 },
  { name: 'Flick', desc: 'Targets only stay for a moment. Be quick!', r: 70, speed: 0, life: 1.7, count: 12, assist: 0.7 },
  { name: 'Tracking', desc: 'Keep the cross on the moving target to fill it up.', r: 75, speed: 230, track: 2.5, count: 4, assist: 0.7 },
  { name: 'Precision', desc: 'Tiny targets. Hold L2 for slow, steady aim.', r: 28, speed: 0, count: 10, assist: 0.6 },
  { name: 'Mixed', desc: 'Shoot the blue targets. Do NOT shoot the red ones.', r: 55, speed: 160, count: 15, simult: 2, decoys: true, assist: 0.5 },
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
    g.fillStyle = BG;
    g.fillRect(0, 0, c.width, c.height);
    g.setTransform(v.s, 0, 0, v.s, 0, 0);
  };
  v.fit();
  return v;
}

function text(g, str, x, y, size, color = FG, align = 'left', base = 'alphabetic', weight = 400) {
  g.font = weight + ' ' + size + 'px ' + FONT;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = base;
  g.fillText(str, x, y);
}

function rrect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const easeOut = (t) => 1 - (1 - t) * (1 - t);

export default {
  id: 'aim',
  title: 'Aim Trainer',
  icon: '🎯',
  blurb: 'Move the cross with the right stick and shoot with R2.',
  levels: LEVELS.map((l) => ({ name: l.name, desc: l.desc })),

  start(ctx, { mode = 'free', level = 0, capSec = 240, onComplete = () => {} } = {}) {
    const pad = ctx.pad;
    const settings = ctx.settings || {};
    const lesson = mode === 'lesson';
    const L = LEVELS[clamp(level | 0, 0, LEVELS.length - 1)];
    const view = makeView(ctx.root);
    const g = view.g;

    const say = (t) => { try { ctx.coach && ctx.coach.say(t); } catch (e) {} };
    const sfx = (n) => { try { ctx.sfx && ctx.sfx.play(n); } catch (e) {} };
    const rumble = (a, b, ms) => { try { pad.rumble && pad.rumble(a, b, ms); } catch (e) {} };
    const down = (n) => { try { return !!pad.down(n); } catch (e) { return false; } };
    const pressed = (n) => { try { return !!pad.pressed(n); } catch (e) { return false; } };
    try { pad.setTrigger && pad.setTrigger('right', 'weapon'); } catch (e) {}

    // ---- state ----
    let time = 0;
    const cross = { x: view.W / 2, y: 540 };
    let targets = [];
    let fx = [];        // rings: {x,y,r0,r1,t,d,color}
    let parts = [];     // particles: {x,y,vx,vy,t,d,color}
    let done = false, completed = false, endTimer = 0, result = null, resultT = 0;
    let r2prev = false, cooldown = 0, slow = false, slowAnim = 0, recoil = 0;
    let msg = '', msgT = 0, msgColor = FG;
    const st = { shots: 0, hits: 0, rts: [], decoyHits: 0, expired: 0, goodDone: 0, onT: 0, totalT: 0 };
    let spawnDelay = 0, decoyMove = 0, rumbleT = 0;

    // lesson state
    let stage = 0, stageT = 0, stageCount = 0, stageMiss = 0, usedL2 = false, usedRight = false, warnedLeft = false, onTargetT = 0;
    let triHold = 0, offerRetry = false;

    const area = () => ({ x0: 80, x1: view.W - 80, y0: 180, y1: 1080 - 240 });

    function spawn(opts = {}) {
      const a = area();
      const r = opts.r || L.r;
      let x, y, tries = 0;
      do {
        x = rand(a.x0 + r, a.x1 - r);
        y = rand(a.y0 + r, a.y1 - r);
        tries++;
      } while (tries < 30 && (Math.hypot(x - cross.x, y - cross.y) < 260 + r ||
        targets.some((t) => Math.hypot(t.x - x, t.y - y) < t.r + r + 40)));
      if (opts.x != null) { x = opts.x; y = opts.y; }
      const sp = opts.speed != null ? opts.speed : L.speed;
      const ang = rand(0, Math.PI * 2);
      const t = { x, y, r, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, sp, born: time,
        life: opts.life != null ? opts.life : (L.life || 0), decoy: !!opts.decoy, prog: 0,
        need: opts.track || 0, turn: rand(1, 2), hover: 0 };
      targets.push(t);
      return t;
    }

    function burst(x, y, r, color, n = 14) {
      fx.push({ x, y, r0: r * 0.8, r1: r * 1.8, t: 0, d: 0.35, color });
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand(-0.2, 0.2);
        const s = rand(300, 650);
        parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, d: rand(0.3, 0.5), color });
      }
    }

    function msgShow(s, sec = 1.6, color = FG) { msg = s; msgT = sec; msgColor = color; }

    function finish(stars, score, summary) {
      if (completed) return;
      completed = true;
      onComplete({ stars, score, summary });
    }

    function endLevel() {
      done = true; endTimer = 3; resultT = 0;
      const acc = st.shots ? st.hits / st.shots : 1;
      const avg = st.rts.length ? st.rts.reduce((a, b) => a + b, 0) / st.rts.length : 0;
      let stars, score, summary;
      if (L.track) {
        const ratio = st.totalT ? st.onT / st.totalT : 1;
        stars = ratio >= 0.6 ? 3 : ratio >= 0.35 ? 2 : 1;
        score = Math.round(ratio * 1000);
        summary = 'On target ' + Math.round(ratio * 100) + '% of the time';
      } else {
        stars = acc >= 0.7 ? 3 : acc >= 0.45 ? 2 : 1;
        if (L.decoys && st.decoyHits > 3 && stars > 1) stars--;
        score = st.hits * 100 + Math.round(st.rts.reduce((a, b) => a + Math.max(0, 1500 - b) / 10, 0));
        summary = st.hits + ' hits · ' + Math.round(acc * 100) + '% accuracy' + (avg ? ' · ' + Math.round(avg) + ' ms average' : '');
      }
      result = { stars, score, summary };
      sfx('levelup');
      say(stars === 3 ? 'Fantastic aiming! Well done.' : stars === 2 ? 'Nicely done! You are getting good at this.' : 'Well done for finishing! It gets easier every time.');
    }

    // ---- lesson flow ----
    const STAGE_TITLES = ['Move the cross', 'Shoot with R2', 'Three more', 'Steady aim with L2', 'Moving targets', 'All done'];

    function lessonEnter(s, retry = false) {
      stage = s; stageT = 0; stageCount = 0; stageMiss = 0; targets = []; onTargetT = 0; offerRetry = false;
      const W = view.W;
      if (s === 0 || s === 1) {
        stage = 0;
        cross.x = W / 2; cross.y = 540;
        spawn({ x: W / 2 + 430, y: 480, r: 140, speed: 0 });
        say((retry ? 'Let\'s try that again. ' : 'This is the Aim Trainer. ') +
          'The small white cross is where you are aiming. Gently push the RIGHT stick to move the cross onto the blue circle.');
      } else if (s === 2) {
        say(retry ? 'Let\'s try again. Move with the right stick, then press R2.' : 'Lovely shot! Let\'s do three more. Move with the right stick, then press R2.');
        spawn({ r: 110, speed: 0 });
      } else if (s === 3) {
        say((retry ? 'Let\'s try again. ' : '') + 'These ones are small. Hold L2, the left trigger, and the cross moves slowly and steadily. Then shoot with R2.');
        spawn({ r: 42, speed: 0 });
      } else if (s === 4) {
        say((retry ? 'Let\'s try again. ' : '') + 'Last part: these targets move slowly. Take your time, follow them, and shoot.');
        spawn({ r: 95, speed: 90 });
      } else if (s === 5) {
        say('Wonderful job! You can aim with the right stick, shoot with R2, and steady your aim with L2.');
        done = true; endTimer = 4.5; resultT = 0;
        result = { stars: 3, score: st.hits * 100, summary: 'Lesson complete · ' + st.hits + ' hits' };
      }
    }

    function lessonUpdate(dt) {
      stageT += dt;
      if (time >= capSec) {
        say('That\'s plenty for now. You did really well!');
        targets = []; done = true; endTimer = 3.5; resultT = 0;
        result = { stars: 2, score: st.hits * 100, summary: 'Lesson finished · ' + st.hits + ' hits' };
        return;
      }
      // Hold triangle to restart the current step
      if (down('triangle')) {
        triHold += dt;
        if (triHold >= 1.5) { triHold = 0; sfx('whoosh'); lessonEnter(stage, true); return; }
      } else triHold = 0;
      if (!offerRetry && (stageT > 30 || stageMiss >= 6)) {
        offerRetry = true;
        msgShow('Stuck? Hold △ to start this step again', 4, TRI);
      }

      if (stage === 0) {
        const t = targets[0];
        if (t && Math.hypot(cross.x - t.x, cross.y - t.y) <= t.r) onTargetT += dt; else onTargetT = 0;
        if (onTargetT > 0.25) {
          stage = 1; stageT = 0;
          sfx('ok');
          say('Great! Now press R2 to shoot. R2 is the trigger on the back, under your right finger.');
        }
        if (!usedRight && !warnedLeft && (Math.abs(pad.lx || 0) > 0.5 || Math.abs(pad.ly || 0) > 0.5)) {
          warnedLeft = true;
          say('That is the left stick. Try the RIGHT stick, the one near the shape buttons.');
        }
        if (stageT > 20 && !usedRight) { stageT = 0; say('Push the right stick gently, towards the blue circle.'); }
      } else if (stage === 1) {
        if (stageT > 15) { stageT = 0; say('Press R2, the trigger at the back on the right, under your finger.'); }
      } else if (stage === 3) {
        if (stageT > 12 && !usedL2) { stageT = 0; say('Try holding L2, the left trigger at the back, while you move the right stick.'); }
      }
    }

    function lessonHit() {
      if (stage <= 1) { lessonEnter(2); return; }
      stageCount++;
      if (stage === 2) {
        if (stageCount >= 3) lessonEnter(3); else spawn({ r: 110, speed: 0 });
      } else if (stage === 3) {
        if (stageCount >= 2) lessonEnter(4); else spawn({ r: 42, speed: 0 });
      } else if (stage === 4) {
        if (stageCount >= 3) lessonEnter(5); else spawn({ r: 95, speed: 90 });
      }
    }

    // ---- free mode flow ----
    function ensureTargets(dt) {
      const goodActive = targets.filter((t) => !t.decoy).length;
      const want = L.simult || 1;
      if (goodActive < want && st.goodDone + goodActive < L.count) {
        spawnDelay -= dt;
        if (spawnDelay <= 0) {
          spawn({ track: L.track || 0 });
          spawnDelay = L.life ? 0.45 : 0.15;
        }
      }
      if (L.decoys) {
        decoyMove -= dt;
        const dec = targets.filter((t) => t.decoy);
        if (dec.length < 1 || decoyMove <= 0) {
          targets = targets.filter((t) => !t.decoy);
          spawn({ decoy: true, r: L.r + 5 });
          if (Math.random() < 0.5) spawn({ decoy: true, r: L.r + 5 });
          decoyMove = rand(2.5, 4);
        }
      }
      if (st.goodDone >= L.count && targets.filter((t) => !t.decoy).length === 0) endLevel();
    }

    // ---- shooting ----
    function fire() {
      cooldown = 0.12;
      recoil = 1;
      st.shots++;
      sfx('shoot');
      rumble(0.25, 0.15, 70);
      let hit = null;
      for (let i = targets.length - 1; i >= 0; i--) {
        const t = targets[i];
        if (Math.hypot(cross.x - t.x, cross.y - t.y) <= t.r) { hit = t; break; }
      }
      if (!hit) {
        stageMiss++;
        if (lesson && stage === 1) msgShow('Nearly! Put the cross on the circle, then press R2.');
        fx.push({ x: cross.x, y: cross.y, r0: 6, r1: 26, t: 0, d: 0.2, color: DIM });
        return;
      }
      if (hit.decoy) {
        st.decoyHits++;
        sfx('bump');
        rumble(0.4, 0, 120);
        msgShow('Oops — red means don\'t shoot. That\'s okay!', 1.6, RED);
        burst(hit.x, hit.y, hit.r, RED, 8);
        targets.splice(targets.indexOf(hit), 1);
        return;
      }
      if (hit.need) return; // tracking targets fill by aiming, not shooting
      st.hits++;
      const rt = (time - hit.born) * 1000;
      st.rts.push(rt);
      sfx('hit');
      rumble(0.5, 0.6, 120);
      burst(hit.x, hit.y, hit.r, GREEN);
      targets.splice(targets.indexOf(hit), 1);
      msgShow('Hit!  ' + Math.round(rt) + ' ms', 1.0, GREEN);
      if (lesson) lessonHit();
      else st.goodDone++;
    }

    // ---- per-frame ----
    const curve = (m) => 0.12 * m + 0.88 * m * m * Math.sqrt(m);

    function updateAim(dt) {
      let rx = pad.rx || 0, ry = pad.ry || 0;
      if (settings.invertY) ry = -ry;
      const m = Math.min(1, Math.hypot(rx, ry));
      if (m > 0.05) usedRight = true;
      slow = (pad.l2v || 0) > 0.25 || down('l2');
      if (slow) usedL2 = true;
      let speed = 1250 * (settings.lookSens || 1) * (slow ? 0.33 : 1);
      const aa = settings.aimAssist != null ? settings.aimAssist : 0.6;
      const assistScale = lesson ? 1 : L.assist;
      let best = Infinity, bestT = null;
      for (const t of targets) {
        if (t.decoy) continue;
        const d = Math.hypot(cross.x - t.x, cross.y - t.y) / (t.r * 2.2);
        if (d < best) { best = d; bestT = t; }
      }
      if (bestT && best < 1) speed *= 1 - clamp(aa * assistScale * 0.65 * (1 - best), 0, 0.7);
      if (m > 0) {
        const k = curve(m) / m;
        cross.x += rx * k * speed * dt;
        cross.y += ry * k * speed * dt;
      }
      // light stickiness: drift with a moving target while hovering it
      if (bestT && best < 0.45 && aa > 0) {
        cross.x += bestT.vx * dt * aa * assistScale * 0.5;
        cross.y += bestT.vy * dt * aa * assistScale * 0.5;
      }
      if (settings.gyroAim && pad.hasMotion && pad.gyro) {
        const gs = 14 * (settings.lookSens || 1) * (slow ? 0.4 : 1);
        const gy = Math.abs(pad.gyro.y) > 1.5 ? pad.gyro.y : 0;
        const gx = Math.abs(pad.gyro.x) > 1.5 ? pad.gyro.x : 0;
        cross.x -= gy * gs * dt;
        cross.y -= gx * gs * dt * (settings.invertY ? -1 : 1);
      }
      cross.x = clamp(cross.x, 20, view.W - 20);
      cross.y = clamp(cross.y, 20, 1060);
    }

    function updateTargets(dt) {
      const a = area();
      for (let i = targets.length - 1; i >= 0; i--) {
        const t = targets[i];
        const over = Math.hypot(cross.x - t.x, cross.y - t.y) <= t.r;
        t.hover = clamp(t.hover + (over ? dt : -dt) * 8, 0, 1);
        if (t.sp) {
          if (t.need) {
            t.turn -= dt;
            if (t.turn <= 0) {
              const ang = rand(0, Math.PI * 2);
              t.vx = Math.cos(ang) * t.sp; t.vy = Math.sin(ang) * t.sp; t.turn = rand(1, 2);
            }
          }
          t.x += t.vx * dt; t.y += t.vy * dt;
          if (t.x < a.x0 + t.r) { t.x = a.x0 + t.r; t.vx = Math.abs(t.vx); }
          if (t.x > a.x1 - t.r) { t.x = a.x1 - t.r; t.vx = -Math.abs(t.vx); }
          if (t.y < a.y0 + t.r) { t.y = a.y0 + t.r; t.vy = Math.abs(t.vy); }
          if (t.y > a.y1 - t.r) { t.y = a.y1 - t.r; t.vy = -Math.abs(t.vy); }
        }
        if (t.need) {
          st.totalT += dt;
          if (Math.hypot(cross.x - t.x, cross.y - t.y) <= t.r * 1.1) {
            t.prog += dt; st.onT += dt;
            rumbleT -= dt;
            if (rumbleT <= 0) { rumble(0.12, 0, 120); rumbleT = 0.25; }
            if (t.prog >= t.need) {
              targets.splice(i, 1);
              st.goodDone++; st.hits++;
              sfx('hit'); rumble(0.5, 0.6, 150);
              burst(t.x, t.y, t.r, GREEN);
              msgShow('Filled!', 1, GREEN);
            }
          }
          continue;
        }
        if (t.life && time - t.born > t.life) {
          targets.splice(i, 1);
          st.expired++;
          fx.push({ x: t.x, y: t.y, r0: t.r, r1: t.r * 0.3, t: 0, d: 0.25, color: DIM });
          if (!t.decoy) { st.goodDone++; msgShow('Missed that one — next!', 1, DIM); }
        }
      }
      for (let i = fx.length - 1; i >= 0; i--) { fx[i].t += dt; if (fx[i].t >= fx[i].d) fx.splice(i, 1); }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.9; p.vy *= 0.9;
        if (p.t >= p.d) parts.splice(i, 1);
      }
    }

    // ---- drawing ----
    function drawTarget(t) {
      const age = time - t.born;
      const sc = age < 0.3 ? Math.max(0.01, easeOutBack(age / 0.3)) : 1;
      const r = t.r * sc * (1 + t.hover * 0.06);
      const col = t.decoy ? RED : BLUE;
      // outer ring
      g.fillStyle = col;
      g.beginPath(); g.arc(t.x, t.y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = BG;
      g.beginPath(); g.arc(t.x, t.y, r * 0.78, 0, Math.PI * 2); g.fill();
      g.fillStyle = col;
      g.beginPath(); g.arc(t.x, t.y, r * 0.6, 0, Math.PI * 2); g.fill();
      if (t.decoy) {
        g.strokeStyle = FG; g.lineWidth = Math.max(4, r * 0.1); g.lineCap = 'round';
        const k = r * 0.28;
        g.beginPath(); g.moveTo(t.x - k, t.y - k); g.lineTo(t.x + k, t.y + k);
        g.moveTo(t.x + k, t.y - k); g.lineTo(t.x - k, t.y + k); g.stroke();
      } else {
        g.fillStyle = FG;
        g.beginPath(); g.arc(t.x, t.y, Math.max(4, r * 0.18), 0, Math.PI * 2); g.fill();
      }
      if (t.hover > 0 && !t.decoy) {
        g.globalAlpha = t.hover;
        g.strokeStyle = FG; g.lineWidth = 3;
        g.beginPath(); g.arc(t.x, t.y, r + 8, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 1;
      }
      if (t.need) {
        g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 10;
        g.beginPath(); g.arc(t.x, t.y, r + 20, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = GREEN; g.lineCap = 'round';
        g.beginPath();
        g.arc(t.x, t.y, r + 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (t.prog / t.need));
        g.stroke();
      }
      if (t.life) {
        const left = clamp(1 - age / t.life, 0, 1);
        g.strokeStyle = left < 0.3 ? GOLD : FG; g.lineWidth = 6; g.lineCap = 'round';
        g.beginPath(); g.arc(t.x, t.y, r + 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); g.stroke();
      }
      g.lineCap = 'butt';
    }

    function drawCross() {
      const x = cross.x, y = cross.y;
      const gap = 9 + recoil * 8;
      const onGood = targets.some((t) => !t.decoy && Math.hypot(x - t.x, y - t.y) <= t.r);
      const col = onGood ? GREEN : FG;
      g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 8; g.lineCap = 'round';
      const lines = () => {
        g.beginPath();
        g.moveTo(x - gap - 22, y); g.lineTo(x - gap, y);
        g.moveTo(x + gap, y); g.lineTo(x + gap + 22, y);
        g.moveTo(x, y - gap - 22); g.lineTo(x, y - gap);
        g.moveTo(x, y + gap); g.lineTo(x, y + gap + 22);
        g.stroke();
      };
      lines();
      g.strokeStyle = col; g.lineWidth = 4; lines();
      g.lineCap = 'butt';
      g.fillStyle = col; g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
      if (slowAnim > 0.01) {
        g.globalAlpha = slowAnim;
        g.strokeStyle = FG; g.lineWidth = 3;
        g.beginPath(); g.arc(x, y, 60 + (1 - slowAnim) * 40, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 1;
      }
    }

    function glyph(x, y, label, color) {
      // small dark pill with label, e.g. trigger names
      g.font = '600 26px ' + FONT;
      const w = Math.max(56, g.measureText(label).width + 26);
      g.fillStyle = '#26324a'; rrect(g, x, y - 22, w, 44, 10); g.fill();
      text(g, label, x + w / 2, y + 1, 26, color || FG, 'center', 'middle', 600);
      return w;
    }

    function drawHud() {
      const W = view.W;
      // top bar
      g.fillStyle = PANEL; g.fillRect(0, 0, W, 150);
      const title = lesson ? 'Aim Trainer · Lesson' : 'Aim Trainer · ' + L.name;
      text(g, title, 48, 66, 44, FG, 'left', 'alphabetic', 600);
      let line;
      if (lesson) {
        line = 'Step ' + Math.min(stage + 1, 5) + ' of 5 · ' + STAGE_TITLES[stage] + '     Hits ' + st.hits;
      } else if (L.track) {
        const ratio = st.totalT ? st.onT / st.totalT : 0;
        line = 'Filled ' + st.goodDone + ' / ' + L.count + '     On target ' + Math.round(ratio * 100) + '%';
      } else {
        const acc = st.shots ? Math.round((st.hits / st.shots) * 100) + '%' : '—';
        const avg = st.rts.length ? Math.round(st.rts.reduce((a, b) => a + b, 0) / st.rts.length) + ' ms' : '—';
        line = 'Hits ' + st.hits + ' / ' + L.count + '     Accuracy ' + acc + '     Reaction ' + avg;
      }
      text(g, line, 48, 118, 34, DIM);
      // controls legend (right)
      let x = W - 48;
      const items = [['R stick', 'Aim'], ['R2', 'Shoot'], ['L2', 'Steady']];
      if (lesson) items.push(['Hold △', 'Restart step']);
      g.font = '400 28px ' + FONT;
      for (let i = items.length - 1; i >= 0; i--) {
        const [k, v] = items[i];
        const tw = g.measureText(v).width;
        x -= tw;
        text(g, v, x, 76, 28, DIM, 'left', 'middle');
        g.font = '600 26px ' + FONT;
        const gw = Math.max(56, g.measureText(k).width + 26);
        x -= gw + 12;
        glyph(x, 76, k, k.includes('△') ? TRI : FG);
        x -= 36;
        g.font = '400 28px ' + FONT;
      }
      if (lesson && triHold > 0) {
        const p = triHold / 1.5;
        g.strokeStyle = TRI; g.lineWidth = 6;
        g.beginPath(); g.arc(W / 2, 540, 70, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); g.stroke();
        text(g, 'Restarting step…', W / 2, 650, 36, TRI, 'center');
      }
      if (msgT > 0) {
        g.globalAlpha = clamp(msgT / 0.3, 0, 1);
        text(g, msg, W / 2, 222, 46, msgColor, 'center', 'alphabetic', 600);
        g.globalAlpha = 1;
      }
    }

    function drawResult() {
      const W = view.W;
      const a = easeOut(clamp(resultT / 0.4, 0, 1));
      g.globalAlpha = a;
      g.fillStyle = 'rgba(5,8,16,0.75)'; g.fillRect(0, 150, W, 930);
      const y0 = 320 + (1 - a) * 30;
      g.fillStyle = PANEL; rrect(g, W / 2 - 560, y0, 1120, 400, 24); g.fill();
      text(g, lesson ? 'Lesson complete' : 'Level complete', W / 2, y0 + 100, 64, FG, 'center', 'alphabetic', 600);
      for (let i = 0; i < 3; i++) {
        const on = i < result.stars;
        const sx = W / 2 + (i - 1) * 110, sy = y0 + 200;
        const pop = clamp((resultT - 0.3 - i * 0.18) / 0.3, 0, 1);
        const sc = on ? easeOutBack(pop) || 0.001 : 1;
        star(sx, sy, 44 * Math.max(sc, 0.001), on ? GOLD : '#2c3850');
      }
      text(g, result.summary, W / 2, y0 + 320, 38, DIM, 'center');
      g.globalAlpha = 1;
    }

    function star(x, y, r, col) {
      g.fillStyle = col;
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? r * 0.45 : r;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.closePath(); g.fill();
    }

    function draw() {
      view.begin();
      for (const t of targets) drawTarget(t);
      for (const f of fx) {
        const p = f.t / f.d;
        g.globalAlpha = 1 - p;
        g.strokeStyle = f.color; g.lineWidth = 6 * (1 - p) + 1;
        g.beginPath(); g.arc(f.x, f.y, f.r0 + (f.r1 - f.r0) * easeOut(p), 0, Math.PI * 2); g.stroke();
      }
      for (const p of parts) {
        g.globalAlpha = 1 - p.t / p.d;
        g.fillStyle = p.color;
        g.fillRect(p.x - 4, p.y - 4, 8, 8);
      }
      g.globalAlpha = 1;
      if (!done) drawCross();
      drawHud();
      if (done && result) drawResult();
    }

    if (lesson) lessonEnter(0);
    else say(L.name + '. ' + L.desc);

    return {
      update(dt) {
        dt = Math.min(dt || 0, 0.1);
        time += dt;
        if (msgT > 0) msgT -= dt;
        recoil = Math.max(0, recoil - dt * 8);
        slowAnim += ((slow ? 1 : 0) - slowAnim) * Math.min(1, dt * 12);

        if (done) {
          resultT += dt;
          endTimer -= dt;
          updateTargets(dt);
          if (endTimer <= 0 && result) finish(result.stars, result.score, result.summary);
          draw();
          return;
        }

        updateAim(dt);
        updateTargets(dt);
        if (lesson) lessonUpdate(dt); else ensureTargets(dt);

        cooldown -= dt;
        const r2now = (pad.r2v || 0) > 0.5 || down('r2');
        const fired = (r2now && !r2prev) || pressed('r1');
        r2prev = r2now;
        if (fired && cooldown <= 0 && !done) fire();

        draw();
      },
      destroy() {
        try { pad.setTrigger && pad.setTrigger('right', 'off'); } catch (e) {}
        try { pad.rumble && pad.rumble(0, 0, 0); } catch (e) {}
        try { ctx.coach && ctx.coach.hide(); } catch (e) {}
        if (view.c.parentNode) view.c.parentNode.removeChild(view.c);
        targets = []; fx = []; parts = [];
      },
    };
  },
};
