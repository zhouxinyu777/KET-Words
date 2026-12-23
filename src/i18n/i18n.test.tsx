import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { PreferencesProvider } from '../context/PreferencesContext';
import { ApiError, getErrorMessage } from '../lib/api';
import { validateLoginFields, validateRegisterFields } from '../lib/authForm';
import { formatChartDate } from '../lib/dailyChart';
import { formatSessionDate } from '../lib/date';
import { SESSION_COUNTS } from '../lib/modes';
import { getScoreMessage } from '../lib/stats';
import {
  MockApi,
  getGeneratedEntry,
  makeAccount,
  makeUser,
  progressEntry,
  type MockApiOptions,
} from '../test/mockApi';
import type { Entry } from '../types';
import { en } from './en';
import { I18nProvider, LANGUAGE_STORAGE_KEY } from './I18nContext';
import { zh } from './zh';

function renderApp(path: string, options: MockApiOptions = {}) {
  const api = new MockApi(options);
  api.install();
  const user = userEvent.setup();
  const result = render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <PreferencesProvider>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </PreferencesProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
  return { api, user, ...result };
}

function optionText(index: number, entry: Entry): string {
  const letter = String.fromCharCode(65 + index);
  const pos = entry.pos.length > 0 ? `${entry.pos.join('/')}.` : '';
  return `${letter}${pos}${entry.clue}`;
}

function answerOptions(): HTMLElement[] {
  return within(screen.getByRole('group', { name: '答案选项' })).getAllByRole('button');
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = 'en';
  document.documentElement.dataset.theme = 'dark';
});

describe('global language switch', () => {
  it('defaults to English, switches an auth screen to Chinese live, and persists across visits', async () => {
    const first = renderApp('/login', { accounts: [makeAccount()] });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back.' }),
    ).toBeInTheDocument();
    const englishSwitch = screen.getByRole('group', { name: 'Language' });
    expect(within(englishSwitch).getByRole('button', { name: 'EN' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(englishSwitch).getByRole('button', { name: '中文' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe('Sign in · KET Words');
    expect(screen.getByRole('link', { name: 'GUEST ENTRY' })).toBeInTheDocument();

    await first.user.click(within(englishSwitch).getByRole('button', { name: '中文' }));

    expect(screen.getByRole('heading', { level: 1, name: '欢迎回来。' })).toBeInTheDocument();
    expect(screen.getByLabelText('用户名或邮箱')).toBeInTheDocument();
    expect(screen.getByLabelText('密码')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '登录' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '访客进入' })).toBeInTheDocument();
    expect(screen.getByText(/共享访客账户/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '创建账户' })).toBeInTheDocument();
    expect(screen.getByText('A2 Key 词汇训练')).toBeInTheDocument();
    const chineseSwitch = screen.getByRole('group', { name: '语言' });
    expect(within(chineseSwitch).getByRole('button', { name: '中文' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(document.title).toBe('登录 · KET Words');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('zh');

    first.unmount();

    // A fresh browser visit reads the saved language before any auth request resolves.
    renderApp('/login', { accounts: [makeAccount()] });
    expect(
      await screen.findByRole('heading', { level: 1, name: '欢迎回来。' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '语言' })).toBeInTheDocument();
    expect(screen.getByLabelText('用户名或邮箱')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('zh-CN');
  });

  it('re-translates validation and server errors while they are visible', async () => {
    const { api, user } = renderApp('/login', { accounts: [makeAccount()] });
    await screen.findByRole('heading', { level: 1, name: 'Welcome back.' });

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your username or email.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '中文' }));
    expect(screen.getByText('请输入用户名或邮箱。')).toBeInTheDocument();
    expect(screen.getByText('请输入密码。')).toBeInTheDocument();
    expect(
      api.calls.some((call) => call.method === 'POST' && call.path === '/api/auth/login'),
    ).toBe(false);

    await user.type(screen.getByLabelText('用户名或邮箱'), 'alice');
    await user.type(screen.getByLabelText('密码'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: '登录' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '用户名/邮箱或密码不正确，请重试。',
    );
    expect(
      screen.getByRole('heading', { level: 1, name: '欢迎回来。' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Welcome back.' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Incorrect username/email or password. Please try again.',
    );
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
  });

  it('translates the registration form and maps server conflicts to Chinese fields', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const { user } = renderApp('/register', { accounts: [makeAccount()] });
    await screen.findByRole('heading', { level: 1, name: '创建你的账户。' });

    expect(screen.getByRole('button', { name: '创建账户' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '登录' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('3–32 位字母、数字或 . _ -（不含空格）')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '创建账户' }));
    expect(screen.getByText('请设置用户名。')).toBeInTheDocument();
    expect(screen.getByText('请输入邮箱地址。')).toBeInTheDocument();
    expect(screen.getByText('请设置密码。')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(screen.getByText('Choose a username.')).toBeInTheDocument();
    expect(screen.getByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByText('Choose a password.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '中文' }));
    await user.type(screen.getByLabelText('用户名'), 'alice');
    await user.type(screen.getByLabelText('邮箱'), 'new@example.com');
    await user.type(screen.getByLabelText('密码'), 'password123');
    await user.click(screen.getByRole('button', { name: '创建账户' }));
    expect(await screen.findByText('该用户名已被使用。')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(screen.getByText('That username is already taken.')).toBeInTheDocument();
  });

  it('shows the switch and localized loading copy before auth resolves', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    let resolveMe: ((response: Response) => void) | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveMe = resolve;
          }),
      ),
    );
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <I18nProvider>
          <PreferencesProvider>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </PreferencesProvider>
        </I18nProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('status')).toHaveTextContent('正在检查登录状态…');
    expect(screen.getByRole('group', { name: '语言' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(document.title).toBe('正在检查登录状态… · KET Words');

    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(screen.getByRole('status')).toHaveTextContent('Checking your session…');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');

    const unauthorized = {
      ok: false,
      status: 401,
      text: async () =>
        JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' } }),
    } as Response;
    resolveMe?.(unauthorized);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back.' }),
    ).toBeInTheDocument();
  });

  it('localizes a boot error by API code and re-translates it live on the error screen', async () => {
    const { user } = renderApp('/', {
      failure: {
        method: 'GET',
        pathPrefix: '/api/auth/me',
        status: 503,
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database unavailable.',
      },
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: "We couldn't reach KET Words." }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Database unavailable.');
    expect(screen.getByRole('group', { name: 'Language' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '中文' }));

    expect(
      screen.getByRole('heading', { level: 1, name: '无法连接 KET Words。' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('数据库暂时无法连接，请稍后重试。');
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
    expect(document.title).toBe('无法连接 KET Words。 · KET Words');
  });

  it('localizes the word-bank load error, maps its API code, and retries in Chinese', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const { user } = renderApp('/', {
      user: makeUser(),
      failure: {
        method: 'GET',
        pathPrefix: '/api/libraries',
        status: 503,
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database unavailable.',
      },
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: '无法加载你的词库。' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('数据库暂时无法连接，请稍后重试。');
    expect(screen.getByRole('group', { name: '语言' })).toBeInTheDocument();
    expect(document.title).toBe('无法加载你的词库。 · KET Words');

    await user.click(screen.getByRole('button', { name: '重试' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: '测试你的 KET 词汇。' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('首页 · KET Words');
  });

  it('translates the authenticated home, navigation and account menu, then switches back live', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const { user } = renderApp('/', { user: makeUser() });

    expect(
      await screen.findByRole('heading', { level: 1, name: '测试你的 KET 词汇。' }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(document.title).toBe('首页 · KET Words');

    const nav = screen.getByRole('navigation', { name: '主导航' });
    for (const label of ['单元', '话题', '词根', '错题', '进度']) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(within(nav).getByRole('link', { name: '开始测试' })).toBeInTheDocument();
    const mobileNav = screen.getByRole('navigation', { name: '移动端主导航' });
    for (const label of ['首页', '单元', '话题', '词根', '错题', '进度']) {
      expect(within(mobileNav).getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByText('30 个单元')).toBeInTheDocument();
    expect(screen.getByText('43 个话题')).toBeInTheDocument();
    expect(screen.getByText('3 个词素组')).toBeInTheDocument();
    for (const title of ['单元词汇', '话题词汇', '词根词缀']) {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    }
    for (const description of [
      '核心 KET 词汇表，按 30 个学习单元编排。',
      '日常词汇按 43 个实用话题分类，涵盖从食物到旅行。',
      '前缀、词根和后缀，帮助你认识陌生单词。',
    ]) {
      expect(screen.getByText(description)).toBeInTheDocument();
    }
    expect(
      screen.queryByText('The core KET word list, organised into 30 study units.'),
    ).not.toBeInTheDocument();
    expect(screen.getByText('每日一词')).toBeInTheDocument();
    const metrics = screen.getByRole('region', { name: '进度概览' });
    for (const label of ['已练习', '已学会', '正确率']) {
      expect(within(metrics).getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByRole('group', { name: '语言' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '账户菜单：Alice' }));
    expect(screen.getByText('自动播放发音')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /自动播放发音/ })).not.toBeChecked();
    expect(screen.getByText('音效', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('特效')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '特效强度' })).not.toBeInTheDocument();
    expect(screen.getByText(/始终使用同一套丰富特效/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '环境音' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '触感反馈' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '退出登录' })).toBeInTheDocument();
    // The account email is API data only, never rendered in the signed-in UI.
    expect(document.body.textContent).not.toContain('alice@example.com');

    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(
      screen.getByRole('heading', { level: 1, name: 'Test your KET words.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Primary navigation' })).toBeInTheDocument();
    expect(screen.getByText('30 units')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Unit Words' })).toBeInTheDocument();
    expect(screen.getByText('The core KET word list, organised into 30 study units.')).toBeInTheDocument();
    expect(document.title).toBe('Home · KET Words');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
  });

  it('translates the library page title and description with the active language', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const { user } = renderApp('/units', { user: makeUser() });

    expect(
      await screen.findByRole('heading', { level: 1, name: '单元词汇' }),
    ).toBeInTheDocument();
    expect(screen.getByText('核心 KET 词汇表，按 30 个学习单元编排。')).toBeInTheDocument();
    expect(
      screen.queryByText('The core KET word list, organised into 30 study units.'),
    ).not.toBeInTheDocument();

    await user.click(
      within(screen.getByRole('group', { name: '语言' })).getByRole('button', { name: 'EN' }),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Unit Words' }),
    ).toBeInTheDocument();
    expect(screen.getByText('The core KET word list, organised into 30 study units.')).toBeInTheDocument();
  });

  it('translates quiz prompts, feedback, navigation and metrics and switches inside the quiz toolbar', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const { api, user } = renderApp('/test/units/unit-01/en-zh?count=10', {
      user: makeUser(),
    });

    expect(await screen.findByText('第 1 / 10 题')).toBeInTheDocument();
    expect(screen.queryByText('选择正确的中文释义。')).not.toBeInTheDocument();
    expect(document.querySelector('.prompt-meta, .prompt-hint, .pos-tag')).toBeNull();
    expect(screen.getByRole('group', { name: '答案选项' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '语言' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '上一题' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '下一题' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: '自动播放单词发音' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '音效' })).toBeInTheDocument();
    const roundStats = screen.getByRole('region', { name: '本轮统计' });
    for (const label of ['答对', '正确率', '连击', '已学会']) {
      expect(within(roundStats).getByText(label)).toBeInTheDocument();
    }

    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const firstEntry = getGeneratedEntry(session.entryIds[0] ?? '');
    const wrongOption = answerOptions().find(
      (option, index) => option.textContent !== optionText(index, firstEntry),
    );
    if (!wrongOption) throw new Error('No wrong option found');
    await user.click(wrongOption);

    expect(await screen.findByText('答错了。')).toBeInTheDocument();
    expect(screen.getByText('正确释义：')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '确定' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '下一题' })).toBeEnabled();

    // Switching inside the quiz toolbar updates the live feedback too.
    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(screen.getByText('Question 1 of 10')).toBeInTheDocument();
    expect(screen.queryByText('Choose the correct Chinese meaning.')).not.toBeInTheDocument();
    expect(document.querySelector('.prompt-meta, .prompt-hint, .pos-tag')).toBeNull();
    expect(screen.getByText('Not quite.')).toBeInTheDocument();
    expect(screen.getByText('Correct meaning:')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'OK' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: '中文' }));
    expect(screen.getByText('答错了。')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '确定' }));
    expect(await screen.findByText('第 2 / 10 题')).toBeInTheDocument();

    const secondEntry = getGeneratedEntry(session.entryIds[1] ?? '');
    const correctOption = answerOptions().find(
      (option, index) => option.textContent === optionText(index, secondEntry),
    );
    if (!correctOption) throw new Error('No correct option found');
    await user.click(correctOption);
    expect(await screen.findByText('回答正确！')).toBeInTheDocument();
  });

  it('translates progress, daily chart, and mistakes copy', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const options: MockApiOptions = {
      user: makeUser(),
      entries: {
        'units:unit-01:able': progressEntry(3, 3, 0, 3),
        'units:unit-01:about': progressEntry(2, 1, 1, 1),
        'topics:topic-01:apple': progressEntry(2, 1, 1, 0),
      },
      mistakes: ['units:unit-01:about', 'topics:topic-01:apple'],
    };
    const progressView = renderApp('/progress', options);

    expect(
      await screen.findByRole('heading', { level: 1, name: '学习进度' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '词库筛选' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '全部词库' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '单元' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: '每日进度' })).toBeInTheDocument();
    expect(screen.getByText('近 30 天 · 全部词库')).toBeInTheDocument();
    expect(screen.getByText(/近 30 天暂无答题记录/)).toBeInTheDocument();
    expect(screen.getByText('近 30 天每日答题情况')).toBeInTheDocument();
    expect(screen.getAllByText('答题数').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('答对数').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('heading', { level: 2, name: '各题型正确率' })).toBeInTheDocument();
    expect(screen.getAllByText('英译中').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('中译英').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('拼写').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('暂无测试')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /查看全部错题/ })).toBeInTheDocument();
    progressView.unmount();

    const mistakesView = renderApp('/mistakes', options);
    expect(
      await screen.findByRole('heading', { level: 1, name: '错题' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('2 个待复习错题');
    expect(screen.getByRole('heading', { level: 2, name: '重测全部错题' })).toBeInTheDocument();
    expect(screen.getAllByText('答错 1 次')).toHaveLength(2);
    expect(screen.getByRole('group', { name: '题目类型' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: '打乱顺序' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /重测全部错题/ })).toHaveAttribute(
      'href',
      '/test/mistakes/all/en-zh',
    );
    expect(document.title).toBe('错题 · KET Words');
    mistakesView.unmount();
  });
});

describe('localized Quick Test launcher copy', () => {
  it('shows the 10/20/30/50 options with an accurate whole-library hint in English and Chinese', async () => {
    const english = renderApp('/quick-test/units', { user: makeUser() });
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: en.quickTest.heading(en.banks.units.title),
      }),
    ).toBeInTheDocument();
    const englishCounts = screen.getByRole('group', { name: 'Number of questions' });
    expect(
      within(englishCounts)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(SESSION_COUNTS.map(String));
    const englishHint = within(englishCounts).getByText(en.launcher.libraryOnlyHint);
    expect(englishHint).toHaveClass('choice-group__hint');
    expect(englishHint).toHaveTextContent('10, 20, 30 or 50');
    expect(englishHint).not.toHaveTextContent(/10 or 20/);
    english.unmount();

    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const chinese = renderApp('/quick-test/units', { user: makeUser() });
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: zh.quickTest.heading(zh.banks.units.title),
      }),
    ).toBeInTheDocument();
    const chineseCounts = screen.getByRole('group', { name: '题目数量' });
    expect(
      within(chineseCounts)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(SESSION_COUNTS.map(String));
    const chineseHint = within(chineseCounts).getByText(zh.launcher.libraryOnlyHint);
    expect(chineseHint).toHaveClass('choice-group__hint');
    expect(chineseHint).toHaveTextContent('10、20、30 或 50');
    expect(chineseHint).not.toHaveTextContent(/10 或 20/);
    chinese.unmount();
  });
});

describe('localized helpers and error mapping', () => {
  it('maps API errors by code in Chinese while English keeps the server text', () => {
    const database = new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database unavailable.');
    expect(getErrorMessage(database)).toBe('Database unavailable.');
    expect(getErrorMessage(database, zh, 'zh')).toBe(zh.errors.byCode.DATABASE_UNAVAILABLE);

    expect(getErrorMessage(new ApiError(0, 'NETWORK_ERROR', 'offline'), zh, 'zh')).toBe(
      zh.errors.byCode.NETWORK_ERROR,
    );
    expect(
      getErrorMessage(
        new ApiError(409, 'NO_MISTAKES', 'There are no active mistakes to review.'),
        zh,
        'zh',
      ),
    ).toBe('目前没有待复习的错题。');
    expect(getErrorMessage(new ApiError(409, 'SESSION_NOT_ACTIVE', 'done'), zh, 'zh')).toBe(
      zh.errors.byCode.SESSION_NOT_ACTIVE,
    );
    expect(getErrorMessage(new ApiError(500, 'HTTP_ERROR', 'Request failed (500).'), zh, 'zh')).toBe(
      '请求失败（500）。',
    );
    expect(getErrorMessage(new ApiError(400, 'BRAND_NEW_ERROR', 'Raw server text.'), zh, 'zh')).toBe(
      zh.errors.fallback,
    );

    const validation = new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed.', [
      { field: 'email', message: 'Enter a valid email address.' },
    ]);
    expect(getErrorMessage(validation)).toBe('Enter a valid email address.');
    expect(getErrorMessage(validation, zh, 'zh')).toBe(zh.errors.validation);
    expect(getErrorMessage(new Error('client exploded'), zh, 'zh')).toBe(zh.errors.fallback);

    expect(getErrorMessage(new ApiError(0, 'NETWORK_ERROR', 'offline'), en, 'en')).toBe(
      'Could not reach the server. Check your connection and try again.',
    );
  });

  it('returns language-neutral client validation keys', () => {
    expect(validateLoginFields('', '')).toEqual({
      identifier: { type: 'validation', key: 'identifierRequired' },
      password: { type: 'validation', key: 'loginPasswordRequired' },
    });
    expect(validateRegisterFields('bad name', 'not-an-email', 'short')).toEqual({
      username: { type: 'validation', key: 'usernamePattern' },
      email: { type: 'validation', key: 'emailInvalid' },
    });
    // Any non-empty password length is accepted (including one character and
    // passwords beyond bcrypt's old 72-byte cap).
    expect(validateRegisterFields('alice', 'alice@example.com', 'a')).toEqual({});
    expect(validateRegisterFields('alice', 'alice@example.com', 'a'.repeat(100))).toEqual({});
    expect(validateRegisterFields('', '', '')).toEqual({
      username: { type: 'validation', key: 'usernameRequired' },
      email: { type: 'validation', key: 'emailRequired' },
      password: { type: 'validation', key: 'registerPasswordRequired' },
    });
    expect(validateRegisterFields('alice', 'alice@example.com', '        ')).toEqual({
      password: { type: 'validation', key: 'passwordWhitespace' },
    });
    expect(zh.auth.validation.emailInvalid).toBe('请输入有效的邮箱地址。');
    expect(zh.auth.validation.usernamePattern).toContain('用户名需为 3–32 个字符');
    expect(zh.auth.validation.passwordWhitespace).toBe('密码不能只包含空白字符。');
  });

  it('localizes dates and score messages without changing English defaults', () => {
    const today = new Date(2026, 11, 20, 12);
    expect(
      formatSessionDate(new Date(2026, 11, 20, 9).toISOString(), today, 'zh'),
    ).toBe('今天');
    expect(
      formatSessionDate(new Date(2026, 11, 19, 23).toISOString(), today, 'zh'),
    ).toBe('昨天');
    expect(formatSessionDate('not-a-date', today, 'zh')).toBe('最近');
    expect(formatSessionDate(new Date(2026, 11, 18, 9).toISOString(), today, 'zh')).toBe(
      '12月18日',
    );
    expect(formatSessionDate(new Date(2026, 11, 20, 9).toISOString(), today)).toBe('Today');

    expect(formatChartDate('2026-12-20', 'zh')).toBe('12月20日');
    expect(formatChartDate('2026-12-20')).toBe('20 Dec');

    expect(getScoreMessage(100, zh).title).toBe('满分表现！');
    expect(getScoreMessage(40, zh).title).toBe('继续加油！');
    expect(getScoreMessage(100).title).toBe('Perfect round!');
    expect(getScoreMessage(0).title).toBe('Keep going!');
  });

  it('has a non-empty Chinese counterpart for every English message', () => {
    function shape(value: unknown, prefix = ''): string[] {
      if (typeof value === 'function') return [`${prefix}fn`];
      if (typeof value === 'object' && value !== null) {
        return Object.entries(value).flatMap(([key, child]) =>
          shape(child, `${prefix}${key}.`),
        );
      }
      return [prefix];
    }
    function strings(value: unknown): string[] {
      if (typeof value === 'string') return [value];
      if (typeof value === 'object' && value !== null) {
        return Object.values(value).flatMap(strings);
      }
      return [];
    }

    expect(shape(zh)).toEqual(shape(en));
    for (const text of strings(zh)) expect(text.trim().length).toBeGreaterThan(0);
    expect(zh.modes['en-zh'].name).toBe('英译中');
    expect(zh.learn.learnedBadge).toBe('已学会');
    expect(zh.quiz.correct).toBe('回答正确！');
    expect(zh.quiz.incorrect).toBe('答错了。');
    expect(
      `${zh.quiz.resultsAnswered.before(zh.modes['en-zh'].name)}${zh.quiz.resultsAnswered.strong(
        10,
        10,
      )}${zh.quiz.resultsAnswered.after(zh.modes['en-zh'].name)}`,
    ).toBe('你在「英译中」中答对了 10 / 10 题。');
    expect(Object.keys(zh.errors.byCode)).toEqual(Object.keys(en.errors.byCode));
  });
});
