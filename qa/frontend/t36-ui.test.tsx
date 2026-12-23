import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../src/App';
import { AuthProvider } from '../../src/context/AuthContext';
import { PreferencesProvider } from '../../src/context/PreferencesContext';
import { I18nProvider } from '../../src/i18n/I18nContext';
import {
  MockApi,
  getGeneratedEntry,
  makeUser,
  progressEntry,
  type MockApiOptions,
} from '../../src/test/mockApi';

/**
 * Independent QA verification for the v9 (t36) UI additions:
 *   GUEST-02  GUEST ENTRY directly below Sign In (direct guest login, busy and
 *             error states, EN/ZH labels), shared guest data in the mock, and
 *             no signed-in page displaying the user's email while the auth
 *             forms keep their email input.
 *   UI-17     Quick Test library 30/50 and group 30/All URLs + API payloads,
 *             including cross-scope fallbacks.
 *
 * jsdom + Testing Library + the in-memory MockApi only. No Playwright/Chromium.
 */

const speechMocks = vi.hoisted(() => ({
  canSpeak: vi.fn(() => true),
  speakWord: vi.fn(),
  primeSpeech: vi.fn(() => true),
}));

const audioMocks = vi.hoisted(() => ({
  playSuccessChime: vi.fn(() => 'played' as const),
  playComboApplause: vi.fn(() => 'played' as const),
  playSoftCorrect: vi.fn(() => 'played' as const),
  playUiTick: vi.fn(() => 'played' as const),
  playWrongFeedback: vi.fn(() => 'played' as const),
  playComboArpeggio: vi.fn(() => 'played' as const),
  playFullBloomBell: vi.fn(() => 'played' as const),
  playResultsFanfare: vi.fn(() => 'played' as const),
  startAmbientSound: vi.fn(() => 'played' as const),
  pauseAmbientSound: vi.fn(),
  stopAmbientSound: vi.fn(),
  unlockAudio: vi.fn(() => true),
}));

vi.mock('../../src/lib/speech', () => ({
  canSpeak: speechMocks.canSpeak,
  speakWord: speechMocks.speakWord,
  primeSpeech: speechMocks.primeSpeech,
}));

vi.mock('../../src/lib/audio', () => ({
  playSuccessChime: audioMocks.playSuccessChime,
  playComboApplause: audioMocks.playComboApplause,
  playSoftCorrect: audioMocks.playSoftCorrect,
  playUiTick: audioMocks.playUiTick,
  playWrongFeedback: audioMocks.playWrongFeedback,
  playComboArpeggio: audioMocks.playComboArpeggio,
  playFullBloomBell: audioMocks.playFullBloomBell,
  playResultsFanfare: audioMocks.playResultsFanfare,
  startAmbientSound: audioMocks.startAmbientSound,
  pauseAmbientSound: audioMocks.pauseAmbientSound,
  stopAmbientSound: audioMocks.stopAmbientSound,
  unlockAudio: audioMocks.unlockAudio,
}));

beforeEach(() => {
  window.localStorage.clear();
  clearVibrate();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.effectsIntensity;
  document.documentElement.classList.remove('quiz-route');
  for (const mock of Object.values(audioMocks)) mock.mockClear();
  speechMocks.speakWord.mockClear();
  speechMocks.primeSpeech.mockClear();
  speechMocks.canSpeak.mockReturnValue(true);
});

afterEach(() => {
  clearVibrate();
  vi.useRealTimers();
});

function clearVibrate() {
  try {
    delete (window.navigator as unknown as Record<string, unknown>).vibrate;
  } catch {
    // Ignore: the stub may already be gone.
  }
}

function install(options: MockApiOptions = {}): MockApi {
  const api = new MockApi(options);
  api.install();
  return api;
}

function mount(path: string) {
  const user = userEvent.setup();
  const view = render(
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
  return { user, ...view };
}

const HOME_HEADING = 'Test your KET words.';

/* --------------------------------------------------------------------------
   GUEST ENTRY and shared guest data (R22, GUEST-02)
   -------------------------------------------------------------------------- */

describe('R22 GUEST ENTRY on the login page', () => {
  it('shows GUEST ENTRY directly below Sign In, signs in with the shared guest account, and shares its data', async () => {
    // MockApi auto-provisions guest / guest@guest.com / 12345678 (mirrors
    // migration 003); the seeded progress belongs to that one shared row.
    const entry = getGeneratedEntry('units:unit-01:abroad');
    const api = install({
      entries: { [entry.id]: progressEntry(2, 2, 0, 2) },
    });
    expect(
      api.accounts.some(
        (account) =>
          account.username === 'guest' &&
          account.email === 'guest@guest.com' &&
          account.password === '12345678',
      ),
    ).toBe(true);

    const { user } = mount('/login');
    await screen.findByRole('heading', { level: 1, name: 'Welcome back.' });

    const signIn = screen.getByRole('button', { name: 'Sign in' });
    const guestEntry = screen.getByRole('link', { name: 'GUEST ENTRY' });
    // Directly below Sign In, a real link, enabled, with the shared hint.
    expect(signIn.nextElementSibling).toBe(guestEntry);
    expect(guestEntry.tagName).toBe('A');
    expect(guestEntry).toHaveAttribute('href', '/login');
    expect(guestEntry).not.toHaveAttribute('aria-disabled');
    expect(guestEntry).not.toHaveAttribute('aria-busy');
    expect(
      screen.getByText('Signs in to the shared guest account; guest progress is shared.'),
    ).toBeInTheDocument();
    // Normal fields stay empty (guest entry bypasses field validation).
    expect(screen.getByLabelText('Username or email')).toHaveValue('');
    expect(screen.getByLabelText('Password')).toHaveValue('');

    await user.click(guestEntry);
    expect(
      await screen.findByRole('heading', { level: 1, name: HOME_HEADING }),
    ).toBeInTheDocument();

    // Direct login request with exactly the shared guest credentials.
    const loginCalls = api.calls.filter(
      (call) => call.method === 'POST' && call.path === '/api/auth/login',
    );
    expect(loginCalls).toHaveLength(1);
    expect(loginCalls[0]!.body).toEqual({ identifier: 'guest', password: '12345678' });
    expect(api.currentUser).toMatchObject({
      id: 'user-guest',
      username: 'guest',
      email: 'guest@guest.com',
    });
    // The one shared guest row owns the data: seeded progress is present.
    expect(api.progressResponse().entries[entry.id]?.learned).toBe(true);

    // The email is never displayed on the signed-in page, even inside the menu.
    const email = 'guest@guest.com';
    expect(document.body.textContent).not.toContain(email);
    expect(document.body.innerHTML).not.toContain(email);
    await user.click(screen.getByRole('button', { name: 'Account menu: Guest' }));
    const panel = document.getElementById('account-panel') as HTMLElement;
    expect(within(panel).getAllByText('Guest').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain(email);
    expect(document.body.innerHTML).not.toContain(email);
    expect(screen.queryByText(email)).toBeNull();

    // Sign out and enter again: a new session resolves to the same shared guest
    // user (same id) and still sees the same shared progress.
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByRole('heading', { level: 1, name: 'Welcome back.' });
    expect(api.currentUser).toBeNull();
    await user.click(screen.getByRole('link', { name: 'GUEST ENTRY' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: HOME_HEADING }),
    ).toBeInTheDocument();
    expect(api.currentUser?.id).toBe('user-guest');
    expect(api.progressResponse().entries[entry.id]?.learned).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Account menu: Guest' }));
    expect(document.body.textContent).not.toContain(email);
  });

  it('localizes GUEST ENTRY in Chinese, bypasses field validation, and shows a localized error', async () => {
    window.localStorage.setItem('ket-words:language', 'zh');
    const api = install();
    api.queueFailure({
      method: 'POST',
      pathPrefix: '/api/auth/login',
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Incorrect username/email or password.',
    });

    const { user } = mount('/login');
    await screen.findByRole('heading', { level: 1, name: '欢迎回来。' });
    const guestEntry = screen.getByRole('link', { name: '访客进入' });
    expect(guestEntry).not.toHaveAttribute('aria-disabled');
    expect(
      screen.getByText('使用共享访客账户登录；访客进度为共享数据。'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '登录' })).toBeInTheDocument();

    await user.click(guestEntry);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '用户名/邮箱或密码不正确，请重试。',
    );
    // Guest entry skipped the normal empty-field validation errors.
    expect(screen.queryByText('请输入用户名或邮箱。')).not.toBeInTheDocument();
    expect(screen.queryByText('请输入密码。')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '访客进入' })).not.toHaveAttribute('aria-disabled');
    expect(screen.getByRole('link', { name: '访客进入' })).not.toHaveAttribute('aria-busy');
    // It really tried the shared guest credentials through the login endpoint.
    const loginCall = api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/auth/login',
    );
    expect(loginCall?.body).toEqual({ identifier: 'guest', password: '12345678' });
  });

  it('disables GUEST ENTRY and Sign In while the guest request is in flight', async () => {
    const api = install();
    const mockedFetch = fetch as unknown as {
      getMockImplementation: () => ((input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) | undefined;
      mockImplementation: (fn: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) => void;
    };
    const implementation = mockedFetch.getMockImplementation();
    if (!implementation) throw new Error('MockApi did not install fetch');
    const gate: { release: (() => void) | null } = { release: null };
    mockedFetch.mockImplementation((input, init) => {
      const raw =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (raw.includes('/api/auth/login')) {
        return new Promise<Response>((resolve, reject) => {
          gate.release = () => {
            void implementation(input, init).then(resolve, reject);
          };
        });
      }
      return implementation(input, init);
    });

    const { user } = mount('/login');
    await screen.findByRole('heading', { level: 1, name: 'Welcome back.' });
    await user.click(screen.getByRole('link', { name: 'GUEST ENTRY' }));

    const busy = await screen.findByRole('link', { name: 'Entering guest…' });
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Signing in…' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'GUEST ENTRY' })).toBeNull();
    expect(api.calls.some((call) => call.path === '/api/auth/login')).toBe(false);

    if (!gate.release) throw new Error('guest login request did not start');
    gate.release();
    expect(
      await screen.findByRole('heading', { level: 1, name: HOME_HEADING }),
    ).toBeInTheDocument();
    expect(api.currentUser?.username).toBe('guest');
  });
});

/* --------------------------------------------------------------------------
   No signed-in email display (R22, GUEST-02)
   -------------------------------------------------------------------------- */

describe('R22 no signed-in page displays the user email', () => {
  it('hides the email on home and in the account menu while the account still has it', async () => {
    const email = 'alice@example.com';
    const api = install({ user: makeUser({ username: 'alice', email }) });
    expect(api.currentUser?.email).toBe(email);

    const { user } = mount('/');
    await screen.findByRole('heading', { level: 1, name: HOME_HEADING });

    expect(document.body.textContent).not.toContain(email);
    expect(document.body.innerHTML).not.toContain(email);
    expect(screen.queryByText(email)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Account menu: Alice' }));
    const panel = document.getElementById('account-panel') as HTMLElement;
    expect(within(panel).getAllByText('Alice').length).toBeGreaterThan(0);
    expect(within(panel).queryByText(email)).toBeNull();
    expect(panel.textContent).not.toContain(email);
    expect(panel.innerHTML).not.toContain(email);
    expect(document.body.textContent).not.toContain(email);
    // The API data still carries the email (auth/account contract unchanged).
    expect(api.currentUser?.email).toBe(email);
  });

  it('registers through the email form field, then never displays the email after sign-in', async () => {
    const email = 'new.learner@example.com';
    const api = install();
    const { user } = mount('/register');
    await screen.findByRole('heading', { level: 1, name: 'Create your account.' });

    // The register form keeps its email field.
    const emailField = screen.getByLabelText('Email');
    expect(emailField).toHaveAttribute('type', 'email');
    await user.type(screen.getByLabelText('Username'), 'new_learner');
    await user.type(emailField, email);
    await user.type(screen.getByLabelText('Password'), 'password123');
    expect(emailField).toHaveValue(email);

    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: HOME_HEADING }),
    ).toBeInTheDocument();
    expect(api.currentUser).toMatchObject({ username: 'new_learner', email });

    expect(document.body.textContent).not.toContain(email);
    expect(document.body.innerHTML).not.toContain(email);
    await user.click(screen.getByRole('button', { name: 'Account menu: New_learner' }));
    expect(document.body.textContent).not.toContain(email);
    expect(document.body.innerHTML).not.toContain(email);
  });

  it('keeps email only in the auth forms and API data, never in signed-in component source', async () => {
    const sources = import.meta.glob('../../src/{components,pages}/**/*.tsx', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    const signedIn = Object.entries(sources).filter(
      ([path]) => !/LoginPage\.tsx$|RegisterPage\.tsx$/.test(path),
    );
    expect(signedIn.length).toBeGreaterThan(10);
    for (const [path, source] of signedIn) {
      expect(source, `${path} must not read the user email`).not.toMatch(/\.email\b/);
      expect(source, `${path} must not render an email literal`).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}/i);
    }
    // The auth forms still read/write their email fields through props/state.
    const login = sources[Object.keys(sources).find((p) => p.endsWith('LoginPage.tsx'))!] ?? '';
    const register =
      sources[Object.keys(sources).find((p) => p.endsWith('RegisterPage.tsx'))!] ?? '';
    expect(login).toContain("identifier: 'guest'");
    expect(login).toContain("password: '12345678'");
    expect(login).toContain('GUEST ENTRY');
    expect(register).toContain('type="email"');
    expect(register).toContain('value={email}');
  });
});

/* --------------------------------------------------------------------------
   Quick Test 30/50 and group 30/All payloads (R18, UI-17)
   -------------------------------------------------------------------------- */

describe('R18 Quick Test 30/50 and group 30/All session starts', () => {
  const cases: Array<{
    label: string;
    path: string;
    questions: number;
    body: Record<string, unknown>;
  }> = [
    {
      label: 'library 30',
      path: '/test/units/all/spelling?count=30&shuffle=0',
      questions: 30,
      body: { scopeType: 'library', libraryId: 'units', mode: 'spelling', plannedCount: 30, shuffle: false },
    },
    {
      label: 'library 50',
      path: '/test/units/all/en-zh?count=50&shuffle=0',
      questions: 50,
      body: { scopeType: 'library', libraryId: 'units', mode: 'en-zh', plannedCount: 50, shuffle: false },
    },
    {
      label: 'group 30',
      path: '/test/units/unit-01/en-zh?count=30&shuffle=0',
      questions: 30,
      body: { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 30, shuffle: false },
    },
    {
      label: 'group All',
      path: '/test/units/unit-01/en-zh?count=all&shuffle=0',
      questions: 58,
      body: { scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 'all', shuffle: false },
    },
    {
      label: 'group 30 capped by a 6-entry topic',
      path: '/test/topics/topic-14/en-zh?count=30&shuffle=0',
      questions: 6,
      body: { scopeType: 'group', libraryId: 'topics', groupId: 'topic-14', mode: 'en-zh', plannedCount: 30, shuffle: false },
    },
  ];

  it('[UI-17] sends the requested 30/50/30/All counts to POST /api/sessions', async () => {
    for (const item of cases) {
      const api = install({ user: makeUser() });
      const { unmount } = mount(item.path);
      expect(
        await screen.findByText(`Question 1 of ${item.questions}`, undefined, { timeout: 3000 }),
        item.label,
      ).toBeInTheDocument();
      const create = api.calls.find(
        (call) => call.method === 'POST' && call.path === '/api/sessions',
      );
      expect(create?.body, item.label).toMatchObject(item.body);
      // The mock resolves plannedCount to min(requested, available), like the
      // server: library 30/50 stay 30/50, unit-01 30 stays 30, All is 58, and
      // topic-14 30 is capped at its 6 entries.
      const session = api.sessions.at(-1);
      expect(session?.plannedCount, `${item.label}: resolved count`).toBe(item.questions);
      expect(session?.entryIds, `${item.label}: resolved entries`).toHaveLength(item.questions);
      // No unexpected second session request.
      expect(
        api.calls.filter((call) => call.method === 'POST' && call.path === '/api/sessions'),
      ).toHaveLength(1);
      unmount();
    }
  });

  it('[UI-17] falls back to 10 for cross-scope URLs (all on a library, 50 on a group)', async () => {
    const fallbacks: Array<{ label: string; path: string; scopeType: string }> = [
      { label: 'all on whole-library', path: '/test/units/all/en-zh?count=all&shuffle=0', scopeType: 'library' },
      { label: '50 on group', path: '/test/units/unit-01/en-zh?count=50&shuffle=0', scopeType: 'group' },
    ];
    for (const item of fallbacks) {
      const api = install({ user: makeUser() });
      const { unmount } = mount(item.path);
      expect(
        await screen.findByText('Question 1 of 10', undefined, { timeout: 3000 }),
        item.label,
      ).toBeInTheDocument();
      const create = api.calls.find(
        (call) => call.method === 'POST' && call.path === '/api/sessions',
      );
      expect(create?.body, item.label).toMatchObject({
        plannedCount: 10,
        scopeType: item.scopeType,
      });
      expect(api.sessions.at(-1)?.plannedCount, item.label).toBe(10);
      unmount();
    }
  });
});
