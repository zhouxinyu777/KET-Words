import { describe, expect, it } from 'vitest';
import type { Entry } from '../types';
import { addDays, calculateDayStreak, toDateKey } from './date';
import {
  applyAnswer,
  applySession,
  createEmptyProgress,
  getEntryStatus,
} from './progress';
import {
  DAILY_GOAL,
  formatCount,
  formatSharePercent,
  getAnswerSummary,
  getCollectionStats,
  getEntryAccuracy,
  getEntryOfTheDay,
  getModeAccuracies,
  getOverview,
  getReviewEntries,
  getScoreMessage,
  getSessionAccuracy,
} from './stats';

const entries: Entry[] = [
  { id: 'e:a', bank: 'units', groupId: 'g', term: 'apple', variants: ['apple'], pos: ['n'], clue: '苹果' },
  { id: 'e:b', bank: 'units', groupId: 'g', term: 'banana', variants: ['banana'], pos: ['n'], clue: '香蕉' },
  { id: 'e:c', bank: 'units', groupId: 'g', term: 'orange', variants: ['orange'], pos: ['n'], clue: '橙' },
  { id: 'e:d', bank: 'units', groupId: 'g', term: 'pear', variants: ['pear'], pos: ['n'], clue: '梨' },
];

function progressWithLevels(levels: Record<string, number>) {
  let state = createEmptyProgress();
  for (const [entryId, target] of Object.entries(levels)) {
    for (let level = 0; level < target; level += 1) {
      state = applyAnswer(state, {
        entryId,
        bank: 'units',
        mode: 'en-zh',
        correct: true,
        now: new Date(2026, 11, 20, 9, level),
      });
    }
  }
  return state;
}

describe('date helpers', () => {
  it('uses local calendar dates', () => {
    expect(toDateKey(new Date(2026, 11, 20, 23, 59))).toBe('2026-12-20');
    expect(toDateKey(new Date(2026, 0, 2, 0, 1))).toBe('2026-01-02');
    expect(toDateKey(addDays(new Date(2026, 11, 31), 1))).toBe('2027-01-01');
  });

  it('counts a streak ending today', () => {
    const today = new Date(2026, 11, 20);
    expect(calculateDayStreak(['2026-12-20', '2026-12-19', '2026-12-18'], today)).toBe(3);
  });

  it('keeps the streak alive until the end of the next day', () => {
    const today = new Date(2026, 11, 20);
    expect(calculateDayStreak(['2026-12-19', '2026-12-18'], today)).toBe(2);
    // With neither today nor yesterday present, the chain has already broken.
    expect(calculateDayStreak(['2026-12-18'], today)).toBe(0);
    expect(calculateDayStreak([], today)).toBe(0);
  });
});

describe('collection statistics', () => {
  it('counts new, learning, and mastered entries', () => {
    expect(getCollectionStats(entries, createEmptyProgress())).toEqual({
      totalEntries: 4,
      newCount: 4,
      learningCount: 0,
      masteredCount: 0,
      explored: 0,
      exploredPercent: 0,
      masteredPercent: 0,
      learningPercent: 0,
    });

    const state = progressWithLevels({ 'e:a': 4, 'e:b': 1, 'e:c': 1 });
    state.entries['e:c'] = { ...state.entries['e:c'], level: 2 };
    const stats = getCollectionStats(entries, state);

    expect(stats).toMatchObject({
      newCount: 1,
      learningCount: 2,
      masteredCount: 1,
      explored: 3,
      exploredPercent: 75,
      masteredPercent: 25,
      learningPercent: 50,
    });
    expect(getEntryStatus(state.entries['e:a'])).toBe('mastered');
  });
});

describe('answer and mode summaries', () => {
  it('sums across banks or for one bank', () => {
    let state = createEmptyProgress();
    const add = (bank: 'units' | 'topics' | 'roots', correct: boolean, mode: 'en-zh' | 'zh-en' | 'spelling') => {
      state = applyAnswer(state, {
        entryId: `${bank}:${mode}`,
        bank,
        mode,
        correct,
        now: new Date(2026, 11, 20, 10),
      });
    };
    add('units', true, 'en-zh');
    add('units', true, 'spelling');
    add('units', false, 'en-zh');
    add('topics', false, 'zh-en');

    expect(getAnswerSummary(state)).toEqual({ totalAnswers: 4, correctAnswers: 2, accuracy: 50 });
    expect(getAnswerSummary(state, 'units')).toEqual({ totalAnswers: 3, correctAnswers: 2, accuracy: 67 });
    expect(getAnswerSummary(state, 'topics')).toEqual({ totalAnswers: 1, correctAnswers: 0, accuracy: 0 });
    expect(getAnswerSummary(state, 'roots')).toEqual({ totalAnswers: 0, correctAnswers: 0, accuracy: null });

    const modes = getModeAccuracies(state);
    expect(modes.find((mode) => mode.mode === 'en-zh')).toMatchObject({
      name: 'Meaning match',
      correct: 1,
      total: 2,
      accuracy: 50,
    });
    expect(modes.find((mode) => mode.mode === 'spelling')).toMatchObject({
      correct: 1,
      total: 1,
      accuracy: 100,
    });
    expect(getModeAccuracies(state, 'topics').find((mode) => mode.mode === 'zh-en')).toMatchObject({
      correct: 0,
      total: 1,
      accuracy: 0,
    });
  });

  it('reports per-entry accuracy only after an answer', () => {
    let state = createEmptyProgress();
    expect(getEntryAccuracy(state.entries['e:a'])).toBeNull();
    state = applyAnswer(state, {
      entryId: 'e:a',
      bank: 'units',
      mode: 'spelling',
      correct: true,
      now: new Date(2026, 11, 20, 10),
    });
    state = applyAnswer(state, {
      entryId: 'e:a',
      bank: 'units',
      mode: 'spelling',
      correct: false,
      now: new Date(2026, 11, 20, 11),
    });
    expect(getEntryAccuracy(state.entries['e:a'])).toBe(50);
  });
});

describe('overview and review lists', () => {
  it('combines collection, answer, daily, and streak data', () => {
    let state = createEmptyProgress();
    const today = new Date(2026, 11, 20, 12);
    state = applyAnswer(state, {
      entryId: 'e:a',
      bank: 'units',
      mode: 'en-zh',
      correct: true,
      now: today,
    });
    state = applyAnswer(state, {
      entryId: 'e:a',
      bank: 'units',
      mode: 'en-zh',
      correct: true,
      now: new Date(2026, 11, 19, 12),
    });
    state = applyAnswer(state, {
      entryId: 'e:b',
      bank: 'topics',
      mode: 'zh-en',
      correct: false,
      now: today,
    });
    state = applySession(state, {
      bank: 'units',
      scopeId: 'all',
      mode: 'mixed',
      correct: 1,
      total: 2,
      completedAt: today.toISOString(),
    });

    const overview = getOverview(entries, state, today);
    expect(overview).toMatchObject({
      totalEntries: 4,
      explored: 2,
      totalAnswers: 3,
      correctAnswers: 2,
      accuracy: 67,
      todayAnswered: 2,
      dailyGoal: DAILY_GOAL,
      streak: 2,
      totalSessions: 1,
    });
  });

  it('finds seen but unmastered entries, weakest first', () => {
    const state = progressWithLevels({ 'e:a': 3, 'e:b': 1, 'e:c': 4 });
    // e:a has more wrong answers, which should push it ahead of e:b at the same level.
    state.entries['e:a'] = { ...state.entries['e:a'], level: 1, wrong: 4 };
    const review = getReviewEntries(entries, state);

    expect(review.map((entry) => entry.id)).toEqual(['e:a', 'e:b']);
    expect(getReviewEntries(entries, state, 1).map((entry) => entry.id)).toEqual(['e:a']);
  });

  it('returns all unmastered entries when many exist', () => {
    const state = progressWithLevels({ 'e:a': 2, 'e:b': 1, 'e:c': 3 });
    expect(getReviewEntries(entries, state, 10)).toHaveLength(3);
    expect(getReviewEntries(entries, createEmptyProgress())).toEqual([]);
  });

  it('chooses a stable entry of the day', () => {
    const first = getEntryOfTheDay(entries, new Date(2026, 11, 20, 8));
    const sameDay = getEntryOfTheDay(entries, new Date(2026, 11, 20, 22));
    const nextDay = getEntryOfTheDay(entries, new Date(2026, 11, 21, 8));

    expect(first).toBe(sameDay);
    expect(first).toBeDefined();
    expect(nextDay).not.toBe(first);
    expect(getEntryOfTheDay([], new Date(2026, 11, 20))).toBeUndefined();
  });
});

describe('score helpers', () => {
  it('calculates percentages and grades a round', () => {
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
});
