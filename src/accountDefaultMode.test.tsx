import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';
import { AuthProvider } from './context/AuthContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { LANGUAGE_STORAGE_KEY, I18nProvider } from './i18n/I18nContext';
import type { User } from './lib/api';
import { DEFAULT_TEST_MODE, normalizeDefaultMode } from './lib/modes';
import { capitalizeEnglishInitial } from './lib/displayName';
import {
  MockApi,
  makeAccount,
  makeUser,
  type ApiCall,
  type MockApiOptions,
} from './test/mockApi';
import { SESSION_MODES } from './types';
import type { SessionMode } from './types';

const MODE_NAMES: Record<SessionMode, string> = {
  'en-zh': 'Meaning match',
  'zh-en': 'Word recall',
  spelling: 'Spelling',
  mixed: 'Mixed challenge',
};

const MODES: readonly SessionMode[] = SESSION_MODES;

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
  const mockApi = new MockApi(options);
  mockApi.install();
  return { mockApi, ...renderApp(path) };
}

function settingsCalls(mockApi: MockApi): ApiCall[] {
  return mockApi.calls.filter(
    (call) => call.method === 'PATCH' && call.path === '/api/auth/settings',
  );
}

function topbarStartLink(): HTMLElement {
  const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
  return within(nav).getByRole('link', { name: 'Start test' });
}

function launcherStartLink(): HTMLElement {
  const link = screen.getAllByRole('link', { name: /Start test/ }).at(-1);
  if (!link) throw new Error('Start test link missing');
  return link;
}

function modeButton(modeName: string): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(`^${modeName}`) });
}

async function openAccountMenu(
  user: ReturnType<typeof userEvent.setup>,
  username = 'alice',
) {
  await user.click(
    screen.getByRole('button', { name: `Account menu: ${capitalizeEnglishInitial(username)}` }),
  );
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = 'en';
  document.documentElement.dataset.theme = 'dark';
});

describe('default test mode helpers', () => {
  it('accepts each valid mode and falls back to en-zh for missing or invalid values', () => {
    expect(DEFAULT_TEST_MODE).toBe('en-zh');
    for (const mode of SESSION_MODES) {
      expect(normalizeDefaultMode(mode)).toBe(mode);
    }
    expect(normalizeDefaultMode(undefined)).toBe('en-zh');
    expect(normalizeDefaultMode(null)).toBe('en-zh');
    expect(normalizeDefaultMode('')).toBe('en-zh');
    expect(normalizeDefaultMode('MIXED')).toBe('en-zh');
    expect(normalizeDefaultMode(' mixed ')).toBe('en-zh');
    expect(normalizeDefaultMode('bogus')).toBe('en-zh');
    expect(normalizeDefaultMode(42)).toBe('en-zh');
  });
});

describe('account default test mode', () => {
  it('starts a newly registered account on en-zh with four labelled options', async () => {
    const { mockApi, user } = setup('/', { accounts: [makeAccount()] });
    await screen.findByRole('heading', { level: 1, name: 'Welcome back.' });

    await user.click(screen.getByRole('link', { name: 'Create an account' }));
    await screen.findByRole('heading', { level: 1, name: 'Create your account.' });
    await user.type(screen.getByLabelText('Username'), 'new_learner');
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' });

    expect(topbarStartLink()).toHaveAttribute('href', '/test/libraries/all/en-zh?count=10');
    await openAccountMenu(user, 'new_learner');
    const select = screen.getByLabelText('Default test mode');
    expect(select).toHaveValue('en-zh');
    expect(select).toBeEnabled();
    expect(select).toHaveAccessibleDescription(
      'Preselected in test launchers; you can still change the mode for each test.',
    );
    const options = within(select).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'Meaning match',
      'Word recall',
      'Spelling',
      'Mixed challenge',
    ]);
    expect(options.map((option) => (option as HTMLOptionElement).value)).toEqual([
      ...SESSION_MODES,
    ]);
    expect(mockApi.currentUser).toMatchObject({
      username: 'new_learner',
      defaultMode: 'en-zh',
    });
    expect(settingsCalls(mockApi)).toHaveLength(0);
  });

  it('falls back to en-zh when a legacy server omits defaultMode', async () => {
    const { defaultMode: _legacyMissing, ...legacy } = makeUser();
    const { mockApi, user } = setup('/', { user: legacy as unknown as User });
    await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' });

    expect(topbarStartLink()).toHaveAttribute('href', '/test/libraries/all/en-zh?count=10');
    await openAccountMenu(user);
    const select = screen.getByLabelText('Default test mode');
    expect(select).toHaveValue('en-zh');

    await user.selectOptions(select, 'zh-en');
    await waitFor(() => expect(settingsCalls(mockApi)).toHaveLength(1));
    expect(settingsCalls(mockApi)[0]?.body).toEqual({ defaultMode: 'zh-en' });
    await waitFor(() => expect(select).toHaveValue('zh-en'));
  });

  it.each(MODES)(
    'uses existing account default %s in the Start test link, library/group launchers and mistakes re-test',
    async (mode) => {
      const view = setup('/units', {
        user: makeUser({ defaultMode: mode }),
        mistakes: ['units:unit-01:about'],
      });
      await screen.findByRole('heading', { level: 1, name: 'Unit Words' });

      expect(topbarStartLink()).toHaveAttribute(
        'href',
        `/test/libraries/all/${mode}?count=10`,
      );
      // The whole-library builder now lives on its own setup page.
      expect(screen.getByRole('link', { name: 'Quick test' })).toHaveAttribute(
        'href',
        '/quick-test/units',
      );
      expect(document.querySelector('.launcher')).toBeNull();
      await openAccountMenu(view.user);
      expect(screen.getByLabelText('Default test mode')).toHaveValue(mode);
      view.unmount();

      const quickTest = renderApp('/quick-test/units');
      await screen.findByRole('heading', { level: 1, name: 'Quick test · Unit Words' });
      expect(modeButton(MODE_NAMES[mode])).toHaveAttribute('aria-pressed', 'true');
      expect(launcherStartLink()).toHaveAttribute(
        'href',
        `/test/units/all/${mode}?count=10`,
      );
      quickTest.unmount();

      const group = renderApp('/topics/topic-14');
      await screen.findByRole('heading', { level: 1, name: 'Learning a Language' });
      expect(topbarStartLink()).toHaveAttribute(
        'href',
        `/test/libraries/all/${mode}?count=10`,
      );
      expect(modeButton(MODE_NAMES[mode])).toHaveAttribute('aria-pressed', 'true');
      expect(launcherStartLink()).toHaveAttribute(
        'href',
        `/test/topics/topic-14/${mode}?count=10`,
      );
      group.unmount();

      const mistakes = renderApp('/mistakes');
      await screen.findByRole('heading', { level: 1, name: 'Mistakes' });
      expect(modeButton(MODE_NAMES[mode])).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('link', { name: /Re-test all mistakes/ })).toHaveAttribute(
        'href',
        `/test/mistakes/all/${mode}`,
      );
      expect(topbarStartLink()).toHaveAttribute(
        'href',
        `/test/libraries/all/${mode}?count=10`,
      );
      mistakes.unmount();
    },
  );

  it('saves a new default mode from the account menu and updates launchers immediately', async () => {
    const { mockApi, user } = setup('/quick-test/units', {
      user: makeUser({ defaultMode: 'en-zh' }),
    });
    await screen.findByRole('heading', { level: 1, name: 'Quick test · Unit Words' });
    await openAccountMenu(user);
    const select = screen.getByLabelText('Default test mode');
    expect(select).toHaveValue('en-zh');

    await user.selectOptions(select, 'zh-en');
    await waitFor(() => expect(settingsCalls(mockApi)).toHaveLength(1));
    expect(settingsCalls(mockApi)[0]?.body).toEqual({ defaultMode: 'zh-en' });
    await waitFor(() => expect(select).toHaveValue('zh-en'));
    expect(select).toBeEnabled();
    expect(mockApi.currentUser?.defaultMode).toBe('zh-en');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(topbarStartLink()).toHaveAttribute('href', '/test/libraries/all/zh-en?count=10');
    expect(launcherStartLink()).toHaveAttribute('href', '/test/units/all/zh-en?count=10');
    expect(modeButton('Word recall')).toHaveAttribute('aria-pressed', 'true');
    expect(modeButton('Meaning match')).toHaveAttribute('aria-pressed', 'false');

    // Still overridable for the current test without touching the account default.
    await user.click(modeButton('Mixed challenge'));
    expect(launcherStartLink()).toHaveAttribute('href', '/test/units/all/mixed?count=10');
    expect(topbarStartLink()).toHaveAttribute('href', '/test/libraries/all/zh-en?count=10');
    expect(settingsCalls(mockApi)).toHaveLength(1);

    await openAccountMenu(user);
    expect(screen.getByLabelText('Default test mode')).toHaveValue('zh-en');
  });

  it('keeps the saved default mode after a reload and a fresh login', async () => {
    const first = setup('/units', {
      user: makeUser({ defaultMode: 'en-zh' }),
      accounts: [makeAccount()],
    });
    await screen.findByRole('heading', { level: 1, name: 'Unit Words' });
    await openAccountMenu(first.user);
    await first.user.selectOptions(
      screen.getByLabelText('Default test mode'),
      'spelling',
    );
    await waitFor(() => expect(settingsCalls(first.mockApi)).toHaveLength(1));
    await waitFor(() =>
      expect(screen.getByLabelText('Default test mode')).toHaveValue('spelling'),
    );
    expect(first.mockApi.currentUser?.defaultMode).toBe('spelling');
    first.unmount();

    // Reload against the same persisted server state (the launcher page).
    const second = renderApp('/quick-test/units');
    await screen.findByRole('heading', { level: 1, name: 'Quick test · Unit Words' });
    expect(topbarStartLink()).toHaveAttribute('href', '/test/libraries/all/spelling?count=10');
    expect(modeButton('Spelling')).toHaveAttribute('aria-pressed', 'true');
    await openAccountMenu(second.user);
    expect(screen.getByLabelText('Default test mode')).toHaveValue('spelling');

    // Sign out and sign back in with the same account.
    await second.user.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByRole('heading', { level: 1, name: 'Welcome back.' });
    await second.user.type(screen.getByLabelText('Username or email'), 'alice');
    await second.user.type(screen.getByLabelText('Password'), 'password123');
    await second.user.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('heading', { level: 1, name: 'Quick test · Unit Words' });

    expect(topbarStartLink()).toHaveAttribute('href', '/test/libraries/all/spelling?count=10');
    expect(modeButton('Spelling')).toHaveAttribute('aria-pressed', 'true');
    await openAccountMenu(second.user);
    expect(screen.getByLabelText('Default test mode')).toHaveValue('spelling');
    expect(settingsCalls(first.mockApi)).toHaveLength(1);
  });

  it('keeps the previous mode when saving fails and retries cleanly', async () => {
    const { mockApi, user } = setup('/quick-test/units', {
      user: makeUser({ defaultMode: 'en-zh' }),
    });
    await screen.findByRole('heading', { level: 1, name: 'Quick test · Unit Words' });
    await openAccountMenu(user);
    const select = screen.getByLabelText('Default test mode');

    mockApi.queueFailure({
      method: 'PATCH',
      pathPrefix: '/api/auth/settings',
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Settings failed.',
    });
    await user.selectOptions(select, 'zh-en');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The server ran into a problem. Please try again.',
    );
    await waitFor(() => expect(select).toHaveValue('en-zh'));
    expect(select).toBeEnabled();
    expect(mockApi.currentUser?.defaultMode).toBe('en-zh');
    expect(topbarStartLink()).toHaveAttribute('href', '/test/libraries/all/en-zh?count=10');
    expect(launcherStartLink()).toHaveAttribute('href', '/test/units/all/en-zh?count=10');
    expect(modeButton('Meaning match')).toHaveAttribute('aria-pressed', 'true');
    expect(settingsCalls(mockApi)).toHaveLength(1);

    await user.selectOptions(select, 'zh-en');
    await waitFor(() => expect(settingsCalls(mockApi)).toHaveLength(2));
    expect(settingsCalls(mockApi)[1]?.body).toEqual({ defaultMode: 'zh-en' });
    await waitFor(() => expect(select).toHaveValue('zh-en'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(launcherStartLink()).toHaveAttribute('href', '/test/units/all/zh-en?count=10');
  });

  it('expires the session when saving the default mode answers 401', async () => {
    const { mockApi, user } = setup('/units', {
      user: makeUser({ defaultMode: 'en-zh' }),
    });
    await screen.findByRole('heading', { level: 1, name: 'Unit Words' });
    await openAccountMenu(user);
    mockApi.queueFailure({
      method: 'PATCH',
      pathPrefix: '/api/auth/settings',
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Authentication required.',
    });

    await user.selectOptions(screen.getByLabelText('Default test mode'), 'mixed');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back.' }),
    ).toBeInTheDocument();
    expect(settingsCalls(mockApi)).toHaveLength(1);
    expect(mockApi.currentUser?.defaultMode).toBe('en-zh');
  });

  it('disables the default-mode select and other account controls while saving', async () => {
    const mockApi = new MockApi({ user: makeUser({ defaultMode: 'en-zh' }) });
    mockApi.install();
    const baseFetch = globalThis.fetch;
    let releasePatch: (() => void) | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) === '/api/auth/settings' && init?.method === 'PATCH') {
          return new Promise<Response>((resolve) => {
            releasePatch = () => {
              void baseFetch(input, init).then(resolve);
            };
          });
        }
        return baseFetch(input, init);
      }),
    );

    const { user } = renderApp('/units');
    await screen.findByRole('heading', { level: 1, name: 'Unit Words' });
    await openAccountMenu(user);
    const select = screen.getByLabelText('Default test mode');
    const autoPlay = screen.getByRole('checkbox', { name: /Auto-play audio/i });
    const signOut = screen.getByRole('button', { name: 'Sign out' });

    await user.selectOptions(select, 'zh-en');
    await waitFor(() => expect(releasePatch).toBeDefined());
    expect(releasePatch).toBeDefined();
    expect(select).toBeDisabled();
    expect(autoPlay).toBeDisabled();
    expect(signOut).toBeDisabled();
    expect(select).toHaveValue('en-zh');

    releasePatch?.();
    await waitFor(() => expect(select).toBeEnabled());
    await waitFor(() => expect(select).toHaveValue('zh-en'));
    await waitFor(() => expect(autoPlay).toBeEnabled());
    expect(signOut).toBeEnabled();
    expect(settingsCalls(mockApi)).toHaveLength(1);
    expect(settingsCalls(mockApi)[0]?.body).toEqual({ defaultMode: 'zh-en' });
  });

  it('translates the default-mode select and keeps the same behavior in Chinese', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const { mockApi, user } = setup('/quick-test/units', {
      user: makeUser({ defaultMode: 'en-zh' }),
    });
    await screen.findByRole('heading', { level: 1, name: '快速测试 · 单元词汇' });
    await user.click(screen.getByRole('button', { name: '账户菜单：Alice' }));

    const select = screen.getByLabelText('默认测试模式');
    expect(
      screen.getByText('测试启动器会默认选中此题型，每次测试前仍可更改。'),
    ).toBeInTheDocument();
    expect(select).toHaveValue('en-zh');
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual([
      '英译中',
      '中译英',
      '拼写',
      '混合挑战',
    ]);
    expect(select).toHaveAccessibleDescription(
      '测试启动器会默认选中此题型，每次测试前仍可更改。',
    );

    await user.selectOptions(select, 'spelling');
    await waitFor(() => expect(settingsCalls(mockApi)).toHaveLength(1));
    expect(settingsCalls(mockApi)[0]?.body).toEqual({ defaultMode: 'spelling' });
    await waitFor(() => expect(select).toHaveValue('spelling'));
    const topbar = screen.getByRole('navigation', { name: '主导航' });
    expect(within(topbar).getByRole('link', { name: '开始测试' })).toHaveAttribute(
      'href',
      '/test/libraries/all/spelling?count=10',
    );
    expect(screen.getByRole('button', { name: /^拼写/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    mockApi.queueFailure({
      method: 'PATCH',
      pathPrefix: '/api/auth/settings',
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Settings failed.',
    });
    await user.selectOptions(select, 'mixed');
    expect(await screen.findByRole('alert')).toHaveTextContent('服务器出现问题，请重试。');
    await waitFor(() => expect(select).toHaveValue('spelling'));
    expect(settingsCalls(mockApi)).toHaveLength(2);
    expect(settingsCalls(mockApi)[1]?.body).toEqual({ defaultMode: 'mixed' });
  });

  it('does not PATCH when the same default mode is selected again', async () => {
    const { mockApi, user } = setup('/units', {
      user: makeUser({ defaultMode: 'en-zh' }),
    });
    await screen.findByRole('heading', { level: 1, name: 'Unit Words' });
    await openAccountMenu(user);
    const select = screen.getByLabelText('Default test mode');
    await user.selectOptions(select, 'en-zh');
    expect(settingsCalls(mockApi)).toHaveLength(0);
    expect(select).toHaveValue('en-zh');
    expect(mockApi.currentUser?.defaultMode).toBe('en-zh');
  });
});