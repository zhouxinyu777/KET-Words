import { describe, expect, it } from 'vitest';
import {
  GROUP_SESSION_COUNTS,
  SESSION_COUNTS,
  parseSessionCount,
} from './modes';

describe('Quick Test count constants', () => {
  it('offers 10/20/30/50 for whole-library tests and 10/20/30 for group tests', () => {
    expect(SESSION_COUNTS).toEqual([10, 20, 30, 50]);
    expect(GROUP_SESSION_COUNTS).toEqual([10, 20, 30]);
    // The group options are a subset of the whole-library allow-list.
    for (const count of GROUP_SESSION_COUNTS) {
      expect(SESSION_COUNTS).toContain(count);
    }
  });

  it('parses every offered count, keeps "all", and falls back to 10', () => {
    for (const count of SESSION_COUNTS) {
      expect(parseSessionCount(String(count))).toBe(count);
    }
    expect(parseSessionCount('all')).toBe('all');
    expect(parseSessionCount('25')).toBe(10);
    expect(parseSessionCount('40')).toBe(10);
    expect(parseSessionCount('51')).toBe(10);
    expect(parseSessionCount(null)).toBe(10);
  });
});
