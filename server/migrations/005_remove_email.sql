-- 005_remove_email.sql
-- Accounts no longer collect or use an email address: registration asks only
-- for username + password, login is by username, and email is not part of the
-- public User JSON. Remove the legacy email unique key and column from users.
--
-- This is a destructive schema change for the email values, as requested by
-- the product owner. It does not touch any other account column, progress,
-- sessions, or settings. The migration is guarded by information_schema so
-- running it by hand twice (or on a database where the column is already gone)
-- is a no-op.

SET @ket_has_email_index := (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND INDEX_NAME = 'uq_users_email'
);
SET @ket_sql := IF(
  @ket_has_email_index > 0,
  'ALTER TABLE `users` DROP INDEX `uq_users_email`',
  'DO 0'
);
PREPARE ket_stmt FROM @ket_sql;
EXECUTE ket_stmt;
DEALLOCATE PREPARE ket_stmt;

SET @ket_has_email_column := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'email'
);
SET @ket_sql := IF(
  @ket_has_email_column > 0,
  'ALTER TABLE `users` DROP COLUMN `email`',
  'DO 0'
);
PREPARE ket_stmt FROM @ket_sql;
EXECUTE ket_stmt;
DEALLOCATE PREPARE ket_stmt;
