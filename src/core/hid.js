// WebHID DualSense driver: full input (incl. gyro/accel/touch/mute/battery) and output
// (rumble, lightbar, player LEDs, mute LED, adaptive triggers) over USB or Bluetooth.
const VID = 0x054c, PIDS = [0x0ce6, 0x0df2];
const FILTERS = PIDS.map((productId) => ({ vendorId: VID, productId }));

let CRC_T = null;
function crc32(bytes) {
  if (!CRC_T) { CRC_T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
  let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC_T[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Adaptive trigger effect -> 11 bytes
export function triggerBytes(mode, o = {}) {
  const b = new Uint8Array(11);
  const zonesFrom = (pos, strength) => { let active = 0, force = 0; const v = (Math.max(1, Math.min(8, strength)) - 1) & 7; for (let i = Math.max(0, Math.min(9, pos)); i < 10; i++) { active |= 1 << i; force |= v << (3 * i); } return [active, force >>> 0]; };
  if (mode === 'feedback') { // resistance from position (0..9) with strength (1..8)
    const [a, f] = zonesFrom(o.position ?? 3, o.strength ?? 6);
    b[0] = 0x21; b[1] = a & 0xff; b[2] = (a >> 8) & 0xff; b[3] = f & 0xff; b[4] = (f >>> 8) & 0xff; b[5] = (f >>> 16) & 0xff; b[6] = (f >>> 24) & 0xff;
  } else if (mode === 'weapon') { // click between start (2..7) and end (start+1..8)
    const s = Math.max(2, Math.min(7, o.start ?? 3)), e = Math.max(s + 1, Math.min(8, o.end ?? 6)), st = Math.max(1, Math.min(8, o.strength ?? 7));
    const z = (1 << s) | (1 << e); b[0] = 0x25; b[1] = z & 0xff; b[2] = (z >> 8) & 0xff; b[3] = st - 1;
  } else if (mode === 'vibration') {
    const [a, f] = zonesFrom(o.position ?? 2, o.amplitude ?? 6);
    b[0] = 0x26; b[1] = a & 0xff; b[2] = (a >> 8) & 0xff; b[3] = f & 0xff; b[4] = (f >>> 8) & 0xff; b[5] = (f >>> 16) & 0xff; b[6] = (f >>> 24) & 0xff; b[9] = Math.max(1, Math.min(255, o.frequency ?? 30));
  } else { b[0] = 0x05; }
  return b;
}

export function createHid(onState) {
  const st = {
    live: false, bt: false, dev: null, lastReport: 0,
    lx: 0, ly: 0, rx: 0, ry: 0, l2: 0, r2: 0, buttons: {},
    gyro: { x: 0, y: 0, z: 0 }, accel: { x: 0, y: 0, z: 1 }, touch: [{ active: false, x: 0, y: 0 }, { active: false, x: 0, y: 0 }],
    battery: null, charging: false,
  };
  const out = { weak: 0, strong: 0, r: 0, g: 0, b: 255, players: 0x04, mute: 0, trigR: triggerBytes('off'), trigL: triggerBytes('off'), dirty: true, trigDirty: true };
  let seq = 0, sendBusy = false;
  const supported = typeof navigator !== 'undefined' && !!navigator.hid;

  function parse(d, o) { // d: DataView, o: offset of the common input report
    const u = (i) => d.getUint8(o + i), s16 = (i) => d.getInt16(o + i, true);
    st.lx = u(0) / 127.5 - 1; st.ly = u(1) / 127.5 - 1; st.rx = u(2) / 127.5 - 1; st.ry = u(3) / 127.5 - 1;
    st.l2 = u(4) / 255; st.r2 = u(5) / 255;
    const b0 = u(7), b1 = u(8), b2 = u(9), hat = b0 & 0x0f, B = st.buttons;
    B.up = hat === 0 || hat === 1 || hat === 7; B.right = hat >= 1 && hat <= 3; B.down = hat >= 3 && hat <= 5; B.left = hat >= 5 && hat <= 7;
    B.square = !!(b0 & 0x10); B.cross = !!(b0 & 0x20); B.circle = !!(b0 & 0x40); B.triangle = !!(b0 & 0x80);
    B.l1 = !!(b1 & 1); B.r1 = !!(b1 & 2); B.l2 = !!(b1 & 4); B.r2 = !!(b1 & 8); B.create = !!(b1 & 16); B.options = !!(b1 & 32); B.l3 = !!(b1 & 64); B.r3 = !!(b1 & 128);
    B.ps = !!(b2 & 1); B.touchpad = !!(b2 & 2); B.mute = !!(b2 & 4);
    st.gyro.x = s16(15) / 1024; st.gyro.y = s16(17) / 1024; st.gyro.z = s16(19) / 1024;
    st.accel.x = s16(21) / 8192; st.accel.y = s16(23) / 8192; st.accel.z = s16(25) / 8192;
    for (let i = 0; i < 2; i++) {
      const p = o + 32 + i * 4, c = d.getUint8(p), b1_ = d.getUint8(p + 1), b2_ = d.getUint8(p + 2), b3_ = d.getUint8(p + 3);
      const t = st.touch[i]; t.active = !(c & 0x80);
      t.x = Math.min(1, (b1_ | ((b2_ & 0x0f) << 8)) / 1920); t.y = Math.min(1, ((b2_ >> 4) | (b3_ << 4)) / 1080);
    }
    const status = u(52); st.battery = Math.min(100, (status & 0x0f) * 10 + 5); st.charging = ((status >> 4) & 0x0f) === 1;
    st.live = true; st.lastReport = performance.now();
  }

  function onReport(e) {
    const d = e.data;
    if (e.reportId === 0x01 && d.byteLength >= 63) { st.bt = false; parse(d, 0); }
    else if (e.reportId === 0x31 && d.byteLength >= 64) { st.bt = true; parse(d, 1); }
    else if (e.reportId === 0x01 && d.byteLength < 63) { // BT simple report: request full mode
      st.bt = true; if (st.dev) st.dev.receiveFeatureReport(0x05).catch(() => {});
    }
    onState && onState(st);
  }

  async function open(dev) {
    if (!dev.opened) await dev.open();
    st.dev = dev; dev.addEventListener('inputreport', onReport);
    try { await dev.receiveFeatureReport(0x05); } catch (e) { /* USB may not need it */ }
    out.dirty = out.trigDirty = true; out.first = true;
    return true;
  }

  async function send() {
    if (!st.dev || !st.live || sendBusy) return;
    if (!out.dirty && !out.trigDirty) return;
    sendBusy = true;
    const c = new Uint8Array(47);
    c[0] = 0x01 | 0x02 | (out.trigDirty ? 0x0c : 0); // rumble + haptics select (+ triggers)
    c[1] = 0x01 | 0x04 | 0x10 | 0x02;                  // mic LED, lightbar, player LEDs, power save
    c[2] = Math.round(out.weak * 255); c[3] = Math.round(out.strong * 255);
    c[8] = out.mute;
    if (out.trigDirty) { c.set(out.trigR, 10); c.set(out.trigL, 21); }
    if (out.first) { c[38] = 0x02; c[41] = 0x02; out.first = false; } // fade out boot light so we control it
    c[42] = 0; c[43] = out.players; c[44] = out.r; c[45] = out.g; c[46] = out.b;
    out.dirty = out.trigDirty = false;
    try {
      if (!st.bt) await st.dev.sendReport(0x02, c);
      else {
        const r = new Uint8Array(77); r[0] = (seq++ & 0x0f) << 4; r[1] = 0x10; r.set(c, 2);
        const crcIn = new Uint8Array(1 + 1 + 73); crcIn[0] = 0xa2; crcIn[1] = 0x31; crcIn.set(r.subarray(0, 73), 2);
        const crc = crc32(crcIn); r[73] = crc & 0xff; r[74] = (crc >>> 8) & 0xff; r[75] = (crc >>> 16) & 0xff; r[76] = (crc >>> 24) & 0xff;
        await st.dev.sendReport(0x31, r);
      }
    } catch (e) { /* ignore transient */ }
    sendBusy = false;
  }

  return {
    supported, st,
    async connect() { // must be called from a user gesture (click / remote OK key)
      if (!supported) throw new Error('WebHID not available in this browser');
      const devs = await navigator.hid.requestDevice({ filters: FILTERS });
      if (!devs.length) return false; return open(devs[0]);
    },
    async autoConnect() { if (!supported) return false; try { const d = (await navigator.hid.getDevices()).find((x) => x.vendorId === VID && PIDS.includes(x.productId)); if (d) return open(d); } catch (e) {} return false; },
    isLive() { return st.live && performance.now() - st.lastReport < 1000; },
    rumble(weak, strong) { out.weak = weak; out.strong = strong; out.dirty = true; },
    setLight(r, g, b) { out.r = r; out.g = g; out.b = b; out.dirty = true; },
    setPlayers(mask) { out.players = mask & 0x1f; out.dirty = true; },
    setMuteLed(on) { out.mute = on ? 1 : 0; out.dirty = true; },
    setTrigger(side, mode, opts) { const b = triggerBytes(mode, opts); if (side === 'left') out.trigL = b; else out.trigR = b; out.trigDirty = true; },
    tick() { send(); },
  };
}
