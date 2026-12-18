// Real-time 3D DualSense model (hero visual for lessons).
// Proportions traced from a dimensioned front view (160 x 106 mm). 1 unit = 100 mm.
// Front face plane is z = 0, the controller faces +Z (towards the viewer).
import * as THREE from 'three';

const OUTLINE = {"body":[-0.391,0.4905,-0.395,0.5126,-0.4,0.5224,-0.4213,0.5277,-0.4549,0.5303,-0.4994,0.5269,-0.5322,0.519,-0.5633,0.5062,-0.5924,0.4894,-0.6006,0.4821,-0.6048,0.4599,-0.6126,0.4546,-0.6232,0.4518,-0.6322,0.4451,-0.6387,0.4361,-0.6843,0.3336,-0.7277,0.2182,-0.7622,0.0997,-0.7801,0.0118,-0.788,-0.0437,-0.7952,-0.1218,-0.7992,-0.1888,-0.7997,-0.2451,-0.7947,-0.3232,-0.7874,-0.3675,-0.7762,-0.4109,-0.7541,-0.4622,-0.7409,-0.4804,-0.7244,-0.4958,-0.6947,-0.5112,-0.6515,-0.5235,-0.6073,-0.5294,-0.5849,-0.5283,-0.5748,-0.5235,-0.5611,-0.5062,-0.5328,-0.4451,-0.4944,-0.3518,-0.4563,-0.2462,-0.442,-0.216,-0.4297,-0.1972,-0.414,-0.181,-0.3958,-0.1683,-0.3748,-0.1602,-0.3417,-0.1552,-0.3081,-0.1546,-0.1176,-0.1625,0.0619,-0.163,0.1739,-0.1611,0.3308,-0.1546,0.3641,-0.158,0.3958,-0.1686,0.4221,-0.1894,0.4361,-0.207,0.4471,-0.2266,0.4902,-0.342,0.5325,-0.4457,0.5608,-0.5067,0.5748,-0.5241,0.5852,-0.5283,0.5964,-0.5294,0.6409,-0.5255,0.6843,-0.5148,0.7151,-0.5014,0.7331,-0.488,0.7476,-0.4711,0.7639,-0.4417,0.7759,-0.4101,0.7846,-0.3776,0.7941,-0.3224,0.7986,-0.2667,0.7992,-0.2106,0.7969,-0.1546,0.7885,-0.0541,0.7812,0.0017,0.7711,0.0569,0.7406,0.1762,0.7196,0.2401,0.6877,0.3238,0.6378,0.4367,0.6311,0.4457,0.6221,0.4521,0.6112,0.4546,0.6042,0.4608,0.5997,0.4826,0.5913,0.4899,0.5619,0.5064,0.5308,0.5193,0.4983,0.5269,0.4535,0.5303,0.4199,0.5277,0.3989,0.5218,0.3941,0.5118,0.3896,0.4905,0.3784,0.4891,0.3675,0.4891,0.2902,0.502,0.2011,0.5118,0.1227,0.5162,-0.0006,0.5182,-0.1801,0.5134,-0.3137,0.4989,-0.3689,0.4891,-0.391,0.4905],"touchpad":[0.2888,0.3104,0.3171,0.4647,0.3174,0.4759,0.3132,0.4863,0.305,0.4938,0.295,0.4986,0.2731,0.5039,0.2062,0.5115,0.1613,0.5146,0.0378,0.5179,-0.1305,0.516,-0.209,0.5112,-0.2647,0.505,-0.2975,0.4978,-0.3073,0.4927,-0.3148,0.4846,-0.3179,0.4739,-0.3115,0.4297,-0.281,0.2641,-0.2709,0.2319,-0.2611,0.2118,-0.2468,0.1944,-0.2283,0.1821,-0.2067,0.1759,-0.1619,0.1725,0.1636,0.1725,0.1972,0.1745,0.219,0.179,0.2392,0.1888,0.2479,0.1958,0.2616,0.2134,0.2711,0.2339,0.2779,0.2552,0.2888,0.3104],"panel":[-0.2972,0.2092,-0.3025,0.1874,-0.3134,0.1681,-0.3966,0.0625,-0.4283,0.016,-0.4737,-0.0613,-0.5146,-0.1412,-0.5513,-0.223,-0.5868,-0.3171,-0.6333,-0.4552,-0.6462,-0.4863,-0.6591,-0.5045,-0.6681,-0.5112,-0.6787,-0.514,-0.6899,-0.5132,-0.6017,-0.5297,-0.5796,-0.5263,-0.5706,-0.5199,-0.5585,-0.5011,-0.5395,-0.4605,-0.4966,-0.3571,-0.4541,-0.2415,-0.4448,-0.221,-0.4331,-0.202,-0.4101,-0.1776,-0.391,-0.1658,-0.3585,-0.1569,-0.3252,-0.1546,-0.1796,-0.1611,-0.0675,-0.163,0.1342,-0.1622,0.3246,-0.1546,0.358,-0.1569,0.3798,-0.1619,0.4003,-0.1711,0.4179,-0.1849,0.4325,-0.202,0.4443,-0.221,0.5213,-0.4193,0.5577,-0.5011,0.57,-0.5199,0.579,-0.5263,0.5899,-0.5291,0.6123,-0.5291,0.6894,-0.5132,0.6782,-0.514,0.6672,-0.5112,0.6583,-0.5045,0.6457,-0.4863,0.6328,-0.4552,0.5899,-0.3277,0.5507,-0.223,0.5188,-0.1513,0.4731,-0.0613,0.4154,0.0347,0.3759,0.0894,0.3129,0.1681,0.302,0.1874,0.3022,0.286,0.2933,0.242,0.2826,0.2098,0.2725,0.1899,0.2585,0.1723,0.2401,0.1597,0.2188,0.1524,0.1964,0.1493,0.1515,0.1482,-0.1633,0.1482,-0.1969,0.1493,-0.2303,0.1555,-0.2504,0.1653,-0.2591,0.1723,-0.2731,0.1899,-0.2832,0.2098,-0.2908,0.2311,-0.3031,0.286]};

const S = 357; // drawing units per model unit
const P = (px, py) => [(px - 353.5) / S, -(py - 237) / S];
const ACCENT = 0x3b82f6;
const GLYPH_COLORS = { triangle: '#5fd0a8', circle: '#ef6b6b', cross: '#7aa7e8', square: '#e48ed1' };

function shapeFrom(arr) {
  const s = new THREE.Shape();
  s.moveTo(arr[0], arr[1]);
  for (let i = 2; i < arr.length; i += 2) s.lineTo(arr[i], arr[i + 1]);
  s.closePath();
  return s;
}
function pill(w, h) {
  const r = Math.min(w, h) / 2, s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5, false);
  return s;
}
function glyphTexture(name) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = GLYPH_COLORS[name]; g.lineWidth = 11; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  if (name === 'cross') { g.moveTo(38, 38); g.lineTo(90, 90); g.moveTo(90, 38); g.lineTo(38, 90); }
  else if (name === 'circle') g.arc(64, 64, 29, 0, Math.PI * 2);
  else if (name === 'square') g.rect(37, 37, 54, 54);
  else { g.moveTo(64, 32); g.lineTo(95, 86); g.lineTo(33, 86); g.closePath(); }
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function psLogoTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  // "P": slanted stem + bowl
  g.beginPath(); g.moveTo(50, 12); g.lineTo(68, 18); g.lineTo(68, 104); g.lineTo(50, 98); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(68, 18); g.bezierCurveTo(112, 30, 108, 72, 80, 66); g.lineTo(80, 50);
  g.bezierCurveTo(90, 52, 90, 36, 68, 32); g.closePath(); g.fill();
  // "S": two flat swooshes
  g.lineCap = 'round'; g.strokeStyle = '#fff'; g.lineWidth = 11;
  g.beginPath(); g.moveTo(10, 90); g.quadraticCurveTo(22, 76, 46, 80); g.stroke();
  g.beginPath(); g.moveTo(74, 98); g.quadraticCurveTo(110, 92, 120, 82); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createController3D(container, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio || 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7f8796, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-1.5, 2.5, 3); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.8); fill.position.set(2.5, 0.4, 2); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 1.4); rim.position.set(0, 2, -3); scene.add(rim);

  const disposables = [];
  const track = (x) => { disposables.push(x); return x; };
  const std = (color, rough = 0.5, metal = 0) => track(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));

  const WHITE = std(0xf1f2f4, 0.5), BLACK = std(0x1b1c20, 0.42), BTN = 0x2a2b31;

  const model = new THREE.Group();   // eased rotation
  scene.add(model);

  // ---- shell ----
  const shellGeo = track(new THREE.ExtrudeGeometry(shapeFrom(OUTLINE.body), {
    depth: 0.26, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelOffset: -0.035, bevelSegments: 4, curveSegments: 4,
  }));
  shellGeo.translate(0, 0, -0.31);
  model.add(new THREE.Mesh(shellGeo, WHITE));

  // black centre section (runs from the touchpad down the inner sides of both grips)
  const panelGeo = track(new THREE.ExtrudeGeometry(shapeFrom(OUTLINE.panel), {
    depth: 0.004, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1,
  }));
  model.add(new THREE.Mesh(panelGeo, BLACK));

  // grip lobes at the back (grips angle backwards as they go down)
  const sphere = track(new THREE.SphereGeometry(1, 24, 16));
  [-1, 1].forEach((sd) => {
    const m = new THREE.Mesh(sphere, WHITE);
    m.position.set(sd * 0.58, -0.2, -0.27);
    m.scale.set(0.12, 0.28, 0.16);
    m.rotation.set(0.45, 0, sd * 0.28);
    model.add(m);
  });

  // ---- controls registry ----
  const controls = {}; // name -> {obj, mats:[], base:{}}
  function reg(name, obj, mats) {
    controls[name] = { obj, mats, rest: obj.position.clone(), restRot: obj.rotation.clone() };
    return obj;
  }
  function own(color, rough = 0.45) { return std(color, rough); }

  // touchpad
  const tpMat = own(0x17181b, 0.6);
  const tpGeo = track(new THREE.ExtrudeGeometry(shapeFrom(OUTLINE.touchpad), { depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }));
  const touchpad = new THREE.Mesh(tpGeo, tpMat);
  touchpad.position.z = 0.004;
  model.add(reg('touchpad', touchpad, [tpMat]));
  const dotGeo = track(new THREE.CircleGeometry(0.018, 20));
  const dotMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }));
  const touchDots = [0, 1].map(() => { const d = new THREE.Mesh(dotGeo, dotMat); d.visible = false; touchpad.add(d); return d; });

  // light bar: strips along both lower sides of the touchpad
  const lightMat = track(new THREE.MeshBasicMaterial({ color: 0x2f6bff }));
  [-1, 1].forEach((sd) => {
    const pts = [[245, 72], [249, 100], [254, 130], [258, 150], [266, 166], [278, 176]].map(([x, y]) => {
      const px = sd < 0 ? x - 6 : 707 - x + 6; const [X, Y] = P(px, y + 2); return new THREE.Vector3(X, Y, 0.008);
    });
    const tube = track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0055, 6, false));
    model.add(new THREE.Mesh(tube, lightMat));
  });

  // face buttons
  const btnGeo = track(new THREE.CylinderGeometry(0.052, 0.052, 0.03, 32));
  btnGeo.rotateX(Math.PI / 2);
  const decalGeo = track(new THREE.CircleGeometry(0.05, 32));
  const face = { triangle: [531, 114], circle: [573, 156], cross: [531, 198], square: [489, 156] };
  for (const [name, [px, py]] of Object.entries(face)) {
    const m = own(BTN, 0.35);
    const b = new THREE.Mesh(btnGeo, m);
    const [x, y] = P(px, py);
    b.position.set(x, y, 0.014);
    const tex = track(glyphTexture(name));
    const dm = track(new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    const d = new THREE.Mesh(decalGeo, dm);
    d.position.z = 0.0155;
    b.add(d);
    model.add(reg(name, b, [m]));
  }

  // D-pad: four separate arrow pieces pointing at the centre
  const arm = new THREE.Shape();
  arm.moveTo(0, 0.02); arm.lineTo(0.04, 0.055); arm.lineTo(0.04, 0.108);
  arm.quadraticCurveTo(0.04, 0.126, 0.022, 0.126); arm.lineTo(-0.022, 0.126);
  arm.quadraticCurveTo(-0.04, 0.126, -0.04, 0.108); arm.lineTo(-0.04, 0.055); arm.closePath();
  const armGeo = track(new THREE.ExtrudeGeometry(arm, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 2 }));
  const [dcx, dcy] = P(175, 155);
  [['up', 0], ['left', Math.PI / 2], ['down', Math.PI], ['right', -Math.PI / 2]].forEach(([name, rot]) => {
    const m = own(BTN, 0.35);
    const g = new THREE.Mesh(armGeo, m);
    g.position.set(dcx, dcy, 0.002);
    g.rotation.z = rot;
    model.add(reg(name, g, [m]));
  });

  // sticks
  const wellGeo = track(new THREE.TorusGeometry(0.088, 0.012, 10, 40));
  const stemGeo = track(new THREE.CylinderGeometry(0.036, 0.042, 0.11, 20)); stemGeo.rotateX(Math.PI / 2);
  const capGeo = track(new THREE.CylinderGeometry(0.066, 0.064, 0.024, 36)); capGeo.rotateX(Math.PI / 2);
  const rimGeo = track(new THREE.TorusGeometry(0.058, 0.008, 8, 36));
  const dishGeo = track(new THREE.CircleGeometry(0.056, 36));
  const sticks = {};
  [['l3', 262], ['r3', 445]].forEach(([name, px]) => {
    const [x, y] = P(px, 234);
    const well = new THREE.Mesh(wellGeo, BLACK);
    well.position.set(x, y, 0.006);
    model.add(well);
    const piv = new THREE.Group();
    piv.position.set(x, y, -0.03);
    const m = own(0x222328, 0.7);
    const stem = new THREE.Mesh(stemGeo, BLACK); stem.position.z = 0.06; piv.add(stem);
    const cap = new THREE.Mesh(capGeo, m); cap.position.z = 0.125; piv.add(cap);
    const rimM = new THREE.Mesh(rimGeo, m); rimM.position.z = 0.137; piv.add(rimM);
    const dish = new THREE.Mesh(dishGeo, m); dish.position.z = 0.131; piv.add(dish);
    model.add(reg(name, piv, [m]));
    sticks[name] = piv;
  });

  // PS button (logo shaped)
  const psMat = track(new THREE.MeshStandardMaterial({ color: 0x1f2024, roughness: 0.3, map: track(psLogoTexture()), alphaTest: 0.5, transparent: false }));
  psMat.color.set(0x2a2b30);
  const psGeo = track(new THREE.PlaneGeometry(0.085, 0.085));
  const ps = new THREE.Mesh(psGeo, psMat);
  const [psx, psy] = P(352, 231);
  ps.position.set(psx, psy, 0.012);
  model.add(reg('ps', ps, [psMat]));
  // logo on a black panel reads dark; light it a touch so it is visible like the real glossy logo
  psMat.emissive.set(0x3a3b40);
  psMat.userData.baseEmissive = psMat.emissive.clone();

  // mute, create, options pills
  const pillGeo = (w, h, d) => track(new THREE.ExtrudeGeometry(pill(w, h), { depth: d, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 }));
  const muteM = own(0x2a2b30, 0.35);
  const mute = new THREE.Mesh(pillGeo(0.078, 0.022, 0.006), muteM);
  const [mx, my] = P(354, 265); mute.position.set(mx, my, 0.004);
  model.add(reg('mute', mute, [muteM]));
  const smallPill = pillGeo(0.07, 0.03, 0.01);
  [['create', 220, 94, -0.32], ['options', 487, 94, 0.32]].forEach(([name, px, py, rot]) => {
    const m = own(BTN, 0.35);
    const o = new THREE.Mesh(smallPill, m);
    const [x, y] = P(px, py);
    o.position.set(x, y, 0.004); o.rotation.z = Math.PI / 2 + rot;
    model.add(reg(name, o, [m]));
  });

  // speaker grille
  const holeGeo = track(new THREE.CircleGeometry(0.0095, 12));
  const holeMat = track(new THREE.MeshBasicMaterial({ color: 0x050506 }));
  [[332, 192], [343, 192], [354, 192], [365, 192], [376, 192], [337, 201], [348, 201], [359, 201], [370, 201]].forEach(([px, py]) => {
    const h = new THREE.Mesh(holeGeo, holeMat);
    const [x, y] = P(px, py); h.position.set(x, y, 0.0085);
    model.add(h);
  });

  // L1 / R1 bumpers on the top edge
  const bumperGeo = track(new THREE.ExtrudeGeometry(pill(0.2, 0.05), { depth: 0.17, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3 }));
  bumperGeo.translate(0, 0, -0.085);
  [['l1', -1], ['r1', 1]].forEach(([name, sd]) => {
    const m = own(BTN, 0.4);
    const b = new THREE.Mesh(bumperGeo, m);
    b.position.set(sd * 0.497, 0.5, -0.18);
    b.rotation.z = sd * -0.06;
    model.add(reg(name, b, [m]));
  });

  // L2 / R2 curved triggers behind the bumpers (profile from the side view)
  const prof = new THREE.Shape();
  prof.moveTo(-0.01, 0.03); prof.quadraticCurveTo(0.17, 0.04, 0.22, -0.16);
  prof.quadraticCurveTo(0.21, -0.2, 0.17, -0.18); prof.quadraticCurveTo(0.12, -0.02, -0.01, -0.02); prof.closePath();
  const trigGeo = track(new THREE.ExtrudeGeometry(prof, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 3, curveSegments: 12 }));
  trigGeo.translate(0, 0, -0.09);
  trigGeo.rotateY(Math.PI / 2);
  const triggers = {};
  [['l2', -1], ['r2', 1]].forEach(([name, sd]) => {
    const m = own(BTN, 0.4);
    const piv = new THREE.Group();
    piv.position.set(sd * 0.5, 0.53, -0.29);
    piv.rotation.z = sd * -0.06;
    piv.add(new THREE.Mesh(trigGeo, m));
    model.add(reg(name, piv, [m]));
    triggers[name] = piv;
  });

  // ---- state ----
  let pad = null;
  let highlighted = [];
  let t = 0;
  const VIEWS = {
    front: { x: 0, y: 0, float: 0 },
    top: { x: 1.0, y: 0, float: 0 },
    tilt: { x: 0.38, y: 0, float: 0 },
    angled: { x: 0.42, y: -0.5, float: 1 },
    back: { x: 0.5, y: Math.PI, float: 0 },
    left: { x: 0.2, y: -1.2, float: 0 },
    right: { x: 0.2, y: 1.2, float: 0 },
  };
  let view = VIEWS[opts.view] || VIEWS.angled;
  const rot = { x: view.x, y: view.y };
  model.rotation.set(rot.x, rot.y, 0);

  const accent = new THREE.Color(opts.accent != null ? opts.accent : ACCENT);
  const black = new THREE.Color(0x000000);
  const stickAlias = { ls: 'l3', rs: 'r3', touch: 'touchpad' };

  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const dist = Math.max(0.78 / tan, 1.0 / (tan * camera.aspect)) + 0.4;
    camera.position.set(0, 0, dist);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }
  resize();
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(container); }
  window.addEventListener('resize', resize);

  const down = (n) => { try { return !!(pad && pad.down && pad.down(n)); } catch (e) { return false; } };

  const api = {
    setState(p) { pad = p; },
    highlight(names) {
      highlighted = (names || []).map((n) => stickAlias[n] || n).filter((n) => controls[n]);
      for (const c of Object.values(controls)) for (const m of c.mats) m.emissive.copy(m.userData.baseEmissive || black);
      if (!highlighted.length) return;
      const top = ['l1', 'l2', 'r1', 'r2'], tilt = ['create', 'options', 'mute', 'ps'];
      if (highlighted.some((n) => top.includes(n))) view = VIEWS.top;
      else if (highlighted.every((n) => tilt.includes(n))) view = VIEWS.tilt;
      else view = VIEWS.front;
    },
    setLight(r, g, b) { lightMat.color.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace); },
    view(name) { if (VIEWS[name]) view = VIEWS[name]; },
    update(dt) {
      dt = Math.min(0.1, dt || 0.016);
      t += dt;
      // eased rotation towards the chosen view, with a slow float in the hero view
      const fx = view.float ? Math.sin(t * 0.7) * 0.05 : 0, fy = view.float ? Math.sin(t * 0.45) * 0.12 : 0;
      const k = 1 - Math.exp(-dt * 4);
      rot.x += (view.x + fx - rot.x) * k;
      rot.y += (view.y + fy - rot.y) * k;
      model.rotation.set(rot.x, rot.y, 0);
      model.position.y = view.float ? Math.sin(t * 0.9) * 0.015 : 0;

      // live mirror of the real controller
      const press = (name, dz) => {
        const c = controls[name];
        const target = c.rest.z + (down(name) ? dz : 0);
        c.obj.position.z += (target - c.obj.position.z) * 0.6;
      };
      ['cross', 'circle', 'square', 'triangle', 'up', 'down', 'left', 'right'].forEach((n) => press(n, -0.011));
      ['create', 'options', 'mute', 'ps'].forEach((n) => press(n, -0.004));
      press('touchpad', -0.004);
      ['l1', 'r1'].forEach((n) => {
        const c = controls[n];
        const target = c.rest.y + (down(n) ? -0.014 : 0);
        c.obj.position.y += (target - c.obj.position.y) * 0.6;
      });
      const l2v = pad ? Math.max(pad.l2v || 0, down('l2') ? 1 : 0) : 0;
      const r2v = pad ? Math.max(pad.r2v || 0, down('r2') ? 1 : 0) : 0;
      triggers.l2.rotation.x += (-l2v * 0.5 - triggers.l2.rotation.x) * 0.6;
      triggers.r2.rotation.x += (-r2v * 0.5 - triggers.r2.rotation.x) * 0.6;
      const tilt = 0.38;
      const st = (name, sx, sy) => {
        const p = sticks[name];
        p.rotation.x += ((sy || 0) * tilt - p.rotation.x) * 0.6;
        p.rotation.y += ((sx || 0) * tilt - p.rotation.y) * 0.6;
        const tz = controls[name].rest.z + (down(name) ? -0.016 : 0);
        p.position.z += (tz - p.position.z) * 0.6;
      };
      st('l3', pad && pad.lx, pad && pad.ly);
      st('r3', pad && pad.rx, pad && pad.ry);
      // touch points on the touchpad (x,y 0..1)
      for (let i = 0; i < 2; i++) {
        const tp = pad && pad.hasTouch && pad.touch && pad.touch[i];
        touchDots[i].visible = !!(tp && tp.active);
        if (tp && tp.active) { const [x, y] = P(250 + tp.x * 208, 60 + tp.y * 108); touchDots[i].position.set(x, y, 0.012); }
      }
      // pulsing accent on highlighted controls
      if (highlighted.length) {
        const a = 0.45 + 0.4 * Math.sin(t * 5);
        for (const n of highlighted) for (const m of controls[n].mats) m.emissive.copy(accent).multiplyScalar(a);
      }
      renderer.render(scene, camera);
    },
    destroy() {
      window.removeEventListener('resize', resize);
      if (ro) ro.disconnect();
      disposables.forEach((d) => { try { d.dispose(); } catch (e) { /* ignore */ } });
      scene.clear();
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch (e) { /* ignore */ }
      renderer.domElement.remove();
    },
  };
  return api;
}

export default createController3D;
