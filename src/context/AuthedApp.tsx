import { useCallback, useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { AppStateScreen } from '../components/AppStateScreen';
import { useAuth } from './AuthContext';
import { ProgressProvider } from './ProgressContext';
import { VocabProvider } from './VocabContext';
import { api, getErrorMessage, isApiError, type LibrarySummary } from '../lib/api';
import { buildVocabStore, type VocabStore } from '../lib/vocab';
import type { MistakeRecord, ProgressState } from '../types';

interface LoadedAppData {
  store: VocabStore;
  libraries: LibrarySummary[];
  progress: ProgressState;
  mistakes: MistakeRecord[];
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: LoadedAppData }
  | { status: 'error'; message: string };

/**
 * Loads everything an authenticated page needs from the API:
 * library catalogue + vocabulary, progress, and active mistakes. Renders the
 * Qwerty loading/error screens until all four requests succeed, then exposes
 * the data through VocabContext and ProgressContext.
 */
export function AuthedApp() {
  const { expireSession } = useAuth();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const reload = useCallback(() => setAttempt((current) => current + 1), []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setState({ status: 'loading' });
      try {
        const [libraries, progress, mistakes] = await Promise.all([
          api.getLibraries(),
          api.getProgress(),
          api.getMistakes(),
        ]);
        const details = await Promise.all(
          libraries.map((library) => api.getLibrary(library.id)),
        );
        if (cancelled) return;
        const store = buildVocabStore(libraries, details);
        setState({ status: 'ready', data: { store, libraries, progress, mistakes } });
      } catch (error) {
        if (cancelled) return;
        if (isApiError(error) && error.status === 401) {
          expireSession();
          return;
        }
        setState({ status: 'error', message: getErrorMessage(error) });
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [attempt, expireSession]);

  if (state.status === 'loading') {
    return (
      <AppStateScreen
        variant="loading"
        title="Loading your word bank…"
        message="Fetching the libraries and your progress."
      />
    );
  }

  if (state.status === 'error') {
    return (
      <AppStateScreen
        variant="error"
        title="We couldn't load your word bank."
        message={state.message}
        onRetry={reload}
      />
    );
  }

  return (
    <VocabProvider value={{ store: state.data.store, libraries: state.data.libraries }}>
      <ProgressProvider
        initialProgress={state.data.progress}
        initialMistakes={state.data.mistakes}
        onUnauthorized={expireSession}
      >
        <Outlet />
      </ProgressProvider>
    </VocabProvider>
  );
}
