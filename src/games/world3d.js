// Shared plain 3D helpers for the FPS and TPS games.
// Rules: flat colours, Lambert/Basic materials, no textures, no shadows, no post-processing.
import * as THREE from 'three';

export { THREE };

export const GLYPH = {
  cross: '✕', circle: '○', square: '□', triangle: '△',
  l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', l3: 'L3', r3: 'R3',
  up: 'D-pad ▲', down: 'D-pad ▼', left: 'D-pad ◀', right: 'D-pad ▶',
  touchpad: 'Touchpad', create: 'Create', ls: 'Left stick', rs: 'Right stick',
};

export const COLORS = {
  sky: 0x9fc6e6, ground: 0x6f9a52, path: 0xb9a77c, wall: 0x9a9a9a, wood: 0x8a5a33,
  leaf: 0x3f7a3a, rock: 0x7d7d7d, ring: 0xffd400, target: 0xd23b3b, white: 0xffffff,
  dark: 0x333333, blue: 0x2f6fd1, gem: 0x2fd6e6, slime: 0x4cc94c, orb: 0xff8a00,
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export { clamp };

// ---------- world (renderer + scene + camera) ----------
export function createWorld(ctx, opts = {}) {
  const sky = opts.sky != null ? opts.sky : COLORS.sky;
  const root = ctx.root;
  const holder = document.createElement('div');
  holder.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:#000';
  root.appendChild(holder);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'low-power', alpha: false });
  } catch (e) {
    holder.textContent = '3D is not supported on this device.';
    holder.style.cssText += ';color:#fff;font:40px sans-serif;display:flex;align-items:center;justify-content:center';
    throw e;
  }
  const scale = (ctx.settings && ctx.settings.renderScale) || 0.75;
  renderer.setPixelRatio(clamp(scale, 0.3, 2));
  renderer.setClearColor(sky, 1);
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  holder.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.Fog(sky, opts.fogNear || 30, opts.fogFar || 90);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556644, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(30, 60, 20);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(opts.fov || 70, 16 / 9, 0.05, 200);
  scene.add(camera);

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const sphereGeo = new THREE.SphereGeometry(1, 10, 8);
  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  const coneGeo = new THREE.ConeGeometry(1, 1, 7);
  const extraGeos = [];
  const mats = new Map();
  const basicMats = new Map();
  const colliders = [];

  function mat(color) {
    let m = mats.get(color);
    if (!m) { m = new THREE.MeshLambertMaterial({ color }); mats.set(color, m); }
    return m;
  }
  function basic(color) {
    let m = basicMats.get(color);
    if (!m) { m = new THREE.MeshBasicMaterial({ color }); basicMats.set(color, m); }
    return m;
  }

  function resize() {
    const w = holder.clientWidth || window.innerWidth;
    const h = holder.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  resize();
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(holder); }
  window.addEventListener('resize', resize);

  const world = {
    THREE, ctx, renderer, scene, camera, holder, colliders,
    boxGeo, sphereGeo, cylGeo, coneGeo, mat, basic,
    floorY: opts.floor === false ? -Infinity : 0,
    geo(g) { extraGeos.push(g); return g; },
    render() { renderer.render(scene, camera); },
    mesh(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, parent = scene, isBasic = false) {
      const m = new THREE.Mesh(geo, isBasic ? basic(color) : mat(color));
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.matrixAutoUpdate = true;
      parent.add(m);
      return m;
    },
    // Axis-aligned box. y = bottom. solid => collider.
    box(x, y, z, w, h, d, color, solid = true) {
      const m = world.mesh(boxGeo, color, x, y + h / 2, z, w, h, d);
      if (solid) {
        const c = { minX: x - w / 2, maxX: x + w / 2, minY: y, maxY: y + h, minZ: z - d / 2, maxZ: z + d / 2, mesh: m };
        colliders.push(c);
        m.userData.collider = c;
      }
      return m;
    },
    removeCollider(c) { const i = colliders.indexOf(c); if (i >= 0) colliders.splice(i, 1); },
    ground(size = 200, color = COLORS.ground) {
      const g = world.mesh(boxGeo, color, 0, -0.5, 0, size, 1, size);
      return g;
    },
    tree(x, z, s = 1) {
      world.mesh(cylGeo, COLORS.wood, x, 1.2 * s, z, 0.25 * s, 2.4 * s, 0.25 * s);
      world.mesh(coneGeo, COLORS.leaf, x, 3.4 * s, z, 1.4 * s, 3 * s, 1.4 * s);
      colliders.push({ minX: x - 0.35 * s, maxX: x + 0.35 * s, minY: 0, maxY: 5 * s, minZ: z - 0.35 * s, maxZ: z + 0.35 * s });
    },
    rock(x, z, s = 1) {
      const m = world.mesh(sphereGeo, COLORS.rock, x, 0.3 * s, z, 0.9 * s, 0.7 * s, 0.8 * s);
      colliders.push({ minX: x - 0.8 * s, maxX: x + 0.8 * s, minY: 0, maxY: 0.9 * s, minZ: z - 0.7 * s, maxZ: z + 0.7 * s });
      return m;
    },
    // Glowing-looking waypoint: flat yellow ring + thin pillar (plain basic colour, no glow effect).
    ring(x, y, z, color = COLORS.ring, r = 1.2) {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const tg = world.geo(new THREE.TorusGeometry(r, 0.12, 6, 20));
      const t = new THREE.Mesh(tg, basic(color));
      t.position.y = 1.3;
      g.add(t);
      const p = new THREE.Mesh(cylGeo, basic(color));
      p.scale.set(0.05, 30, 0.05);
      p.position.y = 15;
      g.add(p);
      scene.add(g);
      g.userData.torus = t;
      return g;
    },
    raycast(origin, dir, maxDist = 200) { return raycastBoxes(colliders, origin, dir, maxDist); },
    groundAt(x, z, r, fromY) { return groundAt(world, x, z, r, fromY); },
    dispose() {
      window.removeEventListener('resize', resize);
      if (ro) ro.disconnect();
      scene.traverse((o) => {
        if (o.geometry && o.geometry !== boxGeo && o.geometry !== sphereGeo && o.geometry !== cylGeo && o.geometry !== coneGeo) {
          try { o.geometry.dispose(); } catch (e) { /* ignore */ }
        }
      });
      [boxGeo, sphereGeo, cylGeo, coneGeo, ...extraGeos].forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      basicMats.forEach((m) => m.dispose());
      scene.clear();
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch (e) { /* ignore */ }
      holder.remove();
    },
  };
  return world;
}

// ---------- collision ----------
export function rayBox(o, d, b) {
  let tmin = 0, tmax = Infinity;
  const axes = [['x', 'minX', 'maxX'], ['y', 'minY', 'maxY'], ['z', 'minZ', 'maxZ']];
  for (let i = 0; i < 3; i++) {
    const [a, lo, hi] = axes[i];
    if (Math.abs(d[a]) < 1e-8) {
      if (o[a] < b[lo] || o[a] > b[hi]) return Infinity;
    } else {
      let t1 = (b[lo] - o[a]) / d[a], t2 = (b[hi] - o[a]) / d[a];
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return Infinity;
    }
  }
  return tmin;
}

export function raycastBoxes(boxes, o, d, maxDist) {
  let best = maxDist;
  for (let i = 0; i < boxes.length; i++) {
    const t = rayBox(o, d, boxes[i]);
    if (t < best) best = t;
  }
  // ground plane
  if (d.y < -1e-6) { const t = -o.y / d.y; if (t > 0 && t < best) best = t; }
  return best;
}

function circleOverlapsBoxXZ(x, z, r, b) {
  const cx = clamp(x, b.minX, b.maxX), cz = clamp(z, b.minZ, b.maxZ);
  const dx = x - cx, dz = z - cz;
  return dx * dx + dz * dz < r * r;
}

export function groundAt(world, x, z, r, fromY) {
  let g = world.floorY;
  const cs = world.colliders;
  for (let i = 0; i < cs.length; i++) {
    const b = cs[i];
    if (b.maxY <= fromY + 0.45 && b.maxY > g && circleOverlapsBoxXZ(x, z, r, b)) g = b.maxY;
  }
  return g;
}

// Kinematic character body. pos = feet position.
export function createBody(x, y, z, opts = {}) {
  return {
    pos: new THREE.Vector3(x, y, z), vy: 0, onGround: true,
    radius: opts.radius || 0.4, height: opts.height || 1.7, standHeight: opts.height || 1.7,
    gravity: opts.gravity || 24, step: 0.45,
  };
}

function pushOut(body, cs) {
  const p = body.pos;
  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < cs.length; i++) {
      const b = cs[i];
      if (b.maxY <= p.y + body.step || b.minY >= p.y + body.height) continue;
      const cx = clamp(p.x, b.minX, b.maxX), cz = clamp(p.z, b.minZ, b.maxZ);
      let dx = p.x - cx, dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= body.radius * body.radius) continue;
      if (d2 < 1e-9) {
        // centre inside the box: push along the smallest axis
        const ox1 = p.x - b.minX, ox2 = b.maxX - p.x, oz1 = p.z - b.minZ, oz2 = b.maxZ - p.z;
        const m = Math.min(ox1, ox2, oz1, oz2);
        if (m === ox1) p.x = b.minX - body.radius; else if (m === ox2) p.x = b.maxX + body.radius;
        else if (m === oz1) p.z = b.minZ - body.radius; else p.z = b.maxZ + body.radius;
      } else {
        const d = Math.sqrt(d2);
        const push = body.radius - d;
        p.x += (dx / d) * push; p.z += (dz / d) * push;
      }
    }
  }
}

// Returns true if the body just landed this step.
export function stepBody(world, body, dx, dz, dt) {
  const cs = world.colliders;
  const p = body.pos;
  p.x += dx; p.z += dz;
  pushOut(body, cs);
  body.vy -= body.gravity * dt;
  if (body.vy < -30) body.vy = -30;
  const prevY = p.y;
  p.y += body.vy * dt;
  // ceiling
  if (body.vy > 0) {
    for (let i = 0; i < cs.length; i++) {
      const b = cs[i];
      if (b.minY >= prevY + body.height - 0.01 && b.minY < p.y + body.height && circleOverlapsBoxXZ(p.x, p.z, body.radius * 0.8, b)) {
        p.y = b.minY - body.height; body.vy = 0;
      }
    }
  }
  const g = groundAt(world, p.x, p.z, body.radius * 0.7, prevY);
  const was = body.onGround;
  if (p.y <= g) { p.y = g; body.vy = 0; body.onGround = true; } else if (p.y > g + 0.05) body.onGround = false;
  // stick to ground when walking down small steps
  if (was && !body.onGround && body.vy <= 0 && prevY - g < 0.5 && prevY - g > 0) { p.y = g; body.vy = 0; body.onGround = true; }
  return !was && body.onGround;
}

export function canStand(world, body) {
  const p = body.pos;
  const cs = world.colliders;
  for (let i = 0; i < cs.length; i++) {
    const b = cs[i];
    if (b.maxY <= p.y + body.step || b.minY >= p.y + body.standHeight) continue;
    if (circleOverlapsBoxXZ(p.x, p.z, body.radius, b)) return false;
  }
  return true;
}

// ---------- input helpers ----------
// Gentle response curve: precise small movements, full speed at the edge.
export function curve(v) { const a = Math.abs(v); return Math.sign(v) * (0.35 * a + 0.65 * a * a); }

// Returns {yaw, pitch} deltas in radians for this frame (yaw + = turn left).
export function lookDelta(pad, settings, dt, mult = 1) {
  const s = (settings && settings.lookSens) || 1;
  const inv = settings && settings.invertY ? -1 : 1;
  let yaw = -curve(pad.rx || 0) * 2.6 * s * mult * dt;
  let pitch = -curve(pad.ry || 0) * 1.9 * s * mult * inv * dt;
  if (settings && settings.gyroAim && pad.hasMotion && pad.gyro) {
    const d2r = Math.PI / 180;
    yaw += (pad.gyro.y || 0) * d2r * dt * s * mult;
    pitch += (pad.gyro.x || 0) * d2r * dt * s * mult * inv;
  }
  return { yaw, pitch };
}

export function stickActive(pad, which) {
  if (which === 'ls') return Math.hypot(pad.lx || 0, pad.ly || 0) > 0.25;
  return Math.hypot(pad.rx || 0, pad.ry || 0) > 0.25;
}

// ---------- HUD (PS5-style: clean white system text, real glyph colours) ----------
const GLYPH_COLOR = { cross: '#7aa7e8', circle: '#ef6b6b', square: '#e48ed1', triangle: '#5fd0a8' };
const GLYPH_SYM = { cross: '✕', circle: '○', square: '□', triangle: '△', up: '▲', down: '▼', left: '◀', right: '▶' };
const FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

// A single controller glyph as a DOM element (dark circle / pill).
export function glyphEl(key, size = 44) {
  const g = document.createElement('span');
  const base = `display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;flex:none;height:${size}px;` +
    `background:#1c1d21;color:#fff;font-family:${FONT};font-weight:600;border:2px solid rgba(255,255,255,0.35);`;
  if (GLYPH_COLOR[key]) {
    g.style.cssText = base + `width:${size}px;border-radius:50%;color:${GLYPH_COLOR[key]};font-size:${Math.round(size * (key === 'circle' ? 0.62 : 0.55))}px;line-height:1`;
    g.textContent = GLYPH_SYM[key];
  } else if (GLYPH_SYM[key]) {
    g.style.cssText = base + `width:${size}px;border-radius:10px;font-size:${Math.round(size * 0.42)}px`;
    g.textContent = GLYPH_SYM[key];
  } else if (key === 'ls' || key === 'rs') {
    g.style.cssText = base + `width:${size}px;border-radius:50%;border:3px solid #fff;font-size:${Math.round(size * 0.45)}px`;
    g.textContent = key === 'ls' ? 'L' : 'R';
  } else {
    const txt = { touchpad: 'Touchpad', create: 'Create', l3: 'L3', r3: 'R3' }[key] || key.toUpperCase();
    g.style.cssText = base + `min-width:${Math.round(size * 1.25)}px;padding:0 ${Math.round(size * 0.25)}px;border-radius:${Math.round(size * 0.3)}px;font-size:${Math.round(size * 0.42)}px`;
    if (key === 'l3' || key === 'r3') g.style.borderRadius = '50%';
    g.textContent = txt;
  }
  return g;
}

export function createHud(ctx) {
  const el = document.createElement('div');
  el.style.cssText = `position:absolute;inset:0;pointer-events:none;font-family:${FONT};color:#fff;`;
  ctx.root.appendChild(el);
  const panel = 'position:absolute;background:rgba(18,19,23,0.72);border-radius:18px;';
  const mk = (css) => { const d = document.createElement('div'); d.style.cssText = css; el.appendChild(d); return d; };

  const objective = mk(panel + 'left:4%;top:27%;max-width:26%;padding:18px 28px 20px;line-height:1.25');
  const objTitle = document.createElement('div');
  objTitle.style.cssText = 'font-size:24px;font-weight:600;letter-spacing:2px;text-transform:uppercase;opacity:0.7;margin-bottom:6px';
  const objText = document.createElement('div');
  objText.style.cssText = 'font-size:36px;font-weight:500;white-space:pre-line';
  objective.appendChild(objTitle); objective.appendChild(objText);
  const stats = mk(panel + 'right:4%;top:27%;font-size:32px;text-align:right;line-height:1.45;padding:14px 26px');
  const legend = mk(panel + 'right:4%;bottom:6%;font-size:26px;padding:12px 16px;display:grid;grid-auto-flow:row;column-gap:6px');
  const center = mk(panel + 'left:50%;top:28%;transform:translateX(-50%);font-size:60px;font-weight:600;padding:20px 44px;display:none;text-align:center');
  const prompt = mk(panel + 'left:50%;top:64%;transform:translateX(-50%);font-size:34px;padding:12px 26px;display:none;align-items:center;gap:14px');
  const cross = mk('position:absolute;left:50%;top:50%;width:0;height:0;display:none');
  const ch = (css) => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;background:#fff;box-shadow:0 0 0 1.5px rgba(0,0,0,0.6);border-radius:2px;' + css; cross.appendChild(d); return d; };
  ch('left:-2px;top:-20px;width:4px;height:12px'); ch('left:-2px;top:8px;width:4px;height:12px');
  ch('left:-20px;top:-2px;width:12px;height:4px'); ch('left:8px;top:-2px;width:12px;height:4px');
  ch('left:-2px;top:-2px;width:4px;height:4px;border-radius:50%');
  const hitMark = mk('position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(45deg);width:46px;height:46px;display:none');
  [['left:21px;top:0;width:4px;height:14px'], ['left:21px;top:32px;width:4px;height:14px'], ['left:0;top:21px;width:14px;height:4px'], ['left:32px;top:21px;width:14px;height:4px']]
    .forEach(([c]) => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;background:#fff;' + c; hitMark.appendChild(d); });
  const flash = mk('position:absolute;inset:0;box-shadow:inset 0 0 120px 30px rgba(220,30,30,0.55);display:none');

  const mapC = document.createElement('canvas');
  mapC.width = 700; mapC.height = 700;
  mapC.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:700px;height:700px;border-radius:24px;display:none';
  el.appendChild(mapC);

  let rows = [];
  let centerT = 0, hitT = 0, flashT = 0, promptKey = '';
  const hud = {
    el, objective, stats, legend, center, prompt,
    setObjective(title, text) {
      if (text === undefined) { text = title; title = 'Objective'; }
      if (objTitle.textContent !== title) objTitle.textContent = title;
      if (objText.textContent !== text) objText.textContent = text;
    },
    setStats(t) { stats.style.display = t ? 'block' : 'none'; if (stats.innerHTML !== t) stats.innerHTML = t; },
    // items: null | 'text' | [[key,label],...]
    setPrompt(items) {
      const key = items ? JSON.stringify(items) : '';
      if (key === promptKey) return;
      promptKey = key;
      if (!items) { prompt.style.display = 'none'; return; }
      prompt.style.display = 'flex';
      prompt.innerHTML = '';
      if (typeof items === 'string') { prompt.textContent = items; return; }
      items.forEach(([k, label]) => { prompt.appendChild(glyphEl(k, 46)); const s = document.createElement('span'); s.textContent = label; prompt.appendChild(s); });
    },
    crosshair(on) { const v = on ? 'block' : 'none'; if (cross.style.display !== v) cross.style.display = v; },
    message(t, sec = 2) { center.textContent = t; center.style.display = 'block'; centerT = sec; },
    hit() { hitMark.style.display = 'block'; hitT = 0.15; },
    hurt() { flash.style.display = 'block'; flashT = 0.35; },
    setLegend(items) {
      legend.innerHTML = '';
      legend.style.gridTemplateColumns = items.length > 7 ? 'auto auto' : 'auto';
      rows = items.map(([key, label]) => {
        const r = document.createElement('div');
        r.style.cssText = 'display:flex;align-items:center;gap:12px;padding:4px 10px;border-radius:12px;white-space:nowrap';
        const g = glyphEl(key, 42);
        r.appendChild(g);
        const t = document.createElement('span');
        t.textContent = label;
        r.appendChild(t);
        legend.appendChild(r);
        return { key, r, g, held: false, focus: false };
      });
    },
    focus(key) {
      rows.forEach((o) => {
        const f = o.key === key;
        if (f !== o.focus) { o.focus = f; o.r.style.boxShadow = f ? 'inset 0 0 0 3px #3b82f6' : 'none'; }
      });
    },
    update(dt, pad) {
      for (const o of rows) {
        const h = o.key === 'ls' || o.key === 'rs' ? stickActive(pad, o.key) : pad.down(o.key);
        if (h !== o.held) { o.held = h; o.r.style.background = h ? 'rgba(255,255,255,0.92)' : 'transparent'; o.r.style.color = h ? '#111' : '#fff'; }
      }
      if (centerT > 0) { centerT -= dt; if (centerT <= 0) center.style.display = 'none'; }
      if (hitT > 0) { hitT -= dt; if (hitT <= 0) hitMark.style.display = 'none'; }
      if (flashT > 0) { flashT -= dt; if (flashT <= 0) flash.style.display = 'none'; }
    },
    mapVisible() { return mapC.style.display !== 'none'; },
    toggleMap(on) { mapC.style.display = (on == null ? !hud.mapVisible() : on) ? 'block' : 'none'; },
    // Top-down map centred on the player. extent = half-size in metres.
    drawMap(world, player, yaw, marks, extent = 50) {
      if (!hud.mapVisible()) return;
      const g = mapC.getContext('2d');
      const S = 700, k = S / (extent * 2);
      const X = (x) => S / 2 + (x - player.x) * k, Z = (z) => S / 2 + (z - player.z) * k;
      g.fillStyle = 'rgba(18,19,23,0.92)'; g.fillRect(0, 0, S, S);
      g.fillStyle = '#5b606b';
      for (const b of world.colliders) g.fillRect(X(b.minX), Z(b.minZ), Math.max(2, (b.maxX - b.minX) * k), Math.max(2, (b.maxZ - b.minZ) * k));
      for (const m of marks) { g.fillStyle = m.color || '#ffd400'; g.beginPath(); g.arc(X(m.x), Z(m.z), m.r || 10, 0, 7); g.fill(); }
      g.save(); g.translate(S / 2, S / 2); g.rotate(-yaw);
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -20); g.lineTo(13, 15); g.lineTo(0, 8); g.lineTo(-13, 15); g.closePath(); g.fill();
      g.restore();
      g.fillStyle = '#fff'; g.font = `600 30px ${FONT}`; g.fillText('Map', 24, 46);
      g.font = `26px ${FONT}`; g.globalAlpha = 0.7; g.fillText('Touchpad to close', 24, 82); g.globalAlpha = 1;
    },
    destroy() { el.remove(); },
  };
  return hud;
}

// Small helper for timed coach lines + safe pad calls.
export function safePad(pad) {
  return {
    rumble(w, s, ms) { try { pad.rumble && pad.rumble(w, s, ms); } catch (e) { /* ignore */ } },
    trigger(side, mode, o) { try { pad.setTrigger && pad.setTrigger(side, mode, o); } catch (e) { /* ignore */ } },
    light(r, g, b) { try { pad.setLight && pad.setLight(r, g, b); } catch (e) { /* ignore */ } },
  };
}

export function starsFrom(score, max) { const f = max > 0 ? score / max : 1; return f >= 0.85 ? 3 : f >= 0.55 ? 2 : 1; }
