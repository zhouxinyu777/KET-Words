// Auth & user management verification (plan: AUTH-01..AUTH-10, AUTH-12).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ApiClient } from '../lib/http.mjs';
import { makeUser } from '../lib/fixtures.mjs';
import {
  BASE_URL, CONFIG, DB_NAME, newClient, registerUser, loginClient, answer, answerCorrect, answerWrong,
  getProgress, getMistakes, getSessions, startSession, snapshotUserState, userRowByEmail, userRow,
  progressRow, mistakeRow, toggleSetting, countRows, lit, ENTRIES, sortedKeys, USER_KEYS, walkKeys,
} from './helpers.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BCRYPT_RE = /^\$2[abxy]\$10\$[./A-Za-z0-9]{53}$/;

function sessionCookie(res) {
  const sc = res.setCookies.find((c) => c.startsWith('ket_session='));
  assert.ok(sc, `expected a ket_session Set-Cookie, got: ${JSON.stringify(res.setCookies)}`);
  return sc;
}

function cookieValue(res) {
  const sc = sessionCookie(res);
  return sc.split(';')[0].slice('ket_session='.length);
}

test('[AUTH-01] register: 201 {user}, safe user JSON, cookie flags, DB row with bcrypt hash', async () => {
  const fixture = makeUser('auth01');
  const client = newClient('auth01');
  const res = await client.post('/api/auth/register', fixture);
  assert.equal(res.status, 201, res.text);
  assert.deepEqual(sortedKeys(res.body), ['user']);
  const user = res.body.user;
  assert.deepEqual(sortedKeys(user), USER_KEYS, 'user JSON keys exact');
  assert.match(user.id, UUID_RE);
  assert.equal(user.username, fixture.username);
  assert.equal(user.email, fixture.email.toLowerCase());
  assert.equal(user.autoPlayAudio, false);
  assert.equal(user.defaultMode, 'en-zh', 'new accounts start with the en-zh default test mode (migration 002 default)');
  assert.match(user.createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.ok(!/password_hash|passwordHash/i.test(res.text), 'no hash in register response');

  const sc = sessionCookie(res);
  assert.match(sc, /;\s*HttpOnly/i);
  assert.match(sc, /SameSite=Lax/i);
  assert.match(sc, /Path=\//i);
  const maxAge = Number((sc.match(/Max-Age=(\d+)/i) || [])[1]);
  assert.ok(Number.isInteger(maxAge) && maxAge > 0, `Max-Age present and positive: ${sc}`);
  assert.doesNotMatch(sc, /;\s*Secure/i, 'COOKIE_SECURE=false in QA env means no Secure flag over HTTP');
  assert.equal(cookieValue(res).split('.').length, 3, 'cookie value is a JWT');

  const me = await client.get('/api/auth/me');
  assert.equal(me.status, 200);
  assert.deepEqual(me.body.user, user);

  const dbUser = userRowByEmail(fixture.email);
  assert.ok(dbUser, 'user row exists');
  assert.equal(dbUser.id, user.id);
  assert.equal(dbUser.username, fixture.username);
  assert.equal(dbUser.email, fixture.email.toLowerCase());
  assert.match(dbUser.password_hash, BCRYPT_RE, 'bcrypt hash ($2b$10$, 60 chars)');
  assert.notEqual(dbUser.password_hash, fixture.password);
  assert.equal(Number(dbUser.auto_play_audio), 0);
  assert.equal(dbUser.default_mode, 'en-zh', 'users.default_mode holds the en-zh default');
  assert.equal(countRows('users', `WHERE email = ${lit(fixture.email)}`), 1);
  assert.equal(countRows('auth_sessions', `WHERE user_id = ${lit(user.id)}`), 1);
});

test('[AUTH-02] duplicate email/username rejected case-insensitively (409), no second row', async () => {
  const u = await registerUser('dup');
  const c = newClient('dup-attempt');
  // same email, different case + unique username
  const attemptEmail = makeUser('dupE');
  let res = await c.post('/api/auth/register', { ...attemptEmail, email: u.email.toUpperCase() });
  assert.equal(res.status, 409, res.text);
  assert.equal(res.body.error.code, 'EMAIL_TAKEN');
  // same username, different case + unique email
  res = await c.post('/api/auth/register', { username: u.username.toUpperCase(), email: makeUser('dupU').email, password: u.password });
  assert.equal(res.status, 409, res.text);
  assert.equal(res.body.error.code, 'USERNAME_TAKEN');
  // same username lower-case (original fixture is lower-case already) + unique email
  res = await c.post('/api/auth/register', { username: u.username.toLowerCase(), email: makeUser('dupL').email, password: u.password });
  assert.equal(res.status, 409, res.text);
  assert.equal(res.body.error.code, 'USERNAME_TAKEN');
  // still exactly one row for the email and username
  assert.equal(countRows('users', `WHERE LOWER(email) = ${lit(u.email.toLowerCase())}`), 1);
  assert.equal(countRows('users', `WHERE LOWER(username) = ${lit(u.username.toLowerCase())}`), 1);
  // original account still logs in with its password
  const login = await loginClient(u.username, u.password);
  assert.equal(login.user.id, u.userId);
});

test('[AUTH-03] register/login validation: 400 VALIDATION_ERROR, details, no user created, no 5xx', async () => {
  const c = newClient('val');
  const cases = [];
  const add = (label, mutate, field) => {
    const fixture = makeUser('val');
    const body = { username: fixture.username, email: fixture.email, password: fixture.password };
    mutate(body);
    cases.push({ label, body, field, email: fixture.email });
  };
  add('missing username', (b) => delete b.username, 'username');
  add('missing email', (b) => delete b.email, 'email');
  add('missing password', (b) => delete b.password, 'password');
  add('username too short', (b) => { b.username = 'ab'; }, 'username');
  add('username too long', (b) => { b.username = 'a'.repeat(33); }, 'username');
  add('username with space', (b) => { b.username = 'bad name!'; }, 'username');
  add('username leading hyphen', (b) => { b.username = '-abc'; }, 'username');
  add('invalid email', (b) => { b.email = 'not-an-email'; }, 'email');
  add('email without dot in domain', (b) => { b.email = 'a@b'; }, 'email');
  add('password all whitespace', (b) => { b.password = '        '; }, 'password');
  add('password wrong type', (b) => { b.password = 12345678; }, 'password');
  add('email wrong type', (b) => { b.email = ['x']; }, 'email');
  add('username wrong type', (b) => { b.username = true; }, 'username');
  add('unknown extra field', (b) => { b.role = 'admin'; }, 'role');

  for (const kase of cases) {
    const res = await c.post('/api/auth/register', kase.body);
    assert.equal(res.status, 400, `${kase.label}: status ${res.status} ${res.text}`);
    assert.equal(res.body?.error?.code, 'VALIDATION_ERROR', `${kase.label}: ${res.text}`);
    assert.equal(typeof res.body.error.message, 'string');
    assert.ok(Array.isArray(res.body.error.details), `${kase.label}: details array`);
    assert.ok(res.body.error.details.some((d) => d.field === kase.field), `${kase.label}: details should name ${kase.field}, got ${JSON.stringify(res.body.error.details)}`);
    assert.ok(!/at .*\.(ts|js):\d+/.test(res.text), 'no stack trace');
    if (!['invalid email', 'email without dot in domain', 'email wrong type'].includes(kase.label)) {
      assert.equal(countRows('users', `WHERE email = ${lit(kase.email.toLowerCase())}`), 0, `${kase.label}: no user row created`);
    }
  }

  // Passwords may be any non-empty length: one character and more than the
  // old 72-byte bcrypt cap are both accepted and usable for login.
  for (const [prefix, password] of [['short', 'x'], ['long', 'A'.repeat(100)]]) {
    const fixture = makeUser(prefix);
    const client = newClient(`pw-${prefix}`);
    const res = await client.post('/api/auth/register', { ...fixture, password });
    assert.equal(res.status, 201, `${prefix} password register: ${res.status} ${res.text}`);
    const row = userRowByEmail(fixture.email);
    assert.ok(row, `${prefix} password user row exists`);
    if (Buffer.byteLength(password, 'utf8') > 72) {
      assert.match(row.password_hash, /^bcrypt-sha256\$/, 'long passwords use the bcrypt-sha256 prehash marker');
    } else {
      assert.match(row.password_hash, BCRYPT_RE, 'short passwords keep the legacy bcrypt hash format');
    }
    const login = await loginClient(fixture.email, password, BASE_URL, `pw-${prefix}-login`);
    assert.equal(login.user.id, res.body.user.id, `${prefix} password login uses the same account`);
  }

  // Non-object JSON bodies.
  for (const raw of ['[]', '"hello"', '123', 'null']) {
    const res = await c.request('POST', '/api/auth/register', { rawBody: raw, headers: { 'Content-Type': 'application/json' } });
    assert.equal(res.status, 400, `non-object body ${raw}: ${res.status} ${res.text}`);
    assert.ok(['VALIDATION_ERROR', 'INVALID_REQUEST', 'INVALID_JSON'].includes(res.body?.error?.code), `${raw}: ${res.text}`);
  }
  // Malformed JSON.
  const malformed = await c.request('POST', '/api/auth/register', { rawBody: '{"username": "abc"', headers: { 'Content-Type': 'application/json' } });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.body?.error?.code, 'INVALID_JSON');

  // Login validation.
  for (const body of [{}, { identifier: 'someone' }, { password: 'Abcdefgh1' }, { identifier: 123, password: 'Abcdefgh1' }, { identifier: 'x', password: '' }, { identifier: 'x', password: 'Abcdefgh1', extra: true }]) {
    const res = await c.post('/api/auth/login', body);
    assert.equal(res.status, 400, `login ${JSON.stringify(body)}: ${res.status} ${res.text}`);
    assert.equal(res.body?.error?.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(res.body.error.details));
  }
});

test('[AUTH-04] login (email or username, case-insensitive) / me / logout lifecycle', async () => {
  const u = await registerUser('life');
  // login with email
  const byEmail = await loginClient(u.email, u.password);
  assert.deepEqual(byEmail.user, u.user);
  assert.equal(byEmail.response.status, 200);
  sessionCookie(byEmail.response);
  // login with username (uppercase + surrounding spaces are normalised)
  const byName = await loginClient(`  ${u.username.toUpperCase()}  `, u.password);
  assert.equal(byName.user.id, u.userId);
  // login with upper-case email
  const byEmailUpper = await loginClient(u.email.toUpperCase(), u.password);
  assert.equal(byEmailUpper.user.id, u.userId);
  assert.notEqual(cookieValue(byEmailUpper.response), cookieValue(u.registerResponse), 'each login gets an independent session token');
  assert.ok(!/password_hash/i.test(byName.response.text));

  for (const c of [u.client, byEmail.client, byName.client]) {
    const me = await c.get('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.id, u.userId);
  }

  // logout
  const out = await byEmail.client.post('/api/auth/logout');
  assert.equal(out.status, 200, out.text);
  assert.deepEqual(out.body, { ok: true });
  const clearing = out.setCookies.find((s) => s.startsWith('ket_session='));
  if (clearing) assert.match(clearing, /Max-Age=0|Expires=Thu, 01 Jan 1970/i, `logout clears cookie: ${clearing}`);
  const meAfter = await byEmail.client.get('/api/auth/me');
  assert.equal(meAfter.status, 401);
  assert.equal(meAfter.body.error.code, 'UNAUTHENTICATED');
  // other sessions survive logout of one session
  assert.equal((await byName.client.get('/api/auth/me')).status, 200);
  assert.equal((await u.client.get('/api/auth/me')).status, 200);
  // logging in again works
  const again = await loginClient(u.email, u.password);
  assert.equal(again.response.status, 200);
  assert.equal((await again.client.get('/api/auth/me')).status, 200);
});

test('[AUTH-05] wrong credentials: uniform 401 INVALID_CREDENTIALS, no cookie, no SQL errors', async () => {
  const u = await registerUser('cred');
  const attempts = [
    { identifier: u.email, password: 'WrongPassword!1' },
    { identifier: `nobody-${Date.now()}@ketwords.test`, password: u.password },
    { identifier: `nobody_${Date.now()}`, password: u.password },
    { identifier: u.username, password: u.password.toUpperCase() },
    { identifier: `' OR 1=1 -- `, password: `' OR '1'='1` },
    { identifier: u.username, password: `' OR '1'='1` },
  ];
  const results = [];
  for (const body of attempts) {
    const c = newClient('cred-attempt');
    const res = await c.post('/api/auth/login', body);
    assert.equal(res.status, 401, `${JSON.stringify(body)}: ${res.status} ${res.text}`);
    assert.equal(res.body?.error?.code, 'INVALID_CREDENTIALS');
    assert.equal(typeof res.body.error.message, 'string');
    assert.equal(c.cookies.size, 0, 'no session cookie on failed login');
    assert.ok(!/syntax|SQL|ER_|mysql/i.test(res.body.error.message), 'no SQL details leaked');
    results.push(res.body.error.message);
  }
  for (const message of results) assert.equal(message, results[0], 'all credential failures share one message (no user enumeration)');
  // account still works with the correct credentials
  const ok = await loginClient(u.username, u.password);
  assert.equal(ok.user.id, u.userId);
});

test('[AUTH-06] protected endpoints: 401 UNAUTHENTICATED for missing/garbage/tampered/forged/alg-none cookies', async () => {
  const u = await registerUser('prot');
  const realToken = u.client.cookies.get('ket_session');
  assert.ok(realToken);

  const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const forgedHead = b64url({ alg: 'HS256', typ: 'JWT' });
  const forgedBody = b64url({ sub: u.userId, sid: crypto.randomUUID(), iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 });
  const forged = `${forgedHead}.${forgedBody}.${crypto.createHmac('sha256', 'definitely-the-wrong-secret').update(`${forgedHead}.${forgedBody}`).digest('base64url')}`;
  const [h, p, s] = realToken.split('.');
  const tampered = `${h}.${p}.${s.slice(0, -1)}${s.endsWith('A') ? 'B' : 'A'}`;
  const algNone = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ sub: u.userId, sid: crypto.randomUUID(), exp: Math.floor(Date.now() / 1000) + 3600 })}.`;
  const tokens = [undefined, 'not-a-jwt', 'abc.def.ghi', tampered, forged, algNone];
  const labels = ['no cookie', 'garbage', '3-part garbage', 'tampered signature', 'forged wrong secret', 'alg none'];

  const endpoints = [
    { method: 'GET', path: '/api/auth/me' },
    { method: 'PATCH', path: '/api/auth/settings', body: { autoPlayAudio: true } },
    { method: 'PATCH', path: '/api/auth/settings', body: { defaultMode: 'zh-en' } },
    { method: 'POST', path: '/api/auth/change-password', body: { currentPassword: 'Whatever123', newPassword: 'WhateverNew123' } },
    { method: 'POST', path: '/api/answers', body: { entryId: ENTRIES.abroad.id, mode: 'en-zh', answer: 'adv 在国外；到国外' } },
    { method: 'GET', path: '/api/progress' },
    { method: 'GET', path: '/api/mistakes' },
    { method: 'GET', path: '/api/sessions' },
    { method: 'POST', path: '/api/sessions', body: { scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 10 } },
    { method: 'POST', path: `/api/sessions/${crypto.randomUUID()}/complete` },
  ];

  for (let i = 0; i < tokens.length; i += 1) {
    const client = newClient(`prot-${labels[i]}`);
    if (tokens[i] !== undefined) client.cookies.set('ket_session', tokens[i]);
    for (const ep of endpoints) {
      const res = await client.request(ep.method, ep.path, ep.body ? { body: ep.body } : {});
      assert.equal(res.status, 401, `${labels[i]} ${ep.method} ${ep.path}: expected 401, got ${res.status} ${res.text.slice(0, 160)}`);
      assert.equal(res.body?.error?.code, 'UNAUTHENTICATED', `${labels[i]} ${ep.method} ${ep.path}: ${res.text.slice(0, 160)}`);
      assert.ok(!('user' in res.body) && !('entries' in res.body) && !('mistakes' in res.body) && !('sessions' in res.body), 'no data leaked on 401');
    }
  }
  // logout without a valid cookie: idempotent logout (200) or 401, never 5xx
  const anon = newClient('anon-logout');
  const logout = await anon.post('/api/auth/logout');
  assert.ok([200, 401].includes(logout.status), `logout without cookie: ${logout.status} ${logout.text}`);
  if (logout.status === 200) assert.deepEqual(logout.body, { ok: true });
  // the real session is still fine
  assert.equal((await u.client.get('/api/auth/me')).status, 200);
});

test('[AUTH-07] passwords stored as bcrypt only; plaintext and hash never appear in responses or logs', async () => {
  const marker = `Zq7!${Math.random().toString(36).slice(2, 10)}Aa9`;
  const fixture = makeUser('hash');
  fixture.password = marker;
  const client = newClient('hash');
  const reg = await client.post('/api/auth/register', fixture);
  assert.equal(reg.status, 201, reg.text);
  const userId = reg.body.user.id;
  const dbUser = userRow(userId);
  assert.match(dbUser.password_hash, BCRYPT_RE);
  assert.equal(dbUser.password_hash.length, 60);
  assert.notEqual(dbUser.password_hash, marker);
  assert.ok(!dbUser.password_hash.includes(marker));
  assert.equal(countRows('users', `WHERE password_hash = ${lit(marker)}`), 0);
  const hash = dbUser.password_hash;

  // Collect responses across the API.
  const login = await loginClient(fixture.email, marker);
  const bodies = [reg.body, login.response.body];
  bodies.push((await client.get('/api/auth/me')).body);
  bodies.push((await toggleSetting(client, true)).body);
  bodies.push(await answerCorrect(client, ENTRIES.abroad, 'en-zh'));
  bodies.push(await answerWrong(client, ENTRIES.able, 'spelling'));
  bodies.push(await getProgress(client));
  bodies.push(await getMistakes(client));
  const session = await startSession(client, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  bodies.push((await client.get('/api/sessions')).body);
  bodies.push((await client.post(`/api/sessions/${session.id}/complete`)).body);
  for (const body of bodies) {
    const text = JSON.stringify(body);
    assert.ok(!text.includes(marker), 'plaintext password must never be in an API response');
    assert.ok(!text.includes(hash), 'password hash must never be in an API response');
    assert.ok(!walkKeys(body).some((k) => /password_hash|passwordHash/i.test(k.key)), 'no password hash key in responses');
  }
  // Backend log file, if present, must not contain the plaintext or hash either.
  const logFile = path.join(CONFIG.logDir, 'backend-api-tests.log');
  if (fs.existsSync(logFile)) {
    const log = fs.readFileSync(logFile, 'utf8');
    assert.ok(!log.includes(marker), 'plaintext password must not be logged');
    assert.ok(!log.includes(hash), 'password hash must not be logged');
  }
});

test('[AUTH-08] session cookie flags and JWT payload shape', async () => {
  const u = await registerUser('flags');
  const sc = sessionCookie(u.registerResponse);
  assert.match(sc, /^ket_session=/);
  assert.match(sc, /HttpOnly/i);
  assert.match(sc, /SameSite=Lax/i);
  assert.match(sc, /Path=\//i);
  assert.match(sc, /Max-Age=\d+/i);
  assert.doesNotMatch(sc, /;\s*Secure/i, 'COOKIE_SECURE=false in QA env');
  const token = cookieValue(u.registerResponse);
  const [header, payload] = token.split('.');
  const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  const head = decode(header);
  assert.equal(head.alg, 'HS256');
  const claims = decode(payload);
  assert.equal(claims.sub, u.userId);
  assert.equal(typeof claims.sid, 'string');
  assert.ok(claims.exp > claims.iat, 'exp after iat');
  assert.ok(!('password' in claims) && !('email' in claims) && !('password_hash' in claims), 'JWT claims minimal');
  // Independent logins get different sid/token and both remain valid.
  const second = await loginClient(u.email, u.password);
  const token2 = cookieValue(second.response);
  assert.notEqual(token2, token);
  assert.notEqual(decode(token2.split('.')[1]).sid, claims.sid);
  assert.equal((await u.client.get('/api/auth/me')).status, 200);
  assert.equal((await second.client.get('/api/auth/me')).status, 200);
  // Token never appears in a JSON body
  const me = await u.client.get('/api/auth/me');
  assert.ok(!me.text.includes(token));
});

test('[AUTH-09] logout revokes the session server-side (old cookie replay -> 401); other sessions survive', async () => {
  const u = await registerUser('revoke');
  const tokenA = u.client.cookies.get('ket_session');
  const second = await loginClient(u.email, u.password);
  const tokenB = second.client.cookies.get('ket_session');
  assert.equal(countRows('auth_sessions', `WHERE user_id = ${lit(u.userId)}`), 2);

  const out = await u.client.post('/api/auth/logout');
  assert.equal(out.status, 200, out.text);
  assert.deepEqual(out.body, { ok: true });
  // server-side auth session row for A is gone; B's remains
  assert.equal(countRows('auth_sessions', `WHERE user_id = ${lit(u.userId)}`), 1);
  // replay the old cookie manually
  const replay = newClient('replay');
  replay.cookies.set('ket_session', tokenA);
  for (const ep of [
    { method: 'GET', path: '/api/auth/me' },
    { method: 'PATCH', path: '/api/auth/settings', body: { autoPlayAudio: true } },
    { method: 'PATCH', path: '/api/auth/settings', body: { defaultMode: 'spelling' } },
    { method: 'POST', path: '/api/answers', body: { entryId: ENTRIES.abroad.id, mode: 'en-zh', answer: 'adv 在国外；到国外' } },
    { method: 'GET', path: '/api/progress' },
  ]) {
    const res = await replay.request(ep.method, ep.path, ep.body ? { body: ep.body } : {});
    assert.equal(res.status, 401, `replayed logged-out cookie on ${ep.method} ${ep.path}: ${res.status}`);
    assert.equal(res.body?.error?.code, 'UNAUTHENTICATED');
  }
  assert.equal(countRows('user_entry_progress', `WHERE user_id = ${lit(u.userId)}`), 0, 'replayed cookie wrote nothing');
  // B still works
  assert.equal((await second.client.get('/api/auth/me')).status, 200);
  assert.equal((await second.client.get('/api/auth/me')).body.user.id, u.userId);
  // A's logout did not clear B's cookie
  assert.equal(second.client.cookies.get('ket_session'), tokenB);
  // old client jar has no cookie left and is unauthorized
  assert.equal(u.client.cookies.get('ket_session'), undefined);
  assert.equal((await u.client.get('/api/auth/me')).status, 401);
});

test('[AUTH-10] user isolation: Bob cannot read or mutate Alice\'s progress, mistakes, sessions, settings', async () => {
  const alice = await registerUser('alice');
  const bob = await registerUser('bob');
  const A = alice.client;
  const B = bob.client;
  await answerWrong(A, ENTRIES.abroad, 'en-zh');
  await answerCorrect(A, ENTRIES.able, 'en-zh');
  await answerCorrect(A, ENTRIES.able, 'zh-en');
  assert.equal((await toggleSetting(A, true)).status, 200);
  const aliceSession = await startSession(A, { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  const aliceProgressBefore = await getProgress(A);
  const aliceStateBefore = snapshotUserState(alice.userId);
  const bobStateBefore = snapshotUserState(bob.userId);

  // Bob's reads see only Bob.
  const me = await B.get('/api/auth/me');
  assert.equal(me.body.user.id, bob.userId);
  assert.equal(me.body.user.autoPlayAudio, false);
  const progress = await getProgress(B);
  assert.deepEqual(progress.entries, {});
  assert.deepEqual(progress.sessions, []);
  assert.equal(progress.summary.totalAnswers, 0);
  assert.equal(progress.summary.testsCompleted, 0);
  assert.equal(progress.summary.activeMistakes, 0);
  assert.equal(progress.summary.accuracy, null);
  assert.deepEqual(progress.dailyStats, []);
  assert.deepEqual(await getMistakes(B), []);
  assert.deepEqual(await getSessions(B), []);
  // Query-string identity overrides are ignored.
  assert.deepEqual((await B.get(`/api/mistakes?userId=${alice.userId}`)).body.mistakes, []);
  assert.deepEqual((await B.get(`/api/progress?userId=${alice.userId}`)).body.entries, {});
  assert.ok(!(await getSessions(B, `?userId=${alice.userId}`)).some((s) => s.id === aliceSession.id));

  // Bob's mutations against Alice's session are rejected.
  let res = await B.post(`/api/sessions/${aliceSession.id}/complete`);
  assert.equal(res.status, 404, res.text);
  assert.equal(res.body.error.code, 'SESSION_NOT_FOUND');
  res = await B.post('/api/answers', { entryId: ENTRIES.abroad.id, mode: 'en-zh', answer: 'adv 在国外；到国外', sessionId: aliceSession.id });
  assert.equal(res.status, 404, res.text);
  assert.equal(res.body.error.code, 'SESSION_NOT_FOUND');
  // Client-supplied identity fields are rejected as unknown fields.
  res = await B.post('/api/answers', { entryId: ENTRIES.abroad.id, mode: 'en-zh', answer: 'zzz', userId: alice.userId });
  assert.equal(res.status, 400, res.text);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  res = await B.patch('/api/auth/settings', { autoPlayAudio: false, userId: alice.userId });
  assert.equal(res.status, 400, res.text);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  res = await B.post('/api/sessions', { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10, userId: alice.userId });
  assert.equal(res.status, 400, res.text);

  // Nothing changed for Bob, and Alice's rows are untouched.
  assert.deepEqual(snapshotUserState(bob.userId), bobStateBefore, 'Bob state unchanged by rejected attempts');
  assert.deepEqual(snapshotUserState(alice.userId), aliceStateBefore, 'Alice state unchanged by Bob attempts');
  assert.deepEqual(await getProgress(A), aliceProgressBefore);
  assert.equal((await A.get('/api/auth/me')).body.user.autoPlayAudio, true);
  assert.equal((await getMistakes(A)).length, 1);
  assert.equal((await getSessions(A)).length, 1);
  // Complete Alice's session as Alice still works.
  res = await A.post(`/api/sessions/${aliceSession.id}/complete`);
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.session.status, 'completed');
});

test('[AUTH-12] settings: autoPlayAudio boolean validation + persistence; change-password revokes other sessions', async () => {
  const u = await registerUser('settings');
  const A = u.client;
  const me0 = await A.get('/api/auth/me');
  assert.deepEqual(sortedKeys(me0.body.user), USER_KEYS);
  assert.equal(me0.body.user.autoPlayAudio, false);
  assert.equal(me0.body.user.defaultMode, 'en-zh');

  // Persist true, then false.
  let res = await toggleSetting(A, true);
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(sortedKeys(res.body), ['user']);
  assert.equal(res.body.user.autoPlayAudio, true);
  assert.equal((await A.get('/api/auth/me')).body.user.autoPlayAudio, true);
  assert.equal(Number(userRow(u.userId).auto_play_audio), 1);
  res = await toggleSetting(A, false);
  assert.equal(res.status, 200);
  assert.equal(res.body.user.autoPlayAudio, false);
  assert.equal(Number(userRow(u.userId).auto_play_audio), 0);

  // Invalid bodies are rejected and leave the stored value unchanged.
  assert.equal((await toggleSetting(A, true)).status, 200);
  const invalid = [
    [{}, 'body'], // v4 settings contract: at least one of autoPlayAudio/defaultMode is required
    [{ autoPlayAudio: 'yes' }, 'autoPlayAudio'],
    [{ autoPlayAudio: 1 }, 'autoPlayAudio'],
    [{ autoPlayAudio: 0 }, 'autoPlayAudio'],
    [{ autoPlayAudio: null }, 'autoPlayAudio'],
    [{ autoPlayAudio: [true] }, 'autoPlayAudio'],
    [{ autoPlayAudio: false, role: 'admin' }, 'role'],
  ];
  for (const [body, field] of invalid) {
    const r = await A.patch('/api/auth/settings', body);
    assert.equal(r.status, 400, `${JSON.stringify(body)}: ${r.status} ${r.text}`);
    assert.equal(r.body?.error?.code, 'VALIDATION_ERROR');
    assert.ok(r.body.error.details.some((d) => d.field === field), `${JSON.stringify(body)}: details field ${field}, got ${JSON.stringify(r.body.error.details)}`);
  }
  assert.equal((await A.get('/api/auth/me')).body.user.autoPlayAudio, true, 'invalid settings requests did not change the stored value');
  assert.equal(Number(userRow(u.userId).auto_play_audio), 1);

  // change-password: wrong current, weak new, then success.
  const second = await loginClient(u.email, u.password, BASE_URL, 'settings-second');
  const oldHash = userRow(u.userId).password_hash;
  const newPassword = 'NewPassw0rd!2026';
  res = await A.post('/api/auth/change-password', { currentPassword: 'DefinitelyWrong!1', newPassword });
  assert.equal(res.status, 400, res.text);
  assert.equal(res.body.error.code, 'INVALID_CURRENT_PASSWORD');
  res = await A.post('/api/auth/change-password', { currentPassword: u.password, newPassword });
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body, { ok: true });
  // current session stays valid; the other login is revoked
  assert.equal((await A.get('/api/auth/me')).status, 200);
  const revoked = await second.client.get('/api/auth/me');
  assert.equal(revoked.status, 401);
  assert.equal(revoked.body.error.code, 'UNAUTHENTICATED');
  // old password fails, new password works
  res = await newClient('old-pw').post('/api/auth/login', { identifier: u.email, password: u.password });
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'INVALID_CREDENTIALS');
  const fresh = await loginClient(u.email, newPassword);
  assert.equal(fresh.user.id, u.userId);
  // hash changed and remains bcrypt; DB has current session + the new login only
  const newHash = userRow(u.userId).password_hash;
  assert.notEqual(newHash, oldHash);
  assert.match(newHash, BCRYPT_RE);
  assert.equal(countRows('auth_sessions', `WHERE user_id = ${lit(u.userId)}`), 2, 'current session + new login; the other old session was revoked');
  assert.ok(!JSON.stringify(res.body).includes(newHash));
});