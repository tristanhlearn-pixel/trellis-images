# Controller Coach

A calm, guided course that teaches a complete beginner to use a PlayStation 5 **DualSense** controller,
built for a Google TV (and later an Android TV APK wrapping a WebView). Every screen works with the controller alone:
**D-pad / left stick** to move, **✕** to select, **○** to go back, **Options** to pause.

```
npm install
npm run build      # → dist/index.html (single self-contained file)
npm test           # Playwright smoke test with a fake DualSense, screenshots in tests/out/
```

## What's inside
- **Course** (≤ 40 min, every lesson has a time cap): welcome & grip, ✕○□△, D-pad, L1/R1, L2/R2 (half/full squeeze,
  rumble, adaptive triggers when available), left stick + L3, right stick + R3, both sticks, touchpad (touch, swipe, click),
  motion tilt (skipped if unavailable), rumble, Create / Options / PS / Mute, then guided games: Aim, Quick-Time, First-Person,
  Explorer, then Graduation which unlocks **Free Play**.
- After every lesson: **Continue / Retry this lesson / Back to lesson list**. Any lesson can be replayed from the Lessons row.
  Inside a lesson, **hold △ for 1.5 s** to repeat the current step. Hints appear after inactivity; after 25 s on a step, ✕ skips it.
- **Free Play**: each game with a level picker (stars saved). **Controller Test**: live controller, rumble left/right,
  light bar colours, trigger effects, gyro/accel/touch readouts, "Connect advanced features (USB/Bluetooth)".
- **Helper menu**: press **H** on a keyboard, or hold **Create + Options for 2 s** → jump to any lesson, unlock Free Play, reset.
- The on-screen controller is a 3D model (`src/games/controller3d.js`) when WebGL works, otherwise an accurate 2D SVG
  (front view + top-edge view) measured from a dimensioned drawing (`src/core/controller2d.js`, `src/core/dsgeom.js`).
  Settings → "Controller picture" switches 3D/2D.

## Input sources (`src/core/input.js`)
1. **Gamepad API** (standard mapping) — buttons, sticks, analog triggers, rumble via `vibrationActuator`.
2. **WebHID DualSense driver** (`src/core/hid.js`, USB 0x01 / Bluetooth 0x31 reports): gyro, accelerometer, 2-finger touchpad,
   mute button, battery; output for rumble, light bar, player LEDs, mute LED and adaptive triggers (feedback / weapon / vibration).
   Needs a user gesture to connect (TV remote OK key or a click on the Controller Test button). When live, HID is the source of truth.
3. **Native bridge** (for the APK): if `window.AndroidBridge` exists, `vibrate(ms, weak, strong)`, `setLight(r,g,b)` and
   optionally `setTrigger(side, mode, json)` are called. The app accepts pushes via
   `window.__nativePad('{"gyro":{x,y,z},"accel":{x,y,z},"touch":[{active,x,y},{...}]}')`.
4. **Keyboard** (testing; TV remotes send arrows/Enter/Back):

Press **F1** in the app to show this list on screen.

| Keys | Control |
|---|---|
| W A S D | left stick (move) |
| Mouse (click a game to capture it) / I J K L | right stick (look) |
| Left click / C | R2 (shoot) · Right click / Z = L2 (aim) |
| Space / Enter | ✕ (jump / OK) |
| X / Ctrl | ○ (back / crouch) |
| R | □ (reload) |
| F / mouse wheel | △ |
| Q / E | L1 / R1 |
| Shift | L3 (sprint) · V / U = R3 |
| Arrow keys | D-pad |
| Esc / Backspace | Options (pause) |
| Tab | Create · **P** PS · **T** touchpad click · **M** mute |
| [ / ] | tilt (simulated motion) |
| H | Helper menu (jump to any lesson, unlock all games) |

## Caveats
- HID output (adaptive triggers, light bar, player LEDs, Bluetooth CRC) follows the published DualSense report layout but has
  not been verified on real hardware in this environment. Gamepad-API-only devices get rumble but no trigger effects/motion/touch.
- The PS button may return to the TV home screen, so the course only asks the user to *find* it.
