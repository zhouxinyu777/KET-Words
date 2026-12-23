// v4 browser QA — global English / Simplified Chinese language switch and the
// account default test mode (plan: UI-09, UI-10, UI-11, UI-12; requirements R11/R12).
//
// UI-09: auth screens + loading/boot-error states (live switch, persistence, Chinese
//        client validation + API error codes, aria labels, overflow).
// UI-10: signed-in app (Home, library, group, en-zh + spelling quiz, progress, mistakes,
//        NO_MISTAKES error + failed PATCH) live EN<->中文, persistence, Chinese system copy.
// UI-11: fresh account default en-zh across account select, topbar Start test, library/group
//        launchers and Mistakes re-test; per-test override wins for that test only.
// UI-12: changing the account default through the select PATCHes {defaultMode} and updates
//        topbar/launchers/Mistakes live for all four modes; persists across reload/re-login.
import { APP_BASE } from '../lib/e2e.mjs';
import {
  openRoute, waitQuizLoaded, feedbackState, metrics, clickOption, entryMap, latestActiveSession,
  apiAnswer, bodyText, noOverflow, overflow, apiGet, sleep, apiClient, displayUsername, openQuizSettings,
  closeQuizSettings,
} from '../lib/quiz.mjs';
import { seedHomeProgress } from './auth-home.mjs';

async function langInfo(page) {
  return page.evaluate(() => {
    const visible = [...document.querySelectorAll('.language-switch')].filter((el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    });
    return {
      switches: visible.length,
      groupLabels: visible.map((el) => el.getAttribute('aria-label') || ''),
      buttons: visible.flatMap((el) =>
        [...el.querySelectorAll('button')].map((b) => ({
          text: (b.textContent || '').trim(),
          pressed: b.getAttribute('aria-pressed'),
        })),
      ),
      htmlLang: document.documentElement.lang,
      stored: localStorage.getItem('ket-words:language'),
      title: document.title,
    };
  });
}

async function clickLang(page, code) {
  // On phones the quiz language switch lives inside the collapsible Settings panel.
  await openQuizSettings(page);
  const toggle = page.locator('.language-switch:visible').first();
  await toggle.getByRole('button', { name: code, exact: true }).click();
}

async function markNoReload(page) {
  await page.evaluate(() => {
    window.__qaNoReload = true;
  });
}

async function noReloadHeld(page) {
  return page.evaluate(() => window.__qaNoReload === true);
}

async function questionText(page) {
  return ((await page.locator('.question-mark').innerText()) || '').replace(/\s+/g, ' ').trim();
}

async function waitQuestionPrefix(page, prefix, { timeout = 8000 } = {}) {
  await page.waitForFunction(
    (target) => {
      const text = (document.querySelector('.question-mark')?.textContent || '').replace(/\s+/g, ' ').trim();
      return text.startsWith(target);
    },
    prefix,
    { timeout },
  );
}

async function launcherInfo(page) {
  return page.evaluate(() => {
    const root = document.querySelector('.launcher');
    if (!root) return null;
    const selected = root.querySelector('.mode-choice.is-selected');
    const link = root.querySelector('.launcher__footer a.btn-primary');
    return {
      selectedMode: (selected?.innerText || '').replace(/\s+/g, ' ').trim(),
      href: link?.getAttribute('href') || '',
      footer: (root.querySelector('.launcher__footer')?.innerText || '').replace(/\s+/g, ' ').trim(),
      modeChoices: [...root.querySelectorAll('.mode-choice')].map((b) => ({
        name: (b.querySelector('strong')?.textContent || '').trim(),
        pressed: b.getAttribute('aria-pressed'),
      })),
      countLabels: [...root.querySelectorAll('.count-choice')].map((b) => (b.textContent || '').trim()),
    };
  });
}

async function waitForHref(page, locator, fragment, { timeout = 6000 } = {}) {
  const start = Date.now();
  let href = '';
  while (Date.now() - start < timeout) {
    href = (await locator.getAttribute('href')) || '';
    if (href.includes(fragment)) return href;
    await sleep(60);
  }
  throw new Error(`href did not include ${fragment}; last=${href}`);
}

async function topbarStartHref(page) {
  return (await page.locator('.main-toolbar a.btn-primary').getAttribute('href')) || '';
}

/** Open the account menu, choose a default mode, wait for the server-confirmed select, close. */
async function chooseDefaultMode(page, value) {
  await page.locator('.account-trigger').click();
  await page.locator('.account-panel').waitFor();
  await page.locator('#account-default-mode').selectOption(value);
  await page.waitForFunction(
    (target) => {
      const select = document.querySelector('#account-default-mode');
      return Boolean(select && select.value === target && !select.disabled);
    },
    value,
    { timeout: 10_000 },
  );
  await page.keyboard.press('Escape');
  await page.locator('.account-panel').waitFor({ state: 'detached' });
}

export const cases = [
  {
    id: 'UI-09',
    title: 'language switch on login/register + loading/boot-error states: EN/中文 live (no reload), persistence, Chinese validation/API errors/aria labels, overflow',
    tag: 'ui09',
    auth: false,
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const page = t.page;

      // Default (EN) login screen: switch present and usable.
      await openRoute(page, '/login');
      await page.getByRole('heading', { level: 1, name: 'Welcome back.' }).waitFor({ timeout: 15_000 });
      let info = await langInfo(page);
      t.check(
        'login (EN default): one visible Language switch with EN pressed and 中文 unpressed',
        info.switches === 1 && info.groupLabels[0] === 'Language' &&
          info.buttons[0]?.text === 'EN' && info.buttons[0]?.pressed === 'true' &&
          info.buttons[1]?.text === '中文' && info.buttons[1]?.pressed === 'false',
        JSON.stringify(info),
      );
      t.check(
        'login (EN default): html lang=en, stored preference en, document title English',
        info.htmlLang === 'en' && info.stored === 'en' && info.title === 'Sign in · KET Words',
        JSON.stringify({ htmlLang: info.htmlLang, stored: info.stored, title: info.title }),
      );

      // Switch to Chinese: live, no reload.
      await markNoReload(page);
      await clickLang(page, '中文');
      await page.getByRole('heading', { level: 1, name: '欢迎回来。' }).waitFor({ timeout: 5000 });
      info = await langInfo(page);
      t.check(
        'login: 中文 click translates live without a reload (marker intact, hash still #/login)',
        (await noReloadHeld(page)) && (await page.evaluate(() => location.hash)) === '#/login',
        await page.evaluate(() => location.hash),
      );
      t.check(
        'login (中文): switch group is 语言, 中文 pressed, EN unpressed; html lang zh-CN; stored zh',
        info.switches === 1 && info.groupLabels[0] === '语言' &&
          info.buttons[0]?.pressed === 'false' && info.buttons[1]?.pressed === 'true' &&
          info.htmlLang === 'zh-CN' && info.stored === 'zh',
        JSON.stringify(info),
      );
      t.check('login (中文): document title localizes (登录 · KET Words)', info.title === '登录 · KET Words', info.title);
      const loginText = await bodyText(page);
      t.check(
        'login (中文): labels, button, link, placeholder, lead and pill are Chinese',
        (await page.locator('label[for="login-identifier"]').innerText()).trim() === '用户名' &&
          (await page.locator('label[for="login-password"]').innerText()).trim() === '密码' &&
          (await page.getByRole('button', { name: '登录', exact: true }).count()) === 1 &&
          (await page.getByRole('link', { name: '创建账户', exact: true }).count()) === 1 &&
          (await page.locator('#login-identifier').getAttribute('placeholder')) === '输入用户名' &&
          loginText.includes('登录后，你的已学词汇、错题和发音设置都会保存在账户中。') &&
          loginText.includes('A2 Key 词汇训练'),
        loginText.replace(/\s+/g, ' ').slice(0, 180),
      );
      t.check(
        'login (中文): English system copy gone (Welcome back/Sign in/Create an account/Username)',
        !/Welcome back|Create an account|Enter your username/.test(loginText),
        loginText.replace(/\s+/g, ' ').slice(0, 180),
      );
      let ov = await noOverflow(page);
      t.check('login (中文): no horizontal overflow', ov.ok, JSON.stringify(ov));

      // Client validation messages in Chinese.
      await page.getByRole('button', { name: '登录', exact: true }).click();
      await page.waitForFunction(() => document.querySelectorAll('.field__error').length >= 2);
      const loginErrors = (await page.locator('.field__error').allInnerTexts()).join(' | ');
      t.check(
        'login (中文): empty submit shows Chinese client validation errors',
        loginErrors.includes('请输入用户名。') && loginErrors.includes('请输入密码。'),
        loginErrors,
      );

      // Server API error -> Chinese: DATABASE_UNAVAILABLE on login.
      t.allowNetwork(/^500 POST .*\/api\/auth\/login$/);
      t.allowConsole(/Failed to load resource: the server responded with a status of 500/);
      const loginRoute = async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable.' } }),
        });
      };
      await page.route('**/api/auth/login', loginRoute);
      await page.locator('#login-identifier').fill('qa_ui09_someone');
      await page.locator('#login-password').fill('SomePassw0rd!1');
      await page.getByRole('button', { name: '登录', exact: true }).click();
      const formAlert = page.locator('.form-alert[role="alert"]');
      await formAlert.waitFor({ timeout: 10_000 });
      const apiErrorText = ((await formAlert.innerText()) || '').trim();
      t.check(
        'login (中文): 500 DATABASE_UNAVAILABLE maps to the Chinese error copy',
        apiErrorText === '数据库暂时无法连接，请稍后重试。',
        apiErrorText,
      );
      await page.unroute('**/api/auth/login', loginRoute);
      t.check('login (中文): submit button is re-enabled after the failed request', await page.getByRole('button', { name: '登录', exact: true }).isEnabled());

      // Wrong credentials -> 401 INVALID_CREDENTIALS mapped to Chinese.
      t.allowNetwork(/^401 POST .*\/api\/auth\/login$/);
      await page.locator('#login-password').fill('DefinitelyWrong!1');
      await page.getByRole('button', { name: '登录', exact: true }).click();
      await page.waitForFunction(() => /用户名或密码不正确/.test(document.querySelector('.form-alert')?.textContent || ''));
      const wrongText = ((await formAlert.innerText()) || '').trim();
      t.check(
        'login (中文): 401 INVALID_CREDENTIALS shows the Chinese alert and stays on #/login',
        wrongText === '用户名或密码不正确，请重试。' && (await page.evaluate(() => location.hash)) === '#/login',
        wrongText,
      );
      await t.shot('login-zh');

      // Live switch back to EN and to 中文 again.
      await clickLang(page, 'EN');
      await page.getByRole('heading', { level: 1, name: 'Welcome back.' }).waitFor({ timeout: 5000 });
      info = await langInfo(page);
      t.check(
        'login: switching back to EN live restores English copy, html lang=en and stored en',
        info.htmlLang === 'en' && info.stored === 'en' && info.groupLabels[0] === 'Language' &&
          (await page.getByRole('button', { name: 'Sign in', exact: true }).count()) === 1,
        JSON.stringify(info),
      );
      await clickLang(page, '中文');
      await page.getByRole('heading', { level: 1, name: '欢迎回来。' }).waitFor({ timeout: 5000 });

      // Register screen (SPA navigation, still Chinese).
      await page.getByRole('link', { name: '创建账户', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: '创建你的账户。' }).waitFor({ timeout: 10_000 });
      t.check(
        'register (中文): route, heading and field labels are Chinese with no email field',
        (await page.evaluate(() => location.hash)) === '#/register' &&
          (await page.locator('label[for="register-username"]').innerText()).trim() === '用户名' &&
          (await page.locator('label[for="register-password"]').innerText()).trim() === '密码' &&
          (await page.locator('label[for="register-email"]').count()) === 0 &&
          (await page.getByRole('button', { name: '创建账户', exact: true }).count()) === 1,
      );
      await page.getByRole('button', { name: '创建账户', exact: true }).click();
      await page.waitForFunction(() => document.querySelectorAll('.field__error').length >= 2);
      const regErrors = (await page.locator('.field__error').allInnerTexts()).join(' | ');
      t.check(
        'register (中文): empty submit shows Chinese client validation errors',
        regErrors.includes('请设置用户名。') && regErrors.includes('请设置密码。'),
        regErrors,
      );
      await page.locator('#register-username').fill('bad name!');
      await page.locator('#register-password').fill('        ');
      await page.getByRole('button', { name: '创建账户', exact: true }).click();
      const regPattern = (await page.locator('.field__error').allInnerTexts()).join(' | ');
      t.check(
        'register (中文): invalid username/password show the Chinese rule messages',
        /用户名需为 3–32 个字符/.test(regPattern) && regPattern.includes('密码不能只包含空白字符。'),
        regPattern,
      );

      // Duplicate username -> 409 USERNAME_TAKEN mapped to the inline Chinese field error.
      const dup = await t.newUser('ui09dup');
      t.allowNetwork(/^409 POST .*\/api\/auth\/register$/);
      t.allowConsole(/Failed to load resource: the server responded with a status of 409/);
      await page.locator('#register-username').fill(dup.username);
      await page.locator('#register-password').fill('QaPassw0rd!2026');
      await page.getByRole('button', { name: '创建账户', exact: true }).click();
      await page.waitForFunction(() => /该用户名已被使用/.test(document.querySelector('#register-username-error')?.textContent || ''));
      const usernameErr = ((await page.locator('#register-username-error').innerText()) || '').trim();
      t.check(
        'register (中文): 409 USERNAME_TAKEN maps to the Chinese inline username error (no form alert)',
        usernameErr === '该用户名已被使用。' && (await page.evaluate(() => location.hash)) === '#/register' && (await page.locator('.form-alert').count()) === 0,
        usernameErr,
      );
      ov = await noOverflow(page);
      t.check('register (中文): no horizontal overflow', ov.ok, JSON.stringify(ov));
      await t.shot('register-zh');

      // The language choice persists across a real reload.
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('heading', { level: 1, name: '创建你的账户。' }).waitFor({ timeout: 15_000 });
      info = await langInfo(page);
      t.check(
        'reload: language persists (Chinese heading, html lang zh-CN, stored zh, switch group 语言)',
        info.htmlLang === 'zh-CN' && info.stored === 'zh' && info.groupLabels[0] === '语言',
        JSON.stringify(info),
      );

      // Loading state: hold GET /api/auth/me open; the switch works on the loading screen live
      // and the chosen language carries into the login page once the probe resolves.
      const loadingPage = await t.openPage({ label: 'loading', auth: 'none' });
      let releaseGate;
      const gate = new Promise((resolve) => {
        releaseGate = resolve;
      });
      const meRoute = async (route) => {
        await gate;
        await route.continue();
      };
      await loadingPage.route('**/api/auth/me', meRoute);
      await loadingPage.goto(`${APP_BASE}/#/login`, { waitUntil: 'domcontentloaded', timeout: 20_000 });
      await loadingPage.getByRole('heading', { level: 1, name: 'Checking your session…' }).waitFor({ timeout: 10_000 });
      const loadingInfo = await langInfo(loadingPage);
      t.check(
        'loading state (EN): Checking your session… with a visible Language switch',
        loadingInfo.switches === 1 && loadingInfo.groupLabels[0] === 'Language' && loadingInfo.buttons[1]?.text === '中文',
        JSON.stringify(loadingInfo),
      );
      await markNoReload(loadingPage);
      await clickLang(loadingPage, '中文');
      await loadingPage.getByRole('heading', { level: 1, name: '正在检查登录状态…' }).waitFor({ timeout: 5000 });
      const loadingCard = (await loadingPage.locator('.state-card').innerText()).replace(/\s+/g, ' ');
      t.check(
        'loading state: 中文 switch translates live (正在检查登录状态… + 正在恢复你的账户，请稍候。)',
        (await noReloadHeld(loadingPage)) && loadingCard.includes('正在恢复你的账户，请稍候。') && (await langInfo(loadingPage)).htmlLang === 'zh-CN',
        loadingCard.slice(0, 120),
      );
      releaseGate();
      await loadingPage.getByRole('heading', { level: 1, name: '欢迎回来。' }).waitFor({ timeout: 15_000 });
      await loadingPage.unroute('**/api/auth/me', meRoute);
      t.check(
        'loading state: after the session check resolves, the login page is Chinese',
        (await langInfo(loadingPage)).stored === 'zh' && (await loadingPage.getByRole('button', { name: '登录', exact: true }).count()) === 1,
      );
      ov = await noOverflow(loadingPage);
      t.check('auth screens (中文): no horizontal overflow after loading', ov.ok, JSON.stringify(ov));

      // Boot error state: GET /api/auth/me fails 500 -> localized error screen; the switch
      // re-translates it live; Try again recovers in Chinese.
      const errorPage = await t.openPage({ label: 'boot-error', auth: 'none' });
      t.allowNetwork(/^500 GET .*\/api\/auth\/me$/);
      const errorRoute = async (route) => {
        if (route.request().method() !== 'GET') return route.continue();
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'boom' } }),
        });
      };
      await errorPage.route('**/api/auth/me', errorRoute);
      await errorPage.goto(`${APP_BASE}/#/login`, { waitUntil: 'domcontentloaded', timeout: 20_000 });
      await errorPage.getByRole('heading', { level: 1, name: "We couldn't reach KET Words." }).waitFor({ timeout: 10_000 });
      const errEn = (await errorPage.locator('.state-card').innerText()).replace(/\s+/g, ' ');
      t.check(
        'boot error (EN): localized INTERNAL_ERROR message + Try again button + Language switch',
        errEn.includes('The server ran into a problem. Please try again.') &&
          (await errorPage.getByRole('button', { name: 'Try again', exact: true }).count()) === 1 &&
          (await langInfo(errorPage)).groupLabels[0] === 'Language',
        errEn.slice(0, 160),
      );
      await markNoReload(errorPage);
      await clickLang(errorPage, '中文');
      await errorPage.getByRole('heading', { level: 1, name: '无法连接 KET Words。' }).waitFor({ timeout: 5000 });
      const errZh = (await errorPage.locator('.state-card').innerText()).replace(/\s+/g, ' ');
      t.check(
        'boot error: 中文 switch translates the error screen live without a reload',
        (await noReloadHeld(errorPage)) && errZh.includes('服务器出现问题，请重试。') && errZh.includes('重试') &&
          (await langInfo(errorPage)).htmlLang === 'zh-CN',
        errZh.slice(0, 160),
      );
      ov = await noOverflow(errorPage);
      t.check('boot error (中文): no horizontal overflow', ov.ok, JSON.stringify(ov));
      await t.shotPage(errorPage, 'boot-error-zh');
      await errorPage.unroute('**/api/auth/me', errorRoute);
      await errorPage.getByRole('button', { name: '重试', exact: true }).click();
      await errorPage.getByRole('heading', { level: 1, name: '欢迎回来。' }).waitFor({ timeout: 15_000 });
      t.check(
        'boot error: 重试 retries the session check and lands on the Chinese login page',
        (await langInfo(errorPage)).stored === 'zh' && (await errorPage.getByRole('button', { name: '登录', exact: true }).count()) === 1,
      );
    },
  },

  {
    id: 'UI-10',
    title: 'signed-in language switch: Home/library/group/en-zh + spelling quiz/progress/mistakes live EN↔中文, persistence, Chinese copy/aria/feedback + NO_MISTAKES/PATCH error mapping, overflow',
    tag: 'ui10',
    viewports: ['desktop', 'mobile'],
    prepare: seedHomeProgress,
    async run(t) {
      const page = t.page;
      const byId = await entryMap();

      // Home: default EN, switch in the topbar.
      await openRoute(page, '/');
      await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      let info = await langInfo(page);
      t.check(
        'app (EN default): topbar language switch visible with EN pressed and 中文 unpressed',
        info.switches === 1 && info.groupLabels[0] === 'Language' &&
          info.buttons[0]?.pressed === 'true' && info.buttons[1]?.text === '中文',
        JSON.stringify(info),
      );
      await markNoReload(page);
      await clickLang(page, '中文');
      await page.getByRole('heading', { level: 1, name: '测试你的 KET 词汇。' }).waitFor({ timeout: 5000 });
      info = await langInfo(page);
      t.check(
        'Home: 中文 translates live without a reload (marker intact, hash #/), html lang zh-CN, stored zh',
        (await noReloadHeld(page)) && (await page.evaluate(() => location.hash)) === '#/' &&
          info.htmlLang === 'zh-CN' && info.stored === 'zh' && info.groupLabels[0] === '语言',
        JSON.stringify({ hash: await page.evaluate(() => location.hash), info }),
      );
      const homeText = await bodyText(page);
      const firstCard = await page.locator('.library-card').first().innerText();
      const allCards = (await page.locator('.library-card').allInnerTexts()).join(' ');
      t.check(
        'Home (中文): hero, lead, word-of-the-day and library cards (titles + descriptions) are Chinese',
        homeText.includes('测试你的 KET 词汇。') && homeText.includes('选择一个词库，做一次小测，看看哪些词已经记住。') &&
          homeText.includes('每日一词') && firstCard.includes('个词条') && firstCard.includes('打开') &&
          ['单元词汇', '话题词汇', '词根词缀'].every((title) => allCards.includes(title)) &&
          ['核心 KET 词汇表，按 30 个学习单元编排。', '日常词汇按 43 个实用话题分类，涵盖从食物到旅行。', '前缀、词根和后缀，帮助你认识陌生单词。'].every((description) => allCards.includes(description)) &&
          !/Unit Words|Topic Words|Roots & Affixes|The core KET word list|Everyday vocabulary grouped|Prefixes, roots, and suffixes/.test(allCards),
        allCards.replace(/\s+/g, ' ').slice(0, 240),
      );
      const homeMetrics = await metrics(page, '.metrics-panel[aria-label="进度概览"] .metric');
      t.check(
        'Home (中文): metrics panel aria 进度概览 with labels 已练习/已学会/正确率',
        JSON.stringify(homeMetrics.pairs.map((p) => p.label)) === JSON.stringify(['已练习', '已学会', '正确率']),
        JSON.stringify(homeMetrics.pairs),
      );
      t.check(
        'Home (中文): English system copy gone (Test your KET words / Explored / Start test / Word of the day)',
        !/Test your KET words|Explored|Start test|Word of the day/.test(homeText),
        homeText.replace(/\s+/g, ' ').slice(0, 180),
      );
      const wotdAria = (await page.locator('.wotd-inline').getAttribute('aria-label')) || '';
      t.check('Home (中文): word-of-the-day aria-label is 每日一词：<term>', /^每日一词：/.test(wotdAria), wotdAria);
      const navText = await page.evaluate(
        () => `${document.querySelector('.mobile-nav')?.textContent || ''} ${document.querySelector('.main-toolbar')?.textContent || ''}`,
      );
      t.check(
        'Home (中文): nav links and the topbar test shortcut are Chinese (首页/单元/话题/词根/错题/进度/开始测试)',
        ['首页', '单元', '话题', '词根', '错题', '进度', '开始测试'].every((label) => navText.includes(label)),
        navText.replace(/\s+/g, ' ').trim().slice(0, 120),
      );
      const triggerAria = (await page.locator('.account-trigger').getAttribute('aria-label')) || '';
      t.check('Home (中文): account trigger aria-label is 账户菜单：<capitalized display name>', triggerAria === `账户菜单：${displayUsername(t.user.username)}`, triggerAria);
      // Library titles/descriptions are localized UI copy; group titles and vocabulary remain API content.
      let ov = await noOverflow(page);
      t.check('Home (中文): no horizontal overflow', ov.ok, JSON.stringify(ov));
      await t.shot('home-zh', { fullPage: true });

      // Account menu in Chinese.
      await page.locator('.account-trigger').click();
      await page.locator('.account-panel').waitFor();
      const panelText = ((await page.locator('.account-panel').innerText()) || '').replace(/\s+/g, ' ');
      const modeOptionTexts = (await page.locator('#account-default-mode option').allInnerTexts()).map((x) => x.trim());
      t.check(
        'account menu (中文): 默认测试模式 select with 4 Chinese options, 自动播放发音/音效/环境音/触感反馈 switches and 退出登录',
        JSON.stringify(modeOptionTexts) === JSON.stringify(['英译中', '中译英', '拼写', '混合挑战']) &&
          (await page.locator('.account-panel input[type="checkbox"]').count()) === 4 &&
          panelText.includes('默认测试模式') && panelText.includes('自动播放发音') &&
          panelText.includes('音效') && panelText.includes('环境音') && panelText.includes('触感反馈') &&
          (await page.getByRole('button', { name: '退出登录', exact: true }).count()) === 1,
        `${JSON.stringify(modeOptionTexts)} | ${panelText.slice(0, 140)}`,
      );
      await t.shot('account-menu-zh');
      await page.keyboard.press('Escape');
      await page.locator('.account-panel').waitFor({ state: 'detached' });

      // Library page: system chrome Chinese; the whole-library test builder lives
      // on the library header's Quick test page with counts 10/20/30/50.
      await openRoute(page, '/units');
      await page.getByRole('heading', { level: 1, name: '单元词汇' }).waitFor({ timeout: 15_000 });
      const libText = await bodyText(page);
      t.check(
        'library (中文 persists): title/description and the Quick test link are Chinese',
        libText.includes('单元词汇') && libText.includes('核心 KET 词汇表，按 30 个学习单元编排。') &&
          !libText.includes('Unit Words') && !libText.includes('The core KET word list, organised into 30 study units.') &&
          ((await page.locator('.library-header__quick-test').innerText()) || '').includes('快速测试'),
        libText.replace(/\s+/g, ' ').slice(0, 160),
      );
      ov = await noOverflow(page);
      t.check('library (中文): no horizontal overflow', ov.ok, JSON.stringify(ov));
      await t.shot('library-zh', { fullPage: true });

      await page.locator('.library-header__quick-test').click();
      await page.getByRole('heading', { level: 1, name: '快速测试 · 单元词汇' }).waitFor({ timeout: 15_000 });
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      const quickTestText = await bodyText(page);
      let li = await launcherInfo(page);
      t.check(
        'quick test (中文): 快速测试/测试全部单元/整库提示 are Chinese; counts 10/20/30/50; link en-zh',
        quickTestText.includes('快速测试') && quickTestText.includes('测试全部单元') &&
          quickTestText.includes('整库测试仅提供 10、20、30 或 50 道题。') &&
          JSON.stringify(li.countLabels) === JSON.stringify(['10', '20', '30', '50']) &&
          JSON.stringify(li.modeChoices.map((m) => m.name)) === JSON.stringify(['英译中', '中译英', '拼写', '混合挑战']) &&
          li.selectedMode.includes('英译中') && li.href.includes('/test/units/all/en-zh?count=10') &&
          ((await page.locator('.launcher .mode-choice.is-selected').getAttribute('aria-pressed')) === 'true'),
        JSON.stringify({ launcher: li, text: quickTestText.replace(/\s+/g, ' ').slice(0, 160) }),
      );
      ov = await noOverflow(page);
      t.check('quick test (中文): no horizontal overflow', ov.ok, JSON.stringify(ov));
      await t.shot('library-quick-test-zh', { fullPage: true });

      // Group page: Chinese controls, counts 10/20/全部 with group-specific hint.
      await openRoute(page, '/units/unit-01');
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      const groupText = await bodyText(page);
      t.check(
        'group (中文): back link 全部单元, filter chips and launcher chrome are Chinese',
        groupText.includes('全部单元') && groupText.includes('本单元包含') && groupText.includes('快速测试') &&
          groupText.includes('题目类型') && groupText.includes('题目数量') && groupText.includes('题目顺序') &&
          groupText.includes('打乱顺序') && groupText.includes('未学习') && groupText.includes('已学会'),
        groupText.replace(/\s+/g, ' ').slice(0, 160),
      );
      const countGroup = page.getByRole('group', { name: '题目数量' });
      t.check(
        'group (中文): count group aria-label 题目数量 exposes 10/20/30/全部 with 10 selected',
        (await countGroup.count()) === 1 &&
          JSON.stringify((await countGroup.locator('.count-choice').allInnerTexts()).map((x) => x.trim())) === JSON.stringify(['10', '20', '30', '全部']) &&
          (await countGroup.getByRole('button', { name: '10', exact: true }).getAttribute('aria-pressed')) === 'true',
      );
      await countGroup.getByRole('button', { name: '全部', exact: true }).click();
      const allHref = await waitForHref(page, page.locator('.launcher__footer a.btn-primary'), 'count=all');
      const allHint = ((await page.locator('.launcher .choice-group__hint').innerText()) || '').trim();
      t.check(
        'group (中文): choosing 全部 links to ?count=all and shows the Chinese all-hint',
        allHref.includes('/test/units/unit-01/en-zh?count=all') && allHint.includes('本组全部词条：共') && allHint.includes('道题'),
        `${allHref} | ${allHint}`,
      );
      await countGroup.getByRole('button', { name: '20', exact: true }).click();
      t.check(
        'group (中文): 20 updates the link and footer ("20 道题")',
        (await waitForHref(page, page.locator('.launcher__footer a.btn-primary'), 'count=20')).includes('/test/units/unit-01/en-zh?count=20') &&
          ((await page.locator('.launcher__footer strong').innerText()) || '').trim() === '20 道题',
        ((await page.locator('.launcher__footer').innerText()) || '').replace(/\s+/g, ' '),
      );
      await t.shot('group-launcher-zh', { fullPage: true });

      // en-zh quiz in Chinese: toolbar, prompt/hint, nav, metrics, correct feedback + auto-advance,
      // wrong feedback + wait/OK, live EN↔中文 at the same question, failed PATCH alert re-translation.
      await openRoute(page, '/test/units/unit-01/en-zh?count=10');
      await waitQuizLoaded(page);
      await waitQuestionPrefix(page, '第 1 / 10 题');
      let session = await latestActiveSession(page);
      let entries = session.entryIds.map((id) => byId.get(id));
      const quizText = await bodyText(page);
      await openQuizSettings(page);
      const quizInfo = await langInfo(page);
      t.check(
        'quiz (中文): counter 第 1 / 10 题, no prompt meta/hint, Chinese toolbar 测试控制栏, exit 退出, and Language switch in the quiz toolbar',
        (await questionText(page)) === '第 1 / 10 题' &&
          (await page.locator('.prompt-meta, .prompt-hint, .pos-tag').count()) === 0 &&
          ((await page.locator('.prompt-word').innerText()) || '').trim() === entries[0].term &&
          (await page.locator('.quiz-toolbar').getAttribute('aria-label')) === '测试控制栏' &&
          ((await page.locator('.quiz-toolbar').innerText()) || '').includes('英译中') &&
          // The Exit label is icon-only on phones; its accessible name carries 退出测试并返回…
          (((await page.locator('.quiz-toolbar .btn-muted').getAttribute('aria-label')) || '').startsWith('退出测试并返回')) &&
          quizInfo.switches === 1 && quizInfo.groupLabels[0] === '语言' && quizInfo.buttons[1]?.pressed === 'true',
        `${JSON.stringify(quizInfo)} | ${quizText.replace(/\s+/g, ' ').slice(0, 140)}`,
      );
      t.check(
        'quiz (中文): answers group 答案选项, Previous/Next are 上一题/下一题 in 题目导航 (disabled at Q1 / until answered)',
        (await page.locator('.answers').getAttribute('aria-label')) === '答案选项' &&
          (await page.locator('.quiz-nav').getAttribute('aria-label')) === '题目导航' &&
          (await page.getByRole('button', { name: '上一题', exact: true }).isDisabled()) &&
          (await page.getByRole('button', { name: '下一题', exact: true }).isDisabled()),
      );
      const autoPlayBox = page.getByRole('checkbox', { name: '自动播放单词发音' });
      const audioAria = (await page.locator('.prompt-row .audio-button').getAttribute('aria-label')) || '';
      t.check(
        'quiz (中文): auto-play switch aria 自动播放单词发音 with label 自动朗读, 音效 switch, and 朗读 <term> audio button',
        (await autoPlayBox.count()) === 1 && (await autoPlayBox.isVisible()) && !(await autoPlayBox.isChecked()) &&
          ((await page.locator('.quiz-autoplay__label').first().innerText()) || '').trim() === '自动朗读' &&
          (await page.getByRole('checkbox', { name: '音效' }).count()) === 1 &&
          audioAria === `朗读 ${entries[0].term}`,
        audioAria,
      );
      const quizMetricsZh = await metrics(page, '.metrics-panel[aria-label="本轮统计"] .metric');
      t.check(
        'quiz (中文): metrics labels 答对/正确率/连击/已学会; round progress 本轮进度',
        JSON.stringify(quizMetricsZh.pairs.map((p) => p.label)) === JSON.stringify(['答对', '正确率', '连击', '已学会']) &&
          ((await page.locator('.quiz-progress-label').innerText()) || '').replace(/\s+/g, ' ').includes('本轮进度'),
        JSON.stringify(quizMetricsZh.pairs),
      );
      t.check(
        'quiz (中文): English system copy gone (Question 1 of / Choose the correct / Auto-play / Round progress / Previous / Next)',
        !/Question 1 of|Choose the correct|Auto-play|Round progress|Previous|Next question/.test(quizText),
        quizText.replace(/\s+/g, ' ').slice(0, 180),
      );
      ov = await noOverflow(page);
      t.check('quiz en-zh (中文): no horizontal overflow', ov.ok, JSON.stringify(ov));
      await t.shot('quiz-en-zh-zh');

      // Close the phone Settings panel again before answering.
      await closeQuizSettings(page);

      // Q1 correct: Chinese title + success sign, no OK, auto-advances to Q2.
      await clickOption(page, entries[0], 'en-zh', true);
      await page.waitForSelector('.feedback');
      const fb1 = await feedbackState(page);
      t.check(
        'quiz (中文): correct answer shows 回答正确！ with the success icon and no 确定 button',
        fb1.title === '回答正确！' && fb1.feedbackRole === 'status' &&
          (await page.locator('.feedback--correct .feedback__icon svg').count()) === 1 &&
          (await page.getByRole('button', { name: '确定', exact: true }).count()) === 0,
        fb1.title,
      );
      await waitQuestionPrefix(page, '第 2 / 10 题', { timeout: 6000 });
      t.check('quiz (中文): a correct answer auto-advances to 第 2 / 10 题', (await questionText(page)) === '第 2 / 10 题', await questionText(page));

      // Q2 wrong: Chinese title + 正确释义 + 确定, no auto-advance, 确定 advances.
      await clickOption(page, entries[1], 'en-zh', false);
      await page.waitForSelector('.feedback');
      const fb2 = await feedbackState(page);
      t.check(
        'quiz (中文): wrong answer shows 答错了。, 正确释义：<gloss>, error icon and 确定',
        fb2.title === '答错了。' && fb2.text.includes('正确释义：') && fb2.text.includes(entries[1].clue) &&
          (await page.locator('.feedback--incorrect .feedback__icon svg').count()) === 1 &&
          (await page.getByRole('button', { name: '确定', exact: true }).count()) === 1,
        fb2.text.slice(0, 120),
      );
      await sleep(1300);
      t.check('quiz (中文): wrong answer waits (does not auto-advance after the 800ms delay)', (await questionText(page)) === '第 2 / 10 题', await questionText(page));
      await page.getByRole('button', { name: '确定', exact: true }).click();
      await waitQuestionPrefix(page, '第 3 / 10 题', { timeout: 6000 });
      t.check('quiz: 确定 advances to 第 3 / 10 题', (await questionText(page)) === '第 3 / 10 题');

      // Live switch EN -> 中文 on the quiz without moving off Q3.
      await markNoReload(page);
      await clickLang(page, 'EN');
      await waitQuestionPrefix(page, 'Question 3 of ', { timeout: 6000 });
      const enQuiz = {
        counter: await questionText(page),
        promptMetaCount: await page.locator('.prompt-meta, .prompt-hint, .pos-tag').count(),
        toolbar: await page.locator('.quiz-toolbar').getAttribute('aria-label'),
        metrics: (await metrics(page)).pairs.map((p) => p.label),
        prev: await page.getByRole('button', { name: 'Previous', exact: true }).count(),
        next: await page.getByRole('button', { name: 'Next', exact: true }).count(),
      };
      t.check(
        'quiz: live EN switch keeps the round at question 3 and translates counter/toolbar/nav/metrics (no prompt meta)',
        (await noReloadHeld(page)) && enQuiz.counter === 'Question 3 of 10' &&
          enQuiz.promptMetaCount === 0 && enQuiz.toolbar === 'Test controls' &&
          enQuiz.prev === 1 && enQuiz.next === 1 &&
          JSON.stringify(enQuiz.metrics) === JSON.stringify(['Correct', 'Accuracy', 'Combo', 'Learned']),
        JSON.stringify(enQuiz),
      );
      await clickLang(page, '中文');
      await waitQuestionPrefix(page, '第 3 / 10 题', { timeout: 6000 });
      t.check(
        'quiz: live 中文 switch returns to Chinese at the same question',
        (await questionText(page)) === '第 3 / 10 题' && (await page.locator('.prompt-meta, .prompt-hint, .pos-tag').count()) === 0,
      );

      // Failed PATCH /api/auth/settings on the auto-play switch: Chinese error, switch stays off,
      // and the alert re-translates live when the language changes.
      t.allowNetwork(/^500 PATCH .*\/api\/auth\/settings$/);
      t.allowConsole(/Failed to load resource: the server responded with a status of 500/);
      const settingsRoute = async (route) => {
        if (route.request().method() !== 'PATCH') return route.continue();
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable.' } }),
        });
      };
      await page.route('**/api/auth/settings', settingsRoute);
      await autoPlayBox.click();
      const toolbarAlert = page.locator('.toolbar-alert[role="alert"]');
      await toolbarAlert.waitFor({ timeout: 8000 });
      t.check(
        'quiz (中文): failed PATCH settings shows 数据库暂时无法连接，请稍后重试。 and keeps the switch off + enabled',
        ((await toolbarAlert.innerText()) || '').trim() === '数据库暂时无法连接，请稍后重试。' &&
          !(await autoPlayBox.isChecked()) && (await autoPlayBox.isEnabled()),
        ((await toolbarAlert.innerText()) || '').trim(),
      );
      await page.unroute('**/api/auth/settings', settingsRoute);
      await clickLang(page, 'EN');
      await page.waitForFunction(() => (document.querySelector('.toolbar-alert')?.textContent || '').trim() === 'Database unavailable.');
      await clickLang(page, '中文');
      await page.waitForFunction(() => (document.querySelector('.toolbar-alert')?.textContent || '').trim() === '数据库暂时无法连接，请稍后重试。');
      t.check(
        'quiz: the stored raw API error alert re-translates live (Database unavailable. <-> 数据库暂时无法连接，请稍后重试。)',
        (await questionText(page)) === '第 3 / 10 题',
      );
      await page.locator('.quiz-toolbar .btn-muted').click();
      await page.locator('.launcher').waitFor({ timeout: 10_000 });
      t.check(
        'quiz (中文): Exit 退出 returns to the group page (still Chinese)',
        (await page.evaluate(() => location.hash)) === '#/units/unit-01' &&
          ((await page.locator('a.back-link').first().innerText()) || '').includes('全部单元'),
        await page.evaluate(() => location.hash),
      );

      // Spelling quiz in Chinese: hint/input/check, wrong feedback (正确答案 + 你的答案) and
      // live re-translation of the already-recorded feedback.
      await openRoute(page, '/test/units/unit-01/spelling?count=10');
      await waitQuizLoaded(page);
      await waitQuestionPrefix(page, '第 1 / 10 题');
      session = await latestActiveSession(page);
      const sEntry = byId.get(session.entryIds[0]);
      await openQuizSettings(page);
      const spellingUi = {
        promptMetaCount: await page.locator('.prompt-meta, .prompt-hint, .pos-tag').count(),
        hintLabel: ((await page.locator('.spelling-hint__label').innerText()) || '').trim(),
        check: ((await page.locator('.spelling-form button[type="submit"]').innerText()) || '').trim(),
        placeholder: await page.locator('#spelling-answer').getAttribute('placeholder'),
        label: ((await page.locator('label[for="spelling-answer"]').innerText()) || '').trim(),
        autoPlaySwitch: await page.locator('.quiz-autoplay input[aria-label="自动播放单词发音"]').count(),
      };
      t.check(
        'spelling quiz (中文): no prompt meta/hint; 字母提示/检查答案/input label+placeholder are Chinese; no auto-play switch; toggle visible',
        spellingUi.promptMetaCount === 0 && spellingUi.hintLabel === '字母提示' &&
          spellingUi.check === '检查答案' && spellingUi.placeholder === '输入英文单词或词素...' &&
          spellingUi.label === '输入你的拼写答案' && spellingUi.autoPlaySwitch === 0 &&
          (await page.locator('.quiz-toolbar .language-switch:visible').count()) === 1,
        JSON.stringify(spellingUi),
      );
      await closeQuizSettings(page);
      await page.locator('#spelling-answer').fill('zzzzqqq');
      await page.locator('.spelling-form button[type="submit"]').click();
      await page.waitForSelector('.feedback');
      const sf = await feedbackState(page);
      t.check(
        'spelling quiz (中文): wrong spelling shows 答错了。 + 正确答案：<term> + 你的答案：zzzzqqq + 确定',
        sf.title === '答错了。' && sf.text.includes('正确答案：') && sf.text.includes(sEntry.term) &&
          sf.text.includes('你的答案：') && sf.text.includes('zzzzqqq') &&
          (await page.getByRole('button', { name: '确定', exact: true }).count()) === 1,
        sf.text.slice(0, 140),
      );
      await t.shot('quiz-spelling-zh');
      await markNoReload(page);
      await clickLang(page, 'EN');
      await page.waitForFunction(() => (document.querySelector('.feedback__title')?.textContent || '').trim() === 'Not quite.');
      const enFb = ((await page.locator('.feedback').innerText()) || '').replace(/\s+/g, ' ');
      t.check(
        'spelling quiz: live EN switch re-translates the recorded feedback (Not quite. / Correct answer: / You wrote: / OK)',
        (await noReloadHeld(page)) && enFb.includes('Not quite.') && enFb.includes('Correct answer:') &&
          enFb.includes('You wrote:') && (await page.getByRole('button', { name: 'OK', exact: true }).count()) === 1,
        enFb.slice(0, 140),
      );
      await clickLang(page, '中文');
      await page.waitForFunction(() => (document.querySelector('.feedback__title')?.textContent || '').trim() === '答错了。');
      t.check(
        'spelling quiz: live 中文 switch re-translates the feedback back and keeps the recorded wrong answer',
        ((await page.locator('.feedback').innerText()) || '').includes('正确答案：') &&
          (await page.locator('#spelling-answer').inputValue()) === 'zzzzqqq' &&
          (await page.getByRole('button', { name: '确定', exact: true }).count()) === 1,
      );
      ov = await noOverflow(page);
      t.check('spelling quiz (中文): no horizontal overflow', ov.ok, JSON.stringify(ov));
      await page.locator('.quiz-toolbar .btn-muted').click();
      await page.locator('.launcher').waitFor({ timeout: 10_000 });

      // Progress page in Chinese.
      await openRoute(page, '/progress');
      await page.getByRole('heading', { level: 1, name: '学习进度' }).waitFor({ timeout: 15_000 });
      const progMetrics = await metrics(page, '.metrics-panel[aria-label="进度概览"] .metric');
      t.check(
        'progress (中文): h1 学习进度, metrics 已练习/正确率/已学会/测试次数',
        JSON.stringify(progMetrics.pairs.map((p) => p.label)) === JSON.stringify(['已练习', '正确率', '已学会', '测试次数']),
        JSON.stringify(progMetrics.pairs),
      );
      const progText = await bodyText(page);
      t.check(
        'progress (中文): dashboard headings + chart legend/table copy are Chinese',
        ['每日进度', '近 30 天 · 全部词库', '学习进度', '各题型正确率', '再复习一下', '最近测试', '答题数', '答对数'].every((s) => progText.includes(s)),
        progText.replace(/\s+/g, ' ').slice(0, 160),
      );
      const chartAria = (await page.locator('.daily-chart__svg').getAttribute('aria-label')) || '';
      t.check(
        'progress (中文): daily chart aria-label is localized (近 30 天每日进度：答题 N 道，答对 N 道。)',
        /^近 30 天每日进度：答题 \d+ 道，答对 \d+ 道。$/.test(chartAria),
        chartAria,
      );
      const chartHeaders = (await page.locator('.daily-chart table th').allInnerTexts()).slice(0, 3).map((s) => s.trim());
      t.check(
        'progress (中文): chart sr-only table headers 日期/答题数/答对数; caption Chinese',
        chartHeaders.join(',') === '日期,答题数,答对数' &&
          ((await page.locator('.daily-chart table caption').innerText()) || '').trim() === '近 30 天每日答题情况',
        chartHeaders.join(','),
      );
      const serverMistakesForProgress = (await apiGet(page, '/api/mistakes')).body.mistakes;
      const serverProgress = (await apiGet(page, '/api/progress')).body;
      const expectedReviewRows = Math.min(serverMistakesForProgress.length, 6);
      const expectedSessionRows = Math.min(serverProgress.sessions.length, 6);
      const reviewArias = await page
        .locator('.progress-main .review-list .review-row')
        .evaluateAll((rows) => rows.map((row) => row.getAttribute('aria-label') || ''));
      t.check(
        'progress (中文): review rows + session rows match the server data; review aria-labels are 复习 <term>：...',
        (await page.locator('.progress-main .review-list .review-row').count()) === expectedReviewRows && expectedReviewRows > 0 &&
          (await page.locator('.session-row').count()) === expectedSessionRows && expectedSessionRows > 0 &&
          reviewArias.length === expectedReviewRows && reviewArias.every((aria) => aria.startsWith('复习 ')),
        JSON.stringify({ expectedReviewRows, expectedSessionRows, reviewArias: reviewArias.slice(0, 2) }),
      );
      t.check(
        'progress (中文): no day-streak wording (连续 N 天 / 打卡 / 每日练习 / streak)',
        !/连续\s*\d+\s*天|打卡|每日练习|每日一练|streak/i.test(progText),
        (progText.match(/连续\s*\d+\s*天|打卡|每日练习|每日一练|streak/i) || [''])[0],
      );
      ov = await noOverflow(page);
      t.check('progress (中文): no horizontal overflow', ov.ok, JSON.stringify(ov));
      await t.shot('progress-zh', { fullPage: true });

      // Mistakes page in Chinese + live EN and back.
      await openRoute(page, '/mistakes');
      await page.getByRole('heading', { level: 1, name: '错题' }).waitFor({ timeout: 15_000 });
      const mistakesText = await bodyText(page);
      const misCount = ((await page.locator('.mistakes-count').innerText()) || '').replace(/\s+/g, ' ').trim();
      const retestHref = (await page.locator('.mistakes-retest a.btn-primary').getAttribute('href')) || '';
      const serverMistakes = (await apiGet(page, '/api/mistakes')).body.mistakes;
      const expectedCount = `${serverMistakes.length} 个待复习错题`;
      const newestMistakes = serverMistakes[0].mistakeCount;
      const expectedRowCount = newestMistakes === 1 ? '答错 1 次' : `答错 ${newestMistakes} 次`;
      t.check(
        'mistakes (中文): h1 错题, count N 个待复习错题, rows match API with 答错 N 次, re-test copy + selected mode 英译中 + link en-zh',
        serverMistakes.length > 0 && misCount === expectedCount &&
          (await page.locator('.mistake-row').count()) === serverMistakes.length &&
          ((await page.locator('.mistake-row__count').first().innerText()) || '').trim() === expectedRowCount &&
          mistakesText.includes('重测全部错题') && mistakesText.includes('重测会涵盖每个待复习错题一次') &&
          ((await page.locator('.mistakes-modes .mode-choice.is-selected').innerText()) || '').includes('英译中') &&
          retestHref.includes('/test/mistakes/all/en-zh') &&
          mistakesText.includes('重测全部待复习错题'),
        JSON.stringify({ misCount, expectedCount, rows: await page.locator('.mistake-row').count(), expectedRowCount, retestHref }),
      );
      await t.shot('mistakes-zh', { fullPage: true });
      await markNoReload(page);
      await clickLang(page, 'EN');
      await page.getByRole('heading', { level: 1, name: 'Mistakes' }).waitFor({ timeout: 5000 });
      t.check(
        'mistakes: live EN switch translates heading/count/re-test/mode without a reload',
        (await noReloadHeld(page)) &&
          ((await page.locator('.mistakes-retest a.btn-primary').innerText()) || '').includes('Re-test all mistakes') &&
          ((await page.locator('.mistakes-count').innerText()) || '').includes('active mistake') &&
          ((await page.locator('.mistakes-modes .mode-choice.is-selected').innerText()) || '').includes('Meaning match'),
        ((await page.locator('.mistakes-count').innerText()) || '').trim(),
      );
      await clickLang(page, '中文');
      await page.getByRole('heading', { level: 1, name: '错题' }).waitFor({ timeout: 5000 });
      await clickLang(page, 'EN');
      await clickLang(page, '中文');
      await page.getByRole('heading', { level: 1, name: '错题' }).waitFor({ timeout: 5000 });

      // In-app API error -> Chinese: an empty account's direct mistakes re-test gets 409 NO_MISTAKES.
      t.allowNetwork(/^409 POST .*\/api\/sessions$/);
      t.allowConsole(/Failed to load resource: the server responded with a status of 409/);
      const empty = await t.newUser('ui10empty');
      const ep = await t.openPage({ label: 'empty-user', auth: empty });
      await openRoute(ep, '/mistakes');
      await ep.getByRole('heading', { level: 1, name: 'Mistakes' }).waitFor({ timeout: 15_000 });
      await clickLang(ep, '中文');
      await ep.getByRole('heading', { level: 1, name: '错题' }).waitFor({ timeout: 5000 });
      await openRoute(ep, '/test/mistakes/all/en-zh');
      const errState = ep.locator('.quiz-state[role="alert"]');
      await errState.waitFor({ timeout: 15_000 });
      const errStateText = ((await errState.innerText()) || '').replace(/\s+/g, ' ').trim();
      t.check(
        'empty mistakes re-test (中文): 409 NO_MISTAKES maps to 无法开始本次测试。 + 目前没有待复习的错题。 + 重试/返回错题',
        errStateText.includes('无法开始本次测试。') && errStateText.includes('目前没有待复习的错题。') &&
          errStateText.includes('重试') && errStateText.includes('返回错题'),
        errStateText.slice(0, 160),
      );
      await openQuizSettings(ep);
      t.check(
        'empty mistakes re-test (中文): quiz toolbar is Chinese (测试控制栏 / Exit aria 退出测试并返回…) with the switch visible',
        (await ep.locator('.quiz-toolbar').getAttribute('aria-label')) === '测试控制栏' &&
          (((await ep.locator('.quiz-toolbar .btn-muted').getAttribute('aria-label')) || '').startsWith('退出测试并返回')) &&
          (await ep.locator('.quiz-toolbar .language-switch:visible').count()) === 1,
        ((await ep.locator('.quiz-toolbar').innerText()) || '').replace(/\s+/g, ' ').slice(0, 120),
      );
      ov = await noOverflow(ep);
      t.check('empty mistakes re-test (中文): no horizontal overflow', ov.ok, JSON.stringify(ov));
      await t.shotPage(ep, 'empty-retest-error-zh');

      // Reload persistence on the signed-in app + device-level default in a fresh context.
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('heading', { level: 1, name: '错题' }).waitFor({ timeout: 15_000 });
      info = await langInfo(page);
      t.check(
        'reload: signed-in language persists (中文 heading, html lang zh-CN, stored zh, switch group 语言)',
        info.htmlLang === 'zh-CN' && info.stored === 'zh' && info.groupLabels[0] === '语言' && info.title === '错题 · KET Words',
        JSON.stringify(info),
      );
      const fresh = await t.openPage({ label: 'fresh-context', auth: t.user });
      await openRoute(fresh, '/');
      await fresh.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      t.check(
        'fresh browser context: language is a device preference (starts EN, not copied from the account)',
        (await fresh.evaluate(() => localStorage.getItem('ket-words:language'))) === 'en' &&
          (await fresh.evaluate(() => document.documentElement.lang)) === 'en',
      );
      await clickLang(fresh, '中文');
      await fresh.getByRole('heading', { level: 1, name: '测试你的 KET 词汇。' }).waitFor({ timeout: 5000 });
      t.check(
        'fresh browser context: 中文 switch works independently and stores zh',
        (await fresh.evaluate(() => localStorage.getItem('ket-words:language'))) === 'zh',
      );
    },
  },

  {
    id: 'UI-11',
    title: 'fresh account default mode en-zh: account select, topbar Start test, library/group launchers and Mistakes re-test honor it; per-test override wins for that test only',
    tag: 'ui11',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const page = t.page;
      const byId = await entryMap();
      const me = await t.api.get('/api/auth/me');
      t.check(
        'fresh account: GET /api/auth/me returns defaultMode "en-zh" in the 5-key User JSON',
        me.status === 200 && me.body.user.defaultMode === 'en-zh' &&
          JSON.stringify(Object.keys(me.body.user).sort()) === JSON.stringify(['autoPlayAudio', 'createdAt', 'defaultMode', 'id', 'username']),
        JSON.stringify(me.body.user),
      );

      await openRoute(page, '/');
      await page.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      const startHref = await topbarStartHref(page);
      t.check(
        'topbar Start test honors the account default: #/test/libraries/all/en-zh?count=10 (v10 all-libraries; ALL-03)',
        startHref.includes('/test/libraries/all/en-zh?count=10'),
        startHref,
      );

      // Account menu select: four options, en-zh preselected.
      await page.locator('.account-trigger').click();
      await page.locator('.account-panel').waitFor();
      const select = page.locator('#account-default-mode');
      const optionValues = await select.locator('option').evaluateAll((opts) => opts.map((o) => o.value));
      const optionLabels = (await select.locator('option').allInnerTexts()).map((x) => x.trim());
      t.check(
        'account menu: labelled Default test mode select with 4 options and en-zh selected; aria-describedby hint',
        (await select.count()) === 1 &&
          JSON.stringify(optionValues) === JSON.stringify(['en-zh', 'zh-en', 'spelling', 'mixed']) &&
          JSON.stringify(optionLabels) === JSON.stringify(['Meaning match', 'Word recall', 'Spelling', 'Mixed challenge']) &&
          (await select.inputValue()) === 'en-zh' &&
          ((await page.locator('label[for="account-default-mode"]').innerText()) || '').trim() === 'Default test mode' &&
          (await select.getAttribute('aria-describedby')) === 'account-default-mode-hint',
        JSON.stringify({ optionValues, optionLabels, value: await select.inputValue() }),
      );
      await t.shot('account-default-en-zh');
      await page.keyboard.press('Escape');
      await page.locator('.account-panel').waitFor({ state: 'detached' });

      // Library Quick test: Meaning match + en-zh, 10/20/30/50.
      await openRoute(page, '/units');
      await page.getByRole('heading', { level: 1, name: 'Unit Words' }).waitFor({ timeout: 15_000 });
      await page.locator('.library-header__quick-test').click();
      await page.getByRole('heading', { level: 1, name: 'Quick test · Unit Words' }).waitFor({ timeout: 15_000 });
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      let li = await launcherInfo(page);
      t.check(
        'library Quick test defaults to Meaning match + #/test/units/all/en-zh?count=10; counts 10/20/30/50',
        li.selectedMode.includes('Meaning match') && li.href.includes('/test/units/all/en-zh?count=10') &&
          JSON.stringify(li.countLabels) === JSON.stringify(['10', '20', '30', '50']) && li.modeChoices.length === 4 &&
          li.modeChoices[0].pressed === 'true',
        JSON.stringify(li),
      );

      // Group launcher: Meaning match + en-zh, 10/20/All and link updates.
      await openRoute(page, '/units/unit-01');
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      li = await launcherInfo(page);
      t.check(
        'group launcher defaults to Meaning match + #/test/units/unit-01/en-zh?count=10; counts 10/20/30/All',
        li.selectedMode.includes('Meaning match') && li.href.includes('/test/units/unit-01/en-zh?count=10') &&
          JSON.stringify(li.countLabels) === JSON.stringify(['10', '20', '30', 'All']) && li.modeChoices[0].pressed === 'true',
        JSON.stringify(li),
      );
      await page.getByRole('group', { name: 'Number of questions' }).getByRole('button', { name: 'All', exact: true }).click();
      const allHref = await waitForHref(page, page.locator('.launcher__footer a.btn-primary'), 'count=all');
      t.check(
        'group launcher All: link is /test/units/unit-01/en-zh?count=all; hint mentions every entry',
        allHref.includes('/test/units/unit-01/en-zh?count=all') &&
          ((await page.locator('.launcher .choice-group__hint').innerText()) || '').includes('Every entry in this group:'),
        `${allHref} | ${((await page.locator('.launcher .choice-group__hint').innerText()) || '').trim()}`,
      );
      await page.getByRole('group', { name: 'Number of questions' }).getByRole('button', { name: '20', exact: true }).click();
      t.check(
        'group launcher 20: link is /test/units/unit-01/en-zh?count=20',
        (await waitForHref(page, page.locator('.launcher__footer a.btn-primary'), 'count=20')).includes('/test/units/unit-01/en-zh?count=20'),
      );
      await t.shot('group-launcher-default', { fullPage: true });

      // Per-test override: Spelling wins for this launcher only; account default stays en-zh.
      await page.locator('.launcher .mode-choice').filter({ hasText: 'Spelling' }).first().click();
      const overrideHref = await waitForHref(page, page.locator('.launcher__footer a.btn-primary'), '/spelling');
      t.check(
        'per-test override: Spelling is selected + link becomes .../spelling?count=20 (count kept)',
        overrideHref.includes('/test/units/unit-01/spelling?count=20') &&
          ((await page.locator('.launcher .mode-choice.is-selected').innerText()) || '').includes('Spelling') &&
          ((await page.locator('.launcher__footer').innerText()) || '').includes('Spelling'),
        overrideHref,
      );
      const meAfterOverride = await t.api.get('/api/auth/me');
      t.check('per-test override does not change the account default (API defaultMode still en-zh)', meAfterOverride.body.user.defaultMode === 'en-zh', meAfterOverride.body.user.defaultMode);
      await page.locator('.account-trigger').click();
      await page.locator('.account-panel').waitFor();
      t.check('per-test override leaves the account select at en-zh', (await page.locator('#account-default-mode').inputValue()) === 'en-zh');
      await page.keyboard.press('Escape');
      await page.locator('.account-panel').waitFor({ state: 'detached' });
      await openRoute(page, '/units/unit-01');
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      li = await launcherInfo(page);
      t.check(
        'after reload the override is gone: launcher follows the account default again (Meaning match + en-zh)',
        li.selectedMode.includes('Meaning match') && li.href.includes('/test/units/unit-01/en-zh?count=10'),
        JSON.stringify(li),
      );

      // Mistakes re-test starts from the account default and honors a per-test override.
      await apiAnswer(t.api, byId.get('units:unit-01:able'), 'en-zh', false);
      await openRoute(page, '/mistakes');
      await page.getByRole('heading', { level: 1, name: 'Mistakes' }).waitFor({ timeout: 15_000 });
      const retestLink = page.locator('.mistakes-retest a.btn-primary');
      let href = await waitForHref(page, retestLink, '/test/mistakes/all/en-zh');
      t.check(
        'Mistakes re-test starts from the account default: Meaning match selected + link #/test/mistakes/all/en-zh',
        href.includes('/test/mistakes/all/en-zh') &&
          ((await page.locator('.mistakes-modes .mode-choice.is-selected').innerText()) || '').includes('Meaning match') &&
          ((await page.locator('.mistakes-retest__footer').innerText()) || '').includes('re-tests all active mistakes'),
        `${href} | ${((await page.locator('.mistakes-retest__footer').innerText()) || '').replace(/\s+/g, ' ').slice(0, 80)}`,
      );
      await page.locator('.mistakes-modes .mode-choice').filter({ hasText: 'Word recall' }).first().click();
      href = await waitForHref(page, retestLink, '/test/mistakes/all/zh-en');
      t.check(
        'Mistakes per-test override: Word recall links to #/test/mistakes/all/zh-en; account default stays en-zh',
        href.includes('/test/mistakes/all/zh-en') && (await t.api.get('/api/auth/me')).body.user.defaultMode === 'en-zh',
        href,
      );
      await openRoute(page, '/mistakes');
      await page.getByRole('heading', { level: 1, name: 'Mistakes' }).waitFor({ timeout: 15_000 });
      t.check(
        'after reload the Mistakes re-test follows the account default again (en-zh)',
        (await waitForHref(page, page.locator('.mistakes-retest a.btn-primary'), '/test/mistakes/all/en-zh')).includes('/test/mistakes/all/en-zh'),
      );
      const ov = await noOverflow(page);
      t.check('Mistakes (default mode): no horizontal overflow', ov.ok, JSON.stringify(ov));
      await t.shot('mistakes-default', { fullPage: true });
    },
  },

  {
    id: 'UI-12',
    title: 'account default test mode change via select: PATCH {defaultMode} only, live topbar/launcher/Mistakes updates for all four modes, override wins until reload, persisted across reload/re-login/fresh context',
    tag: 'ui12',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const page = t.page;
      const byId = await entryMap();
      const patches = [];
      page.on('request', (request) => {
        if (request.method() === 'PATCH' && request.url().endsWith('/api/auth/settings')) {
          try {
            patches.push(JSON.parse(request.postData() || 'null'));
          } catch {
            patches.push('unparseable');
          }
        }
      });
      await apiAnswer(t.api, byId.get('units:unit-01:able'), 'en-zh', false);

      await openRoute(page, '/units/unit-01');
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      let li = await launcherInfo(page);
      t.check(
        'before any change: launcher + topbar Start test use en-zh',
        li.selectedMode.includes('Meaning match') && li.href.includes('/test/units/unit-01/en-zh?count=10') &&
          (await topbarStartHref(page)).includes('/test/libraries/all/en-zh?count=10'),
        JSON.stringify({ launcherHref: li.href, topbarHref: await topbarStartHref(page) }),
      );

      // Word recall (zh-en).
      await chooseDefaultMode(page, 'zh-en');
      await page.waitForFunction(() => (document.querySelector('.launcher .mode-choice.is-selected')?.textContent || '').includes('Word recall'));
      li = await launcherInfo(page);
      t.check(
        "select Word recall: PATCH sends only {defaultMode:'zh-en'} and /api/auth/me persists it",
        JSON.stringify(patches[patches.length - 1]) === JSON.stringify({ defaultMode: 'zh-en' }) &&
          (await t.api.get('/api/auth/me')).body.user.defaultMode === 'zh-en',
        JSON.stringify(patches),
      );
      t.check(
        'after selecting Word recall (live, no reload): launcher selects Word recall + zh-en link; topbar Start test swaps to zh-en',
        li.selectedMode.includes('Word recall') && li.href.includes('/test/units/unit-01/zh-en?count=10') &&
          (await topbarStartHref(page)).includes('/test/libraries/all/zh-en?count=10'),
        JSON.stringify({ launcherHref: li.href, topbarHref: await topbarStartHref(page) }),
      );

      // Spelling.
      await chooseDefaultMode(page, 'spelling');
      await page.waitForFunction(() => (document.querySelector('.launcher .mode-choice.is-selected')?.textContent || '').includes('Spelling'));
      li = await launcherInfo(page);
      t.check(
        'select Spelling: launcher + topbar follow live (spelling), API defaultMode spelling',
        li.selectedMode.includes('Spelling') && li.href.includes('/test/units/unit-01/spelling?count=10') &&
          (await topbarStartHref(page)).includes('/test/libraries/all/spelling?count=10') &&
          (await t.api.get('/api/auth/me')).body.user.defaultMode === 'spelling',
        JSON.stringify({ launcherHref: li.href, topbarHref: await topbarStartHref(page) }),
      );

      // Mixed challenge.
      await chooseDefaultMode(page, 'mixed');
      await page.waitForFunction(() => (document.querySelector('.launcher .mode-choice.is-selected')?.textContent || '').includes('Mixed challenge'));
      li = await launcherInfo(page);
      t.check(
        'select Mixed challenge: launcher + topbar follow live (mixed), API defaultMode mixed',
        li.selectedMode.includes('Mixed challenge') && li.href.includes('/test/units/unit-01/mixed?count=10') &&
          (await topbarStartHref(page)).includes('/test/libraries/all/mixed?count=10') &&
          (await t.api.get('/api/auth/me')).body.user.defaultMode === 'mixed',
        JSON.stringify({ launcherHref: li.href, topbarHref: await topbarStartHref(page) }),
      );
      await t.shot('group-launcher-mixed');

      // Back to Meaning match (en-zh), then Spelling for the persisted reload checks below.
      await chooseDefaultMode(page, 'en-zh');
      await page.waitForFunction(() => (document.querySelector('.launcher .mode-choice.is-selected')?.textContent || '').includes('Meaning match'));
      li = await launcherInfo(page);
      t.check(
        'select Meaning match again: launcher + topbar return to en-zh live',
        li.selectedMode.includes('Meaning match') && li.href.includes('/test/units/unit-01/en-zh?count=10') &&
          (await topbarStartHref(page)).includes('/test/libraries/all/en-zh?count=10'),
        JSON.stringify({ launcherHref: li.href, topbarHref: await topbarStartHref(page) }),
      );
      await chooseDefaultMode(page, 'spelling');

      // Library Quick test + Mistakes re-test follow the stored default after a real reload.
      await openRoute(page, '/units');
      await page.getByRole('heading', { level: 1, name: 'Unit Words' }).waitFor({ timeout: 15_000 });
      await page.locator('.library-header__quick-test').click();
      await page.getByRole('heading', { level: 1, name: 'Quick test · Unit Words' }).waitFor({ timeout: 15_000 });
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      li = await launcherInfo(page);
      t.check(
        'library Quick test after reload honors the stored default spelling: selected Spelling + #/test/units/all/spelling?count=10',
        li.selectedMode.includes('Spelling') && li.href.includes('/test/units/all/spelling?count=10') &&
          JSON.stringify(li.countLabels) === JSON.stringify(['10', '20', '30', '50']),
        JSON.stringify(li),
      );
      await openRoute(page, '/mistakes');
      await page.getByRole('heading', { level: 1, name: 'Mistakes' }).waitFor({ timeout: 15_000 });
      const retestHref = await waitForHref(page, page.locator('.mistakes-retest a.btn-primary'), '/test/mistakes/all/spelling');
      t.check(
        'Mistakes re-test after reload honors the stored default spelling (Spelling selected + link .../spelling)',
        retestHref.includes('/test/mistakes/all/spelling') &&
          ((await page.locator('.mistakes-modes .mode-choice.is-selected').innerText()) || '').includes('Spelling'),
        retestHref,
      );

      // Per-test override wins while the launcher is mounted, even when the account default changes.
      await openRoute(page, '/units/unit-01');
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      t.check('group launcher starts at the stored default (Spelling)', ((await page.locator('.launcher .mode-choice.is-selected').innerText()) || '').includes('Spelling'));
      await page.locator('.launcher .mode-choice').filter({ hasText: 'Word recall' }).first().click();
      t.check(
        'per-test override: Word recall selected + link /test/units/unit-01/zh-en?count=10',
        (await waitForHref(page, page.locator('.launcher__footer a.btn-primary'), '/zh-en')).includes('/test/units/unit-01/zh-en?count=10'),
      );
      await chooseDefaultMode(page, 'mixed');
      await page.waitForFunction(() => (document.querySelector('.main-toolbar a.btn-primary')?.getAttribute('href') || '').includes('/mixed'));
      li = await launcherInfo(page);
      t.check(
        'override wins while mounted: account default becomes mixed (topbar follows) but the launcher stays Word recall/zh-en',
        li.selectedMode.includes('Word recall') && li.href.includes('/test/units/unit-01/zh-en?count=10') &&
          (await topbarStartHref(page)).includes('/test/libraries/all/mixed?count=10') &&
          (await t.api.get('/api/auth/me')).body.user.defaultMode === 'mixed',
        JSON.stringify({ launcherHref: li.href, topbarHref: await topbarStartHref(page), selected: li.selectedMode.slice(0, 30) }),
      );
      await openRoute(page, '/units/unit-01');
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      li = await launcherInfo(page);
      t.check(
        'after reload the override is gone: launcher follows the account default mixed',
        li.selectedMode.includes('Mixed challenge') && li.href.includes('/test/units/unit-01/mixed?count=10'),
        JSON.stringify(li),
      );

      // Every settings PATCH carried only defaultMode; autoPlayAudio stayed untouched.
      const me = await t.api.get('/api/auth/me');
      t.check(
        'every default-mode PATCH sent only {defaultMode} (6 changes) and autoPlayAudio stayed false',
        patches.length === 6 && patches.every((p) => p && Object.keys(p).length === 1 && typeof p.defaultMode === 'string') &&
          me.body.user.autoPlayAudio === false && me.body.user.defaultMode === 'mixed',
        JSON.stringify({ patches, me: me.body.user }),
      );

      // Reload persistence.
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      await page.locator('.account-trigger').click();
      await page.locator('.account-panel').waitFor();
      li = await launcherInfo(page);
      t.check(
        'after reload: account select shows persisted mixed and the launcher selects Mixed challenge',
        (await page.locator('#account-default-mode').inputValue()) === 'mixed' && li.selectedMode.includes('Mixed challenge'),
        JSON.stringify({ select: await page.locator('#account-default-mode').inputValue(), selected: li.selectedMode }),
      );
      await t.shot('account-menu-mixed');

      // Sign out + sign in through the UI: the server-stored default comes back (still mixed).
      await page.getByRole('button', { name: 'Sign out', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: 'Welcome back.' }).waitFor({ timeout: 15_000 });
      await page.locator('#login-identifier').fill(t.user.username);
      await page.locator('#login-password').fill(t.user.password);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.locator('.launcher').waitFor({ timeout: 15_000 });
      li = await launcherInfo(page);
      await page.locator('.account-trigger').click();
      await page.locator('.account-panel').waitFor();
      const selectAfterRelogin = await page.locator('#account-default-mode').inputValue();
      t.check(
        'after UI sign out + sign in: select and launcher still use the stored default mixed',
        selectAfterRelogin === 'mixed' && li.selectedMode.includes('Mixed challenge') &&
          (await topbarStartHref(page)).includes('/test/libraries/all/mixed?count=10'),
        JSON.stringify({ select: selectAfterRelogin, launcherHref: li.href, topbarHref: await topbarStartHref(page) }),
      );
      await page.keyboard.press('Escape');
      await page.locator('.account-panel').waitFor({ state: 'detached' });
      const ov = await noOverflow(page);
      t.check('default mode flow: no horizontal overflow', ov.ok, JSON.stringify(ov));

      // Fresh browser context with the same account on a brand-new login/session: server-restored
      // default. (The registration cookie was revoked by the UI sign-out above, so log in fresh.)
      const secondApi = apiClient();
      const freshLogin = await secondApi.post('/api/auth/login', { identifier: t.user.username, password: t.user.password });
      if (freshLogin.status !== 200) throw new Error(`fresh API login failed: ${freshLogin.status} ${freshLogin.text}`);
      const fresh = await t.openPage({
        label: 'fresh-login',
        auth: { cookie: secondApi.cookies.get('ket_session') },
      });
      await openRoute(fresh, '/');
      await fresh.getByRole('heading', { level: 1, name: 'Test your KET words.' }).waitFor({ timeout: 15_000 });
      await fresh.locator('.account-trigger').click();
      await fresh.locator('.account-panel').waitFor();
      t.check(
        'fresh browser context (same account): persisted default mixed is restored from the server (select + Start test)',
        (await fresh.locator('#account-default-mode').inputValue()) === 'mixed' &&
          ((await fresh.locator('.main-toolbar a.btn-primary').getAttribute('href')) || '').includes('/test/libraries/all/mixed?count=10'),
        JSON.stringify({ select: await fresh.locator('#account-default-mode').inputValue(), href: await fresh.locator('.main-toolbar a.btn-primary').getAttribute('href') }),
      );
    },
  },
];
