/**
 * Synthesized sound effects using the Web Audio API.
 * No external audio files needed — all sounds are generated programmatically.
 */

let audioCtx: AudioContext | null = null;

/** Master SFX volume multiplier (0..1) */
let masterVolume = 0.8;

/** Set global SFX volume (0–100 scale, internally stored as 0–1) */
export function setSfxVolume(vol: number) {
  masterVolume = Math.max(0, Math.min(1, vol / 100));
}

function getCtx(): AudioContext {
  if (!audioCtx) {
    audioCtx = new AudioContext();
  }
  // Resume if suspended (autoplay policy)
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

/* ── Helper: an oscillator with a decaying envelope ────────────────── */
function voice(opts: {
  freq: number;
  /** Glide to this pitch over the note. */
  to?: number;
  type?: OscillatorType;
  duration: number;
  volume: number;
  delay?: number;
}) {
  const ctx = getCtx();
  const start = ctx.currentTime + (opts.delay ?? 0);
  const end = start + opts.duration;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(opts.freq, start);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, end);
  // Exponential ramps cannot start or end at zero.
  gain.gain.setValueAtTime(Math.max(0.0001, opts.volume * masterVolume), start);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(end);
}

/* ── Helper: noise burst (for impacts / explosions) ────────────────── */
function noiseBurst(opts: { duration: number; volume: number; delay?: number; freq?: number }) {
  const ctx = getCtx();
  const start = ctx.currentTime + (opts.delay ?? 0);
  const bufferSize = Math.ceil(ctx.sampleRate * opts.duration);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize); // decaying noise
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.max(0.0001, opts.volume * masterVolume), start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);

  // Bandpass filter for coloring
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = opts.freq ?? 800;
  filter.Q.value = 1;

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start(start);
  source.stop(start + opts.duration);
}

/* ── Sound effects ─────────────────────────────────────────────────── */

/**
 * Token drop: a short falling whistle, then a knock and a small bounce as it
 * lands. `row` (0 top .. 5 bottom) times the landing to the fall and lowers the
 * knock the deeper the piece goes.
 */
export function playDrop(row?: number) {
  const depth = row ?? 3;
  // Matches the board's fall: constant acceleration over row + 1.5 cells.
  const land = 0.13 * Math.sqrt(depth + 1.5) + 0.02;
  const pitch = 330 - depth * 24;

  voice({ freq: 720, to: 420, duration: land, volume: 0.04 });
  voice({ freq: pitch, to: pitch * 0.35, duration: 0.14, volume: 0.45, delay: land });
  noiseBurst({ duration: 0.05, volume: 0.18, delay: land, freq: 1100 });
  voice({ freq: pitch * 0.9, to: pitch * 0.45, duration: 0.07, volume: 0.14, delay: land + 0.1 });
}

/** Column hover — very subtle tick */
export function playHover() {
  voice({ freq: 1200, duration: 0.04, volume: 0.1 });
}

/** Win celebration — ascending arpeggio, a held chord and sparkle */
export function playWin() {
  const notes = [523, 659, 784, 1047]; // C5, E5, G5, C6
  notes.forEach((freq, i) => {
    voice({ freq, type: "triangle", duration: 0.3, volume: 0.28, delay: 0.25 + i * 0.1 });
  });
  for (const freq of [523, 659, 784]) {
    voice({ freq, type: "triangle", duration: 0.8, volume: 0.12, delay: 0.65 });
  }
  voice({ freq: 1568, duration: 0.5, volume: 0.14, delay: 0.7 });
  voice({ freq: 2093, duration: 0.4, volume: 0.1, delay: 0.82 });
  noiseBurst({ duration: 0.4, volume: 0.05, delay: 0.65, freq: 6000 });
}

/** Loss — a soft falling minor line */
export function playLose() {
  [392, 370, 311].forEach((freq, i) => {
    voice({ freq, type: "triangle", duration: 0.28, volume: 0.22, delay: 0.25 + i * 0.18 });
  });
  voice({ freq: 262, to: 196, type: "triangle", duration: 0.7, volume: 0.22, delay: 0.8 });
}

/** Draw — neutral descending two-tone */
export function playDraw() {
  voice({ freq: 440, type: "triangle", duration: 0.25, volume: 0.25 });
  voice({ freq: 349, type: "triangle", duration: 0.35, volume: 0.25, delay: 0.2 });
}

/** Blast explosion — crack, sub thump, then clattering debris */
export function playBlast() {
  noiseBurst({ duration: 0.07, volume: 0.4, freq: 2500 });
  voice({ freq: 200, to: 40, type: "sawtooth", duration: 0.35, volume: 0.3 });
  voice({ freq: 90, to: 30, duration: 0.45, volume: 0.45 });
  noiseBurst({ duration: 0.3, volume: 0.3, freq: 500 });
  [900, 620, 760, 480].forEach((freq, i) => {
    voice({ freq, to: freq * 0.6, type: "square", duration: 0.05, volume: 0.07, delay: 0.09 + i * 0.06 });
  });
}

/** Timer tick — used when timer ≤ 5 */
export function playTimerTick() {
  voice({ freq: 880, duration: 0.06, volume: 0.2 });
}

/** Timer urgent — double beep at ≤ 3 */
export function playTimerUrgent() {
  voice({ freq: 1000, type: "square", duration: 0.05, volume: 0.25 });
  voice({ freq: 1000, type: "square", duration: 0.05, volume: 0.25, delay: 0.1 });
}

/** Button click — generic UI interaction */
export function playClick() {
  voice({ freq: 800, duration: 0.05, volume: 0.15 });
}

/** Game reset / new game */
export function playReset() {
  voice({ freq: 523, type: "triangle", duration: 0.12, volume: 0.2 });
  voice({ freq: 784, type: "triangle", duration: 0.15, volume: 0.2, delay: 0.08 });
}
