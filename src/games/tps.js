// Third-person action game: little hero, orbit camera, gems, platforms and gentle slimes.
import {
  THREE, clamp, createTpsWorld, createBody, stepBody, lookDelta, curve, safePad, ARENA,
} from './tps-world.js';
import { createHero, createSlimeKit, heartGeo } from './tps-hero.js';
import { createTpsHud } from './tps-hud.js';

const LEVELS = [
  { name: 'Walk to the Gem', desc: 'Left stick runs. Collect the shiny gems. Nothing can hurt you.' },
  { name: 'Camera Around', desc: 'Right stick swings the camera. Find gems hidden behind you.' },
  { name: 'Hop Up', desc: 'Cross jumps. Hop up the blocks to reach the gems.' },
  { name: 'First Slimes', desc: 'Square attacks. Bop the sleepy slimes.' },
  { name: 'Roll and Smash', desc: 'Circle rolls out of the way, Triangle is a strong attack.' },
  { name: 'Lock-On and Block', desc: 'L1 locks on, hold R1 to block the slime spit.' },
  { name: 'Adventure', desc: 'Gems, jumps and slimes together. D-pad picks an item.' },
  { name: 'Real Encounter', desc: 'A normal action-game fight. Use everything you know.' },
];

const MAX_HEARTS = 5;
const ITEMS = ['Potion', 'Bomb'];

export default {
  id: 'tps',
  title: 'Third-Person',
  icon: '🗡️',
  blurb: 'Guide a little hero from behind: run, jump, roll and fight friendly slimes.',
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

    const W = createTpsWorld(ctx, { fov: 58 });
    const { scene, camera } = W;
    const hud = createTpsHud(ctx, W);

    // ---------- shared fx materials / geometry ----------
    const K = W.keep;
    const glow = (color, o = {}) => K(new THREE.MeshStandardMaterial(Object.assign({ color, emissive: color, emissiveIntensity: 1.6, roughness: 0.25 }, o)));
    const add = (color) => K(new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    const FX = {
      gem: K(new THREE.MeshStandardMaterial({ color: 0x4feaff, emissive: 0x22b8ff, emissiveIntensity: 1.1, roughness: 0.08, metalness: 0.1, flatShading: true })),
      beam: K(new THREE.MeshBasicMaterial({ map: W.tex.beam, color: 0x2fb8ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })),
      ring: K(new THREE.MeshBasicMaterial({ map: W.tex.blob, color: 0x5fe8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })),
      bolt: glow(0x7fc8ff, { emissiveIntensity: 2.2 }), boltHalo: add(0x3f8cff),
      spit: glow(0xc58cff, { emissiveIntensity: 1.2 }), spitHalo: add(0x9a4cff),
      bomb: K(new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.4, metalness: 0.3 })),
      boom: add(0xffa030), boomCore: add(0xfff0a0),
      heart: glow(0xff3b5c, { emissiveIntensity: 0.6, roughness: 0.3 }),
      lock: glow(0xff4a4a, { emissiveIntensity: 1.2 }),
      white: K(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    };
    const GEO = {
      gem: K(new THREE.OctahedronGeometry(0.42, 0)),
      beam: K(new THREE.CylinderGeometry(0.1, 0.32, 22, 10, 1, true).translate(0, 11, 0)),
      ring: K(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2)),
      ball: K(new THREE.SphereGeometry(1, 16, 12)),
      heart: K(heartGeo()),
      lock: K(new THREE.ConeGeometry(0.22, 0.42, 4)),
    };
    const meshAt = (geo, mat, x, y, z, s = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.setScalar(s); scene.add(m); return m; };
    const makeSlime = createSlimeKit(W);

    // ---------- hero ----------
    const body = createBody(0, 0, 0, { radius: 0.4, height: 1.6 });
    const H = createHero(W);
    const hero = H.root;
    hero.scale.setScalar(0.92);
    scene.add(hero);
    const heroBlob = W.blob(1.5);
    let landT = 0;

    let face = 0;
    const vel = new THREE.Vector2();
    let camYaw = 0, camPitch = 0.2, camDist = 4.6;
    const camPos = new THREE.Vector3(0.9, 2.6, 4.8);
    const camTarget = new THREE.Vector3();
    let hearts = MAX_HEARTS, invuln = 0, hurtCount = 0, deaths = 0;
    let rollT = 0, rollCd = 0, rollDir = new THREE.Vector2(), rolls = 0;
    let atkT = 0, atkKind = null, atkHitDone = false, heavyHits = 0;
    let blocking = false, blocks = 0;
    let lock = null;
    let item = 0;
    const itemCount = [2, 3];
    let boltCd = 0;
    let shieldV = 100, shieldT = 0, ammo = 12, ammoT = 0, itemFlash = 0;
    let walkPhase = 0, stepSnd = 0;
    let elapsed = 0;
    let finished = false, finishT = -1, finishResult = null;
    const spawn = new THREE.Vector3();
    let camTurned = 0;

    // ---------- entities ----------
    const gems = [];   // {m, beam, x, y, z, got}
    const slimes = []; // see addSlime
    const spits = [];  // {m, pos, vel, life}
    const bolts = [];
    const bombs = [];
    const booms = [];
    const pickups = []; // hearts {m, pos}
    let slimeCfg = { speed: 2, hop: 1.6, aggro: 9, dmg: 1 };
    const lockMark = meshAt(GEO.lock, FX.lock, 0, 0, 0);
    lockMark.rotation.x = Math.PI;
    lockMark.visible = false;

    function addGem(x, y, z) {
      const m = meshAt(GEO.gem, FX.gem, x, y + 1.0, z, 1.35);
      m.scale.y = 1.9;
      const beam = meshAt(GEO.beam, FX.beam, x, y, z);
      const ring = meshAt(GEO.ring, FX.ring, x, y + 0.03, z);
      beam.renderOrder = 2; ring.renderOrder = 2;
      const g = { m, beam, ring, x, y, z, got: false };
      gems.push(g);
      return g;
    }
    function hideGem(g) { g.got = true; g.m.visible = false; g.beam.visible = false; g.ring.visible = false; }

    const SLIME_COL = [0x5fe05a, 0x4fd0ff, 0xffc83a];
    function addSlime(x, z, o = {}) {
      const hp = o.hp || 1;
      const big = o.big ? 1.7 : 1;
      const color = o.spit ? 0x9a5cf0 : o.big ? 0xff6a4a : SLIME_COL[slimes.length % SLIME_COL.length];
      const kit = makeSlime(color, big, o.spit ? 'spit' : 'normal');
      const g = kit.g;
      g.position.set(x, 0, z);
      scene.add(g);
      const shadow = W.blob(1.5 * big);
      const s = {
        g, blob: kit.holder, mat: kit.mat, shadow, pos: g.position, vy: 0, vx: 0, vz: 0, hp, maxHp: hp, alive: true, big,
        hopT: 1 + Math.random() * 2, hurtT: 0, spit: !!o.spit, spitT: 2 + Math.random() * 2,
        passive: !!o.passive, home: new THREE.Vector3(x, 0, z), touchCd: 0, r: 0.55 * big, color,
      };
      slimes.push(s);
      return s;
    }

    const LEG_BASE = [['ls', 'Run'], ['rs', 'Camera']];
    const LEG_ALL = [['ls', 'Run'], ['rs', 'Camera'], ['cross', 'Jump'], ['circle', 'Roll'], ['square', 'Attack'], ['triangle', 'Strong attack'],
      ['l1', 'Lock on'], ['r1', 'Block'], ['l2', 'Aim magic'], ['r2', 'Cast / attack'], ['left', 'Pick item'], ['down', 'Use item'], ['touchpad', 'Map']];

    function stairs(x0, z0, dx, dz, n, stepH) {
      const tops = [];
      for (let i = 0; i < n; i++) {
        const h = stepH * (i + 1);
        const x = x0 + dx * i, z = z0 + dz * i;
        W.box(x, 0, z, 2.6, h, 2.6, i % 2 ? 'crate' : 'plank');
        tops.push([x, h, z]);
      }
      return tops;
    }

    function buildLevel(ix) {
      let legend = LEG_BASE.concat([['touchpad', 'Map']]);
      if (ix === 0) {
        addGem(0, 0, -8); addGem(5, 0, -16); addGem(-4, 0, -24);
      } else if (ix === 1) {
        [[-3, 0], [3, 0], [0, -3.5], [0, 3.5]].forEach(([x, z]) => W.box(x * 2.2, 0, z * 2.2, 1.6, 3.5, 1.6, 'stone'));
        addGem(0, 0, 10); addGem(11, 0, 0); addGem(-11, 0, 0); addGem(0, 0, -12); addGem(10, 0, 12); addGem(-10, 0, -12);
      } else if (ix === 2) {
        legend = LEG_BASE.concat([['cross', 'Jump'], ['touchpad', 'Map']]);
        stairs(0, -6, 0, -3, 4, 1).forEach(([x, h, z], i) => { if (i % 2) addGem(x, h, z); });
        stairs(8, -14, 3, 0, 4, 1).slice(-1).forEach(([x, h, z]) => addGem(x, h, z));
        stairs(-8, -12, -3, -1, 5, 1).slice(-1).forEach(([x, h, z]) => addGem(x, h, z));
        addGem(0, 0, -22);
      } else {
        const L = {
          3: { legend: [['cross', 'Jump'], ['square', 'Attack']], cfg: { speed: 1.2, hop: 2.4, aggro: 5, dmg: 1 } },
          4: { legend: [['cross', 'Jump'], ['circle', 'Roll'], ['square', 'Attack'], ['triangle', 'Strong attack']], cfg: { speed: 2.2, hop: 1.6, aggro: 9, dmg: 1 } },
          5: { legend: [['cross', 'Jump'], ['circle', 'Roll'], ['square', 'Attack'], ['triangle', 'Strong attack'], ['l1', 'Lock on'], ['r1', 'Block']], cfg: { speed: 2.4, hop: 1.5, aggro: 11, dmg: 1, spitSpeed: 5, spitEvery: 3.5 } },
          6: { legend: null, cfg: { speed: 2.8, hop: 1.3, aggro: 12, dmg: 1, spitSpeed: 6.5, spitEvery: 3 } },
          7: { legend: null, cfg: { speed: 4, hop: 0.9, aggro: 18, dmg: 1, spitSpeed: 10, spitEvery: 2 } },
        }[ix];
        slimeCfg = L.cfg;
        legend = L.legend ? LEG_BASE.concat(L.legend, [['touchpad', 'Map']]) : LEG_ALL;
        if (ix === 3) { [[-4, -10], [4, -12], [0, -18], [-6, -22]].forEach(([x, z]) => addSlime(x, z, { hp: 1 })); }
        if (ix === 4) { [[-5, -10], [5, -12], [0, -18], [-7, -20], [7, -22]].forEach(([x, z]) => addSlime(x, z, { hp: 3 })); }
        if (ix === 5) {
          [[-6, -12], [6, -12], [0, -20]].forEach(([x, z]) => addSlime(x, z, { hp: 2 }));
          [[-8, -22], [8, -22], [0, -28]].forEach(([x, z]) => addSlime(x, z, { hp: 2, spit: true }));
        }
        if (ix === 6) {
          stairs(10, -6, 0, -3, 4, 1).forEach(([x, h, z], i) => { if (i === 3) addGem(x, h, z); });
          stairs(-10, -6, 0, -3, 4, 1).forEach(([x, h, z], i) => { if (i === 3) addGem(x, h, z); });
          addGem(0, 0, -30);
          [[-4, -12], [4, -14], [0, -22], [-12, -24], [12, -24]].forEach(([x, z]) => addSlime(x, z, { hp: 3 }));
          [[-6, -30], [6, -30], [0, -36]].forEach(([x, z]) => addSlime(x, z, { hp: 2, spit: true }));
        }
        if (ix === 7) {
          const half = 26;
          W.box(0, 0, -half - 10, half * 2, 3, 1, 'stone'); W.box(-half, 0, -10, 1, 3, half * 2, 'stone'); W.box(half, 0, -10, 1, 3, half * 2, 'stone');
          [[-8, -8], [8, -8], [0, -20], [-14, -24], [14, -24]].forEach(([x, z]) => W.box(x, 0, z, 2, 1.8, 2, 'crate'));
          for (let i = 0; i < 10; i++) addSlime(-18 + i * 4, -14 - (i % 3) * 6, { hp: 3 });
          for (let i = 0; i < 4; i++) addSlime(-15 + i * 10, -30, { hp: 3, spit: true });
          addSlime(-6, -26, { hp: 8, big: true }); addSlime(6, -26, { hp: 8, big: true });
          addGem(0, 1.8, -20);
        }
        body.pos.set(0, 0, 4);
      }
      hud.setLegend(legend);
    }

    // ---------- lesson ----------
    let dummies = [];
    function buildLesson() {
      W.box(0, 0, -16, 3, 1.0, 3, 'crate');
      hud.setLegend([['ls', 'Run'], ['rs', 'Camera'], ['cross', 'Jump'], ['circle', 'Roll'], ['square', 'Attack'], ['triangle', 'Strong attack'], ['l1', 'Lock on'], ['r1', 'Block']]);
    }
    const steps = [
      { key: 'ls', obj: 'Run to the shiny gem',
        say: 'This is third-person view: you see your hero from behind. Push the LEFT stick to run. Collect the shiny blue gem.',
        enter() { addGem(0, 0, -8); }, done: () => gems.every((g) => g.got) },
      { key: 'rs', obj: 'Swing the camera around and find the gem behind you',
        say: 'The RIGHT stick swings the camera around your hero. Push it sideways to look behind you. There is a gem back there. Go and get it!',
        enter() { addGem(0, 0, 6); camTurned = 0; }, done: () => gems.every((g) => g.got) },
      { key: 'cross', obj: 'Jump onto the block and get the gem',
        say: 'Press the CROSS button to jump. Hop onto the wooden block to grab the gem on top.',
        enter() { addGem(0, 1, -16); }, done: () => gems.every((g) => g.got) },
      { key: 'circle', obj: 'Press Circle to roll. Roll 2 times',
        say: 'Press the CIRCLE button to do a quick roll. Rolling gets you out of trouble. Try it twice.',
        enter() { rolls = 0; }, done: () => rolls >= 2 },
      { key: 'square', obj: 'Press Square to attack the sleepy slime',
        say: 'Here is a sleepy slime. It will not hurt you. Walk up to it and press the SQUARE button to attack.',
        enter() { dummies = [addSlime(body.pos.x + 2, body.pos.z - 5, { hp: 3, passive: true })]; },
        done: () => dummies.every((s) => !s.alive) },
      { key: 'triangle', obj: 'Press Triangle for a strong attack',
        say: 'The TRIANGLE button is a slower, stronger attack. Use it on this slime.',
        enter() { heavyHits = 0; dummies = [addSlime(body.pos.x - 2, body.pos.z - 5, { hp: 3, passive: true })]; },
        done: () => heavyHits >= 1 },
      { key: 'l1', obj: 'Press L1 to lock on to the slime',
        say: 'Press L1, the top button on the left, to lock on. The camera keeps the slime in view for you.',
        enter() { if (!dummies.some((s) => s.alive)) dummies = [addSlime(body.pos.x, body.pos.z - 6, { hp: 2, passive: true })]; },
        done: () => !!lock },
      { key: 'r1', obj: 'Hold R1 to block the purple slime\'s spit (2 times)',
        say: 'A purple slime spits slow bubbles. Face it and HOLD the R1 button to raise your shield and block. Block two bubbles.',
        enter() {
          blocks = 0;
          slimeCfg = { speed: 0, hop: 99, aggro: 0, dmg: 1, spitSpeed: 4, spitEvery: 2.6 };
          const s = addSlime(body.pos.x + 1, body.pos.z - 8, { hp: 2, spit: true, passive: true });
          s.spitT = 1.5;
          lock = s;
        },
        done: () => blocks >= 2 },
    ];
    let stepIx = -1, stepT = 0, hintT = 0;
    function nextStep() {
      stepIx++; stepT = 0; hintT = 0;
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
      say(all ? 'Fantastic! You know every move an action adventure needs. Well done!'
        : 'Lovely work. That is enough for now, and we can practise the rest any time.');
      hud.message(all ? 'Lesson complete' : 'Nice work', 4);
      hud.focus(null);
      endWith({ stars: all ? 3 : doneCount >= 5 ? 2 : 1, score: doneCount * 100, summary: `Learned ${doneCount} of ${steps.length} third-person controls.` }, 3.5);
    }
    function endWith(result, delay) { finished = true; finishResult = result; finishT = delay; sp.trigger('right', 'off'); }

    if (lesson) buildLesson(); else buildLevel(levelIx);
    spawn.copy(body.pos);
    {
      // keep gameplay space clear of decoration: gems, slimes, blocks, the lesson's spawn area
      const keepClear = [[0, 0], [0, -8], [0, -16], [0, 6], [0, -24]];
      gems.forEach((g) => keepClear.push([g.x, g.z]));
      slimes.forEach((sl) => keepClear.push([sl.pos.x, sl.pos.z]));
      W.colliders.forEach((c) => { if (c.kind === 'block') for (let x = c.minX; x <= c.maxX + 0.01; x += 3) for (let z = c.minZ; z <= c.maxZ + 0.01; z += 3) keepClear.push([x, z]); });
      W.placeDecor(keepClear);
    }
    sp.light(40, 200, 120);
    sp.trigger('right', 'feedback', { position: 0.3, strength: 0.4 });
    if (lesson) nextStep(); else say(`${LEVELS[levelIx].name}. ${LEVELS[levelIx].desc}`);

    // ---------- combat ----------
    const tmp = new THREE.Vector3(), fwd = new THREE.Vector3();
    function heroForward(out) { return out.set(-Math.sin(face), 0, -Math.cos(face)); }
    function nearestSlime(maxD) {
      let best = null, bd = maxD;
      for (const s of slimes) { if (!s.alive) continue; const d = s.pos.distanceTo(body.pos); if (d < bd) { bd = d; best = s; } }
      return best;
    }
    function hurtSlime(s, dmg, kb) {
      if (!s.alive) return;
      s.hp -= dmg;
      s.hurtT = 0.25;
      tmp.subVectors(s.pos, body.pos).setY(0).normalize();
      s.vx = tmp.x * kb; s.vz = tmp.z * kb; s.vy = 3;
      sfx('hit');
      if (s.hp <= 0) {
        s.alive = false;
        s.g.visible = false; s.shadow.visible = false;
        sfx('success');
        hud.feed('Slime defeated  +100', '#9cf06a');
        if (lock === s) lock = null;
        if (!lesson && Math.random() < 0.35) {
          const m = meshAt(GEO.heart, FX.heart, s.pos.x, 0.7, s.pos.z, 1.1);
          pickups.push({ m, pos: m.position });
        }
      }
    }
    function meleeHit(range, minDot, dmg, kb) {
      heroForward(fwd);
      let any = false;
      for (const s of slimes) {
        if (!s.alive) continue;
        tmp.subVectors(s.pos, body.pos); tmp.y = 0;
        const d = tmp.length();
        if (d < range + s.r && (d < 0.6 || tmp.normalize().dot(fwd) > minDot) && Math.abs(s.pos.y - body.pos.y) < 1.8) { hurtSlime(s, dmg, kb); any = true; }
      }
      return any;
    }
    function hurtHero(fromPos, dmg) {
      if (invuln > 0 || rollT > 0) return false;
      if (blocking && fromPos) {
        heroForward(fwd);
        tmp.subVectors(fromPos, body.pos).setY(0).normalize();
        if (tmp.dot(fwd) > 0.1) { blocks++; sfx('bump'); sp.rumble(0.2, 0.4, 90); hud.feed('Blocked!', '#7fd4ff'); shieldV = Math.max(0, shieldV - 25); shieldT = 2; return true; }
      }
      hearts -= dmg;
      hurtCount++;
      invuln = 1.2;
      hud.hurt();
      sfx('bump');
      sp.rumble(0.7, 0.5, 220);
      if (fromPos) { tmp.subVectors(body.pos, fromPos).setY(0).normalize(); vel.x = tmp.x * 8; vel.y = tmp.z * 8; body.vy = 4; }
      if (hearts <= 0) {
        deaths++;
        hearts = MAX_HEARTS;
        body.pos.copy(spawn); body.vy = 0; vel.set(0, 0);
        for (const o of spits) scene.remove(o.m);
        spits.length = 0;
        hud.message('Back to the start. No problem!', 2.5);
        say('No problem, you are back at the start with full hearts. Roll with circle to get away from slimes.');
      }
      return true;
    }
    function explode(p) {
      const m = meshAt(GEO.ball, FX.boom, p.x, p.y, p.z, 0.5);
      const c = meshAt(GEO.ball, FX.boomCore, p.x, p.y, p.z, 0.3);
      m.add(c); c.position.set(0, 0, 0); c.scale.setScalar(0.6);
      booms.push({ m, t: 0.35 });
      sfx('bump');
      sp.rumble(0.6, 0.8, 250);
      for (const s of slimes) if (s.alive && s.pos.distanceTo(p) < 3.5) hurtSlime(s, 3, 6);
    }

    function objectiveText() {
      if (lesson) return stepIx >= 0 && stepIx < steps.length ? steps[stepIx].obj : 'Done!';
      const parts = [];
      if (gems.length) parts.push(`Gems  ${gems.filter((g) => g.got).length} / ${gems.length}`);
      if (slimes.length) parts.push(`Slimes  ${slimes.filter((s) => !s.alive).length} / ${slimes.length}`);
      return parts.join('   ·   ');
    }

    function finishLevel() {
      const stars = deaths > 0 ? 1 : hurtCount <= 1 ? 3 : 2;
      const score = Math.max(0, Math.round(gems.length * 300 + slimes.length * 200 - hurtCount * 50 + Math.max(0, 1000 - elapsed * 5)));
      const summary = `${gems.length ? `Collected ${gems.length} gems. ` : ''}${slimes.length ? `Defeated ${slimes.length} slimes. ` : ''}Took ${hurtCount} hits.`;
      sfx('levelup');
      hud.message('Level complete', 3);
      say(stars === 3 ? 'Brilliant! Level complete.' : 'Well done! Level complete.');
      endWith({ stars, score, summary }, 3);
    }

    // ---------- update ----------
    function update(dtRaw) {
      const dt = Math.min(0.05, dtRaw || 0.016);
      elapsed += dt;
      hud.update(dt, pad);
      if (finishT > 0) {
        finishT -= dt;
        if (finishT <= 0 && finishResult) { const r = finishResult; finishResult = null; try { if (opts.onComplete) opts.onComplete(r); } catch (e) { console.error(e); } }
      }
      if (pad.pressed('touchpad')) { hud.toggleMap(); sfx('click'); }

      const aiming = pad.down('l2') || (pad.l2v || 0) > 0.3;

      // ---- camera input ----
      const ld = lookDelta(pad, ctx.settings, dt, aiming ? 0.6 : 1);
      camYaw += ld.yaw;
      camTurned += Math.abs(ld.yaw);
      camPitch = clamp(camPitch - ld.pitch, -0.25, 1.1);

      // ---- lock-on ----
      if (pad.pressed('l1') || pad.pressed('r3')) {
        if (lock) { lock = null; sfx('click'); } else {
          lock = nearestSlime(18);
          if (lock) { sfx('ok'); sp.rumble(0.1, 0, 50); } else toast('No slime nearby to lock on to');
        }
      }
      if (lock && (!lock.alive || lock.pos.distanceTo(body.pos) > 24)) lock = null;

      // ---- movement ----
      const mx = curve(pad.lx || 0), mz = curve(pad.ly || 0);
      const mag = Math.min(1, Math.hypot(mx, mz));
      const cf = { x: -Math.sin(camYaw), z: -Math.cos(camYaw) }, cr = { x: Math.cos(camYaw), z: -Math.sin(camYaw) };
      let wx = cr.x * mx - cf.x * mz, wz = cr.z * mx - cf.z * mz;
      blocking = pad.down('r1') && rollT <= 0;
      const busy = atkT > 0 && atkKind === 'heavy';
      const speed = blocking ? 2.2 : aiming ? 3 : busy ? 1 : 6.2;

      if (rollCd > 0) rollCd -= dt;
      if (pad.pressed('circle') && rollT <= 0 && rollCd <= 0 && body.onGround) {
        rollT = 0.45; rollCd = 0.65; rolls++;
        if (mag > 0.2) rollDir.set(wx / mag, wz / mag); else rollDir.set(-Math.sin(face), -Math.cos(face));
        face = Math.atan2(-rollDir.x, -rollDir.y);
        sfx('whoosh'); sp.rumble(0.25, 0.1, 120);
      }
      let tx, tz;
      if (rollT > 0) {
        rollT -= dt;
        tx = rollDir.x * 11; tz = rollDir.y * 11;
      } else {
        tx = wx * speed; tz = wz * speed;
      }
      const k = Math.min(1, dt * (body.onGround ? 12 : 4));
      vel.x += (tx - vel.x) * k; vel.y += (tz - vel.y) * k;

      // facing
      let want = null;
      if (lock && rollT <= 0) want = Math.atan2(-(lock.pos.x - body.pos.x), -(lock.pos.z - body.pos.z));
      else if (aiming) want = camYaw;
      else if (mag > 0.15 && rollT <= 0) want = Math.atan2(-wx, -wz);
      if (want != null) {
        let d = want - face;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        face += d * Math.min(1, dt * 14);
      }

      if (pad.pressed('cross') && body.onGround && rollT <= 0) { body.vy = 9; body.onGround = false; sfx('jump'); sp.rumble(0.3, 0.1, 90); }
      const landed = stepBody(W, body, vel.x * dt, vel.y * dt, dt);
      if (landed) { sp.rumble(0.1, 0.25, 70); landT = 0.18; }
      if (landT > 0) landT -= dt;
      {
        // stay inside the town (terrain is flat in here; hills rise beyond)
        const ox = body.pos.x - ARENA.cx, oz = body.pos.z - ARENA.cz, r = Math.hypot(ox, oz), RMAX = 41;
        if (r > RMAX) { body.pos.x = ARENA.cx + ox / r * RMAX; body.pos.z = ARENA.cz + oz / r * RMAX; }
      }
      if (body.pos.y < -10) { body.pos.copy(spawn); body.vy = 0; }

      // ---- attacks ----
      if (atkT <= 0) {
        if (pad.pressed('square') || (pad.pressed('r2') && !aiming)) { atkT = 0.32; atkKind = 'light'; atkHitDone = false; sfx('whoosh'); }
        else if (pad.pressed('triangle')) { atkT = 0.7; atkKind = 'heavy'; atkHitDone = false; sp.rumble(0.1, 0, 200); }
      }
      if (atkT > 0) {
        atkT -= dt;
        if (atkKind === 'light') {
          const p = 1 - atkT / 0.32;
          if (!atkHitDone && p > 0.4) { atkHitDone = true; if (meleeHit(1.9, 0.3, 1, 4)) sp.rumble(0.3, 0.3, 80); }
        } else {
          const p = 1 - atkT / 0.7;
          if (!atkHitDone && p > 0.65) {
            atkHitDone = true;
            sfx('bump');
            sp.rumble(0.6, 0.9, 200);
            if (meleeHit(2.6, -0.1, 3, 9)) heavyHits++;
          }
        }
      }

      // magic bolt (L2 aim + R2)
      boltCd -= dt;
      hud.crosshair(aiming && !hud.mapVisible());
      if (aiming && (pad.pressed('r2') || (pad.r2v > 0.6 && boltCd <= 0)) && boltCd <= 0) {
        boltCd = 0.4;
        fwd.set(-Math.sin(camYaw) * Math.cos(camPitch * 0.5), -Math.sin(camPitch * 0.5) + 0.15, -Math.cos(camYaw) * Math.cos(camPitch * 0.5)).normalize();
        const m = meshAt(GEO.ball, FX.bolt, body.pos.x + Math.cos(face) * 0.35, body.pos.y + 1.35, body.pos.z - Math.sin(face) * 0.35, 0.16);
        const halo = new THREE.Mesh(GEO.ball, FX.boltHalo); halo.scale.setScalar(2.2); m.add(halo);
        ammo = Math.max(0, ammo - 1); ammoT = 0;
        bolts.push({ m, pos: m.position, vel: fwd.clone().multiplyScalar(22), life: 1.5 });
        sfx('shoot');
        sp.rumble(0.1, 0.3, 60);
      }

      // items
      if (pad.pressed('left') || pad.pressed('right')) { item = (item + 1) % ITEMS.length; itemFlash = 1.5; sfx('click'); toast(`Item: ${ITEMS[item]} (${itemCount[item]})`); }
      if (pad.pressed('down')) {
        if (itemCount[item] <= 0) toast(`No ${ITEMS[item]}s left`);
        else if (item === 0) {
          if (hearts >= MAX_HEARTS) toast('Your health is already full');
          else { itemCount[0]--; hearts = Math.min(MAX_HEARTS, hearts + 2); sfx('pickup'); hud.feed('+40 Health', '#9cf06a'); }
        } else {
          itemCount[1]--;
          heroForward(fwd);
          const m = meshAt(GEO.ball, FX.bomb, body.pos.x, body.pos.y + 1.4, body.pos.z, 0.22);
          bombs.push({ m, pos: m.position, vel: new THREE.Vector3(fwd.x * 9, 6, fwd.z * 9), t: 1.4 });
          sfx('whoosh');
        }
      }

      // ---- animation ----
      const hs = Math.hypot(vel.x, vel.y);
      walkPhase += dt * hs * 2.2;
      let atkP = null;
      if (atkT > 0) atkP = { kind: atkKind, p: atkKind === 'light' ? 1 - atkT / 0.32 : 1 - atkT / 0.7 };
      H.pose(dt, {
        speed: body.onGround ? Math.min(1, hs / 6.2) : 0, ground: body.onGround, vy: body.vy,
        roll: rollT > 0 ? 1 - rollT / 0.45 : -1, atk: atkP, block: blocking, aim: aiming && atkT <= 0, landT: Math.max(0, landT),
      });
      hero.position.copy(body.pos);
      hero.rotation.y = face;
      hero.visible = invuln <= 0 || Math.floor(invuln * 10) % 2 === 0;
      heroBlob.position.set(body.pos.x, W.groundAt(body.pos.x, body.pos.z, 0.2, body.pos.y) + 0.03, body.pos.z);
      { const hgt = body.pos.y - heroBlob.position.y; const sc = 1.5 / (1 + hgt * 0.35); heroBlob.scale.set(sc, 1, sc); }
      if (body.onGround && hs > 1) { stepSnd -= dt * hs / 6; if (stepSnd <= 0) { stepSnd = 0.35; sfx('step'); } }

      // ---- camera ----
      if (lock) {
        const want2 = Math.atan2(body.pos.x - lock.pos.x, body.pos.z - lock.pos.z);
        let d = want2 - camYaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        camYaw += d * Math.min(1, dt * 5);
        lockMark.visible = true;
        lockMark.position.set(lock.pos.x, lock.pos.y + 1.75 * lock.big + 0.3 + Math.sin(elapsed * 5) * 0.08, lock.pos.z);
      } else lockMark.visible = false;
      // over-the-shoulder: hero sits left of centre, camera offset to the right
      const dist = aiming ? 3.3 : camDist;
      const side = aiming ? 0.95 : 0.85;
      camTarget.set(body.pos.x + Math.cos(camYaw) * side, body.pos.y + (aiming ? 1.65 : 1.55), body.pos.z - Math.sin(camYaw) * side);
      tmp.set(Math.sin(camYaw) * Math.cos(camPitch), Math.sin(camPitch), Math.cos(camYaw) * Math.cos(camPitch));
      const hit = W.raycast(camTarget, tmp, dist + 0.3);
      const d2 = Math.max(1.0, Math.min(dist, hit - 0.3));
      const want3 = new THREE.Vector3().copy(camTarget).addScaledVector(tmp, d2);
      if (want3.y < 0.35) want3.y = 0.35;
      camPos.lerp(want3, Math.min(1, dt * 12));
      camera.position.copy(camPos);
      // keep the horizontal view on narrower screens (iPad 4:3): widen vertical FOV, capped
      const baseV = aiming ? 46 : 58, asp = camera.aspect || 16 / 9;
      const fovT = asp >= 16 / 9 ? baseV : Math.min(baseV + 16, 2 * Math.atan(Math.tan(baseV * Math.PI / 360) * (16 / 9) / asp) * 180 / Math.PI);
      if (Math.abs(camera.fov - fovT) > 0.05) { camera.fov += (fovT - camera.fov) * Math.min(1, dt * 10); camera.updateProjectionMatrix(); }
      camera.lookAt(camTarget);

      // ---- gems ----
      for (const g of gems) {
        if (g.got) continue;
        g.m.rotation.y += dt * 2;
        g.m.position.y = g.y + 1.0 + Math.sin(elapsed * 2.5 + g.x) * 0.12;
        g.ring.scale.setScalar(0.85 + Math.sin(elapsed * 3 + g.z) * 0.15);
        if (Math.hypot(body.pos.x - g.x, body.pos.z - g.z) < 1.2 && Math.abs(body.pos.y - g.y) < 1.4) {
          hideGem(g);
          sfx('pickup'); sp.rumble(0.2, 0.2, 90);
          hud.feed('+1 Gem', '#7fe6ff');
        }
      }
      for (let i = pickups.length - 1; i >= 0; i--) {
        const p = pickups[i];
        p.pos.y = 0.7 + Math.sin(elapsed * 3) * 0.1; p.m.rotation.y += dt * 2.5;
        if (Math.hypot(body.pos.x - p.pos.x, body.pos.z - p.pos.z) < 1.1) {
          hearts = Math.min(MAX_HEARTS, hearts + 1); sfx('pickup'); scene.remove(p.m); pickups.splice(i, 1); hud.feed('+20 Health', '#9cf06a');
        }
      }

      // ---- slimes ----
      if (invuln > 0) invuln -= dt;
      for (const s of slimes) {
        if (!s.alive) continue;
        const dx = body.pos.x - s.pos.x, dz = body.pos.z - s.pos.z, dist2 = Math.hypot(dx, dz);
        s.hurtT -= dt; s.touchCd -= dt;
        const onGround = s.pos.y <= 0.001;
        if (onGround && !s.passive) {
          s.vx *= 0.8; s.vz *= 0.8;
          s.hopT -= dt;
          if (s.hopT <= 0) {
            s.hopT = slimeCfg.hop * (0.8 + Math.random() * 0.4);
            let hx, hz;
            if (dist2 < slimeCfg.aggro && dist2 > 0.5) { hx = dx / dist2; hz = dz / dist2; } else {
              const a = Math.random() * 6.28; hx = Math.cos(a) * 0.5; hz = Math.sin(a) * 0.5;
              if (s.pos.distanceTo(s.home) > 5) { hx = (s.home.x - s.pos.x) / 5; hz = (s.home.z - s.pos.z) / 5; }
            }
            s.vy = 5; s.vx = hx * slimeCfg.speed * 1.8; s.vz = hz * slimeCfg.speed * 1.8;
          }
        } else if (onGround) { s.vx *= 0.8; s.vz *= 0.8; }
        s.vy -= 20 * dt;
        s.pos.x += s.vx * dt; s.pos.z += s.vz * dt; s.pos.y += s.vy * dt;
        if (s.pos.y < 0) { s.pos.y = 0; s.vy = 0; }
        const sq = onGround ? 1 + Math.sin(elapsed * 4 + s.home.x) * 0.04 : 1 + clamp(s.vy * 0.05, -0.25, 0.3);
        s.blob.scale.set(0.6 * s.big / Math.sqrt(sq), 0.6 * s.big * sq, 0.6 * s.big / Math.sqrt(sq));
        s.mat.emissiveIntensity = s.hurtT > 0 ? 1.4 : 0.12;
        s.mat.emissive.setHex(s.hurtT > 0 ? 0xffffff : s.color);
        s.shadow.position.set(s.pos.x, 0.03, s.pos.z);
        { const sc = 1.4 * s.big / (1 + s.pos.y * 0.4); s.shadow.scale.set(sc, 1, sc); }
        s.g.rotation.y = Math.atan2(-dx, -dz);
        if (!s.passive && dist2 < s.r + 0.5 && Math.abs(s.pos.y - body.pos.y) < 1.2 && s.touchCd <= 0) {
          s.touchCd = 1; hurtHero(s.pos, slimeCfg.dmg);
        }
        if (s.spit && dist2 < 16) {
          s.spitT -= dt;
          if (s.spitT <= 0) {
            s.spitT = (slimeCfg.spitEvery || 3) * (0.8 + Math.random() * 0.4);
            tmp.set(dx, body.pos.y + 1 - (s.pos.y + 0.5), dz).normalize();
            const m = meshAt(GEO.ball, FX.spit, s.pos.x, s.pos.y + 0.6 * s.big, s.pos.z, 0.25);
            const halo = new THREE.Mesh(GEO.ball, FX.spitHalo); halo.scale.setScalar(1.8); m.add(halo);
            spits.push({ m, pos: m.position, vel: tmp.clone().multiplyScalar(slimeCfg.spitSpeed || 5), life: 6 });
          }
        }
      }
      // simple slime separation
      for (let i = 0; i < slimes.length; i++) for (let j = i + 1; j < slimes.length; j++) {
        const a = slimes[i], b = slimes[j];
        if (!a.alive || !b.alive) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), m = a.r + b.r;
        if (d < m && d > 1e-4) { const p = (m - d) / 2; a.pos.x -= dx / d * p; a.pos.z -= dz / d * p; b.pos.x += dx / d * p; b.pos.z += dz / d * p; }
      }

      for (let i = spits.length - 1; i >= 0; i--) {
        const o = spits[i];
        o.pos.addScaledVector(o.vel, dt); o.life -= dt;
        let dead = o.life <= 0 || o.pos.y < 0;
        if (!dead && Math.hypot(o.pos.x - body.pos.x, (o.pos.y - body.pos.y - 0.9) * 0.6, o.pos.z - body.pos.z) < 0.7) {
          dead = hurtHero(o.pos, slimeCfg.dmg) || rollT > 0 ? true : dead;
        }
        if (dead) { scene.remove(o.m); spits.splice(i, 1); }
      }
      for (let i = bolts.length - 1; i >= 0; i--) {
        const o = bolts[i];
        o.pos.addScaledVector(o.vel, dt); o.life -= dt;
        let dead = o.life <= 0 || o.pos.y < 0;
        for (const s of slimes) if (!dead && s.alive && o.pos.distanceTo(tmp.set(s.pos.x, s.pos.y + 0.4 * s.big, s.pos.z)) < s.r + 0.3) { hurtSlime(s, 1, 3); dead = true; hud.hit(); }
        if (dead) { scene.remove(o.m); bolts.splice(i, 1); }
      }
      for (let i = bombs.length - 1; i >= 0; i--) {
        const n = bombs[i];
        n.vel.y -= 20 * dt; n.pos.addScaledVector(n.vel, dt);
        if (n.pos.y < 0.2) { n.pos.y = 0.2; n.vel.y *= -0.3; n.vel.x *= 0.6; n.vel.z *= 0.6; }
        n.t -= dt;
        if (n.t <= 0) { explode(n.pos); scene.remove(n.m); bombs.splice(i, 1); }
      }
      for (let i = booms.length - 1; i >= 0; i--) {
        const b = booms[i]; b.t -= dt;
        const s = 0.5 + (0.35 - b.t) * 10; b.m.scale.set(s, s, s);
        b.m.material.opacity = Math.min(1, b.t * 4);
        if (b.t <= 0) { scene.remove(b.m); booms.splice(i, 1); }
      }

      // ---- HUD ----
      if (shieldT > 0) shieldT -= dt; else shieldV = Math.min(100, shieldV + dt * 20);
      ammoT += dt; if (ammoT > 0.4 && ammo < 12) { ammo++; ammoT = 0.2; }
      hud.setBars(hearts * 20, shieldV);
      hud.setAmmo(ammo, '∞', aiming ? 'MAGIC BOLTS' : 'MAGIC');
      const hb = [{ icon: 'pickaxe', rarity: 'rare', key: 'square' }, { icon: 'wand', rarity: 'epic', key: 'l2' }];
      if (lesson || levelIx >= 6) {
        hb.push({ icon: 'potion', rarity: 'uncommon', count: itemCount[0] });
        hb.push({ icon: 'bomb', rarity: 'legendary', count: itemCount[1] });
      }
      if (gems.length) hb.push({ icon: 'gem', rarity: 'rare', count: gems.filter((g) => g.got).length });
      const sel = aiming ? 1 : (lesson || levelIx >= 6) && (pad.down('left') || pad.down('right') || pad.down('down') || itemFlash > 0) ? 2 + item : 0;
      if (itemFlash > 0) itemFlash -= dt;
      hud.setHotbar(hb, sel);
      const chips = [];
      if (lock) chips.push(['◎ LOCKED ON', 'rgba(200,40,40,0.75)']);
      if (lesson) chips.push([`⏱ ${Math.max(0, Math.ceil(capSec - elapsed))} s`]);
      if (!lesson && levelIx >= 6) chips.push([`${ITEMS[item]} ×${itemCount[item]}`]);
      hud.setStats(chips);
      hud.setObjective(lesson ? 'Lesson' : LEVELS[levelIx].name, objectiveText());
      hud.faceYaw = face;
      const heading = -camYaw;
      const cm = [];
      for (const g of gems) if (!g.got) cm.push({ yaw: Math.atan2(g.x - body.pos.x, -(g.z - body.pos.z)), color: '#41e3f2' });
      hud.compass(heading, cm);
      const marks = [];
      for (const g of gems) if (!g.got) marks.push({ x: g.x, z: g.z, color: '#2fd6e6', r: 9, kind: 'gem' });
      for (const s of slimes) if (s.alive) marks.push({ x: s.pos.x, z: s.pos.z, color: s.spit ? '#b77cff' : '#ff5a4a', r: 6 * s.big });
      hud.drawMinimap(dt, body.pos, camYaw, marks);
      W.update(dt, body.pos);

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
              gems.forEach(hideGem);
              nextStep();
            } else if (hintT > 16) { hintT = 0; say(s.say); }
          }
        } else if (gems.every((g) => g.got) && slimes.every((s) => !s.alive)) finishLevel();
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
