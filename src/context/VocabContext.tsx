import { createContext, useContext, type ReactNode } from 'react';
import type { LibrarySummary } from '../lib/api';
import type { VocabStore } from '../lib/vocab';

export interface VocabContextValue {
  store: VocabStore;
  /** Library metadata from GET /api/libraries (titles, descriptions, counts). */
  libraries: LibrarySummary[];
}

const VocabContext = createContext<VocabContextValue | null>(null);

export function VocabProvider({
  value,
  children,
}: {
  value: VocabContextValue;
  children: ReactNode;
}) {
  return <VocabContext.Provider value={value}>{children}</VocabContext.Provider>;
}

/** Vocabulary loaded from the API. Only available below `AuthedApp`. */
export function useVocab(): VocabContextValue {
  const value = useContext(VocabContext);
  if (!value) throw new Error('useVocab must be used inside a VocabProvider');
  return value;
}
