// Deterministic fixtures derived from the committed vocabulary source.
// QA tests import this so entry ids/terms/clues always match the seed data.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT_DIR } from './config.mjs';

export const EXPECTED = Object.freeze({
  libraries: 3,
  groups: Object.freeze({ units: 30, topics: 43, roots: 3, total: 76 }),
  entries: Object.freeze({ units: 1486, topics: 1253, roots: 104, total: 2843 }),
  bankIds: Object.freeze(['units', 'topics', 'roots']),
});

/**
 * Fixture users. Emails use the reserved .test TLD; passwords follow the backend
 * rule (any non-empty, non-whitespace-only string). Backend contract: register `{username, email, password}`,
 * login `{identifier, password}` where identifier is username or email.
 */
export const USERS = Object.freeze({
  alice: Object.freeze({
    username: 'qa_alice',
    email: 'qa.alice@ketwords.test',
    password: 'QaPassw0rd!2026',
  }),
  bob: Object.freeze({
    username: 'qa_bob',
    email: 'qa.bob@ketwords.test',
    password: 'QaPassw0rd!2026',
  }),
  carol: Object.freeze({
    username: 'qa_carol',
    email: 'qa.carol@ketwords.test',
    password: 'QaPassw0rd!2026',
  }),
});

let uniqueCounter = 0;
/** Unique user per call, for tests that must not collide with a fixed fixture. */
export function makeUser(prefix = 'user') {
  uniqueCounter += 1;
  const token = `${Date.now().toString(36)}${uniqueCounter.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  return {
    username: `qa_${prefix}_${token}`,
    email: `qa.${prefix}.${token}@ketwords.test`,
    password: 'QaPassw0rd!2026',
  };
}

/**
 * Entry fixtures with hand-checked values from src/data/generated.ts.
 * Keep in sync if the vocabulary source changes (qa/lib/fixtures.mjs is checked
 * against generated.ts by tests/data-integrity.test.mjs).
 */
export const ENTRIES = Object.freeze({
  abroad: Object.freeze({
    id: 'units:unit-01:abroad',
    bank: 'units',
    groupId: 'unit-01',
    term: 'abroad',
    variants: ['abroad'],
    pos: ['adv'],
    clue: '在国外；到国外',
  }),
  able: Object.freeze({
    id: 'units:unit-01:able',
    bank: 'units',
    groupId: 'unit-01',
    term: 'able',
    variants: ['able'],
    pos: ['adj'],
    clue: '有能力的',
  }),
  above: Object.freeze({
    id: 'units:unit-01:above',
    bank: 'units',
    groupId: 'unit-01',
    term: 'above',
    variants: ['above'],
    pos: ['prep', 'adv'],
    clue: '在上面',
  }),
  afraid: Object.freeze({
    id: 'units:unit-01:afraid',
    bank: 'units',
    groupId: 'unit-01',
    term: 'afraid',
    variants: ['afraid'],
    pos: ['adj'],
    clue: '害怕的',
  }),
  advertisement: Object.freeze({
    id: 'units:unit-01:advertisement-ad',
    bank: 'units',
    groupId: 'unit-01',
    term: 'advertisement/ad',
    variants: ['advertisement/ad', 'advertisement', 'ad'],
    pos: ['n'],
    clue: '广告',
  }),
  aeroplane: Object.freeze({
    id: 'units:unit-01:aeroplane',
    bank: 'units',
    groupId: 'unit-01',
    term: 'aeroplane',
    variants: ['aeroplane'],
    pos: ['n'],
    clue: '飞机',
  }),
  plane: Object.freeze({
    id: 'units:unit-20:plane',
    bank: 'units',
    groupId: 'unit-20',
    term: 'plane',
    variants: ['plane'],
    pos: ['n'],
    clue: '飞机',
  }),
  maths: Object.freeze({
    id: 'topics:topic-05:maths-mathematics',
    bank: 'topics',
    groupId: 'topic-05',
    term: 'maths/mathematics',
    variants: ['maths/mathematics', 'maths', 'mathematics'],
    pos: ['n'],
    clue: '数学',
  }),
  missVerb: Object.freeze({
    id: 'units:unit-17:miss',
    bank: 'units',
    groupId: 'unit-17',
    term: 'miss',
    variants: ['miss'],
    pos: ['v'],
    clue: '错过；想念',
  }),
  missNoun: Object.freeze({
    id: 'units:unit-17:miss-2',
    bank: 'units',
    groupId: 'unit-17',
    term: 'Miss',
    variants: ['Miss'],
    pos: ['n'],
    clue: '（用在未婚女子姓的前面）小姐',
  }),
  fore: Object.freeze({
    id: 'roots:prefixes:fore',
    bank: 'roots',
    groupId: 'prefixes',
    term: 'fore-',
    variants: ['fore-'],
    pos: [],
    clue: '表示“预先”',
  }),
  pre: Object.freeze({
    id: 'roots:prefixes:pre',
    bank: 'roots',
    groupId: 'prefixes',
    term: 'pre-',
    variants: ['pre-'],
    pos: [],
    clue: '表示“预先”',
  }),
});

/** Group fixtures: sizes verified against generated.ts. */
export const GROUPS = Object.freeze({
  unit01: Object.freeze({ bank: 'units', id: 'unit-01', entryCount: 58, title: 'Unit 01' }),
  unit17: Object.freeze({ bank: 'units', id: 'unit-17' }),
  unit18: Object.freeze({ bank: 'units', id: 'unit-18', entryCount: 61 }),
  unit20: Object.freeze({ bank: 'units', id: 'unit-20' }),
  prefixes: Object.freeze({ bank: 'roots', id: 'prefixes', entryCount: 19, title: '前缀' }),
  wordRoots: Object.freeze({ bank: 'roots', id: 'word-roots', entryCount: 49 }),
  suffixes: Object.freeze({ bank: 'roots', id: 'suffixes', entryCount: 36 }),
  topic05: Object.freeze({ bank: 'topics', id: 'topic-05' }),
  topic07: Object.freeze({ bank: 'topics', id: 'topic-07', entryCount: 87 }),
});

let cachedVocab = null;

/** Load src/data/generated.ts (Node 26 strips the type-only import natively). */
export async function loadVocab() {
  if (cachedVocab) return cachedVocab;
  const file = path.join(ROOT_DIR, 'src', 'data', 'generated.ts');
  const mod = await import(pathToFileURL(file).href);
  cachedVocab = mod.GENERATED_VOCAB;
  return cachedVocab;
}

export async function allEntries() {
  const vocab = await loadVocab();
  return EXPECTED.bankIds.flatMap((bank) => vocab[bank].entries);
}

export async function entriesByGroup(bank, groupId) {
  const vocab = await loadVocab();
  return vocab[bank].groups.find((g) => g.id === groupId)
    ? vocab[bank].entries.filter((e) => e.groupId === groupId)
    : [];
}

export async function findEntry(id) {
  const entries = await allEntries();
  const entry = entries.find((e) => e.id === id);
  if (!entry) throw new Error(`fixture entry not found in generated.ts: ${id}`);
  return entry;
}

/** All entries in the same bank with the same POS set + clue (accepted synonyms). */
export async function sameGlossEntries(entry) {
  const entries = await allEntries();
  const key = `${entry.pos.join('/')}|${entry.clue}`;
  return entries.filter((e) => e.bank === entry.bank && `${e.pos.join('/')}|${e.clue}` === key);
}

/** Pick a group in `bank` with at least `minEntries`; used by 10/20/All tests. */
export async function pickGroup(bank, minEntries = 20) {
  const vocab = await loadVocab();
  const counts = new Map();
  for (const e of vocab[bank].entries) counts.set(e.groupId, (counts.get(e.groupId) || 0) + 1);
  const group = vocab[bank].groups.find((g) => (counts.get(g.id) || 0) >= minEntries);
  if (!group) throw new Error(`no group in ${bank} with >= ${minEntries} entries`);
  return { id: group.id, title: group.title, entryCount: counts.get(group.id) };
}
