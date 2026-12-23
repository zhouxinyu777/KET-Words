-- 004_libraries_scope.sql
-- Allows a test session whose scope spans all three libraries ("libraries").
--
-- The original `chk_sessions_scope_type` constraint (001_initial_schema) only
-- allowed 'library', 'group', and 'mistakes'. An all-libraries session has
-- scope_type = 'libraries', library_id = NULL, and group_id = NULL; the existing
-- `chk_sessions_scope_columns` constraint already requires group_id to be NULL
-- for every scope other than 'group', so only the scope_type list has to grow.
-- `library_id` presence is enforced by the API (MySQL forbids CHECK constraints
-- on columns with a foreign key referential action).
--
-- Idempotency: the old constraint is dropped only when it exists, then the
-- widened constraint is added under the same name. Running this file by hand a
-- second time (or re-running `pnpm db:migrate` after it was recorded) leaves the
-- schema in exactly the same state. No row, table, or column is touched.
--
-- Existing sessions keep their scope_type, so their data is unaffected.

SET @ket_has_scope_type_check := (
  SELECT COUNT(*)
  FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'test_sessions'
    AND CONSTRAINT_NAME = 'chk_sessions_scope_type'
    AND CONSTRAINT_TYPE = 'CHECK'
);

SET @ket_sql := IF(
  @ket_has_scope_type_check > 0,
  'ALTER TABLE `test_sessions` DROP CHECK `chk_sessions_scope_type`',
  'DO 0'
);
PREPARE ket_stmt FROM @ket_sql;
EXECUTE ket_stmt;
DEALLOCATE PREPARE ket_stmt;

SET @ket_sql := CONCAT(
  'ALTER TABLE `test_sessions` ADD CONSTRAINT `chk_sessions_scope_type` ',
  'CHECK (`scope_type` IN (''library'', ''group'', ''libraries'', ''mistakes''))'
);
PREPARE ket_stmt FROM @ket_sql;
EXECUTE ket_stmt;
DEALLOCATE PREPARE ket_stmt;
