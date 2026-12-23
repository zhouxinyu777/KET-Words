// Sessions/counts and progress aggregation verification
// (plan: COUNT-05, COUNT-06, COUNT-07, SESS-01, SESS-02, PROG-01, PROG-02).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { allEntries, entriesByGroup, loadVocab } from '../lib/fixtures.mjs';
import {
  registerUser, loginClient, newClient, answer, answerCorrect, answerWrong, postAnswer, startSession,
  completeSession, getSessions, getProgress, getMistakes, snapshotUserState, snapshotUserData, toggleSetting, countRows, lit,
  utcDate, correctText, wrongText, glossOf, ENTRIES, sortedKeys, SESSION_KEYS, PROGRESS_ENTRY_KEYS, MISTAKE_KEYS,
  BASE_URL,
} from './helpers.mjs';

let entriesById = null;
async function entryMap() {
  if (!entriesById) entriesById = new Map((await allEntries()).map((e) => [e.id, e]));
  return entriesById;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NO_AUTH_MSG = 'request must be authenticated';

// Synchronous lookup of group entry ids in source order (cached).
let groupIdsCache = null;
async function groupIds(bank, groupId) {
  if (!groupIdsCache) {
    const vocab = await loadVocab();
    groupIdsCache = new Map();
    for (const b of Object.keys(vocab)) {
      for (const e of vocab[b].entries) {
        const key = `${b}|${e.groupId}`;
        if (!groupIdsCache.has(key)) groupIdsCache.set(key, []);
        groupIdsCache.get(key).push(e.id);
      }
    }
  }
  return groupIdsCache.get(`${bank}|${groupId}`) || [];
}

async function expectSessionError(client, body, status, code) {
  const res = await client.post('/api/sessions', body);
  assert.equal(res.status, status, `${JSON.stringify(body)}: expected ${status}, got ${res.status} ${res.text}`);
  assert.equal(res.body?.error?.code, code, `${JSON.stringify(body)}: ${res.text}`);
  return res;
}

function assertUniqueSubset(ids, pool, label) {
  assert.equal(new Set(ids).size, ids.length, `${label}: entryIds must be unique`);
  const poolSet = new Set(pool);
  for (const id of ids) assert.ok(poolSet.has(id), `${label}: ${id} is outside the scope`);
}

test('[COUNT-05] session start: valid scopes/counts resolved; invalid payloads rejected with no rows created', async () => {
  const vocab = await loadVocab();
  const byId = await entryMap();
  const client = newClient('count05');
  // No daily-practice gate: a brand-new user with zero answers today can start tests.
  const fixture = (await import('../lib/fixtures.mjs')).makeUser('count05');
  const reg = await client.post('/api/auth/register', fixture);
  assert.equal(reg.status, 201, reg.text);
  const userId = reg.body.user.id;
  const fresh = await getProgress(client);
  assert.equal(fresh.summary.today.answered, 0);

  const unit01Ids = await groupIds('units', 'unit-01');
  const unit01Pool = new Set(unit01Ids);
  const unitAll = (bank) => vocab[bank].entries.map((e) => e.id);

  // --- valid library scopes: 10 / 20 / 30 / 50 only (R18) ---
  const lib10 = await startSession(client, { scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 10 });
  assert.equal(lib10.scopeType, 'library');
  assert.equal(lib10.scopeId, 'all');
  assert.equal(lib10.libraryId, 'units');
  assert.equal(lib10.groupId, null);
  assert.equal(lib10.plannedCount, 10);
  assert.equal(lib10.entryIds.length, 10);
  assertUniqueSubset(lib10.entryIds, unitAll('units'), 'library units 10');
  assert.equal(lib10.status, 'active');
  assert.equal(lib10.correct, 0);
  assert.equal(lib10.total, 0);
  assert.equal(lib10.completedAt, null);
  assert.ok(!Number.isNaN(Date.parse(lib10.startedAt)));
  const lib20 = await startSession(client, { scopeType: 'library', libraryId: 'units', mode: 'mixed', plannedCount: 20 });
  assert.equal(lib20.plannedCount, 20);
  assert.equal(lib20.entryIds.length, 20);
  assertUniqueSubset(lib20.entryIds, unitAll('units'), 'library units 20');
  // t34 / R18: whole-library Quick Test also accepts 30 and 50 questions.
  for (const count of [30, 50]) {
    const lib = await startSession(client, {
      scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: count,
    });
    assert.equal(lib.scopeType, 'library');
    assert.equal(lib.scopeId, 'all');
    assert.equal(lib.groupId, null);
    assert.equal(lib.plannedCount, count, `library units ${count} plannedCount`);
    assert.equal(lib.entryIds.length, count, `library units ${count} entryIds`);
    assert.equal(new Set(lib.entryIds).size, count, `library units ${count} unique`);
    assertUniqueSubset(lib.entryIds, unitAll('units'), `library units ${count}`);
  }
  // A library has only 104 entries here, so 50 still resolves to exactly 50
  // (min(requested, available)); the cap is covered by the group cases below.
  for (const bank of ['topics', 'roots']) {
    const s = await startSession(client, { scopeType: 'library', libraryId: bank, mode: 'spelling', plannedCount: 10 });
    assert.equal(s.plannedCount, 10);
    assertUniqueSubset(s.entryIds, unitAll(bank), `library ${bank} 10`);
    const s50 = await startSession(client, { scopeType: 'library', libraryId: bank, mode: 'mixed', plannedCount: 50 });
    assert.equal(s50.plannedCount, 50, `library ${bank} 50`);
    assertUniqueSubset(s50.entryIds, unitAll(bank), `library ${bank} 50`);
  }

  // --- valid group scopes: 10 / 20 / 30 / all / null, capped at group size ---
  const g10 = await startSession(client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  assert.equal(g10.scopeType, 'group');
  assert.equal(g10.scopeId, 'unit-01');
  assert.equal(g10.groupId, 'unit-01');
  assert.equal(g10.libraryId, 'units');
  assert.equal(g10.plannedCount, 10);
  assert.equal(g10.entryIds.length, 10);
  assertUniqueSubset(g10.entryIds, unit01Ids, 'group unit-01 10');
  const g20 = await startSession(client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'zh-en', plannedCount: 20 });
  assert.equal(g20.plannedCount, 20);
  assert.equal(g20.entryIds.length, 20);
  assertUniqueSubset(g20.entryIds, unit01Ids, 'group unit-01 20');
  // t34 / R18: group scopes also accept 30 questions.
  const g30 = await startSession(client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 30 });
  assert.equal(g30.plannedCount, 30);
  assert.equal(g30.entryIds.length, 30);
  assert.equal(new Set(g30.entryIds).size, 30, 'group 30: no duplicates');
  assertUniqueSubset(g30.entryIds, unit01Ids, 'group unit-01 30');
  const gAll = await startSession(client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 'all' });
  assert.equal(gAll.plannedCount, 58, 'All resolves to the whole group');
  assert.deepEqual(gAll.entryIds, unit01Ids, 'All returns every group entry in source order');
  const gNull = await startSession(client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: null });
  assert.equal(gNull.plannedCount, 58);
  assert.deepEqual(gNull.entryIds, unit01Ids, 'null = All for group scope');
  // Small group cap: prefixes has 19 entries, topic-14 has 6.
  const pref20 = await startSession(client, { scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'spelling', plannedCount: 20 });
  assert.equal(pref20.plannedCount, 19, '20 requested on a 19-entry group resolves to 19');
  assert.equal(pref20.entryIds.length, 19);
  assert.deepEqual([...pref20.entryIds].sort(), [...(await groupIds('roots', 'prefixes'))].sort());
  const t14 = await startSession(client, { scopeType: 'group', libraryId: 'topics', groupId: 'topic-14', mode: 'en-zh', plannedCount: 10 });
  assert.equal(t14.plannedCount, 6, '10 requested on a 6-entry group resolves to 6');
  assert.equal(t14.entryIds.length, 6);
  assert.deepEqual([...t14.entryIds].sort(), [...(await groupIds('topics', 'topic-14'))].sort());
  // 30 requested on a 6-entry group resolves to the available 6 (min cap).
  const t14g30 = await startSession(client, { scopeType: 'group', libraryId: 'topics', groupId: 'topic-14', mode: 'en-zh', plannedCount: 30 });
  assert.equal(t14g30.plannedCount, 6, '30 requested on a 6-entry group resolves to 6');
  assert.equal(t14g30.entryIds.length, 6);
  assert.deepEqual([...t14g30.entryIds].sort(), [...(await groupIds('topics', 'topic-14'))].sort());
  // 30 requested on the 19-entry prefixes group resolves to all 19.
  const pref30 = await startSession(client, { scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 30 });
  assert.equal(pref30.plannedCount, 19, '30 requested on a 19-entry group resolves to 19');
  assert.equal(new Set(pref30.entryIds).size, 19);
  const t7 = await startSession(client, { scopeType: 'group', libraryId: 'topics', groupId: 'topic-07', mode: 'en-zh', plannedCount: 'all' });
  assert.equal(t7.plannedCount, 87);
  assert.deepEqual(t7.entryIds, await groupIds('topics', 'topic-07'));
  for (const groupId of ['prefixes', 'word-roots', 'suffixes']) {
    const s = await startSession(client, { scopeType: 'group', libraryId: 'roots', groupId, mode: 'en-zh', plannedCount: 'all' });
    const expectedIds = await groupIds('roots', groupId);
    assert.equal(s.plannedCount, expectedIds.length, `${groupId} All size`);
    assert.deepEqual(s.entryIds, expectedIds, `${groupId} All = every entry in source order`);
  }

  // --- valid mistakes scopes (need active mistakes) ---
  const mUser = await registerUser('count05m');
  await answerWrong(mUser.client, byId.get('units:unit-01:abroad'), 'en-zh');
  await sleep(12);
  await answerWrong(mUser.client, byId.get('units:unit-01:able'), 'zh-en');
  const msAll = await startSession(mUser.client, { scopeType: 'mistakes', mode: 'en-zh', plannedCount: 'all' });
  assert.equal(msAll.scopeType, 'mistakes');
  assert.equal(msAll.scopeId, 'mistakes');
  assert.equal(msAll.libraryId, null);
  assert.equal(msAll.groupId, null);
  assert.equal(msAll.plannedCount, 2);
  assert.deepEqual(msAll.entryIds, ['units:unit-01:able', 'units:unit-01:abroad'], 'all active mistakes, newest first');
  const msNull = await startSession(mUser.client, { scopeType: 'mistakes', mode: 'spelling', plannedCount: null });
  assert.equal(msNull.plannedCount, 2);

  // --- invalid payloads: nothing may be persisted ---
  const sessionsBefore = countRows('test_sessions', `WHERE user_id = ${lit(userId)}`);
  const invalid = [
    // library
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 'all' }, 400, 'VALIDATION_ERROR', 'library all'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: null }, 400, 'VALIDATION_ERROR', 'library null'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh' }, 400, 'VALIDATION_ERROR', 'library missing count'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 5 }, 400, 'VALIDATION_ERROR', 'library 5'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 0 }, 400, 'VALIDATION_ERROR', 'library 0'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: -1 }, 400, 'VALIDATION_ERROR', 'library -1'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 21 }, 400, 'VALIDATION_ERROR', 'library 21'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 40 }, 400, 'VALIDATION_ERROR', 'library 40'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 51 }, 400, 'VALIDATION_ERROR', 'library 51'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 25 }, 400, 'VALIDATION_ERROR', 'library 25'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 1000 }, 400, 'VALIDATION_ERROR', 'library 1000'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: '10' }, 400, 'VALIDATION_ERROR', 'library "10" string'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: '30' }, 400, 'VALIDATION_ERROR', 'library "30" string'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: '50' }, 400, 'VALIDATION_ERROR', 'library "50" string'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 10.5 }, 400, 'VALIDATION_ERROR', 'library 10.5'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 30.5 }, 400, 'VALIDATION_ERROR', 'library 30.5'],
    [{ scopeType: 'library', libraryId: 'nope', mode: 'en-zh', plannedCount: 30 }, 404, 'LIBRARY_NOT_FOUND', 'unknown library 30'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 10, groupId: 'unit-01' }, 400, 'VALIDATION_ERROR', 'library with groupId'],
    [{ scopeType: 'library', libraryId: 'nope', mode: 'en-zh', plannedCount: 10 }, 404, 'LIBRARY_NOT_FOUND', 'unknown library'],
    // group
    [{ scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 5 }, 400, 'VALIDATION_ERROR', 'group 5'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 0 }, 400, 'VALIDATION_ERROR', 'group 0'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 11 }, 400, 'VALIDATION_ERROR', 'group 11'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 21 }, 400, 'VALIDATION_ERROR', 'group 21'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 25 }, 400, 'VALIDATION_ERROR', 'group 25'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 31 }, 400, 'VALIDATION_ERROR', 'group 31'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 40 }, 400, 'VALIDATION_ERROR', 'group 40'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 50 }, 400, 'VALIDATION_ERROR', 'group 50'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: '10' }, 400, 'VALIDATION_ERROR', 'group "10" string'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: '30' }, 400, 'VALIDATION_ERROR', 'group "30" string'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 30.5 }, 400, 'VALIDATION_ERROR', 'group 30.5'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh' }, 400, 'VALIDATION_ERROR', 'group missing count'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'no-such-group', mode: 'en-zh', plannedCount: 10 }, 404, 'GROUP_NOT_FOUND', 'unknown group'],
    [{ scopeType: 'group', libraryId: 'units', mode: 'en-zh', plannedCount: 10 }, 400, 'VALIDATION_ERROR', 'group missing groupId'],
    [{ scopeType: 'group', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 }, 400, 'VALIDATION_ERROR', 'group missing libraryId'],
    [{ scopeType: 'group', libraryId: 'units', groupId: 'prefixes', mode: 'en-zh', plannedCount: 10 }, 404, 'GROUP_NOT_FOUND', 'group from another library'],
    [{ scopeType: 'group', libraryId: 'nope', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 }, 404, 'LIBRARY_NOT_FOUND', 'group unknown library'],
    // scope/mode/shape
    [{ scopeType: 'all', libraryId: 'units', mode: 'en-zh', plannedCount: 10 }, 400, 'VALIDATION_ERROR', 'bad scopeType'],
    [{ libraryId: 'units', mode: 'en-zh', plannedCount: 10 }, 400, 'VALIDATION_ERROR', 'missing scopeType'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'nope', plannedCount: 10 }, 400, 'VALIDATION_ERROR', 'bad mode'],
    [{ scopeType: 'library', libraryId: 'units', plannedCount: 10 }, 400, 'VALIDATION_ERROR', 'missing mode'],
    [{ scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 10, extra: true }, 400, 'VALIDATION_ERROR', 'unknown field'],
  ];
  for (const [body, status, code, label] of invalid) {
    const res = await expectSessionError(client, body, status, code);
    if (code === 'VALIDATION_ERROR') assert.ok(Array.isArray(res.body.error.details), `${label}: details array`);
  }
  const arr = await client.request('POST', '/api/sessions', { rawBody: '[]', headers: { 'Content-Type': 'application/json' } });
  assert.equal(arr.status, 400);
  assert.equal(countRows('test_sessions', `WHERE user_id = ${lit(userId)}`), sessionsBefore, 'rejected session starts created no rows');
  // Fresh user (0 answers today) still gets 201 on a new test; no daily-practice gate error.
  const after = await startSession(client, { scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 10 });
  assert.equal(after.status, 'active');
  assert.equal(after.entryIds.length, 10);
});

test('[COUNT-06] question sets: unique entryIds, correct scope membership, exact All sets', async () => {
  const vocab = await loadVocab();
  const client = newClient('count06');
  const fixture = (await import('../lib/fixtures.mjs')).makeUser('count06');
  const reg = await client.post('/api/auth/register', fixture);
  assert.equal(reg.status, 201, reg.text);
  const bankIds = (bank) => vocab[bank].entries.map((e) => e.id);

  for (const mode of ['en-zh', 'zh-en', 'spelling']) {
    const s10 = await startSession(client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode, plannedCount: 10 });
    assert.equal(s10.entryIds.length, 10);
    assertUniqueSubset(s10.entryIds, await groupIds('units', 'unit-01'), `unit-01 ${mode} 10`);
    const s20 = await startSession(client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode, plannedCount: 20 });
    assert.equal(s20.entryIds.length, 20);
    assertUniqueSubset(s20.entryIds, await groupIds('units', 'unit-01'), `unit-01 ${mode} 20`);
  }
  for (const bank of ['units', 'topics', 'roots']) {
    const pool = bankIds(bank);
    for (const [mode, count] of [['en-zh', 10], ['mixed', 20], ['spelling', 20], ['en-zh', 30], ['mixed', 50]]) {
      const s = await startSession(client, { scopeType: 'library', libraryId: bank, mode, plannedCount: count });
      assert.equal(s.entryIds.length, count, `${bank} ${mode} ${count}`);
      assertUniqueSubset(s.entryIds, pool, `${bank} ${mode} ${count}`);
    }
  }
  // Group All sets are exact, complete, unique and in source order.
  for (const [bank, groupId] of [['units', 'unit-01'], ['units', 'unit-18'], ['units', 'unit-30'], ['topics', 'topic-07'], ['topics', 'topic-14'], ['roots', 'prefixes'], ['roots', 'word-roots'], ['roots', 'suffixes']]) {
    const expectedIds = await groupIds(bank, groupId);
    const s = await startSession(client, { scopeType: 'group', libraryId: bank, groupId, mode: 'en-zh', plannedCount: 'all' });
    assert.equal(s.entryIds.length, expectedIds.length, `${groupId} All count`);
    assert.equal(new Set(s.entryIds).size, expectedIds.length, `${groupId} All unique`);
    assert.deepEqual(s.entryIds, expectedIds, `${groupId} All = every entry of the group in source order`);
    assert.equal(s.plannedCount, expectedIds.length);
  }
  // Mixed group All is also unique and complete.
  const mixedAll = await startSession(client, { scopeType: 'group', libraryId: 'roots', groupId: 'word-roots', mode: 'mixed', plannedCount: 'all' });
  assert.deepEqual(mixedAll.entryIds, await groupIds('roots', 'word-roots'));
  // Group 10 on roots prefixes stays inside the group.
  const pref10 = await startSession(client, { scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 10 });
  assert.equal(pref10.entryIds.length, 10);
  assertUniqueSubset(pref10.entryIds, await groupIds('roots', 'prefixes'), 'prefixes 10');
});

test('[COUNT-07] completion totals come from tracked answers; progress testsCompleted/sessions reflect completed rounds', async () => {
  const byId = await entryMap();
  const { client, userId } = await registerUser('count07');
  const session = await startSession(client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  const e0 = byId.get(session.entryIds[0]);
  const e1 = byId.get(session.entryIds[1]);
  const e2 = byId.get(session.entryIds[2]);
  await answerCorrect(client, e0, 'en-zh', session.id);
  await answerWrong(client, e1, 'en-zh', session.id);
  await answerCorrect(client, e2, 'en-zh', session.id);

  let tracked = (await getSessions(client)).find((s) => s.id === session.id);
  assert.equal(tracked.status, 'active');
  assert.equal(tracked.correct, 2);
  assert.equal(tracked.total, 3, 'total = tracked answers so far, not plannedCount');
  let progress = await getProgress(client);
  assert.equal(progress.summary.testsCompleted, 0, 'active session not counted as completed');
  assert.deepEqual(progress.sessions, []);

  const done = await completeSession(client, session.id);
  assert.equal(done.status, 200, done.text);
  assert.deepEqual(sortedKeys(done.body), ['session']);
  assert.deepEqual(sortedKeys(done.body.session), SESSION_KEYS);
  assert.equal(done.body.session.status, 'completed');
  assert.equal(done.body.session.correct, 2);
  assert.equal(done.body.session.total, 3);
  assert.ok(!Number.isNaN(Date.parse(done.body.session.completedAt)));
  assert.match(done.body.session.completedAt, /Z$/);

  progress = await getProgress(client);
  assert.equal(progress.summary.testsCompleted, 1);
  assert.equal(progress.sessions.length, 1);
  assert.deepEqual(progress.sessions[0], done.body.session, 'progress embeds the completed session JSON');
  assert.equal(progress.summary.totalAnswers, 3);
  assert.equal(progress.summary.correctAnswers, 2);
  assert.equal(progress.summary.accuracy, 67, 'round(2/3*100)');
  assert.equal(progress.summary.practised, 3);
  assert.equal(progress.summary.learning, 3);
  assert.equal(progress.summary.learned, 0);
  assert.equal(progress.summary.activeMistakes, 1);
  assert.equal(progress.summary.today.answered, 3);
  assert.equal(progress.summary.today.correct, 2);
  assert.deepEqual(progress.modeStats.units['en-zh'], { correct: 2, total: 3 });
  assert.deepEqual(progress.entries[e0.id], {
    entryId: e0.id, status: 'learning', learned: false, correctStreak: 1, seen: 1, correct: 1, wrong: 0, lastAnsweredAt: progress.entries[e0.id].lastAnsweredAt,
  });
  assert.deepEqual(progress.entries[e1.id], {
    entryId: e1.id, status: 'learning', learned: false, correctStreak: 0, seen: 1, correct: 0, wrong: 1, lastAnsweredAt: progress.entries[e1.id].lastAnsweredAt,
  });
  assert.equal(Number(progressRowSafe(userId, e0.id)), 1);

  // Listing filters.
  const completed = await getSessions(client, '?status=completed');
  assert.deepEqual(completed.map((s) => s.id), [session.id]);
  assert.deepEqual(await getSessions(client, '?status=active'), []);

  // Re-complete, unknown id.
  let res = await completeSession(client, session.id);
  assert.equal(res.status, 409, res.text);
  assert.equal(res.body?.error?.code, 'SESSION_NOT_ACTIVE');
  res = await completeSession(client, crypto.randomUUID());
  assert.equal(res.status, 404, res.text);
  assert.equal(res.body?.error?.code, 'SESSION_NOT_FOUND');

  // Completing an unanswered session is allowed: 0/0, counts as a completed test.
  await sleep(12);
  const empty = await startSession(client, { scopeType: 'library', libraryId: 'units', mode: 'mixed', plannedCount: 10 });
  const doneEmpty = await completeSession(client, empty.id);
  assert.equal(doneEmpty.status, 200, doneEmpty.text);
  assert.equal(doneEmpty.body.session.status, 'completed');
  assert.equal(doneEmpty.body.session.correct, 0);
  assert.equal(doneEmpty.body.session.total, 0);
  progress = await getProgress(client);
  assert.equal(progress.summary.testsCompleted, 2);
  assert.deepEqual(progress.sessions.map((s) => s.id), [empty.id, session.id], 'completed sessions newest first');
  assert.equal(progress.summary.totalAnswers, 3, 'completing an empty session adds no answers');

  // Answers after completion are rejected with no state change.
  const before = snapshotUserState(userId);
  res = await postAnswer(client, { entryId: empty.entryIds[0], mode: 'en-zh', answer: 'anything', sessionId: empty.id });
  assert.equal(res.status, 409, res.text);
  assert.equal(res.body?.error?.code, 'SESSION_NOT_ACTIVE');
  assert.deepEqual(snapshotUserState(userId), before, 'no state change after completed session answer');
});

function progressRowSafe(userId, entryId) {
  // small wrapper so the import list stays focused
  return countRows('user_entry_progress', `WHERE user_id = ${lit(userId)} AND entry_id = ${lit(entryId)} AND correct_count = 1 AND wrong_count = 0`);
}

test('[SESS-01] session list/complete ownership, ordering, filters; foreign sessions behave as not found', async () => {
  const alice = await registerUser('sessA');
  const bob = await registerUser('sessB');
  const A = alice.client;
  const B = bob.client;
  const sA = await startSession(A, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  await sleep(15);
  const sB = await startSession(A, { scopeType: 'library', libraryId: 'units', mode: 'mixed', plannedCount: 20 });
  await sleep(15);
  const sC = await startSession(A, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 'all' });

  let list = await getSessions(A);
  assert.deepEqual(list.map((s) => s.id), [sC.id, sB.id, sA.id], 'own sessions newest startedAt first');
  for (const s of list) {
    assert.deepEqual(sortedKeys(s), SESSION_KEYS);
    assert.equal(s.status, 'active');
    assert.equal(s.correct, 0);
    assert.equal(s.total, 0);
    assert.equal(s.completedAt, null);
    assert.equal(s.entryIds.length, s.plannedCount);
  }
  assert.equal(list.find((s) => s.id === sC.id).plannedCount, 58);
  assert.equal(list.find((s) => s.id === sB.id).plannedCount, 20);
  assert.equal(list.find((s) => s.id === sA.id).scopeId, 'unit-01');
  assert.equal(list.find((s) => s.id === sB.id).scopeId, 'all');

  // Filters and validation.
  assert.deepEqual((await getSessions(A, '?status=active')).map((s) => s.id), [sC.id, sB.id, sA.id]);
  assert.deepEqual(await getSessions(A, '?status=completed'), []);
  assert.deepEqual((await getSessions(A, '?limit=1')).map((s) => s.id), [sC.id]);
  assert.deepEqual((await getSessions(A, '?limit=2')).map((s) => s.id), [sC.id, sB.id]);
  assert.equal((await getSessions(A, '?limit=50')).length, 3);
  for (const [query, field] of [['?status=bogus', 'status'], ['?limit=0', 'limit'], ['?limit=51', 'limit'], ['?limit=abc', 'limit'], ['?limit=1.5', 'limit']]) {
    const res = await A.get(`/api/sessions${query}`);
    assert.equal(res.status, 400, `${query}: ${res.status} ${res.text}`);
    assert.equal(res.body?.error?.code, 'VALIDATION_ERROR');
    assert.ok(res.body.error.details.some((d) => d.field === field), `${query}: details should name ${field}, got ${JSON.stringify(res.body.error.details)}`);
  }

  // Bob sees none of Alice's sessions and cannot complete them.
  const byId = await entryMap();
  const aliceSession = sA;
  const firstEntry = byId.get(aliceSession.entryIds[0]);
  const aliceStateBefore = snapshotUserState(alice.userId);
  assert.deepEqual(await getSessions(B), []);
  assert.deepEqual(await getSessions(B, `?limit=50`), []);
  let res = await completeSession(B, aliceSession.id);
  assert.equal(res.status, 404, res.text);
  assert.equal(res.body?.error?.code, 'SESSION_NOT_FOUND');
  res = await postAnswer(B, { entryId: firstEntry.id, mode: 'en-zh', answer: correctText(firstEntry, 'en-zh'), sessionId: aliceSession.id });
  assert.equal(res.status, 404, res.text);
  assert.equal(res.body?.error?.code, 'SESSION_NOT_FOUND');
  assert.deepEqual(snapshotUserState(alice.userId), aliceStateBefore, 'Bob attempts did not change Alice state');
  assert.deepEqual(snapshotUserState(bob.userId), { users: snapshotUserState(bob.userId).users, progress: [], mistakes: [], modeStats: [], dailyStats: [], sessions: [], sessionAnswers: [], authSessions: snapshotUserState(bob.userId).authSessions }, 'Bob has no progress/session rows');

  // Alice completes one session; filters reflect it.
  res = await completeSession(A, sA.id);
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.session.status, 'completed');
  assert.equal(res.body.session.correct, 0);
  assert.equal(res.body.session.total, 0);
  assert.ok(res.body.session.completedAt);
  assert.deepEqual((await getSessions(A, '?status=completed')).map((s) => s.id), [sA.id]);
  assert.deepEqual((await getSessions(A, '?status=active')).map((s) => s.id), [sC.id, sB.id]);
  res = await completeSession(A, sA.id);
  assert.equal(res.status, 409, res.text);
  assert.equal(res.body?.error?.code, 'SESSION_NOT_ACTIVE');
  res = await completeSession(A, crypto.randomUUID());
  assert.equal(res.status, 404, res.text);
  assert.equal(res.body?.error?.code, 'SESSION_NOT_FOUND');
  res = await completeSession(A, 'not-a-uuid');
  assert.ok([400, 404].includes(res.status), res.text);
  assert.ok(['VALIDATION_ERROR', 'SESSION_NOT_FOUND'].includes(res.body?.error?.code));
  // A new session for Alice appears first; Bob's list is still empty.
  await sleep(15);
  const sD = await startSession(A, { scopeType: 'group', libraryId: 'topics', groupId: 'topic-14', mode: 'en-zh', plannedCount: 10 });
  assert.equal(sD.plannedCount, 6);
  assert.deepEqual((await getSessions(A)).map((s) => s.id), [sD.id, sC.id, sB.id, sA.id]);
  assert.deepEqual(await getSessions(B), []);
});

test('[SESS-02] answers persist mid-session across logout/login; ENTRY_NOT_IN_SESSION / foreign / invalid session cases write nothing', async () => {
  const byId = await entryMap();
  const u = await registerUser('sess02');
  const session = await startSession(u.client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  const e0 = byId.get(session.entryIds[0]);
  const e1 = byId.get(session.entryIds[1]);
  await answerCorrect(u.client, e0, 'en-zh', session.id);
  await answerWrong(u.client, e1, 'en-zh', session.id);

  u.client.clearCookies();
  const again = await loginClient(u.username, u.password);
  let list = await getSessions(again.client);
  const resumed = list.find((s) => s.id === session.id);
  assert.ok(resumed, 'session still listed after logout/login');
  assert.equal(resumed.status, 'active');
  assert.equal(resumed.correct, 1);
  assert.equal(resumed.total, 2);
  const progress = await getProgress(again.client);
  assert.equal(progress.summary.totalAnswers, 2);
  assert.equal(progress.summary.correctAnswers, 1);
  assert.equal(progress.entries[e0.id].correctStreak, 1);
  assert.equal(progress.entries[e1.id].wrong, 1);
  const done = await completeSession(again.client, session.id);
  assert.equal(done.status, 200, done.text);
  assert.equal(done.body.session.correct, 1);
  assert.equal(done.body.session.total, 2);
});

test('[SESS-02b] invalid session-linked answers are rejected atomically (ENTRY_NOT_IN_SESSION, foreign, mode mixed, completed)', async () => {
  const byId = await entryMap();
  const u = await registerUser('sess02b');
  const other = await registerUser('sess02c');
  const session = await startSession(u.client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  await answerCorrect(u.client, byId.get(session.entryIds[0]), 'en-zh', session.id);
  const before = snapshotUserState(u.userId);
  const otherBefore = snapshotUserState(other.userId);
  const outside = (await allEntries()).find((e) => e.bank === 'units' && e.groupId === 'unit-01' && !session.entryIds.includes(e.id));
  const inSession = byId.get(session.entryIds[1]);

  let res = await postAnswer(u.client, { entryId: outside.id, mode: 'en-zh', answer: correctText(outside, 'en-zh'), sessionId: session.id });
  assert.equal(res.status, 400, res.text);
  assert.equal(res.body?.error?.code, 'ENTRY_NOT_IN_SESSION');
  assert.deepEqual(snapshotUserState(u.userId), before, 'ENTRY_NOT_IN_SESSION writes nothing');

  res = await postAnswer(u.client, { entryId: 'units:unit-01:does-not-exist', mode: 'en-zh', answer: 'x', sessionId: session.id });
  assert.equal(res.status, 404, res.text);
  assert.equal(res.body?.error?.code, 'ENTRY_NOT_FOUND');
  assert.deepEqual(snapshotUserState(u.userId), before, 'unknown entry writes nothing');

  // Another user's session id is invisible to the caller.
  res = await postAnswer(other.client, { entryId: inSession.id, mode: 'en-zh', answer: correctText(inSession, 'en-zh'), sessionId: session.id });
  assert.equal(res.status, 404, res.text);
  assert.equal(res.body?.error?.code, 'SESSION_NOT_FOUND');
  assert.deepEqual(snapshotUserState(other.userId), otherBefore, 'foreign session answer writes nothing for the caller');
  assert.deepEqual(snapshotUserState(u.userId), before, 'foreign session answer writes nothing for the owner');

  res = await postAnswer(u.client, { entryId: inSession.id, mode: 'mixed', answer: 'x', sessionId: session.id });
  assert.equal(res.status, 400, res.text);
  assert.equal(res.body?.error?.code, 'VALIDATION_ERROR');
  assert.deepEqual(snapshotUserState(u.userId), before, 'mixed mode answer writes nothing');

  // After completing, the session rejects further answers.
  const done = await completeSession(u.client, session.id);
  assert.equal(done.status, 200, done.text);
  const afterComplete = snapshotUserState(u.userId);
  res = await postAnswer(u.client, { entryId: inSession.id, mode: 'en-zh', answer: correctText(inSession, 'en-zh'), sessionId: session.id });
  assert.equal(res.status, 409, res.text);
  assert.equal(res.body?.error?.code, 'SESSION_NOT_ACTIVE');
  assert.deepEqual(snapshotUserState(u.userId), afterComplete, 'answer to a completed session writes nothing');
  // Progress-only answers still work (no sessionId).
  const ok = await answerCorrect(u.client, inSession, 'en-zh');
  assert.equal(ok.correct, true);
  assert.equal((await getProgress(u.client)).summary.totalAnswers, 2);
});

function forbiddenKeys(body) {
  const keys = [];
  const walk = (value, path) => {
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`));
    else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) {
        if (/streak|practice.?days|daily.?practice/i.test(k) && k !== 'correctStreak') keys.push(`${path}.${k}`);
        walk(v, `${path}.${k}`);
      }
    }
  };
  walk(body, '$');
  return keys;
}

test('[PROG-01] fresh user: zeroed summary, accuracy null, zero-filled modeStats, empty entries/dailyStats/sessions', async () => {
  const { client } = await registerUser('prog0');
  const progress = await getProgress(client);
  assert.deepEqual(progress.entries, {});
  assert.deepEqual(sortedKeys(progress.summary), ['accuracy', 'activeMistakes', 'correctAnswers', 'learned', 'learning', 'new', 'practised', 'testsCompleted', 'today', 'totalAnswers', 'totalEntries'].sort());
  assert.deepEqual(progress.summary, {
    totalEntries: 2843, practised: 0, learned: 0, learning: 0, new: 2843, totalAnswers: 0, correctAnswers: 0, accuracy: null,
    today: { date: utcDate(), answered: 0, correct: 0 }, activeMistakes: 0, testsCompleted: 0,
  });
  for (const bank of ['units', 'topics', 'roots']) {
    assert.deepEqual(sortedKeys(progress.modeStats[bank]), ['en-zh', 'spelling', 'zh-en'], `${bank} mode keys`);
    for (const mode of ['en-zh', 'zh-en', 'spelling']) {
      assert.deepEqual(progress.modeStats[bank][mode], { correct: 0, total: 0 }, `${bank}.${mode} zero-filled`);
    }
  }
  assert.deepEqual(progress.dailyStats, []);
  assert.deepEqual(progress.sessions, []);
  assert.deepEqual(Object.keys(progress).sort(), ['dailyStats', 'entries', 'modeStats', 'sessions', 'summary']);
  assert.deepEqual(forbiddenKeys(progress), [], 'no day-streak-like keys');
});

test('[PROG-01] known history: entries, counts, accuracy, modeStats, dailyStats, activeMistakes are exact', async () => {
  const { client, userId } = await registerUser('prog1');
  const abroad = ENTRIES.abroad;
  const able = ENTRIES.able;
  const maths = ENTRIES.maths;
  const fore = ENTRIES.fore;
  const steps = [
    [abroad, 'en-zh', glossOf(abroad), true],
    [abroad, 'zh-en', 'abroad', true],
    [able, 'spelling', 'abel', false],
    [able, 'en-zh', glossOf(able), true],
    [maths, 'zh-en', 'maths', true],
    [fore, 'spelling', 'forex', false],
    [fore, 'en-zh', 'not the clue', false],
  ];
  const daily = new Map();
  const lastAnsweredAt = {};
  for (const [entry, mode, text, expected] of steps) {
    const body = await answer(client, { entryId: entry.id, mode, answer: text });
    assert.equal(body.correct, expected, `${entry.id} ${mode} ${text}`);
    const date = utcDate(body.progress.lastAnsweredAt);
    const bucket = daily.get(date) || { date, answered: 0, correct: 0 };
    bucket.answered += 1;
    bucket.correct += expected ? 1 : 0;
    daily.set(date, bucket);
    lastAnsweredAt[entry.id] = body.progress.lastAnsweredAt;
  }
  const progress = await getProgress(client);
  const p = progress.entries;
  assert.deepEqual(sortedKeys(p), [abroad.id, able.id, maths.id, fore.id].sort());
  const expectEntry = (id, exp) => {
    assert.deepEqual(sortedKeys(p[id]), ['correct', 'correctStreak', 'entryId', 'lastAnsweredAt', 'learned', 'seen', 'status', 'wrong']);
    assert.deepEqual(p[id], { entryId: id, ...exp, lastAnsweredAt: lastAnsweredAt[id] });
  };
  expectEntry(abroad.id, { status: 'learned', learned: true, correctStreak: 2, seen: 2, correct: 2, wrong: 0 });
  expectEntry(able.id, { status: 'learning', learned: false, correctStreak: 1, seen: 2, correct: 1, wrong: 1 });
  expectEntry(maths.id, { status: 'learning', learned: false, correctStreak: 1, seen: 1, correct: 1, wrong: 0 });
  expectEntry(fore.id, { status: 'learning', learned: false, correctStreak: 0, seen: 2, correct: 0, wrong: 2 });

  const s = progress.summary;
  assert.equal(s.totalEntries, 2843);
  assert.equal(s.practised, 4);
  assert.equal(s.learned, 1);
  assert.equal(s.learning, 3);
  assert.equal(s.new, 2839);
  assert.equal(s.totalAnswers, 7);
  assert.equal(s.correctAnswers, 4);
  assert.equal(s.accuracy, 57, 'round(4/7*100) = 57');
  assert.equal(s.activeMistakes, 2);
  assert.equal(s.testsCompleted, 0);
  const today = utcDate();
  const todayBucket = daily.get(today) || { date: today, answered: 0, correct: 0 };
  assert.deepEqual(s.today, { date: today, answered: todayBucket.answered, correct: todayBucket.correct });
  assert.deepEqual(progress.dailyStats, [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)));
  const totalDaily = progress.dailyStats.reduce((acc, d) => acc + d.answered, 0);
  assert.equal(totalDaily, 7);
  assert.equal(progress.dailyStats.reduce((acc, d) => acc + d.correct, 0), 4);

  assert.deepEqual(progress.modeStats, {
    units: { 'en-zh': { correct: 2, total: 2 }, 'zh-en': { correct: 1, total: 1 }, spelling: { correct: 0, total: 1 } },
    topics: { 'en-zh': { correct: 0, total: 0 }, 'zh-en': { correct: 1, total: 1 }, spelling: { correct: 0, total: 0 } },
    roots: { 'en-zh': { correct: 0, total: 1 }, 'zh-en': { correct: 0, total: 0 }, spelling: { correct: 0, total: 1 } },
  });
  assert.deepEqual(progress.sessions, []);

  const mistakes = await getMistakes(client);
  assert.deepEqual(mistakes.map((m) => m.entryId).sort(), [able.id, fore.id].sort());
  assert.equal(mistakes.find((m) => m.entryId === fore.id).mistakeCount, 2);
  assert.equal(mistakes.find((m) => m.entryId === able.id).mistakeCount, 1);
  for (const m of mistakes) {
    assert.deepEqual(sortedKeys(m), MISTAKE_KEYS);
    assert.equal(m.progress.learned, false);
  }
  assert.equal(countRows('user_entry_progress', `WHERE user_id = ${lit(userId)}`), 4);
});

test('[PROG-02] progress persists across logout/login and is user-scoped; Bob cannot affect Alice', async () => {
  const alice = await registerUser('progA');
  const bob = await registerUser('progB');
  const abroad = ENTRIES.abroad;
  const able = ENTRIES.able;
  await answerCorrect(alice.client, abroad, 'en-zh');
  await answerCorrect(alice.client, abroad, 'zh-en');
  await answerWrong(alice.client, able, 'spelling');
  await toggleSetting(alice.client, true);
  const before = await getProgress(alice.client);
  const aliceState = snapshotUserState(alice.userId);
  assert.equal(before.summary.learned, 1);
  assert.equal(before.summary.activeMistakes, 1);

  // logout + fresh login: same data.
  const out = await alice.client.post('/api/auth/logout');
  assert.equal(out.status, 200);
  const again = await loginClient(alice.username, alice.password, BASE_URL, 'alice-again');
  const after = await getProgress(again.client);
  assert.deepEqual(after, before, 'progress identical after logout/login');
  assert.equal((await again.client.get('/api/auth/me')).body.user.autoPlayAudio, true, 'setting persists across login');

  // Bob: empty progress and mistakes; his writes never touch Alice.
  const bobEmpty = await getProgress(bob.client);
  assert.deepEqual(bobEmpty.entries, {});
  assert.equal(bobEmpty.summary.totalAnswers, 0);
  assert.deepEqual(await getMistakes(bob.client), []);
  assert.equal((await bob.client.get('/api/auth/me')).body.user.autoPlayAudio, false);
  await answerWrong(bob.client, abroad, 'en-zh');
  const bobProgress = await getProgress(bob.client);
  assert.equal(Object.keys(bobProgress.entries).length, 1);
  assert.equal(bobProgress.entries[abroad.id].learned, false);
  assert.equal(bobProgress.entries[abroad.id].wrong, 1);
  assert.equal(bobProgress.summary.learned, 0);
  assert.equal(bobProgress.summary.activeMistakes, 1);
  const { authSessions: _ignoredAuth, ...aliceDataBefore } = aliceState;
  assert.deepEqual(snapshotUserData(alice.userId), aliceDataBefore, 'Alice data rows untouched by Bob answers');
  assert.deepEqual(await getProgress(again.client), before, 'Alice progress unchanged after Bob answers');
  assert.equal((await getMistakes(again.client)).length, 1);
  assert.equal((await getMistakes(again.client))[0].entryId, able.id, 'Alice sees only her own mistake');
  // Alice's second login (step above) created a new session row only; other state unchanged.
  const a2 = snapshotUserState(alice.userId);
  assert.deepEqual(a2.progress, aliceState.progress);
  assert.deepEqual(a2.mistakes, aliceState.mistakes);
  assert.deepEqual(a2.modeStats, aliceState.modeStats);
  assert.deepEqual(a2.dailyStats, aliceState.dailyStats);
  assert.deepEqual(a2.sessions, aliceState.sessions);
});