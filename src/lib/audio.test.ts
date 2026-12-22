import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  playComboApplause,
  playSuccessChime,
  resetAudioSession,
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
    expect(created.gains.every((gain) => gain.ramp.length === 3)).toBe(true);
    expect(created.gains.every((gain) => gain.connectedTo === created.contexts[0]?.destination)).toBe(true);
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
    expect(created.gains.every((gain) => gain.ramp.length === 3)).toBe(true);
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
