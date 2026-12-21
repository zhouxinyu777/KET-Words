/**
 * Feedback chimes built with the Web Audio API (no recorded audio assets).
 * The success chime is a short, bright three-note arpeggio; any missing or
 * restricted AudioContext degrades silently so the quiz never breaks.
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

/** Plays the bright correct-answer chime. Safe to call when audio is unavailable. */
export function playSuccessChime(): ChimeResult {
  try {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return 'unsupported';
    const context = new Ctor();

    if (context.state === 'suspended' && typeof context.resume === 'function') {
      try {
        swallow(context.resume());
      } catch {
        // A rejected resume must not prevent the rest of the quiz from working.
      }
    }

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

    try {
      setTimeout(() => {
        try {
          swallow(context.close?.());
        } catch {
          // Closing is best-effort cleanup only.
        }
      }, 900);
    } catch {
      // Timers are unavailable in some test environments.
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

function scheduleCleanup(context: AudioContextLike, delayMs: number): void {
  try {
    setTimeout(() => {
      try {
        swallow(context.close?.());
      } catch {
        // Closing is best-effort cleanup only.
      }
    }, delayMs);
  } catch {
    // Timers are unavailable in some test environments.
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

/**
 * Soft synthesized applause for the 10-answer combo: three overlapping bands
 * of shaped noise (clap-like, not a recorded asset) with a quiet sparkle on
 * top. Contexts without buffer/filter nodes fall back to the sparkle notes.
 */
export function playComboApplause(): ChimeResult {
  try {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return 'unsupported';
    const context = new Ctor();

    if (context.state === 'suspended' && typeof context.resume === 'function') {
      try {
        swallow(context.resume());
      } catch {
        // A rejected resume must not break the celebration.
      }
    }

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

    scheduleCleanup(context, 2200);
    return 'played';
  } catch {
    return 'failed';
  }
}
