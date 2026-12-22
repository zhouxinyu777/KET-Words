import { useCallback, useMemo } from 'react';
import { usePreferences } from '../context/PreferencesContext';
import type { EffectEvent, EffectPlan } from '../lib/effects';
import { dispatchEffectEvent, type EffectPoint } from '../lib/effectsRuntime';

/**
 * Component-facing way to trigger one coherent effect moment. Preferences are
 * read at dispatch time (sound effects = the existing backgroundSound switch,
 * intensity, haptics) and pronunciation is never involved.
 */
export function useEffects(): {
  emit: (event: EffectEvent, point?: EffectPoint) => EffectPlan | null;
} {
  const { backgroundSound, effectsIntensity, haptics } = usePreferences();
  const settings = useMemo(
    () => ({ soundEffects: backgroundSound, effectsIntensity, haptics }),
    [backgroundSound, effectsIntensity, haptics],
  );
  const emit = useCallback(
    (event: EffectEvent, point?: EffectPoint) => dispatchEffectEvent(event, settings, point),
    [settings],
  );
  return { emit };
}
