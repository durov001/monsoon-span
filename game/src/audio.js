// Synthesised sound: every effect is built from oscillators and filtered
// noise in WebAudio, so the game ships no audio files at all. The context
// is created lazily on the first user gesture, and M mutes everything.

export function createAudio() {
  return {
    context: null,
    master: null,
    muted: false,
  };
}

function ensureContext(audio) {
  if (audio.context) {
    if (audio.context.state === 'suspended') audio.context.resume();
    return audio.context;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audio.context = new Ctx();
    audio.master = audio.context.createGain();
    audio.master.gain.value = 0.5;
    audio.master.connect(audio.context.destination);
  } catch {
    audio.context = null;
  }
  return audio.context;
}

export function unlockAudio(audio) {
  ensureContext(audio);
}

export function toggleMute(audio) {
  audio.muted = !audio.muted;
  if (audio.master) audio.master.gain.value = audio.muted ? 0 : 0.5;
  return audio.muted;
}

function noiseBuffer(context, seconds) {
  const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function playNoise(audio, seconds, filterFreq, gainValue, sweepTo) {
  const context = ensureContext(audio);
  if (!context || audio.muted) return;
  const source = context.createBufferSource();
  source.buffer = noiseBuffer(context, seconds);
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(filterFreq, context.currentTime);
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, context.currentTime + seconds);
  const gain = context.createGain();
  gain.gain.setValueAtTime(gainValue, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + seconds);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(audio.master);
  source.start();
}

function playTone(audio, freq, seconds, type, gainValue, slideTo) {
  const context = ensureContext(audio);
  if (!context || audio.muted) return;
  const osc = context.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, context.currentTime);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, context.currentTime + seconds);
  const gain = context.createGain();
  gain.gain.setValueAtTime(gainValue, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + seconds);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start();
  osc.stop(context.currentTime + seconds);
}

/** Timber under load: a low creak that rises with the stress. */
export function playCreak(audio, stress) {
  playTone(audio, 70 + stress * 60, 0.35, 'sawtooth', 0.05 + stress * 0.08, 50);
}

/** A beam or rope giving way: a sharp woody crack. */
export function playSnap(audio) {
  playNoise(audio, 0.12, 1800, 0.35, 300);
  playTone(audio, 180, 0.1, 'square', 0.12, 60);
}

/** The cart hitting the river. */
export function playSplash(audio) {
  playNoise(audio, 0.5, 900, 0.3, 200);
}

/** A heavy thud (ball impact, crate landing). */
export function playThud(audio) {
  playTone(audio, 90, 0.18, 'sine', 0.3, 40);
  playNoise(audio, 0.1, 400, 0.2, 120);
}

/** A crossing delivered: a small rising fanfare. */
export function playFanfare(audio) {
  playTone(audio, 523, 0.16, 'triangle', 0.16);
  window.setTimeout(() => playTone(audio, 659, 0.16, 'triangle', 0.16), 140);
  window.setTimeout(() => playTone(audio, 784, 0.3, 'triangle', 0.18), 280);
}

/** Toolbar click and placement tick. */
export function playClick(audio) {
  playTone(audio, 1200, 0.05, 'square', 0.06, 900);
}
