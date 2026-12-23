// Browser QA harness (t8): context factory, instrumentation, error tracking,
// screenshots and per-case checks. Built on playwright-core + system Chrome.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { QA_DIR } from '../../lib/config.mjs';
import { ApiClient } from '../../lib/http.mjs';

export const APP_BASE = (process.env.QA_APP_BASE || 'http://127.0.0.1:3101').replace(/\/+$/, '');
export const CHROME =
  process.env.QA_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
export const SHOTS_DIR = path.join(QA_DIR, 'artifacts', 'screenshots');
export const SUMMARY_FILE = path.join(QA_DIR, 'artifacts', 'e2e-summary.json');
export const VIEWPORTS = {
  desktop: { width: 1440, height: 960 },
  mobile: { width: 390, height: 844 },
};
export const PASSWORD = 'QaPassw0rd!2026';

let userSeq = 0;
export function makeCredentials(tag = 'e2e') {
  userSeq += 1;
  const token = `${Date.now().toString(36).slice(-5)}${userSeq.toString(36)}`;
  const username = `qa_${tag}_${token}`.slice(0, 32);
  return { username, password: PASSWORD };
}

/** Register a fresh user through the real API; returns ApiClient (cookie jar) + credentials. */
export async function createUser(tag = 'e2e', prepare = null) {
  const creds = makeCredentials(tag);
  const client = new ApiClient(APP_BASE, { label: creds.username });
  const res = await client.post('/api/auth/register', creds);
  if (res.status !== 201) throw new Error(`QA could not register ${creds.username}: ${res.status} ${res.text}`);
  const user = { ...creds, id: res.body.user.id, cookie: client.cookies.get('ket_session'), client, registerResponse: res };
  if (prepare) await prepare(user);
  return user;
}

export async function launchBrowser() {
  if (!fs.existsSync(CHROME)) throw new Error(`Chrome not found at ${CHROME}; set QA_CHROME.`);
  return chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
}

/**
 * Init script installed in every QA browser context before page scripts run.
 * Records SpeechSynthesis calls and Web Audio usage; can disable either API.
 */
export function instrumentationScript({ audioMode = 'fake', speechMode = 'fake' } = {}) {
  return `(() => {
    const qa = { spoken: [], audio: { contexts: 0, oscillators: 0, gains: 0, resumed: 0, types: [], frequencies: [] } };
    window.__qa = qa;
    const audioMode = ${JSON.stringify(audioMode)};
    const speechMode = ${JSON.stringify(speechMode)};
    class RecordingUtterance {
      constructor(text) { this.text = text; this.lang = ''; this.rate = 1; }
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true, writable: true,
      value: speechMode === 'none' ? undefined : RecordingUtterance,
    });
    const speechRecorder = {
      speak(utterance) { qa.spoken.push({ text: utterance.text, lang: utterance.lang, rate: utterance.rate, at: Date.now() }); },
      cancel() {},
      getVoices() { return []; },
    };
    try {
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, writable: true, value: speechRecorder });
    } catch (error) { /* leave native */ }
    if (audioMode === 'none') {
      try { Object.defineProperty(window, 'AudioContext', { configurable: true, writable: true, value: undefined }); } catch (error) {}
      try { Object.defineProperty(window, 'webkitAudioContext', { configurable: true, writable: true, value: undefined }); } catch (error) {}
    } else if (audioMode === 'throw') {
      class ThrowingAudioContext { constructor() { throw new Error('QA simulated: AudioContext unavailable'); } }
      try { Object.defineProperty(window, 'AudioContext', { configurable: true, writable: true, value: ThrowingAudioContext }); } catch (error) {}
      try { Object.defineProperty(window, 'webkitAudioContext', { configurable: true, writable: true, value: ThrowingAudioContext }); } catch (error) {}
    } else {
      class FakeGain {
        constructor() { qa.audio.gains += 1; this.gain = { setValueAtTime() {}, exponentialRampToValueAtTime() {} }; }
        connect() {}
      }
      class FakeOscillator {
        constructor() { this.type = 'sine'; this.frequency = { setValueAtTime: (value) => qa.audio.frequencies.push(value) }; }
        connect() {}
        start() { qa.audio.oscillators += 1; qa.audio.types.push(this.type); }
        stop() {}
      }
      class FakeAudioContext {
        constructor() { qa.audio.contexts += 1; this.currentTime = 0; this.destination = {}; this.state = 'running'; }
        createOscillator() { return new FakeOscillator(); }
        createGain() { return new FakeGain(); }
        resume() { qa.audio.resumed += 1; return Promise.resolve(); }
        close() { return Promise.resolve(); }
      }
      try { Object.defineProperty(window, 'AudioContext', { configurable: true, writable: true, value: FakeAudioContext }); } catch (error) {}
      try { Object.defineProperty(window, 'webkitAudioContext', { configurable: true, writable: true, value: FakeAudioContext }); } catch (error) {}
    }
  })();`;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Run one case definition in one viewport. Returns a result record; never throws.
 * Case definition: { id, title, tag?, auth?: false, viewports?: ['desktop','mobile'],
 *                    prepare?: async (user) => void, run: async (t) => void }
 */
export async function runCase(caseDef, viewportName, browser, { shotDir = SHOTS_DIR } = {}) {
  const viewport = VIEWPORTS[viewportName];
  const startedAt = Date.now();
  const result = {
    id: caseDef.id,
    title: caseDef.title,
    viewport: viewportName,
    status: 'PASS',
    checks: [],
    info: [],
    consoleErrors: [],
    networkErrors: [],
    filteredNoise: [],
    screenshots: [],
    exception: null,
    startedAt: new Date(startedAt).toISOString(),
    durationMs: 0,
  };
  const allowedConsole = [
    /Failed to load resource: the server responded with a status of 401 \(Unauthorized\)/,
    // Headless Chrome blocks navigator.vibrate() before a user gesture; the app's
    // haptic feedback is best-effort and this warning is browser-produced noise.
    /Blocked call to navigator\.vibrate because user hasn't tapped on the frame or any embedded frame yet/,
  ];
  const allowedNetwork = [/^401 GET .*\/api\/auth\/me$/];
  const contexts = [];
  const pages = [];
  const check = (name, ok, detail = '') => {
    result.checks.push({ name, ok: Boolean(ok), detail: typeof detail === 'string' ? detail : JSON.stringify(detail) });
  };
  const info = (label, data) => result.info.push({ label, data });

  function track(page, label) {
    page.on('pageerror', (error) => result.consoleErrors.push(`[${label}] pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      const text = message.text();
      if (allowedConsole.some((re) => re.test(text))) {
        result.filteredNoise.push(`[${label}] console: ${text}`);
        return;
      }
      result.consoleErrors.push(`[${label}] console: ${text}`);
    });
    page.on('requestfailed', (request) => {
      const url = request.url();
      if (!url.startsWith(APP_BASE)) return;
      const failure = request.failure()?.errorText || '';
      if (failure.includes('ERR_ABORTED')) return; // SPA navigation aborts
      result.networkErrors.push(`[${label}] requestfailed: ${request.method()} ${url} (${failure})`);
    });
    page.on('response', (response) => {
      const url = response.url();
      if (!url.startsWith(APP_BASE) || !url.includes('/api/')) return;
      if (response.status() < 400) return;
      const key = `${response.status()} ${response.request().method()} ${url}`;
      if (allowedNetwork.some((re) => re.test(key))) {
        result.filteredNoise.push(`[${label}] network: ${key}`);
        return;
      }
      result.networkErrors.push(`[${label}] ${key}`);
    });
  }

  let primaryUser = null;
  try {
    if (caseDef.auth !== false) {
      primaryUser = await createUser(caseDef.tag || 'e2e', caseDef.prepare || null);
    }
  } catch (error) {
    result.exception = `user setup failed: ${error.stack || error.message}`;
    result.durationMs = Date.now() - startedAt;
    result.status = 'FAIL';
    return result;
  }

  async function openPage(options = {}) {
    const {
      label = 'page',
      auth = 'none', // 'none' | 'fresh' | user object
      audioMode = 'fake',
      speechMode = 'fake',
      reducedMotion = 'no-preference',
      viewport: vp = viewportName,
    } = options;
    let user = null;
    if (auth === 'fresh') user = await createUser(options.tag || 'x', null);
    else if (auth && typeof auth === 'object') user = auth;
    const context = await browser.newContext({
      viewport: VIEWPORTS[vp],
      deviceScaleFactor: 1,
      reducedMotion,
    });
    await context.addInitScript(instrumentationScript({ audioMode, speechMode }));
    if (user?.cookie) {
      await context.addCookies([{ name: 'ket_session', value: user.cookie, url: APP_BASE }]);
    }
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    contexts.push(context);
    pages.push(page);
    track(page, label);
    return page;
  }

  const primaryPage = await openPage({ label: 'primary', auth: primaryUser || 'none' });

  const t = {
    id: caseDef.id,
    title: caseDef.title,
    browser,
    base: APP_BASE,
    viewportName,
    viewport,
    page: primaryPage,
    user: primaryUser,
    api: primaryUser?.client || null,
    check,
    info,
    allowConsole: (re) => allowedConsole.push(re),
    allowNetwork: (re) => allowedNetwork.push(re),
    openPage,
    newUser: (tag = 'x', prepare = null) => createUser(tag, prepare),
    sleep,
    async shot(slug, options = {}) {
      const file = path.join(shotDir, `${caseDef.id.toLowerCase()}-${slug}-${viewportName}.png`);
      fs.mkdirSync(shotDir, { recursive: true });
      await primaryPage.screenshot({ path: file, fullPage: Boolean(options.fullPage), animations: 'disabled' });
      result.screenshots.push(path.relative(path.join(QA_DIR, '..'), file).replace(/\\/g, '/'));
      return file;
    },
    async shotPage(page, slug, { fullPage = false } = {}) {
      const file = path.join(shotDir, `${caseDef.id.toLowerCase()}-${slug}-${viewportName}.png`);
      fs.mkdirSync(shotDir, { recursive: true });
      await page.screenshot({ path: file, fullPage, animations: 'disabled' });
      result.screenshots.push(path.relative(path.join(QA_DIR, '..'), file).replace(/\\/g, '/'));
      return file;
    },
    async open(hashPath, { page = primaryPage, waitUntil = 'networkidle' } = {}) {
      await page.goto(`${APP_BASE}/#${hashPath}`, { waitUntil, timeout: 20_000 });
    },
  };

  try {
    await caseDef.run(t);
  } catch (error) {
    result.exception = String(error?.stack || error);
    check('case completed without exception', false, String(error?.message || error).slice(0, 400));
  } finally {
    // Error gates: unexpected console/page errors and failed API responses fail the case.
    if (result.consoleErrors.length) {
      check('no unexpected console/page errors', false, result.consoleErrors.slice(0, 6).join(' | '));
    } else {
      check('no unexpected console/page errors', true, result.filteredNoise.length ? `${result.filteredNoise.length} expected probe/failure messages filtered` : 'clean');
    }
    if (result.networkErrors.length) {
      check('no unexpected failed API responses', false, result.networkErrors.slice(0, 6).join(' | '));
    } else {
      check('no unexpected failed API responses', true, 'all API responses < 400 except allowed probes');
    }
    for (const page of pages) {
      try {
        await page.close();
      } catch {
        /* ignore */
      }
    }
    for (const context of contexts) {
      try {
        await context.close();
      } catch {
        /* ignore */
      }
    }
  }
  const failed = result.checks.filter((c) => !c.ok);
  result.status = failed.length === 0 && !result.exception ? 'PASS' : 'FAIL';
  result.durationMs = Date.now() - startedAt;
  return result;
}