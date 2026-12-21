import { describe, expect, it } from 'vitest';
import type { Entry, EntryProgress, ProgressState } from '../types';
import { getCollectionStats } from './stats';
import { getGardenProgress, isFullBloom, shouldCelebrateCombo } from './garden';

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
    });
  });
});

describe('10-answer combo celebration cadence', () => {
  it('fires when a run first reaches 10 and not before', () => {
    expect(
      shouldCelebrateCombo({ combo: 9, bestCombo: 9, alreadyCelebrated: false }),
    ).toBe(false);
    expect(
      shouldCelebrateCombo({ combo: 10, bestCombo: 9, alreadyCelebrated: false }),
    ).toBe(true);
    expect(
      shouldCelebrateCombo({ combo: 11, bestCombo: 9, alreadyCelebrated: false }),
    ).toBe(true);
  });

  it('never fires again once this round has celebrated', () => {
    expect(
      shouldCelebrateCombo({ combo: 10, bestCombo: 9, alreadyCelebrated: true }),
    ).toBe(false);
    expect(
      shouldCelebrateCombo({ combo: 10, bestCombo: 0, alreadyCelebrated: true }),
    ).toBe(false);
  });

  it('does not fire when the streak has already reached 10 earlier in the round', () => {
    // e.g. the round already hit 10, broke the streak with a wrong answer, and
    // climbed back to 10 later: bestCombo remembers the earlier run.
    expect(
      shouldCelebrateCombo({ combo: 10, bestCombo: 12, alreadyCelebrated: false }),
    ).toBe(false);
    expect(
      shouldCelebrateCombo({ combo: 10, bestCombo: 10, alreadyCelebrated: false }),
    ).toBe(false);
    expect(
      shouldCelebrateCombo({ combo: 9, bestCombo: 10, alreadyCelebrated: false }),
    ).toBe(false);
  });

  it('does not fire on a wrong answer or below the milestone', () => {
    expect(
      shouldCelebrateCombo({ combo: 0, bestCombo: 9, alreadyCelebrated: false }),
    ).toBe(false);
    expect(
      shouldCelebrateCombo({ combo: 5, bestCombo: 4, alreadyCelebrated: false }),
    ).toBe(false);
  });
});