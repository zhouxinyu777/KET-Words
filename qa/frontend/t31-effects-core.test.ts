import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as audio from '../../src/lib/audio';
import {
  buildAmbientParticles,
  buildEffectParticles,
  createEffectController,
  EFFECT_COOLDOWNS,
  EFFECT_HOLD_MS,
  EFFECT_PRIORITIES,
  EFFECTS_INTENSITIES,
  getAmbientParticleCount,
  getComboTier,
  getResultsTier,
  isEffectsIntensity,
  mapEffectEvent,
  MAX_ACTIVE_VISUAL_EFFECTS,
  MAX_AMBIENT_PARTICLES,
  MAX_PARTICLES,
  type EffectEvent,
  type EffectEventType,
  type EffectSettings,
} from '../../src/lib/effects';
import { canVibrate, getHapticPattern, vibrate } from '../../src/lib/haptics';

/**
 * Independent QA verification for the v8 "Sensory Garden" effects layer (t31,
 * R17). This file is browser-free: it drives the real pure effect mapper and
 * rate limiter, the real haptics module and the real synthesized audio engine
 * against a recording fake AudioContext. No Playwright/Chromium is used.
 */

/* --------------------------------------------------------------------------
   Fake Web Audio graph (records every node and automation call)
   -------------------------------------------------------------------------- */

interface ParamCall {
  method: 'set' | 'exp' | 'lin';
  value: number;
  when: number;
}

class FakeParam {
  value = 0;
  calls: ParamCall[] = [];
  setValueAtTime(value: number, when: number) {
    this.calls.push({ method: 'set', value, when });
    return this;
  }
  exponentialRampToValueAtTime(value: number, when: number) {
    this.calls.push({ method: 'exp', value, when });
    return this;
  }
  linearRampToValueAtTime(value: number, when: number) {
    this.calls.push({ method: 'lin', value, when });
    return this;
  }
  cancelScheduledValues() {
    return this;
  }
  /** The first automation call that is a ramp rather than a set. */
  firstRamp(): ParamCall | undefined {
    return this.calls.find((call) => call.method !== 'set');
  }
}

class FakeNode {
  connections: unknown[] = [];
  connect(target: unknown) {
    this.connections.push(target);
    return target;
  }
  disconnect() {
    return this;
  }
}

class FakeGainNode extends FakeNode {
  gain = new FakeParam();
}

class FakeOscillatorNode extends FakeNode {
  type = 'sine';
  frequency = new FakeParam();
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  start(when: number) {
    this.startedAt = when;
  }
  stop(when: number) {
    this.stoppedAt = when;
  }
}

class FakeBuffer {
  channels: number;
  sampleRate: number;
  samples: Float32Array;
  constructor(channels: number, length: number, sampleRate: number) {
    this.channels = channels;
    this.sampleRate = sampleRate;
    this.samples = new Float32Array(length);
  }
  getChannelData() {
    return this.samples;
  }
}

class FakeBufferSourceNode extends FakeNode {
  buffer: FakeBuffer | null = null;
  loop = false;
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  start(when: number, _offset?: number) {
    this.startedAt = when;
  }
  stop(when: number) {
    this.stoppedAt = when;
  }
}

class FakeFilterNode extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}

class FakeAudioContext {
  static created: FakeAudioContext[] = [];
  static initialState: 'running' | 'suspended' = 'running';
  state: string;
  currentTime = 100;
  sampleRate = 8000;
  destination = { name: 'destination' };
  resumeCalls = 0;
  closeCalls = 0;
  oscillators: FakeOscillatorNode[] = [];
  gains: FakeGainNode[] = [];
  sources: FakeBufferSourceNode[] = [];
  filters: FakeFilterNode[] = [];
  buffers: FakeBuffer[] = [];
  constructor() {
    this.state = FakeAudioContext.initialState;
    FakeAudioContext.created.push(this);
  }
  resume() {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  }
  close() {
    this.closeCalls += 1;
    this.state = 'closed';
    return Promise.resolve();
  }
  createOscillator() {
    const node = new FakeOscillatorNode();
    this.oscillators.push(node);
    return node;
  }
  createGain() {
    const node = new FakeGainNode();
    this.gains.push(node);
    return node;
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const buffer = new FakeBuffer(channels, length, sampleRate);
    this.buffers.push(buffer);
    return buffer;
  }
  createBufferSource() {
    const node = new FakeBufferSourceNode();
    this.sources.push(node);
    return node;
  }
  createBiquadFilter() {
    const node = new FakeFilterNode();
    this.filters.push(node);
    return node;
  }
}

function installAudio() {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('webkitAudioContext', undefined);
}

function lastContext(): FakeAudioContext {
  const context = FakeAudioContext.created.at(-1);
  if (!context) throw new Error('expected a fake AudioContext to have been created');
  return context;
}

function frequencyOf(oscillator: FakeOscillatorNode): number {
  return oscillator.frequency.calls[0]?.value ?? Number.NaN;
}

function frequencies(context: FakeAudioContext, from = 0): number[] {
  return context.oscillators.slice(from).map(frequencyOf);
}

function gainOf(oscillator: FakeOscillatorNode): FakeGainNode {
  return oscillator.connections[0] as FakeGainNode;
}

function volumeOf(oscillator: FakeOscillatorNode): number {
  return gainOf(oscillator).gain.firstRamp()?.value ?? Number.NaN;
}

/** Gains that are wired straight to the context destination: the master bus. */
function masterGains(context: FakeAudioContext): FakeGainNode[] {
  return context.gains.filter((gain) => gain.connections.includes(context.destination));
}

beforeEach(() => {
  FakeAudioContext.created = [];
  FakeAudioContext.initialState = 'running';
  installAudio();
  audio.resetAudioSession();
});

afterEach(() => {
  audio.stopAmbientSound(0);
  audio.resetAudioSession();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  try {
    delete (window.navigator as unknown as Record<string, unknown>).vibrate;
  } catch {
    // jsdom may make the property non-configurable after other tests; harmless.
  }
});

/* --------------------------------------------------------------------------
   Pure event → effect mapping
   -------------------------------------------------------------------------- */

const standard: EffectSettings = {
  soundEffects: true,
  effectsIntensity: 'standard',
  haptics: true,
  reducedMotion: false,
};

function settings(overrides: Partial<EffectSettings> = {}): EffectSettings {
  return { ...standard, ...overrides };
}

const EVENT_TYPES: EffectEventType[] = [
  'ui.tick',
  'answer.correct',
  'answer.wrong',
  'combo.milestone',
  'garden.full-bloom',
  'results.complete',
];

function eventFor(type: EffectEventType): EffectEvent {
  if (type === 'combo.milestone') return { type, combo: 10 };
  if (type === 'results.complete') return { type, accuracy: 90 };
  return { type };
}

describe('R17 pure event → effect mapping', () => {
  it('maps every event to one coherent plan, with particle visuals reserved for milestones', () => {
    for (const type of EVENT_TYPES) {
      const plan = mapEffectEvent(eventFor(type), standard);
      expect(plan.event).toBe(type);
      expect(plan.sounds.length, `${type} needs a sound`).toBeGreaterThan(0);
      expect(plan.sounds.length, `${type} must not stack cue sets`).toBeLessThanOrEqual(2);
      expect(plan.haptic, `${type} needs one haptic`).not.toBeNull();
      if (type === 'answer.correct' || type === 'answer.wrong') {
        expect(plan.visual, `${type} stays quiet visually`).toBeNull();
      } else {
        expect(plan.visual, `${type} needs one visual moment`).not.toBeNull();
      }
      expect(plan.holdMs).toBe(EFFECT_HOLD_MS[type]);
    }

    // Priorities are strictly ordered: quiet UI < wrong < correct < combo <
    // results < full bloom.
    expect(EFFECT_PRIORITIES['ui.tick']).toBeLessThan(EFFECT_PRIORITIES['answer.wrong']);
    expect(EFFECT_PRIORITIES['answer.wrong']).toBeLessThan(EFFECT_PRIORITIES['answer.correct']);
    expect(EFFECT_PRIORITIES['answer.correct']).toBeLessThan(EFFECT_PRIORITIES['combo.milestone']);
    expect(EFFECT_PRIORITIES['combo.milestone']).toBeLessThan(EFFECT_PRIORITIES['results.complete']);
    expect(EFFECT_PRIORITIES['results.complete']).toBeLessThan(
      EFFECT_PRIORITIES['garden.full-bloom'],
    );
  });

  it('defines the default intensity and guards corrupted values', () => {
    expect(EFFECTS_INTENSITIES).toEqual(['calm', 'standard', 'festive']);
    expect(isEffectsIntensity('calm')).toBe(true);
    expect(isEffectsIntensity('standard')).toBe(true);
    expect(isEffectsIntensity('festive')).toBe(true);
    expect(isEffectsIntensity('Standard')).toBe(false);
    expect(isEffectsIntensity('extreme')).toBe(false);
    expect(isEffectsIntensity(null)).toBe(false);
    expect(isEffectsIntensity(undefined)).toBe(false);
    expect(() =>
      mapEffectEvent({ type: 'not-an-event' } as unknown as EffectEvent, standard),
    ).toThrow(/Unknown effect event/);
  });

  it('mutes only the sound channel when Sound effects is off', () => {
    for (const type of EVENT_TYPES) {
      const plan = mapEffectEvent(eventFor(type), settings({ soundEffects: false }));
      expect(plan.sounds, `${type} must be silent`).toEqual([]);
      expect(plan.haptic).not.toBeNull();
      expect(Boolean(plan.visual)).toBe(
        type !== 'answer.correct' && type !== 'answer.wrong',
      );
    }
  });

  it('drops only haptics when haptics are off, leaving sound and visuals intact', () => {
    for (const type of EVENT_TYPES) {
      const plan = mapEffectEvent(eventFor(type), settings({ haptics: false }));
      expect(plan.haptic).toBeNull();
      expect(plan.sounds.length).toBeGreaterThan(0);
      expect(Boolean(plan.visual)).toBe(
        type !== 'answer.correct' && type !== 'answer.wrong',
      );
    }
  });

  it('makes Calm quiet and static without silencing the game', () => {
    const calm = settings({ effectsIntensity: 'calm' });

    const correct = mapEffectEvent({ type: 'answer.correct' }, calm);
    expect(correct.sounds).toEqual(['correct-soft']);
    expect(correct.visual).toBeNull();
    expect(correct.haptic).toBe('correct');

    const wrong = mapEffectEvent({ type: 'answer.wrong' }, calm);
    expect(wrong.sounds).toEqual(['wrong']);
    expect(wrong.visual).toBeNull();

    // A press ripple is motion-only and is dropped entirely in Calm.
    const tick = mapEffectEvent({ type: 'ui.tick' }, calm);
    expect(tick.sounds).toEqual(['ui-tick']);
    expect(tick.visual).toBeNull();

    // The milestone stays audible but drops the applause layer and caps petals.
    for (const combo of [10, 20, 30, 40]) {
      const plan = mapEffectEvent({ type: 'combo.milestone', combo }, calm);
      expect(plan.sounds).toEqual(['combo-arpeggio']);
      expect(plan.visual).toMatchObject({ still: true });
      expect(plan.visual!.particles).toBeLessThanOrEqual(8);
    }

    const bloom = mapEffectEvent({ type: 'garden.full-bloom' }, calm);
    expect(bloom.sounds).toEqual(['full-bloom']);
    expect(bloom.visual).toMatchObject({ still: true });
    expect(bloom.visual!.particles).toBeLessThanOrEqual(8);

    const results = mapEffectEvent({ type: 'results.complete', accuracy: 100 }, calm);
    expect(results.sounds).toEqual(['results-fanfare']);
    expect(results.visual).toMatchObject({ still: true });
    expect(results.visual!.particles).toBeLessThanOrEqual(8);
  });

  it('makes Festive richer but never above the hard particle caps', () => {
    const festive = settings({ effectsIntensity: 'festive' });
    const standardCombo = mapEffectEvent({ type: 'combo.milestone', combo: 10 }, standard);
    const festiveCombo = mapEffectEvent({ type: 'combo.milestone', combo: 10 }, festive);
    expect(festiveCombo.visual!.still).toBe(false);
    expect(festiveCombo.visual!.particles).toBeGreaterThan(standardCombo.visual!.particles);
    expect(festiveCombo.visual!.particles).toBeLessThanOrEqual(MAX_PARTICLES);

    // Press ripple returns in Festive (standard as well), unlike Calm. Festive
    // reports the richer particle count, but the layer still renders a press as
    // a ring only (buildEffectParticles returns [] for kind 'press').
    expect(mapEffectEvent({ type: 'ui.tick' }, festive).visual).toMatchObject({
      kind: 'press',
      still: false,
    });
    expect(mapEffectEvent({ type: 'ui.tick' }, standard).visual).toMatchObject({
      kind: 'press',
      particles: 0,
    });
    expect(
      buildEffectParticles(
        mapEffectEvent({ type: 'ui.tick' }, festive).visual!,
        1,
      ),
    ).toEqual([]);

    for (const type of ['combo.milestone', 'garden.full-bloom', 'results.complete'] as const) {
      const event: EffectEvent =
        type === 'combo.milestone'
          ? { type, combo: 40 }
          : type === 'results.complete'
            ? { type, accuracy: 100 }
            : { type };
      const plan = mapEffectEvent(event, festive);
      expect(plan.visual!.particles, `${type} festive cap`).toBeLessThanOrEqual(MAX_PARTICLES);
      expect(plan.visual!.particles).toBeGreaterThan(0);
    }
    expect(mapEffectEvent({ type: 'answer.correct' }, festive).visual).toBeNull();
    expect(mapEffectEvent({ type: 'answer.wrong' }, festive).visual).toBeNull();
    // Festive adds a small, bounded amount even to the largest moments.
    expect(mapEffectEvent({ type: 'garden.full-bloom' }, festive).visual!.particles).toBe(22);
    expect(
      mapEffectEvent({ type: 'results.complete', accuracy: 100 }, festive).visual!.particles,
    ).toBe(18);
  });

  it('turns motion into still clusters under prefers-reduced-motion, even in Festive', () => {
    const reduced = settings({ reducedMotion: true });
    for (const type of EVENT_TYPES) {
      const plan = mapEffectEvent(eventFor(type), reduced);
      if (type === 'ui.tick' || type === 'answer.correct' || type === 'answer.wrong') {
        expect(plan.visual).toBeNull();
      } else {
        expect(plan.visual, type).toMatchObject({ still: true });
        expect(plan.visual!.particles).toBeLessThanOrEqual(8);
      }
      // Reduced motion never mutes sounds or haptics.
      expect(plan.sounds.length).toBeGreaterThan(0);
      expect(plan.haptic).not.toBeNull();
    }

    const reducedFestive = settings({ reducedMotion: true, effectsIntensity: 'festive' });
    const bloom = mapEffectEvent({ type: 'garden.full-bloom' }, reducedFestive);
    expect(bloom.visual).toMatchObject({ still: true });
    expect(bloom.visual!.particles).toBeLessThanOrEqual(8);
    expect(mapEffectEvent({ type: 'ui.tick' }, reducedFestive).visual).toBeNull();

    // Sound is a separate channel: Calm's soft success sound still survives
    // reduced motion.
    expect(
      mapEffectEvent(
        { type: 'answer.correct' },
        settings({ reducedMotion: true, effectsIntensity: 'calm' }),
      ).sounds,
    ).toEqual(['correct-soft']);
  });

  it('tiers combo and results visuals consistently with the displayed tiers', () => {
    expect(getComboTier(5)).toBe(10);
    expect(getComboTier(10)).toBe(10);
    expect(getComboTier(19)).toBe(10);
    expect(getComboTier(20)).toBe(20);
    expect(getComboTier(29)).toBe(20);
    expect(getComboTier(30)).toBe(30);
    expect(getComboTier(120)).toBe(30);

    const comboPlan = (combo: number) =>
      mapEffectEvent({ type: 'combo.milestone', combo }, standard);
    expect(comboPlan(10).visual).toMatchObject({ kind: 'combo', tier: '10', particles: 8 });
    expect(comboPlan(20).visual).toMatchObject({ kind: 'combo', tier: '20', particles: 12 });
    expect(comboPlan(30).visual).toMatchObject({ kind: 'combo', tier: '30', particles: 16 });
    expect(comboPlan(10).sounds).toEqual(['combo-arpeggio', 'applause']);
    expect(comboPlan(10).haptic).toBe('milestone');

    expect(getResultsTier(100)).toBe('perfect');
    expect(getResultsTier(99.9)).toBe('great');
    expect(getResultsTier(80)).toBe('great');
    expect(getResultsTier(79.9)).toBe('good');
    expect(getResultsTier(60)).toBe('good');
    expect(getResultsTier(59.9)).toBe('fair');
    expect(getResultsTier(40)).toBe('fair');
    expect(getResultsTier(39.9)).toBe('keep-going');
    expect(getResultsTier(Number.NaN)).toBe('keep-going');
    expect(getResultsTier(Number.POSITIVE_INFINITY)).toBe('keep-going');

    const resultsPlan = (accuracy: number) =>
      mapEffectEvent({ type: 'results.complete', accuracy }, standard);
    expect(resultsPlan(100).visual).toMatchObject({
      kind: 'results',
      tier: 'perfect',
      particles: 14,
    });
    expect(resultsPlan(90).visual).toMatchObject({ tier: 'great', particles: 12 });
    expect(resultsPlan(70).visual).toMatchObject({ tier: 'good', particles: 10 });
    expect(resultsPlan(50).visual).toMatchObject({ tier: 'fair', particles: 7 });
    expect(resultsPlan(10).visual).toMatchObject({ tier: 'keep-going', particles: 4 });
    expect(resultsPlan(90).sounds).toEqual(['results-fanfare']);
    expect(resultsPlan(90).haptic).toBe('results');
  });

  it('keeps the existing Garden bank tones on visuals', () => {
    const plan = mapEffectEvent({ type: 'combo.milestone', combo: 10, tone: 'topics' }, standard);
    expect(plan.visual?.tone).toBe('topics');
    expect(
      mapEffectEvent({ type: 'combo.milestone', combo: 10 }, standard).visual?.tone,
    ).toBe('neutral');
  });
});

/* --------------------------------------------------------------------------
   Shared effect channel: priority + rate limiting
   -------------------------------------------------------------------------- */

describe('R17 effect queue: priority and rate limiting', () => {
  function controllerAt(start = 10_000) {
    let now = start;
    const controller = createEffectController({ now: () => now });
    return {
      controller,
      advance(ms: number) {
        now += ms;
      },
    };
  }

  it('rate-limits a duplicate moment inside its cooldown and hold, then accepts it again', () => {
    const { controller, advance } = controllerAt();
    expect(controller.dispatch({ type: 'answer.correct', key: 'q1' }, standard)).not.toBeNull();

    advance(EFFECT_COOLDOWNS['answer.correct'] - 1);
    expect(controller.dispatch({ type: 'answer.correct', key: 'q1' }, standard)).toBeNull();

    // Same key is still the same logical moment after the cooldown.
    advance(2);
    expect(controller.dispatch({ type: 'answer.correct', key: 'q1' }, standard)).toBeNull();

    // After the hold window a brand-new moment is accepted.
    advance(EFFECT_HOLD_MS['answer.correct']);
    expect(controller.dispatch({ type: 'answer.correct', key: 'q2' }, standard)).not.toBeNull();
  });

  it('treats a new keyed answer as a new moment while the previous one is still hot', () => {
    const { controller, advance } = controllerAt();
    expect(controller.dispatch({ type: 'answer.correct', key: 'q1' }, standard)).not.toBeNull();
    advance(1);
    expect(controller.dispatch({ type: 'answer.correct', key: 'q2' }, standard)).not.toBeNull();
    // Re-dispatching the second key is still caught.
    expect(controller.dispatch({ type: 'answer.correct', key: 'q2' }, standard)).toBeNull();
  });

  it('never lets a lower-priority cue stack on an active moment', () => {
    const { controller, advance } = controllerAt();
    expect(controller.dispatch({ type: 'answer.correct' }, standard)).not.toBeNull();
    advance(20);
    expect(controller.dispatch({ type: 'ui.tick' }, standard)).toBeNull();
    expect(controller.dispatch({ type: 'answer.wrong' }, standard)).toBeNull();
    // Once the 200 ms hold expires the gentle wrong cue may play.
    advance(200);
    expect(controller.dispatch({ type: 'answer.wrong' }, standard)).not.toBeNull();
  });

  it('lets a quiet moment be superseded by an assertive one, but never stacks celebrations', () => {
    const { controller, advance } = controllerAt();
    expect(controller.dispatch({ type: 'answer.correct', key: 'a' }, standard)).not.toBeNull();
    advance(10);
    // Results are allowed to supersede a quiet correct-answer moment...
    expect(
      controller.dispatch({ type: 'results.complete', accuracy: 90, key: 'r' }, standard),
    ).not.toBeNull();
    // ...but a full-bloom bell may not stack on top of results.
    expect(
      controller.dispatch({ type: 'garden.full-bloom', key: 'g' }, standard),
    ).toBeNull();
    advance(EFFECT_HOLD_MS['results.complete']);
    expect(controller.dispatch({ type: 'garden.full-bloom', key: 'g' }, standard)).not.toBeNull();
  });

  it('lets a combo milestone ride on its own correct answer and blocks other celebrations', () => {
    const { controller, advance } = controllerAt();
    expect(controller.dispatch({ type: 'answer.correct', key: 'q10' }, standard)).not.toBeNull();
    expect(
      controller.dispatch({ type: 'combo.milestone', combo: 10, key: 'c10' }, standard),
    ).not.toBeNull();

    // Results, full bloom and another (keyless) combo wait while the
    // celebration hold is active.
    advance(50);
    expect(
      controller.dispatch({ type: 'results.complete', accuracy: 100, key: 'r1' }, standard),
    ).toBeNull();
    expect(
      controller.dispatch({ type: 'garden.full-bloom', key: 'b1' }, standard),
    ).toBeNull();
    expect(
      controller.dispatch({ type: 'combo.milestone', combo: 20 }, standard),
    ).toBeNull();

    advance(EFFECT_HOLD_MS['combo.milestone']);
    expect(
      controller.dispatch({ type: 'results.complete', accuracy: 100, key: 'r1' }, standard),
    ).not.toBeNull();
  });

  it('allows only a brand-new instance of the same celebration to replace its predecessor', () => {
    const { controller, advance } = controllerAt();
    expect(
      controller.dispatch({ type: 'combo.milestone', combo: 10, key: 'c10' }, standard),
    ).not.toBeNull();
    advance(50);
    // A new milestone key replaces the previous celebration of the same kind...
    expect(
      controller.dispatch({ type: 'combo.milestone', combo: 20, key: 'c20' }, standard),
    ).not.toBeNull();
    // ...while re-sending the same milestone is still a duplicate.
    advance(50);
    expect(
      controller.dispatch({ type: 'combo.milestone', combo: 20, key: 'c20' }, standard),
    ).toBeNull();
    // A different kind of celebration may not stack on top.
    expect(
      controller.dispatch({ type: 'garden.full-bloom', key: 'b1' }, standard),
    ).toBeNull();
  });

  it('exposes its active window and clears all state on reset', () => {
    const { controller, advance } = controllerAt();
    expect(controller.isMomentActive()).toBe(false);
    expect(controller.dispatch({ type: 'ui.tick' }, standard)).not.toBeNull();
    expect(controller.isMomentActive()).toBe(true);
    advance(EFFECT_HOLD_MS['ui.tick']);
    expect(controller.isMomentActive()).toBe(false);

    controller.reset();
    expect(controller.isMomentActive()).toBe(false);
    expect(controller.dispatch({ type: 'answer.correct', key: 'again' }, standard)).not.toBeNull();
  });
});

/* --------------------------------------------------------------------------
   Particle layout caps
   -------------------------------------------------------------------------- */

describe('R17 particle layout caps', () => {
  it('clamps effect bursts to the hard cap and keeps layouts deterministic', () => {
    expect(MAX_PARTICLES).toBe(40);
    expect(MAX_ACTIVE_VISUAL_EFFECTS).toBe(3);

    const huge = buildEffectParticles({ kind: 'results', particles: 500, still: false }, 4);
    expect(huge).toHaveLength(MAX_PARTICLES);
    expect(huge).toEqual(buildEffectParticles({ kind: 'results', particles: 500, still: false }, 4));

    expect(buildEffectParticles({ kind: 'press', particles: 30, still: false }, 4)).toEqual([]);
    expect(buildEffectParticles({ kind: 'correct', particles: 0, still: false })).toEqual([]);
    expect(
      buildEffectParticles({ kind: 'combo', particles: -10, still: false }),
    ).toEqual([]);

    for (const kind of ['correct', 'wrong', 'combo', 'full-bloom', 'results'] as const) {
      const particles = buildEffectParticles({ kind, particles: 30, still: false }, 9);
      expect(particles.length, kind).toBe(30);
      for (const particle of particles) {
        expect(Number.isFinite(particle.x)).toBe(true);
        expect(Number.isFinite(particle.y)).toBe(true);
        expect(particle.size).toBeGreaterThan(0);
        expect(particle.delay).toBeGreaterThanOrEqual(0);
        expect(['petal', 'leaf', 'seed', 'sparkle']).toContain(particle.kind);
        expect(particle.tone).toBeGreaterThanOrEqual(0);
        expect(particle.tone).toBeLessThan(3);
      }
    }

    // Wrong answers fall gently downwards rather than bursting in a ring.
    const wrong = buildEffectParticles({ kind: 'wrong', particles: 8, still: false }, 2);
    expect(wrong.filter((particle) => particle.y > 0).length).toBeGreaterThan(wrong.length / 2);

    // Still (Calm/reduced-motion) layouts use no stagger delays and a tighter cluster.
    const still = buildEffectParticles({ kind: 'full-bloom', particles: 12, still: true }, 3);
    expect(still.every((particle) => particle.delay === 0)).toBe(true);
    const moving = buildEffectParticles({ kind: 'full-bloom', particles: 12, still: false }, 3);
    const radius = (list: typeof still) => Math.max(...list.map((p) => Math.hypot(p.x, p.y)));
    expect(radius(still)).toBeLessThan(radius(moving));
  });

  it('scales the ambient layer by intensity and caps it at 24', () => {
    expect(MAX_AMBIENT_PARTICLES).toBe(24);
    expect(getAmbientParticleCount('calm', false)).toBe(6);
    expect(getAmbientParticleCount('standard', false)).toBe(14);
    expect(getAmbientParticleCount('festive', false)).toBe(22);
    expect(getAmbientParticleCount('calm', true)).toBe(4);
    expect(getAmbientParticleCount('standard', true)).toBe(4);
    expect(getAmbientParticleCount('festive', true)).toBe(4);

    const capped = buildAmbientParticles(999, 7);
    expect(capped).toHaveLength(MAX_AMBIENT_PARTICLES);
    expect(capped).toEqual(buildAmbientParticles(999, 7));
    for (const particle of capped) {
      expect(particle.x).toBeGreaterThanOrEqual(0);
      expect(particle.x).toBeLessThanOrEqual(100);
      expect(particle.y).toBeGreaterThanOrEqual(0);
      expect(particle.y).toBeLessThanOrEqual(100);
      expect(particle.duration).toBeGreaterThan(0);
      expect(particle.delay).toBeGreaterThanOrEqual(0);
      expect(['firefly', 'pollen']).toContain(particle.kind);
    }
    expect(buildAmbientParticles(0, 7)).toEqual([]);
  });
});

/* --------------------------------------------------------------------------
   Haptics
   -------------------------------------------------------------------------- */

describe('R17 haptics feature detection and patterns', () => {
  function stubVibrate(implementation: (pattern: number | number[]) => boolean = () => true) {
    const mock = vi.fn(implementation);
    Object.defineProperty(window.navigator, 'vibrate', {
      configurable: true,
      writable: true,
      value: mock,
    });
    return mock;
  }

  it('degrades to false without the Vibration API', () => {
    expect(typeof (window.navigator as Navigator & { vibrate?: unknown }).vibrate).toBe('undefined');
    expect(canVibrate()).toBe(false);
    expect(vibrate('correct')).toBe(false);
    expect(vibrate('full-bloom')).toBe(false);
  });

  it('ships one finite pattern per cue and never exposes a mutable shared array', () => {
    const expected: Record<string, number | number[]> = {
      light: 8,
      correct: 16,
      wrong: [12, 36, 14],
      milestone: [18, 40, 18, 40, 30],
      'full-bloom': [20, 50, 20, 50, 28, 40, 40],
      results: [18, 40, 18, 40, 30],
    };
    for (const [cue, pattern] of Object.entries(expected)) {
      expect(getHapticPattern(cue as Parameters<typeof getHapticPattern>[0])).toEqual(pattern);
    }
    const first = getHapticPattern('wrong') as number[];
    first.push(9999);
    expect(getHapticPattern('wrong')).toEqual([12, 36, 14]);
  });

  it('passes the cue pattern to navigator.vibrate and reports acceptance', () => {
    const mock = stubVibrate();
    expect(canVibrate()).toBe(true);
    expect(vibrate('light')).toBe(true);
    expect(mock).toHaveBeenLastCalledWith(8);
    expect(vibrate('correct')).toBe(true);
    expect(mock).toHaveBeenLastCalledWith(16);
    expect(vibrate('wrong')).toBe(true);
    expect(mock).toHaveBeenLastCalledWith([12, 36, 14]);
    expect(vibrate('milestone')).toBe(true);
    expect(mock).toHaveBeenLastCalledWith([18, 40, 18, 40, 30]);
    expect(vibrate('full-bloom')).toBe(true);
    expect(mock).toHaveBeenLastCalledWith([20, 50, 20, 50, 28, 40, 40]);
    expect(vibrate('results')).toBe(true);
    expect(mock).toHaveBeenLastCalledWith([18, 40, 18, 40, 30]);
    expect(mock).toHaveBeenCalledTimes(6);
  });

  it('never throws when the device rejects vibration or the call throws', () => {
    stubVibrate(() => false);
    expect(vibrate('correct')).toBe(false);

    stubVibrate(() => {
      throw new Error('blocked by browser');
    });
    expect(() => vibrate('milestone')).not.toThrow();
    expect(vibrate('milestone')).toBe(false);

    // A non-function vibrate property must not be treated as support.
    Object.defineProperty(window.navigator, 'vibrate', {
      configurable: true,
      writable: true,
      value: 42,
    });
    expect(canVibrate()).toBe(false);
    expect(vibrate('correct')).toBe(false);
  });
});

/* --------------------------------------------------------------------------
   Synthesized sound engine (real module, fake Web Audio graph)
   -------------------------------------------------------------------------- */

describe('R17 sound engine: shared context and master bus', () => {
  it('creates one shared context, unlocks/resumes it, and routes every cue through one master bus', () => {
    FakeAudioContext.initialState = 'suspended';
    expect(audio.unlockAudio()).toBe(true);
    expect(FakeAudioContext.created).toHaveLength(1);
    const context = lastContext();
    expect(context.state).toBe('running');
    expect(context.resumeCalls).toBe(1);

    // A second unlock is idempotent: no new context and no redundant resume.
    expect(audio.unlockAudio()).toBe(true);
    expect(FakeAudioContext.created).toHaveLength(1);
    expect(context.resumeCalls).toBe(1);

    expect(audio.playUiTick()).toBe('played');
    expect(audio.playSuccessChime()).toBe('played');
    expect(audio.playWrongFeedback()).toBe('played');
    expect(audio.playComboArpeggio(20)).toBe('played');
    expect(audio.playFullBloomBell()).toBe('played');
    expect(audio.playResultsFanfare('great')).toBe('played');
    expect(FakeAudioContext.created).toHaveLength(1);

    // Exactly one node (the master gain) is connected to the destination, and
    // every other gain is connected through it.
    const masters = masterGains(context);
    expect(masters).toHaveLength(1);
    const master = masters[0]!;
    expect(master.gain.calls[0]).toMatchObject({ method: 'set', value: 0.75 });
    const toneAndLayerGains = context.gains.filter((gain) => gain !== master);
    expect(toneAndLayerGains.length).toBeGreaterThan(0);
    for (const gain of toneAndLayerGains) {
      expect(gain.connections).toContain(master);
    }
  });

  it('resumes a suspended context lazily from any cue (the first-gesture path)', () => {
    FakeAudioContext.initialState = 'suspended';
    expect(audio.playUiTick()).toBe('played');
    expect(FakeAudioContext.created).toHaveLength(1);
    const context = lastContext();
    expect(context.resumeCalls).toBe(1);
    expect(context.state).toBe('running');
    // The first tick created the master bus as well.
    expect(masterGains(context)).toHaveLength(1);

    // A later fresh session/unlock does not recreate the running context.
    expect(audio.unlockAudio()).toBe(true);
    expect(FakeAudioContext.created).toHaveLength(1);
    expect(context.resumeCalls).toBe(1);
  });

  it('recreates the context and master bus if the browser closed the previous one', () => {
    expect(audio.unlockAudio()).toBe(true);
    const first = lastContext();
    expect(audio.playUiTick()).toBe('played');
    expect(masterGains(first)).toHaveLength(1);

    first.state = 'closed';
    expect(audio.playUiTick()).toBe('played');
    expect(FakeAudioContext.created).toHaveLength(2);
    const second = lastContext();
    expect(second).not.toBe(first);
    expect(masterGains(second)).toHaveLength(1);
    // No new nodes were wired into the closed context.
    const firstGainCount = first.gains.length;
    expect(audio.playSuccessChime()).toBe('played');
    expect(first.gains.length).toBe(firstGainCount);
  });

  it('releases the shared context and ambient loop on resetAudioSession', () => {
    expect(audio.unlockAudio()).toBe(true);
    const context = lastContext();
    audio.resetAudioSession();
    expect(context.close).toBeTypeOf('function');
    expect(context.closeCalls).toBe(1);
    expect(context.state).toBe('closed');

    expect(audio.playUiTick()).toBe('played');
    expect(FakeAudioContext.created).toHaveLength(2);
  });
});

describe('R17 sound engine: synthesized cue families', () => {
  it('synthesizes a UI tick (single soft oscillator, two optional pitches)', () => {
    expect(audio.playUiTick()).toBe('played');
    const context = lastContext();
    expect(context.oscillators).toHaveLength(1);
    expect(frequencies(context)).toEqual([246.94]);
    expect(context.oscillators[0]!.startedAt).not.toBeNull();
    expect(context.oscillators[0]!.stoppedAt).toBeGreaterThan(
      context.oscillators[0]!.startedAt ?? 0,
    );

    expect(audio.playUiTick('soft')).toBe('played');
    expect(frequencies(context, 1)).toEqual([220]);
    expect(volumeOf(context.oscillators[0]!)).toBeLessThanOrEqual(0.05);
  });

  it('synthesizes the low, soft correct chime and its quieter Calm variant', () => {
    expect(audio.playSuccessChime()).toBe('played');
    const context = lastContext();
    expect(context.oscillators).toHaveLength(3);
    expect(frequencies(context)).toEqual([329.63, 392, 493.88]);
    expect(context.oscillators.every((osc) => osc.type === 'sine')).toBe(true);
    const starts = context.oscillators.map((osc) => osc.startedAt ?? 0);
    expect(starts[0]).toBeLessThan(starts[1]!);
    expect(starts[1]).toBeLessThan(starts[2]!);
    const successVolume = volumeOf(context.oscillators[0]!);

    expect(audio.playSoftCorrect()).toBe('played');
    const soft = context.oscillators.slice(3);
    expect(soft).toHaveLength(2);
    expect(soft.map(frequencyOf)).toEqual([293.66, 369.99]);
    expect(soft.every((osc) => osc.type === 'sine')).toBe(true);
    expect(volumeOf(soft[0]!)).toBeLessThan(successVolume);
  });

  it('synthesizes a gentle descending wrong-answer cue instead of a buzzer', () => {
    expect(audio.playWrongFeedback()).toBe('played');
    const context = lastContext();
    expect(context.oscillators).toHaveLength(2);
    const [first, second] = frequencies(context);
    expect(first).toBe(246.94);
    expect(second).toBe(196);
    expect(second!).toBeLessThan(first!);
    expect(context.oscillators.every((osc) => osc.type === 'sine')).toBe(true);
    expect(volumeOf(context.oscillators[0]!)).toBeLessThanOrEqual(0.06);
  });

  it('tiers the combo arpeggio at 10/20/30+ and scales its volume by intensity', () => {
    expect(audio.playComboArpeggio(10, 'standard')).toBe('played');
    const context = lastContext();
    expect(context.oscillators).toHaveLength(4);
    expect(frequencies(context)).toEqual([261.63, 329.63, 392, 523.25]);
    const standardVolume = volumeOf(context.oscillators[3]!);

    expect(audio.playComboArpeggio(20, 'standard')).toBe('played');
    expect(frequencies(context, 4)).toEqual([261.63, 329.63, 392, 523.25, 659.25, 783.99]);

    expect(audio.playComboArpeggio(40, 'standard')).toBe('played');
    expect(frequencies(context, 10)).toHaveLength(8);
    expect(frequencies(context, 10).at(-1)).toBe(1174.66);

    expect(audio.playComboArpeggio(10, 'calm')).toBe('played');
    const calmVolume = volumeOf(context.oscillators[18]!);
    expect(audio.playComboArpeggio(10, 'festive')).toBe('played');
    const festiveVolume = volumeOf(context.oscillators[22]!);
    expect(calmVolume).toBeLessThan(standardVolume);
    expect(standardVolume).toBeLessThan(festiveVolume);
  });

  it('synthesizes layered applause (shaped noise + sparkle) without a second cue call', () => {
    vi.useFakeTimers();
    expect(audio.playComboApplause()).toBe('played');
    const context = lastContext();
    // Three noise layers, each with its own source/filter/gain...
    expect(context.sources).toHaveLength(3);
    expect(context.filters).toHaveLength(3);
    expect(context.buffers).toHaveLength(1);
    expect(context.buffers[0]!.channels).toBe(1);
    expect(context.buffers[0]!.samples.length).toBe(Math.floor(context.sampleRate * 1.25));
    const master = masterGains(context)[0]!;
    for (const source of context.sources) {
      expect(source.loop).toBe(false);
      expect(source.startedAt).not.toBeNull();
      expect(source.stoppedAt).toBeGreaterThan(source.startedAt ?? 0);
      const filter = source.connections[0] as FakeFilterNode;
      expect(filter.type).toBe('bandpass');
      const layerGain = filter.connections[0] as FakeGainNode;
      expect(layerGain.connections).toContain(master);
    }
    // ...plus exactly one three-note sparkle.
    expect(context.oscillators).toHaveLength(3);
    expect(frequencies(context)).toEqual([523.25, 659.25, 783.99]);
    // The whole applause moment owns no timer/interval of its own.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('falls back to the sparkle when a context cannot synthesize noise', () => {
    const narrowContexts: NarrowContext[] = [];
    class NarrowContext {
      state = 'running';
      currentTime = 5;
      destination = { name: 'destination' };
      oscillators: FakeOscillatorNode[] = [];
      gains: FakeGainNode[] = [];
      constructor() {
        narrowContexts.push(this);
      }
      createOscillator() {
        const node = new FakeOscillatorNode();
        this.oscillators.push(node);
        return node;
      }
      createGain() {
        const node = new FakeGainNode();
        this.gains.push(node);
        return node;
      }
    }
    audio.resetAudioSession();
    vi.stubGlobal('AudioContext', NarrowContext);

    // createBuffer/createBufferSource/createBiquadFilter are absent, so the
    // applause must degrade to its three sparkle notes instead of failing.
    expect(audio.playComboApplause()).toBe('played');
    expect(narrowContexts).toHaveLength(1);
    const narrow = narrowContexts[0]!;
    expect(narrow.oscillators).toHaveLength(3);
    expect(narrow.oscillators.map(frequencyOf)).toEqual([523.25, 659.25, 783.99]);
    expect(narrow.gains.filter((gain) => gain.connections.includes(narrow.destination))).toHaveLength(1);

    // The rest of the palette and the ambient loop (no wind source) still work.
    expect(audio.playSuccessChime()).toBe('played');
    expect(audio.playComboArpeggio(10)).toBe('played');
    expect(audio.startAmbientSound('standard')).toBe('played');
    expect(audio.isAmbientSoundActive()).toBe(true);
    audio.stopAmbientSound(0);
    expect(audio.isAmbientSoundActive()).toBe(false);
  });

  it('tiers the full-bloom bell/pad by intensity and keeps Calm smallest', () => {
    expect(audio.playFullBloomBell('calm')).toBe('played');
    const context = lastContext();
    expect(context.oscillators).toHaveLength(7); // 2 notes x (base + fifth) + 3 pad
    expect(frequencies(context)).toEqual([
      261.63, 392.445, 392, 588, 130.81, 164.81, 196,
    ]);

    expect(audio.playFullBloomBell('standard')).toBe('played');
    expect(context.oscillators).toHaveLength(7 + 11); // 4 notes x 2 + 3 pad
    expect(frequencies(context, 7)).toHaveLength(11);
    expect(frequencies(context, 7)).toContain(261.63);
    expect(frequencies(context, 7)).toContain(392.445);

    expect(audio.playFullBloomBell('festive')).toBe('played');
    expect(context.oscillators).toHaveLength(18 + 15); // 6 notes x 2 + 3 pad
    expect(volumeOf(context.oscillators[7]!)).toBeLessThan(
      volumeOf(context.oscillators[18]!),
    );
  });

  it('tiers the results fanfare and adds a closing chord only for perfect/great', () => {
    expect(audio.playResultsFanfare('keep-going')).toBe('played');
    const context = lastContext();
    expect(context.oscillators).toHaveLength(2);
    expect(frequencies(context)).toEqual([196, 220]);

    expect(audio.playResultsFanfare('perfect')).toBe('played');
    expect(context.oscillators).toHaveLength(2 + 9); // 6-note run + 3-note chord
    expect(frequencies(context, 2).slice(0, 6)).toEqual([
      261.63, 329.63, 392, 523.25, 659.25, 783.99,
    ]);
    expect(frequencies(context, 2).slice(6)).toEqual([261.63, 329.63, 392]);

    expect(audio.playResultsFanfare('great')).toBe('played');
    expect(context.oscillators).toHaveLength(11 + 7); // 4-note run + chord

    expect(audio.playResultsFanfare('fair')).toBe('played');
    expect(context.oscillators).toHaveLength(18 + 2); // 2-note run, no chord

    // Calm is quieter than Festive at the same tier.
    expect(audio.playResultsFanfare('great', 'calm')).toBe('played');
    const calmVolume = volumeOf(context.oscillators[20]!);
    expect(audio.playResultsFanfare('great', 'festive')).toBe('played');
    const festiveVolume = volumeOf(context.oscillators[27]!);
    expect(calmVolume).toBeLessThan(festiveVolume);
  });

  it('schedules every oscillator with a start and a later stop (no runaway tones)', () => {
    audio.playSuccessChime();
    audio.playWrongFeedback();
    audio.playComboArpeggio(10);
    audio.playComboApplause();
    audio.playFullBloomBell();
    audio.playResultsFanfare('good');
    const context = lastContext();
    expect(context.oscillators.length).toBeGreaterThan(20);
    for (const oscillator of context.oscillators) {
      expect(oscillator.startedAt).not.toBeNull();
      expect(oscillator.stoppedAt).not.toBeNull();
      expect(oscillator.stoppedAt!).toBeGreaterThan(oscillator.startedAt!);
      expect(Number.isFinite(oscillator.stoppedAt!)).toBe(true);
    }
  });
});

describe('R17 sound engine: graceful fallbacks', () => {
  it('reports unsupported without throwing when Web Audio is unavailable', () => {
    audio.resetAudioSession();
    vi.stubGlobal('AudioContext', undefined);
    expect(audio.unlockAudio()).toBe(false);
    expect(audio.playUiTick()).toBe('unsupported');
    expect(audio.playSuccessChime()).toBe('unsupported');
    expect(audio.playSoftCorrect()).toBe('unsupported');
    expect(audio.playWrongFeedback()).toBe('unsupported');
    expect(audio.playComboArpeggio(10)).toBe('unsupported');
    expect(audio.playComboApplause()).toBe('unsupported');
    expect(audio.playFullBloomBell()).toBe('unsupported');
    expect(audio.playResultsFanfare('perfect')).toBe('unsupported');
    expect(audio.startAmbientSound()).toBe('unsupported');
    expect(audio.isAmbientSoundActive()).toBe(false);
    expect(() => audio.pauseAmbientSound()).not.toThrow();
    expect(() => audio.stopAmbientSound()).not.toThrow();
    expect(FakeAudioContext.created).toHaveLength(0);
  });

  it('reports failed without throwing when audio node construction breaks', () => {
    class BrokenContext {
      state = 'running';
      currentTime = 1;
      destination = {};
      createOscillator() {
        throw new Error('audio blocked');
      }
      createGain() {
        throw new Error('audio blocked');
      }
    }
    audio.resetAudioSession();
    vi.stubGlobal('AudioContext', BrokenContext);
    expect(audio.playUiTick()).toBe('failed');
    expect(audio.playSuccessChime()).toBe('failed');
    expect(audio.playWrongFeedback()).toBe('failed');
    expect(audio.playComboArpeggio(10)).toBe('failed');
    expect(audio.playFullBloomBell()).toBe('failed');
    expect(audio.playResultsFanfare('great')).toBe('failed');
    // unlockAudio succeeds at creating the context even though nodes are broken.
    expect(audio.unlockAudio()).toBe(true);
    expect(() => audio.startAmbientSound('standard')).not.toThrow();
    expect(() => audio.pauseAmbientSound()).not.toThrow();
    expect(() => audio.stopAmbientSound()).not.toThrow();
  });

  it('reports failed when the AudioContext constructor throws', () => {
    class ThrowingContext {
      constructor() {
        throw new Error('context denied');
      }
    }
    audio.resetAudioSession();
    vi.stubGlobal('AudioContext', ThrowingContext);
    expect(audio.unlockAudio()).toBe(false);
    expect(audio.playSuccessChime()).toBe('failed');
    expect(audio.startAmbientSound()).toBe('failed');
    expect(audio.isAmbientSoundActive()).toBe(false);
  });
});

/* --------------------------------------------------------------------------
   Ambient loop
   -------------------------------------------------------------------------- */

describe('R17 ambient sound loop', () => {
  it('exposes a level per intensity and starts a looping wind bed through the master bus', () => {
    expect(audio.ambientSoundLevel('calm')).toBe(0.018);
    expect(audio.ambientSoundLevel('standard')).toBe(0.03);
    expect(audio.ambientSoundLevel('festive')).toBe(0.042);

    vi.useFakeTimers();
    expect(audio.startAmbientSound('standard')).toBe('played');
    expect(audio.isAmbientSoundActive()).toBe(true);
    const context = lastContext();

    expect(context.sources).toHaveLength(1);
    const source = context.sources[0]!;
    expect(source.loop).toBe(true);
    expect(source.startedAt).not.toBeNull();
    expect(source.buffer).not.toBeNull();
    expect(source.buffer!.sampleRate).toBe(context.sampleRate);
    expect(source.buffer!.samples.length).toBe(context.sampleRate * 2);

    // Source -> low-pass filter -> ambient gain -> single master -> destination.
    const filter = source.connections[0] as FakeFilterNode;
    expect(filter.type).toBe('lowpass');
    const ambientGain = filter.connections[0] as FakeGainNode;
    const master = masterGains(context)[0]!;
    expect(masterGains(context)).toHaveLength(1);
    expect(ambientGain.connections).toContain(master);
    const fadeIn = ambientGain.gain.firstRamp();
    expect(fadeIn?.method).toBe('exp');
    expect(fadeIn?.value).toBe(0.03);
    // The wind loop does not put any oscillator on the graph until a chirp.
    expect(context.oscillators).toHaveLength(0);

    // Retuning reuses the same wind bed and gain, with a fade.
    expect(audio.startAmbientSound('festive')).toBe('played');
    expect(context.sources).toHaveLength(1);
    expect(audio.isAmbientSoundActive()).toBe(true);
    expect(ambientGain.gain.calls.at(-1)).toMatchObject({ method: 'exp', value: 0.042 });

    audio.stopAmbientSound(0);
    expect(audio.isAmbientSoundActive()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('chirps sparsely only while the tab is audible and the context is running', () => {
    vi.useFakeTimers();
    expect(audio.startAmbientSound('standard')).toBe('played');
    const context = lastContext();

    vi.advanceTimersByTime(5199);
    expect(context.oscillators).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(context.oscillators).toHaveLength(2); // one low->high pair
    vi.advanceTimersByTime(5200);
    expect(context.oscillators).toHaveLength(4);

    // A suspended/interrupted context queues no chirps.
    context.state = 'suspended';
    vi.advanceTimersByTime(5200 * 3);
    expect(context.oscillators).toHaveLength(4);
    context.state = 'running';
    vi.advanceTimersByTime(5200);
    expect(context.oscillators).toHaveLength(6);

    audio.stopAmbientSound(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('pauses the ambient loop (fade + no timer) and resumes it on demand', () => {
    vi.useFakeTimers();
    expect(audio.startAmbientSound('calm')).toBe('played');
    const context = lastContext();
    const ambientGain = context.gains.find((gain) => gain !== masterGains(context)[0])!;

    audio.pauseAmbientSound();
    expect(audio.isAmbientSoundActive()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(ambientGain.gain.calls.at(-1)).toMatchObject({ method: 'exp', value: 0.0001 });

    vi.advanceTimersByTime(5200 * 4);
    expect(context.oscillators).toHaveLength(0);

    // Pausing twice is a no-op; resuming fades back to the requested intensity
    // and restarts the sparse chirp timer.
    audio.pauseAmbientSound();
    expect(audio.startAmbientSound('festive')).toBe('played');
    expect(vi.getTimerCount()).toBe(1);
    expect(ambientGain.gain.calls.at(-1)).toMatchObject({ method: 'exp', value: 0.042 });
    vi.advanceTimersByTime(5200);
    expect(context.oscillators).toHaveLength(2);
    expect(context.sources).toHaveLength(1);

    audio.stopAmbientSound(0);
    expect(audio.isAmbientSoundActive()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fades the wind out, stops the source and frees the loop on stop/reset', () => {
    vi.useFakeTimers();
    expect(audio.startAmbientSound('standard')).toBe('played');
    const context = lastContext();
    const source = context.sources[0]!;
    expect(source.stoppedAt).toBeNull();

    audio.stopAmbientSound(250);
    expect(audio.isAmbientSoundActive()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(source.stoppedAt).not.toBeNull();
    expect(source.stoppedAt!).toBeGreaterThan(source.startedAt!);
    // Stopping twice is harmless.
    expect(() => audio.stopAmbientSound(0)).not.toThrow();

    // A fresh start creates a new wind bed; resetAudioSession clears both the
    // loop timer and the shared context.
    expect(audio.startAmbientSound('standard')).toBe('played');
    expect(context.sources).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(1);
    audio.resetAudioSession();
    expect(audio.isAmbientSoundActive()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(context.closeCalls).toBe(1);
  });
});
