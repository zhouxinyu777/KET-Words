import type { EffectsIntensity, ResultsTier } from './effects';

/**
 * Feedback and game sounds built with the Web Audio API (no recorded audio
 * assets). One shared AudioContext is created lazily, unlocked/resumed from
 * the first user gesture (see AudioUnlock), and feeds a single master bus that
 * every palette cue and the ambient loop share. Any missing or restricted
 * Web Audio API degrades silently so the quiz never breaks.
 */
// A warm, low register: the palette intentionally avoids the sharp high
// arpeggios of the first v8 pass. E4–G4–B4 reads as a soft marimba/leaf chime.
const SUCCESS_NOTES = [329.63, 392, 493.88] as const;
const MASTER_GAIN = 0.75;

export type ChimeResult = 'played' | 'unsupported' | 'failed';

interface AudioParamLike {
  value?: number;
  setValueAtTime?(value: number, when: number): void;
  exponentialRampToValueAtTime?(value: number, when: number): void;
  linearRampToValueAtTime?(value: number, when: number): void;
  cancelScheduledValues?(when: number): void;
}

interface AudioNodeLike {
  connect(node: unknown): unknown;
  disconnect?(): void;
}

interface OscillatorLike extends AudioNodeLike {
  type: string;
  frequency: AudioParamLike;
  start(when: number): void;
  stop(when: number): void;
}

interface GainLike extends AudioNodeLike {
  gain: AudioParamLike;
}

interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

interface AudioBufferSourceLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  loop?: boolean;
  start(when: number, offset?: number): void;
  stop(when: number): void;
}

interface BiquadFilterLike extends AudioNodeLike {
  type: string;
  frequency: AudioParamLike;
  Q?: AudioParamLike;
}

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

type AudioContextCtor = new () => AudioContextLike;

let sharedContext: AudioContextLike | null = null;
let masterGain: GainLike | null = null;
let masterOwner: AudioContextLike | null = null;

interface AmbientState {
  context: AudioContextLike;
  gain: GainLike;
  source: AudioBufferSourceLike | null;
  timer: ReturnType<typeof setInterval> | null;
  level: number;
  paused: boolean;
  chirpCount: number;
}

let ambientState: AmbientState | null = null;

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

function clearAmbientTimer(state: AmbientState): void {
  if (state.timer !== null) {
    clearInterval(state.timer);
    state.timer = null;
  }
}

/**
 * Returns the shared context, recreating it if the browser closed it. Returns
 * null when the Web Audio API is unavailable or construction throws.
 */
function getOrCreateContext(): AudioContextLike | null {
  if (sharedContext && sharedContext.state !== 'closed') return sharedContext;
  // The old context is gone: forget its ambient loop and master bus.
  if (ambientState) {
    clearAmbientTimer(ambientState);
    ambientState = null;
  }
  masterGain = null;
  masterOwner = null;
  const Ctor = getAudioContextCtor();
  if (!Ctor) {
    sharedContext = null;
    return null;
  }
  // Construction errors propagate so callers can distinguish a missing API
  // ('unsupported') from a blocked/broken one ('failed').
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

/** The one master bus every cue and the ambient loop connects through. */
function getMasterGain(context: AudioContextLike): GainLike {
  if (masterGain && masterOwner === context) return masterGain;
  const gain = context.createGain();
  setAt(gain.gain, MASTER_GAIN, context.currentTime);
  gain.connect(context.destination);
  masterGain = gain;
  masterOwner = context;
  return gain;
}

function setAt(param: AudioParamLike | undefined | null, value: number, when: number): void {
  try {
    param?.setValueAtTime?.(value, when);
  } catch {
    // Parameter automation is best-effort.
  }
}

function rampTo(param: AudioParamLike | undefined | null, value: number, when: number): void {
  try {
    if (param?.exponentialRampToValueAtTime) {
      param.exponentialRampToValueAtTime(Math.max(0.0001, value), when);
    } else if (param?.linearRampToValueAtTime) {
      param.linearRampToValueAtTime(value, when);
    } else {
      param?.setValueAtTime?.(value, when);
    }
  } catch {
    // Parameter automation is best-effort.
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
 * Release the shared context and stop any ambient loop. The app itself never
 * needs this; it exists for teardown and test isolation so each test starts
 * with a fresh context.
 */
export function resetAudioSession(): void {
  if (ambientState) {
    clearAmbientTimer(ambientState);
    ambientState = null;
  }
  const context = sharedContext;
  sharedContext = null;
  masterGain = null;
  masterOwner = null;
  try {
    swallow(context?.close?.());
  } catch {
    // Closing is best-effort cleanup only.
  }
}

interface ToneOptions {
  frequency: number;
  start: number;
  duration: number;
  volume: number;
  type?: string;
  attack?: number;
  /** Optional glide target (used by the ambient chirp). */
  endFrequency?: number;
}

/** Schedules one enveloped oscillator through the master bus. */
function playTone(context: AudioContextLike, options: ToneOptions): boolean {
  try {
    if (typeof context.createOscillator !== 'function' || typeof context.createGain !== 'function') {
      return false;
    }
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    if (!oscillator || !gain) return false;
    oscillator.type = options.type ?? 'sine';
    setAt(oscillator.frequency, options.frequency, options.start);
    if (options.endFrequency !== undefined && options.endFrequency !== options.frequency) {
      rampTo(oscillator.frequency, options.endFrequency, options.start + options.duration);
    }
    const attack = options.attack ?? 0.015;
    const release = options.start + options.duration;
    setAt(gain.gain, 0.0001, options.start);
    rampTo(gain.gain, options.volume, options.start + Math.min(attack, options.duration * 0.5));
    rampTo(gain.gain, 0.0001, release);
    oscillator.connect(gain);
    gain.connect(getMasterGain(context));
    oscillator.start(options.start);
    oscillator.stop(release + 0.03);
    return true;
  } catch {
    return false;
  }
}

/** Plays the soft correct-answer chime. Safe to call when audio is unavailable. */
export function playSuccessChime(): ChimeResult {
  try {
    const context = getOrCreateContext();
    if (!context) return 'unsupported';
    ensureRunning(context);

    const start = context.currentTime + 0.02;
    let played = false;
    for (const [index, frequency] of SUCCESS_NOTES.entries()) {
      played =
        playTone(context, {
          frequency,
          start: start + index * 0.085,
          duration: 0.44,
          volume: 0.1,
          type: 'sine',
          attack: 0.045,
        }) || played;
    }
    return played ? 'played' : 'failed';
  } catch {
    return 'failed';
  }
}

/** A quieter two-note confirmation used by the Calm intensity. */
export function playSoftCorrect(): ChimeResult {
  try {
    const context = getOrCreateContext();
    if (!context) return 'unsupported';
    ensureRunning(context);
    const start = context.currentTime + 0.02;
    let played = false;
    for (const [index, frequency] of [293.66, 369.99].entries()) {
      played =
        playTone(context, {
          frequency,
          start: start + index * 0.09,
          duration: 0.38,
          volume: 0.05,
          type: 'sine',
          attack: 0.04,
        }) || played;
    }
    return played ? 'played' : 'failed';
  } catch {
    return 'failed';
  }
}

/** Short, low-volume UI tick for quiz buttons, options and toggles. */
export function playUiTick(kind: 'tap' | 'soft' = 'tap'): ChimeResult {
  try {
    const context = getOrCreateContext();
    if (!context) return 'unsupported';
    ensureRunning(context);
    const frequency = kind === 'soft' ? 220 : 246.94;
    return playTone(context, {
      frequency,
      start: context.currentTime + 0.005,
      duration: 0.045,
      volume: 0.02,
      type: 'sine',
      attack: 0.006,
    })
      ? 'played'
      : 'failed';
  } catch {
    return 'failed';
  }
}

/** Gentle descending two-note cue; never a harsh buzzer. */
export function playWrongFeedback(): ChimeResult {
  try {
    const context = getOrCreateContext();
    if (!context) return 'unsupported';
    ensureRunning(context);
    const start = context.currentTime + 0.02;
    let played = false;
    for (const [index, note] of [
      { frequency: 246.94, volume: 0.04, duration: 0.22 },
      { frequency: 196, volume: 0.032, duration: 0.28 },
    ].entries()) {
      played =
        playTone(context, {
          frequency: note.frequency,
          start: start + index * 0.11,
          duration: note.duration,
          volume: note.volume,
          type: 'sine',
          attack: 0.02,
        }) || played;
    }
    return played ? 'played' : 'failed';
  } catch {
    return 'failed';
  }
}

const COMBO_TIER_NOTES: Record<10 | 20 | 30, readonly number[]> = {
  10: [261.63, 329.63, 392, 523.25],
  20: [261.63, 329.63, 392, 523.25, 659.25, 783.99],
  30: [261.63, 329.63, 392, 523.25, 659.25, 783.99, 987.77, 1174.66],
};

/** Tiered ascending arpeggio: richer at 10, 20 and 30+ correct answers in a row. */
export function playComboArpeggio(
  combo: number,
  intensity: EffectsIntensity = 'standard',
): ChimeResult {
  try {
    const context = getOrCreateContext();
    if (!context) return 'unsupported';
    ensureRunning(context);
    const tier: 10 | 20 | 30 = combo >= 30 ? 30 : combo >= 20 ? 20 : 10;
    const volume = intensity === 'calm' ? 0.04 : intensity === 'festive' ? 0.07 : 0.055;
    const start = context.currentTime + 0.04;
    let played = false;
    for (const [index, frequency] of COMBO_TIER_NOTES[tier].entries()) {
      played =
        playTone(context, {
          frequency,
          start: start + index * 0.085,
          duration: 0.3,
          volume,
          type: 'sine',
          attack: 0.03,
        }) || played;
    }
    return played ? 'played' : 'failed';
  } catch {
    return 'failed';
  }
}

const APPLAUSE_LAYERS = [
  { at: 0, gain: 0.05, frequency: 900, q: 0.6, duration: 1.1 },
  { at: 0.11, gain: 0.04, frequency: 1300, q: 0.8, duration: 0.95 },
  { at: 0.24, gain: 0.03, frequency: 750, q: 0.5, duration: 0.9 },
] as const;

const APPLAUSE_SPARKLE = [523.25, 659.25, 783.99] as const;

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
    const master = getMasterGain(context);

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
        setAt(filter.frequency, layer.frequency, start + layer.at);
        if (filter.Q) setAt(filter.Q, layer.q, start + layer.at);
        const gain = context.createGain();
        const layerStart = start + layer.at;
        setAt(gain.gain, 0.0001, layerStart);
        rampTo(gain.gain, layer.gain, layerStart + 0.05);
        rampTo(gain.gain, 0.0001, layerStart + layer.duration);
        source.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        source.start(layerStart);
        source.stop(layerStart + layer.duration + 0.05);
      }
    }

    APPLAUSE_SPARKLE.forEach((frequency, index) => {
      playTone(context, {
        frequency,
        start: start + 0.05 + index * 0.09,
        duration: canMakeNoise ? 0.42 : 0.3,
        volume: canMakeNoise ? 0.03 : 0.06,
        type: 'sine',
        attack: 0.03,
      });
    });

    return 'played';
  } catch {
    return 'failed';
  }
}

/** A bell-and-pad bloom for a group that has just reached all-learned. */
export function playFullBloomBell(intensity: EffectsIntensity = 'standard'): ChimeResult {
  try {
    const context = getOrCreateContext();
    if (!context) return 'unsupported';
    ensureRunning(context);
    const start = context.currentTime + 0.03;
    const volume = intensity === 'calm' ? 0.035 : intensity === 'festive' ? 0.06 : 0.05;
    const bellNotes =
      intensity === 'calm'
        ? [261.63, 392]
        : intensity === 'festive'
          ? [261.63, 329.63, 392, 523.25, 659.25, 783.99]
          : [261.63, 329.63, 392, 523.25];
    let played = false;

    bellNotes.forEach((frequency, index) => {
      const noteStart = start + index * 0.12;
      played =
        playTone(context, {
          frequency,
          start: noteStart,
          duration: 1.2,
          volume,
          type: 'sine',
          attack: 0.035,
        }) || played;
      // A quiet fifth above gives the bloom a bell-like tail without the
      // glassy octave sparkle of the initial version.
      played =
        playTone(context, {
          frequency: frequency * 1.5,
          start: noteStart,
          duration: 0.7,
          volume: volume * 0.18,
          type: 'sine',
          attack: 0.03,
        }) || played;
    });

    // A soft pad underneath, slower to attack and release.
    [130.81, 164.81, 196].forEach((frequency, index) => {
      played =
        playTone(context, {
          frequency,
          start: start + 0.05,
          duration: 1.55,
          volume: 0.016 + index * 0.002,
          type: 'sine',
          attack: 0.3,
        }) || played;
    });

    return played ? 'played' : 'failed';
  } catch {
    return 'failed';
  }
}

const FANFARE_NOTES: Record<ResultsTier, readonly number[]> = {
  perfect: [261.63, 329.63, 392, 523.25, 659.25, 783.99],
  great: [261.63, 329.63, 392, 523.25],
  good: [261.63, 329.63, 392],
  fair: [220, 261.63],
  'keep-going': [196, 220],
};

const FANFARE_VOLUME: Record<ResultsTier, number> = {
  perfect: 0.07,
  great: 0.062,
  good: 0.055,
  fair: 0.045,
  'keep-going': 0.04,
};

/** Results fanfare scaled by the round's performance tier. */
export function playResultsFanfare(
  tier: ResultsTier,
  intensity: EffectsIntensity = 'standard',
): ChimeResult {
  try {
    const context = getOrCreateContext();
    if (!context) return 'unsupported';
    ensureRunning(context);
    const notes = FANFARE_NOTES[tier] ?? FANFARE_NOTES['keep-going'];
    const baseVolume = FANFARE_VOLUME[tier] ?? FANFARE_VOLUME['keep-going'];
    const volume =
      intensity === 'calm' ? baseVolume * 0.7 : intensity === 'festive' ? baseVolume * 1.15 : baseVolume;
    const start = context.currentTime + 0.04;
    let played = false;
    notes.forEach((frequency, index) => {
      played =
        playTone(context, {
          frequency,
          start: start + index * 0.1,
          duration: 0.4,
          volume,
          type: 'sine',
          attack: 0.03,
        }) || played;
    });
    if (tier === 'perfect' || tier === 'great') {
      // Land on a soft major chord after the run.
      const chordStart = start + notes.length * 0.1 + 0.05;
      [261.63, 329.63, 392].forEach((frequency) => {
        played =
          playTone(context, {
            frequency,
            start: chordStart,
            duration: 0.85,
            volume: volume * 0.45,
            type: 'sine',
            attack: 0.04,
          }) || played;
      });
    }
    return played ? 'played' : 'failed';
  } catch {
    return 'failed';
  }
}

/* --------------------------------------------------------------------------
   Optional ambient loop: soft synthesized wind with sparse chirps. Off by
   default, fades in/out, and pauses (no timer, faded gain) while hidden.
   -------------------------------------------------------------------------- */

const AMBIENT_LEVELS: Record<EffectsIntensity, number> = {
  calm: 0.018,
  standard: 0.03,
  festive: 0.042,
};

const AMBIENT_CHIRP_INTERVAL_MS = 5200;

export function ambientSoundLevel(intensity: EffectsIntensity): number {
  return AMBIENT_LEVELS[intensity];
}

function createWindBuffer(context: AudioContextLike): AudioBufferLike | null {
  if (typeof context.createBuffer !== 'function') return null;
  try {
    const sampleRate = context.sampleRate ?? 44100;
    const buffer = context.createBuffer(1, Math.max(1, Math.floor(sampleRate * 2)), sampleRate);
    const samples = buffer.getChannelData(0);
    // Brown-ish smoothed noise with a slow gust LFO: wind, not static hiss.
    let seed = 0x51f15e;
    let smooth = 0;
    for (let index = 0; index < samples.length; index += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      smooth = smooth * 0.995 + white * 0.005;
      const time = index / sampleRate;
      const gust = 0.55 + 0.45 * Math.sin(time * Math.PI * 2 * 0.25);
      samples[index] = Math.max(-1, Math.min(1, smooth * 7)) * gust;
    }
    return buffer;
  } catch {
    return null;
  }
}

function playAmbientChirp(state: AmbientState): void {
  // While the context is suspended (autoplay lock before the first gesture, or
  // an interrupted mobile tab) the clock is frozen: do not queue up chirps.
  if (state.paused || state.context.state !== 'running') return;
  const context = state.context;
  const start = context.currentTime + 0.05;
  const pair = state.chirpCount % 3;
  const low = pair === 0 ? 880 : pair === 1 ? 987.77 : 783.99;
  const high = pair === 0 ? 1108.73 : pair === 1 ? 1318.51 : 1046.5;
  state.chirpCount += 1;
  playTone(context, {
    frequency: low,
    endFrequency: high,
    start,
    duration: 0.18,
    volume: 0.009,
    type: 'sine',
    attack: 0.05,
  });
  playTone(context, {
    frequency: high,
    endFrequency: low,
    start: start + 0.2,
    duration: 0.16,
    volume: 0.006,
    type: 'sine',
    attack: 0.04,
  });
}

function ensureAmbientTimer(state: AmbientState): void {
  if (state.timer !== null || state.paused) return;
  if (typeof state.context.createOscillator !== 'function') return;
  state.timer = setInterval(() => {
    try {
      if (ambientState !== state || state.paused) return;
      playAmbientChirp(state);
    } catch {
      // The ambient loop must never disturb the page.
    }
  }, AMBIENT_CHIRP_INTERVAL_MS);
  // Do not keep a Node process alive only for the ambient timer (tests/tools).
  const timer = state.timer as unknown as { unref?: () => void };
  if (typeof timer?.unref === 'function') timer.unref();
}

/**
 * Starts (or resumes/retunes) the ambient wind + chirp loop. Returns
 * 'unsupported' when Web Audio is missing and never throws. Calling this while
 * the loop is paused resumes it with a fade.
 */
export function startAmbientSound(intensity: EffectsIntensity = 'standard'): ChimeResult {
  try {
    const context = getOrCreateContext();
    if (!context) return 'unsupported';
    ensureRunning(context);
    const level = AMBIENT_LEVELS[intensity] ?? AMBIENT_LEVELS.standard;

    if (ambientState && ambientState.context === context) {
      ambientState.level = level;
      const wasPaused = ambientState.paused;
      ambientState.paused = false;
      rampTo(ambientState.gain.gain, level, context.currentTime + (wasPaused ? 0.9 : 0.4));
      ensureAmbientTimer(ambientState);
      return 'played';
    }

    if (ambientState) stopAmbientSound(0);

    const now = context.currentTime;
    const gain = context.createGain();
    setAt(gain.gain, 0.0001, now);
    rampTo(gain.gain, level, now + 1.2);
    gain.connect(getMasterGain(context));

    let source: AudioBufferSourceLike | null = null;
    if (typeof context.createBufferSource === 'function') {
      const buffer = createWindBuffer(context);
      if (buffer) {
        try {
          const createdSource = context.createBufferSource();
          if (createdSource) {
            createdSource.buffer = buffer;
            createdSource.loop = true;
            if (typeof context.createBiquadFilter === 'function') {
              const filter = context.createBiquadFilter();
              if (filter) {
                filter.type = 'lowpass';
                setAt(filter.frequency, 420, now);
                if (filter.Q) setAt(filter.Q, 0.4, now);
                createdSource.connect(filter);
                filter.connect(gain);
              } else {
                createdSource.connect(gain);
              }
            } else {
              createdSource.connect(gain);
            }
            createdSource.start(now);
            source = createdSource;
          }
        } catch {
          source = null;
        }
      }
    }

    const state: AmbientState = {
      context,
      gain,
      source,
      timer: null,
      level,
      paused: false,
      chirpCount: 0,
    };
    ambientState = state;
    ensureAmbientTimer(state);
    return 'played';
  } catch {
    return 'failed';
  }
}

/** Fades the ambient loop out and stops its chirp timer while hidden. */
export function pauseAmbientSound(): void {
  const state = ambientState;
  if (!state || state.paused) return;
  state.paused = true;
  clearAmbientTimer(state);
  try {
    if (state.context.state !== 'closed') {
      rampTo(state.gain.gain, 0.0001, state.context.currentTime + 0.25);
    }
  } catch {
    // Pausing is best-effort.
  }
}

/** Fades the ambient loop out, stops it, and frees the shared nodes. */
export function stopAmbientSound(fadeMs = 300): void {
  const state = ambientState;
  ambientState = null;
  if (!state) return;
  clearAmbientTimer(state);
  try {
    if (state.context.state !== 'closed') {
      const now = state.context.currentTime;
      const fade = Math.max(0.01, fadeMs / 1000);
      rampTo(state.gain.gain, 0.0001, now + fade);
      try {
        state.source?.stop(now + fade + 0.05);
      } catch {
        // Stopping an already-stopped source is fine.
      }
    }
  } catch {
    // Teardown is best-effort.
  }
}

export function isAmbientSoundActive(): boolean {
  return ambientState !== null;
}
