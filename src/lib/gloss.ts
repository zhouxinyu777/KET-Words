import type { Entry } from '../types';

/** The complete gloss as shown in the source, e.g. "adj 有能力的". */
export function getGloss(entry: Pick<Entry, 'pos' | 'clue'>): string {
  return entry.pos.length > 0 ? `${entry.pos.join('/')} ${entry.clue}` : entry.clue;
}

/**
 * A canonical form of the full gloss, used to detect duplicate meanings.
 * Part-of-speech order is ignored because "v/n" and "n/v" are the same label.
 */
export function getGlossKey(entry: Pick<Entry, 'pos' | 'clue'>): string {
  const pos = [...entry.pos]
    .map((token) => token.toLowerCase())
    .sort()
    .join('/');
  const clue = entry.clue.normalize('NFKC').replace(/\s+/g, ' ').trim();
  return `${pos}|${clue}`;
}
