// Shared helpers for the QA API suite (t7). Not a test file (runner only picks up
// *.test.mjs). Uses only Node built-ins + qa/lib helpers.
import assert from 'node:assert/strict';
import { readConfig } from '../lib/config.mjs';
import { ApiClient } from '../lib/http.mjs';
import { makeUser, ENTRIES, loadVocab, entriesByGroup, findEntry, sameGlossEntries } from '../lib/fixtures.mjs';
import { queryJson, queryRows, sqlNumber } from '../lib/mysql.mjs';

export const BASE_URL = process.env.QA_API_BASE_URL || readConfig().api.baseUrl;
export const DB_NAME = process.env.QA_DB_NAME || readConfig().db.name;
export const CONFIG = readConfig();

export const USER_KEYS = ['autoPlayAudio', 'createdAt', 'defaultMode', 'id', 'username'];
export const ANSWER_KEYS = ['correct', 'correctAnswer', 'entryId', 'mistakeActive', 'mode', 'progress'];
export const ANSWER_PROGRESS_KEYS = ['correct', 'correctStreak', 'entryId', 'lastAnsweredAt', 'learned', 'seen', 'status', 'wrong'];
export const SESSION_KEYS = ['completedAt', 'correct', 'entryIds', 'groupId', 'id', 'libraryId', 'mode', 'plannedCount', 'scopeId', 'scopeType', 'startedAt', 'status', 'total'];
export const PROGRESS_ENTRY_KEYS = ['correct', 'correctStreak', 'entryId', 'lastAnsweredAt', 'learned', 'seen', 'status', 'wrong'];
export const SUMMARY_KEYS = ['accuracy', 'activeMistakes', 'correctAnswers', 'learned', 'learning', 'new', 'practised', 'testsCompleted', 'today', 'totalAnswers', 'totalEntries'];
export const MISTAKE_KEYS = ['entry', 'entryId', 'firstMistakenAt', 'lastMistakenAt', 'mistakeCount', 'progress'];
export const MISTAKE_PROGRESS_KEYS = ['correct', 'correctStreak', 'learned', 'seen', 'wrong'];

export const sortedKeys = (obj) => Object.keys(obj).sort();

export function newClient(label = 'client', baseUrl = BASE_URL) {
  return new ApiClient(baseUrl, { label });
}

/** Register a unique user and return the authenticated client + credentials. */
let userCounter = 0;
export async function registerUser(prefix = 'u') {
  userCounter += 1;
  const client = newClient(`${prefix}-${userCounter}`);
  const fixture = makeUser(prefix);
  const res = await client.post('/api/auth/register', fixture);
  assert.equal(res.status, 201, `register failed: ${res.status} ${res.text}`);
  assert.ok(res.body?.user?.id, `register response missing user: ${res.text}`);
  return {
    client,
    user: res.body.user,
    userId: res.body.user.id,
    fixture,
    username: fixture.username,
    password: fixture.password,
    registerResponse: res,
  };
}

/** Login with a fresh client and return it. */
export async function loginClient(identifier, password, baseUrl = BASE_URL, label = 'login') {
  const client = newClient(label, baseUrl);
  const res = await client.post('/api/auth/login', { identifier, password });
  assert.equal(res.status, 200, `login failed: ${res.status} ${res.text}`);
  return { client, response: res, user: res.body.user };
}

/** The app's gloss text: pos.join('/') + ' ' + clue (or clue only when no POS). */
export function glossOf(entry) {
  return entry.pos.length ? `${entry.pos.join('/')} ${entry.clue}` : entry.clue;
}

/** A response that must be accepted for this entry/mode. */
export function correctText(entry, mode) {
  if (mode === 'en-zh') return glossOf(entry);
  if (mode === 'zh-en' || mode === 'spelling') return entry.term;
  throw new Error(`bad mode ${mode}`);
}

/** A response that must be rejected for this entry/mode. */
export function wrongText(entry, mode) {
  if (mode === 'en-zh') return 'zzz 这不是任何一个释义';
  return 'zzzzqqq';
}

/** Raw answer request (no assertion). */
export function postAnswer(client, body) {
  return client.post('/api/answers', body);
}

/** Record an answer and assert the 200 contract shape; returns the body. */
export async function answer(client, { entryId, mode, answer, sessionId }) {
  const payload = { entryId, mode, answer };
  if (sessionId !== undefined) payload.sessionId = sessionId;
  const res = await client.post('/api/answers', payload);
  assert.equal(res.status, 200, `answer ${mode} ${entryId} "${answer}" failed: ${res.status} ${res.text}`);
  const body = res.body;
  assert.deepEqual(sortedKeys(body), ANSWER_KEYS, 'answer response keys');
  assert.deepEqual(sortedKeys(body.progress), ANSWER_PROGRESS_KEYS, 'answer progress keys');
  assert.equal(body.entryId, entryId);
  assert.equal(body.mode, mode);
  return body;
}

export async function answerCorrect(client, entry, mode, sessionId) {
  return answer(client, { entryId: entry.id, mode, answer: correctText(entry, mode), sessionId });
}

export async function answerWrong(client, entry, mode, sessionId) {
  const body = await answer(client, { entryId: entry.id, mode, answer: wrongText(entry, mode), sessionId });
  assert.equal(body.correct, false, `wrong answer accepted for ${entry.id} in ${mode}`);
  return body;
}

/** Start a session and assert the 201 contract shape; returns session. */
export async function startSession(client, body) {
  const res = await client.post('/api/sessions', body);
  assert.equal(res.status, 201, `start session ${JSON.stringify(body)} failed: ${res.status} ${res.text}`);
  const session = res.body?.session;
  assert.ok(session, `no session in response: ${res.text}`);
  assert.deepEqual(sortedKeys(session), SESSION_KEYS, 'session JSON keys');
  return session;
}

export async function getProgress(client) {
  const res = await client.get('/api/progress');
  assert.equal(res.status, 200, `GET /api/progress failed: ${res.status} ${res.text}`);
  assert.deepEqual(sortedKeys(res.body), ['dailyStats', 'entries', 'modeStats', 'sessions', 'summary'], 'progress response keys');
  assert.deepEqual(sortedKeys(res.body.summary), SUMMARY_KEYS, 'progress summary keys');
  return res.body;
}

export async function getMistakes(client) {
  const res = await client.get('/api/mistakes');
  assert.equal(res.status, 200, `GET /api/mistakes failed: ${res.status} ${res.text}`);
  assert.deepEqual(sortedKeys(res.body), ['mistakes'], 'mistakes response keys');
  assert.ok(Array.isArray(res.body.mistakes), 'mistakes must be an array');
  return res.body.mistakes;
}

export async function getSessions(client, query = '') {
  const res = await client.get(`/api/sessions${query}`);
  assert.equal(res.status, 200, `GET /api/sessions${query} failed: ${res.status} ${res.text}`);
  assert.deepEqual(sortedKeys(res.body), ['sessions'], 'sessions response keys');
  assert.ok(Array.isArray(res.body.sessions), 'sessions must be an array');
  return res.body.sessions;
}

export async function completeSession(client, sessionId) {
  const res = await client.post(`/api/sessions/${sessionId}/complete`);
  return res;
}

/** UTC date (YYYY-MM-DD) from an ISO timestamp or now. */
export function utcDate(value = new Date()) {
  return new Date(value).toISOString().slice(0, 10);
}

/** Recursively collect key paths of a JSON value. */
export function walkKeys(value, prefix = '') {
  const out = [];
  if (Array.isArray(value)) {
    value.forEach((item, index) => out.push(...walkKeys(item, `${prefix}[${index}]`)));
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const path = prefix ? `${prefix}.${key}` : key;
      out.push({ key, path });
      out.push(...walkKeys(child, path));
    }
  }
  return out;
}

/** SQL string literal (QA test DB only). */
export function lit(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

/** All rows of a user-owned table for one user, as JSON-safe objects. */
function userRows(table, userId, columns) {
  const json = columns.map((c) => `'${c}', \`${c}\``).join(', ');
  return queryJson(
    `SELECT JSON_OBJECT(${json}) AS x FROM \`${table}\` WHERE user_id = ${lit(userId)} ORDER BY 1`,
    { database: DB_NAME },
  );
}

export function userRow(userId) {
  return queryJson(
    `SELECT JSON_OBJECT('id', id, 'username', username, 'password_hash', password_hash, 'auto_play_audio', auto_play_audio, 'default_mode', default_mode, 'created_at', created_at) AS x FROM users WHERE id = ${lit(userId)}`,
    { database: DB_NAME },
  )[0];
}

export function userRowByUsername(username) {
  return queryJson(
    `SELECT JSON_OBJECT('id', id, 'username', username, 'password_hash', password_hash, 'auto_play_audio', auto_play_audio, 'default_mode', default_mode) AS x FROM users WHERE username = ${lit(username)}`,
    { database: DB_NAME },
  )[0];
}

export function progressRow(userId, entryId) {
  return queryJson(
    `SELECT JSON_OBJECT('user_id', user_id, 'entry_id', entry_id, 'learned', learned, 'correct_streak', correct_streak, 'seen_count', seen_count, 'correct_count', correct_count, 'wrong_count', wrong_count, 'last_answered_at', last_answered_at, 'learned_at', learned_at) AS x FROM user_entry_progress WHERE user_id = ${lit(userId)} AND entry_id = ${lit(entryId)}`,
    { database: DB_NAME },
  )[0];
}

export function mistakeRow(userId, entryId) {
  return queryJson(
    `SELECT JSON_OBJECT('user_id', user_id, 'entry_id', entry_id, 'active', active, 'mistakes_correct_streak', mistakes_correct_streak, 'mistake_count', mistake_count, 'first_mistaken_at', first_mistaken_at, 'last_mistaken_at', last_mistaken_at, 'resolved_at', resolved_at) AS x FROM user_mistakes WHERE user_id = ${lit(userId)} AND entry_id = ${lit(entryId)}`,
    { database: DB_NAME },
  )[0];
}

/** Snapshot of user data rows (excludes auth_sessions, which legitimately change on login/logout). */
export function snapshotUserData(userId) {
  const { authSessions, ...data } = snapshotUserState(userId);
  return data;
}

/** Full row-level snapshot of everything owned by a user (for "nothing changed" checks). */
export function snapshotUserState(userId) {
  const user = userRow(userId);
  return {
    users: user ? [user] : [],
    progress: userRows('user_entry_progress', userId, ['entry_id', 'learned', 'correct_streak', 'seen_count', 'correct_count', 'wrong_count', 'last_answered_at', 'learned_at']),
    mistakes: userRows('user_mistakes', userId, ['entry_id', 'active', 'mistakes_correct_streak', 'mistake_count', 'first_mistaken_at', 'last_mistaken_at', 'resolved_at']),
    modeStats: userRows('user_mode_stats', userId, ['library_id', 'mode', 'correct_count', 'total_count']),
    dailyStats: userRows('user_daily_stats', userId, ['stat_date', 'answered_count', 'correct_count']),
    sessions: queryJson(
      `SELECT JSON_OBJECT('id', id, 'user_id', user_id, 'library_id', library_id, 'scope_type', scope_type, 'group_id', group_id, 'mode', mode, 'planned_count', planned_count, 'entry_ids', entry_ids, 'status', status, 'answered_count', answered_count, 'correct_count', correct_count, 'started_at', started_at, 'completed_at', completed_at) AS x FROM test_sessions WHERE user_id = ${lit(userId)} ORDER BY 1`,
      { database: DB_NAME },
    ),
    sessionAnswers: userRows('test_session_answers', userId, ['session_id', 'entry_id', 'mode', 'correct', 'answered_at']),
    authSessions: userRows('auth_sessions', userId, ['id', 'expires_at']),
  };
}

export function countRows(table, where = '') {
  return sqlNumber(`SELECT COUNT(*) FROM \`${table}\` ${where}`, { database: DB_NAME });
}

export function toggleSetting(client, autoPlayAudio) {
  return client.patch('/api/auth/settings', { autoPlayAudio });
}

/** Get an entry fixture straight from generated.ts. */
export async function entry(id) {
  return findEntry(id);
}

export { ENTRIES, loadVocab, entriesByGroup, sameGlossEntries };