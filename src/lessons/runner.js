// Runs one controller lesson (step machine) inside ctx.root with the live hero controller.
import { h, glyph, hints } from '../core/ui.js';
import { createControllerView } from '../core/controllerView.js';

const PRAISE = ['Great!', 'Nice one!', 'Perfect!', 'You got it!', 'Lovely!', 'Well done!'];
const BTNS = ['cross', 'circle', 'square', 'triangle', 'l1', 'r1', 'up', 'down', 'left', 'right', 'create', 'touchpad', 'l3', 'r3'];

export function runLesson(ctx, lesson, { index, total, onFinish }) {
  const pad = ctx.pad;
  const root = h('div', 'lesson', null, ctx.root);
  const holder = h('div', 'ctrl', null, root);
  const view = createControllerView(holder, { prefer3d: ctx.settings.ctrlView !== '2d', onTouch: (a, x, y) => pad.setMouseTouch(a, x, y) });
  const meter = h('div', 'meter', '<i></i>', root), mfill = meter.firstChild;
  const prog = h('div', 'prog', '', root);
  hints(root, [['triangle', 'Hold: repeat step'], ['options', 'Pause']]);
  ctx.vars = ctx.vars || {};

  let steps = lesson.steps;
  if (lesson.alt && steps.some((s) => s.when && !s.when(pad))) steps = lesson.alt;
  let i = -1, st = null, s = {}, tStep = 0, tLesson = 0, phase = 'run', tPhase = 0, tHint = 0, tTri = 0, skipOffered = false;
  const api = {
    target(names) { view.highlight(names); },
    say(t) { ctx.coach.say(t); },
    meter(v) { mfill.style.width = Math.round(Math.max(0, Math.min(1, v)) * 100) + '%'; },
  };
  function setMeter(stp) {
    meter.classList.toggle('show', !!stp.meter);
    meter.querySelectorAll('.band').forEach((b) => b.remove());
    if (stp.band) { const b = h('div', 'band', null, meter); b.style.left = stp.band[0] * 100 + '%'; b.style.width = (stp.band[1] - stp.band[0]) * 100 + '%'; }
    api.meter(0);
  }
  const sayOf = (stp) => (stp.sayFn ? stp.sayFn(pad) : stp.say);
  function startStep(n) {
    if (st && st.cleanup) st.cleanup(s, ctx);
    i = n; st = steps[i]; s = {}; tStep = 0; tHint = 0; skipOffered = false; phase = 'run';
    if (st.when && !st.when(pad)) { if (i + 1 < steps.length) startStep(i + 1); else finish(false); return; }
    view.highlight(st.target || []); setMeter(st);
    ctx.coach.say(sayOf(st));
    if (st.init) st.init(s, ctx, api);
    prog.textContent = `Lesson ${index + 1} of ${total} · ${lesson.title} · step ${i + 1} of ${steps.length}`;
  }
  function finish(capped) {
    if (phase === 'end') return;
    phase = 'end'; if (st && st.cleanup) st.cleanup(s, ctx);
    view.highlight([]); meter.classList.remove('show');
    onFinish({ stars: capped ? 2 : 3, summary: capped ? 'Good practice! We moved on to keep things short.' : 'You learned: ' + lesson.title + '.' });
  }
  startStep(0);

  return {
    get allowOptions() { return !!(st && st.allowOptions && phase === 'run'); },
    restartStep() { if (phase !== 'end') { startStep(i); ctx.coach.say(st.hintFn ? st.hintFn(s) : st.hint || sayOf(st)); } },
    update(dt) {
      view.setState(pad); view.update && view.update(dt);
      if (phase === 'end') return;
      tLesson += dt; tStep += dt; tHint += dt;
      if (tLesson > lesson.capSec) { ctx.coach.say('Great work! Let\u2019s move on.'); finish(true); return; }
      if (phase === 'praise') { tPhase += dt; if (tPhase > 1.3) { if (i + 1 < steps.length) startStep(i + 1); else finish(false); } return; }
      // hold △ 1.5 s = restart the step with the hint
      if (pad.down('triangle') && !(st.target || []).includes('triangle')) { tTri += dt; if (tTri > 1.5) { tTri = -99; ctx.sfx.play('whoosh'); this.restartStep(); return; } } else if (!pad.down('triangle')) tTri = 0;
      if (st.check(pad, dt, s, ctx, api)) {
        phase = 'praise'; tPhase = 0; ctx.sfx.play('success'); pad.rumble(0.4, 0.2, 120);
        ctx.coach.say(PRAISE[Math.floor(Math.random() * PRAISE.length)]); view.highlight([]);
        return;
      }
      // gentle "wrong button" tip
      if (st.wrongTip) { const a = pad.anyPressed(); const tgt = (st.target || []); if (a && BTNS.includes(a) && !tgt.includes(a) && !(s.seq && s.seq[s.i] === a)) ctx.toast(`That was ${glyph(a)} — try the one glowing yellow`); }
      const idle = performance.now() - pad.lastInput > 8000;
      if (idle && tHint > 12) { tHint = 0; ctx.coach.say(st.hintFn ? st.hintFn(s) : st.hint || sayOf(st)); }
      if (tStep > 25 && !skipOffered && !(st.target || []).includes('cross')) { skipOffered = true; ctx.toast(`Stuck? That's okay — press ${glyph('cross')} to skip this step`); }
      if (skipOffered && pad.pressed('cross')) { ctx.sfx.play('ok'); phase = 'praise'; tPhase = 0.6; ctx.coach.say('No problem, let\u2019s keep going.'); }
    },
    destroy() { if (st && st.cleanup) st.cleanup(s, ctx); view.destroy(); root.remove(); ctx.coach.hide(); },
  };
}
