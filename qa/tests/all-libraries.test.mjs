// All-libraries test scope verification (t46 QA, requirement R23):
//   ALL-01  POST /api/sessions scopeType "libraries": 10/20/30/50 from the
//           union of all three libraries, New -> Learning -> Learned tier fill,
//           deterministic catalogue order with shuffle=false, tier-local
//           shuffle=true, DB row columns, and validation (counts, ids, modes,
//           scope, unknown fields, unauthenticated) with no session rows created.
//   ALL-02  Migration 004 widens chk_sessions_scope_type to allow "libraries"
//           (and keeps library/group/mistakes), and the existing library/group/
//           mistakes session behavior is unchanged.
//
// Runs against the real backend + isolated ket_words_test only. Progress rows
// are staged directly in ket_words_test (same approach as priority.test.mjs);
// every assertion about sessions is made through the real API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { allEntries } from '../lib/fixtures.mjs';
import { execSql, queryJson } from '../lib/mysql.mjs';
import {
  DB_NAME,
  SESSION_KEYS,
  answerWrong,
  lit,
  newClient,
  registerUser,
  sortedKeys,
  startSession,
} from './helpers.mjs';

const CATALOGUE = (await allEntries()).map((entry) => entry.id);
assert.equal(CATALOGUE.length, 2843, 'catalogue fixture size (units + topics + roots)');

/** Stage progress rows for one user directly in ket_words_test, in chunks. */
function stageProgress(userId, specs) {
  const HEAD =
    'INSERT INTO `user_entry_progress` ' +
    '(`user_id`, `entry_id`, `learned`, `correct_streak`, `seen_count`, ' +
    '`correct_count`, `wrong_count`, `last_answered_at`, `learned_at`) VALUES ';
  const tuple = (id, kind) => {
    const head = `(${lit(userId)}, ${lit(id)}, `;
    if (kind === 'new') return `${head}0, 0, 0, 0, 0, NULL, NULL)`; // zero-seen row = New
    if (kind === 'learning') return `${head}0, 1, 1, 1, 0, NOW(3), NULL)`;
    if (kind === 'learned') return `${head}1, 2, 2, 2, 0, NOW(3), NOW(3))`;
    throw new Error(`unknown staged tier: ${kind}`);
  };
  for (let index = 0; index < specs.length; index += 400) {
    const chunk = specs.slice(index, index + 400);
    execSql(HEAD + chunk.map(({ id, kind }) => tuple(id, kind)).join(',\n'), { database: DB_NAME });
  }
}

/** Read the stored session row back from MySQL. */
function sessionRow(sessionId) {
  const rows = queryJson(
    `SELECT JSON_OBJECT('scope_type', scope_type, 'library_id', library_id, 'group_id', group_id, ` +
      `'planned_count', planned_count, 'entry_count', JSON_LENGTH(entry_ids), 'mode', mode) AS x ` +
      `FROM test_sessions WHERE id = ${lit(sessionId)}`,
    { database: DB_NAME },
  );
  assert.equal(rows.length, 1, `test_sessions row for ${sessionId}`);
  return rows[0];
}

function sessionCountForUser(userId) {
  const rows = queryJson(
    `SELECT JSON_OBJECT('n', COUNT(*)) AS x FROM test_sessions WHERE user_id = ${lit(userId)}`,
    { database: DB_NAME },
  );
  return Number(rows[0].n);
}

const sorted = (values) => [...values].sort();
const assertSubsetInOrder = (ids, pool, label) => {
  const poolSet = new Set(pool);
  for (const id of ids) assert.ok(poolSet.has(id), `${label}: ${id} is outside the expected tier`);
  assert.deepEqual(ids, pool.filter((id) => ids.includes(id)), `${label}: source order inside the tier`);
};

async function expectSessionError(client, body, label) {
  const res = await client.post('/api/sessions', body);
  assert.equal(res.status, 400, `${label}: expected 400, got ${res.status} ${res.text}`);
  assert.equal(res.body?.error?.code, 'VALIDATION_ERROR', `${label}: ${res.text}`);
  return res;
}

test('[ALL-01] all-libraries scope: 10/20/30/50 from the union, tier fill, catalogue order and shuffle', async () => {
  // --- A: a brand-new user has only New entries, so selection is the first
  // requested entries of the whole catalogue (units, topics, roots). ---
  const fresh = await registerUser('allfresh');
  for (const count of [10, 20, 30, 50]) {
    const session = await startSession(fresh.client, {
      scopeType: 'libraries',
      mode: 'en-zh',
      plannedCount: count,
      shuffle: false,
    });
    assert.deepEqual(sortedKeys(session), SESSION_KEYS, 'session JSON keys');
    assert.equal(session.scopeType, 'libraries');
    assert.equal(session.libraryId, null, 'all-libraries session has no library id');
    assert.equal(session.groupId, null, 'all-libraries session has no group id');
    assert.equal(session.scopeId, 'all');
    assert.equal(session.mode, 'en-zh');
    assert.equal(session.plannedCount, count, `plannedCount resolves to ${count}`);
    assert.equal(session.entryIds.length, count, `entryIds length for ${count}`);
    assert.equal(new Set(session.entryIds).size, count, `entryIds unique for ${count}`);
    // Selection picks randomly within the New tier, but shuffle=false always
    // saves the selected entries in catalogue source order (units, topics, roots).
    const catalogue = new Set(CATALOGUE);
    for (const id of session.entryIds) assert.ok(catalogue.has(id), `${id} is outside the three libraries`);
    assert.deepEqual(
      session.entryIds,
      CATALOGUE.filter((id) => session.entryIds.includes(id)),
      `shuffle=false: the ${count} selected entries are saved in catalogue source order`,
    );

    // The stored row is scope_type='libraries' with NULL library_id/group_id.
    const row = sessionRow(session.id);
    assert.equal(row.scope_type, 'libraries');
    assert.equal(row.library_id, null);
    assert.equal(row.group_id, null);
    assert.equal(Number(row.planned_count), count);
    assert.equal(Number(row.entry_count), count);

    // shuffle=true selects the same first-N set for a new user and only
    // randomizes the order within the New tier.
    const shuffled = await startSession(fresh.client, {
      scopeType: 'libraries',
      mode: 'en-zh',
      plannedCount: count,
      shuffle: true,
    });
    assert.equal(shuffled.plannedCount, count);
    assert.equal(shuffled.scopeType, 'libraries');
    assert.equal(shuffled.entryIds.length, count);
    assert.equal(new Set(shuffled.entryIds).size, count, `shuffle=true: unique entries for ${count}`);
    for (const id of shuffled.entryIds) {
      assert.ok(catalogue.has(id), `shuffle=true: ${id} is outside the three libraries`);
    }
    assert.notDeepEqual(
      shuffled.entryIds,
      session.entryIds,
      `shuffle=true: a fresh ${count}-entry pick is shuffled (selection is random within New and order is randomized)`,
    );
  }

  // Every session mode is accepted for the all-libraries scope.
  for (const mode of ['en-zh', 'zh-en', 'spelling', 'mixed']) {
    const session = await startSession(fresh.client, {
      scopeType: 'libraries',
      mode,
      plannedCount: 10,
      shuffle: false,
    });
    assert.equal(session.mode, mode);
    assert.equal(session.scopeType, 'libraries');
    assert.equal(session.entryIds.length, 10);
  }

  // Explicit null ids are equivalent to absent ids for the all-libraries scope.
  const nullIds = await startSession(fresh.client, {
    scopeType: 'libraries',
    libraryId: null,
    groupId: null,
    mode: 'en-zh',
    plannedCount: 10,
    shuffle: false,
  });
  assert.equal(nullIds.scopeType, 'libraries');
  assert.equal(nullIds.libraryId, null);
  assert.equal(nullIds.groupId, null);
  assert.equal(nullIds.entryIds.length, 10);
  assert.deepEqual(
    nullIds.entryIds,
    CATALOGUE.filter((id) => nullIds.entryIds.includes(id)),
    'explicit null ids: the 10 selected entries are saved in catalogue source order',
  );

  // --- B: 6 New (2 stored as zero-seen rows + 4 with no row), 4 Learning,
  // 2833 Learned. 10 is exactly New + Learning; 20/30/50 spill into Learned. ---
  const staged = await registerUser('alltiers');
  const newIds = CATALOGUE.slice(0, 6);
  const learningIds = CATALOGUE.slice(6, 10);
  const learnedIds = CATALOGUE.slice(10);
  assert.deepEqual([newIds.length, learningIds.length, learnedIds.length], [6, 4, 2833]);
  stageProgress(staged.userId, [
    { id: newIds[0], kind: 'new' },
    { id: newIds[1], kind: 'new' },
    ...learningIds.map((id) => ({ id, kind: 'learning' })),
    ...learnedIds.map((id) => ({ id, kind: 'learned' })),
  ]);

  const expected10 = [...newIds, ...learningIds];
  const t10 = await startSession(staged.client, {
    scopeType: 'libraries',
    mode: 'en-zh',
    plannedCount: 10,
    shuffle: false,
  });
  assert.equal(t10.plannedCount, 10);
  assert.deepEqual(t10.entryIds, expected10, '10 = all 6 New then all 4 Learning in source order');
  assert.ok(!t10.entryIds.some((id) => learnedIds.includes(id)), 'Learned is not reached at the 10 boundary');

  const t10Shuffled = await startSession(staged.client, {
    scopeType: 'libraries',
    mode: 'en-zh',
    plannedCount: 10,
    shuffle: true,
  });
  assert.equal(t10Shuffled.plannedCount, 10);
  assert.deepEqual(sorted(t10Shuffled.entryIds), sorted(expected10), '10 shuffle selects the same set at the boundary');
  assert.deepEqual(
    sorted(t10Shuffled.entryIds.slice(0, 6)),
    sorted(newIds),
    '10 shuffle keeps the New tier first',
  );
  assert.deepEqual(
    sorted(t10Shuffled.entryIds.slice(6)),
    sorted(learningIds),
    '10 shuffle keeps the Learning tier second',
  );
  assert.notDeepEqual(t10Shuffled.entryIds, expected10, '10 shuffle reorders within the tiers');

  for (const count of [20, 30, 50]) {
    const session = await startSession(staged.client, {
      scopeType: 'libraries',
      mode: 'en-zh',
      plannedCount: count,
      shuffle: false,
    });
    assert.equal(session.plannedCount, count);
    assert.equal(session.entryIds.length, count);
    assert.equal(new Set(session.entryIds).size, count, `${count}: unique entries`);
    assert.deepEqual(session.entryIds.slice(0, 6), newIds, `${count}: New tier first`);
    assert.deepEqual(session.entryIds.slice(6, 10), learningIds, `${count}: Learning tier second`);
    const learnedPart = session.entryIds.slice(10);
    assert.equal(learnedPart.length, count - 10, `${count}: Learned fills the remaining slots`);
    assertSubsetInOrder(learnedPart, learnedIds, `${count}: Learned`);

    const shuffled = await startSession(staged.client, {
      scopeType: 'libraries',
      mode: 'en-zh',
      plannedCount: count,
      shuffle: true,
    });
    assert.equal(shuffled.plannedCount, count);
    assert.equal(shuffled.entryIds.length, count);
    assert.equal(new Set(shuffled.entryIds).size, count, `${count} shuffle: unique entries`);
    assert.deepEqual(sorted(shuffled.entryIds.slice(0, 6)), sorted(newIds), `${count} shuffle: New first`);
    assert.deepEqual(
      sorted(shuffled.entryIds.slice(6, 10)),
      sorted(learningIds),
      `${count} shuffle: Learning second`,
    );
    const shuffledLearned = shuffled.entryIds.slice(10);
    for (const id of shuffledLearned) {
      assert.ok(learnedIds.includes(id), `${count} shuffle: Learned last (got ${id})`);
    }
  }

  // A repeated selection sees the same state (starting sessions writes no progress).
  const t20Again = await startSession(staged.client, {
    scopeType: 'libraries',
    mode: 'en-zh',
    plannedCount: 20,
    shuffle: false,
  });
  assert.deepEqual(t20Again.entryIds.slice(0, 10), expected10, 'repeated 20 request keeps tier order');
});

test('[ALL-01] all-libraries validation rejects bad counts, ids, modes and scope with no session rows created', async () => {
  const fresh = await registerUser('allbad');
  assert.equal(sessionCountForUser(fresh.userId), 0, 'fresh user has no sessions');

  const base = { scopeType: 'libraries', mode: 'en-zh', plannedCount: 10 };
  const fieldOf = (res, field) =>
    res.body?.error?.details?.some((issue) => issue.field === field) ?? false;

  // --- invalid plannedCount values (must be exactly 10, 20, 30 or 50) ---
  const badCounts = [
    5, 0, -1, 21, 25, 40, 51, 1000, 10.5, 30.5, '10', '20', '30', '50', 'all', null, true, [],
    { value: 10 },
  ];
  for (const plannedCount of badCounts) {
    const res = await expectSessionError(
      fresh.client,
      { ...base, plannedCount },
      `plannedCount=${JSON.stringify(plannedCount)}`,
    );
    assert.ok(fieldOf(res, 'plannedCount'), `details name plannedCount for ${JSON.stringify(plannedCount)}`);
  }
  // missing plannedCount
  {
    const { plannedCount: _omitted, ...body } = base;
    const res = await expectSessionError(fresh.client, body, 'missing plannedCount');
    assert.ok(fieldOf(res, 'plannedCount'), 'details name plannedCount for missing value');
  }

  // --- non-null libraryId / groupId are forbidden ---
  for (const libraryId of ['units', 'topics', 'roots', '', 'x'.repeat(33), 5, {}, []]) {
    const res = await expectSessionError(
      fresh.client,
      { ...base, libraryId },
      `libraryId=${JSON.stringify(libraryId)}`,
    );
    assert.ok(fieldOf(res, 'libraryId'), `details name libraryId for ${JSON.stringify(libraryId)}`);
  }
  for (const groupId of ['unit-01', 'topic-05', 'prefixes', '', 'g'.repeat(101), 5, {}, []]) {
    const res = await expectSessionError(
      fresh.client,
      { ...base, groupId },
      `groupId=${JSON.stringify(groupId)}`,
    );
    assert.ok(fieldOf(res, 'groupId'), `details name groupId for ${JSON.stringify(groupId)}`);
  }
  {
    const res = await expectSessionError(
      fresh.client,
      { ...base, libraryId: 'units', groupId: 'unit-01' },
      'both libraryId and groupId non-null',
    );
    assert.ok(fieldOf(res, 'libraryId') && fieldOf(res, 'groupId'), 'details name both id fields');
  }

  // --- mode errors (surrounding whitespace is trimmed by the API, so 'mixed ' is valid) ---
  for (const mode of ['en', 'EN-ZH', 'zh', '', 'listening', 'mixed mode', 5, null]) {
    const res = await expectSessionError(fresh.client, { ...base, mode }, `mode=${JSON.stringify(mode)}`);
    assert.ok(fieldOf(res, 'mode'), `details name mode for ${JSON.stringify(mode)}`);
  }
  {
    const { mode: _omitted, ...body } = base;
    const res = await expectSessionError(fresh.client, body, 'missing mode');
    assert.ok(fieldOf(res, 'mode'), 'details name mode for missing value');
  }

  // --- scopeType errors (surrounding whitespace is trimmed by the API) ---
  for (const scopeType of ['all', 'unit', 'LIBRARIES', '', 5, null]) {
    const res = await expectSessionError(fresh.client, { ...base, scopeType }, `scopeType=${JSON.stringify(scopeType)}`);
    assert.ok(fieldOf(res, 'scopeType'), `details name scopeType for ${JSON.stringify(scopeType)}`);
  }
  {
    const { scopeType: _omitted, ...body } = base;
    const res = await expectSessionError(fresh.client, body, 'missing scopeType');
    assert.ok(fieldOf(res, 'scopeType'), 'details name scopeType for missing value');
  }

  // --- unknown fields are rejected (e.g. a stray snake_case field) ---
  {
    const res = await expectSessionError(fresh.client, { ...base, library_id: 'units' }, 'unknown field');
    assert.ok(fieldOf(res, 'library_id'), 'details name the unknown field');
  }

  // Every rejected request created no session row.
  assert.equal(sessionCountForUser(fresh.userId), 0, 'rejected requests must not create session rows');

  // --- unauthenticated requests are rejected and create no session ---
  const anon = newClient('allbad-anon');
  const unauth = await anon.post('/api/sessions', base);
  assert.equal(unauth.status, 401, `unauthenticated POST /api/sessions: ${unauth.status} ${unauth.text}`);
  assert.equal(unauth.body?.error?.code, 'UNAUTHENTICATED');
  assert.equal(sessionCountForUser(fresh.userId), 0);

  // --- a valid request right after all rejections still works ---
  const ok = await startSession(fresh.client, base);
  assert.equal(ok.scopeType, 'libraries');
  assert.equal(ok.plannedCount, 10);
  assert.equal(sessionCountForUser(fresh.userId), 1, 'only the one valid session was stored');
});

test('[ALL-02] migration 004 allows "libraries" in chk_sessions_scope_type and keeps the other scopes', async () => {
  // Recorded once by the migration runner.
  const migrations = queryJson(
    `SELECT JSON_OBJECT('version', version, 'checksum', checksum) AS x ` +
      `FROM schema_migrations WHERE version = '004_libraries_scope'`,
    { database: DB_NAME },
  );
  assert.equal(migrations.length, 1, '004_libraries_scope is recorded exactly once');
  assert.match(migrations[0].checksum, /^[0-9a-f]{64}$/, '004 has a sha-256 checksum');

  // The CHECK constraint lists all four scope types.
  const constraints = queryJson(
    `SELECT JSON_OBJECT('name', c.CONSTRAINT_NAME, 'clause', c.CHECK_CLAUSE) AS x ` +
      `FROM information_schema.CHECK_CONSTRAINTS c ` +
      `JOIN information_schema.TABLE_CONSTRAINTS t ` +
      `ON t.CONSTRAINT_SCHEMA = c.CONSTRAINT_SCHEMA AND t.CONSTRAINT_NAME = c.CONSTRAINT_NAME ` +
      `WHERE c.CONSTRAINT_SCHEMA = DATABASE() AND t.TABLE_NAME = 'test_sessions' ` +
      `AND c.CONSTRAINT_NAME = 'chk_sessions_scope_type'`,
    { database: DB_NAME },
  );
  assert.equal(constraints.length, 1, 'chk_sessions_scope_type exists');
  const clause = String(constraints[0].clause).toLowerCase();
  for (const scope of ['library', 'group', 'libraries', 'mistakes']) {
    assert.ok(clause.includes(scope), `chk_sessions_scope_type must allow '${scope}': ${clause}`);
  }
  const tableCheck = queryJson(
    `SELECT JSON_OBJECT('name', CONSTRAINT_NAME, 'clause', CHECK_CLAUSE) AS x ` +
      `FROM information_schema.CHECK_CONSTRAINTS ` +
      `WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'chk_sessions_scope_columns'`,
    { database: DB_NAME },
  );
  assert.equal(tableCheck.length, 1, 'chk_sessions_scope_columns still exists');
  assert.match(String(tableCheck[0].clause), /group_id/);

  // Enforce the constraint with raw inserts/updates on throwaway users.
  const probeUser = await registerUser('allprobe');
  const idOk = randomUUID();
  const idBad = randomUUID();
  const idBadGroup = randomUUID();
  const entryId = CATALOGUE[0];
  const insert = (id, scopeType, groupId) =>
    `INSERT INTO test_sessions (id, user_id, library_id, scope_type, group_id, mode, planned_count, entry_ids) ` +
    `VALUES (${lit(id)}, ${lit(probeUser.userId)}, NULL, ${lit(scopeType)}, ${groupId === null ? 'NULL' : lit(groupId)}, ` +
    `'en-zh', 1, JSON_ARRAY(${lit(entryId)}))`;
  try {
    // Valid libraries row (NULL library_id / group_id) is accepted.
    execSql(insert(idOk, 'libraries', null), { database: DB_NAME });
    const stored = queryJson(
      `SELECT JSON_OBJECT('scope_type', scope_type, 'library_id', library_id, 'group_id', group_id) AS x ` +
        `FROM test_sessions WHERE id = ${lit(idOk)}`,
      { database: DB_NAME },
    );
    assert.deepEqual(stored[0], { scope_type: 'libraries', library_id: null, group_id: null });

    // Unknown scope types are rejected by the CHECK constraint, both on insert and update.
    assert.throws(
      () => execSql(insert(idBad, 'all', null), { database: DB_NAME }),
      /chk_sessions_scope_type|Check constraint/i,
      'raw insert with scope_type=all must fail the CHECK constraint',
    );
    assert.throws(
      () => execSql(`UPDATE test_sessions SET scope_type = 'bogus' WHERE id = ${lit(idOk)}`, { database: DB_NAME }),
      /chk_sessions_scope_type|Check constraint/i,
      'scope_type update to bogus must fail the CHECK constraint',
    );
    // A non-group scope still may not carry a group_id.
    assert.throws(
      () => execSql(insert(idBadGroup, 'libraries', 'prefixes'), { database: DB_NAME }),
      /chk_sessions_scope_columns|Check constraint/i,
      'libraries scope with a group_id must fail chk_sessions_scope_columns',
    );
  } finally {
    execSql(`DELETE FROM test_sessions WHERE id IN (${lit(idOk)}, ${lit(idBad)}, ${lit(idBadGroup)})`, {
      database: DB_NAME,
    });
  }
});

test('[ALL-02] existing library, group and mistakes session behavior is unchanged', async () => {
  const fresh = await registerUser('allcompat');
  const base = { scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 10 };

  // Library: 10 works and stays scoped to units; 30/50 also accepted; "all" rejected.
  const lib = await startSession(fresh.client, base);
  assert.equal(lib.scopeType, 'library');
  assert.equal(lib.libraryId, 'units');
  assert.equal(lib.scopeId, 'all');
  assert.equal(lib.groupId, null);
  assert.equal(lib.plannedCount, 10);
  for (const count of [20, 30, 50]) {
    const s = await startSession(fresh.client, { ...base, plannedCount: count });
    assert.equal(s.plannedCount, count);
    assert.equal(s.scopeType, 'library');
    assert.equal(s.libraryId, 'units');
  }
  for (const plannedCount of ['all', null, 25, 40]) {
    const res = await expectSessionError(fresh.client, { ...base, plannedCount }, `library count ${plannedCount}`);
    assert.ok(res.body?.error?.details?.some((issue) => issue.field === 'plannedCount'));
  }

  // Group: 10/20/30/all accepted and stay scoped to the group; 50 rejected.
  const groupBase = { scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh' };
  const gAll = await startSession(fresh.client, { ...groupBase, plannedCount: 'all' });
  assert.equal(gAll.scopeType, 'group');
  assert.equal(gAll.libraryId, 'roots');
  assert.equal(gAll.groupId, 'prefixes');
  assert.equal(gAll.scopeId, 'prefixes');
  assert.equal(gAll.plannedCount, 19);
  assert.equal(gAll.entryIds.length, 19);
  const g10 = await startSession(fresh.client, { ...groupBase, plannedCount: 10 });
  assert.equal(g10.plannedCount, 10);
  assert.equal(g10.entryIds.length, 10);
  for (const plannedCount of [50, 25, 'bogus']) {
    const res = await expectSessionError(fresh.client, { ...groupBase, plannedCount }, `group count ${plannedCount}`);
    assert.ok(res.body?.error?.details?.some((issue) => issue.field === 'plannedCount'));
  }

  // Mistakes: no active mistakes -> 409 NO_MISTAKES; after one wrong answer the
  // re-test carries that entry, still NULL library/group with scopeId "mistakes".
  const noMistakes = await fresh.client.post('/api/sessions', {
    scopeType: 'mistakes',
    mode: 'en-zh',
    plannedCount: 'all',
  });
  assert.equal(noMistakes.status, 409, noMistakes.text);
  assert.equal(noMistakes.body?.error?.code, 'NO_MISTAKES');

  const entry = (await allEntries()).find((e) => e.id === CATALOGUE[0]);
  const wrong = await answerWrong(fresh.client, entry, 'en-zh');
  assert.equal(wrong.correct, false);
  const mistakes = await startSession(fresh.client, {
    scopeType: 'mistakes',
    mode: 'en-zh',
    plannedCount: 'all',
    shuffle: false,
  });
  assert.equal(mistakes.scopeType, 'mistakes');
  assert.equal(mistakes.libraryId, null);
  assert.equal(mistakes.groupId, null);
  assert.equal(mistakes.scopeId, 'mistakes');
  assert.deepEqual(mistakes.entryIds, [entry.id]);
  assert.equal(mistakes.plannedCount, 1);
});
