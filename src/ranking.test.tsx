import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';
import { RankingCard } from './components/RankingCard';
import { AuthProvider } from './context/AuthContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { ProgressProvider, useProgress } from './context/ProgressContext';
import { I18nProvider, LANGUAGE_STORAGE_KEY } from './i18n/I18nContext';
import { MockApi, makeUser, progressEntry, type MockApiOptions } from './test/mockApi';

const RANKING_TABLE = 'Learners ranked by learned and learning words across all libraries';
const RANKING_TABLE_ZH = '所有词库中按已学会和学习中词条数排列的学习者排行榜';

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

function rankingCalls(api: MockApi) {
  return api.calls.filter((call) => call.method === 'GET' && call.path === '/api/ranking');
}

function focusPanel(): HTMLElement {
  const panel = document.querySelector('.ranking-focus');
  if (!(panel instanceof HTMLElement)) throw new Error('Ranking focus panel missing');
  return panel;
}

function rankingTable(name = RANKING_TABLE): HTMLElement {
  return screen.getByRole('table', { name });
}

function rowFor(username: string, scope: HTMLElement = rankingTable()): HTMLElement {
  const row = within(scope).getByText(username).closest('tr');
  if (!(row instanceof HTMLElement)) throw new Error(`No ranking row for ${username}`);
  return row;
}

function cellTexts(row: HTMLElement): string[] {
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent ?? '');
}

/** Alice: 2 learned, 1 learning. Seeds: Bob 5/0, Carol 3/1, Dave 2/3. Guest 0/0. */
const BASE_OPTIONS: MockApiOptions = {
  user: makeUser(),
  entries: {
    'units:unit-01:able': progressEntry(2, 2, 0, 2),
    'units:unit-01:about': progressEntry(2, 2, 0, 2),
    'topics:topic-01:apple': progressEntry(1, 1, 0, 1),
  },
  ranking: [
    { username: 'bob', learned: 5, learning: 0 },
    { username: 'carol', learned: 3, learning: 1 },
    { username: 'dave', learned: 2, learning: 3 },
  ],
};

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = 'en';
  document.documentElement.dataset.theme = 'dark';
});

describe('Progress ranking card', () => {
  it('shows a loading state while GET /api/ranking is pending, then the ranking', async () => {
    const api = new MockApi(BASE_OPTIONS);
    api.install();
    const baseFetch = globalThis.fetch;
    let releaseRanking: (() => void) | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) === '/api/ranking') {
          return new Promise<Response>((resolve) => {
            releaseRanking = () => {
              void baseFetch(input, init).then(resolve);
            };
          });
        }
        return baseFetch(input, init);
      }),
    );

    renderApp('/progress');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Progress' }),
    ).toBeInTheDocument();
    const loading = await screen.findByText('Loading the ranking…');
    expect(loading.closest('[role="status"]')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Ranking' })).toBeInTheDocument();
    expect(screen.queryByText('Your rank')).not.toBeInTheDocument();

    await waitFor(() => expect(releaseRanking).toBeDefined());
    releaseRanking?.();
    expect(await screen.findByText('Your rank')).toBeInTheDocument();
    expect(screen.getByText('5 learners')).toBeInTheDocument();
    expect(screen.queryByText('Loading the ranking…')).not.toBeInTheDocument();
    expect(rankingCalls(api)).toHaveLength(1);
  });

  it('shows a localized error with retry and recovers', async () => {
    const { api, user } = setup('/progress', {
      ...BASE_OPTIONS,
      failure: {
        method: 'GET',
        pathPrefix: '/api/ranking',
        status: 500,
        code: 'INTERNAL_ERROR',
        message: 'Ranking failed.',
      },
    });
    await screen.findByRole('heading', { level: 1, name: 'Progress' });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("We couldn't load the ranking.");
    expect(alert).toHaveTextContent('The server ran into a problem. Please try again.');
    expect(within(alert).queryByRole('table')).not.toBeInTheDocument();

    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Your rank')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(rankingCalls(api)).toHaveLength(2);
  });

  it('shows the current rank, top ten, counts, highlighted row, and capitalized usernames', async () => {
    const { user } = setup('/progress', BASE_OPTIONS);
    await screen.findByRole('heading', { level: 1, name: 'Progress' });
    expect(await screen.findByText('Your rank')).toBeInTheDocument();

    // Your rank is the focal point: #4 of 5, with the caller's name and totals.
    const focus = focusPanel();
    expect(within(focus).getByText('Your rank')).toBeInTheDocument();
    expect(focus.querySelector('strong')).toHaveTextContent('4');
    expect(within(focus).getByText('of 5')).toBeInTheDocument();
    expect(within(focus).getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('5 learners')).toBeInTheDocument();

    const table = rankingTable();
    for (const header of ['Rank', 'Learner', 'Learned', 'Learning']) {
      expect(within(table).getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    // Header row + the five learners (Alice, Bob, Carol, Dave, Guest).
    expect(within(table).getAllByRole('row')).toHaveLength(6);

    const aliceRow = rowFor('Alice', table);
    expect(aliceRow).toHaveAttribute('aria-current', 'true');
    expect(aliceRow).toHaveClass('is-current');
    expect(within(aliceRow).getByText('You')).toBeInTheDocument();
    expect(within(aliceRow).getByRole('rowheader')).toHaveTextContent('Alice');
    expect(cellTexts(aliceRow)).toEqual(['#4', '2', '1']);

    const carolRow = rowFor('Carol', table);
    expect(carolRow).not.toHaveAttribute('aria-current');
    expect(carolRow).not.toHaveClass('is-current');
    expect(cellTexts(carolRow)).toEqual(['#2', '3', '1']);

    // Displayed names capitalize the first English letter; private identifiers never appear.
    expect(within(table).getByText('Bob')).toBeInTheDocument();
    expect(within(table).getByText('Dave')).toBeInTheDocument();
    expect(within(table).getByText('Guest')).toBeInTheDocument();
    expect(within(table).queryByText('bob')).not.toBeInTheDocument();
    expect(within(table).queryByText('carol')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('alice@example.com');
    expect(document.body.textContent).not.toContain('guest@guest.com');
    // The caller is already in the top ten, so no separate current-user row is shown.
    expect(table.querySelector('tfoot')).toBeNull();

    // The global ranking does not change with the Progress library filter.
    const filters = screen.getByRole('group', { name: 'Library filter' });
    await user.click(within(filters).getByRole('button', { name: 'Units' }));
    expect(rankingTable()).toBeInTheDocument();
    expect(within(rankingTable()).getByText('Carol')).toBeInTheDocument();
    expect(within(focusPanel()).getByText('of 5')).toBeInTheDocument();
  });

  it('shows the current user in a clearly separated row when outside the top ten', async () => {
    const ranking = Array.from({ length: 11 }, (_, index) => ({
      username: `learner${String(index + 1).padStart(2, '0')}`,
      learned: 20 - index,
      learning: 1,
    }));
    const { api } = setup('/progress', { user: makeUser(), ranking });
    await screen.findByRole('heading', { level: 1, name: 'Progress' });
    expect(await screen.findByText('Your rank')).toBeInTheDocument();

    // Alice (0/0) and Guest (0/0) tie behind the eleven seeded learners.
    const focus = focusPanel();
    expect(focus.querySelector('strong')).toHaveTextContent('12');
    expect(within(focus).getByText('of 13')).toBeInTheDocument();

    const table = rankingTable();
    const tbody = table.querySelector('tbody') as HTMLElement;
    expect(tbody.querySelectorAll('tr')).toHaveLength(10);
    expect(within(tbody).getByText('Learner01')).toBeInTheDocument();
    expect(within(tbody).getByText('Learner10')).toBeInTheDocument();
    expect(within(tbody).queryByText('Learner11')).not.toBeInTheDocument();
    expect(within(tbody).queryByText('Alice')).not.toBeInTheDocument();

    const foot = table.querySelector('tfoot');
    expect(foot).not.toBeNull();
    if (!(foot instanceof HTMLElement)) return;
    expect(within(foot).getByText('Outside the top 10')).toBeInTheDocument();
    const aliceRow = rowFor('Alice', foot);
    expect(aliceRow).toHaveAttribute('aria-current', 'true');
    expect(aliceRow).toHaveClass('is-current');
    expect(within(aliceRow).getByText('You')).toBeInTheDocument();
    expect(cellTexts(aliceRow)).toEqual(['#12', '0', '0']);
    // Only the caller's row is marked current.
    expect(table.querySelectorAll('tr[aria-current="true"]')).toHaveLength(1);
    expect(rankingCalls(api)).toHaveLength(1);
  });

  it('refreshes the ranking when the current user progress totals change', async () => {
    const api = new MockApi({
      user: makeUser(),
      ranking: [{ username: 'bob', learned: 1, learning: 0 }],
    });
    api.install();
    const initialProgress = api.progressResponse();
    const initialMistakes = api.mistakesResponse();

    function Harness() {
      const { refreshProgress } = useProgress();
      return (
        <div>
          <button type="button" onClick={() => void refreshProgress()}>
            Refresh progress
          </button>
          <RankingCard />
        </div>
      );
    }

    const user = userEvent.setup();
    render(
      <I18nProvider>
        <AuthProvider>
          <ProgressProvider
            initialProgress={initialProgress}
            initialMistakes={initialMistakes}
          >
            <Harness />
          </ProgressProvider>
        </AuthProvider>
      </I18nProvider>,
    );

    // Initially Alice (0/0) sits behind Bob; guest ties with Alice.
    expect(await screen.findByText('Your rank')).toBeInTheDocument();
    expect(focusPanel().querySelector('strong')).toHaveTextContent('2');
    expect(rankingCalls(api)).toHaveLength(1);

    // A learned entry changes Alice's totals; refreshing progress refetches.
    api.entries['units:unit-01:able'] = progressEntry(2, 2, 0, 2);
    await user.click(screen.getByRole('button', { name: 'Refresh progress' }));
    await waitFor(() => expect(rankingCalls(api)).toHaveLength(2));
    await waitFor(() => expect(focusPanel().querySelector('strong')).toHaveTextContent('1'));
    expect(rowFor('Alice')).toHaveAttribute('aria-current', 'true');
    expect(cellTexts(rowFor('Alice'))).toEqual(['#1', '1', '0']);
  });

  it('shows the ranking in Chinese and re-translates live when switching back to English', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const { user } = setup('/progress', BASE_OPTIONS);
    await screen.findByRole('heading', { level: 1, name: '学习进度' });

    expect(await screen.findByRole('heading', { level: 2, name: '排行榜' })).toBeInTheDocument();
    expect(screen.getByText('我的排名')).toBeInTheDocument();
    const focus = focusPanel();
    expect(within(focus).getByText('共 5 人')).toBeInTheDocument();
    expect(within(focus).getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('共 5 位学习者')).toBeInTheDocument();

    const table = rankingTable(RANKING_TABLE_ZH);
    for (const header of ['排名', '学习者', '已学会', '学习中']) {
      expect(within(table).getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    const aliceRow = rowFor('Alice', table);
    expect(aliceRow).toHaveAttribute('aria-current', 'true');
    expect(within(aliceRow).getByText('我')).toBeInTheDocument();
    expect(within(table).getByText('Carol')).toBeInTheDocument();

    // Switching language re-translates the whole card without refetching.
    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Ranking' })).toBeInTheDocument();
    expect(screen.getByText('Your rank')).toBeInTheDocument();
    expect(rankingTable(RANKING_TABLE)).toBeInTheDocument();
    expect(screen.queryByText('我的排名')).not.toBeInTheDocument();
  });
});

describe('MockApi ranking', () => {
  it('includes the caller and guest, shares ranks, orders ties by username, and returns top 10 plus the caller', () => {
    const tied = new MockApi({
      user: makeUser(),
      entries: {
        'units:unit-01:able': progressEntry(2, 2, 0, 2),
        'units:unit-01:about': progressEntry(1, 1, 0, 1),
        'topics:topic-01:apple': progressEntry(1, 1, 0, 1),
      },
      ranking: [
        { username: 'bob', learned: 1, learning: 2 },
        { username: 'carol', learned: 1, learning: 2 },
      ],
    });
    const response = tied.rankingResponse();
    expect(response.topLimit).toBe(10);
    expect(response.totalUsers).toBe(4); // Alice, Bob, Carol, and the shared guest account.
    expect(response.entries.map((entry) => entry.username)).toEqual([
      'alice',
      'bob',
      'carol',
      'guest',
    ]);
    expect(response.entries.map((entry) => entry.rank)).toEqual([1, 1, 1, 4]);
    expect(response.currentUser).toMatchObject({
      rank: 1,
      username: 'alice',
      learned: 1,
      learning: 2,
      isCurrentUser: true,
    });
    expect(response.entries[0]?.isCurrentUser).toBe(true);
    expect(response.entries[1]?.isCurrentUser).toBe(false);
    // Never leaks account credentials or private identifiers.
    expect(JSON.stringify(response)).not.toContain('@');

    const many = new MockApi({
      user: makeUser(),
      ranking: Array.from({ length: 12 }, (_, index) => ({
        username: `learner${String(index + 1).padStart(2, '0')}`,
        learned: 50 - index,
        learning: 0,
      })),
    });
    const big = many.rankingResponse();
    expect(big.totalUsers).toBe(14); // 12 seeds + caller + guest.
    expect(big.entries).toHaveLength(10);
    expect(big.currentUser).toMatchObject({
      username: 'alice',
      rank: 13,
      learned: 0,
      learning: 0,
      isCurrentUser: true,
    });
    expect(big.entries.some((entry) => entry.username === 'alice')).toBe(false);
    expect(big.entries.every((entry) => entry.rank <= 10)).toBe(true);
  });

  it('derives the caller totals from live progress as answers arrive', () => {
    const api = new MockApi({
      user: makeUser(),
      // A seed for the caller is ignored: their totals always come from live progress.
      ranking: [
        { username: 'bob', learned: 2, learning: 0 },
        { username: 'alice', learned: 99, learning: 99 },
      ],
    });
    const initial = api.rankingResponse();
    expect(initial.totalUsers).toBe(3);
    expect(initial.currentUser).toMatchObject({ learned: 0, learning: 0, rank: 2 });
    expect(initial.entries.map((entry) => [entry.username, entry.rank])).toEqual([
      ['bob', 1],
      ['alice', 2],
      ['guest', 2],
    ]);

    api.entries['units:unit-01:able'] = progressEntry(1, 1, 0, 1);
    expect(api.rankingResponse().currentUser).toMatchObject({
      learned: 0,
      learning: 1,
      rank: 2,
    });

    api.entries['units:unit-01:able'] = progressEntry(2, 2, 0, 2);
    const after = api.rankingResponse();
    expect(after.currentUser).toMatchObject({ learned: 1, learning: 0, rank: 2 });
    expect(after.entries.map((entry) => [entry.username, entry.rank])).toEqual([
      ['bob', 1],
      ['alice', 2],
      ['guest', 3],
    ]);
  });
});
