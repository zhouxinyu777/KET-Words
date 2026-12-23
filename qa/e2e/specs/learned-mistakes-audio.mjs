// t8 browser QA — mistakes review/re-test UI, auto-play audio switch & speech
// (plan: MISTAKE-04, MISTAKE-05, AUDIO-01..AUDIO-06; LEARNED badge is also covered in UI-03).
import {
  openRoute, waitQuizLoaded, waitQuestion, waitAdvance, waitResults, questionInfo, feedbackState, metrics,
  detectMode, submitAnswer, answerAndAdvance, latestActiveSession, apiGet, mistakesData, progressData,
  audibleSpoken, startDirect, entryMap, spokenForm, apiAnswer, sleep, bodyText, noOverflow, overflow,
  openAccountMenu, openQuizSettings, sameJson,
} from '../lib/quiz.mjs';

async function groupEntries(client, bank, groupId) {
  const res = await client.get(`/api/libraries/${bank}`);
  return res.body.entries.filter((e) => e.groupId === groupId);
}

function trackPosts(page) {
  const state = { sessions: [], answers: [], settings: [] };
  page.on('request', (request) => {
    const method = request.method();
    if (method !== 'POST' && method !== 'PATCH') return;
    let body = null;
    try {
      body = JSON.parse(request.postData() || 'null');
    } catch {
      body = null;
    }
    if (request.url().endsWith('/api/sessions')) state.sessions.push(body);
    else if (request.url().endsWith('/api/answers')) state.answers.push(body);
    else if (request.url().endsWith('/api/auth/settings')) state.settings.push(body);
  });
  return state;
}

async function waitMe(page, predicate, { timeout = 6000 } = {}) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeout) {
    const me = await apiGet(page, '/api/auth/me');
    last = me.body?.user ?? null;
    if (last && predicate(last)) return last;
    await sleep(80);
  }
  throw new Error(`autoPlayAudio state did not reach expected value; last=${JSON.stringify(last)}`);
}

async function waitForHref(page, locator, fragment, { timeout = 4000 } = {}) {
  const start = Date.now();
  let href = '';
  while (Date.now() - start < timeout) {
    href = (await locator.getAttribute('href')) || '';
    if (href.includes(fragment)) return href;
    await sleep(60);
  }
  throw new Error(`href did not include ${fragment}; last=${href}`);
}

async function goMistakes(page) {
  await openRoute(page, '/mistakes');
  await page.getByRole('heading', { level: 1, name: 'Mistakes' }).waitFor({ timeout: 15_000 });
}

async function countText(page) {
  return ((await page.locator('.mistakes-count').innerText()) || '').replace(/\s+/g, ' ').trim();
}

async function selectMistakeMode(page, modeName) {
  await page.locator('.mistakes-modes .mode-choice').filter({ hasText: modeName }).first().click();
}

// Prepare helpers -------------------------------------------------------------------------

async function seedTwoTopic14Mistakes(user) {
  const entries = await groupEntries(user.client, 'topics', 'topic-14');
  await apiAnswer(user.client, entries[0], 'en-zh', false);
  await sleep(20);
  await apiAnswer(user.client, entries[1], 'en-zh', false);
}

async function enableAutoPlay(user) {
  const res = await user.client.patch('/api/auth/settings', { autoPlayAudio: true });
  if (res.status !== 200) throw new Error(`could not enable autoPlayAudio: ${res.status}`);
}

export const cases = [
  {
    id: 'MISTAKE-05',
    title: 'Mistakes page empty state, active rows with Missed-once/twice counts and newest-first order',
    tag: 'mk05',
    async run(t) {
      const page = t.page;
      const byId = await entryMap();
      await goMistakes(page);
      t.check('empty state: 0 active mistakes', (await countText(page)) === '0 active mistakes', await countText(page));
      t.check('empty state: no mistake rows', (await page.locator('.mistake-row').count()) === 0);
      const emptyText = await bodyText(page);
      t.check('empty state: no active mistakes message', /No active mistakes/.test(emptyText));
      t.check('empty state: no re-test link', (await page.getByRole('link', { name: /Re-test all mistakes/ }).count()) === 0);
      t.check('empty state has no horizontal overflow', (await noOverflow(page)).ok, JSON.stringify(await overflow(page)));
      await t.shot('empty', { fullPage: true });

      // Seed: abroad wrong, able wrong, abroad wrong again (newest) => abroad count 2 first, able count 1.
      await apiAnswer(t.api, byId.get('units:unit-01:abroad'), 'en-zh', false);
      await sleep(25);
      await apiAnswer(t.api, byId.get('units:unit-01:able'), 'en-zh', false);
      await sleep(25);
      await apiAnswer(t.api, byId.get('units:unit-01:abroad'), 'en-zh', false);
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('heading', { level: 1, name: 'Mistakes' }).waitFor({ timeout: 15_000 });
      const rows = page.locator('.mistake-row');
      t.check('two active mistakes listed', (await rows.count()) === 2, String(await rows.count()));
      t.check('count text is "2 active mistakes"', (await countText(page)) === '2 active mistakes', await countText(page));
      const firstRow = ((await rows.nth(0).innerText()) || '').replace(/\s+/g, ' ');
      const secondRow = ((await rows.nth(1).innerText()) || '').replace(/\s+/g, ' ');
      t.check('rows are newest mistake first (abroad), then able', firstRow.includes('abroad') && secondRow.includes('able'), `${firstRow.slice(0, 50)} || ${secondRow.slice(0, 50)}`);
      t.check('row count labels: "Missed 2 times" then "Missed once"', ((await rows.nth(0).locator('.mistake-row__count').innerText()) || '').trim() === 'Missed 2 times' && ((await rows.nth(1).locator('.mistake-row__count').innerText()) || '').trim() === 'Missed once', `${(await rows.nth(0).locator('.mistake-row__count').innerText())} | ${(await rows.nth(1).locator('.mistake-row__count').innerText())}`);
      t.check('re-test link is shown when mistakes exist', (await page.getByRole('link', { name: /Re-test all mistakes/ }).count()) === 1);
      await t.shot('two-mistakes', { fullPage: true });
    },
  },
  {
    id: 'MISTAKE-04',
    title: 'mistakes page lists active mistakes and re-tests all of them; two consecutive corrects clear each; empty state + NO_MISTAKES error',
    tag: 'mk04',
    prepare: seedTwoTopic14Mistakes,
    async run(t) {
      const page = t.page;
      const posts = trackPosts(page);
      const byId = await entryMap();
      const mistakesRes = await t.api.get('/api/mistakes');
      const mistakes = mistakesRes.body.mistakes;
      const expectedOrder = mistakes.map((m) => m.entryId); // newest first, e.g. [e2, e1]
      t.info('mistakes', mistakes.map((m) => ({ id: m.entryId, count: m.mistakeCount })));
      await goMistakes(page);
      t.check('two active mistake rows are listed with their terms', (await page.locator('.mistake-row').count()) === 2 && ((await page.locator('.mistake-row').allInnerTexts()).join(' ').includes(byId.get(expectedOrder[0]).term)), String(await page.locator('.mistake-row').count()));
      t.check('count text is "2 active mistakes"', (await countText(page)) === '2 active mistakes', await countText(page));
      await t.shot('list', { fullPage: true });

      const retestLink = page.getByRole('link', { name: /Re-test all mistakes/ });
      await selectMistakeMode(page, 'Meaning match');
      const href = await waitForHref(page, retestLink, '/test/mistakes/all/en-zh');
      t.check('choosing Meaning match links to #/test/mistakes/all/en-zh', href.includes('/test/mistakes/all/en-zh'), href);
      await retestLink.click();
      await waitQuizLoaded(page);
      await waitQuestion(page, 1);
      t.check('re-test runs all active mistakes: "Question 1 of 2"', (await questionInfo(page)).text === 'Question 1 of 2', (await questionInfo(page)).text);
      t.check('quiz toolbar labels the scope "Mistakes re-test"', ((await page.locator('.quiz-toolbar').innerText()) || '').includes('Mistakes re-test'), ((await page.locator('.quiz-toolbar').innerText()) || '').replace(/\s+/g, ' ').slice(0, 80));
      t.check('session POST = {scopeType:"mistakes", mode:"en-zh", plannedCount:"all", shuffle:true}', sameJson(posts.sessions.at(-1), { scopeType: 'mistakes', mode: 'en-zh', plannedCount: 'all', shuffle: true }), JSON.stringify(posts.sessions.at(-1)));
      const s1 = await latestActiveSession(page);
      t.check('mistakes session: scopeType mistakes, plannedCount 2, entryIds = both active mistakes (shuffled)', s1?.scopeType === 'mistakes' && s1.plannedCount === 2 && JSON.stringify([...s1.entryIds].sort()) === JSON.stringify([...expectedOrder].sort()), JSON.stringify({ scope: s1?.scopeType, planned: s1?.plannedCount, ids: s1?.entryIds }));
      await t.shot('retest-question');

      // Re-test 1: both mistakes answered correctly once -> still active, no LEARNED yet; results.
      const entryQ1 = byId.get(s1.entryIds[0]);
      const entryQ2 = byId.get(s1.entryIds[1]);
      const fb = await answerAndAdvance(page, entryQ1, true, { advance: 'auto' });
      t.check('re-test Q1: first correct after a wrong answer does not show LEARNED yet', fb.feedback.title === 'Correct!' && !fb.feedback.learned, JSON.stringify({ title: fb.feedback.title, learned: fb.feedback.learned }));
      await waitQuestion(page, 2);
      const fbQ2first = await submitAnswer(page, entryQ2, true);
      t.check('re-test Q2: first correct on the second mistake shows no LEARNED badge', fbQ2first.feedback.title === 'Correct!' && !fbQ2first.feedback.learned, JSON.stringify({ title: fbQ2first.feedback.title, learned: fbQ2first.feedback.learned }));
      const r1 = await waitResults(page);
      t.check('re-test 1 results: 2 / 2 correct', /2 \/ 2/.test(r1.ring), r1.ring);
      await page.getByRole('link', { name: 'Back to Mistakes' }).click();
      await page.getByRole('heading', { level: 1, name: 'Mistakes' }).waitFor({ timeout: 15_000 });
      t.check('after one correct re-test both mistakes are still active', (await page.locator('.mistake-row').count()) === 2 && (await countText(page)) === '2 active mistakes', `${await page.locator('.mistake-row').count()} / ${await countText(page)}`);

      // Re-test 2: Q1 same entry correct again -> LEARNED badge; Q2 correct once -> still active.
      await selectMistakeMode(page, 'Meaning match');
      await waitForHref(page, page.getByRole('link', { name: /Re-test all mistakes/ }), '/test/mistakes/all/en-zh');
      await page.getByRole('link', { name: /Re-test all mistakes/ }).click();
      await waitQuizLoaded(page);
      await waitQuestion(page, 1);
      const s2 = await latestActiveSession(page);
      t.check('second re-test still runs both active mistakes (shuffled)', s2?.plannedCount === 2 && JSON.stringify([...s2.entryIds].sort()) === JSON.stringify([...expectedOrder].sort()), JSON.stringify(s2?.entryIds));
      // Each re-test is shuffled independently: use the second session's own question order
      // (both entries are active and each must be answered correctly once in this re-test).
      const entry2Q1 = byId.get(s2.entryIds[0]);
      const entry2Q2 = byId.get(s2.entryIds[1]);
      const fb2 = await submitAnswer(page, entry2Q1, true);
      t.check('second consecutive correct in the re-test shows the LEARNED badge', fb2.feedback.title === 'Correct!' && fb2.feedback.learned && fb2.feedback.learnedText === 'LEARNED', JSON.stringify({ title: fb2.feedback.title, learned: fb2.feedback.learned, entry: entry2Q1.term }));
      await t.shot('learned-badge');
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await waitQuestion(page, 2);
      const fb3 = await submitAnswer(page, entry2Q2, true);
      t.check('Q2 in re-test 2 is also a second consecutive correct -> LEARNED badge', fb3.feedback.title === 'Correct!' && fb3.feedback.learned && fb3.feedback.learnedText === 'LEARNED', JSON.stringify({ title: fb3.feedback.title, learned: fb3.feedback.learned }));
      const r2 = await waitResults(page);
      t.check('re-test 2 results: 2 / 2 correct', /2 \/ 2/.test(r2.ring), r2.ring);
      await page.getByRole('link', { name: 'Back to Mistakes' }).click();
      await page.getByRole('heading', { level: 1, name: 'Mistakes' }).waitFor({ timeout: 15_000 });
      t.check('after each active mistake was answered correctly twice, the list is empty (0 active mistakes, no rows, no re-test link)', (await page.locator('.mistake-row').count()) === 0 && (await countText(page)) === '0 active mistakes' && (await page.getByRole('link', { name: /Re-test all mistakes/ }).count()) === 0 && /No active mistakes/.test(await bodyText(page)), `${await countText(page)}`);
      await t.shot('empty-after-retests', { fullPage: true });

      // Server state: no active mistakes, progress learned 2, tests completed 2 (each re-test cleared both).
      const progress = await progressData(page);
      t.check('server: activeMistakes 0, learned 2, testsCompleted 2, totalAnswers 6, correctAnswers 4', progress.summary.activeMistakes === 0 && progress.summary.learned === 2 && progress.summary.testsCompleted === 2 && progress.summary.totalAnswers === 6 && progress.summary.correctAnswers === 4, JSON.stringify({ active: progress.summary.activeMistakes, learned: progress.summary.learned, tests: progress.summary.testsCompleted, total: progress.summary.totalAnswers, correct: progress.summary.correctAnswers }));

      // Direct visit with no active mistakes: error state, not a broken quiz.
      t.allowNetwork(/^409 POST .*\/api\/sessions$/);
      t.allowConsole(/status of 409/);
      await openRoute(page, '/test/mistakes/all/en-zh');
      await page.waitForSelector('.quiz-state[role="alert"]', { timeout: 15_000 });
      const errText = ((await page.locator('.quiz-state').innerText()) || '').replace(/\s+/g, ' ');
      t.check('empty re-test direct URL shows "We couldn\'t start this test." error state', /We couldn.t start this test\./.test(errText), errText.slice(0, 90));
      t.check('error message says there are no active mistakes to review', /There are no active mistakes to review\./.test(errText), errText.slice(0, 140));
      t.check('error state offers Try again and Back to Mistakes', (await page.locator('.quiz-state').getByRole('button', { name: 'Try again' }).count()) === 1 && (await page.locator('.quiz-state').getByRole('link', { name: 'Back to Mistakes' }).count()) === 1);
      await t.shot('empty-error-state');
    },
  },
  {
    id: 'AUDIO-01',
    title: 'en-zh auto-play switch exists, off by default, visible for en-zh/mixed and hidden for zh-en/spelling',
    tag: 'aud01',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const page = t.page;
      await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      await waitQuestion(page, 1);
      await openQuizSettings(page);
      const toggle = page.getByRole('checkbox', { name: 'Auto-play word audio' });
      t.check('en-zh quiz shows the "Auto-play word audio" switch (in Settings on phones)', (await toggle.count()) === 1 && (await toggle.isVisible()));
      t.check('switch defaults to off (user.autoPlayAudio false)', !(await toggle.isChecked()));
      t.check('manual audio button is present in the prompt row', (await page.locator('.prompt-row .audio-button').count()) === 1 && !(await page.locator('.prompt-row .audio-button').isDisabled()));
      const me = await apiGet(page, '/api/auth/me');
      t.check('switch state comes from the server user setting', me.body?.user?.autoPlayAudio === false, JSON.stringify(me.body?.user?.autoPlayAudio));
      await t.shot('en-zh-toolbar');
      for (const mode of ['zh-en', 'spelling']) {
        await startDirect(page, 'topics', 'topic-14', mode, 10);
        await waitQuestion(page, 1);
        await openQuizSettings(page);
        const count = await page.getByRole('checkbox', { name: 'Auto-play word audio' }).count();
        const visible = count > 0 ? await page.getByRole('checkbox', { name: 'Auto-play word audio' }).isVisible() : false;
        t.check(`${mode} quiz hides the auto-play switch (no word prompt to auto-speak)`, !visible, `count=${count} visible=${visible}`);
      }
      await startDirect(page, 'topics', 'topic-14', 'mixed', 10);
      await waitQuestion(page, 1);
      await openQuizSettings(page);
      t.check('mixed quiz shows the auto-play switch', await page.getByRole('checkbox', { name: 'Auto-play word audio' }).isVisible());
    },
  },
  {
    id: 'AUDIO-02',
    title: 'toggling the quiz auto-play switch persists through PATCH /api/auth/settings and survives reload; failure keeps server state',
    tag: 'aud02',
    async run(t) {
      const page = t.page;
      const posts = trackPosts(page);
      await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      await waitQuestion(page, 1);
      await openQuizSettings(page);
      const toggle = () => page.getByRole('checkbox', { name: 'Auto-play word audio' });
      t.check('switch starts off', !(await toggle().isChecked()));
      await toggle().click();
      await waitMe(page, (u) => u.autoPlayAudio === true);
      t.check('clicking the switch sends PATCH /api/auth/settings {autoPlayAudio:true}', JSON.stringify(posts.settings.at(-1)) === JSON.stringify({ autoPlayAudio: true }), JSON.stringify(posts.settings.at(-1)));
      t.check('switch is checked and /api/auth/me reports true', (await toggle().isChecked()) && (await apiGet(page, '/api/auth/me')).body.user.autoPlayAudio === true);
      await t.shot('switch-on');
      // Reload: new quiz mount, switch restored from the server.
      await page.reload({ waitUntil: 'networkidle' });
      await waitQuizLoaded(page);
      await waitQuestion(page, 1);
      t.check('after reload the switch is still on (restored from /api/auth/me)', (await toggle().isChecked()) === true);
      // Account menu switch mirrors the same setting.
      await openRoute(page, '/');
      await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      const panel = await openAccountMenu(page, t.user.username);
      t.check('account menu auto-play switch mirrors the persisted setting (checked)', await panel.getByRole('checkbox', { name: /Auto-play audio/i }).isChecked());
      // Turn off from the quiz; persists across reload.
      await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      await waitQuestion(page, 1);
      t.check('new quiz session reflects the persisted ON state', await toggle().isChecked());
      await toggle().click();
      await waitMe(page, (u) => u.autoPlayAudio === false);
      t.check('turning off sends {autoPlayAudio:false} and persists', JSON.stringify(posts.settings.at(-1)) === JSON.stringify({ autoPlayAudio: false }) && (await toggle().isChecked()) === false);
      await page.reload({ waitUntil: 'networkidle' });
      await waitQuizLoaded(page);
      await waitQuestion(page, 1);
      t.check('after reload the switch stays off', (await toggle().isChecked()) === false);

      // Simulated server failure on PATCH: alert shown, switch stays at server value.
      t.allowNetwork(/^500 PATCH .*\/api\/auth\/settings$/);
      t.allowConsole(/status of 500/);
      await page.route('**/api/auth/settings', (route) =>
        route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Simulated failure' } }) }),
      );
      await toggle().click();
      const alert = page.locator('.toolbar-alert[role="alert"]');
      await alert.waitFor({ timeout: 8000 });
      t.check('failed settings PATCH shows a toolbar alert', ((await alert.innerText()) || '').trim().length > 0, ((await alert.innerText()) || '').trim().slice(0, 100));
      t.check('failed toggle keeps the switch at the server value (off)', (await toggle().isChecked()) === false && (await apiGet(page, '/api/auth/me')).body.user.autoPlayAudio === false);
      await t.shot('switch-failure');
      await page.unroute('**/api/auth/settings');
      await toggle().click();
      await waitMe(page, (u) => u.autoPlayAudio === true);
      t.check('after the failure clears, toggling on works again', (await toggle().isChecked()) === true);
    },
  },
  {
    id: 'AUDIO-03',
    title: 'auto-play ON speaks each newly displayed en-zh word once (en-GB, rate 0.85), not on revisit/toggle, incl. root morphemes',
    tag: 'aud03',
    prepare: enableAutoPlay,
    async run(t) {
      const page = t.page;
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const byId = await entryMap();
      const entries = session.entryIds.map((id) => byId.get(id));
      await waitQuestion(page, 1);
      await page.waitForFunction(() => (window.__qa?.spoken ?? []).filter((s) => String(s.text || '').trim().length > 0).length >= 1, null, { timeout: 4000 });
      await sleep(300);
      let spoken = await audibleSpoken(page);
      t.check('Q1 display auto-speaks the English word exactly once', spoken.length === 1 && spoken[0].text === spokenForm(entries[0].term), JSON.stringify(spoken.map((s) => s.text)));
      t.check('auto speech uses en-GB at rate 0.85 and never speaks the Chinese clue', spoken[0]?.lang === 'en-GB' && spoken[0]?.rate === 0.85 && !spoken[0]?.text.includes(entries[0].clue), JSON.stringify({ lang: spoken[0]?.lang, rate: spoken[0]?.rate }));
      t.check('switch is shown checked (user setting true)', await page.getByRole('checkbox', { name: 'Auto-play word audio' }).isChecked());
      await t.shot('q1-spoken');
      // Q1 correct -> Q2 auto-advance -> Q2 spoken once.
      await submitAnswer(page, entries[0], true);
      await waitAdvance(page, 1);
      await waitQuestion(page, 2);
      await page.waitForFunction(() => (window.__qa?.spoken ?? []).filter((s) => String(s.text || '').trim().length > 0).length >= 2, null, { timeout: 4000 });
      await sleep(350);
      spoken = await audibleSpoken(page);
      t.check('Q2 display auto-speaks its headword once (2 events total)', spoken.length === 2 && spoken[1].text === spokenForm(entries[1].term), JSON.stringify(spoken.map((s) => s.text)));
      // Revisit Q1: no re-speak; back to Q2: no re-speak.
      await page.getByRole('button', { name: 'Previous', exact: true }).click();
      await waitQuestion(page, 1);
      await sleep(450);
      t.check('revisiting Q1 does not re-speak the word', (await audibleSpoken(page)).length === 2, String((await audibleSpoken(page)).length));
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await waitQuestion(page, 2);
      await sleep(450);
      t.check('returning to Q2 does not re-speak the word', (await audibleSpoken(page)).length === 2, String((await audibleSpoken(page)).length));
      // Toggle OFF mid-question: applies from the next question; Q3 not spoken.
      const toggle = page.getByRole('checkbox', { name: 'Auto-play word audio' });
      await toggle.click();
      await waitMe(page, (u) => u.autoPlayAudio === false);
      await sleep(450);
      t.check('toggling auto-play off during a displayed question does not speak that question', (await audibleSpoken(page)).length === 2, String((await audibleSpoken(page)).length));
      await submitAnswer(page, entries[1], true);
      await waitAdvance(page, 2);
      await waitQuestion(page, 3);
      await sleep(500);
      t.check('with auto-play off, Q3 display speaks nothing', (await audibleSpoken(page)).length === 2, String((await audibleSpoken(page)).length));
      // Toggle ON mid-question Q3: next question Q4 is spoken.
      await toggle.click();
      await waitMe(page, (u) => u.autoPlayAudio === true);
      await sleep(450);
      t.check('toggling on mid-question does not speak the current Q3', (await audibleSpoken(page)).length === 2, String((await audibleSpoken(page)).length));
      await submitAnswer(page, entries[2], true);
      await waitAdvance(page, 3);
      await waitQuestion(page, 4);
      await page.waitForFunction(() => (window.__qa?.spoken ?? []).filter((s) => String(s.text || '').trim().length > 0).length >= 3, null, { timeout: 4000 });
      spoken = await audibleSpoken(page);
      t.check('the next newly displayed question (Q4) is auto-spoken once', spoken.length === 3 && spoken[2].text === spokenForm(entries[3].term), JSON.stringify(spoken.map((s) => s.text)));

      // Root-group morphemes are auto-spoken too (no manual audio button, but auto-play applies).
      // startDirect loads a fresh document, so the instrumentation log restarts at 0.
      const rootSession = await startDirect(page, 'roots', 'prefixes', 'en-zh', 10);
      const rootEntry = byId.get(rootSession.entryIds[0]);
      await waitQuestion(page, 1);
      await page.waitForFunction(() => (window.__qa?.spoken ?? []).filter((s) => String(s.text || '').trim().length > 0).length >= 1, null, { timeout: 4000 });
      await sleep(350);
      spoken = await audibleSpoken(page);
      t.check('root-group en-zh prompt auto-speaks its morpheme once (en-GB)', spoken.length === 1 && spoken[0].text === spokenForm(rootEntry.term) && spoken[0].lang === 'en-GB', JSON.stringify({ got: spoken.map((s) => s.text), expected: spokenForm(rootEntry.term) }));
    },
  },
  {
    id: 'AUDIO-04',
    title: 'auto-play OFF: no automatic speech; manual audio button still speaks; toggling on applies from the next question',
    tag: 'aud04',
    async run(t) {
      const page = t.page;
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const byId = await entryMap();
      const entries = session.entryIds.map((id) => byId.get(id));
      await waitQuestion(page, 1);
      await sleep(500);
      t.check('auto-play off: nothing spoken when Q1 is displayed', (await audibleSpoken(page)).length === 0, JSON.stringify((await audibleSpoken(page))));
      const manual = page.locator('.prompt-row .audio-button');
      await manual.click();
      await page.waitForFunction(() => (window.__qa?.spoken ?? []).filter((s) => String(s.text || '').trim().length > 0).length >= 1, null, { timeout: 4000 });
      let spoken = await audibleSpoken(page);
      t.check('manual audio button speaks the current word (en-GB)', spoken.length === 1 && spoken[0].text === spokenForm(entries[0].term) && spoken[0].lang === 'en-GB', JSON.stringify(spoken[0]));
      await t.shot('manual-audio');
      // Advance to Q2: still no automatic speech.
      await submitAnswer(page, entries[0], true);
      await waitAdvance(page, 1);
      await waitQuestion(page, 2);
      await sleep(500);
      t.check('auto-play off: Q2 display does not auto-speak', (await audibleSpoken(page)).length === 1, String((await audibleSpoken(page)).length));
      // Toggle ON on Q2: no immediate speak; Q3 is auto-spoken.
      const toggle = page.getByRole('checkbox', { name: 'Auto-play word audio' });
      await toggle.click();
      await waitMe(page, (u) => u.autoPlayAudio === true);
      await sleep(500);
      t.check('toggling on mid-question Q2 does not speak Q2', (await audibleSpoken(page)).length === 1, String((await audibleSpoken(page)).length));
      await submitAnswer(page, entries[1], true);
      await waitAdvance(page, 2);
      await waitQuestion(page, 3);
      await page.waitForFunction(() => (window.__qa?.spoken ?? []).filter((s) => String(s.text || '').trim().length > 0).length >= 2, null, { timeout: 4000 });
      spoken = await audibleSpoken(page);
      t.check('Q3 (first new question after enabling) is auto-spoken once', spoken.length === 2 && spoken[1].text === spokenForm(entries[2].term), JSON.stringify(spoken.map((s) => s.text)));
    },
  },
  {
    id: 'AUDIO-05',
    title: 'auto-play state is per user: Alice ON, Bob OFF; each sees their own value in quiz + account menu; toggles are isolated',
    tag: 'aud05',
    prepare: enableAutoPlay,
    async run(t) {
      const alice = t.user;
      const bob = await t.newUser('aud05b');
      const alicePage = t.page;
      const bobPage = await t.openPage({ label: 'bob', auth: bob });
      const toggleOn = (page) => page.getByRole('checkbox', { name: 'Auto-play word audio' });
      // Alice (ON): quiz switch checked.
      await startDirect(alicePage, 'topics', 'topic-14', 'en-zh', 10);
      await waitQuestion(alicePage, 1);
      t.check('Alice: quiz auto-play switch is ON', await toggleOn(alicePage).isChecked());
      // Bob (OFF): quiz switch unchecked.
      await startDirect(bobPage, 'topics', 'topic-14', 'en-zh', 10);
      await waitQuestion(bobPage, 1);
      t.check('Bob: quiz auto-play switch is OFF (not affected by Alice)', !(await toggleOn(bobPage).isChecked()));
      t.check('Bob: /api/auth/me reports autoPlayAudio false', (await apiGet(bobPage, '/api/auth/me')).body.user.autoPlayAudio === false);
      // Account menus mirror each user's own value.
      await openRoute(alicePage, '/');
      await alicePage.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      const alicePanel = await openAccountMenu(alicePage, alice.username);
      t.check('Alice account menu auto-play switch is checked', await alicePanel.getByRole('checkbox', { name: /Auto-play audio/i }).isChecked());
      await openRoute(bobPage, '/');
      await bobPage.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      const bobPanel = await openAccountMenu(bobPage, bob.username);
      t.check('Bob account menu auto-play switch is unchecked', !(await bobPanel.getByRole('checkbox', { name: /Auto-play audio/i }).isChecked()));
      // Bob enables his own switch from the quiz: Alice stays ON, Bob ON.
      await startDirect(bobPage, 'topics', 'topic-14', 'en-zh', 10);
      await waitQuestion(bobPage, 1);
      await toggleOn(bobPage).click();
      await waitMe(bobPage, (u) => u.autoPlayAudio === true);
      t.check('Bob toggling ON does not alter Alice', (await apiGet(alicePage, '/api/auth/me')).body.user.autoPlayAudio === true);
      t.check('Bob persisted ON for himself', (await apiGet(bobPage, '/api/auth/me')).body.user.autoPlayAudio === true);
      // Alice turns OFF from the account menu: Bob remains ON.
      await openRoute(alicePage, '/');
      await alicePage.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      const panel2 = await openAccountMenu(alicePage, alice.username);
      await panel2.getByRole('checkbox', { name: /Auto-play audio/i }).click();
      await waitMe(alicePage, (u) => u.autoPlayAudio === false);
      t.check('Alice switching OFF in the account menu persists false for Alice', (await apiGet(alicePage, '/api/auth/me')).body.user.autoPlayAudio === false);
      t.check('Alice switching OFF leaves Bob ON', (await apiGet(bobPage, '/api/auth/me')).body.user.autoPlayAudio === true && (await toggleOn(bobPage).isChecked()));
      // Fresh browser context for Alice (new "device") restores OFF; Bob's stays ON.
      const alice2 = await t.openPage({ label: 'alice-fresh', auth: alice });
      await openRoute(alice2, '/');
      await alice2.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      const panel3 = await openAccountMenu(alice2, alice.username);
      t.check('Alice in a fresh browser context still has auto-play OFF (server-side setting)', !(await panel3.getByRole('checkbox', { name: /Auto-play audio/i }).isChecked()));
    },
  },
  {
    id: 'AUDIO-06',
    title: 'other modes do not auto-speak (zh-en, spelling); mixed only speaks en-zh prompts; missing SpeechSynthesis degrades gracefully',
    tag: 'aud06',
    prepare: enableAutoPlay,
    async run(t) {
      const page = t.page;
      const byId = await entryMap();
      // zh-en: no auto speech across two questions.
      let session = await startDirect(page, 'topics', 'topic-14', 'zh-en', 10);
      let entries = session.entryIds.map((id) => byId.get(id));
      await waitQuestion(page, 1);
      await sleep(550);
      t.check('zh-en: no auto speech on Q1', (await audibleSpoken(page)).length === 0, String((await audibleSpoken(page)).length));
      await submitAnswer(page, entries[0], true);
      await waitAdvance(page, 1);
      await waitQuestion(page, 2);
      await sleep(550);
      t.check('zh-en: no auto speech on Q2 after advancing', (await audibleSpoken(page)).length === 0, String((await audibleSpoken(page)).length));
      // spelling: no auto speech.
      session = await startDirect(page, 'topics', 'topic-14', 'spelling', 10);
      entries = session.entryIds.map((id) => byId.get(id));
      await waitQuestion(page, 1);
      await sleep(550);
      t.check('spelling: no auto speech on Q1', (await audibleSpoken(page)).length === 0, String((await audibleSpoken(page)).length));
      await submitAnswer(page, entries[0], true);
      await waitAdvance(page, 1);
      await waitQuestion(page, 2);
      await sleep(550);
      t.check('spelling: no auto speech on Q2', (await audibleSpoken(page)).length === 0, String((await audibleSpoken(page)).length));

      // mixed: only en-zh questions auto-speak; zh-en and spelling questions stay silent.
      session = await startDirect(page, 'topics', 'topic-14', 'mixed', 10);
      entries = session.entryIds.map((id) => byId.get(id));
      const seenModes = [];
      const observed = [];
      let consistent = true;
      let expectedSpoken = 0;
      for (let i = 0; i < entries.length; i += 1) {
        await waitQuestion(page, i + 1);
        const mode = await detectMode(page);
        const prompt = mode === 'en-zh' ? ((await page.locator('.prompt-word').innerText()) || '').trim() : null;
        seenModes.push(mode);
        if (mode === 'en-zh') expectedSpoken += 1;
        await sleep(450);
        const after = await audibleSpoken(page);
        if (after.length !== expectedSpoken) consistent = false;
        if (mode === 'en-zh' && after.at(-1)?.text !== spokenForm(prompt)) consistent = false;
        observed.push({ i: i + 1, mode, prompt, spoken: after.map((s) => s.text) });
        await submitAnswer(page, entries[i], true);
        if (i < entries.length - 1) {
          await page.getByRole('button', { name: 'Next', exact: true }).click();
          await waitQuestion(page, i + 2);
        }
      }
      await waitResults(page);
      t.info('mixed modes seen', observed);
      t.check('mixed: only en-zh prompts auto-speak (zh-en/spelling silent); all 6 questions observed', consistent && seenModes.includes('en-zh') && seenModes.some((m) => m !== 'en-zh') && observed[observed.length - 1].spoken.length === expectedSpoken, JSON.stringify({ seenModes, observed }));

      // SpeechSynthesis missing: no crash, no speech attempts, manual play disabled, quiz still works.
      const noSpeech = await t.openPage({ label: 'no-speech', auth: t.user, speechMode: 'none' });
      const nsSession = await startDirect(noSpeech, 'topics', 'topic-14', 'en-zh', 10);
      const nsEntries = nsSession.entryIds.map((id) => byId.get(id));
      await waitQuestion(noSpeech, 1);
      await sleep(600);
      t.check('SpeechSynthesis missing: no automatic speak attempt', (await audibleSpoken(noSpeech)).length === 0, JSON.stringify((await audibleSpoken(noSpeech))));
      t.check('SpeechSynthesis missing: SpeechSynthesisUtterance is unavailable', await noSpeech.evaluate(() => typeof window.SpeechSynthesisUtterance === 'undefined'));
      const audioBtn = noSpeech.locator('.prompt-row .audio-button');
      t.check('SpeechSynthesis missing: manual audio button is disabled', (await audioBtn.count()) === 1 && (await audioBtn.isDisabled()), JSON.stringify({ count: await audioBtn.count(), disabled: (await audioBtn.count()) ? await audioBtn.isDisabled() : null }));
      await submitAnswer(noSpeech, nsEntries[0], true);
      const nsFb = await feedbackState(noSpeech);
      t.check('SpeechSynthesis missing: correct answer still shows Correct!', nsFb.title === 'Correct!', nsFb.title);
      await waitAdvance(noSpeech, 1);
      t.check('SpeechSynthesis missing: quiz still auto-advances to Q2', (await questionInfo(noSpeech)).number === 2, (await questionInfo(noSpeech)).text);
      t.check('SpeechSynthesis missing: still no speak attempts', (await audibleSpoken(noSpeech)).length === 0);
    },
  },
];