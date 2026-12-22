import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isAmbientSoundActive,
  pauseAmbientSound,
  playComboApplause,
  playComboArpeggio,
  playFullBloomBell,
  playResultsFanfare,
  playSoftCorrect,
  playSuccessChime,
  playUiTick,
  playWrongFeedback,
  resetAudioSession,
  startAmbientSound,
  stopAmbientSound,
  unlockAudio,
} from './audio';

class FakeGain {
  ramp: Array<[string, number, number]> = [];
  connectedTo: unknown = null;
  gain = {
    setValueAtTime: (value: number, when: number) => this.ramp.push(['set', value, when]),
    exponentialRampToValueAtTime: (value: number, when: number) =>
      this.ramp.push(['ramp', value, when]),
  };
  connect(target: unknown) {
    this.connectedTo = target;
    return target;
  }
}

class FakeOscillator {
  type = 'sine';
  frequency = { setValueAtTime: vi.fn() };
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  connectedTo: unknown = null;
  connect(target: unknown) {
    this.connectedTo = target;
    return target;
  }
  start(when: number) {
    this.startedAt = when;
  }
  stop(when: number) {
    this.stoppedAt = when;
  }
}

class FakeBufferSource {
  buffer: FakeBuffer | null = null;
  loop = false;
  connectedTo: unknown = null;
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  connect(target: unknown) {
    this.connectedTo = target;
    return target;
  }
  start(when: number) {
    this.startedAt = when;
  }
  stop(when: number) {
    this.stoppedAt = when;
  }
}

class FakeBuffer {
  samples: Float32Array;
  constructor(length: number) {
    this.samples = new Float32Array(length);
  }
  getChannelData() {
    return this.samples;
  }
}

class FakeFilter {
  type = 'lowpass';
  frequency = { setValueAtTime: vi.fn() };
  Q = { setValueAtTime: vi.fn() };
  connectedTo: unknown = null;
  connect(target: unknown) {
    this.connectedTo = target;
    return target;
  }
}

const created = {
  contexts: [] as FakeAudioContext[],
  oscillators: [] as FakeOscillator[],
  gains: [] as FakeGain[],
  buffers: [] as FakeBuffer[],
  sources: [] as FakeBufferSource[],
  filters: [] as FakeFilter[],
};

class FakeAudioContext {
  state = 'running';
  currentTime = 10;
  sampleRate?: number;
  destination = { name: 'speakers' };
  resumed = 0;
  closed = 0;
  constructor() {
    created.contexts.push(this);
  }
  resume() {
    this.resumed += 1;
    return Promise.resolve();
  }
  close() {
    this.closed += 1;
    return Promise.resolve();
  }
  createOscillator() {
    const oscillator = new FakeOscillator();
    created.oscillators.push(oscillator);
    return oscillator;
  }
  createGain() {
    const gain = new FakeGain();
    created.gains.push(gain);
    return gain;
  }
}

class FakeNoiseAudioContext extends FakeAudioContext {
  sampleRate = 8000;
  createBuffer(_channels: number, length: number) {
    const buffer = new FakeBuffer(length);
    created.buffers.push(buffer);
    return buffer;
  }
  createBufferSource() {
    const source = new FakeBufferSource();
    created.sources.push(source);
    return source;
  }
  createBiquadFilter() {
    const filter = new FakeFilter();
    created.filters.push(filter);
    return filter;
  }
}

afterEach(() => {
  // Close and forget the shared context so each test starts fresh.
  resetAudioSession();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  created.contexts.length = 0;
  created.oscillators.length = 0;
  created.gains.length = 0;
  created.buffers.length = 0;
  created.sources.length = 0;
  created.filters.length = 0;
});

describe('success chime (Web Audio)', () => {
  it('plays a bright three-note arpeggio with gain envelopes', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(playSuccessChime()).toBe('played');

    expect(created.contexts).toHaveLength(1);
    expect(created.oscillators).toHaveLength(3);
    expect(created.oscillators.every((oscillator) => oscillator.type === 'triangle')).toBe(true);
    const frequencies = created.oscillators.map(
      (oscillator) => (oscillator.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
    );
    expect(frequencies).toEqual([880, 1174.66, 1567.98]);
    // Notes are scheduled in order and each gain envelope rises then falls.
    expect(created.oscillators[1]?.startedAt).toBeGreaterThan(created.oscillators[0]?.startedAt ?? 0);
    expect(created.oscillators.every((oscillator) => oscillator.startedAt !== null && oscillator.stoppedAt !== null)).toBe(true);
    // One master bus feeds the speakers; each voice gain connects to the bus.
    const destination = created.contexts[0]?.destination;
    const master = created.gains.find((gain) => gain.connectedTo === destination);
    expect(master).toBeDefined();
    const voices = created.gains.filter((gain) => gain !== master);
    expect(voices).toHaveLength(3);
    expect(voices.every((gain) => gain.ramp.length === 3)).toBe(true);
    expect(voices.every((gain) => gain.connectedTo === master)).toBe(true);
    // The shared context stays open for the next chime/applause.
    expect(created.contexts[0]?.closed).toBe(0);
  });

  it('reuses one shared AudioContext across chimes and applause', () => {
    vi.stubGlobal('AudioContext', FakeNoiseAudioContext);
    expect(playSuccessChime()).toBe('played');
    expect(playSuccessChime()).toBe('played');
    expect(playComboApplause()).toBe('played');

    expect(created.contexts).toHaveLength(1);
    expect(created.contexts[0]?.closed).toBe(0);
    // Two chimes (3 oscillators each) plus the three applause sparkle notes.
    expect(created.oscillators).toHaveLength(9);
  });

  it('resumes a suspended context each time it is used and never throws', () => {
    class SuspendedContext extends FakeAudioContext {
      state = 'suspended';
    }
    vi.stubGlobal('AudioContext', SuspendedContext);
    expect(playSuccessChime()).toBe('played');
    expect(created.contexts[0]?.resumed).toBe(1);
    expect(created.oscillators).toHaveLength(3);
    expect(playComboApplause()).toBe('played');
    expect(created.contexts[0]?.resumed).toBe(2);
    expect(created.contexts).toHaveLength(1);
  });

  it('recreates the shared context if the browser closed it', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(playSuccessChime()).toBe('played');
    const first = created.contexts[0] as FakeAudioContext;
    first.state = 'closed';
    expect(playSuccessChime()).toBe('played');
    expect(created.contexts).toHaveLength(2);
    expect(created.contexts[1]?.closed).toBe(0);
  });

  it('unlocks and resumes the shared context from a user gesture', () => {
    class SuspendedContext extends FakeAudioContext {
      state = 'suspended';
    }
    vi.stubGlobal('AudioContext', SuspendedContext);

    expect(unlockAudio()).toBe(true);
    expect(created.contexts).toHaveLength(1);
    expect(created.contexts[0]?.resumed).toBe(1);

    // Chime and applause reuse the context unlocked by the gesture.
    expect(playSuccessChime()).toBe('played');
    expect(playComboApplause()).toBe('played');
    expect(created.contexts).toHaveLength(1);
    expect(created.contexts[0]?.resumed).toBe(3);
  });

  it('reports unsupported for unlock when Web Audio is missing', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    expect(unlockAudio()).toBe(false);
    expect(playSuccessChime()).toBe('unsupported');
    expect(playComboApplause()).toBe('unsupported');

    class BrokenContext {
      constructor() {
        throw new Error('audio blocked');
      }
    }
    vi.stubGlobal('AudioContext', BrokenContext);
    expect(unlockAudio()).toBe(false);
    expect(playSuccessChime()).toBe('failed');
  });

  it('resumes a suspended context and never throws', () => {
    class SuspendedContext extends FakeAudioContext {
      state = 'suspended';
    }
    vi.stubGlobal('AudioContext', SuspendedContext);
    expect(playSuccessChime()).toBe('played');
    expect(created.contexts[0]?.resumed).toBe(1);
    expect(created.oscillators).toHaveLength(3);
    vi.stubGlobal('AudioContext', undefined);
  });

  it('fails gracefully when AudioContext is missing or throws', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(playSuccessChime()).toBe('unsupported');

    class BrokenContext {
      constructor() {
        throw new Error('audio blocked');
      }
    }
    vi.stubGlobal('AudioContext', BrokenContext);
    expect(playSuccessChime()).toBe('failed');
  });
});

describe('combo applause (Web Audio, no recorded assets)', () => {
  it('layers shaped noise bands with a quiet sparkle on top', () => {
    vi.stubGlobal('AudioContext', FakeNoiseAudioContext);
    expect(playComboApplause()).toBe('played');

    expect(created.contexts).toHaveLength(1);
    expect(created.contexts[0]?.sampleRate).toBe(8000);
    expect(created.buffers).toHaveLength(1);
    // The noise buffer is non-silent and deterministic, not an empty placeholder.
    expect(created.buffers[0]?.samples.length).toBe(10000);
    expect(created.buffers[0]?.samples.some((value) => value !== 0)).toBe(true);

    expect(created.sources).toHaveLength(3);
    expect(created.sources.every((source) => source.buffer === created.buffers[0])).toBe(true);
    expect(created.sources.every((source) => source.startedAt !== null && source.stoppedAt !== null)).toBe(true);
    expect(created.filters).toHaveLength(3);
    expect(created.filters.every((filter) => filter.type === 'bandpass')).toBe(true);
    // Three soft sparkle notes after the clap layers.
    expect(created.oscillators).toHaveLength(3);
    expect(created.oscillators.every((oscillator) => oscillator.type === 'sine')).toBe(true);
    const frequencies = created.oscillators.map(
      (oscillator) => (oscillator.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
    );
    expect(frequencies).toEqual([1046.5, 1318.51, 1567.98]);
  });

  it('falls back to the sparkle notes when noise nodes are unavailable', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(playComboApplause()).toBe('played');
    expect(created.buffers).toHaveLength(0);
    expect(created.sources).toHaveLength(0);
    expect(created.oscillators).toHaveLength(3);
    const destination = created.contexts[0]?.destination;
    const master = created.gains.find((gain) => gain.connectedTo === destination);
    expect(master).toBeDefined();
    const voices = created.gains.filter((gain) => gain !== master);
    expect(voices.every((gain) => gain.ramp.length === 3)).toBe(true);
    expect(voices.every((gain) => gain.connectedTo === master)).toBe(true);
  });

  it('fails gracefully when AudioContext is missing or throws', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(playComboApplause()).toBe('unsupported');

    class BrokenContext {
      constructor() {
        throw new Error('audio blocked');
      }
    }
    vi.stubGlobal('AudioContext', BrokenContext);
    expect(playComboApplause()).toBe('failed');
  });
});

describe('sensory palette (shared master bus, synthesized only)', () => {
  it('plays a short UI tick and a gentle descending wrong cue', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(playUiTick()).toBe('played');
    expect(created.oscillators).toHaveLength(1);
    expect(created.oscillators[0]?.type).toBe('triangle');
    // The tick's own gain feeds the master bus, which feeds the speakers.
    const destination = created.contexts[0]?.destination;
    const master = created.gains.find((gain) => gain.connectedTo === destination);
    expect(master).toBeDefined();
    expect(created.gains.filter((gain) => gain !== master)).toHaveLength(1);
    expect(created.gains.find((gain) => gain !== master)?.connectedTo).toBe(master);

    created.oscillators.length = 0;
    created.gains.length = 0;
    expect(playWrongFeedback()).toBe('played');
    expect(created.oscillators).toHaveLength(2);
    expect(created.oscillators.every((oscillator) => oscillator.type === 'sine')).toBe(true);
    const frequencies = created.oscillators.map(
      (oscillator) =>
        (oscillator.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
    );
    expect(frequencies[0]).toBeGreaterThan(frequencies[1] ?? 0);
    expect(created.contexts).toHaveLength(1);
  });

  it('plays the calm confirmation quieter than the standard success chime', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(playSoftCorrect()).toBe('played');
    const calmPeaks = created.gains
      .flatMap((gain) => gain.ramp.filter(([kind]) => kind === 'ramp').map(([, value]) => value))
      .filter((value) => value > 0.01);
    expect(calmPeaks.length).toBeGreaterThan(0);
    expect(Math.max(...calmPeaks)).toBeLessThan(0.16);
    expect(created.oscillators).toHaveLength(2);
  });

  it('tiers the combo arpeggio at 10, 20 and 30+ (4, 6 and 8 notes)', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(playComboArpeggio(10)).toBe('played');
    expect(created.oscillators).toHaveLength(4);
    created.oscillators.length = 0;
    expect(playComboArpeggio(20)).toBe('played');
    expect(created.oscillators).toHaveLength(6);
    created.oscillators.length = 0;
    expect(playComboArpeggio(35)).toBe('played');
    expect(created.oscillators).toHaveLength(8);
    // Ascending notes and one shared context/master bus.
    expect(created.contexts).toHaveLength(1);
    const master = created.gains.find(
      (gain) => gain.connectedTo === created.contexts[0]?.destination,
    );
    expect(master).toBeDefined();
    expect(
      created.gains
        .filter((gain) => gain !== master)
        .every((gain) => gain.connectedTo === master),
    ).toBe(true);
  });

  it('plays a full-bloom bell/pad and results fanfares by performance tier', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(playFullBloomBell('standard')).toBe('played');
    const fullBloomVoices = created.oscillators.length;
    expect(fullBloomVoices).toBeGreaterThanOrEqual(9);

    created.oscillators.length = 0;
    expect(playFullBloomBell('calm')).toBe('played');
    expect(created.oscillators.length).toBeLessThan(fullBloomVoices);

    for (const [tier, notes] of [
      ['perfect', 9],
      ['great', 7],
      ['good', 3],
      ['fair', 2],
      ['keep-going', 2],
    ] as const) {
      created.oscillators.length = 0;
      expect(playResultsFanfare(tier, 'standard')).toBe('played');
      expect(created.oscillators).toHaveLength(notes);
    }
    expect(created.contexts).toHaveLength(1);
  });

  it('reports unsupported/failed for every palette cue without Web Audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    expect(playUiTick()).toBe('unsupported');
    expect(playSoftCorrect()).toBe('unsupported');
    expect(playWrongFeedback()).toBe('unsupported');
    expect(playComboArpeggio(10)).toBe('unsupported');
    expect(playFullBloomBell()).toBe('unsupported');
    expect(playResultsFanfare('perfect')).toBe('unsupported');
    expect(startAmbientSound()).toBe('unsupported');

    class BrokenContext {
      constructor() {
        throw new Error('audio blocked');
      }
    }
    vi.stubGlobal('AudioContext', BrokenContext);
    expect(playUiTick()).toBe('failed');
    expect(playWrongFeedback()).toBe('failed');
    expect(playComboArpeggio(10)).toBe('failed');
    expect(playFullBloomBell()).toBe('failed');
    expect(playResultsFanfare('good')).toBe('failed');
    expect(startAmbientSound()).toBe('failed');
  });
});

describe('ambient wind and chirps (opt-in, fades, pauses when hidden)', () => {
  it('loops a deterministic wind buffer through a lowpass into the master bus and reuses it', () => {
    vi.stubGlobal('AudioContext', FakeNoiseAudioContext);
    expect(isAmbientSoundActive()).toBe(false);
    expect(startAmbientSound('standard')).toBe('played');
    expect(isAmbientSoundActive()).toBe(true);
    expect(created.sources).toHaveLength(1);
    expect(created.sources[0]?.loop).toBe(true);
    expect(created.sources[0]?.startedAt).not.toBeNull();
    // 2 seconds at the fake 8 kHz sample rate, non-silent and deterministic.
    expect(created.buffers[0]?.samples.length).toBe(16000);
    expect(created.buffers[0]?.samples.some((value) => value !== 0)).toBe(true);
    expect(created.filters).toHaveLength(1);
    expect(created.filters[0]?.type).toBe('lowpass');

    const destination = created.contexts[0]?.destination;
    const master = created.gains.find((gain) => gain.connectedTo === destination);
    expect(master).toBeDefined();
    // The ambient gain fades in to the standard level and feeds the master bus.
    expect(
      created.gains.some(
        (gain) =>
          gain.connectedTo === master &&
          gain.ramp.some(([kind, value]) => kind === 'ramp' && Math.abs(value - 0.038) < 1e-9),
      ),
    ).toBe(true);

    // Calling again retunes the same loop rather than stacking another.
    expect(startAmbientSound('festive')).toBe('played');
    expect(created.contexts).toHaveLength(1);
    expect(created.sources).toHaveLength(1);

    stopAmbientSound(0);
    expect(isAmbientSoundActive()).toBe(false);
  });

  it('pauses (fades out, stops the chirp timer) and resumes the existing loop', () => {
    vi.useFakeTimers();
    vi.stubGlobal('AudioContext', FakeNoiseAudioContext);
    expect(startAmbientSound('standard')).toBe('played');
    pauseAmbientSound();
    const oscillatorsAtPause = created.oscillators.length;
    vi.advanceTimersByTime(20_000);
    // No chirps while paused.
    expect(created.oscillators.length).toBe(oscillatorsAtPause);

    // Resuming reuses the same wind source and starts chirps again.
    expect(startAmbientSound('standard')).toBe('played');
    expect(created.sources).toHaveLength(1);
    vi.advanceTimersByTime(5200);
    expect(created.oscillators.length).toBeGreaterThan(oscillatorsAtPause);
    stopAmbientSound(0);
    vi.useRealTimers();
  });

  it('never throws when stopping an ambient loop that was never started', () => {
    expect(() => pauseAmbientSound()).not.toThrow();
    expect(() => stopAmbientSound()).not.toThrow();
    expect(isAmbientSoundActive()).toBe(false);
  });
});
