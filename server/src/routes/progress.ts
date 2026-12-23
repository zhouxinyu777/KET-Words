import { Router } from 'express';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { AppConfig } from '../config.ts';
import { createRequireAuth, getAuth } from '../auth/session.ts';
import { toIsoOrNull } from '../db/values.ts';
import { asyncHandler } from '../http/errors.ts';
import { SESSION_COLUMNS, toSessionView } from '../sessions/view.ts';
import type { SessionRow, SessionView } from '../sessions/view.ts';
import { PRACTICE_MODES, isPracticeMode } from '../types.ts';
import type { PracticeMode } from '../types.ts';

interface ProgressRow extends RowDataPacket {
  entry_id: string;
  learned: number | boolean;
  correct_streak: number;
  seen_count: number;
  correct_count: number;
  wrong_count: number;
  last_answered_at: Date | string | null;
}

interface ModeStatRow extends RowDataPacket {
  library_id: string;
  mode: string;
  correct_count: number;
  total_count: number;
}

interface DailyStatRow extends RowDataPacket {
  day: string;
  answered_count: number;
  correct_count: number;
}

interface TodayRow extends RowDataPacket {
  answered_count: number;
  correct_count: number;
}

interface CountRow extends RowDataPacket {
  n: number | string;
}

interface IdRow extends RowDataPacket {
  id: string;
}

type EntryStatus = 'new' | 'learning' | 'learned';

export interface ProgressEntryView {
  entryId: string;
  status: EntryStatus;
  learned: boolean;
  correctStreak: number;
  seen: number;
  correct: number;
  wrong: number;
  lastAnsweredAt: string | null;
}

/**
 * GET /api/progress
 *
 * Per-entry progress plus aggregated counts, today's answered/correct totals,
 * mode accuracy, daily totals, and recent completed tests for the signed-in
 * user. There is deliberately no day-streak / practice-day field. The only
 * streaks are per-entry `correctStreak` (two in a row = LEARNED) and the
 * internal, never-exposed `user_mistakes.mistakes_correct_streak` (strict
 * MISTAKES-only mistake clearing; migration 006).
 *
 * `summary.activeMistakes` counts every `user_mistakes` row with active = 1,
 * including entries that are globally LEARNED (active mistakes are independent
 * of global LEARNED).
 */
export function createProgressRouter(pool: Pool, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(pool, config);

  router.get(
    '/',
    requireAuth,
    asyncHandler(async (_req, res) => {
      const userId = getAuth(res).user.id;
      const now = new Date();
      const today = now.toISOString().slice(0, 10);

      const [
        [progressRows],
        [totalEntryRows],
        [activeMistakeRows],
        [testsCompletedRows],
        [todayRows],
        [libraryRows],
        [modeRows],
        [dailyRows],
        [sessionRows],
      ] = await Promise.all([
        pool.query<ProgressRow[]>(
          'SELECT `entry_id`, `learned`, `correct_streak`, `seen_count`, `correct_count`, `wrong_count`, ' +
            '`last_answered_at` FROM `user_entry_progress` WHERE `user_id` = ? ORDER BY `entry_id` ASC',
          [userId],
        ),
        pool.query<CountRow[]>('SELECT COUNT(*) AS `n` FROM `entries`'),
        pool.query<CountRow[]>(
          'SELECT COUNT(*) AS `n` FROM `user_mistakes` WHERE `user_id` = ? AND `active` = 1',
          [userId],
        ),
        pool.query<CountRow[]>(
          "SELECT COUNT(*) AS `n` FROM `test_sessions` WHERE `user_id` = ? AND `status` = 'completed'",
          [userId],
        ),
        pool.query<TodayRow[]>(
          'SELECT `answered_count`, `correct_count` FROM `user_daily_stats` ' +
            'WHERE `user_id` = ? AND `stat_date` = ? LIMIT 1',
          [userId, today],
        ),
        pool.query<IdRow[]>('SELECT `id` FROM `libraries` ORDER BY `order_index` ASC, `id` ASC'),
        pool.query<ModeStatRow[]>(
          'SELECT `library_id`, `mode`, `correct_count`, `total_count` FROM `user_mode_stats` ' +
            'WHERE `user_id` = ?',
          [userId],
        ),
        pool.query<DailyStatRow[]>(
          "SELECT DATE_FORMAT(`stat_date`, '%Y-%m-%d') AS `day`, `answered_count`, `correct_count` " +
            'FROM `user_daily_stats` WHERE `user_id` = ? ORDER BY `stat_date` ASC',
          [userId],
        ),
        pool.query<SessionRow[]>(
          `SELECT ${SESSION_COLUMNS} FROM \`test_sessions\` ` +
            "WHERE `user_id` = ? AND `status` = 'completed' " +
            'ORDER BY `completed_at` DESC, `started_at` DESC, `id` DESC LIMIT 20',
          [userId],
        ),
      ]);

      const entries: Record<string, ProgressEntryView> = {};
      let learnedCount = 0;
      let totalAnswers = 0;
      let correctAnswers = 0;
      for (const row of progressRows) {
        const seen = Number(row.seen_count);
        if (seen <= 0) continue;
        const learned = Boolean(row.learned);
        const correct = Number(row.correct_count);
        if (learned) learnedCount += 1;
        totalAnswers += seen;
        correctAnswers += correct;
        entries[row.entry_id] = {
          entryId: row.entry_id,
          status: learned ? 'learned' : 'learning',
          learned,
          correctStreak: Number(row.correct_streak),
          seen,
          correct,
          wrong: Number(row.wrong_count),
          lastAnsweredAt: toIsoOrNull(row.last_answered_at),
        };
      }

      const practised = Object.keys(entries).length;
      const totalEntries = Number(totalEntryRows[0]?.n ?? 0);
      const todayRow = todayRows[0];
      const todayStats = {
        date: today,
        answered: Number(todayRow?.answered_count ?? 0),
        correct: Number(todayRow?.correct_count ?? 0),
      };

      const modeStats: Record<string, Record<PracticeMode, { correct: number; total: number }>> = {};
      for (const library of libraryRows) {
        const modes = {} as Record<PracticeMode, { correct: number; total: number }>;
        for (const mode of PRACTICE_MODES) modes[mode] = { correct: 0, total: 0 };
        modeStats[library.id] = modes;
      }
      for (const row of modeRows) {
        const libraryModes = modeStats[row.library_id];
        if (!libraryModes || !isPracticeMode(row.mode)) continue;
        libraryModes[row.mode] = {
          correct: Number(row.correct_count),
          total: Number(row.total_count),
        };
      }

      const dailyStats = dailyRows.map((row) => ({
        date: row.day,
        answered: Number(row.answered_count),
        correct: Number(row.correct_count),
      }));

      const sessions: SessionView[] = sessionRows.map(toSessionView);

      res.status(200).json({
        entries,
        summary: {
          totalEntries,
          practised,
          learned: learnedCount,
          learning: practised - learnedCount,
          new: Math.max(0, totalEntries - practised),
          totalAnswers,
          correctAnswers,
          accuracy: totalAnswers > 0 ? Math.round((correctAnswers / totalAnswers) * 100) : null,
          today: todayStats,
          activeMistakes: Number(activeMistakeRows[0]?.n ?? 0),
          testsCompleted: Number(testsCompletedRows[0]?.n ?? 0),
        },
        modeStats,
        dailyStats,
        sessions,
      });
    }),
  );

  return router;
}