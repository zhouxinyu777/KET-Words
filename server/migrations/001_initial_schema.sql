-- 001_initial_schema.sql
-- Initial schema for KET Words: vocabulary content, accounts, per-user
-- progress/mistakes/statistics, and test sessions.
--
-- Conventions:
--   * InnoDB, utf8mb4 / utf8mb4_0900_ai_ci (case-insensitive uniqueness for
--     usernames, emails, and entry ids; Chinese clues are stored natively).
--   * All timestamps are UTC DATETIME(3) values. The server sets the session
--     time zone to +00:00 on every pooled connection.
--   * `groups` is a reserved word in MySQL 8, so it is always backtick-quoted.
--   * Every user-owned row cascades on user deletion. Content rows cascade
--     from libraries -> groups -> entries.

CREATE TABLE IF NOT EXISTS `libraries` (
  `id` VARCHAR(32) NOT NULL,
  `title` VARCHAR(120) NOT NULL,
  `title_zh` VARCHAR(120) NULL,
  `description` VARCHAR(500) NOT NULL DEFAULT '',
  `order_index` INT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_libraries_order_index` (`order_index`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `groups` (
  `library_id` VARCHAR(32) NOT NULL,
  `id` VARCHAR(100) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `title_zh` VARCHAR(160) NULL,
  `order_index` INT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`library_id`, `id`),
  UNIQUE KEY `uq_groups_library_order` (`library_id`, `order_index`),
  CONSTRAINT `fk_groups_library`
    FOREIGN KEY (`library_id`) REFERENCES `libraries` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `entries` (
  `id` VARCHAR(191) NOT NULL,
  `library_id` VARCHAR(32) NOT NULL,
  `group_id` VARCHAR(100) NOT NULL,
  `term` VARCHAR(255) NOT NULL,
  `variants` JSON NOT NULL,
  `pos` JSON NOT NULL,
  `clue` TEXT NOT NULL,
  `order_index` INT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_entries_library_order` (`library_id`, `order_index`),
  KEY `idx_entries_library_group_order` (`library_id`, `group_id`, `order_index`),
  CONSTRAINT `fk_entries_group`
    FOREIGN KEY (`library_id`, `group_id`) REFERENCES `groups` (`library_id`, `id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `users` (
  `id` CHAR(36) NOT NULL,
  `username` VARCHAR(32) NOT NULL,
  `email` VARCHAR(254) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `auto_play_audio` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Server-side session records referenced by the `sid` claim of the auth JWT.
-- Deleting a row (logout / password change) revokes that token immediately.
CREATE TABLE IF NOT EXISTS `auth_sessions` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_auth_sessions_user` (`user_id`),
  KEY `idx_auth_sessions_expires` (`expires_at`),
  CONSTRAINT `fk_auth_sessions_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- One row per user and entry that has ever been answered.
-- `learned` is derived: the entry is LEARNED once `correct_streak` >= 2.
-- A wrong answer resets `correct_streak` to 0 and sets `learned` to 0.
CREATE TABLE IF NOT EXISTS `user_entry_progress` (
  `user_id` CHAR(36) NOT NULL,
  `entry_id` VARCHAR(191) NOT NULL,
  `learned` TINYINT(1) NOT NULL DEFAULT 0,
  `correct_streak` INT UNSIGNED NOT NULL DEFAULT 0,
  `seen_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `correct_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `wrong_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `last_answered_at` DATETIME(3) NULL,
  `learned_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`, `entry_id`),
  KEY `idx_progress_user_learned` (`user_id`, `learned`),
  KEY `idx_progress_entry` (`entry_id`),
  CONSTRAINT `fk_progress_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_progress_entry`
    FOREIGN KEY (`entry_id`) REFERENCES `entries` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Mistake notebook. Rows are kept after an entry is learned (active = 0) so
-- the history survives; a later wrong answer reactivates the row.
-- Active mistakes = `active = 1` (invariant: such entries have learned = 0).
CREATE TABLE IF NOT EXISTS `user_mistakes` (
  `user_id` CHAR(36) NOT NULL,
  `entry_id` VARCHAR(191) NOT NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `mistake_count` INT UNSIGNED NOT NULL DEFAULT 1,
  `first_mistaken_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_mistaken_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `resolved_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`, `entry_id`),
  KEY `idx_mistakes_user_active` (`user_id`, `active`, `last_mistaken_at`),
  KEY `idx_mistakes_entry` (`entry_id`),
  CONSTRAINT `fk_mistakes_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_mistakes_entry`
    FOREIGN KEY (`entry_id`) REFERENCES `entries` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Accuracy per library and practice mode. ('mixed' is a session mode only:
-- each individual answer still uses one of the three practice modes.)
CREATE TABLE IF NOT EXISTS `user_mode_stats` (
  `user_id` CHAR(36) NOT NULL,
  `library_id` VARCHAR(32) NOT NULL,
  `mode` VARCHAR(16) NOT NULL,
  `correct_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`, `library_id`, `mode`),
  KEY `idx_mode_stats_library` (`library_id`),
  CONSTRAINT `fk_mode_stats_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_mode_stats_library`
    FOREIGN KEY (`library_id`) REFERENCES `libraries` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_mode_stats_mode` CHECK (`mode` IN ('en-zh', 'zh-en', 'spelling'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Per-day answer totals (UTC date, `YYYY-MM-DD`). There is deliberately no
-- day-streak or practice-day column anywhere in this schema.
CREATE TABLE IF NOT EXISTS `user_daily_stats` (
  `user_id` CHAR(36) NOT NULL,
  `stat_date` DATE NOT NULL,
  `answered_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `correct_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`, `stat_date`),
  CONSTRAINT `fk_daily_stats_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- One row per started test. `entry_ids` is the ordered list of planned entry
-- ids (question order). `planned_count` is the resolved number of questions
-- (10, 20, or the full pool size for "all"). `library_id` is NULL only for a
-- cross-library mistakes re-test. Counters are incremented atomically when an
-- answer is submitted with this session's id.
CREATE TABLE IF NOT EXISTS `test_sessions` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `library_id` VARCHAR(32) NULL,
  `scope_type` VARCHAR(16) NOT NULL,
  `group_id` VARCHAR(100) NULL,
  `mode` VARCHAR(16) NOT NULL,
  `planned_count` INT UNSIGNED NOT NULL,
  `entry_ids` JSON NOT NULL,
  `status` VARCHAR(16) NOT NULL DEFAULT 'active',
  `answered_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `correct_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `completed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_sessions_user_started` (`user_id`, `started_at`),
  KEY `idx_sessions_user_status` (`user_id`, `status`),
  KEY `idx_sessions_user_completed` (`user_id`, `completed_at`),
  KEY `idx_sessions_library` (`library_id`),
  CONSTRAINT `fk_sessions_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_sessions_library`
    FOREIGN KEY (`library_id`) REFERENCES `libraries` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_sessions_scope_type`
    CHECK (`scope_type` IN ('library', 'group', 'mistakes')),
  CONSTRAINT `chk_sessions_mode`
    CHECK (`mode` IN ('en-zh', 'zh-en', 'spelling', 'mixed')),
  CONSTRAINT `chk_sessions_status`
    CHECK (`status` IN ('active', 'completed')),
  -- MySQL forbids CHECK constraints on columns with a foreign key referential
  -- action, so library_id presence for library/group scopes is enforced by the
  -- API; group_id has no foreign key and is checked here.
  CONSTRAINT `chk_sessions_scope_columns`
    CHECK (
      (`scope_type` = 'group' AND `group_id` IS NOT NULL)
      OR (`scope_type` <> 'group' AND `group_id` IS NULL)
    ),
  CONSTRAINT `chk_sessions_completed_at`
    CHECK (
      (`status` = 'completed' AND `completed_at` IS NOT NULL)
      OR (`status` = 'active' AND `completed_at` IS NULL)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- One row per question answered inside a test session. The primary key makes
-- (session, entry) answers unique, so a duplicate submission can never
-- double-count session totals or progress.
CREATE TABLE IF NOT EXISTS `test_session_answers` (
  `session_id` CHAR(36) NOT NULL,
  `entry_id` VARCHAR(191) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `mode` VARCHAR(16) NOT NULL,
  `correct` TINYINT(1) NOT NULL,
  `answered_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`session_id`, `entry_id`),
  KEY `idx_session_answers_user` (`user_id`),
  KEY `idx_session_answers_entry` (`entry_id`),
  CONSTRAINT `fk_session_answers_session`
    FOREIGN KEY (`session_id`) REFERENCES `test_sessions` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_session_answers_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_session_answers_entry`
    FOREIGN KEY (`entry_id`) REFERENCES `entries` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_session_answers_mode`
    CHECK (`mode` IN ('en-zh', 'zh-en', 'spelling'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
