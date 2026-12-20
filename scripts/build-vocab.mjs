#!/usr/bin/env node
/**
 * Builds the three test banks from the raw Word lists in KetRawWords/.
 *
 * Run with: node scripts/build-vocab.mjs
 * Output:  src/data/generated.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW_DIR = join(ROOT, 'KetRawWords');
const OUTPUT = join(ROOT, 'src', 'data', 'generated.ts');

const SOURCES = {
  units: 'KET核心词_Unit单词表.txt',
  topics: 'KET核心词_话题单词表.txt',
  roots: 'KET核心词_词根词缀.txt',
};

const POS_TOKENS = ['n', 'v', 'adj', 'adv', 'prep', 'pron', 'conj', 'num', 'int', 'modal'];
const POS_PREFIX = new RegExp(
  `^((?:${POS_TOKENS.join('|')})(?:\\s*/\\s*(?:${POS_TOKENS.join('|')}))*)\\s+`,
);

// A handful of terms with parentheses/abbreviations need an extra accepted form.
const EXTRA_VARIANTS = {
  'PC (personal computer)': ['personal computer'],
  'disc jockey (DJ)': ['DJ'],
  'doctor (Dr.)': ['Dr', 'Dr.'],
  'mobile (phone)': ['phone'],
};

function readSource(bank) {
  return readFileSync(join(RAW_DIR, SOURCES[bank]), 'utf8').replace(/^\uFEFF/, '');
}

function parseGloss(rawGloss) {
  const gloss = rawGloss.trim();
  const match = gloss.match(POS_PREFIX);
  if (!match) {
    return { pos: [], clue: gloss };
  }

  const pos = match[1]
    .split('/')
    .map((token) => token.trim())
    .filter(Boolean);

  return { pos, clue: gloss.slice(match[0].length).trim() };
}

function slugifyTerm(term) {
  return term
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Expands slashes, parentheses and commas into accepted spelling answers.
 * The full display term is always accepted as well.
 */
export function buildVariants(rawTerm, bank) {
  const term = rawTerm.trim();
  const variants = new Set([term]);

  if (term.includes('/')) {
    const parts = term
      .split('/')
      .map((part) => part.trim())
      .filter(Boolean);
    parts.forEach((part) => variants.add(part));

    const lastPart = parts.at(-1) ?? '';
    const suffixStart = lastPart.indexOf(' ');
    if (suffixStart > 0) {
      const suffix = lastPart.slice(suffixStart);
      for (const part of parts.slice(0, -1)) {
        if (part && !part.includes(' ')) variants.add(`${part}${suffix}`);
      }
    }
  }

  if (term.includes('(')) {
    // Keep the letters inside the brackets: grand(d)ad -> granddad
    variants.add(term.replace(/[()]/g, ''));
    // Drop optional content: doctor (Dr.) -> doctor, break (a nose) -> break
    variants.add(term.replace(/\s*\([^)]*\)/g, ''));
  }

  if (bank === 'roots' && term.includes(',')) {
    term
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .forEach((part) => variants.add(part));
  }

  for (const extra of EXTRA_VARIANTS[term] ?? []) variants.add(extra);

  return [...new Set([...variants].map((variant) => variant.trim()).filter(Boolean))];
}

function createBankStore() {
  return {
    units: { groups: [], entries: [] },
    topics: { groups: [], entries: [] },
    roots: { groups: [], entries: [] },
    occurrence: new Map(),
    groupIds: new Map(),
  };
}

function ensureGroup(store, bank, { id, order, title, titleZh }) {
  const key = `${bank}:${id}`;
  const existing = store.groupIds.get(key);
  if (existing) return existing;

  const group = { id, order, title };
  if (titleZh) group.titleZh = titleZh;

  store[bank].groups.push(group);
  store.groupIds.set(key, group);
  return group;
}

function addEntry(store, bank, { groupId, term, gloss }) {
  const cleanTerm = term.trim();
  const cleanGloss = gloss.trim();
  if (!cleanTerm || !cleanGloss) {
    throw new Error(`Empty entry in ${bank}: "${term}" | "${gloss}"`);
  }

  const baseSlug = slugifyTerm(cleanTerm) || 'entry';
  const occurrenceKey = `${bank}:${groupId}:${baseSlug}`;
  const occurrence = (store.occurrence.get(occurrenceKey) ?? 0) + 1;
  store.occurrence.set(occurrenceKey, occurrence);

  const entry = {
    id: `${bank}:${groupId}:${baseSlug}${occurrence > 1 ? `-${occurrence}` : ''}`,
    bank,
    groupId,
    term: cleanTerm,
    variants: buildVariants(cleanTerm, bank),
    ...parseGloss(cleanGloss),
  };

  store[bank].entries.push(entry);
  return entry;
}

function forEachDataLine(text, callback) {
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const pipe = line.indexOf('|');
    if (pipe === -1) {
      callback(null, line);
    } else {
      callback(line.slice(0, pipe).trim(), line.slice(pipe + 1).trim());
    }
  }
}

function parseUnits(store) {
  let currentGroup = null;

  forEachDataLine(readSource('units'), (term, glossOrLine) => {
    if (term !== null) {
      if (!currentGroup) throw new Error(`Unit entry outside a unit: ${term}`);
      addEntry(store, 'units', { groupId: currentGroup.id, term, gloss: glossOrLine });
      return;
    }

    const match = glossOrLine.match(/^Unit\s+(\d+)$/i);
    if (match) {
      const number = Number(match[1]);
      const padded = String(number).padStart(2, '0');
      currentGroup = ensureGroup(store, 'units', {
        id: `unit-${padded}`,
        order: number,
        title: `Unit ${padded}`,
      });
    }
  });
}

function parseTopics(store) {
  let currentGroup = null;

  forEachDataLine(readSource('topics'), (term, glossOrLine) => {
    if (term !== null) {
      if (!currentGroup) throw new Error(`Topic entry outside a topic: ${term}`);
      addEntry(store, 'topics', { groupId: currentGroup.id, term, gloss: glossOrLine });
      return;
    }

    const match = glossOrLine.match(/^(\d+)\s+(.+?)\s+([\u3400-\u9fff][\s\S]*)$/u);
    if (match) {
      const number = Number(match[1]);
      const padded = String(number).padStart(2, '0');
      currentGroup = ensureGroup(store, 'topics', {
        id: `topic-${padded}`,
        order: number,
        title: match[2].trim(),
        titleZh: match[3].trim(),
      });
    }
  });
}

function parseRoots(store) {
  const groups = {
    前缀: { id: 'prefixes', order: 1, title: 'Prefixes', titleZh: '前缀' },
    词根: { id: 'word-roots', order: 2, title: 'Roots', titleZh: '词根' },
    后缀: { id: 'suffixes', order: 3, title: 'Suffixes', titleZh: '后缀' },
  };
  let current = null;

  forEachDataLine(readSource('roots'), (term, glossOrLine) => {
    if (term !== null) {
      if (!current) throw new Error(`Root/affix entry outside a group: ${term}`);
      addEntry(store, 'roots', { groupId: current.id, term, gloss: glossOrLine });
      return;
    }

    const groupInfo = groups[glossOrLine];
    if (groupInfo) {
      current = ensureGroup(store, 'roots', groupInfo);
    }
  });
}

function formatSummary(vocab) {
  const unit = { entries: vocab.units.entries.length, groups: vocab.units.groups.length };
  const topic = { entries: vocab.topics.entries.length, groups: vocab.topics.groups.length };
  const roots = { entries: vocab.roots.entries.length, groups: vocab.roots.groups.length };

  return [
    'Vocabulary dataset built:',
    `  Unit Words        ${unit.entries} entries in ${unit.groups} groups`,
    `  Topic Words       ${topic.entries} entries in ${topic.groups} groups`,
    `  Roots & Affixes   ${roots.entries} entries in ${roots.groups} groups`,
    `  Total             ${unit.entries + topic.entries + roots.entries} entries`,
  ].join('\n');
}

function main() {
  const store = createBankStore();

  parseUnits(store);
  parseTopics(store);
  parseRoots(store);

  for (const bank of Object.keys(SOURCES)) {
    if (store[bank].groups.length === 0) throw new Error(`No groups found for ${bank}`);
    if (store[bank].entries.length === 0) throw new Error(`No entries found for ${bank}`);
    const ids = new Set();
    for (const entry of store[bank].entries) {
      if (ids.has(entry.id)) throw new Error(`Duplicate entry id: ${entry.id}`);
      ids.add(entry.id);
    }
  }

  const vocab = {
    units: store.units,
    topics: store.topics,
    roots: store.roots,
  };

  const file = [
    '/* eslint-disable */',
    '// This file is generated by scripts/build-vocab.mjs from KetRawWords/.',
    '// Do not edit it by hand. Run `pnpm run data:build` instead.',
    "import type { VocabData } from '../types';",
    '',
    `export const GENERATED_VOCAB: VocabData = ${JSON.stringify(vocab, null, 2)};`,
    '',
  ].join('\n');

  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, file, 'utf8');
  console.log(formatSummary(vocab));
  console.log(`Wrote ${OUTPUT}`);
}

main();