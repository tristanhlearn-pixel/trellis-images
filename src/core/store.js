// Settings + progress persisted in localStorage.
const KS = 'cc.settings.v1', KP = 'cc.progress.v1';
const DEF_S = { lookSens: 1, invertY: false, aimAssist: 0.6, vibration: 1, gyroAim: false, renderScale: 0.75, voice: true, sound: true };
const DEF_P = { lesson: 0, done: {}, freePlay: false, best: {} };
const load = (k, d) => { try { return Object.assign(JSON.parse(JSON.stringify(d)), JSON.parse(localStorage.getItem(k) || '{}')); } catch (e) { return JSON.parse(JSON.stringify(d)); } };
export const settings = load(KS, DEF_S);
export const progress = load(KP, DEF_P);
export function saveSettings() { try { localStorage.setItem(KS, JSON.stringify(settings)); } catch (e) {} }
export function saveProgress() { try { localStorage.setItem(KP, JSON.stringify(progress)); } catch (e) {} }
export function resetProgress() { Object.assign(progress, JSON.parse(JSON.stringify(DEF_P))); progress.done = {}; progress.best = {}; saveProgress(); }
