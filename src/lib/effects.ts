import type { BankId } from '../types';

/**
 * Pure v8 "Sensory Garden" effect rules.
 *
 * One user action (a correct answer, a combo milestone, a full-bloom reveal,
 * a completed round) maps to one coherent effect moment: at most one sound
 * palette cue set, one haptic pattern and one visual particle cue. A small
 * controller adds priority and rate limiting so overlapping events never
 * stack their sounds or particles, while assertive moments (a combo milestone
 * or results fanfare) can supersede a quiet one.
 *
 * Everything here is deterministic and browser-free so it can be unit-tested
 * without audio, timers or a DOM. The runtime adapter in `effectsRuntime.ts`
 * and the visual layer in `components/SensoryLayer.tsx` execute these plans.
 */

export type EffectsIntensity = 'calm' | 'standard' | 'festive';

export const EFFECTS_INTENSITIES: readonly EffectsIntensity[] = ['calm', 'standard', 'festive'];
export const DEFAULT_EFFECTS_INTENSITY: EffectsIntensity = 'standard';

export function isEffectsIntensity(value: unknown): value is EffectsIntensity {
  return value === 'calm' || value === 'standard' || value === 'festive';
}

/** A bank tone gives petals and blossoms the matching garden palette. */
export type EffectsTone = BankId | 'neutral';

export type EffectEventType =
  | 'ui.tick'
  | 'answer.correct'
  | 'answer.wrong'
  | 'combo.milestone'
  | 'garden.full-bloom'
  | 'results.complete';

export interface EffectEvent {
  type: EffectEventType;
  /** Current consecutive-correct run for `combo.milestone`. */
  combo?: number;
  /** Round accuracy (0-100) for `results.complete`. */
  accuracy?: number;
  /** Visual tone; defaults to the neutral indigo palette. */
  tone?: EffectsTone;
  /**
   * Identity of the logical moment (for example `sessionId:questionIndex`).
   * Duplicate dispatches with the same key are rate-limited, while a rapid
   * next answer/milestone with a new key can still play its own cue.
   */
  key?: string | number;
}

export type SoundCue =
  | 'ui-tick'
  | 'correct'
  | 'correct-soft'
  | 'wrong'
  | 'combo-arpeggio'
  | 'applause'
  | 'full-bloom'
  | 'results-fanfare';

export type HapticCue = 'light' | 'correct' | 'wrong' | 'milestone' | 'full-bloom' | 'results';

export type VisualCueKind = 'press' | 'correct' | 'wrong' | 'combo' | 'full-bloom' | 'results';

export type ResultsTier = 'perfect' | 'great' | 'good' | 'fair' | 'keep-going';

export interface VisualCue {
  kind: VisualCueKind;
  tone: EffectsTone;
  /** Number of decorative elements to render, already capped for the device. */
  particles: number;
  /** Reduced/static variant: rendered without motion. */
  still: boolean;
  /** Combo tier (10/20/30) or results tier label for extra styling. */
  tier?: string;
}

export interface EffectSettings {
  /** The existing backgroundSound preference: feedback/game sounds only. */
  soundEffects: boolean;
  effectsIntensity: EffectsIntensity;
  haptics: boolean;
  /** prefers-reduced-motion at dispatch time. */
  reducedMotion?: boolean;
}

export interface EffectPlan {
  event: EffectEventType;
  priority: number;
  sounds: SoundCue[];
  haptic: HapticCue | null;
  visual: VisualCue | null;
  /** Milliseconds this moment owns the shared cue channel. */
  holdMs: number;
}

export const MAX_PARTICLES = 40;
export const MAX_AMBIENT_PARTICLES = 24;
export const MAX_ACTIVE_VISUAL_EFFECTS = 3;

/** Priorities: higher wins, and lower-priority cues never stack on top. */
export const EFFECT_PRIORITIES = {
  'ui.tick': 10,
  'answer.wrong': 20,
  'answer.correct': 22,
  'combo.milestone': 30,
  'results.complete': 35,
  'garden.full-bloom': 40,
} as const satisfies Record<EffectEventType, number>;

/** Minimum gap between two accepted events of the same type. */
export const EFFECT_COOLDOWNS = {
  'ui.tick': 55,
  'answer.wrong': 120,
  'answer.correct': 120,
  'combo.milestone': 400,
  'results.complete': 800,
  'garden.full-bloom': 1500,
} as const satisfies Record<EffectEventType, number>;

/** How long a moment blocks lower-priority cues. */
export const EFFECT_HOLD_MS = {
  'ui.tick': 70,
  'answer.wrong': 200,
  'answer.correct': 200,
  'combo.milestone': 1000,
  'results.complete': 1000,
  'garden.full-bloom': 1300,
} as const satisfies Record<EffectEventType, number>;

/** Matches the score tiers used by the results heading. */
export function getResultsTier(accuracy: number): ResultsTier {
  if (!Number.isFinite(accuracy)) return 'keep-going';
  if (accuracy >= 100) return 'perfect';
  if (accuracy >= 80) return 'great';
  if (accuracy >= 60) return 'good';
  if (accuracy >= 40) return 'fair';
  return 'keep-going';
}

/** Combo tiers: 10, 20 and 30+ (richer arpeggio / more petals). */
export function getComboTier(combo: number): 10 | 20 | 30 {
  if (!Number.isFinite(combo) || combo < 20) return 10;
  if (combo < 30) return 20;
  return 30;
}

interface BasePlan {
  priority: number;
  sounds: SoundCue[];
  haptic: HapticCue | null;
  visual:
    | (Omit<VisualCue, 'tone' | 'particles' | 'still'> & { baseParticles: number })
    | null;
  holdMs: number;
}

/*
 * Restrained counts: transient dust is reserved for milestones and results.
 * Routine answer feedback relies on the existing feedback card, answer state,
 * sound and haptics rather than a particle burst.
 */
const RESULTS_PARTICLES: Record<ResultsTier, number> = {
  perfect: 14,
  great: 12,
  good: 10,
  fair: 7,
  'keep-going': 4,
};

const COMBO_PARTICLES: Record<10 | 20 | 30, number> = {
  10: 8,
  20: 12,
  30: 16,
};

function basePlanFor(event: EffectEvent): BasePlan {
  switch (event.type) {
    case 'ui.tick':
      return {
        priority: EFFECT_PRIORITIES['ui.tick'],
        sounds: ['ui-tick'],
        haptic: 'light',
        visual: { kind: 'press', baseParticles: 0 },
        holdMs: EFFECT_HOLD_MS['ui.tick'],
      };
    case 'answer.correct':
      return {
        priority: EFFECT_PRIORITIES['answer.correct'],
        sounds: ['correct'],
        haptic: 'correct',
        // Routine answers stay quiet visually; the feedback card and selected
        // option already communicate the result without a confetti burst.
        visual: null,
        holdMs: EFFECT_HOLD_MS['answer.correct'],
      };
    case 'answer.wrong':
      return {
        priority: EFFECT_PRIORITIES['answer.wrong'],
        sounds: ['wrong'],
        haptic: 'wrong',
        visual: null,
        holdMs: EFFECT_HOLD_MS['answer.wrong'],
      };
    case 'combo.milestone': {
      const tier = getComboTier(event.combo ?? 10);
      return {
        priority: EFFECT_PRIORITIES['combo.milestone'],
        sounds: ['combo-arpeggio', 'applause'],
        haptic: 'milestone',
        visual: { kind: 'combo', baseParticles: COMBO_PARTICLES[tier], tier: String(tier) },
        holdMs: EFFECT_HOLD_MS['combo.milestone'],
      };
    }
    case 'garden.full-bloom':
      return {
        priority: EFFECT_PRIORITIES['garden.full-bloom'],
        sounds: ['full-bloom'],
        haptic: 'full-bloom',
        visual: { kind: 'full-bloom', baseParticles: 18 },
        holdMs: EFFECT_HOLD_MS['garden.full-bloom'],
      };
    case 'results.complete': {
      const tier = getResultsTier(event.accuracy ?? 0);
      return {
        priority: EFFECT_PRIORITIES['results.complete'],
        sounds: ['results-fanfare'],
        haptic: 'results',
        visual: { kind: 'results', baseParticles: RESULTS_PARTICLES[tier], tier },
        holdMs: EFFECT_HOLD_MS['results.complete'],
      };
    }
    default: {
      // Exhaustiveness guard for corrupted or future event objects.
      const never: never = event.type;
      throw new Error(`Unknown effect event: ${String(never)}`);
    }
  }
}

function adjustSounds(sounds: SoundCue[], intensity: EffectsIntensity): SoundCue[] {
  if (intensity === 'calm') {
    // A calmer palette: the soft success confirmation and no applause layer.
    return sounds
      .map((cue): SoundCue => (cue === 'correct' ? 'correct-soft' : cue))
      .filter((cue) => cue !== 'applause');
  }
  return [...sounds];
}

function adjustVisual(
  base: BasePlan['visual'],
  intensity: EffectsIntensity,
  reducedMotion: boolean,
): Omit<VisualCue, 'tone'> | null {
  if (!base) return null;
  const { baseParticles, ...rest } = base;
  // Press feedback is a motion cue: Calm and reduced-motion drop it entirely.
  if (rest.kind === 'press' && (reducedMotion || intensity === 'calm')) return null;

  let particles = baseParticles;
  let still = reducedMotion;

  if (intensity === 'calm') {
    still = true;
    particles = Math.min(baseParticles, 8);
  } else if (intensity === 'festive') {
    particles = Math.min(baseParticles + 4, MAX_PARTICLES);
  }

  if (reducedMotion) {
    still = true;
    particles = Math.min(particles, 8);
  }

  return {
    ...rest,
    particles: Math.max(0, Math.min(MAX_PARTICLES, particles)),
    still,
  };
}

/**
 * Maps an event + preferences onto a coherent effect moment. Pure: no audio,
 * DOM, timers or storage. Sounds/haptics/visual are filtered by the
 * preferences, so a disabled channel produces an empty list / null.
 */
export function mapEffectEvent(event: EffectEvent, settings: EffectSettings): EffectPlan {
  const base = basePlanFor(event);
  const tone: EffectsTone = event.tone ?? 'neutral';
  const reducedMotion = settings.reducedMotion === true;
  const visual = adjustVisual(base.visual, settings.effectsIntensity, reducedMotion);

  return {
    event: event.type,
    priority: base.priority,
    sounds: settings.soundEffects ? adjustSounds(base.sounds, settings.effectsIntensity) : [],
    haptic: settings.haptics ? base.haptic : null,
    visual: visual ? { ...visual, tone } : null,
    holdMs: base.holdMs,
  };
}

export interface EffectController {
  /** Returns the accepted plan, or null when rate-limited/superseded. */
  dispatch: (event: EffectEvent, settings: EffectSettings) => EffectPlan | null;
  reset: () => void;
  /** True while the shared cue channel is held by an accepted moment. */
  isMomentActive: () => boolean;
}

export interface EffectControllerOptions {
  /** Injectable clock (defaults to Date.now) so tests can advance time. */
  now?: () => number;
}

/**
 * Stateful rate limiter for the shared effect channel. One accepted plan owns
 * the channel for its hold window; a lower-or-equal-priority event inside that
 * window is dropped, and the same event type has its own cooldown, so a single
 * answer can never double-fire its sounds or particles.
 */
export function createEffectController(options: EffectControllerOptions = {}): EffectController {
  const now = options.now ?? (() => Date.now());
  let activeUntil = 0;
  let activePriority = 0;
  let activeEvent: EffectEventType | null = null;
  let activeKey: string | number | undefined;
  const lastAt = new Map<EffectEventType, number>();
  const lastKey = new Map<EffectEventType, string | number | undefined>();

  return {
    dispatch(event, settings) {
      const at = now();
      const plan = mapEffectEvent(event, settings);

      // Same-event cooldown. A brand-new logical key (the next question, the
      // next milestone) is a new moment and is not mistaken for a duplicate.
      const previous = lastAt.get(event.type);
      const isNewKey = event.key !== undefined && lastKey.get(event.type) !== event.key;
      if (
        previous !== undefined &&
        at - previous < EFFECT_COOLDOWNS[event.type] &&
        !isNewKey
      ) {
        return null;
      }

      if (at < activeUntil) {
        if (plan.priority < activePriority) return null;
        if (activePriority >= EFFECT_PRIORITIES['combo.milestone']) {
          // Celebrations never stack with a different kind of cue (combo,
          // results, full bloom). Only a brand-new instance of the same kind
          // may replace its predecessor.
          if (
            event.type !== activeEvent ||
            event.key === undefined ||
            event.key === activeKey
          ) {
            return null;
          }
        } else if (
          plan.priority === activePriority &&
          !(event.key !== undefined && event.key !== activeKey)
        ) {
          // A micro moment (correct/wrong) is not duplicated, but the next
          // keyed answer may play even if the previous answer was very recent.
          return null;
        }
      }

      lastAt.set(event.type, at);
      lastKey.set(event.type, event.key);
      activePriority = plan.priority;
      activeUntil = at + plan.holdMs;
      activeEvent = event.type;
      activeKey = event.key;
      return plan;
    },
    reset() {
      activeUntil = 0;
      activePriority = 0;
      activeEvent = null;
      activeKey = undefined;
      lastAt.clear();
      lastKey.clear();
    },
    isMomentActive() {
      return now() < activeUntil;
    },
  };
}

/* --------------------------------------------------------------------------
   Deterministic particle layouts (shared by the overlay and ambient layer)
   -------------------------------------------------------------------------- */

export type ParticleKind = 'petal' | 'leaf' | 'seed' | 'sparkle';

export interface EffectParticle {
  kind: ParticleKind;
  /** Offset in px from the effect origin. */
  x: number;
  y: number;
  rotate: number;
  delay: number;
  size: number;
  tone: number;
}

export type AmbientParticleKind = 'firefly' | 'pollen';

export interface AmbientParticle {
  kind: AmbientParticleKind;
  /** Position as a percentage of the layer. */
  x: number;
  y: number;
  driftX: number;
  driftY: number;
  delay: number;
  duration: number;
  size: number;
  tone: number;
}

/** Small deterministic LCG so particles are stable across renders/tests. */
export function createRandom(seed: number): () => number {
  let state = (Math.floor(seed) >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

const TONE_COUNT = 3;

function pickKind(kind: VisualCueKind, index: number): ParticleKind {
  // Transient dust is deliberately limited to fine light specks and the
  // occasional small leaf. The larger petal/seed cutouts stay in the static
  // Word Garden illustrations rather than flying across the quiz.
  switch (kind) {
    case 'correct':
    case 'wrong':
      return index % 3 === 0 ? 'leaf' : 'sparkle';
    case 'combo':
      return index % 6 === 0 ? 'leaf' : 'sparkle';
    case 'full-bloom':
      return index % 5 === 0 ? 'leaf' : 'sparkle';
    case 'results':
      return index % 7 === 0 ? 'leaf' : 'sparkle';
    default:
      return 'sparkle';
  }
}

/**
 * Layout for an effect moment's decorative particles. Counts are already
 * capped by `mapEffectEvent`; this clamps defensively to `MAX_PARTICLES`.
 * `still` shrinks the layout into a close, static cluster.
 */
export function buildEffectParticles(
  cue: Pick<VisualCue, 'kind' | 'particles' | 'still'>,
  seed = 1,
): EffectParticle[] {
  const total = Math.max(0, Math.min(MAX_PARTICLES, Math.floor(cue.particles)));
  if (total === 0 || cue.kind === 'press') return [];
  const random = createRandom(seed * 7919 + total);
  const scale = cue.still ? 0.42 : 1;

  return Array.from({ length: total }, (_, index) => {
    const kind = pickKind(cue.kind, index);
    const jitter = 0.75 + random() * 0.5;

    if (cue.kind === 'wrong') {
      // Gentle falling leaves/seeds: mostly downward, never a burst.
      const spreadX = (random() - 0.5) * 150 * scale;
      const dropY = (46 + random() * 90) * scale * jitter;
      return {
        kind,
        x: round(spreadX),
        y: round(dropY),
        rotate: Math.round((random() - 0.5) * 140),
        delay: cue.still ? 0 : Math.round(random() * 180),
        size: round(4 + random() * 3),
        tone: index % TONE_COUNT,
      };
    }

    const angle = (index / total) * Math.PI * 2 + (random() - 0.5) * 0.5;
    const baseRadius =
      cue.kind === 'full-bloom'
        ? 46 + random() * 110
        : cue.kind === 'combo'
          ? 40 + random() * 88
          : cue.kind === 'results'
            ? 44 + random() * 102
            : 28 + random() * 56;
    const radius = baseRadius * scale * jitter;
    const lift = cue.kind === 'results' ? 18 : 0;

    return {
      kind,
      x: round(Math.cos(angle) * radius),
      y: round(Math.sin(angle) * radius * 0.72 - lift),
      rotate: Math.round((angle * 180) / Math.PI + 40 + random() * 30),
      delay: cue.still ? 0 : Math.round(random() * 160),
      size:
        cue.kind === 'full-bloom'
          ? round(4 + random() * 4)
          : cue.kind === 'combo'
            ? round(3 + random() * 4)
            : round(3 + random() * 3),
      tone: index % TONE_COUNT,
    };
  });
}

/** Number of ambient fireflies/pollen for the intensity and motion setting. */
export function getAmbientParticleCount(
  intensity: EffectsIntensity,
  reducedMotion: boolean,
): number {
  if (reducedMotion) return 4;
  if (intensity === 'calm') return 6;
  if (intensity === 'festive') return 22;
  return 14;
}

/** Subtle ambient layout for Home/library backgrounds (never above 24). */
export function buildAmbientParticles(count: number, seed = 1): AmbientParticle[] {
  const total = Math.max(0, Math.min(MAX_AMBIENT_PARTICLES, Math.floor(count)));
  const random = createRandom(seed * 104729 + total);

  return Array.from({ length: total }, (_, index) => ({
    kind: index % 5 === 0 ? 'pollen' : index % 3 === 0 ? 'pollen' : 'firefly',
    x: round(3 + random() * 94),
    y: round(8 + random() * 84),
    driftX: round((random() - 0.5) * 56),
    driftY: round(-(18 + random() * 42)),
    delay: Math.round(random() * 9000),
    duration: Math.round(9000 + random() * 9000),
    size: round(2 + random() * 3),
    tone: index % TONE_COUNT,
  }));
}
