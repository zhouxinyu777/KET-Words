import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import { formatConfigError, loadConfig } from '../config.ts';
import type { AppConfig } from '../config.ts';
import { LIBRARY_META } from '../data/library-meta.ts';
import { isMainModule } from '../lib/is-main.ts';
import { BANK_IDS } from '../types.ts';
import type { BankId, Entry, VocabData } from '../types.ts';
import { loadGeneratedVocab } from './generated-vocab.ts';
import { createPool, withTransaction } from './pool.ts';

export interface LibraryCounts {
  groups: number;
  entries: number;
}

/**
 * The dataset contract pinned by the product requirements and README:
 * 3 libraries, 76 groups (30 units + 43 topics + 3 root groups), 2,843 entries.
 * The seed refuses to run (and fails verification) when generated.ts drifts.
 */
export const EXPECTED_COUNTS: {
  libraries: number;
  groups: number;
  entries: number;
  perLibrary: Record<BankId, LibraryCounts>;
} = {
  libraries: 3,
  groups: 76,
  entries: 2843,
  perLibrary: {
    units: { groups: 30, entries: 1486 },
    topics: { groups: 43, entries: 1253 },
    roots: { groups: 3, entries: 104 },
  },
};

export class SeedVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SeedVerificationError';
  }
}

export interface SeedRemoved {
  entries: number;
  groups: number;
  libraries: number;
}

export interface SeedSummary {
  libraries: number;
  groups: number;
  entries: number;
  perLibrary: Record<BankId, LibraryCounts>;
  removed: SeedRemoved;
  verified: true;
}

interface EntryRow extends RowDataPacket {
  id: string;
  library_id: string;
  group_id: string;
  term: string;
  variants: unknown;
  pos: unknown;
  clue: string;
  order_index: number;
}

interface GroupRow extends RowDataPacket {
  library_id: string;
  id: string;
  title: string;
  title_zh: string | null;
  order_index: number;
}

interface LibraryRow extends RowDataPacket {
  id: string;
  title: string;
  title_zh: string | null;
  description: string;
  order_index: number;
}

type LibraryInsertRow = [string, string, string, string, number];
type GroupInsertRow = [string, string, string, string | null, number];
type EntryInsertRow = [string, string, string, string, string, string, string, number];

const ENTRY_BATCH_SIZE = 250;
const DELETE_BATCH_SIZE = 500;

function chunked<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function groupKey(libraryId: string, groupId: string): string {
  return `${libraryId}\u0000${groupId}`;
}

function countLibraryRows(vocab: VocabData): Record<BankId, LibraryCounts> {
  const counts = {} as Record<BankId, LibraryCounts>;
  for (const bank of BANK_IDS) {
    counts[bank] = { groups: vocab[bank].groups.length, entries: vocab[bank].entries.length };
  }
  return counts;
}

/** Checks the source dataset against the pinned 3 / 76 / 2,843 contract. */
export function validateSourceCounts(vocab: VocabData): void {
  const actual = countLibraryRows(vocab);
  const problems: string[] = [];
  let totalGroups = 0;
  let totalEntries = 0;

  for (const bank of BANK_IDS) {
    const expected = EXPECTED_COUNTS.perLibrary[bank];
    const found = actual[bank];
    totalGroups += found.groups;
    totalEntries += found.entries;
    if (found.groups !== expected.groups) {
      problems.push(`library "${bank}": expected ${expected.groups} groups but found ${found.groups}`);
    }
    if (found.entries !== expected.entries) {
      problems.push(`library "${bank}": expected ${expected.entries} entries but found ${found.entries}`);
    }
  }

  if (totalGroups !== EXPECTED_COUNTS.groups) {
    problems.push(`expected ${EXPECTED_COUNTS.groups} groups in total but found ${totalGroups}`);
  }
  if (totalEntries !== EXPECTED_COUNTS.entries) {
    problems.push(`expected ${EXPECTED_COUNTS.entries} entries in total but found ${totalEntries}`);
  }

  if (problems.length > 0) {
    throw new SeedVerificationError(
      'src/data/generated.ts does not match the expected vocabulary counts ' +
        `(${EXPECTED_COUNTS.libraries} libraries / ${EXPECTED_COUNTS.groups} groups / ` +
        `${EXPECTED_COUNTS.entries} entries):\n  - ${problems.join('\n  - ')}`,
    );
  }
}

function buildLibraryRows(): LibraryInsertRow[] {
  return [...LIBRARY_META]
    .sort((a, b) => a.order - b.order)
    .map((library) => [library.id, library.title, library.titleZh, library.description, library.order]);
}

function buildGroupRows(vocab: VocabData): GroupInsertRow[] {
  const rows: GroupInsertRow[] = [];
  for (const bank of BANK_IDS) {
    for (const group of vocab[bank].groups) {
      rows.push([bank, group.id, group.title, group.titleZh ?? null, group.order]);
    }
  }
  return rows;
}

function buildEntryRows(vocab: VocabData): EntryInsertRow[] {
  const rows: EntryInsertRow[] = [];
  for (const bank of BANK_IDS) {
    vocab[bank].entries.forEach((entry, index) => {
      rows.push([
        entry.id,
        bank,
        entry.groupId,
        entry.term,
        JSON.stringify(entry.variants),
        JSON.stringify(entry.pos),
        entry.clue,
        // Array order is the stable order of the source dataset.
        index,
      ]);
    });
  }
  return rows;
}

async function upsertLibraries(connection: PoolConnection, rows: LibraryInsertRow[]): Promise<void> {
  for (const batch of chunked(rows, DELETE_BATCH_SIZE)) {
    await connection.query(
      'INSERT INTO `libraries` (`id`, `title`, `title_zh`, `description`, `order_index`) VALUES ? AS new ' +
        'ON DUPLICATE KEY UPDATE `title` = new.`title`, `title_zh` = new.`title_zh`, ' +
        '`description` = new.`description`, `order_index` = new.`order_index`',
      [batch],
    );
  }
}

async function upsertGroups(connection: PoolConnection, rows: GroupInsertRow[]): Promise<void> {
  for (const batch of chunked(rows, DELETE_BATCH_SIZE)) {
    await connection.query(
      'INSERT INTO `groups` (`library_id`, `id`, `title`, `title_zh`, `order_index`) VALUES ? AS new ' +
        'ON DUPLICATE KEY UPDATE `title` = new.`title`, `title_zh` = new.`title_zh`, ' +
        '`order_index` = new.`order_index`',
      [batch],
    );
  }
}

async function upsertEntries(connection: PoolConnection, rows: EntryInsertRow[]): Promise<void> {
  for (const batch of chunked(rows, ENTRY_BATCH_SIZE)) {
    await connection.query(
      'INSERT INTO `entries` (`id`, `library_id`, `group_id`, `term`, `variants`, `pos`, `clue`, `order_index`) ' +
        'VALUES ? AS new ON DUPLICATE KEY UPDATE `library_id` = new.`library_id`, ' +
        '`group_id` = new.`group_id`, `term` = new.`term`, `variants` = new.`variants`, ' +
        '`pos` = new.`pos`, `clue` = new.`clue`, `order_index` = new.`order_index`',
      [batch],
    );
  }
}

/**
 * Removes rows that are no longer part of the source dataset so re-seeding
 * after a vocabulary rebuild ends with exactly the generated set. Entries go
 * first so the cascading foreign keys never surprise the delete order.
 */
async function deleteStaleRows(connection: PoolConnection, vocab: VocabData): Promise<SeedRemoved> {
  const expectedEntryIds = new Set<string>();
  const expectedGroups = new Set<string>();
  for (const bank of BANK_IDS) {
    for (const group of vocab[bank].groups) expectedGroups.add(groupKey(bank, group.id));
    for (const entry of vocab[bank].entries) expectedEntryIds.add(entry.id);
  }
  const expectedLibraryIds = new Set<string>(LIBRARY_META.map((library) => library.id));

  const removed: SeedRemoved = { entries: 0, groups: 0, libraries: 0 };

  const [entryRows] = await connection.query<RowDataPacket[]>('SELECT `id` FROM `entries`');
  const staleEntryIds = entryRows
    .map((row) => String(row.id))
    .filter((id) => !expectedEntryIds.has(id));
  for (const batch of chunked(staleEntryIds, DELETE_BATCH_SIZE)) {
    const placeholders = batch.map(() => '?').join(', ');
    const [result] = await connection.query(
      `DELETE FROM \`entries\` WHERE \`id\` IN (${placeholders})`,
      batch,
    );
    removed.entries += (result as { affectedRows?: number }).affectedRows ?? 0;
  }

  const [groupRows] = await connection.query<RowDataPacket[]>(
    'SELECT `library_id`, `id` FROM `groups`',
  );
  for (const row of groupRows) {
    const libraryId = String(row.library_id);
    const id = String(row.id);
    if (expectedGroups.has(groupKey(libraryId, id))) continue;
    const [result] = await connection.query(
      'DELETE FROM `groups` WHERE `library_id` = ? AND `id` = ?',
      [libraryId, id],
    );
    removed.groups += (result as { affectedRows?: number }).affectedRows ?? 0;
  }

  const [libraryRows] = await connection.query<RowDataPacket[]>('SELECT `id` FROM `libraries`');
  for (const row of libraryRows) {
    const id = String(row.id);
    if (expectedLibraryIds.has(id)) continue;
    const [result] = await connection.query('DELETE FROM `libraries` WHERE `id` = ?', [id]);
    removed.libraries += (result as { affectedRows?: number }).affectedRows ?? 0;
  }

  return removed;
}

function parseJsonStringArray(value: unknown, where: string): string[] {
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      throw new SeedVerificationError(`${where}: JSON column is not valid JSON`);
    }
  }
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) {
    throw new SeedVerificationError(`${where}: expected a JSON array of strings`);
  }
  return parsed as string[];
}

function sameStrings(actual: readonly string[], expected: readonly string[]): boolean {
  return actual.length === expected.length && actual.every((item, index) => item === expected[index]);
}

/**
 * Reads the seeded database back and proves it matches src/data/generated.ts
 * exactly: counts, per-library counts, library/group metadata, and every entry
 * id, library, group, term, variants, pos, clue, and source order.
 */
export async function verifySeed(pool: Pool, vocab: VocabData): Promise<Record<BankId, LibraryCounts>> {
  const sourceCounts = countLibraryRows(vocab);
  const problems: string[] = [];
  const note = (message: string): void => {
    if (problems.length < 25) problems.push(message);
  };

  const [[totals]] = await pool.query<RowDataPacket[]>(
    'SELECT ' +
      '(SELECT COUNT(*) FROM `libraries`) AS `libraries`, ' +
      '(SELECT COUNT(*) FROM `groups`) AS `groups`, ' +
      '(SELECT COUNT(*) FROM `entries`) AS `entries`',
  );
  const dbTotals = {
    libraries: Number(totals?.libraries ?? -1),
    groups: Number(totals?.groups ?? -1),
    entries: Number(totals?.entries ?? -1),
  };
  if (dbTotals.libraries !== EXPECTED_COUNTS.libraries) {
    note(`libraries: expected ${EXPECTED_COUNTS.libraries}, database has ${dbTotals.libraries}`);
  }
  if (dbTotals.groups !== EXPECTED_COUNTS.groups) {
    note(`groups: expected ${EXPECTED_COUNTS.groups}, database has ${dbTotals.groups}`);
  }
  if (dbTotals.entries !== EXPECTED_COUNTS.entries) {
    note(`entries: expected ${EXPECTED_COUNTS.entries}, database has ${dbTotals.entries}`);
  }

  for (const bank of BANK_IDS) {
    const expected = sourceCounts[bank];
    const [[row]] = await pool.query<RowDataPacket[]>(
      'SELECT ' +
        '(SELECT COUNT(*) FROM `groups` WHERE `library_id` = ?) AS `groups`, ' +
        '(SELECT COUNT(*) FROM `entries` WHERE `library_id` = ?) AS `entries`',
      [bank, bank],
    );
    const groupCount = Number(row?.groups ?? -1);
    const entryCount = Number(row?.entries ?? -1);
    if (groupCount !== expected.groups) {
      note(`library "${bank}": expected ${expected.groups} groups, database has ${groupCount}`);
    }
    if (entryCount !== expected.entries) {
      note(`library "${bank}": expected ${expected.entries} entries, database has ${entryCount}`);
    }
  }

  // Library metadata.
  const [dbLibraries] = await pool.query<LibraryRow[]>(
    'SELECT `id`, `title`, `title_zh`, `description`, `order_index` FROM `libraries` ORDER BY `order_index`',
  );
  const dbLibraryById = new Map(dbLibraries.map((row) => [row.id, row]));
  if (dbLibraries.length !== LIBRARY_META.length) {
    note(`library rows: expected ${LIBRARY_META.length}, database has ${dbLibraries.length}`);
  }
  for (const library of LIBRARY_META) {
    const row = dbLibraryById.get(library.id);
    if (!row) {
      note(`library "${library.id}" is missing from the database`);
      continue;
    }
    if (
      row.title !== library.title ||
      row.title_zh !== library.titleZh ||
      row.description !== library.description ||
      Number(row.order_index) !== library.order
    ) {
      note(`library "${library.id}" metadata differs from the seed definition`);
    }
  }

  // Groups.
  const [dbGroups] = await pool.query<GroupRow[]>(
    'SELECT `library_id`, `id`, `title`, `title_zh`, `order_index` FROM `groups`',
  );
  const dbGroupByKey = new Map(dbGroups.map((row) => [groupKey(row.library_id, row.id), row]));
  let expectedGroupTotal = 0;
  for (const bank of BANK_IDS) {
    for (const group of vocab[bank].groups) {
      expectedGroupTotal += 1;
      const row = dbGroupByKey.get(groupKey(bank, group.id));
      if (!row) {
        note(`group "${bank}/${group.id}" is missing from the database`);
        continue;
      }
      if (
        row.title !== group.title ||
        (row.title_zh ?? null) !== (group.titleZh ?? null) ||
        Number(row.order_index) !== group.order
      ) {
        note(`group "${bank}/${group.id}" fields differ from generated.ts`);
      }
    }
  }
  if (dbGroups.length !== expectedGroupTotal) {
    note(`group rows: expected ${expectedGroupTotal}, database has ${dbGroups.length}`);
  }

  // Entries, field by field.
  const [dbEntries] = await pool.query<EntryRow[]>(
    'SELECT `id`, `library_id`, `group_id`, `term`, `variants`, `pos`, `clue`, `order_index` FROM `entries`',
  );
  const expectedEntries = new Map<string, { entry: Entry; orderIndex: number }>();
  for (const bank of BANK_IDS) {
    vocab[bank].entries.forEach((entry, index) => {
      expectedEntries.set(entry.id, { entry, orderIndex: index });
    });
  }
  if (dbEntries.length !== expectedEntries.size) {
    note(`entry rows: expected ${expectedEntries.size}, database has ${dbEntries.length}`);
  }
  const seenIds = new Set<string>();
  for (const row of dbEntries) {
    const expected = expectedEntries.get(row.id);
    if (!expected) {
      note(`unexpected entry "${row.id}" is present in the database`);
      continue;
    }
    seenIds.add(row.id);
    const { entry, orderIndex } = expected;
    let variants: string[];
    let pos: string[];
    try {
      variants = parseJsonStringArray(row.variants, `entry "${row.id}" variants`);
      pos = parseJsonStringArray(row.pos, `entry "${row.id}" pos`);
    } catch (error) {
      note(error instanceof Error ? error.message : String(error));
      continue;
    }
    if (
      row.library_id !== entry.bank ||
      row.group_id !== entry.groupId ||
      row.term !== entry.term ||
      row.clue !== entry.clue ||
      Number(row.order_index) !== orderIndex ||
      !sameStrings(variants, entry.variants) ||
      !sameStrings(pos, entry.pos)
    ) {
      note(`entry "${row.id}" fields differ from generated.ts`);
    }
  }
  for (const id of expectedEntries.keys()) {
    if (!seenIds.has(id)) note(`entry "${id}" from generated.ts is missing in the database`);
  }

  if (problems.length > 0) {
    throw new SeedVerificationError(
      `Seed verification failed with ${problems.length} problem(s):\n  - ${problems.join('\n  - ')}`,
    );
  }
  return sourceCounts;
}

/**
 * Idempotently writes the vocabulary into MySQL inside one transaction and
 * then verifies the database against the source data. Running it again with
 * unchanged input leaves the same 3 libraries, 76 groups, and 2,843 entries
 * (and never touches user-owned rows for entries that still exist).
 */
export async function seedVocab(
  pool: Pool,
  vocab: VocabData,
  log: (message: string) => void = () => {},
): Promise<SeedSummary> {
  validateSourceCounts(vocab);

  const libraryRows = buildLibraryRows();
  const groupRows = buildGroupRows(vocab);
  const entryRows = buildEntryRows(vocab);
  log(
    `Upserting ${libraryRows.length} libraries, ${groupRows.length} groups, ` +
      `${entryRows.length} entries...`,
  );

  const removed = await withTransaction(pool, async (connection) => {
    await upsertLibraries(connection, libraryRows);
    await upsertGroups(connection, groupRows);
    await upsertEntries(connection, entryRows);
    return deleteStaleRows(connection, vocab);
  });

  const counts = await verifySeed(pool, vocab);
  log(
    `Verified ${EXPECTED_COUNTS.libraries} libraries, ${EXPECTED_COUNTS.groups} groups, ` +
      `${EXPECTED_COUNTS.entries} entries against src/data/generated.ts: all ids and fields match.`,
  );
  for (const bank of BANK_IDS) {
    log(`  ${bank}: ${counts[bank].groups} groups, ${counts[bank].entries} entries`);
  }
  if (removed.entries + removed.groups + removed.libraries > 0) {
    log(
      `Removed stale rows: ${removed.entries} entries, ${removed.groups} groups, ` +
        `${removed.libraries} libraries.`,
    );
  }

  return {
    libraries: EXPECTED_COUNTS.libraries,
    groups: EXPECTED_COUNTS.groups,
    entries: EXPECTED_COUNTS.entries,
    perLibrary: counts,
    removed,
    verified: true,
  };
}

async function main(): Promise<void> {
  const config: AppConfig = loadConfig();
  const vocab = await loadGeneratedVocab(config.paths.generatedVocabPath);
  const pool = createPool(config);
  try {
    console.log(`Seeding database \`${config.db.name}\` from src/data/generated.ts...`);
    const summary = await seedVocab(pool, vocab, (message) => console.log(message));
    console.log(
      `Seed complete for \`${config.db.name}\`: ${summary.libraries} libraries, ` +
        `${summary.groups} groups, ${summary.entries} entries verified.`,
    );
  } finally {
    await pool.end();
  }
}

if (isMainModule(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(`Seed failed.\n${formatConfigError(error)}`);
    process.exitCode = 1;
  }
}