// Data / MySQL verification (plan: DATA-01..DATA-08).
import test from 'node:test';
import assert from 'node:assert/strict';
import { queryRows, queryJson, snapshotProtectedDb, diffSnapshots } from '../lib/mysql.mjs';
import { runBackendStep, startBackend, isPortListening } from '../lib/backend.mjs';
import { collectDbState, assertSeedCounts, orphanChecks, learnedActiveMistakeCount, TABLES } from '../lib/verify.mjs';
import { EXPECTED, loadVocab } from '../lib/fixtures.mjs';
import {
  BASE_URL, CONFIG, DB_NAME, newClient, registerUser, loginClient, answer, answerCorrect, answerWrong,
  getProgress, getMistakes, snapshotUserState, progressRow, mistakeRow, userRowByUsername, lit, entry,
  ENTRIES, sortedKeys, countRows, glossOf, correctText,
} from './helpers.mjs';

test('[DATA-01] seeded ket_words_test: 3 libraries, 76 groups (30/43/3), 2,843 entries (1486/1253/104)', () => {
  const state = collectDbState(CONFIG);
  assert.equal(state.database, 'ket_words_test');
  assert.equal(state.exists, true, 'ket_words_test must exist');
  assert.deepEqual(state.missingTables, [], 'all domain tables exist');
  assert.deepEqual(assertSeedCounts(state), [], 'seed counts match expected');
  assert.equal(state.counts.libraries, 3);
  assert.equal(state.counts.groups, 76);
  assert.equal(state.counts.entries, 2843);
  assert.deepEqual(state.groupsByBank, { units: 30, topics: 43, roots: 3 });
  assert.deepEqual(state.entriesByBank, { units: 1486, topics: 1253, roots: 104 });
  for (const table of Object.values(TABLES)) assert.ok(state.tables.includes(table), `table ${table} exists`);
  assert.equal(
    state.counts.schema_migrations,
    6,
    'exactly six migrations applied (001_initial_schema, 002_default_mode, 003_guest_account, 004_libraries_scope, 005_remove_email, 006_mistakes_streak)',
  );
  const migrationVersions = queryRows('SELECT version FROM schema_migrations ORDER BY version', { database: DB_NAME }).map((r) => r[0]);
  assert.deepEqual(
    migrationVersions,
    [
      '001_initial_schema',
      '002_default_mode',
      '003_guest_account',
      '004_libraries_scope',
      '005_remove_email',
      '006_mistakes_streak',
    ],
    'all six migrations recorded in schema_migrations',
  );
  assert.equal(
    queryRows(
      "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'email'",
      { database: DB_NAME },
    ).length,
    0,
    'migration 005 removed the legacy email column',
  );
  const libIds = queryRows('SELECT id FROM libraries ORDER BY order_index', { database: DB_NAME }).map((r) => r[0]);
  assert.deepEqual(libIds, ['units', 'topics', 'roots']);
  // group id families
  const groupIds = queryRows('SELECT library_id, id FROM `groups`', { database: DB_NAME });
  const byBank = { units: [], topics: [], roots: [] };
  for (const [bank, id] of groupIds) byBank[bank].push(id);
  assert.equal(byBank.units.filter((id) => /^unit-\d{2}$/.test(id)).length, 30);
  assert.equal(byBank.topics.filter((id) => /^topic-\d{2}$/.test(id)).length, 43);
  assert.deepEqual([...byBank.roots].sort(), ['prefixes', 'suffixes', 'word-roots']);
});

test('[DATA-02] migrate + seed again is idempotent and preserves existing user data; ket_words stays untouched', async () => {
  const { client, userId, username } = await registerUser('seed');
  await answerCorrect(client, ENTRIES.abroad, 'en-zh');
  await answerWrong(client, ENTRIES.able, 'spelling');
  const progressBefore = await getProgress(client);
  const userStateBefore = snapshotUserState(userId);
  const dbBefore = collectDbState(CONFIG);
  const protectedBefore = snapshotProtectedDb(CONFIG);
  const apiBefore = await newClient().get('/api/libraries');

  const migrate = await runBackendStep('migrate', { cfg: CONFIG });
  assert.equal(migrate.code, 0, `db:migrate again failed: ${migrate.stderr}`);
  const seed = await runBackendStep('seed', { cfg: CONFIG });
  assert.equal(seed.code, 0, `db:seed again failed: ${seed.stderr}`);

  const dbAfter = collectDbState(CONFIG);
  assert.deepEqual(dbAfter.counts, dbBefore.counts, 'row counts unchanged after re-running migrate+seed');
  assert.deepEqual(assertSeedCounts(dbAfter), []);
  assert.deepEqual(snapshotUserState(userId), userStateBefore, 'user rows/progress must survive re-seeding');
  assert.deepEqual(await getProgress(client), progressBefore, 'progress API unchanged after re-seeding');
  const user = userRowByUsername(username);
  assert.ok(user, 'user still exists after re-seed');
  assert.equal(user.id, userId);
  const apiAfter = await newClient().get('/api/libraries');
  assert.deepEqual(apiAfter.body, apiBefore.body, 'libraries API identical after re-seed');
  assert.equal(apiAfter.body.libraries.reduce((sum, l) => sum + l.entryCount, 0), 2843);
  const protectedAfter = snapshotProtectedDb(CONFIG);
  assert.deepEqual(diffSnapshots(protectedBefore, protectedAfter), [], 'ket_words must not change during QA seed');
});

test('[DATA-03] schema: 15 FK constraints, primary/unique keys, JSON columns, no day-streak column', () => {
  const db = DB_NAME;
  // Foreign keys: expected column pairs and constraint count.
  const fkCols = queryRows(
    `SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
       FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL
      ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION`,
    { database: db },
  ).map(([t, c, rt, rc]) => `${t}.${c}->${rt}.${rc}`);
  const expectedFkCols = [
    'auth_sessions.user_id->users.id',
    'entries.group_id->groups.id',
    'entries.library_id->groups.library_id',
    'groups.library_id->libraries.id',
    'test_session_answers.entry_id->entries.id',
    'test_session_answers.session_id->test_sessions.id',
    'test_session_answers.user_id->users.id',
    'test_sessions.library_id->libraries.id',
    'test_sessions.user_id->users.id',
    'user_daily_stats.user_id->users.id',
    'user_entry_progress.entry_id->entries.id',
    'user_entry_progress.user_id->users.id',
    'user_mistakes.entry_id->entries.id',
    'user_mistakes.user_id->users.id',
    'user_mode_stats.library_id->libraries.id',
    'user_mode_stats.user_id->users.id',
  ].sort();
  assert.deepEqual([...fkCols].sort(), expectedFkCols, 'FK column pairs');
  const fkConstraints = queryRows(
    `SELECT COUNT(DISTINCT CONSTRAINT_NAME) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE()`,
    { database: db },
  )[0][0];
  assert.equal(Number(fkConstraints), 15, '15 FK constraints');

  // Primary keys (ordered column lists).
  const pkRows = queryRows(
    `SELECT TABLE_NAME, GROUP_CONCAT(COLUMN_NAME ORDER BY ORDINAL_POSITION SEPARATOR ',')
       FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'PRIMARY'
      GROUP BY TABLE_NAME ORDER BY TABLE_NAME`,
    { database: db },
  );
  const pks = Object.fromEntries(pkRows.map(([t, cols]) => [t, cols]));
  assert.equal(pks.users, 'id');
  assert.equal(pks.libraries, 'id');
  assert.equal(pks.groups, 'library_id,id');
  assert.equal(pks.entries, 'id');
  assert.equal(pks.auth_sessions, 'id');
  assert.equal(pks.user_entry_progress, 'user_id,entry_id');
  assert.equal(pks.user_mistakes, 'user_id,entry_id');
  assert.equal(pks.user_mode_stats, 'user_id,library_id,mode');
  assert.equal(pks.user_daily_stats, 'user_id,stat_date');
  assert.equal(pks.test_sessions, 'id');
  assert.equal(pks.test_session_answers, 'session_id,entry_id');

  // Unique keys on users.
  const uniques = queryRows(
    `SELECT INDEX_NAME, COLUMN_NAME FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND NON_UNIQUE = 0 AND INDEX_NAME <> 'PRIMARY'
      ORDER BY INDEX_NAME`,
    { database: db },
  ).map(([i, c]) => `${i}:${c}`);
  assert.deepEqual(uniques, ['uq_users_username:username']);

  // JSON columns + key columns.
  const jsonCols = queryRows(
    `SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME IN ('entries','test_sessions','users','user_entry_progress','user_mistakes','user_daily_stats','test_session_answers')
      ORDER BY TABLE_NAME, COLUMN_NAME`,
    { database: db },
  );
  const typeOf = Object.fromEntries(jsonCols.map(([t, c, d]) => [`${t}.${c}`, d]));
  for (const col of ['entries.variants', 'entries.pos', 'test_sessions.entry_ids']) {
    assert.equal(typeOf[col], 'json', `${col} is JSON`);
  }
  for (const col of ['users.password_hash', 'users.auto_play_audio', 'user_entry_progress.learned', 'user_entry_progress.correct_streak', 'user_entry_progress.learned_at', 'user_mistakes.active', 'user_mistakes.mistake_count', 'user_mistakes.resolved_at', 'user_daily_stats.answered_count', 'test_session_answers.correct']) {
    assert.ok(col in typeOf, `column ${col} exists`);
  }
});

test('[DATA-04] vocabulary API equals generated.ts: all 76 groups and 2,843 entries field-for-field (public)', async () => {
  const vocab = await loadVocab();
  const client = newClient('public');
  const list = await client.get('/api/libraries');
  assert.equal(list.status, 200);
  assert.match(list.headers.get('content-type') || '', /application\/json/);
  assert.match(list.headers.get('cache-control') || '', /no-store/);
  const libs = list.body.libraries;
  assert.equal(libs.length, 3);
  assert.deepEqual(libs.map((l) => l.id), ['units', 'topics', 'roots']);
  for (const lib of libs) {
    assert.equal(lib.groupCount, EXPECTED.groups[lib.id], `${lib.id} groupCount`);
    assert.equal(lib.entryCount, EXPECTED.entries[lib.id], `${lib.id} entryCount`);
    assert.equal(typeof lib.title, 'string');
    assert.ok(lib.title.length > 0);
    assert.equal(typeof lib.description, 'string');
    assert.equal(lib.order, libs.indexOf(lib) + 1);
  }
  for (const bank of EXPECTED.bankIds) {
    const res = await client.get(`/api/libraries/${bank}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.library.id, bank);
    const expectedEntries = vocab[bank].entries;
    const expectedGroups = vocab[bank].groups;
    // Entries: exact ordered deep equality on the app Entry shape.
    assert.deepEqual(res.body.entries, expectedEntries, `${bank} entries must equal generated.ts (order + fields)`);
    for (const e of res.body.entries) {
      assert.deepEqual(sortedKeys(e), ['bank', 'clue', 'groupId', 'id', 'pos', 'term', 'variants'], 'Entry keys exact');
    }
    // Groups: id/order/title (+ titleZh only when the source defines it) and entryCount.
    const counts = new Map();
    for (const e of expectedEntries) counts.set(e.groupId, (counts.get(e.groupId) || 0) + 1);
    const apiGroups = res.body.groups.map((g) => {
      assert.deepEqual(sortedKeys(g), g.titleZh === undefined ? ['entryCount', 'id', 'order', 'title'] : ['entryCount', 'id', 'order', 'title', 'titleZh'], `group keys for ${g.id}`);
      return { id: g.id, order: g.order, title: g.title, ...(g.titleZh === undefined ? {} : { titleZh: g.titleZh }), entryCount: g.entryCount };
    });
    const expectedApiGroups = expectedGroups.map((g) => ({
      id: g.id, order: g.order, title: g.title, ...(g.titleZh === undefined ? {} : { titleZh: g.titleZh }), entryCount: counts.get(g.id),
    }));
    assert.deepEqual(apiGroups, expectedApiGroups, `${bank} groups must equal generated.ts`);
    assert.equal(res.body.entries.length, EXPECTED.entries[bank]);
  }
});

test('[DATA-05] library API edge lookups and error envelope', async () => {
  const client = newClient('edge');
  for (const id of ['nope', 'units-extra', 'x'.repeat(200)]) {
    const res = await client.get(`/api/libraries/${id}`);
    assert.equal(res.status, 404, `unknown library ${id.slice(0, 20)} -> 404, got ${res.status}`);
    assert.equal(res.body?.error?.code, 'LIBRARY_NOT_FOUND');
    assert.equal(typeof res.body.error.message, 'string');
    assert.deepEqual(sortedKeys(res.body.error), ['code', 'message']);
    assert.match(res.headers.get('cache-control') || '', /no-store/);
  }
  const nested = await client.get('/api/libraries/units/extra');
  assert.equal(nested.status, 404);
  assert.equal(nested.body?.error?.code, 'NOT_FOUND');
  const query = await client.get('/api/libraries/units?foo=bar');
  assert.equal(query.status, 200);
  assert.equal(query.body.library.id, 'units');
  assert.equal(query.body.entries.length, 1486);
  // No cookie was sent, and vocabulary is public.
  assert.equal(client.cookies.size, 0);
});

test('[DATA-06] answers persist into user_entry_progress, user_mistakes, user_mode_stats and user_daily_stats', async () => {
  const { client, userId } = await registerUser('dbrows');
  const abroad = ENTRIES.abroad;
  const able = ENTRIES.able;
  const before = await getProgress(client);
  assert.equal(before.entries ? Object.keys(before.entries).length : 0, 0);
  await answerWrong(client, abroad, 'en-zh');
  await answerCorrect(client, able, 'en-zh');
  await answerCorrect(client, able, 'zh-en');
  const progress = await getProgress(client);

  // progress table rows match the API.
  const ableDb = progressRow(userId, able.id);
  assert.ok(ableDb, 'user_entry_progress row for able exists');
  assert.equal(Number(ableDb.learned), 1);
  assert.equal(Number(ableDb.correct_streak), 2);
  assert.equal(Number(ableDb.seen_count), 2);
  assert.equal(Number(ableDb.correct_count), 2);
  assert.equal(Number(ableDb.wrong_count), 0);
  assert.ok(ableDb.last_answered_at, 'last_answered_at set');
  assert.ok(ableDb.learned_at, 'learned_at set');
  const ableApi = progress.entries[able.id];
  assert.deepEqual(ableApi, {
    entryId: able.id, status: 'learned', learned: true, correctStreak: 2, seen: 2, correct: 2, wrong: 0, lastAnsweredAt: ableApi.lastAnsweredAt,
  });
  assert.ok(!Number.isNaN(Date.parse(ableApi.lastAnsweredAt)));
  const abroadDb = progressRow(userId, abroad.id);
  assert.equal(Number(abroadDb.learned), 0);
  assert.equal(Number(abroadDb.correct_streak), 0);
  assert.equal(Number(abroadDb.seen_count), 1);
  assert.equal(Number(abroadDb.correct_count), 0);
  assert.equal(Number(abroadDb.wrong_count), 1);
  assert.equal(abroadDb.learned_at, null);
  assert.deepEqual(progress.entries[abroad.id], {
    entryId: abroad.id, status: 'learning', learned: false, correctStreak: 0, seen: 1, correct: 0, wrong: 1, lastAnsweredAt: progress.entries[abroad.id].lastAnsweredAt,
  });

  // mistakes table row.
  const mistake = mistakeRow(userId, abroad.id);
  assert.ok(mistake, 'user_mistakes row exists');
  assert.equal(Number(mistake.active), 1);
  assert.equal(Number(mistake.mistake_count), 1);
  assert.ok(mistake.first_mistaken_at && mistake.last_mistaken_at);
  assert.equal(mistake.resolved_at, null);
  assert.equal(mistakeRow(userId, able.id), undefined, 'no mistake row for a never-wrong entry');

  // mode stats rows (zero rows absent; API zero-fills).
  const modeRows = queryJson(
    `SELECT JSON_OBJECT('library_id', library_id, 'mode', mode, 'correct_count', correct_count, 'total_count', total_count) AS x FROM user_mode_stats WHERE user_id = ${lit(userId)} ORDER BY library_id, mode`,
    { database: DB_NAME },
  );
  assert.deepEqual(modeRows, [
    { library_id: 'units', mode: 'en-zh', correct_count: 1, total_count: 2 },
    { library_id: 'units', mode: 'zh-en', correct_count: 1, total_count: 1 },
  ]);
  assert.deepEqual(progress.modeStats.units, { 'en-zh': { correct: 1, total: 2 }, 'zh-en': { correct: 1, total: 1 }, spelling: { correct: 0, total: 0 } });
  assert.deepEqual(progress.modeStats.topics, { 'en-zh': { correct: 0, total: 0 }, 'zh-en': { correct: 0, total: 0 }, spelling: { correct: 0, total: 0 } });

  // daily stats row (UTC date).
  const dailyRows = queryJson(
    `SELECT JSON_OBJECT('stat_date', DATE_FORMAT(stat_date, '%Y-%m-%d'), 'answered_count', answered_count, 'correct_count', correct_count) AS x FROM user_daily_stats WHERE user_id = ${lit(userId)}`,
    { database: DB_NAME },
  );
  assert.equal(dailyRows.length, 1);
  assert.equal(dailyRows[0].answered_count, 3);
  assert.equal(dailyRows[0].correct_count, 2);
  assert.deepEqual(progress.dailyStats, [{ date: dailyRows[0].stat_date, answered: 3, correct: 2 }]);
  assert.equal(progress.summary.today.date, dailyRows[0].stat_date);
  assert.equal(progress.summary.today.answered, 3);
  assert.equal(progress.summary.today.correct, 2);
  assert.equal(progress.summary.totalAnswers, 3);
  assert.equal(progress.summary.correctAnswers, 2);
  assert.equal(progress.summary.activeMistakes, 1);
  assert.equal(progress.summary.testsCompleted, 0);
  // auth session row exists for the login.
  assert.equal(countRows('auth_sessions', `WHERE user_id = ${lit(userId)}`), 1);
  // API mistakes list matches DB active row.
  const mistakes = await getMistakes(client);
  assert.equal(mistakes.length, 1);
  assert.equal(mistakes[0].entryId, abroad.id);
  assert.equal(mistakes[0].mistakeCount, 1);
});

test('[DATA-07] data is served from MySQL: a brand-new backend process on 3102 reads the same user progress', async () => {
  const { client, username, password } = await registerUser('restart');
  await answerCorrect(client, ENTRIES.abroad, 'en-zh');
  await answerWrong(client, ENTRIES.advertisement, 'spelling');
  const progressBefore = await getProgress(client);
  const mistakesBefore = await getMistakes(client);
  assert.equal(Object.keys(progressBefore.entries).length, 2);

  const cfg2 = {
    ...CONFIG,
    api: { port: 3102, host: '127.0.0.1', baseUrl: 'http://127.0.0.1:3102' },
  };
  let backend2 = null;
  try {
    backend2 = await startBackend({ cfg: cfg2, logFile: `${CONFIG.logDir}/backend-restart-check.log`, timeoutMs: 45_000 });
    assert.equal(backend2.health.status, 200);
    const second = await loginClient(username, password, cfg2.api.baseUrl, 'restart-3102');
    assert.equal(second.response.status, 200);
    const progressAfter = await getProgress(second.client);
    assert.deepEqual(progressAfter, progressBefore, 'fresh backend process must return identical progress');
    const mistakesAfter = await getMistakes(second.client);
    assert.deepEqual(mistakesAfter, mistakesBefore, 'fresh backend process must return identical mistakes');
    // Persisted across the process boundary: answer via the new process and read from the old one.
    const extra = await answerCorrect(second.client, ENTRIES.able, 'zh-en');
    assert.equal(extra.progress.correctStreak, 1);
    const seenByFirst = await getProgress(client);
    assert.equal(seenByFirst.summary.totalAnswers, 3);
    assert.deepEqual(seenByFirst.entries[ENTRIES.able.id].correctStreak, 1);
  } finally {
    if (backend2) {
      await backend2.stop();
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline && (await isPortListening(3102))) await new Promise((r) => setTimeout(r, 200));
    }
  }
  assert.equal(await isPortListening(3102), false, 'temporary 3102 backend stopped');
});

test('[DATA-08] referential integrity: zero orphan rows; unknown entry writes nothing', async () => {
  const orphans = orphanChecks(CONFIG);
  // Every orphanChecks() value is a true orphan/invariant count and must be 0.
  assert.deepEqual(
    Object.entries(orphans).filter(([, n]) => n !== 0),
    [],
    'no orphan rows / invariant violations',
  );
  // R26 (migration 006): active mistakes may legitimately be globally learned.
  // That is a valid, possibly non-zero state reported separately (t65), never
  // part of orphanChecks().
  assert.equal(
    Object.hasOwn(orphans, 'activeMistakesThatAreLearned'),
    false,
    'learned-but-active mistakes are not an orphan check',
  );
  const learnedActive = learnedActiveMistakeCount(CONFIG);
  const expectedLearnedActive = Number(
    queryRows(
      "SELECT COUNT(*) FROM user_mistakes m JOIN user_entry_progress p ON p.user_id = m.user_id AND p.entry_id = m.entry_id WHERE m.active = 1 AND p.learned = 1",
      { database: DB_NAME },
    )[0][0],
  );
  assert.equal(
    learnedActive,
    expectedLearnedActive,
    'learned-but-active mistakes are reported as a valid count',
  );

  const { client, userId } = await registerUser('orphan');
  await answerCorrect(client, ENTRIES.abroad, 'en-zh');
  const before = snapshotUserState(userId);
  const res = await client.post('/api/answers', { entryId: 'units:unit-01:does-not-exist', mode: 'en-zh', answer: 'x' });
  assert.equal(res.status, 404);
  assert.equal(res.body?.error?.code, 'ENTRY_NOT_FOUND');
  assert.deepEqual(snapshotUserState(userId), before, 'unknown entry answer changes nothing');
  const badSession = await client.post('/api/sessions', { scopeType: 'group', libraryId: 'units', groupId: 'no-such-group', mode: 'en-zh', plannedCount: 10 });
  assert.equal(badSession.status, 404);
  assert.equal(badSession.body?.error?.code, 'GROUP_NOT_FOUND');
  assert.deepEqual(snapshotUserState(userId), before, 'failed session start changes nothing');
  const orphansAfter = orphanChecks(CONFIG);
  assert.deepEqual(
    Object.entries(orphansAfter).filter(([, n]) => n !== 0),
    [],
    'still no orphans after rejected writes',
  );
  assert.equal(
    learnedActiveMistakeCount(CONFIG),
    learnedActive,
    'rejected writes do not change the valid learned-but-active mistake count',
  );
});