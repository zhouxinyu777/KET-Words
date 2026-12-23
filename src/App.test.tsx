import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';
import { AuthProvider } from './context/AuthContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { GENERATED_VOCAB } from './data/generated';
import { I18nProvider } from './i18n/I18nContext';
import { getGloss } from './lib/gloss';
import { GROUP_SESSION_COUNTS, SESSION_COUNTS } from './lib/modes';
import { resetEffectRuntime } from './lib/effectsRuntime';
import { BANK_IDS, type BankModeStats, type Entry, type SessionRecord } from './types';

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
  unlockAudio: vi.fn(() => true),
  startAmbientSound: vi.fn(() => 'played' as const),
  pauseAmbientSound: vi.fn(),
  stopAmbientSound: vi.fn(),
}));

vi.mock('./lib/speech', () => ({
  canSpeak: speechMocks.canSpeak,
  speakWord: speechMocks.speakWord,
  primeSpeech: speechMocks.primeSpeech,
}));

vi.mock('./lib/audio', () => ({
  playSuccessChime: audioMocks.playSuccessChime,
  playComboApplause: audioMocks.playComboApplause,
  playSoftCorrect: audioMocks.playSoftCorrect,
  playUiTick: audioMocks.playUiTick,
  playWrongFeedback: audioMocks.playWrongFeedback,
  playComboArpeggio: audioMocks.playComboArpeggio,
  playFullBloomBell: audioMocks.playFullBloomBell,
  playResultsFanfare: audioMocks.playResultsFanfare,
  unlockAudio: audioMocks.unlockAudio,
  startAmbientSound: audioMocks.startAmbientSound,
  pauseAmbientSound: audioMocks.pauseAmbientSound,
  stopAmbientSound: audioMocks.stopAmbientSound,
}));

beforeEach(() => {
  speechMocks.canSpeak.mockReturnValue(true);
  speechMocks.speakWord.mockClear();
  speechMocks.primeSpeech.mockClear();
  audioMocks.playSuccessChime.mockClear();
  audioMocks.playComboApplause.mockClear();
  audioMocks.playSoftCorrect.mockClear();
  audioMocks.playUiTick.mockClear();
  audioMocks.playWrongFeedback.mockClear();
  audioMocks.playComboArpeggio.mockClear();
  audioMocks.playFullBloomBell.mockClear();
  audioMocks.playResultsFanfare.mockClear();
  audioMocks.unlockAudio.mockClear();
  audioMocks.startAmbientSound.mockClear();
  audioMocks.pauseAmbientSound.mockClear();
  audioMocks.stopAmbientSound.mockClear();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.classList.remove('quiz-route');
  // The effects layer is a module singleton: start each test with a clear rate limiter.
  resetEffectRuntime();
});

function spokenForm(term: string): string {
  return term.replace(/\s*\/\s*/g, ' or ');
}

function answerOptions(): HTMLElement[] {
  return within(screen.getByRole('group', { name: 'Answer choices' })).getAllByRole('button');
}

function wrongOptionFor(entry: Entry): HTMLElement {
  const options = answerOptions();
  const option = options.find((candidate, index) => candidate.textContent !== optionText(index, entry));
  if (!option) throw new Error(`No wrong option for ${entry.term}`);
  return option;
}

function correctOptionFor(entry: Entry): HTMLElement {
  const option = findCorrectOption(answerOptions(), entry);
  if (!option) throw new Error(`No correct option for ${entry.term}`);
  return option;
}

function answerCalls(api: MockApi) {
  return api.calls.filter((call) => call.method === 'POST' && call.path === '/api/answers');
}

function correctZhenOptionFor(entry: Entry): HTMLElement {
  const options = answerOptions();
  const target = `${entry.term}`;
  const option = options.find(
    (candidate, index) => candidate.textContent?.trim() === `${String.fromCharCode(65 + index)}${target}`,
  );
  if (!option) throw new Error(`No correct zh-en option for ${entry.term}`);
  return option;
}
import {
  MockApi,
  getGeneratedEntry,
  makeAccount,
  makeUser,
  progressEntry,
  type MockApiOptions,
} from './test/mockApi';

function renderApp(path: string) {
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
  return { user, ...result };
}

function setup(path: string, options: MockApiOptions = {}) {
  const api = new MockApi(options);
  api.install();
  return { api, ...renderApp(path) };
}

function modeStats(
  overrides: Partial<Record<'units' | 'topics' | 'roots', Partial<Record<'en-zh' | 'zh-en' | 'spelling', { correct: number; total: number }>>>>,
): Partial<BankModeStats> {
  return overrides as Partial<BankModeStats>;
}

/** The option text the UI renders for a given entry (letter + pos badges + clue). */
function optionText(index: number, entry: Entry): string {
  const letter = String.fromCharCode(65 + index);
  const pos = entry.pos.length > 0 ? `${entry.pos.join('/')}.` : '';
  return `${letter}${pos}${entry.clue}`;
}

function findCorrectOption(options: HTMLElement[], entry: Entry): HTMLElement | undefined {
  return options.find((option, index) => option.textContent === optionText(index, entry));
}

describe('KET Words auth-first app', () => {
  it('sends unauthenticated visitors to the login screen without loading app data', async () => {
    const { api } = setup('/');

    expect(screen.getByRole('status')).toHaveTextContent(/Checking your session/i);
    expect(screen.queryByRole('heading', { name: 'Unit Words' })).not.toBeInTheDocument();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back.' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Test your KET words.' })).not.toBeInTheDocument();

    const paths = api.calls.map((call) => `${call.method} ${call.path}`);
    expect(paths).toContain('GET /api/auth/me');
    expect(paths).not.toContain('GET /api/libraries');
    expect(paths).not.toContain('GET /api/progress');
    expect(window.localStorage.getItem('ket-words:progress:v2')).toBeNull();
  });

  it('logs in through the form and shows three API libraries with an empty account', async () => {
    const account = makeAccount();
    const { api, user } = setup('/', { accounts: [account] });

    await screen.findByRole('heading', { level: 1, name: 'Welcome back.' });
    await user.type(screen.getByLabelText('Username or email'), 'alice');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Unit Words' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Topic Words' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Roots & Affixes' })).toBeInTheDocument();
    expect(screen.getByText('30 units')).toBeInTheDocument();
    expect(screen.getByText('43 topics')).toBeInTheDocument();
    expect(screen.getByText('3 groups')).toBeInTheDocument();
    expect(screen.queryByText(/today's goal|daily goal/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Account menu: Alice' })).toBeInTheDocument();
    // The signed-in email is never displayed in the app UI.
    expect(document.body.textContent).not.toContain('alice@example.com');
    expect(screen.queryByText(/streak/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/mastered|mastery/i)).not.toBeInTheDocument();

    const loginCall = api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/auth/login',
    );
    expect(loginCall?.body).toEqual({ identifier: 'alice', password: 'password123' });
    const paths = api.calls.map((call) => `${call.method} ${call.path}`);
    expect(paths).toContain('GET /api/libraries');
    expect(paths).toContain('GET /api/libraries/units');
    expect(paths).toContain('GET /api/libraries/topics');
    expect(paths).toContain('GET /api/libraries/roots');
    expect(paths).toContain('GET /api/progress');
    expect(paths).toContain('GET /api/mistakes');
    expect(api.currentUser?.username).toBe('alice');
  });

  it('offers GUEST ENTRY directly under Sign in and signs in with the shared guest account', async () => {
    const guestUser = makeUser({
      id: 'user-guest',
      username: 'guest',
      email: 'guest@guest.com',
    });
    const { api, user } = setup('/login', {
      accounts: [
        {
          username: 'guest',
          email: 'guest@guest.com',
          password: '12345678',
          user: guestUser,
        },
      ],
    });

    await screen.findByRole('heading', { level: 1, name: 'Welcome back.' });
    const signIn = screen.getByRole('button', { name: 'Sign in' });
    const guestEntry = screen.getByRole('link', { name: 'GUEST ENTRY' });
    // Directly below the Sign In button, with a shared-account hint.
    expect(signIn.nextElementSibling).toBe(guestEntry);
    expect(guestEntry).toHaveAttribute('href', '/login');
    expect(guestEntry).not.toHaveAttribute('aria-disabled');
    expect(screen.getByText(/shared guest account/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Username or email')).toHaveValue('');
    expect(screen.getByLabelText('Password')).toHaveValue('');

    await user.click(guestEntry);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' }),
    ).toBeInTheDocument();
    expect(api.currentUser?.username).toBe('guest');
    const loginCall = api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/auth/login',
    );
    expect(loginCall?.body).toEqual({ identifier: 'guest', password: '12345678' });

    // The email stays in login/register/API data but never appears after sign-in.
    expect(document.body.textContent).not.toContain('guest@guest.com');
    expect(document.body.innerHTML).not.toContain('guest@guest.com');
    await user.click(screen.getByRole('button', { name: 'Account menu: Guest' }));
    expect(screen.getAllByText('Guest').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('guest@guest.com');
    expect(document.body.innerHTML).not.toContain('guest@guest.com');
    expect(api.currentUser?.email).toBe('guest@guest.com');
  });

  it('localizes GUEST ENTRY, bypasses field validation and shows a localized error', async () => {
    window.localStorage.setItem('ket-words:language', 'zh');
    const { api, user } = setup('/login', { accounts: [] });
    api.queueFailure({
      method: 'POST',
      pathPrefix: '/api/auth/login',
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Incorrect username/email or password.',
    });

    await screen.findByRole('heading', { level: 1, name: '欢迎回来。' });
    const guestEntry = screen.getByRole('link', { name: '访客进入' });
    expect(guestEntry).not.toHaveAttribute('aria-disabled');
    await user.click(guestEntry);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '用户名/邮箱或密码不正确，请重试。',
    );
    // No field-level validation errors were triggered on the empty form.
    expect(screen.queryByText('请输入用户名或邮箱。')).not.toBeInTheDocument();
    expect(screen.queryByText('请输入密码。')).not.toBeInTheDocument();
    const retry = screen.getByRole('link', { name: '访客进入' });
    expect(retry).not.toHaveAttribute('aria-disabled');
    expect(retry).not.toHaveAttribute('aria-busy');
  });

  it('disables GUEST ENTRY and Sign in while the guest request is in flight', async () => {
    const guestUser = makeUser({
      id: 'user-guest',
      username: 'guest',
      email: 'guest@guest.com',
    });
    const api = new MockApi({
      accounts: [
        {
          username: 'guest',
          email: 'guest@guest.com',
          password: '12345678',
          user: guestUser,
        },
      ],
    });
    api.install();
    type FetchImpl = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    const mockedFetch = fetch as unknown as {
      getMockImplementation: () => FetchImpl | undefined;
      mockImplementation: (implementation: FetchImpl) => void;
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

    const { user } = renderApp('/login');
    await screen.findByRole('heading', { level: 1, name: 'Welcome back.' });
    await user.click(screen.getByRole('link', { name: 'GUEST ENTRY' }));

    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Entering guest…' })).toHaveAttribute(
        'aria-disabled',
        'true',
      ),
    );
    const busy = screen.getByRole('link', { name: 'Entering guest…' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    const signIn = screen.getByRole('button', { name: 'Signing in…' });
    expect(signIn).toBeDisabled();
    expect(api.calls.some((call) => call.path === '/api/auth/login')).toBe(false);

    if (!gate.release) throw new Error('guest login request did not start');
    gate.release();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' }),
    ).toBeInTheDocument();
    expect(api.currentUser?.username).toBe('guest');
  });

  it('registers a new account, then signs out back to the auth screen', async () => {
    const { api, user } = setup('/register');

    await screen.findByRole('heading', { level: 1, name: 'Create your account.' });
    await user.type(screen.getByLabelText('Username'), 'new_learner');
    await user.type(screen.getByLabelText('Email'), 'New.Learner@Example.com');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' }),
    ).toBeInTheDocument();
    expect(api.currentUser).toMatchObject({
      username: 'new_learner',
      email: 'new.learner@example.com',
    });
    const registerCall = api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/auth/register',
    );
    expect(registerCall?.body).toEqual({
      username: 'new_learner',
      email: 'New.Learner@Example.com',
      password: 'password123',
    });

    await user.click(screen.getByRole('button', { name: 'Account menu: New_learner' }));
    expect(screen.getByRole('checkbox', { name: /Auto-play audio/i })).not.toBeChecked();
    expect(document.body.textContent).not.toContain('new.learner@example.com');
    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back.' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Unit Words' })).not.toBeInTheDocument();
    expect(api.currentUser).toBeNull();
    expect(
      api.calls.some((call) => call.method === 'POST' && call.path === '/api/auth/logout'),
    ).toBe(true);
  });

  it('returns a signed-out visitor to the deep link they tried to open after login', async () => {
    const { user } = setup('/progress', { accounts: [makeAccount()] });

    await screen.findByRole('heading', { level: 1, name: 'Welcome back.' });
    await user.type(screen.getByLabelText('Username or email'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Progress' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Account menu: Alice' })).toBeInTheDocument();
  });

  it('loads server progress and keeps it across a reload without localStorage', async () => {
    const completedAt = new Date().toISOString();
    const seededSession: SessionRecord = {
      id: 'session-seed',
      libraryId: 'units',
      scopeType: 'library',
      scopeId: 'all',
      groupId: null,
      mode: 'mixed',
      plannedCount: 10,
      entryIds: ['units:unit-01:able', 'units:unit-01:about'],
      status: 'completed',
      correct: 1,
      total: 2,
      startedAt: completedAt,
      completedAt,
    };
    const options: MockApiOptions = {
      user: makeUser(),
      entries: {
        'units:unit-01:able': progressEntry(3, 3, 0, 3),
        'units:unit-01:about': progressEntry(2, 1, 1, 1),
        'topics:topic-01:apple': progressEntry(2, 1, 1, 0),
      },
      modeStats: modeStats({
        units: {
          'en-zh': { correct: 3, total: 4 },
          'zh-en': { correct: 1, total: 1 },
        },
        topics: {
          'en-zh': { correct: 1, total: 2 },
        },
      }),
      sessions: [seededSession],
      mistakes: ['units:unit-01:about', 'topics:topic-01:apple'],
    };

    const first = setup('/progress', options);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Progress' }),
    ).toBeInTheDocument();

    const metrics = screen.getByRole('region', { name: 'Progress at a glance' });
    expect(within(metrics).getByText('3')).toBeInTheDocument();
    expect(within(metrics).getByText('71%')).toBeInTheDocument();
    expect(within(metrics).getAllByText('1').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('2 to revisit')).toBeInTheDocument();
    expect(screen.getByText('1 total')).toBeInTheDocument();
    expect(screen.getByText('All units')).toBeInTheDocument();
    expect(screen.getByText(/Mixed challenge · Today/)).toBeInTheDocument();
    expect(screen.getByText('about')).toBeInTheDocument();
    expect(screen.getByText('apple')).toBeInTheDocument();
    expect(screen.getByText('Learning progress')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Daily progress' })).toBeInTheDocument();
    expect(screen.getByText(/No answers in the last 30 days yet/)).toBeInTheDocument();
    expect(screen.queryByText(/streak/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/mastered|mastery/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reset all progress/i })).not.toBeInTheDocument();
    expect(window.localStorage.getItem('ket-words:progress:v2')).toBeNull();

    // "Reload": unmount and boot a fresh app against the same server state.
    first.unmount();
    const second = renderApp('/progress');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Progress' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(within(screen.getByRole('region', { name: 'Progress at a glance' })).getByText('71%')).toBeInTheDocument();
    });
    expect(screen.getByText('All units')).toBeInTheDocument();
    expect(screen.getByText('2 to revisit')).toBeInTheDocument();
    expect(second.user).toBeDefined();
    expect(window.localStorage.getItem('ket-words:progress:v2')).toBeNull();
  });

  it('creates a server session, answers a whole meaning-match round, and completes it', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10', { user: makeUser() });

    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    expect(screen.getByText('Combo')).toBeInTheDocument();
    expect(screen.getByText('x0')).toBeInTheDocument();

    const session = api.sessions[0];
    expect(session).toBeDefined();
    if (!session) return;
    expect(session.entryIds).toHaveLength(10);
    const createCall = api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/sessions',
    );
    expect(createCall?.body).toEqual({
      scopeType: 'group',
      libraryId: 'units',
      groupId: 'unit-01',
      mode: 'en-zh',
      plannedCount: 10,
      shuffle: true,
    });

    for (let index = 0; index < session.entryIds.length; index += 1) {
      const entry = getGeneratedEntry(session.entryIds[index] ?? '');
      const answerGroup = screen.getByRole('group', { name: 'Answer choices' });
      const options = within(answerGroup).getAllByRole('button');
      expect(options).toHaveLength(4);
      const correctOption = findCorrectOption(options, entry);
      expect(correctOption).toBeDefined();
      await user.click(correctOption as HTMLElement);

      // The 10th correct answer also shows the combo celebration status; target
      // the answer feedback specifically so both live regions may coexist.
      await waitFor(() => expect(document.querySelector('.feedback')).toHaveTextContent('Correct!'));
      expect(screen.getByText(`x${index + 1}`)).toBeInTheDocument();

      if (index === session.entryIds.length - 1) {
        // The 10th straight correct answer earns the one combo celebration;
        // NEXT stays usable and finishes the round without waiting for it.
        expect(document.querySelector('.combo-celebration')).not.toBeNull();
        expect(screen.getByText('10 in a row!')).toBeInTheDocument();
        expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(1);
      } else {
        expect(document.querySelector('.combo-celebration')).toBeNull();
      }

      // NEXT advances after the current question is answered (and cancels the
      // pending auto-advance timer); on the last question it finishes the round.
      const next = screen.getByRole('button', { name: 'Next' });
      expect(next).toBeEnabled();
      await user.click(next);
      if (index < session.entryIds.length - 1) {
        expect(await screen.findByText(`Question ${index + 2} of 10`)).toBeInTheDocument();
      }
    }

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Perfect round!' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Clean sweep' })).toBeInTheDocument();

    const completed = api.sessions[0];
    expect(completed?.status).toBe('completed');
    expect(completed?.correct).toBe(10);
    expect(completed?.total).toBe(10);
    const firstEntry = getGeneratedEntry(session.entryIds[0] ?? '');
    // Each entry was answered once in this round: one correct answer is a streak
    // of 1 (LEARNING); a second consecutive correct in a later round marks it LEARNED.
    expect(api.entries[firstEntry.id]).toMatchObject({
      learned: false,
      correctStreak: 1,
      seen: 1,
      correct: 1,
    });
    for (const entryId of session.entryIds) {
      expect(api.entries[entryId]).toMatchObject({ seen: 1, correct: 1, correctStreak: 1, learned: false });
    }

    const answerCalls = api.calls.filter(
      (call) => call.method === 'POST' && call.path === '/api/answers',
    );
    expect(answerCalls).toHaveLength(10);
    expect(answerCalls[0]?.body).toEqual({
      entryId: firstEntry.id,
      mode: 'en-zh',
      answer: getGloss(firstEntry),
      sessionId: session.id,
    });
    expect(
      api.calls.some(
        (call) =>
          call.method === 'POST' && call.path === `/api/sessions/${session.id}/complete`,
      ),
    ).toBe(true);
  });

  it('submits a typed spelling answer to the server and shows the correct answer', async () => {
    const { api, user } = setup('/test/roots/prefixes/spelling?count=10', {
      user: makeUser(),
    });

    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const input = screen.getByLabelText('Your spelling answer');
    const checkButton = screen.getByRole('button', { name: 'Check answer' });
    expect(checkButton).toBeDisabled();

    await user.type(input, 'test');
    expect(checkButton).toBeEnabled();
    await user.click(checkButton);

    expect(await screen.findByText('Not quite.')).toBeInTheDocument();
    expect(screen.getByText(/Correct answer:/)).toBeInTheDocument();
    // Wrong answers wait for OK or NEXT; both are available and NEXT is enabled.
    expect(screen.getByRole('button', { name: 'OK' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    const answerCall = api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/answers',
    );
    expect(answerCall?.body).toMatchObject({ mode: 'spelling', answer: 'test' });
    const session = api.sessions[0];
    expect(session?.scopeType).toBe('group');
    expect(session?.libraryId).toBe('roots');
    expect(session?.groupId).toBe('prefixes');

    await user.click(screen.getByRole('button', { name: 'OK' }));
    expect(await screen.findByText('Question 2 of 10')).toBeInTheDocument();
  });

  it('validates the login form inline and shows credential errors without navigating', async () => {
    const { api, user } = setup('/login', { accounts: [makeAccount()] });
    await screen.findByRole('heading', { level: 1, name: 'Welcome back.' });

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your username or email.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(
      api.calls.some((call) => call.method === 'POST' && call.path === '/api/auth/login'),
    ).toBe(false);

    await user.type(screen.getByLabelText('Username or email'), 'alice');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Incorrect username/email or password. Please try again.',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Welcome back.' })).toBeInTheDocument();
    expect(api.currentUser).toBeNull();
  });

  it('validates registration fields inline and maps server conflicts to fields', async () => {
    const { api, user } = setup('/register', { accounts: [makeAccount()] });
    await screen.findByRole('heading', { level: 1, name: 'Create your account.' });

    await user.type(screen.getByLabelText('Username'), 'bad name');
    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.type(screen.getByLabelText('Password'), '        ');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText(/Use 3–32 characters/)).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Password must not be only whitespace.')).toBeInTheDocument();
    expect(
      api.calls.some((call) => call.method === 'POST' && call.path === '/api/auth/register'),
    ).toBe(false);

    await user.clear(screen.getByLabelText('Username'));
    await user.type(screen.getByLabelText('Username'), 'alice');
    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('That username is already taken.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Create your account.' })).toBeInTheDocument();
    expect(api.currentUser).toBeNull();
  });

  it('shows the auto-play setting from the server and persists toggles through /api/auth/settings', async () => {
    const { api, user, unmount } = setup('/', {
      user: makeUser({ autoPlayAudio: false }),
    });

    await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' });
    await user.click(screen.getByRole('button', { name: 'Account menu: Alice' }));
    const checkbox = screen.getByRole('checkbox', { name: /Auto-play audio/i });
    expect(checkbox).not.toBeChecked();

    await user.click(checkbox);
    await waitFor(() => expect(checkbox).toBeChecked());
    const patchCall = api.calls.find(
      (call) => call.method === 'PATCH' && call.path === '/api/auth/settings',
    );
    expect(patchCall?.body).toEqual({ autoPlayAudio: true });
    expect(api.currentUser?.autoPlayAudio).toBe(true);

    unmount();
    renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' });
    await user.click(screen.getByRole('button', { name: 'Account menu: Alice' }));
    expect(screen.getByRole('checkbox', { name: /Auto-play audio/i })).toBeChecked();
  });

  it('shows a retryable error state when the app data cannot be loaded', async () => {
    const { user } = setup('/', {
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
      await screen.findByRole('heading', {
        level: 1,
        name: /couldn.t load your word bank/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Database unavailable.');
    expect(screen.queryByRole('heading', { name: 'Unit Words' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' }),
    ).toBeInTheDocument();
  });

  it('shows PREVIOUS/NEXT on every question, blocks NEXT until answered, and reopens feedback read-only', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10', { user: makeUser() });

    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    // An unanswered question cannot be skipped with NEXT.
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Question 1 of 10')).toBeInTheDocument();
    expect(answerCalls(api)).toHaveLength(0);

    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const firstEntry = getGeneratedEntry(session.entryIds[0] ?? '');
    await user.click(correctOptionFor(firstEntry));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(screen.getByText('x1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question 2 of 10')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    // PREVIOUS reopens Q1 with its recorded feedback; it cannot be re-answered.
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    expect(screen.getByText(firstEntry.term)).toBeInTheDocument();
    expect(screen.getByText('Correct!')).toBeInTheDocument();
    for (const option of answerOptions()) expect(option).toBeDisabled();
    expect(answerCalls(api)).toHaveLength(1);

    // Revisiting an answered question neither re-scores it nor auto-advances.
    await new Promise((resolve) => setTimeout(resolve, 950));
    expect(screen.getByText('Question 1 of 10')).toBeInTheDocument();
    expect(answerCalls(api)).toHaveLength(1);
  });

  it('starts each new question with fresh options and clears focus/selection carry-over', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10', { user: makeUser() });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');

    const firstOptions = answerOptions();
    (firstOptions[0] as HTMLElement).focus();
    expect(firstOptions[0]).toHaveFocus();

    await user.click(correctOptionFor(getGeneratedEntry(session.entryIds[0] ?? '')));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(firstOptions.some((option) => option.classList.contains('is-correct'))).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question 2 of 10')).toBeInTheDocument();

    const secondOptions = answerOptions();
    // Buttons are remounted per question, so nothing carries over.
    for (const previous of firstOptions) expect(secondOptions).not.toContain(previous);
    for (const option of secondOptions) {
      expect(option).toBeEnabled();
      expect(option).not.toHaveClass('is-correct');
      expect(option).not.toHaveClass('is-wrong');
      expect(option).not.toHaveClass('is-dimmed');
      expect(option).not.toBe(document.activeElement);
    }
    expect(document.querySelector('.feedback')).toBeNull();
    // No focus remains in the answer area on the new question.
    const answerGroup = screen.getByRole('group', { name: 'Answer choices' });
    expect(answerGroup.contains(document.activeElement)).toBe(false);

    // PREVIOUS still reopens the recorded feedback intentionally.
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    expect(screen.getByText('Correct!')).toBeInTheDocument();
    expect(answerOptions().some((option) => option.classList.contains('is-correct'))).toBe(true);
    for (const option of answerOptions()) expect(option).toBeDisabled();
  });

  it('places round progress above the prompt and the question counter below the answers, before navigation', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10', { user: makeUser() });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const follows = (before: Element, after: Element) =>
      Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);

    const readOrder = () => {
      const stage = document.querySelector('.quiz-stage') as HTMLElement;
      const progress = stage.querySelector('.quiz-progress-wrap') as HTMLElement;
      const prompt = stage.querySelector('.prompt-row') as HTMLElement;
      const answers = stage.querySelector('.answers') as HTMLElement;
      const counter = stage.querySelector('.question-mark') as HTMLElement;
      const nav = stage.querySelector('.quiz-nav') as HTMLElement;
      expect(progress).not.toBeNull();
      expect(prompt).not.toBeNull();
      expect(answers).not.toBeNull();
      expect(counter).not.toBeNull();
      expect(nav).not.toBeNull();
      expect(follows(progress, prompt)).toBe(true);
      expect(follows(prompt, answers)).toBe(true);
      expect(follows(answers, counter)).toBe(true);
      expect(follows(counter, nav)).toBe(true);
      return { progress, prompt, answers, counter, nav };
    };

    const first = readOrder();
    const firstBar = within(first.progress).getByRole('progressbar', {
      name: 'Round progress',
    });
    expect(firstBar).toHaveAttribute('aria-valuemin', '0');
    expect(firstBar).toHaveAttribute('aria-valuenow', '1');
    expect(firstBar).toHaveAttribute('aria-valuemax', '10');
    expect(within(first.progress).getByText('1 / 10')).toBeInTheDocument();
    expect(within(first.counter).getByText('Question 1 of 10')).toBeInTheDocument();

    await user.click(correctOptionFor(getGeneratedEntry(session.entryIds[0] ?? '')));
    await waitFor(() => expect(document.querySelector('.feedback')).toHaveTextContent('Correct!'));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question 2 of 10')).toBeInTheDocument();

    const second = readOrder();
    const secondBar = within(second.progress).getByRole('progressbar', {
      name: 'Round progress',
    });
    expect(secondBar).toHaveAttribute('aria-valuenow', '2');
    expect(within(second.progress).getByText('2 / 10')).toBeInTheDocument();
    expect(within(second.counter).getByText('Question 2 of 10')).toBeInTheDocument();
  });

  it('collapses the secondary quiz controls behind an accessible settings toggle on mobile', async () => {
    const { user } = setup('/test/units/unit-01/en-zh?count=10', { user: makeUser() });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    // The route-level class hides the page scrollbar even without :has support.
    expect(document.documentElement).toHaveClass('quiz-route');

    const toggle = screen.getByRole('button', { name: 'Settings' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const controlsId = toggle.getAttribute('aria-controls');
    expect(controlsId).toBeTruthy();
    const panel = document.getElementById(controlsId as string) as HTMLElement;
    expect(panel).toHaveClass('quiz-toolbar__settings');
    expect(panel).not.toHaveClass('is-open');

    // Scope, mode and Exit stay outside the collapsible panel.
    const toolbar = screen.getByRole('navigation', { name: 'Test controls' });
    expect(within(toolbar).getByText('Unit 01')).toBeInTheDocument();
    expect(within(toolbar).getByText('Meaning match')).toBeInTheDocument();
    const exitLink = within(toolbar).getByRole('link', {
      name: 'Exit test and return to Unit 01',
    });
    expect(exitLink).toHaveAttribute('href', '/units/unit-01');
    expect(exitLink).toHaveAttribute('title', 'Exit test and return to Unit 01');

    // Icon-only on phones: the label spans are the desktop-only text, while the
    // accessible names and tooltips come from aria-label/title.
    expect(toggle).toHaveAttribute('aria-label', 'Settings');
    expect(toggle).toHaveAttribute('title', 'Show or hide test settings');
    expect(toggle.querySelector('.quiz-settings-toggle__text')).toHaveTextContent('Settings');
    expect(toggle.querySelector('.quiz-settings-toggle__chevron')).not.toBeNull();
    expect(exitLink.querySelector('.quiz-toolbar__exit-label')).toHaveTextContent('Exit');
    expect(exitLink.querySelector('svg')).not.toBeNull();
    expect(exitLink.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');

    // Every secondary control is reachable inside the controlled panel.
    expect(within(panel).getByRole('button', { name: 'Play pronunciation' })).toBeInTheDocument();
    expect(
      within(panel).getByRole('checkbox', { name: 'Auto-play word audio' }),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole('checkbox', { name: 'Sound effects' }),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole('button', { name: 'Switch to light mode' }),
    ).toBeInTheDocument();
    expect(within(panel).getByRole('group', { name: 'Language' })).toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panel).toHaveClass('is-open');
    expect(
      panel.contains(screen.getByRole('checkbox', { name: 'Auto-play word audio' })),
    ).toBe(true);

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(panel).not.toHaveClass('is-open');
  });

  it('auto-advances after a correct answer once the success sign has been shown', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10', { user: makeUser() });

    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const entry = getGeneratedEntry(session.entryIds[0] ?? '');

    const started = Date.now();
    await user.click(correctOptionFor(entry));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(screen.getByText('x1')).toBeInTheDocument();
    expect(await screen.findByText('Question 2 of 10', undefined, { timeout: 2500 })).toBeInTheDocument();
    const elapsed = Date.now() - started;

    expect(elapsed).toBeGreaterThanOrEqual(600);
    expect(elapsed).toBeLessThan(2500);
    expect(answerCalls(api)).toHaveLength(1);
    expect(screen.getByText('Question 2 of 10')).toBeInTheDocument();
  });

  it('holds wrong answers for OK or NEXT and resets then restarts Combo', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10', { user: makeUser() });

    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const entries = session.entryIds.map((entryId) => getGeneratedEntry(entryId));

    // Q1 correct -> x1
    await user.click(correctOptionFor(entries[0] as Entry));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(screen.getByText('x1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question 2 of 10')).toBeInTheDocument();

    // Q2 correct -> x2
    await user.click(correctOptionFor(entries[1] as Entry));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(screen.getByText('x2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question 3 of 10')).toBeInTheDocument();

    // Q3 wrong -> x0, shows the correct meaning and stays put until OK/NEXT.
    await user.click(wrongOptionFor(entries[2] as Entry));
    expect(await screen.findByText('Not quite.')).toBeInTheDocument();
    expect(screen.getByText(/Correct meaning:/)).toBeInTheDocument();
    expect(screen.getByText('x0')).toBeInTheDocument();
    expect(screen.queryByText('LEARNED')).not.toBeInTheDocument();
    const ok = screen.getByRole('button', { name: 'OK' });
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(screen.getByText('Question 3 of 10')).toBeInTheDocument();
    expect(answerCalls(api)).toHaveLength(3);
    await user.click(ok);
    expect(await screen.findByText('Question 4 of 10')).toBeInTheDocument();

    // Q4 wrong -> NEXT also advances from incorrect feedback.
    await user.click(wrongOptionFor(entries[3] as Entry));
    expect(await screen.findByText('Not quite.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question 5 of 10')).toBeInTheDocument();

    // Q5 correct restarts Combo at x1; a first correct answer is not LEARNED.
    await user.click(correctOptionFor(entries[4] as Entry));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(screen.getByText('x1')).toBeInTheDocument();
    expect(screen.queryByText('LEARNED')).not.toBeInTheDocument();
    expect(answerCalls(api)).toHaveLength(5);
  });

  it('shows the LEARNED badge when the server reports a second consecutive correct answer', async () => {
    const entryId = 'units:unit-01:able';
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10&shuffle=0', {
      user: makeUser(),
      entries: { [entryId]: progressEntry(1, 1, 0, 1) },
    });

    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    expect(session.entryIds[0]).toBe(entryId);

    await user.click(correctOptionFor(getGeneratedEntry(entryId)));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(screen.getByText('LEARNED')).toBeInTheDocument();
    expect(api.entries[entryId]).toMatchObject({
      learned: true,
      correctStreak: 2,
      seen: 2,
      correct: 2,
    });

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question 2 of 10')).toBeInTheDocument();
    // A first correct answer on the next entry does not show LEARNED.
    await user.click(correctOptionFor(getGeneratedEntry(session.entryIds[1] ?? '')));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(screen.queryByText('LEARNED')).not.toBeInTheDocument();
  });

  it('lists active mistakes and starts a re-test of all active mistakes', async () => {
    const { api, user } = setup('/mistakes', {
      user: makeUser(),
      entries: {
        'units:unit-01:about': progressEntry(2, 1, 1, 0),
        'topics:topic-01:apple': progressEntry(2, 1, 1, 0),
      },
      mistakes: ['units:unit-01:about', 'topics:topic-01:apple'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mistakes' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('2 active mistakes');
    expect(screen.getByText('about')).toBeInTheDocument();
    expect(screen.getByText('apple')).toBeInTheDocument();
    expect(screen.getAllByText('Missed once')).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Re-test all mistakes/ })).toHaveAttribute(
      'href',
      '/test/mistakes/all/en-zh',
    );

    await user.click(screen.getByRole('button', { name: /^Spelling/ }));
    expect(screen.getByRole('link', { name: /Re-test all mistakes/ })).toHaveAttribute(
      'href',
      '/test/mistakes/all/spelling',
    );
    await user.click(screen.getByRole('link', { name: /Re-test all mistakes/ }));

    expect(await screen.findByText('Question 1 of 2')).toBeInTheDocument();
    expect(screen.getByText('Mistakes re-test')).toBeInTheDocument();
    const createCall = api.calls
      .filter((call) => call.method === 'POST' && call.path === '/api/sessions')
      .at(-1);
    expect(createCall?.body).toEqual({
      scopeType: 'mistakes',
      mode: 'spelling',
      plannedCount: 'all',
      shuffle: true,
    });
    expect([...(api.sessions.at(-1)?.entryIds ?? [])].sort()).toEqual([
      'topics:topic-01:apple',
      'units:unit-01:about',
    ]);
  });

  it('shows a friendly empty mistakes review and handles an empty re-test route', async () => {
    const first = setup('/mistakes', { user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mistakes' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/No active mistakes/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('link', { name: /Re-test all mistakes/ })).not.toBeInTheDocument();

    first.unmount();
    renderApp('/test/mistakes/all/en-zh');
    expect(
      await screen.findByRole('heading', { level: 1, name: /couldn.t start this test/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('There are no active mistakes to review.');
    expect(screen.getByRole('link', { name: 'Back to Mistakes' })).toBeInTheDocument();
  });

  it('offers 10/20/30/All for group scopes, runs every entry, and offers 10/20/30/50 for whole-library tests', async () => {
    const all = setup('/test/topics/topic-14/en-zh?count=all', { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const createCall = all.api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/sessions',
    );
    expect(createCall?.body).toEqual({
      scopeType: 'group',
      libraryId: 'topics',
      groupId: 'topic-14',
      mode: 'en-zh',
      plannedCount: 'all',
      shuffle: true,
    });
    const session = all.api.sessions[0];
    expect(session?.plannedCount).toBe(6);
    const topicEntryIds = GENERATED_VOCAB.topics.entries
      .filter((entry) => entry.groupId === 'topic-14')
      .map((entry) => entry.id);
    expect(topicEntryIds).toHaveLength(6);
    expect([...(session?.entryIds ?? [])].sort()).toEqual(topicEntryIds.sort());
    all.unmount();

    const group = renderApp('/topics/topic-14');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Learning a Language' }),
    ).toBeInTheDocument();
    const groupCounts = screen.getByRole('group', { name: 'Number of questions' });
    expect(within(groupCounts).getAllByRole('button').map((button) => button.textContent)).toEqual([
      ...GROUP_SESSION_COUNTS.map(String),
      'All',
    ]);
    expect(within(groupCounts).getByRole('button', { name: '10' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await group.user.click(within(groupCounts).getByRole('button', { name: 'All' }));
    expect(within(groupCounts).getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('6 questions')).toBeInTheDocument();
    expect(
      screen
        .getAllByRole('link', { name: /Start test/ })
        .find((link) => link.getAttribute('href')?.startsWith('/test/topics/topic-14/')),
    ).toHaveAttribute('href', '/test/topics/topic-14/en-zh?count=all');
    group.unmount();

    const library = setup('/units', { user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Unit Words' }),
    ).toBeInTheDocument();
    // The library page no longer embeds the large whole-library test builder.
    expect(screen.queryByRole('group', { name: 'Number of questions' })).not.toBeInTheDocument();
    expect(document.querySelector('.launcher')).toBeNull();

    const quickTest = screen.getByRole('link', { name: 'Quick test' });
    expect(quickTest).toHaveAttribute('href', '/quick-test/units');
    await library.user.click(quickTest);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Quick test · Unit Words' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Unit Words' })).toHaveAttribute(
      'href',
      '/units',
    );

    const libraryCounts = screen.getByRole('group', { name: 'Number of questions' });
    expect(within(libraryCounts).getAllByRole('button').map((button) => button.textContent)).toEqual(
      SESSION_COUNTS.map(String),
    );
    expect(within(libraryCounts).queryByRole('button', { name: 'All' })).not.toBeInTheDocument();
    // Choosing 30/50 builds the right URL and sends the real plannedCount.
    await library.user.click(within(libraryCounts).getByRole('button', { name: '30' }));
    let launcher = document.querySelector('.launcher') as HTMLElement;
    let start = within(launcher).getByRole('link', { name: /Start test/ });
    expect(start).toHaveAttribute('href', '/test/units/all/en-zh?count=30');
    await library.user.click(within(libraryCounts).getByRole('button', { name: '50' }));
    launcher = document.querySelector('.launcher') as HTMLElement;
    start = within(launcher).getByRole('link', { name: /Start test/ });
    expect(start).toHaveAttribute('href', '/test/units/all/en-zh?count=50');
    await library.user.click(within(libraryCounts).getByRole('button', { name: '20' }));
    launcher = document.querySelector('.launcher') as HTMLElement;
    start = within(launcher).getByRole('link', { name: /Start test/ });
    expect(start).toHaveAttribute('href', '/test/units/all/en-zh?count=20');
    await library.user.click(start);
    expect(await screen.findByText('Question 1 of 20')).toBeInTheDocument();
    // A whole-library test exits normally back to its library page.
    expect(
      screen.getByRole('link', { name: 'Exit test and return to Unit Words' }),
    ).toHaveAttribute('href', '/units');
    const librarySession = library.api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/sessions',
    );
    expect(librarySession?.body).toMatchObject({
      scopeType: 'library',
      libraryId: 'units',
      plannedCount: 20,
      shuffle: true,
    });
    library.unmount();

    // Counts 30 and 50 start real whole-library sessions when the library has enough entries.
    for (const count of [30, 50] as const) {
      const sized = setup(`/test/units/all/en-zh?count=${count}&shuffle=0`, { user: makeUser() });
      expect(await screen.findByText(`Question 1 of ${count}`)).toBeInTheDocument();
      const sizedCall = sized.api.calls.find(
        (call) => call.method === 'POST' && call.path === '/api/sessions',
      );
      expect(sizedCall?.body).toMatchObject({
        scopeType: 'library',
        libraryId: 'units',
        plannedCount: count,
      });
      expect(sized.api.sessions[0]?.plannedCount).toBe(count);
      sized.unmount();
    }

    // A group 30-question session uses the real planned count too.
    const groupThirty = setup('/test/units/unit-01/en-zh?count=30&shuffle=0', {
      user: makeUser(),
    });
    expect(await screen.findByText('Question 1 of 30')).toBeInTheDocument();
    const groupThirtyCall = groupThirty.api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/sessions',
    );
    expect(groupThirtyCall?.body).toEqual({
      scopeType: 'group',
      libraryId: 'units',
      groupId: 'unit-01',
      mode: 'en-zh',
      plannedCount: 30,
      shuffle: false,
    });
    groupThirty.unmount();

    // Whole-library 30/50 URLs need enough entries; unit groups are large enough for 30.
    expect(GENERATED_VOCAB.units.entries.filter((entry) => entry.groupId === 'unit-01').length).toBeGreaterThanOrEqual(30);

    // A stray count=all on a whole-library URL falls back to 10 (never sent as "all").
    const stray = setup('/test/units/all/en-zh?count=all', { user: makeUser() });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const strayCall = stray.api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/sessions',
    );
    expect(strayCall?.body).toEqual({
      scopeType: 'library',
      libraryId: 'units',
      mode: 'en-zh',
      plannedCount: 10,
      shuffle: true,
    });
  });

  it('runs an all-libraries test from the topbar Start test link and labels it All libraries', async () => {
    const { api, user } = setup('/', { user: makeUser({ defaultMode: 'zh-en' }) });
    await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' });

    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    const start = within(nav).getByRole('link', { name: 'Start test' });
    expect(start).toHaveAttribute('href', '/test/libraries/all/zh-en?count=10');
    await user.click(start);

    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    expect(screen.getByText('All libraries')).toBeInTheDocument();
    const createCall = api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/sessions',
    );
    expect(createCall?.body).toEqual({
      scopeType: 'libraries',
      mode: 'zh-en',
      plannedCount: 10,
      shuffle: true,
    });
    const session = api.sessions.at(-1);
    expect(session).toMatchObject({
      scopeType: 'libraries',
      scopeId: 'all',
      libraryId: null,
      groupId: null,
      plannedCount: 10,
    });
    // The round draws its ten questions from the union of every library.
    const allEntryIds = new Set(
      BANK_IDS.flatMap((bank) => GENERATED_VOCAB[bank].entries.map((entry) => entry.id)),
    );
    expect(session?.entryIds).toHaveLength(10);
    expect([...(session?.entryIds ?? [])].every((id) => allEntryIds.has(id))).toBe(true);
    // Never mistaken for a mistakes re-test: no re-test label and Exit goes Home.
    expect(screen.queryByText('Mistakes re-test')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Exit test and return to Home' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('parses supported all-libraries counts and sends the matching plannedCount', async () => {
    for (const count of [20, 30, 50] as const) {
      const view = setup(`/test/libraries/all/en-zh?count=${count}&shuffle=0`, {
        user: makeUser(),
      });
      expect(await screen.findByText(`Question 1 of ${count}`)).toBeInTheDocument();
      const createCall = view.api.calls.find(
        (call) => call.method === 'POST' && call.path === '/api/sessions',
      );
      expect(createCall?.body).toEqual({
        scopeType: 'libraries',
        mode: 'en-zh',
        plannedCount: count,
        shuffle: false,
      });
      const session = view.api.sessions.at(-1);
      expect(session?.scopeType).toBe('libraries');
      expect(session?.plannedCount).toBe(count);
      expect(session?.entryIds).toHaveLength(count);
      // shuffle=0 keeps catalogue order: the first entries come from units.
      expect(getGeneratedEntry(session?.entryIds[0] ?? '').bank).toBe('units');
      view.unmount();
    }
  });

  it('falls back to ten questions for unsupported all-libraries counts and rejects bad scopes', async () => {
    for (const count of ['all', '25']) {
      const view = setup(`/test/libraries/all/en-zh?count=${count}`, { user: makeUser() });
      expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
      const createCall = view.api.calls.find(
        (call) => call.method === 'POST' && call.path === '/api/sessions',
      );
      expect(createCall?.body).toMatchObject({
        scopeType: 'libraries',
        plannedCount: 10,
      });
      view.unmount();
    }

    const badScope = setup('/test/libraries/unit-01/en-zh', { user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' }),
    ).toBeInTheDocument();
    expect(
      badScope.api.calls.some((call) => call.method === 'POST' && call.path === '/api/sessions'),
    ).toBe(false);
  });

  it('lists all-libraries sessions as All libraries only under the All libraries filter', async () => {
    const completedAt = new Date().toISOString();
    const allLibrariesSession: SessionRecord = {
      id: 'session-all-libraries',
      libraryId: null,
      scopeType: 'libraries',
      scopeId: 'all',
      groupId: null,
      mode: 'en-zh',
      plannedCount: 10,
      entryIds: ['units:unit-01:able'],
      status: 'completed',
      correct: 8,
      total: 10,
      startedAt: completedAt,
      completedAt,
    };
    const librarySession: SessionRecord = {
      id: 'session-units',
      libraryId: 'units',
      scopeType: 'library',
      scopeId: 'all',
      groupId: null,
      mode: 'mixed',
      plannedCount: 10,
      entryIds: ['units:unit-01:about'],
      status: 'completed',
      correct: 7,
      total: 10,
      startedAt: completedAt,
      completedAt,
    };
    const { api, user } = setup('/progress', {
      user: makeUser(),
      sessions: [allLibrariesSession, librarySession],
    });
    await screen.findByRole('heading', { level: 1, name: 'Progress' });
    const recent = screen
      .getByRole('heading', { level: 2, name: 'Recent tests' })
      .closest('section') as HTMLElement;
    expect(within(recent).getByText('All libraries')).toBeInTheDocument();
    expect(within(recent).getByText('All units')).toBeInTheDocument();
    // The global ranking endpoint loads on Progress too.
    expect(
      api.calls.some((call) => call.method === 'GET' && call.path === '/api/ranking'),
    ).toBe(true);

    const filters = screen.getByRole('group', { name: 'Library filter' });
    await user.click(within(filters).getByRole('button', { name: 'Units' }));
    expect(within(recent).getByText('All units')).toBeInTheDocument();
    expect(within(recent).queryByText('All libraries')).not.toBeInTheDocument();

    await user.click(within(filters).getByRole('button', { name: 'All libraries' }));
    expect(within(recent).getByText('All libraries')).toBeInTheDocument();
  });

  it('shows a Quick Test button in every library header and no inline launcher', async () => {
    const cases = [
      { path: '/units', bank: 'units', heading: 'Unit Words' },
      { path: '/topics', bank: 'topics', heading: 'Topic Words' },
      { path: '/roots', bank: 'roots', heading: 'Roots & Affixes' },
    ];
    for (const item of cases) {
      const view = setup(item.path, { user: makeUser() });
      expect(
        await screen.findByRole('heading', { level: 1, name: item.heading }),
      ).toBeInTheDocument();

      const quickTest = screen.getByRole('link', { name: 'Quick test' });
      expect(quickTest).toHaveAttribute('href', `/quick-test/${item.bank}`);
      expect(quickTest).toHaveClass('library-header__quick-test');
      expect(quickTest.querySelector('svg')).not.toBeNull();
      // No whole-library test builder remains on the library page itself.
      expect(screen.queryByRole('group', { name: 'Number of questions' })).not.toBeInTheDocument();
      expect(document.querySelector('.launcher')).toBeNull();
      expect(document.documentElement).not.toHaveClass('quiz-route');
      view.unmount();
    }
  });

  it('sets up a whole-library test on the dedicated quick-test page', async () => {
    const { api, user } = setup('/quick-test/topics', { user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Quick test · Topic Words' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Topic Words' })).toHaveAttribute(
      'href',
      '/topics',
    );

    // scoped to the whole library: 10 / 20 / 30 / 50, never All.
    const counts = screen.getByRole('group', { name: 'Number of questions' });
    expect(within(counts).getAllByRole('button').map((button) => button.textContent)).toEqual(
      SESSION_COUNTS.map(String),
    );
    expect(within(counts).queryByRole('button', { name: 'All' })).not.toBeInTheDocument();
    // The whole-library launcher explains the current 10/20/30/50 counts, not the old 10/20 copy.
    expect(within(counts).getByText('Whole-library tests use 10, 20, 30 or 50 questions.')).toHaveClass(
      'choice-group__hint',
    );
    expect(within(counts).queryByText(/10 or 20/)).not.toBeInTheDocument();

    const styles = screen.getByRole('group', { name: 'Question style' });
    await user.click(within(styles).getByRole('button', { name: /^Spelling/ }));
    await user.click(within(counts).getByRole('button', { name: '50' }));
    const fiftyLauncher = document.querySelector('.launcher') as HTMLElement;
    // Shuffle defaults on, so it is omitted from the URL until toggled.
    expect(
      within(fiftyLauncher).getByRole('link', { name: /Start test/ }),
    ).toHaveAttribute('href', '/test/topics/all/spelling?count=50');
    await user.click(within(counts).getByRole('button', { name: '20' }));
    const shuffle = screen.getByRole('switch', { name: 'Shuffle words' });
    expect(shuffle).toBeChecked();
    await user.click(shuffle);

    const launcher = document.querySelector('.launcher') as HTMLElement;
    const start = within(launcher).getByRole('link', { name: /Start test/ });
    expect(start).toHaveAttribute('href', '/test/topics/all/spelling?count=20&shuffle=0');
    await user.click(start);

    expect(await screen.findByText('Question 1 of 20')).toBeInTheDocument();
    const createCall = api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/sessions',
    );
    expect(createCall?.body).toMatchObject({
      scopeType: 'library',
      libraryId: 'topics',
      mode: 'spelling',
      plannedCount: 20,
      shuffle: false,
    });
    // The normal Exit path returns to the library, not the setup page.
    expect(screen.getByRole('link', { name: 'Exit test and return to Topic Words' })).toHaveAttribute(
      'href',
      '/topics',
    );
  });

  it('switches English and Chinese visibility independently in the FULL LIST', async () => {
    const entries = GENERATED_VOCAB.topics.entries.filter((entry) => entry.groupId === 'topic-14');
    expect(entries.length).toBeGreaterThan(1);
    const first = entries[0] as Entry;
    const second = entries[1] as Entry;

    const { user } = setup('/topics/topic-14', { user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Learning a Language' }),
    ).toBeInTheDocument();

    const list = document.querySelector('.entry-list') as HTMLElement;
    const rows = () => within(list).getAllByRole('listitem');
    const visibility = () =>
      screen.getByRole('group', { name: 'Show or hide English and Chinese, including the word type' });
    expect(rows()).toHaveLength(entries.length);

    // Both languages start visible and both switches expose aria-pressed.
    const enSwitch = within(visibility()).getByRole('button', { name: 'Hide English' });
    const zhSwitch = within(visibility()).getByRole('button', { name: 'Hide Chinese and word type' });
    expect(enSwitch).toHaveAttribute('aria-pressed', 'true');
    expect(zhSwitch).toHaveAttribute('aria-pressed', 'true');
    expect(within(rows()[0] as HTMLElement).getByText(first.term)).toBeInTheDocument();
    expect(
      within(rows()[0] as HTMLElement).getByRole('button', { name: `Listen to ${first.term}` }),
    ).toBeInTheDocument();
    expect(within(rows()[0] as HTMLElement).getByText(first.clue)).toBeInTheDocument();
    // Status flag and streak pips are part of every row.
    expect(within(rows()[0] as HTMLElement).getByText('New')).toBeInTheDocument();
    expect(
      within(rows()[0] as HTMLElement).getByRole('img', {
        name: `${first.term}: 0 correct in a row; 2 marks it learned`,
      }),
    ).toBeInTheDocument();

    // Hide English globally: every term and audio button disappears, while the
    // independent Chinese switch stays on and the clues remain.
    await user.click(enSwitch);
    const enHidden = within(visibility()).getByRole('button', { name: 'Show English' });
    expect(enHidden).toHaveAttribute('aria-pressed', 'false');
    expect(within(visibility()).getByRole('button', { name: 'Hide Chinese and word type' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    for (const row of rows()) {
      expect(row.querySelector('.entry-row__term')).toBeNull();
      expect(row.querySelector('.audio-button')).toBeNull();
    }
    expect(within(rows()[0] as HTMLElement).getByText(first.clue)).toBeInTheDocument();
    // Pips no longer leak the hidden English term through their aria-label.
    expect(
      within(rows()[0] as HTMLElement).getByRole('img', {
        name: 'Correct answers in a row: 0 of 2',
      }),
    ).toBeInTheDocument();

    // Per-entry reveal: clicking the hidden field reveals only that row (and
    // brings its audio button back); clicking the revealed term hides it again.
    await user.click(
      within(rows()[0] as HTMLElement).getByRole('button', { name: 'Reveal English' }),
    );
    expect(within(rows()[0] as HTMLElement).getByText(first.term)).toBeInTheDocument();
    expect(
      within(rows()[0] as HTMLElement).getByRole('button', { name: `Listen to ${first.term}` }),
    ).toBeInTheDocument();
    expect(within(rows()[1] as HTMLElement).queryByText(second.term)).not.toBeInTheDocument();
    await user.click(
      within(rows()[0] as HTMLElement).getByRole('button', { name: 'Hide English' }),
    );
    expect(within(rows()[0] as HTMLElement).queryByText(first.term)).not.toBeInTheDocument();

    // Reveal two entries, then flip the global switch: per-row reveals reset.
    await user.click(
      within(rows()[0] as HTMLElement).getByRole('button', { name: 'Reveal English' }),
    );
    await user.click(
      within(rows()[1] as HTMLElement).getByRole('button', { name: 'Reveal English' }),
    );
    await user.click(within(visibility()).getByRole('button', { name: 'Show English' }));
    expect(within(visibility()).getByRole('button', { name: 'Hide English' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    for (const row of rows()) expect(row.querySelector('.entry-row__term')).not.toBeNull();
    await user.click(within(visibility()).getByRole('button', { name: 'Hide English' }));
    expect(within(rows()[0] as HTMLElement).queryByText(first.term)).not.toBeInTheDocument();
    expect(within(rows()[1] as HTMLElement).queryByText(second.term)).not.toBeInTheDocument();
    await user.click(within(visibility()).getByRole('button', { name: 'Show English' }));

    // Hide Chinese: the clue and the word-type/POS badge disappear together,
    // and English stays visible because the switches are independent.
    await user.click(within(visibility()).getByRole('button', { name: 'Hide Chinese and word type' }));
    expect(within(rows()[0] as HTMLElement).queryByText(first.clue)).not.toBeInTheDocument();
    expect(rows()[0]?.querySelector('.pos-badge')).toBeNull();
    expect(rows()[1]?.querySelector('.pos-badge')).toBeNull();
    expect(within(rows()[0] as HTMLElement).getByText(first.term)).toBeInTheDocument();

    // Reveal/hide Chinese per entry; the badge comes back with that row's clue
    // and the other rows stay hidden (clue and badge).
    await user.click(
      within(rows()[0] as HTMLElement).getByRole('button', { name: 'Reveal Chinese and word type' }),
    );
    expect(within(rows()[0] as HTMLElement).getByText(first.clue)).toBeInTheDocument();
    if (first.pos.length > 0) {
      expect(
        within(rows()[0] as HTMLElement).getByText(`${first.pos.join('/')}.`),
      ).toBeInTheDocument();
    }
    expect(within(rows()[1] as HTMLElement).queryByText(second.clue)).not.toBeInTheDocument();
    expect(rows()[1]?.querySelector('.pos-badge')).toBeNull();
    await user.click(
      within(rows()[0] as HTMLElement).getByRole('button', { name: 'Hide Chinese and word type' }),
    );
    expect(within(rows()[0] as HTMLElement).queryByText(first.clue)).not.toBeInTheDocument();
    expect(rows()[0]?.querySelector('.pos-badge')).toBeNull();

    // The global Chinese switch resets per-row Chinese reveals as well, so the
    // previously revealed row loses both its clue and badge again.
    await user.click(
      within(rows()[0] as HTMLElement).getByRole('button', { name: 'Reveal Chinese and word type' }),
    );
    expect(rows()[0]?.querySelector('.pos-badge')).not.toBeNull();
    await user.click(within(visibility()).getByRole('button', { name: 'Show Chinese and word type' }));
    await user.click(within(visibility()).getByRole('button', { name: 'Hide Chinese and word type' }));
    expect(within(rows()[0] as HTMLElement).queryByText(first.clue)).not.toBeInTheDocument();
    expect(rows()[0]?.querySelector('.pos-badge')).toBeNull();
    // Turning Chinese back on shows the clue and badge for every row.
    await user.click(within(visibility()).getByRole('button', { name: 'Show Chinese and word type' }));
    expect(rows()[0]?.querySelector('.pos-badge')).not.toBeNull();

    // Search and status filters still work while English is hidden.
    await user.click(within(visibility()).getByRole('button', { name: 'Hide English' }));
    const search = screen.getByRole('searchbox');
    await user.type(search, first.clue);
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(rows()[0] as HTMLElement).getByText(first.clue)).toBeInTheDocument();
    await user.clear(search);
    expect(within(list).getAllByRole('listitem')).toHaveLength(entries.length);

    await user.click(screen.getByRole('button', { name: /^Learned/ }));
    expect(
      screen.getByText('No entries match your current search and filter.'),
    ).toBeInTheDocument();
    const filters = screen.getByRole('group', { name: 'Filter by progress' });
    await user.click(within(filters).getByRole('button', { name: /^All/ }));
    expect(document.querySelectorAll('.entry-row')).toHaveLength(entries.length);

    // New controls and aria labels follow the global language switch (EN/中文).
    await user.click(screen.getByRole('button', { name: '中文' }));
    const zhVisibility = await screen.findByRole('group', {
      name: '显示或隐藏英文和中文（含词性）',
    });
    expect(within(zhVisibility).getByRole('button', { name: '显示英文' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(within(zhVisibility).getByRole('button', { name: '隐藏中文和词性' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(zhVisibility).getByText('En')).toBeInTheDocument();
    expect(within(zhVisibility).getByText('中文')).toBeInTheDocument();
  });

  it('persists the quiz auto-play switch and auto-speaks each new en-zh prompt only when on', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10', {
      user: makeUser({ autoPlayAudio: false }),
    });

    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const entries = session.entryIds.map((entryId) => getGeneratedEntry(entryId));

    const toggle = screen.getByRole('checkbox', { name: 'Auto-play word audio' });
    expect(toggle).not.toBeChecked();
    expect(speechMocks.speakWord).not.toHaveBeenCalled();

    await user.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    const patchCall = api.calls.find(
      (call) => call.method === 'PATCH' && call.path === '/api/auth/settings',
    );
    expect(patchCall?.body).toEqual({ autoPlayAudio: true });
    expect(api.currentUser?.autoPlayAudio).toBe(true);
    // Turning auto-play on mid-question does not speak the prompt already shown.
    expect(speechMocks.speakWord).not.toHaveBeenCalled();

    await user.click(correctOptionFor(entries[0] as Entry));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question 2 of 10')).toBeInTheDocument();
    await waitFor(() => expect(speechMocks.speakWord).toHaveBeenCalledTimes(1));
    expect(speechMocks.speakWord).toHaveBeenLastCalledWith(spokenForm((entries[1] as Entry).term));

    // Wrong answer: no auto-advance; OK moves to Q3, which is spoken once.
    await user.click(wrongOptionFor(entries[1] as Entry));
    expect(await screen.findByText('Not quite.')).toBeInTheDocument();
    expect(speechMocks.speakWord).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'OK' }));
    expect(await screen.findByText('Question 3 of 10')).toBeInTheDocument();
    await waitFor(() => expect(speechMocks.speakWord).toHaveBeenCalledTimes(2));
    expect(speechMocks.speakWord).toHaveBeenLastCalledWith(spokenForm((entries[2] as Entry).term));

    // Returning to an already-spoken question does not speak it again.
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Question 2 of 10')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(speechMocks.speakWord).toHaveBeenCalledTimes(2);
  });

  it('primes Web Audio and speech on the first user gesture and keeps manual pronunciation working', async () => {
    const { user } = setup('/test/units/unit-01/en-zh?count=10', {
      user: makeUser({ autoPlayAudio: false }),
    });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();

    // Rendering the quiz must not touch audio: browsers need a real gesture.
    expect(audioMocks.unlockAudio).not.toHaveBeenCalled();
    expect(speechMocks.primeSpeech).not.toHaveBeenCalled();

    await user.click(screen.getByRole('checkbox', { name: 'Sound effects' }));
    expect(audioMocks.unlockAudio).toHaveBeenCalledTimes(1);
    expect(speechMocks.primeSpeech).toHaveBeenCalledTimes(1);

    // Later gestures do not re-prime; the engine is already unlocked.
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(audioMocks.unlockAudio).toHaveBeenCalledTimes(1);
    expect(speechMocks.primeSpeech).toHaveBeenCalledTimes(1);

    // Manual pronunciation still speaks after the first gesture.
    await user.click(screen.getByRole('button', { name: 'Play pronunciation' }));
    expect(speechMocks.speakWord).toHaveBeenCalledTimes(1);
    expect(speechMocks.speakWord).toHaveBeenLastCalledWith(expect.stringMatching(/\S/));
  });

  it('auto-speaks only the en-zh prompts in a mixed round and keeps all modes answerable', async () => {
    const { api, user } = setup('/test/topics/topic-14/mixed?count=all', {
      user: makeUser({ autoPlayAudio: true }),
    });

    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    expect(session.entryIds).toHaveLength(6);
    expect(screen.getByRole('checkbox', { name: 'Auto-play word audio' })).toBeChecked();

    let expectedSpoken = 0;
    let enZhQuestions = 0;
    for (let index = 0; index < session.entryIds.length; index += 1) {
      const entry = getGeneratedEntry(session.entryIds[index] ?? '');
      expect(screen.getByText(`Question ${index + 1} of 6`)).toBeInTheDocument();
      const isEnZh = document.querySelector('.prompt-word') !== null;
      const isSpelling = screen.queryByLabelText('Your spelling answer') !== null;

      if (isEnZh) {
        expectedSpoken += 1;
        enZhQuestions += 1;
      }
      await waitFor(() => expect(speechMocks.speakWord).toHaveBeenCalledTimes(expectedSpoken));
      if (isEnZh) {
        expect(speechMocks.speakWord).toHaveBeenLastCalledWith(spokenForm(entry.term));
      }

      if (isEnZh) {
        await user.click(correctOptionFor(entry));
      } else if (isSpelling) {
        await user.type(screen.getByLabelText('Your spelling answer'), entry.term);
        await user.click(screen.getByRole('button', { name: 'Check answer' }));
      } else {
        await user.click(correctZhenOptionFor(entry));
      }
      expect(await screen.findByText('Correct!')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Next' }));
      if (index < session.entryIds.length - 1) {
        expect(await screen.findByText(`Question ${index + 2} of 6`)).toBeInTheDocument();
      }
    }

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Perfect round!' }),
    ).toBeInTheDocument();
    // Six mixed questions balance two of each mode: only the two en-zh prompts speak.
    expect(enZhQuestions).toBe(2);
    expect(expectedSpoken).toBe(2);
    expect(speechMocks.speakWord).toHaveBeenCalledTimes(2);
    expect(session.correct).toBe(6);
  });

  it('degrades gracefully when speech synthesis is unavailable', async () => {
    speechMocks.canSpeak.mockReturnValue(false);
    const { user } = setup('/test/units/unit-01/en-zh?count=10', {
      user: makeUser({ autoPlayAudio: true }),
    });

    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    expect(speechMocks.speakWord).not.toHaveBeenCalled();
    // The quiz keeps working with the manual controls.
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByText('Question 1 of 10')).toBeInTheDocument();
  });

  it('shows correct/wrong feedback as a floating status without a reserved slot or prompt meta', async () => {
    const { api, user } = setup('/test/units/unit-01/zh-en?count=10', { user: makeUser() });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();

    expect(document.querySelector('.feedback')).toBeNull();
    expect(document.querySelector('.feedback-slot')).toBeNull();
    expect(document.querySelector('.prompt-meta, .prompt-hint, .pos-tag')).toBeNull();
    const answers = screen.getByRole('group', { name: 'Answer choices' });

    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    await user.click(correctZhenOptionFor(getGeneratedEntry(session.entryIds[0] ?? '')));

    const feedback = await screen.findByRole('status');
    expect(feedback).toHaveTextContent('Correct!');
    expect(feedback).toHaveClass('feedback', 'feedback--correct');
    expect(document.querySelector('.feedback-slot')).toBeNull();
    expect(answers).toBeInTheDocument();
  });

  it('offers Shuffle on by default for a test and honors shuffle=0', async () => {
    const launcher = setup('/topics/topic-14', { user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Learning a Language' }),
    ).toBeInTheDocument();

    const shuffle = screen.getByRole('switch', { name: 'Shuffle words' });
    expect(shuffle).toBeChecked();
    const startLink = () =>
      screen
        .getAllByRole('link', { name: /Start test/ })
        .find((link) => link.getAttribute('href')?.startsWith('/test/topics/topic-14/'));
    expect(startLink()).toHaveAttribute('href', '/test/topics/topic-14/en-zh?count=10');

    await launcher.user.click(shuffle);
    expect(shuffle).not.toBeChecked();
    expect(startLink()).toHaveAttribute(
      'href',
      '/test/topics/topic-14/en-zh?count=10&shuffle=0',
    );
    launcher.unmount();

    const off = setup('/test/topics/topic-14/mixed?count=10&shuffle=0', { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const createCall = off.api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/sessions',
    );
    expect(createCall?.body).toMatchObject({
      scopeType: 'group',
      libraryId: 'topics',
      groupId: 'topic-14',
      mode: 'mixed',
      plannedCount: 10,
      shuffle: false,
    });
  });

  it('offers Shuffle for mistakes re-tests', async () => {
    const { user } = setup('/mistakes', {
      user: makeUser(),
      mistakes: ['units:unit-01:about'],
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mistakes' }),
    ).toBeInTheDocument();

    const shuffle = screen.getByRole('switch', { name: 'Shuffle words' });
    expect(shuffle).toBeChecked();
    await user.click(shuffle);
    expect(screen.getByRole('link', { name: /Re-test all mistakes/ })).toHaveAttribute(
      'href',
      '/test/mistakes/all/en-zh?shuffle=0',
    );
  });

  it('switches between the dark and light themes and remembers the choice', async () => {
    const first = setup('/', { user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' }),
    ).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('dark');

    await first.user.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(window.localStorage.getItem('ket-words:theme')).toBe('light');
    first.unmount();

    renderApp('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' }),
    ).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('light');
    await first.user.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('ket-words:theme')).toBe('dark');
  });

  it('mutes background chimes with the sound switch while word audio still plays', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10', {
      user: makeUser({ autoPlayAudio: true }),
    });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    await waitFor(() => expect(speechMocks.speakWord).toHaveBeenCalledTimes(1));

    const sound = screen.getByRole('checkbox', { name: 'Sound effects' });
    expect(sound).toBeChecked();
    await user.click(sound);
    expect(sound).not.toBeChecked();
    expect(window.localStorage.getItem('ket-words:background-sound')).toBe('0');

    await user.click(correctOptionFor(getGeneratedEntry(session.entryIds[0] ?? '')));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(audioMocks.playSuccessChime).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question 2 of 10')).toBeInTheDocument();
    await waitFor(() => expect(speechMocks.speakWord).toHaveBeenCalledTimes(2));

    await user.click(sound);
    expect(sound).toBeChecked();
    await user.click(correctOptionFor(getGeneratedEntry(session.entryIds[1] ?? '')));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(audioMocks.playSuccessChime).toHaveBeenCalledTimes(1);
  });

  it('shows the per-user daily progress curve with answered and correct totals', async () => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
    setup('/progress', {
      user: makeUser(),
      dailyStats: [
        { date: yesterday, answered: 5, correct: 4 },
        { date: today, answered: 7, correct: 6 },
      ],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Progress' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Daily progress' })).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: 'Daily progress for the last 30 days: 12 answers, 10 correct.',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('12 answers in 30 days')).toBeInTheDocument();
    expect(screen.queryByText(/No answers in the last 30 days yet/)).not.toBeInTheDocument();
  });

  it('grows an explore garland on every group card and blooms only fully learned groups', async () => {
    const entriesOf = (groupId: string) =>
      GENERATED_VOCAB.units.entries.filter((entry) => entry.groupId === groupId);
    const unit1 = entriesOf('unit-01');
    const unit2 = entriesOf('unit-02');
    const unit3 = entriesOf('unit-03');
    const unit4 = entriesOf('unit-04');
    expect(unit1.length).toBeGreaterThan(0);
    expect(unit2.length).toBeGreaterThan(1);
    expect(unit3.length).toBeGreaterThan(0);
    expect(unit4.length).toBeGreaterThan(0);

    // unit-01: every entry learned -> full bloom.
    const learned = Object.fromEntries(
      unit1.map((entry) => [entry.id, progressEntry(2, 2, 0, 2)]),
    );
    // unit-02: half the entries seen once -> partial garland, no bloom.
    const half = Math.floor(unit2.length / 2);
    const partial = Object.fromEntries(
      unit2.slice(0, half).map((entry) => [entry.id, progressEntry(1, 1, 0, 1)]),
    );
    // unit-04: every entry seen once, none learned -> complete loop, no bloom.
    const explored = Object.fromEntries(
      unit4.map((entry) => [entry.id, progressEntry(1, 1, 0, 1)]),
    );

    const { user } = setup('/units', {
      user: makeUser(),
      entries: { ...learned, ...partial, ...explored },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Unit Words' }),
    ).toBeInTheDocument();

    // Every group card (not just the ones with progress) carries a garland.
    const wraps = document.querySelectorAll('.group-card-wrap');
    expect(wraps).toHaveLength(GENERATED_VOCAB.units.groups.length);
    expect(document.querySelectorAll('.garden-garland')).toHaveLength(wraps.length);

    const fullCard = screen.getByRole('link', { name: /Unit 01.*Full bloom/ });
    expect(fullCard).toHaveClass('group-card', 'dash-card', 'is-full-bloom');
    const fullWrap = fullCard.closest('.group-card-wrap') as HTMLElement;
    expect(fullWrap).toHaveClass('is-full-bloom');
    expect(fullWrap).not.toHaveClass('is-sprouting');
    expect(fullWrap.querySelector('.group-card-bloom')).not.toBeNull();
    expect(fullWrap.querySelector('.group-card-sprout')).toBeNull();
    expect(fullWrap.querySelectorAll('.garden-garland__sprout')).toHaveLength(0);
    const fullGarland = fullWrap.querySelector('.garden-garland') as HTMLElement;
    expect(fullGarland).toHaveClass(
      'garden-garland',
      'garden-garland--complete',
      'garden-garland--full-bloom',
    );
    expect(fullGarland).not.toHaveClass('garden-garland--sprouting');
    expect(fullGarland).toHaveAttribute('role', 'progressbar');
    expect(fullGarland).toHaveAttribute('aria-valuenow', String(unit1.length));
    expect(fullGarland).toHaveAttribute('aria-valuemax', String(unit1.length));
    expect(fullGarland).toHaveAttribute(
      'aria-label',
      `Unit 01: ${unit1.length} of ${unit1.length} entries explored`,
    );
    expect(fullWrap.querySelectorAll('.garden-garland__leaf.is-grown')).toHaveLength(10);
    expect(fullWrap.querySelectorAll('.garden-garland__blossom')).toHaveLength(2);
    expect(within(fullCard).getByText(`${unit1.length} learned`)).toBeInTheDocument();
    expect(
      within(fullCard).getByText(`${unit1.length} of ${unit1.length} explored`),
    ).toBeInTheDocument();

    const partialCard = screen.getByRole('link', { name: /Unit 02/ });
    const partialWrap = partialCard.closest('.group-card-wrap') as HTMLElement;
    expect(partialWrap).not.toHaveClass('is-full-bloom');
    expect(partialWrap.querySelector('.group-card-bloom')).toBeNull();
    const partialGarland = partialWrap.querySelector('.garden-garland') as HTMLElement;
    expect(partialGarland).toHaveClass('garden-garland--growing');
    expect(partialGarland).toHaveAttribute('aria-valuenow', String(half));
    expect(partialGarland).toHaveAttribute('aria-valuemax', String(unit2.length));
    expect(partialGarland).toHaveAttribute(
      'aria-label',
      `Unit 02: ${half} of ${unit2.length} entries explored`,
    );
    const expectedPercent = Math.round((half / unit2.length) * 1000) / 10;
    expect(partialGarland.style.getPropertyValue('--garden-progress')).toBe(
      String(expectedPercent),
    );
    const grownLeaves = partialWrap.querySelectorAll('.garden-garland__leaf.is-grown').length;
    expect(grownLeaves).toBeGreaterThan(0);
    expect(grownLeaves).toBeLessThan(10);
    expect(partialWrap.querySelectorAll('.garden-garland__blossom')).toHaveLength(0);
    expect(within(partialCard).getByText('0 learned')).toBeInTheDocument();
    expect(
      within(partialCard).getByText(`${half} of ${unit2.length} explored`),
    ).toBeInTheDocument();

    // 0% explored: quiet dormant track, no leaves, no bloom.
    const untouchedCard = screen.getByRole('link', { name: /Unit 03/ });
    const untouchedWrap = untouchedCard.closest('.group-card-wrap') as HTMLElement;
    expect(untouchedWrap).not.toHaveClass('is-full-bloom');
    expect(untouchedWrap.querySelector('.group-card-bloom')).toBeNull();
    const untouchedGarland = untouchedWrap.querySelector('.garden-garland') as HTMLElement;
    expect(untouchedGarland).toHaveClass('garden-garland--dormant');
    expect(untouchedGarland).toHaveAttribute('aria-valuenow', '0');
    expect(untouchedGarland).toHaveAttribute(
      'aria-label',
      `Unit 03: 0 of ${unit3.length} entries explored`,
    );
    expect(untouchedWrap.querySelectorAll('.garden-garland__leaf.is-grown')).toHaveLength(0);

    // 100% explored is not enough for full bloom until every entry is learned:
    // the card enters the intermediate sprouting stage.
    const exploredCard = screen.getByRole('link', { name: /Unit 04/ });
    expect(exploredCard).toHaveAttribute(
      'aria-label',
      expect.stringContaining('Sprouting: every entry explored, not all learned yet'),
    );
    const exploredWrap = exploredCard.closest('.group-card-wrap') as HTMLElement;
    expect(exploredWrap).not.toHaveClass('is-full-bloom');
    expect(exploredWrap).toHaveClass('is-sprouting');
    expect(exploredWrap).toHaveAttribute('data-garden-stage', 'sprouting');
    expect(exploredWrap.querySelector('.group-card-bloom')).toBeNull();
    expect(exploredWrap.querySelector('.group-card-sprout')).not.toBeNull();
    expect(exploredCard).toHaveClass('is-sprouting');
    const exploredGarland = exploredWrap.querySelector('.garden-garland') as HTMLElement;
    expect(exploredGarland).toHaveClass(
      'garden-garland--complete',
      'garden-garland--sprouting',
    );
    expect(exploredGarland).not.toHaveClass('garden-garland--full-bloom');
    // Small blossoms belong to full bloom only; the sprouting stage gets shoots.
    expect(exploredWrap.querySelectorAll('.garden-garland__blossom')).toHaveLength(0);
    expect(exploredWrap.querySelectorAll('.garden-garland__sprout')).toHaveLength(4);
    expect(within(exploredCard).getByText('0 learned')).toBeInTheDocument();
    expect(
      within(exploredCard).getByText(`${unit4.length} of ${unit4.length} explored`),
    ).toBeInTheDocument();

    // A partially explored card neither sprouts nor blooms.
    expect(partialWrap).not.toHaveClass('is-sprouting');
    expect(partialWrap.querySelector('.group-card-sprout')).toBeNull();
    expect(partialWrap.querySelectorAll('.garden-garland__sprout')).toHaveLength(0);

    // Bilingual labels and aria text follow a live language switch.
    await user.click(screen.getByRole('button', { name: '中文' }));
    const chineseCard = await screen.findByRole('link', { name: /Unit 01.*满园花开/ });
    expect(within(chineseCard).getByText(`已学会 ${unit1.length} 个`)).toBeInTheDocument();
    const chineseGarland = chineseCard
      .closest('.group-card-wrap')
      ?.querySelector('.garden-garland') as HTMLElement;
    expect(chineseGarland).toHaveAttribute(
      'aria-label',
      `Unit 01：已探索 ${unit1.length} / ${unit1.length} 个词条`,
    );
  });

  it('celebrates the 10-answer combo once per round and never re-triggers on revisit or language switch', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10&shuffle=0', {
      user: makeUser(),
    });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const entryAt = (index: number) => getGeneratedEntry(session.entryIds[index] ?? '');
    const next = () => screen.getByRole('button', { name: 'Next' });

    for (let index = 0; index < 9; index += 1) {
      await user.click(correctOptionFor(entryAt(index)));
      await waitFor(() => expect(document.querySelector('.feedback')).toHaveTextContent('Correct!'));
      expect(document.querySelector('.combo-celebration')).toBeNull();
      await user.click(next());
      expect(await screen.findByText(`Question ${index + 2} of 10`)).toBeInTheDocument();
    }

    await user.click(correctOptionFor(entryAt(9)));
    expect(await screen.findByText('10 in a row!')).toBeInTheDocument();
    const celebration = document.querySelector('.combo-celebration') as HTMLElement;
    expect(celebration).toHaveAttribute('role', 'status');
    expect(celebration).toHaveAttribute('aria-live', 'polite');
    expect(celebration).toHaveAttribute('aria-label', 'Combo milestone: 10 correct answers in a row');
    expect(within(celebration).getByText('10 correct answers in a row. Keep blooming!')).toBeInTheDocument();
    expect(celebration.querySelectorAll('.combo-petal')).toHaveLength(14);
    expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(1);

    // Previous dismisses the ribbon; returning to the answered question (and
    // switching language there) must not re-trigger it.
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Question 9 of 10')).toBeInTheDocument();
    expect(document.querySelector('.combo-celebration')).toBeNull();
    await user.click(next());
    expect(await screen.findByText('Question 10 of 10')).toBeInTheDocument();
    expect(document.querySelector('.combo-celebration')).toBeNull();
    await user.click(screen.getByRole('button', { name: '中文' }));
    expect(document.querySelector('.combo-celebration')).toBeNull();
    expect(screen.getByText('回答正确！')).toBeInTheDocument();
    expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(1);
  });

  it('keeps the 10-answer combo celebration silent when Sound effects are off', async () => {
    window.localStorage.setItem('ket-words:background-sound', '0');
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10&shuffle=0', {
      user: makeUser(),
    });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Sound effects' })).not.toBeChecked();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');

    for (let index = 0; index < 10; index += 1) {
      await user.click(correctOptionFor(getGeneratedEntry(session.entryIds[index] ?? '')));
      await waitFor(() => expect(document.querySelector('.feedback')).toHaveTextContent('Correct!'));
      if (index < 9) {
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(await screen.findByText(`Question ${index + 2} of 10`)).toBeInTheDocument();
      }
    }

    expect(await screen.findByText('10 in a row!')).toBeInTheDocument();
    expect(document.querySelector('.combo-celebration')).not.toBeNull();
    expect(audioMocks.playSuccessChime).not.toHaveBeenCalled();
    expect(audioMocks.playComboApplause).not.toHaveBeenCalled();
  });

  it('celebrates every 10th consecutive correct answer once per milestone', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=20&shuffle=0', {
      user: makeUser(),
    });
    expect(await screen.findByText('Question 1 of 20')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const entryAt = (index: number) => getGeneratedEntry(session.entryIds[index] ?? '');
    const next = () => screen.getByRole('button', { name: 'Next' });

    for (let index = 0; index < 20; index += 1) {
      await user.click(correctOptionFor(entryAt(index)));
      await waitFor(() => expect(document.querySelector('.feedback')).toHaveTextContent('Correct!'));
      expect(screen.getByText(`x${index + 1}`)).toBeInTheDocument();

      if (index === 9) {
        expect(await screen.findByText('10 in a row!')).toBeInTheDocument();
        const celebration = document.querySelector('.combo-celebration') as HTMLElement;
        expect(celebration).toHaveAttribute(
          'aria-label',
          'Combo milestone: 10 correct answers in a row',
        );
        expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(1);
      } else if (index === 19) {
        expect(await screen.findByText('20 in a row!')).toBeInTheDocument();
        const celebration = document.querySelector('.combo-celebration') as HTMLElement;
        expect(celebration).toHaveAttribute(
          'aria-label',
          'Combo milestone: 20 correct answers in a row',
        );
        expect(within(celebration).getByText('20 correct answers in a row. Keep blooming!')).toBeInTheDocument();
        expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(2);
      } else {
        expect(document.querySelector('.combo-celebration')).toBeNull();
        if (index < 9) {
          expect(audioMocks.playComboApplause).not.toHaveBeenCalled();
        } else {
          // Still only the 10-combo milestone has sounded so far.
          expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(1);
        }
      }

      if (index < 19) {
        await user.click(next());
        expect(await screen.findByText(`Question ${index + 2} of 20`)).toBeInTheDocument();
      }
    }

    // NEXT stays usable during the 20-combo celebration and finishes the round.
    await user.click(next());
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Perfect round!' }),
    ).toBeInTheDocument();
    expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(2);
  });

  it('lets a new streak after a wrong answer celebrate 10 again', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=20&shuffle=0', {
      user: makeUser(),
    });
    expect(await screen.findByText('Question 1 of 20')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const entryAt = (index: number) => getGeneratedEntry(session.entryIds[index] ?? '');

    for (let index = 0; index < 20; index += 1) {
      const entry = entryAt(index);
      if (index === 9) {
        // The 10th answer is wrong: the 9-answer run resets and never reaches 10.
        await user.click(wrongOptionFor(entry));
        expect(await screen.findByText('Not quite.')).toBeInTheDocument();
        expect(screen.queryByText('10 in a row!')).not.toBeInTheDocument();
        expect(screen.getByText('x0')).toBeInTheDocument();
        expect(audioMocks.playComboApplause).not.toHaveBeenCalled();
        await user.click(screen.getByRole('button', { name: 'OK' }));
      } else {
        await user.click(correctOptionFor(entry));
        await waitFor(() => expect(document.querySelector('.feedback')).toHaveTextContent('Correct!'));
        if (index === 19) {
          // Questions 11-20 form a fresh 10-answer streak: it celebrates again.
          expect(await screen.findByText('10 in a row!')).toBeInTheDocument();
          expect(screen.getByText('x10')).toBeInTheDocument();
          expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(1);
        } else {
          expect(document.querySelector('.combo-celebration')).toBeNull();
          expect(audioMocks.playComboApplause).not.toHaveBeenCalled();
        }
        await user.click(screen.getByRole('button', { name: 'Next' }));
      }
      if (index < 19) {
        expect(await screen.findByText(`Question ${index + 2} of 20`)).toBeInTheDocument();
      }
    }

    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(1);
  });

  it('holds auto-advance for 1600ms when a milestone celebration is showing', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=20&shuffle=0', {
      user: makeUser(),
    });
    expect(await screen.findByText('Question 1 of 20')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const entryAt = (index: number) => getGeneratedEntry(session.entryIds[index] ?? '');
    const next = () => screen.getByRole('button', { name: 'Next' });

    for (let index = 0; index < 9; index += 1) {
      await user.click(correctOptionFor(entryAt(index)));
      await waitFor(() => expect(document.querySelector('.feedback')).toHaveTextContent('Correct!'));
      await user.click(next());
      expect(await screen.findByText(`Question ${index + 2} of 20`)).toBeInTheDocument();
    }

    const started = Date.now();
    await user.click(correctOptionFor(entryAt(9)));
    expect(await screen.findByText('10 in a row!')).toBeInTheDocument();
    expect(
      await screen.findByText('Question 11 of 20', undefined, { timeout: 4000 }),
    ).toBeInTheDocument();
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThanOrEqual(1500);
    expect(elapsed).toBeLessThan(4000);
    expect(document.querySelector('.combo-celebration')).toBeNull();
  });
});
