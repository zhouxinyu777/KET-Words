/**
 * Feedback chimes built with the Web Audio API (no recorded audio assets).
 * One shared AudioContext is created lazily, unlocked/resumed from the first
 * user gesture (see AudioUnlock), and reused for the success chime and the
 * combo applause so mobile browsers keep the output permitted after the
 * gesture. Any missing or restricted AudioContext degrades silently so the
 * quiz never breaks.
 */
const SUCCESS_NOTES = [880, 1174.66, 1567.98] as const;

export type ChimeResult = 'played' | 'unsupported' | 'failed';

interface AudioContextLike {
  state?: string;
  currentTime: number;
  destination: unknown;
  sampleRate?: number;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
  createBuffer?(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource?(): AudioBufferSourceLike;
  createBiquadFilter?(): BiquadFilterLike;
  resume?(): Promise<void> | void;
  close?(): Promise<void> | void;
}

interface OscillatorLike {
  type: string;
  frequency: { setValueAtTime(value: number, when: number): void };
  connect(node: unknown): unknown;
  start(when: number): void;
  stop(when: number): void;
}

interface GainLike {
  gain: {
    setValueAtTime(value: number, when: number): void;
    exponentialRampToValueAtTime(value: number, when: number): void;
  };
  connect(node: unknown): unknown;
}

interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

interface AudioBufferSourceLike {
  buffer: AudioBufferLike | null;
  connect(node: unknown): unknown;
  start(when: number): void;
  stop(when: number): void;
}

interface BiquadFilterLike {
  type: string;
  frequency: { setValueAtTime(value: number, when: number): void };
  Q?: { setValueAtTime(value: number, when: number): void };
  connect(node: unknown): unknown;
}

type AudioContextCtor = new () => AudioContextLike;

let sharedContext: AudioContextLike | null = null;

function getAudioContextCtor(): AudioContextCtor | null {
  const scope = globalThis as typeof globalThis & {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  const ctor = scope.AudioContext ?? scope.webkitAudioContext;
  return typeof ctor === 'function' ? ctor : null;
}

function swallow(value: Promise<void> | void): void {
  if (value && typeof (value as Promise<void>).catch === 'function') {
    void (value as Promise<void>).catch(() => undefined);
  }
}

/**
 * Returns the shared context, recreating it if the browser closed it. Returns
 * null when the Web Audio API is unavailable or construction throws. Callers
 * that need to report engine-level failures should use `getOrCreateContext`.
 */
function getOrCreateContext(): AudioContextLike | null {
  if (sharedContext && sharedContext.state !== 'closed') return sharedContext;
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  sharedContext = new Ctor();
  return sharedContext;
}

/** Resumes a suspended/interrupted context; safe to call at any time. */
function ensureRunning(context: AudioContextLike): void {
  if (context.state === 'running' || typeof context.resume !== 'function') return;
  try {
    swallow(context.resume());
  } catch {
    // A rejected resume must not prevent the rest of the quiz from working.
  }
}

/**
 * Unlocks the shared AudioContext from a user gesture: creates it if needed and
 * resumes it when suspended. Returns false when Web Audio is unavailable.
 */
export function unlockAudio(): boolean {
  try {
    const context = getOrCreateContext();
    if (!context) return false;
    ensureRunning(context);
    return true;
  } catch {
    sharedContext = null;
    return false;
  }
}

/**
 * Release the shared context. The app itself never needs this; it exists for
 * teardown and test isolation so each test starts with a fresh context.
 */
export function resetAudioSession(): void {
  const context = sharedContext;
  sharedContext = null;
  try {
    swallow(context?.close?.());
  } catch {
    // Closing is best-effort cleanup only.
  }
}

function playApplauseNote(
  context: AudioContextLike,
  frequency: number,
  start: number,
  duration: number,
  volume: number,
): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

/** Plays the bright correct-answer chime. Safe to call when audio is unavailable. */
export function playSuccessChime(): ChimeResult {
  try {
    const context = getOrCreateContext();
    if (!context) return 'unsupported';
    ensureRunning(context);

    const start = context.currentTime + 0.02;
    for (const [index, frequency] of SUCCESS_NOTES.entries()) {
      const noteStart = start + index * 0.065;
      const oscillator = context.createOscillator();
      const gain = context.createGain();

      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(frequency, noteStart);
      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.exponentialRampToValueAtTime(0.16, noteStart + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.32);

      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(noteStart);
      oscillator.stop(noteStart + 0.34);
    }

    return 'played';
  } catch {
    return 'failed';
  }
}

const APPLAUSE_LAYERS = [
  { at: 0, gain: 0.075, frequency: 1700, q: 0.7, duration: 1.1 },
  { at: 0.11, gain: 0.06, frequency: 2300, q: 0.9, duration: 0.95 },
  { at: 0.24, gain: 0.05, frequency: 1300, q: 0.6, duration: 0.9 },
] as const;

const APPLAUSE_SPARKLE = [1046.5, 1318.51, 1567.98] as const;

/**
 * Soft synthesized applause for a combo milestone: three overlapping bands of
 * shaped noise (clap-like, not a recorded asset) with a quiet sparkle on top.
 * Contexts without buffer/filter nodes fall back to the sparkle notes.
 */
export function playComboApplause(): ChimeResult {
  try {
    const context = getOrCreateContext();
    if (!context) return 'unsupported';
    ensureRunning(context);

    const start = context.currentTime + 0.02;
    const canMakeNoise =
      typeof context.createBuffer === 'function' &&
      typeof context.createBufferSource === 'function' &&
      typeof context.createBiquadFilter === 'function';

    if (canMakeNoise) {
      const sampleRate = context.sampleRate ?? 44100;
      const duration = 1.25;
      const buffer = context.createBuffer!(
        1,
        Math.max(1, Math.floor(sampleRate * duration)),
        sampleRate,
      );
      const samples = buffer.getChannelData(0);
      // A tiny deterministic LCG keeps the noise identical between plays.
      let seed = 0x2f6e2b1;
      for (let index = 0; index < samples.length; index += 1) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = (seed / 0xffffffff) * 2 - 1;
        const time = index / sampleRate;
        // Several decaying bursts make the noise read as scattered claps.
        const clap = 0.5 + 0.5 * Math.sin(time * 2 * Math.PI * 6.5) ** 2;
        samples[index] = noise * Math.exp(-time * 3.4) * (0.35 + 0.65 * clap);
      }

      for (const layer of APPLAUSE_LAYERS) {
        const source = context.createBufferSource!();
        source.buffer = buffer;
        const filter = context.createBiquadFilter!();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(layer.frequency, start + layer.at);
        if (filter.Q?.setValueAtTime) filter.Q.setValueAtTime(layer.q, start + layer.at);
        const gain = context.createGain();
        const layerStart = start + layer.at;
        gain.gain.setValueAtTime(0.0001, layerStart);
        gain.gain.exponentialRampToValueAtTime(layer.gain, layerStart + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, layerStart + layer.duration);
        source.connect(filter);
        filter.connect(gain);
        gain.connect(context.destination);
        source.start(layerStart);
        source.stop(layerStart + layer.duration + 0.05);
      }
    }

    APPLAUSE_SPARKLE.forEach((frequency, index) => {
      const noteStart = start + 0.05 + index * 0.09;
      playApplauseNote(
        context,
        frequency,
        noteStart,
        canMakeNoise ? 0.42 : 0.3,
        canMakeNoise ? 0.045 : 0.08,
      );
    });

    return 'played';
  } catch {
    return 'failed';
  }
}
