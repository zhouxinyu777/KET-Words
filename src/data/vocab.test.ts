import { describe, expect, it } from 'vitest';
import {
  ALL_ENTRIES,
  BANK_ENTRIES,
  BANK_GROUP_INFO,
  BANK_GROUPS,
} from '../lib/vocab';
import type { BankId } from '../types';

const BANK_IDS: BankId[] = ['units', 'topics', 'roots'];

function entryByTerm(bank: BankId, term: string) {
  return BANK_ENTRIES[bank].find((entry) => entry.term === term);
}

describe('generated vocabulary dataset', () => {
  it('contains the expected three sections and totals', () => {
    expect(BANK_GROUPS.units).toHaveLength(30);
    expect(BANK_GROUPS.topics).toHaveLength(43);
    expect(BANK_GROUPS.roots).toHaveLength(3);

    expect(BANK_ENTRIES.units).toHaveLength(1_486);
    expect(BANK_ENTRIES.topics).toHaveLength(1_253);
    expect(BANK_ENTRIES.roots).toHaveLength(104);
    expect(ALL_ENTRIES).toHaveLength(2_843);
  });

  it('gives every entry a unique id, a non-empty meaning, and variants containing its display term', () => {
    const ids = new Set(ALL_ENTRIES.map((entry) => entry.id));
    expect(ids.size).toBe(ALL_ENTRIES.length);

    for (const entry of ALL_ENTRIES) {
      expect(entry.term.trim().length).toBeGreaterThan(0);
      expect(entry.clue.trim().length).toBeGreaterThan(0);
      expect(entry.variants).toContain(entry.term);
      expect(entry.variants.every((variant) => variant.trim().length > 0)).toBe(true);
      expect(entry.id.startsWith(`${entry.bank}:${entry.groupId}:`)).toBe(true);
    }
  });

  it('populates every group and gives each group enough entries for a quiz', () => {
    for (const bank of BANK_IDS) {
      for (const group of BANK_GROUP_INFO[bank]) {
        expect(group.entries.length).toBeGreaterThanOrEqual(4);
        expect(group.entries.every((entry) => entry.bank === bank)).toBe(true);
        expect(group.entries.every((entry) => entry.groupId === group.id)).toBe(true);
      }
    }
  });

  it('keeps the same spelling as separate entries when the meaning changes', () => {
    const missEntries = BANK_ENTRIES.units.filter((entry) => entry.term.toLowerCase() === 'miss');
    expect(missEntries).toHaveLength(2);
    expect(new Set(missEntries.map((entry) => entry.id)).size).toBe(2);
    expect(new Set(missEntries.map((entry) => entry.clue)).size).toBe(2);

    const turkeyEntries = BANK_ENTRIES.topics.filter(
      (entry) => entry.term.toLowerCase() === 'turkey',
    );
    expect(turkeyEntries).toHaveLength(3);
    expect(new Set(turkeyEntries.map((entry) => entry.groupId)).size).toBe(3);
  });

  it('parses leading part-of-speech labels without losing the Chinese clue', () => {
    const above = entryByTerm('units', 'above');
    expect(above?.pos).toEqual(['prep', 'adv']);
    expect(above?.clue).toBe('在上面');

    const fries = entryByTerm('topics', 'French fries');
    expect(fries?.pos).toEqual([]);
    expect(fries?.clue).toBe('（美式英语）炸薯条');

    const roots = BANK_ENTRIES.roots;
    expect(roots.every((entry) => entry.pos.length === 0)).toBe(true);
  });

  it('expands slash, comma, and parenthetical variants for spelling', () => {
    expect(entryByTerm('units', 'advertisement/ad')?.variants).toEqual(
      expect.arrayContaining(['advertisement/ad', 'advertisement', 'ad']),
    );
    expect(entryByTerm('topics', 'classical/pop/rock music')?.variants).toEqual(
      expect.arrayContaining(['classical music', 'pop music', 'rock music']),
    );
    expect(entryByTerm('topics', 'get/keep fit')?.variants).toEqual(
      expect.arrayContaining(['get fit', 'keep fit']),
    );
    expect(entryByTerm('topics', 'grand(d)ad')?.variants).toEqual(
      expect.arrayContaining(['granddad', 'grandad']),
    );
    expect(entryByTerm('topics', 'PC (personal computer)')?.variants).toEqual(
      expect.arrayContaining(['PC', 'personal computer']),
    );
    expect(entryByTerm('roots', 'e-, ex-')?.variants).toEqual(
      expect.arrayContaining(['e-, ex-', 'e-', 'ex-']),
    );
    expect(entryByTerm('roots', 'mechan/mach')?.variants).toEqual(
      expect.arrayContaining(['mechan', 'mach']),
    );
  });

  it('keeps the three root groups distinct and named', () => {
    expect(BANK_GROUPS.roots.map((group) => group.title)).toEqual(['Prefixes', 'Roots', 'Suffixes']);
    expect(BANK_GROUPS.roots.map((group) => group.titleZh)).toEqual(['前缀', '词根', '后缀']);

    expect(BANK_GROUP_INFO.units.every((group) => /^Unit \d{2}$/.test(group.title))).toBe(true);
    expect(BANK_GROUP_INFO.topics.every((group) => Boolean(group.title && group.titleZh))).toBe(true);
  });
});
