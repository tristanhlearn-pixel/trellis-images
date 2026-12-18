// Stylized "battle-royale" world for the third-person game: sky, rolling hills, cliffs, wind-swept grass,
// fluffy trees, a little cartoon town. Everything procedural (canvas textures + shaders), no assets.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export { THREE };

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- arena layout ----------
export const ARENA = { cx: 0, cz: -12, walk: 50, flat: 55, roadR: 36 };
export const TOWN_NAME = 'Tomato Town';

// ---------- noise ----------
function hash2(ix, iz) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
export function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
}
export function fbm(x, z, oct = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise2(x, z); n += a; x = x * 2.03 + 17.1; z = z * 2.03 - 9.7; a *= 0.5; }
  return s / n;
}
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

// ---------- terrain height (0 inside the walkable arena) ----------
function hillBase(x, z) {
  const dx = x - ARENA.cx, dz = z - ARENA.cz;
  const r = Math.hypot(dx, dz);
  const r2 = r + (fbm(x * 0.025 + 5, z * 0.025 - 2, 3) - 0.5) * 16;
  const t = smooth(ARENA.flat, ARENA.flat + 42, r2);
  const hills = 3 + 20 * fbm(x * 0.012 + 7, z * 0.012 - 3, 4);
  const rn = noise2(x * 0.018 + 40, z * 0.018);
  const ridge = 1 - Math.abs(rn * 2 - 1);
  const mount = smooth(140, 260, r) * 85 * fbm(x * 0.0055 + 2, z * 0.0055 + 8, 4);
  let h = t * (hills + ridge * ridge * 9) + mount;
  // terraces -> cliff faces on part of the hills
  const tm = smooth(0.45, 0.6, fbm(x * 0.01 - 20, z * 0.01 + 11, 3));
  if (tm > 0 && h > 2) {
    const step = 7, f = h / step, fl = Math.floor(f), fr = f - fl;
    const th = (fl + smooth(0.55, 0.92, fr)) * step;
    h = lerp(h, th, tm * 0.9);
  }
  return h;
}
export function terrainH(x, z) {
  const dx = x - ARENA.cx, dz = z - ARENA.cz;
  if (dx * dx + dz * dz < (ARENA.flat - 10) * (ARENA.flat - 10)) return 0;
  return hillBase(x, z);
}

// ---------- roads ----------
const RADIAL_ROADS = [Math.PI * 0.5, Math.PI * 1.5, Math.PI * 1.02]; // angles (atan2(dz,dx)) of roads leaving town
export function roadDist(x, z) {
  const dx = x - ARENA.cx, dz = z - ARENA.cz;
  const r = Math.hypot(dx, dz);
  let d = Math.abs(r - ARENA.roadR);
  const a = Math.atan2(dz, dx);
  for (const ra of RADIAL_ROADS) {
    if (r < ARENA.roadR - 1) continue;
    let da = Math.abs(a - ra); if (da > Math.PI) da = Math.PI * 2 - da;
    const wig = Math.sin(r * 0.06 + ra * 3) * 2.5;
    d = Math.min(d, Math.abs(Math.sin(da) * r + wig * smooth(40, 70, r)) + (da > Math.PI / 2 ? 999 : 0));
  }
  return d;
}

// ---------- canvas textures ----------
function canvasTex(size, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
function speckle(g, S, n, r0, r1, colFn, R) {
  for (let i = 0; i < n; i++) { g.fillStyle = colFn(R()); const r = r0 + R() * (r1 - r0); g.fillRect(R() * S, R() * S, r, r); }
}
function makeTextures() {
  const R = rng(99);
  const tex = {};
  // terrain detail (near white, multiplied by vertex colour)
  tex.ground = canvasTex(256, (g, S) => {
    g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, S, S);
    const img = g.getImageData(0, 0, S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const n = fbm(x / 18, y / 18, 3) * 0.6 + noise2(x / 3, y / 3) * 0.4;
      const v = 200 + n * 55;
      const i = (y * S + x) * 4; d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // little grass strokes
    for (let i = 0; i < 1400; i++) {
      const x = R() * S, y = R() * S, l = 3 + R() * 6;
      g.strokeStyle = R() < 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(60,60,60,0.25)';
      g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 3, y - l); g.stroke();
    }
  });
  // painted wood siding (light, tinted by vertex colours)
  tex.siding = canvasTex(256, (g, S) => {
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, S, S);
    const rows = 8, h = S / rows;
    for (let r = 0; r < rows; r++) {
      const grd = g.createLinearGradient(0, r * h, 0, r * h + h);
      grd.addColorStop(0, 'rgba(255,255,255,0.55)'); grd.addColorStop(0.75, 'rgba(255,255,255,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.28)');
      g.fillStyle = grd; g.fillRect(0, r * h, S, h);
      g.fillStyle = 'rgba(40,30,20,0.35)'; g.fillRect(0, r * h + h - 3, S, 3);
    }
    speckle(g, S, 900, 1, 2, (v) => `rgba(${v < 0.5 ? '0,0,0' : '255,255,255'},0.08)`, R);
  });
  // roof shingles
  tex.roof = canvasTex(256, (g, S) => {
    g.fillStyle = '#d9d9d9'; g.fillRect(0, 0, S, S);
    const rows = 8, h = S / rows, w = S / 6;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * w / 2;
      for (let c = -1; c < 7; c++) {
        const x = c * w + off, y = r * h;
        const v = 190 + R() * 60;
        const grd = g.createLinearGradient(0, y, 0, y + h);
        grd.addColorStop(0, `rgb(${v * 0.75},${v * 0.75},${v * 0.75})`); grd.addColorStop(1, `rgb(${v},${v},${v})`);
        g.fillStyle = grd;
        g.beginPath(); g.moveTo(x + 2, y); g.lineTo(x + w - 2, y); g.lineTo(x + w - 2, y + h - 8); g.quadraticCurveTo(x + w / 2, y + h + 4, x + 2, y + h - 8); g.closePath(); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, y, 2, h - 6);
      }
    }
  });
  // planks (crates, fences, doors, platforms)
  tex.wood = canvasTex(256, (g, S) => {
    g.fillStyle = '#c99a62'; g.fillRect(0, 0, S, S);
    const n = 4, w = S / n;
    for (let i = 0; i < n; i++) {
      const v = 0.85 + R() * 0.3;
      g.fillStyle = `rgba(${Math.round(200 * v)},${Math.round(150 * v)},${Math.round(95 * v)},1)`; g.fillRect(i * w + 2, 0, w - 4, S);
      for (let k = 0; k < 14; k++) { g.strokeStyle = `rgba(90,55,25,${0.12 + R() * 0.18})`; g.lineWidth = 1 + R() * 2; const x = i * w + 6 + R() * (w - 12); g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 6, S * 0.3, x - 6, S * 0.6, x + 3, S); g.stroke(); }
      g.fillStyle = 'rgba(60,35,15,0.7)'; g.fillRect(i * w, 0, 3, S);
      g.fillStyle = 'rgba(60,35,15,0.8)'; g.beginPath(); g.arc(i * w + w / 2, 18, 3, 0, 7); g.arc(i * w + w / 2, S - 18, 3, 0, 7); g.fill();
    }
  });
  tex.crate = canvasTex(256, (g, S) => {
    g.drawImage(tex.wood.image, 0, 0);
    const b = 30;
    g.fillStyle = '#9b6b3c';
    g.fillRect(0, 0, S, b); g.fillRect(0, S - b, S, b); g.fillRect(0, 0, b, S); g.fillRect(S - b, 0, b, S);
    g.save(); g.translate(S / 2, S / 2); g.rotate(Math.PI / 4); g.fillRect(-S * 0.7, -b / 2, S * 1.4, b); g.restore();
    g.strokeStyle = 'rgba(50,28,10,0.8)'; g.lineWidth = 4; g.strokeRect(2, 2, S - 4, S - 4); g.strokeRect(b, b, S - 2 * b, S - 2 * b);
    g.fillStyle = '#5b5f66'; [[14, 14], [S - 14, 14], [14, S - 14], [S - 14, S - 14]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); });
  });
  tex.stone = canvasTex(256, (g, S) => {
    g.fillStyle = '#6f6a62'; g.fillRect(0, 0, S, S);
    const rows = 4, h = S / rows;
    for (let r = 0; r < rows; r++) {
      let x = (r % 2) * -40;
      while (x < S) {
        const w = 60 + R() * 50, v = 150 + R() * 50;
        g.fillStyle = `rgb(${v},${v * 0.97},${v * 0.92})`;
        const rr = 10;
        g.beginPath(); g.roundRect ? g.roundRect(x + 3, r * h + 3, w - 6, h - 6, rr) : g.rect(x + 3, r * h + 3, w - 6, h - 6); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + 6, r * h + 5, w - 12, 5);
        x += w;
      }
    }
    speckle(g, S, 1500, 1, 3, (v) => `rgba(${v < 0.5 ? '0,0,0' : '255,255,255'},0.12)`, R);
  });
  tex.rock = canvasTex(256, (g, S) => {
    const img = g.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const n = fbm(x / 22, y / 22, 4), m = noise2(x / 4, y / 4);
      const band = 0.5 + 0.5 * Math.sin(y / 9 + n * 6);
      const v = 150 + n * 70 + m * 30 + band * 20;
      const i = (y * S + x) * 4; d[i] = v; d[i + 1] = v * 0.97; d[i + 2] = v * 0.93; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
  tex.bark = canvasTex(128, (g, S) => {
    g.fillStyle = '#b08a68'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(60,35,20,${0.2 + R() * 0.3})`; g.lineWidth = 1 + R() * 3; const x = R() * S; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (R() - 0.5) * 10, S); g.stroke(); }
  });
  tex.awning = canvasTex(128, (g, S) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#e8463c'; g.fillRect(i * S / 8, 0, S / 8, S); }
  });
  // radial blob (shadows, glows)
  tex.blob = canvasTex(128, (g, S) => {
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.45, 'rgba(255,255,255,0.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
  });
  tex.beam = canvasTex(64, (g, S) => {
    const grd = g.createLinearGradient(0, S, 0, 0);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.15, 'rgba(255,255,255,0.7)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
  });
  tex.beam.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// ---------- geometry helpers ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function mat4(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
}
function colorize(geo, color) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
function prep(geo) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
// Box with UVs in metres / texel size, so textures keep their scale on any box.
export function boxGeo(w, h, d, tile = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile);
  }
  return g;
}
// Bucketed static geometry -> one merged mesh per material.
function makeBatcher() {
  const buckets = new Map();
  return {
    add(key, geo, matrix, color = 0xffffff) {
      const g = prep(geo);
      colorize(g, color);
      if (matrix) g.applyMatrix4(matrix);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(g);
    },
    build(materials, parent, opts = {}) {
      const out = [];
      buckets.forEach((list, key) => {
        if (!list.length) return;
        const merged = mergeGeometries(list, false);
        list.forEach((g) => g.dispose());
        merged.computeBoundingSphere();
        const m = new THREE.Mesh(merged, materials[key]);
        m.castShadow = opts.cast !== false; m.receiveShadow = true;
        m.matrixAutoUpdate = false; m.updateMatrix();
        parent.add(m); out.push(m);
      });
      buckets.clear();
      return out;
    },
  };
}
function displace(geo, amp, freq, seed) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const n = fbm(_v.x * freq + seed, _v.z * freq + _v.y * freq * 0.7 - seed, 3) - 0.5;
    _v.multiplyScalar(1 + n * amp);
    p.setXYZ(i, _v.x, _v.y, _v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------- shader snippets ----------
const GLSL_NOISE = `
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1.0,0.0)),f.x), mix(h21(i+vec2(0.0,1.0)),h21(i+vec2(1.0,1.0)),f.x), f.y); }
float fbm5(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
`;

// ---------- world ----------
export function createTpsWorld(ctx, opts = {}) {
  const high = ((ctx.settings && ctx.settings.renderScale) || 0.75) >= 0.9;
  const root = ctx.root;
  const holder = document.createElement('div');
  holder.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:#7fb6ea';
  root.appendChild(holder);

  const renderer = new THREE.WebGLRenderer({ antialias: high, powerPreference: high ? 'high-performance' : 'low-power', alpha: false });
  const scale = (ctx.settings && ctx.settings.renderScale) || 0.75;
  renderer.setPixelRatio(clamp(scale, 0.3, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  if (high) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  holder.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(opts.fov || 55, 16 / 9, 0.1, 1500);
  scene.add(camera);

  const tex = makeTextures();
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };
  Object.values(tex).forEach(keep);

  // ----- palette -----
  const C = (hex) => new THREE.Color(hex);
  const SKY_TOP = C(0x1c6fe0), SKY_HOR = C(0xa9d8ff);
  const SUN_DIR = new THREE.Vector3(0.55, 0.62, 0.56).normalize();
  const fogCol = SKY_HOR.clone().multiplyScalar(0.98);
  scene.fog = new THREE.Fog(fogCol, 90, 520);
  scene.background = fogCol;

  // ----- lights -----
  const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6c8a3c, 1.05);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.1);
  sun.position.copy(SUN_DIR).multiplyScalar(80);
  scene.add(sun); scene.add(sun.target);
  if (high) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 200;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04; sun.shadow.radius = 3;
  }

  // ----- sky dome -----
  const timeU = { value: 0 };
  const skyMat = keep(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: SKY_TOP }, uHor: { value: SKY_HOR }, uSun: { value: SUN_DIR }, uTime: timeU, uClouds: { value: 1 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform vec3 uTop, uHor, uSun; uniform float uTime, uClouds; varying vec3 vDir;
      ${GLSL_NOISE}
      void main(){
        vec3 d = normalize(vDir); float y = d.y;
        vec3 col = mix(uHor, uTop, pow(clamp(y,0.0,1.0), 0.6));
        float sd = max(dot(d, uSun), 0.0);
        col += vec3(1.0,0.85,0.6) * pow(sd, 6.0) * 0.18;
        col += vec3(1.0,0.95,0.8) * smoothstep(0.9993, 0.9997, sd) * 6.0;
        if (y > 0.0 && uClouds > 0.5) {
          vec2 uv = d.xz / (y + 0.18) * 0.9 + vec2(uTime * 0.006, uTime * 0.002);
          float n = fbm5(uv * 1.3);
          float n2 = fbm5(uv * 1.3 - uSun.xz * 0.05);
          float c = smoothstep(0.50, 0.74, n);
          float shade = clamp(0.62 + (n - n2) * 5.0 + (n - 0.5) * 0.9, 0.55, 1.12);
          vec3 cc = mix(vec3(0.62,0.72,0.88), vec3(1.0,0.99,0.97), shade);
          c *= smoothstep(0.0, 0.16, y);
          col = mix(col, cc * 1.18, c * 0.95);
        }
        col = mix(col, uHor, smoothstep(0.06, -0.02, y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const skyGeo = keep(new THREE.SphereGeometry(1200, 32, 16));
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);

  // environment map (soft sky lighting + reflections) from a clouds-free copy of the sky
  try {
    const envScene = new THREE.Scene();
    const envSkyMat = skyMat.clone(); envSkyMat.uniforms.uClouds = { value: 0 };
    envSkyMat.toneMapped = false;
    envScene.add(new THREE.Mesh(skyGeo, envSkyMat));
    const gnd = new THREE.Mesh(new THREE.CircleGeometry(600, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4f7a2c }));
    gnd.position.y = -20; envScene.add(gnd);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(envScene, 0.02, 1, 2000);
    scene.environment = rt.texture;
    scene.environmentIntensity = 0.55;
    keep(rt); pmrem.dispose(); envSkyMat.dispose(); gnd.geometry.dispose(); gnd.material.dispose();
  } catch (e) { /* env map optional */ }

  // ----- materials -----
  const std = (o) => keep(new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0 }, o)));
  const MAT = {
    terrain: std({ vertexColors: true, map: tex.ground, roughness: 0.95 }),
    siding: std({ vertexColors: true, map: tex.siding, roughness: 0.8 }),
    roof: std({ vertexColors: true, map: tex.roof, roughness: 0.75 }),
    wood: std({ vertexColors: true, map: tex.wood, roughness: 0.85 }),
    crate: std({ vertexColors: true, map: tex.crate, roughness: 0.8 }),
    stone: std({ vertexColors: true, map: tex.stone, roughness: 0.9 }),
    paint: std({ vertexColors: true, roughness: 0.55 }),
    glass: std({ vertexColors: true, roughness: 0.08, metalness: 0.2, envMapIntensity: 1.6 }),
    awning: std({ vertexColors: true, map: tex.awning, roughness: 0.7, side: THREE.DoubleSide }),
    rock: std({ vertexColors: true, map: tex.rock, roughness: 0.92, flatShading: true }),
    bark: std({ vertexColors: true, map: tex.bark, roughness: 0.9 }),
  };
  // wind-swaying foliage material
  function windy(m, amp) {
    m.customProgramCacheKey = () => 'windy' + amp;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = timeU;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
        #else
          vec3 ip = vec3(0.0);
        #endif
        float wk = max(0.0, position.y - 1.0);
        transformed.x += sin(uTime * 1.3 + ip.x * 0.3 + ip.z * 0.2) * ${amp} * wk;
        transformed.z += cos(uTime * 1.1 + ip.x * 0.2 - ip.z * 0.3) * ${amp * 0.7} * wk;`);
    };
    return m;
  }
  MAT.leaf = windy(std({ vertexColors: true, roughness: 0.8 }), 0.035);
  MAT.pine = windy(std({ vertexColors: true, roughness: 0.85 }), 0.025);
  MAT.bush = windy(std({ vertexColors: true, roughness: 0.8 }), 0.02);

  // ----- terrain -----
  const TS = 900, TSEG = high ? 220 : 170;
  const terrGeo = keep(new THREE.PlaneGeometry(TS, TS, TSEG, TSEG).rotateX(-Math.PI / 2));
  {
    const p = terrGeo.attributes.position, uv = terrGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      // pack more vertices near the arena: radial warp of the grid
      let x = p.getX(i), z = p.getZ(i);
      const r = Math.hypot(x, z) / (TS / 2);
      const k = r > 0 ? Math.pow(r, 1.55) / r : 1;
      x = x * k + ARENA.cx; z = z * k + ARENA.cz;
      p.setXYZ(i, x, terrainH(x, z) - (Math.hypot(x - ARENA.cx, z - ARENA.cz) < ARENA.flat - 10 ? 0.0 : 0.02), z);
      uv.setXY(i, x / 5, z / 5);
    }
    terrGeo.computeVertexNormals();
    const n = terrGeo.attributes.normal, col = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      groundColor(p.getX(i), p.getZ(i), n.getY(i), p.getY(i), c);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    terrGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    terrGeo.computeBoundingSphere();
  }
  const terrain = new THREE.Mesh(terrGeo, MAT.terrain);
  terrain.receiveShadow = true;
  scene.add(terrain);

  function groundColor(x, z, ny, h, out) {
    const n1 = fbm(x * 0.045, z * 0.045, 3), n2 = noise2(x * 0.3, z * 0.3);
    // lush saturated grass
    let r = lerp(0.36, 0.52, n1) , g = lerp(0.66, 0.78, n1), b = lerp(0.16, 0.2, n1);
    const dry = smooth(0.58, 0.75, fbm(x * 0.02 + 30, z * 0.02, 3));
    r = lerp(r, 0.68, dry * 0.5); g = lerp(g, 0.76, dry * 0.4); b = lerp(b, 0.24, dry * 0.4);
    r *= 0.94 + n2 * 0.1; g *= 0.94 + n2 * 0.1;
    // dirt roads
    const rd = roadDist(x, z);
    const road = 1 - smooth(1.6, 2.9, rd + (n2 - 0.5) * 0.9);
    r = lerp(r, 0.74, road); g = lerp(g, 0.6, road); b = lerp(b, 0.42, road);
    // rocky cliffs
    const rock = smooth(0.8, 0.68, ny);
    const band = 0.92 + 0.12 * Math.sin(h * 1.6 + n1 * 4);
    r = lerp(r, 0.62 * band, rock); g = lerp(g, 0.55 * band, rock); b = lerp(b, 0.46 * band, rock);
    // high peaks lighter/greyer, distant hills a bit cooler
    const peak = smooth(45, 85, h);
    r = lerp(r, 0.72, peak * 0.6); g = lerp(g, 0.74, peak * 0.5); b = lerp(b, 0.7, peak * 0.6);
    out.setRGB(r, g, b, THREE.SRGBColorSpace);
    out.userData = { road, rock };
    return out;
  }
  function grassMask(x, z) {
    const c = new THREE.Color();
    const e = 0.8;
    const h = terrainH(x, z);
    const ny = 1 / Math.sqrt(1 + ((terrainH(x + e, z) - h) / e) ** 2 + ((terrainH(x, z + e) - h) / e) ** 2);
    groundColor(x, z, ny, h, c);
    const { road, rock } = c.userData;
    if (road > 0.3 || rock > 0.4) return [0, c, h];
    const patch = smooth(0.42, 0.62, fbm(x * 0.07 + 3, z * 0.07 - 8, 3));
    return [(0.42 + 0.58 * patch) * (1 - road) * (1 - rock), c, h];
  }

  // ----- colliders + physics API -----
  const colliders = [];
  const footprints = []; // {x0,x1,z0,z1} areas without grass/trees
  const statics = makeBatcher();

  // ----- town -----
  const WALLS = [0xffb3a7, 0x9fd3ff, 0xffe08a, 0xb6efb0, 0xffc98f, 0xd9c2ff, 0xffffff, 0x8fe3d6];
  const ROOFS = [0xd2463a, 0x2f5fa8, 0x8a4b2d, 0x3f8f4f, 0x4a4f63, 0xc0632f];
  function house(cx, cz, rot, w, d, floors, wallC, roofC, opt = {}) {
    // rot: multiple of PI/2; front (door) faces local +z
    const H = floors * 3;
    const M = (x, y, z, ry = 0, rx = 0, rz = 0) => {
      const local = mat4(x, y, z, ry, rx, rz);
      return mat4(cx, 0, cz, rot).multiply(local);
    };
    statics.add('stone', boxGeo(w + 0.5, 0.5, d + 0.5, 1.5), M(0, 0.25, 0), 0xd8d2c8);
    statics.add('siding', boxGeo(w, H, d, 2.2), M(0, 0.5 + H / 2, 0), wallC);
    // corner trims & floor band
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) statics.add('paint', boxGeo(0.28, H, 0.28), M(sx * w / 2, 0.5 + H / 2, sz * d / 2), 0xffffff);
    for (let f = 1; f <= floors; f++) statics.add('paint', boxGeo(w + 0.12, 0.22, d + 0.12), M(0, 0.5 + f * 3 - 0.11, 0), 0xffffff);
    // gable roof
    const rh = Math.min(w, d) * 0.38, ov = 0.5;
    const half = w / 2 + ov, slope = Math.hypot(w / 2, rh), ang = Math.atan2(rh, w / 2);
    const top = 0.5 + H;
    void half;
    for (const s of [-1, 1]) statics.add('roof', boxGeo(slope + ov, 0.22, d + ov * 2, 2), M(s * (w / 4 + ov * 0.5 * Math.cos(ang)) - s * 0.08 * Math.sin(ang), top + rh / 2 - ov * 0.5 * Math.sin(ang) + 0.11 * Math.cos(ang), 0, 0, 0, -s * ang), roofC);
    statics.add('paint', boxGeo(0.3, 0.3, d + ov * 2 + 0.05), M(0, top + rh + 0.05, 0), 0xffffff);
    const tri = new THREE.Shape(); tri.moveTo(-w / 2, 0); tri.lineTo(w / 2, 0); tri.lineTo(0, rh); tri.closePath();
    for (const s of [-1, 1]) {
      const tg = new THREE.ShapeGeometry(tri);
      const uv = tg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.2, uv.getY(i) / 2.2);
      statics.add('siding', tg, M(0, top, s * (d / 2 + 0.01), s > 0 ? 0 : Math.PI), wallC);
    }
    // chimney
    if (opt.chimney !== false) statics.add('stone', boxGeo(0.8, rh + 1.4, 0.8, 1.5), M(-w * 0.25, top + (rh + 1.4) / 2, -d * 0.2), 0xc9b8a6);
    // door + frame + step
    statics.add('wood', boxGeo(1.2, 2.2, 0.12, 1.2), M(0, 0.5 + 1.1, d / 2 + 0.04), 0x8a4f2a);
    statics.add('paint', boxGeo(1.55, 0.2, 0.2), M(0, 0.5 + 2.3, d / 2 + 0.06), 0xffffff);
    for (const s of [-1, 1]) statics.add('paint', boxGeo(0.18, 2.3, 0.2), M(s * 0.7, 0.5 + 1.15, d / 2 + 0.06), 0xffffff);
    statics.add('stone', boxGeo(1.8, 0.25, 0.8, 1.5), M(0, 0.12, d / 2 + 0.6), 0xd8d2c8);
    // windows: front, back and sides
    const win = (x, y, z, ry) => {
      statics.add('glass', boxGeo(1.0, 1.1, 0.1), M(x, y, z, ry), 0x2a4d7a);
      const fr = [[0, 0.6, 1.25, 0.14], [0, -0.6, 1.3, 0.2], [-0.56, 0, 0.14, 1.25], [0.56, 0, 0.14, 1.25], [0, 0, 1.0, 0.07], [0, 0, 0.07, 1.1]];
      for (const [fx, fy, fw, fh] of fr) {
        const local = new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeTranslation(fx, fy, 0.08));
        statics.add('paint', boxGeo(fw, fh, 0.1), M(x, y, z).multiply(local), 0xffffff);
      }
      // shutters
      for (const s of [-1, 1]) {
        const local = new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeTranslation(s * 0.85, 0, 0.06));
        statics.add('paint', boxGeo(0.4, 1.2, 0.06), M(x, y, z).multiply(local), roofC);
      }
    };
    for (let f = 0; f < floors; f++) {
      const y = 0.5 + f * 3 + 1.6;
      for (const sx of (f === 0 ? [-1, 1] : [-1, 0, 1])) win(sx * w * 0.32, y, d / 2 + 0.02, 0);
      win(0, y, -d / 2 - 0.02, Math.PI);
      win(w / 2 + 0.02, y, 0, Math.PI / 2); win(-w / 2 - 0.02, y, 0, -Math.PI / 2);
    }
    if (opt.awning) {
      const g = new THREE.PlaneGeometry(w * 0.9, 1.6, 1, 1);
      statics.add('awning', g, M(0, 0.5 + 3.1, d / 2 + 0.7, 0, -1.0), 0xffffff);
    }
    if (opt.tomato) tomato(M(0, top + rh + 1.4, 0));
    // collider (axis aligned: rot is a multiple of 90deg)
    const sw = Math.abs(Math.sin(rot)) > 0.5;
    const hw = (sw ? d : w) / 2 + 0.25, hd = (sw ? w : d) / 2 + 0.25;
    colliders.push({ minX: cx - hw, maxX: cx + hw, minY: 0, maxY: top + rh, minZ: cz - hd, maxZ: cz + hd, kind: 'house', color: roofC });
    footprints.push({ x0: cx - hw - 0.8, x1: cx + hw + 0.8, z0: cz - hd - 0.8, z1: cz + hd + 0.8 });
  }
  // the town's landmark: a giant smiling tomato on the pizza place
  function tomato(M) {
    const g = new THREE.SphereGeometry(1.7, 28, 18);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const a = Math.atan2(_v.z, _v.x); _v.x *= 1 + 0.06 * Math.cos(a * 6); _v.z *= 1 + 0.06 * Math.cos(a * 6); _v.y *= 0.85; p.setXYZ(i, _v.x, _v.y, _v.z); }
    g.computeVertexNormals();
    statics.add('paint', g, M, 0xe8331f);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      statics.add('paint', new THREE.ConeGeometry(0.3, 1.2, 5).rotateZ(Math.PI / 2), M.clone().multiply(mat4(Math.cos(a) * 0.55, 1.42, Math.sin(a) * 0.55, -a, 0, -0.35)), 0x3d9a2e);
    }
    statics.add('paint', new THREE.CylinderGeometry(0.1, 0.14, 0.6, 6), M.clone().multiply(mat4(0, 1.6, 0)), 0x2f7a22);
    // face (front +z)
    for (const s of [-1, 1]) statics.add('paint', new THREE.SphereGeometry(0.2, 10, 8), M.clone().multiply(mat4(s * 0.55, 0.35, 1.5, 0, 0, 0, 1, 1.4, 0.6)), 0x1b1b1b);
    statics.add('paint', new THREE.TorusGeometry(0.5, 0.08, 6, 16, Math.PI), M.clone().multiply(mat4(0, -0.1, 1.48, 0, 0, Math.PI)), 0x1b1b1b);
  }
  function fence(x0, z0, x1, z1, color = 0xffffff) {
    const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0);
    const n = Math.max(2, Math.round(len / 0.45));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = lerp(x0, x1, t), z = lerp(z0, z1, t);
      statics.add('paint', boxGeo(0.14, 1.0, 0.07), mat4(x, 0.5, z, ry), color);
      statics.add('paint', new THREE.ConeGeometry(0.1, 0.16, 4).rotateY(Math.PI / 4), mat4(x, 1.08, z, ry, 0, 0, 1, 1, 0.5), color);
    }
    for (const y of [0.35, 0.8]) statics.add('paint', boxGeo(len, 0.1, 0.05), mat4((x0 + x1) / 2, y, (z0 + z1) / 2, ry), color);
    const pad2 = 0.12;
    colliders.push({ minX: Math.min(x0, x1) - pad2, maxX: Math.max(x0, x1) + pad2, minY: 0, maxY: 1.1, minZ: Math.min(z0, z1) - pad2, maxZ: Math.max(z0, z1) + pad2, kind: 'fence' });
  }
  function crate(x, z, s = 1, ry = 0, y = 0, solid = true) {
    statics.add('crate', boxGeo(s, s, s, s), mat4(x, y + s / 2, z, ry), 0xffffff);
    if (solid) colliders.push({ minX: x - s * 0.6, maxX: x + s * 0.6, minY: y, maxY: y + s, minZ: z - s * 0.6, maxZ: z + s * 0.6, kind: 'crate' });
  }
  function barrel(x, z, color = 0x3d7fd1) {
    statics.add('paint', new THREE.CylinderGeometry(0.45, 0.45, 1.2, 14), mat4(x, 0.6, z), color);
    for (const y of [0.2, 1.0]) statics.add('paint', new THREE.TorusGeometry(0.46, 0.04, 4, 16).rotateX(Math.PI / 2), mat4(x, y, z), 0x555a60);
    colliders.push({ minX: x - 0.5, maxX: x + 0.5, minY: 0, maxY: 1.2, minZ: z - 0.5, maxZ: z + 0.5, kind: 'crate' });
  }
  function lamp(x, z) {
    statics.add('paint', new THREE.CylinderGeometry(0.08, 0.12, 4.2, 8), mat4(x, 2.1, z), 0x2f3440);
    statics.add('paint', new THREE.CylinderGeometry(0.35, 0.2, 0.35, 8), mat4(x, 4.25, z), 0x2f3440);
    statics.add('glass', new THREE.SphereGeometry(0.22, 10, 8), mat4(x, 4.0, z), 0xfff2b0);
  }
  function waterTower(x, z) {
    const y0 = terrainH(x, z);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) statics.add('paint', new THREE.CylinderGeometry(0.18, 0.25, 9, 6), mat4(x + a * 1.6, y0 + 4.5, z + b * 1.6, 0, b * 0.06, -a * 0.06), 0x8a5b3b);
    statics.add('wood', new THREE.CylinderGeometry(2.6, 2.6, 3.6, 20, 1), mat4(x, y0 + 10.6, z), 0xffffff);
    statics.add('roof', new THREE.ConeGeometry(3.0, 1.6, 20), mat4(x, y0 + 13.2, z), 0xd2463a);
  }

  // place houses on a ring around the arena, doors facing the ring road
  const R0 = rng(7);
  const houseSlots = [];
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2 + 0.11;
    const nearRoad = RADIAL_ROADS.some((ra) => { let d = Math.abs(a - ra); if (d > Math.PI) d = Math.PI * 2 - d; return d < 0.32; });
    if (nearRoad) continue;
    houseSlots.push(a);
  }
  houseSlots.forEach((a, i) => {
    const r = 43.5 + R0() * 2;
    const x = ARENA.cx + Math.cos(a) * r, z = ARENA.cz + Math.sin(a) * r;
    // face the centre, snapped to 90 degrees
    const face = Math.atan2(ARENA.cx - x, ARENA.cz - z);
    const rot = Math.round(face / (Math.PI / 2)) * (Math.PI / 2);
    const big = i % 3 === 0;
    const pizza = i === 1;
    house(x, z, rot, pizza ? 9 : big ? 7.5 : 6.2, big || pizza ? 6.5 : 5.6, big ? 2 : 1, pizza ? 0xffe7c2 : WALLS[i % WALLS.length], pizza ? 0x2f5fa8 : ROOFS[i % ROOFS.length], { awning: pizza || i % 4 === 2, tomato: pizza });
    // yard props
    const fx = Math.sin(rot), fz = Math.cos(rot), sx = Math.cos(rot), sz = -Math.sin(rot);
    const at = (u, v) => [x + fx * v + sx * u, z + fz * v + sz * u];
    if (i % 2 === 0) { const [ax, az] = at(-4.6, 2.5), [bx, bz] = at(-4.6, -3); fence(ax, az, bx, bz); }
    if (i % 3 === 1) { const [cx2, cz2] = at(4.3, 3.2); crate(cx2, cz2, 1.1, R0()); crate(cx2 + 0.2, cz2 + 0.1, 0.8, R0(), 1.1, false); }
    if (i % 3 === 2) { const [bx, bz] = at(4.1, 3.4); barrel(bx, bz, [0x3d7fd1, 0xd2463a, 0x3f9a4f][i % 3]); }
    const [lx, lz] = at(2.6, 5.2); lamp(lx, lz);
  });
  waterTower(ARENA.cx + 18, ARENA.cz - 78);
  // a few crate stacks near the road
  crate(ARENA.cx + 30, ARENA.cz + 14, 1.2, 0.3); crate(ARENA.cx + 31.3, ARENA.cz + 14.4, 1.0, 0.9);
  crate(ARENA.cx - 29, ARENA.cz - 20, 1.2, 0.5);

  statics.build(MAT, scene);

  // ----- height/mask textures for grass -----
  const HM_N = 256, HM_SIZE = 140;
  const hmOrigin = new THREE.Vector2(ARENA.cx - HM_SIZE / 2, ARENA.cz - HM_SIZE / 2);
  const hData = new Uint8Array(HM_N * HM_N * 4), cData = new Uint8Array(HM_N * HM_N * 4);
  const inFoot = (x, z) => footprints.some((f) => x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1);
  for (let j = 0; j < HM_N; j++) for (let i = 0; i < HM_N; i++) {
    const x = hmOrigin.x + (i + 0.5) / HM_N * HM_SIZE, z = hmOrigin.y + (j + 0.5) / HM_N * HM_SIZE;
    const [m, c, h] = grassMask(x, z);
    const k = (j * HM_N + i) * 4;
    // 8-bit packing (no float textures: works on every WebGL incl. iPad Safari); height 0..40 m
    hData[k] = Math.round(clamp(h / 40, 0, 1) * 255);
    hData[k + 1] = Math.round(clamp(inFoot(x, z) ? 0 : m, 0, 1) * 255);
    hData[k + 2] = 0; hData[k + 3] = 255;
    cData[k] = Math.round(clamp(c.r, 0, 1) * 255); cData[k + 1] = Math.round(clamp(c.g, 0, 1) * 255); cData[k + 2] = Math.round(clamp(c.b, 0, 1) * 255); cData[k + 3] = 255;
  }
  const hTex = keep(new THREE.DataTexture(hData, HM_N, HM_N, THREE.RGBAFormat));
  hTex.minFilter = hTex.magFilter = THREE.LinearFilter; hTex.needsUpdate = true;
  const cTex = keep(new THREE.DataTexture(cData, HM_N, HM_N, THREE.RGBAFormat)); // linear colour values
  cTex.minFilter = cTex.magFilter = THREE.LinearFilter; cTex.needsUpdate = true;

  // ----- grass (instanced blades that follow the player, wind + player push) -----
  const GRASS_N = high ? 46000 : 20000, GRASS_S = high ? 60 : 46;
  const grassU = {
    uCenter: { value: new THREE.Vector2() }, uPlayer: { value: new THREE.Vector3(0, -99, 0) }, uSize: { value: GRASS_S },
    uTime: timeU, uH: { value: hTex }, uC: { value: cTex }, uHM: { value: new THREE.Vector3(hmOrigin.x, hmOrigin.y, HM_SIZE) },
    uSun: { value: SUN_DIR },
  };
  {
    const bg = new THREE.InstancedBufferGeometry();
    // blade: 4 segments, tapered
    const ys = [0, 0.3, 0.58, 0.82, 1.0], pos = [], idx = [];
    ys.forEach((y, i) => { const w = (1 - Math.pow(y, 1.4)) * 0.5; if (i < ys.length - 1) { pos.push(-w, y, 0, w, y, 0); } else pos.push(0, y, 0); });
    for (let i = 0; i < ys.length - 2; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const last = (ys.length - 2) * 2; idx.push(last, last + 1, last + 2);
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bg.setIndex(idx);
    const off = new Float32Array(GRASS_N * 2), par = new Float32Array(GRASS_N * 4);
    const R = rng(1234);
    for (let i = 0; i < GRASS_N; i++) {
      // clumpy distribution
      let x = R() * GRASS_S, z = R() * GRASS_S;
      if (R() < 0.5) { const cx = Math.floor(x / 2.2) * 2.2 + 1.1, cz = Math.floor(z / 2.2) * 2.2 + 1.1; x = lerp(x, cx, 0.5); z = lerp(z, cz, 0.5); }
      off[i * 2] = x; off[i * 2 + 1] = z;
      par[i * 4] = 0.35 + R() * 0.55; // height
      par[i * 4 + 1] = 0.09 + R() * 0.08; // width
      par[i * 4 + 2] = R() * Math.PI * 2; // angle
      par[i * 4 + 3] = R(); // variation
    }
    bg.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 2));
    bg.setAttribute('aPar', new THREE.InstancedBufferAttribute(par, 4));
    bg.instanceCount = GRASS_N;
    keep(bg);
    const gm = keep(new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), fog: true, side: THREE.DoubleSide,
      vertexShader: `
        uniform vec2 uCenter; uniform vec3 uPlayer; uniform float uSize, uTime; uniform sampler2D uH, uC; uniform vec3 uHM;
        attribute vec2 aOff; attribute vec4 aPar;
        varying float vY; varying vec3 vCol; varying float vVar; varying vec3 vN;
        #include <fog_pars_vertex>
        void main(){
          vec2 p = aOff - uSize * floor((aOff - uCenter) / uSize + 0.5);
          float d = length(p - uCenter);
          float fade = 1.0 - smoothstep(uSize * 0.30, uSize * 0.48, d);
          vec2 huv = (p - uHM.xy) / uHM.z;
          vec4 hm = texture2D(uH, huv); hm.r *= 40.0;
          float inside = step(0.0, huv.x) * step(huv.x, 1.0) * step(0.0, huv.y) * step(huv.y, 1.0);
          float h = aPar.x * hm.g * fade * inside;
          float y = position.y;
          float ca = cos(aPar.z), sa = sin(aPar.z);
          vec3 lp = vec3(position.x * aPar.y, y * h, 0.0);
          lp.z += y * y * h * 0.35 * (aPar.w - 0.3);
          vec3 r = vec3(lp.x * ca - lp.z * sa, lp.y, lp.x * sa + lp.z * ca);
          float w = sin(uTime * 1.9 + p.x * 0.23 + p.y * 0.17) * 0.6 + sin(uTime * 3.3 + p.x * 0.9 - p.y * 0.6) * 0.25 + 0.35;
          vec2 bend = vec2(w * 0.5, w * 0.22) * y * y * h;
          vec2 aw = p - uPlayer.xz; float pd = length(aw);
          float push = (1.0 - smoothstep(0.2, 1.3, pd)) * step(abs(uPlayer.y - hm.r), 1.2);
          bend += aw / max(pd, 0.001) * push * 0.75 * y * h;
          vec3 wp = vec3(p.x + r.x + bend.x, hm.r + r.y - length(bend) * 0.35 * y, p.y + r.z + bend.y);
          vY = y; vVar = aPar.w;
          vCol = texture2D(uC, huv).rgb;
          vN = normalize(vec3(-sa, 0.9, ca) + vec3(bend.x, 0.0, bend.y));
          vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform vec3 uSun;
        varying float vY; varying vec3 vCol; varying float vVar; varying vec3 vN;
        #include <common>
        #include <fog_pars_fragment>
        void main(){
          vec3 base = vCol;
          vec3 tip = base * vec3(1.22, 1.28, 0.8) + vec3(0.03, 0.06, 0.0);
          vec3 col = mix(base * 0.42, tip, smoothstep(0.0, 1.0, vY));
          col *= 0.85 + vVar * 0.3;
          float sunL = 0.65 + 0.45 * max(dot(normalize(vN), uSun), 0.0);
          col *= sunL * 2.2;
          col += vec3(0.08, 0.09, 0.02) * vY * vY;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    Object.assign(gm.uniforms, grassU);
    const grass = new THREE.Mesh(bg, gm);
    grass.frustumCulled = false;
    scene.add(grass);
  }

  // ----- foliage: fluffy trees, pines, bushes, rocks, flowers -----
  function fluffyCanopy(seed) {
    const R = rng(seed);
    const parts = [];
    const blobs = [[0, 0, 0, 1.6], [1.1, -0.3, 0.3, 1.15], [-1.0, -0.2, -0.4, 1.2], [0.2, 0.6, -0.9, 1.1], [-0.3, 0.8, 0.8, 1.05], [0.5, -0.5, -1.1, 0.95], [-0.6, -0.6, 1.0, 0.9], [0, 1.25, 0, 0.95]];
    for (const [x, y, z, r] of blobs) {
      const g = new THREE.IcosahedronGeometry(r * (0.9 + R() * 0.2), 2);
      displace(g, 0.18, 1.4, R() * 50);
      g.translate(x, y, z);
      parts.push(prep(g));
    }
    const geo = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    // spherical normals for soft "fluffy" shading + vertex colour gradient
    const p = geo.attributes.position, n = geo.attributes.normal, col = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i);
      const sn = _v.clone().sub(new THREE.Vector3(0, -0.2, 0)).normalize();
      const on = new THREE.Vector3().fromBufferAttribute(n, i);
      on.lerp(sn, 0.75).normalize();
      n.setXYZ(i, on.x, on.y, on.z);
      const t = clamp((_v.y + 1.6) / 3.4, 0, 1);
      c.setRGB(lerp(0.12, 0.42, t), lerp(0.36, 0.72, t), lerp(0.08, 0.14, t), THREE.SRGBColorSpace);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.translate(0, 4.6, 0);
    return geo;
  }
  function trunkGeo() {
    const g = new THREE.CylinderGeometry(0.18, 0.32, 4.6, 9, 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 0.8) * 0.12); }
    g.translate(0, 2.3, 0);
    // a couple of branches
    const b1 = new THREE.CylinderGeometry(0.06, 0.11, 1.6, 6).rotateZ(0.9).translate(0.55, 3.4, 0);
    const b2 = new THREE.CylinderGeometry(0.06, 0.1, 1.4, 6).rotateZ(-0.8).rotateY(1.2).translate(-0.3, 3.7, 0.35);
    const geo = mergeGeometries([prep(g), prep(b1), prep(b2)], false);
    colorize(geo, 0xffffff);
    geo.computeVertexNormals();
    return geo;
  }
  function pineGeo() {
    const parts = [];
    const layers = [[2.3, 2.6, 2.2], [1.85, 2.4, 3.7], [1.35, 2.2, 5.1], [0.85, 1.9, 6.4]];
    for (const [r, h, y] of layers) {
      const g = new THREE.ConeGeometry(r, h, 11, 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { if (p.getY(i) < -h / 2 + 0.01) { const a = Math.atan2(p.getZ(i), p.getX(i)); const k = 1 + 0.12 * Math.sin(a * 7); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); p.setY(i, p.getY(i) - 0.25); } }
      g.translate(0, y, 0);
      parts.push(prep(g));
    }
    const geo = mergeGeometries(parts, false);
    geo.computeVertexNormals();
    const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const t = clamp(p.getY(i) / 7.5, 0, 1), ring = Math.hypot(p.getX(i), p.getZ(i));
      const edge = clamp(ring / 2.3, 0, 1);
      c.setRGB(lerp(0.1, 0.24, t) + edge * 0.05, lerp(0.32, 0.55, t) + edge * 0.06, lerp(0.16, 0.2, t), THREE.SRGBColorSpace);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const trunk = prep(new THREE.CylinderGeometry(0.15, 0.25, 1.6, 7).translate(0, 0.8, 0));
    colorize(trunk, 0x6b4630);
    const out = mergeGeometries([geo, trunk], false);
    return out;
  }
  function bushGeo() {
    const parts = [];
    [[0, 0.45, 0, 0.75], [0.6, 0.35, 0.2, 0.55], [-0.55, 0.35, -0.1, 0.6], [0.1, 0.4, 0.55, 0.5]].forEach(([x, y, z, r], i) => {
      const g = new THREE.IcosahedronGeometry(r, 1); displace(g, 0.12, 2, i * 7); g.translate(x, y, z); parts.push(prep(g));
    });
    const geo = mergeGeometries(parts, false);
    const p = geo.attributes.position, n = geo.attributes.normal, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i);
      const sn = _v.clone().sub(new THREE.Vector3(0, 0.1, 0)).normalize(), on = new THREE.Vector3().fromBufferAttribute(n, i).lerp(sn, 0.7).normalize();
      n.setXYZ(i, on.x, on.y, on.z);
      const t = clamp(_v.y / 1.1, 0, 1);
      c.setRGB(lerp(0.14, 0.42, t), lerp(0.4, 0.74, t), lerp(0.08, 0.16, t), THREE.SRGBColorSpace);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  }
  function rockGeo(seed, flatten = 0.7) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    displace(g, 0.55, 0.9, seed);
    g.scale(1, flatten, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.2) p.setY(i, -0.2 - (p.getY(i) + 0.2) * 0.2);
    const ng = prep(g); ng.computeVertexNormals();
    const n = ng.attributes.normal, pp = ng.attributes.position, col = new Float32Array(pp.count * 3), c = new THREE.Color();
    const uv = ng.attributes.uv;
    for (let i = 0; i < pp.count; i++) {
      const up = n.getY(i);
      const moss = smooth(0.55, 0.8, up);
      c.setRGB(lerp(0.66, 0.42, moss), lerp(0.62, 0.66, moss), lerp(0.56, 0.22, moss), THREE.SRGBColorSpace);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      uv.setXY(i, pp.getX(i) * 0.5 + pp.getZ(i) * 0.3, pp.getY(i) * 0.5);
    }
    ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return ng;
  }
  function flowerGeo() {
    const parts = [];
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; parts.push(prep(new THREE.SphereGeometry(0.07, 6, 4).scale(1, 0.4, 1).translate(Math.cos(a) * 0.07, 0.45, Math.sin(a) * 0.07))); }
    const c = prep(new THREE.SphereGeometry(0.05, 6, 4).translate(0, 0.47, 0));
    const stem = prep(new THREE.CylinderGeometry(0.012, 0.012, 0.45, 4).translate(0, 0.225, 0));
    parts.forEach((g) => colorize(g, 0xffffff)); colorize(c, 0xffd23a); colorize(stem, 0x3f8f2f);
    return mergeGeometries([...parts, c, stem], false);
  }

  const R = rng(4242);
  function blocked(x, z, rad) {
    if (inFoot(x, z)) return true;
    if (roadDist(x, z) < 2.8 + rad * 0.5) return true;
    for (const c of colliders) if (x > c.minX - rad && x < c.maxX + rad && z > c.minZ - rad && z < c.maxZ + rad) return true;
    return false;
  }
  const trees = [], pines = [], bushes = [], rocks = [], cliffs = [], flowers = [];
  // inside the arena: a few trees + bushes around the edges (kept away from gameplay content via world.decorate)
  for (let i = 0; i < 520; i++) {
    const a = R() * Math.PI * 2, r = 56 + Math.pow(R(), 0.8) * 160;
    const x = ARENA.cx + Math.cos(a) * r, z = ARENA.cz + Math.sin(a) * r;
    const h = terrainH(x, z);
    const e = 1.5, slope = Math.hypot(terrainH(x + e, z) - h, terrainH(x, z + e) - h) / e;
    if (blocked(x, z, 2)) continue;
    if (slope > 0.9) { if (R() < 0.5) cliffs.push([x, h - 1, z, 3 + R() * 4]); continue; }
    if (R() < 0.45 || r > 120) pines.push([x, h, z, 0.9 + R() * 0.8]); else trees.push([x, h, z, 0.85 + R() * 0.5]);
  }
  for (let i = 0; i < 160; i++) {
    const a = R() * Math.PI * 2, r = 50 + R() * 50;
    const x = ARENA.cx + Math.cos(a) * r, z = ARENA.cz + Math.sin(a) * r;
    if (blocked(x, z, 1)) continue;
    const h = terrainH(x, z);
    (R() < 0.6 ? bushes : rocks).push([x, h, z, 0.7 + R() * 0.8]);
  }
  // cliff boulders on steep hillside
  for (let i = 0; i < 1400 && cliffs.length < 70; i++) {
    const a = R() * Math.PI * 2, r = 60 + R() * 110;
    const x = ARENA.cx + Math.cos(a) * r, z = ARENA.cz + Math.sin(a) * r;
    const h = terrainH(x, z), e = 1.5, slope = Math.hypot(terrainH(x + e, z) - h, terrainH(x, z + e) - h) / e;
    if (slope > 0.75) cliffs.push([x, h - 1.5, z, 3 + R() * 5]);
  }

  const dummy = new THREE.Object3D();
  const insts = [];
  function instanced(geo, mat, list, fn, cast = true) {
    if (!list.length) { geo.dispose(); return null; }
    const im = new THREE.InstancedMesh(keep(geo), mat, list.length);
    list.forEach((it, i) => { fn(dummy, it, i); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = cast; im.receiveShadow = true;
    im.computeBoundingSphere();
    scene.add(im); insts.push(im);
    return im;
  }
  function placeDecor(extra) {
    // arena trees/bushes/flowers: called once gameplay content is known (keeps paths clear)
    const R2 = rng(99);
    const near = (x, z, d) => extra.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < d * d);
    for (let i = 0; i < 260; i++) {
      const a = R2() * Math.PI * 2, r = 22 + R2() * 28;
      const x = ARENA.cx + Math.cos(a) * r, z = ARENA.cz + Math.sin(a) * r;
      if (blocked(x, z, 2.2) || near(x, z, 7)) continue;
      if (Math.hypot(x, z) < 12) continue; // spawn
      const k = R2();
      if (k < 0.32 && trees.length < 90) { trees.push([x, 0, z, 0.8 + R2() * 0.45]); colliders.push({ minX: x - 0.4, maxX: x + 0.4, minY: 0, maxY: 6, minZ: z - 0.4, maxZ: z + 0.4, kind: 'tree' }); }
      else if (k < 0.62) bushes.push([x, 0, z, 0.6 + R2() * 0.6]);
      else if (k < 0.7) { rocks.push([x, 0, z, 0.5 + R2() * 0.7]); }
    }
    const fcols = [0xffffff, 0xffe14d, 0xff7aa8, 0x9fc4ff, 0xff9a3c];
    for (let i = 0; i < 900; i++) {
      const a = R2() * Math.PI * 2, r = Math.sqrt(R2()) * 50;
      const x = ARENA.cx + Math.cos(a) * r, z = ARENA.cz + Math.sin(a) * r;
      if (inFoot(x, z) || roadDist(x, z) < 2.5) continue;
      if (fbm(x * 0.08 + 9, z * 0.08, 2) < 0.5) continue;
      flowers.push([x, 0, z, 0.8 + R2() * 0.6, fcols[i % fcols.length]]);
    }
    const tc = new THREE.Color();
    const tr = instanced(trunkGeo(), MAT.bark, trees, (d, [x, y, z, s], i) => { d.position.set(x, y - 0.1, z); d.rotation.set(0, i * 2.3, 0); d.scale.setScalar(s); });
    void tr;
    const can = instanced(fluffyCanopy(5), MAT.leaf, trees, (d, [x, y, z, s], i) => { d.position.set(x, y, z); d.rotation.set(0, i * 1.7, 0); d.scale.set(s, s * (0.95 + (i % 3) * 0.06), s); });
    if (can) { trees.forEach((t, i) => { const v = (i * 0.618) % 1; can.setColorAt(i, tc.setRGB(0.85 + v * 0.3, 0.92 + v * 0.15, 0.75 + v * 0.3)); }); can.instanceColor.needsUpdate = true; }
    instanced(pineGeo(), MAT.pine, pines, (d, [x, y, z, s], i) => { d.position.set(x, y - 0.2, z); d.rotation.set(0, i, 0); d.scale.set(s, s * 1.15, s); });
    instanced(bushGeo(), MAT.bush, bushes, (d, [x, y, z, s], i) => { d.position.set(x, y, z); d.rotation.set(0, i * 1.3, 0); d.scale.setScalar(s); });
    instanced(rockGeo(3), MAT.rock, rocks, (d, [x, y, z, s], i) => { d.position.set(x, y, z); d.rotation.set(0, i * 0.9, 0); d.scale.setScalar(s); });
    instanced(rockGeo(11, 1.3), MAT.rock, cliffs, (d, [x, y, z, s], i) => { d.position.set(x, y, z); d.rotation.set(0, i * 1.1, 0); d.scale.set(s * 1.4, s * 1.2, s); });
    const fl = instanced(flowerGeo(), std({ vertexColors: true, roughness: 0.6 }), flowers, (d, [x, y, z, s], i) => { d.position.set(x, y, z); d.rotation.set(0, i, 0); d.scale.setScalar(s); }, false);
    if (fl) { flowers.forEach((f, i) => fl.setColorAt(i, tc.set(f[4]))); fl.instanceColor.needsUpdate = true; }
  }

  // ----- gameplay blocks (stairs, pillars, walls) -----
  const boxMeshes = [];
  function box(x, y, z, w, h, d, style = 'crate', solid = true) {
    const key = style === 'stone' ? 'stone' : 'crate';
    const tile = style === 'stone' ? 2 : Math.min(w, h, d) > 0 ? Math.min(w, d, Math.max(h, 1)) : 1;
    const g = keep(boxGeo(w, h, d, tile));
    colorize(g, style === 'stone' ? 0xf0ece4 : style === 'plank' ? 0xffe0c0 : 0xffffff);
    const m = new THREE.Mesh(g, MAT[key]);
    m.position.set(x, y + h / 2, z);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m); boxMeshes.push(m);
    if (style === 'stone' && h > 1.5) {
      // cap stones on top of walls/pillars
      const cg = keep(boxGeo(w + 0.25, 0.3, d + 0.25, 2)); colorize(cg, 0xffffff);
      const cm = new THREE.Mesh(cg, MAT.stone); cm.position.set(x, y + h + 0.15, z); cm.castShadow = true; scene.add(cm);
    }
    if (solid) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minY: y, maxY: y + h, minZ: z - d / 2, maxZ: z + d / 2, mesh: m, kind: 'block' });
    return m;
  }

  // ----- blob shadows -----
  const blobMat = keep(new THREE.MeshBasicMaterial({ map: tex.blob, color: 0x000000, transparent: true, opacity: high ? 0.32 : 0.5, depthWrite: false }));
  const blobGeo = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  function blob(size = 1) {
    const m = new THREE.Mesh(blobGeo, blobMat);
    m.scale.set(size, 1, size); m.renderOrder = 1;
    scene.add(m);
    return m;
  }

  // ----- resize -----
  function resize() {
    const w = holder.clientWidth || window.innerWidth, h = holder.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  resize();
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(holder); }
  window.addEventListener('resize', resize);

  const world = {
    THREE, renderer, scene, camera, holder, colliders, tex, MAT, high, keep, timeU, sunDir: SUN_DIR,
    floorY: 0,
    box, blob, placeDecor, groundColor,
    std,
    raycast(origin, dir, maxDist = 200) { return raycastBoxes(colliders, origin, dir, maxDist); },
    groundAt(x, z, r, fromY) { return groundAt(world, x, z, r, fromY); },
    update(dt, player) {
      timeU.value += dt;
      grassU.uCenter.value.set(camera.position.x * 0.4 + player.x * 0.6, camera.position.z * 0.4 + player.z * 0.6);
      grassU.uPlayer.value.copy(player);
      if (high) {
        sun.target.position.set(player.x, player.y, player.z);
        sun.position.copy(player).addScaledVector(SUN_DIR, 80);
      }
    },
    render() { renderer.render(scene, camera); },
    dispose() {
      window.removeEventListener('resize', resize);
      if (ro) ro.disconnect();
      scene.traverse((o) => { if (o.geometry) { try { o.geometry.dispose(); } catch (e) { /* ignore */ } } });
      disposables.forEach((d) => { try { d.dispose(); } catch (e) { /* ignore */ } });
      scene.clear();
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch (e) { /* ignore */ }
      holder.remove();
    },
  };
  return world;
}

// ---------- collision (copied from world3d.js so the shared file stays untouched) ----------
export function rayBox(o, d, b) {
  let tmin = 0, tmax = Infinity;
  const axes = [['x', 'minX', 'maxX'], ['y', 'minY', 'maxY'], ['z', 'minZ', 'maxZ']];
  for (let i = 0; i < 3; i++) {
    const [a, lo, hi] = axes[i];
    if (Math.abs(d[a]) < 1e-8) { if (o[a] < b[lo] || o[a] > b[hi]) return Infinity; } else {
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
  for (let i = 0; i < boxes.length; i++) { const t = rayBox(o, d, boxes[i]); if (t < best) best = t; }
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
  for (let i = 0; i < cs.length; i++) { const b = cs[i]; if (b.maxY <= fromY + 0.45 && b.maxY > g && circleOverlapsBoxXZ(x, z, r, b)) g = b.maxY; }
  return g;
}
export function createBody(x, y, z, opts = {}) {
  return { pos: new THREE.Vector3(x, y, z), vy: 0, onGround: true, radius: opts.radius || 0.4, height: opts.height || 1.7, standHeight: opts.height || 1.7, gravity: opts.gravity || 24, step: 0.45 };
}
function pushOut(body, cs) {
  const p = body.pos;
  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < cs.length; i++) {
      const b = cs[i];
      if (b.maxY <= p.y + body.step || b.minY >= p.y + body.height) continue;
      const cx = clamp(p.x, b.minX, b.maxX), cz = clamp(p.z, b.minZ, b.maxZ);
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= body.radius * body.radius) continue;
      if (d2 < 1e-9) {
        const ox1 = p.x - b.minX, ox2 = b.maxX - p.x, oz1 = p.z - b.minZ, oz2 = b.maxZ - p.z;
        const m = Math.min(ox1, ox2, oz1, oz2);
        if (m === ox1) p.x = b.minX - body.radius; else if (m === ox2) p.x = b.maxX + body.radius; else if (m === oz1) p.z = b.minZ - body.radius; else p.z = b.maxZ + body.radius;
      } else { const d = Math.sqrt(d2), push = body.radius - d; p.x += (dx / d) * push; p.z += (dz / d) * push; }
    }
  }
}
export function stepBody(world, body, dx, dz, dt) {
  const cs = world.colliders, p = body.pos;
  p.x += dx; p.z += dz;
  pushOut(body, cs);
  body.vy -= body.gravity * dt;
  if (body.vy < -30) body.vy = -30;
  const prevY = p.y;
  p.y += body.vy * dt;
  if (body.vy > 0) {
    for (let i = 0; i < cs.length; i++) {
      const b = cs[i];
      if (b.minY >= prevY + body.height - 0.01 && b.minY < p.y + body.height && circleOverlapsBoxXZ(p.x, p.z, body.radius * 0.8, b)) { p.y = b.minY - body.height; body.vy = 0; }
    }
  }
  const g = groundAt(world, p.x, p.z, body.radius * 0.7, prevY);
  const was = body.onGround;
  if (p.y <= g) { p.y = g; body.vy = 0; body.onGround = true; } else if (p.y > g + 0.05) body.onGround = false;
  if (was && !body.onGround && body.vy <= 0 && prevY - g < 0.5 && prevY - g > 0) { p.y = g; body.vy = 0; body.onGround = true; }
  return !was && body.onGround;
}

// ---------- input helpers ----------
export function curve(v) { const a = Math.abs(v); return Math.sign(v) * (0.35 * a + 0.65 * a * a); }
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
export function safePad(pad) {
  return {
    rumble(w, s, ms) { try { pad.rumble && pad.rumble(w, s, ms); } catch (e) { /* ignore */ } },
    trigger(side, mode, o) { try { pad.setTrigger && pad.setTrigger(side, mode, o); } catch (e) { /* ignore */ } },
    light(r, g, b) { try { pad.setLight && pad.setLight(r, g, b); } catch (e) { /* ignore */ } },
  };
}
