/**
 * Pure "Word Garden" rules. The library page grows a botanical garland around
 * each group card as more of its entries have been explored (seen at least
 * once), and a quiz round celebrates the first 10-answer combo. Keeping the
 * mapping here makes the behaviour easy to unit-test without rendering.
 */

export type GardenState = 'dormant' | 'growing' | 'complete';

export interface GardenProgress {
  /** Entries answered at least once (seen > 0). */
  explored: number;
  total: number;
  learned: number;
  /** 0-100, rounded to one decimal so every explored entry moves the vine. */
  percent: number;
  state: GardenState;
  /** True only when the group has entries and every one of them is learned. */
  fullBloom: boolean;
}

export interface GardenStatsInput {
  /** Entries with seen > 0 (CollectionStats.practised). */
  practised: number;
  totalEntries: number;
  learnedCount: number;
}

export const COMBO_MILESTONE = 10;

/** Maps a group's explored/total counts onto garland fill and full-bloom state. */
export function getGardenProgress(stats: GardenStatsInput): GardenProgress {
  const total = Math.max(0, stats.totalEntries);
  const explored = Math.min(total, Math.max(0, stats.practised));
  const learned = Math.min(total, Math.max(0, stats.learnedCount));
  const percent = total > 0 ? Math.round((explored / total) * 1000) / 10 : 0;
  const state: GardenState =
    explored <= 0 ? 'dormant' : explored >= total ? 'complete' : 'growing';

  return {
    explored,
    total,
    learned,
    percent,
    state,
    fullBloom: isFullBloom({ totalEntries: total, learnedCount: learned }),
  };
}

/** "Full bloom" needs a non-empty group with every entry marked learned. */
export function isFullBloom(stats: Pick<GardenStatsInput, 'totalEntries' | 'learnedCount'>): boolean {
  return stats.totalEntries > 0 && stats.learnedCount === stats.totalEntries;
}

export interface ComboCelebrationInput {
  /** The current consecutive-correct run after the latest answer. */
  combo: number;
  /** The highest combo already reached earlier in this round. */
  bestCombo: number;
  /** Whether the round has already shown its one 10-combo celebration. */
  alreadyCelebrated: boolean;
  milestone?: number;
}

/**
 * Celebration cadence: once per round, on the first run that reaches the
 * milestone. Revisits, language switches, and a later second 10-streak do not
 * retrigger it.
 */
export function shouldCelebrateCombo({
  combo,
  bestCombo,
  alreadyCelebrated,
  milestone = COMBO_MILESTONE,
}: ComboCelebrationInput): boolean {
  return !alreadyCelebrated && bestCombo < milestone && combo >= milestone;
}
