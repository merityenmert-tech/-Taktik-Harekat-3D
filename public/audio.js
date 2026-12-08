// Sentezlenmiş sesler (harici dosya yok)
let ctx = null, master = null, buf = null, muted = false;
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.2; }
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.2; master.connect(ctx.destination);
  const len = Math.floor(ctx.sampleRate * 0.6); buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
}
function noise(dur, freq, vol, type = 'lowpass', q = 0.7) {
  if (!ctx || muted) return;
  const s = ctx.createBufferSource(); s.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(), t = ctx.currentTime; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur);
}
function tone(freq, dur, vol, slide, type = 'sine') {
  if (!ctx || muted) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.type = type;
  o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur);
}
export const sfx = {
  shot: () => { noise(0.07, 1700, 0.4); tone(120, 0.08, 0.18, 45); },
  heavy: () => { noise(0.1, 1100, 0.5); tone(90, 0.12, 0.28, 35); },
  sniper: () => { noise(0.35, 900, 0.7); tone(70, 0.4, 0.5, 28); },
  shotgun: () => { noise(0.2, 700, 0.7); tone(80, 0.2, 0.35, 30); },
  enemy: () => noise(0.06, 900, 0.16),
  explosion: () => { noise(0.7, 240, 0.95); tone(85, 0.6, 0.55, 28); },
  hit: () => noise(0.035, 600, 0.28),
  head: () => { noise(0.05, 2400, 0.3, 'highpass'); tone(1200, 0.08, 0.12); },
  click: () => tone(700, 0.05, 0.12),
  reload: () => { noise(0.05, 300, 0.2); setTimeout(() => noise(0.06, 500, 0.22), 500); },
  wave: () => { tone(420, 0.25, 0.18); setTimeout(() => tone(560, 0.3, 0.18), 220); },
  hurt: () => { noise(0.12, 300, 0.4); tone(160, 0.18, 0.2, 80); },
  pickup: () => { tone(880, 0.07, 0.14); setTimeout(() => tone(1320, 0.09, 0.14), 60); },
  uav: () => { tone(300, 0.5, 0.14, 900); setTimeout(() => tone(900, 0.3, 0.1, 1400), 300); },
  jet: () => { noise(1.4, 500, 0.35, 'bandpass', 0.8); tone(180, 1.2, 0.12, 90, 'sawtooth'); },
  win: () => { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.25, 0.2), i * 140)); },
  lose: () => { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.35, 0.2, f * 0.9), i * 200)); },
  buy: () => { tone(660, 0.08, 0.16); setTimeout(() => tone(990, 0.12, 0.16), 70); },
  step: () => noise(0.03, 260, 0.05)
};
