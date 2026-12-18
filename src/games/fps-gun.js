// First-person weapon viewmodel: detailed SMG + pistol built from primitives, gloved hands, sway / bob / recoil,
// muzzle flash (sprite + light), ejected brass, reload / swap / melee animations and iron-sight ADS.
// Rendered in its own overlay scene (after a depth clear) so it never clips into walls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 18);
const CYL8 = new THREE.CylinderGeometry(1, 1, 1, 8);

// Collects primitives per material and merges them into one mesh per material.
function builder() {
  const parts = new Map();
  const e = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  function put(mat, geo, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone());
    e.set(rx, ry, rz); q.setFromEuler(e); p.set(x, y, z); s.set(sx, sy, sz);
    g.applyMatrix4(new THREE.Matrix4().compose(p, q, s));
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!parts.has(mat)) parts.set(mat, []);
    parts.get(mat).push(g);
  }
  return {
    box(mat, x, y, z, w, h, d, rx, ry, rz) { put(mat, BOX, x, y, z, w, h, d, rx, ry, rz); },
    // cylinder along Z
    tubeZ(mat, x, y, z, r, len, lo) { put(mat, lo ? CYL8 : CYL, x, y, z, r, len, r, Math.PI / 2, 0, 0); },
    cyl(mat, x, y, z, r, len, rx = 0, ry = 0, rz = 0, lo) { put(mat, lo ? CYL8 : CYL, x, y, z, r, len, r, rx, ry, rz); },
    geo(mat, geo, x, y, z, sx = 1, sy = 1, sz = 1, rx, ry, rz) { put(mat, geo, x, y, z, sx, sy, sz, rx, ry, rz); },
    build(parent) {
      for (const [mat, list] of parts) {
        const g = mergeGeometries(list, false);
        list.forEach((x) => x.dispose());
        const m = new THREE.Mesh(g, mat);
        m.frustumCulled = false;
        parent.add(m);
      }
      parts.clear();
      return parent;
    },
  };
}

export function createViewModel(W, T) {
  const scene = new THREE.Scene();
  scene.environment = W.scene.environment;
  scene.environmentIntensity = 0.9;
  const cam = new THREE.PerspectiveCamera(52, W.camera.aspect, 0.01, 10);
  scene.add(cam);
  const hemi = new THREE.HemisphereLight(0xffe0bc, 0x221d18, 1.2);
  const key = new THREE.DirectionalLight(0xffcf98, 2.4); key.position.set(-0.5, 1.0, 0.35);
  const rim = new THREE.DirectionalLight(0x9db8ff, 0.9); rim.position.set(0.9, 0.4, -1.0);
  const flashL = new THREE.PointLight(0xffa850, 0, 2.5, 2);
  scene.add(hemi, key, rim, flashL);
  W.setOverlay(scene, cam);

  // ---------- materials ----------
  T.jacket.repeat.set(3, 1);
  const M = {
    steel: new THREE.MeshStandardMaterial({ color: 0x6a6c72, map: T.metalDark, metalness: 0.6, roughness: 0.38 }),
    blued: new THREE.MeshStandardMaterial({ color: 0x464a52, map: T.metalDark, metalness: 0.65, roughness: 0.42 }),
    worn: new THREE.MeshStandardMaterial({ color: 0x8a8c90, map: T.metal, metalness: 0.9, roughness: 0.3 }),
    poly: new THREE.MeshStandardMaterial({ color: 0x2a2a2e, metalness: 0.1, roughness: 0.6 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x9a6a46, map: T.woodDark, metalness: 0, roughness: 0.55 }),
    jacket: new THREE.MeshStandardMaterial({ color: 0x5a5c62, map: T.metalDark, alphaMap: T.jacket, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.8, roughness: 0.38 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x8a7a68, map: T.glove, metalness: 0, roughness: 0.78 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x4a3a2c, metalness: 0.05, roughness: 0.6 }),
    sleeve: new THREE.MeshStandardMaterial({ color: 0x9aa088, map: T.sleeve, metalness: 0, roughness: 0.92 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc89a48, metalness: 1, roughness: 0.28 }),
    flash: new THREE.MeshBasicMaterial({ map: T.flash, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, color: new THREE.Color(1.6, 1.3, 1.0), side: THREE.DoubleSide }),
  };

  // ---------- gloved hand gripping a vertical handle at the local origin (handle axis = Y) ----------
  const fingerGeo = new THREE.TorusGeometry(0.026, 0.0105, 6, 14, Math.PI * 1.25);
  const thumbGeo = new THREE.CapsuleGeometry(0.0115, 0.04, 3, 8);
  const knuckleGeo = new THREE.SphereGeometry(1, 10, 8);
  // dir: forearm direction (toward the camera) in the hand's local space; len: forearm length
  function hand(parent, side, dir, len = 0.55) {
    const g = new THREE.Group();
    const b = builder();
    const sx = side; // +1 = right hand, -1 = left (mirrored by geometry, not by scale, to keep winding)
    // palm (behind and to the outer side of the grip)
    b.box(M.glove, 0.026 * sx, -0.005, 0.022, 0.03, 0.095, 0.06, 0, 0.5 * sx, 0);
    b.geo(M.glove, knuckleGeo, 0.03 * sx, -0.005, 0.012, 0.028, 0.055, 0.04);
    // four fingers wrapping around the front of the grip
    for (let i = 0; i < 4; i++) {
      const y = 0.03 - i * 0.022;
      const sc = i === 3 ? 0.85 : 1;
      // torus lies in XY by default; rotate into the XZ plane, start the arc on the outer side, wrap round the front
      b.geo(M.glove, fingerGeo, 0, y, 0, sc, sc, sc, -Math.PI / 2, 0, sx > 0 ? -0.35 : -0.44);
      b.geo(M.glove, knuckleGeo, 0.022 * sx, y, -0.012, 0.012, 0.011, 0.012);
    }
    // leather knuckle pad + strap
    b.box(M.leather, 0.034 * sx, 0.0, -0.004, 0.012, 0.075, 0.035, 0, 0.3 * sx, 0);
    b.box(M.leather, 0.02 * sx, -0.035, 0.04, 0.05, 0.016, 0.05, 0, 0.5 * sx, 0);
    // thumb over the top of the grip on the inner side
    b.geo(M.glove, thumbGeo, -0.016 * sx, 0.046, -0.006, 1, 1, 1, -1.2, 0, 0.5 * sx);
    b.geo(M.glove, knuckleGeo, -0.004 * sx, 0.04, 0.018, 0.018, 0.02, 0.02);
    b.build(g);
    // wrist, cuff and sleeve
    const arm = new THREE.Group();
    const d = new THREE.Vector3().copy(dir).normalize();
    arm.position.set(0.024 * sx, -0.03, 0.045);
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    const ab = builder();
    ab.cyl(M.glove, 0, 0.03, 0, 0.028, 0.06);
    ab.cyl(M.leather, 0, 0.075, 0, 0.034, 0.035);
    ab.cyl(M.sleeve, 0, 0.09 + len / 2, 0, 0.047, len);
    ab.cyl(M.sleeve, 0, 0.11, 0, 0.05, 0.02);
    ab.cyl(M.leather, 0, 0.2, 0, 0.049, 0.03);
    ab.build(arm);
    g.add(arm);
    parent.add(g);
    return g;
  }

  // ---------- SMG ----------
  // Sight line runs along -Z through the model origin: rear aperture at z=+0.15, front post at z=-0.33.
  function buildSMG() {
    const root = new THREE.Group();
    const b = builder();
    // receiver
    b.box(M.steel, 0, -0.07, 0.0, 0.056, 0.07, 0.36);
    b.box(M.blued, 0, -0.105, 0.03, 0.05, 0.02, 0.28);
    b.tubeZ(M.steel, 0, -0.07, 0.185, 0.03, 0.03);
    b.tubeZ(M.worn, 0, -0.07, 0.202, 0.022, 0.006);
    // side panels / ridges
    for (const sx of [-1, 1]) {
      b.box(M.blued, sx * 0.029, -0.062, -0.01, 0.004, 0.03, 0.26);
      for (let k = 0; k < 5; k++) b.cyl(M.worn, sx * 0.0295, -0.088, -0.12 + k * 0.06, 0.0035, 0.003, 0, 0, Math.PI / 2, true);
    }
    // top rail + teeth
    b.box(M.blued, 0, -0.031, 0.03, 0.026, 0.01, 0.2);
    for (let k = 0; k < 6; k++) b.box(M.steel, 0, -0.0245, -0.04 + k * 0.03, 0.028, 0.004, 0.008);
    // rear sight: base, ears, aperture
    b.box(M.steel, 0, -0.019, 0.15, 0.034, 0.016, 0.03);
    for (const sx of [-1, 1]) b.box(M.steel, sx * 0.0135, -0.004, 0.15, 0.006, 0.026, 0.022);
    b.geo(M.worn, new THREE.TorusGeometry(0.0055, 0.0022, 6, 16), 0, 0, 0.15);
    b.box(M.steel, 0, -0.008, 0.15, 0.008, 0.006, 0.006);
    // barrel jacket (perforated) + inner barrel
    b.tubeZ(M.steel, 0, -0.058, -0.19, 0.028, 0.03);
    b.tubeZ(M.jacket, 0, -0.058, -0.285, 0.025, 0.17);
    b.tubeZ(M.blued, 0, -0.058, -0.285, 0.011, 0.2, true);
    b.tubeZ(M.steel, 0, -0.058, -0.375, 0.027, 0.018);
    b.tubeZ(M.blued, 0, -0.058, -0.405, 0.015, 0.045);
    for (let k = 0; k < 3; k++) b.box(M.poly, 0, -0.058 + (k - 1) * 0.008, -0.41, 0.032, 0.003, 0.02);
    b.tubeZ(M.poly, 0, -0.058, -0.428, 0.009, 0.004, true);
    // front sight: base, post, protective hood
    b.box(M.steel, 0, -0.032, -0.33, 0.014, 0.02, 0.02);
    b.box(M.worn, 0, -0.012, -0.33, 0.0035, 0.024, 0.004);
    b.geo(M.steel, new THREE.TorusGeometry(0.0125, 0.0024, 6, 18, Math.PI * 1.15), 0, -0.004, -0.33, 1, 1, 1, 0, 0, -0.07 * Math.PI);
    // ejection port + charging handle slot
    b.box(M.poly, 0.0285, -0.06, -0.03, 0.003, 0.022, 0.06);
    b.box(M.poly, -0.0285, -0.05, 0.0, 0.003, 0.008, 0.2);
    // magazine well
    b.box(M.steel, 0, -0.125, -0.06, 0.044, 0.05, 0.07);
    b.box(M.worn, 0, -0.152, -0.06, 0.046, 0.006, 0.072);
    // pistol grip (wood) + trigger guard + trigger
    b.box(M.wood, 0, -0.165, 0.1, 0.036, 0.12, 0.052, -0.3, 0, 0);
    for (let k = 0; k < 5; k++) b.box(M.blued, 0, -0.13 - k * 0.018, 0.1 + 0.003 + k * 0.0055, 0.038, 0.003, 0.03, -0.3, 0, 0);
    b.box(M.steel, 0, -0.137, 0.04, 0.008, 0.006, 0.07);
    b.box(M.steel, 0, -0.12, 0.004, 0.008, 0.035, 0.006);
    b.box(M.worn, 0, -0.118, 0.045, 0.004, 0.026, 0.006, 0.3, 0, 0);
    // fire selector
    b.cyl(M.worn, 0.03, -0.095, 0.07, 0.007, 0.004, 0, 0, Math.PI / 2);
    b.box(M.worn, 0.032, -0.088, 0.075, 0.003, 0.016, 0.006, 0.6, 0, 0);
    // vertical foregrip (wood)
    b.box(M.steel, 0, -0.098, -0.2, 0.034, 0.016, 0.05);
    b.cyl(M.wood, 0, -0.15, -0.2, 0.017, 0.09);
    b.cyl(M.blued, 0, -0.197, -0.2, 0.019, 0.008);
    // wire stock, folded forward under the receiver (keeps it out of the face when aiming)
    for (const sx of [-1, 1]) b.cyl(M.blued, sx * 0.024, -0.112, 0.07, 0.005, 0.2, Math.PI / 2, 0, 0, true);
    b.cyl(M.steel, 0, -0.105, 0.185, 0.012, 0.06, 0, 0, Math.PI / 2);
    b.box(M.poly, 0, -0.112, -0.035, 0.056, 0.014, 0.02);
    b.build(root);
    // animated parts
    const mag = new THREE.Group();
    mag.position.set(0, -0.15, -0.06);
    const mb = builder();
    mb.box(M.blued, 0, -0.09, -0.012, 0.032, 0.18, 0.05, 0.12, 0, 0);
    mb.box(M.steel, 0, -0.18, -0.023, 0.038, 0.012, 0.058, 0.12, 0, 0);
    for (const sx of [-1, 1]) mb.box(M.steel, sx * 0.0165, -0.09, -0.012, 0.002, 0.14, 0.012, 0.12, 0, 0);
    mb.box(M.brass, 0, 0.004, -0.004, 0.012, 0.01, 0.03);
    mb.build(mag);
    root.add(mag);
    const handle = new THREE.Group();
    handle.position.set(-0.03, -0.05, -0.06);
    const hb = builder();
    hb.cyl(M.steel, -0.012, 0, 0, 0.004, 0.024, 0, 0, Math.PI / 2);
    hb.geo(M.worn, new THREE.SphereGeometry(0.008, 10, 8), -0.026, 0, 0);
    hb.build(handle);
    root.add(handle);
    // hands
    const rHand = hand(root, 1, new THREE.Vector3(0.45, -0.55, 1), 0.6);
    rHand.position.set(0, -0.155, 0.097); rHand.rotation.set(-0.3, 0, 0);
    const lHand = hand(root, -1, new THREE.Vector3(-0.85, -0.5, 0.6), 0.6);
    lHand.position.set(0, -0.15, -0.2);
    const lHome = lHand.position.clone();
    return {
      root, mag, handle, lHand, lHome, muzzle: new THREE.Vector3(0, -0.058, -0.44), eject: new THREE.Vector3(0.03, -0.06, -0.03),
      hip: new THREE.Vector3(0.15, -0.088, -0.42), ads: new THREE.Vector3(0, 0, -0.42), magHome: mag.position.clone(),
      kick: 1, slide: null,
    };
  }

  // ---------- pistol ----------
  // Sight line along -Z through origin: rear notch at z=+0.085, front post at z=-0.085.
  function buildPistol() {
    const root = new THREE.Group();
    const b = builder();
    // frame
    b.box(M.poly, 0, -0.05, -0.005, 0.03, 0.022, 0.17);
    b.box(M.poly, 0, -0.064, -0.06, 0.026, 0.014, 0.06);
    // grip
    b.box(M.poly, 0, -0.1, 0.05, 0.032, 0.1, 0.046, -0.22, 0, 0);
    for (let k = 0; k < 6; k++) b.box(M.blued, 0, -0.065 - k * 0.014, 0.075 + k * 0.003, 0.033, 0.004, 0.006, -0.22, 0, 0);
    b.box(M.blued, 0, -0.153, 0.06, 0.034, 0.012, 0.05, -0.22, 0, 0);
    // trigger guard + trigger
    b.box(M.poly, 0, -0.078, -0.005, 0.01, 0.005, 0.05);
    b.box(M.poly, 0, -0.068, -0.03, 0.01, 0.022, 0.005);
    b.box(M.worn, 0, -0.068, 0.0, 0.004, 0.018, 0.005, 0.25, 0, 0);
    b.build(root);
    const slide = new THREE.Group();
    const sb = builder();
    sb.box(M.steel, 0, -0.026, 0, 0.029, 0.03, 0.19);
    sb.box(M.steel, 0, -0.012, -0.005, 0.022, 0.006, 0.18);
    for (let k = 0; k < 7; k++) for (const sx of [-1, 1]) sb.box(M.blued, sx * 0.0148, -0.026, 0.055 + k * 0.006, 0.002, 0.022, 0.0025);
    sb.box(M.poly, 0.0148, -0.022, -0.02, 0.002, 0.012, 0.04);
    sb.tubeZ(M.blued, 0, -0.03, -0.097, 0.009, 0.006);
    sb.tubeZ(M.poly, 0, -0.03, -0.1, 0.006, 0.004, true);
    // sights: rear notch blocks, front post
    for (const sx of [-1, 1]) sb.box(M.blued, sx * 0.008, -0.005, 0.085, 0.008, 0.012, 0.01);
    sb.box(M.blued, 0, -0.008, -0.085, 0.004, 0.016, 0.008);
    sb.box(M.worn, 0, -0.0015, -0.0815, 0.004, 0.003, 0.001);
    sb.build(slide);
    root.add(slide);
    const mag = new THREE.Group();
    mag.position.set(0, -0.15, 0.06);
    const mb = builder();
    mb.box(M.blued, 0, -0.012, 0, 0.026, 0.03, 0.04, -0.22, 0, 0);
    mb.build(mag);
    root.add(mag);
    const rHand = hand(root, 1, new THREE.Vector3(0.35, -0.5, 1), 0.6);
    rHand.position.set(0, -0.1, 0.048); rHand.rotation.set(-0.22, 0, 0);
    const lHand = hand(root, -1, new THREE.Vector3(-0.5, -0.6, 1), 0.6);
    lHand.position.set(-0.012, -0.112, 0.045); lHand.rotation.set(-0.22, 0.35, 0);
    lHand.scale.setScalar(0.98);
    const lHome = lHand.position.clone();
    return {
      root, mag, handle: null, lHand, lHome, muzzle: new THREE.Vector3(0, -0.03, -0.11), eject: new THREE.Vector3(0.016, -0.02, -0.0),
      hip: new THREE.Vector3(0.1, -0.068, -0.33), ads: new THREE.Vector3(0, 0, -0.34), magHome: mag.position.clone(),
      kick: 1.4, slide,
    };
  }

  const pivot = new THREE.Group(); // positioned per frame
  cam.add(pivot);
  const models = [buildSMG(), buildPistol()];
  models.forEach((m) => { pivot.add(m.root); m.root.visible = false; });
  let cur = 0;
  models[0].root.visible = true;

  // muzzle flash: camera-facing star + side "petal" quad
  const flashGeo = new THREE.PlaneGeometry(1, 1);
  const flashA = new THREE.Mesh(flashGeo, M.flash);
  const flashB = new THREE.Mesh(flashGeo, M.flash);
  flashA.renderOrder = flashB.renderOrder = 10;
  flashA.frustumCulled = flashB.frustumCulled = false;
  scene.add(flashA, flashB);
  flashA.visible = flashB.visible = false;

  // ejected brass pool
  const shellGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.019, 8);
  const shells = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(shellGeo, M.brass);
    m.visible = false; m.frustumCulled = false;
    scene.add(m);
    shells.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 0 });
  }
  let shellIx = 0;

  // ---------- state ----------
  let t = 0, bob = 0, bobAmt = 0, adsK = 0, sprintK = 0, crouchK = 0;
  let kickZ = 0, kickX = 0, kickY = 0, kickR = 0, kickV = 0;
  let flashT = 0, swayX = 0, swayY = 0, landK = 0, meleeT = 0, swapT = -1, swapTo = 0, slideT = 0;
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();

  const vm = {
    scene, camera: cam, models,
    get index() { return cur; },
    swap(ix) { if (ix === cur && swapT < 0) return; swapTo = ix; swapT = 0; },
    swapping() { return swapT >= 0; },
    land() { landK = 1; },
    melee() { meleeT = 0.42; },
    fire(adsOn) {
      const m = models[cur];
      const k = m.kick * (adsOn ? 0.45 : 1);
      kickZ += 0.028 * k; kickX += 0.07 * k; kickY += (Math.random() - 0.5) * 0.03 * k; kickR += (Math.random() - 0.5) * 0.05 * k;
      flashT = 0.055;
      slideT = 0.09;
      const ang = Math.random() * Math.PI * 2, s = 0.13 + Math.random() * 0.06;
      flashA.rotation.set(0, 0, ang); flashA.scale.set(s, s, s);
      flashB.scale.set(s * 0.6, s * 1.6, 1);
      // brass
      const sh = shells[shellIx]; shellIx = (shellIx + 1) % shells.length;
      m.root.updateWorldMatrix(true, false);
      sh.m.position.copy(m.eject).applyMatrix4(m.root.matrixWorld);
      sh.v.set(0.6 + Math.random() * 0.3, 0.35 + Math.random() * 0.3, 0.1 + Math.random() * 0.15);
      sh.w.set(Math.random() * 20, Math.random() * 20, Math.random() * 20);
      sh.t = 0.45; sh.m.visible = true;
    },
    // s: { dt, ads, move (0..1), sprint, crouch, onGround, lookX, lookY, reload (-1 or 0..1), light:[r,g,b] }
    update(s) {
      const dt = s.dt;
      t += dt;
      // keep the gun's horizontal framing on narrower screens (iPad 4:3) so it is never cropped
      const asp = W.camera.aspect || 16 / 9;
      const vf = asp >= 16 / 9 ? 52 : 2 * Math.atan(Math.tan(26 * Math.PI / 180) * (16 / 9) / asp) * 180 / Math.PI;
      if (Math.abs(cam.fov - vf) > 0.01 || cam.aspect !== asp) { cam.fov = vf; cam.aspect = asp; cam.updateProjectionMatrix(); }
      const m = models[cur];
      adsK += ((s.ads ? 1 : 0) - adsK) * Math.min(1, dt * 13);
      sprintK += ((s.sprint ? 1 : 0) - sprintK) * Math.min(1, dt * 8);
      crouchK += ((s.crouch ? 1 : 0) - crouchK) * Math.min(1, dt * 8);
      const moveAmt = s.onGround ? s.move : 0;
      bobAmt += (moveAmt - bobAmt) * Math.min(1, dt * 8);
      bob += dt * (s.sprint ? 13 : 9.5) * (0.3 + 0.7 * moveAmt);
      // look sway lags behind the camera
      swayX += (clamp(-s.lookX * 1.4, -0.08, 0.08) - swayX) * Math.min(1, dt * 9);
      swayY += (clamp(-s.lookY * 1.4, -0.06, 0.06) - swayY) * Math.min(1, dt * 9);
      // recoil spring
      const dk = Math.exp(-dt * 16);
      kickZ *= dk; kickX *= Math.exp(-dt * 11); kickY *= dk; kickR *= dk;
      landK *= Math.exp(-dt * 7);
      // pose
      const a = sstep(0, 1, adsK);
      const ads1 = 1 - a * 0.88; // amount of motion kept while aiming
      const p = tmp.copy(m.hip).lerp(m.ads, a);
      const bx = Math.sin(bob) * 0.011 * bobAmt * ads1;
      const by = -Math.abs(Math.cos(bob)) * 0.009 * bobAmt * ads1;
      const ix = Math.sin(t * 1.3) * 0.0022 * ads1, iy = Math.sin(t * 1.9) * 0.0016 * ads1;
      let rx = swayY * ads1 + kickX + (1 - a) * 0.03, ry = swayX * ads1 + kickY + (1 - a) * 0.12, rz = kickR - (1 - a) * 0.3 + Math.sin(bob) * 0.012 * bobAmt * ads1;
      p.x += bx + ix + swayX * 0.08 * ads1; p.y += by + iy - landK * 0.03 + swayY * 0.05 * ads1; p.z += kickZ;
      // sprint: tuck the gun down and across
      if (sprintK > 0.001) {
        const k = sprintK * (1 - a);
        p.x += -0.02 * k; p.y += -0.05 * k; p.z += 0.03 * k;
        rx += -0.32 * k; ry += 0.55 * k; rz += 0.25 * k;
      }
      rz += crouchK * 0.06 * (1 - a);
      // reload choreography
      if (m.magHome) m.mag.position.copy(m.magHome);
      if (m.lHand) m.lHand.position.copy(m.lHome);
      if (m.handle) m.handle.position.z = -0.06;
      if (s.reload >= 0) {
        const r = s.reload;
        const env = sstep(0, 0.18, r) * (1 - sstep(0.82, 1, r));
        rz += 0.55 * env; rx += 0.18 * env; p.y -= 0.035 * env; p.x -= 0.03 * env;
        // old mag drops away, new one comes up and seats
        let off = 0;
        if (r < 0.4) off = -0.4 * sstep(0.16, 0.36, r);
        else off = -0.4 * (1 - sstep(0.42, 0.62, r));
        m.mag.position.y += off;
        if (r > 0.62 && r < 0.66) landK = Math.max(landK, 0.35);
        // left hand follows the new magazine
        const hk = sstep(0.3, 0.42, r) * (1 - sstep(0.6, 0.7, r));
        if (m.lHand) {
          m.lHand.position.x = lerp(m.lHome.x, m.magHome.x - 0.01, hk);
          m.lHand.position.y = lerp(m.lHome.y, m.magHome.y + off - 0.17, hk);
          m.lHand.position.z = lerp(m.lHome.z, m.magHome.z, hk);
        }
        if (m.handle) m.handle.position.z = -0.06 + 0.07 * sstep(0.68, 0.74, r) * (1 - sstep(0.78, 0.82, r));
        if (m.slide) m.slide.position.z = 0.03 * sstep(0.7, 0.74, r) * (1 - sstep(0.8, 0.84, r));
      } else if (m.slide) {
        slideT -= dt;
        m.slide.position.z = slideT > 0 ? 0.028 * (slideT / 0.09) : 0;
      }
      // melee bash
      if (meleeT > 0) {
        meleeT -= dt;
        const k = Math.sin(clamp(1 - meleeT / 0.42, 0, 1) * Math.PI);
        p.x -= 0.08 * k; p.z -= 0.1 * k; p.y += 0.02 * k; ry += 0.6 * k; rz -= 0.5 * k;
      }
      // swap: drop out of view, switch model, raise
      if (swapT >= 0) {
        swapT += dt;
        const k = swapT < 0.25 ? sstep(0, 0.25, swapT) : 1 - sstep(0.25, 0.55, swapT);
        if (swapT >= 0.25 && cur !== swapTo) { models[cur].root.visible = false; cur = swapTo; models[cur].root.visible = true; }
        p.y -= 0.25 * k; rx -= 0.6 * k;
        if (swapT > 0.55) swapT = -1;
      }
      pivot.position.copy(p);
      pivot.rotation.set(rx, ry, rz, 'YXZ');
      // muzzle flash
      flashT -= dt;
      const on = flashT > 0;
      flashA.visible = flashB.visible = on;
      if (on) {
        pivot.updateMatrixWorld(true);
        const mp = tmp2.copy(models[cur].muzzle).applyMatrix4(models[cur].root.matrixWorld);
        flashA.position.copy(mp); flashA.position.z -= 0.03;
        flashB.position.copy(mp); flashB.position.z -= 0.07;
        flashB.rotation.set(Math.PI / 2, 0, 0);
        flashL.position.copy(mp);
      }
      flashL.intensity = on ? 1.6 : 0;
      // brass
      for (const sh of shells) {
        if (sh.t <= 0) continue;
        sh.t -= dt;
        sh.v.y -= 6 * dt;
        sh.m.position.addScaledVector(sh.v, dt);
        sh.m.rotation.x += sh.w.x * dt; sh.m.rotation.z += sh.w.z * dt;
        if (sh.t <= 0) sh.m.visible = false;
      }
      // match the room lighting
      if (s.light) {
        const L = s.light, lum = clamp((L[0] + L[1] + L[2]) / 3, 0.25, 1.4);
        hemi.intensity = 0.7 + 1.3 * lum;
        key.intensity = 1.4 + 2.6 * lum;
        key.color.setRGB(clamp(L[0] / (lum * 1.2 + 0.01), 0.6, 1.2), clamp(L[1] / (lum * 1.2 + 0.01), 0.6, 1.1), clamp(L[2] / (lum * 1.2 + 0.01), 0.5, 1));
      }
    },
    adsAmount() { return adsK; },
    setVisible(v) { pivot.visible = v; if (!v) { flashA.visible = flashB.visible = false; flashL.intensity = 0; } },
    dispose() {
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      Object.values(M).forEach((m) => m.dispose());
    },
  };
  return vm;
}
