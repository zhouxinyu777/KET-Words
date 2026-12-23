import { BANK_IDS } from '../types';
import type { BankId, Entry, SessionRecord, VocabData, VocabGroup } from '../types';
import type { LibraryDetail, LibrarySummary } from './api';
import { en, type Messages } from '../i18n/en';

export interface GroupInfo extends VocabGroup {
  entries: Entry[];
}

/**
 * In-memory index over the vocabulary fetched from `/api/libraries` and
 * `/api/libraries/:id`. The app never imports the generated dataset at runtime.
 */
export class VocabStore {
  readonly vocab: VocabData;
  readonly bankEntries: Record<BankId, readonly Entry[]>;
  readonly bankGroups: Record<BankId, readonly VocabGroup[]>;
  readonly allEntries: readonly Entry[];
  readonly groupInfo: Record<BankId, readonly GroupInfo[]>;
  readonly entryById: ReadonlyMap<string, Entry>;
  private readonly groupByKey: ReadonlyMap<string, GroupInfo>;

  constructor(vocab: VocabData) {
    this.vocab = vocab;
    this.bankEntries = {
      units: vocab.units.entries,
      topics: vocab.topics.entries,
      roots: vocab.roots.entries,
    };
    this.bankGroups = {
      units: vocab.units.groups,
      topics: vocab.topics.groups,
      roots: vocab.roots.groups,
    };
    this.allEntries = BANK_IDS.flatMap((bank) => this.bankEntries[bank]);
    this.entryById = new Map(this.allEntries.map((entry) => [entry.id, entry]));

    const groupInfo = {} as Record<BankId, GroupInfo[]>;
    for (const bank of BANK_IDS) {
      const byGroup = new Map<string, Entry[]>();
      for (const group of this.bankGroups[bank]) byGroup.set(group.id, []);
      for (const entry of this.bankEntries[bank]) {
        const list = byGroup.get(entry.groupId);
        if (list) list.push(entry);
      }
      groupInfo[bank] = this.bankGroups[bank].map((group) => ({
        ...group,
        entries: byGroup.get(group.id) ?? [],
      }));
    }
    this.groupInfo = groupInfo;

    this.groupByKey = new Map(
      BANK_IDS.flatMap((bank) =>
        groupInfo[bank].map((group) => [`${bank}:${group.id}`, group] as const),
      ),
    );
  }

  getGroupInfo(bank: BankId, groupId: string): GroupInfo | undefined {
    return this.groupByKey.get(`${bank}:${groupId}`);
  }

  /** The entries for "all" or for one unit/topic/affix group. */
  getScopeEntries(bank: BankId, scopeId: string): readonly Entry[] {
    if (scopeId === 'all') return this.bankEntries[bank];
    return this.getGroupInfo(bank, scopeId)?.entries ?? [];
  }

  getScopeLabel(bank: BankId, scopeId: string, messages: Messages = en): string {
    if (scopeId === 'all') return messages.banks[bank].allScopeTitle;
    return this.getGroupInfo(bank, scopeId)?.title ?? scopeId;
  }

  getEntryGroup(entry: Entry): GroupInfo | undefined {
    return this.getGroupInfo(entry.bank, entry.groupId);
  }

  getEntry(entryId: string): Entry | undefined {
    return this.entryById.get(entryId);
  }

  getGroupPathForEntry(entry: Entry): string {
    return `/${entry.bank}/${entry.groupId}`;
  }

  /** Title shown for a completed test session (recent tests, results). */
  getSessionScopeLabel(session: SessionRecord, messages: Messages = en): string {
    if (session.scopeType === 'mistakes') return messages.mistakes.retestLabel;
    if (session.scopeType === 'libraries') return messages.quiz.allLibrariesScope;
    // Legacy mistake rows may predate scopeType and only carry a null library.
    if (session.libraryId === null) return messages.mistakes.retestLabel;
    if (session.scopeType === 'library') {
      return messages.banks[session.libraryId].allScopeTitle;
    }
    return this.getGroupInfo(session.libraryId, session.scopeId)?.title ?? session.scopeId;
  }
}

/** Builds a complete store from API responses, leaving empty banks empty rather than crashing. */
export function buildVocabStore(
  libraries: readonly LibrarySummary[],
  details: readonly LibraryDetail[],
): VocabStore {
  const detailsById = new Map(details.map((detail) => [detail.library.id, detail] as const));
  const listedBanks = new Set(libraries.map((library) => library.id));
  const vocab = {} as VocabData;

  for (const bank of BANK_IDS) {
    // `/api/libraries` is the source of truth; data for an unlisted bank is ignored.
    const detail = listedBanks.has(bank) ? detailsById.get(bank) : undefined;
    if (!detail) {
      // `/api/libraries` is the source of truth; a missing bank simply stays empty.
      vocab[bank] = { groups: [], entries: [] };
      continue;
    }
    const groups: VocabGroup[] = detail.groups.map((group) => ({
      id: group.id,
      order: group.order,
      title: group.title,
      ...(group.titleZh ? { titleZh: group.titleZh } : {}),
    }));
    vocab[bank] = { groups, entries: detail.entries };
  }

  return new VocabStore(vocab);
}

/** Resolves the vocab entries for a list of entry ids (session order); unknown ids are skipped. */
export function resolveSessionEntries(
  store: VocabStore,
  entryIds: readonly string[],
): Entry[] {
  const entries: Entry[] = [];
  for (const entryId of entryIds) {
    const entry = store.getEntry(entryId);
    if (entry) entries.push(entry);
  }
  return entries;
}
