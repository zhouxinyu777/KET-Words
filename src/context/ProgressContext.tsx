import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, isApiError } from '../lib/api';
import type { MistakeRecord, ProgressState } from '../types';

interface ProgressContextValue {
  /** Server progress for the signed-in user (GET /api/progress). */
  progress: ProgressState;
  /**
   * Active mistakes: rows not yet cleared by two consecutive correct answers in
   * Mistakes re-tests. Independent of global LEARNED, so a learned entry can
   * still be active here.
   */
  mistakes: MistakeRecord[];
  /** Re-fetches progress and mistakes from the server. */
  refreshProgress: () => Promise<void>;
}

const ProgressContext = createContext<ProgressContextValue | null>(null);

interface ProgressProviderProps {
  initialProgress: ProgressState;
  initialMistakes: MistakeRecord[];
  onUnauthorized?: () => void;
  children: ReactNode;
}

/**
 * Holds the server-backed progress/mistakes snapshot for the app. There is no
 * localStorage persistence and no client-side progress reducer: the server is
 * the source of truth and `refreshProgress` reconciles after each answer/test.
 */
export function ProgressProvider({
  initialProgress,
  initialMistakes,
  onUnauthorized,
  children,
}: ProgressProviderProps) {
  const [progress, setProgress] = useState<ProgressState>(initialProgress);
  const [mistakes, setMistakes] = useState<MistakeRecord[]>(initialMistakes);

  const refreshProgress = useCallback(async () => {
    try {
      const [nextProgress, nextMistakes] = await Promise.all([
        api.getProgress(),
        api.getMistakes(),
      ]);
      setProgress(nextProgress);
      setMistakes(nextMistakes);
    } catch (error) {
      if (isApiError(error) && error.status === 401) {
        onUnauthorized?.();
        return;
      }
      throw error;
    }
  }, [onUnauthorized]);

  const value = useMemo<ProgressContextValue>(
    () => ({ progress, mistakes, refreshProgress }),
    [progress, mistakes, refreshProgress],
  );

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>;
}

export function useProgress(): ProgressContextValue {
  const value = useContext(ProgressContext);
  if (!value) throw new Error('useProgress must be used inside a ProgressProvider');
  return value;
}
