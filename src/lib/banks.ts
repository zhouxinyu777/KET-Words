import { BANK_IDS } from '../types';
import type { BankId, SessionMode } from '../types';
import type { RequestedCount } from './modes';

export interface BankMeta {
  id: BankId;
  title: string;
  navLabel: string;
  kicker: string;
  description: string;
  cardDescription: string;
  groupNounSingular: string;
  groupNounPlural: string;
  browseLabel: string;
  browseCta: string;
  entriesHeading: string;
  searchPlaceholder: string;
  allScopeTitle: string;
}

export const BANK_META: Record<BankId, BankMeta> = {
  units: {
    id: 'units',
    title: 'Unit Words',
    navLabel: 'Units',
    kicker: 'Library 01',
    description: 'The core KET word list, organised into 30 study units.',
    cardDescription: 'Work through the core vocabulary one unit at a time.',
    groupNounSingular: 'unit',
    groupNounPlural: 'units',
    browseLabel: 'Browse units',
    browseCta: 'Browse units',
    entriesHeading: 'Words in this unit',
    searchPlaceholder: 'Search this unit...',
    allScopeTitle: 'All units',
  },
  topics: {
    id: 'topics',
    title: 'Topic Words',
    navLabel: 'Topics',
    kicker: 'Library 02',
    description: 'Everyday vocabulary grouped into 43 useful topics.',
    cardDescription: 'Build word families around everyday situations and subjects.',
    groupNounSingular: 'topic',
    groupNounPlural: 'topics',
    browseLabel: 'Browse topics',
    browseCta: 'Browse topics',
    entriesHeading: 'Words in this topic',
    searchPlaceholder: 'Search this topic...',
    allScopeTitle: 'All topics',
  },
  roots: {
    id: 'roots',
    title: 'Roots & Affixes',
    navLabel: 'Roots',
    kicker: 'Library 03',
    description: 'Prefixes, roots, and suffixes for unlocking new words.',
    cardDescription: 'Learn the building blocks behind English words.',
    groupNounSingular: 'morpheme group',
    groupNounPlural: 'morpheme groups',
    browseLabel: 'Choose a morpheme group',
    browseCta: 'Browse groups',
    entriesHeading: 'Morphemes in this group',
    searchPlaceholder: 'Search morphemes or meanings...',
    allScopeTitle: 'All roots & affixes',
  },
};

export const BANK_ORDER = BANK_IDS;

export function isBankId(value: string | undefined): value is BankId {
  return (BANK_IDS as readonly string[]).includes(value ?? '');
}

export function bankPath(bank: BankId): string {
  return `/${bank}`;
}

export function groupPath(bank: BankId, groupId: string): string {
  return `/${bank}/${groupId}`;
}

/** Shuffle is on by default; only the off state needs an explicit URL marker. */
function withShuffleParam(path: string, shuffle: boolean): string {
  if (shuffle) return path;
  return `${path}${path.includes('?') ? '&' : '?'}shuffle=0`;
}

export function testPath(
  bank: BankId,
  scopeId: string,
  mode: SessionMode,
  count: RequestedCount,
  shuffle = true,
): string {
  return withShuffleParam(`/test/${bank}/${scopeId}/${mode}?count=${count}`, shuffle);
}

/** Route for a re-test of all active mistakes (server picks every active mistake). */
export function mistakesTestPath(mode: SessionMode, shuffle = true): string {
  return withShuffleParam(`/test/mistakes/all/${mode}`, shuffle);
}
