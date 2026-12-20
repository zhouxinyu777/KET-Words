import { Router } from 'express';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { AppConfig } from '../config.ts';
import { createRequireAuth, getAuth } from '../auth/session.ts';
import { jsonStringArray, toIsoString } from '../db/values.ts';
import { asyncHandler } from '../http/errors.ts';
import type { Entry } from '../types.ts';

interface MistakeRow extends RowDataPacket {
  entry_id: string;
  mistake_count: number;
  first_mistaken_at: Date | string;
  last_mistaken_at: Date | string;
  library_id: string;
  group_id: string;
  term: string;
  variants: unknown;
  pos: unknown;
  clue: string;
  correct_streak: number | null;
  seen_count: number | null;
  correct_count: number | null;
  wrong_count: number | null;
}

/**
 * GET /api/mistakes
 *
 * Returns the signed-in user's ACTIVE mistakes, newest mistake first. An
 * active mistake is a wrong-answered entry that is not currently learned
 * (active = 1 and progress.learned = 0); resolving it as LEARNED removes it
 * from this list, and a later wrong answer reactivates it.
 */
export function createMistakesRouter(pool: Pool, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(pool, config);

  router.get(
    '/',
    requireAuth,
    asyncHandler(async (_req, res) => {
      const userId = getAuth(res).user.id;
      const [rows] = await pool.query<MistakeRow[]>(
        'SELECT m.`entry_id`, m.`mistake_count`, m.`first_mistaken_at`, m.`last_mistaken_at`, ' +
          'e.`library_id`, e.`group_id`, e.`term`, e.`variants`, e.`pos`, e.`clue`, ' +
          'p.`correct_streak`, p.`seen_count`, p.`correct_count`, p.`wrong_count` ' +
          'FROM `user_mistakes` m ' +
          'JOIN `entries` e ON e.`id` = m.`entry_id` ' +
          'LEFT JOIN `user_entry_progress` p ON p.`user_id` = m.`user_id` AND p.`entry_id` = m.`entry_id` ' +
          'WHERE m.`user_id` = ? AND m.`active` = 1 AND COALESCE(p.`learned`, 0) = 0 ' +
          'ORDER BY m.`last_mistaken_at` DESC, m.`entry_id` ASC',
        [userId],
      );

      const mistakes = rows.map((row) => {
        const entry: Entry = {
          id: row.entry_id,
          bank: row.library_id as Entry['bank'],
          groupId: row.group_id,
          term: row.term,
          variants: jsonStringArray(row.variants),
          pos: jsonStringArray(row.pos),
          clue: row.clue,
        };
        return {
          entryId: row.entry_id,
          mistakeCount: Number(row.mistake_count),
          firstMistakenAt: toIsoString(row.first_mistaken_at),
          lastMistakenAt: toIsoString(row.last_mistaken_at),
          entry,
          progress: {
            learned: false,
            correctStreak: Number(row.correct_streak ?? 0),
            seen: Number(row.seen_count ?? 0),
            correct: Number(row.correct_count ?? 0),
            wrong: Number(row.wrong_count ?? 0),
          },
        };
      });

      res.status(200).json({ mistakes });
    }),
  );

  return router;
}