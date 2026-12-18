// Dynamic actors for the first-person facility: sentry robots (menacing, no gore), range targets,
// subtle objective markers (light beam + floor ring + floor chevrons), energy orbs and spark bursts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 12);
const SPH = new THREE.SphereGeometry(1, 12, 8);

// Vertex-coloured part merger: one mesh per animated limb.
function parts() {
  const list = [];
  const e = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  return {
    add(geo, hex, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      e.set(rx, ry, rz); q.setFromEuler(e); p.set(x, y, z); s.set(sx, sy, sz);
      g.applyMatrix4(new THREE.Matrix4().compose(p, q, s));
      g.deleteAttribute('uv');
      c.setHex(hex);
      const n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      list.push(g);
    },
    geo() { const g = mergeGeometries(list, false); list.forEach((x) => x.dispose()); list.length = 0; return g; },
  };
}

const RED = 0x8c1712, RED2 = 0xb3211a, BLK = 0x141416, GRY = 0x3a3c40, STEEL = 0x6a6d72;

// Build shared robot geometries once per game start.
function robotGeos() {
  const b = parts();
  // pelvis + torso (pivot at y=0 of the group = feet)
  b.add(BOX, BLK, 0, 1.06, 0, 0.44, 0.2, 0.28);
  b.add(BOX, GRY, 0, 1.25, 0, 0.32, 0.24, 0.22);
  for (let k = 0; k < 3; k++) b.add(BOX, BLK, 0, 1.16 + k * 0.08, 0.115, 0.3, 0.03, 0.02);
  b.add(BOX, RED, 0, 1.56, 0, 0.62, 0.42, 0.38);
  b.add(BOX, RED2, 0, 1.6, 0.19, 0.5, 0.3, 0.06, -0.12);
  b.add(BOX, BLK, 0, 1.46, 0.21, 0.36, 0.05, 0.03);
  b.add(BOX, RED2, 0, 1.73, 0.0, 0.66, 0.08, 0.4);
  b.add(BOX, BLK, 0, 1.55, -0.24, 0.42, 0.44, 0.14); // backpack power unit
  for (const sx of [-1, 1]) {
    b.add(BOX, RED, sx * 0.42, 1.8, 0, 0.26, 0.16, 0.34, 0, 0, sx * -0.25);
    b.add(BOX, BLK, sx * 0.42, 1.73, 0, 0.27, 0.04, 0.35, 0, 0, sx * -0.25);
    b.add(CYL, STEEL, sx * 0.16, 1.55, -0.33, 0.03, 0.4, 0.03);
  }
  // neck + head
  b.add(CYL, BLK, 0, 1.86, 0, 0.07, 0.14, 0.07);
  b.add(BOX, BLK, 0, 2.02, 0.01, 0.28, 0.24, 0.3);
  b.add(BOX, RED, 0, 2.15, 0.02, 0.3, 0.05, 0.32);
  b.add(BOX, GRY, 0, 1.94, 0.13, 0.22, 0.07, 0.06);
  for (const sx of [-1, 1]) b.add(BOX, GRY, sx * 0.15, 2.02, 0.0, 0.03, 0.12, 0.16);
  b.add(CYL, STEEL, 0.1, 2.25, -0.08, 0.008, 0.2, 0.008);
  const body = b.geo();
  // visor slit (emissive)
  const v = parts();
  v.add(BOX, 0xffffff, 0, 2.035, 0.162, 0.22, 0.04, 0.02);
  for (const sx of [-1, 1]) v.add(BOX, 0xffffff, sx * 0.125, 1.57, -0.315, 0.05, 0.3, 0.02);
  const eye = v.geo();
  // leg: pivot at hip
  const l = parts();
  l.add(BOX, GRY, 0, -0.22, 0, 0.17, 0.44, 0.19);
  l.add(BOX, RED, 0, -0.47, 0.06, 0.15, 0.14, 0.1);
  l.add(BOX, BLK, 0, -0.5, 0, 0.13, 0.1, 0.13);
  l.add(BOX, RED, 0, -0.73, 0.01, 0.18, 0.42, 0.22);
  l.add(BOX, BLK, 0, -0.97, 0.05, 0.2, 0.07, 0.34);
  l.add(BOX, GRY, 0, -0.95, -0.1, 0.16, 0.1, 0.1);
  const leg = l.geo();
  // arm (left: hangs), pivot at shoulder
  const a = parts();
  a.add(SPH, BLK, 0, 0, 0, 0.1, 0.1, 0.1);
  a.add(BOX, BLK, 0, -0.2, 0, 0.12, 0.34, 0.12);
  a.add(SPH, GRY, 0, -0.38, 0, 0.075, 0.075, 0.075);
  a.add(BOX, RED, 0, -0.56, 0.01, 0.15, 0.32, 0.16);
  a.add(BOX, BLK, 0, -0.76, 0.02, 0.1, 0.1, 0.1);
  const arm = a.geo();
  // gun arm: forearm is a blaster cannon pointing along +z (after the shoulder pitch)
  const g = parts();
  g.add(SPH, BLK, 0, 0, 0, 0.1, 0.1, 0.1);
  g.add(BOX, BLK, 0, -0.2, 0, 0.12, 0.34, 0.12);
  g.add(SPH, GRY, 0, -0.38, 0, 0.075, 0.075, 0.075);
  g.add(BOX, RED, 0, -0.38, 0.2, 0.17, 0.17, 0.36);
  g.add(CYL, BLK, 0, -0.38, 0.45, 0.05, 0.22, 0.05, Math.PI / 2);
  g.add(CYL, STEEL, 0, -0.38, 0.57, 0.035, 0.04, 0.035, Math.PI / 2);
  const gunArm = g.geo();
  return { body, eye, leg, arm, gunArm };
}

export function createActors(W) {
  const { scene, T } = W;
  const G = robotGeos();
  const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.35, 0.2), toneMapped: false });
  const glowMat = new THREE.SpriteMaterial({ map: T.glow, color: new THREE.Color(1.0, 0.12, 0.06), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
  const orbMat = new THREE.SpriteMaterial({ map: T.glow, color: new THREE.Color(2.2, 0.9, 0.25), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
  const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 1.2), toneMapped: false });
  const sparkMat = new THREE.SpriteMaterial({ map: T.flash, color: new THREE.Color(1.4, 1.2, 1.0), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
  const owned = [eyeMat, glowMat, orbMat, coreMat, sparkMat];
  const lightTmp = [0, 0, 0];

  // ---------- robots ----------
  function robot(x, z) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.38 });
    owned.push(mat);
    const g = new THREE.Group();
    const body = new THREE.Mesh(G.body, mat);
    const eye = new THREE.Mesh(G.eye, eyeMat);
    const legs = [-1, 1].map((sx) => { const m = new THREE.Mesh(G.leg, mat); m.position.set(sx * 0.13, 1.0, 0); return m; });
    const armL = new THREE.Mesh(G.arm, mat); armL.position.set(-0.45, 1.72, 0); armL.rotation.z = -0.12;
    const armR = new THREE.Mesh(G.gunArm, mat); armR.position.set(0.45, 1.72, 0);
    const glow = new THREE.Sprite(glowMat); glow.position.set(0, 2.035, 0.2); glow.scale.set(0.7, 0.35, 1);
    g.add(body, eye, legs[0], legs[1], armL, armR, glow);
    g.position.set(x, 0, z);
    scene.add(g);
    return { g, mat, body, eye, legs, armL, armR, glow, walk: Math.random() * 6 };
  }
  // pose per frame. moving 0..1, aim 0..1 (raises gun arm), t time
  function poseRobot(r, dt, moving, aim) {
    r.walk += dt * 6.5 * moving;
    const s = Math.sin(r.walk) * 0.55 * moving;
    r.legs[0].rotation.x = s; r.legs[1].rotation.x = -s;
    r.armL.rotation.x = -s * 0.6;
    r.armR.rotation.x = -aim * 1.45 + (1 - aim) * s * 0.6;
    r.body.position.y = Math.abs(Math.cos(r.walk)) * 0.04 * moving;
    r.eye.position.y = r.body.position.y;
    W.bakeAt(r.g.position.x, 1.5, r.g.position.z, lightTmp);
    r.mat.color.setRGB(clamp(lightTmp[0] * 1.6, 0.25, 1.6), clamp(lightTmp[1] * 1.6, 0.22, 1.5), clamp(lightTmp[2] * 1.6, 0.22, 1.5));
  }
  // gun muzzle world position
  const mzl = new THREE.Vector3();
  function robotMuzzle(r) {
    r.g.updateMatrixWorld(true);
    return mzl.set(0, -0.38, 0.6).applyMatrix4(r.armR.matrixWorld);
  }

  // ---------- range targets: steel stand + paper face, flips back when hit ----------
  const standMat = new THREE.MeshStandardMaterial({ color: 0x2a2b2e, map: T.metalDark, metalness: 0.7, roughness: 0.45 });
  owned.push(standMat);
  const plateGeo = new THREE.BoxGeometry(1, 1, 0.03);
  {
    // map the face texture only onto the front (+z) face
    const uv = plateGeo.attributes.uv, nor = plateGeo.attributes.normal;
    for (let i = 0; i < uv.count; i++) if (nor.getZ(i) < 0.5) uv.setXY(i, 0.02, 0.02);
  }
  function target(x, y, z, r) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const faceMat = new THREE.MeshStandardMaterial({ map: T.target, roughness: 0.85 });
    owned.push(faceMat);
    W.bakeAt(x, y, z, lightTmp);
    faceMat.color.setRGB(clamp(lightTmp[0] * 1.5 + 0.12, 0.3, 1.4), clamp(lightTmp[1] * 1.5 + 0.12, 0.3, 1.3), clamp(lightTmp[2] * 1.5 + 0.12, 0.3, 1.3));
    standMat.color.copy(faceMat.color).multiplyScalar(0.3);
    const hinge = new THREE.Group();
    hinge.position.y = -r;
    g.add(hinge);
    const face = new THREE.Mesh(plateGeo, faceMat);
    face.scale.set(r * 2, r * 2, 1); face.position.y = r;
    hinge.add(face);
    const post = new THREE.Mesh(CYL, standMat);
    post.scale.set(0.035, Math.max(0.05, y - r), 0.035); post.position.y = -r - (y - r) / 2;
    const bar = new THREE.Mesh(BOX, standMat); bar.scale.set(r * 1.6, 0.05, 0.08); bar.position.y = -r - 0.02;
    const foot = new THREE.Mesh(BOX, standMat); foot.scale.set(0.6, 0.06, 0.4); foot.position.y = -y + 0.03;
    g.add(post, bar, foot);
    scene.add(g);
    return { g, hinge, face, faceMat, flip: 0 };
  }

  // ---------- objective marker ----------
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uCol: { value: new THREE.Color(0.45, 0.8, 1.0) }, uA: { value: 1 } },
    vertexShader: 'varying vec2 vUv; varying float vF; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vec3 n = normalize(normalMatrix*normal); vF = pow(abs(dot(n, normalize(-mv.xyz))), 1.5); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform float uT; uniform vec3 uCol; uniform float uA; varying vec2 vUv; varying float vF; void main(){ float h = 1.0 - vUv.y; float a = pow(1.0 - h, 2.2) * vF; float band = 0.75 + 0.25 * sin(h * 18.0 - uT * 3.0); gl_FragColor = vec4(uCol * a * band * 0.55 * uA, 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const ringMat = new THREE.MeshBasicMaterial({ map: T.ring, color: new THREE.Color(0.5, 0.9, 1.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const softMat = new THREE.MeshBasicMaterial({ map: T.glow, color: new THREE.Color(0.12, 0.25, 0.35), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const chevMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.85, 1.1), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const gemMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.9, 2.4), toneMapped: false });
  owned.push(beamMat, ringMat, softMat, chevMat, gemMat);
  const chevShape = new THREE.Shape();
  chevShape.moveTo(-0.32, -0.12); chevShape.lineTo(0, 0.2); chevShape.lineTo(0.32, -0.12); chevShape.lineTo(0.32, -0.26); chevShape.lineTo(0, 0.06); chevShape.lineTo(-0.32, -0.26); chevShape.closePath();
  const chevGeo = new THREE.ShapeGeometry(chevShape);
  chevGeo.rotateX(-Math.PI / 2); // lies on the floor, points toward -z
  const beamGeo = new THREE.CylinderGeometry(0.5, 0.62, 3.4, 28, 1, true);
  beamGeo.translate(0, 1.7, 0);
  const flatGeo = new THREE.PlaneGeometry(1, 1); flatGeo.rotateX(-Math.PI / 2);
  const gemGeo = new THREE.OctahedronGeometry(0.11, 0); gemGeo.scale(1, 1.6, 1);
  const marker = new THREE.Group();
  const beam = new THREE.Mesh(beamGeo, beamMat);
  const ring = new THREE.Mesh(flatGeo, ringMat); ring.position.y = 0.02; ring.scale.set(1.8, 1, 1.8);
  const soft = new THREE.Mesh(flatGeo, softMat); soft.position.y = 0.015; soft.scale.set(4, 1, 4);
  const gem = new THREE.Mesh(gemGeo, gemMat); gem.position.y = 1.5;
  [beam, ring, soft].forEach((m) => { m.renderOrder = 7; });
  marker.add(beam, ring, soft, gem);
  marker.visible = false;
  scene.add(marker);
  const chevs = [];
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(chevGeo, chevMat.clone()); owned.push(m.material); m.visible = false; m.renderOrder = 7; scene.add(m); chevs.push(m); }
  let mt = 0;
  const M = {
    show(x, z, fromX, fromZ) {
      marker.visible = true; marker.position.set(x, 0, z);
      // a trail of floor chevrons from the previous point toward this marker
      const dx = x - fromX, dz = z - fromZ, d = Math.hypot(dx, dz);
      const n = d > 4 ? Math.min(chevs.length, Math.floor((d - 2) / 1.6)) : 0;
      const ang = Math.atan2(-dx, -dz);
      chevs.forEach((c, i) => {
        c.visible = i < n;
        if (!c.visible) return;
        const t = (d - 2.2 - (n - 1 - i) * 1.6) / d;
        c.position.set(fromX + dx * t, 0.02, fromZ + dz * t);
        c.rotation.set(0, ang, 0);
        c.userData.i = i;
      });
    },
    hide() { marker.visible = false; chevs.forEach((c) => { c.visible = false; }); },
    update(dt, px, pz) {
      mt += dt;
      beamMat.uniforms.uT.value = mt;
      const d = Math.hypot(px - marker.position.x, pz - marker.position.z);
      beamMat.uniforms.uA.value = clamp((d - 0.6) / 3, 0.25, 1);
      const s = 1.7 + Math.sin(mt * 3) * 0.12;
      ring.scale.set(s, 1, s); ring.rotation.y = mt * 0.6;
      gem.position.y = 1.45 + Math.sin(mt * 2.2) * 0.08; gem.rotation.y = mt * 1.6;
      chevs.forEach((c) => { if (c.visible) c.material.opacity = 0.18 + 0.4 * Math.max(0, Math.sin(mt * 4 - c.userData.i * 0.9)); });
    },
  };

  // ---------- energy orbs + sparks ----------
  const orbGeo = new THREE.SphereGeometry(0.09, 10, 8);
  function orb(x, y, z) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(orbGeo, coreMat);
    const halo = new THREE.Sprite(orbMat); halo.scale.set(0.9, 0.9, 1);
    g.add(core, halo); g.position.set(x, y, z);
    scene.add(g);
    return g;
  }
  const sparks = [];
  function burst(x, y, z, size = 1.4, tint) {
    const s = new THREE.Sprite(tint ? sparkMat.clone() : sparkMat);
    if (tint) { s.material.color.set(tint); owned.push(s.material); }
    s.position.set(x, y, z);
    s.material.rotation = Math.random() * 6;
    scene.add(s);
    sparks.push({ s, t: 0, life: 0.32, size });
  }
  function updateFx(dt) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.t += dt;
      const k = p.t / p.life;
      const sc = p.size * (0.4 + k * 1.1);
      p.s.scale.set(sc, sc, 1);
      p.s.material.opacity = 1 - k;
      if (k >= 1) { scene.remove(p.s); sparks.splice(i, 1); }
    }
  }

  return {
    robot, poseRobot, robotMuzzle, target, marker: M, orb, burst, updateFx, eyeMat, glowMat,
    dispose() {
      [G.body, G.eye, G.leg, G.arm, G.gunArm, plateGeo, chevGeo, beamGeo, flatGeo, gemGeo, orbGeo].forEach((g) => g.dispose());
      owned.forEach((m) => m.dispose());
    },
  };
}
