// Facility world for the first-person game: renderer, grid-based rooms, baked lamp lighting (vertex colours),
// merged static geometry per material, fake bloom (billboard glows), light shafts and dust.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeTextures, rng } from './fps-tex.js';
import { raycastBoxes, groundAt } from './fps-kit.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const FOG = 0x0a0908;

// ---------- custom shaders ----------
const glowVS = `
attribute vec2 corner; attribute float size; attribute vec3 gcol;
varying vec2 vC; varying vec3 vCol; varying float vFade;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = -mv.z;
  vFade = exp(-d * 0.045) * smoothstep(0.3, 1.2, d);
  mv.xy += corner * size;
  vC = corner; vCol = gcol;
  gl_Position = projectionMatrix * mv;
}`;
const glowFS = `
uniform float uMul; varying vec2 vC; varying vec3 vCol; varying float vFade;
void main(){
  float r = length(vC);
  float a = exp(-r * r * 5.0) * 0.9 + exp(-r * 14.0) * 0.6;
  a *= smoothstep(1.0, 0.7, r);
  gl_FragColor = vec4(vCol * a * vFade * uMul, 1.0);
}`;
const coneVS = `
varying float vA; varying float vF; varying float vD;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * normal);
  vec3 v = normalize(-mv.xyz);
  vF = pow(abs(dot(n, v)), 2.0);
  vA = uv.y; vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const coneFS = `
uniform vec3 uCol; uniform float uMul; varying float vA; varying float vF; varying float vD;
void main(){
  float a = pow(vA, 1.6) * vF * exp(-vD * 0.05) * smoothstep(0.4, 2.5, vD);
  gl_FragColor = vec4(uCol * a * uMul, 1.0);
}`;
const dustVS = `
uniform float uT; attribute float seed; varying float vA;
void main(){
  vec3 p = position;
  p.x += sin(uT * 0.21 + seed * 6.0) * 0.35;
  p.y += sin(uT * 0.13 + seed * 9.0) * 0.25;
  p.z += cos(uT * 0.17 + seed * 4.0) * 0.35;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  vA = exp(-d * 0.12) * smoothstep(0.3, 1.0, d) * (0.5 + 0.5 * sin(uT * 0.8 + seed * 20.0));
  gl_PointSize = clamp(55.0 / d, 1.0, 9.0);
  gl_Position = projectionMatrix * mv;
}`;
const dustFS = `
varying float vA;
void main(){
  vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c));
  gl_FragColor = vec4(vec3(1.0, 0.82, 0.6) * a * vA * 0.55, 1.0);
}`;

// ---------- the world ----------
export function createFacility(ctx, opts = {}) {
  const high = ((ctx.settings && ctx.settings.renderScale) || 0.75) >= 0.9;
  const root = ctx.root;
  const holder = document.createElement('div');
  holder.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:#000';
  root.appendChild(holder);
  const renderer = new THREE.WebGLRenderer({ antialias: high, powerPreference: high ? 'high-performance' : 'low-power', alpha: false });
  const scale = (ctx.settings && ctx.settings.renderScale) || 0.75;
  renderer.setPixelRatio(clamp(scale, 0.3, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;
  renderer.setClearColor(FOG, 1);
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  holder.appendChild(renderer.domElement);
  // cinematic vignette over the 3D view (under the HUD)
  const vig = document.createElement('div');
  vig.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)';
  holder.appendChild(vig);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(FOG);
  scene.fog = new THREE.FogExp2(FOG, opts.fogDensity || 0.032);
  const camera = new THREE.PerspectiveCamera(opts.fov || 70, 16 / 9, 0.05, 140);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  // Base light = PI so diffuse == albedo * baked vertex colour.
  const hemi = new THREE.HemisphereLight(0xffffff, 0x9a948c, Math.PI);
  scene.add(hemi);

  // Small procedural environment for metal reflections.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const eb = new THREE.Mesh(new THREE.BoxGeometry(20, 8, 20), new THREE.MeshBasicMaterial({ color: 0x1c1915, side: THREE.BackSide }));
  envScene.add(eb);
  const ef = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ color: 0x2b2620 }));
  ef.rotation.x = -Math.PI / 2; ef.position.y = -3.9; envScene.add(ef);
  [[-4, 0], [4, 3], [0, -5]].forEach(([x, z]) => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4.2, 2.4) }));
    l.position.set(x, 2.5, z); envScene.add(l);
  });
  const envTex = pmrem.fromScene(envScene, 0.04).texture;
  envScene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  pmrem.dispose();
  scene.environment = envTex;
  scene.environmentIntensity = 0.6;

  const T = makeTextures(high);

  // ---------- materials ----------
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.85, metalness: 0 }, o));
  const M = {
    wallU: std({ map: T.wallUpper, bumpMap: T.wallUpperBump, bumpScale: 2.2, roughness: 0.93 }),
    wallL: std({ map: T.wallLower, bumpMap: T.wallLowerBump, bumpScale: 1.6, roughness: 0.62 }),
    floor: std({ map: T.floor, bumpMap: T.floorBump, bumpScale: 1.4, roughness: 0.45 }),
    ceil: std({ map: T.ceiling, roughness: 0.96 }),
    conc: std({ map: T.ceiling, roughness: 0.92 }),
    metal: std({ map: T.metal, metalness: 0.45, roughness: 0.48 }),
    dark: std({ map: T.metalDark, metalness: 0.7, roughness: 0.4 }),
    wood: std({ map: T.wood, roughness: 0.62 }),
    locker: std({ map: T.locker, metalness: 0.35, roughness: 0.5 }),
    cabinet: std({ map: T.cabinet, metalness: 0.3, roughness: 0.5 }),
    crate: std({ map: T.crate, roughness: 0.85 }),
    hazard: std({ map: T.hazard, roughness: 0.7 }),
    poster: std({ map: T.posters, roughness: 0.88 }),
    paper: std({ map: T.paper, roughness: 0.9, side: THREE.DoubleSide }),
    target: std({ map: T.target, roughness: 0.9 }),
    emit: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    sign: new THREE.MeshBasicMaterial({ map: T.signs, toneMapped: false, color: new THREE.Color(1.25, 1.25, 1.25) }),
    crt: new THREE.MeshBasicMaterial({ map: T.crt, toneMapped: false, color: new THREE.Color(1.1, 1.1, 1.1) }),
    blob: new THREE.MeshBasicMaterial({ map: T.blob, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexColors: true }),
  };
  for (const k of ['wallU', 'wallL', 'floor']) if (!high) M[k].bumpMap = null;

  // ---------- layout grid (1 m cells) ----------
  const N = 180, O = 90;
  const hg = new Float32Array(N * N); // ceiling height; 0 = solid
  const H = (x, z) => { const i = Math.floor(x) + O, j = Math.floor(z) + O; return i < 0 || j < 0 || i >= N || j >= N ? 0 : hg[j * N + i]; };
  const rooms = [];
  const lamps = [];
  const colliders = [];
  const keep = []; // keep-clear rects [x0,z0,x1,z1]
  const buckets = new Map();
  const glows = []; // {x,y,z,size,r,g,b}
  const cones = [];
  const dynamic = new THREE.Group();
  scene.add(dynamic);
  const R = rng(opts.seed || 7);

  function room(x0, z0, x1, z1, h = 4, kind = 'plain') {
    const a = Math.min(x0, x1), b = Math.max(x0, x1), c = Math.min(z0, z1), d = Math.max(z0, z1);
    for (let j = c; j < d; j++) for (let i = a; i < b; i++) hg[(j + O) * N + (i + O)] = h;
    const r = { x0: a, x1: b, z0: c, z1: d, h, kind };
    rooms.push(r);
    return r;
  }
  function clear(x0, z0, x1, z1) { keep.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]); }
  const isClear = (x0, z0, x1, z1) => keep.every(([a, c, b, d]) => x1 <= a || x0 >= b || z1 <= c || z0 >= d);
  function solid(minX, minY, minZ, maxX, maxY, maxZ) { const c = { minX, minY, minZ, maxX, maxY, maxZ }; colliders.push(c); return c; }

  // ---------- baked lighting ----------
  const AMB = [0.1, 0.1, 0.11];
  function occluded(px, pz, lx, lz, ly) {
    const dx = lx - px, dz = lz - pz, dist = Math.hypot(dx, dz);
    const n = Math.ceil(dist / 0.45);
    for (let k = 1; k < n; k++) {
      const t = k / n, h = H(px + dx * t, pz + dz * t);
      if (h <= 0) return true;
    }
    return false;
  }
  function light(px, py, pz, nx, ny, nz, out) {
    let r = AMB[0], g = AMB[1], b = AMB[2];
    for (let i = 0; i < lamps.length; i++) {
      const L = lamps[i];
      const dx = L.x - px, dy = L.y - py, dz = L.z - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > L.range * L.range) continue;
      const d = Math.sqrt(d2) || 1e-3;
      const ix = dx / d, iy = dy / d, iz = dz / d;
      const ndl = (nx * ix + ny * iy + nz * iz + 0.2) / 1.2;
      if (ndl <= 0) continue;
      let f = L.power / (1 + d2 * L.k) * (1 - sstep(L.range * 0.55, L.range, d)) * ndl;
      if (L.down) f *= 0.28 + 0.72 * sstep(-0.1, 0.6, iy);
      if (f < 0.004) continue;
      if (occluded(px + nx * 0.3, pz + nz * 0.3, L.x, L.z, L.y)) continue;
      r += L.r * f; g += L.g * f; b += L.b * f;
    }
    out[0] = r; out[1] = g; out[2] = b;
    return out;
  }
  // floor-ish AO: distance to nearest solid cell in xz
  function wallDist(x, z) {
    let best = 1.2;
    const ix = Math.floor(x), iz = Math.floor(z);
    for (let j = iz - 1; j <= iz + 1; j++) for (let i = ix - 1; i <= ix + 1; i++) {
      if (H(i + 0.5, j + 0.5) > 0) continue;
      const cx = clamp(x, i, i + 1), cz = clamp(z, j, j + 1);
      const d = Math.hypot(x - cx, z - cz);
      if (d < best) best = d;
    }
    return best;
  }

  // ---------- geometry buckets ----------
  const tmpV = new THREE.Vector3(), tmpN = new THREE.Vector3();
  const tmpC = [0, 0, 0];
  // opts: uv:'box'|'keep', uvs (metres per repeat), tint [r,g,b], emit [r,g,b] (no bake), ao (contact ao at y≈0)
  function add(key, geo, matrix, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    const uv = g.attributes.uv;
    if (o.uv === 'box') {
      const s = 1 / (o.uvs || 2);
      for (let i = 0; i < n; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
        if (ay >= ax && ay >= az) uv.setXY(i, x * s, z * s);
        else if (ax >= az) uv.setXY(i, z * s, y * s);
        else uv.setXY(i, x * s, y * s);
      }
    }
    // vertex lighting is baked in finalize(), once every lamp exists
    let b = buckets.get(key);
    if (!b) { b = []; buckets.set(key, b); }
    b.push(g);
    g.userData.bake = o;
    return g;
  }
  function bakeGeo(g) {
    const o = g.userData.bake || {};
    const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count;
    const col = new Float32Array(n * 3);
    const tint = o.tint || [1, 1, 1];
    for (let i = 0; i < n; i++) {
      if (o.emit) { col[i * 3] = o.emit[0]; col[i * 3 + 1] = o.emit[1]; col[i * 3 + 2] = o.emit[2]; continue; }
      tmpV.fromBufferAttribute(pos, i); tmpN.fromBufferAttribute(nor, i);
      light(tmpV.x, tmpV.y, tmpV.z, tmpN.x, tmpN.y, tmpN.z, tmpC);
      let ao = 1;
      if (o.ao !== false) ao *= 0.5 + 0.5 * sstep(0, 0.3, tmpV.y);
      col[i * 3] = tmpC[0] * tint[0] * ao; col[i * 3 + 1] = tmpC[1] * tint[1] * ao; col[i * 3 + 2] = tmpC[2] * tint[2] * ao;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.userData = {};
  }
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  const CYL = new THREE.CylinderGeometry(1, 1, 1, 14);
  const CYL6 = new THREE.CylinderGeometry(1, 1, 1, 8);
  const PLANE = new THREE.PlaneGeometry(1, 1);
  const SPH = new THREE.SphereGeometry(1, 12, 8);
  const ROCK = new THREE.IcosahedronGeometry(1, 0);
  const mtx = new THREE.Matrix4(), mq = new THREE.Quaternion(), me = new THREE.Euler(), mp = new THREE.Vector3(), ms = new THREE.Vector3();
  function M4(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
    me.set(rx, ry, rz, 'YXZ'); mq.setFromEuler(me); mp.set(x, y, z); ms.set(sx, sy, sz);
    return new THREE.Matrix4().compose(mp, mq, ms);
  }

  // A placement frame: local coords (front = +z) → world, with quarter-turn rotation.
  function frame(x, z, rot) {
    const ry = rot * Math.PI / 2;
    const base = M4(x, 0, z, ry);
    const F = {
      box(key, cx, cy, cz, w, h, d, o = {}) { return add(key, BOX, base.clone().multiply(M4(cx, cy + h / 2, cz, o.ry || 0, w, h, d, o.rx || 0, o.rz || 0)), Object.assign({ uv: 'box', uvs: 1 }, o)); },
      cyl(key, cx, cy, cz, r, h, o = {}) { return add(key, o.lo ? CYL6 : CYL, base.clone().multiply(M4(cx, cy + h / 2, cz, 0, r, h, r, o.rx || 0, o.rz || 0)), Object.assign({ uv: 'box', uvs: 1 }, o)); },
      plane(key, cx, cy, cz, w, h, o = {}) { return add(key, o.geo || PLANE, base.clone().multiply(M4(cx, cy, cz, o.ry || 0, w, h, 1, o.rx || 0, o.rz || 0)), o); },
      geo(key, g, m, o = {}) { return add(key, g, base.clone().multiply(m), o); },
      // collider from local footprint
      solid(lx0, lz0, lx1, lz1, y0, y1) {
        const c = Math.round(Math.cos(ry)), s = Math.round(Math.sin(ry));
        const pts = [[lx0, lz0], [lx1, lz0], [lx0, lz1], [lx1, lz1]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]);
        const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
        return solid(Math.min(...xs), y0, Math.min(...zs), Math.max(...xs), y1, Math.max(...zs));
      },
      world(lx, lz) { const c = Math.cos(ry), s = Math.sin(ry); return [x + lx * c + lz * s, z - lx * s + lz * c]; },
    };
    return F;
  }
  function uvRect(geo, u0, v0, u1, v1) {
    const g = geo.clone(); const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    return g;
  }
  const posterGeos = [0, 1, 2, 3].map((i) => uvRect(PLANE, i / 4, 0, (i + 1) / 4, 1));
  const signGeos = [0, 1, 2, 3].map((i) => uvRect(PLANE, 0, 1 - (i + 1) / 4, 1, 1 - i / 4));

  function glow(x, y, z, size, r, g, b) { glows.push({ x, y, z, size, r, g, b }); }
  function addLamp(x, y, z, o = {}) {
    const L = { x, y, z, r: 1, g: 0.72, b: 0.42, power: 2.4, k: 0.09, range: 13, down: true };
    Object.assign(L, o);
    lamps.push(L);
    return L;
  }

  // ---------- props ----------
  const P = {
    hangingLamp(x, z, h, o = {}) {
      const y = Math.max(h - (o.drop || 1.05), Math.min(2.6, h - 0.35));
      const F = frame(x, z, 0);
      F.cyl('dark', 0, y + 0.2, 0, 0.012, h - y - 0.2, { lo: true });
      const shade = new THREE.CylinderGeometry(0.07, 0.36, 0.26, 18, 1, true);
      F.geo('metal', shade, M4(0, y + 0.13, 0), { tint: [0.28, 0.36, 0.3], uv: 'box' });
      F.geo('emit', shade, M4(0, y + 0.13, 0, 0, -0.97, 1, 0.97), { emit: [1.6, 1.3, 0.95] });
      F.cyl('metal', 0, y + 0.24, 0, 0.08, 0.06, { tint: [0.3, 0.35, 0.3] });
      add('emit', SPH, M4(x, y + 0.02, z, 0, 0.075, 0.075, 0.075), { emit: [4, 3.2, 2.2] });
      glow(x, y - 0.02, z, 0.45, 1.0, 0.8, 0.55);
      glow(x, y - 0.1, z, 1.6, 0.35, 0.24, 0.13);
      cones.push({ x, y: y + 0.02, z, h: Math.min(y, 3.2), r0: 0.33, r1: 1.7 });
      addLamp(x, y - 0.05, z, o.light);
    },
    // flat caged bulkhead lamp on a wall: nx,nz = wall inward normal
    wallLamp(x, y, z, rot) {
      const F = frame(x, z, rot);
      F.box('dark', 0, y - 0.12, 0.06, 0.22, 0.24, 0.12);
      F.box('emit', 0, y - 0.07, 0.13, 0.14, 0.14, 0.04, { emit: [3, 2.4, 1.6] });
      const [wx, wz] = F.world(0, 0.25);
      glow(wx, y, wz, 0.5, 0.9, 0.7, 0.45);
      addLamp(wx, y, wz, { power: 0.9, range: 7, down: false, k: 0.25 });
    },
    desk(x, z, rot, o = {}) {
      const F = frame(x, z, rot), w = 1.6, d = 0.8;
      F.box('wood', 0, 0.74, 0, w, 0.05, d, { uvs: 1.5 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box('dark', sx * (w / 2 - 0.05), 0, sz * (d / 2 - 0.05), 0.05, 0.74, 0.05);
      F.box('metal', w / 2 - 0.27, 0, 0, 0.44, 0.72, d - 0.08, { tint: [0.45, 0.47, 0.42] });
      for (let k = 0; k < 3; k++) F.box('dark', w / 2 - 0.27, 0.12 + k * 0.22, d / 2 - 0.035, 0.16, 0.025, 0.02);
      F.box('metal', 0, 0.3, -d / 2 + 0.03, w - 0.12, 0.42, 0.02, { tint: [0.45, 0.47, 0.42] });
      if (o.crt !== false && R() < 0.75) {
        F.box('metal', -0.25, 0.79, -0.08, 0.44, 0.38, 0.4, { tint: [0.62, 0.58, 0.5] });
        F.box('metal', -0.25, 0.83, -0.32, 0.3, 0.3, 0.14, { tint: [0.5, 0.47, 0.42] });
        F.plane('crt', -0.25, 0.98, 0.122, 0.34, 0.26);
        const [gx, gz] = F.world(-0.25, 0.2);
        glow(gx, 0.98, gz, 0.45, 0.05, 0.3, 0.1);
        F.box('dark', -0.25, 0.79, 0.25, 0.42, 0.03, 0.15);
      } else {
        F.box('dark', -0.2, 0.79, 0, 0.4, 0.14, 0.32);
        F.box('dark', -0.2, 0.93, -0.1, 0.36, 0.08, 0.1);
      }
      for (let k = 0; k < 3; k++) F.plane('paper', 0.25 + R() * 0.3, 0.772 + k * 0.002, (R() - 0.5) * 0.4, 0.21, 0.29, { rx: -Math.PI / 2, rz: R() * 1.2 });
      F.solid(-w / 2, -d / 2, w / 2, d / 2, 0, 0.8);
      blob(F, 0, 0, w + 0.6, d + 0.6, 0.55);
    },
    chair(x, z, rot) {
      const F = frame(x, z, rot);
      F.box('wood', 0, 0.44, 0, 0.44, 0.04, 0.42, { tint: [0.7, 0.6, 0.55] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box('dark', sx * 0.19, 0, sz * 0.18, 0.03, 0.45, 0.03);
      F.box('dark', -0.19, 0.45, -0.19, 0.03, 0.45, 0.03); F.box('dark', 0.19, 0.45, -0.19, 0.03, 0.45, 0.03);
      F.box('wood', 0, 0.68, -0.2, 0.44, 0.2, 0.03, { tint: [0.7, 0.6, 0.55] });
      blob(F, 0, 0, 0.8, 0.8, 0.45);
    },
    lockers(x, z, rot, n = 3) {
      const F = frame(x, z, rot), w = 0.5, d = 0.5, h = 1.9;
      for (let i = 0; i < n; i++) {
        const cx = (i - (n - 1) / 2) * w;
        F.box('metal', cx, 0, 0, w - 0.01, h, d, { tint: [0.3, 0.37, 0.28] });
        F.plane('locker', cx, h / 2, d / 2 + 0.003, w - 0.03, h - 0.03);
        if (R() < 0.3) F.plane('paper', cx + 0.05, 1.35, d / 2 + 0.006, 0.2, 0.28, { rz: (R() - 0.5) * 0.3 });
      }
      F.box('dark', 0, h, 0, n * w, 0.04, d + 0.02);
      F.solid(-n * w / 2, -d / 2, n * w / 2, d / 2, 0, h);
      blob(F, 0, 0, n * w + 0.6, d + 0.7, 0.65);
      return n * w;
    },
    cabinet(x, z, rot) {
      const F = frame(x, z, rot);
      F.box('metal', 0, 0, 0, 0.5, 1.3, 0.6, { tint: [0.52, 0.5, 0.42] });
      F.plane('cabinet', 0, 0.65, 0.303, 0.49, 1.29);
      if (R() < 0.5) F.box('dark', 0.05, 1.3, 0, 0.3, 0.12, 0.25);
      F.solid(-0.25, -0.3, 0.25, 0.3, 0, 1.3);
      blob(F, 0, 0, 1, 1.1, 0.6);
    },
    crate(x, z, rot, s = 1, y = 0, collide = true) {
      const F = frame(x, z, rot);
      F.box('crate', 0, y, 0, s, s, s, { uv: 'keep', ry: (R() - 0.5) * 0.25 });
      if (collide) F.solid(-s / 2, -s / 2, s / 2, s / 2, y, y + s);
      if (y === 0) blob(F, 0, 0, s + 0.6, s + 0.6, 0.6);
    },
    barrel(x, z, tint) {
      const F = frame(x, z, 0);
      F.cyl('metal', 0, 0, 0, 0.3, 0.9, { tint: tint || [0.25, 0.3, 0.38] });
      F.cyl('dark', 0, 0.28, 0, 0.305, 0.03); F.cyl('dark', 0, 0.6, 0, 0.305, 0.03);
      F.cyl('dark', 0.12, 0.9, 0.05, 0.04, 0.02);
      F.solid(-0.3, -0.3, 0.3, 0.3, 0, 0.9);
      blob(F, 0, 0, 1, 1, 0.6);
    },
    shelf(x, z, rot) {
      const F = frame(x, z, rot), w = 1.8, d = 0.5, h = 2.1;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box('dark', sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.03), 0.05, h, 0.05, { tint: [0.6, 0.45, 0.3] });
      for (let k = 0; k < 4; k++) {
        const y = 0.12 + k * 0.62;
        F.box('metal', 0, y, 0, w, 0.03, d, { tint: [0.35, 0.37, 0.36] });
        let cx = -w / 2 + 0.1;
        while (cx < w / 2 - 0.3) {
          const bw = 0.25 + R() * 0.3, bh = 0.18 + R() * 0.3;
          if (R() < 0.8) F.box('crate', cx + bw / 2, y + 0.03, (R() - 0.5) * 0.08, bw, bh, d * 0.8, { uv: 'keep', tint: [0.8, 0.7, 0.55] });
          cx += bw + 0.05;
        }
      }
      F.solid(-w / 2, -d / 2, w / 2, d / 2, 0, h);
      blob(F, 0, 0, w + 0.5, d + 0.6, 0.6);
    },
    table(x, z, rot) { // lab bench with equipment
      const F = frame(x, z, rot), w = 2.2, d = 0.8;
      F.box('metal', 0, 0, 0, w, 0.85, d, { tint: [0.4, 0.42, 0.4] });
      F.box('dark', 0, 0.85, 0, w + 0.04, 0.04, d + 0.04);
      for (let k = 0; k < 3; k++) F.box('dark', -w / 2 + 0.35 + k * 0.75, 0.6, d / 2 + 0.005, 0.4, 0.02, 0.01);
      // equipment: oscilloscope-like boxes with glowing dials
      F.box('metal', -0.55, 0.89, -0.1, 0.6, 0.4, 0.45, { tint: [0.52, 0.5, 0.45] });
      F.plane('crt', -0.55, 1.1, 0.126, 0.3, 0.22);
      const [gx, gz] = F.world(-0.55, 0.2); glow(gx, 1.1, gz, 0.4, 0.05, 0.3, 0.1);
      F.box('metal', 0.35, 0.89, -0.15, 0.4, 0.25, 0.35, { tint: [0.3, 0.32, 0.36] });
      for (let k = 0; k < 4; k++) F.box('emit', 0.22 + k * 0.08, 1.02, 0.03, 0.03, 0.03, 0.01, { emit: k % 2 ? [3, 0.6, 0.2] : [0.4, 2.5, 0.6] });
      F.cyl('metal', 0.85, 0.89, 0, 0.06, 0.25, { tint: [0.6, 0.65, 0.7] });
      F.plane('paper', 0.75, 0.892, 0.2, 0.21, 0.29, { rx: -Math.PI / 2, rz: 0.4 });
      F.solid(-w / 2, -d / 2, w / 2, d / 2, 0, 0.9);
      blob(F, 0, 0, w + 0.6, d + 0.6, 0.6);
    },
    poster(x, y, z, rot, i) {
      const F = frame(x, z, rot);
      F.plane('poster', 0, y, 0.012, 0.62, 0.93, { geo: posterGeos[i % 4], rz: (R() - 0.5) * 0.05, ao: false });
    },
    sign(x, y, z, rot, i, o = {}) {
      const F = frame(x, z, rot), w = o.w || 1.1;
      F.box('dark', 0, y - w * 0.14, 0.03, w + 0.06, w * 0.28, 0.06);
      F.plane('sign', 0, y, 0.062, w, w / 4, { geo: signGeos[i] });
      const [gx, gz] = F.world(0, 0.2);
      const c = [[0.1, 0.6, 0.25], [0.8, 0.1, 0.08], [0.3, 0.45, 0.7], [0.7, 0.45, 0.1]][i];
      glow(gx, y, gz, w * 0.9, c[0], c[1], c[2]);
    },
    fuseBox(x, y, z, rot) {
      const F = frame(x, z, rot);
      F.box('metal', 0, y, 0.08, 0.5, 0.65, 0.16, { tint: [0.35, 0.38, 0.33] });
      F.box('hazard', 0, y + 0.5, 0.165, 0.3, 0.06, 0.005, { uv: 'keep' });
      F.box('emit', 0.16, y + 0.08, 0.165, 0.04, 0.04, 0.01, { emit: [3, 0.3, 0.1] });
      F.cyl('dark', 0, y + 0.65, 0.08, 0.03, 1.5, { lo: true });
    },
    rubble(x, z, n = 6) {
      for (let k = 0; k < n; k++) {
        const s = 0.04 + R() * 0.12;
        add('conc', ROCK, M4(x + (R() - 0.5) * 0.9, s * 0.5, z + (R() - 0.5) * 0.9, R() * 6, s * (1 + R()), s, s * (1 + R()), R(), R()), { uv: 'box', uvs: 0.5, tint: [0.8, 0.78, 0.74] });
      }
      add('paper', PLANE, M4(x + (R() - 0.5), 0.006, z + (R() - 0.5), R() * 6, 0.21, 0.29, 1, -Math.PI / 2), {});
    },
  };
  function blob(F, cx, cz, w, d, a) {
    F.plane('blob', cx, 0.01, cz, w, d, { rx: -Math.PI / 2, emit: [0, 0, 0], ao: false });
    const b = buckets.get('blob'); const g = b[b.length - 1];
    // alpha via colour isn't possible with basic+map; scale opacity in map by using vertex colour as tint (black) only
    g.userData.a = a;
  }

  // ---------- room shell (floor / ceiling / walls) ----------
  function buildShell() {
    // bounds
    let minI = N, maxI = 0, minJ = N, maxJ = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (hg[j * N + i] > 0) { minI = Math.min(minI, i); maxI = Math.max(maxI, i); minJ = Math.min(minJ, j); maxJ = Math.max(maxJ, j); }
    // floor: 0.5 m grid, indexed
    const SUB = 2, gw = (maxI - minI + 1) * SUB + 1, gd = (maxJ - minJ + 1) * SUB + 1;
    const fp = new Float32Array(gw * gd * 3), fn = new Float32Array(gw * gd * 3), fu = new Float32Array(gw * gd * 2), fc = new Float32Array(gw * gd * 3);
    const c = [0, 0, 0];
    for (let b = 0; b < gd; b++) for (let a = 0; a < gw; a++) {
      const x = minI - O + a / SUB, z = minJ - O + b / SUB, k = b * gw + a;
      fp[k * 3] = x; fp[k * 3 + 1] = 0; fp[k * 3 + 2] = z; fn[k * 3 + 1] = 1;
      fu[k * 2] = x / 2; fu[k * 2 + 1] = -z / 2;
      const near = H(x - 0.25, z - 0.25) + H(x + 0.25, z - 0.25) + H(x - 0.25, z + 0.25) + H(x + 0.25, z + 0.25);
      if (near > 0) {
        light(x, 0, z, 0, 1, 0, c);
        const ao = 0.3 + 0.7 * sstep(0, 0.75, wallDist(x, z));
        fc[k * 3] = c[0] * ao; fc[k * 3 + 1] = c[1] * ao; fc[k * 3 + 2] = c[2] * ao;
      }
    }
    const fi = [];
    for (let b = 0; b < gd - 1; b++) for (let a = 0; a < gw - 1; a++) {
      const x = minI - O + (a + 0.5) / SUB, z = minJ - O + (b + 0.5) / SUB;
      if (H(x, z) <= 0) continue;
      const k = b * gw + a;
      fi.push(k, k + gw, k + 1, k + 1, k + gw, k + gw + 1);
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(fp, 3)); fg.setAttribute('normal', new THREE.BufferAttribute(fn, 3));
    fg.setAttribute('uv', new THREE.BufferAttribute(fu, 2)); fg.setAttribute('color', new THREE.BufferAttribute(fc, 3));
    fg.setIndex(fi);
    const floor = new THREE.Mesh(fg, M.floor); floor.matrixAutoUpdate = false; scene.add(floor);
    statics.push(floor);

    // ceiling + walls as quads
    const quads = { ceil: [], wallU: [], wallL: [] };
    const quad = (key, p, n, uvf, aof) => { quads[key].push({ p, n, uvf, aof }); };
    for (let j = minJ; j <= maxJ; j++) for (let i = minI; i <= maxI; i++) {
      const h = hg[j * N + i];
      if (h <= 0) continue;
      const x = i - O, z = j - O;
      quad('ceil', [[x, h, z], [x + 1, h, z], [x + 1, h, z + 1], [x, h, z + 1]], [0, -1, 0], (px, py, pz) => [px / 4, pz / 4], null);
      // neighbours: -z, +z, -x, +x
      const nb = [[0, -1], [0, 1], [-1, 0], [1, 0]];
      for (const [di, dj] of nb) {
        const h2 = hg[(j + dj) * N + (i + di)] || 0;
        if (h2 >= h) continue;
        const y0 = h2;
        // wall segment endpoints along the cell edge, with inward normal (-di,-dj)
        let a, b;
        if (dj === -1) { a = [x + 1, z]; b = [x, z]; } else if (dj === 1) { a = [x, z + 1]; b = [x + 1, z + 1]; }
        else if (di === -1) { a = [x, z]; b = [x, z + 1]; } else { a = [x + 1, z + 1]; b = [x + 1, z]; }
        const n = [-di, 0, -dj];
        const along = (px, pz) => (dj !== 0 ? px : pz) * (dj === -1 || di === 1 ? -1 : 1);
        const uvf = (px, py, pz) => [along(px, pz) / 2, py / 2];
        const bands = [];
        if (y0 > 0) bands.push([y0, h, 'wallU']);
        else {
          bands.push([0, 0.6, 'wallL'], [0.6, 1.2, 'wallL']);
          const top = h - 0.7, nb = Math.max(1, Math.round((top - 1.2) / 0.7));
          for (let k = 0; k < nb; k++) bands.push([1.2 + (top - 1.2) * k / nb, 1.2 + (top - 1.2) * (k + 1) / nb, 'wallU']);
          bands.push([top, h, 'wallU']);
        }
        for (const [ya, yb, key] of bands) {
          if (yb <= ya) continue;
          quad(key, [[a[0], ya, a[1]], [b[0], ya, b[1]], [b[0], yb, b[1]], [a[0], yb, a[1]]], n, uvf, { h, y0 });
        }
      }
    }
    for (const key of Object.keys(quads)) {
      const list = quads[key]; if (!list.length) continue;
      const n = list.length * 4;
      const p = new Float32Array(n * 3), nr = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
      const idx = [];
      list.forEach((q, qi) => {
        for (let v = 0; v < 4; v++) {
          const k = qi * 4 + v, [px, py, pz] = q.p[v];
          p.set([px, py, pz], k * 3); nr.set(q.n, k * 3);
          const u = q.uvf(px, py, pz); uv[k * 2] = u[0]; uv[k * 2 + 1] = u[1];
          light(px + q.n[0] * 0.02, py, pz + q.n[2] * 0.02, q.n[0], q.n[1], q.n[2], c);
          let ao = 1;
          if (q.aof) {
            ao *= 0.42 + 0.58 * sstep(0, 0.9, py - q.aof.y0);
            ao *= 0.55 + 0.45 * sstep(0, 0.8, q.aof.h - py);
            ao *= 0.5 + 0.5 * sstep(0.18, 0.6, wallDist(px + q.n[0] * 0.5, pz + q.n[2] * 0.5));
          } else {
            ao *= 0.45 + 0.55 * sstep(0, 0.8, wallDist(px, pz));
          }
          col[k * 3] = c[0] * ao; col[k * 3 + 1] = c[1] * ao; col[k * 3 + 2] = c[2] * ao;
        }
        const b = qi * 4;
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, M[key]); m.matrixAutoUpdate = false; scene.add(m); statics.push(m);
    }
    // wall colliders: row runs of solid cells touching open cells
    for (let j = minJ - 1; j <= maxJ + 1; j++) {
      let run = -1;
      for (let i = minI - 1; i <= maxI + 2; i++) {
        let edge = false;
        if (i <= maxI + 1 && hg[j * N + i] <= 0) {
          for (let dj = -1; dj <= 1 && !edge; dj++) for (let di = -1; di <= 1; di++) if ((hg[(j + dj) * N + (i + di)] || 0) > 0) { edge = true; break; }
        }
        if (edge && run < 0) run = i;
        if (!edge && run >= 0) { solid(run - O, -1, j - O, i - O, 30, j - O + 1); run = -1; }
      }
    }
  }

  // Auto details per room: beams, pilasters, pipes, lamps, ceiling vents.
  function dressRoom(r, o = {}) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0, h = r.h;
    const alongX = w >= d; // beams cross the short side
    // beams
    if (o.beams !== false && h >= 3.4) {
      const span = alongX ? w : d, step = 4;
      for (let t = step; t < span - 0.5; t += step) {
        if (alongX) add('conc', BOX, M4(r.x0 + t, h - 0.25, (r.z0 + r.z1) / 2, 0, 0.4, 0.5, d), { uv: 'box', uvs: 3, ao: false });
        else add('conc', BOX, M4((r.x0 + r.x1) / 2, h - 0.25, r.z0 + t, 0, w, 0.5, 0.4), { uv: 'box', uvs: 3, ao: false });
      }
    }
    // pilasters along the long walls where the wall is continuous
    if (o.pilasters !== false) {
      const span = alongX ? w : d;
      for (let t = 4; t < span - 0.5; t += 4) {
        for (const side of [0, 1]) {
          let px, pz, ox, oz;
          if (alongX) { px = r.x0 + t; pz = side ? r.z1 - 0.15 : r.z0 + 0.15; ox = px; oz = side ? r.z1 + 0.5 : r.z0 - 0.5; }
          else { pz = r.z0 + t; px = side ? r.x1 - 0.15 : r.x0 + 0.15; ox = side ? r.x1 + 0.5 : r.x0 - 0.5; oz = pz; }
          const ok = alongX ? H(ox - 1, oz) <= 0 && H(ox + 0.5, oz) <= 0 && H(ox - 0.5, oz) <= 0 && H(ox + 1, oz) <= 0
            : H(ox, oz - 1) <= 0 && H(ox, oz + 0.5) <= 0 && H(ox, oz - 0.5) <= 0 && H(ox, oz + 1) <= 0;
          if (!ok || H(px, pz) <= 0) continue;
          const sx = alongX ? 0.6 : 0.3, sz = alongX ? 0.3 : 0.6;
          add('conc', BOX, M4(px, h / 2, pz, 0, sx, h, sz), { uv: 'box', uvs: 2, tint: [0.9, 0.88, 0.84] });
          add('dark', BOX, M4(px, 0.06, pz, 0, sx + 0.04, 0.12, sz + 0.04), { uv: 'box', uvs: 1 });
          solid(px - sx / 2, 0, pz - sz / 2, px + sx / 2, h, pz + sz / 2);
        }
      }
    }
    // pipes along one long wall near ceiling
    if (o.pipes !== false && h >= 3) {
      const yb = h - (o.beams !== false ? 0.75 : 0.35);
      const side = R() < 0.5;
      for (const [off, rad, tint] of [[0.22, 0.09, [0.45, 0.32, 0.22]], [0.45, 0.055, [0.3, 0.34, 0.3]]]) {
        if (alongX) add('metal', CYL, M4((r.x0 + r.x1) / 2, yb - off * 0.6, side ? r.z1 - off : r.z0 + off, 0, rad, w, rad, 0, Math.PI / 2), { uv: 'box', uvs: 1, tint });
        else add('metal', CYL, M4(side ? r.x1 - off : r.x0 + off, yb - off * 0.6, (r.z0 + r.z1) / 2, 0, rad, d, rad, Math.PI / 2), { uv: 'box', uvs: 1, tint });
      }
    }
    // lamps grid
    if (o.lamps !== false) {
      const sp = o.lampSpacing || 6;
      const nx = Math.max(1, Math.round(w / sp)), nz = Math.max(1, Math.round(d / sp));
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        let x = r.x0 + (a + 0.5) * w / nx, z = r.z0 + (b + 0.5) * d / nz;
        // avoid beams
        if (alongX) { const t = x - r.x0; if (Math.abs(t / 4 - Math.round(t / 4)) * 4 < 0.6) x += 1; } else { const t = z - r.z0; if (Math.abs(t / 4 - Math.round(t / 4)) * 4 < 0.6) z += 1; }
        P.hangingLamp(x, z, h, { drop: o.drop || (h > 5 ? 1.8 : 1.05), light: o.light });
      }
    }
    // ceiling vents
    for (let k = 0; k < Math.max(1, Math.floor(w * d / 60)); k++) {
      const x = r.x0 + 1 + R() * (w - 2), z = r.z0 + 1 + R() * (d - 2);
      add('dark', BOX, M4(x, h - 0.03, z, 0, 0.9, 0.06, 0.6), { uv: 'box', uvs: 1, ao: false });
      for (let s = 0; s < 6; s++) add('metal', BOX, M4(x, h - 0.07, z - 0.25 + s * 0.1, 0, 0.84, 0.02, 0.03), { uv: 'box', uvs: 1, ao: false, tint: [0.5, 0.5, 0.5] });
    }
  }

  // Place items against walls of a room. fill(F, len) builds at a frame whose back is at the wall.
  function wallSlots(r, step = 1) {
    const slots = [];
    const w = r.x1 - r.x0, d = r.z1 - r.z0;
    for (let t = 0.5; t < w; t += step) { slots.push({ x: r.x0 + t, z: r.z0, rot: 0, ox: 0, oz: -0.5 }); slots.push({ x: r.x0 + t, z: r.z1, rot: 2, ox: 0, oz: 0.5 }); }
    for (let t = 0.5; t < d; t += step) { slots.push({ x: r.x0, z: r.z0 + t, rot: 1, ox: -0.5, oz: 0 }); slots.push({ x: r.x1, z: r.z0 + t, rot: 3, ox: 0.5, oz: 0 }); }
    return slots.filter((s) => H(s.x + s.ox, s.z + s.oz) <= 0);
  }
  const used = [];
  const free = (x0, z0, x1, z1) => isClear(x0, z0, x1, z1) && used.every(([a, c, b, d]) => x1 <= a || x0 >= b || z1 <= c || z0 >= d);
  function tryPlace(s, depth, len, fn) {
    // centre point offset from wall by depth/2
    const ix = s.rot === 1 ? 1 : s.rot === 3 ? -1 : 0, iz = s.rot === 0 ? 1 : s.rot === 2 ? -1 : 0;
    const cx = s.x + ix * (depth / 2 + 0.04), cz = s.z + iz * (depth / 2 + 0.04);
    const hx = ix ? depth / 2 : len / 2, hz = iz ? depth / 2 : len / 2;
    const x0 = cx - hx - 0.1, x1 = cx + hx + 0.1, z0 = cz - hz - 0.1, z1 = cz + hz + 0.1;
    // whole footprint and wall behind must be valid
    for (let t = -len / 2 + 0.25; t <= len / 2 - 0.25; t += 0.5) {
      const px = cx + (iz ? t : 0), pz = cz + (ix ? t : 0);
      if (H(px, pz) <= 0) return false;
      if (H(px - ix * (depth / 2 + 0.5), pz - iz * (depth / 2 + 0.5)) > 0) return false;
    }
    if (!free(x0, z0, x1, z1)) return false;
    used.push([x0, z0, x1, z1]);
    fn(cx, cz, s.rot);
    return true;
  }
  function furnish(r, kind) {
    const slots = wallSlots(r, 1).sort(() => R() - 0.5);
    const wallItems = {
      office: [[0.5, 1.5, (x, z, rot) => P.lockers(x, z, rot, 3)], [0.6, 0.5, (x, z, rot) => P.cabinet(x, z, rot)], [0.6, 0.5, (x, z, rot) => P.cabinet(x, z, rot)], [0.8, 1.6, (x, z, rot) => P.desk(x, z, rot)]],
      lab: [[0.8, 2.2, (x, z, rot) => P.table(x, z, rot)], [0.6, 0.5, (x, z, rot) => P.cabinet(x, z, rot)], [0.5, 1.8, (x, z, rot) => P.shelf(x, z, rot)]],
      storage: [[0.5, 1.8, (x, z, rot) => P.shelf(x, z, rot)], [1.0, 1.0, (x, z, rot) => { P.crate(x, z, rot, 1); if (R() < 0.6) P.crate(x, z, rot, 0.7, 1, true); }], [0.6, 0.6, (x, z) => P.barrel(x, z)]],
      corridor: [[0.6, 0.6, (x, z) => P.barrel(x, z, R() < 0.5 ? [0.45, 0.2, 0.15] : undefined)], [0.8, 0.8, (x, z, rot) => P.crate(x, z, rot, 0.8)], [0.5, 1.0, (x, z, rot) => P.lockers(x, z, rot, 2)]],
    }[kind] || [];
    const maxItems = Math.round(((r.x1 - r.x0) + (r.z1 - r.z0)) * (kind === 'corridor' ? 0.12 : 0.28));
    let placed = 0;
    for (const s of slots) {
      if (placed >= maxItems || !wallItems.length) break;
      const it = wallItems[Math.floor(R() * wallItems.length)];
      if (tryPlace(s, it[0], it[1], it[2])) placed++;
    }
    // wall decorations: posters, fuse boxes, wall lamps
    let deco = 0;
    for (const s of slots) {
      if (deco > ((r.x1 - r.x0) + (r.z1 - r.z0)) * 0.16) break;
      const ix = s.rot === 1 ? 1 : s.rot === 3 ? -1 : 0, iz = s.rot === 0 ? 1 : s.rot === 2 ? -1 : 0;
      const cx = s.x + ix * 0.3, cz = s.z + iz * 0.3;
      if (!used.every(([a, c, b, d]) => cx < a - 0.4 || cx > b + 0.4 || cz < c - 0.4 || cz > d + 0.4)) continue;
      if (H(cx, cz) <= 0) continue;
      const k = R();
      if (k < 0.55) P.poster(s.x, 1.75, s.z, s.rot, Math.floor(R() * 4));
      else if (k < 0.8) P.fuseBox(s.x, 1.3, s.z, s.rot);
      else continue;
      used.push([cx - 0.5, cz - 0.5, cx + 0.5, cz + 0.5]);
      deco++;
    }
    // interior: desk rows for offices
    if (kind === 'office' && r.x1 - r.x0 >= 8 && r.z1 - r.z0 >= 8) {
      for (let z = r.z0 + 3; z < r.z1 - 2.5; z += 3) for (let x = r.x0 + 3; x < r.x1 - 2.5; x += 3.2) {
        if (!free(x - 1.1, z - 0.6, x + 1.1, z + 1.3)) continue;
        used.push([x - 1, z - 0.5, x + 1, z + 1.2]);
        P.desk(x, z, 0);
        P.chair(x + (R() - 0.5) * 0.3, z + 0.75, 2 + (R() < 0.3 ? 1 : 0));
      }
    }
    // floor clutter
    const nr = Math.round((r.x1 - r.x0) * (r.z1 - r.z0) / 25);
    for (let k = 0; k < nr; k++) {
      const x = r.x0 + 0.5 + R() * (r.x1 - r.x0 - 1), z = r.z0 + 0.5 + R() * (r.z1 - r.z0 - 1);
      if (H(x, z) <= 0) continue;
      if (R() < 0.6) add('paper', PLANE, M4(x, 0.006 + R() * 0.004, z, R() * 6, 0.21, 0.29, 1, -Math.PI / 2), {});
      else if (wallDist(x, z) < 1.2 && isClear(x - 0.6, z - 0.6, x + 0.6, z + 0.6)) P.rubble(x, z, 5);
      // dirt decal
      add('blob', PLANE, M4(x + 0.3, 0.008, z, R() * 6, 1 + R() * 2, 1 + R() * 2, 1, -Math.PI / 2), { emit: [0.25, 0.2, 0.15], ao: false });
    }
  }

  // ---------- special set pieces ----------
  const S = {
    // glowing exit doorway on a wall: (x,z) on the wall line, rot = facing into the room
    exitDoor(x, z, rot, h = 3) {
      const F = frame(x, z, rot);
      F.box('dark', -1.0, 0, 0.1, 0.2, 2.6, 0.2); F.box('dark', 1.0, 0, 0.1, 0.2, 2.6, 0.2); F.box('dark', 0, 2.5, 0.1, 2.2, 0.2, 0.2);
      F.box('hazard', -1.0, 0, 0.21, 0.2, 2.5, 0.01, { uv: 'keep' }); F.box('hazard', 1.0, 0, 0.21, 0.2, 2.5, 0.01, { uv: 'keep' });
      F.plane('emit', 0, 1.25, 0.02, 1.8, 2.5, { emit: [2.6, 2.3, 1.8] });
      const [gx, gz] = F.world(0, 0.4);
      glow(gx, 1.3, gz, 2.6, 0.7, 0.62, 0.48); glow(gx, 0.4, gz, 1.6, 0.4, 0.35, 0.28); glow(gx, 2.2, gz, 1.6, 0.4, 0.35, 0.28);
      P.sign(x, 2.95, z, rot, 0, { w: 0.9 });
      const [lx, lz] = F.world(0, 0.8);
      addLamp(lx, 1.4, lz, { r: 0.9, g: 0.85, b: 0.75, power: 2.0, range: 10, k: 0.12, down: false });
      // light spill on the floor
      F.plane('emit', 0, 0.012, 1.2, 1.8, 2.2, { rx: -Math.PI / 2, emit: [0.12, 0.1, 0.08] });
    },
    // low barrier to jump over (spans x0..x1 at z), height hgt
    jumpBarrier(x0, x1, z, hgt = 0.8) {
      const w = x1 - x0, cx = (x0 + x1) / 2;
      add('conc', BOX, M4(cx, hgt / 2, z, 0, w, hgt, 0.8), { uv: 'box', uvs: 2, tint: [0.85, 0.82, 0.78] });
      add('hazard', BOX, M4(cx, hgt - 0.12, z, 0, w + 0.01, 0.18, 0.81), { uv: 'box', uvs: 1.2 });
      solid(x0, 0, z - 0.4, x1, hgt, z + 0.4);
    },
    // half-closed shutter: open gap below gapH, solid to ceiling above
    shutter(x0, x1, z, gapH, h) {
      const w = x1 - x0, cx = (x0 + x1) / 2;
      const sh = h - gapH;
      for (let k = 0; k < Math.ceil(sh / 0.12); k++) {
        const y = gapH + k * 0.12;
        if (y >= h) break;
        add('metal', BOX, M4(cx, y + 0.06, z, 0, w, 0.11, 0.08), { uv: 'box', uvs: 1, tint: [0.45, 0.46, 0.44], ao: false });
      }
      add('hazard', BOX, M4(cx, gapH + 0.1, z, 0, w + 0.02, 0.2, 0.12), { uv: 'box', uvs: 1.2, ao: false });
      add('dark', BOX, M4(x0 + 0.1, h / 2, z, 0, 0.2, h, 0.3), { uv: 'box', uvs: 1 }); add('dark', BOX, M4(x1 - 0.1, h / 2, z, 0, 0.2, h, 0.3), { uv: 'box', uvs: 1 });
      solid(x0, gapH, z - 0.15, x1, h + 1, z + 0.15);
      solid(x0, 0, z - 0.15, x0 + 0.2, h, z + 0.15); solid(x1 - 0.2, 0, z - 0.15, x1, h, z + 0.15);
    },
    // shooting bench / counter
    bench(x0, x1, z, hgt = 1.1) {
      const w = x1 - x0, cx = (x0 + x1) / 2;
      add('wood', BOX, M4(cx, hgt - 0.03, z, 0, w, 0.06, 0.6), { uv: 'box', uvs: 1.5 });
      add('metal', BOX, M4(cx, (hgt - 0.06) / 2, z, 0, w, hgt - 0.06, 0.5), { uv: 'box', uvs: 1, tint: [0.32, 0.36, 0.32] });
      add('hazard', BOX, M4(cx, 0.08, z + 0.255, 0, w, 0.16, 0.01), { uv: 'box', uvs: 1.2 });
      solid(x0, 0, z - 0.3, x1, hgt, z + 0.3);
    },
    laneDivider(x, z0, z1, hgt = 2.2) {
      add('wood', BOX, M4(x, hgt / 2, (z0 + z1) / 2, 0, 0.08, hgt, Math.abs(z1 - z0)), { uv: 'box', uvs: 1.5, tint: [0.6, 0.55, 0.5] });
      add('dark', BOX, M4(x, hgt, (z0 + z1) / 2, 0, 0.12, 0.06, Math.abs(z1 - z0)), { uv: 'box', uvs: 1 });
      solid(x - 0.04, 0, Math.min(z0, z1), x + 0.04, hgt, Math.max(z0, z1));
    },
    berm(x0, x1, z) { // sandbag/backstop wall at the end of a range
      const w = x1 - x0;
      for (let row = 0; row < 5; row++) for (let k = 0; k < w / 0.7; k++) {
        const x = x0 + 0.35 + k * 0.7 + (row % 2) * 0.35;
        if (x > x1 - 0.3) continue;
        add('wood', SPH, M4(x, 0.16 + row * 0.26, z, (R() - 0.5) * 0.3, 0.36, 0.15, 0.24), { uv: 'box', uvs: 1, tint: [0.75, 0.68, 0.5] });
      }
    },
    floorLine(x0, z0, x1, z1, col = [0.9, 0.75, 0.2]) { // painted floor stripe
      add('blob', PLANE, M4((x0 + x1) / 2, 0.009, (z0 + z1) / 2, 0, Math.abs(x1 - x0) || 0.1, Math.abs(z1 - z0) || 0.1, 1, -Math.PI / 2), { emit: [0, 0, 0], ao: false });
      add('hazard', BOX, M4((x0 + x1) / 2, 0.004, (z0 + z1) / 2, 0, Math.abs(x1 - x0) || 0.12, 0.008, Math.abs(z1 - z0) || 0.12), { uv: 'box', uvs: 1, tint: col, ao: false });
    },
    concreteBlock(x, z, w, h, d) {
      add('conc', BOX, M4(x, h / 2, z, 0, w, h, d), { uv: 'box', uvs: 2, tint: [0.85, 0.82, 0.78] });
      add('hazard', BOX, M4(x, h - 0.1, z, 0, w + 0.01, 0.12, d + 0.01), { uv: 'box', uvs: 1.2 });
      solid(x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2);
      add('blob', PLANE, M4(x, 0.01, z, 0, w + 0.8, d + 0.8, 1, -Math.PI / 2), { emit: [0, 0, 0], ao: false });
    },
    pillar(x, z, h, s = 0.8) {
      add('conc', BOX, M4(x, h / 2, z, 0, s, h, s), { uv: 'box', uvs: 2, tint: [0.88, 0.85, 0.8] });
      add('wallL', BOX, M4(x, 0.6, z, 0, s + 0.02, 1.2, s + 0.02), { uv: 'box', uvs: 2 });
      solid(x - s / 2, 0, z - s / 2, x + s / 2, h, z + s / 2);
      add('blob', PLANE, M4(x, 0.01, z, 0, s + 1.0, s + 1.0, 1, -Math.PI / 2), { emit: [0, 0, 0], ao: false });
    },
    containerStack(x, z, rot) {
      const F = frame(x, z, rot);
      F.box('metal', 0, 0, 0, 2.4, 2.4, 1.2, { tint: [0.4, 0.18, 0.12] });
      for (let k = -5; k <= 5; k++) F.box('metal', k * 0.2, 0.05, 0.6, 0.06, 2.3, 0.04, { tint: [0.35, 0.16, 0.1] });
      F.solid(-1.2, -0.6, 1.2, 0.6, 0, 2.4);
      blob(F, 0, 0, 3.2, 2, 0.6);
    },
  };

  const statics = [];
  // ---------- finalize: merge buckets, glows, cones, dust ----------
  let glowMesh = null, coneMesh = null, dust = null;
  const uT = { value: 0 };
  function finalize() {
    buildShell();
    for (const [key, list] of buckets) {
      if (!list.length) continue;
      list.forEach(bakeGeo);
      const g = mergeGeometries(list, false);
      list.forEach((x) => x.dispose());
      if (!g) continue;
      const m = new THREE.Mesh(g, M[key]);
      m.matrixAutoUpdate = false;
      if (key === 'blob') m.renderOrder = 1;
      scene.add(m); statics.push(m);
    }
    buckets.clear();
    // glows
    if (glows.length) {
      const n = glows.length;
      const p = new Float32Array(n * 12), cr = new Float32Array(n * 8), sz = new Float32Array(n * 4), gc = new Float32Array(n * 12), idx = [];
      glows.forEach((gl, i) => {
        const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (let v = 0; v < 4; v++) {
          p.set([gl.x, gl.y, gl.z], (i * 4 + v) * 3); cr.set(cs[v], (i * 4 + v) * 2); sz[i * 4 + v] = gl.size; gc.set([gl.r, gl.g, gl.b], (i * 4 + v) * 3);
        }
        idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('corner', new THREE.BufferAttribute(cr, 2));
      g.setAttribute('size', new THREE.BufferAttribute(sz, 1)); g.setAttribute('gcol', new THREE.BufferAttribute(gc, 3));
      g.setIndex(idx);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      const mat = new THREE.ShaderMaterial({ vertexShader: glowVS, fragmentShader: glowFS, uniforms: { uMul: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      glowMesh = new THREE.Mesh(g, mat); glowMesh.frustumCulled = false; glowMesh.renderOrder = 5;
      scene.add(glowMesh);
    }
    if (cones.length) {
      const list = cones.map((c) => {
        const g = new THREE.CylinderGeometry(c.r0, c.r1, c.h, 20, 1, true);
        g.translate(c.x, c.y - c.h / 2, c.z);
        return g.toNonIndexed();
      });
      const g = mergeGeometries(list, false);
      list.forEach((x) => x.dispose());
      const mat = new THREE.ShaderMaterial({ vertexShader: coneVS, fragmentShader: coneFS, uniforms: { uCol: { value: new THREE.Color(1.0, 0.72, 0.42) }, uMul: { value: 0.085 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      coneMesh = new THREE.Mesh(g, mat); coneMesh.renderOrder = 4;
      scene.add(coneMesh);
      // dust motes inside the light cones
      const nd = Math.min(900, cones.length * 40);
      const dp = new Float32Array(nd * 3), ds = new Float32Array(nd);
      for (let i = 0; i < nd; i++) {
        const c = cones[i % cones.length], a = R() * 6.283, rr = Math.sqrt(R()) * 1.2, t = R();
        dp.set([c.x + Math.cos(a) * rr * (0.4 + t), c.y - t * c.h, c.z + Math.sin(a) * rr * (0.4 + t)], i * 3); ds[i] = R();
      }
      const dg = new THREE.BufferGeometry();
      dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('seed', new THREE.BufferAttribute(ds, 1));
      dust = new THREE.Points(dg, new THREE.ShaderMaterial({ vertexShader: dustVS, fragmentShader: dustFS, uniforms: { uT }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      dust.frustumCulled = false; dust.renderOrder = 6;
      scene.add(dust);
    }
  }

  // ---------- dynamic lights following the nearest lamps ----------
  const nDyn = high ? 2 : 1;
  const dyn = [];
  for (let i = 0; i < nDyn; i++) { const l = new THREE.PointLight(0xffc890, 0, 9, 2); scene.add(l); dyn.push(l); }
  function updateLights(px, py, pz, fx, fz) {
    if (!lamps.length) return;
    const sorted = lamps.filter((L) => L.down !== false || L.power > 1.5)
      .map((L) => { const dx = L.x - px, dz = L.z - pz; const d = Math.hypot(dx, dz); const front = (dx * fx + dz * fz) / (d || 1); return { L, s: d - front * 1.5, d }; })
      .sort((a, b) => a.s - b.s);
    for (let i = 0; i < dyn.length; i++) {
      const it = sorted[i], l = dyn[i];
      if (!it) { l.intensity = 0; continue; }
      l.position.set(it.L.x, it.L.y - 0.1, it.L.z);
      l.color.setRGB(it.L.r, it.L.g, it.L.b);
      l.intensity = 2.2 * it.L.power * (1 - sstep(6, 11, it.d));
    }
  }
  function bakeAt(x, y, z, out) {
    light(x, y, z, 0, 1, 0, out);
    const a = out[0], b = out[1], c = out[2];
    light(x, y, z, 0, -1, 0, tmpC);
    out[0] = (a + tmpC[0]) * 0.5 + 0.05; out[1] = (b + tmpC[1]) * 0.5 + 0.05; out[2] = (c + tmpC[2]) * 0.5 + 0.05;
    return out;
  }

  // ---------- resize / render ----------
  let extra = null;
  function resize() {
    const w = holder.clientWidth || window.innerWidth, h = holder.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
    if (extra) { extra.camera.aspect = camera.aspect; extra.camera.updateProjectionMatrix(); }
  }
  resize();
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(holder); }
  window.addEventListener('resize', resize);

  const W = {
    THREE, ctx, renderer, scene, camera, holder, colliders, dynamic, T, M, high, rooms, lamps,
    floorY: 0, BOX, room, clear, solid, dressRoom, furnish, P, S, add, M4, frame, glow, addLamp, finalize, updateLights, bakeAt,
    cellH: H,
    setOverlay(sc, cam) { extra = { scene: sc, camera: cam }; resize(); },
    tick(dt) { uT.value += dt; },
    render() {
      renderer.clear();
      renderer.render(scene, camera);
      if (extra) { renderer.clearDepth(); renderer.render(extra.scene, extra.camera); }
    },
    raycast(o, d, max = 200) { return raycastBoxes(colliders, o, d, max); },
    groundAt(x, z, r, fromY) { return groundAt(W, x, z, r, fromY); },
    dispose() {
      window.removeEventListener('resize', resize);
      if (ro) ro.disconnect();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      [BOX, CYL, CYL6, PLANE, SPH, ROCK, ...posterGeos, ...signGeos].forEach((g) => g.dispose());
      Object.values(M).forEach((m) => m.dispose());
      if (glowMesh) glowMesh.material.dispose();
      if (coneMesh) coneMesh.material.dispose();
      if (dust) dust.material.dispose();
      envTex.dispose();
      T.dispose();
      scene.clear();
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch (e) { /* ignore */ }
      holder.remove();
    },
  };
  return W;
}
