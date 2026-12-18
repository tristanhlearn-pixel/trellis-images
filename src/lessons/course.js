// The guided course. Every lesson has capSec; the sum stays ≤ 2400 s (40 minutes) so the course always ends on time.
import { G, anyBtn, info, press, sequence, hold, stick, sticks2, spin, trigBand, trigFull, touchStep, swipe, tilt, showMe, nameOf } from './steps.js';

const FACE = ['cross', 'circle', 'square', 'triangle'];
const DPAD = ['up', 'down', 'left', 'right'];
const where = { cross: 'the bottom one', circle: 'the one on the right', square: 'the one on the left', triangle: 'the top one' };

const stickLesson = (side, S, click) => [
  info(`This is the <b>${side === 'l' ? 'left' : 'right'} stick</b>. It's a little joystick under your ${side === 'l' ? 'left' : 'right'} thumb. ${side === 'l' ? 'In games it usually moves your character.' : 'In games it usually moves the camera — where you look.'}`),
  stick(side, 'up', `Gently push the ${S} stick <b>up</b>, away from you.`),
  stick(side, 'right', `Now push it to the <b>right</b>.`),
  stick(side, 'down', `Now pull it <b>down</b>, toward you.`),
  stick(side, 'left', `And to the <b>left</b>.`),
  spin(side, `Now roll it all the way <b>around in a circle</b>, like stirring a pot.`, `Keep the stick pushed out to the edge and slide it around.`),
  press(click, `The stick is also a button! Push it straight <b>down into the controller</b> until it clicks. That's called ${G(click)}.`, `Press the stick straight down, like pressing a doorbell, until you feel a click.`),
];

export const LESSONS = [
  { id: 'welcome', title: 'Welcome', icon: '👋', capSec: 90, steps: [
    anyBtn(`Hi! I'm your controller coach. We'll go slowly, one button at a time. There are no wrong answers.<br><span class="small dim">Press any button to start</span>`),
    info(`Hold the controller with both hands. The two handles rest in your palms, and your thumbs rest on top.`),
    info(`Your pointer fingers rest on the top edge — that's where the shoulder buttons are. The picture on screen always matches your controller, and the <b>yellow glow</b> shows what to press.`),
  ] },
  { id: 'shapes', title: 'The four shapes', icon: '✕', capSec: 180, steps: [
    press('cross', `On the right are four buttons with shapes. Press <b>Cross ${G('cross')}</b> — ${where.cross}. Press it 3 times.`, `${G('cross')} is the bottom button of the four on the right, under your right thumb.`, 3),
    press('circle', `${G('cross')} usually means <b>yes / OK</b>. Now press <b>Circle ${G('circle')}</b> — ${where.circle}.`, `${G('circle')} is the right-most of the four shape buttons.`),
    press('square', `${G('circle')} often means <b>back</b>. Now press <b>Square ${G('square')}</b> — ${where.square}.`, `${G('square')} is the left-most of the four shape buttons.`),
    press('triangle', `Now press <b>Triangle ${G('triangle')}</b> — ${where.triangle}.`, `${G('triangle')} is the top button of the four shapes.`),
    sequence(FACE, 5, (b) => `Press <b>${nameOf(b)}</b> ${G(b)}`, `Let's play a little game: press the shape I ask for.`),
  ] },
  { id: 'dpad', title: 'Direction buttons', icon: '✚', capSec: 120, steps: [
    press('up', `On the left are the <b>direction buttons</b>, called the D-pad. Press <b>up</b>.`, `The D-pad is under your left thumb. Press the top arrow.`),
    press('right', `Press <b>right</b>.`), press('down', `Press <b>down</b>.`), press('left', `Press <b>left</b>.`),
    sequence(DPAD, 5, (b) => `Press <b>${nameOf(b)}</b> on the D-pad`, `Great. Menus often use these. Press the direction I ask for.`),
  ] },
  { id: 'bumpers', title: 'L1 and R1', icon: '⎴', capSec: 90, steps: [
    press('l1', `On the top edge, under your left pointer finger, is <b>L1</b>. Press it.`, `Feel along the top edge on the left side. L1 is the button closest to you.`),
    press('r1', `And on the right side, <b>R1</b>. Press it.`, `R1 is on the top edge, right side, under your right pointer finger.`),
    hold(['l1', 'r1'], 0.5, `Now press and hold <b>L1 and R1 together</b>.`),
  ] },
  { id: 'triggers', title: 'L2 and R2 triggers', icon: '◗', capSec: 150, steps: [
    info(`Just behind L1 and R1 are the bigger <b>triggers</b>, L2 and R2. They can be squeezed a little or a lot — like a car's gas pedal.`),
    trigBand('l2', 0.25, 0.7, 1, `Squeeze <b>L2</b> gently, about <b>halfway</b>, and hold it inside the yellow box.`, `Squeeze L2 softly — watch the bar and keep it inside the yellow box.`),
    trigFull('l2', `Now squeeze <b>L2 all the way</b>.`, `Pull L2 until it stops.`, { mode: 'feedback', opts: { position: 2, strength: 5 } }),
    trigBand('r2', 0.25, 0.7, 1, `Your right finger now: squeeze <b>R2</b> about <b>halfway</b> and hold.`, `Squeeze R2 softly — keep the bar inside the yellow box.`),
    trigFull('r2', `Now pull <b>R2 all the way</b>, like pressing a trigger. You might feel it push back!`, `Pull R2 until it clicks and stops.`, { mode: 'weapon', opts: { start: 3, end: 6, strength: 7 } }),
  ] },
  { id: 'lstick', title: 'Left stick', icon: '◉', capSec: 150, steps: stickLesson('l', 'left', 'l3') },
  { id: 'rstick', title: 'Right stick', icon: '◉', capSec: 150, steps: stickLesson('r', 'right', 'r3') },
  { id: 'both', title: 'Both sticks', icon: '◎', capSec: 90, steps: [
    sticks2('up', 'up', `Games use both sticks at once. Push <b>both sticks up</b> together.`),
    sticks2('left', 'right', `Push the left stick <b>left</b> and the right stick <b>right</b> — arms wide open!`),
    sticks2('down', 'down', `Pull <b>both sticks down</b>, toward you.`),
  ] },
  { id: 'touchpad', title: 'Touchpad', icon: '▭', capSec: 120, steps: [
    touchStep(`The big flat panel in the middle is the <b>touchpad</b>. Rest a finger on it.`, `Touch the large flat panel at the top middle of the controller.`),
    swipe('right', `Slide your finger across it to the <b>right</b>.`),
    swipe('left', `And slide back to the <b>left</b>.`),
    press('touchpad', `The whole touchpad is also a button. <b>Press down</b> on it until it clicks.`, `Push down on the touchpad with your thumb until it clicks.`),
  ] },
  { id: 'motion', title: 'Tilting', icon: '↻', capSec: 90, steps: [
    tilt(true, `Your controller can feel movement. <b>Tilt it</b> to one side, like a steering wheel.`),
    tilt(false, `Now tilt it the <b>other way</b>.`),
  ], alt: [info(`Your controller can also feel tilting, like a steering wheel. This TV can't read that, so we'll skip it — no problem! (In Controller Test you can connect advanced features.)`)] },
  { id: 'rumble', title: 'Feel the rumble', icon: '〰', capSec: 60, steps: [
    { say: `The controller can <b>buzz</b> so you can feel what happens in a game. Press ${G('cross')} for a gentle buzz.`, target: ['cross'], check: (p) => { if (p.pressed('cross')) { p.rumble(0.7, 0, 500); return true; } return false; } },
    { say: `Now press ${G('circle')} for a <b>strong rumble</b>.`, target: ['circle'], check: (p) => { if (p.pressed('circle')) { p.rumble(0, 1, 700); return true; } return false; } },
  ] },
  { id: 'special', title: 'Special buttons', icon: '⋯', capSec: 150, steps: [
    press('create', `The tiny button left of the touchpad is <b>Create</b>. It's for pictures and videos. Press it.`, `Create is the small slim button at the top-left of the touchpad.`),
    { ...press('options', `The tiny button right of the touchpad is <b>Options</b>. In games it opens the <b>pause menu</b>. Press it.`, `Options is the small slim button at the top-right of the touchpad.`), allowOptions: true },
    showMe('ps', `Between the sticks is the <b>PS button</b> with the PlayStation logo. It turns the controller on. (Pressing it may leave this app, so just find it.)`, () => false),
    showMe('mute', `Just below it is the <b>Mute</b> button for the microphone. Press it.`, (p) => p.hid && p.hid.isLive()),
  ] },
  { id: 'aim', title: 'Aim Trainer', icon: '🎯', capSec: 180, game: 'aim' },
  { id: 'qte', title: 'Quick Buttons', icon: '⚡', capSec: 180, game: 'qte' },
  { id: 'fps', title: 'First-Person', icon: '👁', capSec: 240, game: 'fps' },
  { id: 'tps', title: 'Explorer', icon: '🧭', capSec: 240, game: 'tps' },
  { id: 'grad', title: 'Graduation', icon: '🎓', capSec: 30, steps: [
    info(`<b>You did it!</b> You now know every button on the controller. All games are unlocked in Free Play. You can replay any lesson whenever you like.`),
  ] },
];
export const TOTAL_CAP = LESSONS.reduce((a, l) => a + l.capSec, 0); // 2310 s ≤ 2400
