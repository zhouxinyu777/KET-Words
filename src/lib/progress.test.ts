import { describe, expect, it } from 'vitest';
import type { EntryProgress } from '../types';
import { getEntryStatus } from './progress';

function row(seen: number, correctStreak: number, learned = correctStreak >= 2): EntryProgress {
  return {
    learned,
    correctStreak,
    seen,
    correct: Math.min(seen, correctStreak),
    wrong: Math.max(0, seen - correctStreak),
  };
}

describe('entry status mapping', () => {
  it('treats missing and unseen rows as new', () => {
    expect(getEntryStatus(undefined)).toBe('new');
    expect(getEntryStatus(row(0, 0))).toBe('new');
  });

  it('maps server progress rows to learning or learned', () => {
    expect(getEntryStatus(row(1, 1))).toBe('learning');
    expect(getEntryStatus(row(3, 2))).toBe('learned');
    // A learned row stays learned while the server reports it as such.
    expect(getEntryStatus(row(5, 4))).toBe('learned');
    expect(getEntryStatus({ ...row(2, 0), learned: false })).toBe('learning');
  });
});
