import { describe, expect, it } from 'vitest';
import {
  applyAnswer,
  applySession,
  createEmptyProgress,
  getEntryStatus,
  loadProgress,
  saveProgress,
  sanitizeProgress,
  STORAGE_KEY,
  MAX_LEVEL,
  MAX_SESSIONS_STORED,
} from './progress';
import type { BankId, ProgressState } from '../types';

const NOW = new Date(2026, 11, 20, 10, 0, 0);

function answer(
  state: ProgressState,
  entryId: string,
  options: { bank?: BankId; mode?: 'en-zh' | 'zh-en' | 'spelling'; correct?: boolean; now?: Date } = {},
) {
  return applyAnswer(state, {
    entryId,
    bank: options.bank ?? 'units',
    mode: options.mode ?? 'en-zh',
    correct: options.correct ?? true,
    now: options.now ?? NOW,
  });
}

describe('progress reducers', () => {
  it('starts empty across all three banks', () => {
    const state = createEmptyProgress();
    expect(state.version).toBe(2);
    expect(state.entries).toEqual({});
    expect(state.modeStats.units['en-zh']).toEqual({ correct: 0, total: 0 });
    expect(state.modeStats.topics.spelling).toEqual({ correct: 0, total: 0 });
    expect(state.modeStats.roots['zh-en']).toEqual({ correct: 0, total: 0 });
    expect(state.totalSessions).toBe(0);
    expect(state.sessions).toEqual([]);
  });

  it('records a correct answer across entry, mode, daily, and streak data', () => {
    const empty = createEmptyProgress();
    const next = answer(empty, 'units:unit-01:able');

    expect(empty.entries).toEqual({});
    expect(next.entries['units:unit-01:able']).toMatchObject({
      level: 1,
      seen: 1,
      correct: 1,
      wrong: 0,
      correctStreak: 1,
      lastPractisedAt: NOW.toISOString(),
    });
    expect(next.modeStats.units['en-zh']).toEqual({ correct: 1, total: 1 });
    expect(next.modeStats.topics.spelling).toEqual({ correct: 0, total: 0 });
    expect(next.dailyStats['2026-12-20']).toEqual({ answered: 1, correct: 1 });
    expect(next.practiceDays).toEqual(['2026-12-20']);
    expect(next.totalSessions).toBe(0);
  });

  it('moves levels up and down, with mastery at level four', () => {
    let state = createEmptyProgress();
    for (let i = 0; i < 3; i += 1) state = answer(state, 'entry');
    expect(getEntryStatus(state.entries.entry)).toBe('learning');

    state = answer(state, 'entry');
    expect(state.entries.entry.level).toBe(4);
    expect(getEntryStatus(state.entries.entry)).toBe('mastered');

    state = answer(state, 'entry', { correct: false });
    expect(state.entries.entry).toMatchObject({ level: 3, seen: 5, correct: 4, wrong: 1, correctStreak: 0 });
    expect(getEntryStatus(state.entries.entry)).toBe('learning');
  });

  it('caps mastery and never drops below zero', () => {
    let state = createEmptyProgress();
    for (let i = 0; i < 10; i += 1) state = answer(state, 'entry');
    expect(state.entries.entry.level).toBe(MAX_LEVEL);
    expect(state.entries.entry.correctStreak).toBe(10);

    for (let i = 0; i < 10; i += 1) state = answer(state, 'entry', { correct: false });
    expect(state.entries.entry.level).toBe(0);
    expect(state.entries.entry.correctStreak).toBe(0);
  });

  it('counts practice days once and updates mode and daily totals', () => {
    let state = createEmptyProgress();
    state = answer(state, 'entry', { bank: 'topics', mode: 'spelling', correct: true });
    state = answer(state, 'entry', { bank: 'topics', mode: 'spelling', correct: false });
    state = answer(state, 'entry', {
      bank: 'roots',
      mode: 'zh-en',
      correct: true,
      now: new Date(2026, 11, 21, 9, 0, 0),
    });

    expect(state.practiceDays).toEqual(['2026-12-20', '2026-12-21']);
    expect(state.modeStats.topics.spelling).toEqual({ correct: 1, total: 2 });
    expect(state.modeStats.roots['zh-en']).toEqual({ correct: 1, total: 1 });
    expect(state.modeStats.units['en-zh']).toEqual({ correct: 0, total: 0 });
    expect(state.dailyStats['2026-12-20']).toEqual({ answered: 2, correct: 1 });
    expect(state.dailyStats['2026-12-21']).toEqual({ answered: 1, correct: 1 });
    expect(state.entries.entry.seen).toBe(3);
  });
});

describe('session history', () => {
  it('prepends sessions and keeps only the latest twenty', () => {
    let state = createEmptyProgress();
    const total = MAX_SESSIONS_STORED + 5;

    for (let index = 0; index < total; index += 1) {
      state = applySession(state, {
        bank: 'units',
        scopeId: 'ug',
        mode: 'mixed',
        correct: index,
        total: 10,
        completedAt: new Date(2026, 0, 1, 0, index).toISOString(),
      });
    }

    expect(state.totalSessions).toBe(total);
    expect(state.sessions).toHaveLength(MAX_SESSIONS_STORED);
    expect(state.sessions[0].correct).toBe(total - 1);
    expect(state.sessions.at(-1)?.correct).toBe(total - MAX_SESSIONS_STORED);
  });
});

describe('storage and sanitising', () => {
  it('clamps unexpected values and drops malformed records', () => {
    const state = sanitizeProgress({
      version: 2,
      entries: {
        good: { level: 99, seen: 5, correct: 4, wrong: 1, correctStreak: 3, lastPractisedAt: '2026-12-20T00:00:00.000Z' },
        negative: { level: -4, seen: -1, correct: 'no', wrong: 2, correctStreak: 0 },
        bad: 'not an object',
      },
      modeStats: {
        units: { 'en-zh': { correct: 5, total: 8 }, spelling: { correct: 1, total: 2 } },
        topics: { 'zh-en': { correct: 0, total: 0 } },
        roots: null,
      },
      dailyStats: {
        '2026-12-20': { answered: 4, correct: 3 },
        bad: 7,
      },
      practiceDays: ['2026-12-20', 12, null],
      sessions: [
        {
          completedAt: '2026-12-20T00:00:00.000Z',
          bank: 'units',
          scopeId: 'unit-01',
          mode: 'mixed',
          correct: 8,
          total: 10,
        },
        { completedAt: 'bad-date', bank: 'unknown-bank' },
      ],
      totalSessions: 3,
    });

    expect(state.entries.good.level).toBe(5);
    expect(state.entries.negative).toMatchObject({ level: 0, seen: 0, correct: 0, wrong: 2 });
    expect(state.entries.bad).toBeUndefined();
    expect(state.modeStats.units['en-zh']).toEqual({ correct: 5, total: 8 });
    expect(state.modeStats.units.spelling).toEqual({ correct: 1, total: 2 });
    expect(state.modeStats.roots['en-zh']).toEqual({ correct: 0, total: 0 });
    expect(state.dailyStats).toEqual({ '2026-12-20': { answered: 4, correct: 3 } });
    expect(state.practiceDays).toEqual(['2026-12-20']);
    expect(state.sessions).toHaveLength(1);
    expect(state.totalSessions).toBe(3);
  });

  it('rejects non-v2 data and missing values', () => {
    expect(sanitizeProgress(null)).toEqual(createEmptyProgress());
    expect(sanitizeProgress({ version: 1, entries: {} })).toEqual(createEmptyProgress());
    expect(sanitizeProgress({ version: 2 })).toEqual(createEmptyProgress());
  });

  it('round-trips through localStorage and survives corrupt data', () => {
    let state = createEmptyProgress();
    state = answer(state, 'units:unit-01:able', { bank: 'units', mode: 'spelling' });
    state = applySession(state, {
      bank: 'units',
      scopeId: 'unit-01',
      mode: 'mixed',
      correct: 1,
      total: 1,
      completedAt: NOW.toISOString(),
    });

    saveProgress(state);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')).toEqual(state);
    expect(loadProgress()).toEqual(state);

    window.localStorage.setItem(STORAGE_KEY, '{not-json');
    expect(loadProgress()).toEqual(createEmptyProgress());

    window.localStorage.removeItem(STORAGE_KEY);
    expect(loadProgress()).toEqual(createEmptyProgress());
  });
});
