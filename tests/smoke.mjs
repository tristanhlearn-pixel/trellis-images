// Smoke test: fake DualSense via mocked navigator.getGamepads, walk title → first lessons, launch every game, screenshot.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/opt/node-tools/node_modules/playwright'); }
const { chromium } = pw;
const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(dir, 'out');
fs.mkdirSync(out, { recursive: true });
const url = 'file://' + path.resolve(dir, '../dist/index.html');
const B = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, create: 8, options: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15, ps: 16, touchpad: 17 };

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.addInitScript(() => {
  const st = { buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })), axes: [0, 0, 0, 0] };
  window.__fake = st;
  const gp = { id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', index: 0, connected: true, mapping: 'standard', timestamp: 0,
    get buttons() { return st.buttons; }, get axes() { return st.axes; }, vibrationActuator: { playEffect: () => Promise.resolve('complete') } };
  navigator.getGamepads = () => [gp, null, null, null];
  try { speechSynthesis.speak = () => {}; } catch (e) {}
  localStorage.clear();
});
const wait = (ms) => page.waitForTimeout(ms);
async function press(name, ms = 120) {
  await page.evaluate(([i]) => { const b = window.__fake.buttons[i]; b.pressed = true; b.value = 1; }, [B[name]]);
  await wait(ms);
  await page.evaluate(([i]) => { const b = window.__fake.buttons[i]; b.pressed = false; b.value = 0; }, [B[name]]);
  await wait(120);
}
const axes = (a) => page.evaluate((a) => { window.__fake.axes = a; }, a);
const trig = (i, v) => page.evaluate(([i, v]) => { const b = window.__fake.buttons[i]; b.value = v; b.pressed = v > 0.5; }, [i, v]);
const shot = (n) => page.screenshot({ path: path.join(out, n + '.png') });
const overlayUp = () => page.evaluate(() => !!window.__cc.overlay);
const fail = (m) => { console.error('FAIL:', m); errors.push(m); };

await page.goto(url);
await wait(800);
await shot('01-title');
await press('cross'); await wait(500);
if ((await page.evaluate(() => window.__cc.screen.kind)) !== 'home') fail('title did not go to home');
await shot('02-home');
await press('cross'); await wait(600); // Start the course → lesson 1 (welcome)
await shot('03-lesson-welcome');
for (let i = 0; i < 3; i++) { await press('cross'); await wait(1500); }
if (!(await overlayUp())) fail('welcome lesson did not finish');
await shot('04-results');
await press('cross'); await wait(600); // Continue → shapes
await shot('05-lesson-shapes');
for (let i = 0; i < 3; i++) { await press('cross'); }
await wait(1500);
await press('circle'); await wait(1500);
await press('square'); await wait(1500);
await press('triangle'); await wait(1500);
// sequence: press the currently-targeted button (read from 2D highlight or from steps)
for (let k = 0; k < 30 && !(await overlayUp()); k++) {
  for (const b of ['cross', 'circle', 'square', 'triangle']) { await press(b, 80); if (await overlayUp()) break; }
  await wait(300);
}
if (!(await overlayUp())) fail('shapes lesson did not finish'); else await shot('06-shapes-done');
await press('cross'); await wait(600); // → D-pad
await shot('07-lesson-dpad');
// pause menu
await press('options'); await wait(300);
if (!(await overlayUp())) fail('options did not pause');
await shot('08-pause');
await press('circle'); await wait(300);
// triggers lesson (2D view) — set via settings to also check 2D fallback
await page.evaluate(() => { window.__cc.ctx.settings.ctrlView = '2d'; window.__cc.go('lesson', 4); });
await wait(500);
await press('cross'); await wait(1500);
await trig(6, 0.5); await wait(1400); await trig(6, 0); await wait(1500);
await shot('09-lesson-triggers-2d');
await trig(6, 1); await wait(300); await trig(6, 0); await wait(1500);
await page.evaluate(() => { window.__cc.go('lesson', 5); });
await wait(400); await press('cross'); await wait(1500);
await axes([0, -1, 0, 0]); await wait(500); await axes([0, 0, 0, 0]); await wait(1500);
await axes([0.9, 0, 0.6, 0.6]); await shot('10-lesson-lstick'); await axes([0, 0, 0, 0]);
await page.evaluate(() => { window.__cc.ctx.settings.ctrlView = '3d'; });
// controller test
await page.evaluate(() => window.__cc.go('test'));
await wait(600); await trig(7, 0.6); await press('square', 300); await axes([0.5, 0.5, -0.7, 0]);
await shot('11-controller-test'); await trig(7, 0); await axes([0, 0, 0, 0]);
// each game, free mode
for (const id of ['aim', 'qte', 'fps', 'tps']) {
  await page.evaluate((id) => window.__cc.go('game', window.__cc.GAMES[id], { mode: 'free', level: 0 }), id);
  await wait(1200);
  await axes([0.4, -0.3, 0.3, 0]); await trig(7, 1); await press('cross'); await wait(800); await trig(7, 0); await axes([0, 0, 0, 0]);
  await shot('12-game-' + id);
  await page.evaluate((id) => window.__cc.go('game', window.__cc.GAMES[id], { mode: 'lesson', level: 0, capSec: 180, onDone: () => {} , lessonIndex: 0}), id);
  await wait(1000); await press('cross'); await wait(600);
  await shot('13-lesson-game-' + id);
}
// helper menu
await page.evaluate(() => window.__cc.go('home')); await wait(300);
await page.keyboard.press('h'); await wait(400); await shot('14-helper');
await press('circle'); await wait(200);
await browser.close();
const real = errors.filter((e) => !/WebGL|GPU stall|GL_|swiftshader/i.test(e));
if (real.length) { console.error('ERRORS:\n' + real.join('\n')); process.exit(1); }
console.log('smoke OK — screenshots in tests/out/');
