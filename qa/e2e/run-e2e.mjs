#!/usr/bin/env node
// Browser/visual acceptance runner (t8).
// Drives system Chrome (headless) against the built app served by the QA backend
// on 127.0.0.1:3101 (never 5173). Use `qa\qa.cmd e2e [-- --filter <substr>]`.
//
// Each case runs in a fresh browser context (and usually a fresh API-registered
// user) at 1440x960 ("desktop") and/or 390x844 ("mobile").
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APP_BASE, SHOTS_DIR, SUMMARY_FILE, VIEWPORTS, launchBrowser, runCase,
} from './lib/e2e.mjs';
import { readConfig } from '../lib/config.mjs';
import { startBackend } from '../lib/backend.mjs';
import { databaseExists, snapshotProtectedDb, diffSnapshots } from '../lib/mysql.mjs';
import { cases as authHomeCases } from './specs/auth-home.mjs';
import { cases as quizCases } from './specs/quiz.mjs';
import { cases as learnedAudioCases } from './specs/learned-mistakes-audio.mjs';
import { cases as sweepCases } from './specs/sweep.mjs';
import { cases as i18nDefaultModeCases } from './specs/i18n-default-mode.mjs';
import { cases as gardenCases } from './specs/garden.mjs';

const ALL_CASES = [
  ...authHomeCases,
  ...quizCases,
  ...learnedAudioCases,
  ...sweepCases,
  ...i18nDefaultModeCases,
  ...gardenCases,
];

function parseArgs(argv) {
  const args = { filter: null, list: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--list') args.list = true;
    else if (a === '--filter') args.filter = argv[++i] || '';
    else if (a.startsWith('--filter=')) args.filter = a.slice('--filter='.length);
    else if (a === '--help' || a === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

async function probeHealth(attempts) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const res = await fetch(`${APP_BASE}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
}

function cleanScreenshots() {
  if (!fs.existsSync(SHOTS_DIR)) return;
  for (const name of fs.readdirSync(SHOTS_DIR)) {
    if (name.endsWith('.png')) fs.rmSync(path.join(SHOTS_DIR, name), { force: true });
  }
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  if (args.help) {
    console.log('Usage: node qa/e2e/run-e2e.mjs [--filter <substring of case id or title>] [--list]');
    console.log('Runs browser QA against the QA backend on 127.0.0.1:3101 (serving dist/). Never touches 5173.');
    return 0;
  }
  if (args.list) {
    for (const c of ALL_CASES) console.log(`${c.id.padEnd(10)} ${c.title} [${(c.viewports || ['desktop']).join(', ')}]`);
    return 0;
  }
  const filter = args.filter ? args.filter.toLowerCase() : null;
  const selected = ALL_CASES.filter((c) => !filter || c.id.toLowerCase().includes(filter) || c.title.toLowerCase().includes(filter));
  if (selected.length === 0) {
    console.error(`No cases match filter "${args.filter}". Try --list.`);
    return 2;
  }
  // Use the QA backend on 3101 if it is already running; otherwise start it ourselves
  // (test env, DB ket_words_test, serves dist/) and stop it afterwards. Never port 5173.
  let health = await probeHealth(2);
  let backendHandle = null;
  if (!health) {
    const cfg = readConfig();
    if (!databaseExists(cfg.db.name, cfg)) {
      console.error(`Database ${cfg.db.name} is missing. Run ".\\qa\\qa.cmd db-reset" first (never use ket_words).`);
      return 1;
    }
    try {
      backendHandle = await startBackend({ cfg, logFile: path.join(cfg.logDir, 'backend-e2e.log'), timeoutMs: 60_000 });
      health = backendHandle.health.body;
      console.log(`[e2e] started QA backend on ${cfg.api.baseUrl} (pid ${backendHandle.pid}, DB ${cfg.db.name})`);
    } catch (error) {
      console.error(`Could not start the QA backend on ${APP_BASE}: ${error.message}`);
      return 1;
    }
  }
  const protectedBefore = snapshotProtectedDb();
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  if (!filter) cleanScreenshots();

  const startedAt = new Date().toISOString();
  console.log(`[e2e] ${APP_BASE} health=${JSON.stringify(health)} · ${selected.length} case(s) · screenshots -> ${SHOTS_DIR}`);
  const browser = await launchBrowser();
  const results = [];
  let safetyOk = true;
  try {
    for (const caseDef of selected) {
      for (const viewportName of caseDef.viewports || ['desktop']) {
        const res = await runCase(caseDef, viewportName, browser, { shotDir: SHOTS_DIR });
        results.push(res);
        const failed = res.checks.filter((c) => !c.ok);
        console.log(
          `${res.status === 'PASS' ? 'PASS' : 'FAIL'} ${res.id} [${viewportName}] ${res.title} — ${res.checks.length} checks, ${res.durationMs}ms` +
            (failed.length ? `\n     ${failed.map((f) => `✗ ${f.name}${f.detail ? ` :: ${f.detail}` : ''}`).join('\n     ')}` : '') +
            (res.exception && failed.length === 0 ? `\n     EXCEPTION ${res.exception}` : ''),
        );
      }
    }
  } finally {
    await browser.close();
    if (backendHandle) {
      await backendHandle.stop();
      console.log('[e2e] stopped the QA backend started by this run');
    }
  }
  const protectedDiff = diffSnapshots(protectedBefore, snapshotProtectedDb());
  if (protectedDiff.length) {
    safetyOk = false;
    console.error(`[e2e] SAFETY VIOLATION: ket_words changed during browser QA: ${protectedDiff.join('; ')}`);
  } else {
    console.log('[e2e] protected ket_words unchanged: OK');
  }
  const finishedAt = new Date().toISOString();
  const failed = results.filter((r) => r.status !== 'PASS');
  const summary = {
    appBase: APP_BASE,
    chrome: process.env.QA_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    viewports: VIEWPORTS,
    startedAt,
    finishedAt,
    filter: args.filter || null,
    protectedDatabaseUnchanged: safetyOk,
    totals: {
      runs: results.length,
      passed: results.length - failed.length,
      failed: failed.length,
      checks: results.reduce((sum, r) => sum + r.checks.length, 0),
      failedChecks: results.reduce((sum, r) => sum + r.checks.filter((c) => !c.ok).length, 0),
      screenshots: results.reduce((sum, r) => sum + r.screenshots.length, 0),
    },
    results,
  };
  fs.writeFileSync(SUMMARY_FILE, JSON.stringify(summary, null, 2));
  console.log(`\n[e2e] ${summary.totals.passed}/${summary.totals.runs} runs passed · ${summary.totals.checks} checks (${summary.totals.failedChecks} failed) · ${summary.totals.screenshots} screenshots`);
  console.log(`[e2e] summary: ${SUMMARY_FILE}`);
  if (failed.length) {
    console.log('[e2e] FAILURES:');
    for (const r of failed) {
      for (const c of r.checks.filter((x) => !x.ok)) console.log(`  - ${r.id} [${r.viewport}] ${c.name} :: ${c.detail}`);
      if (r.exception) console.log(`  - ${r.id} [${r.viewport}] EXCEPTION :: ${r.exception.split('\n')[0]}`);
    }
  }
  return failed.length || !safetyOk ? 1 : 0;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let code = 1;
  try {
    code = await main();
  } catch (error) {
    console.error(`[e2e] runner error: ${error.stack || error.message}`);
    code = 1;
  }
  process.exitCode = code;
}