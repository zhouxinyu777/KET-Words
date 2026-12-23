// t8 browser QA — counts, quiz navigation, answer feedback, audio chime & Combo
// (plan: COUNT-01..04, COUNT-07, NAV-01..06, ANS-01, ANS-02, ANS-06, ANS-07, COMBO-01).
import {
  openRoute, waitQuizLoaded, waitQuestion, waitAdvance, waitResults, questionInfo, feedbackState, metrics,
  detectMode, clickOption, correctOptionIndex, answerAndAdvance, submitAnswer, latestActiveSession, apiGet,
  progressData, bodyText, noOverflow, overflow, qaState, startDirect, vocabData, entryMap, sleep, DAY_STREAK_RE,
  sameJson,
} from '../lib/quiz.mjs';
import { APP_BASE } from '../lib/e2e.mjs';

const TOPIC14 = { bank: 'topics', id: 'topic-14', count: 6 };
const PREFIXES = { bank: 'roots', id: 'prefixes', count: 19 };

async function entriesOf(page, session) {
  const byId = await entryMap();
  return session.entryIds.map((id) => byId.get(id));
}

async function groupTitle(t, bank, groupId) {
  const res = await t.api.get(`/api/libraries/${bank}`);
  return res.body.groups.find((g) => g.id === groupId)?.title || groupId;
}

function trackPosts(page) {
  const state = { sessions: [], answers: [], settings: [] };
  page.on('request', (request) => {
    if (request.method() !== 'POST' && request.method() !== 'PATCH') return;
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

async function readCombo(page) {
  return (await metrics(page)).map.Combo;
}

async function comboAfter(page, entry, correct) {
  const answered = await submitAnswer(page, entry, correct);
  const combo = await readCombo(page);
  return { answered, combo };
}

async function nextOrFinish(page, fromNumber) {
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await waitAdvance(page, fromNumber);
}

async function exitQuiz(page) {
  await page.locator('.quiz-toolbar .btn-muted').click();
  await page.locator('h1').first().waitFor({ timeout: 15_000 });
}

export const cases = [
  {
    id: 'COUNT-01',
    title: 'group launchers offer exactly 10 / 20 / 30 / All; whole-library Quick test offers 10 / 20 / 30 / 50',
    tag: 'cnt01',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const page = t.page;
      const launchers = [
        { bank: 'units', group: 'unit-01', expected: ['10', '20', '30', 'All'], allFooter: '58 questions' },
        { bank: 'topics', group: 'topic-14', expected: ['10', '20', '30', 'All'], allFooter: '6 questions' },
        { bank: 'roots', group: 'prefixes', expected: ['10', '20', '30', 'All'], allFooter: '19 questions' },
      ];
      for (const item of launchers) {
        const title = await groupTitle(t, item.bank, item.group);
        await openRoute(page, `/${item.bank}/${item.group}`);
        await page.getByRole('heading', { level: 1, name: title }).waitFor({ timeout: 15_000 });
        await page.locator('.launcher').waitFor({ timeout: 15_000 });
        const countGroup = page.getByRole('group', { name: 'Number of questions' });
        const labels = (await countGroup.getByRole('button').allInnerTexts()).map((x) => x.trim());
        t.check(`${item.group}: count choices are exactly 10, 20, 30, All`, JSON.stringify(labels) === JSON.stringify(item.expected), labels.join(','));
        t.check(`${item.group}: 10 is selected by default`, (await countGroup.getByRole('button', { name: '10', exact: true }).getAttribute('aria-pressed')) === 'true');
        await countGroup.getByRole('button', { name: 'All', exact: true }).click();
        const footer = ((await page.locator('.launcher__footer strong').innerText()) || '').trim();
        t.check(`${item.group}: All footer advertises ${item.allFooter}`, footer === item.allFooter, footer);
        const href = (await page.locator('.launcher a.btn-primary').getAttribute('href')) || '';
        t.check(`${item.group}: All start link carries count=all`, href.includes(`/${item.bank}/${item.group}/`) && href.includes('count=all'), href);
        if (item.group === 'topic-14' || item.group === 'prefixes') await t.shot(`launcher-${item.group}`, { fullPage: true });
        t.check(`${item.group}: page heading is ${title}`, ((await page.locator('h1').first().innerText()) || '').trim() === title, ((await page.locator('h1').first().innerText()) || '').trim());
      }
      // Whole-library tests live on the library header's Quick test page: 10/20/30/50 (no All).
      for (const [bank, heading] of [['units', 'Unit Words'], ['topics', 'Topic Words'], ['roots', 'Roots & Affixes']]) {
        await openRoute(page, `/${bank}`);
        await page.getByRole('heading', { level: 1, name: heading }).waitFor({ timeout: 15_000 });
        await page.locator('.library-header__quick-test').click();
        await page.getByRole('heading', { level: 1, name: `Quick test · ${heading}` }).waitFor({ timeout: 15_000 });
        await page.locator('.launcher').waitFor({ timeout: 15_000 });
        const labels = (await page.getByRole('group', { name: 'Number of questions' }).getByRole('button').allInnerTexts()).map((x) => x.trim());
        t.check(`${bank} Quick test: count choices are exactly 10, 20, 30, 50 (no All)`, JSON.stringify(labels) === JSON.stringify(['10', '20', '30', '50']), labels.join(','));
        t.check(
          `${bank} Quick test: library-only hint and whole-library link`,
          ((await page.locator('.launcher .choice-group__hint').innerText()) || '').trim() === 'Whole-library tests use 10, 20, 30 or 50 questions.' &&
            ((await page.locator('.launcher a.btn-primary').getAttribute('href')) || '').includes(`/test/${bank}/all/en-zh?count=10`),
          ((await page.locator('.launcher').innerText()) || '').replace(/\s+/g, ' ').slice(0, 120),
        );
      }
      await t.shot('launcher-units', { fullPage: true });
    },
  },
  {
    id: 'COUNT-02',
    title: 'All runs the whole group: prefixes 19 questions; topic-14 6 questions completed with 6/6 results',
    tag: 'cnt02',
    async run(t) {
      const page = t.page;
      const posts = trackPosts(page);
      const byId = await entryMap();
      // prefixes All (19 entries) — start from launcher, verify counter and session entryIds.
      await openRoute(page, '/roots/prefixes');
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      await page.getByRole('group', { name: 'Number of questions' }).getByRole('button', { name: 'All', exact: true }).click();
      await page.locator('.launcher .mode-choice').filter({ hasText: 'Meaning match' }).first().click();
      await page.locator('.launcher a.btn-primary').click();
      await waitQuizLoaded(page);
      await waitQuestion(page, 1);
      const q1 = await questionInfo(page);
      t.check('prefixes All: counter is "Question 1 of 19"', q1.text === 'Question 1 of 19', q1.text);
      const libRoots = await t.api.get('/api/libraries/roots');
      const prefixIds = libRoots.body.entries.filter((e) => e.groupId === 'prefixes').map((e) => e.id);
      const session1 = await latestActiveSession(page);
      t.check('prefixes All session: plannedCount 19 and entryIds = every prefix entry', session1?.plannedCount === 19 && session1.entryIds.length === 19 && JSON.stringify([...session1.entryIds].sort()) === JSON.stringify([...prefixIds].sort()), JSON.stringify({ planned: session1?.plannedCount, n: session1?.entryIds.length }));
      t.check('prefixes All POST body has scopeType group + plannedCount all + shuffle on', sameJson(posts.sessions.at(-1), { scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 'all', shuffle: true }), JSON.stringify(posts.sessions.at(-1)));
      await t.shot('prefixes-all-question');
      await exitQuiz(page);

      // topic-14 All (6 entries) — complete via manual NEXT, verify 6/6 results.
      await openRoute(page, '/topics/topic-14');
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      await page.getByRole('group', { name: 'Number of questions' }).getByRole('button', { name: 'All', exact: true }).click();
      await page.locator('.launcher .mode-choice').filter({ hasText: 'Meaning match' }).first().click();
      await page.locator('.launcher a.btn-primary').click();
      await waitQuizLoaded(page);
      await waitQuestion(page, 1);
      const session2 = await latestActiveSession(page);
      const entries = session2.entryIds.map((id) => byId.get(id));
      t.check('topic-14 All: 6 questions', (await questionInfo(page)).text === 'Question 1 of 6' && session2.plannedCount === 6, `${(await questionInfo(page)).text}/${session2.plannedCount}`);
      for (let i = 0; i < entries.length; i += 1) {
        await waitQuestion(page, i + 1);
        if (i === entries.length - 1) {
          await submitAnswer(page, entries[i], true);
          await waitResults(page);
        } else {
          await answerAndAdvance(page, entries[i], true, { advance: 'next' });
        }
      }
      const results = await waitResults(page);
      t.check('topic-14 All results ring shows 6 / 6', /6 \/ 6/.test(results.ring), results.ring);
      const completed = await apiGet(page, '/api/sessions?status=completed&limit=1');
      const cs = completed.body.sessions[0];
      t.check('server session: plannedCount 6, total 6, correct 6, completed', cs?.plannedCount === 6 && cs.total === 6 && cs.correct === 6 && cs.status === 'completed', JSON.stringify({ planned: cs?.plannedCount, total: cs?.total, correct: cs?.correct, status: cs?.status }));
      await t.shot('topic14-results');
    },
  },
  {
    id: 'COUNT-03',
    title: '10/20 counts resolve correctly; small groups are capped (topic-14 10->6, prefixes 20->19)',
    tag: 'cnt03',
    async run(t) {
      const page = t.page;
      const matrix = [
        { bank: 'topics', scope: 'topic-14', count: 10, expected: 6, label: 'topic-14 with 10' },
        { bank: 'roots', scope: 'prefixes', count: 20, expected: 19, label: 'prefixes with 20' },
        { bank: 'units', scope: 'unit-01', count: 10, expected: 10, label: 'unit-01 with 10' },
        { bank: 'units', scope: 'unit-01', count: 20, expected: 20, label: 'unit-01 with 20' },
        { bank: 'topics', scope: 'topic-07', count: 20, expected: 20, label: 'topic-07 with 20' },
      ];
      for (const item of matrix) {
        const session = await startDirect(page, item.bank, item.scope, 'en-zh', item.count);
        await waitQuestion(page, 1);
        const q = await questionInfo(page);
        t.check(`${item.label}: counter shows ${item.expected} questions`, q.number === 1 && q.total === item.expected, q.text);
        const newest = await latestActiveSession(page);
        t.check(`${item.label}: session resolved to ${item.expected} (plannedCount + entryIds length + unique)`, newest?.id === session?.id && newest.plannedCount === item.expected && newest.entryIds.length === item.expected && new Set(newest.entryIds).size === item.expected, JSON.stringify({ planned: newest?.plannedCount, n: newest?.entryIds?.length }));
        if (item.scope === 'prefixes') await t.shot('prefixes-20-capped');
        if (item.scope === 'topic-14') await t.shot('topic14-10-capped');
      }
    },
  },
  {
    id: 'COUNT-04',
    title: 'whole-library tests offer 10/20/30/50; count=all on a library URL falls back to 10',
    tag: 'cnt04',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const page = t.page;
      const posts = trackPosts(page);
      // Already checked the library launchers in COUNT-01; here verify the URL fallback and session payload.
      const session = await startDirect(page, 'units', 'all', 'en-zh', 'all');
      await waitQuestion(page, 1);
      const q = await questionInfo(page);
      t.check('library URL with count=all: counter shows 10 questions', q.text === 'Question 1 of 10', q.text);
      t.check('library URL with count=all: POST /api/sessions plannedCount is 10 (not all)', posts.sessions.at(-1)?.scopeType === 'library' && posts.sessions.at(-1)?.plannedCount === 10 && posts.sessions.at(-1)?.libraryId === 'units', JSON.stringify(posts.sessions.at(-1)));
      t.check('session is library scope with 10 unique entryIds', session?.scopeType === 'library' && session.entryIds.length === 10 && new Set(session.entryIds).size === 10, JSON.stringify({ scope: session?.scopeType, n: session?.entryIds?.length }));
      // 20 still works for whole-library tests.
      const s20 = await startDirect(page, 'units', 'all', 'en-zh', 20);
      await waitQuestion(page, 1);
      t.check('library URL with count=20: counter shows 20 questions', (await questionInfo(page)).text === 'Question 1 of 20', (await questionInfo(page)).text);
      t.check('library 20 session has plannedCount 20', s20?.plannedCount === 20 && s20.entryIds.length === 20);
      for (const count of [30, 50]) {
        const s = await startDirect(page, 'units', 'all', 'en-zh', count);
        await waitQuestion(page, 1);
        t.check(`library URL with count=${count}: counter shows ${count} questions`, (await questionInfo(page)).text === `Question 1 of ${count}`, (await questionInfo(page)).text);
        t.check(`library ${count} session has plannedCount ${count}`, s?.plannedCount === count && s.entryIds.length === count && s.scopeType === 'library', JSON.stringify({ planned: s?.plannedCount, n: s?.entryIds?.length, scope: s?.scopeType }));
      }
      t.check('quiz page has no overflow', (await noOverflow(page)).ok, JSON.stringify(await overflow(page)));
    },
  },
  {
    id: 'NAV-01',
    title: 'PREVIOUS and NEXT are rendered on every question (10/20/all flow over a 6-question round)',
    tag: 'nav01',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const page = t.page;
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const entries = await entriesOf(page, session);
      await waitQuestion(page, 1);
      let allGood = { prevVisible: true, nextVisible: true, prevDisabledQ1: false, nextDisabledUnanswered: true, prevEnabledLater: true };
      for (let i = 0; i < entries.length; i += 1) {
        await waitQuestion(page, i + 1);
        const prev = page.getByRole('button', { name: 'Previous', exact: true });
        const next = page.getByRole('button', { name: 'Next', exact: true });
        const prevVisible = (await prev.count()) === 1 && (await prev.isVisible());
        const nextVisible = (await next.count()) === 1 && (await next.isVisible());
        if (!prevVisible) allGood.prevVisible = false;
        if (!nextVisible) allGood.nextVisible = false;
        const navGroup = page.locator('.quiz-nav[role="group"][aria-label="Question navigation"]');
        if ((await navGroup.count()) !== 1) t.check('question navigation group exists', false);
        if (i === 0) {
          allGood.prevDisabledQ1 = await prev.isDisabled();
          if (!(await next.isDisabled())) allGood.nextDisabledUnanswered = false;
        } else {
          if (await prev.isDisabled()) allGood.prevEnabledLater = false;
          if (!(await next.isDisabled())) allGood.nextDisabledUnanswered = false;
        }
        if (i === 0) await t.shot('q1-nav');
        if (i === 1) await t.shot('q2-nav');
        if (i === entries.length - 1) {
          await submitAnswer(page, entries[i], true);
          await waitResults(page);
        } else {
          await answerAndAdvance(page, entries[i], true, { advance: 'next' });
        }
      }
      t.check('PREVIOUS is visible on every question', allGood.prevVisible);
      t.check('NEXT is visible on every question', allGood.nextVisible);
      t.check('PREVIOUS is disabled on Q1', allGood.prevDisabledQ1);
      t.check('PREVIOUS is enabled from Q2 onwards', allGood.prevEnabledLater);
      t.check('NEXT is disabled while the current question is unanswered (not skippable)', allGood.nextDisabledUnanswered);
      const r = await waitResults(page);
      t.check('round completes after every question is answered', /6 \/ 6/.test(r.ring), r.ring);
    },
  },
  {
    id: 'NAV-02',
    title: 'PREVIOUS returns to the previous question with its feedback read-only; no re-score, no re-arm, no hidden controls',
    tag: 'nav02',
    async run(t) {
      const page = t.page;
      const posts = trackPosts(page);
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const entries = await entriesOf(page, session);
      await waitQuestion(page, 1);
      await answerAndAdvance(page, entries[0], true, { advance: 'auto' });
      await waitQuestion(page, 2);
      t.check('Q2: PREVIOUS is enabled, NEXT disabled until answered', !(await page.getByRole('button', { name: 'Previous', exact: true }).isDisabled()) && (await page.getByRole('button', { name: 'Next', exact: true }).isDisabled()));
      await page.getByRole('button', { name: 'Previous', exact: true }).click();
      await waitQuestion(page, 1);
      t.check('PREVIOUS returns to Q1 prompt', (await questionInfo(page)).prompt === entries[0].term, (await questionInfo(page)).prompt);
      const fb = await feedbackState(page);
      t.check('revisited Q1 shows its recorded Correct! feedback', fb.title === 'Correct!' && fb.present, fb.title);
      t.check('revisited Q1 answers are disabled (read-only)', (await page.locator('.answers .answer[disabled]').count()) === 4, String(await page.locator('.answers .answer[disabled]').count()));
      t.check('revisited correct question has no OK button', !fb.hasOk);
      t.check('no extra answer POST on revisit', posts.answers.length === 1, String(posts.answers.length));
      const spokenBefore = (await qaState(page)).audio.oscillators;
      await sleep(1100);
      t.check('revisited Q1 does not auto-advance', (await questionInfo(page)).number === 1, (await questionInfo(page)).text);
      t.check('revisited Q1 does not re-submit or replay the chime', posts.answers.length === 1 && (await qaState(page)).audio.oscillators === spokenBefore, `answers=${posts.answers.length} osc=${(await qaState(page)).audio.oscillators}`);
      await t.shot('q1-revisited-readonly');
      const progress = await progressData(page);
      t.check('server progress still counts 1 answer after revisiting', progress.summary.totalAnswers === 1, JSON.stringify(progress.summary));
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await waitQuestion(page, 2);
      t.check('NEXT from the revisited question returns to Q2', (await questionInfo(page)).number === 2);
      t.check('Q2 is unanswered again (NEXT disabled)', await page.getByRole('button', { name: 'Next', exact: true }).isDisabled());
    },
  },
  {
    id: 'NAV-03',
    title: 'NEXT moves forward one step; manual NEXT during the auto-advance delay cancels the timer; last question reaches results',
    tag: 'nav03',
    async run(t) {
      const page = t.page;
      const posts = trackPosts(page);
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const entries = await entriesOf(page, session);
      await waitQuestion(page, 1);
      const next = page.getByRole('button', { name: 'Next', exact: true });
      t.check('NEXT starts disabled on unanswered Q1', await next.isDisabled());
      await next.click({ force: true }).catch(() => undefined);
      await sleep(250);
      t.check('force-clicking disabled NEXT does not skip Q1 (no answer POST)', (await questionInfo(page)).number === 1 && posts.answers.length === 0, `${(await questionInfo(page)).text} posts=${posts.answers.length}`);

      await submitAnswer(page, entries[0], true);
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await waitQuestion(page, 2);
      await sleep(1100);
      t.check('manual NEXT during the delay advances exactly one step (Q2 stays Q2; timer cancelled)', (await questionInfo(page)).number === 2, (await questionInfo(page)).text);

      for (let i = 1; i < entries.length - 1; i += 1) {
        await waitQuestion(page, i + 1);
        await submitAnswer(page, entries[i], true);
        await page.getByRole('button', { name: 'Next', exact: true }).click();
        await waitQuestion(page, i + 2);
      }
      await waitQuestion(page, entries.length);
      await submitAnswer(page, entries[entries.length - 1], true);
      const results = await waitResults(page);
      t.check('last answered question auto-advances to the results card', /6 \/ 6/.test(results.ring), results.ring);
      t.check('results heading is visible', results.title.length > 0, results.title);
      const done = await apiGet(page, '/api/sessions?status=completed&limit=1');
      const cs = done.body.sessions[0];
      t.check('session completed with total 6 / correct 6', cs?.status === 'completed' && cs.total === 6 && cs.correct === 6, JSON.stringify({ status: cs?.status, total: cs?.total, correct: cs?.correct }));
      t.check('exactly 6 answers posted (no duplicate / skipped question)', posts.answers.length === 6, String(posts.answers.length));
      await t.shot('results');
    },
  },
  {
    id: 'NAV-04',
    title: 'revisiting answered questions shows recorded correct/wrong feedback read-only; OK advances from a revisited wrong answer',
    tag: 'nav04',
    async run(t) {
      const page = t.page;
      const posts = trackPosts(page);
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const entries = await entriesOf(page, session);
      await waitQuestion(page, 1);
      await answerAndAdvance(page, entries[0], true, { advance: 'auto' });
      await waitQuestion(page, 2);
      const wrongFb = await submitAnswer(page, entries[1], false);
      t.check('Q2 wrong feedback recorded', wrongFb.feedback.title === 'Not quite.' && wrongFb.feedback.hasOk, wrongFb.feedback.title);
      await page.getByRole('button', { name: 'Previous', exact: true }).click();
      await waitQuestion(page, 1);
      const q1 = await feedbackState(page);
      t.check('Q1 revisit shows Correct! with 4 disabled answers', q1.title === 'Correct!' && (await page.locator('.answers .answer[disabled]').count()) === 4, q1.title);
      await sleep(950);
      t.check('Q1 revisit does not auto-advance', (await questionInfo(page)).number === 1);
      t.check('no re-POST while revisiting Q1', posts.answers.length === 2, String(posts.answers.length));
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await waitQuestion(page, 2);
      const q2 = await feedbackState(page);
      t.check('Q2 revisit shows the recorded wrong feedback read-only', q2.title === 'Not quite.' && q2.hasOk && (await page.locator('.answers .answer[disabled]').count()) === 4, JSON.stringify({ title: q2.title, ok: q2.hasOk }));
      t.check('Q2 revisit still shows the correct meaning', /Correct meaning:/.test(q2.text) && q2.text.includes(entries[1].clue), q2.text.slice(0, 100));
      t.check('no re-POST while revisiting Q2 (still 2 answers)', posts.answers.length === 2, String(posts.answers.length));
      await t.shot('q2-revisited-wrong');
      await sleep(950);
      t.check('revisited wrong question still waits (no auto-advance)', (await questionInfo(page)).number === 2, (await questionInfo(page)).text);
      await page.getByRole('button', { name: 'OK', exact: true }).click();
      await waitAdvance(page, 2);
      t.check('OK on the revisited wrong question advances to Q3', (await questionInfo(page)).number === 3, (await questionInfo(page)).text);
      const progress = await progressData(page);
      t.check('server still counts exactly 2 answers (nothing re-scored)', progress.summary.totalAnswers === 2 && progress.summary.correctAnswers === 1, JSON.stringify({ total: progress.summary.totalAnswers, correct: progress.summary.correctAnswers }));
      t.check('no extra answer POST after OK', posts.answers.length === 2, String(posts.answers.length));
    },
  },
  {
    id: 'NAV-05',
    title: 'navigation during the auto-advance delay cancels the pending timer (PREVIOUS and NEXT), natural auto-advance fires exactly once',
    tag: 'nav05',
    async run(t) {
      const page = t.page;
      const posts = trackPosts(page);
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const entries = await entriesOf(page, session);
      await waitQuestion(page, 1);
      // Q1 correct -> natural auto-advance to Q2.
      await submitAnswer(page, entries[0], true);
      await waitAdvance(page, 1);
      await waitQuestion(page, 2);
      // Q2 correct, then PREVIOUS during the delay.
      await submitAnswer(page, entries[1], true);
      await page.getByRole('button', { name: 'Previous', exact: true }).click();
      await waitQuestion(page, 1);
      await sleep(1250);
      t.check('PREVIOUS during the delay cancels auto-advance (still Q1 after 1.25s)', (await questionInfo(page)).number === 1, (await questionInfo(page)).text);
      const q1 = await feedbackState(page);
      t.check('Q1 revisit after cancelled timer shows read-only Correct! feedback', q1.title === 'Correct!' && (await page.locator('.answers .answer[disabled]').count()) === 4, q1.title);
      // Back to Q2 (answered), then NEXT to Q3.
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await waitQuestion(page, 2);
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await waitQuestion(page, 3);
      // Q3 correct, NEXT during the delay.
      await submitAnswer(page, entries[2], true);
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await waitQuestion(page, 4);
      await sleep(1150);
      t.check('NEXT during the delay advances exactly one question (still Q4 after 1.15s)', (await questionInfo(page)).number === 4, (await questionInfo(page)).text);
      // Q4 correct -> natural auto-advance to Q5.
      const t0 = Date.now();
      await submitAnswer(page, entries[3], true);
      await waitAdvance(page, 4);
      const elapsed = Date.now() - t0;
      t.check('natural auto-advance fires once within the expected window (0.4-2.5s)', (await questionInfo(page)).number === 5 && elapsed >= 400 && elapsed <= 2500, `elapsed=${elapsed}ms q=${(await questionInfo(page)).text}`);
      t.info('natural auto-advance ms', elapsed);
      await waitQuestion(page, 5);
      await answerAndAdvance(page, entries[4], true, { advance: 'next' });
      await waitQuestion(page, 6);
      await submitAnswer(page, entries[5], true);
      await waitResults(page);
      const progress = await progressData(page);
      t.check('exactly 6 answers posted / recorded', posts.answers.length === 6 && progress.summary.totalAnswers === 6, `posts=${posts.answers.length} total=${progress.summary.totalAnswers}`);
    },
  },
  {
    id: 'NAV-06',
    title: 'unanswered questions cannot be skipped (NEXT disabled); PREVIOUS stays enabled on later unanswered questions; every question must be answered before results',
    tag: 'nav06',
    async run(t) {
      const page = t.page;
      const posts = trackPosts(page);
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const entries = await entriesOf(page, session);
      await waitQuestion(page, 1);
      const prev = page.getByRole('button', { name: 'Previous', exact: true });
      const next = page.getByRole('button', { name: 'Next', exact: true });
      t.check('Q1: PREVIOUS disabled, NEXT disabled while unanswered', (await prev.isDisabled()) && (await next.isDisabled()));
      await next.click({ force: true }).catch(() => undefined);
      await sleep(200);
      t.check('force-clicking NEXT on unanswered Q1 does nothing', (await questionInfo(page)).number === 1 && posts.answers.length === 0, `${(await questionInfo(page)).text} posts=${posts.answers.length}`);
      // Answer Q1 -> NEXT to Q2.
      await submitAnswer(page, entries[0], true);
      await next.click();
      await waitQuestion(page, 2);
      t.check('Q2 (unanswered): PREVIOUS is enabled, NEXT is disabled', !(await prev.isDisabled()) && (await next.isDisabled()));
      await next.click({ force: true }).catch(() => undefined);
      await sleep(200);
      t.check('force-clicking NEXT on unanswered Q2 does nothing', (await questionInfo(page)).number === 2 && posts.answers.length === 1, `${(await questionInfo(page)).text} posts=${posts.answers.length}`);
      // PREVIOUS works on an unanswered question -> previous answered question.
      await prev.click();
      await waitQuestion(page, 1);
      t.check('PREVIOUS on unanswered Q2 returns to answered Q1', (await questionInfo(page)).number === 1 && (await questionInfo(page)).prompt === entries[0].term);
      await next.click();
      await waitQuestion(page, 2);
      t.check('returning to Q2 shows it unanswered again (NEXT disabled)', (await questionInfo(page)).number === 2 && (await next.isDisabled()));
      // Answer remaining questions and finish; results only after all 6 are answered.
      for (let i = 1; i < entries.length - 1; i += 1) {
        await waitQuestion(page, i + 1);
        await submitAnswer(page, entries[i], true);
        await next.click();
        await waitQuestion(page, i + 2);
      }
      await waitQuestion(page, entries.length);
      await submitAnswer(page, entries[entries.length - 1], true);
      const results = await waitResults(page);
      t.check('results show 6 / 6 after all questions are answered', /6 \/ 6/.test(results.ring), results.ring);
      const progress = await progressData(page);
      t.check('server recorded all 6 answers (none skipped)', progress.summary.totalAnswers === 6 && posts.answers.length === 6, `total=${progress.summary.totalAnswers} posts=${posts.answers.length}`);
    },
  },
  {
    id: 'ANS-01',
    title: 'correct answer: sign + bright Web Audio chime then auto-advance (en-zh, zh-en, spelling); timing measured',
    tag: 'ans01',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const page = t.page;
      const runOne = async (mode, testId) => {
        const session = await startDirect(page, 'topics', 'topic-14', mode, 10);
        const entries = await entriesOf(page, session);
        await waitQuestion(page, 1);
        const before = await qaState(page);
        const t0 = Date.now();
        await submitAnswer(page, entries[0], true);
        const feedbackAt = Date.now();
        const fb = await feedbackState(page);
        t.check(`${mode}: correct feedback "Correct!" appears quickly in a floating status (${feedbackAt - t0}ms)`, fb.title === 'Correct!' && fb.position === 'fixed' && fb.slotCount === 0 && feedbackAt - t0 <= 800, `${fb.title} ${fb.position} in ${feedbackAt - t0}ms`);
        t.check(`${mode}: sign is visible (success icon + is-correct option / correct input)`, (await page.locator('.feedback--correct .feedback__icon svg').count()) === 1 && ((await page.locator('.answers .answer.is-correct').count()) === 1 || (await page.locator('#spelling-answer').count()) === 1), 'icon/mark');
        if (mode === 'en-zh' && t.viewportName === 'desktop') await t.shot('correct-feedback');
        await page.waitForFunction(() => (window.__qa?.audio?.oscillators ?? 0) >= 3, null, { timeout: 3000 });
        const audio = await qaState(page);
        const dOsc = audio.audio.oscillators - before.audio.oscillators;
        const dCtx = audio.audio.contexts - before.audio.contexts;
        const dGain = audio.audio.gains - before.audio.gains;
        const newTypes = audio.audio.types.slice(before.audio.types.length);
        const newFreqs = audio.audio.frequencies.slice(before.audio.frequencies.length);
        const SUCCESS_NOTES = [329.63, 392, 493.88];
        const chimeNotes = newFreqs.filter((f) => SUCCESS_NOTES.some((note) => Math.abs(f - note) < 0.5));
        const tickNotes = newFreqs.filter((f) => Math.abs(f - 246.94) < 0.5);
        t.check(
          `${mode}: Web Audio success chime plays (3 sine notes, optional UI tick, gain envelopes)`,
          (dOsc === 3 || dOsc === 4) && dCtx >= 1 && dGain >= 4 && newTypes.every((type) => type === 'sine') && chimeNotes.length === 3 && tickNotes.length === dOsc - 3,
          JSON.stringify({ dOsc, dCtx, dGain, newTypes, newFreqs }),
        );
        t.check(
          `${mode}: chime is the current 3-note sine arpeggio (329.63/392/493.88 Hz)`,
          JSON.stringify(newTypes) === JSON.stringify(['sine', 'sine', 'sine', 'sine'].slice(0, dOsc)) &&
            chimeNotes.length === 3 && SUCCESS_NOTES.every((note, i) => Math.abs(chimeNotes[i] - note) < 0.5),
          JSON.stringify({ newTypes, newFreqs }),
        );
        await waitAdvance(page, 1);
        const elapsed = Date.now() - t0;
        const after = await questionInfo(page);
        t.check(`${mode}: auto-advances without input to the next question (${elapsed}ms, band 0.4-2.5s)`, after.number === 2 && elapsed >= 400 && elapsed <= 2500, `elapsed=${elapsed}ms counter=${after.text}`);
        t.info(`${mode} auto-advance ms`, elapsed);
        t.info(`${mode} feedback latency ms`, feedbackAt - t0);
      };
      await runOne('en-zh', 'en-zh');
      if (t.viewportName === 'desktop') {
        await runOne('zh-en', 'zh-en');
        await runOne('spelling', 'spelling');
      }
    },
  },
  {
    id: 'ANS-02',
    title: 'wrong answer: sign + correct answer shown, no success chime, never auto-advances; OK and NEXT both advance',
    tag: 'ans02',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const page = t.page;
      const posts = trackPosts(page);
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const entries = await entriesOf(page, session);
      await waitQuestion(page, 1);
      const before = await qaState(page);
      await submitAnswer(page, entries[0], false);
      const fb = await feedbackState(page);
      t.check('wrong feedback title is "Not quite." in a floating status', fb.title === 'Not quite.' && fb.position === 'fixed' && fb.slotCount === 0, `${fb.title} ${fb.position}`);
      t.check('wrong feedback is an error state with a sign (feedback--incorrect + icon)', (await page.locator('.feedback--incorrect .feedback__icon svg').count()) === 1 && (await page.locator('.answers .answer.is-wrong').count()) === 1, 'icon + is-wrong');
      t.check('wrong feedback shows the correct answer/meaning', /Correct meaning:/.test(fb.text) && fb.text.includes(entries[0].clue), fb.text.slice(0, 110));
      t.check('wrong answer shows no LEARNED badge', !fb.learned);
      t.check('wrong answer offers OK and keeps NEXT enabled', fb.hasOk && !(await page.getByRole('button', { name: 'Next', exact: true }).isDisabled()), JSON.stringify({ ok: fb.hasOk }));
      await sleep(350);
      const after = await qaState(page);
      const wrongFreqs = after.audio.frequencies.slice(before.audio.frequencies.length);
      const wrongTypes = after.audio.types.slice(before.audio.types.length);
      t.check(
        'wrong answer plays the gentle wrong cue (sine 246.94/196 Hz) and not the success chime (329.63/392/493.88 Hz)',
        after.audio.contexts - before.audio.contexts === 1 &&
          (after.audio.oscillators - before.audio.oscillators === 2 || after.audio.oscillators - before.audio.oscillators === 3) &&
          wrongTypes.every((type) => type === 'sine') &&
          wrongFreqs.every((f) => Math.abs(f - 246.94) < 0.5 || Math.abs(f - 196) < 0.5) &&
          wrongFreqs.some((f) => Math.abs(f - 196) < 0.5) &&
          ![329.63, 392, 493.88].some((note) => wrongFreqs.some((f) => Math.abs(f - note) < 0.5)),
        JSON.stringify({ before: before.audio.oscillators, after: after.audio.oscillators, wrongTypes, wrongFreqs }),
      );
      await t.shot('wrong-feedback');
      await sleep(2500);
      t.check('wrong answer does not auto-advance after 2.5s+ (still Q1)', (await questionInfo(page)).number === 1, (await questionInfo(page)).text);
      t.check('only one answer POST so far', posts.answers.length === 1, String(posts.answers.length));
      await page.getByRole('button', { name: 'OK', exact: true }).click();
      await waitAdvance(page, 1);
      await waitQuestion(page, 2);
      t.check('OK advances to Q2', (await questionInfo(page)).number === 2, (await questionInfo(page)).text);
      // Q2 wrong -> NEXT advances.
      await submitAnswer(page, entries[1], false);
      await sleep(1200);
      t.check('Q2 wrong stays put after 1.2s', (await questionInfo(page)).number === 2, (await questionInfo(page)).text);
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await waitQuestion(page, 3);
      t.check('NEXT on a wrong answer advances to Q3', (await questionInfo(page)).number === 3, (await questionInfo(page)).text);
    },
  },
  {
    id: 'ANS-06',
    title: 'feedback cue implementation: Web Audio success chime on correct and gentle wrong cue on wrong; missing or throwing AudioContext degrades gracefully',
    tag: 'ans06',
    async run(t) {
      const page = t.page;
      // (a) fake instrumentation: correct -> 3-note sine chime (+ UI tick); wrong -> 2-note wrong cue (+ tick).
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const entries = await entriesOf(page, session);
      await waitQuestion(page, 1);
      const s0 = await qaState(page);
      await submitAnswer(page, entries[0], true);
      await page.waitForFunction(() => (window.__qa?.audio?.oscillators ?? 0) >= 3);
      const s1 = await qaState(page);
      const correctDelta = s1.audio.oscillators - s0.audio.oscillators;
      const correctFreqs = s1.audio.frequencies.slice(s0.audio.frequencies.length);
      t.check(
        'correct answer: the 3-note sine chime starts (plus optional UI tick), gain envelopes created, AudioContext constructed',
        (correctDelta === 3 || correctDelta === 4) &&
          s1.audio.gains - s0.audio.gains >= 4 &&
          s1.audio.contexts - s0.audio.contexts === 1 &&
          s1.audio.types.slice(s0.audio.types.length).every((type) => type === 'sine') &&
          [329.63, 392, 493.88].every((note) => correctFreqs.some((f) => Math.abs(f - note) < 0.5)),
        JSON.stringify({ audio: s1.audio, correctFreqs }),
      );
      await waitAdvance(page, 1);
      await waitQuestion(page, 2);
      const s2 = await qaState(page);
      await submitAnswer(page, entries[1], false);
      await sleep(300);
      const s3 = await qaState(page);
      const wrongDelta = s3.audio.oscillators - s2.audio.oscillators;
      const wrongFreqs = s3.audio.frequencies.slice(s2.audio.frequencies.length);
      t.check(
        'wrong answer: the 2-note wrong cue plays (sine 246.94/196 plus optional tick) in the shared context',
        (wrongDelta === 2 || wrongDelta === 3) &&
          s3.audio.contexts === s2.audio.contexts &&
          wrongFreqs.some((f) => Math.abs(f - 196) < 0.5) &&
          ![329.63, 392, 493.88].some((note) => wrongFreqs.some((f) => Math.abs(f - note) < 0.5)),
        JSON.stringify({ before: s2.audio.oscillators, after: s3.audio.oscillators, wrongFreqs }),
      );
      await page.getByRole('button', { name: 'OK', exact: true }).click();
      await waitAdvance(page, 2);

      // (b) AudioContext missing: quiz must continue with no error.
      const noAudio = await t.openPage({ label: 'no-audio', auth: t.user, audioMode: 'none' });
      await startDirect(noAudio, 'topics', 'topic-14', 'en-zh', 10);
      await waitQuestion(noAudio, 1);
      const sessA = await latestActiveSession(noAudio);
      const entryA = (await entryMap()).get(sessA.entryIds[0]);
      t.check('AudioContext is unavailable in the no-audio context', await noAudio.evaluate(() => typeof window.AudioContext === 'undefined' && typeof window.webkitAudioContext === 'undefined'));
      await submitAnswer(noAudio, entryA, true);
      const fbA = await feedbackState(noAudio);
      t.check('missing AudioContext: correct feedback still shows', fbA.title === 'Correct!', fbA.title);
      await waitAdvance(noAudio, 1);
      t.check('missing AudioContext: quiz still auto-advances to Q2', (await questionInfo(noAudio)).number === 2, (await questionInfo(noAudio)).text);
      t.check('missing AudioContext: no oscillators recorded, no crash', (await qaState(noAudio)).audio.oscillators === 0);

      // (c) AudioContext constructor throws: swallowed, quiz continues.
      const throwing = await t.openPage({ label: 'throwing-audio', auth: t.user, audioMode: 'throw' });
      await startDirect(throwing, 'topics', 'topic-14', 'en-zh', 10);
      await waitQuestion(throwing, 1);
      const sessB = await latestActiveSession(throwing);
      const entryB = (await entryMap()).get(sessB.entryIds[0]);
      await submitAnswer(throwing, entryB, true);
      const fbB = await feedbackState(throwing);
      t.check('throwing AudioContext: correct feedback still shows', fbB.title === 'Correct!', fbB.title);
      await waitAdvance(throwing, 1);
      t.check('throwing AudioContext: quiz still auto-advances (error swallowed)', (await questionInfo(throwing)).number === 2, (await questionInfo(throwing)).text);
    },
  },
  {
    id: 'ANS-07',
    title: 'feedback accessibility: live region, correct-answer text, keyboard-only answer + OK flow',
    tag: 'ans07',
    async run(t) {
      const page = t.page;
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const entries = await entriesOf(page, session);
      await waitQuestion(page, 1);
      t.check('answer options are in a labelled group', (await page.getByRole('group', { name: 'Answer choices' }).count()) === 1);
      const buttons = page.locator('.answers .answer');
      const correctIndex = await correctOptionIndex(page, entries[0], 'en-zh');
      const wrongIndex = correctIndex === 0 ? 1 : 0;
      await buttons.nth(wrongIndex).focus();
      await page.keyboard.press('Enter');
      await page.waitForSelector('.feedback');
      const wrong = await feedbackState(page);
      t.check('keyboard Enter submits the focused wrong option', wrong.title === 'Not quite.', wrong.title);
      t.check('feedback region has role=status and aria-live=polite', wrong.feedbackRole === 'status' && wrong.feedbackLive === 'polite', `${wrong.feedbackRole}/${wrong.feedbackLive}`);
      t.check('live feedback text includes the correct meaning', /Correct meaning:/.test(wrong.text) && wrong.text.includes(entries[0].clue), wrong.text.slice(0, 100));
      const ok = page.getByRole('button', { name: 'OK', exact: true });
      await ok.focus();
      await page.keyboard.press('Enter');
      await waitAdvance(page, 1);
      await waitQuestion(page, 2);
      t.check('keyboard Enter on OK advances to the next question', (await questionInfo(page)).number === 2, (await questionInfo(page)).text);
      const session2 = await latestActiveSession(page);
      const entry2 = (await entryMap()).get(session2.entryIds[1]);
      const buttons2 = page.locator('.answers .answer');
      const correct2 = await correctOptionIndex(page, entry2, 'en-zh');
      await buttons2.nth(correct2).focus();
      await page.keyboard.press('Enter');
      await page.waitForSelector('.feedback');
      const right = await feedbackState(page);
      t.check('keyboard Enter on the correct option shows Correct!', right.title === 'Correct!' && right.feedbackRole === 'status', right.title);
      t.check('question progress and navigation controls remain real buttons', (await page.locator('.quiz-nav button').count()) === 2 && (await page.locator('.quiz-progress-wrap [role="progressbar"]').count()) >= 1);
    },
  },
  {
    id: 'COMBO-01',
    title: 'Combo metric: x1, x2, x3 on consecutive corrects, resets to x0 on wrong, restarts, x0 on a new round',
    tag: 'combo01',
    async run(t) {
      const page = t.page;
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const entries = await entriesOf(page, session);
      await waitQuestion(page, 1);
      const combos = {};
      // Q1..Q3 correct.
      for (let i = 0; i < 3; i += 1) {
        await waitQuestion(page, i + 1);
        const { combo } = await comboAfter(page, entries[i], true);
        combos[`q${i + 1}`] = combo;
        if (i === 2) await t.shot('combo-x3');
        if (i < 2) await nextOrFinish(page, i + 1);
        else {
          await page.getByRole('button', { name: 'Next', exact: true }).click();
          await waitQuestion(page, 4);
        }
      }
      t.check('Combo is x1 after the first correct', combos.q1 === 'x1', combos.q1);
      t.check('Combo is x2 after the second consecutive correct', combos.q2 === 'x2', combos.q2);
      t.check('Combo is x3 after the third consecutive correct', combos.q3 === 'x3', combos.q3);
      // Q4 wrong -> x0; OK advances.
      const wrong = await comboAfter(page, entries[3], false);
      combos.q4wrong = wrong.combo;
      t.check('wrong answer resets Combo to x0', wrong.combo === 'x0', wrong.combo);
      await page.getByRole('button', { name: 'OK', exact: true }).click();
      await waitQuestion(page, 5);
      // Q5, Q6 correct -> x1, x2.
      const q5 = await comboAfter(page, entries[4], true);
      combos.q5 = q5.combo;
      t.check('Combo restarts at x1 after the reset', q5.combo === 'x1', q5.combo);
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await waitQuestion(page, 6);
      const q6 = await comboAfter(page, entries[5], true);
      combos.q6 = q6.combo;
      t.check('Combo continues to x2', q6.combo === 'x2', q6.combo);
      await waitResults(page);
      const progress = await progressData(page);
      t.check('server agrees with the round: 6 answers, 5 correct', progress.summary.totalAnswers === 6 && progress.summary.correctAnswers === 5, JSON.stringify({ total: progress.summary.totalAnswers, correct: progress.summary.correctAnswers }));
      // New round: Combo starts at x0.
      await page.getByRole('button', { name: 'Try again', exact: true }).click();
      await waitQuizLoaded(page);
      await waitQuestion(page, 1);
      const fresh = await readCombo(page);
      combos.newRound = fresh;
      t.check('new round starts with Combo x0', fresh === 'x0', fresh);
      t.info('combo sequence', combos);
    },
  },
  {
    id: 'COUNT-07',
    title: 'results screen numbers match the completed server session (4/6 = 67%) and progress refreshes',
    tag: 'cnt07',
    async run(t) {
      const page = t.page;
      const session = await startDirect(page, 'topics', 'topic-14', 'en-zh', 10);
      const entries = await entriesOf(page, session);
      // Answers: correct, correct, wrong (OK), correct, wrong (OK), correct.
      const plan = [true, true, false, true, false, true];
      for (let i = 0; i < entries.length; i += 1) {
        await waitQuestion(page, i + 1);
        if (plan[i]) {
          await submitAnswer(page, entries[i], true);
          if (i === entries.length - 1) await waitResults(page);
          else {
            await page.getByRole('button', { name: 'Next', exact: true }).click();
            await waitAdvance(page, i + 1);
          }
        } else {
          await answerAndAdvance(page, entries[i], false, { advance: 'ok' });
        }
      }
      const results = await waitResults(page);
      t.info('results', results);
      t.check('results title is a score message', results.title.length > 0 && results.title !== 'Perfect round!', results.title);
      t.check('results ring shows 67% and 4 / 6', /67%/.test(results.ring) && /4 \/ 6/.test(results.ring), results.ring);
      t.check('results card offers Try again and a way back', (await page.getByRole('button', { name: 'Try again', exact: true }).count()) === 1 && (await page.locator('.results-actions a').count()) >= 1);
      const done = await apiGet(page, '/api/sessions?status=completed&limit=1');
      const cs = done.body.sessions[0];
      t.check('server session: completed, correct 4, total 6, plannedCount 6', cs?.status === 'completed' && cs.correct === 4 && cs.total === 6 && cs.plannedCount === 6, JSON.stringify({ status: cs?.status, correct: cs?.correct, total: cs?.total, planned: cs?.plannedCount }));
      const progress = await progressData(page);
      t.check('progress summary: testsCompleted 1, totalAnswers 6, correctAnswers 4, accuracy 67', progress.summary.testsCompleted === 1 && progress.summary.totalAnswers === 6 && progress.summary.correctAnswers === 4 && progress.summary.accuracy === 67, JSON.stringify({ tests: progress.summary.testsCompleted, total: progress.summary.totalAnswers, correct: progress.summary.correctAnswers, accuracy: progress.summary.accuracy }));
      t.check('progress embeds the same completed session (4/6)', progress.sessions.length === 1 && progress.sessions[0].id === cs.id && progress.sessions[0].correct === 4 && progress.sessions[0].total === 6, JSON.stringify(progress.sessions.map((s) => ({ id: s.id, c: s.correct, t: s.total }))));
      await t.shot('results');
    },
  },
];