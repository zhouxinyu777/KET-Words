import { afterEach, describe, expect, it, vi } from 'vitest';
import { playSuccessChime } from './audio';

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

const created = {
  contexts: [] as FakeAudioContext[],
  oscillators: [] as FakeOscillator[],
  gains: [] as FakeGain[],
};

class FakeAudioContext {
  state = 'running';
  currentTime = 10;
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

afterEach(() => {
  vi.unstubAllGlobals();
  created.contexts.length = 0;
  created.oscillators.length = 0;
  created.gains.length = 0;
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
