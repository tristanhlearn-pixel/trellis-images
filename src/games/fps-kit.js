// Copied from world3d.js (collision, body, input, HUD) so the FPS is independent of the shared helpers.
import * as THREE from 'three';
export { THREE };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export { clamp };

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

// ---------- HUD: compact, game-like. Sized from min(vw,vh) so it keeps proportions on TV (16:9) and iPad (4:3). ----------
const GLYPH_COLOR = { cross: '#7aa7e8', circle: '#ef6b6b', square: '#e48ed1', triangle: '#5fd0a8' };
const GLYPH_SYM = { cross: '✕', circle: '○', square: '□', triangle: '△', up: '▲', down: '▼', left: '◀', right: '▶' };
const FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
// n = pixels at 1080p-high (or 1080 wide portrait); scales with the smaller viewport side.
const px = (n) => `calc(${(n / 10.8).toFixed(3)}vmin)`;

// A single controller glyph as a DOM element (dark circle / pill). size in 1080p pixels.
export function glyphEl(key, size = 26) {
  const g = document.createElement('span');
  const base = `display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;flex:none;height:${px(size)};` +
    `background:rgba(20,21,25,0.85);color:#fff;font-family:${FONT};font-weight:600;border:${px(1.5)} solid rgba(255,255,255,0.4);`;
  if (GLYPH_COLOR[key]) {
    g.style.cssText = base + `width:${px(size)};border-radius:50%;color:${GLYPH_COLOR[key]};font-size:${px(size * (key === 'circle' ? 0.62 : 0.55))};line-height:1`;
    g.textContent = GLYPH_SYM[key];
  } else if (GLYPH_SYM[key]) {
    g.style.cssText = base + `width:${px(size)};border-radius:${px(5)};font-size:${px(size * 0.42)}`;
    g.textContent = GLYPH_SYM[key];
  } else if (key === 'ls' || key === 'rs') {
    g.style.cssText = base + `width:${px(size)};border-radius:50%;border:${px(2)} solid #fff;font-size:${px(size * 0.45)}`;
    g.textContent = key === 'ls' ? 'L' : 'R';
  } else {
    const txt = { touchpad: 'Pad', create: 'Create', l3: 'L3', r3: 'R3' }[key] || key.toUpperCase();
    g.style.cssText = base + `min-width:${px(size * 1.25)};padding:0 ${px(size * 0.22)};border-radius:${px(size * 0.3)};font-size:${px(size * 0.42)}`;
    if (key === 'l3' || key === 'r3') g.style.borderRadius = '50%';
    g.textContent = txt;
  }
  return g;
}

export function createHud(ctx) {
  const el = document.createElement('div');
  el.style.cssText = `position:absolute;inset:0;pointer-events:none;font-family:${FONT};color:#fff;text-shadow:0 1px 3px rgba(0,0,0,0.8);`;
  ctx.root.appendChild(el);
  const mk = (css, parent = el) => { const d = document.createElement('div'); d.style.cssText = css; parent.appendChild(d); return d; };
  const panel = `position:absolute;background:linear-gradient(90deg,rgba(10,11,14,0.62),rgba(10,11,14,0.35));border-radius:${px(6)};`;

  // objective: top-left, left accent bar
  const objective = mk(panel + `left:${px(36)};top:${px(36)};max-width:${px(440)};padding:${px(10)} ${px(16)} ${px(12)};border-left:${px(3)} solid #e8b04a`);
  const objTitle = mk(`font-size:${px(14)};font-weight:700;letter-spacing:${px(2)};text-transform:uppercase;color:#e8b04a;margin-bottom:${px(4)}`, objective);
  const objText = mk(`font-size:${px(22)};font-weight:500;line-height:1.25;white-space:pre-line`, objective);
  // status line under the objective (crouch / sprint / lesson timer)
  const stats = mk(`position:absolute;left:${px(36)};top:${px(36)};transform:translateY(0);font-size:${px(16)};opacity:0.8;display:none`);
  // ammo: bottom-right
  const ammoBox = mk(`position:absolute;right:${px(40)};bottom:${px(34)};text-align:right;display:none`);
  const ammoNum = mk(`font-size:${px(44)};font-weight:700;line-height:1;font-variant-numeric:tabular-nums`, ammoBox);
  const ammoSub = mk(`font-size:${px(15)};letter-spacing:${px(2)};text-transform:uppercase;opacity:0.75;margin-top:${px(4)}`, ammoBox);
  // health: bottom-left
  const vit = mk(`position:absolute;left:${px(36)};bottom:${px(34)};display:none;align-items:center;gap:${px(10)}`);
  vit.style.display = 'none';
  const vitIcon = mk(`font-size:${px(22)};font-weight:800;color:#e8e8e8`, vit); vitIcon.textContent = '✚';
  const vitBar = mk(`width:${px(200)};height:${px(8)};background:rgba(255,255,255,0.18);border-radius:${px(4)};overflow:hidden`, vit);
  const vitFill = mk('height:100%;width:100%;background:#e8e8e8;border-radius:inherit', vitBar);
  const vitNum = mk(`font-size:${px(20)};font-weight:600;font-variant-numeric:tabular-nums;min-width:${px(40)}`, vit);
  // legend: left side, above health
  const legend = mk(panel + `left:${px(36)};bottom:${px(78)};font-size:${px(20)};padding:${px(8)} ${px(10)};display:grid;grid-auto-flow:row;column-gap:${px(4)};row-gap:${px(2)}`);
  const center = mk(panel + `left:50%;top:30%;transform:translateX(-50%);font-size:${px(38)};font-weight:600;padding:${px(12)} ${px(30)};display:none;text-align:center;background:rgba(10,11,14,0.6)`);
  const prompt = mk(panel + `left:50%;top:62%;transform:translateX(-50%);font-size:${px(20)};padding:${px(7)} ${px(14)};display:none;align-items:center;gap:${px(10)};background:rgba(10,11,14,0.6)`);
  // small crosshair
  const cross = mk('position:absolute;left:50%;top:50%;width:0;height:0;display:none');
  const ch = (css) => mk(`position:absolute;background:rgba(255,255,255,0.9);box-shadow:0 0 0 ${px(1)} rgba(0,0,0,0.55);border-radius:1px;` + css, cross);
  const a = px(2), l = px(7), g0 = px(5);
  ch(`left:calc(${a} / -2);bottom:${g0};width:${a};height:${l}`); ch(`left:calc(${a} / -2);top:${g0};width:${a};height:${l}`);
  ch(`top:calc(${a} / -2);right:${g0};width:${l};height:${a}`); ch(`top:calc(${a} / -2);left:${g0};width:${l};height:${a}`);
  ch(`left:calc(${a} / -2);top:calc(${a} / -2);width:${a};height:${a};border-radius:50%`);
  const hitMark = mk(`position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(45deg);width:${px(28)};height:${px(28)};display:none`);
  [[`left:calc(50% - ${px(1)});top:0;width:${px(2)};height:${px(8)}`], [`left:calc(50% - ${px(1)});bottom:0;width:${px(2)};height:${px(8)}`],
    [`top:calc(50% - ${px(1)});left:0;width:${px(8)};height:${px(2)}`], [`top:calc(50% - ${px(1)});right:0;width:${px(8)};height:${px(2)}`]]
    .forEach(([c]) => mk('position:absolute;background:#fff;' + c, hitMark));
  const flash = mk('position:absolute;inset:0;box-shadow:inset 0 0 18vmin 4vmin rgba(200,30,20,0.5);display:none');

  const mapC = document.createElement('canvas');
  mapC.width = 700; mapC.height = 700;
  mapC.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:60vmin;height:60vmin;border-radius:2vmin;display:none';
  el.appendChild(mapC);

  const place = () => {
    // stats sits under the objective panel
    stats.style.top = `calc(${px(36)} + ${objective.offsetHeight}px + ${px(8)})`;
  };
  let rows = [];
  let centerT = 0, hitT = 0, flashT = 0, promptKey = '', ammoKey = '', vitKey = '';
  const hud = {
    el, objective, stats, legend, center, prompt,
    setObjective(title, text) {
      if (text === undefined) { text = title; title = 'Objective'; }
      let ch2 = false;
      if (objTitle.textContent !== title) { objTitle.textContent = title; ch2 = true; }
      if (objText.textContent !== text) { objText.textContent = text; ch2 = true; }
      if (ch2) place();
    },
    setStats(t) { stats.style.display = t ? 'block' : 'none'; if (stats.innerHTML !== t) { stats.innerHTML = t; place(); } },
    setAmmo(name, n, mag, extra) {
      const key = name == null ? '' : `${name}|${n}|${mag}|${extra}`;
      if (key === ammoKey) return;
      ammoKey = key;
      if (name == null) { ammoBox.style.display = 'none'; return; }
      ammoBox.style.display = 'block';
      ammoNum.innerHTML = `<span style="color:${n === 0 ? '#ef6b6b' : '#fff'}">${n}</span><span style="font-size:0.5em;opacity:0.6;font-weight:500"> / ${mag}</span>`;
      ammoSub.textContent = name + (extra != null ? `  ·  ${extra} throwable${extra === 1 ? '' : 's'}` : '');
    },
    setVitals(h) {
      const key = h == null ? '' : String(Math.ceil(h));
      if (key === vitKey) return;
      vitKey = key;
      if (h == null) { vit.style.display = 'none'; legend.style.bottom = px(34); return; }
      vit.style.display = 'flex'; legend.style.bottom = px(78);
      vitFill.style.width = `${clamp(h, 0, 100)}%`;
      vitFill.style.background = h < 35 ? '#ef6b6b' : '#e8e8e8';
      vitNum.textContent = key;
    },
    // items: null | 'text' | [[key,label],...]
    setPrompt(items) {
      const key = items ? JSON.stringify(items) : '';
      if (key === promptKey) return;
      promptKey = key;
      if (!items) { prompt.style.display = 'none'; return; }
      prompt.style.display = 'flex';
      prompt.innerHTML = '';
      if (typeof items === 'string') { prompt.textContent = items; return; }
      items.forEach(([k, label]) => { prompt.appendChild(glyphEl(k, 28)); const s = document.createElement('span'); s.textContent = label; prompt.appendChild(s); });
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
        r.style.cssText = `display:flex;align-items:center;gap:${px(8)};padding:${px(2)} ${px(6)};border-radius:${px(5)};white-space:nowrap`;
        const gl = glyphEl(key, 26);
        r.appendChild(gl);
        const t = document.createElement('span');
        t.textContent = label;
        r.appendChild(t);
        legend.appendChild(r);
        return { key, r, g: gl, held: false, focus: false };
      });
    },
    focus(key) {
      rows.forEach((o) => {
        const f = o.key === key;
        if (f !== o.focus) { o.focus = f; o.r.style.boxShadow = f ? `inset 0 0 0 ${px(2)} #3b82f6` : 'none'; }
      });
    },
    update(dt, pad) {
      for (const o of rows) {
        const h = o.key === 'ls' || o.key === 'rs' ? stickActive(pad, o.key) : pad.down(o.key);
        if (h !== o.held) { o.held = h; o.r.style.background = h ? 'rgba(255,255,255,0.92)' : 'transparent'; o.r.style.color = h ? '#111' : '#fff'; o.r.style.textShadow = h ? 'none' : ''; }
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
      g.fillStyle = 'rgba(14,15,18,0.92)'; g.fillRect(0, 0, S, S);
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
