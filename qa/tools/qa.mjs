#!/usr/bin/env node
// QA command dispatcher used by qa/qa.cmd (and runnable with `node qa/tools/qa.mjs`).
// Maps short commands to the tools in this folder and forwards all arguments.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { QA_DIR, ROOT_DIR } from '../lib/config.mjs';

const COMMANDS = {
  harness: { script: 'run-mysql-harness.mjs', help: 'Full isolated DB prep + idempotency + backend on 3101 + smoke' },
  'db-reset': { script: 'reset-test-db.mjs', help: 'Rebuild ket_words_test (drop, migrate, seed, counts). --reseed keeps it' },
  smoke: { script: 'smoke.mjs', help: 'Smoke-check a running QA backend on 3101' },
  guards: { script: 'check-guards.mjs', help: 'Isolation guard self-test' },
  plan: { script: 'check-plan.mjs', help: 'Validate the traceability matrix and acceptance test plan' },
  'api-tests': { script: 'run-api-tests.mjs', help: 'Run qa/tests/**/*.test.mjs against the real backend (t7)' },
  'start-backend': { script: 'start-backend.mjs', help: 'Start the QA backend on 3101 and keep it running until Ctrl+C' },
  e2e: { script: '../e2e/run-e2e.mjs', help: 'Browser QA (headless Chrome, 1440x960 + 390x844) against the QA backend on 3101 (t8)' },
};

const [cmd, ...rest] = process.argv.slice(2);
if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
  console.log('Usage: qa\\qa.cmd <command> [args...]   (or: node qa/tools/qa.mjs <command> [args...])');
  for (const [name, info] of Object.entries(COMMANDS)) {
    console.log(`  ${name.padEnd(14)} ${info.help}`);
  }
  if (!cmd) process.exitCode = 2;
} else if (!COMMANDS[cmd]) {
  console.error(`Unknown command: ${cmd}. Try: qa\\qa.cmd help`);
  process.exitCode = 2;
} else {
  const script = path.join(QA_DIR, 'tools', COMMANDS[cmd].script);
  const env = { ...process.env };
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
  env[pathKey] = `${path.dirname(process.execPath)}${path.delimiter}${env[pathKey] || ''}`;
  const result = spawnSync(process.execPath, [script, ...rest], { stdio: 'inherit', cwd: ROOT_DIR, env, windowsHide: true });
  if (result.error) {
    console.error(result.error.message);
    process.exitCode = 1;
  } else {
    process.exitCode = result.status ?? 1;
  }
}
