// t8 browser QA — route/console/overflow sweep (UI-08) and progress persistence UI (PROG-02).
import {
  openRoute, waitQuizLoaded, waitQuestion, questionInfo, metrics, latestActiveSession, apiGet, progressData,
  mistakesData, bodyText, noOverflow, overflow, startDirect, entryMap, answerText, wrongAnswerText,
  DAY_STREAK_RE, displayUsername,
} from '../lib/quiz.mjs';
import { seedHomeProgress } from './auth-home.mjs';
import { sleep } from '../lib/quiz.mjs';

async function seedLight(user) {
  const byId = await entryMap();
  await user.client.post('/api/answers', { entryId: byId.get('units:unit-01:able').id, mode: 'en-zh', answer: wrongAnswerText('en-zh') });
  await sleep(15);
  const s = await user.client.post('/api/sessions', { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 10 });
  const session = s.body.session;
  const entry = byId.get(session.entryIds[0]);
  await user.client.post('/api/answers', { entryId: entry.id, mode: 'en-zh', answer: answerText(entry, 'en-zh'), sessionId: session.id });
  await user.client.post(`/api/sessions/${session.id}/complete`);
  await user.client.post('/api/answers', { entryId: byId.get('units:unit-01:abroad').id, mode: 'en-zh', answer: answerText(byId.get('units:unit-01:abroad'), 'en-zh') });
}

async function progressSnapshot(t, page) {
  const api = await progressData(page);
  const mistakes = await mistakesData(page);
  const ui = await metrics(page, '.progress-main .metrics-panel .metric');
  return {
    api: {
      practised: api.summary.practised,
      accuracy: api.summary.accuracy,
      learned: api.summary.learned,
      tests: api.summary.testsCompleted,
      totalAnswers: api.summary.totalAnswers,
      mistakes: mistakes.map((m) => m.entry.term).sort(),
      sessions: api.sessions.map((s) => s.id),
    },
    ui: {
      metrics: ui.map,
      reviewText: ((await page.locator('.review-list').innerText()) || '').replace(/\s+/g, ' ').trim(),
      reviewRows: await page.locator('.review-list .review-row').count(),
      sessionRows: await page.locator('.session-row').count(),
    },
  };
}

function sameUi(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export const cases = [
  {
    id: 'UI-08',
    title: 'route sweep (Home/libraries/group/mistakes/progress/4 quiz modes): no console errors, no failed APIs, no horizontal overflow',
    tag: 'ui08',
    viewports: ['desktop', 'mobile'],
    prepare: seedLight,
    async run(t) {
      const page = t.page;
      const topics = await t.api.get('/api/libraries/topics');
      const topic14Title = topics.body.groups.find((g) => g.id === 'topic-14')?.title || 'topic-14';
      const routes = [
        { path: '/', heading: 'Test your KET words.', shot: 'home' },
        { path: '/units', heading: 'Unit Words', shot: 'units' },
        { path: '/topics', heading: 'Topic Words', shot: null },
        { path: '/roots', heading: 'Roots & Affixes', shot: null },
        { path: '/units/unit-01', heading: 'Unit 01', shot: 'group' },
        { path: '/topics/topic-14', heading: topic14Title, shot: null },
        { path: '/roots/prefixes', heading: 'Prefixes', shot: null },
        { path: '/mistakes', heading: 'Mistakes', shot: 'mistakes' },
        { path: '/progress', heading: 'Progress', shot: 'progress' },
      ];
      for (const route of routes) {
        await openRoute(page, route.path);
        await page.getByRole('heading', { level: 1, name: route.heading }).waitFor({ timeout: 15_000 });
        const noOv = await noOverflow(page);
        t.check(`${route.path}: heading "${route.heading}" + no horizontal overflow`, noOv.ok, JSON.stringify(noOv));
        if (route.shot) await t.shot(route.shot, { fullPage: true });
      }
      // Nav shell per viewport.
      await openRoute(page, '/');
      await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      if (t.viewportName === 'desktop') {
        t.check('desktop 1440: top toolbar visible, mobile nav hidden', (await page.locator('.main-toolbar').isVisible()) && !(await page.locator('.mobile-nav').isVisible()));
        t.check('desktop toolbar includes the Mistakes link', ((await page.locator('.main-toolbar').innerText()) || '').includes('Mistakes'));
        // Breakpoint spot check: 921 desktop toolbar, 920 mobile nav.
        await page.setViewportSize({ width: 921, height: 900 });
        await sleep(150);
        const at921 = { toolbar: await page.locator('.main-toolbar').isVisible(), mobile: await page.locator('.mobile-nav').isVisible(), noOv: (await noOverflow(page)).ok };
        await page.setViewportSize({ width: 920, height: 900 });
        await sleep(150);
        const at920 = { toolbar: await page.locator('.main-toolbar').isVisible(), mobile: await page.locator('.mobile-nav').isVisible(), noOv: (await noOverflow(page)).ok };
        t.check('breakpoint: 921px shows desktop toolbar, no overflow', at921.toolbar && !at921.mobile && at921.noOv, JSON.stringify(at921));
        t.check('breakpoint: 920px switches to mobile nav, no overflow', at920.mobile && !at920.toolbar && at920.noOv, JSON.stringify(at920));
        await page.setViewportSize({ width: 1440, height: 960 });
        await sleep(150);
      } else {
        t.check('mobile 390: mobile nav visible with 6 destinations incl. Mistakes; desktop toolbar hidden', (await page.locator('.mobile-nav').isVisible()) && (await page.locator('.mobile-nav__link').count()) === 6 && ((await page.locator('.mobile-nav').innerText()) || '').includes('Mistakes') && !(await page.locator('.main-toolbar').isVisible()), (await page.locator('.mobile-nav').innerText()).replace(/\s+/g, ' '));
      }
      // Quiz in all four modes (10 questions on unit-01).
      for (const mode of ['en-zh', 'zh-en', 'spelling', 'mixed']) {
        const session = await startDirect(page, 'units', 'unit-01', mode, 10);
        await waitQuestion(page, 1);
        const q = await questionInfo(page);
        t.check(`quiz ${mode}: starts with 10 questions (${q.text})`, q.total === 10 && q.number === 1 && session?.plannedCount === 10, q.text);
        const prevVis = await page.getByRole('button', { name: 'Previous', exact: true }).isVisible();
        const nextVis = await page.getByRole('button', { name: 'Next', exact: true }).isVisible();
        t.check(`quiz ${mode}: Previous and Next are visible`, prevVis && nextVis);
        if (mode === 'spelling') {
          t.check('spelling quiz shows the typed-answer input', (await page.locator('#spelling-answer').count()) === 1 && (await page.locator('#spelling-answer').isVisible()));
        } else if (mode === 'en-zh') {
          t.check('en-zh quiz shows prompt word + audio button', (await page.locator('.prompt-word').count()) === 1 && (await page.locator('.prompt-row .audio-button').count()) === 1);
        }
        t.check(`quiz ${mode}: no day-streak wording on quiz`, !DAY_STREAK_RE.test(await bodyText(page)));
        const noOv = await noOverflow(page);
        t.check(`quiz ${mode}: no horizontal overflow`, noOv.ok, JSON.stringify(noOv));
        await t.shot(`quiz-${mode}`);
      }
      // Signed-out auth screens are also clean at this viewport (separate context, no cookie).
      const anon = await t.openPage({ label: 'anon', auth: 'none' });
      for (const [path, heading] of [['/login', 'Welcome back.'], ['/register', 'Create your account.']]) {
        await openRoute(anon, path);
        await anon.getByRole('heading', { level: 1, name: heading }).waitFor({ timeout: 15_000 });
        const noOv = await noOverflow(anon);
        t.check(`auth ${path}: heading + no horizontal overflow`, noOv.ok, JSON.stringify(noOv));
        await t.shotPage(anon, `auth-${path.slice(1)}`, { fullPage: false });
      }
    },
  },
  {
    id: 'PROG-02',
    title: 'progress persists after reload, storage clear and in a fresh browser context; values come from the server',
    tag: 'prog02',
    viewports: ['desktop', 'mobile'],
    prepare: seedHomeProgress,
    async run(t) {
      const page = t.page;
      await openRoute(page, '/progress');
      await page.getByRole('heading', { level: 1, name: 'Progress' }).waitFor({ timeout: 15_000 });
      const first = await progressSnapshot(t, page);
      t.info('progress at load', first);
      t.check('initial UI matches API (metrics + review rows + session rows)', sameUi(first.ui.metrics, {
        Explored: String(first.api.practised),
        Accuracy: first.api.accuracy === null ? '—' : `${first.api.accuracy}%`,
        Learned: String(first.api.learned),
        Tests: String(first.api.tests),
      }) && first.ui.reviewRows === first.api.mistakes.length && first.ui.sessionRows === first.api.sessions.length, JSON.stringify({ ui: first.ui, api: first.api }));
      t.check('initial state has a learned entry, an active mistake and a completed test', first.api.learned >= 1 && first.api.mistakes.length === 1 && first.api.tests === 1, JSON.stringify(first.api));
      t.check('review card lists the active mistake term', first.ui.reviewText.includes('able'), first.ui.reviewText.slice(0, 80));

      // Reload: server-backed state re-fetched.
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('heading', { level: 1, name: 'Progress' }).waitFor({ timeout: 15_000 });
      const afterReload = await progressSnapshot(t, page);
      t.check('after reload: metrics, review rows and session rows are identical', sameUi(afterReload.ui, first.ui) && sameUi(afterReload.api, first.api), JSON.stringify({ before: first.ui, after: afterReload.ui }));

      // Clear browser storage: state must still be identical (server source of truth).
      const storage = await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
        return { local: localStorage.length, session: sessionStorage.length };
      });
      t.check('localStorage/sessionStorage are empty after clear', storage.local === 0 && storage.session === 0, JSON.stringify(storage));
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('heading', { level: 1, name: 'Progress' }).waitFor({ timeout: 15_000 });
      const afterClear = await progressSnapshot(t, page);
      t.check('after clearing storage + reload: progress identical (no browser-local progress)', sameUi(afterClear.ui, first.ui) && sameUi(afterClear.api, first.api), JSON.stringify({ before: first.ui, after: afterClear.ui }));

      // Home after storage clear still shows the account + learned count from the server.
      await openRoute(page, '/');
      await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      t.check('Home still shows the signed-in username after storage clear', ((await page.locator('.account-name').innerText()) || '').trim() === displayUsername(t.user.username));
      const homeMetrics = await metrics(page, '.metrics-panel[aria-label="Progress at a glance"] .metric');
      t.check('Home metrics still reflect the server progress after storage clear', homeMetrics.map.Learned === String(first.api.learned) && homeMetrics.map.Explored === String(first.api.practised), JSON.stringify(homeMetrics.map));

      // Fresh browser context ("new device") with the same account: same progress UI.
      const freshPage = await t.openPage({ label: 'fresh-context', auth: t.user });
      await openRoute(freshPage, '/progress');
      await freshPage.getByRole('heading', { level: 1, name: 'Progress' }).waitFor({ timeout: 15_000 });
      const inFresh = await progressSnapshot(t, freshPage);
      t.check('fresh browser context sees the same progress (server-backed, survives new session)', sameUi(inFresh.ui, first.ui) && sameUi(inFresh.api, first.api), JSON.stringify({ before: first.ui, fresh: inFresh.ui }));
      await t.shotPage(freshPage, 'fresh-context', { fullPage: true });
    },
  },
];