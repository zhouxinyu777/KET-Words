// Strict MISTAKES-only mistake clearing verification (t62 QA, requirement R26):
//   MISTAKE-06  Migration 006: fresh apply, 005 -> 006 upgrade, idempotency,
//               default 0 for existing rows, internal-only column, no data loss.
//   MISTAKE-07  Separate mistakes-only streak: wrong in any scope (incl.
//               unscoped/Review Words) activates/reactivates and resets to 0;
//               only a correct answer in an active MISTAKES-scoped session
//               increments it; two fresh consecutive MISTAKES-scoped corrects
//               resolve; global LEARNED is independent; correct answers outside
//               MISTAKES/unscoped neither increment nor clear.
//   MISTAKE-08  Read surfaces/session selection/status: GET /api/mistakes,
//               progress.activeMistakes and MISTAKES sessions include
//               learned-but-active rows with real learned/correctStreak;
//               mistakeActive reflects DB active; existing JSON keys unchanged.
//
// Runs against the real backend + isolated ket_words_test (plus transient
// ket_words_test_m6* scratch databases dropped in finally blocks). Only the
// QA test database is ever addressed. No Playwright/browser automation.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from '../lib/config.mjs';
import { runBackendStep } from '../lib/backend.mjs';
import { execSql, queryJson, sqlNumber } from '../lib/mysql.mjs';
import { orphanChecks, learnedActiveMistakeCount } from '../lib/verify.mjs';
import {
  ANSWER_KEYS,
  ANSWER_PROGRESS_KEYS,
  CONFIG,
  DB_NAME,
  ENTRIES,
  MISTAKE_KEYS,
  MISTAKE_PROGRESS_KEYS,
  answerCorrect,
  answerWrong,
  countRows,
  entry,
  getMistakes,
  getProgress,
  lit,
  mistakeRow,
  progressRow,
  registerUser,
  sortedKeys,
  startSession,
} from './helpers.mjs';

const MODE = 'en-zh';
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'server', 'migrations');
const MIGRATION_LOG = path.join(CONFIG.logDir, 't62-strict-mistakes-migrate.log');
const MIGRATION_FILES = [
  '001_initial_schema.sql',
  '002_default_mode.sql',
  '003_guest_account.sql',
  '004_libraries_scope.sql',
  '005_remove_email.sql',
];

function migrationSql(filename) {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8').replace(/\r\n/g, '\n');
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function scratchConfig(name) {
  return { ...CONFIG, db: { ...CONFIG.db, name } };
}

function dropScratchDb(name) {
  try {
    execSql(`DROP DATABASE IF EXISTS \`${name}\`;`, {
      allowNoDb: true,
      cfg: scratchConfig(name),
    });
  } catch {
    // Best-effort cleanup only; a leftover scratch test DB is not user data.
  }
}

function createScratchDb(name) {
  const cfg = scratchConfig(name);
  execSql(
    `DROP DATABASE IF EXISTS \`${name}\`;\n` +
      `CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;`,
    { allowNoDb: true, cfg },
  );
  return cfg;
}

/** Build a scratch database migrated only through 005 (006 left pending). */
function buildScratchAt005(name) {
  const cfg = createScratchDb(name);
  for (const file of MIGRATION_FILES) {
    execSql(migrationSql(file), { database: name, cfg });
  }
  const rows = MIGRATION_FILES.map((file) => {
    const version = file.replace(/\.sql$/, '');
    return `(${lit(version)}, ${lit(sha256(migrationSql(file)))})`;
  }).join(', ');
  execSql(
    'CREATE TABLE IF NOT EXISTS `schema_migrations` (' +
      '`version` VARCHAR(191) NOT NULL, `checksum` CHAR(64) NOT NULL, ' +
      '`applied_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), PRIMARY KEY (`version`)' +
      ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;\n" +
      `INSERT INTO \`schema_migrations\` (\`version\`, \`checksum\`) VALUES ${rows};`,
    { database: name, cfg },
  );
  return cfg;
}

function userMistakeColumns(cfg) {
  return queryJson(
    "SELECT JSON_OBJECT('column_name', COLUMN_NAME, 'column_type', COLUMN_TYPE, " +
      "'is_nullable', IS_NULLABLE, 'column_default', COLUMN_DEFAULT, 'position', ORDINAL_POSITION) AS x " +
      "FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_mistakes'",
    { database: cfg.db.name, cfg },
  );
}

function assertStreakColumn(cfg, label) {
  const columns = userMistakeColumns(cfg);
  const streak = columns.find((column) => column.column_name === 'mistakes_correct_streak');
  assert.ok(streak, `${label}: user_mistakes.mistakes_correct_streak exists`);
  assert.match(String(streak.column_type), /^int/i, `${label}: integer column type`);
  assert.equal(streak.is_nullable, 'NO', `${label}: NOT NULL`);
  assert.equal(String(streak.column_default), '0', `${label}: default 0`);
  const active = columns.find((column) => column.column_name === 'active');
  assert.ok(active, `${label}: active column exists`);
  assert.equal(
    Number(streak.position),
    Number(active.position) + 1,
    `${label}: streak column is added directly after active`,
  );
  return columns;
}

function migrationCount(cfg, version) {
  return sqlNumber(
    `SELECT COUNT(*) FROM schema_migrations WHERE version = ${lit(version)}`,
    { database: cfg.db.name, cfg },
  );
}

function scratchRow(cfg, userId, entryId) {
  return queryJson(
    `SELECT JSON_OBJECT('active', active, 'mistakes_correct_streak', mistakes_correct_streak, ` +
      `'mistake_count', mistake_count, 'resolved_at', resolved_at) AS x ` +
      `FROM user_mistakes WHERE user_id = ${lit(userId)} AND entry_id = ${lit(entryId)}`,
    { database: cfg.db.name, cfg },
  )[0];
}

async function mistakesSession(client) {
  return startSession(client, { scopeType: 'mistakes', mode: MODE, plannedCount: 'all', shuffle: false });
}

function pickUnused(ids, used) {
  const id = ids.find((candidate) => !used.has(candidate));
  if (!id) throw new Error('No unused entry available in the session');
  used.add(id);
  return id;
}

test('[MISTAKE-06] migration 006 adds the internal default-0 mistakes-only streak; fresh, 005-upgrade and reruns are safe', async () => {
  // --- the already-migrated main ket_words_test ---
  assert.equal(
    migrationCount(CONFIG, '006_mistakes_streak'),
    1,
    '006_mistakes_streak is recorded exactly once on ket_words_test',
  );
  const checksum = queryJson(
    "SELECT JSON_OBJECT('checksum', checksum) AS x FROM schema_migrations WHERE version = '006_mistakes_streak'",
    { database: DB_NAME },
  )[0]?.checksum;
  assert.match(String(checksum), /^[0-9a-f]{64}$/, '006 has a sha-256 checksum');
  assertStreakColumn(CONFIG, 'ket_words_test');

  const freshName = 'ket_words_test_m6fresh';
  try {
    // --- fresh database: 001-006 apply in order and seed still works ---
    const freshCfg = createScratchDb(freshName);
    const first = await runBackendStep('migrate', { cfg: freshCfg, logFile: MIGRATION_LOG });
    assert.equal(first.code, 0, `fresh migrate failed: ${first.stderr || first.stdout}`);
    assert.match(`${first.stdout}\n${first.stderr}`, /6 migration\(s\) applied, 0 already applied/);
    assert.match(`${first.stdout}\n${first.stderr}`, /Applied migration 006_mistakes_streak\.sql/);
    assert.equal(migrationCount(freshCfg, '006_mistakes_streak'), 1, 'fresh DB records 006 once');
    assert.equal(
      sqlNumber('SELECT COUNT(*) FROM schema_migrations', { database: freshName, cfg: freshCfg }),
      6,
      'fresh DB records all six migrations',
    );
    assertStreakColumn(freshCfg, 'fresh DB');
    const seed = await runBackendStep('seed', { cfg: freshCfg, logFile: MIGRATION_LOG });
    assert.equal(seed.code, 0, `fresh seed failed: ${seed.stderr || seed.stdout}`);
    assert.equal(sqlNumber('SELECT COUNT(*) FROM libraries', { database: freshName, cfg: freshCfg }), 3);
    assert.equal(sqlNumber('SELECT COUNT(*) FROM `groups`', { database: freshName, cfg: freshCfg }), 76);
    assert.equal(sqlNumber('SELECT COUNT(*) FROM entries', { database: freshName, cfg: freshCfg }), 2843);
    const freshRerun = await runBackendStep('migrate', { cfg: freshCfg, logFile: MIGRATION_LOG });
    assert.equal(freshRerun.code, 0);
    assert.match(`${freshRerun.stdout}\n${freshRerun.stderr}`, /0 migration\(s\) applied, 6 already applied/);
    assert.equal(migrationCount(freshCfg, '006_mistakes_streak'), 1);
  } finally {
    dropScratchDb(freshName);
  }

  const upgradeName = 'ket_words_test_m6upgrade';
  try {
    // --- database at 005 with existing active/resolved mistake rows ---
    const cfg = buildScratchAt005(upgradeName);
    const seed = await runBackendStep('seed', { cfg, logFile: MIGRATION_LOG });
    assert.equal(seed.code, 0, `005 seed failed: ${seed.stderr || seed.stdout}`);
    assert.equal(
      userMistakeColumns(cfg).some((column) => column.column_name === 'mistakes_correct_streak'),
      false,
      'pre-006 user_mistakes has no mistakes-only streak column',
    );
    const userId = crypto.randomUUID();
    const activeEntry = 'units:unit-01:abroad';
    const resolvedEntry = 'units:unit-01:able';
    execSql(
      `INSERT INTO users (id, username, password_hash) VALUES (${lit(userId)}, 'm6_upgrade_user', 'x')`,
      { database: upgradeName, cfg },
    );
    execSql(
      'INSERT INTO user_mistakes (user_id, entry_id, active, mistake_count, first_mistaken_at, last_mistaken_at, resolved_at) VALUES ' +
        `(${lit(userId)}, ${lit(activeEntry)}, 1, 1, NOW(3), NOW(3), NULL), ` +
        `(${lit(userId)}, ${lit(resolvedEntry)}, 0, 3, NOW(3), NOW(3), NOW(3))`,
      { database: upgradeName, cfg },
    );
    const countsBefore = {
      users: sqlNumber('SELECT COUNT(*) FROM users', { database: upgradeName, cfg }),
      mistakes: sqlNumber('SELECT COUNT(*) FROM user_mistakes', { database: upgradeName, cfg }),
      progress: sqlNumber('SELECT COUNT(*) FROM user_entry_progress', { database: upgradeName, cfg }),
      entries: sqlNumber('SELECT COUNT(*) FROM entries', { database: upgradeName, cfg }),
    };

    const migrate = await runBackendStep('migrate', { cfg, logFile: MIGRATION_LOG });
    assert.equal(migrate.code, 0, `005 -> 006 migrate failed: ${migrate.stderr || migrate.stdout}`);
    assert.match(`${migrate.stdout}\n${migrate.stderr}`, /1 migration\(s\) applied, 5 already applied/);
    assert.match(`${migrate.stdout}\n${migrate.stderr}`, /Applied migration 006_mistakes_streak\.sql/);
    assert.equal(migrationCount(cfg, '006_mistakes_streak'), 1, '006 recorded once on upgrade');
    assertStreakColumn(cfg, '005 -> 006 upgrade');
    const activeRow = scratchRow(cfg, userId, activeEntry);
    const resolvedRow = scratchRow(cfg, userId, resolvedEntry);
    assert.deepEqual(
      {
        active: Number(activeRow.active),
        streak: Number(activeRow.mistakes_correct_streak),
        count: Number(activeRow.mistake_count),
        resolvedAt: activeRow.resolved_at,
      },
      { active: 1, streak: 0, count: 1, resolvedAt: null },
      'existing active row defaults to streak 0 with history intact',
    );
    assert.equal(Number(resolvedRow.active), 0, 'existing resolved row stays resolved');
    assert.equal(Number(resolvedRow.mistakes_correct_streak), 0, 'existing resolved row defaults to streak 0');
    assert.equal(Number(resolvedRow.mistake_count), 3, 'existing mistake_count preserved');
    assert.ok(resolvedRow.resolved_at, 'existing resolved_at preserved');
    assert.deepEqual(
      {
        users: sqlNumber('SELECT COUNT(*) FROM users', { database: upgradeName, cfg }),
        mistakes: sqlNumber('SELECT COUNT(*) FROM user_mistakes', { database: upgradeName, cfg }),
        progress: sqlNumber('SELECT COUNT(*) FROM user_entry_progress', { database: upgradeName, cfg }),
        entries: sqlNumber('SELECT COUNT(*) FROM entries', { database: upgradeName, cfg }),
      },
      countsBefore,
      '006 changes no row counts and adds no data',
    );

    // A non-zero streak must survive a hand rerun and a migration-runner rerun.
    execSql(
      `UPDATE user_mistakes SET mistakes_correct_streak = 1 WHERE user_id = ${lit(userId)} AND entry_id = ${lit(activeEntry)}`,
      { database: upgradeName, cfg },
    );
    execSql(migrationSql('006_mistakes_streak.sql'), { database: upgradeName, cfg });
    execSql(migrationSql('006_mistakes_streak.sql'), { database: upgradeName, cfg });
    assert.equal(
      userMistakeColumns(cfg).filter((column) => column.column_name === 'mistakes_correct_streak').length,
      1,
      'hand-running 006 twice keeps exactly one streak column',
    );
    const rerun = await runBackendStep('migrate', { cfg, logFile: MIGRATION_LOG });
    assert.equal(rerun.code, 0, `006 rerun failed: ${rerun.stderr || rerun.stdout}`);
    assert.match(`${rerun.stdout}\n${rerun.stderr}`, /0 migration\(s\) applied, 6 already applied/);
    assert.equal(migrationCount(cfg, '006_mistakes_streak'), 1);
    assert.equal(
      Number(scratchRow(cfg, userId, activeEntry).mistakes_correct_streak),
      1,
      'reruns preserve an existing non-zero streak value',
    );
    assert.equal(Number(scratchRow(cfg, userId, resolvedEntry).mistakes_correct_streak), 0);
  } finally {
    dropScratchDb(upgradeName);
  }
});

test('[MISTAKE-07] strict MISTAKES-only streak: wrong anywhere resets, only active MISTAKES-scoped corrects count, global learned is independent', async () => {
  const { client, userId } = await registerUser('strict7');
  const used = new Set();
  const streakOf = (entryId) => Number(mistakeRow(userId, entryId).mistakes_correct_streak);
  const activeOf = (entryId) => Number(mistakeRow(userId, entryId).active);

  // --- 1. Wrong in a library session resets a streak of 1 to 0. ---
  const librarySession = await startSession(client, {
    scopeType: 'library', libraryId: 'units', mode: MODE, plannedCount: 50, shuffle: false,
  });
  const libraryEntry = await entry(pickUnused(librarySession.entryIds, used));
  await answerWrong(client, libraryEntry, MODE);
  assert.deepEqual(
    { active: activeOf(libraryEntry.id), streak: streakOf(libraryEntry.id) },
    { active: 1, streak: 0 },
    'wrong unscoped activates the mistake with streak 0',
  );
  let session = await mistakesSession(client);
  assert.ok(session.entryIds.includes(libraryEntry.id), 'MISTAKES session includes the active entry');
  let body = await answerCorrect(client, libraryEntry, MODE, session.id);
  assert.equal(body.mistakeActive, true);
  assert.equal(streakOf(libraryEntry.id), 1, 'a correct answer in an active MISTAKES-scoped session increments the streak');
  body = await answerWrong(client, libraryEntry, MODE, librarySession.id);
  assert.equal(body.correct, false);
  assert.equal(body.mistakeActive, true);
  assert.equal(activeOf(libraryEntry.id), 1);
  assert.equal(streakOf(libraryEntry.id), 0, 'a wrong answer in a library session resets the mistakes-only streak');

  // --- 2. Wrong in a group session resets 1 -> 0. ---
  const groupSession = await startSession(client, {
    scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: MODE, plannedCount: 'all', shuffle: false,
  });
  const groupEntry = await entry(pickUnused(groupSession.entryIds, used));
  await answerWrong(client, groupEntry, MODE);
  session = await mistakesSession(client);
  body = await answerCorrect(client, groupEntry, MODE, session.id);
  assert.equal(body.mistakeActive, true);
  assert.equal(streakOf(groupEntry.id), 1);
  body = await answerWrong(client, groupEntry, MODE, groupSession.id);
  assert.equal(body.mistakeActive, true);
  assert.equal(streakOf(groupEntry.id), 0, 'a wrong answer in a group session resets the mistakes-only streak');

  // --- 3. Wrong in an all-libraries session resets 1 -> 0. ---
  const allLibrariesSession = await startSession(client, {
    scopeType: 'libraries', mode: MODE, plannedCount: 50, shuffle: false,
  });
  const allLibrariesEntry = await entry(pickUnused(allLibrariesSession.entryIds, used));
  await answerWrong(client, allLibrariesEntry, MODE);
  session = await mistakesSession(client);
  body = await answerCorrect(client, allLibrariesEntry, MODE, session.id);
  assert.equal(streakOf(allLibrariesEntry.id), 1);
  body = await answerWrong(client, allLibrariesEntry, MODE, allLibrariesSession.id);
  assert.equal(body.mistakeActive, true);
  assert.equal(streakOf(allLibrariesEntry.id), 0, 'a wrong answer in an all-libraries session resets the mistakes-only streak');

  // --- 4. Wrong inside MISTAKES resets; then two fresh MISTAKES-scoped corrects are required. ---
  const mistakesEntry = ENTRIES.above;
  used.add(mistakesEntry.id);
  await answerWrong(client, mistakesEntry, MODE);
  let first = await mistakesSession(client);
  body = await answerCorrect(client, mistakesEntry, MODE, first.id);
  assert.equal(body.mistakeActive, true);
  assert.equal(streakOf(mistakesEntry.id), 1);
  let second = await mistakesSession(client);
  body = await answerWrong(client, mistakesEntry, MODE, second.id);
  assert.equal(body.mistakeActive, true);
  assert.equal(activeOf(mistakesEntry.id), 1);
  assert.equal(streakOf(mistakesEntry.id), 0, 'a wrong answer inside a MISTAKES session resets the streak to 0');
  first = await mistakesSession(client);
  body = await answerCorrect(client, mistakesEntry, MODE, first.id);
  assert.equal(body.mistakeActive, true, 'one fresh MISTAKES-scoped correct is not enough');
  assert.equal(streakOf(mistakesEntry.id), 1);
  second = await mistakesSession(client);
  body = await answerCorrect(client, mistakesEntry, MODE, second.id);
  assert.equal(body.mistakeActive, false, 'two fresh consecutive MISTAKES-scoped corrects resolve the mistake');
  assert.equal(activeOf(mistakesEntry.id), 0);
  assert.equal(streakOf(mistakesEntry.id), 0);
  assert.ok(mistakeRow(userId, mistakesEntry.id).resolved_at, 'resolved_at set on resolution');

  // --- 5. Wrong unscoped (the Review Words answer shape) resets 1 -> 0. ---
  const unscopedEntry = ENTRIES.afraid;
  used.add(unscopedEntry.id);
  await answerWrong(client, unscopedEntry, MODE);
  session = await mistakesSession(client);
  body = await answerCorrect(client, unscopedEntry, MODE, session.id);
  assert.equal(body.mistakeActive, true);
  assert.equal(streakOf(unscopedEntry.id), 1);
  body = await answerWrong(client, unscopedEntry, MODE); // no sessionId
  assert.equal(body.mistakeActive, true);
  assert.equal(activeOf(unscopedEntry.id), 1);
  assert.equal(streakOf(unscopedEntry.id), 0, 'an unscoped wrong answer resets the mistakes-only streak');

  // --- 6. A word already globally LEARNED still needs two fresh MISTAKES-scoped corrects. ---
  const learnedEntry = ENTRIES.aeroplane;
  used.add(learnedEntry.id);
  // First make it globally learned with no mistake row at all.
  await answerCorrect(client, learnedEntry, MODE);
  await answerCorrect(client, learnedEntry, MODE);
  assert.equal(mistakeRow(userId, learnedEntry.id), undefined, 'no mistake row before any wrong answer');
  assert.equal((await getProgress(client)).entries[learnedEntry.id].learned, true);
  // Wrong answer activates it and clears global learned.
  body = await answerWrong(client, learnedEntry, MODE);
  assert.equal(body.progress.learned, false);
  assert.equal(body.progress.correctStreak, 0);
  assert.equal(body.mistakeActive, true);
  assert.deepEqual(
    { active: activeOf(learnedEntry.id), streak: streakOf(learnedEntry.id), count: Number(mistakeRow(userId, learnedEntry.id).mistake_count) },
    { active: 1, streak: 0, count: 1 },
  );
  // Two corrects outside MISTAKES make it globally LEARNED again but leave the
  // active mistake and its streak untouched.
  body = await answerCorrect(client, learnedEntry, MODE);
  assert.equal(body.mistakeActive, true);
  body = await answerCorrect(client, learnedEntry, MODE);
  assert.equal(body.progress.learned, true);
  assert.equal(body.progress.correctStreak, 2);
  assert.equal(body.mistakeActive, true, 'global LEARNED does not clear the active mistake');
  assert.equal(activeOf(learnedEntry.id), 1);
  assert.equal(streakOf(learnedEntry.id), 0, 'outside corrects never advance the mistakes-only streak');
  let list = await getMistakes(client);
  const listed = list.find((mistake) => mistake.entryId === learnedEntry.id);
  assert.ok(listed, 'learned-but-active row stays in GET /api/mistakes');
  assert.equal(listed.progress.learned, true, 'mistake progress reports real global learned state');
  assert.equal(listed.progress.correctStreak, 2);
  assert.equal(
    (await getProgress(client)).summary.activeMistakes,
    list.length,
    'progress.activeMistakes counts learned-but-active rows',
  );
  // First MISTAKES-scoped correct: streak 1, still active, still globally learned.
  first = await mistakesSession(client);
  assert.ok(first.entryIds.includes(learnedEntry.id), 'MISTAKES session selects the learned-but-active row');
  body = await answerCorrect(client, learnedEntry, MODE, first.id);
  assert.equal(body.progress.learned, true);
  assert.equal(body.mistakeActive, true, 'one MISTAKES-scoped correct does not clear a learned-but-active mistake');
  assert.equal(activeOf(learnedEntry.id), 1);
  assert.equal(streakOf(learnedEntry.id), 1);
  assert.ok((await getMistakes(client)).some((mistake) => mistake.entryId === learnedEntry.id));
  // Corrects outside MISTAKES (group + unscoped) between the two do not clear or
  // advance the streak.
  const betweenGroup = await startSession(client, {
    scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: MODE, plannedCount: 'all', shuffle: false,
  });
  assert.ok(betweenGroup.entryIds.includes(learnedEntry.id));
  body = await answerCorrect(client, learnedEntry, MODE, betweenGroup.id);
  assert.equal(body.mistakeActive, true);
  assert.equal(activeOf(learnedEntry.id), 1);
  assert.equal(streakOf(learnedEntry.id), 1, 'a group correct leaves streak 1 unchanged');
  body = await answerCorrect(client, learnedEntry, MODE); // unscoped
  assert.equal(body.mistakeActive, true);
  assert.equal(streakOf(learnedEntry.id), 1, 'an unscoped correct leaves streak 1 unchanged');
  // Second consecutive MISTAKES-scoped correct resolves it while global learned stays true.
  second = await mistakesSession(client);
  assert.ok(second.entryIds.includes(learnedEntry.id));
  body = await answerCorrect(client, learnedEntry, MODE, second.id);
  assert.equal(body.progress.learned, true, 'global learned stays true after resolution');
  assert.equal(body.mistakeActive, false, 'second consecutive MISTAKES-scoped correct resolves the row');
  assert.equal(activeOf(learnedEntry.id), 0);
  assert.equal(streakOf(learnedEntry.id), 0);
  assert.ok(mistakeRow(userId, learnedEntry.id).resolved_at);
  list = await getMistakes(client);
  assert.ok(!list.some((mistake) => mistake.entryId === learnedEntry.id), 'resolved row leaves the active list');
  // A later correct after resolution is inert; a later wrong reactivates and resets.
  body = await answerCorrect(client, learnedEntry, MODE);
  assert.equal(body.mistakeActive, false);
  assert.equal(activeOf(learnedEntry.id), 0);
  assert.equal(streakOf(learnedEntry.id), 0);
  body = await answerWrong(client, learnedEntry, MODE);
  assert.equal(body.mistakeActive, true);
  assert.equal(activeOf(learnedEntry.id), 1);
  assert.equal(streakOf(learnedEntry.id), 0, 'a later wrong reactivates with streak 0');
  assert.equal(Number(mistakeRow(userId, learnedEntry.id).mistake_count), 2, 'reactivation increments mistake_count');
});

test('[MISTAKE-07] two simultaneous MISTAKES-scoped correct answers on the same active mistake resolve it exactly once', async () => {
  const { client, userId } = await registerUser('strict-race');
  const target = ENTRIES.above; // unit-01 entry; fresh user has no other active mistake
  await answerWrong(client, target, MODE);
  assert.equal(Number(mistakeRow(userId, target.id).active), 1);
  assert.equal(Number(mistakeRow(userId, target.id).mistakes_correct_streak), 0);

  // Two independent active MISTAKES-scoped sessions each plan the same active
  // entry, so both concurrent requests are valid and use different sessionIds
  // (no ALREADY_ANSWERED collision).
  const session1 = await startSession(client, {
    scopeType: 'mistakes', mode: MODE, plannedCount: 'all', shuffle: false,
  });
  const session2 = await startSession(client, {
    scopeType: 'mistakes', mode: MODE, plannedCount: 'all', shuffle: false,
  });
  assert.deepEqual(session1.entryIds, [target.id]);
  assert.deepEqual(session2.entryIds, [target.id]);
  assert.notEqual(session1.id, session2.id);

  // Fire both correct answers together. The server locks the progress/mistake
  // rows, so exactly one sees streak 0 -> 1 (still active) and the other sees
  // streak 1 -> resolved; the row must never be resolved twice or stay active.
  const [first, second] = await Promise.all([
    answerCorrect(client, target, MODE, session1.id),
    answerCorrect(client, target, MODE, session2.id),
  ]);
  assert.deepEqual(
    [first.mistakeActive, second.mistakeActive].sort(),
    [false, true],
    'exactly one concurrent response sees the still-active streak-1 state and one sees resolved',
  );
  const row = mistakeRow(userId, target.id);
  assert.equal(Number(row.active), 0, 'active row resolved by the concurrent pair');
  assert.equal(Number(row.mistakes_correct_streak), 0, 'resolved row resets the internal streak to 0');
  assert.ok(row.resolved_at, 'resolved_at set exactly once');
  assert.equal(Number(row.mistake_count), 1, 'wrong count unchanged by the correct answers');
  assert.equal(Number(progressRow(userId, target.id).correct_streak), 2, 'both correct answers update global progress once each');
  assert.equal(Number(progressRow(userId, target.id).learned), 1, 'global learned becomes true');
  assert.deepEqual(await getMistakes(client), [], 'the resolved mistake leaves the active list');
  assert.equal((await getProgress(client)).summary.activeMistakes, 0);
  assert.deepEqual(
    Object.entries(orphanChecks(CONFIG)).filter(([, n]) => n !== 0),
    [],
    'no orphan/invariant violations after the concurrent resolution',
  );
});

test('[MISTAKE-08] read surfaces, MISTAKES selection, mistakeActive and JSON shapes use the real active/learned state', async () => {
  const { client, userId } = await registerUser('strict8');
  const learnedActive = ENTRIES.able; // units
  const other = ENTRIES.maths; // topics
  // learnedActive: wrong, then two unscoped corrects -> globally learned but still active.
  await answerWrong(client, learnedActive, MODE);
  await answerCorrect(client, learnedActive, MODE);
  await answerCorrect(client, learnedActive, MODE);

  // --- GET /api/mistakes: exact keys, real global learned/correctStreak ---
  let list = await getMistakes(client);
  assert.equal(list.length, 1);
  const item = list[0];
  assert.equal(item.entryId, learnedActive.id);
  assert.deepEqual(sortedKeys(item), MISTAKE_KEYS, 'Mistake JSON keys unchanged (no mistakes-streak field)');
  assert.deepEqual(sortedKeys(item.progress), MISTAKE_PROGRESS_KEYS, 'mistake progress keys unchanged');
  assert.equal(item.progress.learned, true, 'learned-but-active row reports real learned=true');
  assert.equal(item.progress.correctStreak, 2, 'learned-but-active row reports real global correctStreak');
  assert.equal(item.mistakeCount, 1);
  assert.ok(!JSON.stringify(item).includes('mistakes_correct_streak'));
  assert.ok(!JSON.stringify(item).includes('mistakesCorrectStreak'));

  // --- GET /api/progress: activeMistakes counts the learned-but-active row ---
  let progress = await getProgress(client);
  assert.equal(progress.summary.activeMistakes, 1, 'activeMistakes counts learned-but-active rows');
  assert.equal(progress.summary.learned, 1);
  assert.equal(progress.entries[learnedActive.id].learned, true);
  // t65 helper contract: a learned-but-active row is a valid (possibly non-zero)
  // state reported separately; it is never a zero-expected orphan/invariant.
  assert.ok(
    learnedActiveMistakeCount(CONFIG) >= 1,
    'learnedActiveMistakeCount reports the valid learned-but-active state as non-zero',
  );
  assert.equal(
    Object.hasOwn(orphanChecks(CONFIG), 'activeMistakesThatAreLearned'),
    false,
    'learned-but-active rows are not an orphan check',
  );
  assert.deepEqual(
    Object.entries(orphanChecks(CONFIG)).filter(([, n]) => n !== 0),
    [],
    'orphan checks stay zero while learned-but-active rows exist',
  );

  // Add a second active (not learned) mistake in topics.
  await answerWrong(client, other, MODE);
  list = await getMistakes(client);
  assert.deepEqual(list.map((mistake) => mistake.entryId), [other.id, learnedActive.id], 'newest-first includes both active rows');
  assert.equal(list.find((mistake) => mistake.entryId === learnedActive.id).progress.learned, true);
  assert.equal(list.find((mistake) => mistake.entryId === other.id).progress.learned, false);

  // --- MISTAKES session selection includes learned-but-active; optional filter works ---
  const all = await startSession(client, { scopeType: 'mistakes', mode: MODE, plannedCount: 'all', shuffle: false });
  assert.equal(all.plannedCount, 2);
  assert.deepEqual(all.entryIds, [other.id, learnedActive.id], 'MISTAKES selection includes learned-but-active rows, newest first');
  const topics = await startSession(client, { scopeType: 'mistakes', libraryId: 'topics', mode: MODE, plannedCount: 'all' });
  assert.deepEqual(topics.entryIds, [other.id]);
  assert.equal(topics.plannedCount, 1);
  const units = await startSession(client, { scopeType: 'mistakes', libraryId: 'units', mode: MODE, plannedCount: 'all' });
  assert.deepEqual(units.entryIds, [learnedActive.id], 'units filter keeps the learned-but-active row');
  assert.equal(units.plannedCount, 1);
  assert.equal(units.libraryId, 'units');

  // --- POST /api/answers mistakeActive reflects the DB active row, keys unchanged ---
  let body = await answerCorrect(client, learnedActive, MODE, units.id);
  assert.equal(body.mistakeActive, true, 'one MISTAKES-scoped correct keeps the learned-but-active row active');
  assert.equal(body.progress.learned, true);
  assert.equal(body.progress.correctStreak, 3);
  assert.deepEqual(sortedKeys(body), ANSWER_KEYS, 'answer JSON keys unchanged');
  assert.deepEqual(sortedKeys(body.progress), ANSWER_PROGRESS_KEYS, 'answer progress keys unchanged');
  assert.ok(!('mistakes_correct_streak' in body) && !('mistakesCorrectStreak' in body) && !('mistakeStreak' in body));
  assert.equal(Number(mistakeRow(userId, learnedActive.id).mistakes_correct_streak), 1);
  assert.ok((await getMistakes(client)).some((mistake) => mistake.entryId === learnedActive.id));

  // A fresh MISTAKES session still includes it; the second consecutive MISTAKES
  // correct resolves it and mistakeActive becomes false.
  const secondSession = await startSession(client, { scopeType: 'mistakes', mode: MODE, plannedCount: 'all', shuffle: false });
  assert.ok(secondSession.entryIds.includes(learnedActive.id));
  body = await answerCorrect(client, learnedActive, MODE, secondSession.id);
  assert.equal(body.mistakeActive, false, 'second consecutive MISTAKES-scoped correct reports mistakeActive false');
  assert.equal(body.progress.learned, true);
  assert.equal(Number(mistakeRow(userId, learnedActive.id).active), 0);
  assert.equal(Number(mistakeRow(userId, learnedActive.id).mistakes_correct_streak), 0);
  assert.ok(mistakeRow(userId, learnedActive.id).resolved_at);
  progress = await getProgress(client);
  assert.equal(progress.summary.activeMistakes, 1, 'activeMistakes decrements only when the row resolves');
  assert.deepEqual(
    (await getMistakes(client)).map((mistake) => mistake.entryId),
    [other.id],
    'resolved learned-but-active row leaves the list; the other active row remains',
  );

  // Wrong on the resolved learned entry reactivates it with real active status.
  body = await answerWrong(client, learnedActive, MODE);
  assert.equal(body.mistakeActive, true, 'wrong reactivates and reports mistakeActive true');
  assert.equal(body.progress.learned, false);
  assert.equal(Number(mistakeRow(userId, learnedActive.id).active), 1);
  assert.equal(Number(mistakeRow(userId, learnedActive.id).mistakes_correct_streak), 0);
  assert.equal(Number(mistakeRow(userId, learnedActive.id).mistake_count), 2);
  assert.equal((await getProgress(client)).summary.activeMistakes, 2);

  // A user with no active mistakes still gets the existing 409 NO_MISTAKES.
  const empty = await registerUser('strict8empty');
  const none = await empty.client.post('/api/sessions', { scopeType: 'mistakes', mode: MODE, plannedCount: 'all' });
  assert.equal(none.status, 409, none.text);
  assert.equal(none.body?.error?.code, 'NO_MISTAKES');
  assert.equal(countRows('user_mistakes', `WHERE user_id = ${lit(empty.userId)}`), 0);
});
