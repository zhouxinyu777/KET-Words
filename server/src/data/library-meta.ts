import type { BankId } from '../types.ts';

export interface LibraryMeta {
  id: BankId;
  order: number;
  title: string;
  titleZh: string;
  description: string;
}

/**
 * Library-level metadata shown on the home and library pages. Titles and
 * descriptions match the labels the frontend has always used; keeping them in
 * the database lets GET /api/libraries describe the catalogue on its own.
 */
export const LIBRARY_META: readonly LibraryMeta[] = [
  {
    id: 'units',
    order: 1,
    title: 'Unit Words',
    titleZh: '单元词汇',
    description: 'The core KET word list, organised into 30 study units.',
  },
  {
    id: 'topics',
    order: 2,
    title: 'Topic Words',
    titleZh: '话题词汇',
    description: 'Everyday vocabulary grouped into 43 useful topics, from food to travel.',
  },
  {
    id: 'roots',
    order: 3,
    title: 'Roots & Affixes',
    titleZh: '词根词缀',
    description: 'Prefixes, roots, and suffixes that help you unlock unfamiliar words.',
  },
];
