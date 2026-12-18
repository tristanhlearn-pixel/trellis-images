// Battle-royale style HUD for the third-person game: minimap + location name (top-right), compass (top),
// health + shield bars (bottom-centre), ammo + item hotbar (bottom-right), control legend (left),
// objective tracker (under the minimap), big map (touchpad). All DOM / canvas, sized in --u = min(1.15vw, 1.78vh) so it stays proportional on 16:9 TVs and 4:3 iPads.
import { terrainH, roadDist, ARENA, TOWN_NAME } from './tps-world.js';

const FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
const HEAD = '"Arial Black","Segoe UI Black",Impact,system-ui,sans-serif';
const GLYPH_COLOR = { cross: '#7aa7e8', circle: '#ef6b6b', square: '#e48ed1', triangle: '#5fd0a8' };
const GLYPH_SYM = { cross: '✕', circle: '○', square: '□', triangle: '△', up: '▲', down: '▼', left: '◀', right: '▶' };

export function glyphEl(key, size = 2.2) {
  const u = (k) => `calc(${(size * k).toFixed(3)} * var(--u))`;
  const g = document.createElement('span');
  const base = `display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;flex:none;height:${u(1)};` +
    `background:#15171c;color:#fff;font-family:${FONT};font-weight:700;border:calc(0.12 * var(--u)) solid rgba(255,255,255,0.45);`;
  if (GLYPH_COLOR[key]) {
    g.style.cssText = base + `width:${u(1)};border-radius:50%;color:${GLYPH_COLOR[key]};font-size:${u(key === 'circle' ? 0.62 : 0.55)};line-height:1`;
    g.textContent = GLYPH_SYM[key];
  } else if (GLYPH_SYM[key]) {
    g.style.cssText = base + `width:${u(1)};border-radius:${u(0.22)};font-size:${u(0.42)}`;
    g.textContent = GLYPH_SYM[key];
  } else if (key === 'ls' || key === 'rs') {
    g.style.cssText = base + `width:${u(1)};border-radius:50%;border:calc(0.16 * var(--u)) solid #fff;font-size:${u(0.45)}`;
    g.textContent = key === 'ls' ? 'L' : 'R';
  } else {
    const txt = { touchpad: 'Touchpad', create: 'Create', l3: 'L3', r3: 'R3' }[key] || key.toUpperCase();
    g.style.cssText = base + `min-width:${u(1.25)};padding:0 ${u(0.25)};border-radius:${u(0.3)};font-size:${u(0.42)}`;
    if (key === 'l3' || key === 'r3') g.style.borderRadius = '50%';
    g.textContent = txt;
  }
  return g;
}
function stickActive(pad, which) {
  if (which === 'ls') return Math.hypot(pad.lx || 0, pad.ly || 0) > 0.25;
  return Math.hypot(pad.rx || 0, pad.ry || 0) > 0.25;
}

// ---- inline SVG icons for the hotbar ----
const ICON = {
  pickaxe: '<svg viewBox="0 0 64 64"><path d="M14 54 L40 22" stroke="#8a5a33" stroke-width="7" stroke-linecap="round"/><path d="M14 54 L40 22" stroke="#c48a55" stroke-width="3" stroke-linecap="round"/><path d="M18 14 Q40 4 58 26 Q44 16 30 20 Z" fill="#dfe6ee" stroke="#5a6470" stroke-width="2.5" stroke-linejoin="round"/><rect x="34" y="16" width="10" height="10" rx="2" transform="rotate(40 39 21)" fill="#ff8a1f"/></svg>',
  wand: '<svg viewBox="0 0 64 64"><path d="M12 54 L40 26" stroke="#3a3f6b" stroke-width="7" stroke-linecap="round"/><path d="M12 54 L40 26" stroke="#7a86ff" stroke-width="2.5" stroke-linecap="round"/><circle cx="44" cy="22" r="9" fill="#7fd8ff"/><circle cx="44" cy="22" r="5" fill="#fff"/><path d="M44 4 L46 14 L56 16 L46 18 L44 28 L42 18 L32 16 L42 14 Z" fill="#fff" opacity="0.8"/></svg>',
  potion: '<svg viewBox="0 0 64 64"><rect x="26" y="6" width="12" height="10" rx="2" fill="#c9d2dc"/><path d="M24 16 H40 V24 Q52 30 50 44 Q48 58 32 58 Q16 58 14 44 Q12 30 24 24 Z" fill="#bfe9ff" stroke="#fff" stroke-width="2"/><path d="M16 40 Q32 34 48 40 Q48 56 32 56 Q16 56 16 40 Z" fill="#3fa9ff"/><circle cx="25" cy="34" r="3" fill="#fff" opacity="0.8"/></svg>',
  bomb: '<svg viewBox="0 0 64 64"><circle cx="30" cy="38" r="18" fill="#2c3440"/><circle cx="24" cy="32" r="5" fill="#fff" opacity="0.25"/><rect x="36" y="14" width="10" height="9" rx="2" transform="rotate(35 41 18)" fill="#5b6470"/><path d="M44 14 Q50 6 56 10" stroke="#c9a46b" stroke-width="3" fill="none"/><circle cx="56" cy="9" r="4" fill="#ffd23a"/><circle cx="56" cy="9" r="2" fill="#fff"/></svg>',
  gem: '<svg viewBox="0 0 64 64"><path d="M32 6 L54 26 L32 58 L10 26 Z" fill="#41e3f2" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/><path d="M10 26 H54 M32 6 L24 26 L32 58 L40 26 Z" stroke="#fff" stroke-width="2" fill="none" opacity="0.7"/></svg>',
};
const RARITY = { common: ['#8f99a8', '#5f6877'], uncommon: ['#5fd04a', '#2f8f2a'], rare: ['#4fb2ff', '#1f63c9'], epic: ['#c46bff', '#7a2fc9'], legendary: ['#ffb43a', '#d0701a'] };

export function createTpsHud(ctx, world, opts = {}) {
  const el = document.createElement('div');
  el.style.cssText = `position:absolute;inset:0;pointer-events:none;--u:min(1.15vw,1.7778vh);font-family:${FONT};color:#fff;user-select:none;`;
  ctx.root.appendChild(el);
  const mk = (css, parent = el, tag = 'div') => { const d = document.createElement(tag); d.style.cssText = css; parent.appendChild(d); return d; };
  const TS = 'text-shadow:0 calc(0.12 * var(--u)) 0 rgba(0,0,0,0.55),0 0 calc(0.4 * var(--u)) rgba(0,0,0,0.35);';

  // ---------- minimap ----------
  const MM = 340; // canvas px
  const mmBox = mk('position:absolute;right:calc(1.2 * var(--u));top:calc(1.1 * var(--u));width:calc(11.5 * var(--u));');
  const mmFrame = mk('position:relative;width:calc(11.5 * var(--u));height:calc(11.5 * var(--u));border-radius:calc(0.4 * var(--u));overflow:hidden;border:calc(0.16 * var(--u)) solid rgba(255,255,255,0.9);box-shadow:0 calc(0.3 * var(--u)) calc(1 * var(--u)) rgba(0,0,0,0.35);background:#5fa64a', mmBox);
  const mmC = mk('position:absolute;inset:0;width:100%;height:100%', mmFrame, 'canvas');
  mmC.width = MM; mmC.height = MM;
  const mmLabel = mk(`margin-top:calc(0.3 * var(--u));display:flex;align-items:center;gap:calc(0.4 * var(--u));font:900 calc(1.0 * var(--u)) ${HEAD};letter-spacing:calc(0.04 * var(--u));${TS}`, mmBox);
  mmLabel.innerHTML = `<span style="display:inline-block;width:calc(0.75 * var(--u));height:calc(0.75 * var(--u));border-radius:50%;background:#ff5a4a;border:calc(0.12 * var(--u)) solid #fff;box-sizing:border-box"></span><span>${TOWN_NAME.toUpperCase()}</span>`;
  const objective = mk(`margin-top:calc(0.45 * var(--u));background:linear-gradient(90deg,rgba(10,20,45,0.72),rgba(10,20,45,0.45));border-radius:calc(0.35 * var(--u));padding:calc(0.45 * var(--u)) calc(0.6 * var(--u));${TS}`, mmBox);
  const objTitle = mk('font-size:calc(0.7 * var(--u));font-weight:800;letter-spacing:calc(0.12 * var(--u));text-transform:uppercase;color:#ffd84a;margin-bottom:calc(0.2 * var(--u))', objective);
  const objText = mk('font-size:calc(1.15 * var(--u));font-weight:700;white-space:pre-line;line-height:1.3', objective);
  const statsLine = mk('margin-top:calc(0.35 * var(--u));display:flex;gap:calc(0.4 * var(--u));flex-wrap:wrap;font-size:calc(0.85 * var(--u));font-weight:800', mmBox);

  // ---------- compass ----------
  const comp = mk('position:absolute;left:50%;top:calc(0.7 * var(--u));transform:translateX(-50%);width:calc(26 * var(--u));height:calc(2 * var(--u));overflow:hidden;' +
    '-webkit-mask-image:linear-gradient(90deg,transparent,#000 18%,#000 82%,transparent);mask-image:linear-gradient(90deg,transparent,#000 18%,#000 82%,transparent);');
  const compStrip = mk('position:absolute;left:0;top:0;height:100%;white-space:nowrap;will-change:transform', comp);
  const PXDEG = 0.15; // vw per degree
  {
    let h = '';
    for (let rep = -1; rep <= 1; rep++) for (let d = 0; d < 360; d += 15) {
      const deg = d + rep * 360;
      const lbl = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[d];
      const x = (deg * PXDEG).toFixed(2);
      if (lbl) h += `<span style="position:absolute;left:calc(${x} * var(--u));top:calc(0.15 * var(--u));transform:translateX(-50%);font:900 calc(${lbl.length === 1 ? 1.05 : 0.8} * var(--u)) ${HEAD};color:${d === 0 ? '#ffd84a' : '#fff'};${TS}">${lbl}</span>`;
      h += `<span style="position:absolute;left:calc(${x} * var(--u));bottom:calc(0.1 * var(--u));width:calc(0.12 * var(--u));height:calc(${lbl ? 0.45 : 0.28} * var(--u));background:#fff;opacity:0.9"></span>`;
    }
    compStrip.innerHTML = h;
  }
  mk('position:absolute;left:50%;top:calc(2.25 * var(--u));transform:translateX(-50%);width:0;height:0;border-left:calc(0.35 * var(--u)) solid transparent;border-right:calc(0.35 * var(--u)) solid transparent;border-bottom:calc(0.42 * var(--u)) solid #ffd84a;filter:drop-shadow(0 calc(0.1 * var(--u)) calc(0.1 * var(--u)) rgba(0,0,0,0.5))');
  const compMarks = mk('position:absolute;left:50%;top:calc(0.7 * var(--u));width:calc(26 * var(--u));height:calc(2 * var(--u));transform:translateX(-50%);overflow:hidden', el);

  // ---------- health / shield (bottom-centre) ----------
  const bars = mk('position:absolute;left:50%;bottom:calc(1.2 * var(--u));transform:translateX(-50%);width:calc(19 * var(--u));');
  function bar(color1, color2, icon) {
    const row = mk('display:flex;align-items:center;gap:calc(0.4 * var(--u));margin-top:calc(0.25 * var(--u))', bars);
    const ic = mk(`flex:none;width:calc(1.1 * var(--u));height:calc(1.1 * var(--u));display:flex;align-items:center;justify-content:center;font:900 calc(0.8 * var(--u)) ${HEAD};${TS}`, row);
    ic.innerHTML = icon;
    const track = mk('position:relative;flex:1;height:calc(0.8 * var(--u));background:rgba(10,14,25,0.6);border-radius:calc(0.15 * var(--u));overflow:hidden;transform:skewX(-12deg);border:calc(0.08 * var(--u)) solid rgba(255,255,255,0.35)', row);
    const lag = mk('position:absolute;left:0;top:0;bottom:0;width:100%;background:#fff;opacity:0.55', track);
    const fill = mk(`position:absolute;left:0;top:0;bottom:0;width:100%;background:linear-gradient(180deg,${color1},${color2});box-shadow:inset 0 calc(0.15 * var(--u)) 0 rgba(255,255,255,0.35)`, track);
    for (let i = 1; i < 4; i++) mk(`position:absolute;top:0;bottom:0;left:${i * 25}%;width:calc(0.12 * var(--u));background:rgba(0,0,0,0.3)`, track);
    const num = mk(`flex:none;width:calc(3.4 * var(--u));font:900 calc(0.95 * var(--u)) ${HEAD};${TS}`, row);
    return { fill, lag, num, v: 1, lagV: 1 };
  }
  const shieldBar = bar('#7fd4ff', '#2f8de0', '<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 2 L21 5 V11 Q21 18 12 22 Q3 18 3 11 V5 Z" fill="#4fb2ff" stroke="#fff" stroke-width="2"/></svg>');
  const healthBar = bar('#9cf06a', '#3fb52a', '<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M9 3 H15 V9 H21 V15 H15 V21 H9 V15 H3 V9 H9 Z" fill="#5fd04a" stroke="#fff" stroke-width="2"/></svg>');

  // ---------- ammo + hotbar (bottom-right) ----------
  const right = mk('position:absolute;right:calc(1.2 * var(--u));bottom:calc(1.2 * var(--u));display:flex;flex-direction:column;align-items:flex-end;gap:calc(0.35 * var(--u))');
  const ammo = mk(`display:flex;align-items:baseline;gap:calc(0.4 * var(--u));${TS}`, right);
  const ammoMag = mk(`font:900 calc(1.8 * var(--u)) ${HEAD}`, ammo);
  const ammoRes = mk(`font:900 calc(0.95 * var(--u)) ${HEAD};opacity:0.8`, ammo);
  const ammoLbl = mk('font-size:calc(0.7 * var(--u));font-weight:800;letter-spacing:calc(0.1 * var(--u));opacity:0.85;margin-left:calc(0.3 * var(--u))', ammo);
  const hot = mk('display:flex;gap:calc(0.25 * var(--u));align-items:flex-end', right);
  let slots = [];

  // ---------- legend (left) ----------
  const legend = mk('position:absolute;left:calc(1.2 * var(--u));top:50%;transform:translateY(-35%);font-size:calc(1.04 * var(--u));font-weight:600;display:grid;row-gap:calc(0.1 * var(--u));column-gap:calc(0.2 * var(--u));' +
    'background:rgba(10,16,32,0.38);border-radius:calc(0.45 * var(--u));padding:calc(0.35 * var(--u));');
  let rows = [];

  // ---------- centre: messages, crosshair, hit marker, hurt vignette ----------
  const center = mk(`position:absolute;left:50%;top:30%;transform:translateX(-50%);font:900 calc(2.4 * var(--u)) ${HEAD};letter-spacing:calc(0.08 * var(--u));text-transform:uppercase;display:none;text-align:center;color:#fff;` +
    'text-shadow:0 calc(0.25 * var(--u)) 0 #1b3f8a,0 0 calc(1.2 * var(--u)) rgba(0,40,120,0.6);white-space:nowrap');
  const cross = mk('position:absolute;left:50%;top:50%;width:0;height:0;display:none');
  const ch = (css) => mk('position:absolute;background:#fff;box-shadow:0 0 0 calc(0.08 * var(--u)) rgba(0,0,0,0.6);border-radius:calc(0.1 * var(--u));' + css, cross);
  ch('left:calc(-0.1 * var(--u));top:calc(-1.1 * var(--u));width:calc(0.2 * var(--u));height:calc(0.65 * var(--u))'); ch('left:calc(-0.1 * var(--u));top:calc(0.45 * var(--u));width:calc(0.2 * var(--u));height:calc(0.65 * var(--u))');
  ch('left:calc(-1.1 * var(--u));top:calc(-0.1 * var(--u));width:calc(0.65 * var(--u));height:calc(0.2 * var(--u))'); ch('left:calc(0.45 * var(--u));top:calc(-0.1 * var(--u));width:calc(0.65 * var(--u));height:calc(0.2 * var(--u))');
  ch('left:calc(-0.12 * var(--u));top:calc(-0.12 * var(--u));width:calc(0.24 * var(--u));height:calc(0.24 * var(--u));border-radius:50%');
  const hitMark = mk('position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(45deg);width:calc(2.4 * var(--u));height:calc(2.4 * var(--u));display:none');
  [['left:calc(1.1 * var(--u));top:0;width:calc(0.2 * var(--u));height:calc(0.75 * var(--u))'], ['left:calc(1.1 * var(--u));top:calc(1.65 * var(--u));width:calc(0.2 * var(--u));height:calc(0.75 * var(--u))'], ['left:0;top:calc(1.1 * var(--u));width:calc(0.75 * var(--u));height:calc(0.2 * var(--u))'], ['left:calc(1.65 * var(--u));top:calc(1.1 * var(--u));width:calc(0.75 * var(--u));height:calc(0.2 * var(--u))']]
    .forEach(([c]) => mk('position:absolute;background:#fff;box-shadow:0 0 calc(0.2 * var(--u)) rgba(0,0,0,0.6);' + c, hitMark));
  const flash = mk('position:absolute;inset:0;box-shadow:inset 0 0 calc(8 * var(--u)) calc(2 * var(--u)) rgba(230,40,40,0.6);display:none');
  const pickupFeed = mk('position:absolute;left:50%;bottom:calc(5.2 * var(--u));transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:calc(0.3 * var(--u))');

  // ---------- big map ----------
  const BM = 900;
  const bigWrap = mk('position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(5,15,35,0.55)');
  const bigC = mk('width:min(44vw,78vh);height:min(44vw,78vh);border-radius:calc(0.8 * var(--u));border:calc(0.3 * var(--u)) solid #fff;box-shadow:0 calc(1 * var(--u)) calc(3 * var(--u)) rgba(0,0,0,0.5)', bigWrap, 'canvas');
  bigC.width = BM; bigC.height = BM;
  const bigLbl = mk(`position:absolute;left:50%;top:calc(50% - min(22vw,39vh) - calc(2.6 * var(--u)));transform:translateX(-50%);font:800 calc(1.2 * var(--u)) ${FONT};${TS}`, bigWrap);
  bigLbl.textContent = 'Touchpad to close';

  // ---------- pre-rendered map background ----------
  const EXT = 75; // half size of the mapped area (m)
  const bg = document.createElement('canvas');
  bg.width = bg.height = 512;
  {
    const g = bg.getContext('2d');
    const img = g.createImageData(512, 512), d = img.data;
    const c = new world.THREE.Color();
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) {
      const x = ARENA.cx - EXT + (i + 0.5) / 512 * EXT * 2, z = ARENA.cz - EXT + (j + 0.5) / 512 * EXT * 2;
      const h = terrainH(x, z), e = 1;
      const ny = 1 / Math.sqrt(1 + ((terrainH(x + e, z) - h) / e) ** 2 + ((terrainH(x, z + e) - h) / e) ** 2);
      world.groundColor(x, z, ny, h, c);
      c.convertLinearToSRGB();
      const shade = 1 + clampN((terrainH(x - 1, z - 1) - h) * 0.08, -0.25, 0.25);
      const k = (j * 512 + i) * 4;
      d[k] = Math.min(255, c.r * 255 * shade * 1.05); d[k + 1] = Math.min(255, c.g * 255 * shade * 1.05); d[k + 2] = Math.min(255, c.b * 255 * shade); d[k + 3] = 255;
      void roadDist;
    }
    g.putImageData(img, 0, 0);
  }
  function clampN(v, a, b) { return v < a ? a : v > b ? b : v; }
  let bgStatic = false;
  function bakeStatics() {
    const g = bg.getContext('2d');
    const k = 512 / (EXT * 2);
    for (const b of world.colliders) {
      if (b.kind === 'tree') { g.fillStyle = 'rgba(30,90,30,0.85)'; g.beginPath(); g.arc((b.minX - ARENA.cx + EXT + 0.4) * k, (b.minZ - ARENA.cz + EXT + 0.4) * k, 2.4 * k, 0, 7); g.fill(); continue; }
      const x = (b.minX - ARENA.cx + EXT) * k, y = (b.minZ - ARENA.cz + EXT) * k, w = Math.max(2, (b.maxX - b.minX) * k), h = Math.max(2, (b.maxZ - b.minZ) * k);
      if (b.kind === 'house') {
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + 2, y + 2, w, h);
        g.fillStyle = '#' + new world.THREE.Color(b.color || 0xd2463a).getHexString(); g.fillRect(x, y, w, h);
        g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1.5; g.strokeRect(x, y, w, h);
      } else { g.fillStyle = b.kind === 'fence' ? 'rgba(255,255,255,0.8)' : '#c9a46b'; g.fillRect(x, y, w, h); }
    }
    bgStatic = true;
  }

  function drawMap(cnv, S, player, yaw, marks, extent, follow) {
    const g = cnv.getContext('2d');
    const k = S / (extent * 2);
    const cx = follow ? player.x : ARENA.cx, cz = follow ? player.z : ARENA.cz;
    const X = (x) => S / 2 + (x - cx) * k, Z = (z) => S / 2 + (z - cz) * k;
    g.fillStyle = '#7fbf5a'; g.fillRect(0, 0, S, S);
    const bk = 512 / (EXT * 2);
    const sx = (cx - extent - (ARENA.cx - EXT)) * bk, sy = (cz - extent - (ARENA.cz - EXT)) * bk;
    g.imageSmoothingEnabled = true;
    g.drawImage(bg, sx, sy, extent * 2 * bk, extent * 2 * bk, 0, 0, S, S);
    // grid
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1;
    for (let v = -150; v <= 150; v += 20) { g.beginPath(); g.moveTo(X(v), 0); g.lineTo(X(v), S); g.stroke(); g.beginPath(); g.moveTo(0, Z(v)); g.lineTo(S, Z(v)); g.stroke(); }
    for (const m of marks) {
      const x = X(m.x), y = Z(m.z), r = m.r * S / 340;
      if (m.kind === 'gem') {
        g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x, y - r * 1.4); g.lineTo(x + r, y); g.lineTo(x, y + r * 1.4); g.lineTo(x - r, y); g.closePath(); g.fill();
        g.fillStyle = m.color; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r * 0.65, y); g.lineTo(x, y + r); g.lineTo(x - r * 0.65, y); g.closePath(); g.fill();
      } else {
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.arc(x, y + 1.5, r + 2, 0, 7); g.fill();
        g.fillStyle = m.color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
      }
    }
    // view cone + player arrow
    const px = X(player.x), py = Z(player.z);
    g.save(); g.translate(px, py); g.rotate(-yaw);
    const cone = g.createRadialGradient(0, 0, 0, 0, 0, S * 0.28);
    cone.addColorStop(0, 'rgba(255,255,255,0.35)'); cone.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = cone; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, S * 0.28, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); g.closePath(); g.fill();
    g.restore();
    g.save(); g.translate(px, py); g.rotate(-hud.faceYaw);
    const a = S / 340;
    g.fillStyle = '#ffd84a'; g.strokeStyle = '#1b1b1b'; g.lineWidth = 2.5 * a;
    g.beginPath(); g.moveTo(0, -13 * a); g.lineTo(10 * a, 11 * a); g.lineTo(0, 6 * a); g.lineTo(-10 * a, 11 * a); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  let centerT = 0, hitT = 0, flashT = 0, mmT = 0;
  const feed = [];
  const hud = {
    el, faceYaw: 0,
    setObjective(title, text) {
      if (objTitle.textContent !== title) objTitle.textContent = title;
      if (objText.textContent !== text) objText.textContent = text;
    },
    setStats(chips) {
      const html = chips.map(([t, c]) => `<span style="background:${c || 'rgba(10,20,45,0.6)'};padding:calc(0.15 * var(--u)) calc(0.5 * var(--u));border-radius:calc(0.3 * var(--u));${TS}">${t}</span>`).join('');
      if (statsLine.innerHTML !== html) statsLine.innerHTML = html;
    },
    setBars(health, shield, maxH = 100, maxS = 100) {
      const set = (b, v, m) => { const f = clampN(v / m, 0, 1); if (f !== b.v) { b.v = f; b.fill.style.width = (f * 100).toFixed(1) + '%'; } const t = `${Math.round(v)}<span style="font-size:calc(0.6 * var(--u));opacity:0.7"> / ${m}</span>`; if (b.num.innerHTML !== t) b.num.innerHTML = t; };
      set(healthBar, health, maxH); set(shieldBar, shield, maxS);
    },
    setAmmo(mag, reserve, label) {
      const a = String(mag), r = reserve == null ? '' : `/ ${reserve}`;
      if (ammoMag.textContent !== a) ammoMag.textContent = a;
      if (ammoRes.textContent !== r) ammoRes.textContent = r;
      if (ammoLbl.textContent !== label) ammoLbl.textContent = label;
    },
    // items: [{icon, rarity, count, key}]
    setHotbar(items, sel) {
      const key = JSON.stringify(items) + sel;
      if (hot.dataset.k === key) return;
      hot.dataset.k = key;
      hot.innerHTML = '';
      slots = items.map((it, i) => {
        const on = i === sel;
        const [c1, c2] = RARITY[it.rarity || 'common'];
        const s = mk(`position:relative;width:calc(${on ? 3.6 : 3.0} * var(--u));height:calc(${on ? 3.6 : 3.0} * var(--u));border-radius:calc(0.3 * var(--u));box-sizing:border-box;` +
          `background:radial-gradient(circle at 50% 35%,${c1},${c2});border:${on ? 'calc(0.16 * var(--u)) solid #fff' : 'calc(0.1 * var(--u)) solid rgba(255,255,255,0.45)'};` +
          `box-shadow:${on ? '0 0 calc(0.7 * var(--u)) rgba(255,255,255,0.55),' : ''}0 calc(0.15 * var(--u)) calc(0.4 * var(--u)) rgba(0,0,0,0.35);transition:all .15s`, hot);
        mk('position:absolute;inset:12%;', s).innerHTML = ICON[it.icon] || '';
        if (it.count != null) mk(`position:absolute;right:calc(0.2 * var(--u));bottom:0;font:900 calc(0.8 * var(--u)) ${HEAD};${TS}`, s).textContent = it.count;
        if (it.key) { const gk = glyphEl(it.key, 0.95); gk.style.position = 'absolute'; gk.style.left = 'calc(-0.25 * var(--u))'; gk.style.top = 'calc(-0.35 * var(--u))'; s.appendChild(gk); }
        return s;
      });
    },
    feed(text, color = '#fff') {
      const d = mk(`font:900 calc(0.95 * var(--u)) ${HEAD};padding:calc(0.15 * var(--u)) calc(0.7 * var(--u));border-radius:calc(0.35 * var(--u));background:rgba(10,20,45,0.6);color:${color};${TS}`, pickupFeed);
      d.textContent = text; feed.push({ d, t: 2.2 });
    },
    crosshair(on) { const v = on ? 'block' : 'none'; if (cross.style.display !== v) cross.style.display = v; },
    message(t, sec = 2) { center.textContent = t; center.style.display = 'block'; centerT = sec; },
    hit() { hitMark.style.display = 'block'; hitT = 0.15; },
    hurt() { flash.style.display = 'block'; flashT = 0.35; },
    setLegend(items) {
      legend.innerHTML = '';
      legend.style.gridTemplateColumns = items.length > 8 ? 'auto auto' : 'auto';
      rows = items.map(([key, label]) => {
        const r = mk(`display:flex;align-items:center;gap:calc(0.45 * var(--u));padding:calc(0.15 * var(--u)) calc(0.45 * var(--u)) calc(0.15 * var(--u)) calc(0.2 * var(--u));border-radius:calc(0.4 * var(--u));white-space:nowrap;${TS}`, legend);
        r.appendChild(glyphEl(key, 1.45));
        mk('', r, 'span').textContent = label;
        return { key, r, held: false, focus: false };
      });
    },
    focus(key) {
      rows.forEach((o) => {
        const f = o.key === key;
        if (f !== o.focus) { o.focus = f; o.r.style.boxShadow = f ? 'inset 0 0 0 calc(0.13 * var(--u)) #ffd84a' : 'none'; o.r.style.background = f ? 'rgba(255,216,74,0.18)' : 'transparent'; }
      });
    },
    // heading in radians (0 = north/-z, clockwise positive); marks: [{yaw, color}]
    compass(heading, marks = []) {
      let deg = ((heading * 180 / Math.PI) % 360 + 360) % 360;
      const x = -(deg + 360) * PXDEG + 13;
      compStrip.style.transform = `translateX(calc(${x.toFixed(2)} * var(--u)))`;
      let h = '';
      for (const m of marks) {
        let d = ((m.yaw - heading) * 180 / Math.PI) % 360; if (d > 180) d -= 360; if (d < -180) d += 360;
        if (Math.abs(d) > 140) continue;
        h += `<span style="position:absolute;left:calc(${(13 + d * PXDEG).toFixed(2)} * var(--u));top:calc(1.2 * var(--u));width:calc(0.5 * var(--u));height:calc(0.5 * var(--u));transform:translateX(-50%) rotate(45deg);background:${m.color};border:calc(0.12 * var(--u)) solid #fff"></span>`;
      }
      if (compMarks.innerHTML !== h) compMarks.innerHTML = h;
    },
    update(dt, pad) {
      for (const o of rows) {
        const h = o.key === 'ls' || o.key === 'rs' ? stickActive(pad, o.key) : pad.down(o.key);
        if (h !== o.held) { o.held = h; o.r.style.color = h ? '#111' : '#fff'; o.r.style.background = h ? 'rgba(255,255,255,0.92)' : o.focus ? 'rgba(255,216,74,0.18)' : 'transparent'; o.r.style.textShadow = h ? 'none' : ''; }
      }
      for (const b of [healthBar, shieldBar]) {
        b.lagV += (b.v - b.lagV) * Math.min(1, dt * 2.5);
        if (b.lagV < b.v) b.lagV = b.v;
        b.lag.style.width = (b.lagV * 100).toFixed(1) + '%';
      }
      for (let i = feed.length - 1; i >= 0; i--) { const f = feed[i]; f.t -= dt; f.d.style.opacity = Math.min(1, f.t * 2); if (f.t <= 0) { f.d.remove(); feed.splice(i, 1); } }
      if (centerT > 0) { centerT -= dt; if (centerT <= 0) center.style.display = 'none'; }
      if (hitT > 0) { hitT -= dt; if (hitT <= 0) hitMark.style.display = 'none'; }
      if (flashT > 0) { flashT -= dt; if (flashT <= 0) flash.style.display = 'none'; }
    },
    // call every frame; redraws the minimap ~15x/s
    drawMinimap(dt, player, camYaw, marks) {
      if (!bgStatic) bakeStatics();
      mmT -= dt;
      if (mmT <= 0) { mmT = 1 / 15; drawMap(mmC, MM, player, camYaw, marks, 32, true); }
      if (hud.mapVisible()) drawMap(bigC, BM, player, camYaw, marks, 70, false);
    },
    mapVisible() { return bigWrap.style.display !== 'none'; },
    toggleMap(on) { bigWrap.style.display = (on == null ? !hud.mapVisible() : on) ? 'flex' : 'none'; },
    destroy() { el.remove(); },
  };
  void opts;
  return hud;
}
