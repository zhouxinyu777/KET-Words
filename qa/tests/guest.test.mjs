// Shared guest account verification (t39 / R22, GUEST-01).
//
// Covers:
//   - migration 003 creates exactly guest / guest@guest.com / 12345678 with a
//     valid bcrypt cost-10 hash, auto_play_audio = 0 and default_mode en-zh;
//   - login by username and by email (case-insensitive) resolves to the same
//     single guest user row; a wrong password is rejected;
//   - two independent login sessions share settings and progress (one row);
//   - hand re-running the migration SQL is a no-op and never resets a guest
//     who has changed settings;
//   - re-running the real migration runner is a no-op;
//   - registering with the guest username/email (any case) collides with the
//     normal uniqueness rules;
//   - on scratch test databases, an existing username "guest" is treated as the
//     guest (no-op); an email or reserved-id conflict makes the migration fail
//     clearly without overwriting the account or recording 003; with no conflict,
//     the migration applies once, records 003, and leaves later guest changes
//     untouched on a rerun; a database that recorded the old 003 checksum has
//     that checksum refreshed on migrate without replaying the SQL.
//
// Only ket_words_test* databases are used; ket_words is never touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { ROOT_DIR } from '../lib/config.mjs';
import { runBackendStep } from '../lib/backend.mjs';
import { execSql, queryJson, sqlNumber } from '../lib/mysql.mjs';
import {
  CONFIG,
  DB_NAME,
  answerCorrect,
  countRows,
  entriesByGroup,
  lit,
  newClient,
  userRow,
  userRowByEmail,
} from './helpers.mjs';

const GUEST = Object.freeze({
  id: 'b33293d5-21fc-4a30-927b-a9a2d167e16c',
  username: 'guest',
  email: 'guest@guest.com',
  password: '12345678',
});
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'server', 'migrations');
const MIGRATION_003 = path.join(MIGRATIONS_DIR, '003_guest_account.sql');
const SCRATCH_CFG_LOG = path.join(CONFIG.logDir, 't36-guest-scratch-migrate.log');

function guestRow() {
  return userRow(GUEST.id);
}

function guestUsernameCount() {
  return sqlNumber(
    `SELECT COUNT(*) FROM users WHERE LOWER(username) = 'guest' OR LOWER(email) = 'guest@guest.com' OR id = ${lit(GUEST.id)}`,
    { database: DB_NAME },
  );
}

async function loginGuest(identifier, password = GUEST.password, label = 'guest') {
  const client = newClient(label);
  const res = await client.post('/api/auth/login', { identifier, password });
  return { client, res };
}

test('[GUEST-01] migration 003 provisions exactly the shared guest account with a valid bcrypt hash', async () => {
  // Migration bookkeeping: 003 is recorded once and applied exactly once.
  assert.equal(
    sqlNumber(
      `SELECT COUNT(*) FROM schema_migrations WHERE version = '003_guest_account'`,
      { database: DB_NAME },
    ),
    1,
    'schema_migrations must record 003_guest_account exactly once',
  );
  // Exactly one shared row owns guest / guest@guest.com / the reserved id.
  assert.equal(guestUsernameCount(), 1, 'exactly one guest-identifying user row');
  assert.equal(
    countRows('users', `WHERE id = ${lit(GUEST.id)}`),
    1,
    'reserved guest id must own one row',
  );
  assert.equal(
    countRows('users', `WHERE username = 'guest'`),
    1,
    'username guest must own one row',
  );

  const row = guestRow();
  assert.ok(row, 'guest row must exist');
  assert.deepEqual(
    {
      id: row.id,
      username: row.username,
      email: row.email,
      autoPlayAudio: Number(row.auto_play_audio),
      defaultMode: row.default_mode,
    },
    {
      id: GUEST.id,
      username: 'guest',
      email: 'guest@guest.com',
      autoPlayAudio: 0,
      defaultMode: 'en-zh',
    },
    'guest row must be exactly the documented shared account with the requested defaults',
  );

  // A real bcrypt hash in the same format/cost as normal accounts, and it
  // verifies the exact requested password (and rejects anything else).
  assert.match(row.password_hash, /^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/, 'bcrypt cost-10 hash format');
  assert.equal(bcrypt.getRounds(row.password_hash), 10, 'bcrypt cost must be 10');
  assert.equal(await bcrypt.compare(GUEST.password, row.password_hash), true, '12345678 must verify');
  assert.equal(await bcrypt.compare('1234567', row.password_hash), false, 'a near-miss password must fail');
  assert.equal(await bcrypt.compare('password123', row.password_hash), false, 'another password must fail');
});

test('[GUEST-01] guest logs in by username or email and both resolve to the same shared user', async () => {
  for (const [label, identifier] of [
    ['username', 'guest'],
    ['email', 'guest@guest.com'],
    ['username-upper', 'GUEST'],
    ['email-mixed', 'Guest@Guest.com'],
  ]) {
    const { client, res } = await loginGuest(identifier, GUEST.password, `guest-${label}`);
    assert.equal(res.status, 200, `${label}: ${res.text}`);
    assert.equal(res.body?.user?.id, GUEST.id, `${label}: same shared guest row`);
    assert.equal(res.body.user.username, 'guest');
    assert.equal(res.body.user.email, 'guest@guest.com');
    assert.equal(res.body.user.autoPlayAudio, false);
    assert.equal(res.body.user.defaultMode, 'en-zh');
    const me = await client.get('/api/auth/me');
    assert.equal(me.status, 200, `${label}: /me ${me.text}`);
    assert.equal(me.body.user.id, GUEST.id);

    const wrong = await loginGuest(identifier, 'not-the-password', `guest-wrong-${label}`);
    assert.equal(wrong.res.status, 401, `${label}: wrong password must be rejected`);
    assert.equal(wrong.res.body?.error?.code, 'INVALID_CREDENTIALS');
    const meWrong = await wrong.client.get('/api/auth/me');
    assert.equal(meWrong.status, 401, `${label}: no session after a failed login`);
  }
});

test('[GUEST-01] guest settings and progress are shared across independent sessions', async () => {
  const a = await loginGuest('guest', GUEST.password, 'guest-a');
  const b = await loginGuest('guest@guest.com', GUEST.password, 'guest-b');
  assert.equal(a.res.status, 200, a.res.text);
  assert.equal(b.res.status, 200, b.res.text);
  assert.equal(a.res.body.user.id, b.res.body.user.id);

  try {
    // Settings live on the one shared user row.
    const patch = await a.client.patch('/api/auth/settings', {
      autoPlayAudio: true,
      defaultMode: 'spelling',
    });
    assert.equal(patch.status, 200, patch.text);
    assert.equal(patch.body.user.autoPlayAudio, true);
    assert.equal(patch.body.user.defaultMode, 'spelling');
    const meB = await b.client.get('/api/auth/me');
    assert.equal(meB.status, 200, meB.text);
    assert.equal(meB.body.user.autoPlayAudio, true, 'session B sees session A\'s auto-play setting');
    assert.equal(meB.body.user.defaultMode, 'spelling', 'session B sees session A\'s default mode');

    // Progress is also keyed by the shared user id: an answer through session A
    // is immediately visible through session B and a fresh third login.
    const groupEntries = await entriesByGroup('units', 'unit-01');
    const entry = groupEntries[0];
    assert.ok(entry, 'unit-01 fixture entry');
    const before = await b.client.get('/api/progress');
    assert.equal(before.status, 200, before.text);
    const seenBefore = before.body.entries[entry.id]?.seen ?? 0;
    const answer = await answerCorrect(a.client, entry, 'en-zh');
    assert.equal(answer.entryId, entry.id);

    const afterB = await b.client.get('/api/progress');
    assert.equal(afterB.status, 200, afterB.text);
    assert.equal(afterB.body.entries[entry.id]?.seen, seenBefore + 1, 'session B sees the shared answer');
    assert.ok(afterB.body.entries[entry.id]?.correct >= answer.progress.correct);

    const c = await loginGuest('guest', GUEST.password, 'guest-c');
    assert.equal(c.res.status, 200, c.res.text);
    assert.equal(c.res.body.user.id, GUEST.id, 'third login is the same shared guest row');
    const meC = await c.client.get('/api/auth/me');
    assert.equal(meC.body.user.id, GUEST.id);
    const progressC = await c.client.get('/api/progress');
    assert.equal(progressC.status, 200, progressC.text);
    assert.equal(progressC.body.entries[entry.id]?.seen, seenBefore + 1, 'third session sees the same progress');
  } finally {
    // Restore the defaults so other tests/readers see the documented guest state.
    await a.client.patch('/api/auth/settings', { autoPlayAudio: false, defaultMode: 'en-zh' });
  }
  const restored = await loginGuest('guest', GUEST.password, 'guest-restored');
  assert.equal(restored.res.body.user.autoPlayAudio, false);
  assert.equal(restored.res.body.user.defaultMode, 'en-zh');
});

test('[GUEST-01] hand re-running migration 003 and re-running the migration runner are both no-ops', async () => {
  // Give the shared guest a non-default settings state; a rerun must not reset it.
  const { client } = await loginGuest('guest', GUEST.password, 'guest-idem');
  const patch = await client.patch('/api/auth/settings', { autoPlayAudio: true, defaultMode: 'spelling' });
  assert.equal(patch.status, 200, patch.text);
  const before = guestRow();
  const usersBefore = countRows('users');
  const migration003Sql = fs.readFileSync(MIGRATION_003, 'utf8').replace(/\r\n/g, '\n');

  try {
    // 1. Run the 003 SQL by hand (as the docs' upgrade runbook allows). The
    //    WHERE NOT EXISTS guard must make it a no-op for the existing exact row.
    execSql(migration003Sql, { database: DB_NAME });
    const afterHand = guestRow();
    assert.deepEqual(afterHand, before, 'hand rerun must not change the guest row or reset settings');
    assert.equal(countRows('users'), usersBefore, 'hand rerun must not add/remove users');
    assert.equal(guestUsernameCount(), 1);
    assert.equal(afterHand.auto_play_audio, 1, 'guest auto-play setting survives a rerun');
    assert.equal(afterHand.default_mode, 'spelling', 'guest default mode survives a rerun');

    // 2. Re-run the real migration command: 003 is already recorded, so it is
    //    skipped; the row and the migration count stay identical.
    const result = await runBackendStep('migrate', {
      cfg: { ...CONFIG, db: { ...CONFIG.db, name: DB_NAME } },
      logFile: SCRATCH_CFG_LOG,
    });
    assert.equal(result.code, 0, `migrate rerun failed: ${result.stderr || result.stdout}`);
    assert.match(
      `${result.stdout}\n${result.stderr}`,
      /0 migration\(s\) applied, 4 already applied/,
      'the migration runner must report all 4 migrations already applied (including 004_libraries_scope)',
    );
    const afterRunner = guestRow();
    assert.deepEqual(afterRunner, before, 'migration runner rerun must leave the guest row untouched');
    assert.equal(countRows('users'), usersBefore);
    assert.equal(
      sqlNumber(`SELECT COUNT(*) FROM schema_migrations WHERE version = '003_guest_account'`, { database: DB_NAME }),
      1,
    );
  } finally {
    await client.patch('/api/auth/settings', { autoPlayAudio: false, defaultMode: 'en-zh' });
  }
});

test('[GUEST-01] normal registration collides with the guest username/email (any case)', async () => {
  const suffix = crypto.randomBytes(4).toString('hex');
  const cases = [
    [{ username: 'guest', email: `other-${suffix}@example.com`, password: 'password123' }, 409, 'USERNAME_TAKEN', 'exact guest username'],
    [{ username: 'Guest', email: `other-${suffix}-2@example.com`, password: 'password123' }, 409, 'USERNAME_TAKEN', 'case-variant guest username'],
    [{ username: `other_${suffix}`, email: 'guest@guest.com', password: 'password123' }, 409, 'EMAIL_TAKEN', 'exact guest email'],
    [{ username: `other_${suffix}_2`, email: 'GUEST@GUEST.COM', password: 'password123' }, 409, 'EMAIL_TAKEN', 'case-variant guest email'],
  ];
  for (const [body, status, code, label] of cases) {
    const client = newClient(`guest-register-${label}`);
    const res = await client.post('/api/auth/register', body);
    assert.equal(res.status, status, `${label}: ${res.text}`);
    assert.equal(res.body?.error?.code, code, `${label}: ${res.text}`);
  }
  // Nothing was created by the rejected registrations.
  assert.equal(guestUsernameCount(), 1);
  assert.equal(
    countRows('users', `WHERE id = ${lit(GUEST.id)}`),
    1,
  );
});

/* --------------------------------------------------------------------------
   Migration conflict / idempotency on isolated scratch test databases
   -------------------------------------------------------------------------- */

function migrationSql(filename) {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8').replace(/\r\n/g, '\n');
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function scratchConfig(name) {
  return { ...CONFIG, db: { ...CONFIG.db, name } };
}

/**
 * Create a fresh ket_words_test_<suffix> database migrated only through 002
 * (the app's schema_migrations bookkeeping is reproduced with the same
 * checksums as server/src/db/migrate.ts), then optionally insert a pre-existing
 * conflicting account. 003 (and 004_libraries_scope) are left pending.
 */
function prepareScratchDb(name, extraSql) {
  const cfg = scratchConfig(name);
  execSql(
    `DROP DATABASE IF EXISTS \`${name}\`;\n` +
      `CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;`,
    { allowNoDb: true, cfg },
  );
  const sql001 = migrationSql('001_initial_schema.sql');
  const sql002 = migrationSql('002_default_mode.sql');
  execSql(`${sql001}\n${sql002}`, { database: name, cfg });
  execSql(
    'CREATE TABLE IF NOT EXISTS `schema_migrations` (' +
      '`version` VARCHAR(191) NOT NULL, `checksum` CHAR(64) NOT NULL, ' +
      '`applied_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), PRIMARY KEY (`version`)' +
      ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;\n" +
      `INSERT INTO \`schema_migrations\` (\`version\`, \`checksum\`) VALUES ` +
      `('001_initial_schema', ${lit(sha256(sql001))}), ('002_default_mode', ${lit(sha256(sql002))});`,
    { database: name, cfg },
  );
  if (extraSql) execSql(extraSql, { database: name, cfg });
  return cfg;
}

function dropScratchDb(name) {
  try {
    execSql(`DROP DATABASE IF EXISTS \`${name}\`;`, { allowNoDb: true, cfg: scratchConfig(name) });
  } catch {
    // Best-effort cleanup only; a leftover scratch test DB is not user data.
  }
}

function readScratchUser(cfg, id) {
  return queryJson(
    `SELECT JSON_OBJECT('id', id, 'username', username, 'email', email, 'password_hash', password_hash, 'auto_play_audio', auto_play_audio, 'default_mode', default_mode) AS x FROM users WHERE id = ${lit(id)}`,
    { database: cfg.db.name, cfg },
  )[0];
}

function scratchMigrationCount(cfg) {
  return sqlNumber(`SELECT COUNT(*) FROM schema_migrations WHERE version = '003_guest_account'`, {
    database: cfg.db.name,
    cfg,
  });
}

function scratchUserCount(cfg) {
  return sqlNumber('SELECT COUNT(*) FROM users', { database: cfg.db.name, cfg });
}

test('[GUEST-01] existing guest username is a no-op, email/id conflicts fail clearly, and the legacy 003 checksum is refreshed', async () => {
  const guestHash = guestRow().password_hash;
  const conflictId = crypto.randomUUID();
  const legacy003Checksum = 'd417e291a632c12f0ded634e0427adf1f7b580407da51850dc3bd65a410b9a4c';
  const scenarios = [
    {
      label: 'existing username "Guest"',
      name: 'ket_words_test_guestu',
      row: { id: conflictId, username: 'Guest', email: 'owner-u@example.com' },
      expectFailure: false,
    },
    {
      label: 'existing email "GUEST@guest.com"',
      name: 'ket_words_test_gueste',
      row: { id: conflictId, username: 'owner_e', email: 'GUEST@guest.com' },
      expectFailure: true,
      expectedKey: /uq_users_email/,
    },
    {
      label: 'existing row using the reserved guest id',
      name: 'ket_words_test_guesti',
      row: { id: GUEST.id, username: 'owner_i', email: 'owner_i@example.com' },
      expectFailure: true,
      expectedKey: /PRIMARY/,
    },
  ];

  for (const scenario of scenarios) {
    const cfg = prepareScratchDb(
      scenario.name,
      `INSERT INTO \`users\` (\`id\`, \`username\`, \`email\`, \`password_hash\`, \`auto_play_audio\`, \`default_mode\`) VALUES ` +
        `(${lit(scenario.row.id)}, ${lit(scenario.row.username)}, ${lit(scenario.row.email)}, ${lit(guestHash)}, 1, 'zh-en');`,
    );
    try {
      assert.equal(scratchMigrationCount(cfg), 0, `${scenario.label}: 003 must be pending before the run`);
      const before = readScratchUser(cfg, scenario.row.id);
      const result = await runBackendStep('migrate', { cfg, logFile: SCRATCH_CFG_LOG });
      const output = `${result.stdout}\n${result.stderr}`;

      if (scenario.expectFailure) {
        assert.notEqual(result.code, 0, `${scenario.label}: migration must fail clearly`);
        assert.equal(result.timedOut, false, `${scenario.label}: must not time out`);
        assert.match(output, /003_guest_account\.sql/, `${scenario.label}: error must name migration 003`);
        assert.match(output, scenario.expectedKey, `${scenario.label}: error must name the conflicting unique key`);
        assert.equal(scratchMigrationCount(cfg), 0, `${scenario.label}: failed 003 must not be recorded`);
      } else {
        assert.equal(result.code, 0, `${scenario.label}: migration should treat the existing guest name as a no-op: ${output}`);
        assert.equal(scratchMigrationCount(cfg), 1, `${scenario.label}: 003 is recorded once`);
      }

      // The pre-existing account is untouched (same id/username/email/hash/settings)...
      const after = readScratchUser(cfg, scenario.row.id);
      assert.deepEqual(after, before, `${scenario.label}: existing account must not be modified`);
      assert.equal(after.auto_play_audio, 1);
      assert.equal(after.default_mode, 'zh-en');
      // ...and no fixed-id guest row was inserted alongside it.
      assert.equal(scratchUserCount(cfg), 1, `${scenario.label}: only the existing user exists`);
      assert.equal(
        sqlNumber(
          `SELECT COUNT(*) FROM users WHERE id = ${lit(GUEST.id)} AND username = 'guest' AND email = 'guest@guest.com'`,
          { database: cfg.db.name, cfg },
        ),
        0,
        `${scenario.label}: no guest account row was inserted`,
      );
    } finally {
      dropScratchDb(scenario.name);
    }
  }

  // A database that already recorded the old 003 checksum must migrate
  // successfully: the runner refreshes the checksum and then applies 004,
  // without replaying or changing any user row.
  const legacyName = 'ket_words_test_guestlegacy';
  const legacyCfg = prepareScratchDb(legacyName);
  try {
    const sql003 = migrationSql('003_guest_account.sql');
    execSql(sql003, { database: legacyName, cfg: legacyCfg });
    execSql(
      `INSERT INTO schema_migrations (version, checksum) VALUES ('003_guest_account', ${lit(legacy003Checksum)});`,
      { database: legacyName, cfg: legacyCfg },
    );
    assert.equal(scratchMigrationCount(legacyCfg), 1, 'legacy fixture has 003 recorded');
    const guestBefore = readScratchUser(legacyCfg, GUEST.id);
    const result = await runBackendStep('migrate', { cfg: legacyCfg, logFile: SCRATCH_CFG_LOG });
    const output = `${result.stdout}\n${result.stderr}`;
    assert.equal(result.code, 0, `legacy checksum migrate failed: ${output}`);
    assert.match(output, /Refreshed the recorded checksum for 003_guest_account\.sql/);
    assert.match(output, /Applied migration 004_libraries_scope\.sql/);
    assert.equal(scratchMigrationCount(legacyCfg), 1);
    assert.equal(
      sqlNumber(
        `SELECT COUNT(*) FROM schema_migrations WHERE version = '003_guest_account' AND checksum = ${lit(sha256(sql003))}`,
        { database: legacyCfg.db.name, cfg: legacyCfg },
      ),
      1,
      'the recorded 003 checksum is refreshed to the current file',
    );
    assert.equal(scratchUserCount(legacyCfg), 1);
    assert.deepEqual(readScratchUser(legacyCfg, GUEST.id), guestBefore, 'legacy checksum refresh does not change the guest row');
  } finally {
    dropScratchDb(legacyName);
  }
});

test('[GUEST-01] migration 003 applies once on a clean 001/002 database and later reruns preserve guest changes', async () => {
  const cfg = prepareScratchDb('ket_words_test_guestok');
  try {
    assert.equal(scratchMigrationCount(cfg), 0);
    const first = await runBackendStep('migrate', { cfg, logFile: SCRATCH_CFG_LOG });
    assert.equal(first.code, 0, `fresh 003 apply failed: ${first.stderr || first.stdout}`);
    assert.match(`${first.stdout}\n${first.stderr}`, /Applied migration 003_guest_account\.sql/);
    // From a 001/002 database the runner now applies both pending migrations:
    // 003_guest_account and 004_libraries_scope.
    assert.match(`${first.stdout}\n${first.stderr}`, /2 migration\(s\) applied, 2 already applied/);
    assert.match(`${first.stdout}\n${first.stderr}`, /Applied migration 004_libraries_scope\.sql/);
    assert.equal(scratchMigrationCount(cfg), 1, '003 recorded exactly once');
    assert.equal(
      sqlNumber(`SELECT COUNT(*) FROM schema_migrations WHERE version = '004_libraries_scope'`, {
        database: cfg.db.name,
        cfg,
      }),
      1,
      '004 recorded exactly once',
    );
    assert.equal(scratchUserCount(cfg), 1, 'only the guest row was added');
    const guest = readScratchUser(cfg, GUEST.id);
    assert.deepEqual(
      {
        id: guest.id,
        username: guest.username,
        email: guest.email,
        autoPlayAudio: Number(guest.auto_play_audio),
        defaultMode: guest.default_mode,
      },
      {
        id: GUEST.id,
        username: 'guest',
        email: 'guest@guest.com',
        autoPlayAudio: 0,
        defaultMode: 'en-zh',
      },
    );
    assert.equal(await bcrypt.compare(GUEST.password, guest.password_hash), true);

    // The guest changes their settings; a rerun must be a no-op and keep them.
    execSql(
      `UPDATE users SET auto_play_audio = 1, default_mode = 'spelling' WHERE id = ${lit(GUEST.id)};`,
      { database: cfg.db.name, cfg },
    );
    const changed = readScratchUser(cfg, GUEST.id);
    const rerun = await runBackendStep('migrate', { cfg, logFile: SCRATCH_CFG_LOG });
    assert.equal(rerun.code, 0, `rerun failed: ${rerun.stderr || rerun.stdout}`);
    assert.match(`${rerun.stdout}\n${rerun.stderr}`, /0 migration\(s\) applied, 4 already applied/);
    assert.deepEqual(readScratchUser(cfg, GUEST.id), changed, 'rerun preserves the guest\'s later changes');
    assert.equal(scratchUserCount(cfg), 1, 'rerun does not add another guest');
  } finally {
    dropScratchDb('ket_words_test_guestok');
  }
});
