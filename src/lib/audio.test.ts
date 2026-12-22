import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ambientSoundLevel,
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
  it('plays a low, soft three-note arpeggio with gain envelopes', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(playSuccessChime()).toBe('played');

    expect(created.contexts).toHaveLength(1);
    expect(created.oscillators).toHaveLength(3);
    expect(created.oscillators.every((oscillator) => oscillator.type === 'sine')).toBe(true);
    const frequencies = created.oscillators.map(
      (oscillator) => (oscillator.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
    );
    expect(frequencies).toEqual([329.63, 392, 493.88]);
    // Notes are scheduled in order and each gain envelope rises then falls.
    expect(created.oscillators[1]?.startedAt).toBeGreaterThan(created.oscillators[0]?.startedAt ?? 0);
    expect(created.oscillators.every((oscillator) => oscillator.startedAt !== null && oscillator.stoppedAt !== null)).toBe(true);
    // One master bus feeds the speakers; each voice gain connects to the bus.
    const destination = created.contexts[0]?.destination;
    const master = created.gains.find((gain) => gain.connectedTo === destination);
    expect(master).toBeDefined();
    // Approved soft master bus level.
    expect(master?.ramp[0]).toEqual(['set', 0.75, 10]);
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
    // The denser noise buffer is non-silent and deterministic, not an empty placeholder.
    expect(created.buffers[0]?.samples.length).toBe(11200);
    expect(created.buffers[0]?.samples.some((value) => value !== 0)).toBe(true);

    // Restored higher bands plus two extra denser/greater noise layers.
    expect(created.sources).toHaveLength(5);
    expect(created.sources.every((source) => source.buffer === created.buffers[0])).toBe(true);
    expect(created.sources.every((source) => source.startedAt !== null && source.stoppedAt !== null)).toBe(true);
    expect(created.filters).toHaveLength(5);
    expect(created.filters.every((filter) => filter.type === 'bandpass')).toBe(true);
    const bands = created.filters.map(
      (filter) => (filter.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
    );
    expect(bands).toEqual([1700, 2300, 1300, 2900, 1100]);
    const noisePeaks = created.filters.flatMap((filter) => {
      const gain = filter.connectedTo as FakeGain | null;
      return gain
        ? gain.ramp.filter(([kind]) => kind === 'ramp').map(([, value]) => value)
        : [];
    });
    expect(noisePeaks.length).toBeGreaterThan(0);
    expect(Math.max(...noisePeaks)).toBeGreaterThan(0.075);
    // Three restored higher sparkle notes after the clap layers.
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
    expect(created.oscillators[0]?.type).toBe('sine');
    expect(
      (created.oscillators[0]?.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
    ).toBe(246.94);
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
    expect(frequencies).toEqual([246.94, 196]);
    expect(created.contexts).toHaveLength(1);

    // The soft tick variant keeps its own lower frequency.
    created.oscillators.length = 0;
    expect(playUiTick('soft')).toBe('played');
    expect(
      (created.oscillators[0]?.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
    ).toBe(220);
  });

  it('keeps the retained soft confirmation quieter than the active success chime', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(playSoftCorrect()).toBe('played');
    const frequencies = created.oscillators.map(
      (oscillator) =>
        (oscillator.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
    );
    expect(frequencies).toEqual([293.66, 369.99]);
    const softPeaks = created.gains
      .flatMap((gain) => gain.ramp.filter(([kind]) => kind === 'ramp').map(([, value]) => value))
      .filter((value) => value > 0.01);
    expect(softPeaks.length).toBeGreaterThan(0);
    expect(Math.max(...softPeaks)).toBeLessThan(0.16);
    expect(created.oscillators).toHaveLength(2);
  });

  it('tiers the restored higher triangle combo arpeggio at 10, 20 and 30+ (4, 6 and 8 notes)', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(playComboArpeggio(10)).toBe('played');
    expect(created.oscillators).toHaveLength(4);
    expect(created.oscillators.every((oscillator) => oscillator.type === 'triangle')).toBe(true);
    const firstNotes = created.oscillators.map(
      (oscillator) =>
        (oscillator.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
    );
    expect(firstNotes).toEqual([523.25, 659.25, 783.99, 1046.5]);
    const destination = created.contexts[0]?.destination;
    const master = created.gains.find((gain) => gain.connectedTo === destination);
    expect(master).toBeDefined();
    const arpPeaks = created.gains
      .filter((gain) => gain !== master)
      .flatMap((gain) => gain.ramp.filter(([kind]) => kind === 'ramp').map(([, value]) => value));
    expect(Math.max(...arpPeaks)).toBeGreaterThanOrEqual(0.09);

    created.oscillators.length = 0;
    expect(playComboArpeggio(20)).toBe('played');
    expect(created.oscillators).toHaveLength(6);
    created.oscillators.length = 0;
    expect(playComboArpeggio(35)).toBe('played');
    expect(created.oscillators).toHaveLength(8);
    // Ascending notes and one shared context/master bus.
    expect(created.contexts).toHaveLength(1);
    expect(
      created.gains
        .filter((gain) => gain !== master)
        .every((gain) => gain.connectedTo === master),
    ).toBe(true);
  });

  it('plays a richer full-bloom bell/pad and results fanfares by performance tier', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    expect(playFullBloomBell()).toBe('played');
    // 5 restored high bell notes + 5 octave shimmers + 3 pad notes.
    expect(created.oscillators).toHaveLength(13);
    const fullBloomNotes = created.oscillators
      .filter((_, index) => index % 2 === 0 && index < 10)
      .map(
        (oscillator) =>
          (oscillator.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
      );
    expect(fullBloomNotes).toEqual([523.25, 659.25, 783.99, 1046.5, 1318.51]);

    // The single rich profile plays the same full bloom every time (no intensity).
    created.oscillators.length = 0;
    expect(playFullBloomBell()).toBe('played');
    expect(created.oscillators).toHaveLength(13);

    for (const [tier, notes, triangles] of [
      ['perfect', 9, 6],
      ['great', 7, 4],
      ['good', 3, 3],
      ['fair', 2, 2],
      ['keep-going', 2, 2],
    ] as const) {
      created.oscillators.length = 0;
      expect(playResultsFanfare(tier)).toBe('played');
      expect(created.oscillators).toHaveLength(notes);
      const tri = created.oscillators.filter((oscillator) => oscillator.type === 'triangle');
      expect(tri).toHaveLength(triangles);
    }
    expect(created.contexts).toHaveLength(1);
  });

  it('adds airy and cheer noise swells to full bloom and results when noise nodes exist', () => {
    vi.stubGlobal('AudioContext', FakeNoiseAudioContext);
    expect(playFullBloomBell()).toBe('played');
    expect(created.buffers).toHaveLength(2);
    expect(created.filters).toHaveLength(2);
    expect(created.filters.every((filter) => filter.type === 'bandpass')).toBe(true);
    const bloomBands = created.filters.map(
      (filter) => (filter.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
    );
    expect(bloomBands).toEqual([3200, 1400]);

    created.buffers.length = 0;
    created.filters.length = 0;
    created.sources.length = 0;
    created.oscillators.length = 0;
    expect(playResultsFanfare('perfect')).toBe('played');
    expect(created.buffers).toHaveLength(2);
    expect(created.filters).toHaveLength(2);
    const resultBands = created.filters.map(
      (filter) => (filter.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
    );
    expect(resultBands).toEqual([3600, 1700]);
    expect(created.oscillators).toHaveLength(9);

    // A lower results tier still gets its light airy layer but no cheer chord.
    created.buffers.length = 0;
    created.filters.length = 0;
    created.oscillators.length = 0;
    expect(playResultsFanfare('good')).toBe('played');
    expect(created.buffers).toHaveLength(1);
    expect(created.filters).toHaveLength(1);
    expect(created.oscillators).toHaveLength(3);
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
    expect(ambientSoundLevel()).toBe(0.055);
    expect(startAmbientSound()).toBe('played');
    expect(isAmbientSoundActive()).toBe(true);
    expect(created.sources).toHaveLength(1);
    expect(created.sources[0]?.loop).toBe(true);
    expect(created.sources[0]?.startedAt).not.toBeNull();
    // 2 seconds at the fake 8 kHz sample rate, non-silent and deterministic.
    expect(created.buffers[0]?.samples.length).toBe(16000);
    expect(created.buffers[0]?.samples.some((value) => value !== 0)).toBe(true);
    expect(created.filters).toHaveLength(1);
    expect(created.filters[0]?.type).toBe('lowpass');
    // Brighter wind cutoff and grainier deterministic samples.
    expect(
      (created.filters[0]?.frequency.setValueAtTime as ReturnType<typeof vi.fn>).mock.calls[0]?.[0],
    ).toBe(720);

    const destination = created.contexts[0]?.destination;
    const master = created.gains.find((gain) => gain.connectedTo === destination);
    expect(master).toBeDefined();
    // The ambient gain fades in to the richer level and feeds the master bus.
    expect(
      created.gains.some(
        (gain) =>
          gain.connectedTo === master &&
          gain.ramp.some(([kind, value]) => kind === 'ramp' && Math.abs(value - 0.055) < 1e-9),
      ),
    ).toBe(true);

    // Calling again retunes the same loop rather than stacking another.
    expect(startAmbientSound()).toBe('played');
    expect(created.contexts).toHaveLength(1);
    expect(created.sources).toHaveLength(1);

    stopAmbientSound(0);
    expect(isAmbientSoundActive()).toBe(false);
  });

  it('pauses (fades out, stops the chirp timer) and resumes the existing loop', () => {
    vi.useFakeTimers();
    vi.stubGlobal('AudioContext', FakeNoiseAudioContext);
    expect(startAmbientSound()).toBe('played');
    pauseAmbientSound();
    const oscillatorsAtPause = created.oscillators.length;
    vi.advanceTimersByTime(20_000);
    // No chirps while paused.
    expect(created.oscillators.length).toBe(oscillatorsAtPause);

    // Resuming reuses the same wind source and starts chirps again.
    expect(startAmbientSound()).toBe('played');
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
