import { BANK_IDS } from '../types';
import type { BankId, Entry, VocabData, VocabGroup } from '../types';
import { GENERATED_VOCAB } from '../data/generated';
import { BANK_META } from './banks';

export const VOCAB: VocabData = GENERATED_VOCAB;

export const BANK_ENTRIES: Record<BankId, readonly Entry[]> = {
  units: VOCAB.units.entries,
  topics: VOCAB.topics.entries,
  roots: VOCAB.roots.entries,
};

export const BANK_GROUPS: Record<BankId, readonly VocabGroup[]> = {
  units: VOCAB.units.groups,
  topics: VOCAB.topics.groups,
  roots: VOCAB.roots.groups,
};

export interface GroupInfo extends VocabGroup {
  entries: Entry[];
}

function buildGroupInfo(): Record<BankId, GroupInfo[]> {
  const result = {} as Record<BankId, GroupInfo[]>;

  for (const bank of BANK_IDS) {
    const byGroup = new Map<string, Entry[]>();
    for (const group of BANK_GROUPS[bank]) byGroup.set(group.id, []);
    for (const entry of BANK_ENTRIES[bank]) {
      const list = byGroup.get(entry.groupId);
      if (list) list.push(entry);
    }

    result[bank] = BANK_GROUPS[bank].map((group) => ({
      ...group,
      entries: byGroup.get(group.id) ?? [],
    }));
  }

  return result;
}

export const BANK_GROUP_INFO: Record<BankId, GroupInfo[]> = buildGroupInfo();

export const ALL_ENTRIES: readonly Entry[] = BANK_IDS.flatMap((bank) => BANK_ENTRIES[bank]);

export const ENTRY_BY_ID: ReadonlyMap<string, Entry> = new Map(
  ALL_ENTRIES.map((entry) => [entry.id, entry]),
);

const GROUP_INFO_BY_KEY: ReadonlyMap<string, GroupInfo> = new Map(
  BANK_IDS.flatMap((bank) =>
    BANK_GROUP_INFO[bank].map((group) => [`${bank}:${group.id}`, group] as const),
  ),
);

export function getGroupInfo(bank: BankId, groupId: string): GroupInfo | undefined {
  return GROUP_INFO_BY_KEY.get(`${bank}:${groupId}`);
}

/** The entries for "all" or for one unit/topic/affix group. */
export function getScopeEntries(bank: BankId, scopeId: string): readonly Entry[] {
  if (scopeId === 'all') return BANK_ENTRIES[bank];
  return getGroupInfo(bank, scopeId)?.entries ?? [];
}

export function getScopeLabel(bank: BankId, scopeId: string): string {
  if (scopeId === 'all') return BANK_META[bank].allScopeTitle;
  return getGroupInfo(bank, scopeId)?.title ?? scopeId;
}

export function getEntryGroup(entry: Entry): GroupInfo | undefined {
  return getGroupInfo(entry.bank, entry.groupId);
}

export function getGroupPathForEntry(entry: Entry): string {
  return `/${entry.bank}/${entry.groupId}`;
}
