// Database-state helpers for the QA harness (t6) and the t7 API suite.
// Table names follow server/migrations/001_initial_schema.sql.
import { readConfig } from './config.mjs';
import { listTables, countRows, queryRows, databaseExists, sqlNumber } from './mysql.mjs';
import { EXPECTED } from './fixtures.mjs';

export const TABLES = Object.freeze({
  libraries: 'libraries',
  groups: 'groups',
  entries: 'entries',
  users: 'users',
  authSessions: 'auth_sessions',
  progress: 'user_entry_progress',
  mistakes: 'user_mistakes',
  modeStats: 'user_mode_stats',
  dailyStats: 'user_daily_stats',
  sessions: 'test_sessions',
  sessionAnswers: 'test_session_answers',
  migrations: 'schema_migrations',
});

function byKey(rows) {
  return Object.fromEntries(rows.map(([key, value]) => [key, Number(value)]));
}

/** Collect table list + row counts + per-bank breakdown of the QA test DB. */
export function collectDbState(cfg = readConfig()) {
  const db = cfg.db.name;
  const exists = databaseExists(db, cfg);
  if (!exists) return { database: db, exists: false, tables: [], missingTables: Object.keys(TABLES), counts: {}, groupsByBank: {}, entriesByBank: {} };
  const tables = listTables(db, cfg);
  const counts = {};
  for (const table of tables) counts[table] = countRows(db, table, cfg);
  const groupsByBank = tables.includes('groups')
    ? byKey(queryRows('SELECT library_id, COUNT(*) FROM `groups` GROUP BY library_id', { database: db, cfg }))
    : {};
  const entriesByBank = tables.includes('entries')
    ? byKey(queryRows('SELECT library_id, COUNT(*) FROM entries GROUP BY library_id', { database: db, cfg }))
    : {};
  return {
    database: db,
    exists: true,
    tables,
    missingTables: Object.values(TABLES).filter((t) => !tables.includes(t)),
    counts,
    groupsByBank,
    entriesByBank,
  };
}

/** Assert the seeded vocabulary counts (3 / 76 / 2,843 plus per-bank splits). */
export function assertSeedCounts(state, expected = EXPECTED) {
  const errors = [];
  if (!state.exists) return [`database ${state.database} does not exist`];
  if (state.missingTables.length) errors.push(`missing tables: ${state.missingTables.join(', ')}`);
  const libs = state.counts.libraries;
  const groups = state.counts.groups;
  const entries = state.counts.entries;
  if (libs !== expected.libraries) errors.push(`libraries: expected ${expected.libraries}, got ${libs}`);
  if (groups !== expected.groups.total) errors.push(`groups: expected ${expected.groups.total}, got ${groups}`);
  if (entries !== expected.entries.total) errors.push(`entries: expected ${expected.entries.total}, got ${entries}`);
  for (const bank of expected.bankIds) {
    if (state.groupsByBank[bank] !== expected.groups[bank]) {
      errors.push(`groups[${bank}]: expected ${expected.groups[bank]}, got ${state.groupsByBank[bank]}`);
    }
    if (state.entriesByBank[bank] !== expected.entries[bank]) {
      errors.push(`entries[${bank}]: expected ${expected.entries[bank]}, got ${state.entriesByBank[bank]}`);
    }
  }
  return errors;
}

/** Count rows in one table of the test DB (for t7 DB assertions). */
export function tableCount(table, cfg = readConfig()) {
  return sqlNumber(`SELECT COUNT(*) FROM \`${table}\``, { database: cfg.db.name, cfg });
}

/**
 * Check for orphan rows; returns an object of check → count (all must be 0).
 *
 * R26 (migration 006): an active mistake that is also globally LEARNED is a
 * valid state (it stays active until two consecutive correct answers in active
 * MISTAKES-scoped sessions) and is deliberately NOT an orphan/invariant check.
 * Use learnedActiveMistakeCount() for that valid, potentially non-zero count.
 */
export function orphanChecks(cfg = readConfig()) {
  const db = cfg.db.name;
  const q = (sql) => sqlNumber(sql, { database: db, cfg });
  return {
    entriesWithoutGroup: q(
      'SELECT COUNT(*) FROM entries e LEFT JOIN `groups` g ON g.library_id = e.library_id AND g.id = e.group_id WHERE g.id IS NULL',
    ),
    groupsWithoutLibrary: q(
      'SELECT COUNT(*) FROM `groups` g LEFT JOIN libraries l ON l.id = g.library_id WHERE l.id IS NULL',
    ),
    progressWithoutUser: q('SELECT COUNT(*) FROM user_entry_progress p LEFT JOIN users u ON u.id = p.user_id WHERE u.id IS NULL'),
    progressWithoutEntry: q('SELECT COUNT(*) FROM user_entry_progress p LEFT JOIN entries e ON e.id = p.entry_id WHERE e.id IS NULL'),
    mistakesWithoutUser: q('SELECT COUNT(*) FROM user_mistakes m LEFT JOIN users u ON u.id = m.user_id WHERE u.id IS NULL'),
    mistakesWithoutEntry: q('SELECT COUNT(*) FROM user_mistakes m LEFT JOIN entries e ON e.id = m.entry_id WHERE e.id IS NULL'),
    sessionsWithoutUser: q('SELECT COUNT(*) FROM test_sessions s LEFT JOIN users u ON u.id = s.user_id WHERE u.id IS NULL'),
    sessionAnswersWithoutSession: q(
      'SELECT COUNT(*) FROM test_session_answers a LEFT JOIN test_sessions s ON s.id = a.session_id WHERE s.id IS NULL',
    ),
    authSessionsWithoutUser: q('SELECT COUNT(*) FROM auth_sessions a LEFT JOIN users u ON u.id = a.user_id WHERE u.id IS NULL'),
  };
}

/**
 * Valid R26 state count: active mistakes whose entry is also globally LEARNED.
 * This may legitimately be non-zero (learned-but-active rows stay in the active
 * mistake list until cleared by two MISTAKES-scoped corrects) and is reported
 * for visibility, never treated as an orphan/invariant violation.
 */
export function learnedActiveMistakeCount(cfg = readConfig()) {
  return sqlNumber(
    'SELECT COUNT(*) FROM user_mistakes m JOIN user_entry_progress p ' +
      'ON p.user_id = m.user_id AND p.entry_id = m.entry_id WHERE m.active = 1 AND p.learned = 1',
    { database: cfg.db.name, cfg },
  );
}

/** Columns in the test DB whose names look like a day-streak / practice-day field. */
export function findDayStreakColumns(cfg = readConfig()) {
  return queryRows(
    "SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND (COLUMN_NAME REGEXP 'day_?streak|streak_?days|practice_?days|daily_?streak') ORDER BY TABLE_NAME, COLUMN_NAME",
    { database: cfg.db.name, cfg },
  ).map(([table, column]) => `${table}.${column}`);
}