// Stylized hero (rounded, well proportioned) + cute enemies / pickups for the third-person game.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const PI = Math.PI;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (t) => t * t * (3 - 2 * t);

function lathe(points, seg = 18) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

// Hero faces local -Z. Root at the feet.
export function createHero(W) {
  const keep = W.keep;
  const M = (color, o = {}) => keep(new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.62, metalness: 0 }, o)));
  const mat = {
    skin: M(0xf2c09b, { roughness: 0.55 }),
    jacket: M(0x2f74d0, { roughness: 0.6 }),
    jacketDark: M(0x1f4f96, { roughness: 0.6 }),
    accent: M(0xff8a1f, { roughness: 0.5 }),
    shirt: M(0xf5f1e8),
    pants: M(0x2f3a55, { roughness: 0.75 }),
    shoe: M(0xf4f4f4, { roughness: 0.5 }),
    sole: M(0x2a2c33),
    glove: M(0x2b2e36, { roughness: 0.55 }),
    hair: M(0x6a3d1f, { roughness: 0.7 }),
    eye: M(0x1a1a1a, { roughness: 0.2 }),
    white: M(0xffffff, { roughness: 0.3 }),
    pack: M(0xff8a1f, { roughness: 0.6 }),
    packDark: M(0x7a4416, { roughness: 0.7 }),
    metal: M(0xc9d2dc, { roughness: 0.25, metalness: 0.85 }),
    handle: M(0x7a4a26, { roughness: 0.7 }),
    shield: keep(new THREE.MeshStandardMaterial({ color: 0x7fd8ff, emissive: 0x2a9bff, emissiveIntensity: 0.8, transparent: true, opacity: 0.55, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false })),
    shieldRim: M(0xe8f8ff, { emissive: 0x6ac8ff, emissiveIntensity: 0.9 }),
  };
  const geos = [];
  const G = (g) => { geos.push(g); keep(g); return g; };
  const add = (parent, geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.set(sx, sy, sz);
    o.castShadow = true;
    parent.add(o);
    return o;
  };
  const cap = (r, len) => G(new THREE.CapsuleGeometry(r, len, 5, 12));
  const sph = (r) => G(new THREE.SphereGeometry(r, 20, 14));

  const root = new THREE.Group();
  const rig = new THREE.Group(); rig.position.y = 0.98; root.add(rig);
  // pelvis
  add(rig, cap(0.17, 0.12), mat.pants, 0, 0.02, 0, 0, 0, PI / 2, 1, 1, 0.75);
  add(rig, G(new THREE.CylinderGeometry(0.205, 0.205, 0.07, 18)), mat.sole, 0, 0.12, 0, 0, 0, 0, 1, 1, 0.78);
  const buckle = add(rig, G(new THREE.BoxGeometry(0.08, 0.06, 0.03)), mat.metal, 0, 0.12, -0.16);
  void buckle;
  // spine + torso
  const spine = new THREE.Group(); spine.position.y = 0.12; rig.add(spine);
  const torsoGeo = G(lathe([[0.001, 0], [0.2, 0.0], [0.205, 0.08], [0.215, 0.2], [0.245, 0.36], [0.235, 0.46], [0.17, 0.52], [0.07, 0.56], [0.001, 0.565]]));
  add(spine, torsoGeo, mat.jacket, 0, 0, 0, 0, 0, 0, 1, 1, 0.74);
  // open jacket: shirt panel at the front + collar + stripe
  add(spine, G(new THREE.CapsuleGeometry(0.09, 0.3, 4, 10)), mat.shirt, 0, 0.3, -0.135, 0.1, 0, 0, 1, 1, 0.35);
  add(spine, G(new THREE.TorusGeometry(0.11, 0.035, 8, 18)), mat.jacketDark, 0, 0.53, 0, PI / 2, 0, 0, 1, 0.8, 1);
  for (const s of [-1, 1]) add(spine, G(new THREE.BoxGeometry(0.04, 0.42, 0.02)), mat.accent, s * 0.105, 0.28, -0.16, 0.1, 0, s * 0.05);
  // backpack
  const pack = new THREE.Group(); pack.position.set(0, 0.3, 0.2); spine.add(pack);
  add(pack, G(new THREE.CapsuleGeometry(0.15, 0.2, 5, 12)), mat.pack, 0, 0, 0.02, 0, 0, 0, 1.25, 1, 0.75);
  add(pack, G(new THREE.CapsuleGeometry(0.11, 0.06, 4, 10)), mat.packDark, 0, -0.1, 0.13, 0, 0, PI / 2, 1, 1.2, 0.6);
  add(pack, G(new THREE.TorusGeometry(0.17, 0.03, 6, 14, PI)), mat.packDark, 0, 0.12, 0.03, 0, 0, 0, 1, 0.7, 1);
  for (const s of [-1, 1]) add(spine, G(new THREE.BoxGeometry(0.05, 0.36, 0.03)), mat.packDark, s * 0.13, 0.33, -0.165, 0.12, 0, 0);
  // neck + head
  add(spine, cap(0.065, 0.06), mat.skin, 0, 0.6, 0);
  const head = new THREE.Group(); head.position.set(0, 0.76, -0.01); spine.add(head);
  add(head, sph(0.165), mat.skin, 0, 0, 0, 0, 0, 0, 0.95, 1.05, 1);
  add(head, sph(0.12), mat.skin, 0, -0.07, -0.04, 0, 0, 0, 1, 0.8, 1); // jaw
  for (const s of [-1, 1]) {
    add(head, sph(0.028), mat.eye, s * 0.058, 0.015, -0.148, 0, 0, 0, 0.9, 1.3, 0.6);
    add(head, sph(0.009), mat.white, s * 0.052, 0.03, -0.163);
    add(head, G(new THREE.BoxGeometry(0.06, 0.014, 0.02)), mat.hair, s * 0.06, 0.07, -0.152, 0, 0, s * -0.12);
    add(head, sph(0.035), mat.skin, s * 0.16, -0.005, 0.0, 0, 0, 0, 0.5, 1, 0.8); // ears
  }
  add(head, sph(0.024), mat.skin, 0, -0.03, -0.17);
  // hair: cap + swoopy fringe
  add(head, G(new THREE.SphereGeometry(0.178, 20, 12, 0, PI * 2, 0, PI * 0.56)), mat.hair, 0, 0.012, 0.012, -0.18, 0, 0, 1, 1.05, 1.06);
  add(head, G(new THREE.CapsuleGeometry(0.06, 0.12, 4, 8)), mat.hair, 0.03, 0.12, -0.13, 0.3, 0, 1.25, 1, 1, 0.7);
  add(head, G(new THREE.ConeGeometry(0.07, 0.16, 8)), mat.hair, -0.08, 0.16, -0.05, -0.5, 0, 0.6);
  add(head, G(new THREE.ConeGeometry(0.06, 0.14, 8)), mat.hair, 0.06, 0.17, 0.03, -0.9, 0, -0.4);

  // arms (shoulder pivots); arm hangs along -Y
  function arm(side) {
    const sh = new THREE.Group(); sh.position.set(side * 0.25, 0.44, 0); spine.add(sh);
    add(sh, sph(0.085), mat.jacket, 0, 0, 0);
    add(sh, cap(0.068, 0.2), mat.jacket, 0, -0.14, 0);
    const el = new THREE.Group(); el.position.y = -0.29; sh.add(el);
    add(el, cap(0.058, 0.18), mat.skin, 0, -0.12, 0);
    add(el, G(new THREE.CylinderGeometry(0.068, 0.068, 0.07, 12)), mat.accent, 0, -0.04, 0);
    const hand = new THREE.Group(); hand.position.y = -0.26; el.add(hand);
    add(hand, sph(0.072), mat.glove, 0, -0.02, 0, 0, 0, 0, 0.9, 1.1, 1);
    add(hand, cap(0.025, 0.04), mat.glove, side * -0.06, 0.0, -0.03, 0.4, 0, side * 0.6);
    sh.rotation.z = side * 0.12;
    return { sh, el, hand };
  }
  const armL = arm(-1), armR = arm(1);
  // legs (hip pivots)
  function leg(side) {
    const hip = new THREE.Group(); hip.position.set(side * 0.11, 0, 0); rig.add(hip);
    add(hip, cap(0.098, 0.3), mat.pants, 0, -0.22, 0);
    const knee = new THREE.Group(); knee.position.y = -0.44; hip.add(knee);
    add(knee, cap(0.082, 0.3), mat.pants, 0, -0.2, 0);
    const foot = new THREE.Group(); foot.position.y = -0.43; knee.add(foot);
    add(foot, cap(0.085, 0.14), mat.shoe, 0, -0.02, -0.06, PI / 2, 0, 0, 1.05, 1, 0.85);
    add(foot, G(new THREE.BoxGeometry(0.17, 0.04, 0.32)), mat.sole, 0, -0.09, -0.06);
    add(foot, G(new THREE.BoxGeometry(0.1, 0.03, 0.12)), mat.accent, side * 0.07, -0.01, -0.05, 0, 0, 0);
    return { hip, knee, foot };
  }
  const legL = leg(-1), legR = leg(1);

  // pickaxe (held in right hand; handle along -Z when the hand is level)
  const axe = new THREE.Group(); armR.hand.add(axe);
  axe.position.set(0, -0.03, 0);
  add(axe, G(new THREE.CylinderGeometry(0.025, 0.03, 0.95, 8)), mat.handle, 0, 0, -0.3, PI / 2, 0, 0);
  add(axe, G(new THREE.CylinderGeometry(0.036, 0.036, 0.12, 8)), mat.accent, 0, 0, 0.05, PI / 2, 0, 0);
  const headAxe = new THREE.Group(); headAxe.position.set(0, 0, -0.72); axe.add(headAxe);
  add(headAxe, G(new THREE.TorusGeometry(0.26, 0.04, 6, 18, PI * 0.85)), mat.metal, 0, -0.17, 0, 0, PI / 2, PI / 2 + PI * 0.075, 1, 1, 1.4);
  add(headAxe, G(new THREE.BoxGeometry(0.09, 0.09, 0.12)), mat.accent, 0, 0, 0);
  // energy shield on left forearm
  const shield = new THREE.Group(); spine.add(shield);
  shield.position.set(-0.08, 0.38, -0.5);
  add(shield, G(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 32)), mat.shield, 0, 0, 0, PI / 2, 0, 0);
  add(shield, G(new THREE.TorusGeometry(0.42, 0.028, 6, 32)), mat.shieldRim, 0, 0, 0);
  shield.visible = false;

  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });

  let phase = 0, blend = 0, idleT = 0;
  const st = { landT: 0 };
  function pose(dt, s) {
    // s: {speed 0..1, ground, vy, roll 0..1|-1, atk:{kind,p}|null, block, aim, t}
    idleT += dt;
    blend = lerp(blend, s.speed, Math.min(1, dt * 10));
    phase += dt * (4 + 7 * blend) * (s.speed > 0.05 ? 1 : 0.0);
    const sp = blend;
    const sin = Math.sin(phase), cos = Math.cos(phase);
    // defaults (idle breathing)
    const br = Math.sin(idleT * 2.2) * 0.02;
    let hipL = sin * 0.85 * sp, hipR = -sin * 0.85 * sp;
    let kneeL = -(Math.max(0, -Math.sin(phase - 0.6)) * 1.25 + 0.08) * sp - 0.05;
    let kneeR = -(Math.max(0, Math.sin(phase - 0.6)) * 1.25 + 0.08) * sp - 0.05;
    let footL = 0, footR = 0;
    let shL = -hipL * 0.85, shR = -hipR * 0.85;
    let elL = 0.35 + 0.5 * sp, elR = 0.35 + 0.5 * sp;
    let shLz = -0.12 - br, shRz = 0.12 + br;
    let spX = -0.22 * sp + br * 0.5, spY = sin * 0.12 * sp, spZ = 0;
    let rigY = 0.98 + Math.abs(cos) * 0.06 * sp - 0.03 * sp;
    let headX = 0.1 * sp, headY = -spY * 0.8;
    let handR = -1.35, handL = 0;
    if (!s.ground) {
      const up = s.vy > 0 ? 1 : 0.6;
      hipL = 0.9 * up; hipR = -0.25; kneeL = -1.2 * up; kneeR = -0.7;
      shL = -0.4; shR = 0.3; shLz = -0.9; shRz = 0.7; elL = 0.6; elR = 0.6;
      spX = -0.12; spY = 0; rigY = 0.98;
    }
    if (s.landT > 0) { const k = s.landT / 0.18; rigY -= 0.12 * k; kneeL -= 0.5 * k; kneeR -= 0.5 * k; hipL += 0.3 * k; hipR += 0.3 * k; }
    if (s.block) { shL = 1.35; elL = 1.4; shLz = 0.25; spY = 0.15; handL = 0; }
    if (s.aim) { shR = 1.5; elR = 0.05; shRz = 0.15; handR = -1.45; shL = 1.2; elL = 0.6; shLz = 0.55; spY = -0.25; headY = 0.2; }
    if (s.atk) {
      const p = s.atk.p;
      if (s.atk.kind === 'light') {
        // raise then chop down
        const a = p < 0.35 ? ease(p / 0.35) : 1 - ease((p - 0.35) / 0.65);
        shR = lerp(0.2, 2.9, a) - (p > 0.35 ? 0.4 * Math.sin((p - 0.35) / 0.65 * PI) : 0);
        elR = lerp(0.2, 0.5, a); shRz = 0.1; handR = lerp(-0.2, 0.3, a);
        spX = lerp(0.1, -0.35, p > 0.35 ? ease((p - 0.35) / 0.65) : 0) - 0.05;
        spY = lerp(-0.2, 0.25, p);
      } else {
        const a = p < 0.6 ? ease(p / 0.6) : 1 - ease((p - 0.6) / 0.4);
        shR = lerp(0.1, 3.1, a); elR = lerp(0.2, 0.7, a); handR = lerp(0.1, 0.6, a);
        shL = lerp(0.1, 2.6, a); elL = 0.8; shLz = 0.4 * a;
        spX = p < 0.6 ? 0.25 * a : lerp(-0.5, 0.25, a);
        spY = 0;
        rigY = 0.98 - (p > 0.6 ? 0.15 * (1 - a) : 0);
        kneeL = -0.4 * (p > 0.6 ? 1 - a : a) - 0.1; kneeR = kneeL; hipL = -kneeL * 0.5; hipR = hipL;
      }
    }
    // apply
    legL.hip.rotation.x = hipL; legR.hip.rotation.x = hipR;
    legL.knee.rotation.x = kneeL; legR.knee.rotation.x = kneeR;
    legL.foot.rotation.x = footL - kneeL * 0.25 - hipL * 0.1; legR.foot.rotation.x = footR - kneeR * 0.25 - hipR * 0.1;
    armL.sh.rotation.x = shL; armR.sh.rotation.x = shR;
    armL.sh.rotation.z = shLz; armR.sh.rotation.z = shRz;
    armL.el.rotation.x = elL; armR.el.rotation.x = elR;
    armR.hand.rotation.x = handR; armL.hand.rotation.x = handL;
    spine.rotation.set(spX, spY, spZ);
    head.rotation.set(-spX * 0.6 + headX * -0.5, headY, 0);
    if (s.roll >= 0) {
      const r = s.roll;
      rig.rotation.x = -r * PI * 2;
      rig.position.y = 0.55 + Math.sin(r * PI) * 0.1;
      legL.hip.rotation.x = legR.hip.rotation.x = 1.6; legL.knee.rotation.x = legR.knee.rotation.x = -2.1;
      armL.sh.rotation.x = armR.sh.rotation.x = 1.4; armL.el.rotation.x = armR.el.rotation.x = 1.4;
      spine.rotation.x = -0.7;
    } else { rig.rotation.x = 0; rig.position.y = rigY; }
    shield.visible = !!s.block;
    if (s.block) shield.rotation.set(0, 0, idleT * 2);
  }

  return { root, rig, meshes, pose, armR, axe, st, setVisible(v) { root.visible = v; } };
}

// ---------- slimes ----------
export function createSlimeKit(W) {
  const keep = W.keep;
  const body = keep(new THREE.SphereGeometry(1, 28, 18));
  {
    const p = body.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i);
      const x = p.getX(i), z = p.getZ(i);
      if (y < 0) y *= 0.35;
      const k = 1 + (y < 0.1 ? 0.12 * (1 - Math.abs(y) * 3) : 0);
      p.setXYZ(i, x * k, y + 0.35, z * k);
    }
    body.computeVertexNormals();
  }
  const eyeW = keep(new THREE.SphereGeometry(0.2, 16, 12));
  const eyeP = keep(new THREE.SphereGeometry(0.11, 12, 10));
  const eyeH = keep(new THREE.SphereGeometry(0.04, 8, 6));
  const leaf = keep(new THREE.ConeGeometry(0.12, 0.45, 6));
  const crownG = keep(new THREE.CylinderGeometry(0.35, 0.3, 0.25, 6, 1, true));
  const mWhite = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }));
  const mBlack = keep(new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.15 }));
  const mLeaf = keep(new THREE.MeshStandardMaterial({ color: 0x3fae2a, roughness: 0.6 }));
  const mGold = keep(new THREE.MeshStandardMaterial({ color: 0xffc83a, roughness: 0.3, metalness: 0.8, side: THREE.DoubleSide }));
  // eyes merged into one vertex-coloured mesh (1 draw call per slime face)
  const faceGeo = (() => {
    const parts = [];
    const col = (g, hex) => { const c = new THREE.Color(hex); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    for (const s of [-1, 1]) {
      parts.push(col(eyeW.clone().scale(1, 1.2, 0.6).translate(s * 0.3, 0.75, -0.8), 0xffffff));
      parts.push(col(eyeP.clone().scale(1, 1.25, 0.5).translate(s * 0.3, 0.73, -0.92), 0x15161a));
      parts.push(col(eyeH.clone().translate(s * 0.3 + 0.04, 0.8, -0.98), 0xffffff));
    }
    const mouth = new THREE.TorusGeometry(0.12, 0.03, 6, 12, Math.PI).rotateZ(Math.PI).translate(0, 0.5, -0.9);
    parts.push(col(mouth, 0x15161a));
    return keep(mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }), false));
  })();
  const mFace = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2 }));
  void mWhite; void mBlack;
  return function make(color, big, kind) {
    const g = new THREE.Group();
    const m = keep(new THREE.MeshStandardMaterial({ color, roughness: 0.18, metalness: 0, emissive: color, emissiveIntensity: 0.12, envMapIntensity: 1.4 }));
    const blob = new THREE.Mesh(body, m);
    blob.castShadow = true;
    const holder = new THREE.Group(); g.add(holder); holder.add(blob);
    const face = new THREE.Mesh(faceGeo, mFace); holder.add(face);
    if (kind === 'spit') {
      for (const s of [-1, 1]) { const l = new THREE.Mesh(leaf, mBlack); l.position.set(s * 0.45, 1.25, 0); l.rotation.z = -s * 0.5; holder.add(l); }
    } else {
      const l = new THREE.Mesh(leaf, mLeaf); l.position.set(0.1, 1.35, 0); l.rotation.z = -0.5; l.scale.set(1.2, 1, 0.4); holder.add(l);
    }
    if (big > 1.2) { const c = new THREE.Mesh(crownG, mGold); c.position.set(0, 1.42, 0); holder.add(c); }
    return { g, holder, blob, mat: m };
  };
}

export function heartGeo() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.35);
  s.bezierCurveTo(-0.1, -0.22, -0.42, -0.05, -0.38, 0.17);
  s.bezierCurveTo(-0.34, 0.38, -0.08, 0.4, 0, 0.2);
  s.bezierCurveTo(0.08, 0.4, 0.34, 0.38, 0.38, 0.17);
  s.bezierCurveTo(0.42, -0.05, 0.1, -0.22, 0, -0.35);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 3, curveSegments: 10 });
  g.center();
  return g;
}
export { lerp, clamp };
