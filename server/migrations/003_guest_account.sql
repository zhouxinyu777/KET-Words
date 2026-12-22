-- 003_guest_account.sql
-- Provisions the shared guest account used by the login page's guest entry:
--   username "guest", email "guest@guest.com", password "12345678".
--
-- The row has a fixed UUID, so every environment and every login session
-- resolves to the same user row. Its settings are the requested defaults:
-- default_mode = 'en-zh' and auto_play_audio = 0.
--
-- Password hash: bcrypt (bcryptjs) cost 10, the same format and cost as
-- accounts created by POST /api/auth/register:
--   $2b$10$H836k.dQdVcpG6Yvk.N3HeXrYkV0oJraupLoFqvo1iDZnwtOVTe7u  ("12345678")
-- This is a deliberately shared, public demo credential, not a secret.
--
-- Idempotency and conflicts:
--   * INSERT ... SELECT ... WHERE NOT EXISTS inserts the row only when the
--     reserved guest id is not already the guest account. Running this file
--     again (or running the whole migration again) is a no-op.
--   * The users table's unique keys remain the final authority. If an
--     unrelated account already owns the username "guest", the email
--     "guest@guest.com", or the reserved guest id, the INSERT fails with a
--     duplicate-key error naming the conflicting key; the migration is not
--     recorded and no existing row is modified or deleted. Resolve the conflict
--     manually (rename or remove the conflicting account) and rerun.
--
-- No schema change, new column, or API endpoint: the login endpoint already
-- authenticates by username or email, and all sessions of this single user row
-- share the same progress and settings data. A guest row that already exists
-- with the exact reserved id/username/email is left untouched, so changes the
-- guest made later (password, settings, progress) are never reset by rerunning
-- this migration.

INSERT INTO `users` (`id`, `username`, `email`, `password_hash`, `auto_play_audio`, `default_mode`)
SELECT
  'b33293d5-21fc-4a30-927b-a9a2d167e16c',
  'guest',
  'guest@guest.com',
  '$2b$10$H836k.dQdVcpG6Yvk.N3HeXrYkV0oJraupLoFqvo1iDZnwtOVTe7u',
  0,
  'en-zh'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1
  FROM `users`
  WHERE `id` = 'b33293d5-21fc-4a30-927b-a9a2d167e16c'
    AND `username` = 'guest'
    AND `email` = 'guest@guest.com'
);
