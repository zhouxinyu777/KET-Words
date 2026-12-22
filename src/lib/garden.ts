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
  /**
   * True when no word is New anymore (every entry has been answered at least
   * once) but the group is not fully learned: the garden is sprouting.
   */
  sprouting: boolean;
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
  const fullBloom = isFullBloom({ totalEntries: total, learnedCount: learned });

  return {
    explored,
    total,
    learned,
    percent,
    state,
    fullBloom,
    sprouting: isSprouting({ practiced: explored, totalEntries: total, learnedCount: learned }),
  };
}

/** "Full bloom" needs a non-empty group with every entry marked learned. */
export function isFullBloom(stats: Pick<GardenStatsInput, 'totalEntries' | 'learnedCount'>): boolean {
  return stats.totalEntries > 0 && stats.learnedCount === stats.totalEntries;
}

/** Intermediate stage: no New words left, but not every word is learned yet. */
export function isSprouting(stats: {
  practiced: number;
  totalEntries: number;
  learnedCount: number;
}): boolean {
  const total = Math.max(0, stats.totalEntries);
  return (
    total > 0 &&
    stats.learnedCount < total &&
    Math.min(total, Math.max(0, stats.practiced)) >= total
  );
}

export interface ComboCelebrationInput {
  /** The current consecutive-correct run after the latest answer. */
  combo: number;
  /** Milestones already celebrated earlier in this same streak. */
  celebrated?: ReadonlySet<number>;
  milestone?: number;
}

/**
 * Celebration cadence: every positive multiple of the milestone (10, 20, 30,
 * ...) celebrates once when the run reaches it. Revisits and language switches
 * never call this again; a wrong answer starts a new streak (with an empty
 * `celebrated` set), so that streak can celebrate its own 10 again.
 */
export function shouldCelebrateCombo({
  combo,
  celebrated,
  milestone = COMBO_MILESTONE,
}: ComboCelebrationInput): boolean {
  if (!Number.isInteger(combo) || combo <= 0 || milestone <= 0) return false;
  if (combo % milestone !== 0) return false;
  return !celebrated?.has(combo);
}
