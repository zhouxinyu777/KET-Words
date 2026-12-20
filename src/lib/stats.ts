import { PRACTICE_MODES } from '../types';
import type { BankId, Entry, EntryProgress, PracticeMode, ProgressState } from '../types';
import { MODE_INFO } from './modes';
import { daysSinceEpoch } from './date';
import { getEntryStatus } from './progress';

export interface CollectionStats {
  totalEntries: number;
  newCount: number;
  learningCount: number;
  learnedCount: number;
  practised: number;
  practisedPercent: number;
  learnedPercent: number;
  learningPercent: number;
}

export interface AnswerSummary {
  totalAnswers: number;
  correctAnswers: number;
  accuracy: number | null;
}

export interface OverviewStats extends CollectionStats, AnswerSummary {
  todayAnswered: number;
  dailyGoal: number;
  testsCompleted: number;
  activeMistakes: number;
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

/** Counts NEW / LEARNING / LEARNED entries for any scope (all libraries or one bank/group). */
export function getCollectionStats(entries: readonly Entry[], progress: ProgressState): CollectionStats {
  let newCount = 0;
  let learningCount = 0;
  let learnedCount = 0;

  for (const entry of entries) {
    const status = getEntryStatus(progress.entries[entry.id]);
    if (status === 'new') newCount += 1;
    else if (status === 'learned') learnedCount += 1;
    else learningCount += 1;
  }

  const totalEntries = entries.length;
  const practised = learningCount + learnedCount;

  return {
    totalEntries,
    newCount,
    learningCount,
    learnedCount,
    practised,
    practisedPercent: percentage(practised, totalEntries),
    learnedPercent: percentage(learnedCount, totalEntries),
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

/** Overview for Home and the quiz metrics strip; all values come from server progress. */
export function getOverview(entries: readonly Entry[], progress: ProgressState): OverviewStats {
  const collection = getCollectionStats(entries, progress);
  const answers = getAnswerSummary(progress);

  return {
    ...collection,
    ...answers,
    todayAnswered: progress.summary.today.answered,
    dailyGoal: progress.summary.dailyGoal,
    testsCompleted: progress.summary.testsCompleted,
    activeMistakes: progress.summary.activeMistakes,
  };
}

export function getEntryOfTheDay(
  entries: readonly Entry[],
  today: Date = new Date(),
): Entry | undefined {
  if (entries.length === 0) return undefined;
  return entries[Math.abs(daysSinceEpoch(today)) % entries.length];
}

export function getEntryAccuracy(progress: EntryProgress | undefined): number | null {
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
