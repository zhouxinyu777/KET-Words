// Day-streak removal verification — API/schema side (plan: STREAK-03, STREAK-04 API part).
// UI absence on Home/Progress/quiz is verified in t8.
import test from 'node:test';
import assert from 'node:assert/strict';
import { queryRows } from '../lib/mysql.mjs';
import { findDayStreakColumns } from '../lib/verify.mjs';
import {
  DB_NAME, CONFIG, registerUser, answerCorrect, answerWrong, startSession, completeSession, getProgress,
  getMistakes, getSessions, toggleSetting, ENTRIES, sortedKeys,
} from './helpers.mjs';

function streakLikeKeyPaths(body) {
  const found = [];
  const walk = (value, path) => {
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`));
    else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (/streak|practice.?days|streak.?days|daily.?practice/i.test(key) && key !== 'correctStreak' && key !== 'correct_streak') {
          found.push(`${path}.${key}`);
        }
        walk(child, `${path}.${key}`);
      }
    }
  };
  walk(body, '$');
  return found;
}

test('[STREAK-03] no day-streak / practice-days fields in API responses or schema (only per-entry correctStreak)', async () => {
  // Schema: only user_entry_progress.correct_streak may match streak; no practice-days columns; none of the banned names.
  assert.deepEqual(findDayStreakColumns(CONFIG), [], 'no day-streak / streak-days / practice-days / daily-streak columns');
  const streakCols = queryRows(
    "SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND (COLUMN_NAME LIKE '%streak%' OR COLUMN_NAME LIKE '%practice%day%') ORDER BY TABLE_NAME, COLUMN_NAME",
    { database: DB_NAME },
  ).map(([t, c]) => `${t}.${c}`);
  assert.deepEqual(streakCols, ['user_entry_progress.correct_streak'], 'the only streak column is the per-entry consecutive-correct counter');
  const streakTables = queryRows(
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND (TABLE_NAME LIKE '%streak%' OR TABLE_NAME LIKE '%practice_day%')",
    { database: DB_NAME },
  );
  assert.deepEqual(streakTables, [], 'no streak tables');

  // Build a user with rich data and collect every API response body.
  const u = await registerUser('streak');
  const responses = [];
  const collect = (label, res) => {
    assert.ok(res.status < 500, `${label}: ${res.status} ${res.text}`);
    responses.push({ label, status: res.status, body: res.body });
  };
  collect('health', await u.client.get('/api/health'));
  collect('libraries', await u.client.get('/api/libraries'));
  collect('library units', await u.client.get('/api/libraries/units'));
  collect('me', await u.client.get('/api/auth/me'));
  collect('settings', await toggleSetting(u.client, true));
  collect('answer correct', { status: 200, body: await answerCorrect(u.client, ENTRIES.abroad, 'en-zh') });
  collect('answer wrong', { status: 200, body: await answerWrong(u.client, ENTRIES.able, 'zh-en') });
  collect('progress', await u.client.get('/api/progress'));
  collect('mistakes', await u.client.get('/api/mistakes'));
  const session = await startSession(u.client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  collect('sessions list', await u.client.get('/api/sessions'));
  collect('complete session', await completeSession(u.client, session.id));
  collect('progress after complete', await u.client.get('/api/progress'));

  for (const { label, body } of responses) {
    assert.deepEqual(streakLikeKeyPaths(body), [], `${label}: forbidden day-streak-like keys`);
    const text = JSON.stringify(body);
    assert.ok(!/"dayStreak"|"day_streak"|"practiceDays"|"practice_days"|"streakDays"|"streak_days"|"dailyStreak"|"streak"\s*:/.test(text), `${label}: raw response text contains a day-streak key`);
  }
  // Key inventories are exact (no hidden extra keys that could carry a streak).
  const me = responses.find((r) => r.label === 'me').body;
  assert.deepEqual(sortedKeys(me.user), ['autoPlayAudio', 'createdAt', 'defaultMode', 'email', 'id', 'username']);
  const progress = responses.find((r) => r.label === 'progress after complete').body;
  assert.deepEqual(sortedKeys(progress.summary), ['accuracy', 'activeMistakes', 'correctAnswers', 'dailyGoal', 'learned', 'learning', 'new', 'practised', 'testsCompleted', 'today', 'totalAnswers', 'totalEntries'].sort());
  assert.deepEqual(sortedKeys(progress.summary.today), ['answered', 'correct', 'date']);
  assert.deepEqual(sortedKeys(progress.entries[ENTRIES.abroad.id]), ['correct', 'correctStreak', 'entryId', 'lastAnsweredAt', 'learned', 'seen', 'status', 'wrong']);
  assert.equal(progress.summary.dailyGoal, 10, 'daily goal remains a soft constant');
  assert.deepEqual(sortedKeys(progress.sessions[0]), ['completedAt', 'correct', 'entryIds', 'groupId', 'id', 'libraryId', 'mode', 'plannedCount', 'scopeId', 'scopeType', 'startedAt', 'status', 'total']);
  assert.ok(progress.entries[ENTRIES.abroad.id].correctStreak >= 1, 'per-entry correctStreak is the only streak');
  // dailyStats only holds per-day answer/correct counts.
  for (const d of progress.dailyStats) assert.deepEqual(sortedKeys(d), ['answered', 'correct', 'date']);
});

test('[STREAK-04] no daily-practice requirement: a user with 0 answers today can start/complete tests; no gate fields exist', async () => {
  const u = await registerUser('nogate');
  const p0 = await getProgress(u.client);
  assert.equal(p0.summary.today.answered, 0, 'fresh user has zero answers today');
  assert.equal(p0.summary.today.correct, 0);
  assert.equal(p0.summary.accuracy, null);
  // Can start tests immediately for every scope type that has content.
  const s1 = await startSession(u.client, { scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 10 });
  assert.equal(s1.entryIds.length, 10);
  const s2 = await startSession(u.client, { scopeType: 'group', libraryId: 'topics', groupId: 'topic-07', mode: 'zh-en', plannedCount: 20 });
  assert.equal(s2.entryIds.length, 20);
  const s3 = await startSession(u.client, { scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'spelling', plannedCount: 'all' });
  assert.equal(s3.entryIds.length, 19);
  // Completing a round without any answers is allowed (no daily minimum enforced).
  const done = await completeSession(u.client, s1.id);
  assert.equal(done.status, 200, done.text);
  assert.equal(done.body.session.correct, 0);
  assert.equal(done.body.session.total, 0);
  // Still zero answers today; a new test can still start.
  const after = await getProgress(u.client);
  assert.equal(after.summary.today.answered, 0);
  assert.equal(after.summary.testsCompleted, 1);
  const s4 = await startSession(u.client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'mixed', plannedCount: 10 });
  assert.equal(s4.entryIds.length, 10);
  // No "must practise today" style fields in any of the responses.
  for (const body of [p0, after, s1, done.body.session]) {
    const text = JSON.stringify(body);
    assert.ok(!/practice.?today|practised.?today|required|requirement|canStart|locked|streak/i.test(text.replace(/correctStreak/g, '')), 'no gating/streak fields in progress or sessions');
  }
  // Starting a mistakes re-test with no mistakes returns NO_MISTAKES (not a daily-practice error).
  const mistakes = await u.client.post('/api/sessions', { scopeType: 'mistakes', mode: 'en-zh', plannedCount: 'all' });
  assert.equal(mistakes.status, 409, mistakes.text);
  assert.equal(mistakes.body.error.code, 'NO_MISTAKES');
  assert.equal((await getMistakes(u.client)).length, 0);
});