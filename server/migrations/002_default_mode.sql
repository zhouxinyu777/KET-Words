-- 002_default_mode.sql
-- Account-scoped default test mode.
--
-- Adds `users.default_mode`: the test mode an account starts with when it
-- opens a new test. Allowed values are the session modes 'en-zh', 'zh-en',
-- 'spelling', and 'mixed'; the default is 'en-zh' for both existing and new
-- accounts. Adding a NOT NULL column with a default backfills every existing
-- row, so accounts created before this migration read back as 'en-zh'.
--
-- The column uses utf8mb4_bin so the CHECK constraint is exact and
-- case-sensitive: MySQL itself rejects 'EN-ZH', 'Mixed', or any other value
-- outside the four modes, not only the API.
--
-- The migration runner records this file in `schema_migrations` and skips it
-- on later runs (checksum-checked); every statement below is additionally
-- guarded through information_schema, so executing the file by hand a second
-- time is also a no-op.

SET @ket_has_default_mode := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'default_mode'
);

SET @ket_sql := IF(
  @ket_has_default_mode = 0,
  'ALTER TABLE `users` ADD COLUMN `default_mode` VARCHAR(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT ''en-zh'' AFTER `auto_play_audio`',
  'DO 0'
);
PREPARE ket_stmt FROM @ket_sql;
EXECUTE ket_stmt;
DEALLOCATE PREPARE ket_stmt;

SET @ket_has_default_mode_check := (
  SELECT COUNT(*)
  FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND CONSTRAINT_NAME = 'chk_users_default_mode'
    AND CONSTRAINT_TYPE = 'CHECK'
);

SET @ket_sql := IF(
  @ket_has_default_mode_check = 0,
  'ALTER TABLE `users` ADD CONSTRAINT `chk_users_default_mode` CHECK (`default_mode` IN (''en-zh'', ''zh-en'', ''spelling'', ''mixed''))',
  'DO 0'
);
PREPARE ket_stmt FROM @ket_sql;
EXECUTE ket_stmt;
DEALLOCATE PREPARE ket_stmt;
