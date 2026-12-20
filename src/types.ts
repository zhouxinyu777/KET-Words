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

/** How well one entry is known. Level 4 or higher counts as mastered. */
export interface EntryProgress {
  level: number;
  seen: number;
  correct: number;
  wrong: number;
  correctStreak: number;
  lastPractisedAt?: string;
}

export interface ModeStat {
  correct: number;
  total: number;
}

export interface DailyStat {
  answered: number;
  correct: number;
}

export type BankModeStats = Record<BankId, Record<PracticeMode, ModeStat>>;

export interface SessionRecord {
  completedAt: string;
  bank: BankId;
  /** "all" or a group id inside the bank. */
  scopeId: string;
  mode: SessionMode;
  correct: number;
  total: number;
}

export interface ProgressState {
  version: 2;
  entries: Record<string, EntryProgress>;
  modeStats: BankModeStats;
  dailyStats: Record<string, DailyStat>;
  practiceDays: string[];
  sessions: SessionRecord[];
  totalSessions: number;
}

export type EntryStatus = 'new' | 'learning' | 'mastered';

export interface SessionAnswer {
  entryId: string;
  mode: PracticeMode;
  correct: boolean;
}
