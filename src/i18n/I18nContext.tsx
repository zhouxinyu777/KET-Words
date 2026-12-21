import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getErrorMessage } from '../lib/api';
import type { FieldError } from '../lib/authForm';
import { en, type Language, type Messages } from './en';
import { zh } from './zh';

/** Device-level language preference, kept separately from account data. */
export const LANGUAGE_STORAGE_KEY = 'ket-words:language';

const MESSAGES: Record<Language, Messages> = { en, zh };
const LANGUAGES: readonly Language[] = ['en', 'zh'];

/** Saved language, defaulting to English when nothing valid is stored. */
export function readLanguage(): Language {
  if (typeof window === 'undefined') return 'en';
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'zh' ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

export function resolveMessages(language: Language): Messages {
  return MESSAGES[language];
}

export interface I18nContextValue {
  language: Language;
  setLanguage: (language: Language) => void;
  toggleLanguage: () => void;
  /** All system copy for the current language. */
  m: Messages;
  /** Localized message for an error thrown by the API client or a page action. */
  formatError: (error: unknown) => string;
  /** Localized text for a form field error (client validation or server details). */
  formatFieldError: (error: FieldError | undefined) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

/**
 * Owns the English / Simplified Chinese language switch and exposes the typed
 * message tree. It sits above AuthProvider so loading/error screens and auth
 * screens are translated before any account request resolves, and it persists
 * the choice per browser in localStorage (never mixed into account data).
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(readLanguage);
  const m = MESSAGES[language];

  useEffect(() => {
    const root = document.documentElement;
    root.lang = language === 'zh' ? 'zh-CN' : 'en';
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', m.app.description);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // Storage can be unavailable in privacy modes; the in-memory choice still works.
    }
  }, [language, m]);

  const setLanguage = useCallback((next: Language) => setLanguageState(next), []);
  const toggleLanguage = useCallback(
    () => setLanguageState((current) => (current === 'en' ? 'zh' : 'en')),
    [],
  );
  const formatError = useCallback(
    (error: unknown) => getErrorMessage(error, m, language),
    [m, language],
  );
  const formatFieldError = useCallback(
    (error: FieldError | undefined) => {
      if (!error) return '';
      if (error.type === 'validation') return m.auth.validation[error.key];
      return m.auth.validation.serverMessage(error.field, error.message);
    },
    [m],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      setLanguage,
      toggleLanguage,
      m,
      formatError,
      formatFieldError,
    }),
    [language, setLanguage, toggleLanguage, m, formatError, formatFieldError],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside an I18nProvider');
  return value;
}

export type { Language, Messages };
export { en, zh };
