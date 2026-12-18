// Synthesized sound effects (WebAudio) + calm voice coach (speechSynthesis, never blocking).
let ac = null, master = null;
export function unlockAudio() {
  try {
    if (!ac) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ac = new AC(); master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination); }
    if (ac.state === 'suspended') ac.resume();
  } catch (e) {}
}
function tone(f, t0, dur, type = 'sine', vol = 0.3, f2 = null) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(t0, dur, vol = 0.3, hp = 800) {
  const n = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master); s.start(t0);
}
const SFX = {
  click: (t) => tone(1200, t, 0.05, 'sine', 0.15),
  tick: (t) => tone(1800, t, 0.03, 'square', 0.05),
  ok: (t) => { tone(660, t, 0.09, 'sine', 0.25); tone(990, t + 0.07, 0.12, 'sine', 0.22); },
  success: (t) => { [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.08, 0.22, 'triangle', 0.22)); },
  fail: (t) => tone(300, t, 0.3, 'sine', 0.2, 180),
  shoot: (t) => { noise(t, 0.12, 0.35, 1200); tone(220, t, 0.1, 'square', 0.12, 80); },
  hit: (t) => { tone(880, t, 0.08, 'square', 0.12); tone(1320, t + 0.04, 0.1, 'sine', 0.15); },
  jump: (t) => tone(300, t, 0.2, 'sine', 0.25, 700),
  pickup: (t) => { tone(988, t, 0.08, 'sine', 0.2); tone(1319, t + 0.07, 0.14, 'sine', 0.2); },
  whoosh: (t) => noise(t, 0.3, 0.18, 400),
  step: (t) => noise(t, 0.05, 0.08, 2000),
  levelup: (t) => { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.09, 0.25, 'triangle', 0.2)); },
  bump: (t) => tone(140, t, 0.15, 'sine', 0.35, 70),
  move: (t) => tone(900, t, 0.035, 'sine', 0.08),
  back: (t) => tone(700, t, 0.08, 'sine', 0.12, 500),
};
export const sfx = {
  enabled: true,
  play(name) { if (!sfx.enabled) return; unlockAudio(); if (!ac || ac.state !== 'running') return; const f = SFX[name]; if (f) try { f(ac.currentTime + 0.005); } catch (e) {} },
};

// voice + caption
export function createCoach(settings) {
  const box = document.getElementById('coach');
  let hideT = 0, voice = null;
  const pickVoice = () => { try { const vs = speechSynthesis.getVoices(); voice = vs.find((v) => /en[-_]US/i.test(v.lang) && /female|samantha|google us/i.test(v.name)) || vs.find((v) => /^en/i.test(v.lang)) || null; } catch (e) {} };
  if ('speechSynthesis' in window) { pickVoice(); try { speechSynthesis.onvoiceschanged = pickVoice; } catch (e) {} }
  const coach = {
    say(text, { voice: useVoice = true, ms = 0 } = {}) {
      box.innerHTML = text; box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
      clearTimeout(hideT); if (ms) hideT = setTimeout(() => coach.hide(), ms);
      if (useVoice && settings.voice !== false && 'speechSynthesis' in window) {
        try {
          speechSynthesis.cancel();
          const plain = box.textContent.replace(/✕/g, ' cross ').replace(/○/g, ' circle ').replace(/□/g, ' square ').replace(/△/g, ' triangle ');
          const u = new SpeechSynthesisUtterance(plain); u.rate = 0.88; u.pitch = 1; if (voice) u.voice = voice; speechSynthesis.speak(u);
        } catch (e) {}
      }
    },
    hide() { box.classList.remove('show'); try { speechSynthesis.cancel(); } catch (e) {} },
  };
  return coach;
}
