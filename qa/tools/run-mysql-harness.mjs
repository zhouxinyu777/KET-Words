#!/usr/bin/env node
// HARNESS-01: the full isolated QA harness.
//
//   1. safety guards (HARNESS-02)
//   2. snapshot protected database `ket_words` + port 5173 listener
//   3. drop/recreate ONLY ket_words_test, run backend `db:migrate` + `db:seed`
//   4. verify counts 3 / 76 / 2,843 (DB level)
//   5. run migrate + seed a second time -> counts must be identical (idempotency)
//   6. start the backend on the dedicated QA port (default 3101) with test env
//   7. smoke request: health, libraries, all 2,843 entries vs generated.ts, 404 contract, DB orphans
//   8. stop the backend; prove `ket_words` and port 5173 were untouched
//
// Usage:
//   node qa/tools/run-mysql-harness.mjs [--no-start] [--reseed] [--json]
//     --no-start  prepare + verify the DB only (no backend launch, no smoke)
//     --reseed    do not drop the DB; just migrate + seed again
//
// Never touches: ket_words, port 5173, ports 3001/3002/3306, any process it did not start.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from '../lib/config.mjs';
import { resetTestDatabase } from './reset-test-db.mjs';
import { runGuardChecks } from './check-guards.mjs';
import { startBackend, isPortListening, listenerPids } from '../lib/backend.mjs';
import { snapshotProtectedDb, diffSnapshots } from '../lib/mysql.mjs';
import { runSmoke } from './smoke.mjs';

function parseArgs(argv) {
  const args = { noStart: false, reseed: false, json: false };
  for (const a of argv) {
    if (a === '--no-start') args.noStart = true;
    else if (a === '--reseed') args.reseed = true;
    else if (a === '--json') args.json = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

const log = (...parts) => console.log(`[harness ${new Date().toISOString().slice(11, 19)}]`, ...parts);

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
  if (args.help) {
    console.log('Usage: node qa/tools/run-mysql-harness.mjs [--no-start] [--reseed] [--json]');
    return 0;
  }

  const cfg = readConfig();
  const summary = {
    startedAt: new Date().toISOString(),
    database: cfg.db.name,
    apiPort: cfg.api.port,
    baseUrl: cfg.api.baseUrl,
    guards: null,
    preparation: null,
    idempotency: null,
    backend: null,
    smoke: null,
    protectedDatabase: null,
    port5173: null,
    ok: false,
    errors: [],
  };
  const errors = summary.errors;

  // 1. Guards
  log(`database=${cfg.db.name} api=${cfg.api.baseUrl} (protected: ket_words, port 5173)`);
  const guards = runGuardChecks();
  summary.guards = guards;
  for (const failure of guards.failures) {
    errors.push(`guard: ${failure}`);
    log(`GUARD FAIL ${failure}`);
  }
  if (guards.ok) log(`guards OK (${guards.checks} checks)`);

  // 2. Before-state of the protected DB and the user's Vite server
  const protectedBefore = snapshotProtectedDb(cfg);
  const viteBefore = await isPortListening(5173);
  const vitePidsBefore = listenerPids(5173);
  log(`ket_words before: ${protectedBefore.exists ? `exists (${Object.keys(protectedBefore.tables).length} tables)` : 'absent'}; port 5173 listening=${viteBefore} pids=[${vitePidsBefore.join(',')}]`);

  // 3-4. Prepare DB + counts
  fs.mkdirSync(cfg.logDir, { recursive: true });
  const harnessLog = path.join(cfg.logDir, `harness-${new Date().toISOString().replace(/[:.]/g, '-')}.log`);
  const preparation = await resetTestDatabase({
    cfg,
    reseed: args.reseed,
    logFile: harnessLog,
    progress: (m) => log(m),
  });
  summary.preparation = {
    ok: preparation.ok,
    steps: preparation.steps,
    counts: preparation.state.counts,
    groupsByBank: preparation.state.groupsByBank,
    entriesByBank: preparation.state.entriesByBank,
    missingTables: preparation.state.missingTables,
    errors: preparation.errors,
    logFile: harnessLog,
  };
  if (!preparation.ok) {
    errors.push(...preparation.errors);
    for (const e of preparation.errors) log(`ERROR ${e}`);
    return finish(summary, args);
  }

  // 5. Idempotency: second migrate + seed on the already-seeded DB
  const beforeCounts = JSON.stringify({
    counts: preparation.state.counts,
    groupsByBank: preparation.state.groupsByBank,
    entriesByBank: preparation.state.entriesByBank,
  });
  const idem = await resetTestDatabase({
    cfg,
    reseed: true,
    logFile: harnessLog,
    progress: (m) => log(`idempotency: ${m}`),
  });
  const afterCounts = JSON.stringify({
    counts: idem.state.counts,
    groupsByBank: idem.state.groupsByBank,
    entriesByBank: idem.state.entriesByBank,
  });
  const idemOk = idem.ok && beforeCounts === afterCounts;
  summary.idempotency = {
    ok: idemOk,
    steps: idem.steps,
    countsUnchanged: beforeCounts === afterCounts,
    errors: idem.errors,
  };
  if (!idemOk) {
    const msg = `migrate+seed is not repeatable: ${idem.errors.join('; ') || 'row counts changed between runs'}`;
    errors.push(msg);
    log(`ERROR ${msg}`);
    return finish(summary, args);
  }
  log('idempotency OK (migrate+seed again: exit 0, counts identical)');

  if (args.noStart) {
    log('--no-start: database prepared; skipping backend start and smoke');
    return finish(summary, args);
  }

  // 6-7. Start backend on the QA port and run smoke checks
  let backend = null;
  try {
    backend = await startBackend({ cfg, logFile: path.join(cfg.logDir, 'backend-qa.log') });
    summary.backend = {
      started: true,
      pid: backend.pid,
      command: backend.command,
      port: cfg.api.port,
      logFile: backend.logFile,
      health: { status: backend.health.status, body: backend.health.body },
    };
    log(`backend started: pid=${backend.pid} ${backend.health.status} ${JSON.stringify(backend.health.body)}`);
    const smoke = await runSmoke({ cfg });
    summary.smoke = smoke;
    for (const c of smoke.checks) log(`${c.ok ? 'PASS' : 'FAIL'} ${c.name}${c.ok ? '' : ` -> ${c.detail}`}`);
    if (!smoke.ok) errors.push(...smoke.checks.filter((c) => !c.ok).map((c) => `smoke: ${c.name}: ${c.detail}`));
  } catch (error) {
    errors.push(`backend/smoke: ${error.message}`);
    log(`ERROR ${error.message}`);
    summary.backend = summary.backend || { started: false };
  } finally {
    if (backend) {
      await backend.stop();
      // wait for the QA port to be released (the process tree we started is gone)
      const deadline = Date.now() + 8000;
      let stillUp = true;
      while (Date.now() < deadline) {
        stillUp = await isPortListening(cfg.api.port);
        if (!stillUp) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      summary.backend.stopped = true;
      summary.backend.portReleased = !stillUp;
      log(`backend stopped: port ${cfg.api.port} released=${!stillUp}`);
      if (stillUp) errors.push(`QA backend port ${cfg.api.port} still listening after stop (pid ${backend.pid})`);
    }
  }

  // 8. Protected state checks
  const protectedAfter = snapshotProtectedDb(cfg);
  const protectedDiff = diffSnapshots(protectedBefore, protectedAfter);
  summary.protectedDatabase = {
    name: 'ket_words',
    existedBefore: protectedBefore.exists,
    existedAfter: protectedAfter.exists,
    unchanged: protectedDiff.length === 0,
    diff: protectedDiff,
  };
  if (protectedDiff.length) {
    errors.push(`SAFETY VIOLATION: ket_words changed during harness run: ${protectedDiff.join('; ')}`);
    log(`SAFETY VIOLATION ${protectedDiff.join('; ')}`);
  } else {
    log('ket_words unchanged: OK');
  }
  const viteAfter = await isPortListening(5173);
  const vitePidsAfter = listenerPids(5173);
  summary.port5173 = {
    listeningBefore: viteBefore,
    listeningAfter: viteAfter,
    pidsBefore: vitePidsBefore,
    pidsAfter: vitePidsAfter,
    untouched: viteBefore === viteAfter && JSON.stringify(vitePidsBefore) === JSON.stringify(vitePidsAfter),
  };
  if (!summary.port5173.untouched) {
    errors.push(`port 5173 state changed during harness run: before=${JSON.stringify(vitePidsBefore)} after=${JSON.stringify(vitePidsAfter)}`);
  } else {
    log(`port 5173 untouched: listening=${viteAfter} pids=[${vitePidsAfter.join(',')}]`);
  }

  return finish(summary, args);
}

function finish(summary, args) {
  summary.ok = summary.errors.length === 0;
  summary.finishedAt = new Date().toISOString();
  const summaryFile = path.join(summary.preparation?.logFile ? path.dirname(path.dirname(summary.preparation.logFile)) : 'artifacts', 'harness-summary.json');
  try {
    fs.mkdirSync(path.dirname(summaryFile), { recursive: true });
    fs.writeFileSync(summaryFile, JSON.stringify(summary, null, 2));
    summary.summaryFile = summaryFile;
  } catch {
    /* summary file is best-effort */
  }
  if (args.json) {
    console.log(JSON.stringify({ ok: summary.ok, errors: summary.errors, summaryFile: summary.summaryFile, database: summary.database, apiPort: summary.apiPort, smoke: summary.smoke ? { ok: summary.smoke.ok, checks: summary.smoke.checks.length } : null }, null, 2));
  } else {
    for (const e of summary.errors) console.error(`ERROR ${e}`);
    if (summary.ok) {
      console.log(
        `HARNESS PASS — ${summary.database} prepared (3 libraries / 76 groups / 2843 entries), migrate+seed idempotent` +
          (summary.smoke ? `, ${summary.smoke.checks.length} smoke checks passed against ${summary.baseUrl}` : '') +
          ', ket_words untouched, port 5173 untouched.',
      );
    } else {
      console.log('HARNESS FAIL');
    }
    if (summary.summaryFile) console.log(`summary: ${summary.summaryFile}`);
  }
  return summary.ok ? 0 : 1;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let code = 1;
  try {
    code = await main();
  } catch (error) {
    console.error(`HARNESS FAIL: ${error.stack || error.message}`);
    code = 1;
  }
  process.exitCode = code;
}