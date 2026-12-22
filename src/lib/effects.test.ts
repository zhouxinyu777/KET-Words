import { describe, expect, it } from 'vitest';
import {
  buildAmbientParticles,
  buildEffectParticles,
  createEffectController,
  createRandom,
  EFFECT_PRIORITIES,
  getAmbientParticleCount,
  getComboTier,
  getResultsTier,
  MAX_AMBIENT_PARTICLES,
  MAX_PARTICLES,
  mapEffectEvent,
  type EffectSettings,
} from './effects';

const baseSettings: EffectSettings = {
  soundEffects: true,
  haptics: true,
  reducedMotion: false,
};

function settings(overrides: Partial<EffectSettings> = {}): EffectSettings {
  return { ...baseSettings, ...overrides };
}

describe('event → effect mapping', () => {
  it('gives a correct answer a quiet chime and haptic with no particle burst', () => {
    const plan = mapEffectEvent({ type: 'answer.correct', tone: 'topics' }, settings());
    expect(plan.event).toBe('answer.correct');
    expect(plan.priority).toBe(EFFECT_PRIORITIES['answer.correct']);
    expect(plan.sounds).toEqual(['correct']);
    expect(plan.haptic).toBe('correct');
    expect(plan.visual).toBeNull();
  });

  it('gives a wrong answer a gentle cue and haptic with no falling-particle overlay', () => {
    const plan = mapEffectEvent({ type: 'answer.wrong' }, settings());
    expect(plan.sounds).toEqual(['wrong']);
    expect(plan.haptic).toBe('wrong');
    expect(plan.visual).toBeNull();
  });

  it('tiers the combo moment at 10/20/30+ with richer visuals', () => {
    expect(getComboTier(10)).toBe(10);
    expect(getComboTier(19)).toBe(10);
    expect(getComboTier(20)).toBe(20);
    expect(getComboTier(30)).toBe(30);
    expect(getComboTier(99)).toBe(30);

    const ten = mapEffectEvent({ type: 'combo.milestone', combo: 10 }, settings());
    const twenty = mapEffectEvent({ type: 'combo.milestone', combo: 20 }, settings());
    const thirty = mapEffectEvent({ type: 'combo.milestone', combo: 40 }, settings());
    expect(ten.sounds).toEqual(['combo-arpeggio', 'applause']);
    expect(ten.haptic).toBe('milestone');
    expect(ten.visual?.tier).toBe('10');
    expect(twenty.visual?.tier).toBe('20');
    expect(thirty.visual?.tier).toBe('30');
    expect(ten.visual!.particles).toBe(18);
    expect(twenty.visual!.particles).toBe(26);
    expect(thirty.visual!.particles).toBe(34);
    expect(ten.visual!.particles).toBeLessThan(twenty.visual!.particles);
    expect(twenty.visual!.particles).toBeLessThan(thirty.visual!.particles);
  });

  it('scales the results fanfare/celebration by performance tier', () => {
    expect(getResultsTier(100)).toBe('perfect');
    expect(getResultsTier(80)).toBe('great');
    expect(getResultsTier(60)).toBe('good');
    expect(getResultsTier(40)).toBe('fair');
    expect(getResultsTier(0)).toBe('keep-going');

    const particles = [100, 90, 70, 50, 20].map(
      (accuracy) => mapEffectEvent({ type: 'results.complete', accuracy }, settings()).visual!.particles,
    );
    expect(particles).toEqual([34, 28, 22, 16, 10]);
    expect(
      mapEffectEvent({ type: 'results.complete', accuracy: 100 }, settings()).sounds,
    ).toEqual(['results-fanfare']);
  });

  it('maps a full-bloom reveal to the bell, long haptic and the largest petal moment', () => {
    const plan = mapEffectEvent({ type: 'garden.full-bloom', tone: 'units' }, settings());
    expect(plan.sounds).toEqual(['full-bloom']);
    expect(plan.haptic).toBe('full-bloom');
    expect(plan.visual).toMatchObject({ kind: 'full-bloom', tone: 'units', particles: 36 });
    expect(plan.priority).toBe(EFFECT_PRIORITIES['garden.full-bloom']);
  });

  it('mutes only sound when Sound effects is off and only haptics when haptics is off', () => {
    const noSound = mapEffectEvent({ type: 'answer.correct' }, settings({ soundEffects: false }));
    expect(noSound.sounds).toEqual([]);
    expect(noSound.haptic).toBe('correct');
    expect(noSound.visual).toBeNull();

    const noHaptics = mapEffectEvent({ type: 'answer.correct' }, settings({ haptics: false }));
    expect(noHaptics.sounds).toEqual(['correct']);
    expect(noHaptics.haptic).toBeNull();
    expect(noHaptics.visual).toBeNull();

    const milestone = mapEffectEvent(
      { type: 'combo.milestone', combo: 10 },
      settings({ haptics: false }),
    );
    expect(milestone.visual).not.toBeNull();
  });

  it('always uses one rich profile: main correct cue, applause and full milestone counts', () => {
    // There is no intensity branch. Routine answers use the main chime only;
    // the retained soft cue is never selected by the mapper.
    const correct = mapEffectEvent({ type: 'answer.correct' }, settings());
    expect(correct.sounds).toEqual(['correct']);
    expect(correct.visual).toBeNull();

    const combo = mapEffectEvent({ type: 'combo.milestone', combo: 30 }, settings());
    expect(combo.sounds).toEqual(['combo-arpeggio', 'applause']);
    expect(combo.visual).toMatchObject({ still: false, particles: 34 });

    const fullBloom = mapEffectEvent({ type: 'garden.full-bloom' }, settings());
    expect(fullBloom.visual!.particles).toBe(36);
    expect(fullBloom.visual!.particles).toBeLessThanOrEqual(MAX_PARTICLES);

    const results = mapEffectEvent({ type: 'results.complete', accuracy: 100 }, settings());
    expect(results.visual!.particles).toBe(34);
    expect(results.visual!.particles).toBeLessThanOrEqual(MAX_PARTICLES);
  });

  it('turns motion cues into static/reduced ones under prefers-reduced-motion', () => {
    const reduced = settings({ reducedMotion: true });
    const correct = mapEffectEvent({ type: 'answer.correct' }, reduced);
    expect(correct.visual).toBeNull();
    const combo = mapEffectEvent({ type: 'combo.milestone', combo: 20 }, reduced);
    expect(combo.visual).toMatchObject({ still: true, particles: 8 });
    // The press ripple is motion-only, so it is dropped entirely.
    expect(mapEffectEvent({ type: 'ui.tick' }, reduced).visual).toBeNull();
    // Motion cues stay animated when reduced motion is not requested.
    expect(mapEffectEvent({ type: 'ui.tick' }, settings()).visual).toMatchObject({
      kind: 'press',
      still: false,
    });
  });

  it('keeps a UI tick light and sound-only when haptics are unavailable', () => {
    const tick = mapEffectEvent({ type: 'ui.tick' }, settings({ haptics: false }));
    expect(tick.sounds).toEqual(['ui-tick']);
    expect(tick.haptic).toBeNull();
    expect(tick.visual).toMatchObject({ kind: 'press', particles: 0 });
  });
});

describe('effect controller queue (priority + rate limiting)', () => {
  function controllerAt(start = 1_000) {
    let now = start;
    const controller = createEffectController({ now: () => now });
    return {
      controller,
      advance(ms: number) {
        now += ms;
      },
    };
  }

  it('rate-limits repeated UI ticks and never double-fires one event', () => {
    const { controller, advance } = controllerAt();
    expect(controller.dispatch({ type: 'ui.tick' }, settings())).not.toBeNull();
    expect(controller.dispatch({ type: 'ui.tick' }, settings())).toBeNull();
    advance(50);
    expect(controller.dispatch({ type: 'ui.tick' }, settings())).toBeNull();
    advance(25);
    expect(controller.dispatch({ type: 'ui.tick' }, settings())).not.toBeNull();
  });

  it('drops lower-priority cues while a correct answer moment is active', () => {
    const { controller, advance } = controllerAt();
    expect(controller.dispatch({ type: 'answer.correct' }, settings())).not.toBeNull();
    // A tick (priority 10) cannot stack on the correct moment (priority 22).
    advance(10);
    expect(controller.dispatch({ type: 'ui.tick' }, settings())).toBeNull();
    advance(250);
    expect(controller.dispatch({ type: 'ui.tick' }, settings())).not.toBeNull();
  });

  it('lets the combo milestone ride on its correct answer but never stacks celebrations', () => {
    const { controller, advance } = controllerAt();
    const correct = controller.dispatch({ type: 'answer.correct' }, settings());
    expect(correct).not.toBeNull();
    const combo = controller.dispatch(
      { type: 'combo.milestone', combo: 10 },
      settings(),
    );
    expect(combo).not.toBeNull();

    // Results fanfare (higher priority) must wait: two celebrations never stack.
    advance(50);
    expect(controller.dispatch({ type: 'results.complete', accuracy: 100 }, settings())).toBeNull();

    // A second combo in the same window is suppressed too.
    expect(controller.dispatch({ type: 'combo.milestone', combo: 20 }, settings())).toBeNull();

    // After the combo hold, a new moment is accepted.
    advance(1_100);
    expect(controller.dispatch({ type: 'results.complete', accuracy: 100 }, settings())).not.toBeNull();
  });

  it('accepts rapid keyed answers and new keyed milestones but blocks other celebrations', () => {
    const { controller, advance } = controllerAt();
    expect(controller.dispatch({ type: 'answer.correct', key: 'a1' }, settings())).not.toBeNull();
    advance(30);
    // A new answer key is not mistaken for a duplicate of the previous answer.
    expect(controller.dispatch({ type: 'answer.correct', key: 'a2' }, settings())).not.toBeNull();
    // Dispatching the same logical moment again is still rate-limited.
    expect(controller.dispatch({ type: 'answer.correct', key: 'a2' }, settings())).toBeNull();

    advance(150);
    expect(
      controller.dispatch({ type: 'combo.milestone', combo: 10, key: 'c10' }, settings()),
    ).not.toBeNull();
    advance(50);
    // A new milestone can replace the previous celebration of the same kind...
    expect(
      controller.dispatch({ type: 'combo.milestone', combo: 20, key: 'c20' }, settings()),
    ).not.toBeNull();
    // ...but a different celebration (results) does not stack on top of it.
    expect(
      controller.dispatch({ type: 'results.complete', accuracy: 100, key: 'r1' }, settings()),
    ).toBeNull();

    advance(1_100);
    expect(
      controller.dispatch({ type: 'results.complete', accuracy: 100, key: 'r1' }, settings()),
    ).not.toBeNull();
  });

  it('deduplicates identical answers within their cooldown', () => {
    const { controller, advance } = controllerAt();
    expect(controller.dispatch({ type: 'answer.wrong' }, settings())).not.toBeNull();
    advance(60);
    expect(controller.dispatch({ type: 'answer.wrong' }, settings())).toBeNull();
    advance(200);
    expect(controller.dispatch({ type: 'answer.wrong' }, settings())).not.toBeNull();
  });

  it('resets its active window and cooldowns', () => {
    const { controller } = controllerAt();
    expect(controller.dispatch({ type: 'garden.full-bloom' }, settings())).not.toBeNull();
    expect(controller.isMomentActive()).toBe(true);
    controller.reset();
    expect(controller.isMomentActive()).toBe(false);
    expect(controller.dispatch({ type: 'garden.full-bloom' }, settings())).not.toBeNull();
  });
});

describe('particle layout helpers', () => {
  it('creates deterministic, capped particle bursts', () => {
    const cue = { kind: 'combo' as const, particles: 999, still: false };
    const first = buildEffectParticles(cue, 7);
    const second = buildEffectParticles(cue, 7);
    expect(first).toEqual(second);
    expect(first).toHaveLength(MAX_PARTICLES);
    expect(first.every((particle) => Number.isFinite(particle.x) && Number.isFinite(particle.y))).toBe(true);

    // Press cues carry no particles; still layouts are smaller clusters.
    expect(buildEffectParticles({ kind: 'press', particles: 4, still: false })).toEqual([]);
    const moving = buildEffectParticles({ kind: 'full-bloom', particles: 12, still: false }, 3);
    const still = buildEffectParticles({ kind: 'full-bloom', particles: 12, still: true }, 3);
    const movingRadius = Math.max(...moving.map((particle) => Math.hypot(particle.x, particle.y)));
    const stillRadius = Math.max(...still.map((particle) => Math.hypot(particle.x, particle.y)));
    expect(stillRadius).toBeLessThan(movingRadius);
    expect(still.every((particle) => particle.delay === 0)).toBe(true);
  });

  it('restores petal/leaf/seed/sparkle shapes, sizes and travel for milestones', () => {
    const combo = buildEffectParticles({ kind: 'combo', particles: 18, still: false }, 7);
    expect(combo).toHaveLength(18);
    expect(combo.every((particle) => particle.kind === 'petal' || particle.kind === 'sparkle')).toBe(
      true,
    );
    expect(combo.some((particle) => particle.kind === 'petal')).toBe(true);
    expect(combo.some((particle) => particle.kind === 'sparkle')).toBe(true);
    const comboSizes = combo.map((particle) => particle.size);
    expect(Math.min(...comboSizes)).toBeGreaterThanOrEqual(8);
    expect(Math.max(...comboSizes)).toBeLessThanOrEqual(14);
    const comboRadii = combo.map((particle) => Math.hypot(particle.x, particle.y));
    expect(Math.max(...comboRadii)).toBeGreaterThan(100);

    const bloom = buildEffectParticles({ kind: 'full-bloom', particles: 36, still: false }, 7);
    expect(bloom).toHaveLength(36);
    expect(bloom.every((particle) => particle.kind === 'petal' || particle.kind === 'leaf')).toBe(
      true,
    );
    expect(bloom.some((particle) => particle.kind === 'petal')).toBe(true);
    expect(bloom.some((particle) => particle.kind === 'leaf')).toBe(true);
    const bloomSizes = bloom.map((particle) => particle.size);
    expect(Math.min(...bloomSizes)).toBeGreaterThanOrEqual(9);
    expect(Math.max(...bloomSizes)).toBeLessThanOrEqual(16);

    const results = buildEffectParticles({ kind: 'results', particles: 34, still: false }, 7);
    expect(results).toHaveLength(34);
    expect(results.some((particle) => particle.kind === 'petal')).toBe(true);
    expect(results.some((particle) => particle.kind === 'sparkle')).toBe(true);
    const resultSizes = results.map((particle) => particle.size);
    expect(Math.min(...resultSizes)).toBeGreaterThanOrEqual(6);
    expect(Math.max(...resultSizes)).toBeLessThanOrEqual(12);

    // The seed/leaf shapes are retained for the wrong-answer layout helper.
    const wrong = buildEffectParticles({ kind: 'wrong', particles: 6, still: false }, 7);
    expect(wrong.some((particle) => particle.kind === 'leaf' || particle.kind === 'seed')).toBe(true);
  });

  it('chooses the ambient particle count by motion preference', () => {
    expect(getAmbientParticleCount(false)).toBe(14);
    expect(getAmbientParticleCount(true)).toBe(4);
    expect(getAmbientParticleCount(true)).toBeLessThanOrEqual(MAX_AMBIENT_PARTICLES);
  });

  it('keeps ambient layouts within the hard cap and deterministic', () => {
    const layout = buildAmbientParticles(500, 5);
    expect(layout).toHaveLength(MAX_AMBIENT_PARTICLES);
    expect(layout).toEqual(buildAmbientParticles(500, 5));
    expect(
      layout.every(
        (particle) =>
          particle.x >= 0 &&
          particle.x <= 100 &&
          particle.y >= 0 &&
          particle.y <= 100 &&
          particle.duration > 0,
      ),
    ).toBe(true);
  });

  it('creates a deterministic random stream', () => {
    const a = createRandom(42);
    const b = createRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});