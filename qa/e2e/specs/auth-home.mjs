// t8 browser QA — visual tokens, auth-first flows, Home/Library/Group/Progress,
// day-streak removal and accessibility (plan: UI-01..UI-08, AUTH-11, STREAK-01/02/04/05).
import fs from 'node:fs';
import path from 'node:path';
import { QA_DIR, ROOT_DIR } from '../../lib/config.mjs';
import { makeCredentials, createUser, APP_BASE } from '../lib/e2e.mjs';
import {
  entryMap, openRoute, apiAnswer, progressData, latestActiveSession, bodyText, noOverflow, overflow,
  DAY_STREAK_RE, metrics, startDirect, waitQuizLoaded, waitQuestion, questionInfo, feedbackState, openAccountMenu,
  detectMode, clickOption, correctOptionIndex, sleep, displayUsername, openQuizSettings, closeQuizSettings,
} from '../lib/quiz.mjs';

const STREAK_ATTR_RE = /streak/i;

async function streakAttributes(page) {
  return page.evaluate(() => {
    const found = [];
    for (const el of document.querySelectorAll('[aria-label],[title],[alt]')) {
      const values = [el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('alt')].filter(Boolean).join(' | ');
      if (/streak/i.test(values)) found.push(`${el.tagName}: ${values}`);
    }
    return found;
  });
}

async function readTokens(page) {
  return page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    const pick = (sel, prop) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el)[prop] : null;
    };
    const rgb = (value) => ((value || '').match(/\d+(?:\.\d+)?/g) || []).slice(0, 3).map(Number);
    return {
      colorScheme: root.colorScheme,
      vars: {
        bg: root.getPropertyValue('--bg').trim(),
        bgDeep: root.getPropertyValue('--bg-deep').trim(),
        panel: root.getPropertyValue('--panel').trim(),
        indigo: root.getPropertyValue('--indigo').trim(),
        text: root.getPropertyValue('--text').trim(),
        success: root.getPropertyValue('--success').trim(),
        danger: root.getPropertyValue('--danger').trim(),
        ui: root.getPropertyValue('--ui').trim(),
        mono: root.getPropertyValue('--mono').trim(),
      },
      bodyBg: body.backgroundColor,
      bodyBgRgb: rgb(body.backgroundColor),
      bodyColor: body.color,
      bodyColorRgb: rgb(body.color),
      bodyFont: body.fontFamily,
      h1Font: pick('h1', 'fontFamily'),
      primaryBtnBg: pick('.btn-primary', 'backgroundColor'),
      primaryBtnImage: pick('.btn-primary', 'backgroundImage'),
      primaryBtnRgb: rgb(pick('.btn-primary', 'backgroundColor')),
      primaryBtnShadow: pick('.btn-primary', 'boxShadow'),
      cardBg: pick('.library-card, .dash-card', 'backgroundColor'),
      cardBgRgb: rgb(pick('.library-card, .dash-card', 'backgroundColor')),
      loadedFonts: [...document.fonts].map((f) => f.family),
    };
  });
}

function dark(rgb) {
  if (!rgb || rgb.length < 3 || rgb.some((n) => Number.isNaN(n))) return false;
  return rgb[0] + rgb[1] + rgb[2] < 260;
}

async function seedHomeProgress(user) {
  const byId = await entryMap();
  const { client } = user;
  await apiAnswer(client, byId.get('units:unit-01:abroad'), 'en-zh', true);
  await apiAnswer(client, byId.get('units:unit-01:abroad'), 'zh-en', true);
  await apiAnswer(client, byId.get('units:unit-01:able'), 'en-zh', false);
  const sessionRes = await client.post('/api/sessions', { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  if (sessionRes.status !== 201) throw new Error(`seed session failed ${sessionRes.status}`);
  const session = sessionRes.body.session;
  const first = byId.get(session.entryIds[0]);
  await apiAnswer(client, first, 'en-zh', true, session.id);
  const done = await client.post(`/api/sessions/${session.id}/complete`);
  if (done.status !== 200) throw new Error(`seed complete failed ${done.status}`);
}

async function seedTopic14Once(user) {
  const lib = await user.client.get('/api/libraries/topics');
  for (const entry of lib.body.entries.filter((e) => e.groupId === 'topic-14')) {
    await apiAnswer(user.client, entry, 'en-zh', true); // one correct each -> next correct = LEARNED
  }
}

export const cases = [
  {
    id: 'UI-01',
    title: 'dark Test-Focus visual tokens match approved mockups (login + home)',
    tag: 'ui01',
    auth: false,
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const requests = [];
      t.page.on('request', (req) => requests.push(req.url()));
      await openRoute(t.page, '/login');
      await t.page.getByRole('heading', { level: 1, name: 'Welcome back.' }).waitFor({ timeout: 15_000 });
      const loginTokens = await readTokens(t.page);
      await t.shot('login', { fullPage: false });
      const user = await t.newUser('ui01b');
      await t.page.context().addCookies([{ name: 'ket_session', value: user.cookie, url: APP_BASE }]);
      // The cookie is new: reload so AuthProvider re-reads /api/auth/me; signed-in users are sent Home.
      await t.page.reload({ waitUntil: 'networkidle' });
      await t.page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      const homeTokens = await readTokens(t.page);
      await t.shot('home', { fullPage: true });

      for (const [label, tokens] of [['login', loginTokens], ['home', homeTokens]]) {
        t.check(`${label}: color-scheme dark`, /dark/.test(tokens.colorScheme), tokens.colorScheme);
        t.check(
          `${label}: palette tokens equal approved mockup values`,
          tokens.vars.bg === '#111827' && tokens.vars.bgDeep === '#0c1322' && tokens.vars.panel === '#1f2937' &&
            tokens.vars.indigo === '#6366f1' && tokens.vars.text === '#e5e7eb' && tokens.vars.success === '#34d399' &&
            tokens.vars.danger === '#fb7185',
          JSON.stringify(tokens.vars),
        );
        t.check(`${label}: body background is the dark #111827 family`, tokens.bodyBg === 'rgb(17, 24, 39)' && dark(tokens.bodyBgRgb), `${tokens.bodyBg}`);
        t.check(`${label}: body text is the light #e5e7eb family`, tokens.bodyColorRgb.join(',') === '229,231,235', tokens.bodyColor);
        t.check(`${label}: body uses the system UI font stack (no Fraunces/DM Sans)`, /Segoe UI|system-ui|Roboto/.test(tokens.bodyFont) && !/Fraunces|DM Sans/i.test(tokens.bodyFont), tokens.bodyFont.slice(0, 90));
        t.check(`${label}: no Fraunces/DM Sans webfont loaded`, !tokens.loadedFonts.some((f) => /Fraunces|DM Sans/i.test(f)), tokens.loadedFonts.join(','));
        // .btn-primary uses an indigo gradient (backgroundImage); fall back to backgroundColor if solid.
        const indigoNums = (tokens.primaryBtnImage || '').match(/rgba?\(\s*\d+,\s*\d+,\s*\d+/g) || [];
        const indigoImage = /linear-gradient/.test(tokens.primaryBtnImage || '') && indigoNums.some((part) => {
          const [r, g, b] = (part.match(/\d+/g) || []).map(Number);
          return b > 180 && b > r && g > 80 && r > 60 && g < 140;
        });
        const indigoSolid = tokens.primaryBtnRgb[2] > 180 && tokens.primaryBtnRgb[2] > tokens.primaryBtnRgb[0] && tokens.primaryBtnRgb[0] > 60;
        t.check(`${label}: primary action is indigo (#6366f1 family)`, indigoImage || indigoSolid, `${tokens.primaryBtnBg} / ${(tokens.primaryBtnImage || '').slice(0, 90)}`);
        t.check(`${label}: card surface is dark navy, not light`, tokens.cardBg === null || dark(tokens.cardBgRgb), `${tokens.cardBg}`);
      }
      const external = requests.filter((u) => !u.startsWith(APP_BASE));
      t.check('all requests are same-origin (no external fonts/assets)', external.length === 0, external.slice(0, 4).join(' | '));
      t.check('no request touches .qa', !requests.some((u) => u.includes('.qa')), requests.filter((u) => u.includes('.qa')).join(' | '));
    },
  },
  {
    id: 'UI-02',
    title: 'Home layout (hero, 3 library cards, metrics, word of the day) and library/group browsing',
    tag: 'ui02',
    viewports: ['desktop', 'mobile'],
    prepare: seedHomeProgress,
    async run(t) {
      const page = t.page;
      await openRoute(page, '/');
      await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      t.check('Home h1 present', true);
      const cards = page.locator('.library-card');
      t.check('three library cards are shown', (await cards.count()) === 3, String(await cards.count()));
      const cardText = await cards.allInnerTexts();
      t.check('cards are Unit Words, Topic Words, Roots & Affixes', ['Unit Words', 'Topic Words', 'Roots & Affixes'].every((name, i) => (cardText[i] || '').includes(name)), cardText.map((x) => x.split('\n')[0]).join(' | '));
      const wotd = page.locator('.wotd-inline');
      t.check('word of the day is present with an accessible label', (await wotd.count()) === 1 && /Word of the day:/.test((await wotd.getAttribute('aria-label')) || ''), (await wotd.getAttribute('aria-label')) || '');
      const api = await progressData(page);
      const homeMetrics = await metrics(page, '.metrics-panel[aria-label="Progress at a glance"] .metric');
      t.check('Home metrics are Explored, Learned, Accuracy (no daily-goal metric)', JSON.stringify(homeMetrics.pairs.map((p) => p.label)) === JSON.stringify(['Explored', 'Learned', 'Accuracy']), JSON.stringify(homeMetrics.pairs));
      const expectedHome = {
        Explored: String(api.summary.practised),
        Learned: String(api.summary.learned),
        Accuracy: api.summary.accuracy === null ? '—' : `${api.summary.accuracy}%`,
      };
      t.check('Home metric values equal GET /api/progress', JSON.stringify(homeMetrics.map) === JSON.stringify(expectedHome), `ui=${JSON.stringify(homeMetrics.map)} api=${JSON.stringify(expectedHome)}`);
      const text = await bodyText(page);
      t.check('Home has no day-streak / daily-practice wording', !DAY_STREAK_RE.test(text), (text.match(DAY_STREAK_RE) || [''])[0]);
      t.check('Home has no aria/title with "streak"', (await streakAttributes(page)).length === 0, (await streakAttributes(page)).join(' | '));
      const noOv = await noOverflow(page);
      t.check('Home has no horizontal overflow', noOv.ok, JSON.stringify(noOv));
      await t.shot('home', { fullPage: true });

      // Browse: Home -> Unit Words -> Unit 01 group.
      await page.locator('.library-card').filter({ hasText: 'Unit Words' }).click();
      await page.getByRole('heading', { level: 1, name: 'Unit Words' }).waitFor({ timeout: 15_000 });
      t.check('library card navigates to the Unit Words library', page.url().includes('#/units'), page.url());
      t.check('library shows 30 unit group cards', (await page.locator('.group-card').count()) === 30, String(await page.locator('.group-card').count()));
      t.check('library has no horizontal overflow', (await noOverflow(page)).ok, JSON.stringify(await overflow(page)));
      await t.shot('library-units', { fullPage: true });
      await page.locator('.group-card').filter({ hasText: 'Unit 01' }).first().click();
      await page.getByRole('heading', { level: 1, name: 'Unit 01' }).waitFor({ timeout: 15_000 });
      t.check('group card navigates to #/units/unit-01', page.url().includes('#/units/unit-01'), page.url());
      t.check('group page lists entries', (await page.locator('.entry-row').count()) > 30, String(await page.locator('.entry-row').count()));
      t.check('group has no horizontal overflow', (await noOverflow(page)).ok, JSON.stringify(await overflow(page)));
      await t.shot('group-unit-01', { fullPage: true });
      // Back to the library.
      await page.locator('a.back-link').first().click();
      await page.getByRole('heading', { level: 1, name: 'Unit Words' }).waitFor({ timeout: 15_000 });
      t.check('back link returns to the library', page.url().includes('#/units'), page.url());
    },
  },
  {
    id: 'UI-03',
    title: 'quiz layout per quiz mockup + LEARNED badge on second consecutive correct',
    tag: 'ui03',
    viewports: ['desktop', 'mobile'],
    prepare: seedTopic14Once,
    async run(t) {
      const page = t.page;
      const byId = await entryMap();
      await openRoute(page, '/topics/topic-14');
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      const groupTitle = ((await page.locator('h1').first().innerText()) || '').trim();
      t.info('group', groupTitle);
      await page.getByRole('group', { name: 'Number of questions' }).getByRole('button', { name: 'All', exact: true }).click();
      await page.locator('.launcher .mode-choice').filter({ hasText: 'Meaning match' }).first().click();
      t.check('launcher footer advertises 6 questions for topic-14 All', ((await page.locator('.launcher__footer strong').innerText()) || '').trim() === '6 questions', ((await page.locator('.launcher__footer strong').innerText()) || '').trim());
      await page.locator('.launcher a.btn-primary').click();
      await waitQuizLoaded(page);
      await waitQuestion(page, 1);
      const session = await latestActiveSession(page);
      const entries = session.entryIds.map((id) => byId.get(id));
      const q = await questionInfo(page);
      t.check('question counter is "Question 1 of 6"', q.text === 'Question 1 of 6', q.text);
      t.check('topbar has the quiz toolbar with scope/mode labels', (await page.locator('.quiz-toolbar').count()) === 1 && ((await page.locator('.quiz-toolbar').innerText()) || '').includes('Meaning match'), ((await page.locator('.quiz-toolbar').innerText()) || '').replace(/\s+/g, ' ').slice(0, 80));
      t.check('prompt word is shown', ((await page.locator('.prompt-word').innerText()) || '').trim() === entries[0].term, ((await page.locator('.prompt-word').innerText()) || '').trim());
      t.check('four answer options are rendered', (await page.locator('.answers .answer').count()) === 4, String(await page.locator('.answers .answer').count()));
      t.check('round progress block exists', (await page.locator('.quiz-progress-wrap').count()) === 1);
      const prev = page.getByRole('button', { name: 'Previous', exact: true });
      const next = page.getByRole('button', { name: 'Next', exact: true });
      t.check('PREVIOUS and NEXT controls exist', (await prev.count()) === 1 && (await next.count()) === 1);
      t.check('question mode is en-zh (Meaning match)', (await detectMode(page)) === 'en-zh');
      const quizMetrics = await metrics(page);
      t.check('quiz metrics panel = Correct, Accuracy, Combo, Learned (no daily-goal metric)', JSON.stringify(quizMetrics.pairs.map((p) => p.label)) === JSON.stringify(['Correct', 'Accuracy', 'Combo', 'Learned']), JSON.stringify(quizMetrics.pairs));
      t.check('metrics start at 0 correct, Combo x0; no prompt meta/hint and no reserved feedback slot', quizMetrics.map.Correct === '0' && quizMetrics.map.Combo === 'x0' && (await page.locator('.prompt-meta, .prompt-hint, .pos-tag, .feedback-slot').count()) === 0, JSON.stringify(quizMetrics.map));
      // On phones the audio/auto-play controls sit behind the Settings toggle.
      await openQuizSettings(page);
      t.check('auto-play word audio switch is visible in the quiz toolbar settings', await page.getByRole('checkbox', { name: 'Auto-play word audio' }).isVisible());
      await closeQuizSettings(page);
      const quizText = await bodyText(page);
      t.check('quiz page has no day-streak wording', !DAY_STREAK_RE.test(quizText));
      t.check('quiz layout has no horizontal overflow', (await noOverflow(page)).ok, JSON.stringify(await overflow(page)));
      t.check('quiz has an h1 (sr-only)', (await page.locator('h1').count()) >= 1, String(await page.locator('h1').count()));
      await t.shot('question');

      // Answer Q1 correctly: seeded with one prior correct => second consecutive correct => LEARNED badge.
      await clickOption(page, entries[0], 'en-zh', true);
      await page.waitForSelector('.feedback');
      const fb = await feedbackState(page);
      t.check('correct feedback title is "Correct!"', fb.title === 'Correct!', fb.title);
      t.check('LEARNED badge appears after the second consecutive correct (LEARNED text)', fb.learned && fb.learnedText === 'LEARNED', JSON.stringify({ learned: fb.learned, text: fb.learnedText }));
      t.check('feedback is a live status region', fb.feedbackRole === 'status' && fb.feedbackLive === 'polite', `${fb.feedbackRole}/${fb.feedbackLive}`);
      t.check('success indicator (icon + correct option mark) is visible', (await page.locator('.feedback--correct .feedback__icon svg').count()) === 1 && (await page.locator('.answers .answer.is-correct').count()) === 1);
      t.check('no OK button on a correct answer', !fb.hasOk);
      await t.shot('learned');
    },
  },
  {
    id: 'UI-04',
    title: 'Progress layout (metrics, learning progress, review list, recent tests) per progress mockup',
    tag: 'ui04',
    viewports: ['desktop', 'mobile'],
    prepare: seedHomeProgress,
    async run(t) {
      const page = t.page;
      const byId = await entryMap();
      await openRoute(page, '/progress');
      await page.getByRole('heading', { level: 1, name: 'Progress' }).waitFor({ timeout: 15_000 });
      const api = await progressData(page);
      const progressMetrics = await metrics(page, '.progress-main .metrics-panel .metric');
      t.check('Progress metrics are Explored, Accuracy, Learned, Tests', JSON.stringify(progressMetrics.pairs.map((p) => p.label)) === JSON.stringify(['Explored', 'Accuracy', 'Learned', 'Tests']), JSON.stringify(progressMetrics.pairs));
      const expected = {
        Explored: String(api.summary.practised),
        Accuracy: api.summary.accuracy === null ? '—' : `${api.summary.accuracy}%`,
        Learned: String(api.summary.learned),
        Tests: String(api.summary.testsCompleted),
      };
      t.check('Progress metric values equal GET /api/progress', JSON.stringify(progressMetrics.map) === JSON.stringify(expected), `ui=${JSON.stringify(progressMetrics.map)} api=${JSON.stringify(expected)}`);
      t.check('learning-progress legend is rendered', (await page.locator('.learned-summary .legend').count()) === 1, ((await page.locator('.learned-summary').innerText()) || '').replace(/\s+/g, ' ').slice(0, 120));
      const review = page.locator('.review-list .review-row');
      t.check('review list shows the active mistake (able)', (await review.count()) === 1 && ((await review.first().innerText()) || '').includes(byId.get('units:unit-01:able').term), ((await review.first().innerText()) || '').replace(/\s+/g, ' ').slice(0, 80));
      t.check('recent tests list shows the completed session', (await page.locator('.session-row').count()) === 1 && (await page.locator('.session-row .session-score').count()) === 1);
      const text = await bodyText(page);
      t.check('Progress has no day-streak / daily-practice wording', !DAY_STREAK_RE.test(text), (text.match(DAY_STREAK_RE) || [''])[0]);
      t.check('Progress has no aria/title with "streak"', (await streakAttributes(page)).length === 0, (await streakAttributes(page)).join(' | '));
      t.check('Progress has no horizontal overflow', (await noOverflow(page)).ok, JSON.stringify(await overflow(page)));
      await t.shot('progress', { fullPage: true });
    },
  },
  {
    id: 'UI-05',
    title: 'production build works without .qa; no .qa references; no localStorage progress source',
    tag: 'ui05',
    async run(t) {
      // Static scans of shipped sources + built bundle.
      const files = [];
      const walk = (dir) => {
        if (!fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (['node_modules', '.git'].includes(entry.name)) continue;
            walk(full);
          } else files.push(full);
        }
      };
      for (const rel of ['src', 'public', 'dist']) walk(path.join(ROOT_DIR, rel));
      files.push(path.join(ROOT_DIR, 'index.html'));
      const TEXT_EXT = /\.(ts|tsx|js|mjs|css|html|json|svg)$/;
      const qaRefs = [];
      const localStoreRefs = [];
      for (const file of files) {
        if (!TEXT_EXT.test(file)) continue;
        const rel = path.relative(ROOT_DIR, file).replace(/\\/g, '/');
        const text = fs.readFileSync(file, 'utf8');
        if (/\.qa[/\\]|['"`]\.qa['"`]/.test(text)) qaRefs.push(rel);
        // Strip comments before checking for browser-storage usage (comments may mention it).
        const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        // v3: PreferencesContext stores device-level theme/background-sound UI
        // preferences only; progress/auth remain server-backed. v4: I18nContext stores
        // the device-level language preference (`ket-words:language`) in the same way;
        // vocabulary, progress, mistakes, sessions and auth remain server-backed.
        const allowsUiPrefs = rel === 'src/context/PreferencesContext.tsx' || rel === 'src/i18n/I18nContext.tsx' || rel === 'src/hooks/useFullBloomReveal.ts';
        if (rel.startsWith('src/') && !/\.test\.(ts|tsx)$/.test(rel) && !allowsUiPrefs && /\b(localStorage|sessionStorage)\b/.test(code)) localStoreRefs.push(rel);
      }
      t.check('no .qa references in src/, public/, index.html or dist/ bundle', qaRefs.length === 0, qaRefs.join(', '));
      t.check('no localStorage/sessionStorage calls in runtime frontend sources (except device UI prefs: PreferencesContext, I18nContext language, useFullBloomReveal seen record)', localStoreRefs.length === 0, localStoreRefs.join(', '));
      t.check('dist/index.html and a built JS bundle exist', fs.existsSync(path.join(ROOT_DIR, 'dist', 'index.html')) && fs.readdirSync(path.join(ROOT_DIR, 'dist', 'assets')).some((n) => n.endsWith('.js')));

      // Runtime: served by the QA backend (same origin), all assets from the app origin.
      const requests = [];
      t.page.on('request', (req) => requests.push(req.url()));
      await openRoute(t.page, '/');
      await t.page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      const origin = await t.page.evaluate(() => location.origin);
      t.check('app is served from the QA backend origin (single origin 3101)', origin === APP_BASE, origin);
      t.check('all requests are same-origin (no .qa, no external hosts)', requests.every((u) => u.startsWith(APP_BASE) && !u.includes('.qa')), requests.filter((u) => !u.startsWith(APP_BASE) || u.includes('.qa')).slice(0, 5).join(' | '));
      const html = await t.page.content();
      t.check('rendered page contains no .qa reference', !/\.qa\//.test(html));
      t.check('production JS/CSS assets were requested', requests.some((u) => /\/assets\/.*\.js$/.test(u)) && requests.some((u) => /\/assets\/.*\.css$/.test(u)), requests.filter((u) => u.includes('/assets/')).map((u) => u.split('/').pop()).join(', '));
    },
  },
  {
    id: 'UI-06',
    title: 'auth-first gating: signed-out visitors see login/register; deep link returns after login',
    tag: 'ui06',
    auth: false,
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const page = t.page;
      const protectedRoutes = ['/', '/progress', '/units', '/topics', '/roots', '/units/unit-01', '/mistakes', '/test/units/unit-01/en-zh?count=10'];
      for (const route of protectedRoutes) {
        await openRoute(page, route);
        await page.getByRole('heading', { level: 1, name: 'Welcome back.' }).waitFor({ timeout: 15_000 });
        const hash = await page.evaluate(() => location.hash);
        // Note: the auth screens themselves use .dash-card, so only app-specific markers count here.
        const appShown = await page.evaluate(() => Boolean(document.querySelector('.hero, .library-card, .group-card, .entry-row, .answers, .quiz-stage, .quiz-progress-wrap, .progress-head, .review-list, .mistake-row, .launcher')));
        t.check(`${route}: redirects to #/login with no app content`, hash.startsWith('#/login') && !appShown, `hash=${hash} appShown=${appShown}`);
      }
      await t.shot('login');
      await openRoute(page, '/register');
      await page.getByRole('heading', { level: 1, name: 'Create your account.' }).waitFor({ timeout: 15_000 });
      t.check('#/register shows the register screen for signed-out visitors', (await page.evaluate(() => location.hash)).startsWith('#/register'));
      const body = await page.locator('body').innerText();
      t.check('auth screens have no bypass link to the app', !/Continue to KET Words|Enter without|Skip sign/i.test(body));

      // Deep-link restoration: sign in from the #/progress redirect and land on Progress.
      await openRoute(page, '/progress');
      await page.getByRole('heading', { level: 1, name: 'Welcome back.' }).waitFor({ timeout: 15_000 });
      const user = await t.newUser('ui06b');
      await page.getByLabel(/^Username$/i).fill(user.username);
      await page.getByLabel(/^Password$/i).fill(user.password);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: 'Progress' }).waitFor({ timeout: 15_000 });
      t.check('deep link: after login the user lands on #/progress', (await page.evaluate(() => location.hash)) === '#/progress', await page.evaluate(() => location.hash));

      // Signed-in users are redirected away from the auth screens.
      for (const route of ['/login', '/register']) {
        await openRoute(page, route);
        await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
        t.check(`signed-in visitor at #${route} is redirected to Home`, (await page.evaluate(() => location.hash)) === '#/' || (await page.evaluate(() => location.hash)) === '', await page.evaluate(() => location.hash));
      }
      t.check('signed-in Home has no overflow', (await noOverflow(page)).ok, JSON.stringify(await overflow(page)));
    },
  },
  {
    id: 'AUTH-11',
    title: 'UI register (validation) / home / account menu / sign out / wrong-password alert / login',
    tag: 'auth11',
    auth: false,
    async run(t) {
      const page = t.page;
      const creds = makeCredentials('auth11');
      await openRoute(page, '/register');
      await page.getByRole('heading', { level: 1, name: 'Create your account.' }).waitFor({ timeout: 15_000 });
      // Empty submit -> client-side validation messages under the fields.
      await page.getByRole('button', { name: 'Create account', exact: true }).click();
      await page.waitForFunction(() => document.querySelectorAll('.field__error').length >= 2);
      t.check('empty register submit shows inline field errors', (await page.locator('.field__error').count()) >= 2, String(await page.locator('.field__error').count()));
      t.check('register form has no email field', (await page.getByLabel('Email').count()) === 0);
      // Bad values.
      await page.getByLabel('Username').fill('bad name!');
      await page.getByLabel('Password').fill('        ');
      await page.getByRole('button', { name: 'Create account', exact: true }).click();
      const errTexts = (await page.locator('.field__error').allInnerTexts()).join(' | ');
      t.check('invalid username/password show field errors', /username|3|32/i.test(errTexts) && /password|whitespace/i.test(errTexts), errTexts.slice(0, 160));
      await t.shot('register-errors');
      // Valid registration.
      await page.getByLabel('Username').fill(creds.username);
      await page.getByLabel('Password').fill(creds.password);
      await page.getByRole('button', { name: 'Create account', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      t.check('valid registration lands on Home', (await page.evaluate(() => location.hash)) === '#/', await page.evaluate(() => location.hash));
      t.check('signed-in username is shown in the topbar (first English letter capitalized)', ((await page.locator('.account-name').innerText()) || '').trim() === displayUsername(creds.username), ((await page.locator('.account-name').innerText()) || '').trim());
      const cookieVisible = await page.evaluate(() => document.cookie.includes('ket_session'));
      t.check('session cookie is HttpOnly (not readable from document.cookie)', !cookieVisible);
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      t.check('reload keeps the user signed in', ((await page.locator('.account-name').innerText()) || '').trim() === displayUsername(creds.username));
      await t.shot('home');
      // Account menu + auto-play switch + sign out.
      const panel = await openAccountMenu(page, creds.username);
      const panelText = (await panel.innerText()).replace(/\s+/g, ' ');
      t.check('account panel shows the username only (capitalized display name, no email)', panelText.includes(displayUsername(creds.username)) && !/email/i.test(panelText), panelText.slice(0, 100));
      t.check('account panel has the current Auto-play/effects switches', (await panel.getByRole('checkbox', { name: /Auto-play audio/i }).count()) === 1 && (await panel.getByRole('checkbox', { name: /Sound effects/i }).count()) === 1);
      await panel.getByRole('button', { name: 'Sign out', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: 'Welcome back.' }).waitFor({ timeout: 15_000 });
      t.check('Sign out returns to the login screen', (await page.evaluate(() => location.hash)).startsWith('#/login'), await page.evaluate(() => location.hash));
      const me = await page.evaluate(async () => (await fetch('/api/auth/me', { credentials: 'same-origin' })).status);
      t.check('session is gone after Sign out (GET /api/auth/me -> 401)', me === 401, String(me));
      // Wrong password -> inline alert, no navigation.
      t.allowNetwork(/^401 POST .*\/api\/auth\/login$/);
      await page.getByLabel(/^Username$/i).fill(creds.username);
      await page.getByLabel(/^Password$/i).fill('DefinitelyWrong!1');
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      const alert = page.locator('.form-alert[role="alert"]');
      await alert.waitFor({ timeout: 10_000 });
      t.check('wrong password shows the form alert', /Incorrect username or password/i.test((await alert.innerText()) || ''), ((await alert.innerText()) || '').slice(0, 100));
      t.check('wrong password stays on #/login without app content', (await page.evaluate(() => location.hash)).startsWith('#/login') && (await page.locator('.hero').count()) === 0);
      await t.shot('login-alert');
      // Correct login.
      await page.getByLabel(/^Password$/i).fill(creds.password);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      t.check('correct login lands on Home', ((await page.locator('.account-name').innerText()) || '').trim() === displayUsername(creds.username));
    },
  },
  {
    id: 'STREAK-01',
    title: 'Home has no day-streak metric or wording',
    tag: 'strk01',
    viewports: ['desktop', 'mobile'],
    prepare: seedHomeProgress,
    async run(t) {
      await openRoute(t.page, '/');
      await t.page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      const text = await bodyText(t.page);
      t.check('visible Home text contains no day-streak wording', !DAY_STREAK_RE.test(text), (text.match(DAY_STREAK_RE) || [''])[0]);
      t.check('visible Home text does not contain the word "streak" at all', !/streak/i.test(text), text.slice(Math.max(0, text.search(/streak/i) - 40), text.search(/streak/i) + 40));
      const labels = (await metrics(t.page, '.metrics-panel[aria-label="Progress at a glance"] .metric')).pairs.map((p) => p.label);
      t.check('Home metrics are explored / learned / accuracy, no streak and no daily-goal metric', JSON.stringify(labels) === JSON.stringify(['Explored', 'Learned', 'Accuracy']), labels.join(','));
      await t.shot('home');
    },
  },
  {
    id: 'STREAK-02',
    title: 'Progress has no day-streak metric or wording; today\'s totals remain informational',
    tag: 'strk02',
    viewports: ['desktop', 'mobile'],
    prepare: seedHomeProgress,
    async run(t) {
      await openRoute(t.page, '/progress');
      await t.page.getByRole('heading', { level: 1, name: 'Progress' }).waitFor({ timeout: 15_000 });
      const text = await bodyText(t.page);
      t.check('visible Progress text contains no day-streak wording', !DAY_STREAK_RE.test(text), (text.match(DAY_STREAK_RE) || [''])[0]);
      t.check('visible Progress text does not contain the word "streak" at all', !/streak/i.test(text));
      const labels = (await metrics(t.page, '.progress-main .metrics-panel .metric')).pairs.map((p) => p.label);
      t.check('Progress metrics are Explored, Accuracy, Learned, Tests (no streak metric)', JSON.stringify(labels) === JSON.stringify(['Explored', 'Accuracy', 'Learned', 'Tests']), labels.join(','));
      t.check('no aria/title carries "streak" on Progress', (await streakAttributes(t.page)).length === 0, (await streakAttributes(t.page)).join(' | '));
      await t.shot('progress', { fullPage: true });
    },
  },
  {
    id: 'STREAK-04',
    title: 'no daily-practice requirement: a user with 0 answers today can start a test immediately',
    tag: 'strk04',
    async run(t) {
      const page = t.page;
      await openRoute(page, '/');
      await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      const home = await bodyText(page);
      t.check('Home has no daily-practice/streak gate copy', !/daily practice|practice today|keep your streak|must practise|每日练习|每日一练/i.test(home));
      const homeMetrics = await metrics(page, '.metrics-panel[aria-label="Progress at a glance"] .metric');
      t.check('Home has no daily-goal metric (only Explored, Learned, Accuracy)', JSON.stringify(Object.keys(homeMetrics.map)) === JSON.stringify(['Explored', 'Learned', 'Accuracy']), JSON.stringify(homeMetrics.map));
      await page.locator('.library-card').filter({ hasText: 'Unit Words' }).click();
      await page.getByRole('heading', { level: 1, name: 'Unit Words' }).waitFor({ timeout: 15_000 });
      // Whole-library tests start from the library header's Quick test page.
      await page.locator('.library-header__quick-test').click();
      await page.getByRole('heading', { level: 1, name: 'Quick test · Unit Words' }).waitFor({ timeout: 15_000 });
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      await page.locator('.launcher a.btn-primary').click();
      await waitQuizLoaded(page);
      await waitQuestion(page, 1);
      const q = await questionInfo(page);
      t.check('a fresh user with 0 answers today starts a quiz immediately', q.number === 1 && q.total === 10, q.text);
      const quizText = await bodyText(page);
      t.check('quiz has no daily-practice gate message', !/daily practice|practice today|keep your streak|must practise|每日练习|每日一练/i.test(quizText));
      t.check('no blocking dialog is shown', (await page.locator('[role="dialog"]').count()) === 0);
      const session = await latestActiveSession(page);
      t.check('session created with plannedCount 10', session?.plannedCount === 10 && session?.entryIds.length === 10, JSON.stringify({ planned: session?.plannedCount, n: session?.entryIds.length }));
      await page.locator('.quiz-toolbar .btn-muted').click();
      await page.getByRole('heading', { level: 1, name: 'Unit Words' }).waitFor({ timeout: 15_000 });
      t.check('Exit returns to the Unit Words library', page.url().includes('#/units'), page.url());
      await t.shot('home-zero-today', { fullPage: true });
    },
  },
  {
    id: 'STREAK-05',
    title: 'quiz metrics panel has no day-streak (Correct, Accuracy, Combo, Learned)',
    tag: 'strk05',
    async run(t) {
      await startDirect(t.page, 'topics', 'topic-14', 'en-zh', 10);
      await waitQuestion(t.page, 1);
      const m = await metrics(t.page);
      t.check('quiz metric labels are Correct/Accuracy/Combo/Learned', JSON.stringify(m.pairs.map((p) => p.label)) === JSON.stringify(['Correct', 'Accuracy', 'Combo', 'Learned']), JSON.stringify(m.pairs));
      t.check('no quiz metric label mentions a streak', !m.pairs.some((p) => /streak/i.test(p.label)));
      const text = await bodyText(t.page);
      t.check('quiz text has no "streak" wording', !/streak/i.test(text), text.slice(Math.max(0, text.search(/streak/i) - 40), text.search(/streak/i) + 40));
      await t.shot('metrics');
    },
  },
  {
    id: 'UI-07',
    title: 'accessibility baseline: h1/labels/names, focus ring, keyboard quiz path, reduced motion',
    tag: 'ui07',
    prepare: seedHomeProgress,
    async run(t) {
      const page = t.page;
      await openRoute(page, '/');
      await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      // h1 on main screens.
      for (const [route, heading] of [['/progress', 'Progress'], ['/mistakes', 'Mistakes']]) {
        await openRoute(page, route);
        await page.getByRole('heading', { level: 1, name: heading }).waitFor({ timeout: 15_000 });
        t.check(`${route} has an h1`, (await page.locator('h1').count()) >= 1);
      }
      await openRoute(page, '/');
      await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      // Interactive elements have accessible names; inputs are labelled.
      const unnamed = await page.evaluate(() => {
        const issues = [];
        const nameOf = (el) => {
          const aria = el.getAttribute('aria-label');
          if (aria && aria.trim()) return aria.trim();
          const labelledBy = el.getAttribute('aria-labelledby');
          if (labelledBy) {
            const text = labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').trim();
            if (text) return text;
          }
          if (el.labels && el.labels.length) {
            const text = [...el.labels].map((l) => l.textContent || '').join(' ').trim();
            if (text) return text;
          }
          const title = el.getAttribute('title');
          if (title && title.trim()) return title.trim();
          const text = (el.innerText || el.textContent || '').trim();
          if (text) return text;
          return (el.getAttribute('placeholder') || '').trim();
        };
        for (const el of document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea')) {
          const style = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          if (style.visibility === 'hidden' || style.display === 'none' || rect.width === 0 || rect.height === 0) continue;
          if (!nameOf(el)) issues.push(`${el.tagName.toLowerCase()}[${el.getAttribute('class') || ''}]`);
        }
        return issues;
      });
      t.check('every visible button/link/input on Home has an accessible name', unnamed.length === 0, unnamed.slice(0, 6).join(', '));
      // Keyboard focus ring: Tab a few times and inspect the focused element.
      const focusSamples = [];
      for (let i = 0; i < 4; i += 1) {
        await page.keyboard.press('Tab');
        focusSamples.push(
          await page.evaluate(() => {
            const el = document.activeElement;
            if (!el) return { tag: null };
            const s = getComputedStyle(el);
            return { tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 30), outlineStyle: s.outlineStyle, outlineWidth: s.outlineWidth, boxShadow: s.boxShadow !== 'none' };
          }),
        );
      }
      t.info('focus samples', focusSamples);
      const ring = focusSamples.some((f) => f.tag && ((f.outlineStyle !== 'none' && parseFloat(f.outlineWidth || '0') > 0) || f.boxShadow));
      t.check('keyboard focus shows a visible focus indicator', ring, JSON.stringify(focusSamples));

      // Quiz: keyboard-only answer path (wrong -> alert/live feedback -> OK via Enter; correct via Enter).
      await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      await waitQuestion(page, 1);
      const byId = await entryMap();
      const session = await latestActiveSession(page);
      const entries = session.entryIds.map((id) => byId.get(id));
      const buttons = page.locator('.answers .answer');
      const correctIndex = await correctOptionIndex(page, entries[0], 'en-zh');
      const wrongIndex = correctIndex === 0 ? 1 : 0;
      await buttons.nth(wrongIndex).focus();
      await page.keyboard.press('Enter');
      await page.waitForSelector('.feedback');
      const wrongFb = await feedbackState(page);
      t.check('keyboard (Enter) submits a wrong answer', wrongFb.title === 'Not quite.', wrongFb.title);
      t.check('feedback is announced via a live region (role=status aria-live=polite)', wrongFb.feedbackRole === 'status' && wrongFb.feedbackLive === 'polite');
      t.check('wrong feedback shows the correct meaning text', /Correct meaning:/.test(wrongFb.text) && wrongFb.text.includes(entries[0].clue), wrongFb.text.slice(0, 100));
      const ok = page.getByRole('button', { name: 'OK', exact: true });
      await ok.focus();
      await page.keyboard.press('Enter');
      await waitQuestion(page, 2);
      t.check('Enter on the focused OK button advances to the next question', (await questionInfo(page)).number === 2);
      // Q2 correct via keyboard: focus the correct option, Enter.
      const sessionNow = await latestActiveSession(page);
      const entriesNow = sessionNow.entryIds.map((id) => byId.get(id));
      const buttons2 = page.locator('.answers .answer');
      const correct2 = await correctOptionIndex(page, entriesNow[1], 'en-zh');
      await buttons2.nth(correct2).focus();
      await page.keyboard.press('Enter');
      await page.waitForSelector('.feedback');
      const okFb = await feedbackState(page);
      t.check('keyboard (Enter) submits a correct answer', okFb.title === 'Correct!', okFb.title);

      // Reduced motion: a second context with prefers-reduced-motion: reduce.
      const reducedPage = await t.openPage({ label: 'reduced', auth: t.user, reducedMotion: 'reduce' });
      await openRoute(reducedPage, '/');
      await reducedPage.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      const motion = await reducedPage.evaluate(() => {
        const media = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const samples = [];
        for (const sel of ['.hero', '.library-card', '.btn-primary', '.wotd-inline', '.library-card .progress-fill']) {
          const el = document.querySelector(sel);
          if (!el) continue;
          const s = getComputedStyle(el);
          samples.push({ sel, transitionDuration: s.transitionDuration, animationDuration: s.animationDuration, animationName: s.animationName });
        }
        return { media, samples };
      });
      t.info('reduced-motion samples', motion);
      const seconds = (value) => Math.max(...String(value || '0s').split(',').map((v) => parseFloat(v) || 0));
      t.check('prefers-reduced-motion is honoured by the browser context', motion.media === true);
      t.check('reduced motion: animations/transitions are near-zero on Home elements', motion.samples.length > 0 && motion.samples.every((s) => seconds(s.transitionDuration) <= 0.05 && (s.animationName === 'none' || seconds(s.animationDuration) <= 0.05)), JSON.stringify(motion.samples));
    },
  },
];

// Exported for reuse by the sweep spec.
export { streakAttributes, seedHomeProgress };