# Controller Coach — shared module contract

App: teaches a total beginner (the user's mom) to use a PS5 **DualSense** controller, on a Google TV
(later wrapped as an APK in an Android WebView). Big 10-foot UI, calm, encouraging, never punishing.
Guided course ≤ 40 min total, then Free Play of all games unlocks.

Build: `npm run build` → esbuild bundles `src/main.js` into single-file `dist/index.html`
(CSS from `src/styles.css`, template `src/index.html` with `/*CSS*/` and `/*JS*/` placeholders).
No network, no external assets, no image files — everything drawn in code (SVG/Canvas/three.js).
Target perf: Chromecast with Google TV (weak GPU) → low-poly, Lambert materials, no real shadows.

## File ownership
- Agent CORE: `src/index.html`, `src/styles.css`, `src/main.js`, `src/core/*`, `src/lessons/*`, `tests/*`, `README.md`
- Agent 2D:   `src/games/aim.js`, `src/games/qte.js`
- Agent 3D:   `src/games/fps.js`, `src/games/tps.js`, `src/games/world3d.js` (shared 3D helpers)

## ctx object (passed to every game/lesson)
```js
ctx.root      // HTMLElement: full-screen container to render into (position:relative, 100vw x 100vh). Clear it on destroy.
ctx.pad       // input (below)
ctx.sfx.play(name)       // 'click','ok','success','fail','shoot','hit','jump','pickup','whoosh','tick','step','levelup','bump'
ctx.coach.say(text, {voice=true}={})   // shows big caption bubble + speaks via speechSynthesis
ctx.coach.hide()
ctx.settings  // { lookSens:1 (0.5..2), invertY:false, aimAssist:0.6 (0..1), vibration:1 (0..1), gyroAim:false, renderScale:0.75 }
ctx.toast(text)          // small transient message
```

## ctx.pad (polled by the framework every frame BEFORE update(dt))
Button names: `cross circle square triangle l1 r1 l2 r2 l3 r3 up down left right create options ps touchpad mute`
```js
pad.down(name)      // held now
pad.pressed(name)   // went down this frame
pad.released(name)  // went up this frame
pad.anyPressed()    // any button went down this frame (returns name or null)
pad.lx, pad.ly, pad.rx, pad.ry   // -1..1, deadzoned, y POSITIVE = DOWN (stick pulled toward you)
pad.l2v, pad.r2v    // analog triggers 0..1
pad.touch           // [{active,x,y}, {active,x,y}] x,y 0..1 (only if pad.hasTouch)
pad.gyro, pad.accel // {x,y,z} deg/s and g (only if pad.hasMotion)
pad.hasTouch, pad.hasMotion, pad.connected, pad.name
pad.rumble(weak, strong, ms)              // 0..1 each, scaled by settings.vibration
pad.setLight(r,g,b)                        // lightbar 0..255 (no-op if unsupported)
pad.setTrigger('left'|'right', mode, opts) // mode 'off'|'feedback'|'weapon'|'vibration' (no-op if unsupported)
```
NOTE: `options` is reserved by the framework = pause menu. Games must not bind it. `ps` may leave the app on TV.

## Game module shape (default export)
```js
export default {
  id: 'aim', title: 'Aim Trainer', icon: '🎯', blurb: 'one short friendly sentence',
  levels: [{ name: 'Big & Easy', desc: '...' }, ...],   // ordered easy → hard (6–10 levels)
  // mode 'lesson' = guided beginner walkthrough (≤ capSec seconds, coach explains every control as it's introduced,
  //                 then calls onComplete). mode 'free' = play the given level index.
  start(ctx, { mode, level, capSec, onComplete, onExit }) {
    // build DOM/canvas inside ctx.root
    return {
      update(dt) {},   // dt seconds, called each frame while not paused
      destroy() {},    // remove everything, stop rumble/triggers
    };
  },
};
```
`onComplete({ stars: 0..3, score, summary: 'text' })` — call once when the lesson/level is finished.
In lesson mode: if capSec elapses, wrap up kindly and call onComplete anyway (guarantees the 40-min course).
Games should show a small on-screen control legend with PlayStation glyphs (✕ ○ □ △, L1 R1 L2 R2, L3 R3).
Use `ctx.pad.rumble` for feedback on hits/jumps and `setTrigger` (e.g. weapon resistance on R2 when firing).
Difficulty must ramp from "impossible to fail" to normal-game level across levels.

## VISUAL RULES (from the user — latest)
- Must look like a real **PlayStation 5 tutorial** (PS5 system UI quality): clean, premium, calm. Dark navy/black,
  white system-ui text, smooth subtle easing, PS-style focus outline, PS glyphs in real colors
  (✕ #7aa7e8, ○ #ef6b6b, □ #e48ed1, △ #5fd0a8). No cartoon decoration.
- **Everything by controller**: every screen/menu/setting navigable with D-pad/left stick + ✕ select + ○ back.
- **Retry**: every lesson can be replayed from a Lessons list; results card offers Continue / Retry / Lesson list;
  hold △ 1.5 s inside a lesson restarts the current step.
- **3D controller**: `src/games/controller3d.js` (3D agent) exports
  `createController3D(container, opts) -> { setState(pad), highlight(names[]), setLight(r,g,b), view(name), update(dt), destroy() }`
  — accurate three.js DualSense matching the reference drawing; core uses it as the hero visual (SVG fallback).
