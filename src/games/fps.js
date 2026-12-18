// First-person game: low-poly world, teaches every DualSense control used in shooters.
import {
  THREE, COLORS, clamp, createWorld, createBody, stepBody, canStand, lookDelta, curve,
  createHud, safePad, starsFrom,
} from './world3d.js';

const LEVELS = [
  { name: 'Walk to the Rings', desc: 'Left stick walks. Walk into each yellow ring. Nothing can hurt you.' },
  { name: 'Look Around', desc: 'Right stick turns your head. Follow the rings along a winding path.' },
  { name: 'Jump and Duck', desc: 'Cross jumps over logs, Circle crouches under bars.' },
  { name: 'Shooting Range', desc: 'L2 aims, R2 shoots. Hit every still target.' },
  { name: 'Moving Targets', desc: 'Targets slide around. Square reloads, Triangle swaps weapons.' },
  { name: 'Friendly Drones', desc: 'Slow drones fire slow orange balls. Step aside to dodge them.' },
  { name: 'The Arena', desc: 'A bigger arena with cover. Use supply boxes with R1 and throw with L1.' },
  { name: 'Real Game', desc: 'Normal-game speed. Everything you learned, all together.' },
];

const WEAPON_DEFS = [
  { name: 'Pistol', mag: 12, auto: false, rate: 0.18, dmg: 1, reload: 1.1, color: 0x2b2d31, len: 0.32 },
  { name: 'Rifle', mag: 30, auto: true, rate: 0.11, dmg: 1, reload: 1.7, color: 0x4a4f3a, len: 0.62 },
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

    const W = createWorld(ctx, { fogNear: 35, fogFar: 110, fov: 70 });
    const { scene, camera } = W;
    camera.rotation.order = 'YXZ';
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
    let reloadT = 0, fireCd = 0, flashT = 0, recoil = 0;
    let grenades = 2;
    let shots = 0, hits = 0, deaths = 0, hurtCount = 0;
    let stepSnd = 0;
    let fovNow = 70;
    let elapsed = 0;
    let finished = false, finishT = -1, finishResult = null;
    let didReload = false;

    // flashlight (constant light count; toggling intensity does not recompile shaders)
    const torch = new THREE.PointLight(0xfff5d0, 0, 28, 1.2);
    torch.position.set(0, 0, -1);
    camera.add(torch);
    let torchOn = false;

    // gun model
    const gun = new THREE.Group();
    camera.add(gun);
    gun.position.set(0.26, -0.24, -0.55);
    const gunBody = W.mesh(W.boxGeo, 0x2b2d31, 0, 0, 0, 0.1, 0.13, 0.32, gun);
    const gunGrip = W.mesh(W.boxGeo, 0x1d1e21, 0, -0.1, 0.08, 0.08, 0.16, 0.08, gun);
    W.mesh(W.boxGeo, 0x6b7078, 0, 0.075, -0.02, 0.09, 0.03, 0.34, gun);
    const muzzle = W.mesh(W.boxGeo, 0xffe14d, 0, 0, -0.25, 0.1, 0.1, 0.1, gun, true);
    muzzle.visible = false;
    function setWeaponModel() {
      const w = WEAPONS[weaponIx];
      gunBody.material = W.mat(w.color);
      gunBody.scale.z = w.len;
      muzzle.position.z = -w.len / 2 - 0.05;
      gunGrip.position.z = w.len * 0.2;
    }
    setWeaponModel();
    gun.visible = false;

    // ---------- entities ----------
    let rings = [];
    let ringIx = 0;
    const targets = [];
    const drones = [];
    const orbs = [];
    const nades = [];
    const booms = [];
    const crates = [];
    const lookMarks = [];
    let droneCfg = { orbSpeed: 5, interval: 4, dmg: 10, speed: 1.5, hp: 3 };
    let arenaHalf = 40;

    function addRings(list) {
      rings.forEach((r) => scene.remove(r.g));
      rings = list.map(([x, z, y = 0]) => { const g = W.ring(x, y, z); g.visible = false; return { g, x, y, z }; });
      ringIx = 0;
      if (rings[0]) rings[0].g.visible = true;
    }

    function addTarget(x, y, z, move = null, r = 0.6) {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      W.mesh(W.cylGeo, 0x555555, 0, -y / 2, 0, 0.06, y, 0.06, g);
      const disc = W.mesh(W.cylGeo, COLORS.target, 0, 0, 0, r, 0.1, r, g);
      disc.rotation.x = Math.PI / 2;
      const dot = W.mesh(W.cylGeo, 0xffffff, 0, 0, 0.06, r * 0.35, 0.02, r * 0.35, g);
      dot.rotation.x = Math.PI / 2;
      scene.add(g);
      const t = { g, x, y, z, r, hp: 1, alive: true, move, phase: Math.random() * 6 };
      targets.push(t);
      return t;
    }
    function faceTargetsTo(px, pz) {
      for (const t of targets) t.g.rotation.y = Math.atan2(px - t.x, pz - t.z);
    }

    function addDrone(x, z) {
      const g = new THREE.Group();
      W.mesh(W.sphereGeo, 0x9aa0a8, 0, 0, 0, 0.55, 0.4, 0.55, g);
      W.mesh(W.boxGeo, 0x3b3f45, 0, 0.1, 0, 1.6, 0.06, 0.15, g);
      W.mesh(W.boxGeo, 0xe03a3a, 0, 0, -0.5, 0.25, 0.15, 0.1, g, true);
      const pos = new THREE.Vector3(x, 3, z);
      g.position.copy(pos);
      scene.add(g);
      drones.push({ g, pos, hp: droneCfg.hp, alive: true, fireT: 2 + Math.random() * droneCfg.interval, goal: pos.clone(), bob: Math.random() * 6 });
    }

    function addCrate(x, z) {
      const m = W.box(x, 0, z, 1.2, 0.9, 1.2, 0x2f8f4f);
      W.mesh(W.boxGeo, 0xffffff, x, 0.92, z, 0.8, 0.04, 0.25);
      W.mesh(W.boxGeo, 0xffffff, x, 0.92, z, 0.25, 0.04, 0.8);
      crates.push({ m, x, z, cd: 0 });
    }

    function walls(half, h = 3, color = COLORS.wall) {
      W.box(0, 0, -half, half * 2, h, 1, color);
      W.box(0, 0, half, half * 2, h, 1, color);
      W.box(-half, 0, 0, 1, h, half * 2, color);
      W.box(half, 0, 0, 1, h, half * 2, color);
    }

    function scatterTrees(n, minR, maxR, seed = 1) {
      let s = seed;
      const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, r = minR + rnd() * (maxR - minR);
        W.tree(Math.cos(a) * r, Math.sin(a) * r, 0.8 + rnd() * 0.6);
      }
    }

    // ---------- legend ----------
    const LEG_MOVE = [['ls', 'Walk'], ['rs', 'Look'], ['cross', 'Jump'], ['circle', 'Crouch'], ['l3', 'Sprint']];
    const LEG_GUN = [['l2', 'Aim'], ['r2', 'Shoot'], ['square', 'Reload'], ['triangle', 'Swap weapon']];
    const LEG_MORE = [['l1', 'Throw'], ['r1', 'Open box'], ['r3', 'Melee'], ['up', 'Flashlight'], ['touchpad', 'Map']];

    // ---------- level building ----------
    function buildLevel(ix) {
      W.ground(260);
      let legend = LEG_MOVE.slice(0, 2).concat([['touchpad', 'Map']]);
      if (ix === 0) {
        scatterTrees(30, 30, 60, 3);
        addRings([[0, -10], [6, -20], [-4, -30], [3, -40], [0, -50]]);
      } else if (ix === 1) {
        scatterTrees(40, 34, 70, 7);
        const pts = [[0, -10], [10, -16], [16, -6], [10, 6], [-4, 10], [-14, 2], [-12, -14], [0, -24]];
        for (let i = 0; i < pts.length; i++) W.box(pts[i][0], 0, pts[i][1], 4, 0.02, 4, COLORS.path, false);
        [[5, -4], [-6, 0], [12, 0], [-3, -18], [6, -10], [-8, 6]].forEach(([x, z]) => W.tree(x, z, 1));
        addRings(pts);
      } else if (ix === 2) {
        legend = LEG_MOVE.concat([['touchpad', 'Map']]);
        scatterTrees(30, 34, 60, 11);
        W.box(-6, 0, -40, 1, 2.5, 80, COLORS.wall); W.box(6, 0, -40, 1, 2.5, 80, COLORS.wall);
        const course = [];
        let z = -8;
        for (let i = 0; i < 6; i++) {
          if (i % 2 === 0) W.box(0, 0, z, 11, 0.8, 0.8, COLORS.wood);
          else { W.box(0, 1.0, z, 11, 0.5, 0.6, 0xc0392b); W.box(-5, 0, z, 0.3, 1.0, 0.3, 0x555555); W.box(5, 0, z, 0.3, 1.0, 0.3, 0x555555); }
          course.push([0, z - 4]);
          z -= 12;
        }
        addRings(course);
      } else if (ix === 3 || ix === 4) {
        armed = true;
        legend = LEG_MOVE.slice(0, 2).concat(LEG_GUN, [['touchpad', 'Map']]);
        if (ix === 3) legend = legend.filter((l) => l[0] !== 'triangle');
        scatterTrees(25, 40, 70, 13);
        W.box(0, 0, 3, 12, 1.1, 0.5, COLORS.wood);
        W.box(-14, 0, -20, 1, 3, 46, COLORS.wall); W.box(14, 0, -20, 1, 3, 46, COLORS.wall);
        W.box(0, 0, -43, 28, 6, 1, COLORS.wall);
        if (ix === 3) {
          [[-6, 1.5, -10], [0, 1.5, -12], [6, 1.5, -10], [-9, 2, -20], [3, 1.2, -22], [9, 2.2, -24], [-4, 2.5, -32], [5, 1.8, -36]]
            .forEach(([x, y, z]) => addTarget(x, y, z, null, 0.7));
        } else {
          WEAPONS[0].mag = 6;
          ammo[0] = 6;
          for (let i = 0; i < 10; i++) {
            const z = -12 - i * 2.8, y = 1.2 + (i % 3) * 0.7;
            addTarget(((i % 2) ? 1 : -1) * 4, y, z, { amp: 4 + (i % 3) * 2, speed: 0.6 + i * 0.07 }, 0.6);
          }
        }
        faceTargetsTo(0, 6);
        body.pos.set(0, 0, 6);
      } else {
        armed = true;
        legend = LEG_MOVE.concat(LEG_GUN, LEG_MORE);
        const cfgs = {
          5: { n: 5, orbSpeed: 4.5, interval: 4.5, dmg: 10, speed: 1.2, hp: 2, half: 28 },
          6: { n: 9, orbSpeed: 7, interval: 3.2, dmg: 14, speed: 2.2, hp: 3, half: 42 },
          7: { n: 14, orbSpeed: 12, interval: 2.0, dmg: 20, speed: 3.5, hp: 3, half: 48 },
        };
        const c = cfgs[ix];
        droneCfg = c;
        arenaHalf = c.half;
        walls(c.half, 4);
        let s = 17 + ix;
        const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
        const nCover = ix === 5 ? 6 : 16;
        for (let i = 0; i < nCover; i++) {
          const x = (rnd() * 2 - 1) * (c.half - 6), z = (rnd() * 2 - 1) * (c.half - 6);
          if (Math.hypot(x, z - c.half + 6) < 7) continue;
          if (rnd() < 0.5) W.box(x, 0, z, 4, 1.6, 1, COLORS.wall); else W.box(x, 0, z, 1.5, 3, 1.5, 0x8a8f99);
        }
        for (let i = 0; i < c.n; i++) {
          const a = (i / c.n) * Math.PI * 2;
          addDrone(Math.cos(a) * c.half * 0.55, -Math.abs(Math.sin(a)) * c.half * 0.5 - 6 + Math.sin(a) * 4);
        }
        addCrate(-4, c.half - 6); addCrate(4, c.half - 6);
        if (ix >= 6) { addCrate(-c.half + 4, 0); addCrate(c.half - 4, 0); }
        body.pos.set(0, 0, c.half - 3);
      }
      hud.setLegend(legend);
    }

    // Lesson course: one straight corridor of stations along -Z.
    const lessonTower = { x: 22, y: 6, z: 2 };
    function buildLesson() {
      W.ground(260);
      scatterTrees(30, 45, 80, 5);
      W.box(-8, 0, -40, 1, 2.2, 90, COLORS.wall); W.box(8, 0, -40, 1, 2.2, 90, COLORS.wall);
      W.box(lessonTower.x, 0, lessonTower.z, 3, 12, 3, 0xc0392b);
      W.box(0, 0, -16, 15, 0.8, 0.9, COLORS.wood);
      W.box(0, 1.0, -26, 15, 0.5, 0.6, 0xc0392b);
      W.box(-7.2, 0, -26, 0.3, 1.0, 0.3, 0x555555); W.box(7.2, 0, -26, 0.3, 1.0, 0.3, 0x555555);
      W.box(0, 0, -74, 16, 6, 1, COLORS.wall);
      W.box(0, 0, -50, 15, 1.1, 0.5, COLORS.wood);
      hud.setLegend(LEG_MOVE.concat(LEG_GUN.slice(0, 3)));
    }

    // ---------- lesson script ----------
    const steps = [
      { key: 'ls', obj: 'Walk into the yellow ring',
        say: 'This is first-person view: you see through your own eyes. Push the LEFT stick forward to walk. Walk into the yellow ring.',
        enter() { addRings([[0, -8]]); }, done: () => ringIx >= rings.length },
      { key: 'rs', obj: 'Turn and look at the tall red tower',
        say: 'The RIGHT stick turns your head. Push it sideways to look around. Find the tall red tower and look straight at it.',
        enter() { lookMarks.push(lessonTower); this.t = 0; },
        done(dt) { const a = angleTo(lessonTower.x, lessonTower.y, lessonTower.z); this.t = a < 0.25 ? this.t + dt : 0; return this.t > 0.4; } },
      { key: 'cross', obj: 'Jump over the log, then walk into the ring',
        say: 'Great! Now turn back to the path. Press the CROSS button to jump. Jump over the wooden log and walk into the ring.',
        enter() { lookMarks.length = 0; addRings([[0, -20]]); }, done: () => ringIx >= rings.length },
      { key: 'circle', obj: 'Crouch under the red bar, then reach the ring',
        say: 'Press the CIRCLE button to crouch down low. Sneak under the red bar and walk into the ring. Press circle again to stand up.',
        enter() { addRings([[0, -30]]); }, done: () => ringIx >= rings.length },
      { key: 'l3', obj: 'Sprint to the far ring: click the left stick in',
        say: 'To run, push the LEFT stick down into the controller until it clicks, while you walk. That is called L3. Sprint to the far ring.',
        enter() { addRings([[0, -46]]); }, done: () => ringIx >= rings.length },
      { key: 'l2', obj: 'Hold L2 to aim, pull R2 to shoot. Hit 3 targets',
        say: 'Now aiming. Hold L2, the back trigger on the left, to aim carefully. While holding it, pull R2 on the right to shoot. Hit the three red targets.',
        enter() {
          armed = true; gun.visible = true; sp.trigger('right', 'weapon', { start: 0.3, end: 0.6, strength: 0.6 });
          ammo[0] = 6;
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
    gun.visible = armed;
    if (armed) sp.trigger('right', 'weapon', { start: 0.3, end: 0.6, strength: 0.6 });
    spawn.copy(body.pos); spawnYaw = yaw;
    sp.light(0, 80, 255);
    hud.objective.style.whiteSpace = 'pre-line';
    if (lesson) nextStep(); else say(`${LEVELS[levelIx].name}. ${LEVELS[levelIx].desc}`);

    // ---------- helpers ----------
    const tmpV = new THREE.Vector3(), fwd = new THREE.Vector3(), eyePos = new THREE.Vector3();
    function camForward(out) { return out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); }
    function angleTo(x, y, z) {
      camForward(fwd);
      tmpV.set(x - camera.position.x, y - camera.position.y, z - camera.position.z).normalize();
      return Math.acos(clamp(fwd.dot(tmpV), -1, 1));
    }

    function damageTarget(t, dmg) {
      t.hp -= dmg;
      if (t.hp <= 0 && t.alive) { t.alive = false; t.g.visible = false; sfx('success'); }
    }
    function damageDrone(d, dmg) {
      d.hp -= dmg;
      sfx('hit');
      if (d.hp <= 0 && d.alive) { d.alive = false; d.g.visible = false; sfx('success'); sp.rumble(0.4, 0.2, 120); }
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
      for (const d of drones) if (d.alive) test(d.pos.x, d.pos.y, d.pos.z, 0.7, d, 'd');
      if (best) {
        hits++;
        hud.hit();
        sfx('hit');
        sp.rumble(0.2, 0.3, 60);
        if (bestKind === 't') damageTarget(best, dmg); else damageDrone(best, dmg);
      }
      return best;
    }

    function fire() {
      const w = WEAPONS[weaponIx];
      if (reloadT > 0 || fireCd > 0) return;
      if (ammo[weaponIx] <= 0) {
        if (pad.pressed('r2')) { sfx('click'); hud.setPrompt([['square', 'Reload']]); }
        return;
      }
      ammo[weaponIx]--;
      shots++;
      fireCd = w.rate;
      flashT = 0.05;
      recoil = 0.06;
      pitch = clamp(pitch + (w.auto ? 0.006 : 0.012), -1.4, 1.4);
      sfx('shoot');
      sp.rumble(0.15, w.auto ? 0.25 : 0.45, 70);
      shoot(w.dmg);
    }

    function startReload() {
      const w = WEAPONS[weaponIx];
      if (reloadT > 0 || ammo[weaponIx] >= w.mag) return false;
      reloadT = w.reload;
      sfx('click');
      return true;
    }

    function throwNade() {
      if (grenades <= 0) { toast('No throwables left. Open a green supply box with R1.'); return; }
      grenades--;
      camForward(fwd);
      const m = W.mesh(W.sphereGeo, 0x2c3e50, camera.position.x, camera.position.y - 0.2, camera.position.z, 0.15, 0.15, 0.15);
      nades.push({ m, pos: m.position, vel: new THREE.Vector3(fwd.x * 14, fwd.y * 14 + 5, fwd.z * 14), t: 1.6 });
      sfx('whoosh');
      sp.rumble(0.2, 0, 80);
    }

    function explode(p) {
      const m = W.mesh(W.sphereGeo, COLORS.orb, p.x, p.y, p.z, 0.5, 0.5, 0.5, scene, true);
      booms.push({ m, t: 0.3 });
      sfx('bump');
      sp.rumble(0.6, 0.8, 250);
      for (const t of targets) if (t.alive && t.g.position.distanceTo(p) < 4) { hits++; damageTarget(t, 5); }
      for (const d of drones) if (d.alive && d.pos.distanceTo(p) < 4.5) damageDrone(d, 3);
    }

    function melee() {
      sfx('whoosh');
      recoil = 0.15;
      camForward(fwd);
      let hit = false;
      const near = (px, py, pz) => {
        tmpV.set(px - camera.position.x, py - camera.position.y, pz - camera.position.z);
        return tmpV.length() < 2.8 && tmpV.normalize().dot(fwd) > 0.6;
      };
      for (const t of targets) if (t.alive && near(t.g.position.x, t.g.position.y, t.g.position.z)) { damageTarget(t, 5); hit = true; }
      for (const d of drones) if (d.alive && near(d.pos.x, d.pos.y, d.pos.z)) { damageDrone(d, 2); hit = true; }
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
      if (rings.length) parts.push(`Rings  ${ringIx} / ${rings.length}`);
      if (targets.length) parts.push(`Targets  ${targets.filter((t) => !t.alive).length} / ${targets.length}`);
      if (drones.length) parts.push(`Drones  ${drones.filter((d) => !d.alive).length} / ${drones.length}`);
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
        summary = `Reached all ${rings.length} rings in ${Math.round(elapsed)} seconds.`;
      } else if (levelIx <= 4) {
        stars = starsFrom(acc, 0.8);
        score = Math.round(1000 * acc + Math.max(0, 1500 - elapsed * 10));
        summary = `All targets hit. Accuracy ${Math.round(acc * 100)}%.`;
      } else {
        stars = deaths === 0 ? (hurtCount <= 3 ? 3 : 2) : 1;
        score = Math.round(drones.length * 200 + acc * 1000 - hurtCount * 20);
        summary = `Cleared ${drones.length} drones. Hit ${hurtCount} times, accuracy ${Math.round(acc * 100)}%.`;
      }
      sfx('levelup');
      hud.message('Level complete', 3);
      say(stars === 3 ? 'Brilliant! Level complete.' : 'Well done! Level complete.');
      endWith({ stars, score: Math.max(0, score), summary }, 3);
    }

    // ---------- main update ----------
    function update(dtRaw) {
      const dt = Math.min(0.05, dtRaw || 0.016);
      elapsed += dt;
      hud.update(dt, pad);

      if (finishT > 0) {
        finishT -= dt;
        if (finishT <= 0 && finishResult) {
          const r = finishResult; finishResult = null;
          try { if (opts.onComplete) opts.onComplete(r); } catch (e) { console.error(e); }
        }
      }

      if (pad.pressed('touchpad')) { hud.toggleMap(); sfx('click'); }
      if (pad.pressed('up')) { torchOn = !torchOn; torch.intensity = torchOn ? 40 : 0; sfx('click'); toast(torchOn ? 'Flashlight on' : 'Flashlight off'); }

      // ---- look ----
      const ads = armed && reloadT <= 0 && (pad.down('l2') || (pad.l2v || 0) > 0.3);
      let mult = ads ? 0.55 : 1;
      if (armed) {
        let near = false;
        for (const t of targets) if (t.alive && angleTo(t.g.position.x, t.g.position.y, t.g.position.z) < 0.06) { near = true; break; }
        if (!near) for (const d of drones) if (d.alive && angleTo(d.pos.x, d.pos.y, d.pos.z) < 0.06) { near = true; break; }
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
      if (mag < 0.2 || mvz > 0.3) sprint = false;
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
      if (landed) sp.rumble(0.1, 0.25, 70);
      if (body.onGround && mag > 0.2) { stepSnd -= dt * (sprint ? 1.6 : 1); if (stepSnd <= 0) { stepSnd = 0.45; sfx('step'); } }
      body.pos.x = clamp(body.pos.x, -120, 120); body.pos.z = clamp(body.pos.z, -120, 120);

      // ---- weapon ----
      let promptItems = null;
      if (armed) {
        if (pad.pressed('triangle') && reloadT <= 0 && !lesson && levelIx >= 4) {
          weaponIx = (weaponIx + 1) % WEAPONS.length;
          setWeaponModel();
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
      const gx = ads ? 0 : 0.26, gy = ads ? -0.16 : -0.24, gz = ads ? -0.45 : -0.55;
      const rl = reloadT > 0 ? 0.25 : 0;
      gun.position.x += (gx - gun.position.x) * Math.min(1, dt * 14);
      gun.position.y += (gy - rl - gun.position.y) * Math.min(1, dt * 14);
      gun.position.z += (gz + recoil - gun.position.z) * Math.min(1, dt * 20);
      gun.rotation.x = rl * 2;
      recoil = Math.max(0, recoil - dt * 0.6);
      flashT -= dt;
      muzzle.visible = flashT > 0;
      fovNow += ((ads ? 45 : sprint ? 76 : 70) - fovNow) * Math.min(1, dt * 12);
      if (Math.abs(camera.fov - fovNow) > 0.01) { camera.fov = fovNow; camera.updateProjectionMatrix(); }
      hud.crosshair(armed && !hud.mapVisible());

      camera.position.set(body.pos.x, body.pos.y + eye, body.pos.z);
      camera.rotation.set(pitch, yaw, 0);

      // ---- rings ----
      const r = rings[ringIx];
      if (r) {
        r.g.userData.torus.rotation.y += dt * 1.5;
        if (Math.hypot(body.pos.x - r.x, body.pos.z - r.z) < 1.5 && Math.abs(body.pos.y - r.y) < 2.5) {
          r.g.visible = false;
          ringIx++;
          sfx('pickup');
          sp.rumble(0.2, 0.2, 90);
          if (rings[ringIx]) rings[ringIx].g.visible = true;
        }
      }

      // ---- targets ----
      for (const t of targets) {
        if (!t.alive || !t.move) continue;
        t.phase += dt * t.move.speed;
        t.g.position.x = t.x + Math.sin(t.phase) * t.move.amp;
      }

      // ---- drones ----
      const pcx = body.pos.x, pcy = body.pos.y + 1.1, pcz = body.pos.z;
      for (const d of drones) {
        if (!d.alive) continue;
        d.bob += dt;
        if (d.pos.distanceTo(d.goal) < 0.5 || Math.random() < dt * 0.15) {
          d.goal.set((Math.random() * 2 - 1) * (arenaHalf - 5), 2.2 + Math.random() * 2.5, (Math.random() * 2 - 1) * (arenaHalf - 5));
        }
        tmpV.subVectors(d.goal, d.pos);
        const dl = tmpV.length();
        if (dl > 0.01) d.pos.addScaledVector(tmpV, Math.min(dl, droneCfg.speed * dt) / dl);
        d.g.position.set(d.pos.x, d.pos.y + Math.sin(d.bob * 2) * 0.15, d.pos.z);
        d.g.rotation.y = Math.atan2(-(pcx - d.pos.x), -(pcz - d.pos.z));
        d.fireT -= dt;
        const distP = Math.hypot(pcx - d.pos.x, pcy - d.pos.y, pcz - d.pos.z);
        if (d.fireT <= 0 && distP < 38) {
          d.fireT = droneCfg.interval * (0.8 + Math.random() * 0.4);
          tmpV.set(pcx - d.pos.x, pcy - d.pos.y, pcz - d.pos.z).normalize();
          if (W.raycast(d.pos, tmpV, distP) >= distP - 0.5) {
            const m = W.mesh(W.sphereGeo, COLORS.orb, d.pos.x, d.pos.y, d.pos.z, 0.28, 0.28, 0.28, scene, true);
            orbs.push({ m, pos: m.position, vel: tmpV.clone().multiplyScalar(droneCfg.orbSpeed), life: 9 });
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
        if (dead) { scene.remove(o.m); orbs.splice(i, 1); }
      }

      // ---- throwables ----
      for (let i = nades.length - 1; i >= 0; i--) {
        const n = nades[i];
        n.vel.y -= 20 * dt;
        n.pos.addScaledVector(n.vel, dt);
        if (n.pos.y < 0.15) { n.pos.y = 0.15; n.vel.y *= -0.35; n.vel.x *= 0.6; n.vel.z *= 0.6; }
        n.t -= dt;
        if (n.t <= 0) { explode(n.pos); scene.remove(n.m); nades.splice(i, 1); }
      }
      for (let i = booms.length - 1; i >= 0; i--) {
        const b = booms[i];
        b.t -= dt;
        const s = 0.5 + (0.3 - b.t) * 12;
        b.m.scale.set(s, s, s);
        if (b.t <= 0) { scene.remove(b.m); booms.splice(i, 1); }
      }

      // ---- supply crates (R1) ----
      let nearCrate = null;
      for (const c of crates) {
        if (c.cd > 0) { c.cd -= dt; if (c.cd <= 0) c.m.material = W.mat(0x2f8f4f); continue; }
        if (Math.hypot(body.pos.x - c.x, body.pos.z - c.z) < 2.4) nearCrate = c;
      }
      if (nearCrate) {
        if (!promptItems) promptItems = [['r1', 'Open supply box']];
        if (pad.pressed('r1')) {
          WEAPONS.forEach((w, i) => { ammo[i] = w.mag; });
          grenades = 3; health = 100;
          nearCrate.cd = 25;
          nearCrate.m.material = W.mat(0x666666);
          sfx('pickup');
          toast('Ammo, health and throwables refilled');
        }
      }
      hud.setPrompt(promptItems);

      // ---- health regen ----
      regenWait -= dt;
      if (regenWait <= 0 && health < 100) health = Math.min(100, health + 20 * dt);

      // ---- stats ----
      let st = '';
      if (drones.length) st += `Health  ${Math.ceil(health)}<br>`;
      if (armed) {
        const w = WEAPONS[weaponIx];
        st += `${w.name}  <b>${ammo[weaponIx]}</b> / ${w.mag}<br>`;
        if (!lesson && levelIx >= 5) st += `Throwables  ${grenades}<br>`;
      }
      if (crouch) st += 'Crouching<br>'; else if (sprint) st += 'Sprinting<br>';
      if (lesson) st += `${Math.max(0, Math.ceil(capSec - elapsed))} s left`;
      hud.setStats(st);
      hud.setObjective(lesson ? 'Lesson' : LEVELS[levelIx].name, objectiveText());

      // ---- map ----
      if (hud.mapVisible()) {
        const marks = [];
        if (rings[ringIx]) marks.push({ x: rings[ringIx].x, z: rings[ringIx].z, color: '#ffd400', r: 14 });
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
              rings.forEach((rr) => { rr.g.visible = false; }); ringIx = rings.length;
              targets.forEach((t) => { t.alive = false; t.g.visible = false; });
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
        W.dispose();
      },
    };
  },
};
