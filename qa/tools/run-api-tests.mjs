#!/usr/bin/env node
// Run the API/DB acceptance suite (t7) against the real backend + ket_words_test.
//
//   1. guards + snapshot ket_words
//   2. (default) drop/recreate ket_words_test, backend migrate + seed, verify counts
//   3. start the backend on the QA port (default 3101) with test env
//   4. run `node --test` over qa/tests/**/*.test.mjs (serial, one file at a time),
//      passing QA_API_BASE_URL / QA_API_PORT to the tests
//   5. stop the backend, verify ket_words unchanged, exit with the test exit code
//
// Usage:
//   node qa/tools/run-api-tests.mjs [--no-reset] [--filter "<name-pattern>"] [--file <path>]
//   --no-reset   reuse the already-prepared DB (tests must tolerate existing data)
//   --filter     forwarded to `node --test --test-name-pattern=...` (e.g. "^\[AUTH-")
//   --file       run a single test file (repeatable)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readConfig, QA_DIR, ROOT_DIR } from '../lib/config.mjs';
import { runGuardChecks } from './check-guards.mjs';
import { resetTestDatabase } from './reset-test-db.mjs';
import { startBackend, isPortListening } from '../lib/backend.mjs';
import { snapshotProtectedDb, diffSnapshots } from '../lib/mysql.mjs';

function parseArgs(argv) {
  const args = { noReset: false, filter: null, files: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--no-reset') args.noReset = true;
    else if (a === '--filter') args.filter = argv[++i];
    else if (a === '--file') args.files.push(path.resolve(ROOT_DIR, argv[++i]));
    else if (a === '--help' || a === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

function findTests(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...findTests(full));
    else if (entry.isFile() && entry.name.endsWith('.test.mjs')) out.push(full);
  }
  return out.sort();
}

const log = (...parts) => console.log(`[api-tests ${new Date().toISOString().slice(11, 19)}]`, ...parts);

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  if (args.help) {
    console.log('Usage: node qa/tools/run-api-tests.mjs [--no-reset] [--filter "<pattern>"] [--file <path>]');
    return 0;
  }
  const cfg = readConfig();
  const guards = runGuardChecks();
  if (!guards.ok) {
    for (const f of guards.failures) log(`GUARD FAIL ${f}`);
    return 1;
  }
  const protectedBefore = snapshotProtectedDb(cfg);

  if (!args.noReset) {
    log(`preparing ${cfg.db.name}: drop/recreate + migrate + seed + counts`);
    const prep = await resetTestDatabase({ cfg, logFile: path.join(cfg.logDir, 'api-tests-prep.log'), progress: (m) => log(`  ${m}`) });
    if (!prep.ok) {
      for (const e of prep.errors) log(`ERROR ${e}`);
      return 1;
    }
  } else {
    log(`--no-reset: reusing existing ${cfg.db.name}`);
  }

  const tests = args.files.length ? args.files : findTests(path.join(QA_DIR, 'tests'));
  if (tests.length === 0) {
    log('No qa/tests/**/*.test.mjs files found. The API suite is implemented in t7.');
    return 1;
  }

  let backend = null;
  let testCode = 1;
  try {
    backend = await startBackend({ cfg, logFile: path.join(cfg.logDir, 'backend-api-tests.log') });
    log(`backend healthy at ${cfg.api.baseUrl} (pid ${backend.pid}), ${tests.length} test file(s)`);
    const nodeArgs = ['--test', '--test-concurrency=1', '--test-reporter=spec'];
    if (args.filter) nodeArgs.push(`--test-name-pattern=${args.filter}`);
    nodeArgs.push(...tests);
    const child = spawnSync(process.execPath, nodeArgs, {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      windowsHide: true,
      env: {
        ...process.env,
        QA_API_BASE_URL: cfg.api.baseUrl,
        QA_API_PORT: String(cfg.api.port),
        QA_DB_NAME: cfg.db.name,
        NODE_ENV: 'test',
      },
    });
    if (child.error) {
      log(`failed to run tests: ${child.error.message}`);
      testCode = 1;
    } else {
      testCode = child.status ?? 1;
    }
    log(`node --test exited with ${testCode}`);
  } catch (error) {
    log(`ERROR ${error.message}`);
  } finally {
    if (backend) {
      await backend.stop();
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline && (await isPortListening(cfg.api.port))) await new Promise((r) => setTimeout(r, 250));
      log(`backend stopped (pid ${backend.pid})`);
    }
  }

  const protectedAfter = snapshotProtectedDb(cfg);
  const diff = diffSnapshots(protectedBefore, protectedAfter);
  if (diff.length) {
    log(`SAFETY VIOLATION: ket_words changed: ${diff.join('; ')}`);
    return 1;
  }
  log('ket_words unchanged: OK');
  return testCode;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let code = 1;
  try {
    code = await main();
  } catch (error) {
    console.error(error.stack || error.message);
    code = 1;
  }
  process.exitCode = code;
}