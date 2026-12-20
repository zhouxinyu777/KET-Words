import { readFile } from 'node:fs/promises';
import { BANK_IDS } from '../types.ts';
import type { BankData, BankId, Entry, VocabData, VocabGroup } from '../types.ts';

/**
 * Loads the vocabulary dataset produced by scripts/build-vocab.mjs in
 * src/data/generated.ts. The file is a TypeScript module whose only runtime
 * content is `export const GENERATED_VOCAB: VocabData = { ...json... };`, so
 * the seed reads the JSON payload directly instead of importing frontend code
 * into the server build. Every field is validated before a single row is
 * written, and the parser never evaluates the source.
 */

const DECLARATION = 'export const GENERATED_VOCAB';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(where: string, problem: string): never {
  throw new Error(`Invalid generated vocabulary (${where}): ${problem}`);
}

function requireString(value: unknown, where: string, field: string): string {
  if (typeof value !== 'string') invalid(where, `${field} must be a string`);
  return value;
}

function requireNonEmptyString(value: unknown, where: string, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    invalid(where, `${field} must be a non-empty string`);
  }
  return value;
}

function requireStringArray(value: unknown, where: string, field: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    invalid(where, `${field} must be an array of strings`);
  }
  return [...(value as string[])];
}

function parseGroup(raw: unknown, where: string): VocabGroup {
  if (!isRecord(raw)) invalid(where, 'group must be an object');
  const id = requireNonEmptyString(raw.id, where, 'id');
  const title = requireNonEmptyString(raw.title, where, 'title');
  const order = raw.order;
  if (typeof order !== 'number' || !Number.isInteger(order)) {
    invalid(where, 'order must be an integer');
  }
  const group: VocabGroup = { id, order, title };
  if (raw.titleZh !== undefined) {
    if (typeof raw.titleZh !== 'string') invalid(where, 'titleZh must be a string when present');
    if (raw.titleZh.trim() !== '') group.titleZh = raw.titleZh;
  }
  return group;
}

function parseEntry(raw: unknown, bank: BankId, groupIds: ReadonlySet<string>, where: string): Entry {
  if (!isRecord(raw)) invalid(where, 'entry must be an object');
  const id = requireNonEmptyString(raw.id, where, 'id');
  const entryBank = requireString(raw.bank, where, 'bank');
  if (entryBank !== bank) invalid(where, `bank must be "${bank}" (received "${entryBank}")`);
  const groupId = requireNonEmptyString(raw.groupId, where, 'groupId');
  if (!groupIds.has(groupId)) invalid(where, `groupId "${groupId}" is not defined for library "${bank}"`);
  const term = requireNonEmptyString(raw.term, where, 'term');
  const variants = requireStringArray(raw.variants, where, 'variants');
  if (variants.length === 0) invalid(where, 'variants must contain at least one spelling');
  const pos = requireStringArray(raw.pos, where, 'pos');
  const clue = requireString(raw.clue, where, 'clue');
  return { id, bank, groupId, term, variants, pos, clue };
}

/** Validates an already-parsed JSON value against the VocabData shape. */
export function validateVocabData(raw: unknown): VocabData {
  if (!isRecord(raw)) throw new Error('Invalid generated vocabulary: top-level value must be an object');

  for (const key of Object.keys(raw)) {
    if (!(BANK_IDS as readonly string[]).includes(key)) {
      throw new Error(`Invalid generated vocabulary: unexpected library "${key}"`);
    }
  }

  const banks = {} as Record<BankId, BankData>;
  const seenEntryIds = new Set<string>();

  for (const bank of BANK_IDS) {
    const bankRaw = raw[bank];
    if (!isRecord(bankRaw)) invalid(`library "${bank}"`, 'must be an object with groups and entries');
    if (!Array.isArray(bankRaw.groups)) invalid(`library "${bank}"`, 'groups must be an array');
    if (!Array.isArray(bankRaw.entries)) invalid(`library "${bank}"`, 'entries must be an array');

    const groups: VocabGroup[] = [];
    const groupIds = new Set<string>();
    const groupOrders = new Set<number>();
    bankRaw.groups.forEach((groupRaw: unknown, index: number) => {
      const where = `${bank}.groups[${index}]`;
      const group = parseGroup(groupRaw, where);
      if (groupIds.has(group.id)) invalid(where, `duplicate group id "${group.id}"`);
      if (groupOrders.has(group.order)) invalid(where, `duplicate group order ${group.order}`);
      groupIds.add(group.id);
      groupOrders.add(group.order);
      groups.push(group);
    });

    const entries: Entry[] = [];
    bankRaw.entries.forEach((entryRaw: unknown, index: number) => {
      const where = `${bank}.entries[${index}]`;
      const entry = parseEntry(entryRaw, bank, groupIds, where);
      if (seenEntryIds.has(entry.id)) invalid(where, `duplicate entry id "${entry.id}"`);
      seenEntryIds.add(entry.id);
      entries.push(entry);
    });

    banks[bank] = { groups, entries };
  }

  return banks;
}

/** Extracts and validates GENERATED_VOCAB from the generated.ts source text. */
export function parseGeneratedVocab(source: string): VocabData {
  const text = source.replace(/^\uFEFF/, '');
  const declarationIndex = text.indexOf(DECLARATION);
  if (declarationIndex === -1) {
    throw new Error(`generated.ts does not declare "${DECLARATION}"`);
  }
  const equalsIndex = text.indexOf('=', declarationIndex + DECLARATION.length);
  if (equalsIndex === -1) {
    throw new Error('generated.ts has no assignment for GENERATED_VOCAB');
  }
  const start = text.indexOf('{', equalsIndex);
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error('generated.ts does not contain a GENERATED_VOCAB object literal');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`generated.ts contains invalid JSON payload: ${message}`);
  }
  return validateVocabData(parsed);
}

export async function loadGeneratedVocab(generatedPath: string): Promise<VocabData> {
  const source = await readFile(generatedPath, 'utf8');
  return parseGeneratedVocab(source);
}