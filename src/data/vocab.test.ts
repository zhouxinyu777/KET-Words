import { describe, expect, it } from 'vitest';
import { GENERATED_VOCAB } from './generated';
import type { LibrarySummary } from '../lib/api';
import type { BankId, SessionRecord } from '../types';
import { buildVocabStore, resolveSessionEntries, VocabStore } from '../lib/vocab';

const store = new VocabStore(GENERATED_VOCAB);
const BANK_IDS: BankId[] = ['units', 'topics', 'roots'];

const BANK_GROUPS = store.bankGroups;
const BANK_ENTRIES = store.bankEntries;
const BANK_GROUP_INFO = store.groupInfo;
const ALL_ENTRIES = store.allEntries;

function entryByTerm(bank: BankId, term: string) {
  return BANK_ENTRIES[bank].find((entry) => entry.term === term);
}

describe('generated vocabulary dataset (seed source)', () => {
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

describe('VocabStore built from API payloads', () => {
  const unitsSummary: LibrarySummary = {
    id: 'units',
    title: 'Unit Words',
    titleZh: '单元词汇',
    description: 'API description',
    order: 1,
    groupCount: 30,
    entryCount: 1_486,
  };
  const countByGroup = new Map<string, number>();
  for (const entry of GENERATED_VOCAB.units.entries) {
    countByGroup.set(entry.groupId, (countByGroup.get(entry.groupId) ?? 0) + 1);
  }
  const apiStore = buildVocabStore(
    [unitsSummary],
    [
      {
        library: unitsSummary,
        groups: GENERATED_VOCAB.units.groups.map((group) => ({
          id: group.id,
          order: group.order,
          title: group.title,
          titleZh: group.titleZh ?? null,
          entryCount: countByGroup.get(group.id) ?? 0,
        })),
        entries: GENERATED_VOCAB.units.entries,
      },
    ],
  );

  it('indexes groups and entries from the API responses', () => {
    expect(apiStore.bankEntries.units).toHaveLength(1_486);
    expect(apiStore.bankGroups.units).toHaveLength(30);
    // Libraries that were not returned by the API stay empty instead of crashing.
    expect(apiStore.bankEntries.topics).toEqual([]);
    expect(apiStore.bankEntries.roots).toEqual([]);
    expect(apiStore.allEntries).toHaveLength(1_486);

    const unitOne = apiStore.getGroupInfo('units', 'unit-01');
    expect(unitOne?.entries.length).toBeGreaterThan(0);
    expect(unitOne?.titleZh).toBeUndefined();
    expect(apiStore.getScopeEntries('units', 'all')).toHaveLength(1_486);
    expect(apiStore.getScopeEntries('units', 'unit-01')).toBe(unitOne?.entries);
    expect(apiStore.getScopeEntries('units', 'does-not-exist')).toEqual([]);
    expect(apiStore.getScopeLabel('units', 'all')).toBe('All units');
    expect(apiStore.getScopeLabel('units', 'unit-01')).toBe('Unit 01');
    expect(apiStore.getEntry('units:unit-01:able')?.term).toBe('able');
    expect(apiStore.getEntry('missing')).toBeUndefined();
  });

  it('resolves session entries in planned order and labels sessions', () => {
    const ids = ['units:unit-01:about', 'units:unit-01:able', 'missing:id'];
    expect(resolveSessionEntries(apiStore, ids).map((entry) => entry.id)).toEqual([
      'units:unit-01:about',
      'units:unit-01:able',
    ]);

    const base = {
      id: 's1',
      plannedCount: 10,
      entryIds: [],
      status: 'completed' as const,
      correct: 8,
      total: 10,
      startedAt: '2026-12-20T10:00:00.000Z',
      completedAt: '2026-12-20T10:05:00.000Z',
    };
    const librarySession: SessionRecord = {
      ...base,
      libraryId: 'units',
      scopeType: 'library',
      scopeId: 'all',
      groupId: null,
      mode: 'mixed',
    };
    const groupSession: SessionRecord = {
      ...base,
      libraryId: 'units',
      scopeType: 'group',
      scopeId: 'unit-01',
      groupId: 'unit-01',
      mode: 'en-zh',
    };
    const mistakesSession: SessionRecord = {
      ...base,
      libraryId: null,
      scopeType: 'mistakes',
      scopeId: 'mistakes',
      groupId: null,
      mode: 'spelling',
    };
    const allLibrariesSession: SessionRecord = {
      ...base,
      libraryId: null,
      scopeType: 'libraries',
      scopeId: 'all',
      groupId: null,
      mode: 'en-zh',
    };

    expect(apiStore.getSessionScopeLabel(librarySession)).toBe('All units');
    expect(apiStore.getSessionScopeLabel(groupSession)).toBe('Unit 01');
    expect(apiStore.getSessionScopeLabel(mistakesSession)).toBe('Mistakes re-test');
    expect(apiStore.getSessionScopeLabel(allLibrariesSession)).toBe('All libraries');
  });
});
