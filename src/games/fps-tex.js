// Procedural textures for the first-person facility (no image files: everything painted on canvas).
import * as THREE from 'three';

// ---------- tiny deterministic RNG + tileable fractal noise ----------
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const hash2 = (x, y, s) => {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
// Tileable value-noise fbm. Returns Float32Array w*h in ~0..1.
export function fbm(w, h, cells = 4, oct = 5, seed = 1, gain = 0.5) {
  const out = new Float32Array(w * h);
  let amp = 1, tot = 0, c = cells;
  for (let o = 0; o < oct; o++) {
    const cx = c, cy = Math.max(1, Math.round(c * h / w));
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * cy, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
      const y0 = iy % cy, y1 = (iy + 1) % cy;
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * cx, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
        const x0 = ix % cx, x1 = (ix + 1) % cx;
        const a = hash2(x0, y0, seed + o), b = hash2(x1, y0, seed + o), c2 = hash2(x0, y1, seed + o), d = hash2(x1, y1, seed + o);
        out[y * w + x] += amp * (a + (b - a) * sx + (c2 - a) * sy + (a - b - c2 + d) * sx * sy);
      }
    }
    tot += amp; amp *= gain; c *= 2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d') };
}
export function tex(c, { repeat = true, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
// Write RGB(0..1) via callback into canvas.
function paint(w, h, fn) {
  const { c, g } = canvas(w, h);
  const img = g.createImageData(w, h);
  const d = img.data;
  const col = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      fn(x, y, col);
      const i = (y * w + x) * 4;
      d[i] = sat(col[0]) * 255; d[i + 1] = sat(col[1]) * 255; d[i + 2] = sat(col[2]) * 255; d[i + 3] = col[3] == null ? 255 : sat(col[3]) * 255;
    }
  }
  g.putImageData(img, 0, 0);
  return { c, g };
}

// ---------- concrete block wall (2m x 2m per tile, 5 x 10 blocks) ----------
// painted: optional [r,g,b] paint colour with chips showing concrete underneath
function blockWall(paintCol, seed) {
  const S = 512, bw = S / 5, bh = S / 10;
  const n1 = fbm(S, S, 4, 5, seed), n2 = fbm(S, S, 32, 3, seed + 9), streak = fbm(S, S, 16, 3, seed + 21);
  const chip = fbm(S, S, 8, 5, seed + 33, 0.6);
  const bump = new Float32Array(S * S);
  const res = paint(S, S, (x, y, o) => {
    const row = Math.floor(y / bh), off = (row % 2) * bw * 0.5;
    const xx = (x + off) % S, col = Math.floor(xx / bw);
    const lx = xx - col * bw, ly = y - row * bh;
    const de = Math.min(lx, bw - lx, ly, bh - ly);
    const i = y * S + x;
    const hb = hash2(col, row, seed);
    const fine = n2[i], big = n1[i];
    // vertical grime streaks (sampled stretched)
    const st = streak[(Math.floor(y / 6) % (S)) * S + x] ;
    let r, g, b, ht;
    if (de < 3) {
      const m = 0.34 + fine * 0.12;
      r = m; g = m * 0.97; b = m * 0.92; ht = 0;
    } else {
      const bev = sstep(3, 9, de);
      let v = 0.56 * (0.88 + hb * 0.2) * (0.82 + fine * 0.36);
      if (ly < 9) v *= 1.06; // top edge catches light
      if (bh - ly < 8) v *= 0.85;
      v *= 0.72 + 0.28 * bev;
      r = v; g = v * 0.97; b = v * 0.91;
      ht = 0.5 + 0.5 * bev + (fine - 0.5) * 0.3;
      // pits
      if (hash2(x, y, seed + 7) > 0.996) { r *= 0.5; g *= 0.5; b *= 0.5; ht -= 0.3; }
      if (paintCol) {
        const chipped = chip[i] > 0.62 || (de < 6 && chip[i] > 0.52);
        if (!chipped) {
          const pv = 0.85 + fine * 0.2;
          r = paintCol[0] * pv * (0.8 + 0.2 * bev); g = paintCol[1] * pv * (0.8 + 0.2 * bev); b = paintCol[2] * pv * (0.8 + 0.2 * bev);
        } else ht -= 0.1;
      }
    }
    // large grime + streaks
    const grime = 0.7 + 0.3 * sstep(0.25, 0.7, big);
    const str = 1 - 0.22 * sstep(0.55, 0.8, st);
    r *= grime * str; g *= grime * str; b *= grime * str * 0.98;
    bump[i] = ht;
    o[0] = r; o[1] = g; o[2] = b;
  });
  return { res, bump, S };
}
function bumpCanvas(bump, S) {
  return paint(S, S, (x, y, o) => { const v = bump[y * S + x]; o[0] = o[1] = o[2] = v; }).c;
}

// lower painted band: blocks painted teal, red stripe at top of band (v 0.57..0.6), dirt near floor.
function lowerWall(seed) {
  const { res, bump, S } = blockWall([0.13, 0.24, 0.23], seed);
  const { g } = res;
  // stripe at canvas y 0.4S .. 0.43S (world height ~1.14-1.2m)
  const n = fbm(S, 16, 16, 3, seed + 5);
  for (let x = 0; x < S; x++) {
    const v = 0.6 + n[(x % S)] * 0.4;
    g.fillStyle = `rgb(${Math.round(120 * v)},${Math.round(30 * v)},${Math.round(24 * v)})`;
    g.fillRect(x, S * 0.4, 1, S * 0.022);
  }
  // dirt rising from floor (bottom of band = canvas y S)
  const gr = g.createLinearGradient(0, S, 0, S * 0.78);
  gr.addColorStop(0, 'rgba(20,16,10,0.7)'); gr.addColorStop(1, 'rgba(20,16,10,0)');
  g.fillStyle = gr; g.fillRect(0, S * 0.78, S, S * 0.22);
  // scuffs
  const r = rng(seed + 3);
  for (let i = 0; i < 60; i++) {
    g.strokeStyle = `rgba(${r() < 0.5 ? '200,200,190' : '10,10,10'},${0.05 + r() * 0.12})`;
    g.lineWidth = 1 + r() * 2;
    const x = r() * S, y = S * (0.5 + r() * 0.45);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 10 + r() * 40, y + (r() - 0.5) * 6); g.stroke();
  }
  return { c: res.c, bump: bumpCanvas(bump, S) };
}

// ---------- hexagon floor tiles (2m per texture) ----------
function hexFloor(seed) {
  const S = 512, NX = 16, NY = 9; // hex columns / double rows
  const W = S / NX, H2 = S / NY;   // lattice spacings (slightly squashed regular hex)
  const KY = (W / H2) * 1.7320508;
  const big = fbm(S, S, 3, 5, seed), fine = fbm(S, S, 48, 2, seed + 4), dirt = fbm(S, S, 6, 5, seed + 8, 0.6);
  const bump = new Float32Array(S * S);
  const res = paint(S, S, (x, y, o) => {
    let d1 = 1e9, d2 = 1e9, c1x = 0, c1y = 0, c2x = 0, c2y = 0, id = 0;
    const gx = Math.floor(x / W), gy = Math.floor(y / H2);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      for (let l = 0; l < 2; l++) {
        const cx = (gx + i + l * 0.5) * W, cy = (gy + j + l * 0.5) * H2;
        const dx = x - cx, dy = (y - cy) * KY;
        const d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; c2x = c1x; c2y = c1y; d1 = d; c1x = cx; c1y = cy; id = (((gx + i) % NX + NX) % NX) * 131 + (((gy + j) % NY + NY) % NY) * 7 + l; }
        else if (d < d2) { d2 = d; c2x = cx; c2y = cy; }
      }
    }
    const sep = Math.hypot(c2x - c1x, (c2y - c1y) * KY) || 1;
    const edge = (d2 - d1) / (2 * sep * 1.0);
    const i = y * S + x;
    const h = hash2(id, 3, seed);
    let base = h < 0.12 ? [0.2, 0.2, 0.19] : h < 0.5 ? [0.42, 0.41, 0.37] : h < 0.85 ? [0.36, 0.36, 0.33] : [0.47, 0.44, 0.38];
    let v = 0.85 + fine[i] * 0.3;
    const e = sstep(0.6, 4.5, edge);
    let r, g, b;
    if (edge < 1.6) { const m = 0.1 + fine[i] * 0.06; r = g = m; b = m * 0.9; bump[i] = 0; }
    else {
      // bevel: lighter on upper side, darker lower side
      const dirY = (y - c1y) / (H2 * 0.6);
      const bev = (1 - e) * (dirY < 0 ? 0.12 : -0.18);
      r = base[0] * v * (0.75 + 0.25 * e) + bev; g = base[1] * v * (0.75 + 0.25 * e) + bev; b = base[2] * v * (0.75 + 0.25 * e) + bev;
      bump[i] = 0.4 + 0.6 * e + (fine[i] - 0.5) * 0.15;
      // occasional crack / chipped tile
      if (h > 0.93 && Math.abs(Math.sin((x - c1x) * 0.3 + (y - c1y) * 0.17 + h * 40)) < 0.06) { r *= 0.4; g *= 0.4; b *= 0.4; bump[i] = 0.2; }
    }
    const dk = 0.55 + 0.45 * sstep(0.3, 0.68, big[i]);
    const dt = sstep(0.55, 0.8, dirt[i]);
    r = r * dk * (1 - dt * 0.45) + dt * 0.05; g = g * dk * (1 - dt * 0.5) + dt * 0.04; b = b * dk * (1 - dt * 0.6) + dt * 0.02;
    o[0] = r; o[1] = g; o[2] = b;
  });
  return { c: res.c, bump: bumpCanvas(bump, S) };
}

// ---------- ceiling concrete with formwork boards (4m) ----------
function ceiling(seed) {
  const S = 512;
  const n = fbm(S, S, 4, 5, seed), f = fbm(S, S, 64, 2, seed + 1), stain = fbm(S, S, 5, 5, seed + 2, 0.65);
  return paint(S, S, (x, y, o) => {
    const i = y * S + x;
    const board = Math.floor(y / 32);
    const ly = y % 32;
    let v = 0.42 * (0.9 + hash2(board, 1, seed) * 0.15) * (0.85 + f[i] * 0.3) * (0.75 + 0.25 * n[i]);
    if (ly < 2) v *= 0.55;
    if (x % 128 < 2) v *= 0.6; // panel joints
    const s = sstep(0.6, 0.85, stain[i]);
    o[0] = v * (1 - s * 0.4) + s * 0.04; o[1] = v * (1 - s * 0.45) + s * 0.03; o[2] = v * (1 - s * 0.55);
  }).c;
}

// ---------- generic worn metal (light grey, tinted by material colour) ----------
function wornMetal(seed, base = 0.75) {
  const S = 256;
  const n = fbm(S, S, 4, 5, seed), f = fbm(S, S, 32, 3, seed + 3);
  const res = paint(S, S, (x, y, o) => {
    const i = y * S + x;
    const v = base * (0.78 + 0.22 * n[i]) * (0.9 + 0.2 * f[i]);
    o[0] = v; o[1] = v; o[2] = v;
  });
  const g = res.g, r = rng(seed);
  for (let k = 0; k < 220; k++) {
    g.strokeStyle = `rgba(255,255,255,${0.05 + r() * 0.12})`; g.lineWidth = 0.6 + r();
    const x = r() * S, y = r() * S, a = r() * Math.PI, l = 4 + r() * 22;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  for (let k = 0; k < 18; k++) {
    const x = r() * S, y = r() * S, rad = 3 + r() * 14;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(70,40,20,0.35)'); gr.addColorStop(1, 'rgba(70,40,20,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return res.c;
}

// ---------- wood ----------
function wood(seed, col = [0.42, 0.26, 0.14]) {
  const S = 256;
  const n = fbm(S, S, 2, 4, seed), f = fbm(S, S, 64, 2, seed + 1);
  return paint(S, S, (x, y, o) => {
    const i = y * S + x;
    const w = Math.sin((x * 0.11 + n[i] * 14) * 3.0) * 0.5 + 0.5;
    const v = (0.7 + 0.25 * w) * (0.9 + f[i] * 0.2);
    const plank = Math.floor(x / 64);
    const pv = 0.85 + hash2(plank, 2, seed) * 0.25;
    const gap = x % 64 < 2 ? 0.35 : 1;
    o[0] = col[0] * v * pv * gap; o[1] = col[1] * v * pv * gap; o[2] = col[2] * v * pv * gap;
  }).c;
}

// ---------- locker front (one locker 0.5m wide x 1.9m) ----------
function lockerFront(seed) {
  const W = 128, H = 480;
  const n = fbm(W, H, 2, 4, seed), f = fbm(W, H, 16, 3, seed + 2);
  const res = paint(W, H, (x, y, o) => {
    const i = y * W + x;
    let v = 0.85 + n[i] * 0.2 + f[i] * 0.1;
    let r = 0.25 * v, g = 0.3 * v, b = 0.22 * v;
    if (x < 4 || x > W - 5 || y < 4 || y > H - 5) { r *= 0.35; g *= 0.35; b *= 0.35; }
    // vents
    const inVent = (yy) => y > yy && y < yy + 44 && x > 30 && x < 98 && (y - yy) % 8 < 3;
    if (inVent(24) || inVent(H - 76)) { r *= 0.15; g *= 0.15; b *= 0.15; }
    // paint chips
    if (f[i] > 0.72) { r = 0.32; g = 0.3; b = 0.28; }
    // rust at bottom
    const rust = sstep(H * 0.85, H, y) * n[i];
    r += rust * 0.12; g -= rust * 0.03; b -= rust * 0.05;
    o[0] = r; o[1] = g; o[2] = b;
  });
  const g = res.g;
  g.fillStyle = '#121310'; g.fillRect(96, 200, 10, 70);
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(96, 200, 3, 70);
  g.fillStyle = '#c9c1a8'; g.fillRect(40, 120, 48, 24);
  g.fillStyle = '#222'; g.font = 'bold 20px monospace'; g.textAlign = 'center';
  g.fillText(String(10 + Math.floor(rng(seed)() * 80)).padStart(3, '0'), 64, 139);
  return res.c;
}

// ---------- filing cabinet front (0.5m x 1.3m, 4 drawers) ----------
function cabinetFront(seed) {
  const W = 128, H = 330;
  const f = fbm(W, H, 16, 3, seed);
  const res = paint(W, H, (x, y, o) => {
    const v = 0.85 + f[y * W + x] * 0.2;
    let r = 0.42 * v, g = 0.4 * v, b = 0.34 * v;
    const dy = y % (H / 4);
    if (dy < 3 || x < 3 || x > W - 4) { r *= 0.3; g *= 0.3; b *= 0.3; }
    o[0] = r; o[1] = g; o[2] = b;
  });
  const g = res.g;
  for (let k = 0; k < 4; k++) {
    const y0 = k * H / 4;
    g.fillStyle = '#d8d0b5'; g.fillRect(44, y0 + 16, 40, 16);
    g.fillStyle = '#555'; g.fillRect(48, y0 + 22, 32, 2);
    g.fillStyle = '#1a1a1a'; g.fillRect(40, y0 + 42, 48, 9);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(40, y0 + 42, 48, 2);
  }
  return res.c;
}

// ---------- crate ----------
function crate(seed) {
  const S = 256;
  const c = wood(seed, [0.45, 0.33, 0.18]);
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(20,12,5,0.9)'; g.lineWidth = 18; g.strokeRect(9, 9, S - 18, S - 18);
  g.strokeStyle = 'rgba(255,230,180,0.08)'; g.lineWidth = 3; g.strokeRect(2, 2, S - 4, S - 4);
  g.save(); g.translate(S / 2, S / 2); g.rotate(Math.PI / 4);
  g.fillStyle = 'rgba(25,15,6,0.85)'; g.fillRect(-S * 0.7, -12, S * 1.4, 24);
  g.restore();
  g.fillStyle = 'rgba(20,20,20,0.55)'; g.font = 'bold 40px monospace'; g.textAlign = 'center';
  g.fillText('K-7', S / 2, S / 2 + 58);
  return c;
}

// ---------- hazard stripes ----------
function hazard(seed) {
  const W = 256, H = 64;
  const f = fbm(W, H, 16, 3, seed);
  return paint(W, H, (x, y, o) => {
    const s = Math.floor((x + y) / 32) % 2 === 0;
    const v = 0.8 + f[y * W + x] * 0.3;
    const worn = f[y * W + x] > 0.68;
    if (s && !worn) { o[0] = 0.85 * v; o[1] = 0.62 * v; o[2] = 0.08 * v; }
    else { o[0] = o[1] = o[2] = 0.08 * v + (worn ? 0.2 : 0); }
  }).c;
}

// ---------- posters atlas: 4 posters 256x384 ----------
function posters(seed) {
  const W = 256, H = 384;
  const { c, g } = canvas(W * 4, H);
  const r = rng(seed);
  const age = (x0) => {
    const n = fbm(64, 96, 4, 4, seed + x0);
    for (let y = 0; y < 96; y++) for (let x = 0; x < 64; x++) {
      const v = n[y * 64 + x];
      g.fillStyle = `rgba(80,60,30,${sat((v - 0.45) * 0.9)})`;
      g.fillRect(x0 + x * 4, y * 4, 4, 4);
    }
    const gr = g.createRadialGradient(x0 + W / 2, H / 2, H * 0.25, x0 + W / 2, H / 2, H * 0.62);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(40,25,10,0.55)');
    g.fillStyle = gr; g.fillRect(x0, 0, W, H);
    for (let k = 0; k < 4; k++) { g.strokeStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); const y = r() * H; g.moveTo(x0, y); g.lineTo(x0 + W, y + (r() - 0.5) * 40); g.stroke(); }
  };
  const font = (s, w = 'bold') => `${w} ${s}px Impact, "Arial Black", sans-serif`;
  // 1: red propaganda robot
  let x0 = 0;
  g.fillStyle = '#b3241c'; g.fillRect(x0, 0, W, H);
  g.fillStyle = '#e8dcc0'; g.fillRect(x0 + 12, 12, W - 24, H - 24);
  g.fillStyle = '#b3241c'; g.fillRect(x0 + 18, 18, W - 36, 250);
  g.fillStyle = '#111';
  g.beginPath(); g.moveTo(x0 + 70, 268); g.lineTo(x0 + 86, 110); g.quadraticCurveTo(x0 + 128, 60, x0 + 170, 110); g.lineTo(x0 + 186, 268); g.fill();
  g.fillStyle = '#ffdd55'; g.beginPath(); g.arc(x0 + 128, 140, 18, 0, 7); g.fill();
  g.fillStyle = '#111'; g.beginPath(); g.arc(x0 + 128, 140, 7, 0, 7); g.fill();
  g.fillStyle = '#111'; g.font = font(40); g.textAlign = 'center'; g.fillText('STAY ALERT', x0 + W / 2, 318);
  g.font = font(18, '600'); g.fillText('FACILITY 7 · SECURITY', x0 + W / 2, 348);
  age(x0);
  // 2: caution
  x0 = W;
  g.fillStyle = '#d9a514'; g.fillRect(x0, 0, W, H);
  g.fillStyle = '#111'; g.fillRect(x0 + 14, 14, W - 28, 60);
  g.fillStyle = '#d9a514'; g.font = font(44); g.fillText('CAUTION', x0 + W / 2, 62);
  g.save(); g.translate(x0 + W / 2, 190); g.fillStyle = '#111';
  for (let k = 0; k < 10; k++) { g.rotate(Math.PI / 5); g.fillRect(-12, -78, 24, 30); }
  g.beginPath(); g.arc(0, 0, 58, 0, 7); g.fill(); g.fillStyle = '#d9a514'; g.beginPath(); g.arc(0, 0, 24, 0, 7); g.fill();
  g.restore();
  g.fillStyle = '#111'; g.font = font(30); g.fillText('MACHINES', x0 + W / 2, 318); g.fillText('AT WORK', x0 + W / 2, 352);
  age(x0);
  // 3: retro progress poster
  x0 = W * 2;
  const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#1d4f6e'); sky.addColorStop(1, '#e09a52');
  g.fillStyle = sky; g.fillRect(x0, 0, W, H);
  g.fillStyle = '#f3e3c3'; g.beginPath(); g.arc(x0 + W / 2, 170, 70, 0, 7); g.fill();
  g.strokeStyle = '#1d2a33'; g.lineWidth = 5;
  for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(x0 + W / 2, 170, 100, 30, k * Math.PI / 3, 0, 7); g.stroke(); }
  g.fillStyle = '#1d2a33'; g.beginPath(); g.arc(x0 + W / 2, 170, 14, 0, 7); g.fill();
  g.fillStyle = '#1d2a33'; g.fillRect(x0, 280, W, 104);
  g.fillStyle = '#f3e3c3'; g.font = font(38); g.fillText('PROGRESS', x0 + W / 2, 328); g.font = font(22, '600'); g.fillText('THROUGH SCIENCE · 1962', x0 + W / 2, 360);
  age(x0);
  // 4: blueprint map
  x0 = W * 3;
  g.fillStyle = '#1b3550'; g.fillRect(x0, 0, W, H);
  g.strokeStyle = 'rgba(220,235,255,0.75)'; g.lineWidth = 2;
  for (let k = 0; k < 14; k++) { const xx = x0 + 20 + r() * (W - 80), yy = 40 + r() * 240; g.strokeRect(xx, yy, 20 + r() * 50, 15 + r() * 40); }
  g.strokeStyle = 'rgba(220,235,255,0.2)'; g.lineWidth = 1;
  for (let k = 0; k < W; k += 16) { g.beginPath(); g.moveTo(x0 + k, 0); g.lineTo(x0 + k, H); g.stroke(); }
  for (let k = 0; k < H; k += 16) { g.beginPath(); g.moveTo(x0, k); g.lineTo(x0 + W, k); g.stroke(); }
  g.fillStyle = '#e6eefc'; g.font = font(30); g.fillText('SECTOR 7', x0 + W / 2, 330); g.font = font(16, '600'); g.fillText('EVACUATION PLAN', x0 + W / 2, 356);
  age(x0);
  return c;
}

// ---------- paper sheet ----------
function paper(seed) {
  const W = 64, H = 88;
  const { c, g } = canvas(W, H);
  g.fillStyle = '#d6d0c0'; g.fillRect(0, 0, W, H);
  const r = rng(seed);
  g.fillStyle = 'rgba(40,40,40,0.55)';
  for (let y = 10; y < H - 8; y += 5) g.fillRect(7, y, 20 + r() * 30, 1.5);
  g.fillStyle = 'rgba(90,70,40,0.25)'; g.fillRect(0, 0, W, H);
  return c;
}

// ---------- shooting target face ----------
function targetFace() {
  const S = 256;
  const { c, g } = canvas(S, S);
  g.fillStyle = '#d8d0b8'; g.fillRect(0, 0, S, S);
  for (let k = 9; k >= 1; k--) {
    g.fillStyle = k <= 2 ? '#c0281e' : k % 2 ? '#1b1b1b' : '#d8d0b8';
    g.beginPath(); g.arc(S / 2, S / 2, k * 13.5, 0, 7); g.fill();
  }
  g.strokeStyle = '#d8d0b8'; g.lineWidth = 1.5;
  for (let k = 3; k <= 9; k += 2) { g.beginPath(); g.arc(S / 2, S / 2, k * 13.5, 0, 7); g.stroke(); }
  return c;
}

// ---------- signs (emissive) ----------
function signs() {
  const W = 256, H = 64;
  const { c, g } = canvas(W, H * 4);
  const row = (i, bg, fg, txt, size = 38) => {
    g.fillStyle = bg; g.fillRect(0, i * H, W, H);
    g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(5, i * H + 5, W - 10, H - 10);
    g.fillStyle = fg; g.font = `bold ${size}px "Arial Black", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(txt, W / 2, i * H + H / 2 + 2);
  };
  row(0, '#0f6b3a', '#c8ffd8', 'EXIT  ▶');
  row(1, '#7a0f0f', '#ffd0c8', 'ALARM');
  row(2, '#1f2a36', '#bfe0ff', 'SECTOR 7', 34);
  row(3, '#6b4a0f', '#ffe7b0', 'FIRING RANGE', 28);
  return c;
}

// ---------- small FX textures ----------
function radial(stops, S = 64) {
  const { c, g } = canvas(S, S);
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return c;
}
function flashTex() {
  const S = 128;
  const { c, g } = canvas(S, S);
  g.translate(S / 2, S / 2);
  const r = rng(7);
  for (let k = 0; k < 9; k++) {
    g.save(); g.rotate((k / 9) * Math.PI * 2 + r() * 0.3);
    const gr = g.createLinearGradient(0, 0, 0, -S / 2);
    gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = gr;
    const w = 5 + r() * 6, l = S * (0.3 + r() * 0.2);
    g.beginPath(); g.moveTo(-w, 0); g.lineTo(0, -l); g.lineTo(w, 0); g.fill();
    g.restore();
  }
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, S * 0.3);
  gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.4, 'rgba(255,200,110,0.8)'); gr.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = gr; g.fillRect(-S / 2, -S / 2, S, S);
  return c;
}
function jacketAlpha() {
  const W = 256, H = 64;
  const { c, g } = canvas(W, H);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#000';
  for (let row = 0; row < 4; row++) for (let k = 0; k < 7; k++) {
    const x = 20 + k * 32 + (row % 2) * 16, y = 8 + row * 16;
    g.beginPath(); g.ellipse(x, y, 9, 4, 0, 0, 7); g.fill();
  }
  return c;
}
function fabric(seed, col) {
  const S = 128;
  const n = fbm(S, S, 4, 4, seed), f = fbm(S, S, 64, 1, seed + 1);
  return paint(S, S, (x, y, o) => {
    const i = y * S + x;
    const weave = ((x + y) % 4 < 2 ? 0.92 : 1.05);
    const v = (0.75 + 0.3 * n[i]) * (0.85 + 0.3 * f[i]) * weave;
    o[0] = col[0] * v; o[1] = col[1] * v; o[2] = col[2] * v;
  }).c;
}
function crtScreen() {
  const W = 128, H = 96;
  const { c, g } = canvas(W, H);
  g.fillStyle = '#031a08'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#41ff7a'; g.font = '9px monospace';
  const r = rng(3);
  for (let y = 12; y < H - 4; y += 10) {
    let s = ''; const n = 4 + Math.floor(r() * 14);
    for (let k = 0; k < n; k++) s += 'ABCDEF0123456789 >'[Math.floor(r() * 18)];
    g.fillText(s, 6, y);
  }
  for (let y = 0; y < H; y += 2) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y, W, 1); }
  return c;
}

// ---------- build everything once (canvases cached across game starts: painting is the slow part) ----------
let CACHE = null;
function canvases() {
  if (CACHE) return CACHE;
  const lw = lowerWall(11), up = blockWall(null, 5), hf = hexFloor(21);
  CACHE = {
    wallUpper: up.res.c, wallUpperBump: bumpCanvas(up.bump, up.S), wallLower: lw.c, wallLowerBump: lw.bump,
    floor: hf.c, floorBump: hf.bump, ceiling: ceiling(31), metal: wornMetal(41, 0.8), metalDark: wornMetal(43, 0.55),
    wood: wood(51), woodDark: wood(53, [0.26, 0.13, 0.07]), locker: lockerFront(61), cabinet: cabinetFront(63),
    crate: crate(71), hazard: hazard(81), posters: posters(91), paper: paper(5), target: targetFace(), signs: signs(),
    crt: crtScreen(),
    glow: radial([[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,0.55)'], [0.5, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']]),
    ring: radial([[0, 'rgba(255,255,255,0)'], [0.62, 'rgba(255,255,255,0)'], [0.78, 'rgba(255,255,255,1)'], [0.86, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']], 128),
    blob: radial([[0, 'rgba(0,0,0,0.85)'], [0.55, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]),
    flash: flashTex(), jacket: jacketAlpha(), glove: fabric(101, [0.2, 0.15, 0.11]), sleeve: fabric(103, [0.24, 0.26, 0.19]),
  };
  return CACHE;
}
export function makeTextures(high = true) {
  const C = canvases();
  const T = {};
  const lin = { srgb: false };
  T.wallUpper = tex(C.wallUpper); T.wallUpperBump = high ? tex(C.wallUpperBump, lin) : null;
  T.wallLower = tex(C.wallLower); T.wallLowerBump = high ? tex(C.wallLowerBump, lin) : null;
  T.floor = tex(C.floor, { aniso: 8 }); T.floorBump = high ? tex(C.floorBump, { srgb: false, aniso: 8 }) : null;
  for (const k of ['ceiling', 'metal', 'metalDark', 'wood', 'woodDark', 'crate', 'hazard', 'glove', 'sleeve']) T[k] = tex(C[k]);
  for (const k of ['locker', 'cabinet', 'posters', 'paper', 'target', 'signs', 'crt', 'flash']) T[k] = tex(C[k], { repeat: false });
  for (const k of ['glow', 'ring', 'blob']) T[k] = tex(C[k], { repeat: false, srgb: false });
  T.jacket = tex(C.jacket, lin);
  T.dispose = () => Object.values(T).forEach((t) => t && t.isTexture && t.dispose());
  return T;
}
