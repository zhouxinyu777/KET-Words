// API robustness and error-handling verification (plan: API-01).
import test from 'node:test';
import assert from 'node:assert/strict';
import { allEntries } from '../lib/fixtures.mjs';
import { collectDbState, orphanChecks } from '../lib/verify.mjs';
import {
  CONFIG, newClient, registerUser, answerCorrect, getProgress, snapshotUserState, countRows, lit, ENTRIES,
} from './helpers.mjs';

const LEAK_RE = /at [^\n]*\.(ts|js):\d+|SQL syntax|ER_[A-Z_]+|mysql2|node_modules|JWT_SECRET|\bstack\b/i;

function assertErrorEnvelope(res, label) {
  assert.ok(res.status >= 400 && res.status < 500, `${label}: expected 4xx, got ${res.status} ${res.text.slice(0, 160)}`);
  assert.match(res.headers.get('content-type') || '', /application\/json/, `${label}: JSON error content-type`);
  assert.match(res.headers.get('cache-control') || '', /no-store/, `${label}: no-store on errors`);
  assert.ok(res.body && typeof res.body === 'object', `${label}: JSON body`);
  assert.ok(res.body.error && typeof res.body.error.code === 'string' && typeof res.body.error.message === 'string', `${label}: error envelope: ${res.text.slice(0, 160)}`);
  assert.ok(!LEAK_RE.test(res.text), `${label}: no stack/SQL/secret leakage: ${res.text.slice(0, 200)}`);
  assert.ok(!/password_hash|passwordHash/.test(res.text), `${label}: no password hash leakage`);
}

test('[API-01] malformed/oversized/wrong-type/unknown-field bodies are rejected with the uniform JSON envelope; no 5xx, no leaks', async () => {
  const u = await registerUser('robust');
  const anon = newClient('robust-anon');
  const before = snapshotUserState(u.userId);
  const dbBefore = collectDbState(CONFIG);
  const usersBefore = dbBefore.counts.users;

  // --- malformed JSON -> 400 INVALID_JSON ---
  for (const [label, path] of [['register', '/api/auth/register'], ['login', '/api/auth/login']]) {
    const res = await anon.request('POST', path, { rawBody: '{"username": "abc"', headers: { 'Content-Type': 'application/json' } });
    assert.equal(res.status, 400, `${label}: ${res.status} ${res.text}`);
    assert.equal(res.body?.error?.code, 'INVALID_JSON', `${label}: ${res.text}`);
    assertErrorEnvelope(res, `${label} malformed JSON`);
  }
  for (const path of ['/api/answers', '/api/sessions']) {
    const res = await u.client.request('POST', path, { rawBody: '{"broken"', headers: { 'Content-Type': 'application/json' } });
    assert.equal(res.status, 400, `${path}: ${res.status} ${res.text}`);
    assert.equal(res.body?.error?.code, 'INVALID_JSON', `${path}: ${res.text}`);
    assertErrorEnvelope(res, `${path} malformed JSON`);
  }

  // --- non-object JSON bodies -> 400 (VALIDATION_ERROR / INVALID_REQUEST), no 5xx ---
  const shapes = ['[]', '"a string"', '123', 'true', 'null'];
  for (const raw of shapes) {
    for (const [client, method, path] of [[anon, 'POST', '/api/auth/login'], [anon, 'POST', '/api/auth/register'], [u.client, 'POST', '/api/answers'], [u.client, 'POST', '/api/sessions'], [u.client, 'PATCH', '/api/auth/settings']]) {
      const res = await client.request(method, path, { rawBody: raw, headers: { 'Content-Type': 'application/json' } });
      assert.equal(res.status, 400, `${method} ${path} body ${raw}: ${res.status} ${res.text.slice(0, 120)}`);
      assert.ok(['VALIDATION_ERROR', 'INVALID_REQUEST', 'INVALID_JSON'].includes(res.body?.error?.code), `${method} ${path} body ${raw}: ${res.text.slice(0, 120)}`);
      assertErrorEnvelope(res, `${method} ${path} non-object body ${raw}`);
    }
  }

  // --- oversized body -> 413 PAYLOAD_TOO_LARGE ---
  const huge = JSON.stringify({ username: 'a'.repeat(120_000), password: 'Abcdefgh1' });
  let res = await anon.request('POST', '/api/auth/register', { rawBody: huge, headers: { 'Content-Type': 'application/json' } });
  assert.equal(res.status, 413, `oversized register: ${res.status} ${res.text.slice(0, 160)}`);
  assert.equal(res.body?.error?.code, 'PAYLOAD_TOO_LARGE');
  assertErrorEnvelope(res, 'oversized register');
  const hugeAnswer = JSON.stringify({ entryId: ENTRIES.abroad.id, mode: 'zh-en', answer: 'a'.repeat(120_000) });
  res = await u.client.request('POST', '/api/answers', { rawBody: hugeAnswer, headers: { 'Content-Type': 'application/json' } });
  assert.equal(res.status, 413, `oversized answer: ${res.status} ${res.text.slice(0, 160)}`);
  assert.equal(res.body?.error?.code, 'PAYLOAD_TOO_LARGE');

  // --- JSON body without a JSON content type is not parsed -> 400, not 500 ---
  res = await anon.request('POST', '/api/auth/login', { rawBody: JSON.stringify({ identifier: 'x', password: 'Abcdefgh1' }), headers: { 'Content-Type': 'text/plain' } });
  assert.equal(res.status, 400, `text/plain body: ${res.status} ${res.text}`);
  assertErrorEnvelope(res, 'text/plain body');

  // --- unknown fields rejected (400 VALIDATION_ERROR, details name the field) ---
  const unknownFieldCases = [
    [anon, '/api/auth/register', { username: 'qa_extra_1', password: 'Abcdefgh1', admin: true }, 'admin'],
    [u.client, '/api/auth/settings', { autoPlayAudio: true, admin: true }, 'admin'],
    [u.client, '/api/answers', { entryId: ENTRIES.abroad.id, mode: 'zh-en', answer: 'abroad', admin: true }, 'admin'],
    [u.client, '/api/sessions', { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10, admin: true }, 'admin'],
  ];
  for (const [client, path, body, field] of unknownFieldCases) {
    res = await client.request(path === '/api/auth/settings' ? 'PATCH' : 'POST', path, { body });
    assert.equal(res.status, 400, `${path} unknown field: ${res.status} ${res.text}`);
    assert.equal(res.body?.error?.code, 'VALIDATION_ERROR', `${path}: ${res.text}`);
    assert.ok(res.body.error.details.some((d) => d.field === field), `${path}: details should name ${field}: ${JSON.stringify(res.body.error.details)}`);
    assertErrorEnvelope(res, `${path} unknown field`);
  }

  // --- wrong types for known fields ---
  const wrongTypeCases = [
    ['POST', '/api/answers', { entryId: 123, mode: 'zh-en', answer: 'abroad' }],
    ['POST', '/api/answers', { entryId: ENTRIES.abroad.id, mode: 'zh-en', answer: 'abroad', sessionId: {} }],
    ['POST', '/api/answers', { entryId: null, mode: 'zh-en', answer: ['abroad'] }],
    ['POST', '/api/sessions', { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: { n: 10 } }],
    ['POST', '/api/sessions', { scopeType: 'group', libraryId: ['units'], groupId: 123, mode: 'en-zh', plannedCount: 10 }],
    ['PATCH', '/api/auth/settings', { autoPlayAudio: { value: true } }],
  ];
  for (const [method, path, body] of wrongTypeCases) {
    res = await u.client.request(method, path, { body });
    assert.equal(res.status, 400, `${method} ${path} ${JSON.stringify(body)}: ${res.status} ${res.text}`);
    assert.equal(res.body?.error?.code, 'VALIDATION_ERROR', `${res.text}`);
    assertErrorEnvelope(res, `${method} ${path} wrong type`);
  }

  // --- unknown routes and unsupported methods: JSON 4xx, never HTML/5xx ---
  const byId = new Map((await allEntries()).map((e) => [e.id, e]));
  const routeCases = [
    ['GET', '/api/nope', null],
    ['GET', '/api/libraries/units/extra', null],
    ['GET', '/api/auth/register', null],
    ['POST', '/api/libraries', {}],
    ['DELETE', '/api/progress', null],
    ['PUT', '/api/auth/me', {}],
    ['PATCH', '/api/libraries', {}],
    ['GET', '/api/answers', null],
    ['POST', '/api/qa-unknown', {}],
  ];
  for (const [method, path, body] of routeCases) {
    const client = method === 'GET' && path.startsWith('/api/libraries') ? anon : u.client;
    const res = await client.request(method, path, body ? { body } : {});
    assert.ok([404, 405].includes(res.status), `${method} ${path}: expected 404/405, got ${res.status} ${res.text.slice(0, 120)}`);
    assert.match(res.headers.get('content-type') || '', /application\/json/, `${method} ${path}: JSON error (not HTML)`);
    assert.ok(res.body?.error?.code, `${method} ${path}: error envelope`);
    assert.ok(!LEAK_RE.test(res.text), `${method} ${path}: no leakage`);
  }

  // --- malformed URL encoding -> documented 400 INVALID_REQUEST JSON ---
  res = await anon.get('/api/libraries/%E0%A4%A');
  assert.equal(res.status, 400, `malformed URL: ${res.status} ${res.text.slice(0, 160)}`);
  assert.equal(res.body?.error?.code, 'INVALID_REQUEST', `malformed URL: ${res.text.slice(0, 160)}`);
  assertErrorEnvelope(res, 'malformed URL');

  // --- SQL-injection-shaped inputs are data, not SQL; no leaks, nothing changed ---
  const sqli = [
    [anon, 'POST', '/api/auth/login', { identifier: `' OR 1=1 -- `, password: `' OR '1'='1` }, 401, 'INVALID_CREDENTIALS'],
    [anon, 'POST', '/api/auth/login', { identifier: 'qa_alice', password: `x' OR '1'='1' -- ` }, 401, 'INVALID_CREDENTIALS'],
    [anon, 'POST', '/api/auth/register', { username: `a' OR '1'='1`, password: 'Abcdefgh1' }, 400, 'VALIDATION_ERROR'],
    [u.client, 'POST', '/api/answers', { entryId: `units:unit-01:abroad' OR '1'='1`, mode: 'zh-en', answer: 'abroad' }, 404, 'ENTRY_NOT_FOUND'],
    [u.client, 'POST', '/api/answers', { entryId: ENTRIES.abroad.id, mode: 'zh-en', answer: 'abroad', sessionId: `' OR 1=1 -- ` }, 404, 'SESSION_NOT_FOUND'],
    [u.client, 'POST', '/api/sessions', { scopeType: 'group', libraryId: 'units', groupId: `unit-01' OR '1'='1`, mode: 'en-zh', plannedCount: 10 }, 404, 'GROUP_NOT_FOUND'],
    [u.client, 'POST', '/api/sessions', { scopeType: 'group', libraryId: `units' OR '1'='1`, groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 }, 404, 'LIBRARY_NOT_FOUND'],
  ];
  for (const [client, method, path, body, status, code] of sqli) {
    res = await client.request(method, path, { body });
    assert.equal(res.status, status, `sqli ${path} ${JSON.stringify(body)}: ${res.status} ${res.text.slice(0, 160)}`);
    assert.equal(res.body?.error?.code, code, `${res.text.slice(0, 160)}`);
    assertErrorEnvelope(res, `sqli ${path}`);
    assert.ok(!/syntax|ER_|SQL/i.test(res.body.error.message), `sqli ${path}: no SQL error in message: ${res.body.error.message}`);
  }

  // --- nothing was written by any rejected request ---
  assert.deepEqual(snapshotUserState(u.userId), before, 'authenticated user state unchanged after all rejected requests');
  const dbAfter = collectDbState(CONFIG);
  assert.equal(dbAfter.counts.users, usersBefore, 'no user rows created by rejected registrations');
  assert.equal(dbAfter.counts.entries, 2843);
  assert.equal(dbAfter.counts.libraries, 3);
  assert.equal(dbAfter.counts.groups, 76);
  assert.equal(countRows('test_sessions', `WHERE user_id = ${lit(u.userId)}`), 0, 'no sessions created');
  assert.equal(afterOrphans(), 0, 'no invariant violations after robustness requests');

  // --- Cache-Control: no-store on success and error responses ---
  res = await u.client.get('/api/progress');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') || '', /no-store/);
  res = await u.client.get('/api/nope');
  assert.equal(res.status, 404);
  assert.match(res.headers.get('cache-control') || '', /no-store/);
  // Healthy state still works after the abuse.
  const ok = await answerCorrect(u.client, byId.get('units:unit-01:abroad'), 'zh-en');
  assert.equal(ok.correct, true);
  assert.equal((await getProgress(u.client)).summary.totalAnswers, 1);
});

function afterOrphans() {
  // R26 learned-but-active mistakes are a valid state reported separately
  // (learnedActiveMistakeCount), never part of orphanChecks(); every remaining
  // orphan/invariant count must be zero.
  return Object.values(orphanChecks(CONFIG)).reduce((a, b) => a + b, 0);
}