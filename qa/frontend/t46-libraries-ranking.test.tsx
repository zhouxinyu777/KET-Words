import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../src/App';
import { AuthProvider } from '../../src/context/AuthContext';
import { PreferencesProvider } from '../../src/context/PreferencesContext';
import { LANGUAGE_STORAGE_KEY, I18nProvider } from '../../src/i18n/I18nContext';
import { BANK_IDS, type SessionRecord } from '../../src/types';
import {
  MockApi,
  getGeneratedEntry,
  makeUser,
  progressEntry,
  type MockApiOptions,
} from '../../src/test/mockApi';

/**
 * Independent QA verification for t46 (R23/R24):
 *   ALL-03  topbar Start test links to /test/libraries/all/<default-mode>?count=10;
 *           the all-libraries quiz route posts scopeType 'libraries' with no
 *           library/group ids, pools all libraries, labels the round All
 *           libraries, exits to Home, lists its session under the All libraries
 *           Progress filter only, and is never treated as a mistakes re-test.
 *   RANK-02 the Progress ranking card: loading/error/retry/populated states,
 *           current rank + total, top-10 table, highlighted current row,
 *           outside-top-10 tfoot, shared ranks, capitalization, EN/ZH copy,
 *           accessible semantics, no private account data, global ranking unaffected by the
 *           bank filter, and MockApi libraries/ranking behavior.
 *
 * jsdom + Testing Library + the product MockApi only. No Playwright/Chromium,
 * no screenshots, no browser automation.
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
  document.documentElement.lang = 'en';
  document.documentElement.dataset.theme = 'dark';
  for (const mock of Object.values(audioMocks)) mock.mockClear();
  speechMocks.speakWord.mockClear();
  speechMocks.primeSpeech.mockClear();
  speechMocks.canSpeak.mockReturnValue(true);
});

const DEFAULT_MODES = ['en-zh', 'zh-en', 'spelling', 'mixed'] as const;
const HOME_HEADING = 'Test your KET words.';

function setup(path: string, options: MockApiOptions = {}) {
  const api = new MockApi(options);
  api.install();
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
  return { api, user, ...view };
}

function createCalls(api: MockApi) {
  return api.calls.filter((call) => call.method === 'POST' && call.path === '/api/sessions');
}

function rankingCalls(api: MockApi) {
  return api.calls.filter((call) => call.method === 'GET' && call.path === '/api/ranking');
}

const RANKING_CAPTION_EN = 'Learners ranked by learned and learning words across all libraries';
const RANKING_CAPTION_ZH = '所有词库中按已学会和学习中词条数排列的学习者排行榜';

function rankingRegion(name = 'Ranking'): HTMLElement {
  return screen.getByRole('region', { name });
}

function rankingTable(name = RANKING_CAPTION_EN): HTMLElement {
  return screen.getByRole('table', { name });
}

function focusPanel(): HTMLElement {
  const panel = screen.getByText(/^(Your rank|我的排名)$/).parentElement;
  if (!(panel instanceof HTMLElement)) throw new Error('Ranking focus panel missing');
  return panel;
}

function rowFor(username: string, scope: HTMLElement): HTMLElement {
  // The row header text may include the "You" badge; getByText matches the name span.
  const row = within(scope).getByText(username, { selector: '.ranking-name' }).closest('tr');
  if (!(row instanceof HTMLElement)) throw new Error(`No ranking row for ${username}`);
  return row;
}

function cellTexts(row: HTMLElement): string[] {
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent ?? '');
}

/* --------------------------------------------------------------------------
   R23 / ALL-03 — all-libraries topbar Start test and quiz route
   -------------------------------------------------------------------------- */

describe('R23 all-libraries Start test and quiz', () => {
  it('[ALL-03] topbar Start test links to the all-libraries route for every account default mode', async () => {
    for (const mode of DEFAULT_MODES) {
      const view = setup('/', { user: makeUser({ defaultMode: mode }) });
      expect(await screen.findByRole('heading', { level: 1, name: HOME_HEADING })).toBeInTheDocument();
      const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
      const start = within(nav).getByRole('link', { name: 'Start test' });
      expect(start).toHaveAttribute('href', `/test/libraries/all/${mode}?count=10`);
      view.unmount();
    }
  });

  it('[ALL-03] the all-libraries quiz route posts a libraries session, labels the round All libraries and exits to Home', async () => {
    const view = setup('/test/libraries/all/en-zh?count=10&shuffle=0', {
      user: makeUser({ defaultMode: 'zh-en' }),
    });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();

    const calls = createCalls(view.api);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.body).toEqual({
      scopeType: 'libraries',
      mode: 'en-zh',
      plannedCount: 10,
      shuffle: false,
    });
    const session = view.api.sessions.at(-1);
    expect(session).toMatchObject({
      scopeType: 'libraries',
      libraryId: null,
      groupId: null,
      scopeId: 'all',
      plannedCount: 10,
      mode: 'en-zh',
    });
    // The round's questions all come from the pooled catalogue.
    expect(session?.entryIds).toHaveLength(10);
    for (const id of session?.entryIds ?? []) {
      expect(() => getGeneratedEntry(id)).not.toThrow();
    }
    // The rendered first question is the first planned session entry (the backend
    // picks the set randomly within a tier, so only its order is deterministic).
    const first = getGeneratedEntry(session?.entryIds[0] ?? '');
    expect(screen.getAllByText(first.term).length).toBeGreaterThanOrEqual(1);

    // Scope label, never the mistakes re-test label; exit goes Home.
    expect(screen.getByText('All libraries')).toBeInTheDocument();
    expect(screen.queryByText('Mistakes re-test')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Exit test and return to Home' }),
    ).toHaveAttribute('href', '/');
    // The all-libraries round must not be confused with a mistakes re-test in the session record.
    expect(session?.scopeType).not.toBe('mistakes');
    view.unmount();
  });

  it('[ALL-03] all-libraries counts 20/30/50 and mode labels are carried into the session request', async () => {
    for (const count of [20, 30, 50] as const) {
      const view = setup(`/test/libraries/all/spelling?count=${count}`, { user: makeUser() });
      expect(await screen.findByText(`Question 1 of ${count}`)).toBeInTheDocument();
      const calls = createCalls(view.api);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.body).toEqual({
        scopeType: 'libraries',
        mode: 'spelling',
        plannedCount: count,
        shuffle: true,
      });
      const session = view.api.sessions.at(-1);
      expect(session?.entryIds).toHaveLength(count);
      expect(screen.getByText('All libraries')).toBeInTheDocument();
      expect(screen.queryByText('Mistakes re-test')).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('[ALL-03] unsupported all-libraries counts fall back to 10 and a non-"all" scope id goes Home without posting', async () => {
    for (const count of ['all', '25']) {
      const view = setup(`/test/libraries/all/en-zh?count=${count}`, { user: makeUser() });
      expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
      const calls = createCalls(view.api);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.body).toMatchObject({
        scopeType: 'libraries',
        plannedCount: 10,
        mode: 'en-zh',
      });
      // Never sends the rejected count "all"/25 or a library id.
      expect(calls[0]?.body).not.toHaveProperty('libraryId');
      expect(calls[0]?.body).not.toHaveProperty('groupId');
      view.unmount();
    }

    const bad = setup('/test/libraries/unit-01/en-zh', { user: makeUser() });
    expect(await screen.findByRole('heading', { level: 1, name: HOME_HEADING })).toBeInTheDocument();
    expect(createCalls(bad.api)).toHaveLength(0);
    bad.unmount();

    // A legacy whole-library "all" URL still stays a library session, not all libraries.
    const legacy = setup('/test/units/all/en-zh?count=10&shuffle=0', { user: makeUser() });
    await screen.findByText('Question 1 of 10');
    expect(createCalls(legacy.api)[0]?.body).toMatchObject({
      scopeType: 'library',
      libraryId: 'units',
      plannedCount: 10,
    });
    expect(screen.queryByText('All libraries')).not.toBeInTheDocument();
    legacy.unmount();
  });

  it('[ALL-03] Progress lists an all-libraries session as All libraries only under the All libraries filter', async () => {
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
    const unitsSession: SessionRecord = {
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
    const topicsSession: SessionRecord = {
      id: 'session-topics',
      libraryId: 'topics',
      scopeType: 'library',
      scopeId: 'all',
      groupId: null,
      mode: 'zh-en',
      plannedCount: 10,
      entryIds: ['topics:topic-05:maths-mathematics'],
      status: 'completed',
      correct: 6,
      total: 10,
      startedAt: completedAt,
      completedAt,
    };
    const { api, user } = setup('/progress', {
      user: makeUser(),
      sessions: [allLibrariesSession, unitsSession, topicsSession],
    });
    await screen.findByRole('heading', { level: 1, name: 'Progress' });
    const recent = screen
      .getByRole('heading', { level: 2, name: 'Recent tests' })
      .closest('section');
    if (!(recent instanceof HTMLElement)) throw new Error('Recent tests section missing');

    // Default filter (All libraries) shows every session.
    expect(within(recent).getByText('All libraries')).toBeInTheDocument();
    expect(within(recent).getByText('All units')).toBeInTheDocument();
    expect(within(recent).getByText('All topics')).toBeInTheDocument();

    const filters = screen.getByRole('group', { name: 'Library filter' });
    await user.click(within(filters).getByRole('button', { name: 'Units' }));
    // The all-libraries session is global: it disappears under a single bank filter.
    expect(within(recent).queryByText('All libraries')).not.toBeInTheDocument();
    expect(within(recent).getByText('All units')).toBeInTheDocument();
    expect(within(recent).queryByText('All topics')).not.toBeInTheDocument();

    await user.click(within(filters).getByRole('button', { name: 'Topics' }));
    expect(within(recent).queryByText('All libraries')).not.toBeInTheDocument();
    expect(within(recent).getByText('All topics')).toBeInTheDocument();
    expect(within(recent).queryByText('All units')).not.toBeInTheDocument();

    await user.click(within(filters).getByRole('button', { name: 'All libraries' }));
    expect(within(recent).getByText('All libraries')).toBeInTheDocument();
    expect(within(recent).getByText('All units')).toBeInTheDocument();
    expect(within(recent).getByText('All topics')).toBeInTheDocument();
    // The session label is not the mistakes re-test label.
    expect(within(recent).queryByText('Mistakes re-test')).not.toBeInTheDocument();
    expect(rankingCalls(api).length).toBeGreaterThanOrEqual(1);
  });
});

/* --------------------------------------------------------------------------
   R24 / RANK-02 — Progress ranking card
   -------------------------------------------------------------------------- */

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

const MANY_LEARNERS = Array.from({ length: 12 }, (_, index) => ({
  username: `learner${String(index + 1).padStart(2, '0')}`,
  learned: 50 - index,
  learning: 0,
}));

describe('R24 Progress ranking card', () => {
  it('[RANK-02] shows a labelled loading state while GET /api/ranking is pending, then the ranking', async () => {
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

    render(
      <MemoryRouter initialEntries={['/progress']}>
        <I18nProvider>
          <PreferencesProvider>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </PreferencesProvider>
        </I18nProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Progress' })).toBeInTheDocument();

    const card = await screen.findByRole('region', { name: 'Ranking' });
    expect(within(card).getByRole('heading', { level: 2, name: 'Ranking' })).toBeInTheDocument();
    const status = await screen.findByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('Loading the ranking…');
    // Nothing from the ready state is shown yet.
    expect(screen.queryByText('Your rank')).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: RANKING_CAPTION_EN })).not.toBeInTheDocument();

    await waitFor(() => expect(releaseRanking).toBeDefined());
    releaseRanking?.();
    expect(await screen.findByText('Your rank')).toBeInTheDocument();
    expect(screen.getByText('5 learners')).toBeInTheDocument();
    expect(screen.queryByText('Loading the ranking…')).not.toBeInTheDocument();
    expect(await screen.findByRole('table', { name: RANKING_CAPTION_EN })).toBeInTheDocument();
    expect(rankingCalls(api)).toHaveLength(1);
  });

  it('[RANK-02] shows a localized alert with retry and recovers on the second request', async () => {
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
    expect(within(alert).queryByText('Your rank')).not.toBeInTheDocument();
    expect(rankingCalls(api)).toHaveLength(1);

    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Your rank')).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: RANKING_CAPTION_EN })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('Loading the ranking…')).not.toBeInTheDocument();
    expect(rankingCalls(api)).toHaveLength(2);
  });

  it('[RANK-02] shows the current rank/total, top-10 table, counts, highlighted row, capitalized names and no private account data', async () => {
    const { api, user } = setup('/progress', BASE_OPTIONS);
    await screen.findByRole('heading', { level: 1, name: 'Progress' });
    expect(await screen.findByText('Your rank')).toBeInTheDocument();

    const card = rankingRegion();
    expect(within(card).getByRole('heading', { level: 2, name: 'Ranking' })).toBeInTheDocument();
    expect(within(card).getByText('5 learners')).toBeInTheDocument();

    // Focus panel: #4 of 5, Alice, 2 learned / 1 learning.
    const focus = focusPanel();
    expect(within(focus).getByText('Your rank')).toBeInTheDocument();
    expect(focus.querySelector('strong')).toHaveTextContent('4');
    expect(within(focus).getByText('of 5')).toBeInTheDocument();
    expect(within(focus).getByText('Alice')).toBeInTheDocument();
    expect(within(focus).getByText('Learned')).toBeInTheDocument();
    expect(within(focus).getByText('Learning')).toBeInTheDocument();
    const focusStats = within(focus).getByText('Learned').parentElement;
    if (!(focusStats instanceof HTMLElement)) throw new Error('Focus stats missing');
    expect(within(focusStats).getByText('2')).toBeInTheDocument();
    const learningStat = within(focus).getByText('Learning').parentElement;
    if (!(learningStat instanceof HTMLElement)) throw new Error('Learning stat missing');
    expect(within(learningStat).getByText('1')).toBeInTheDocument();

    // Semantic table: caption, column headers, a row header per row.
    const table = rankingTable();
    expect(within(table).getByRole('caption')).toHaveTextContent(RANKING_CAPTION_EN);
    for (const header of ['Rank', 'Learner', 'Learned', 'Learning']) {
      const th = within(table).getByRole('columnheader', { name: header });
      expect(th).toHaveAttribute('scope', 'col');
    }
    const rows = within(table).getAllByRole('row');
    // Header + five learners (Bob, Carol, Dave, Alice, Guest).
    expect(rows).toHaveLength(6);
    expect(rows[1]).toHaveTextContent('Bob');
    expect(rows[2]).toHaveTextContent('Carol');
    expect(rows[3]).toHaveTextContent('Dave');
    expect(rows[4]).toHaveTextContent('Alice');
    expect(rows[5]).toHaveTextContent('Guest');

    const expectedRows = [
      ['Bob', '#1', '5', '0'],
      ['Carol', '#2', '3', '1'],
      ['Dave', '#3', '2', '3'],
      ['Alice', '#4', '2', '1'],
      ['Guest', '#5', '0', '0'],
    ];
    for (const [name, rank, learned, learning] of expectedRows) {
      const row = rowFor(name, table);
      expect(within(row).getByRole('rowheader')).toHaveAttribute('scope', 'row');
      expect(cellTexts(row)).toEqual([rank, learned, learning]);
    }

    // The caller's row is the only highlighted/current row and carries the You badge.
    const aliceRow = rowFor('Alice', table);
    expect(aliceRow).toHaveAttribute('aria-current', 'true');
    expect(aliceRow).toHaveClass('is-current');
    expect(within(aliceRow).getByText('You')).toBeInTheDocument();
    expect(table.querySelectorAll('tr[aria-current="true"]')).toHaveLength(1);
    for (const name of ['Bob', 'Carol', 'Dave', 'Guest']) {
      const row = rowFor(name, table);
      expect(row).not.toHaveAttribute('aria-current');
      expect(within(row).queryByText('You')).not.toBeInTheDocument();
    }

    // Display names capitalize the first English letter; private identifiers never render.
    expect(within(table).queryByText('bob', { selector: '.ranking-name' })).not.toBeInTheDocument();
    expect(within(table).queryByText('carol', { selector: '.ranking-name' })).not.toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toContain('alice@example.com');
    expect(document.body.textContent ?? '').not.toContain('guest@guest.com');
    expect(document.body.innerHTML).not.toContain('alice@example.com');
    expect(document.body.innerHTML).not.toContain('guest@guest.com');
    expect(document.body.textContent ?? '').not.toContain('@');

    // The caller is inside the top 10: no separate tfoot row is rendered.
    expect(table.querySelector('tfoot')).toBeNull();
    expect(screen.queryByText('Outside the top 10')).not.toBeInTheDocument();

    // The global ranking ignores the Progress library filter and does not refetch.
    const filters = screen.getByRole('group', { name: 'Library filter' });
    await user.click(within(filters).getByRole('button', { name: 'Units' }));
    const tableAfter = rankingTable();
    expect(within(tableAfter).getByText('Bob')).toBeInTheDocument();
    expect(within(tableAfter).getByText('Carol')).toBeInTheDocument();
    expect(within(tableAfter).getByText('Dave')).toBeInTheDocument();
    expect(within(tableAfter).getByText('Guest')).toBeInTheDocument();
    expect(within(focusPanel()).getByText('of 5')).toBeInTheDocument();
    expect(within(focusPanel()).getByText('Alice')).toBeInTheDocument();
    expect(rankingCalls(api)).toHaveLength(1);
  });

  it('[RANK-02] shows the current user in a separated tfoot row when outside the top 10 and flags only that row', async () => {
    const { api, user } = setup('/progress', { user: makeUser(), ranking: MANY_LEARNERS });
    await screen.findByRole('heading', { level: 1, name: 'Progress' });
    expect(await screen.findByText('Your rank')).toBeInTheDocument();

    // Alice (0/0) ties with Guest (0/0) behind the twelve seeded learners: rank 13 of 14.
    const focus = focusPanel();
    expect(focus.querySelector('strong')).toHaveTextContent('13');
    expect(within(focus).getByText('of 14')).toBeInTheDocument();
    expect(screen.getByText('14 learners')).toBeInTheDocument();

    const table = rankingTable();
    const tbody = table.querySelector('tbody');
    if (!(tbody instanceof HTMLElement)) throw new Error('Ranking tbody missing');
    expect(within(tbody).getAllByRole('row')).toHaveLength(10);
    expect(within(tbody).getByText('Learner01')).toBeInTheDocument();
    expect(within(tbody).getByText('Learner10')).toBeInTheDocument();
    expect(within(tbody).queryByText('Learner11')).not.toBeInTheDocument();
    expect(within(tbody).queryByText('Alice')).not.toBeInTheDocument();
    // Every top-10 row is non-current.
    expect(tbody.querySelectorAll('tr[aria-current="true"]')).toHaveLength(0);

    const foot = table.querySelector('tfoot');
    if (!(foot instanceof HTMLElement)) throw new Error('Ranking tfoot missing');
    expect(within(foot).getByText('Outside the top 10')).toBeInTheDocument();
    const aliceRow = rowFor('Alice', foot);
    expect(aliceRow).toHaveAttribute('aria-current', 'true');
    expect(aliceRow).toHaveClass('is-current');
    expect(within(aliceRow).getByText('You')).toBeInTheDocument();
    expect(cellTexts(aliceRow)).toEqual(['#13', '0', '0']);
    expect(table.querySelectorAll('tr[aria-current="true"]')).toHaveLength(1);
    expect(rankingCalls(api)).toHaveLength(1);

    // Chinese copy for the outside-top-10 row and the live switch back to English.
    await user.click(screen.getByRole('button', { name: '中文' }));
    expect(await screen.findByRole('heading', { level: 2, name: '排行榜' })).toBeInTheDocument();
    const zhTable = rankingTable(RANKING_CAPTION_ZH);
    const zhFoot = zhTable.querySelector('tfoot');
    if (!(zhFoot instanceof HTMLElement)) throw new Error('Chinese ranking tfoot missing');
    expect(within(zhFoot).getByText('未进入前 10 名')).toBeInTheDocument();
    expect(within(zhFoot).getByText('我')).toBeInTheDocument();
    expect(screen.getByText('我的排名')).toBeInTheDocument();
    expect(screen.getByText('共 14 人')).toBeInTheDocument();
    expect(screen.getByText('共 14 位学习者')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(await screen.findByText('Outside the top 10')).toBeInTheDocument();
    expect(rankingCalls(api)).toHaveLength(1);
  });

  it('[RANK-02] orders tied totals by username and displays shared competition ranks', async () => {
    const { api } = setup('/progress', {
      user: makeUser(),
      ranking: [
        { username: 'zoe', learned: 4, learning: 2 },
        { username: 'amy', learned: 4, learning: 2 },
        { username: 'ben', learned: 4, learning: 2 },
        { username: 'cara', learned: 4, learning: 1 },
      ],
    });
    await screen.findByRole('heading', { level: 1, name: 'Progress' });
    expect(await screen.findByText('Your rank')).toBeInTheDocument();

    const table = rankingTable();
    const rows = within(table).getAllByRole('row');
    // Header + amy, ben, zoe, cara, alice, guest.
    expect(rows).toHaveLength(7);
    const expected = [
      ['Amy', '#1', '4', '2'],
      ['Ben', '#1', '4', '2'],
      ['Zoe', '#1', '4', '2'],
      ['Cara', '#4', '4', '1'],
      ['Alice', '#5', '0', '0'],
      ['Guest', '#5', '0', '0'],
    ];
    for (let index = 0; index < expected.length; index += 1) {
      const row = rows[index + 1];
      if (!(row instanceof HTMLElement)) throw new Error(`Row ${index + 1} missing`);
      const [name, rank, learned, learning] = expected[index];
      expect(row.querySelector('.ranking-name')?.textContent).toBe(name);
      expect(cellTexts(row)).toEqual([rank, learned, learning]);
    }
    // Tie groups share a rank and skip the next one (1,1,1,4); Alice and Guest share 5.
    const order = rows.slice(1).map((row) => row.querySelector('.ranking-name')?.textContent);
    expect(order).toEqual(['Amy', 'Ben', 'Zoe', 'Cara', 'Alice', 'Guest']);
    // Only Alice (the caller) is highlighted; the tie with Guest shares the rank but not the flag.
    const aliceRow = rowFor('Alice', table);
    const guestRow = rowFor('Guest', table);
    expect(aliceRow).toHaveAttribute('aria-current', 'true');
    expect(guestRow).not.toHaveAttribute('aria-current');
    expect(cellTexts(aliceRow)).toEqual(['#5', '0', '0']);
    expect(cellTexts(guestRow)).toEqual(['#5', '0', '0']);
    // Alice is still inside the top 10, so there is no separate current-user row.
    expect(table.querySelector('tfoot')).toBeNull();
    expect(rankingCalls(api)).toHaveLength(1);
  });

  it('[RANK-02] renders Chinese copy and re-translates the card live without refetching', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const { api, user } = setup('/progress', BASE_OPTIONS);
    await screen.findByRole('heading', { level: 1, name: '学习进度' });
    expect(await screen.findByText('我的排名')).toBeInTheDocument();

    const card = rankingRegion('排行榜');
    expect(within(card).getByRole('heading', { level: 2, name: '排行榜' })).toBeInTheDocument();
    expect(within(card).getByText('共 5 位学习者')).toBeInTheDocument();
    const focus = focusPanel();
    expect(within(focus).getByText('我的排名')).toBeInTheDocument();
    expect(focus.querySelector('strong')).toHaveTextContent('4');
    expect(within(focus).getByText('共 5 人')).toBeInTheDocument();
    expect(within(focus).getByText('Alice')).toBeInTheDocument();
    const zhTable = rankingTable(RANKING_CAPTION_ZH);
    expect(within(zhTable).getByRole('caption')).toHaveTextContent(RANKING_CAPTION_ZH);
    for (const header of ['排名', '学习者', '已学会', '学习中']) {
      expect(within(zhTable).getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    const aliceRow = rowFor('Alice', zhTable);
    expect(aliceRow).toHaveAttribute('aria-current', 'true');
    expect(within(aliceRow).getByText('我')).toBeInTheDocument();
    expect(cellTexts(aliceRow)).toEqual(['#4', '2', '1']);
    expect(within(zhTable).getByText('Bob')).toBeInTheDocument();
    expect(within(zhTable).getByText('Carol')).toBeInTheDocument();
    expect(within(zhTable).getByText('Dave')).toBeInTheDocument();
    expect(within(zhTable).getByText('Guest')).toBeInTheDocument();
    // No English leftovers on the localized card.
    expect(screen.queryByText('Your rank')).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: RANKING_CAPTION_EN })).not.toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toContain('@');

    // Re-translate live; the data is not refetched.
    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Ranking' })).toBeInTheDocument();
    expect(screen.getByText('Your rank')).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: RANKING_CAPTION_EN })).toBeInTheDocument();
    expect(screen.getByText('5 learners')).toBeInTheDocument();
    expect(screen.queryByText('我的排名')).not.toBeInTheDocument();
    expect(screen.queryByText('共 5 位学习者')).not.toBeInTheDocument();
    expect(rankingCalls(api)).toHaveLength(1);
  });
});

/* --------------------------------------------------------------------------
   R23/R24 — MockApi behavior used by the QA frontend harness
   -------------------------------------------------------------------------- */

describe('MockApi libraries and ranking behavior', () => {
  it('[RANK-02] MockApi ranking includes the caller and guest, shares ranks, orders ties by username and returns top 10 plus the caller', () => {
    const tied = new MockApi({
      user: makeUser(),
      entries: {
        'units:unit-01:able': progressEntry(2, 2, 0, 2),
        'units:unit-01:about': progressEntry(2, 2, 0, 2),
        'topics:topic-01:apple': progressEntry(1, 1, 0, 1),
      },
      // A seed for the signed-in caller must be ignored: totals come from live progress.
      ranking: [
        { username: 'alice', learned: 99, learning: 99 },
        { username: 'bob', learned: 2, learning: 3 },
        { username: 'carol', learned: 2, learning: 3 },
      ],
    });
    const response = tied.rankingResponse();
    expect(response.topLimit).toBe(10);
    expect(response.totalUsers).toBe(4); // Alice, Bob, Carol and the shared guest account.
    expect(response.entries.map((entry) => entry.username)).toEqual(['bob', 'carol', 'alice', 'guest']);
    expect(response.entries.map((entry) => entry.rank)).toEqual([1, 1, 3, 4]);
    expect(response.currentUser).toEqual({
      rank: 3,
      username: 'alice',
      learned: 2,
      learning: 1,
      isCurrentUser: true,
    });
    expect(response.entries.filter((entry) => entry.isCurrentUser).map((entry) => entry.username)).toEqual(['alice']);
    expect(JSON.stringify(response)).not.toContain('@');

    const many = new MockApi({
      user: makeUser(),
      ranking: MANY_LEARNERS,
    });
    const big = many.rankingResponse();
    expect(big.totalUsers).toBe(14); // 12 seeds + caller + guest.
    expect(big.entries).toHaveLength(10);
    expect(big.entries.map((entry) => entry.username)).toEqual(
      MANY_LEARNERS.slice(0, 10).map((seed) => seed.username),
    );
    expect(big.currentUser).toMatchObject({
      username: 'alice',
      rank: 13,
      learned: 0,
      learning: 0,
      isCurrentUser: true,
    });
    expect(big.entries.some((entry) => entry.username === 'alice')).toBe(false);
    expect(big.currentUser.rank).toBe(13);

    // Caller totals follow live progress and a wrong answer moves them to learning.
    many.entries['units:unit-01:able'] = progressEntry(1, 1, 0, 1);
    expect(many.rankingResponse().currentUser).toMatchObject({ learned: 0, learning: 1, rank: 13 });
    many.entries['units:unit-01:able'] = progressEntry(2, 2, 0, 2);
    expect(many.rankingResponse().currentUser).toMatchObject({ learned: 1, learning: 0, rank: 13 });
  });

  it('[RANK-02] MockApi POST /api/sessions scopeType libraries: tiered pool, counts 10/20/30/50 and validation', async () => {
    const api = new MockApi({ user: makeUser() });
    api.install();
    // MockApi's fetch stub exposes only text(), like the product api client expects.
    const post = async (body: Record<string, unknown>) => {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: res.status, body: JSON.parse(await res.text()) as Record<string, unknown> };
    };
    const catalogue = BANK_IDS.flatMap((bank) =>
      Array.from({ length: bank === 'units' ? 1486 : bank === 'topics' ? 1253 : 104 }, () => null),
    );
    expect(catalogue.length).toBe(2843);

    // 10/20/30/50 all come from the pooled three-library catalogue in order (all New).
    for (const plannedCount of [10, 20, 30, 50]) {
      const res = await post({ scopeType: 'libraries', mode: 'en-zh', plannedCount, shuffle: false });
      expect(res.status).toBe(201);
      const body = res.body as {
        session: {
          scopeType: string;
          libraryId: string | null;
          groupId: string | null;
          scopeId: string;
          plannedCount: number;
          entryIds: string[];
        };
      };
      expect(body.session.scopeType).toBe('libraries');
      expect(body.session.libraryId).toBeNull();
      expect(body.session.groupId).toBeNull();
      expect(body.session.scopeId).toBe('all');
      expect(body.session.plannedCount).toBe(plannedCount);
      expect(body.session.entryIds).toHaveLength(plannedCount);
      expect(new Set(body.session.entryIds).size).toBe(plannedCount);
      for (const id of body.session.entryIds) expect(() => getGeneratedEntry(id)).not.toThrow();
    }

    // Validation mirrors the backend: non-null ids, bad counts and bad scope/mode are rejected.
    const badBodies: Array<[Record<string, unknown>, string]> = [
      [{ scopeType: 'libraries', mode: 'en-zh', plannedCount: 10, libraryId: 'units' }, 'libraryId'],
      [{ scopeType: 'libraries', mode: 'en-zh', plannedCount: 10, groupId: 'unit-01' }, 'groupId'],
      [{ scopeType: 'libraries', mode: 'en-zh', plannedCount: 25 }, 'plannedCount'],
      [{ scopeType: 'libraries', mode: 'en-zh', plannedCount: 'all' }, 'plannedCount'],
      [{ scopeType: 'libraries', mode: 'en-zh', plannedCount: null }, 'plannedCount'],
      [{ scopeType: 'libraries', mode: 'en-zh' }, 'plannedCount'],
      [{ scopeType: 'libraries', mode: 'nope', plannedCount: 10 }, 'mode'],
      [{ scopeType: 'nope', mode: 'en-zh', plannedCount: 10 }, 'scopeType'],
    ];
    for (const [body, field] of badBodies) {
      const res = await post(body);
      expect(res.status).toBe(400);
      const parsed = res.body as {
        error: { code: string; details?: Array<{ field: string }> };
      };
      expect(parsed.error.code).toBe('VALIDATION_ERROR');
      expect(parsed.error.details?.some((detail) => detail.field === field)).toBe(true);
    }
    // No rejected request created a session.
    expect(api.sessions.filter((session) => session.scopeType === 'libraries')).toHaveLength(4);

    // Valid explicit null ids are accepted and shuffle only changes the order within New.
    const nullIds = await post({
      scopeType: 'libraries',
      mode: 'zh-en',
      plannedCount: 10,
      libraryId: null,
      groupId: null,
      shuffle: false,
    });
    expect(nullIds.status).toBe(201);
    const shuffled = await post({ scopeType: 'libraries', mode: 'en-zh', plannedCount: 10, shuffle: true });
    expect(shuffled.status).toBe(201);
    const shuffledBody = shuffled.body as { session: { entryIds: string[] } };
    const first = nullIds.body as { session: { entryIds: string[] } };
    expect([...shuffledBody.session.entryIds].sort()).toEqual([...first.session.entryIds].sort());
    expect(shuffledBody.session.entryIds).not.toEqual(first.session.entryIds);
  });
});