// Quiz, page and API helpers for the browser QA specs.
import { loadVocab } from '../../lib/fixtures.mjs';
import { ApiClient } from '../../lib/http.mjs';
import { APP_BASE } from './e2e.mjs';

let cachedEntries = null;
let cachedVocab = null;
export async function vocabData() {
  if (!cachedVocab) cachedVocab = await loadVocab();
  return cachedVocab;
}
export async function entryMap() {
  if (!cachedEntries) {
    const vocab = await vocabData();
    cachedEntries = new Map();
    for (const bank of Object.keys(vocab)) {
      for (const entry of vocab[bank].entries) cachedEntries.set(entry.id, entry);
    }
  }
  return cachedEntries;
}

export function glossOf(entry) {
  return entry.pos.length ? `${entry.pos.join('/')} ${entry.clue}` : entry.clue;
}

/** The text SpeechSynthesis should receive for a term ("/" read as " or "). */
export function spokenForm(term) {
  return term.replace(/\s*\/\s*/g, ' or ');
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** GET a JSON API path from inside the page (uses the browser's session cookie). */
export async function apiGet(page, apiPath) {
  return page.evaluate(async (target) => {
    const response = await fetch(target, { credentials: 'same-origin' });
    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { status: response.status, body };
  }, apiPath);
}

export async function latestActiveSession(page) {
  const res = await apiGet(page, '/api/sessions?status=active&limit=20');
  return res.body?.sessions?.[0] ?? null;
}

export async function progressData(page) {
  const res = await apiGet(page, '/api/progress');
  return res.body;
}

export async function mistakesData(page) {
  const res = await apiGet(page, '/api/mistakes');
  return res.body?.mistakes ?? [];
}

/** Instrumentation state (spoken events, Web Audio counters) of a page. */
export async function qaState(page) {
  return page.evaluate(() => {
    const qa = window.__qa || { spoken: [], audio: { contexts: 0, oscillators: 0, gains: 0, resumed: 0, types: [], frequencies: [] } };
    return JSON.parse(JSON.stringify(qa));
  });
}

/**
 * Audible speech events only. The first user gesture calls primeSpeech(), which
 * speaks a silent " " utterance to unlock the engine; that is expected and is
 * not a word being read aloud.
 */
export async function audibleSpoken(page) {
  const qa = await qaState(page);
  return qa.spoken.filter((entry) => String(entry.text || '').trim().length > 0);
}

/**
 * Navigate to a hash route as a fresh visit: when the page already shows the app a
 * real document load is forced (via about:blank) so hash-only navigation cannot leave
 * stale DOM / stale in-memory app state for the next assertion.
 */
export async function openRoute(page, hashPath, { waitUntil = 'networkidle' } = {}) {
  const current = page.url();
  if (current.startsWith(APP_BASE) && current.split('#')[0] === `${APP_BASE}/`) {
    await page.goto('about:blank');
  }
  await page.goto(`${APP_BASE}/#${hashPath}`, { waitUntil, timeout: 20_000 });
}

/** Order-insensitive JSON equality (object key order must not matter). */
export function sameJson(a, b) {
  const norm = (value) => {
    if (Array.isArray(value)) return value.map(norm);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.keys(value).sort().map((k) => [k, norm(value[k])]));
    }
    return value;
  };
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/** Wait for the quiz stage to be ready (answer buttons or spelling input). */
export async function waitQuizLoaded(page, { timeout = 15_000 } = {}) {
  await page.waitForSelector('.answers .answer, #spelling-answer', { timeout });
}

/** Wait until the question counter starts with "Question <n> of ". */
export async function waitQuestion(page, n, { timeout = 10_000 } = {}) {
  await page.waitForFunction(
    (target) => {
      const el = document.querySelector('.question-mark');
      const text = (el?.textContent || '').replace(/\s+/g, ' ').trim();
      return text.startsWith(`Question ${target} of `);
    },
    n,
    { timeout },
  );
}

export async function questionInfo(page) {
  const text = ((await page.locator('.question-mark').innerText()) || '').replace(/\s+/g, ' ').trim();
  const match = text.match(/^Question (\d+) of (\d+)$/);
  const promptWord = await page.locator('.prompt-word').count();
  const prompt = promptWord ? ((await page.locator('.prompt-word').innerText()) || '').trim() : ((await page.locator('.prompt-gloss').innerText()) || '').replace(/\s+/g, ' ').trim();
  return { text, number: match ? Number(match[1]) : null, total: match ? Number(match[2]) : null, prompt };
}

/** Wait until either the next question appears (number > fromNumber) or the results card shows. */
export async function waitAdvance(page, fromNumber, { timeout = 8000 } = {}) {
  await page.waitForFunction(
    (from) => {
      if (document.querySelector('.results-card')) return true;
      const el = document.querySelector('.question-mark');
      const match = (el?.textContent || '').trim().match(/^Question (\d+) of/);
      return Boolean(match && Number(match[1]) > from);
    },
    fromNumber,
    { timeout },
  );
}

export async function waitResults(page, { timeout = 10_000 } = {}) {
  await page.waitForSelector('.results-card', { timeout });
  const title = ((await page.locator('#results-title').innerText()) || '').trim();
  const ring = ((await page.locator('.score-ring__inner').innerText()) || '').replace(/\s+/g, ' ').trim();
  const text = ((await page.locator('.results-card').innerText()) || '').replace(/\s+/g, ' ');
  return { title, ring, text };
}

/** Current question practice mode, detected from the DOM (mixed rounds vary per question). */
export async function detectMode(page) {
  const spelling = await page.locator('#spelling-answer').count();
  if (spelling > 0) return 'spelling';
  const word = await page.locator('.prompt-word').count();
  return word > 0 ? 'en-zh' : 'zh-en';
}

export async function feedbackState(page) {
  const present = (await page.locator('.feedback').count()) > 0;
  if (!present) return { present: false };
  const title = ((await page.locator('.feedback__title').innerText()) || '').trim();
  const text = ((await page.locator('.feedback').innerText()) || '').replace(/\s+/g, ' ').trim();
  const learned = (await page.locator('.learned-badge').count()) > 0;
  const learnedText = learned ? ((await page.locator('.learned-badge').innerText()) || '').trim() : null;
  const okButton = page.getByRole('button', { name: 'OK', exact: true });
  const hasOk = (await okButton.count()) === 1;
  const feedbackRole = await page.locator('.feedback').getAttribute('role');
  const feedbackLive = await page.locator('.feedback').getAttribute('aria-live');
  const position = await page.locator('.feedback').evaluate((el) => getComputedStyle(el).position);
  const slotCount = await page.locator('.feedback-slot').count();
  return { present: true, title, text, learned, learnedText, hasOk, feedbackRole, feedbackLive, position, slotCount };
}

function stripSpaces(value) {
  return String(value).replace(/\s+/g, '');
}

/** Index of the correct option button for the current en-zh / zh-en question. */
export async function correctOptionIndex(page, entry, mode) {
  const buttons = page.locator('.answers .answer');
  const count = await buttons.count();
  const seen = [];
  for (let index = 0; index < count; index += 1) {
    const letter = String.fromCharCode(65 + index);
    const actual = stripSpaces((await buttons.nth(index).textContent()) || '');
    const expected =
      mode === 'en-zh'
        ? stripSpaces(`${letter}${entry.pos.length ? `${entry.pos.join('/')}.` : ''}${entry.clue}`)
        : stripSpaces(`${letter}${entry.term}`);
    seen.push({ index, actual, expected });
  }
  const target = seen.find((candidate) => candidate.actual === candidate.expected);
  if (!target) throw new Error(`No correct option for ${entry.id} in ${mode}; options: ${seen.map((s) => s.actual).join(' | ')}`);
  return target.index;
}

/**
 * Click the correct or a wrong option on an en-zh / zh-en question.
 * Button text layout: A + (pos. + clue for en-zh | term for zh-en), without separators.
 */
export async function clickOption(page, entry, mode, wantCorrect) {
  const buttons = page.locator('.answers .answer');
  const count = await buttons.count();
  const seen = [];
  for (let index = 0; index < count; index += 1) {
    const letter = String.fromCharCode(65 + index);
    const raw = (await buttons.nth(index).textContent()) || '';
    const actual = stripSpaces(raw);
    const expected =
      mode === 'en-zh'
        ? stripSpaces(`${letter}${entry.pos.length ? `${entry.pos.join('/')}.` : ''}${entry.clue}`)
        : stripSpaces(`${letter}${entry.term}`);
    seen.push({ index, actual, expected });
  }
  let target = null;
  if (wantCorrect) {
    target = seen.find((candidate) => candidate.actual === candidate.expected);
    if (!target) {
      throw new Error(`No correct option for ${entry.id} in ${mode}; options were: ${seen.map((s) => s.actual).join(' | ')}`);
    }
  } else {
    target = seen.find((candidate) => candidate.actual !== candidate.expected);
    if (!target) throw new Error(`No wrong option for ${entry.id} in ${mode}`);
  }
  await buttons.nth(target.index).click();
  return { index: target.index, text: target.actual };
}

/**
 * Answer the current question (multiple choice or spelling). Does not throw on wrong answers.
 * Returns { mode, question, feedback }.
 */
export async function submitAnswer(page, entry, wantCorrect) {
  const mode = await detectMode(page);
  const before = await questionInfo(page);
  if (mode === 'spelling') {
    await page.locator('#spelling-answer').fill(wantCorrect ? entry.term : 'zzzzqqq');
    await page.locator('.spelling-form button[type="submit"]').click();
  } else {
    await clickOption(page, entry, mode, wantCorrect);
  }
  await page.waitForSelector('.feedback');
  const fb = await feedbackState(page);
  return { mode, question: before, feedback: fb };
}

/** Answer and optionally advance: advance = 'none' | 'auto' | 'next' | 'ok'. */
export async function answerAndAdvance(page, entry, wantCorrect, { advance = 'none' } = {}) {
  const answered = await submitAnswer(page, entry, wantCorrect);
  if (advance === 'auto') {
    await waitAdvance(page, answered.question.number);
  } else if (advance === 'next') {
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await waitAdvance(page, answered.question.number);
  } else if (advance === 'ok') {
    await page.getByRole('button', { name: 'OK', exact: true }).click();
    await waitAdvance(page, answered.question.number);
  }
  return answered;
}

/** Metric label→value pairs from a metrics panel. */
export async function metrics(page, selector = '.metrics-panel .metric') {
  const pairs = await page.evaluate((sel) => {
    return [...document.querySelectorAll(sel)].map((node) => ({
      label: (node.querySelector('.metric-label')?.textContent || '').trim(),
      value: (node.querySelector('.metric-value')?.textContent || '').trim(),
    }));
  }, selector);
  const map = {};
  for (const pair of pairs) map[pair.label] = pair.value;
  return { pairs, map };
}

/** Horizontal overflow report: scrollWidth vs innerWidth + out-of-viewport elements. */
export async function overflow(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const offenders = [];
    for (const el of document.querySelectorAll('body *')) {
      // Decorative effect/ambient layers are fixed/absolute, aria-hidden and
      // pointer-events:none; their petals/core intentionally animate outside
      // the viewport without creating page scroll. Ignore them as offenders
      // (the document scrollWidth is still checked separately).
      if (el.closest('.sensory-layer, .ambient-particles, .combo-celebration__petals')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.right > vw + 1 || rect.left < -1) {
        const cls = typeof el.className === 'string' ? el.className.split(' ').slice(0, 2).join('.') : '';
        offenders.push(`${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''} [${Math.round(rect.left)}..${Math.round(rect.right)}]`);
        if (offenders.length >= 6) break;
      }
    }
    return { innerWidth: vw, scrollWidth: document.documentElement.scrollWidth, bodyScrollWidth: document.body.scrollWidth, offenders };
  });
}

export async function noOverflow(page) {
  const o = await overflow(page);
  return { ok: o.scrollWidth <= o.innerWidth + 1 && o.offenders.length === 0, ...o };
}

/** Visible page text (innerText of body), collapsed. */
export async function bodyText(page) {
  return ((await page.locator('body').innerText()) || '').replace(/\s+/g, ' ').trim();
}

/** Day-streak wording that must never appear in the UI. */
export const DAY_STREAK_RE = /day\s*streak|streak\s*days?|practice\s*days?|daily\s*streak|keep\s+your\s+streak|连续\s*\d+\s*天|打卡|每日练习|每日一练/i;

/** Start a quiz from the launcher UI on a group page. Returns the newest active session. */
export async function startFromGroupLauncher(page, { bank, groupId, modeName, countLabel = '10' }) {
  await openRoute(page, `/${bank}/${groupId}`);
  await page.locator('.launcher').waitFor({ timeout: 15_000 });
  const countGroup = page.getByRole('group', { name: 'Number of questions' });
  await countGroup.getByRole('button', { name: countLabel, exact: true }).click();
  await page.locator('.launcher .mode-choice').filter({ hasText: modeName }).first().click();
  await page.locator('.launcher a.btn-primary').click();
  await waitQuizLoaded(page);
  const session = await latestActiveSession(page);
  return session;
}

/** Start a quiz by direct route (used for caps and quick checks). */
export async function startDirect(page, bank, scopeId, mode, count) {
  await openRoute(page, `/test/${bank}/${scopeId}/${mode}?count=${count}`);
  await waitQuizLoaded(page);
  return latestActiveSession(page);
}

/** Display-only username capitalization, mirroring src/lib/displayName.ts. */
export function displayUsername(username) {
  return /^[a-z]/.test(username) ? username.charAt(0).toUpperCase() + username.slice(1) : username;
}

/**
 * Ensure the quiz toolbar's Settings panel is expanded. On phones the audio,
 * auto-play, Sound effects, theme and language controls sit behind the
 * Settings toggle; on desktop the panel is always visible.
 */
export async function openQuizSettings(page) {
  if ((await page.locator('.quiz-toolbar').count()) === 0) return;
  const toggle = page.locator('.quiz-settings-toggle');
  if ((await toggle.count()) > 0 && (await toggle.isVisible())) {
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  }
  await page.locator('.quiz-toolbar__settings').waitFor({ state: 'visible', timeout: 5000 });
}

/** Collapse the quiz Settings panel again on phones (no-op on desktop / when closed). */
export async function closeQuizSettings(page) {
  const toggle = page.locator('.quiz-settings-toggle');
  if ((await toggle.count()) > 0 && (await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) === 'true') {
    await toggle.click();
  }
}

/** Switch the app language from whichever visible switch is offered (quiz settings included). */
export async function clickLanguage(page, code) {
  await openQuizSettings(page);
  await page.locator('.language-switch:visible').first().getByRole('button', { name: code, exact: true }).click();
}

/** Account menu open/close and state. */
export async function openAccountMenu(page, username) {
  await page.getByRole('button', { name: `Account menu: ${displayUsername(username)}` }).click();
  await page.locator('.account-panel').waitFor();
  return page.locator('.account-panel');
}

/** Seed an answer via the API client (no sessionId => progress-only answer). */
export async function apiAnswer(client, entry, mode, correct, sessionId) {
  const payload = { entryId: entry.id, mode, answer: correct ? answerText(entry, mode) : wrongAnswerText(mode) };
  if (sessionId) payload.sessionId = sessionId;
  const res = await client.post('/api/answers', payload);
  if (res.status !== 200) throw new Error(`seed answer failed: ${res.status} ${res.text}`);
  return res.body;
}

export function answerText(entry, mode) {
  return mode === 'en-zh' ? glossOf(entry) : entry.term;
}

export function wrongAnswerText(mode) {
  return mode === 'en-zh' ? 'zzz 这不是任何一个释义' : 'zzzzqqq';
}

/** A fresh ApiClient logged in as an existing QA user (for extra-context scenarios). */
export function apiClient() {
  return new ApiClient(APP_BASE, { label: 'e2e-api' });
}

export async function freshCookie(tag = 'x', prepare = null) {
  const { createUser } = await import('./e2e.mjs');
  return createUser(tag, prepare);
}