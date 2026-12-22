import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { isEffectsIntensity, type EffectsIntensity } from '../lib/effects';

export type Theme = 'dark' | 'light';
export type { EffectsIntensity };

const THEME_KEY = 'ket-words:theme';
const BACKGROUND_SOUND_KEY = 'ket-words:background-sound';
const EFFECTS_INTENSITY_KEY = 'ket-words:effects-intensity';
const AMBIENT_SOUND_KEY = 'ket-words:ambient-sound';
const HAPTICS_KEY = 'ket-words:haptics';

/** localStorage keys for the device-level preferences (exported for tests). */
export const PREFERENCE_KEYS = {
  theme: THEME_KEY,
  backgroundSound: BACKGROUND_SOUND_KEY,
  effectsIntensity: EFFECTS_INTENSITY_KEY,
  ambientSound: AMBIENT_SOUND_KEY,
  haptics: HAPTICS_KEY,
} as const;

function readTheme(): Theme {
  if (typeof window === 'undefined') return 'dark';
  try {
    return window.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/** Feedback/game sounds default on; word pronunciation is controlled separately. */
function readBackgroundSound(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(BACKGROUND_SOUND_KEY) !== '0';
  } catch {
    return true;
  }
}

function readEffectsIntensity(): EffectsIntensity {
  if (typeof window === 'undefined') return 'standard';
  try {
    const stored = window.localStorage.getItem(EFFECTS_INTENSITY_KEY);
    return isEffectsIntensity(stored) ? stored : 'standard';
  } catch {
    return 'standard';
  }
}

/** Ambient sound is opt-in and defaults off. */
function readAmbientSound(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(AMBIENT_SOUND_KEY) === '1';
  } catch {
    return false;
  }
}

function detectHapticsSupport(): boolean {
  if (typeof navigator === 'undefined') return false;
  const candidate = navigator as Navigator & { vibrate?: unknown };
  return typeof candidate.vibrate === 'function';
}

/** Haptics default on where the device supports vibration, otherwise off. */
function readHaptics(supported: boolean): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const stored = window.localStorage.getItem(HAPTICS_KEY);
    if (stored === '1') return true;
    if (stored === '0') return false;
  } catch {
    // Fall through to the device capability default.
  }
  return supported;
}

interface PreferencesContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  /**
   * Whether feedback/game sounds (chimes, ticks, milestones, fanfares,
   * ambient) are audible. Word pronunciation and auto-play audio are separate.
   */
  backgroundSound: boolean;
  setBackgroundSound: (enabled: boolean) => void;
  toggleBackgroundSound: () => void;
  /** The same switch under its clearer UI name ("Sound effects"). */
  soundEffects: boolean;
  /** Visual/audio richness: calm, standard (default) or festive. */
  effectsIntensity: EffectsIntensity;
  setEffectsIntensity: (intensity: EffectsIntensity) => void;
  /** Opt-in ambient wind/chirp loop (default off). */
  ambientSound: boolean;
  setAmbientSound: (enabled: boolean) => void;
  toggleAmbientSound: () => void;
  /** Optional vibration feedback (default on where supported). */
  haptics: boolean;
  setHaptics: (enabled: boolean) => void;
  toggleHaptics: () => void;
  /** False on devices without the Vibration API. */
  hapticsSupported: boolean;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

interface PreferencesProviderProps {
  children: ReactNode;
}

/**
 * Device-level UI preferences: theme, feedback/game sounds, effect intensity,
 * ambient sound and haptics. These are stored in localStorage (not account
 * data) and the theme/intensity are mirrored on <html> so every screen —
 * including the auth shell and quiz shell — shares the same presentation.
 */
export function PreferencesProvider({ children }: PreferencesProviderProps) {
  const [theme, setThemeState] = useState<Theme>(readTheme);
  const [backgroundSound, setBackgroundSoundState] = useState<boolean>(readBackgroundSound);
  const [effectsIntensity, setEffectsIntensityState] =
    useState<EffectsIntensity>(readEffectsIntensity);
  const [ambientSound, setAmbientSoundState] = useState<boolean>(readAmbientSound);
  const [hapticsSupported] = useState<boolean>(detectHapticsSupport);
  const [haptics, setHapticsState] = useState<boolean>(() => readHaptics(detectHapticsSupport()));

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage can be unavailable in privacy modes; the in-memory theme still works.
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#faf9ff' : '#111827');
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.effectsIntensity = effectsIntensity;
    try {
      window.localStorage.setItem(EFFECTS_INTENSITY_KEY, effectsIntensity);
    } catch {
      // Storage can be unavailable; the in-memory preference still works.
    }
  }, [effectsIntensity]);

  useEffect(() => {
    try {
      window.localStorage.setItem(BACKGROUND_SOUND_KEY, backgroundSound ? '1' : '0');
    } catch {
      // Storage can be unavailable; the in-memory preference still works.
    }
  }, [backgroundSound]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AMBIENT_SOUND_KEY, ambientSound ? '1' : '0');
    } catch {
      // Storage can be unavailable; the in-memory preference still works.
    }
  }, [ambientSound]);

  useEffect(() => {
    try {
      window.localStorage.setItem(HAPTICS_KEY, haptics ? '1' : '0');
    } catch {
      // Storage can be unavailable; the in-memory preference still works.
    }
  }, [haptics]);

  const setTheme = useCallback((next: Theme) => setThemeState(next), []);
  const toggleTheme = useCallback(
    () => setThemeState((current) => (current === 'light' ? 'dark' : 'light')),
    [],
  );
  const setBackgroundSound = useCallback(
    (enabled: boolean) => setBackgroundSoundState(enabled),
    [],
  );
  const toggleBackgroundSound = useCallback(
    () => setBackgroundSoundState((current) => !current),
    [],
  );
  const setEffectsIntensity = useCallback(
    (next: EffectsIntensity) => setEffectsIntensityState(next),
    [],
  );
  const setAmbientSound = useCallback((enabled: boolean) => setAmbientSoundState(enabled), []);
  const toggleAmbientSound = useCallback(
    () => setAmbientSoundState((current) => !current),
    [],
  );
  const setHaptics = useCallback((enabled: boolean) => setHapticsState(enabled), []);
  const toggleHaptics = useCallback(() => setHapticsState((current) => !current), []);

  const value = useMemo<PreferencesContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      backgroundSound,
      setBackgroundSound,
      toggleBackgroundSound,
      soundEffects: backgroundSound,
      effectsIntensity,
      setEffectsIntensity,
      ambientSound,
      setAmbientSound,
      toggleAmbientSound,
      haptics,
      setHaptics,
      toggleHaptics,
      hapticsSupported,
    }),
    [
      theme,
      setTheme,
      toggleTheme,
      backgroundSound,
      setBackgroundSound,
      toggleBackgroundSound,
      effectsIntensity,
      setEffectsIntensity,
      ambientSound,
      setAmbientSound,
      toggleAmbientSound,
      haptics,
      setHaptics,
      toggleHaptics,
      hapticsSupported,
    ],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('usePreferences must be used inside a PreferencesProvider');
  return value;
}
