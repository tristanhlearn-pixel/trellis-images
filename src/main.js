// Controller Coach — app shell: screens, menus, frame loop.
import { createPad } from './core/input.js';
import { sfx, unlockAudio, createCoach } from './core/audio.js';
import { settings, progress, saveSettings, saveProgress, resetProgress } from './core/store.js';
import { h, glyph, hints, createNav } from './core/ui.js';
import { createControllerView } from './core/controllerView.js';
import { LESSONS } from './lessons/course.js';
import { runLesson } from './lessons/runner.js';
import aim from './games/aim.js';
import qte from './games/qte.js';
import fps from './games/fps.js';
import tps from './games/tps.js';

const GAMES = { aim, qte, fps, tps };
const GAME_LIST = [aim, qte, fps, tps];
if (!settings.ctrlView) settings.ctrlView = '3d';
sfx.enabled = settings.sound !== false;

const app = document.getElementById('app');
const pad = createPad(settings);
const coach = createCoach(settings);
const toastEl = document.getElementById('toast');
let toastT = 0;
function toast(text, ms = 2200) { toastEl.innerHTML = text; toastEl.classList.remove('show'); void toastEl.offsetWidth; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), ms); }

const ctx = { root: null, pad, sfx, coach, settings, toast, vars: {} };
let screen = null, overlay = null, screenEl = null;
window.__cc = { ctx, LESSONS, GAMES, get screen() { return screen; }, get overlay() { return overlay; }, go: (n, ...a) => SCREENS[n](...a) };

function go(build, kind) {
  closeOverlay();
  document.body.classList.toggle('inGame', kind === 'game');
  if (screen) { try { screen.destroy && screen.destroy(); } catch (e) { console.error(e); } }
  coach.hide();
  pad.setTrigger('left', 'off'); pad.setTrigger('right', 'off');
  app.innerHTML = '';
  screenEl = h('div', 'screen', null, app);
  ctx.root = screenEl;
  screen = build(screenEl) || {};
  screen.kind = kind;
}
function openOverlay(build, closable = false) {
  closeOverlay();
  const el = h('div', 'overlay', null, document.body);
  overlay = build(el) || {}; overlay.el = el; overlay.closable = closable;
}
function closeOverlay() { if (overlay) { const o = overlay; overlay = null; o.destroy && o.destroy(); o.el.remove(); } }

// generic menu card (results, pause, confirm)
function card(el, { title, sub, stars, items, back, focus = 0 }) {
  const c = h('div', 'card', null, el);
  if (title) h('h2', '', title, c);
  if (stars != null) h('div', 'stars', '★'.repeat(stars) + '☆'.repeat(3 - stars), c);
  if (sub) h('p', '', sub, c).style.textAlign = 'center';
  const list = h('div', 'list', null, c);
  const rows = items.map((it) => { const e = h('div', 'item', it.label, list); return [{ el: e, select: it.action, left: it.left, right: it.right }]; });
  hints(el, back ? [['cross', 'Select'], ['circle', 'Back']] : [['cross', 'Select']]);
  const nav = createNav(rows, { sfx, back, row: focus });
  return { update: (dt) => nav.update(pad, dt), rows };
}

// ---------- screens ----------
const SCREENS = {
  title() {
    go((el) => {
      const c = h('div', 'center', null, el);
      h('h1', '', 'Controller Coach', c);
      h('p', 'dim', 'Learn your PlayStation®5 controller, one button at a time.', c);
      const vbox = h('div', '', null, c); vbox.style.cssText = 'width:44vw;height:30vw';
      const view = createControllerView(vbox, { prefer3d: settings.ctrlView !== '2d', edge: false });
      const status = h('div', 'status', '', c);
      const help = h('p', 'small dim', '', c); help.style.maxWidth = '70vw';
      const go2 = h('h2', '', `Press any button`, c);
      let t = 0;
      return {
        update(dt) {
          t += dt; view.setState(pad); view.update && view.update(dt);
          go2.style.opacity = 0.55 + 0.45 * Math.cos(t * 2.5);
          status.innerHTML = pad.connected ? `Controller: <b>connected</b> <span class="dim">(${pad.source})</span>` : `Controller: <b class="no">not connected yet</b>`;
          help.innerHTML = pad.connected ? '' : (/iPad|iPhone/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'To pair on iPad: open <b>Settings → Bluetooth</b>. On the controller' : 'To pair on Google TV: open <b>Settings → Remotes & Accessories → Pair accessory</b>. On the controller') + ', hold <b>Create</b> and the <b>PS button</b> together until the light flashes. Then press any button here.<br><b>No controller?</b> Test with keyboard + mouse — press <b>F1</b> to see the keys.';
          if (pad.anyPressed() && t > 0.3) { sfx.play('ok'); SCREENS.home(); }
        },
        destroy() { view.destroy(); },
      };
    }, 'title');
  },

  home(focusRow = 0, focusCol) {
    go((el) => {
      el.style.padding = '3vw 4vw';
      const wrap = h('div', '', null, el); wrap.style.cssText = 'position:absolute;inset:0;padding:3vw 4vw 6vw;overflow:hidden';
      const head = h('div', '', null, wrap); head.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline';
      h('h1', '', 'Controller Coach', head).style.fontSize = 'calc(1.86 * var(--u))';
      const st = h('div', 'status', '', head);
      const hero = h('div', '', null, wrap); hero.style.cssText = 'min-height:8vw;margin:1vw 0 .5vw';
      const heroT = h('h2', '', '', hero), heroD = h('p', 'dim', '', hero);
      const rows = [], meta = [];
      const addRow = (title, items) => {
        h('div', 'rowTitle', title, wrap); const r = h('div', 'row', null, wrap); const nav = [];
        for (const it of items) {
          const t = h('div', 'tile' + (it.done ? ' done' : '') + (it.locked ? ' locked' : ''), `<div class="ic">${it.icon || ''}</div><div class="nm">${it.name}</div>${it.ds ? `<div class="ds">${it.ds}</div>` : ''}`, r);
          if (it.wide) t.style.width = '34vw';
          nav.push({ el: t, select: it.select, info: it }); 
        }
        rows.push(nav);
      };
      const next = Math.min(progress.lesson, LESSONS.length - 1);
      const courseDone = progress.freePlay && progress.lesson >= LESSONS.length;
      const lt = (l) => l.game && GAMES[l.game] ? GAMES[l.game].title : l.title;
      addRow('Course', [{ wide: true, icon: '▶', name: courseDone ? 'Course complete ✓' : progress.lesson ? `Continue: ${lt(LESSONS[next])}` : 'Start the course',
        ds: courseDone ? 'Replay any lesson below, or play the games.' : `Lesson ${next + 1} of ${LESSONS.length} · about 40 minutes in total`, desc: 'A calm, guided tour of every button. Takes about 40 minutes — you can stop any time.',
        select: () => SCREENS.lesson(courseDone ? 0 : next) }]);
      addRow('Lessons', LESSONS.map((l, i) => ({ icon: l.game && GAMES[l.game] ? GAMES[l.game].icon : l.icon, name: `${i + 1}. ${lt(l)}`, done: !!progress.done[l.id], desc: l.game ? (GAMES[l.game].blurb || '') : `Lesson ${i + 1}. About ${Math.round(l.capSec / 60) || 1} min.`, select: () => SCREENS.lesson(i) })));
      addRow('Games' + (progress.freePlay ? '' : ' — unlock by finishing the course'), GAME_LIST.map((g) => ({ icon: g.icon, name: g.title, locked: !progress.freePlay, desc: g.blurb, select: () => progress.freePlay ? SCREENS.levels(g) : toast('Finish the course to unlock Free Play — or use the Helper menu.') })));
      addRow('More', [
        { icon: '🎮', name: 'Controller Test', desc: 'See your controller live. Test rumble, light, triggers, touch and motion.', select: () => SCREENS.test() },
        { icon: '⚙', name: 'Settings', desc: 'Voice, sound, vibration, camera speed and more.', select: () => openSettings() },
        { icon: '?', name: 'Helper', desc: 'Jump to any lesson, unlock Free Play, or reset progress.', select: () => openHelper() },
      ]);
      hints(el, [['cross', 'Select'], ['circle', 'Back']]);
      const nav = createNav(rows, { sfx, back: () => SCREENS.title(), row: focusRow, col: focusCol != null ? focusCol : focusRow === 1 ? next : 0,
        onFocus: (it) => { heroT.textContent = it.info.name.replace(/^\d+\. /, ''); heroD.innerHTML = it.info.desc || ''; } });
      return { update(dt) { st.innerHTML = pad.connected ? `<b>●</b> ${pad.name ? 'Controller connected' : ''}` : '<b class="no">●</b> No controller'; nav.update(pad, dt); } };
    }, 'home');
  },

  lesson(index) {
    const lesson = LESSONS[index];
    progress.current = index; saveProgress();
    const finish = (res) => {
      progress.done[lesson.id] = true; progress.lesson = Math.max(progress.lesson, index + 1);
      if (lesson.id === 'grad') progress.freePlay = true;
      saveProgress(); sfx.play('levelup');
      const last = index >= LESSONS.length - 1;
      openOverlay((el) => card(el, {
        title: lesson.id === 'grad' ? 'Free Play unlocked!' : 'Lesson complete', stars: res.stars, sub: res.summary || '',
        items: [
          { label: last ? 'Go to Free Play' : `Continue: ${LESSONS[index + 1].game ? GAMES[LESSONS[index + 1].game].title : LESSONS[index + 1].title}`, action: () => last ? SCREENS.home(2) : SCREENS.lesson(index + 1) },
          { label: 'Retry this lesson', action: () => SCREENS.lesson(index) },
          { label: 'Back to lesson list', action: () => SCREENS.home(1, index) },
        ],
      }));
    };
    if (lesson.game) return SCREENS.game(GAMES[lesson.game], { mode: 'lesson', level: 0, capSec: lesson.capSec, onDone: finish, lessonIndex: index });
    go(() => runLesson(ctx, lesson, { index, total: LESSONS.length, onFinish: finish }), 'lesson');
  },

  game(mod, { mode, level = 0, capSec, onDone, lessonIndex }) {
    go((el) => {
      document.body.classList.add('inGame');
      const root = h('div', 'gameRoot', null, el);
      const gctx = Object.assign({}, ctx, { root });
      let done = false, t = 0, inst = null;
      const complete = (res = {}) => {
        if (done) return; done = true; res = Object.assign({ stars: 2, score: 0, summary: '' }, res);
        if (mode === 'free') {
          const b = progress.best[mod.id] = progress.best[mod.id] || {}; b[level] = Math.max(b[level] || 0, res.stars | 0); saveProgress();
          sfx.play('levelup');
          const hasNext = level + 1 < mod.levels.length;
          openOverlay((oel) => card(oel, { title: `${mod.levels[level].name} — complete`, stars: res.stars | 0, sub: res.summary || `Score: ${res.score}`,
            items: [
              ...(hasNext ? [{ label: `Next level: ${mod.levels[level + 1].name}`, action: () => SCREENS.game(mod, { mode: 'free', level: level + 1 }) }] : []),
              { label: 'Play again', action: () => SCREENS.game(mod, { mode: 'free', level }) },
              { label: 'Choose level', action: () => SCREENS.levels(mod, level) },
              { label: 'Home', action: () => SCREENS.home(2) },
            ] }));
        } else onDone && onDone(res);
      };
      const exit = () => { if (mode === 'free') SCREENS.levels(mod, level); else SCREENS.home(1, lessonIndex); };
      try { inst = mod.start(gctx, { mode, level, capSec, onComplete: complete, onExit: exit }); }
      catch (e) { console.error(e); h('div', 'center', `<h2>This game could not start on this device.</h2><p>Press ${glyph('cross')} to continue.</p>`, root); inst = { update() { if (pad.pressed('cross')) complete({ stars: 1, summary: 'Skipped.' }); } }; }
      return {
        restart: () => mode === 'free' ? SCREENS.game(mod, { mode, level }) : SCREENS.lesson(lessonIndex),
        update(dt) {
          t += dt;
          if (!done) { try { inst && inst.update && inst.update(dt); } catch (e) { console.error(e); } }
          if (mode === 'lesson' && !done && t > capSec + 20) { coach.say('Great job! Let\u2019s move on.'); complete({ stars: 2, summary: 'Good practice!' }); }
        },
        destroy() { try { inst && inst.destroy && inst.destroy(); } catch (e) { console.error(e); } root.remove(); },
      };
    }, mode === 'free' ? 'game' : 'lesson');
  },

  levels(mod, focus = 0) {
    go((el) => {
      const c = h('div', '', null, el); c.style.cssText = 'position:absolute;inset:0;padding:4vw 6vw;display:flex;gap:5vw';
      const left = h('div', '', null, c); left.style.cssText = 'width:30vw';
      h('div', '', `<div style="font-size:calc(3.72 * var(--u))">${mod.icon}</div>`, left); h('h1', '', mod.title, left).style.fontSize = 'calc(2.11 * var(--u))'; h('p', 'dim', mod.blurb || '', left);
      const desc = h('p', '', '', left); desc.style.marginTop = '2vw';
      const listBox = h('div', '', null, c); listBox.style.cssText = 'flex:1;overflow:hidden;max-height:84vh;padding:1vw';
      const list = h('div', 'list', null, listBox);
      const best = progress.best[mod.id] || {};
      const rows = mod.levels.map((l, i) => [{ el: h('div', 'item', `${i + 1}. ${l.name}<span class="val">${best[i] ? '★'.repeat(best[i]) + '☆'.repeat(3 - best[i]) : ''}</span>`, list), select: () => SCREENS.game(mod, { mode: 'free', level: i }), desc: l.desc }]);
      hints(el, [['cross', 'Play'], ['circle', 'Back']]);
      const nav = createNav(rows, { sfx, back: () => SCREENS.home(2, GAME_LIST.indexOf(mod)), row: focus, onFocus: (it) => { desc.textContent = it.desc || ''; } });
      return { update: (dt) => nav.update(pad, dt) };
    }, 'levels');
  },

  test() {
    go((el) => {
      const c = h('div', '', null, el); c.style.cssText = 'position:absolute;inset:0;display:flex;padding:2.5vw 3vw 7vw;gap:2vw';
      const vbox = h('div', '', null, c); vbox.style.cssText = 'flex:1.5;min-width:0;display:flex;align-items:center;justify-content:center';
      let view = createControllerView(vbox, { prefer3d: settings.ctrlView !== '2d', onTouch: (a, x, y) => pad.setMouseTouch(a, x, y) });
      const side = h('div', '', null, c); side.style.cssText = 'flex:1;display:flex;flex-direction:column;gap:1vw;min-width:0';
      h('h2', '', 'Controller Test', side);
      const ro = h('div', 'readout', '', side);
      const list = h('div', 'list', null, side); list.style.minWidth = '0';
      const COLORS = [['Blue', 0, 60, 255], ['Red', 255, 30, 30], ['Green', 0, 220, 60], ['Purple', 160, 40, 255], ['White', 255, 255, 255], ['Off', 0, 0, 0]];
      const TRIG = [['Off', 'off', {}], ['Resistance', 'feedback', { position: 2, strength: 6 }], ['Trigger click', 'weapon', { start: 3, end: 6, strength: 7 }], ['Vibrating', 'vibration', { position: 1, amplitude: 6, frequency: 30 }]];
      let ci = 0, ti = 0;
      const item = (label, fn, lr) => { const e = h('div', 'item', label, list); return [{ el: e, select: () => fn(e), left: lr && (() => lr(e, -1)), right: lr && (() => lr(e, 1)) }]; };
      const setColor = (e, d) => { ci = (ci + d + COLORS.length) % COLORS.length; const k = COLORS[ci]; pad.setLight(k[1], k[2], k[3]); e.innerHTML = `Light bar<span class="val">◀ ${k[0]} ▶</span>`; };
      const setTrig = (e, d) => { ti = (ti + d + TRIG.length) % TRIG.length; const k = TRIG[ti]; pad.setTrigger('left', k[1], k[2]); pad.setTrigger('right', k[1], k[2]); e.innerHTML = `Trigger effect<span class="val">◀ ${k[0]} ▶</span>`; if (!pad.triggersSupported && ti) toast('Trigger effects need advanced features (USB/Bluetooth connect).'); };
      const rows = [
        item('Rumble left (strong)', () => pad.rumble(0, 1, 600)),
        item('Rumble right (gentle)', () => pad.rumble(1, 0, 600)),
        item('Light bar<span class="val">◀ Blue ▶</span>', (e) => setColor(e, 1), setColor),
        item('Trigger effect<span class="val">◀ Off ▶</span>', (e) => setTrig(e, 1), setTrig),
        item('Connect advanced features (USB/Bluetooth)', async () => {
          try { const ok = await pad.hid.connect(); toast(ok ? 'Connected! Motion, touch, light and triggers are on.' : 'No controller chosen.'); }
          catch (e) { toast(pad.hid.supported ? 'Press OK on the TV remote (or click) to connect — the browser needs it.' : 'This browser cannot connect advanced features.'); }
        }),
        item('Back', () => SCREENS.home(3, 0)),
      ];
      hints(el, [['cross', 'Select'], ['options', 'Menu']]);
      const nav = createNav(rows, { sfx });
      const f = (v) => (v >= 0 ? ' ' : '') + v.toFixed(2);
      return {
        update(dt) {
          view.setState(pad); view.update && view.update(dt); nav.update(pad, dt);
          const held = ['cross', 'circle', 'square', 'triangle', 'l1', 'r1', 'l2', 'r2', 'l3', 'r3', 'up', 'down', 'left', 'right', 'create', 'options', 'ps', 'touchpad', 'mute'].filter((n) => pad.down(n));
          const t = pad.touch;
          ro.textContent = `Source   ${pad.source}${pad.battery != null ? `\nBattery  ${pad.battery}%` : ''}
L stick  ${f(pad.lx)} ${f(pad.ly)}   R stick ${f(pad.rx)} ${f(pad.ry)}
L2 ${f(pad.l2v)}   R2 ${f(pad.r2v)}
Gyro     ${pad.hasMotion ? `${f(pad.gyro.x)} ${f(pad.gyro.y)} ${f(pad.gyro.z)}` : 'not available'}
Accel    ${pad.hasMotion ? `${f(pad.accel.x)} ${f(pad.accel.y)} ${f(pad.accel.z)}` : 'not available'}
Touch    ${pad.hasTouch ? t.map((p) => p.active ? `(${p.x.toFixed(2)},${p.y.toFixed(2)})` : '–').join(' ') : 'not available'}
Held     ${held.join(' ') || '–'}`;
        },
        destroy() { view.destroy(); pad.setTrigger('left', 'off'); pad.setTrigger('right', 'off'); },
      };
    }, 'test');
  },
};

// ---------- overlays ----------
function openPause() {
  sfx.play('whoosh');
  const inLesson = screen && screen.kind === 'lesson';
  openOverlay((el) => card(el, { title: 'Paused', back: closeOverlay, items: [
    { label: 'Resume', action: closeOverlay },
    ...(screen && screen.restartStep ? [{ label: 'Repeat this step', action: () => { closeOverlay(); screen.restartStep(); } }] : []),
    ...(screen && screen.restart ? [{ label: inLesson ? 'Restart this lesson' : 'Restart level', action: () => screen.restart() }] : []),
    ...(inLesson && progress.current != null && !(screen && screen.restart) ? [{ label: 'Restart this lesson', action: () => SCREENS.lesson(progress.current) }] : []),
    { label: 'Settings', action: () => openSettings(true) },
    { label: inLesson ? 'Back to lesson list' : 'Quit to Home', action: () => SCREENS.home(inLesson ? 1 : 0, inLesson ? progress.current : 0) },
  ] }), true);
}
function openSettings(fromPause) {
  const S = [
    ['Voice coach', 'voice', 'bool'], ['Sound effects', 'sound', 'bool'], ['Vibration', 'vibration', [0, 0.25, 0.5, 0.75, 1]],
    ['Camera speed', 'lookSens', [0.5, 0.75, 1, 1.25, 1.5, 2]], ['Invert up/down look', 'invertY', 'bool'], ['Aim help', 'aimAssist', [0, 0.3, 0.6, 1]],
    ['Tilt to aim (gyro)', 'gyroAim', 'bool'], ['3D quality', 'renderScale', [0.5, 0.75, 1]], ['Controller picture', 'ctrlView', ['3d', '2d']],
  ];
  const fmt = (k, v) => typeof v === 'boolean' ? (v ? 'On' : 'Off') : k === 'ctrlView' ? v.toUpperCase() : k === 'vibration' || k === 'aimAssist' ? Math.round(v * 100) + '%' : k === 'renderScale' ? ({ 0.5: 'Fast', 0.75: 'Balanced', 1: 'Sharp' }[v] || v) : v + '×';
  openOverlay((el) => {
    const back = () => { saveSettings(); sfx.enabled = settings.sound !== false; if (fromPause) openPause(); else closeOverlay(); };
    const items = S.map(([label, k, opt]) => {
      const it = { label: '' };
      const paint = () => { if (it.el) it.el.innerHTML = `${label}<span class="val">◀ ${fmt(k, settings[k])} ▶</span>`; };
      const step = (d) => { if (opt === 'bool') settings[k] = !settings[k]; else { let i = opt.indexOf(settings[k]); if (i < 0) i = 0; settings[k] = opt[Math.max(0, Math.min(opt.length - 1, i + d))]; } paint(); saveSettings(); if (k === 'vibration' && settings.vibration) pad.rumble(0.5, 0.5, 200); };
      it.action = () => step(opt === 'bool' ? 0 : (opt.indexOf(settings[k]) >= opt.length - 1 ? -99 : 1)); it.left = () => step(-1); it.right = () => step(1); it.paint = paint;
      return it;
    });
    items.push({ label: 'Done', action: back });
    const cd = card(el, { title: 'Settings', items, back });
    cd.rows.forEach((r, i) => { if (items[i].paint) { items[i].el = r[0].el; items[i].paint(); } });
    return cd;
  }, true);
}
function openHelper() {
  let resetArm = false;
  openOverlay((el) => {
    const c = card(el, { title: 'Helper', back: closeOverlay, items: [
      { label: 'Unlock Free Play', action: () => { progress.freePlay = true; saveProgress(); toast('Free Play unlocked'); SCREENS.home(2); } },
      ...LESSONS.map((l, i) => ({ label: `Go to lesson ${i + 1}: ${l.game && GAMES[l.game] ? GAMES[l.game].title : l.title}${progress.done[l.id] ? ' ✓' : ''}`, action: () => SCREENS.lesson(i) })),
      { label: 'Controller Test', action: () => SCREENS.test() },
      { label: 'Reset all progress', action: () => { if (!resetArm) { resetArm = true; toast(`Press ${glyph('cross')} again to really reset`); return; } resetProgress(); toast('Progress reset'); SCREENS.title(); } },
      { label: 'Close', action: closeOverlay },
    ] });
    const cardEl = el.querySelector('.card'); cardEl.style.maxHeight = '88vh'; cardEl.style.overflow = 'hidden';
    return c;
  }, true);
}

// ---------- loop ----------
let last = performance.now(), comboT = 0;
const unlock = () => unlockAudio();
['keydown', 'pointerdown', 'click', 'touchstart'].forEach((e) => window.addEventListener(e, unlock, { passive: true }));
window.addEventListener('keydown', (e) => { if (e.key === 'h' || e.key === 'H') openHelper(); });

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  try {
    pad.poll(dt);
    if (pad.anyPressed()) unlockAudio();
    // helper: hold Create + Options for 2 s
    if (pad.down('create') && pad.down('options')) { comboT += dt; if (comboT > 2) { comboT = -99; openHelper(); } } else comboT = 0;
    if (pad.pressed('options') && !pad.down('create')) {
      if (overlay) { if (overlay.closable) closeOverlay(); }
      else if (screen && screen.kind !== 'title' && screen.kind !== 'home' && !screen.allowOptions) openPause();
      else if (screen && screen.kind === 'home') openSettings();
    }
    if (overlay) overlay.update && overlay.update(dt);
    else if (screen && screen.update) screen.update(dt);
  } catch (e) { console.error(e); }
  requestAnimationFrame(frame);
}
SCREENS.title();
requestAnimationFrame(frame);
