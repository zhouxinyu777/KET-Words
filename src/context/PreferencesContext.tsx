import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type Theme = 'dark' | 'light';

const THEME_KEY = 'ket-words:theme';
const BACKGROUND_SOUND_KEY = 'ket-words:background-sound';

function readTheme(): Theme {
  if (typeof window === 'undefined') return 'dark';
  try {
    return window.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/** Background/feedback sounds default on; word pronunciation is controlled separately. */
function readBackgroundSound(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(BACKGROUND_SOUND_KEY) !== '0';
  } catch {
    return true;
  }
}

interface PreferencesContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  /** Whether non-word sounds (currently the correct-answer chime) are audible. */
  backgroundSound: boolean;
  setBackgroundSound: (enabled: boolean) => void;
  toggleBackgroundSound: () => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

interface PreferencesProviderProps {
  children: ReactNode;
}

/**
 * Device-level UI preferences: theme and background/feedback sound. These are
 * stored in localStorage (not account data) and applied to <html> so every
 * screen — including the auth shell and quiz shell — shares the same theme.
 */
export function PreferencesProvider({ children }: PreferencesProviderProps) {
  const [theme, setThemeState] = useState<Theme>(readTheme);
  const [backgroundSound, setBackgroundSoundState] = useState<boolean>(readBackgroundSound);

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
    try {
      window.localStorage.setItem(BACKGROUND_SOUND_KEY, backgroundSound ? '1' : '0');
    } catch {
      // Storage can be unavailable; the in-memory preference still works.
    }
  }, [backgroundSound]);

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

  const value = useMemo<PreferencesContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      backgroundSound,
      setBackgroundSound,
      toggleBackgroundSound,
    }),
    [theme, setTheme, toggleTheme, backgroundSound, setBackgroundSound, toggleBackgroundSound],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('usePreferences must be used inside a PreferencesProvider');
  return value;
}