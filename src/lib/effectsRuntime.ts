import * as audio from './audio';
import {
  createEffectController,
  getResultsTier,
  type EffectEvent,
  type EffectPlan,
  type EffectsIntensity,
  type VisualCue,
} from './effects';
import { vibrate } from './haptics';

/** Coordinates for the decorative press cue (viewport px). */
export interface EffectPoint {
  x: number;
  y: number;
}

export interface EffectRuntimeSettings {
  /** The existing backgroundSound preference (feedback/game sounds only). */
  soundEffects: boolean;
  effectsIntensity: EffectsIntensity;
  haptics: boolean;
}

export interface VisualEffectInstance {
  id: number;
  cue: VisualCue;
  point?: EffectPoint;
}

type VisualListener = (instance: VisualEffectInstance) => void;

const visualListeners = new Set<VisualListener>();
const controller = createEffectController();
let nextVisualId = 1;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function subscribeVisualEffects(listener: VisualListener): () => void {
  visualListeners.add(listener);
  return () => {
    visualListeners.delete(listener);
  };
}

function emitVisual(cue: VisualCue, point?: EffectPoint): VisualEffectInstance {
  const instance: VisualEffectInstance = { id: nextVisualId, cue, point };
  nextVisualId += 1;
  for (const listener of visualListeners) {
    try {
      listener(instance);
    } catch {
      // A broken overlay must never break the quiz.
    }
  }
  return instance;
}

/**
 * Audio functions are looked up defensively so a partial AudioContext, a
 * test mock with fewer exports, or a thrown Web Audio call can never break
 * the UI.
 */
function callAudio(name: string, args: unknown[]): void {
  const table = audio as unknown as Record<string, unknown>;
  const fn = table[name];
  if (typeof fn !== 'function') return;
  try {
    (fn as (...callArgs: unknown[]) => unknown)(...args);
  } catch {
    // Feedback audio is always best-effort.
  }
}

function playCue(cue: EffectPlan['sounds'][number], event: EffectEvent, intensity: EffectsIntensity): void {
  switch (cue) {
    case 'ui-tick':
      callAudio('playUiTick', []);
      break;
    case 'correct':
      callAudio('playSuccessChime', []);
      break;
    case 'correct-soft':
      callAudio('playSoftCorrect', []);
      break;
    case 'wrong':
      callAudio('playWrongFeedback', []);
      break;
    case 'combo-arpeggio':
      callAudio('playComboArpeggio', [event.combo ?? 10, intensity]);
      break;
    case 'applause':
      callAudio('playComboApplause', []);
      break;
    case 'full-bloom':
      callAudio('playFullBloomBell', [intensity]);
      break;
    case 'results-fanfare':
      callAudio('playResultsFanfare', [getResultsTier(event.accuracy ?? 0), intensity]);
      break;
    default:
      break;
  }
}

/**
 * Maps, rate-limits and executes one effect event. Returns the accepted plan
 * (for tests/telemetry) or null when a cooldown/priority window suppressed it.
 */
export function dispatchEffectEvent(
  event: EffectEvent,
  settings: EffectRuntimeSettings,
  point?: EffectPoint,
): EffectPlan | null {
  const reducedMotion = prefersReducedMotion();
  const plan = controller.dispatch(event, {
    soundEffects: settings.soundEffects,
    effectsIntensity: settings.effectsIntensity,
    haptics: settings.haptics,
    reducedMotion,
  });
  if (!plan) return null;

  for (const cue of plan.sounds) playCue(cue, event, settings.effectsIntensity);
  if (plan.haptic) vibrate(plan.haptic);

  const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  if (plan.visual && !hidden) emitVisual(plan.visual, point);

  return plan;
}

/** Test isolation: clears rate-limit state, listeners and id counter. */
export function resetEffectRuntime(): void {
  controller.reset();
  visualListeners.clear();
  nextVisualId = 1;
}
