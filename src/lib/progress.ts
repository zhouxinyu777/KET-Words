import { BANK_IDS, PRACTICE_MODES } from '../types';
import type {
  BankId,
  BankModeStats,
  EntryProgress,
  EntryStatus,
  ModeStat,
  PracticeMode,
  ProgressState,
  SessionMode,
  SessionRecord,
} from '../types';
import { toDateKey } from './date';

export const STORAGE_KEY = 'ket-words:progress:v2';
export const MAX_LEVEL = 5;
export const MASTERED_LEVEL = 4;
export const MAX_SESSIONS_STORED = 20;
export const MAX_DAYS_STORED = 370;

export function createEmptyModeStats(): Record<PracticeMode, ModeStat> {
  return Object.fromEntries(
    PRACTICE_MODES.map((mode) => [mode, { correct: 0, total: 0 }]),
  ) as Record<PracticeMode, ModeStat>;
}

export function createEmptyBankModeStats(): BankModeStats {
  return Object.fromEntries(
    BANK_IDS.map((bank) => [bank, createEmptyModeStats()]),
  ) as BankModeStats;
}

export function createEmptyProgress(): ProgressState {
  return {
    version: 2,
    entries: {},
    modeStats: createEmptyBankModeStats(),
    dailyStats: {},
    practiceDays: [],
    sessions: [],
    totalSessions: 0,
  };
}

export function getEntryStatus(progress?: EntryProgress): EntryStatus {
  if (!progress || progress.seen === 0) return 'new';
  return progress.level >= MASTERED_LEVEL ? 'mastered' : 'learning';
}

export interface AnswerInput {
  entryId: string;
  bank: BankId;
  mode: PracticeMode;
  correct: boolean;
  now?: Date;
}

/**
 * Pure reducer behind every practice answer. Levels move up by one for a correct
 * answer and down by one for a wrong answer, so mastery takes repeated success.
 */
export function applyAnswer(
  state: ProgressState,
  { entryId, bank, mode, correct, now = new Date() }: AnswerInput,
): ProgressState {
  const previous: EntryProgress = state.entries[entryId] ?? {
    level: 0,
    seen: 0,
    correct: 0,
    wrong: 0,
    correctStreak: 0,
  };

  const nextEntry: EntryProgress = {
    level: correct
      ? Math.min(MAX_LEVEL, previous.level + 1)
      : Math.max(0, previous.level - 1),
    seen: previous.seen + 1,
    correct: previous.correct + (correct ? 1 : 0),
    wrong: previous.wrong + (correct ? 0 : 1),
    correctStreak: correct ? previous.correctStreak + 1 : 0,
    lastPractisedAt: now.toISOString(),
  };

  const todayKey = toDateKey(now);
  const previousDay = state.dailyStats[todayKey] ?? { answered: 0, correct: 0 };
  const previousMode = state.modeStats[bank]?.[mode] ?? { correct: 0, total: 0 };

  const practiceDays = state.practiceDays.includes(todayKey)
    ? state.practiceDays
    : [...state.practiceDays, todayKey].slice(-MAX_DAYS_STORED);

  return {
    ...state,
    entries: { ...state.entries, [entryId]: nextEntry },
    modeStats: {
      ...state.modeStats,
      [bank]: {
        ...(state.modeStats[bank] ?? createEmptyModeStats()),
        [mode]: {
          correct: previousMode.correct + (correct ? 1 : 0),
          total: previousMode.total + 1,
        },
      },
    },
    dailyStats: {
      ...state.dailyStats,
      [todayKey]: {
        answered: previousDay.answered + 1,
        correct: previousDay.correct + (correct ? 1 : 0),
      },
    },
    practiceDays,
  };
}

export interface SessionInput {
  bank: BankId;
  scopeId: string;
  mode: SessionMode;
  correct: number;
  total: number;
  completedAt?: string;
}

export function applySession(
  state: ProgressState,
  { bank, scopeId, mode, correct, total, completedAt }: SessionInput,
): ProgressState {
  const session: SessionRecord = {
    completedAt: completedAt ?? new Date().toISOString(),
    bank,
    scopeId,
    mode,
    correct,
    total,
  };

  return {
    ...state,
    sessions: [session, ...state.sessions].slice(0, MAX_SESSIONS_STORED),
    totalSessions: state.totalSessions + 1,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toNonNegativeNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function sanitizeEntryProgress(value: unknown): EntryProgress | null {
  if (!isRecord(value)) return null;
  return {
    level: Math.min(MAX_LEVEL, toNonNegativeNumber(value.level)),
    seen: toNonNegativeNumber(value.seen),
    correct: toNonNegativeNumber(value.correct),
    wrong: toNonNegativeNumber(value.wrong),
    correctStreak: toNonNegativeNumber(value.correctStreak),
    lastPractisedAt: typeof value.lastPractisedAt === 'string' ? value.lastPractisedAt : undefined,
  };
}

function sanitizeModeStats(value: unknown): BankModeStats {
  const result = createEmptyBankModeStats();
  if (!isRecord(value)) return result;

  for (const bank of BANK_IDS) {
    const bankValue = value[bank];
    if (!isRecord(bankValue)) continue;
    for (const mode of PRACTICE_MODES) {
      const stat = bankValue[mode];
      if (isRecord(stat)) {
        result[bank][mode] = {
          correct: toNonNegativeNumber(stat.correct),
          total: toNonNegativeNumber(stat.total),
        };
      }
    }
  }

  return result;
}

/** Parses stored data defensively so old or edited storage can never crash a quiz. */
export function sanitizeProgress(value: unknown): ProgressState {
  const empty = createEmptyProgress();
  if (!isRecord(value) || value.version !== 2) return empty;

  const entries: Record<string, EntryProgress> = {};
  if (isRecord(value.entries)) {
    for (const [entryId, entry] of Object.entries(value.entries)) {
      const parsed = sanitizeEntryProgress(entry);
      if (parsed) entries[entryId] = parsed;
    }
  }

  const dailyStats: ProgressState['dailyStats'] = {};
  if (isRecord(value.dailyStats)) {
    for (const [day, stat] of Object.entries(value.dailyStats)) {
      if (isRecord(stat)) {
        dailyStats[day] = {
          answered: toNonNegativeNumber(stat.answered),
          correct: toNonNegativeNumber(stat.correct),
        };
      }
    }
  }

  const sessions: SessionRecord[] = Array.isArray(value.sessions)
    ? value.sessions
        .filter((session): session is Record<string, unknown> => isRecord(session))
        .filter(
          (session) =>
            typeof session.completedAt === 'string' &&
            typeof session.scopeId === 'string' &&
            typeof session.bank === 'string' &&
            (BANK_IDS as readonly string[]).includes(session.bank) &&
            typeof session.mode === 'string' &&
            (['en-zh', 'zh-en', 'spelling', 'mixed'] as readonly string[]).includes(session.mode),
        )
        .map((session) => ({
          completedAt: session.completedAt as string,
          bank: session.bank as BankId,
          scopeId: session.scopeId as string,
          mode: session.mode as SessionMode,
          correct: toNonNegativeNumber(session.correct),
          total: toNonNegativeNumber(session.total),
        }))
        .slice(0, MAX_SESSIONS_STORED)
    : [];

  return {
    ...empty,
    entries,
    modeStats: sanitizeModeStats(value.modeStats),
    dailyStats,
    practiceDays: Array.isArray(value.practiceDays)
      ? value.practiceDays.filter((day): day is string => typeof day === 'string').slice(-MAX_DAYS_STORED)
      : [],
    sessions,
    totalSessions: toNonNegativeNumber(value.totalSessions),
  };
}

export function loadProgress(): ProgressState {
  if (typeof window === 'undefined') return createEmptyProgress();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyProgress();
    return sanitizeProgress(JSON.parse(raw) as unknown);
  } catch {
    return createEmptyProgress();
  }
}

export function saveProgress(state: ProgressState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private mode or a full quota: keep the session usable without persistence.
  }
}
