-- 006_mistakes_streak.sql
-- Strict MISTAKES-only mistake clearing: add the internal, per-mistake
-- consecutive-correct streak to `user_mistakes`.
--
-- `mistakes_correct_streak` is completely separate from the global
-- `user_entry_progress.correct_streak` / `learned` state. It starts at 0 for
-- every existing and new row (a NOT NULL column with a constant DEFAULT
-- backfills existing rows with 0; nothing is copied from global progress).
-- A wrong answer anywhere resets it to 0; only a correct answer in an active
-- MISTAKES-scoped session increments it, and reaching 2 resolves the mistake
-- (`active = 0`, `resolved_at` set, streak reset to 0). Global LEARNED never
-- resolves a mistake on its own.
--
-- The column is internal: it is never exposed in any API request or response,
-- and no endpoint is added or changed.
--
-- Idempotency: the ADD COLUMN is guarded by information_schema.COLUMNS, so
-- running this file by hand a second time (or re-running `pnpm db:migrate`
-- after it was recorded) is a no-op. Existing non-zero streak values are
-- preserved by such a rerun. No other table, column, or row is changed.

SET @ket_has_mistakes_streak := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'user_mistakes'
    AND COLUMN_NAME = 'mistakes_correct_streak'
);
SET @ket_sql := IF(
  @ket_has_mistakes_streak = 0,
  'ALTER TABLE `user_mistakes` ADD COLUMN `mistakes_correct_streak` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `active`',
  'DO 0'
);
PREPARE ket_stmt FROM @ket_sql;
EXECUTE ket_stmt;
DEALLOCATE PREPARE ket_stmt;
