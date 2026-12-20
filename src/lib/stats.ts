import { PRACTICE_MODES } from '../types';
import type { BankId, Entry, PracticeMode, ProgressState } from '../types';
import { MODE_INFO } from './modes';
import { calculateDayStreak, daysSinceEpoch, toDateKey } from './date';
import { getEntryStatus } from './progress';

export const DAILY_GOAL = 10;

export interface CollectionStats {
  totalEntries: number;
  newCount: number;
  learningCount: number;
  masteredCount: number;
  explored: number;
  exploredPercent: number;
  masteredPercent: number;
  learningPercent: number;
}

export interface AnswerSummary {
  totalAnswers: number;
  correctAnswers: number;
  accuracy: number | null;
}

export interface OverviewStats extends CollectionStats, AnswerSummary {
  streak: number;
  todayAnswered: number;
  dailyGoal: number;
  totalSessions: number;
}

export interface ModeAccuracy {
  mode: PracticeMode;
  name: string;
  correct: number;
  total: number;
  accuracy: number | null;
}

export function percentage(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function getCollectionStats(entries: readonly Entry[], progress: ProgressState): CollectionStats {
  let newCount = 0;
  let learningCount = 0;
  let masteredCount = 0;

  for (const entry of entries) {
    const status = getEntryStatus(progress.entries[entry.id]);
    if (status === 'new') newCount += 1;
    else if (status === 'mastered') masteredCount += 1;
    else learningCount += 1;
  }

  const totalEntries = entries.length;
  const explored = learningCount + masteredCount;

  return {
    totalEntries,
    newCount,
    learningCount,
    masteredCount,
    explored,
    exploredPercent: percentage(explored, totalEntries),
    masteredPercent: percentage(masteredCount, totalEntries),
    learningPercent: percentage(learningCount, totalEntries),
  };
}

/** Totals over every practice mode, for all banks or for one bank. */
export function getAnswerSummary(progress: ProgressState, bank?: BankId): AnswerSummary {
  let totalAnswers = 0;
  let correctAnswers = 0;
  const banks = bank ? [bank] : (Object.keys(progress.modeStats) as BankId[]);

  for (const bankId of banks) {
    for (const mode of PRACTICE_MODES) {
      const stat = progress.modeStats[bankId]?.[mode];
      if (!stat) continue;
      totalAnswers += stat.total;
      correctAnswers += stat.correct;
    }
  }

  return {
    totalAnswers,
    correctAnswers,
    accuracy: totalAnswers > 0 ? percentage(correctAnswers, totalAnswers) : null,
  };
}

export function getModeAccuracies(progress: ProgressState, bank?: BankId): ModeAccuracy[] {
  return PRACTICE_MODES.map((mode) => {
    const banks = bank ? [bank] : (Object.keys(progress.modeStats) as BankId[]);
    let correct = 0;
    let total = 0;
    for (const bankId of banks) {
      const stat = progress.modeStats[bankId]?.[mode];
      if (!stat) continue;
      correct += stat.correct;
      total += stat.total;
    }
    return {
      mode,
      name: MODE_INFO[mode].name,
      correct,
      total,
      accuracy: total > 0 ? percentage(correct, total) : null,
    };
  });
}

export function getOverview(
  entries: readonly Entry[],
  progress: ProgressState,
  today: Date = new Date(),
): OverviewStats {
  const collection = getCollectionStats(entries, progress);
  const answers = getAnswerSummary(progress);
  const todayAnswered = progress.dailyStats[toDateKey(today)]?.answered ?? 0;

  return {
    ...collection,
    ...answers,
    streak: calculateDayStreak(progress.practiceDays, today),
    todayAnswered,
    dailyGoal: DAILY_GOAL,
    totalSessions: progress.totalSessions,
  };
}

/** Entries that have been seen but are not yet mastered, weakest first. */
export function getReviewEntries(
  entries: readonly Entry[],
  progress: ProgressState,
  limit = 4,
): Entry[] {
  return entries
    .filter((entry) => getEntryStatus(progress.entries[entry.id]) === 'learning')
    .sort((a, b) => {
      const first = progress.entries[a.id];
      const second = progress.entries[b.id];
      if (!first || !second) return 0;
      if (first.level !== second.level) return first.level - second.level;
      const missedFirst = first.wrong - first.correct;
      const missedSecond = second.wrong - second.correct;
      if (missedFirst !== missedSecond) return missedSecond - missedFirst;
      return (first.lastPractisedAt ?? '').localeCompare(second.lastPractisedAt ?? '');
    })
    .slice(0, limit);
}

export function getFreshEntries(
  entries: readonly Entry[],
  progress: ProgressState,
  limit = 4,
): Entry[] {
  return entries
    .filter((entry) => getEntryStatus(progress.entries[entry.id]) === 'new')
    .slice(0, limit);
}

export function getEntryOfTheDay(
  entries: readonly Entry[],
  today: Date = new Date(),
): Entry | undefined {
  if (entries.length === 0) return undefined;
  return entries[Math.abs(daysSinceEpoch(today)) % entries.length];
}

export function getEntryAccuracy(progress: ProgressState['entries'][string] | undefined): number | null {
  if (!progress || progress.seen === 0) return null;
  return percentage(progress.correct, progress.seen);
}

export function getSessionAccuracy(correct: number, total: number): number {
  return total > 0 ? percentage(correct, total) : 0;
}

export function getScoreMessage(accuracy: number): { title: string; body: string } {
  if (accuracy === 100) {
    return { title: 'Perfect round!', body: 'Every single answer was spot on.' };
  }
  if (accuracy >= 80) {
    return { title: 'Outstanding work!', body: 'Your word bank is looking stronger.' };
  }
  if (accuracy >= 60) {
    return { title: 'Nice progress!', body: 'A little review will lock those entries in.' };
  }
  if (accuracy >= 40) {
    return { title: 'Good effort!', body: 'Mistakes are where the learning happens.' };
  }
  return { title: 'Keep going!', body: 'Try the round again and watch them stick.' };
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

/** Shows "<1" instead of a misleading 0 when a small non-zero share rounds down. */
export function formatSharePercent(percent: number, hasAny: boolean): string {
  return hasAny && percent === 0 ? '<1' : String(percent);
}
