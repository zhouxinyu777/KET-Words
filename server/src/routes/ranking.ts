import { Router } from 'express';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { AppConfig } from '../config.ts';
import { createRequireAuth, getAuth } from '../auth/session.ts';
import { asyncHandler } from '../http/errors.ts';

interface RankingRow extends RowDataPacket {
  id: string;
  username: string;
  learned: number | string | null;
  learning: number | string | null;
}

interface RankedUser {
  id: string;
  username: string;
  learned: number;
  learning: number;
  rank: number;
}

/** One public ranking row. Deliberately carries no email, password, or hash. */
export interface RankingEntry {
  rank: number;
  username: string;
  learned: number;
  learning: number;
  isCurrentUser: boolean;
}

export const RANKING_TOP_LIMIT = 10;

/**
 * Case-insensitive username comparison used only to order displayed ties.
 * Account usernames are ASCII (registration allows A-Z, a-z, 0-9, _, ., -),
 * so lower-casing is an exact case-insensitive ordering.
 */
function compareUsernames(a: string, b: string): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/**
 * GET /api/ranking
 *
 * Requires auth. Ranks every registered account (the shared guest account is a
 * normal account and is included) by all-libraries progress:
 *   learned  = progress rows with learned = 1
 *   learning = progress rows with learned = 0 AND seen_count > 0
 * Higher learned first, then higher learning. Equal (learned, learning) pairs
 * share a competition rank (1, 2, 2, 4). Username (case-insensitive) and then
 * user id order the displayed ties; they never affect the rank itself.
 *
 * Returns the top 10 and the caller's own row (even when outside the top 10),
 * plus the total number of registered accounts. No schema is involved.
 */
export function createRankingRouter(pool: Pool, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(pool, config);

  router.get(
    '/',
    requireAuth,
    asyncHandler(async (_req, res) => {
      const currentUserId = getAuth(res).user.id;

      // Every registered account is included via the LEFT JOIN; accounts with
      // no progress rows count as learned 0 / learning 0.
      const [rows] = await pool.query<RankingRow[]>(
        'SELECT u.`id`, u.`username`, ' +
          'COALESCE(g.`learned`, 0) AS `learned`, COALESCE(g.`learning`, 0) AS `learning` ' +
          'FROM `users` u ' +
          'LEFT JOIN (' +
          'SELECT `user_id`, ' +
          'SUM(CASE WHEN `learned` = 1 THEN 1 ELSE 0 END) AS `learned`, ' +
          'SUM(CASE WHEN `learned` = 0 AND `seen_count` > 0 THEN 1 ELSE 0 END) AS `learning` ' +
          'FROM `user_entry_progress` GROUP BY `user_id`' +
          ') g ON g.`user_id` = u.`id`',
      );

      const sorted = rows
        .map((row) => ({
          id: row.id,
          username: row.username,
          learned: Number(row.learned ?? 0),
          learning: Number(row.learning ?? 0),
        }))
        .sort(
          (a, b) =>
            b.learned - a.learned ||
            b.learning - a.learning ||
            compareUsernames(a.username, b.username) ||
            (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
        );

      // Competition ranking: rank = 1 + the number of users with strictly
      // better (learned, learning) counts. The first user of a tie group takes
      // its 1-based position; every user in the group shares that rank.
      let rank = 0;
      let previousLearned: number | null = null;
      let previousLearning: number | null = null;
      const ranked: RankedUser[] = sorted.map((user, index) => {
        if (user.learned !== previousLearned || user.learning !== previousLearning) {
          rank = index + 1;
          previousLearned = user.learned;
          previousLearning = user.learning;
        }
        return { ...user, rank };
      });

      const current = ranked.find((user) => user.id === currentUserId);
      if (!current) {
        // requireAuth resolved this account from `users`; a missing row would
        // mean the table changed between the auth lookup and this query.
        throw new Error('Authenticated user is missing from the ranking query.');
      }

      const toEntry = (user: RankedUser): RankingEntry => ({
        rank: user.rank,
        username: user.username,
        learned: user.learned,
        learning: user.learning,
        isCurrentUser: user.id === currentUserId,
      });

      res.status(200).json({
        entries: ranked.slice(0, RANKING_TOP_LIMIT).map(toEntry),
        currentUser: toEntry(current),
        totalUsers: ranked.length,
        topLimit: RANKING_TOP_LIMIT,
      });
    }),
  );

  return router;
}
