// ctx.pad — unified controller input (Gamepad API + WebHID DualSense + Android native bridge + keyboard).
import { createHid } from './hid.js';

export const BUTTONS = ['cross', 'circle', 'square', 'triangle', 'l1', 'r1', 'l2', 'r2', 'create', 'options', 'l3', 'r3', 'up', 'down', 'left', 'right', 'ps', 'touchpad', 'mute'];
const STD = BUTTONS.slice(0, 18); // standard-mapping indices 0..17

// Keyboard fallback (also TV remotes: arrows + Enter + Back)
export const KEYMAP = {
  Enter: 'cross', ' ': 'cross', '1': 'cross', NumpadEnter: 'cross',
  '2': 'circle', '3': 'square', '4': 'triangle',
  Escape: 'options', Backspace: 'options', GoBack: 'options', BrowserBack: 'options',
  Tab: 'create', p: 'ps', t: 'touchpad', m: 'mute', r: 'l3', u: 'r3',
  q: 'l1', e: 'r1', z: 'l2', c: 'r2',
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
};
const STICKKEYS = { w: ['l', 0, -1], s: ['l', 0, 1], a: ['l', -1, 0], d: ['l', 1, 0], i: ['r', 0, -1], k: ['r', 0, 1], j: ['r', -1, 0], l: ['r', 1, 0] };

function dz(x, y, d = 0.14) {
  const m = Math.hypot(x, y); if (m < d) return [0, 0];
  const s = Math.min(1, (m - d) / (1 - d)) / m; return [x * s, y * s];
}

export function createPad(settings) {
  const cur = {}, prev = {};
  const keys = new Set();
  let kTrig = { l2: 0, r2: 0 };
  let mouseTouch = { active: false, x: 0, y: 0 };
  let tilt = 0; // keyboard tilt [ ]
  const native = { gyro: null, accel: null, touch: null, t: 0 };
  let rumbleUntil = 0, lastGp = null;
  const hid = createHid();

  const pad = {
    lx: 0, ly: 0, rx: 0, ry: 0, l2v: 0, r2v: 0,
    touch: [{ active: false, x: 0, y: 0 }, { active: false, x: 0, y: 0 }],
    gyro: { x: 0, y: 0, z: 0 }, accel: { x: 0, y: 0, z: 1 },
    hasTouch: false, hasMotion: false, connected: false, name: '', source: 'none',
    battery: null, lightColor: [0, 60, 255], muteLed: false, hid, lastInput: 0,
    down: (n) => !!cur[n], pressed: (n) => !!cur[n] && !prev[n], released: (n) => !cur[n] && !!prev[n],
    anyPressed() { for (const n of BUTTONS) if (cur[n] && !prev[n]) return n; return null; },
    rumble(weak, strong, ms = 200) {
      const v = settings.vibration ?? 1; weak = Math.min(1, weak * v); strong = Math.min(1, strong * v);
      if (v <= 0) return;
      rumbleUntil = performance.now() + ms;
      if (hid.isLive()) hid.rumble(weak, strong);
      else if (lastGp && lastGp.vibrationActuator) { try { lastGp.vibrationActuator.playEffect('dual-rumble', { duration: ms, weakMagnitude: weak, strongMagnitude: strong }); } catch (e) {} }
      if (window.AndroidBridge && window.AndroidBridge.vibrate) { try { window.AndroidBridge.vibrate(ms, weak, strong); } catch (e) {} }
    },
    setLight(r, g, b) {
      pad.lightColor = [r | 0, g | 0, b | 0];
      hid.setLight(r | 0, g | 0, b | 0);
      if (window.AndroidBridge && window.AndroidBridge.setLight) { try { window.AndroidBridge.setLight(r | 0, g | 0, b | 0); } catch (e) {} }
    },
    setTrigger(side, mode, opts = {}) { hid.setTrigger(side, mode, opts); if (window.AndroidBridge && window.AndroidBridge.setTrigger) { try { window.AndroidBridge.setTrigger(side, mode, JSON.stringify(opts)); } catch (e) {} } },
    setPlayerLeds(mask) { hid.setPlayers(mask); },
    get triggersSupported() { return hid.isLive() || !!(window.AndroidBridge && window.AndroidBridge.setTrigger); },
    setMouseTouch(active, x, y) { mouseTouch = { active, x, y }; },
    poll, keys,
  };

  // Native APK bridge: window.__nativePad('{"gyro":{x,y,z},"accel":{x,y,z},"touch":[{active,x,y},..]}')
  window.__nativePad = (json) => {
    try { const o = typeof json === 'string' ? JSON.parse(json) : json; if (o.gyro) native.gyro = o.gyro; if (o.accel) native.accel = o.accel; if (o.touch) native.touch = o.touch; native.t = performance.now(); } catch (e) {}
  };

  window.addEventListener('keydown', (e) => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (KEYMAP[k] || STICKKEYS[k] || k === '[' || k === ']') { e.preventDefault(); }
    keys.add(k); pad.lastInput = performance.now();
  });
  window.addEventListener('keyup', (e) => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; keys.delete(k); });
  window.addEventListener('blur', () => keys.clear());

  function poll(dt) {
    for (const n of BUTTONS) { prev[n] = cur[n]; cur[n] = false; }
    let lx = 0, ly = 0, rx = 0, ry = 0, l2 = 0, r2 = 0;
    const hidLive = hid.isLive();
    let gpName = '';
    lastGp = null;
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of gps) {
      if (!gp || !gp.connected) continue;
      lastGp = lastGp || gp; gpName = gpName || gp.id;
      if (hidLive) continue; // HID is the source of truth when live
      const b = gp.buttons;
      for (let i = 0; i < STD.length && i < b.length; i++) if (b[i] && (b[i].pressed || b[i].value > 0.5)) cur[STD[i]] = true;
      const a = gp.axes;
      if (Math.abs(a[0] || 0) > Math.abs(lx)) lx = a[0] || 0; if (Math.abs(a[1] || 0) > Math.abs(ly)) ly = a[1] || 0;
      if (Math.abs(a[2] || 0) > Math.abs(rx)) rx = a[2] || 0; if (Math.abs(a[3] || 0) > Math.abs(ry)) ry = a[3] || 0;
      if (b[6]) l2 = Math.max(l2, b[6].value); if (b[7]) r2 = Math.max(r2, b[7].value);
      if (gp.mapping !== 'standard' && b.length > 9 && a.length >= 6) { /* best effort */ }
    }
    if (hidLive) {
      const s = hid.st; for (const n in s.buttons) if (s.buttons[n]) cur[n] = true;
      lx = s.lx; ly = s.ly; rx = s.rx; ry = s.ry; l2 = s.l2; r2 = s.r2;
      pad.gyro = s.gyro; pad.accel = s.accel; pad.touch = s.touch; pad.battery = s.battery;
      pad.hasMotion = pad.hasTouch = true;
    }
    // keyboard
    for (const k of keys) { const n = KEYMAP[k]; if (n && n !== 'l2' && n !== 'r2') cur[n] = true; const sk = STICKKEYS[k]; if (sk) { if (sk[0] === 'l') { lx += sk[1]; ly += sk[2]; } else { rx += sk[1]; ry += sk[2]; } } }
    kTrig.l2 = keys.has('z') ? Math.min(1, kTrig.l2 + dt * 1.4) : 0; kTrig.r2 = keys.has('c') ? Math.min(1, kTrig.r2 + dt * 1.4) : 0;
    l2 = Math.max(l2, kTrig.l2); r2 = Math.max(r2, kTrig.r2);
    [lx, ly] = dz(Math.max(-1, Math.min(1, lx)), Math.max(-1, Math.min(1, ly)));
    [rx, ry] = dz(Math.max(-1, Math.min(1, rx)), Math.max(-1, Math.min(1, ry)));
    pad.lx = lx; pad.ly = ly; pad.rx = rx; pad.ry = ry;
    pad.l2v = l2 < 0.03 ? 0 : l2; pad.r2v = r2 < 0.03 ? 0 : r2;
    if (pad.l2v > 0.35) cur.l2 = true; if (pad.r2v > 0.35) cur.r2 = true;
    // native bridge motion/touch
    if (!hidLive && native.t && performance.now() - native.t < 1500) {
      if (native.gyro) { pad.gyro = native.gyro; pad.hasMotion = true; } if (native.accel) pad.accel = native.accel;
      if (native.touch) { pad.touch = native.touch; pad.hasTouch = true; }
    }
    // keyboard tilt / mouse finger (testing helpers)
    if (!hidLive) {
      const tk = (keys.has('[') ? -1 : 0) + (keys.has(']') ? 1 : 0);
      if (tk || tilt) { tilt += (tk * 0.9 - tilt) * Math.min(1, dt * 6); if (Math.abs(tilt) < 0.01 && !tk) tilt = 0; pad.accel = { x: tilt, y: 0, z: Math.sqrt(Math.max(0, 1 - tilt * tilt)) }; pad.gyro = { x: 0, y: 0, z: tk * 60 }; pad.hasMotion = true; }
      if (mouseTouch.active || pad._mt) { pad.touch = [{ ...mouseTouch }, { active: false, x: 0, y: 0 }]; pad.hasTouch = true; pad._mt = mouseTouch.active; }
    }
    if (cur.mute && !prev.mute) { pad.muteLed = !pad.muteLed; hid.setMuteLed(pad.muteLed); }
    if (rumbleUntil && performance.now() > rumbleUntil) { rumbleUntil = 0; if (hidLive) hid.rumble(0, 0); }
    pad.connected = hidLive || !!lastGp;
    pad.source = hidLive ? (hid.st.bt ? 'DualSense (Bluetooth, full features)' : 'DualSense (USB, full features)') : lastGp ? 'Gamepad' : keys.size ? 'Keyboard' : 'none';
    pad.name = hidLive ? 'DualSense Wireless Controller' : gpName;
    for (const n of BUTTONS) if (cur[n]) { pad.lastInput = performance.now(); break; }
    if (Math.abs(lx) + Math.abs(ly) + Math.abs(rx) + Math.abs(ry) + l2 + r2 > 0.2) pad.lastInput = performance.now();
    hid.tick();
  }
  hid.autoConnect();
  return pad;
}
