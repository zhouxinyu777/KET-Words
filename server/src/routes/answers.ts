import { Router } from 'express';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { AppConfig } from '../config.ts';
import { evaluateAnswer } from '../answers/evaluate.ts';
import type { EvaluationEntry } from '../answers/evaluate.ts';
import { createRequireAuth, getAuth } from '../auth/session.ts';
import { withTransaction } from '../db/pool.ts';
import { isDuplicateEntryError, jsonStringArray } from '../db/values.ts';
import { ApiError, asyncHandler } from '../http/errors.ts';
import {
  addUnknownFieldIssues,
  assertNoIssues,
  readRequiredString,
  requireObjectBody,
} from '../http/validation.ts';
import type { FieldIssue } from '../http/validation.ts';
import { PRACTICE_MODES } from '../types.ts';
import type { PracticeMode } from '../types.ts';

interface AnswerEntryRow extends RowDataPacket {
  id: string;
  library_id: string;
  term: string;
  variants: unknown;
  pos: unknown;
  clue: string;
}

interface SessionLockRow extends RowDataPacket {
  id: string;
  status: string;
  scope_type: string;
  entry_ids: unknown;
}

interface ProgressRow extends RowDataPacket {
  learned: number | boolean;
  correct_streak: number;
  seen_count: number;
  correct_count: number;
  wrong_count: number;
  learned_at: Date | string | null;
}

interface MistakeStateRow extends RowDataPacket {
  active: number | boolean;
  mistakes_correct_streak?: number | string | null;
}

function toEvaluationEntry(row: AnswerEntryRow): EvaluationEntry {
  return {
    id: row.id,
    term: row.term,
    variants: jsonStringArray(row.variants),
    pos: jsonStringArray(row.pos),
    clue: row.clue,
  };
}

/**
 * POST /api/answers
 *
 * One call records exactly one answer for the signed-in user and atomically
 * updates every derived table:
 *   user_entry_progress  streak/learned/counters
 *   user_mistakes        active mistake on a wrong answer; cleared only by the
 *                        separate strict MISTAKES-only streak (migration 006)
 *   user_mode_stats      accuracy per library + practice mode
 *   user_daily_stats     per-UTC-day answered/correct totals
 *   test_sessions        answered/correct counters (+ test_session_answers)
 *
 * LEARNED rule: learned === (correctStreak >= 2). A wrong answer resets the
 * streak to 0, clears learned, and (re)activates the entry as a mistake.
 *
 * Mistake rule (separate from global LEARNED): a wrong answer in any scope
 * (including unscoped answers) activates/reactivates the `user_mistakes` row,
 * increments mistake_count, clears resolved_at, and resets the internal
 * `mistakes_correct_streak` to 0. Only a correct answer in an active
 * MISTAKES-scoped session increments that streak; the second consecutive one
 * resolves the mistake (`active = 0`, resolved_at set, streak reset to 0).
 * Correct answers outside MISTAKES and unscoped answers leave the mistake row
 * and its streak untouched, even when they make the entry globally LEARNED.
 */
export function createAnswersRouter(pool: Pool, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(pool, config);

  router.post(
    '/',
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = requireObjectBody(req.body);
      const issues: FieldIssue[] = [];
      addUnknownFieldIssues(body, ['entryId', 'mode', 'answer', 'sessionId'], issues);

      const entryId = readRequiredString(body, 'entryId', issues, { min: 1, max: 191 });
      const modeInput = readRequiredString(body, 'mode', issues, { min: 1, max: 32 });
      let mode: PracticeMode | undefined;
      if (modeInput !== undefined) {
        if ((PRACTICE_MODES as readonly string[]).includes(modeInput)) {
          mode = modeInput as PracticeMode;
        } else {
          issues.push({ field: 'mode', message: 'mode must be one of "en-zh", "zh-en", or "spelling".' });
        }
      }
      const answer = readRequiredString(body, 'answer', issues, { trim: false, min: 1, max: 500 });
      if (answer !== undefined && answer.trim().length === 0) {
        issues.push({ field: 'answer', message: 'answer must not be blank.' });
      }
      let sessionId: string | undefined;
      if (body.sessionId !== undefined) {
        if (typeof body.sessionId !== 'string') {
          issues.push({ field: 'sessionId', message: 'sessionId must be a string when provided.' });
        } else {
          const trimmed = body.sessionId.trim();
          if (trimmed.length === 0 || trimmed.length > 64) {
            issues.push({ field: 'sessionId', message: 'sessionId must be 1-64 characters.' });
          } else {
            sessionId = trimmed;
          }
        }
      }
      assertNoIssues(issues);

      const entryIdValue = entryId as string;
      const modeValue = mode as PracticeMode;
      const answerValue = answer as string;
      const auth = getAuth(res);

      const now = new Date();
      const today = now.toISOString().slice(0, 10);

      const result = await withTransaction(pool, async (connection) => {
        // 1. The target entry and its whole library (needed for synonym answers).
        const [entryRows] = await connection.query<AnswerEntryRow[]>(
          'SELECT `id`, `library_id`, `term`, `variants`, `pos`, `clue` ' +
            'FROM `entries` WHERE `id` = ? LIMIT 1',
          [entryIdValue],
        );
        const entryRow = entryRows[0];
        if (!entryRow) throw new ApiError(404, 'ENTRY_NOT_FOUND', 'Entry not found.');

        const [bankRows] = await connection.query<AnswerEntryRow[]>(
          'SELECT `id`, `library_id`, `term`, `variants`, `pos`, `clue` ' +
            'FROM `entries` WHERE `library_id` = ?',
          [entryRow.library_id],
        );
        const target = toEvaluationEntry(entryRow);
        const bank = bankRows.map(toEvaluationEntry);
        const correct = evaluateAnswer(target, bank, modeValue, answerValue);

        // 2. Optional session bookkeeping. Every check runs before any write so
        //    a rejected answer changes nothing at all.
        let mistakesSession = false;
        if (sessionId !== undefined) {
          const [sessionRows] = await connection.query<SessionLockRow[]>(
            'SELECT `id`, `status`, `scope_type`, `entry_ids` FROM `test_sessions` ' +
              'WHERE `id` = ? AND `user_id` = ? FOR UPDATE',
            [sessionId, auth.user.id],
          );
          const session = sessionRows[0];
          if (!session) throw new ApiError(404, 'SESSION_NOT_FOUND', 'Test session not found.');
          if (session.status !== 'active') {
            throw new ApiError(409, 'SESSION_NOT_ACTIVE', 'Test session is no longer active.');
          }
          if (!jsonStringArray(session.entry_ids).includes(entryRow.id)) {
            throw new ApiError(400, 'ENTRY_NOT_IN_SESSION', 'This entry is not part of the test session.');
          }
          // Only a correct answer inside an active MISTAKES-scoped session may
          // advance the separate mistakes-only streak.
          mistakesSession = session.scope_type === 'mistakes';
          try {
            await connection.query(
              'INSERT INTO `test_session_answers` ' +
                '(`session_id`, `entry_id`, `user_id`, `mode`, `correct`, `answered_at`) ' +
                'VALUES (?, ?, ?, ?, ?, ?)',
              [sessionId, entryRow.id, auth.user.id, modeValue, correct ? 1 : 0, now],
            );
          } catch (error) {
            if (isDuplicateEntryError(error)) {
              throw new ApiError(
                409,
                'ALREADY_ANSWERED',
                'This entry has already been answered in this test session.',
              );
            }
            throw error;
          }
        }

        // 3. Per-entry progress: streak counts consecutive correct answers.
        const [progressRows] = await connection.query<ProgressRow[]>(
          'SELECT `learned`, `correct_streak`, `seen_count`, `correct_count`, `wrong_count`, `learned_at` ' +
            'FROM `user_entry_progress` WHERE `user_id` = ? AND `entry_id` = ? FOR UPDATE',
          [auth.user.id, entryRow.id],
        );
        const previous = progressRows[0];
        const previousLearned = Boolean(previous?.learned ?? 0);
        const previousStreak = Number(previous?.correct_streak ?? 0);
        const previousSeen = Number(previous?.seen_count ?? 0);
        const previousCorrect = Number(previous?.correct_count ?? 0);
        const previousWrong = Number(previous?.wrong_count ?? 0);

        const correctStreak = correct ? previousStreak + 1 : 0;
        const learned = correctStreak >= 2;
        const seen = previousSeen + 1;
        const correctCount = previousCorrect + (correct ? 1 : 0);
        const wrongCount = previousWrong + (correct ? 0 : 1);

        let learnedAt: Date | null;
        if (!learned) {
          learnedAt = null;
        } else if (previousLearned) {
          learnedAt =
            previous?.learned_at instanceof Date
              ? previous.learned_at
              : previous?.learned_at
                ? new Date(previous.learned_at)
                : now;
        } else {
          learnedAt = now;
        }

        await connection.query(
          'INSERT INTO `user_entry_progress` ' +
            '(`user_id`, `entry_id`, `learned`, `correct_streak`, `seen_count`, `correct_count`, ' +
            '`wrong_count`, `last_answered_at`, `learned_at`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) AS new ' +
            'ON DUPLICATE KEY UPDATE `learned` = new.`learned`, `correct_streak` = new.`correct_streak`, ' +
            '`seen_count` = new.`seen_count`, `correct_count` = new.`correct_count`, ' +
            '`wrong_count` = new.`wrong_count`, `last_answered_at` = new.`last_answered_at`, ' +
            '`learned_at` = new.`learned_at`',
          [
            auth.user.id,
            entryRow.id,
            learned ? 1 : 0,
            correctStreak,
            seen,
            correctCount,
            wrongCount,
            now,
            learnedAt,
          ],
        );

        // 4. Mistake notebook (strict MISTAKES-only clearing, migration 006).
        //    wrong   -> active mistake, count increments, resolved_at cleared,
        //               mistakes-only streak reset to 0 (in every scope,
        //               including unscoped answers such as review attempts).
        //    correct -> only an active MISTAKES-scoped session advances the
        //               separate mistakes-only streak; the second consecutive
        //               one resolves the row. Correct answers in library/group/
        //               all-libraries sessions and unscoped answers leave the
        //               row and its streak untouched, even when the entry
        //               becomes globally LEARNED.
        //    Global LEARNED is never used to resolve a mistake.
        if (!correct) {
          await connection.query(
            'INSERT INTO `user_mistakes` ' +
              '(`user_id`, `entry_id`, `active`, `mistakes_correct_streak`, `mistake_count`, ' +
              '`first_mistaken_at`, `last_mistaken_at`, `resolved_at`) ' +
              'VALUES (?, ?, 1, 0, 1, ?, ?, NULL) AS new ' +
              'ON DUPLICATE KEY UPDATE `active` = 1, ' +
              '`mistakes_correct_streak` = 0, ' +
              '`mistake_count` = `user_mistakes`.`mistake_count` + 1, ' +
              '`last_mistaken_at` = new.`last_mistaken_at`, `resolved_at` = NULL',
            [auth.user.id, entryRow.id, now, now],
          );
        } else if (mistakesSession) {
          // Lock the mistake row so concurrent MISTAKES-scoped answers cannot
          // both read the same streak and double-increment (or lose a resolve).
          const [mistakeRows] = await connection.query<MistakeStateRow[]>(
            'SELECT `active`, `mistakes_correct_streak` FROM `user_mistakes` ' +
              'WHERE `user_id` = ? AND `entry_id` = ? FOR UPDATE',
            [auth.user.id, entryRow.id],
          );
          const mistakeRow = mistakeRows[0];
          if (mistakeRow && Boolean(mistakeRow.active)) {
            const mistakeStreak = Number(mistakeRow.mistakes_correct_streak ?? 0) + 1;
            if (mistakeStreak >= 2) {
              await connection.query(
                'UPDATE `user_mistakes` SET `active` = 0, `resolved_at` = ?, ' +
                  '`mistakes_correct_streak` = 0 ' +
                  'WHERE `user_id` = ? AND `entry_id` = ? AND `active` = 1',
                [now, auth.user.id, entryRow.id],
              );
            } else {
              await connection.query(
                'UPDATE `user_mistakes` SET `mistakes_correct_streak` = ? ' +
                  'WHERE `user_id` = ? AND `entry_id` = ? AND `active` = 1',
                [mistakeStreak, auth.user.id, entryRow.id],
              );
            }
          }
        }
        const [mistakeRows] = await connection.query<MistakeStateRow[]>(
          'SELECT `active` FROM `user_mistakes` WHERE `user_id` = ? AND `entry_id` = ? LIMIT 1',
          [auth.user.id, entryRow.id],
        );
        // The real row state: true while active, including when the entry is
        // globally LEARNED. Global LEARNED no longer clears a mistake.
        const mistakeActive = Boolean(mistakeRows[0]?.active);

        // 5. Accuracy by library + practice mode.
        await connection.query(
          'INSERT INTO `user_mode_stats` ' +
            '(`user_id`, `library_id`, `mode`, `correct_count`, `total_count`) VALUES (?, ?, ?, ?, 1) AS new ' +
            'ON DUPLICATE KEY UPDATE ' +
            '`correct_count` = `user_mode_stats`.`correct_count` + new.`correct_count`, ' +
            '`total_count` = `user_mode_stats`.`total_count` + 1',
          [auth.user.id, entryRow.library_id, modeValue, correct ? 1 : 0],
        );

        // 6. Per-UTC-day totals (no day-streak state is stored anywhere).
        await connection.query(
          'INSERT INTO `user_daily_stats` ' +
            '(`user_id`, `stat_date`, `answered_count`, `correct_count`) VALUES (?, ?, 1, ?) AS new ' +
            'ON DUPLICATE KEY UPDATE ' +
            '`answered_count` = `user_daily_stats`.`answered_count` + 1, ' +
            '`correct_count` = `user_daily_stats`.`correct_count` + new.`correct_count`',
          [auth.user.id, today, correct ? 1 : 0],
        );

        // 7. Session counters (the answer row was inserted above, so a duplicate
        //    could never reach this point).
        if (sessionId !== undefined) {
          await connection.query(
            'UPDATE `test_sessions` SET `answered_count` = `answered_count` + 1, ' +
              '`correct_count` = `correct_count` + ? WHERE `id` = ? AND `user_id` = ?',
            [correct ? 1 : 0, sessionId, auth.user.id],
          );
        }

        return {
          correct,
          entryId: entryRow.id,
          mode: modeValue,
          correctAnswer: { term: entryRow.term, clue: entryRow.clue, pos: target.pos },
          progress: {
            entryId: entryRow.id,
            status: learned ? 'learned' : 'learning',
            learned,
            correctStreak,
            seen,
            correct: correctCount,
            wrong: wrongCount,
            lastAnsweredAt: now.toISOString(),
          },
          mistakeActive,
        };
      });

      res.status(200).json(result);
    }),
  );

  return router;
}