// Answer evaluation, LEARNED state and streak rules (plan: ANS-03, ANS-04, ANS-05, LEARN-01..LEARN-06).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { allEntries } from '../lib/fixtures.mjs';
import {
  DB_NAME, CONFIG, registerUser, loginClient, answer, answerCorrect, answerWrong, postAnswer, startSession,
  completeSession, getProgress, getMistakes, getSessions, snapshotUserState, snapshotUserData, progressRow, mistakeRow,
  toggleSetting, countRows, lit, utcDate, glossOf, correctText, wrongText, ENTRIES, sortedKeys,
} from './helpers.mjs';
import { queryJson } from '../lib/mysql.mjs';

let entriesById = null;
async function entryById() {
  if (!entriesById) entriesById = new Map((await allEntries()).map((e) => [e.id, e]));
  return entriesById;
}

const CORRECT_ANSWER_KEYS = ['clue', 'pos', 'term'];

test('[ANS-03] server-side evaluation: en-zh gloss/clue/synonyms, zh-en & spelling variants/synonyms, cross-library boundary, validation', async () => {
  const byId = await entryById();
  const { client, userId } = await registerUser('eval');
  const check = async (id, mode, text, expected) => {
    const res = await postAnswer(client, { entryId: id, mode, answer: text });
    assert.equal(res.status, 200, `${mode} ${id} "${text}": ${res.status} ${res.text}`);
    assert.equal(res.body.correct, expected, `${mode} ${id} "${text}" should be ${expected ? 'correct' : 'wrong'}`);
    const e = byId.get(id);
    assert.deepEqual(sortedKeys(res.body.correctAnswer), CORRECT_ANSWER_KEYS, 'correctAnswer keys');
    assert.deepEqual(res.body.correctAnswer, { term: e.term, clue: e.clue, pos: e.pos }, 'correctAnswer is the target entry');
    assert.equal(res.body.entryId, id);
    assert.equal(res.body.mode, mode);
    return res.body;
  };

  // --- en-zh: full gloss, clue-only, case/whitespace normalisation, synonyms, distractors ---
  await check('units:unit-01:abroad', 'en-zh', 'adv 在国外；到国外', true);
  await check('units:unit-01:abroad', 'en-zh', '在国外；到国外', true);
  await check('units:unit-01:abroad', 'en-zh', '  ADV   在国外；到国外 ', true);
  await check('units:unit-01:abroad', 'en-zh', 'adj 有能力的', false); // distractor (able)
  await check('units:unit-01:abroad', 'en-zh', '有能力的', false);
  // same-bank synonym option (aeroplane / plane share "n 飞机")
  await check('units:unit-01:aeroplane', 'en-zh', 'n 飞机', true);
  await check('units:unit-01:aeroplane', 'en-zh', '飞机', true);
  await check('units:unit-20:plane', 'en-zh', 'n 飞机', true);
  await check('units:unit-01:aeroplane', 'en-zh', 'n 火车', false);
  // roots (no POS): clue only
  await check('roots:prefixes:fore', 'en-zh', '表示“预先”', true);
  await check('roots:prefixes:fore', 'en-zh', '表示“写”', false);
  // multi-POS gloss text
  await check('units:unit-01:above', 'en-zh', 'prep/adv 在上面', true);
  await check('units:unit-01:above', 'en-zh', 'prep / adv 在上面', true);
  await check('units:unit-01:above', 'en-zh', '在上面', true);
  await check('units:unit-01:above', 'en-zh', 'adv/prep 在上面', false); // POS order matters in the gloss string

  // --- zh-en: variants, case/whitespace, synonyms, cross-library boundary ---
  await check('units:unit-01:abroad', 'zh-en', 'abroad', true);
  await check('units:unit-01:abroad', 'zh-en', 'ABROAD', true);
  await check('units:unit-01:abroad', 'zh-en', '  Abroad  ', true);
  await check('units:unit-01:abroad', 'zh-en', 'able', false);
  await check('units:unit-01:advertisement-ad', 'zh-en', 'advertisement', true);
  await check('units:unit-01:advertisement-ad', 'zh-en', 'ad', true);
  await check('units:unit-01:advertisement-ad', 'zh-en', 'advertisement/ad', true);
  await check('units:unit-01:advertisement-ad', 'zh-en', 'advert', false);
  await check('units:unit-01:aeroplane', 'zh-en', 'plane', true); // same-bank synonym
  await check('units:unit-20:plane', 'zh-en', 'aeroplane', true);
  await check('units:unit-01:almost', 'zh-en', 'nearly', true);
  await check('roots:prefixes:fore', 'zh-en', 'pre-', true); // same-library root synonym
  await check('roots:prefixes:fore', 'zh-en', 'pre', true);
  await check('roots:prefixes:fore', 'zh-en', 'fore-', true);
  await check('roots:prefixes:fore', 'zh-en', 'fore', true);
  await check('topics:topic-05:maths-mathematics', 'zh-en', 'maths', true);
  await check('topics:topic-05:maths-mathematics', 'zh-en', 'mathematics', true);
  await check('topics:topic-05:maths-mathematics', 'zh-en', 'maths/mathematics', true);
  // cross-library: "frightened" is a topics synonym of afraid, but units:unit-01:afraid is in units.
  await check('units:unit-01:afraid', 'zh-en', 'frightened', false);
  await check('units:unit-01:afraid', 'zh-en', 'afraid', true);
  await check('topics:topic-10:afraid', 'zh-en', 'frightened', true); // same topics library synonym
  await check('topics:topic-10:frightened', 'zh-en', 'afraid', true);

  // --- spelling: same acceptance rules, including punctuation/hyphen normalisation ---
  await check('units:unit-01:abroad', 'spelling', ' ABROAD ', true);
  await check('units:unit-01:advertisement-ad', 'spelling', 'ad', true);
  await check('units:unit-01:advertisement-ad', 'spelling', 'advertisement', true);
  await check('units:unit-01:advertisement-ad', 'spelling', 'advertisement/ad', true);
  await check('units:unit-01:aeroplane', 'spelling', 'plane', true);
  await check('topics:topic-06:break-a-nose', 'spelling', 'break a nose', true);
  await check('topics:topic-06:break-a-nose', 'spelling', 'break', true);
  await check('topics:topic-06:break-a-nose', 'spelling', 'break (a nose)', true);
  await check('topics:topic-06:break-a-nose', 'spelling', 'break-a-nose', true);
  await check('topics:topic-06:break-a-nose', 'spelling', 'broken nose', false);
  await check('units:unit-01:abroad', 'spelling', 'abroed', false);
  await check('units:unit-01:afraid', 'spelling', 'frightened', false); // cross-library synonym rejected

  // --- validation / error cases leave state untouched ---
  const before = snapshotUserState(userId);
  const bad = [
    [{ entryId: ENTRIES.abroad.id, mode: 'en-zh', answer: '' }, 400, 'VALIDATION_ERROR', 'empty answer'],
    [{ entryId: ENTRIES.abroad.id, mode: 'zh-en', answer: '   ' }, 400, 'VALIDATION_ERROR', 'blank answer'],
    [{ entryId: ENTRIES.abroad.id, mode: 'spelling', answer: 'x'.repeat(501) }, 400, 'VALIDATION_ERROR', 'answer > 500 chars'],
    [{ entryId: ENTRIES.abroad.id, mode: 'mixed', answer: 'abroad' }, 400, 'VALIDATION_ERROR', 'mode mixed not allowed'],
    [{ entryId: ENTRIES.abroad.id, mode: 'nope', answer: 'abroad' }, 400, 'VALIDATION_ERROR', 'unknown mode'],
    [{ entryId: ENTRIES.abroad.id, answer: 'abroad' }, 400, 'VALIDATION_ERROR', 'missing mode'],
    [{ entryId: ENTRIES.abroad.id, mode: 'zh-en' }, 400, 'VALIDATION_ERROR', 'missing answer'],
    [{ entryId: ENTRIES.abroad.id, mode: 'zh-en', answer: 5 }, 400, 'VALIDATION_ERROR', 'answer wrong type'],
    [{ mode: 'zh-en', answer: 'abroad' }, 400, 'VALIDATION_ERROR', 'missing entryId'],
    [{ entryId: 'units:unit-01:does-not-exist', mode: 'zh-en', answer: 'abroad' }, 404, 'ENTRY_NOT_FOUND', 'unknown entry'],
    [{ entryId: ENTRIES.abroad.id, mode: 'zh-en', answer: 'abroad', hack: true }, 400, 'VALIDATION_ERROR', 'unknown field'],
  ];
  for (const [body, status, code, label] of bad) {
    const res = await postAnswer(client, body);
    assert.equal(res.status, status, `${label}: expected ${status}, got ${res.status} ${res.text}`);
    assert.equal(res.body?.error?.code, code, `${label}: ${res.text}`);
  }
  const arr = await client.request('POST', '/api/answers', { rawBody: '[]', headers: { 'Content-Type': 'application/json' } });
  assert.equal(arr.status, 400);
  assert.deepEqual(snapshotUserState(userId), before, 'rejected answers must not change any state');
});

test('[ANS-04] correctness and learned state are computed server-side; client claims are rejected', async () => {
  const { client, userId } = await registerUser('claim');
  const before = snapshotUserState(userId);
  const claim = await postAnswer(client, {
    entryId: ENTRIES.abroad.id, mode: 'en-zh', answer: 'zzz definitely wrong',
    correct: true, isCorrect: true, learned: true, correctStreak: 99, progress: { learned: true },
  });
  assert.equal(claim.status, 400, claim.text);
  assert.equal(claim.body?.error?.code, 'VALIDATION_ERROR');
  assert.ok(claim.body.error.details.some((d) => ['correct', 'isCorrect', 'learned', 'correctStreak', 'progress'].includes(d.field)), JSON.stringify(claim.body.error.details));
  const noAnswer = await postAnswer(client, { entryId: ENTRIES.abroad.id, mode: 'en-zh', correct: true });
  assert.equal(noAnswer.status, 400);
  assert.equal(noAnswer.body.error.code, 'VALIDATION_ERROR');
  assert.deepEqual(snapshotUserState(userId), before, 'forged answers changed nothing');

  // The same response text without claims is evaluated by the server as wrong.
  const wrong = await answer(client, { entryId: ENTRIES.abroad.id, mode: 'en-zh', answer: 'zzz definitely wrong' });
  assert.equal(wrong.correct, false);
  assert.equal(wrong.progress.learned, false);
  assert.equal(wrong.progress.correctStreak, 0);
  assert.equal(wrong.mistakeActive, true);
  const db = progressRow(userId, ENTRIES.abroad.id);
  assert.equal(Number(db.learned), 0);
  assert.equal(Number(db.correct_streak), 0);
  assert.equal(Number(db.wrong_count), 1);
  assert.equal(Number(mistakeRow(userId, ENTRIES.abroad.id).active), 1);
});

test('[ANS-05] duplicate in-session answer -> 409 ALREADY_ANSWERED with no state changes; invalid session cases write nothing', async () => {
  const byId = await entryById();
  const { client, userId } = await registerUser('dupans');
  const session = await startSession(client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  const first = byId.get(session.entryIds[0]);
  const second = byId.get(session.entryIds[1]);

  const ok = await answerCorrect(client, first, 'en-zh', session.id);
  assert.equal(ok.correct, true);
  const afterFirst = snapshotUserState(userId);
  const sessionAfterFirst = (await getSessions(client)).find((s) => s.id === session.id);
  assert.equal(sessionAfterFirst.total, 1);
  assert.equal(sessionAfterFirst.correct, 1);

  // Same (sessionId, entryId) again, with a wrong response and with a correct one.
  for (const text of [wrongText(first, 'en-zh'), correctText(first, 'en-zh')]) {
    const dup = await postAnswer(client, { entryId: first.id, mode: 'en-zh', answer: text, sessionId: session.id });
    assert.equal(dup.status, 409, dup.text);
    assert.equal(dup.body?.error?.code, 'ALREADY_ANSWERED');
  }
  assert.deepEqual(snapshotUserState(userId), afterFirst, 'duplicate answers must not change progress/stats/session/answers rows');
  const sessionAfterDup = (await getSessions(client)).find((s) => s.id === session.id);
  assert.deepEqual(sessionAfterDup, sessionAfterFirst, 'session counters unchanged after duplicate');

  // Entry not in the session.
  const outside = (await allEntries()).find((e) => e.groupId === 'unit-01' && e.bank === 'units' && !session.entryIds.includes(e.id));
  assert.ok(outside, 'an entry outside the 10-question session exists');
  let res = await postAnswer(client, { entryId: outside.id, mode: 'en-zh', answer: correctText(outside, 'en-zh'), sessionId: session.id });
  assert.equal(res.status, 400, res.text);
  assert.equal(res.body?.error?.code, 'ENTRY_NOT_IN_SESSION');
  assert.deepEqual(snapshotUserState(userId), afterFirst, 'ENTRY_NOT_IN_SESSION changes nothing');

  // Unknown session id / wrong type.
  res = await postAnswer(client, { entryId: second.id, mode: 'en-zh', answer: correctText(second, 'en-zh'), sessionId: crypto.randomUUID() });
  assert.equal(res.status, 404, res.text);
  assert.equal(res.body?.error?.code, 'SESSION_NOT_FOUND');
  res = await postAnswer(client, { entryId: second.id, mode: 'en-zh', answer: correctText(second, 'en-zh'), sessionId: 123 });
  assert.equal(res.status, 400, res.text);
  assert.equal(res.body?.error?.code, 'VALIDATION_ERROR');
  assert.deepEqual(snapshotUserState(userId), afterFirst, 'unknown/invalid sessionId changes nothing');

  // Completed session -> 409 SESSION_NOT_ACTIVE, no state change.
  const s2 = await startSession(client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  const done = await completeSession(client, s2.id);
  assert.equal(done.status, 200, done.text);
  const afterComplete = snapshotUserState(userId);
  const e2 = byId.get(s2.entryIds[0]);
  res = await postAnswer(client, { entryId: e2.id, mode: 'en-zh', answer: correctText(e2, 'en-zh'), sessionId: s2.id });
  assert.equal(res.status, 409, res.text);
  assert.equal(res.body?.error?.code, 'SESSION_NOT_ACTIVE');
  assert.deepEqual(snapshotUserState(userId), afterComplete, 'answer to completed session changes nothing');

  // Without sessionId there is no duplicate protection: every call counts.
  const extra = byId.get(session.entryIds[2]);
  const p1 = await answerCorrect(client, extra, 'en-zh');
  const p2 = await answerCorrect(client, extra, 'zh-en');
  assert.equal(p1.progress.correctStreak, 1);
  assert.equal(p2.progress.correctStreak, 2);
  assert.equal(p2.progress.learned, true);
});

test('[LEARN-01] first correct answer: streak 1, not learned, status "learning"', async () => {
  const { client, userId } = await registerUser('learn1');
  const abroad = ENTRIES.abroad;
  const body = await answerCorrect(client, abroad, 'en-zh');
  assert.equal(body.correct, true);
  assert.deepEqual(sortedKeys(body.correctAnswer), CORRECT_ANSWER_KEYS);
  assert.deepEqual(body.correctAnswer, { term: abroad.term, clue: abroad.clue, pos: abroad.pos });
  assert.equal(body.mistakeActive, false);
  assert.equal(body.progress.entryId, abroad.id);
  assert.equal(body.progress.status, 'learning');
  assert.equal(body.progress.learned, false);
  assert.equal(body.progress.correctStreak, 1);
  assert.equal(body.progress.seen, 1);
  assert.equal(body.progress.correct, 1);
  assert.equal(body.progress.wrong, 0);
  assert.ok(!Number.isNaN(Date.parse(body.progress.lastAnsweredAt)));
  assert.match(body.progress.lastAnsweredAt, /Z$/);

  const db = progressRow(userId, abroad.id);
  assert.equal(Number(db.learned), 0);
  assert.equal(Number(db.correct_streak), 1);
  assert.equal(Number(db.seen_count), 1);
  assert.equal(Number(db.correct_count), 1);
  assert.equal(Number(db.wrong_count), 0);
  assert.equal(db.learned_at, null);
  assert.ok(db.last_answered_at);

  const progress = await getProgress(client);
  assert.deepEqual(sortedKeys(progress.entries), [abroad.id]);
  assert.deepEqual(progress.entries[abroad.id], {
    entryId: abroad.id, status: 'learning', learned: false, correctStreak: 1, seen: 1, correct: 1, wrong: 0, lastAnsweredAt: body.progress.lastAnsweredAt,
  });
  assert.equal(progress.summary.totalEntries, 2843);
  assert.equal(progress.summary.practised, 1);
  assert.equal(progress.summary.learning, 1);
  assert.equal(progress.summary.learned, 0);
  assert.equal(progress.summary.new, 2842);
  assert.equal(progress.summary.totalAnswers, 1);
  assert.equal(progress.summary.correctAnswers, 1);
  assert.equal(progress.summary.accuracy, 100);
  assert.equal(progress.summary.activeMistakes, 0);
  assert.equal(progress.summary.testsCompleted, 0);
  assert.equal(progress.summary.today.answered, 1);
  assert.equal(progress.summary.today.correct, 1);
  assert.equal(progress.summary.today.date, utcDate());
  assert.deepEqual(await getMistakes(client), []);
});

test('[LEARN-02] second consecutive correct answer marks LEARNED (any mode; persists across sessions)', async () => {
  const { client, userId } = await registerUser('learn2');
  const abroad = ENTRIES.abroad;
  const first = await answerCorrect(client, abroad, 'en-zh');
  assert.equal(first.progress.learned, false);
  const second = await answerCorrect(client, abroad, 'spelling');
  assert.equal(second.correct, true);
  assert.equal(second.mistakeActive, false);
  assert.equal(second.progress.status, 'learned');
  assert.equal(second.progress.learned, true);
  assert.equal(second.progress.correctStreak, 2);
  assert.equal(second.progress.seen, 2);
  assert.equal(second.progress.correct, 2);
  assert.equal(second.progress.wrong, 0);
  const db = progressRow(userId, abroad.id);
  assert.equal(Number(db.learned), 1);
  assert.equal(Number(db.correct_streak), 2);
  assert.ok(db.learned_at, 'learned_at set');
  let progress = await getProgress(client);
  assert.equal(progress.entries[abroad.id].learned, true);
  assert.equal(progress.entries[abroad.id].status, 'learned');
  assert.equal(progress.summary.learned, 1);
  assert.equal(progress.summary.learning, 0);
  assert.deepEqual(await getMistakes(client), []);

  // Persistence with session-tracked answers: one correct in session 1, one in session 2.
  const u2 = await registerUser('learn2b');
  const s1 = await startSession(u2.client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 'all' });
  const x = (await entryById()).get(s1.entryIds[0]);
  const a1 = await answerCorrect(u2.client, x, 'en-zh', s1.id);
  assert.equal(a1.progress.learned, false);
  assert.equal(a1.progress.correctStreak, 1);
  assert.equal((await completeSession(u2.client, s1.id)).status, 200);
  const s2 = await startSession(u2.client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'zh-en', plannedCount: 'all' });
  assert.ok(s2.entryIds.includes(x.id), 'second All session includes the same entry');
  const a2 = await answerCorrect(u2.client, x, 'zh-en', s2.id);
  assert.equal(a2.progress.learned, true);
  assert.equal(a2.progress.status, 'learned');
  assert.equal(a2.progress.correctStreak, 2);
  assert.equal(Number(progressRow(u2.userId, x.id).learned), 1);
  assert.equal(Number(progressRow(u2.userId, x.id).correct_streak), 2);
  progress = await getProgress(u2.client);
  assert.equal(progress.entries[x.id].learned, true);
  assert.equal(progress.summary.learned, 1);
});

test('[LEARN-03] correct -> wrong -> correct never reaches learned (streak resets; mistake stays active)', async () => {
  const { client, userId } = await registerUser('learn3');
  const abroad = ENTRIES.abroad;
  let body = await answerCorrect(client, abroad, 'en-zh');
  assert.equal(body.progress.correctStreak, 1);
  assert.equal(body.progress.learned, false);
  body = await answerWrong(client, abroad, 'en-zh');
  assert.equal(body.progress.correctStreak, 0);
  assert.equal(body.progress.learned, false);
  assert.equal(body.progress.status, 'learning');
  assert.equal(body.progress.seen, 2);
  assert.equal(body.progress.correct, 1);
  assert.equal(body.progress.wrong, 1);
  assert.equal(body.mistakeActive, true);
  body = await answerCorrect(client, abroad, 'zh-en');
  assert.equal(body.correct, true);
  assert.equal(body.progress.correctStreak, 1, 'second correct is not consecutive');
  assert.equal(body.progress.learned, false);
  assert.equal(body.progress.status, 'learning');
  assert.equal(body.progress.seen, 3);
  assert.equal(body.progress.correct, 2);
  assert.equal(body.progress.wrong, 1);
  assert.equal(body.mistakeActive, true, 'a single correct after a wrong does not resolve the mistake');
  const db = progressRow(userId, abroad.id);
  assert.equal(Number(db.learned), 0);
  assert.equal(Number(db.correct_streak), 1);
  assert.equal(Number(db.correct_count), 2);
  assert.equal(Number(db.wrong_count), 1);
  assert.equal(db.learned_at, null);
  const mistake = mistakeRow(userId, abroad.id);
  assert.equal(Number(mistake.active), 1);
  const mistakes = await getMistakes(client);
  assert.equal(mistakes.length, 1);
  assert.equal(mistakes[0].entryId, abroad.id);
  assert.equal(mistakes[0].progress.correctStreak, 1);
  const progress = await getProgress(client);
  assert.equal(progress.summary.learned, 0);
  assert.equal(progress.summary.activeMistakes, 1);
  assert.equal(progress.entries[abroad.id].learned, false);
});

test('[LEARN-04] wrong answer resets learned/streak and reactivates the mistake; global learning does not resolve it (R26)', async () => {
  const { client, userId } = await registerUser('learn4');
  const abroad = ENTRIES.abroad;
  // wrong -> active mistake
  await answerWrong(client, abroad, 'en-zh');
  assert.equal(Number(mistakeRow(userId, abroad.id).active), 1);
  // one correct: still active, not learned
  let body = await answerCorrect(client, abroad, 'en-zh');
  assert.equal(body.progress.correctStreak, 1);
  assert.equal(body.progress.learned, false);
  assert.equal(body.mistakeActive, true);
  assert.equal(Number(mistakeRow(userId, abroad.id).active), 1);
  assert.equal((await getMistakes(client)).length, 1);
  // second consecutive correct (unscoped): global LEARNED, but R26/006 keeps
  // the active mistake until two corrects inside active MISTAKES-scoped sessions.
  body = await answerCorrect(client, abroad, 'zh-en');
  assert.equal(body.progress.learned, true);
  assert.equal(body.progress.correctStreak, 2);
  assert.equal(body.mistakeActive, true, 'global LEARNED does not resolve an active mistake');
  const stillActive = mistakeRow(userId, abroad.id);
  assert.equal(Number(stillActive.active), 1, 'active mistake stays active after global LEARNED');
  assert.equal(stillActive.resolved_at, null, 'resolved_at stays null');
  assert.equal(Number(stillActive.mistakes_correct_streak), 0, 'unscoped corrects do not advance the mistakes-only streak');
  assert.equal(Number(stillActive.mistake_count), 1);
  let mistakeList = await getMistakes(client);
  assert.equal(mistakeList.length, 1);
  assert.equal(mistakeList[0].entryId, abroad.id);
  assert.equal(mistakeList[0].progress.learned, true, 'mistake list reports real global learned state');
  assert.equal(mistakeList[0].progress.correctStreak, 2);
  let progress = await getProgress(client);
  assert.equal(progress.entries[abroad.id].learned, true);
  assert.equal(progress.summary.learned, 1);
  assert.equal(progress.summary.activeMistakes, 1, 'learned-but-active mistake is counted');

  // wrong after learned: learned cleared, streak 0, mistake reactivated
  body = await answerWrong(client, abroad, 'spelling');
  assert.equal(body.correct, false);
  assert.equal(body.progress.learned, false);
  assert.equal(body.progress.status, 'learning');
  assert.equal(body.progress.correctStreak, 0);
  assert.equal(body.progress.seen, 4);
  assert.equal(body.progress.correct, 2);
  assert.equal(body.progress.wrong, 2);
  assert.equal(body.mistakeActive, true);
  const db = progressRow(userId, abroad.id);
  assert.equal(Number(db.learned), 0);
  assert.equal(Number(db.correct_streak), 0);
  assert.equal(db.learned_at, null, 'learned_at cleared when no longer learned');
  const reactivated = mistakeRow(userId, abroad.id);
  assert.equal(Number(reactivated.active), 1);
  assert.equal(Number(reactivated.mistake_count), 2, 'mistake_count incremented on reactivation');
  assert.equal(reactivated.resolved_at, null);
  const mistakes = await getMistakes(client);
  assert.equal(mistakes.length, 1);
  assert.equal(mistakes[0].entryId, abroad.id);
  assert.equal(mistakes[0].mistakeCount, 2);
  assert.equal(mistakes[0].progress.learned, false);
  assert.equal(mistakes[0].progress.correctStreak, 0);
  progress = await getProgress(client);
  assert.equal(progress.summary.learned, 0);
  assert.equal(progress.summary.activeMistakes, 1);
  assert.equal(progress.entries[abroad.id].learned, false);

  // A learned entry with no prior mistake row gets one created on a later wrong answer.
  const able = ENTRIES.able;
  await answerCorrect(client, able, 'en-zh');
  await answerCorrect(client, able, 'en-zh');
  assert.equal(mistakeRow(userId, able.id), undefined);
  await answerWrong(client, able, 'zh-en');
  const created = mistakeRow(userId, able.id);
  assert.equal(Number(created.active), 1);
  assert.equal(Number(created.mistake_count), 1);
  assert.equal(created.resolved_at, null);
  assert.equal(Number(progressRow(userId, able.id).learned), 0);
  const list = await getMistakes(client);
  assert.deepEqual(list.map((m) => m.entryId).sort(), [able.id, abroad.id].sort());
});

test('[LEARN-05] learned state is per user and per entry; persists across fresh logins', async () => {
  const alice = await registerUser('learnA');
  const bob = await registerUser('learnB');
  const abroad = ENTRIES.abroad;
  const able = ENTRIES.able;
  // Alice learns abroad, has one correct on able (not learned).
  await answerCorrect(alice.client, abroad, 'en-zh');
  await answerCorrect(alice.client, abroad, 'zh-en');
  await answerCorrect(alice.client, able, 'en-zh');
  // Bob answers abroad correctly once: his own progress is independent.
  const bobFirst = await answerCorrect(bob.client, abroad, 'en-zh');
  assert.equal(bobFirst.progress.learned, false);
  assert.equal(bobFirst.progress.correctStreak, 1);
  assert.equal(bobFirst.progress.seen, 1);
  const bobProgress = await getProgress(bob.client);
  assert.equal(Object.keys(bobProgress.entries).length, 1);
  assert.equal(bobProgress.entries[abroad.id].learned, false);
  assert.equal(bobProgress.summary.learned, 0);
  // Bob's second correct makes only Bob's entry learned.
  const bobSecond = await answerCorrect(bob.client, abroad, 'en-zh');
  assert.equal(bobSecond.progress.learned, true);
  // Alice is unaffected by Bob's answers.
  const aliceState = snapshotUserState(alice.userId);
  assert.equal(Number(progressRow(alice.userId, abroad.id).correct_streak), 2);
  assert.equal(Number(progressRow(alice.userId, able.id).correct_streak), 1);
  assert.equal(Number(progressRow(bob.userId, abroad.id).correct_streak), 2);
  assert.equal(progressRow(bob.userId, able.id), undefined);
  // Fresh login as Alice sees the same learned state; Bob's hash/progress unchanged by Alice.
  const again = await loginClient(alice.username, alice.password);
  const progress = await getProgress(again.client);
  assert.equal(progress.entries[abroad.id].learned, true);
  assert.equal(progress.entries[able.id].learned, false);
  assert.equal(progress.entries[able.id].correctStreak, 1);
  assert.equal(progress.summary.learned, 1);
  assert.equal(progress.summary.learning, 1);
  const { authSessions: _ignored, ...aliceData } = aliceState;
  assert.deepEqual(snapshotUserData(alice.userId), aliceData, 'fresh login changes no progress/mistake/stats rows');
  const bobAfter = await getProgress(bob.client);
  assert.equal(bobAfter.summary.learned, 1);
  assert.equal(Object.keys(bobAfter.entries).length, 1);
});

test('[LEARN-06] streak/learned/totals persisted in MySQL columns; mistake active state is independent of global learned', async () => {
  const { client, userId } = await registerUser('learn6');
  const abroad = ENTRIES.abroad;
  await answerCorrect(client, abroad, 'en-zh');
  await answerCorrect(client, abroad, 'en-zh');
  let db = progressRow(userId, abroad.id);
  assert.equal(Number(db.learned), 1);
  assert.equal(Number(db.correct_streak), 2);
  assert.equal(Number(db.seen_count), 2);
  assert.equal(Number(db.correct_count), 2);
  assert.equal(Number(db.wrong_count), 0);
  assert.ok(db.learned_at, 'learned_at set while learned');
  assert.ok(db.last_answered_at);
  await answerWrong(client, abroad, 'en-zh');
  db = progressRow(userId, abroad.id);
  assert.equal(Number(db.learned), 0);
  assert.equal(Number(db.correct_streak), 0);
  assert.equal(Number(db.seen_count), 3);
  assert.equal(Number(db.correct_count), 2);
  assert.equal(Number(db.wrong_count), 1);
  assert.equal(db.learned_at, null, 'learned_at cleared after wrong');
  const mistake = mistakeRow(userId, abroad.id);
  assert.equal(Number(mistake.active), 1);
  assert.equal(Number(mistake.mistake_count), 1);
  assert.ok(mistake.first_mistaken_at && mistake.last_mistaken_at);
  assert.equal(mistake.resolved_at, null);

  // Mode stats + daily stats persisted for the same 3 answers.
  const modeRows = queryJson(
    `SELECT JSON_OBJECT('library_id', library_id, 'mode', mode, 'correct_count', correct_count, 'total_count', total_count) AS x FROM user_mode_stats WHERE user_id = ${lit(userId)}`,
    { database: DB_NAME },
  );
  assert.deepEqual(modeRows, [{ library_id: 'units', mode: 'en-zh', correct_count: 2, total_count: 3 }]);
  const daily = queryJson(
    `SELECT JSON_OBJECT('stat_date', DATE_FORMAT(stat_date, '%Y-%m-%d'), 'answered_count', answered_count, 'correct_count', correct_count) AS x FROM user_daily_stats WHERE user_id = ${lit(userId)}`,
    { database: DB_NAME },
  );
  assert.equal(daily.length, 1);
  assert.equal(daily[0].answered_count, 3);
  assert.equal(daily[0].correct_count, 2);
  // R26: mistake active state and the mistakes-only streak are independent of
  // global learned; here the wrong answer left this user's row active with
  // global learned=0 and mistakes-only streak 0.
  assert.equal(Number(mistake.active), 1);
  assert.equal(Number(mistake.mistakes_correct_streak), 0);
  assert.equal(countRows('user_mistakes', `WHERE user_id = ${lit(userId)} AND active = 1 AND entry_id = ${lit(abroad.id)}`), 1);
});