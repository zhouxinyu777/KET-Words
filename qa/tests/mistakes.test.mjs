// Mistake notebook verification (plan: MISTAKE-01..MISTAKE-05).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  registerUser, answer, answerCorrect, answerWrong, postAnswer, startSession, completeSession,
  getMistakes, getProgress, progressRow, mistakeRow, snapshotUserState, ENTRIES, sortedKeys,
  MISTAKE_KEYS, MISTAKE_PROGRESS_KEYS, entry, correctText, countRows, lit,
} from './helpers.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('[MISTAKE-01] a wrong answer creates an active mistake with full Entry + progress shape, newest first', async () => {
  const { client, userId } = await registerUser('mist1');
  const abroad = ENTRIES.abroad;
  const able = ENTRIES.able;
  const wrong = await answerWrong(client, abroad, 'en-zh');
  assert.equal(wrong.mistakeActive, true);

  let mistakes = await getMistakes(client);
  assert.equal(mistakes.length, 1);
  const item = mistakes[0];
  assert.deepEqual(sortedKeys(item), MISTAKE_KEYS, 'mistake item keys');
  assert.equal(item.entryId, abroad.id);
  assert.equal(item.mistakeCount, 1);
  assert.ok(!Number.isNaN(Date.parse(item.firstMistakenAt)));
  assert.ok(!Number.isNaN(Date.parse(item.lastMistakenAt)));
  assert.equal(item.firstMistakenAt, item.lastMistakenAt);
  assert.deepEqual(item.entry, abroad, 'full app Entry embedded');
  assert.deepEqual(sortedKeys(item.entry), ['bank', 'clue', 'groupId', 'id', 'pos', 'term', 'variants']);
  assert.deepEqual(sortedKeys(item.progress), MISTAKE_PROGRESS_KEYS, 'mistake progress keys');
  assert.deepEqual(item.progress, { learned: false, correctStreak: 0, seen: 1, correct: 0, wrong: 1 });

  const db = mistakeRow(userId, abroad.id);
  assert.ok(db, 'user_mistakes row exists');
  assert.equal(Number(db.active), 1);
  assert.equal(Number(db.mistake_count), 1);
  assert.ok(db.first_mistaken_at && db.last_mistaken_at);
  assert.equal(db.resolved_at, null);
  assert.ok(db.first_mistaken_at <= db.last_mistaken_at);

  // Second (newer) mistake appears first.
  await sleep(20);
  await answerWrong(client, able, 'zh-en');
  mistakes = await getMistakes(client);
  assert.equal(mistakes.length, 2);
  assert.deepEqual(mistakes.map((m) => m.entryId), [able.id, abroad.id], 'newest last_mistaken_at first');
  assert.equal(mistakes[0].mistakeCount, 1);
  assert.deepEqual(mistakes[0].entry, able);
  assert.equal(mistakes[0].progress.seen, 1);
  const progress = await getProgress(client);
  assert.equal(progress.summary.activeMistakes, 2);
  assert.equal(progress.summary.learned, 0);
});

test('[MISTAKE-02] active mistakes = wrong-answered and not currently learned; second correct resolves it', async () => {
  const { client, userId } = await registerUser('mist2');
  const A = ENTRIES.abroad;
  const B = ENTRIES.able;
  await answerWrong(client, A, 'en-zh');
  await answerWrong(client, B, 'en-zh');
  let list = await getMistakes(client);
  assert.deepEqual(list.map((m) => m.entryId).sort(), [A.id, B.id].sort());

  // One correct keeps A active (not learned yet).
  let body = await answerCorrect(client, A, 'en-zh');
  assert.equal(body.mistakeActive, true);
  list = await getMistakes(client);
  assert.deepEqual(list.map((m) => m.entryId).sort(), [A.id, B.id].sort(), 'A stays active after a single correct');
  assert.equal(Number(mistakeRow(userId, A.id).active), 1);
  assert.equal(list.find((m) => m.entryId === A.id).progress.correctStreak, 1);

  // Second consecutive correct: A becomes learned and leaves the active list.
  body = await answerCorrect(client, A, 'zh-en');
  assert.equal(body.progress.learned, true);
  assert.equal(body.mistakeActive, false);
  list = await getMistakes(client);
  assert.deepEqual(list.map((m) => m.entryId), [B.id], 'learned entry A no longer listed; B remains');
  const dbA = mistakeRow(userId, A.id);
  assert.equal(Number(dbA.active), 0);
  assert.ok(dbA.resolved_at, 'resolved_at set when learned');
  assert.equal(Number(dbA.mistake_count), 1, 'history retained');
  assert.equal(Number(mistakeRow(userId, B.id).active), 1);
  // No active row is ever learned.
  const leaked = countRows('user_mistakes', `WHERE user_id = ${lit(userId)} AND active = 1 AND entry_id = ${lit(A.id)}`);
  assert.equal(leaked, 0);
  const progress = await getProgress(client);
  assert.equal(progress.summary.activeMistakes, 1);
  assert.equal(progress.summary.learned, 1);
  assert.equal(progress.entries[A.id].learned, true);
  assert.equal(progress.entries[B.id].learned, false);
});

test('[MISTAKE-03] wrong on a learned entry reactivates it (incrementing mistakeCount) or creates a row', async () => {
  const { client, userId } = await registerUser('mist3');
  const A = ENTRIES.abroad;
  const B = ENTRIES.able;
  // A: wrong -> resolved -> reactivated (history row exists).
  await answerWrong(client, A, 'en-zh');
  await answerCorrect(client, A, 'en-zh');
  await answerCorrect(client, A, 'en-zh');
  let row = mistakeRow(userId, A.id);
  assert.equal(Number(row.active), 0);
  assert.equal(Number(row.mistake_count), 1);
  const firstTimes = { first: row.first_mistaken_at, resolved: row.resolved_at };
  assert.ok(firstTimes.resolved);
  await sleep(20);
  let body = await answerWrong(client, A, 'zh-en');
  assert.equal(body.mistakeActive, true);
  assert.equal(body.progress.learned, false);
  assert.equal(body.progress.correctStreak, 0);
  row = mistakeRow(userId, A.id);
  assert.equal(Number(row.active), 1, 'reactivated');
  assert.equal(Number(row.mistake_count), 2, 'mistake_count incremented');
  assert.equal(row.first_mistaken_at, firstTimes.first, 'first_mistaken_at preserved');
  assert.ok(row.last_mistaken_at >= row.first_mistaken_at);
  assert.equal(row.resolved_at, null, 'resolved_at cleared');
  let list = await getMistakes(client);
  assert.equal(list.length, 1);
  assert.equal(list[0].entryId, A.id);
  assert.equal(list[0].mistakeCount, 2);
  assert.equal(list[0].progress.learned, false);
  assert.equal(Number(progressRow(userId, A.id).learned), 0);

  // B: learned with no prior mistake row -> a row is created on the later wrong answer.
  await answerCorrect(client, B, 'en-zh');
  await answerCorrect(client, B, 'en-zh');
  assert.equal(mistakeRow(userId, B.id), undefined);
  body = await answerWrong(client, B, 'spelling');
  assert.equal(body.mistakeActive, true);
  row = mistakeRow(userId, B.id);
  assert.ok(row, 'mistake row created');
  assert.equal(Number(row.active), 1);
  assert.equal(Number(row.mistake_count), 1);
  assert.equal(row.resolved_at, null);
  assert.equal(Number(progressRow(userId, B.id).learned), 0);
  list = await getMistakes(client);
  assert.deepEqual(list.map((m) => m.entryId).sort(), [A.id, B.id].sort());
  assert.equal((await getProgress(client)).summary.activeMistakes, 2);
  assert.equal((await getProgress(client)).summary.learned, 0);
});

test('[MISTAKE-04] mistakes re-test runs all active mistakes (scope, library filter, resolve flow, NO_MISTAKES)', async () => {
  const { client, userId } = await registerUser('mist4');
  const A = ENTRIES.abroad; // units
  const B = ENTRIES.able; // units
  const C = ENTRIES.maths; // topics
  const D = ENTRIES.advertisement; // units
  for (const e of [A, B, C, D]) {
    await answerWrong(client, e, 'en-zh');
    await sleep(12);
  }
  // Learn D (2 corrects) so it is a resolved mistake, not active.
  let b = await answerCorrect(client, D, 'en-zh');
  assert.equal(b.mistakeActive, true);
  b = await answerCorrect(client, D, 'en-zh');
  assert.equal(b.mistakeActive, false);
  let list = await getMistakes(client);
  assert.deepEqual(list.map((m) => m.entryId).sort(), [A.id, B.id, C.id].sort(), 'D (learned) excluded, A/B/C active');

  // plannedCount "all": exactly the active mistakes, newest mistake first.
  const s1 = await startSession(client, { scopeType: 'mistakes', mode: 'en-zh', plannedCount: 'all' });
  assert.equal(s1.scopeType, 'mistakes');
  assert.equal(s1.scopeId, 'mistakes');
  assert.equal(s1.libraryId, null);
  assert.equal(s1.groupId, null);
  assert.equal(s1.status, 'active');
  assert.equal(s1.plannedCount, 3);
  assert.deepEqual(s1.entryIds, [C.id, B.id, A.id], 'mistakes re-test includes exactly the active mistakes, newest first');
  assert.ok(!s1.entryIds.includes(D.id), 'learned entry is not part of the re-test');
  // plannedCount null is treated as all for the mistakes scope.
  const s1b = await startSession(client, { scopeType: 'mistakes', mode: 'zh-en', plannedCount: null });
  assert.equal(s1b.plannedCount, 3);
  assert.deepEqual([...s1b.entryIds].sort(), [A.id, B.id, C.id].sort());

  // Optional libraryId filter.
  const sTopics = await startSession(client, { scopeType: 'mistakes', libraryId: 'topics', mode: 'en-zh', plannedCount: 'all' });
  assert.deepEqual(sTopics.entryIds, [C.id]);
  assert.equal(sTopics.plannedCount, 1);
  assert.equal(sTopics.libraryId, 'topics');
  const sUnits = await startSession(client, { scopeType: 'mistakes', libraryId: 'units', mode: 'en-zh', plannedCount: 'all' });
  assert.deepEqual(sUnits.entryIds, [B.id, A.id]);
  assert.equal(sUnits.plannedCount, 2);

  // Invalid mistakes-session payloads.
  const countBefore = countRows('test_sessions', `WHERE user_id = ${lit(userId)}`);
  for (const body of [
    { scopeType: 'mistakes', mode: 'en-zh', plannedCount: 10 },
    { scopeType: 'mistakes', mode: 'en-zh', plannedCount: 20 },
    { scopeType: 'mistakes', mode: 'en-zh' },
    { scopeType: 'mistakes', mode: 'en-zh', plannedCount: 'all', libraryId: 'no-such-library' },
    { scopeType: 'mistakes', mode: 'en-zh', plannedCount: 'all', groupId: 'unit-01' },
  ]) {
    const res = await client.post('/api/sessions', body);
    assert.ok([400, 404].includes(res.status), `${JSON.stringify(body)}: ${res.status} ${res.text}`);
    assert.ok(['VALIDATION_ERROR', 'LIBRARY_NOT_FOUND'].includes(res.body?.error?.code), res.text);
  }
  assert.equal(countRows('test_sessions', `WHERE user_id = ${lit(userId)}`), countBefore, 'rejected session requests create no rows');

  // Re-test flow: C correct once -> still active; complete; re-test -> C again, second consecutive -> learned -> leaves.
  let r = await answer(client, { entryId: C.id, mode: 'en-zh', answer: correctText(C, 'en-zh'), sessionId: s1.id });
  assert.equal(r.correct, true);
  assert.equal(r.progress.correctStreak, 1);
  assert.equal(r.mistakeActive, true, 'one correct keeps C active');
  const c1 = await completeSession(client, s1.id);
  assert.equal(c1.status, 200);
  assert.equal(c1.body.session.correct, 1);
  assert.equal(c1.body.session.total, 1);
  assert.deepEqual((await getMistakes(client)).map((m) => m.entryId).sort(), [A.id, B.id, C.id].sort());

  const s2 = await startSession(client, { scopeType: 'mistakes', mode: 'zh-en', plannedCount: 'all' });
  assert.ok(s2.entryIds.includes(C.id), 're-test again still includes C until learned');
  r = await answer(client, { entryId: C.id, mode: 'zh-en', answer: correctText(C, 'zh-en'), sessionId: s2.id });
  assert.equal(r.progress.correctStreak, 2);
  assert.equal(r.progress.learned, true);
  assert.equal(r.mistakeActive, false);
  assert.equal((await completeSession(client, s2.id)).status, 200);
  list = await getMistakes(client);
  assert.deepEqual(list.map((m) => m.entryId).sort(), [A.id, B.id].sort(), 'C resolved after learning');
  assert.equal(Number(mistakeRow(userId, C.id).active), 0);

  // Wrong on B during a re-test keeps it active and increments mistakeCount.
  const s3 = await startSession(client, { scopeType: 'mistakes', mode: 'en-zh', plannedCount: 'all' });
  assert.deepEqual(s3.entryIds, [B.id, A.id]);
  r = await answerWrong(client, B, 'en-zh', s3.id);
  assert.equal(r.mistakeActive, true);
  assert.equal(mistakeRow(userId, B.id).mistake_count, 2);
  assert.equal((await completeSession(client, s3.id)).status, 200);
  assert.deepEqual((await getMistakes(client)).map((m) => m.entryId).sort(), [A.id, B.id].sort());

  // Learn B and A (progress-only; each needs two consecutive correct answers).
  for (const e of [B, A]) {
    await answerCorrect(client, e, 'en-zh');
    await answerCorrect(client, e, 'zh-en');
  }
  assert.deepEqual(await getMistakes(client), [], 'no active mistakes after learning both');
  const empty = await client.post('/api/sessions', { scopeType: 'mistakes', mode: 'en-zh', plannedCount: 'all' });
  assert.equal(empty.status, 409, empty.text);
  assert.equal(empty.body?.error?.code, 'NO_MISTAKES');
  const empty2 = await client.post('/api/sessions', { scopeType: 'mistakes', mode: 'en-zh', plannedCount: null });
  assert.equal(empty2.status, 409);
  assert.equal(empty2.body?.error?.code, 'NO_MISTAKES');
  assert.equal((await getProgress(client)).summary.activeMistakes, 0);
  assert.equal((await getProgress(client)).summary.learned, 4);
  assert.equal(Number(progressRow(userId, A.id).learned), 1);
});

test('[MISTAKE-05] mistakes list is strictly per user; empty list shape for users without mistakes', async () => {
  const alice = await registerUser('mistA');
  const bob = await registerUser('mistB');
  await answerWrong(alice.client, ENTRIES.abroad, 'en-zh');
  await answerWrong(alice.client, ENTRIES.able, 'zh-en');
  const aliceState = snapshotUserState(alice.userId);
  // Bob has none: empty array.
  assert.deepEqual(await getMistakes(bob.client), []);
  const bobProgress = await getProgress(bob.client);
  assert.equal(bobProgress.summary.activeMistakes, 0);
  // Query-string identity cannot leak Alice's list to Bob.
  const leaked = await bob.client.get(`/api/mistakes?userId=${alice.userId}`);
  assert.equal(leaked.status, 200);
  assert.deepEqual(leaked.body, { mistakes: [] });
  // Bob's own wrong answer shows only Bob's entry, never Alice's.
  await answerWrong(bob.client, ENTRIES.abroad, 'en-zh');
  const bobList = await getMistakes(bob.client);
  assert.equal(bobList.length, 1);
  assert.equal(bobList[0].entryId, ENTRIES.abroad.id);
  assert.deepEqual(bobList[0].progress, { learned: false, correctStreak: 0, seen: 1, correct: 0, wrong: 1 });
  // Alice's list is unchanged (still her 2 entries) and her state is untouched by Bob.
  const aliceList = await getMistakes(alice.client);
  assert.deepEqual(aliceList.map((m) => m.entryId).sort(), [ENTRIES.abroad.id, ENTRIES.able.id].sort());
  assert.equal(aliceList.length, 2);
  assert.equal(aliceList.find((m) => m.entryId === ENTRIES.abroad.id).progress.wrong, 1, 'Bob wrong answer did not touch Alice progress');
  assert.deepEqual(snapshotUserState(alice.userId), aliceState);
});