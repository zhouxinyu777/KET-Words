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
import type { BankModeStats, Entry, SessionRecord } from './types';

const speechMocks = vi.hoisted(() => ({
  canSpeak: vi.fn(() => true),
  speakWord: vi.fn(),
}));

const audioMocks = vi.hoisted(() => ({
  playSuccessChime: vi.fn(() => 'played' as const),
}));

vi.mock('./lib/speech', () => ({
  canSpeak: speechMocks.canSpeak,
  speakWord: speechMocks.speakWord,
}));

vi.mock('./lib/audio', () => ({
  playSuccessChime: audioMocks.playSuccessChime,
}));

beforeEach(() => {
  speechMocks.canSpeak.mockReturnValue(true);
  speechMocks.speakWord.mockClear();
  audioMocks.playSuccessChime.mockClear();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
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
    expect(screen.getByRole('button', { name: 'Account menu: alice' })).toBeInTheDocument();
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

    await user.click(screen.getByRole('button', { name: 'Account menu: new_learner' }));
    expect(screen.getByRole('checkbox', { name: /Auto-play audio/i })).not.toBeChecked();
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
    expect(screen.getByRole('button', { name: 'Account menu: alice' })).toBeInTheDocument();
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

      const feedback = await screen.findByRole('status');
      expect(feedback).toHaveTextContent('Correct!');
      expect(screen.getByText(`x${index + 1}`)).toBeInTheDocument();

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
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText(/Use 3–32 characters/)).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Use a password of 8–72 characters.')).toBeInTheDocument();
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
    await user.click(screen.getByRole('button', { name: 'Account menu: alice' }));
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
    await user.click(screen.getByRole('button', { name: 'Account menu: alice' }));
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

  it('offers All for group scopes, runs every entry, and keeps whole-library tests at 10/20', async () => {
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
      '10',
      '20',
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

    const library = renderApp('/units');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Unit Words' }),
    ).toBeInTheDocument();
    const libraryCounts = screen.getByRole('group', { name: 'Number of questions' });
    expect(within(libraryCounts).getAllByRole('button').map((button) => button.textContent)).toEqual([
      '10',
      '20',
    ]);
    expect(within(libraryCounts).queryByRole('button', { name: 'All' })).not.toBeInTheDocument();
    await library.user.click(within(libraryCounts).getByRole('button', { name: '20' }));
    // Both the topbar and the launcher link to a units test; the launcher is the last one.
    expect(
      screen
        .getAllByRole('link', { name: /Start test/ })
        .filter((link) => link.getAttribute('href')?.startsWith('/test/units/all/'))
        .at(-1),
    ).toHaveAttribute('href', '/test/units/all/en-zh?count=20');
    library.unmount();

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

    const sound = screen.getByRole('checkbox', { name: 'Background sounds' });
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
});
