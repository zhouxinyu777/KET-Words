import { describe, expect, it } from 'vitest';
import type {
  BankModeStats,
  Entry,
  EntryProgress,
  ModeStat,
  PracticeMode,
  ProgressState,
} from '../types';
import { PRACTICE_MODES } from '../types';
import { daysSinceEpoch, formatSessionDate } from './date';
import {
  formatCount,
  formatSharePercent,
  getAnswerSummary,
  getCollectionStats,
  getEntryAccuracy,
  getEntryOfTheDay,
  getModeAccuracies,
  getOverview,
  getScoreMessage,
  getSessionAccuracy,
  percentage,
} from './stats';

const entries: Entry[] = [
  { id: 'e:a', bank: 'units', groupId: 'g', term: 'apple', variants: ['apple'], pos: ['n'], clue: '苹果' },
  { id: 'e:b', bank: 'units', groupId: 'g', term: 'banana', variants: ['banana'], pos: ['n'], clue: '香蕉' },
  { id: 'e:c', bank: 'units', groupId: 'g', term: 'orange', variants: ['orange'], pos: ['n'], clue: '橙' },
  { id: 'e:d', bank: 'units', groupId: 'g', term: 'pear', variants: ['pear'], pos: ['n'], clue: '梨' },
];

function emptyModes(): Record<PracticeMode, ModeStat> {
  return Object.fromEntries(PRACTICE_MODES.map((mode) => [mode, { correct: 0, total: 0 }])) as Record<
    PracticeMode,
    ModeStat
  >;
}

function emptyModeStats(): BankModeStats {
  return {
    units: emptyModes(),
    topics: emptyModes(),
    roots: emptyModes(),
  };
}

function emptyProgress(overrides: Partial<ProgressState> = {}): ProgressState {
  return {
    entries: {},
    summary: {
      totalEntries: entries.length,
      practised: 0,
      learned: 0,
      learning: 0,
      new: entries.length,
      totalAnswers: 0,
      correctAnswers: 0,
      accuracy: null,
      dailyGoal: 10,
      today: { date: '2026-12-20', answered: 0, correct: 0 },
      activeMistakes: 0,
      testsCompleted: 0,
    },
    modeStats: emptyModeStats(),
    dailyStats: [],
    sessions: [],
    ...overrides,
  };
}

function row(seen: number, correct: number, wrong: number, correctStreak: number): EntryProgress {
  return { learned: correctStreak >= 2, correctStreak, seen, correct, wrong };
}

describe('collection statistics', () => {
  it('counts new, learning, and learned entries from server progress rows', () => {
    expect(getCollectionStats(entries, emptyProgress())).toEqual({
      totalEntries: 4,
      newCount: 4,
      learningCount: 0,
      learnedCount: 0,
      practised: 0,
      practisedPercent: 0,
      learnedPercent: 0,
      learningPercent: 0,
    });

    const state = emptyProgress({
      entries: {
        'e:a': row(3, 3, 0, 2),
        'e:b': row(1, 1, 0, 1),
        'e:c': row(2, 1, 1, 0),
      },
    });

    expect(getCollectionStats(entries, state)).toEqual({
      totalEntries: 4,
      newCount: 1,
      learningCount: 2,
      learnedCount: 1,
      practised: 3,
      practisedPercent: 75,
      learnedPercent: 25,
      learningPercent: 50,
    });
  });
});

describe('answer and mode summaries', () => {
  it('sums across banks or for one bank', () => {
    const modeStats = emptyModeStats();
    modeStats.units['en-zh'] = { correct: 2, total: 3 };
    modeStats.units['zh-en'] = { correct: 1, total: 1 };
    modeStats.topics.spelling = { correct: 0, total: 1 };
    const state = emptyProgress({ modeStats });

    expect(getAnswerSummary(state)).toEqual({ totalAnswers: 5, correctAnswers: 3, accuracy: 60 });
    expect(getAnswerSummary(state, 'units')).toEqual({ totalAnswers: 4, correctAnswers: 3, accuracy: 75 });
    expect(getAnswerSummary(state, 'topics')).toEqual({ totalAnswers: 1, correctAnswers: 0, accuracy: 0 });
    expect(getAnswerSummary(state, 'roots')).toEqual({ totalAnswers: 0, correctAnswers: 0, accuracy: null });

    const modes = getModeAccuracies(state);
    expect(modes.find((mode) => mode.mode === 'en-zh')).toMatchObject({
      name: 'Meaning match',
      correct: 2,
      total: 3,
      accuracy: 67,
    });
    expect(modes.find((mode) => mode.mode === 'zh-en')).toMatchObject({
      correct: 1,
      total: 1,
      accuracy: 100,
    });
    expect(modes.find((mode) => mode.mode === 'spelling')).toMatchObject({
      correct: 0,
      total: 1,
      accuracy: 0,
    });
    expect(getModeAccuracies(state, 'roots').find((mode) => mode.mode === 'en-zh')).toMatchObject({
      correct: 0,
      total: 0,
      accuracy: null,
    });
  });

  it('reports per-entry accuracy only after an answer', () => {
    expect(getEntryAccuracy(undefined)).toBeNull();
    expect(getEntryAccuracy(row(0, 0, 0, 0))).toBeNull();
    expect(getEntryAccuracy(row(2, 1, 1, 0))).toBe(50);
    expect(getEntryAccuracy(row(3, 3, 0, 2))).toBe(100);
  });
});

describe('overview, word of the day, and score helpers', () => {
  it('combines collection, answer, daily, tests, and mistakes data from the server', () => {
    const modeStats = emptyModeStats();
    modeStats.units['en-zh'] = { correct: 2, total: 3 };
    const state = emptyProgress({
      entries: {
        'e:a': row(3, 3, 0, 2),
        'e:b': row(1, 1, 0, 1),
        'e:c': row(2, 1, 1, 0),
      },
      modeStats,
      summary: {
        ...emptyProgress().summary,
        today: { date: '2026-12-20', answered: 7, correct: 5 },
        dailyGoal: 10,
        testsCompleted: 4,
        activeMistakes: 2,
      },
    });

    const overview = getOverview(entries, state);
    expect(overview).toMatchObject({
      totalEntries: 4,
      practised: 3,
      newCount: 1,
      learningCount: 2,
      learnedCount: 1,
      totalAnswers: 3,
      correctAnswers: 2,
      accuracy: 67,
      todayAnswered: 7,
      dailyGoal: 10,
      testsCompleted: 4,
      activeMistakes: 2,
    });
  });

  it('chooses a stable entry of the day', () => {
    const first = getEntryOfTheDay(entries, new Date(2026, 11, 20, 8));
    const sameDay = getEntryOfTheDay(entries, new Date(2026, 11, 20, 22));
    const nextDay = getEntryOfTheDay(entries, new Date(2026, 11, 21, 8));

    expect(first).toBe(sameDay);
    expect(first).toBeDefined();
    expect(nextDay).not.toBe(first);
    expect(getEntryOfTheDay([], new Date(2026, 11, 20))).toBeUndefined();
    expect(daysSinceEpoch(new Date(2026, 11, 20))).toBe(
      Math.floor(Date.UTC(2026, 11, 20) / 86_400_000),
    );
  });

  it('calculates percentages and grades a round', () => {
    expect(percentage(1, 2)).toBe(50);
    expect(percentage(1, 0)).toBe(0);
    expect(getSessionAccuracy(7, 10)).toBe(70);
    expect(getSessionAccuracy(0, 0)).toBe(0);
    expect(getScoreMessage(100).title).toBe('Perfect round!');
    expect(getScoreMessage(80).title).toBe('Outstanding work!');
    expect(getScoreMessage(60).title).toBe('Nice progress!');
    expect(getScoreMessage(40).title).toBe('Good effort!');
    expect(getScoreMessage(0).title).toBe('Keep going!');
    expect(formatCount(2843)).toBe('2,843');
    expect(formatSharePercent(0, false)).toBe('0');
    expect(formatSharePercent(0, true)).toBe('<1');
    expect(formatSharePercent(14, true)).toBe('14');
  });

  it('formats recent session dates relative to the local day', () => {
    const today = new Date(2026, 11, 20, 12);
    expect(formatSessionDate(new Date(2026, 11, 20, 9).toISOString(), today)).toBe('Today');
    expect(formatSessionDate(new Date(2026, 11, 19, 23).toISOString(), today)).toBe('Yesterday');
    expect(formatSessionDate('not-a-date', today)).toBe('Recently');
  });
});
