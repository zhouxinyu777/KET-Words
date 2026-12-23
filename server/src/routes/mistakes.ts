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
  learned: number | boolean | null;
  correct_streak: number | null;
  seen_count: number | null;
  correct_count: number | null;
  wrong_count: number | null;
}

/**
 * GET /api/mistakes
 *
 * Returns the signed-in user's ACTIVE mistakes (user_mistakes.active = 1),
 * newest mistake first. Active mistakes are independent of global LEARNED:
 * an entry can be globally learned and still active here. A mistake is
 * cleared only by the strict MISTAKES-only rule (two consecutive correct
 * answers inside active MISTAKES-scoped sessions; migration 006), never by
 * global LEARNED and never by correct answers in other scopes or unscoped
 * answers. `progress.learned` / `progress.correctStreak` are the entry's real
 * global values; a later wrong answer reactivates a resolved row.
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
          'p.`learned`, p.`correct_streak`, p.`seen_count`, p.`correct_count`, p.`wrong_count` ' +
          'FROM `user_mistakes` m ' +
          'JOIN `entries` e ON e.`id` = m.`entry_id` ' +
          'LEFT JOIN `user_entry_progress` p ON p.`user_id` = m.`user_id` AND p.`entry_id` = m.`entry_id` ' +
          'WHERE m.`user_id` = ? AND m.`active` = 1 ' +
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
            learned: Boolean(row.learned),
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