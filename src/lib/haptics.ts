import type { HapticCue } from './effects';

/**
 * Optional haptic feedback via the Vibration API. Devices/browsers without
 * `navigator.vibrate` (most desktops, iOS Safari, some embedded webviews) are
 * a normal case: every call degrades to `false`, never throws, and the rest
 * of the effect moment (sound, particles) still plays.
 */
const HAPTIC_PATTERNS: Record<HapticCue, number | readonly number[]> = {
  light: 8,
  correct: 16,
  wrong: [12, 36, 14] as const,
  milestone: [18, 40, 18, 40, 30] as const,
  'full-bloom': [20, 50, 20, 50, 28, 40, 40] as const,
  results: [18, 40, 18, 40, 30] as const,
};

type VibratingNavigator = Navigator & { vibrate?: (pattern: number | number[]) => boolean };

export function canVibrate(): boolean {
  if (typeof navigator === 'undefined') return false;
  const candidate = navigator as VibratingNavigator;
  return typeof candidate.vibrate === 'function';
}

export function getHapticPattern(cue: HapticCue): number | number[] {
  const pattern = HAPTIC_PATTERNS[cue];
  return Array.isArray(pattern) ? [...pattern] : (pattern as number);
}

/** Plays one haptic pattern; returns whether the device accepted it. */
export function vibrate(cue: HapticCue): boolean {
  try {
    if (!canVibrate()) return false;
    const target = navigator as VibratingNavigator;
    const result = target.vibrate?.(getHapticPattern(cue));
    return result !== false;
  } catch {
    // A restrictive browser can throw from vibrate(); never let it reach the UI.
    return false;
  }
}
