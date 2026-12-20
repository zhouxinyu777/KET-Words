#!/usr/bin/env node
// Prepare the isolated QA database: drop/recreate ket_words_test, run the
// backend's own migrate + seed commands against it, verify counts, and prove
// that the protected `ket_words` database was not touched.
//
// Usage:
//   node qa/tools/reset-test-db.mjs            # drop + recreate, migrate, seed
//   node qa/tools/reset-test-db.mjs --reseed   # keep DB, migrate + seed again (idempotency)
//   node qa/tools/reset-test-db.mjs --json
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from '../lib/config.mjs';
import { snapshotProtectedDb, diffSnapshots, recreateTestDatabase } from '../lib/mysql.mjs';
import { runBackendStep } from '../lib/backend.mjs';
import { collectDbState, assertSeedCounts } from '../lib/verify.mjs';

/**
 * Reset (or reseed) the QA test DB and verify it.
 * @returns {Promise<{ok:boolean, steps:Array, state:any, errors:string[], protectedUnchanged:boolean, protectedBefore:any}>}
 */
export async function resetTestDatabase({ cfg = readConfig(), reseed = false, logFile = null, progress = () => {} } = {}) {
  const errors = [];
  const steps = [];
  const protectedBefore = snapshotProtectedDb(cfg);
  progress(`protected database ket_words before: ${protectedBefore.exists ? `exists (${Object.keys(protectedBefore.tables).length} tables)` : 'absent'}`);

  if (!reseed) {
    const name = recreateTestDatabase(cfg);
    progress(`recreated database ${name} (dropped if it existed)`);
  } else {
    progress(`reseed mode: keeping existing database ${cfg.db.name}`);
  }

  for (const stepName of ['migrate', 'seed']) {
    const result = await runBackendStep(stepName, { cfg, logFile });
    const ok = result.code === 0 && !result.timedOut;
    steps.push({
      step: stepName,
      command: result.command,
      ok,
      exitCode: result.code,
      durationMs: result.durationMs,
      outputTail: (result.stdout || '').trim().split(/\r?\n/).slice(-4).join('\n'),
      errorTail: (result.stderr || '').trim().split(/\r?\n/).slice(-6).join('\n'),
    });
    progress(`${stepName}: ${result.command} -> exit ${result.code} (${result.durationMs}ms) ${ok ? 'OK' : 'FAILED'}`);
    if (!ok) {
      errors.push(`backend step "${stepName}" failed (exit ${result.code}${result.timedOut ? ', timed out' : ''}): ${result.stderr?.trim().split(/\r?\n/).slice(-3).join(' | ')}`);
      break;
    }
  }

  const protectedAfter = snapshotProtectedDb(cfg);
  const protectedDiff = diffSnapshots(protectedBefore, protectedAfter);
  const protectedUnchanged = protectedDiff.length === 0;
  if (!protectedUnchanged) {
    errors.push(`SAFETY VIOLATION: protected database ket_words changed during QA DB preparation: ${protectedDiff.join('; ')}`);
  } else {
    progress('protected database ket_words unchanged: OK');
  }

  const state = collectDbState(cfg);
  if (errors.length === 0) {
    const countErrors = assertSeedCounts(state);
    errors.push(...countErrors);
    if (countErrors.length === 0) {
      progress(
        `counts: libraries=${state.counts.libraries}, groups=${state.counts.groups} ` +
          `(${JSON.stringify(state.groupsByBank)}), entries=${state.counts.entries} (${JSON.stringify(state.entriesByBank)})`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    steps,
    state,
    errors,
    protectedUnchanged,
    protectedBefore,
    protectedAfter,
    reseed,
    logFile,
  };
}

function parseArgs(argv) {
  const args = { reseed: false, json: false };
  for (const a of argv) {
    if (a === '--reseed') args.reseed = true;
    else if (a === '--json') args.json = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
  if (args.help) {
    console.log('Usage: node qa/tools/reset-test-db.mjs [--reseed] [--json]');
    process.exit(0);
  }
  const cfg = readConfig();
  const result = await resetTestDatabase({
    cfg,
    reseed: args.reseed,
    progress: args.json ? () => {} : (m) => console.log(`[reset-test-db] ${m}`),
  });
  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const step of result.steps) {
      if (step.errorTail) console.error(`--- ${step.step} stderr tail ---\n${step.errorTail}`);
    }
    for (const error of result.errors) console.error(`ERROR ${error}`);
    console.log(result.ok ? `RESET PASS (${cfg.db.name} ready; ket_words untouched)` : 'RESET FAIL');
  }
  process.exitCode = result.ok ? 0 : 1;
}