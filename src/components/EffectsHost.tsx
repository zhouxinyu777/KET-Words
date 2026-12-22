import { useEffect } from 'react';
import * as audio from '../lib/audio';
import { useEffects } from '../hooks/useEffects';
import { usePageHidden } from '../hooks/usePageHidden';
import { usePreferences } from '../context/PreferencesContext';
import { SensoryLayer } from './SensoryLayer';

/** Audio namespace calls are guarded: a partial/older audio module or a test
 * mock must never make the host component throw. */
function callAudio(name: string, args: unknown[]): void {
  const table = audio as unknown as Record<string, unknown>;
  const fn = table[name];
  if (typeof fn !== 'function') return;
  try {
    (fn as (...callArgs: unknown[]) => unknown)(...args);
  } catch {
    // Ambient sound is optional.
  }
}

const INTERACTIVE_SELECTOR = [
  'button',
  'input[type="checkbox"]',
  'input[type="radio"]',
  'select',
  '[role="button"]',
  '.answer',
  '.mode-choice',
  '.count-choice',
  '.filter-chip',
  'a.btn-primary',
  'a.btn-ghost',
  'a.library-card',
  'a.group-card',
  'a.text-link',
  'a.back-link',
  'a.review-row',
].join(', ');

/**
 * Mounted once at the app root. It:
 *  - starts/stops/fades the opt-in ambient loop from the device preferences,
 *    pausing it while the tab is hidden;
 *  - plays a quiet UI tick + tiny haptic for presses on quiz options, buttons
 *    and toggles (so every control gets the same subtle feedback without
 *    touching each component);
 *  - renders the fixed decorative SensoryLayer overlay.
 *
 * Pronunciation/auto-play audio is deliberately untouched here.
 */
export function EffectsHost() {
  const { ambientSound, backgroundSound, effectsIntensity } = usePreferences();
  const { emit } = useEffects();
  const hidden = usePageHidden();

  // Ambient loop lifecycle: opt-in, muted by Sound effects, paused when hidden.
  useEffect(() => {
    if (ambientSound && backgroundSound) {
      if (hidden) callAudio('pauseAmbientSound', []);
      else callAudio('startAmbientSound', [effectsIntensity]);
    } else {
      callAudio('stopAmbientSound', []);
    }
  }, [ambientSound, backgroundSound, effectsIntensity, hidden]);

  useEffect(() => {
    return () => {
      callAudio('stopAmbientSound', [0]);
    };
  }, []);

  // Global press cues for key quiz/toggle actions.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    function handlePointerDown(event: PointerEvent) {
      if (event.button !== undefined && event.button !== 0) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const interactive = target.closest(INTERACTIVE_SELECTOR);
      if (!(interactive instanceof Element)) return;
      if ('disabled' in interactive && (interactive as HTMLButtonElement).disabled) return;
      if (interactive.getAttribute('aria-disabled') === 'true') return;

      let point: { x: number; y: number } | undefined;
      if (event.clientX || event.clientY) {
        point = { x: event.clientX, y: event.clientY };
      } else {
        const rect = interactive.getBoundingClientRect();
        if (rect.width || rect.height) {
          point = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
      }
      emit({ type: 'ui.tick' }, point);
    }

    window.addEventListener('pointerdown', handlePointerDown, { capture: true, passive: true });
    return () => window.removeEventListener('pointerdown', handlePointerDown, true);
  }, [emit]);

  return <SensoryLayer />;
}