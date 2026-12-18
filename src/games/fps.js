// First-person game: a moody underground facility (concrete, hex tiles, hanging lamps) with a detailed weapon
// viewmodel. Teaches every DualSense control used in shooters. Enemies are sentry robots (no gore).
import { THREE, clamp, createBody, stepBody, canStand, lookDelta, curve, createHud, safePad, starsFrom } from './fps-kit.js';
import { createFacility } from './fps-world.js';
import { createViewModel } from './fps-gun.js';
import { createActors } from './fps-actors.js';

const LEVELS = [
  { name: 'Walk to the Markers', desc: 'Left stick walks. Walk to each glowing marker. Nothing can hurt you.' },
  { name: 'Look Around', desc: 'Right stick turns your head. Follow the markers around the warehouse.' },
  { name: 'Jump and Duck', desc: 'Cross jumps over barriers, Circle crouches under shutters.' },
  { name: 'Shooting Range', desc: 'L2 aims, R2 shoots. Hit every still target.' },
  { name: 'Moving Targets', desc: 'Targets slide around. Square reloads, Triangle swaps weapons.' },
  { name: 'Training Robots', desc: 'Slow robots fire slow orange balls. Step aside to dodge them.' },
  { name: 'The Arena', desc: 'A bigger arena with cover. Use supply boxes with R1 and throw with L1.' },
  { name: 'Real Game', desc: 'Normal-game speed. Everything you learned, all together.' },
];

const WEAPON_DEFS = [
  { name: 'SMG', mag: 30, auto: true, rate: 0.1, dmg: 1, reload: 1.8 },
  { name: 'Pistol', mag: 12, auto: false, rate: 0.18, dmg: 1, reload: 1.3 },
];

const STAND_EYE = 1.6, CROUCH_EYE = 0.85;

export default {
  id: 'fps',
  title: 'First-Person',
  icon: '🎯',
  blurb: 'See through your own eyes: walk, look, jump and aim like in shooter games.',
  levels: LEVELS,
  start(ctx, opts = {}) {
    const lesson = opts.mode === 'lesson';
    const levelIx = clamp(opts.level | 0, 0, LEVELS.length - 1);
    const capSec = opts.capSec || 240;
    const pad = ctx.pad;
    const sp = safePad(pad);
    const say = (t) => { try { ctx.coach && ctx.coach.say(t); } catch (e) { /* ignore */ } };
    const sfx = (n) => { try { ctx.sfx && ctx.sfx.play(n); } catch (e) { /* ignore */ } };
    const toast = (t) => { try { ctx.toast && ctx.toast(t); } catch (e) { /* ignore */ } };
    const aimAssist = () => (ctx.settings && ctx.settings.aimAssist != null ? ctx.settings.aimAssist : 0.6);
    const WEAPONS = WEAPON_DEFS.map((w) => Object.assign({}, w));

    const W = createFacility(ctx, { fov: 70, seed: 7 + levelIx * 13 + (lesson ? 101 : 0), fogDensity: !lesson && levelIx >= 5 ? 0.024 : 0.03 });
    const { scene, camera, S, P } = W;
    const hud = createHud(ctx);

    // ---------- player ----------
    const body = createBody(0, 0, 0, { radius: 0.4, height: 1.75 });
    let yaw = 0, pitch = 0, eye = STAND_EYE;
    let crouch = false, sprint = false;
    const vel = new THREE.Vector2();
    let health = 100, regenWait = 0;
    const spawn = new THREE.Vector3();
    let spawnYaw = 0;
    let armed = false;
    let weaponIx = 0;
    const ammo = WEAPONS.map((w) => w.mag);
    let reloadT = 0, fireCd = 0;
    let grenades = 2;
    let shots = 0, hits = 0, deaths = 0, hurtCount = 0;
    let stepSnd = 0;
    let fovNow = 70;
    let elapsed = 0;
    let finished = false, finishT = -1, finishResult = null;
    let didReload = false;

    // flashlight + muzzle flash light (constant light count; only intensities change, so no shader recompiles)
    const torch = new THREE.SpotLight(0xfff0d8, 0, 30, 0.5, 0.5, 1.4);
    torch.position.set(0.2, -0.2, 0);
    torch.target.position.set(0, 0, -5);
    camera.add(torch); camera.add(torch.target);
    let torchOn = false;
    const flashW = new THREE.PointLight(0xffa860, 0, 10, 2);
    scene.add(flashW);
    let flashWT = 0;

    // ---------- entities ----------
    const A = createActors(W);
    let rings = [];
    let ringIx = 0;
    let ringFrom = { x: 0, z: 0 };
    const targets = [];
    const drones = []; // sentry robots
    const orbs = [];
    const nades = [];
    const crates = [];
    const lookMarks = [];
    let droneCfg = { orbSpeed: 5, interval: 4, dmg: 10, speed: 1.5, hp: 3 };
    let arenaHalf = 40;

    function showRing() {
      const r = rings[ringIx];
      if (r) A.marker.show(r.x, r.z, ringFrom.x, ringFrom.z); else A.marker.hide();
    }
    function addRings(list) {
      rings = list.map(([x, z, y = 0]) => ({ x, y, z }));
      ringIx = 0;
      ringFrom = { x: body.pos.x, z: body.pos.z };
      showRing();
    }

    function addTarget(x, y, z, move = null, r = 0.6) {
      const a = A.target(x, y, z, r);
      const t = { g: a.g, a, x, y, z, r, hp: 1, alive: true, move, phase: Math.random() * 6 };
      targets.push(t);
      return t;
    }
    function faceTargetsTo(px, pz) {
      for (const t of targets) t.g.rotation.y = Math.atan2(px - t.x, pz - t.z);
    }

    function addDrone(x, z) {
      const a = A.robot(x, z);
      drones.push({ a, g: a.g, pos: a.g.position, hp: droneCfg.hp, alive: true, dying: 0, aim: 0, moving: 0,
        fireT: 2 + Math.random() * droneCfg.interval, goal: new THREE.Vector3(x, 0, z), face: 0 });
    }

    // supply box: dynamic (colour changes when used), collider + soft green glow
    const crateGeo = new THREE.BoxGeometry(1.1, 0.75, 0.75);
    const stripGeo = new THREE.BoxGeometry(0.7, 0.04, 0.12);
    const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.2, 0.8), toneMapped: false });
    const crateMats = [];
    function addCrate(x, z) {
      const mat = new THREE.MeshStandardMaterial({ map: W.T.crate, roughness: 0.8 });
      crateMats.push(mat);
      const L = W.bakeAt(x, 0.8, z, [0, 0, 0]);
      const base = new THREE.Color(0.55 * L[0] * 1.6 + 0.08, 0.95 * L[1] * 1.6 + 0.12, 0.5 * L[2] * 1.6 + 0.06);
      mat.color.copy(base);
      const g = new THREE.Group();
      const m = new THREE.Mesh(crateGeo, mat); m.position.y = 0.375;
      const strip = new THREE.Mesh(stripGeo, stripMat); strip.position.set(0, 0.77, 0);
      const glow = new THREE.Sprite(A.glowMat.clone());
      crateMats.push(glow.material);
      glow.material.color.setRGB(0.1, 0.6, 0.25); glow.scale.set(2.2, 1.2, 1); glow.position.y = 0.85;
      g.add(m, strip, glow);
      g.position.set(x, 0, z);
      scene.add(g);
      W.solid(x - 0.55, 0, z - 0.38, x + 0.55, 0.75, z + 0.38);
      crates.push({ g, m, mat, base, strip, glow, x, z, cd: 0 });
    }

    // keep marker routes free of furniture
    function clearRoute(pts, sx, sz) {
      let px = sx, pz = sz;
      for (const [x, z] of pts) {
        W.clear(Math.min(px, x) - 1.3, Math.min(pz, z) - 1.3, Math.max(px, x) + 1.3, Math.max(pz, z) + 1.3);
        px = x; pz = z;
      }
    }
    const door = (x0, z0, x1, z1, h = 2.9) => W.room(x0, z0, x1, z1, h, 'door');

    // ---------- legend ----------
    const LEG_MOVE = [['ls', 'Walk'], ['rs', 'Look'], ['cross', 'Jump'], ['circle', 'Crouch'], ['l3', 'Sprint']];
    const LEG_GUN = [['l2', 'Aim'], ['r2', 'Shoot'], ['square', 'Reload'], ['triangle', 'Swap weapon']];
    const LEG_MORE = [['l1', 'Throw'], ['r1', 'Open box'], ['r3', 'Melee'], ['up', 'Flashlight'], ['touchpad', 'Map']];

    // ---------- level building ----------
    function buildLevel(ix) {
      let legend = LEG_MOVE.slice(0, 2).concat([['touchpad', 'Map']]);
      let ringList = null;
      if (ix === 0) {
        // locker corridor → office hall → lab with the glowing exit
        const a = W.room(-4, -12, 4, 5, 3.4);
        door(-1, -13, 1, -12);
        const b = W.room(-9, -45, 10, -13, 4.6);
        door(-2, -46, 2, -45, 3);
        const c = W.room(-5, -58, 5, -46, 3.6);
        ringList = [[0, -10], [6, -20], [-4, -30], [3, -40], [0, -51]];
        clearRoute(ringList, 0, 3);
        W.clear(-2.5, -15, 2.5, -11); W.clear(-3, -48, 3, -43);
        S.exitDoor(0, -58, 0);
        W.dressRoom(a, { beams: false, lampSpacing: 5.5 }); W.dressRoom(b, { lampSpacing: 6.5 }); W.dressRoom(c, { beams: false, lampSpacing: 6 });
        W.furnish(a, 'corridor'); W.furnish(b, 'office'); W.furnish(c, 'lab');
        body.pos.set(0, 0, 3);
      } else if (ix === 1) {
        // warehouse hall with pillars; follow the markers in a loop
        const h = W.room(-19, -29, 21, 15, 5.2);
        ringList = [[0, -10], [10, -16], [16, -6], [10, 6], [-4, 10], [-14, 2], [-12, -14], [0, -24]];
        clearRoute(ringList, 0, 0);
        [[5, -4], [-6, 0], [12, 0], [-3, -18], [6, -10], [-8, 6]].forEach(([x, z]) => S.pillar(x, z, 5.2, 0.9));
        W.dressRoom(h, { lampSpacing: 7 });
        W.furnish(h, 'storage');
        P.crate(-15, -24, 0, 1.2); P.crate(-13.6, -24.3, 1, 1); P.crate(-15, -24, 0, 0.8, 1.2, true);
        P.barrel(17, 11); P.barrel(17.8, 10.4); P.barrel(16.6, 9.8, [0.45, 0.2, 0.15]);
        S.containerStack(17, -24, 0);
        S.exitDoor(1, -29, 0);
        body.pos.set(0, 0, 0);
      } else if (ix === 2) {
        legend = LEG_MOVE.concat([['touchpad', 'Map']]);
        const r = W.room(-5, -78, 6, 4, 4);
        W.clear(-3.2, -78, 3.6, 4);
        const course = [];
        let z = -8;
        for (let i = 0; i < 6; i++) {
          if (i % 2 === 0) S.jumpBarrier(-5, 6, z, 0.8); else S.shutter(-5, 6, z, 1.15, 4);
          W.clear(-5, z - 1.5, 6, z + 1.5);
          course.push([0.5, z - 4]);
          z -= 12;
        }
        ringList = course;
        S.exitDoor(0.5, -78, 0);
        W.dressRoom(r, { lampSpacing: 6, pilasters: false });
        W.furnish(r, 'corridor');
        body.pos.set(0.5, 0, 0);
      } else if (ix === 3 || ix === 4) {
        armed = true;
        legend = LEG_MOVE.slice(0, 2).concat(LEG_GUN, [['touchpad', 'Map']]);
        if (ix === 3) legend = legend.filter((l) => l[0] !== 'triangle');
        buildRange();
        if (ix === 3) {
          [[-6, 1.5, -10], [0, 1.5, -12], [6, 1.5, -10], [-9, 2, -20], [3, 1.2, -22], [9, 2.2, -24], [-4, 2.5, -32], [5, 1.8, -36]]
            .forEach(([x, y, z]) => addTarget(x, y, z, null, 0.7));
        } else {
          WEAPONS[0].mag = 12;
          ammo[0] = 12;
          for (let i = 0; i < 10; i++) {
            const z = -12 - i * 2.8, y = 1.2 + (i % 3) * 0.7, amp = 4 + (i % 3) * 2, x = ((i % 2) ? 1 : -1) * 4;
            W.add('dark', W.BOX, W.M4(x, 0.03, z, 0, amp * 2 + 1, 0.06, 0.14), { uv: 'box', uvs: 1 });
            addTarget(x, y, z, { amp, speed: 0.6 + i * 0.07 }, 0.6);
          }
        }
        faceTargetsTo(0, 6);
        body.pos.set(0, 0, 6);
      } else {
        armed = true;
        legend = LEG_MOVE.concat(LEG_GUN, LEG_MORE);
        const cfgs = {
          5: { n: 5, orbSpeed: 4.5, interval: 4.5, dmg: 10, speed: 1.0, hp: 2, half: 20 },
          6: { n: 9, orbSpeed: 7, interval: 3.2, dmg: 14, speed: 1.7, hp: 3, half: 26 },
          7: { n: 14, orbSpeed: 11, interval: 2.0, dmg: 20, speed: 2.6, hp: 3, half: 30 },
        };
        const c = cfgs[ix];
        droneCfg = c;
        arenaHalf = c.half;
        buildArena(c.half, ix);
        for (let i = 0; i < c.n; i++) {
          const a = (i / c.n) * Math.PI * 2;
          let x = Math.cos(a) * c.half * 0.55;
          const z = -Math.abs(Math.sin(a)) * c.half * 0.5 - 4 + Math.sin(a) * 3;
          x = clamp(x, -c.half + 3, c.half - 3);
          addDrone(x, z);
        }
        body.pos.set(0, 0, c.half - 3);
      }
      if (ringList) addRings(ringList);
      hud.setLegend(legend);
    }

    function buildRange() {
      const r = W.room(-14, -44, 14, 9, 5);
      W.clear(-14, -44, 14, 9);
      S.bench(-14, 14, 3);
      for (const x of [-3, 3]) S.laneDivider(x, 3.3, 8);
      S.berm(-14, 14, -42.6);
      for (let k = 1; k <= 4; k++) S.floorLine(-13.5, -k * 10, 13.5, -k * 10);
      W.dressRoom(r, { lampSpacing: 7, pilasters: false });
      P.sign(0, 4.0, -44, 0, 3, { w: 1.6 });
      P.lockers(-12.5, 8.5, 2, 3); P.lockers(12.5, 8.5, 2, 3);
      P.cabinet(-8, 8.6, 2); P.cabinet(8, 8.6, 2);
      P.poster(-6, 1.8, 9, 2, 0); P.poster(6, 1.8, 9, 2, 1);
      P.wallLamp(-14, 2.6, 5, 1); P.wallLamp(14, 2.6, 5, 3);
    }

    function buildArena(half, ix) {
      const r = W.room(-half, -half, half, half, 6);
      W.clear(-3, half - 8, 3, half);
      let s = 17 + ix;
      const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
      const nCover = ix === 5 ? 8 : 16;
      const placed = [];
      for (let i = 0; i < nCover * 3 && placed.length < nCover; i++) {
        const x = (rnd() * 2 - 1) * (half - 5), z = (rnd() * 2 - 1) * (half - 5);
        if (Math.hypot(x, z - half + 5) < 8) continue;
        if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 5)) continue;
        placed.push([x, z]);
        const k = rnd();
        if (k < 0.35) S.concreteBlock(x, z, 3.5, 1.2, 1);
        else if (k < 0.6) S.pillar(x, z, 6, 1.1);
        else if (k < 0.8) S.containerStack(x, z, rnd() < 0.5 ? 0 : 1);
        else { P.crate(x, z, 0, 1.1); P.crate(x + 1.2, z + 0.2, 0, 0.9); P.crate(x + 0.5, z, 0, 0.8, 1.1, true); }
        W.clear(x - 2, z - 2, x + 2, z + 2);
      }
      W.dressRoom(r, { lampSpacing: 8, drop: 1.8 });
      W.furnish(r, 'storage');
      S.exitDoor(0, -half, 0);
      addCrate(-4, half - 6); addCrate(4, half - 6);
      if (ix >= 6) { addCrate(-half + 3, 0); addCrate(half - 3, 0); }
    }

    // Lesson course: one long facility hall along -Z with stations.
    const lessonTower = { x: 7.6, y: 2.5, z: 0 };
    let beacon = null;
    function buildLesson() {
      const a = W.room(-8, -20, 8, 6, 3.6);
      const b = W.room(-8, -74, 8, -20, 4.6);
      W.clear(-5, -74, 5, 6);
      // alarm beacon on the right wall (look target)
      W.add('dark', W.BOX, W.M4(7.85, 2.5, 0, 0, 0.3, 0.5, 0.5), { uv: 'box', uvs: 1 });
      P.sign(8, 1.8, 0, 3, 1, { w: 1.0 });
      W.addLamp(7.2, 2.5, 0, { r: 1, g: 0.15, b: 0.08, power: 1.6, range: 8, k: 0.2, down: false });
      S.jumpBarrier(-8, 8, -16, 0.8);
      S.shutter(-8, 8, -26, 1.15, 4.6);
      S.bench(-7.5, 7.5, -50);
      S.berm(-8, 8, -72.6);
      S.floorLine(-7.5, -48, 7.5, -48);
      S.exitDoor(0, -74, 0);
      W.clear(-8, -18, 8, -14); W.clear(-8, -28, 8, -24); W.clear(-8, -52, 8, -46); W.clear(-8, -74, 8, -56);
      W.clear(6, -1.5, 8, 1.5);
      W.dressRoom(a, { lampSpacing: 6, beams: false }); W.dressRoom(b, { lampSpacing: 6.5 });
      W.furnish(a, 'corridor'); W.furnish(b, 'office');
      body.pos.set(0, 0, 2);
      hud.setLegend(LEG_MOVE.concat(LEG_GUN.slice(0, 3)));
    }
    const beaconGeo = new THREE.SphereGeometry(0.16, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    function makeBeacon() {
      const g = new THREE.Group();
      const domeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.25, 0.12), toneMapped: false });
      const dome = new THREE.Mesh(beaconGeo, domeMat);
      dome.rotation.z = Math.PI / 2;
      const glow = new THREE.Sprite(A.glowMat.clone());
      glow.scale.set(2.2, 2.2, 1);
      g.add(dome, glow);
      g.position.set(lessonTower.x - 0.1, lessonTower.y, lessonTower.z);
      scene.add(g);
      crateMats.push(domeMat, glow.material);
      return { g, dome, glow, domeMat };
    }

    // ---------- lesson script ----------
    const steps = [
      { key: 'ls', obj: 'Walk to the glowing marker',
        say: 'This is first-person view: you see through your own eyes. Push the LEFT stick forward to walk. Walk to the glowing marker on the floor.',
        enter() { addRings([[0, -8]]); }, done: () => ringIx >= rings.length },
      { key: 'rs', obj: 'Turn and look at the flashing red alarm light',
        say: 'The RIGHT stick turns your head. Push it sideways to look around. Find the flashing red alarm light on the wall behind you, and look straight at it.',
        enter() { lookMarks.push(lessonTower); this.t = 0; },
        done(dt) { const a = angleTo(lessonTower.x, lessonTower.y, lessonTower.z); this.t = a < 0.3 ? this.t + dt : 0; return this.t > 0.4; } },
      { key: 'cross', obj: 'Jump over the barrier, then walk to the marker',
        say: 'Great! Now turn back down the hall. Press the CROSS button to jump. Jump over the low barrier and walk to the marker.',
        enter() { lookMarks.length = 0; addRings([[0, -20]]); }, done: () => ringIx >= rings.length },
      { key: 'circle', obj: 'Crouch under the shutter, then reach the marker',
        say: 'Press the CIRCLE button to crouch down low. Sneak under the metal shutter and walk to the marker. Press circle again to stand up.',
        enter() { addRings([[0, -30]]); }, done: () => ringIx >= rings.length },
      { key: 'l3', obj: 'Sprint to the far marker: click the left stick in',
        say: 'To run, push the LEFT stick down into the controller until it clicks, while you walk. That is called L3. Sprint to the far marker.',
        enter() { addRings([[0, -46]]); }, done: () => ringIx >= rings.length },
      { key: 'l2', obj: 'Hold L2 to aim, pull R2 to shoot. Hit 3 targets',
        say: 'Now aiming. Hold L2, the back trigger on the left, to look down the gun sights. While holding it, pull R2 on the right to shoot. Hit the three paper targets.',
        enter() {
          armed = true; vm.setVisible(true); sp.trigger('right', 'weapon', { start: 0.3, end: 0.6, strength: 0.6 });
          ammo[0] = 8;
          addTarget(-4, 1.6, -60, null, 0.8); addTarget(0, 2.0, -64, null, 0.8); addTarget(4, 1.6, -60, null, 0.8);
          faceTargetsTo(0, -48);
        },
        done: () => targets.every((t) => !t.alive) },
      { key: 'square', obj: 'Press Square to reload',
        say: 'Every gun runs out of bullets. Press the SQUARE button to reload.',
        enter() { if (ammo[0] >= WEAPONS[0].mag) ammo[0] = 1; didReload = false; },
        done: () => didReload && reloadT <= 0 },
    ];
    let stepIx = -1, stepT = 0, hintT = 0;
    function nextStep() {
      stepIx++;
      stepT = 0; hintT = 0;
      if (stepIx >= steps.length) { finishLesson(true); return; }
      const s = steps[stepIx];
      if (s.enter) s.enter.call(s);
      say(s.say);
      hud.focus(s.key);
      if (stepIx > 0) sfx('success');
    }
    function finishLesson(all) {
      if (finished) return;
      const doneCount = Math.max(0, Math.min(stepIx, steps.length));
      const stars = all ? 3 : doneCount >= 4 ? 2 : 1;
      say(all ? 'Wonderful! You just used every control a first-person game needs. Well done!'
        : 'Lovely work. That is enough for now. You learned a lot, and we can practise the rest any time.');
      hud.message(all ? 'Lesson complete' : 'Nice work', 4);
      hud.focus(null);
      endWith({ stars, score: doneCount * 100, summary: `Learned ${doneCount} of ${steps.length} first-person controls.` }, 3.5);
    }

    function endWith(result, delay) {
      finished = true;
      finishResult = result;
      finishT = delay;
      sp.trigger('right', 'off');
      sp.trigger('left', 'off');
    }

    // ---------- setup ----------
    if (lesson) buildLesson(); else buildLevel(levelIx);
    W.finalize();
    if (lesson) beacon = makeBeacon();
    const vm = createViewModel(W, W.T);
    vm.setVisible(armed);
    if (armed) sp.trigger('right', 'weapon', { start: 0.3, end: 0.6, strength: 0.6 });
    spawn.copy(body.pos); spawnYaw = yaw;
    sp.light(0, 80, 255);
    if (lesson) nextStep(); else say(`${LEVELS[levelIx].name}. ${LEVELS[levelIx].desc}`);

    // ---------- helpers ----------
    const tmpV = new THREE.Vector3(), fwd = new THREE.Vector3(), eyePos = new THREE.Vector3();
    const light3 = [0, 0, 0];
    function camForward(out) { return out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); }
    function angleTo(x, y, z) {
      camForward(fwd);
      tmpV.set(x - camera.position.x, y - camera.position.y, z - camera.position.z).normalize();
      return Math.acos(clamp(fwd.dot(tmpV), -1, 1));
    }

    function damageTarget(t, dmg) {
      t.hp -= dmg;
      if (t.hp <= 0 && t.alive) { t.alive = false; sfx('success'); }
    }
    function damageDrone(d, dmg) {
      d.hp -= dmg;
      sfx('hit');
      A.burst(d.pos.x, 1.5, d.pos.z, 0.7);
      if (d.hp <= 0 && d.alive) {
        d.alive = false; d.dying = 0.45;
        A.burst(d.pos.x, 1.4, d.pos.z, 3.2, 0x9fd8ff);
        sfx('success'); sp.rumble(0.4, 0.2, 120);
      }
    }

    // Hitscan along the view ray, blocked by walls. Aim assist widens the hit cone a little.
    function shoot(dmg, range = 120) {
      camForward(fwd);
      eyePos.copy(camera.position);
      const wallT = W.raycast(eyePos, fwd, range);
      const assist = aimAssist() * 0.025;
      let best = null, bestT = wallT, bestKind = null;
      const test = (cx, cy, cz, r, obj, kind) => {
        tmpV.set(cx - eyePos.x, cy - eyePos.y, cz - eyePos.z);
        const t = tmpV.dot(fwd);
        if (t <= 0 || t >= bestT + r) return;
        tmpV.addScaledVector(fwd, -t);
        if (tmpV.length() < r + assist * t) { best = obj; bestT = t; bestKind = kind; }
      };
      for (const t of targets) if (t.alive) test(t.g.position.x, t.g.position.y, t.g.position.z, t.r, t, 't');
      for (const d of drones) if (d.alive) { test(d.pos.x, 1.45, d.pos.z, 0.6, d, 'd'); test(d.pos.x, 2.02, d.pos.z, 0.3, d, 'd'); }
      if (best) {
        hits++;
        hud.hit();
        sfx('hit');
        sp.rumble(0.2, 0.3, 60);
        if (bestKind === 't') {
          tmpV.copy(eyePos).addScaledVector(fwd, bestT);
          A.burst(tmpV.x, tmpV.y, tmpV.z, 0.35, 0xffe0b0);
          damageTarget(best, dmg);
        } else damageDrone(best, dmg);
      } else if (wallT < range) {
        tmpV.copy(eyePos).addScaledVector(fwd, wallT - 0.05);
        A.burst(tmpV.x, tmpV.y, tmpV.z, 0.3, 0xffc890);
      }
      return best;
    }

    function fire() {
      const w = WEAPONS[weaponIx];
      if (reloadT > 0 || fireCd > 0 || vm.swapping()) return;
      if (ammo[weaponIx] <= 0) {
        if (pad.pressed('r2')) { sfx('click'); hud.setPrompt([['square', 'Reload']]); }
        return;
      }
      ammo[weaponIx]--;
      shots++;
      fireCd = w.rate;
      const adsNow = vm.adsAmount() > 0.5;
      vm.fire(adsNow);
      flashWT = 0.06;
      pitch = clamp(pitch + (w.auto ? 0.005 : 0.011) * (adsNow ? 0.6 : 1), -1.4, 1.4);
      sfx('shoot');
      sp.rumble(0.15, w.auto ? 0.25 : 0.45, 70);
      shoot(w.dmg);
    }

    function startReload() {
      const w = WEAPONS[weaponIx];
      if (reloadT > 0 || ammo[weaponIx] >= w.mag || vm.swapping()) return false;
      reloadT = w.reload;
      sfx('click');
      return true;
    }

    const nadeGeo = new THREE.SphereGeometry(0.09, 10, 8);
    const nadeMat = new THREE.MeshStandardMaterial({ color: 0x3a4a3a, metalness: 0.5, roughness: 0.5 });
    function throwNade() {
      if (grenades <= 0) { toast('No throwables left. Open a green supply box with R1.'); return; }
      grenades--;
      camForward(fwd);
      const m = new THREE.Mesh(nadeGeo, nadeMat);
      m.position.set(camera.position.x, camera.position.y - 0.2, camera.position.z);
      scene.add(m);
      nades.push({ m, pos: m.position, vel: new THREE.Vector3(fwd.x * 14, fwd.y * 14 + 5, fwd.z * 14), t: 1.6 });
      sfx('whoosh');
      sp.rumble(0.2, 0, 80);
      vm.melee();
    }

    function explode(p) {
      A.burst(p.x, p.y + 0.4, p.z, 5, 0xffb070);
      flashW.position.set(p.x, p.y + 0.5, p.z); flashWT = 0.25;
      sfx('bump');
      sp.rumble(0.6, 0.8, 250);
      for (const t of targets) if (t.alive && t.g.position.distanceTo(p) < 4) { hits++; damageTarget(t, 5); }
      for (const d of drones) if (d.alive && Math.hypot(d.pos.x - p.x, d.pos.z - p.z) < 4.5) damageDrone(d, 3);
    }

    function melee() {
      sfx('whoosh');
      vm.melee();
      camForward(fwd);
      let hit = false;
      const near = (px, py, pz) => {
        tmpV.set(px - camera.position.x, py - camera.position.y, pz - camera.position.z);
        return tmpV.length() < 2.8 && tmpV.normalize().dot(fwd) > 0.6;
      };
      for (const t of targets) if (t.alive && near(t.g.position.x, t.g.position.y, t.g.position.z)) { damageTarget(t, 5); hit = true; }
      for (const d of drones) if (d.alive && near(d.pos.x, 1.5, d.pos.z)) { damageDrone(d, 2); hit = true; }
      if (hit) { hud.hit(); sp.rumble(0.5, 0.6, 120); }
    }

    function hurt(dmg) {
      health -= dmg;
      hurtCount++;
      regenWait = 3;
      hud.hurt();
      sfx('bump');
      sp.rumble(0.7, 0.5, 200);
      if (health <= 0) {
        deaths++;
        health = 100;
        body.pos.copy(spawn); body.vy = 0; yaw = spawnYaw; pitch = 0;
        for (const o of orbs) scene.remove(o.m);
        orbs.length = 0;
        hud.message('Back to the start. No problem!', 2.5);
        say('No problem! You are back at the start. Keep moving sideways to dodge the orange balls.');
      }
    }

    function objectiveText() {
      if (lesson) return stepIx >= 0 && stepIx < steps.length ? steps[stepIx].obj : 'Done!';
      const parts = [];
      if (rings.length) parts.push(`Markers  ${ringIx} / ${rings.length}`);
      if (targets.length) parts.push(`Targets  ${targets.filter((t) => !t.alive).length} / ${targets.length}`);
      if (drones.length) parts.push(`Robots  ${drones.filter((d) => !d.alive).length} / ${drones.length}`);
      return parts.join('   ·   ');
    }

    function levelDone() {
      return ringIx >= rings.length && targets.every((t) => !t.alive) && drones.every((d) => !d.alive);
    }

    function finishLevel() {
      let stars, summary, score;
      const acc = shots ? hits / shots : 1;
      if (levelIx <= 2) {
        const par = [45, 70, 70][levelIx];
        stars = elapsed < par ? 3 : elapsed < par * 1.8 ? 2 : 1;
        score = Math.max(100, Math.round(3000 - elapsed * 20));
        summary = `Reached all ${rings.length} markers in ${Math.round(elapsed)} seconds.`;
      } else if (levelIx <= 4) {
        stars = starsFrom(acc, 0.8);
        score = Math.round(1000 * acc + Math.max(0, 1500 - elapsed * 10));
        summary = `All targets hit. Accuracy ${Math.round(acc * 100)}%.`;
      } else {
        stars = deaths === 0 ? (hurtCount <= 3 ? 3 : 2) : 1;
        score = Math.round(drones.length * 200 + acc * 1000 - hurtCount * 20);
        summary = `Shut down ${drones.length} robots. Hit ${hurtCount} times, accuracy ${Math.round(acc * 100)}%.`;
      }
      sfx('levelup');
      hud.message('Level complete', 3);
      say(stars === 3 ? 'Brilliant! Level complete.' : 'Well done! Level complete.');
      endWith({ stars, score: Math.max(0, score), summary }, 3);
    }

    function robotBlocked(x, z) {
      for (const b of W.colliders) {
        if (b.maxY < 0.5) continue;
        if (x > b.minX - 0.5 && x < b.maxX + 0.5 && z > b.minZ - 0.5 && z < b.maxZ + 0.5) return true;
      }
      return false;
    }

    // ---------- main update ----------
    let prevYaw = yaw, prevPitch = pitch;
    function update(dtRaw) {
      const dt = Math.min(0.05, dtRaw || 0.016);
      elapsed += dt;
      hud.update(dt, pad);
      W.tick(dt);
      A.updateFx(dt);

      if (finishT > 0) {
        finishT -= dt;
        if (finishT <= 0 && finishResult) {
          const r = finishResult; finishResult = null;
          try { if (opts.onComplete) opts.onComplete(r); } catch (e) { console.error(e); }
        }
      }

      if (pad.pressed('touchpad')) { hud.toggleMap(); sfx('click'); }
      if (pad.pressed('up')) { torchOn = !torchOn; torch.intensity = torchOn ? 30 : 0; sfx('click'); toast(torchOn ? 'Flashlight on' : 'Flashlight off'); }

      // ---- look ----
      const ads = armed && reloadT <= 0 && (pad.down('l2') || (pad.l2v || 0) > 0.3);
      let mult = ads ? 0.55 : 1;
      if (armed) {
        let near = false;
        for (const t of targets) if (t.alive && angleTo(t.g.position.x, t.g.position.y, t.g.position.z) < 0.06) { near = true; break; }
        if (!near) for (const d of drones) if (d.alive && angleTo(d.pos.x, 1.5, d.pos.z) < 0.07) { near = true; break; }
        if (near) mult *= 1 - 0.45 * aimAssist();
      }
      const ld = lookDelta(pad, ctx.settings, dt, mult);
      if (pad.pressed('r3') && !armed) { yaw += Math.PI; sfx('whoosh'); } // quick-turn when unarmed
      yaw += ld.yaw;
      pitch = clamp(pitch + ld.pitch, -1.4, 1.4);

      // ---- stance ----
      if (pad.pressed('circle')) {
        if (crouch) { if (canStand(W, body)) crouch = false; else toast('Not enough room to stand up here'); }
        else { crouch = true; sprint = false; }
        sfx('click');
      }
      const mvx = curve(pad.lx || 0), mvz = curve(pad.ly || 0);
      const mag = Math.min(1, Math.hypot(mvx, mvz));
      if (pad.pressed('l3')) {
        if (crouch && canStand(W, body)) crouch = false;
        if (!crouch) { sprint = true; sfx('whoosh'); }
      }
      if (mag < 0.2 || mvz > 0.3 || ads) sprint = false;
      body.height = crouch ? 1.0 : 1.75;
      eye += ((crouch ? CROUCH_EYE : STAND_EYE) - eye) * Math.min(1, dt * 12);

      // ---- move ----
      const speed = sprint ? 7.5 : crouch ? 2.3 : ads ? 3 : 4.6;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const tx = (rx * mvx - fx * mvz) * speed, tz = (rz * mvx - fz * mvz) * speed;
      const k = Math.min(1, dt * (body.onGround ? 12 : 3));
      vel.x += (tx - vel.x) * k; vel.y += (tz - vel.y) * k;
      if (pad.pressed('cross') && body.onGround) {
        if (crouch && canStand(W, body)) crouch = false;
        if (!crouch) { body.vy = 8.2; body.onGround = false; sfx('jump'); sp.rumble(0.3, 0.1, 90); }
      }
      const landed = stepBody(W, body, vel.x * dt, vel.y * dt, dt);
      if (landed) { sp.rumble(0.1, 0.25, 70); vm.land(); }
      if (body.onGround && mag > 0.2) { stepSnd -= dt * (sprint ? 1.6 : 1); if (stepSnd <= 0) { stepSnd = 0.45; sfx('step'); } }
      body.pos.x = clamp(body.pos.x, -88, 88); body.pos.z = clamp(body.pos.z, -88, 88);

      // ---- weapon ----
      let promptItems = null;
      if (armed) {
        if (pad.pressed('triangle') && reloadT <= 0 && !lesson && levelIx >= 4 && !vm.swapping()) {
          weaponIx = (weaponIx + 1) % WEAPONS.length;
          vm.swap(weaponIx);
          sfx('click');
          toast(`Weapon: ${WEAPONS[weaponIx].name}`);
          sp.trigger('right', WEAPONS[weaponIx].auto ? 'vibration' : 'weapon', { start: 0.3, end: 0.6, strength: 0.6, frequency: 10 });
        }
        if (pad.pressed('square') && startReload()) didReload = true;
        if (reloadT > 0) {
          reloadT -= dt;
          if (reloadT <= 0) { ammo[weaponIx] = WEAPONS[weaponIx].mag; sfx('ok'); }
        }
        fireCd -= dt;
        const w = WEAPONS[weaponIx];
        if (w.auto ? (pad.down('r2') || (pad.r2v || 0) > 0.5) : pad.pressed('r2')) fire();
        if (pad.pressed('r3')) melee();
        if (pad.pressed('l1') && !lesson && levelIx >= 5) throwNade();
        if (reloadT > 0) promptItems = 'Reloading…';
        else if (ammo[weaponIx] === 0) promptItems = [['square', 'Reload']];
      }
      fovNow += ((ads ? 50 : sprint ? 76 : 70) - fovNow) * Math.min(1, dt * 12);
      if (Math.abs(camera.fov - fovNow) > 0.01) { camera.fov = fovNow; camera.updateProjectionMatrix(); }
      hud.crosshair(armed && !hud.mapVisible() && vm.adsAmount() < 0.6);

      camera.position.set(body.pos.x, body.pos.y + eye, body.pos.z);
      camera.rotation.set(pitch, yaw, 0);

      // lights: nearest lamps follow the player; muzzle flash lights the room
      W.updateLights(camera.position.x, camera.position.y, camera.position.z, fx, fz);
      flashWT -= dt;
      if (flashWT > 0) {
        if (flashWT < 0.07) { camForward(fwd); flashW.position.copy(camera.position).addScaledVector(fwd, 0.9); }
        flashW.intensity = 9;
      } else flashW.intensity = 0;

      // viewmodel
      if (armed) {
        W.bakeAt(camera.position.x, camera.position.y, camera.position.z, light3);
        let dy = yaw - prevYaw; if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2;
        vm.update({
          dt, ads, move: Math.min(1, Math.hypot(vel.x, vel.y) / 4.6), sprint, crouch, onGround: body.onGround,
          lookX: dy / Math.max(dt, 1e-3) * 0.02, lookY: (pitch - prevPitch) / Math.max(dt, 1e-3) * 0.02,
          reload: reloadT > 0 ? 1 - reloadT / WEAPONS[weaponIx].reload : -1, light: light3,
        });
      }
      prevYaw = yaw; prevPitch = pitch;

      // ---- markers ----
      const r = rings[ringIx];
      A.marker.update(dt, body.pos.x, body.pos.z);
      if (r) {
        if (Math.hypot(body.pos.x - r.x, body.pos.z - r.z) < 1.5 && Math.abs(body.pos.y - r.y) < 2.5) {
          ringFrom = { x: r.x, z: r.z };
          ringIx++;
          sfx('pickup');
          sp.rumble(0.2, 0.2, 90);
          A.burst(r.x, 0.8, r.z, 2.2, 0x9fd8ff);
          showRing();
        }
      }
      if (beacon) {
        const p = 0.5 + 0.5 * Math.sin(elapsed * 6);
        beacon.glow.material.opacity = 0.35 + 0.65 * p;
        const s = 1.6 + p * 1.2; beacon.glow.scale.set(s, s, 1);
        beacon.domeMat.color.setRGB(1.2 + 2.4 * p, 0.12 + 0.2 * p, 0.06 + 0.1 * p);
      }

      // ---- targets ----
      for (const t of targets) {
        if (!t.alive) {
          if (t.a.flip < 1) { t.a.flip = Math.min(1, t.a.flip + dt * 4); t.a.hinge.rotation.x = -Math.PI / 2 * (1 - Math.pow(1 - t.a.flip, 3)); }
          continue;
        }
        if (!t.move) continue;
        t.phase += dt * t.move.speed;
        t.g.position.x = t.x + Math.sin(t.phase) * t.move.amp;
      }

      // ---- robots ----
      const pcx = body.pos.x, pcy = body.pos.y + 1.1, pcz = body.pos.z;
      for (const d of drones) {
        if (!d.alive) {
          if (d.dying > 0) {
            d.dying -= dt;
            const s = Math.max(0.001, d.dying / 0.45);
            d.g.scale.set(s, s * s, s);
            if (d.dying <= 0) d.g.visible = false;
          }
          continue;
        }
        const telegraph = d.fireT < 0.9;
        d.aim += ((telegraph ? 1 : 0.15) - d.aim) * Math.min(1, dt * 5);
        if (!telegraph) {
          if (Math.hypot(d.pos.x - d.goal.x, d.pos.z - d.goal.z) < 0.6 || Math.random() < dt * 0.12) {
            for (let tries = 0; tries < 6; tries++) {
              const gx = (Math.random() * 2 - 1) * (arenaHalf - 3), gz = (Math.random() * 2 - 1) * (arenaHalf - 3);
              if (!robotBlocked(gx, gz)) { d.goal.set(gx, 0, gz); break; }
            }
          }
          tmpV.set(d.goal.x - d.pos.x, 0, d.goal.z - d.pos.z);
          const dl = tmpV.length();
          if (dl > 0.05) {
            const st = Math.min(dl, droneCfg.speed * dt) / dl;
            const nx = d.pos.x + tmpV.x * st, nz = d.pos.z + tmpV.z * st;
            if (!robotBlocked(nx, nz)) { d.pos.x = nx; d.pos.z = nz; d.moving = Math.min(1, d.moving + dt * 4); }
            else { d.goal.copy(d.pos); d.moving = Math.max(0, d.moving - dt * 4); }
            d.face = Math.atan2(tmpV.x, tmpV.z);
          } else d.moving = Math.max(0, d.moving - dt * 4);
        } else {
          d.moving = Math.max(0, d.moving - dt * 5);
          d.face = Math.atan2(pcx - d.pos.x, pcz - d.pos.z);
        }
        let da = d.face - d.g.rotation.y;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        d.g.rotation.y += da * Math.min(1, dt * 6);
        A.poseRobot(d.a, dt, d.moving * Math.min(1, droneCfg.speed / 1.6 + 0.3), d.aim);
        d.fireT -= dt;
        const distP = Math.hypot(pcx - d.pos.x, pcz - d.pos.z);
        if (d.fireT <= 0) {
          d.fireT = droneCfg.interval * (0.8 + Math.random() * 0.4);
          if (distP < 38) {
            const mz = A.robotMuzzle(d.a);
            tmpV.set(pcx - mz.x, pcy - mz.y, pcz - mz.z);
            const dd = tmpV.length(); tmpV.normalize();
            if (W.raycast(mz, tmpV, dd) >= dd - 0.5) {
              const m = A.orb(mz.x, mz.y, mz.z);
              orbs.push({ m, pos: m.position, vel: tmpV.clone().multiplyScalar(droneCfg.orbSpeed), life: 9 });
              A.burst(mz.x, mz.y, mz.z, 0.6, 0xffa040);
            }
          }
        }
      }
      for (let i = orbs.length - 1; i >= 0; i--) {
        const o = orbs[i];
        o.pos.addScaledVector(o.vel, dt);
        o.life -= dt;
        let dead = o.life <= 0 || o.pos.y < 0;
        if (!dead) for (const b of W.colliders) {
          if (o.pos.x > b.minX && o.pos.x < b.maxX && o.pos.y > b.minY && o.pos.y < b.maxY && o.pos.z > b.minZ && o.pos.z < b.maxZ) { dead = true; break; }
        }
        if (!dead && Math.hypot(o.pos.x - pcx, (o.pos.y - (body.pos.y + body.height * 0.6)) * 0.7, o.pos.z - pcz) < 0.65) { dead = true; hurt(droneCfg.dmg); }
        if (dead) { if (o.life > 0) A.burst(o.pos.x, o.pos.y, o.pos.z, 0.8, 0xffa040); scene.remove(o.m); orbs.splice(i, 1); }
      }

      // ---- throwables ----
      for (let i = nades.length - 1; i >= 0; i--) {
        const n = nades[i];
        n.vel.y -= 20 * dt;
        n.pos.addScaledVector(n.vel, dt);
        if (n.pos.y < 0.1) { n.pos.y = 0.1; n.vel.y *= -0.35; n.vel.x *= 0.6; n.vel.z *= 0.6; }
        n.t -= dt;
        if (n.t <= 0) { explode(n.pos); scene.remove(n.m); nades.splice(i, 1); }
      }

      // ---- supply crates (R1) ----
      let nearCrate = null;
      for (const c of crates) {
        if (c.cd > 0) {
          c.cd -= dt;
          if (c.cd <= 0) { c.mat.color.copy(c.base); c.strip.visible = true; c.glow.visible = true; }
          continue;
        }
        if (Math.hypot(body.pos.x - c.x, body.pos.z - c.z) < 2.4) nearCrate = c;
      }
      if (nearCrate) {
        if (!promptItems) promptItems = [['r1', 'Open supply box']];
        if (pad.pressed('r1')) {
          WEAPONS.forEach((w, i) => { ammo[i] = w.mag; });
          grenades = 3; health = 100;
          nearCrate.cd = 25;
          nearCrate.mat.color.setRGB(0.25, 0.25, 0.25); nearCrate.strip.visible = false; nearCrate.glow.visible = false;
          sfx('pickup');
          toast('Ammo, health and throwables refilled');
        }
      }
      hud.setPrompt(promptItems);

      // ---- health regen ----
      regenWait -= dt;
      if (regenWait <= 0 && health < 100) health = Math.min(100, health + 20 * dt);

      // ---- stats (compact corner readouts) ----
      hud.setVitals(drones.length ? health : null);
      if (armed) {
        const w = WEAPONS[weaponIx];
        hud.setAmmo(w.name, ammo[weaponIx], w.mag, !lesson && levelIx >= 5 ? grenades : null);
      } else hud.setAmmo(null);
      let st = '';
      if (crouch) st += 'Crouching'; else if (sprint) st += 'Sprinting';
      if (lesson) st += `${st ? '  ·  ' : ''}${Math.max(0, Math.ceil(capSec - elapsed))} s left`;
      hud.setStats(st);
      hud.setObjective(lesson ? 'Lesson' : LEVELS[levelIx].name, objectiveText());

      // ---- map ----
      if (hud.mapVisible()) {
        const marks = [];
        if (rings[ringIx]) marks.push({ x: rings[ringIx].x, z: rings[ringIx].z, color: '#7fd4ff', r: 14 });
        for (const t of targets) if (t.alive) marks.push({ x: t.g.position.x, z: t.g.position.z, color: '#ef6b6b', r: 9 });
        for (const d of drones) if (d.alive) marks.push({ x: d.pos.x, z: d.pos.z, color: '#ef6b6b', r: 10 });
        for (const c of crates) marks.push({ x: c.x, z: c.z, color: '#5fd0a8', r: 10 });
        for (const m of lookMarks) marks.push({ x: m.x, z: m.z, color: '#ff8a00', r: 12 });
        hud.drawMap(W, body.pos, yaw, marks, lesson ? 45 : 55);
      }

      // ---- progression ----
      if (!finished) {
        if (lesson) {
          if (elapsed >= capSec) finishLesson(false);
          else if (stepIx < steps.length) {
            const s = steps[stepIx];
            stepT += dt; hintT += dt;
            if (s.done.call(s, dt)) nextStep();
            else if (stepT > 45) {
              say("Let's move on to the next one. You can practise this later.");
              ringIx = rings.length; A.marker.hide();
              targets.forEach((t) => { t.alive = false; });
              nextStep();
            } else if (hintT > 16) { hintT = 0; say(s.say); }
          }
        } else if (levelDone()) finishLevel();
      }

      W.render();
    }

    return {
      update,
      destroy() {
        sp.trigger('right', 'off'); sp.trigger('left', 'off');
        sp.rumble(0, 0, 0);
        try { if (ctx.coach) ctx.coach.hide(); } catch (e) { /* ignore */ }
        hud.destroy();
        vm.dispose();
        A.dispose();
        [crateGeo, stripGeo, nadeGeo, beaconGeo].forEach((g) => g.dispose());
        [stripMat, nadeMat, ...crateMats].forEach((m) => m.dispose());
        W.dispose();
      },
    };
  },
};
