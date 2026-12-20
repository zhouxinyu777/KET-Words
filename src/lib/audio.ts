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
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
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
