// Account default test mode verification (v4 plan: DATA-09, AUTH-13, AUTH-14).
//
// Covers migration 002_default_mode (schema/default/CHECK/existing-user backfill/
// self-idempotency), `defaultMode` in every User JSON, and PATCH /api/auth/settings
// for defaultMode (each mode, both fields, validation, persistence, per-user isolation).
// Runs against the isolated ket_words_test DB only; the upgrade scenario uses a
// throwaway sibling test DB (ket_words_test_upgrade002) that is dropped afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT_DIR } from '../lib/config.mjs';
import { runMysql, execSql, queryJson, sqlNumber } from '../lib/mysql.mjs';
import { runBackendStep } from '../lib/backend.mjs';
import {
  DB_NAME, CONFIG, newClient, registerUser, loginClient, userRow, snapshotUserState,
  answerCorrect, startSession, ENTRIES, sortedKeys, USER_KEYS, lit, countRows,
} from './helpers.mjs';

const MIGRATIONS_DIR = path.join(ROOT_DIR, 'server', 'migrations');
const SQL_001 = fs.readFileSync(path.join(MIGRATIONS_DIR, '001_initial_schema.sql'), 'utf8');
const SQL_002 = fs.readFileSync(path.join(MIGRATIONS_DIR, '002_default_mode.sql'), 'utf8');
const SQL_005 = fs.readFileSync(path.join(MIGRATIONS_DIR, '005_remove_email.sql'), 'utf8');
const SIDE_DB = 'ket_words_test_upgrade002';
const MODES = ['zh-en', 'spelling', 'mixed', 'en-zh'];
const CHECK_RE = /chk_users_default_mode|Check constraint|3819/i;

function defaultModeColumn(database) {
  return queryJson(
    "SELECT JSON_OBJECT('column_type', COLUMN_TYPE, 'is_nullable', IS_NULLABLE, 'column_default', COLUMN_DEFAULT, 'collation', COLLATION_NAME, 'charset', CHARACTER_SET_NAME) AS x " +
      "FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'default_mode'",
    { database },
  )[0];
}

function defaultModeCheck(database) {
  return queryJson(
    "SELECT JSON_OBJECT('name', tc.CONSTRAINT_NAME, 'type', tc.CONSTRAINT_TYPE, 'clause', cc.CHECK_CLAUSE) AS x " +
      'FROM information_schema.TABLE_CONSTRAINTS tc ' +
      'JOIN information_schema.CHECK_CONSTRAINTS cc ' +
      'ON cc.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME = tc.CONSTRAINT_NAME ' +
      "WHERE tc.CONSTRAINT_SCHEMA = DATABASE() AND tc.TABLE_NAME = 'users' AND tc.CONSTRAINT_NAME = 'chk_users_default_mode'",
    { database },
  )[0];
}

function userDefaultMode(userId, database = DB_NAME) {
  return queryJson(
    `SELECT JSON_OBJECT('default_mode', default_mode) AS x FROM users WHERE id = ${lit(userId)}`,
    { database },
  )[0]?.default_mode;
}

/** Raw test user insert (no default_mode column supplied) — exercises the DB default. */
function insertRawUser(database, prefix, { autoPlayAudio = 0, createdAt = null } = {}) {
  const id = crypto.randomUUID();
  const token = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  const username = `qa_${prefix}_${token}`.slice(0, 32);
  const createdAtSql = createdAt ? `, created_at` : '';
  const createdAtVal = createdAt ? `, ${lit(createdAt)}` : '';
  execSql(
    `INSERT INTO users (id, username, password_hash, auto_play_audio${createdAtSql}) ` +
      `VALUES (${lit(id)}, ${lit(username)}, 'qa-not-a-real-bcrypt-hash', ${Number(autoPlayAudio)}${createdAtVal})`,
    { database },
  );
  return { id, username };
}

function deleteRawUser(database, id) {
  execSql(`DELETE FROM users WHERE id = ${lit(id)}`, { database });
}

test('[DATA-09] migration 002: default_mode column/default/CHECK, DB-level validation, self-idempotent re-run, existing users backfilled to en-zh', async () => {
  // 1. Schema on the migrated ket_words_test: exact column definition + named CHECK.
  const col = defaultModeColumn(DB_NAME);
  assert.ok(col, 'users.default_mode exists');
  assert.equal(col.column_type, 'varchar(16)');
  assert.equal(col.is_nullable, 'NO');
  assert.equal(col.column_default, 'en-zh', 'column default is en-zh');
  assert.equal(col.charset, 'utf8mb4');
  assert.equal(col.collation, 'utf8mb4_bin', 'binary collation keeps the CHECK exact/case-sensitive');
  const check = defaultModeCheck(DB_NAME);
  assert.ok(check, 'named CHECK chk_users_default_mode exists');
  assert.equal(check.type, 'CHECK');
  assert.ok(/default_mode/i.test(check.clause), `CHECK clause names default_mode: ${check.clause}`);
  for (const mode of MODES) assert.ok(check.clause.includes(mode), `CHECK clause allows ${mode}: ${check.clause}`);
  assert.equal(countRows('schema_migrations', "WHERE version = '002_default_mode'"), 1, '002 recorded exactly once');

  // 2. A row inserted without default_mode gets the column default; the DB itself rejects
  //    anything outside the four exact lower-case modes (including wrong case/spacing).
  const raw = insertRawUser(DB_NAME, 'dm09');
  try {
    assert.equal(userDefaultMode(raw.id), 'en-zh', 'DB default applies to accounts created without the column');
    for (const bad of ['EN-ZH', 'Zh-En', 'SPELLING', 'Mixed', 'en_zh', 'zh_en', 'listening', '', ' zh-en', 'mixed\t', 'mixed\n']) {
      assert.throws(
        () => execSql(`UPDATE users SET default_mode = ${lit(bad)} WHERE id = ${lit(raw.id)}`, { database: DB_NAME }),
        CHECK_RE,
        `DB CHECK must reject default_mode ${JSON.stringify(bad)}`,
      );
      assert.equal(userDefaultMode(raw.id), 'en-zh', `rejected value ${JSON.stringify(bad)} changed nothing`);
    }
    execSql(`UPDATE users SET default_mode = 'zh-en' WHERE id = ${lit(raw.id)}`, { database: DB_NAME });
    assert.equal(userDefaultMode(raw.id), 'zh-en', 'a valid mode is accepted');
    // Observation (non-blocking): utf8mb4_bin is a PAD SPACE collation, so a trailing
    // space compares equal at the DB CHECK. The API rejects surrounding whitespace
    // (AUTH-14), so this is only reachable through direct SQL. Restore the row.
    execSql(`UPDATE users SET default_mode = 'zh-en ' WHERE id = ${lit(raw.id)}`, { database: DB_NAME });
    assert.equal(userDefaultMode(raw.id), 'zh-en ', 'MySQL PAD SPACE lets a trailing-space value pass the CHECK');
    execSql(`UPDATE users SET default_mode = 'zh-en' WHERE id = ${lit(raw.id)}`, { database: DB_NAME });
    assert.equal(userDefaultMode(raw.id), 'zh-en');
  } finally {
    deleteRawUser(DB_NAME, raw.id);
  }

  // 3. Self-idempotency: executing 002 by hand twice is a no-op; a user's stored mode,
  //    row data and the schema are unchanged (001+002 are still the only migrations).
  const u = await registerUser('dm09');
  assert.equal((await u.client.patch('/api/auth/settings', { defaultMode: 'mixed' })).status, 200);
  const userBefore = snapshotUserState(u.userId);
  const migrationCountBefore = countRows('schema_migrations');
  runMysql(`${SQL_002}\n${SQL_002}\n`, { database: DB_NAME });
  assert.deepEqual(snapshotUserState(u.userId), userBefore, 'hand re-running 002 twice changes no user data');
  assert.equal(userDefaultMode(u.userId), 'mixed', 'a stored non-default mode is not reset by re-running 002');
  assert.equal(countRows('schema_migrations'), migrationCountBefore, 'hand-run SQL adds no migration rows');
  assert.equal(defaultModeColumn(DB_NAME).column_default, 'en-zh');
  const checks = queryJson(
    "SELECT JSON_OBJECT('n', COUNT(*)) AS x FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND CONSTRAINT_NAME = 'chk_users_default_mode'",
    { database: DB_NAME },
  )[0];
  assert.equal(Number(checks.n), 1, 'still exactly one chk_users_default_mode after re-running 002');

  // Runner idempotency: `db:migrate` again applies nothing and preserves user settings.
  const migrate = await runBackendStep('migrate', { cfg: CONFIG });
  assert.equal(migrate.code, 0, `db:migrate again failed: ${migrate.stderr}`);
  assert.deepEqual(snapshotUserState(u.userId), userBefore, 'db:migrate again preserves default_mode and user rows');
  assert.equal(countRows('schema_migrations'), migrationCountBefore);
  assert.deepEqual(
    queryJson("SELECT JSON_OBJECT('version', version) AS x FROM schema_migrations ORDER BY version", { database: DB_NAME }).map((r) => r.version),
    [
      '001_initial_schema',
      '002_default_mode',
      '003_guest_account',
      '004_libraries_scope',
      '005_remove_email',
      '006_mistakes_streak',
    ],
  );

  // 4. Upgrade path: build a database at migration 001 with 005's email removal applied,
  //    insert pre-002 accounts,
  //    then apply 002 as the migrate runner would. Existing rows must backfill to en-zh
  //    without changing any other column value (incl. updated_at and auto_play_audio).
  execSql(
    `DROP DATABASE IF EXISTS \`${SIDE_DB}\`;\nCREATE DATABASE \`${SIDE_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;`,
    { allowNoDb: true },
  );
  try {
    runMysql(SQL_001, { database: SIDE_DB });
    runMysql(SQL_005, { database: SIDE_DB });
    assert.equal(defaultModeColumn(SIDE_DB), undefined, 'pre-002 users table has no default_mode column');
    const alice = insertRawUser(SIDE_DB, 'upgA', { autoPlayAudio: 1, createdAt: '2026-01-02 03:04:05.678' });
    const bob = insertRawUser(SIDE_DB, 'upgB', { autoPlayAudio: 0, createdAt: '2026-02-03 04:05:06.789' });
    const snapshotSql = (id) =>
      queryJson(
        `SELECT JSON_OBJECT('id', id, 'username', username, 'password_hash', password_hash, 'auto_play_audio', auto_play_audio, 'created_at', created_at, 'updated_at', updated_at) AS x FROM users WHERE id = ${lit(id)}`,
        { database: SIDE_DB },
      )[0];
    const aliceBefore = snapshotSql(alice.id);
    const bobBefore = snapshotSql(bob.id);

    runMysql(SQL_002, { database: SIDE_DB }); // exactly what the runner executes for 002
    const sideCol = defaultModeColumn(SIDE_DB);
    assert.equal(sideCol.column_default, 'en-zh');
    assert.equal(sideCol.is_nullable, 'NO');
    assert.equal(sideCol.collation, 'utf8mb4_bin');
    assert.ok(defaultModeCheck(SIDE_DB), 'upgraded DB has chk_users_default_mode');
    assert.equal(userDefaultMode(alice.id, SIDE_DB), 'en-zh', 'existing account with auto_play_audio=1 backfills to en-zh');
    assert.equal(userDefaultMode(bob.id, SIDE_DB), 'en-zh', 'existing account with auto_play_audio=0 backfills to en-zh');
    assert.deepEqual(snapshotSql(alice.id), aliceBefore, 'backfill changes no other alice column (incl. updated_at)');
    assert.deepEqual(snapshotSql(bob.id), bobBefore, 'backfill changes no other bob column (incl. updated_at)');

    // 002 run a second time on the upgraded DB is a no-op and keeps modified values.
    runMysql(SQL_002, { database: SIDE_DB });
    assert.equal(userDefaultMode(alice.id, SIDE_DB), 'en-zh');
    const sideChecks = queryJson(
      "SELECT JSON_OBJECT('n', COUNT(*)) AS x FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND CONSTRAINT_NAME = 'chk_users_default_mode'",
      { database: SIDE_DB },
    )[0];
    assert.equal(Number(sideChecks.n), 1, 'upgraded DB has exactly one CHECK constraint after re-running 002');
    execSql(`UPDATE users SET default_mode = 'spelling' WHERE id = ${lit(alice.id)}`, { database: SIDE_DB });
    runMysql(SQL_002, { database: SIDE_DB });
    assert.equal(userDefaultMode(alice.id, SIDE_DB), 'spelling', 're-running 002 never resets an existing mode');
    assert.equal(userDefaultMode(bob.id, SIDE_DB), 'en-zh');
    assert.throws(
      () => execSql(`UPDATE users SET default_mode = 'EN-ZH' WHERE id = ${lit(bob.id)}`, { database: SIDE_DB }),
      CHECK_RE,
      'upgraded DB rejects wrong-case values at the DB level',
    );
    // A new row on the upgraded DB also gets the en-zh default.
    const carol = insertRawUser(SIDE_DB, 'upgC');
    assert.equal(userDefaultMode(carol.id, SIDE_DB), 'en-zh', 'new accounts on an upgraded DB default to en-zh');
  } finally {
    execSql(`DROP DATABASE IF EXISTS \`${SIDE_DB}\`;`, { allowNoDb: true });
  }
  assert.equal(
    sqlNumber(`SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = '${SIDE_DB}'`),
    0,
    'throwaway upgrade DB dropped',
  );
});

test('[AUTH-13] new accounts start with defaultMode "en-zh" in register/me/login User JSON and the DB; unrelated activity preserves it', async () => {
  const u = await registerUser('dm13');
  assert.deepEqual(USER_KEYS, ['autoPlayAudio', 'createdAt', 'defaultMode', 'id', 'username'], 'User JSON key inventory (5 keys)');
  assert.deepEqual(sortedKeys(u.user), USER_KEYS, 'register user JSON keys exact');
  assert.equal(u.user.defaultMode, 'en-zh', 'register returns the en-zh default');
  assert.equal(u.user.autoPlayAudio, false);
  assert.equal(userRow(u.userId).default_mode, 'en-zh', 'DB row stores en-zh');

  const me = await u.client.get('/api/auth/me');
  assert.equal(me.status, 200);
  assert.deepEqual(sortedKeys(me.body.user), USER_KEYS);
  assert.equal(me.body.user.defaultMode, 'en-zh');
  assert.deepEqual(me.body.user, u.user, 'register and /me return the same User JSON');

  for (const identifier of [u.username, u.username.toUpperCase()]) {
    const fresh = await loginClient(identifier, u.password);
    assert.deepEqual(sortedKeys(fresh.user), USER_KEYS);
    assert.equal(fresh.user.defaultMode, 'en-zh', 'login by username (case-insensitive) returns en-zh');
    assert.deepEqual(fresh.user, u.user, 'login returns the same User JSON as register');
  }

  // Normal learning activity (answers, a session, a completed round) never changes the default mode.
  await answerCorrect(u.client, ENTRIES.abroad, 'en-zh');
  const session = await startSession(u.client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  const completed = await u.client.post(`/api/sessions/${session.id}/complete`);
  assert.equal(completed.status, 200, completed.text);
  assert.equal((await u.client.get('/api/auth/me')).body.user.defaultMode, 'en-zh');
  assert.equal(userRow(u.userId).default_mode, 'en-zh');
  assert.equal((await loginClient(u.username, u.password)).user.defaultMode, 'en-zh');

  // Accounts created directly at the DB level (no default_mode supplied) also get en-zh.
  const raw = insertRawUser(DB_NAME, 'dm13');
  try {
    assert.equal(userDefaultMode(raw.id), 'en-zh');
  } finally {
    deleteRawUser(DB_NAME, raw.id);
  }
});

test('[AUTH-14] PATCH /api/auth/settings defaultMode: each mode + both fields + partial update + strict validation + persistence + per-user isolation', async () => {
  const alice = await registerUser('dm14a');
  const bob = await registerUser('dm14b');
  const A = alice.client;
  const B = bob.client;

  // Each valid mode: 200 {user}, response / /me / fresh login / DB all agree; the other
  // setting (autoPlayAudio) is preserved when only defaultMode is sent.
  for (const mode of MODES) {
    const res = await A.patch('/api/auth/settings', { defaultMode: mode });
    assert.equal(res.status, 200, `${mode}: ${res.status} ${res.text}`);
    assert.deepEqual(sortedKeys(res.body), ['user']);
    assert.deepEqual(sortedKeys(res.body.user), USER_KEYS);
    assert.equal(res.body.user.defaultMode, mode);
    assert.equal(res.body.user.autoPlayAudio, false, 'autoPlayAudio preserved');
    assert.equal((await A.get('/api/auth/me')).body.user.defaultMode, mode);
    assert.equal(userRow(alice.userId).default_mode, mode, `DB default_mode=${mode}`);
    const fresh = await loginClient(alice.username, alice.password);
    assert.equal(fresh.user.defaultMode, mode, `fresh login restores ${mode}`);
    assert.equal(fresh.user.autoPlayAudio, false);
  }

  // Both fields in one request are applied together.
  let res = await A.patch('/api/auth/settings', { autoPlayAudio: true, defaultMode: 'mixed' });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.user.autoPlayAudio, true);
  assert.equal(res.body.user.defaultMode, 'mixed');
  assert.equal(Number(userRow(alice.userId).auto_play_audio), 1);
  assert.equal(userRow(alice.userId).default_mode, 'mixed');

  // autoPlayAudio-only leaves defaultMode untouched; defaultMode-only leaves autoPlayAudio untouched.
  res = await A.patch('/api/auth/settings', { autoPlayAudio: false });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.user.autoPlayAudio, false);
  assert.equal(res.body.user.defaultMode, 'mixed', 'autoPlayAudio-only PATCH preserves defaultMode');
  assert.equal(userRow(alice.userId).default_mode, 'mixed');
  res = await A.patch('/api/auth/settings', { autoPlayAudio: true });
  assert.equal(res.status, 200, res.text);
  res = await A.patch('/api/auth/settings', { defaultMode: 'zh-en' });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.user.defaultMode, 'zh-en');
  assert.equal(res.body.user.autoPlayAudio, true, 'defaultMode-only PATCH preserves autoPlayAudio');
  assert.equal(Number(userRow(alice.userId).auto_play_audio), 1);
  assert.equal(userRow(alice.userId).default_mode, 'zh-en');

  // Invalid requests: 400 VALIDATION_ERROR, details name the offending field, nothing changes.
  const aliceBefore = snapshotUserState(alice.userId);
  const invalid = [
    [{}, 'body'],
    [{ defaultMode: 'EN-ZH' }, 'defaultMode'],
    [{ defaultMode: 'ZH-EN' }, 'defaultMode'],
    [{ defaultMode: 'Mixed' }, 'defaultMode'],
    [{ defaultMode: 'Spelling' }, 'defaultMode'],
    [{ defaultMode: ' zh-en' }, 'defaultMode'],
    [{ defaultMode: 'zh-en ' }, 'defaultMode'],
    [{ defaultMode: 'zh_en' }, 'defaultMode'],
    [{ defaultMode: 'listening' }, 'defaultMode'],
    [{ defaultMode: '' }, 'defaultMode'],
    [{ defaultMode: null }, 'defaultMode'],
    [{ defaultMode: 1 }, 'defaultMode'],
    [{ defaultMode: true }, 'defaultMode'],
    [{ defaultMode: ['zh-en'] }, 'defaultMode'],
    [{ defaultMode: { mode: 'zh-en' } }, 'defaultMode'],
    [{ defaultMode: 'zh-en', role: 'admin' }, 'role'],
    [{ defaultMode: 'zh-en', userId: bob.userId }, 'userId'],
    [{ defaultMode: 'zh-en', id: alice.userId }, 'id'],
    [{ autoPlayAudio: 'yes' }, 'autoPlayAudio'],
    [{ autoPlayAudio: 'yes', defaultMode: 'mixed' }, 'autoPlayAudio'],
    [{ autoPlayAudio: false, defaultMode: 'bogus' }, 'defaultMode'],
    [{ autoPlayAudio: 'yes', defaultMode: 'bogus' }, 'autoPlayAudio'],
  ];
  for (const [body, field] of invalid) {
    const r = await A.patch('/api/auth/settings', body);
    assert.equal(r.status, 400, `${JSON.stringify(body)}: ${r.status} ${r.text}`);
    assert.equal(r.body?.error?.code, 'VALIDATION_ERROR', `${JSON.stringify(body)}: ${r.text}`);
    assert.ok(Array.isArray(r.body.error.details), `${JSON.stringify(body)}: details array`);
    assert.ok(
      r.body.error.details.some((d) => d.field === field),
      `${JSON.stringify(body)}: details should name ${field}, got ${JSON.stringify(r.body.error.details)}`,
    );
    assert.ok(!/at .*\.(ts|js):\d+/.test(r.text), 'no stack trace');
  }
  for (const raw of ['[]', '"zh-en"', '123', 'null']) {
    const r = await A.request('PATCH', '/api/auth/settings', { rawBody: raw, headers: { 'Content-Type': 'application/json' } });
    assert.equal(r.status, 400, `non-object body ${raw}: ${r.status} ${r.text}`);
    assert.ok(['VALIDATION_ERROR', 'INVALID_REQUEST', 'INVALID_JSON'].includes(r.body?.error?.code), `${raw}: ${r.text}`);
  }
  assert.deepEqual(snapshotUserState(alice.userId), aliceBefore, 'all invalid requests left the user row/settings unchanged');
  assert.equal((await A.get('/api/auth/me')).body.user.defaultMode, 'zh-en');
  assert.equal((await A.get('/api/auth/me')).body.user.autoPlayAudio, true);

  // 401 for missing/garbage cookies; nothing is written.
  const anon = newClient('dm14-anon');
  for (const body of [{ defaultMode: 'mixed' }, { autoPlayAudio: false, defaultMode: 'mixed' }]) {
    const r = await anon.patch('/api/auth/settings', body);
    assert.equal(r.status, 401, r.text);
    assert.equal(r.body?.error?.code, 'UNAUTHENTICATED');
  }
  const garbage = newClient('dm14-garbage');
  garbage.cookies.set('ket_session', 'not-a-jwt');
  const rGarbage = await garbage.patch('/api/auth/settings', { defaultMode: 'mixed' });
  assert.equal(rGarbage.status, 401);
  assert.equal(rGarbage.body?.error?.code, 'UNAUTHENTICATED');

  // Per-user isolation: Alice -> mixed, Bob is untouched; Bob -> spelling is independent;
  // Bob cannot address Alice via client-supplied identity fields.
  res = await A.patch('/api/auth/settings', { defaultMode: 'mixed' });
  assert.equal(res.status, 200, res.text);
  assert.equal(userRow(alice.userId).default_mode, 'mixed');
  assert.equal(userRow(bob.userId).default_mode, 'en-zh', 'Alice changing her default does not touch Bob');
  assert.equal((await B.get('/api/auth/me')).body.user.defaultMode, 'en-zh', 'Bob still reads en-zh');
  res = await B.patch('/api/auth/settings', { defaultMode: 'spelling' });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.user.defaultMode, 'spelling');
  assert.equal((await B.get('/api/auth/me')).body.user.defaultMode, 'spelling');
  assert.equal((await A.get('/api/auth/me')).body.user.defaultMode, 'mixed', 'Bob changing his default does not touch Alice');
  assert.equal(userRow(alice.userId).default_mode, 'mixed');
  assert.equal(userRow(bob.userId).default_mode, 'spelling');

  const aliceSnapshot = snapshotUserState(alice.userId);
  const bobSnapshot = snapshotUserState(bob.userId);
  for (const body of [
    { defaultMode: 'zh-en', userId: alice.userId },
    { defaultMode: 'zh-en', id: alice.userId },
    { defaultMode: 'zh-en', username: alice.username },
    { defaultMode: 'zh-en', avatar: 'x' },
  ]) {
    const r = await B.patch('/api/auth/settings', body);
    assert.equal(r.status, 400, `${JSON.stringify(body)}: ${r.status} ${r.text}`);
    assert.equal(r.body?.error?.code, 'VALIDATION_ERROR');
  }
  assert.deepEqual(snapshotUserState(alice.userId), aliceSnapshot, "Bob's settings requests cannot change Alice's row");
  assert.deepEqual(snapshotUserState(bob.userId), bobSnapshot, 'rejected requests leave Bob unchanged too');

  // Persistence: unrelated activity + logout do not reset the setting; fresh logins restore each user's own value.
  await answerCorrect(A, ENTRIES.abroad, 'en-zh');
  await answerCorrect(B, ENTRIES.able, 'en-zh');
  await A.post('/api/auth/logout');
  await B.post('/api/auth/logout');
  assert.equal((await loginClient(alice.username, alice.password)).user.defaultMode, 'mixed');
  assert.equal((await loginClient(bob.username, bob.password)).user.defaultMode, 'spelling');
  assert.equal(userRow(alice.userId).default_mode, 'mixed');
  assert.equal(userRow(bob.userId).default_mode, 'spelling');
});
