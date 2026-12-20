#!/usr/bin/env node
// HARNESS-02: self-test of the safety guards that keep QA off ket_words and the
// user's ports. Run directly or as part of run-mysql-harness.mjs.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertSafeTestDbName,
  assertSafeApiPort,
  backendEnv,
  readConfig,
  ROOT_DIR,
  ENV_FILE,
} from '../lib/config.mjs';

const failures = [];
let checks = 0;

function check(name, fn) {
  checks += 1;
  try {
    fn();
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
}

function expectThrows(name, fn, pattern) {
  check(name, () => {
    let threw = false;
    let message = '';
    try {
      fn();
    } catch (error) {
      threw = true;
      message = error.message;
    }
    if (!threw) throw new Error('expected an error but none was thrown');
    if (pattern && !pattern.test(message)) throw new Error(`error message did not match ${pattern}: ${message}`);
  });
}

export function runGuardChecks() {
  const before = { failures: failures.length, checks };
  for (const ok of ['ket_words_test', 'ket_words_test_ci', 'ket_words_test_a1']) {
    check(`db name accepted: ${ok}`, () => assertSafeTestDbName(ok));
  }
  for (const bad of ['ket_words', 'mysql', 'information_schema', 'performance_schema', 'sys', 'ket_words_prod', '', 'ket_words_test; DROP DATABASE ket_words', 'KET_WORDS_TEST']) {
    expectThrows(`db name rejected: ${JSON.stringify(bad)}`, () => assertSafeTestDbName(bad), /SAFETY/);
  }
  for (const port of [3100, 3101, 3199, '3101']) {
    check(`port accepted: ${port}`, () => assertSafeApiPort(port));
  }
  for (const port of [5173, 5174, 3001, 3002, 3306, 80, 0, 'abc', 3200]) {
    expectThrows(`port rejected: ${JSON.stringify(port)}`, () => assertSafeApiPort(port), /SAFETY/);
  }
  const cfg = readConfig();
  const env = backendEnv(cfg);
  check('backendEnv points every DB variable at the test DB', () => {
    for (const key of ['DB_NAME', 'DB_DATABASE', 'MYSQL_DATABASE', 'QA_DB_NAME']) {
      if (env[key] !== cfg.db.name) throw new Error(`${key}=${env[key]} (expected ${cfg.db.name})`);
    }
    if (cfg.db.name !== 'ket_words_test' && !/^ket_words_test_/.test(cfg.db.name)) throw new Error(`unexpected test DB ${cfg.db.name}`);
    if (!env.DATABASE_URL || !env.DATABASE_URL.endsWith(`/${cfg.db.name}`)) throw new Error(`DATABASE_URL does not target the test DB: ${env.DATABASE_URL}`);
    for (const key of ['DB_NAME', 'DB_DATABASE', 'MYSQL_DATABASE', 'DATABASE_URL']) {
      if (String(env[key]).includes('ket_words') && !String(env[key]).includes('ket_words_test')) {
        throw new Error(`${key} targets the protected database: ${env[key]}`);
      }
    }
  });
  check('backendEnv runs the API on the QA port and NODE_ENV=test', () => {
    if (env.PORT !== String(cfg.api.port)) throw new Error(`PORT=${env.PORT}`);
    if (!/^http:\/\/127\.0\.0\.1:31\d\d$/.test(cfg.api.baseUrl)) throw new Error(`baseUrl=${cfg.api.baseUrl}`);
    if (env.NODE_ENV !== 'test') throw new Error(`NODE_ENV=${env.NODE_ENV}`);
    if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET is shorter than the backend minimum (32 chars)');
  });
  // qa/.env.test must never be committed.
  const git = spawnSync('git', ['check-ignore', '-q', 'qa/.env.test'], { cwd: ROOT_DIR, windowsHide: true });
  if (git.error || git.status === null) {
    // git unavailable: fall back to a manual .gitignore check
    check('qa/.env.test is git-ignored', () => {
      const text = fs.readFileSync(path.join(ROOT_DIR, 'qa', '.gitignore'), 'utf8');
      if (!/^\.env\.test$/m.test(text)) throw new Error('qa/.gitignore does not list .env.test');
    });
  } else {
    check('qa/.env.test is git-ignored', () => {
      if (git.status !== 0) throw new Error('git says qa/.env.test is NOT ignored');
    });
  }
  return {
    ok: failures.length === before.failures,
    checks: checks - before.checks,
    failures: failures.slice(before.failures),
    envFilePresent: ENV_FILE ? true : false,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = runGuardChecks();
  for (const failure of result.failures) console.error(`FAIL ${failure}`);
  if (result.ok) console.log(`GUARDS PASS (${result.checks} checks)`);
  else {
    console.error(`GUARDS FAIL (${result.failures.length} of ${result.checks} checks failed)`);
    process.exitCode = 1;
  }
}