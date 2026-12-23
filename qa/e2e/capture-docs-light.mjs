#!/usr/bin/env node
// Refresh the light-theme documentation screenshots against the current app on
// the isolated QA backend. Uses the same harness as the Playwright acceptance
// suite; never touches ket_words or port 5173.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_BASE, launchBrowser, runCase } from './lib/e2e.mjs';
import { startBackend } from '../lib/backend.mjs';
import { readConfig } from '../lib/config.mjs';
import { databaseExists } from '../lib/mysql.mjs';
import { ENTRIES, answerCorrect, answerWrong } from '../tests/helpers.mjs';

const OUT_DIR = path.resolve('docs/screenshots');

async function setLight(page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('ket-words:theme', 'light');
    } catch {
      /* ignore */
    }
  });
}

async function open(page, hashPath, heading) {
  await page.goto(`${APP_BASE}/#${hashPath}`, { waitUntil: 'networkidle', timeout: 20_000 });
  if (heading) await page.getByRole('heading', { level: 1, name: heading }).waitFor({ timeout: 15_000 });
}

async function shot(page, name, { fullPage = false } = {}) {
  const file = path.join(OUT_DIR, name);
  await page.screenshot({ path: file, fullPage, animations: 'disabled' });
  console.log(`[docs-light] wrote ${path.relative('.', file)}`);
}

async function seedProgress(user) {
  await answerCorrect(user.client, ENTRIES.abroad, 'en-zh');
  await answerCorrect(user.client, ENTRIES.abroad, 'en-zh');
  await answerCorrect(user.client, ENTRIES.able, 'en-zh');
  await answerWrong(user.client, ENTRIES.above, 'en-zh');
}

const docsCase = {
  id: 'DOCS-LIGHT',
  title: 'refresh light-theme documentation screenshots',
  tag: 'docs',
  auth: true,
  prepare: seedProgress,
  async run(t) {
    // --- Desktop, signed in ---
    const page = t.page;
    await setLight(page);
    await open(page, '/', 'Test your KET words.');
    await shot(page, 'home-light.png');

    await page.getByRole('button', { name: /^Account menu:/ }).click();
    await page.locator('#account-panel').waitFor({ timeout: 5_000 });
    await shot(page, 'account-default-mode-light.png');
    await page.keyboard.press('Escape');

    await open(page, '/progress', 'Progress');
    await shot(page, 'progress-light.png', { fullPage: true });

    await open(page, '/roots/prefixes', 'Prefixes');
    await page.locator('.launcher').waitFor({ timeout: 10_000 });
    await shot(page, 'launcher-light.png');

    await open(page, '/test/units/unit-01/spelling?count=10');
    await page.locator('.question-mark').waitFor({ timeout: 15_000 });
    await page.locator('#spelling-answer').fill('zzzzqqq');
    await page.locator('#spelling-answer').press('Enter');
    await page.locator('.feedback').waitFor({ timeout: 15_000 });
    await shot(page, 'quiz-feedback-wrong-light.png');

    // --- Signed-out auth pages ---
    for (const [hashPath, heading, file] of [
      ['/login', 'Welcome back.', 'login-light.png'],
      ['/register', 'Create your account.', 'register-light.png'],
    ]) {
      const authPage = await t.openPage({ auth: 'none', label: `docs-${file}`, viewport: 'desktop' });
      await setLight(authPage);
      await open(authPage, hashPath, heading);
      await shot(authPage, file);
    }

    // --- Mobile, signed in ---
    const mobile = await t.openPage({ auth: t.user, label: 'docs-mobile', viewport: 'mobile' });
    await setLight(mobile);
    await open(mobile, '/', 'Test your KET words.');
    await shot(mobile, 'mobile-home-light.png', { fullPage: true });

    await open(mobile, '/progress', 'Progress');
    await shot(mobile, 'mobile-progress-light.png', { fullPage: true });

    await open(mobile, '/test/units/unit-01/en-zh?count=10');
    await mobile.locator('.question-mark').waitFor({ timeout: 15_000 });
    await shot(mobile, 'mobile-quiz-light.png');
  },
};

async function health() {
  for (let i = 0; i < 2; i += 1) {
    try {
      const res = await fetch(`${APP_BASE}/api/health`);
      if (res.ok) return true;
    } catch {
      /* retry */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

async function main() {
  const cfg = readConfig();
  if (!databaseExists(cfg.db.name, cfg)) {
    throw new Error('Missing QA test DB; run ".\qa\qa.cmd db-reset" first.');
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  let backend = null;
  if (!(await health())) {
    backend = await startBackend({ cfg, logFile: path.join(cfg.logDir, 'backend-docs-light.log'), timeoutMs: 60_000 });
    console.log(`[docs-light] started QA backend pid ${backend.pid}`);
  }
  const browser = await launchBrowser();
  try {
    const result = await runCase(docsCase, 'desktop', browser, { shotDir: OUT_DIR });
    if (result.status !== 'PASS') {
      console.error(JSON.stringify(result, null, 2));
      throw new Error(`docs screenshot capture failed: ${result.exception || result.checks.filter((c) => !c.ok).map((c) => c.name).join(', ')}`);
    }
    console.log('[docs-light] capture case passed');
  } finally {
    await browser.close();
    if (backend) await backend.stop();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}
