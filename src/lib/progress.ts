import type { EntryProgress, EntryStatus } from '../types';

/**
 * Derives the display status for an entry from its server progress row.
 * Missing rows (or rows with no answers) are NEW; an entry is LEARNED once the
 * server reports `learned` (two consecutive correct answers).
 */
export function getEntryStatus(progress?: EntryProgress): EntryStatus {
  if (!progress || progress.seen <= 0) return 'new';
  return progress.learned ? 'learned' : 'learning';
}
