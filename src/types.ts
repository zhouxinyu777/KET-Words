export const BANK_IDS = ['units', 'topics', 'roots'] as const;
export type BankId = (typeof BANK_IDS)[number];

export const PRACTICE_MODES = ['en-zh', 'zh-en', 'spelling'] as const;
export type PracticeMode = (typeof PRACTICE_MODES)[number];

export const SESSION_MODES = [...PRACTICE_MODES, 'mixed'] as const;
export type SessionMode = (typeof SESSION_MODES)[number];

/** A unit, a topic, or one of Prefixes / Roots / Suffixes. */
export interface VocabGroup {
  id: string;
  order: number;
  title: string;
  titleZh?: string;
}

export interface Entry {
  /** Stable identifier: bank + group + slug, with a suffix for duplicates. */
  id: string;
  bank: BankId;
  groupId: string;
  /** The display form as printed in the source, e.g. "advertisement/ad". */
  term: string;
  /** Accepted spelling forms, including the display term. */
  variants: string[];
  /** Leading part-of-speech labels, e.g. ["n", "v"]; empty for roots. */
  pos: string[];
  /** The Chinese meaning without the leading part-of-speech labels. */
  clue: string;
}

export interface BankData {
  groups: VocabGroup[];
  entries: Entry[];
}

export type VocabData = Record<BankId, BankData>;

/** Per-entry learning state. An entry is LEARNED after two correct answers in a row. */
export type EntryStatus = 'new' | 'learning' | 'learned';

/** Mirrors the per-entry rows returned by GET /api/progress and POST /api/answers. */
export interface EntryProgress {
  entryId?: string;
  status?: EntryStatus;
  learned: boolean;
  correctStreak: number;
  seen: number;
  correct: number;
  wrong: number;
  lastAnsweredAt?: string | null;
}

export interface ModeStat {
  correct: number;
  total: number;
}

export interface DailyStat {
  date: string;
  answered: number;
  correct: number;
}

export type BankModeStats = Record<BankId, Record<PracticeMode, ModeStat>>;

export type SessionScopeType = 'library' | 'group' | 'libraries' | 'mistakes';
export type SessionStatus = 'active' | 'completed';

/** Test session as returned by POST /api/sessions and embedded in GET /api/progress. */
export interface SessionRecord {
  id: string;
  /** null for all-libraries sessions and for mistakes re-tests without a library filter. */
  libraryId: BankId | null;
  scopeType: SessionScopeType;
  /**
   * "all" for a whole-library or all-libraries test, the group id for a group
   * test, "mistakes" for a re-test.
   */
  scopeId: string;
  groupId: string | null;
  mode: SessionMode;
  plannedCount: number;
  /** Planned question order selected by the server. */
  entryIds: string[];
  status: SessionStatus;
  correct: number;
  total: number;
  startedAt: string;
  completedAt: string | null;
}

export interface ProgressSummary {
  totalEntries: number;
  practised: number;
  learned: number;
  learning: number;
  new: number;
  totalAnswers: number;
  correctAnswers: number;
  accuracy: number | null;
  today: {
    date: string;
    answered: number;
    correct: number;
  };
  activeMistakes: number;
  testsCompleted: number;
}

/** Server progress for the signed-in user (GET /api/progress). No day-streak fields. */
export interface ProgressState {
  entries: Record<string, EntryProgress>;
  summary: ProgressSummary;
  modeStats: BankModeStats;
  dailyStats: DailyStat[];
  sessions: SessionRecord[];
}

/**
 * One active mistake returned by GET /api/mistakes. Active mistakes are
 * independent of global LEARNED: `progress.learned` is the entry's real
 * global state and may be true while it is still listed until cleared by two
 * consecutive correct answers in Mistakes re-tests.
 */
export interface MistakeRecord {
  entryId: string;
  mistakeCount: number;
  firstMistakenAt: string;
  lastMistakenAt: string;
  entry: Entry;
  progress: {
    learned: boolean;
    correctStreak: number;
    seen: number;
    correct: number;
    wrong: number;
  };
}

export interface QuizAnswer {
  entryId: string;
  mode: PracticeMode;
  correct: boolean;
}
