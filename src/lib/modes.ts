import { PRACTICE_MODES, SESSION_MODES } from '../types';
import type { BankId, PracticeMode, SessionMode } from '../types';

export interface ModeInfo {
  name: string;
  shortName: string;
  description: string;
}

export const MODE_INFO: Record<SessionMode, ModeInfo> = {
  'en-zh': {
    name: 'Meaning match',
    shortName: 'Meaning',
    description: 'See an English word or morpheme and choose its Chinese meaning.',
  },
  'zh-en': {
    name: 'Word recall',
    shortName: 'Recall',
    description: 'Read a Chinese meaning and find the English word or morpheme.',
  },
  spelling: {
    name: 'Spelling',
    shortName: 'Spelling',
    description: 'Use the Chinese clue to type the English word or morpheme.',
  },
  mixed: {
    name: 'Mixed challenge',
    shortName: 'Mixed',
    description: 'A balanced mix of meaning, recall, and spelling questions.',
  },
};

export const SESSION_COUNTS = [10, 20] as const;

/** Planned question counts: 10/20 everywhere, plus "all" for group scopes and mistakes re-tests. */
export type RequestedCount = 10 | 20 | 'all';

export function isPracticeMode(value: string | undefined): value is PracticeMode {
  return (PRACTICE_MODES as readonly string[]).includes(value ?? '');
}

export function isSessionMode(value: string | undefined): value is SessionMode {
  return (SESSION_MODES as readonly string[]).includes(value ?? '');
}

/** Reads `?count=` from a test URL: 10, 20, or "all" (10 remains the fallback). */
export function parseSessionCount(value: string | null): RequestedCount {
  if (value === 'all') return 'all';
  return Number(value) === 20 ? 20 : 10;
}

export function getModeDescription(mode: SessionMode, bank: BankId): string {
  const noun = bank === 'roots' ? 'morpheme' : 'word';
  switch (mode) {
    case 'en-zh':
      return `See an English ${noun} and choose its Chinese meaning.`;
    case 'zh-en':
      return `Read a Chinese meaning and find the English ${noun}.`;
    case 'spelling':
      return `Use the Chinese clue to type the English ${noun}.`;
    case 'mixed':
      return `A balanced mix of meaning, recall, and spelling questions.`;
  }
}

export function getModeInstruction(mode: PracticeMode, bank: BankId): string {
  const noun = bank === 'roots' ? 'morpheme' : 'word';
  switch (mode) {
    case 'en-zh':
      return 'Choose the correct Chinese meaning.';
    case 'zh-en':
      return `Which English ${noun} matches this meaning?`;
    case 'spelling':
      return `Type the English ${noun} that matches this clue.`;
  }
}
