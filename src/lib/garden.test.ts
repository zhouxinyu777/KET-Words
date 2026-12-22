import { describe, expect, it } from 'vitest';
import type { Entry, EntryProgress, ProgressState } from '../types';
import { getCollectionStats } from './stats';
import { getGardenProgress, isFullBloom, isSprouting, shouldCelebrateCombo } from './garden';

const entries: Entry[] = [
  { id: 'e:a', bank: 'units', groupId: 'g', term: 'apple', variants: ['apple'], pos: ['n'], clue: '苹果' },
  { id: 'e:b', bank: 'units', groupId: 'g', term: 'banana', variants: ['banana'], pos: ['n'], clue: '香蕉' },
  { id: 'e:c', bank: 'units', groupId: 'g', term: 'orange', variants: ['orange'], pos: ['n'], clue: '橙' },
  { id: 'e:d', bank: 'units', groupId: 'g', term: 'pear', variants: ['pear'], pos: ['n'], clue: '梨' },
];

function row(seen: number, correctStreak: number): EntryProgress {
  const learned = correctStreak >= 2;
  return {
    learned,
    status: learned ? 'learned' : 'learning',
    correctStreak,
    seen,
    correct: seen,
    wrong: 0,
  };
}

function progressWith(rows: Record<string, EntryProgress>): ProgressState {
  return { entries: rows } as ProgressState;
}

describe('garden garland progress', () => {
  it('is dormant at 0% explored (seen > 0)', () => {
    const stats = getCollectionStats(entries, progressWith({}));
    expect(getGardenProgress(stats)).toEqual({
      explored: 0,
      total: 4,
      learned: 0,
      percent: 0,
      state: 'dormant',
      fullBloom: false,
      sprouting: false,
    });
  });

  it('maps partial explored / total to a partial vine', () => {
    const stats = getCollectionStats(
      entries,
      progressWith({ 'e:a': row(1, 0), 'e:b': row(3, 1) }),
    );
    expect(getGardenProgress(stats)).toEqual({
      explored: 2,
      total: 4,
      learned: 0,
      percent: 50,
      state: 'growing',
      fullBloom: false,
      sprouting: false,
    });
  });

  it('rounds fractional progress to one decimal and still completes the loop', () => {
    const threeEntries = entries.slice(0, 3);
    const oneOfThree = getCollectionStats(
      threeEntries,
      progressWith({ 'e:a': row(1, 0) }),
    );
    expect(getGardenProgress(oneOfThree).percent).toBe(33.3);
    expect(getGardenProgress(oneOfThree).state).toBe('growing');

    const allThree = getCollectionStats(
      threeEntries,
      progressWith({ 'e:a': row(1, 0), 'e:b': row(1, 0), 'e:c': row(1, 0) }),
    );
    expect(getGardenProgress(allThree)).toMatchObject({
      explored: 3,
      total: 3,
      percent: 100,
      state: 'complete',
      fullBloom: false,
      sprouting: true,
    });
  });

  it('keeps an empty group dormant instead of treating it as complete or full bloom', () => {
    const empty: Entry[] = [];
    expect(getGardenProgress(getCollectionStats(empty, progressWith({})))).toEqual({
      explored: 0,
      total: 0,
      learned: 0,
      percent: 0,
      state: 'dormant',
      fullBloom: false,
      sprouting: false,
    });
  });

  it('caps malformed counts at the group total', () => {
    expect(
      getGardenProgress({ practised: 9, totalEntries: 4, learnedCount: 4 }),
    ).toEqual({
      explored: 4,
      total: 4,
      learned: 4,
      percent: 100,
      state: 'complete',
      fullBloom: true,
      sprouting: false,
    });
  });
});

describe('full-bloom detection', () => {
  it('requires every entry to be learned in a non-empty group', () => {
    expect(isFullBloom({ totalEntries: 4, learnedCount: 4 })).toBe(true);
    expect(isFullBloom({ totalEntries: 4, learnedCount: 3 })).toBe(false);
    expect(isFullBloom({ totalEntries: 4, learnedCount: 0 })).toBe(false);
    expect(isFullBloom({ totalEntries: 0, learnedCount: 0 })).toBe(false);
  });

  it('is true only for the fully learned group, not for fully explored or partial groups', () => {
    const allLearned = getCollectionStats(
      entries,
      progressWith({
        'e:a': row(2, 2),
        'e:b': row(2, 2),
        'e:c': row(2, 2),
        'e:d': row(2, 2),
      }),
    );
    expect(getGardenProgress(allLearned).fullBloom).toBe(true);

    const allExploredNotLearned = getCollectionStats(
      entries,
      progressWith({
        'e:a': row(1, 1),
        'e:b': row(1, 1),
        'e:c': row(1, 1),
        'e:d': row(1, 1),
      }),
    );
    expect(getGardenProgress(allExploredNotLearned)).toMatchObject({
      percent: 100,
      state: 'complete',
      fullBloom: false,
      sprouting: true,
    });

    const partiallyLearned = getCollectionStats(
      entries,
      progressWith({
        'e:a': row(2, 2),
        'e:b': row(2, 2),
        'e:c': row(2, 2),
        'e:d': row(1, 0),
      }),
    );
    expect(getGardenProgress(partiallyLearned)).toMatchObject({
      explored: 4,
      learned: 3,
      percent: 100,
      fullBloom: false,
      sprouting: true,
    });

    const halfExplored = getCollectionStats(
      entries,
      progressWith({ 'e:a': row(1, 0), 'e:b': row(1, 0) }),
    );
    expect(getGardenProgress(halfExplored)).toMatchObject({
      explored: 2,
      learned: 0,
      fullBloom: false,
      sprouting: false,
    });
  });
});

describe('sprouting stage', () => {
  it('needs every entry explored but not all learned', () => {
    expect(isSprouting({ practiced: 4, totalEntries: 4, learnedCount: 0 })).toBe(true);
    expect(isSprouting({ practiced: 4, totalEntries: 4, learnedCount: 3 })).toBe(true);
    expect(isSprouting({ practiced: 4, totalEntries: 4, learnedCount: 4 })).toBe(false);
    expect(isSprouting({ practiced: 3, totalEntries: 4, learnedCount: 3 })).toBe(false);
    expect(isSprouting({ practiced: 0, totalEntries: 0, learnedCount: 0 })).toBe(false);
    expect(isSprouting({ practiced: 9, totalEntries: 4, learnedCount: 4 })).toBe(false);
  });

  it('full bloom and sprouting never both apply', () => {
    const allLearned = getGardenProgress({
      practised: 4,
      totalEntries: 4,
      learnedCount: 4,
    });
    expect(allLearned.fullBloom).toBe(true);
    expect(allLearned.sprouting).toBe(false);

    const allExplored = getGardenProgress({
      practised: 4,
      totalEntries: 4,
      learnedCount: 2,
    });
    expect(allExplored.fullBloom).toBe(false);
    expect(allExplored.sprouting).toBe(true);
  });
});

describe('combo celebration cadence (every 10)', () => {
  it('fires at every positive multiple of 10 and nowhere else', () => {
    for (const combo of [1, 5, 9, 11, 15, 19, 21, 29, 31]) {
      expect(shouldCelebrateCombo({ combo })).toBe(false);
    }
    for (const combo of [10, 20, 30, 40, 50]) {
      expect(shouldCelebrateCombo({ combo })).toBe(true);
    }
  });

  it('honours a custom milestone and rejects zero or negative runs', () => {
    expect(shouldCelebrateCombo({ combo: 15, milestone: 5 })).toBe(true);
    expect(shouldCelebrateCombo({ combo: 15, milestone: 10 })).toBe(false);
    expect(shouldCelebrateCombo({ combo: 0 })).toBe(false);
    expect(shouldCelebrateCombo({ combo: -10 })).toBe(false);
  });

  it('fires once for each milestone within the same streak', () => {
    const celebrated = new Set<number>();
    for (const combo of [10, 10, 20, 20, 30]) {
      if (shouldCelebrateCombo({ combo, celebrated })) celebrated.add(combo);
    }
    expect([...celebrated]).toEqual([10, 20, 30]);
  });

  it('lets a new streak celebrate 10 again after the set is cleared on a wrong answer', () => {
    const celebrated = new Set<number>();
    expect(shouldCelebrateCombo({ combo: 10, celebrated })).toBe(true);
    celebrated.add(10);
    expect(shouldCelebrateCombo({ combo: 10, celebrated })).toBe(false);

    // A wrong answer breaks the streak: the quiz clears the set of milestones.
    celebrated.clear();
    expect(shouldCelebrateCombo({ combo: 10, celebrated })).toBe(true);
    expect(shouldCelebrateCombo({ combo: 20, celebrated })).toBe(true);
  });
});