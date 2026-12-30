// Sapu Es sounds: small WebAudio synth, no audio files, no network.
// Stone rumble while sliding, a clack on collision, brush swishes while
// sweeping, and a short chime when an end is scored.

let ctx = null;
let rumbleGain = null;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer; noise.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 320;
  rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0;
  noise.connect(filter).connect(rumbleGain).connect(ctx.destination);
  noise.start();
  return ctx;
}

export function setRumble(level) {
  if (!ctx || !rumbleGain) return;
  rumbleGain.gain.setTargetAtTime(Math.min(0.16, level), ctx.currentTime, 0.08);
}

function tone(freq, dur, type, gain, slideTo) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type; osc.frequency.value = freq;
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
  g.gain.setValueAtTime(gain, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(); osc.stop(ctx.currentTime + dur);
}

export function clack(strength) {
  tone(1900, 0.07, 'triangle', Math.min(0.22, 0.05 + strength * 0.0004), 900);
}

export function swish() {
  if (!ctx) return;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.18, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++)
    data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / data.length);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = 2600;
  const g = ctx.createGain(); g.gain.value = 0.10;
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start();
}

export function releaseWhoosh() { tone(420, 0.25, 'sine', 0.06, 180); }
export function scoreChime() { tone(660, 0.22, 'sine', 0.12); setTimeout(() => tone(990, 0.3, 'sine', 0.12), 130); }
export function winFanfare() {
  [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.34, 'triangle', 0.14), i * 150));
}
