import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { BankId, PracticeMode, ProgressState } from '../types';
import {
  applyAnswer,
  applySession,
  createEmptyProgress,
  loadProgress,
  saveProgress,
  type SessionInput,
} from '../lib/progress';

interface ProgressContextValue {
  progress: ProgressState;
  recordAnswer: (entryId: string, bank: BankId, mode: PracticeMode, correct: boolean) => void;
  recordSession: (session: Omit<SessionInput, 'completedAt'>) => void;
  resetProgress: () => void;
}

const ProgressContext = createContext<ProgressContextValue | null>(null);

interface ProgressProviderProps {
  children: ReactNode;
  initialProgress?: ProgressState;
}

export function ProgressProvider({ children, initialProgress }: ProgressProviderProps) {
  const [progress, setProgress] = useState<ProgressState>(
    () => initialProgress ?? loadProgress(),
  );

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  const recordAnswer = useCallback(
    (entryId: string, bank: BankId, mode: PracticeMode, correct: boolean) => {
      setProgress((current) =>
        applyAnswer(current, { entryId, bank, mode, correct, now: new Date() }),
      );
    },
    [],
  );

  const recordSession = useCallback((session: Omit<SessionInput, 'completedAt'>) => {
    setProgress((current) =>
      applySession(current, { ...session, completedAt: new Date().toISOString() }),
    );
  }, []);

  const resetProgress = useCallback(() => {
    setProgress(createEmptyProgress());
  }, []);

  const value = useMemo<ProgressContextValue>(
    () => ({ progress, recordAnswer, recordSession, resetProgress }),
    [progress, recordAnswer, recordSession, resetProgress],
  );

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>;
}

export function useProgress(): ProgressContextValue {
  const value = useContext(ProgressContext);
  if (!value) throw new Error('useProgress must be used inside a ProgressProvider');
  return value;
}
