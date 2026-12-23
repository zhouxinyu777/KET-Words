import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../../src/App';
import { AuthProvider } from '../../src/context/AuthContext';
import { PreferencesProvider } from '../../src/context/PreferencesContext';
import { I18nProvider, LANGUAGE_STORAGE_KEY } from '../../src/i18n/I18nContext';
import { api } from '../../src/lib/api';
import {
  MockApi,
  getGeneratedEntry,
  makeUser,
  progressEntry,
  type MockApiOptions,
} from '../../src/test/mockApi';
import type { BankId, Entry, SessionRecord } from '../../src/types';

/**
 * Independent QA verification for t62 / R26 (strict MISTAKES-only removal):
 *   MISTAKE-07  MockApi/API request flow: wrong anywhere activates/resets, only
 *               active MISTAKES-scoped corrects advance the separate streak,
 *               two fresh MISTAKES-scoped corrects resolve, outside/unscoped
 *               corrects are inert even when globally LEARNED, mistakeActive
 *               is actual active state, and JSON key sets are unchanged.
 *   MISTAKE-08  UI: learned-but-active rows are listed/counted/selectable with
 *               their real learned status in the Mistakes page and Progress
 *               review list; two MISTAKES-scoped corrects clear them; EN/中文
 *               copy states the strict rule and has no old "cleared by
 *               learning/two corrects anywhere" claim.
 *
 * Real app + product MockApi in jsdom; no Playwright/Chromium/browser automation.
 */

const ENTRIES_UI = {
  target: 'topics:topic-14:reading',
  group: { bank: 'topics' as BankId, groupId: 'topic-14' },
};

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

function setupApp(path: string, options: MockApiOptions = {}) {
  const mock = new MockApi(options);
  mock.install();
  return { mock, ...renderApp(path) };
}

function setupApi(options: MockApiOptions = {}) {
  const mock = new MockApi({ user: makeUser(), ...options });
  mock.install();
  return mock;
}

function entryFor(entryId: string): Entry {
  return getGeneratedEntry(entryId);
}

/** Answers the existing spelling endpoint with or without an explicit sessionId. */
async function answerSpelling(entryId: string, correct: boolean, sessionId?: string) {
  const entry = entryFor(entryId);
  return api.answer({
    entryId,
    mode: 'spelling',
    answer: correct ? entry.term : 'zzzz',
    ...(sessionId ? { sessionId } : {}),
  });
}

async function groupSession(bank: BankId, groupId: string): Promise<SessionRecord> {
  return api.createSession({
    scopeType: 'group',
    libraryId: bank,
    groupId,
    mode: 'spelling',
    plannedCount: 'all',
    shuffle: false,
  });
}

async function mistakesSession(): Promise<SessionRecord> {
  return api.createSession({
    scopeType: 'mistakes',
    mode: 'spelling',
    plannedCount: 'all',
    shuffle: false,
  });
}

async function submitSpelling(
  user: ReturnType<typeof userEvent.setup>,
  entry: Entry,
  correct: boolean,
): Promise<void> {
  const input = screen.getByLabelText('Your spelling answer');
  await user.type(input, correct ? entry.term : 'zzzz');
  await user.click(screen.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => {
    expect(document.querySelector('.feedback')).toHaveClass(
      correct ? 'feedback--correct' : 'feedback--incorrect',
    );
  });
}

function mistakeRow(): HTMLElement {
  const row = document.querySelector('.mistake-row');
  if (!(row instanceof HTMLElement)) throw new Error('No mistake row rendered');
  return row;
}

const ANSWER_KEYS = ['correct', 'correctAnswer', 'entryId', 'mistakeActive', 'mode', 'progress'];
const ANSWER_PROGRESS_KEYS = [
  'correct',
  'correctStreak',
  'entryId',
  'lastAnsweredAt',
  'learned',
  'seen',
  'status',
  'wrong',
];

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = 'en';
  document.documentElement.dataset.theme = 'dark';
});

describe('R26 strict MISTAKES-only clearing (MockApi/API flow)', () => {
  it('[MISTAKE-07] keeps global LEARNED independent, advances only on active MISTAKES-scoped corrects, and leaves outside/unscoped corrects inert', async () => {
    const mock = setupApi();
    const target = ENTRIES_UI.target;
    const entry = entryFor(target);

    // Wrong outside any session activates the row and starts streak 0.
    let result = await answerSpelling(target, false);
    expect(result).toMatchObject({ correct: false, entryId: target, mistakeActive: true });
    expect(mock.mistakes.get(target)).toMatchObject({
      active: true,
      mistakeCount: 1,
      mistakesCorrectStreak: 0,
    });
    expect(Object.keys(result).sort()).toEqual(ANSWER_KEYS);
    expect(Object.keys(result.progress).sort()).toEqual(ANSWER_PROGRESS_KEYS);
    expect(JSON.stringify(result)).not.toContain('mistakesCorrectStreak');
    expect(JSON.stringify(result)).not.toContain('mistakes_correct_streak');

    // Two unscoped corrects (the Review Words answer shape) make it globally
    // LEARNED but neither clear nor advance the mistakes-only streak.
    result = await answerSpelling(target, true);
    expect(result.progress).toMatchObject({ learned: false, correctStreak: 1 });
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });
    result = await answerSpelling(target, true);
    expect(result.progress).toMatchObject({ learned: true, correctStreak: 2 });
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });

    // Read surfaces keep the learned-but-active row with real global progress
    // and the existing key sets (no streak field exposed).
    const listed = await api.getMistakes();
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      entryId: target,
      mistakeCount: 1,
      progress: { learned: true, correctStreak: 2 },
    });
    expect(Object.keys(listed[0] as object).sort()).toEqual([
      'entry',
      'entryId',
      'firstMistakenAt',
      'lastMistakenAt',
      'mistakeCount',
      'progress',
    ]);
    expect(Object.keys((listed[0] as { progress: object }).progress).sort()).toEqual([
      'correct',
      'correctStreak',
      'learned',
      'seen',
      'wrong',
    ]);
    let progress = await api.getProgress();
    expect(progress.summary).toMatchObject({ learned: 1, activeMistakes: 1 });

    // A group correct (non-MISTAKES scope) is inert for the mistakes streak.
    const group = await groupSession(ENTRIES_UI.group.bank, ENTRIES_UI.group.groupId);
    expect(group.entryIds).toContain(target);
    result = await answerSpelling(target, true, group.id);
    expect(result.progress.learned).toBe(true);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });

    // MISTAKES-scoped selection includes the learned-but-active row; the first
    // MISTAKES-scoped correct only reaches streak 1 (still active/learned).
    const first = await mistakesSession();
    expect(first.entryIds).toEqual([target]);
    expect(first.plannedCount).toBe(1);
    result = await answerSpelling(target, true, first.id);
    expect(result.progress.learned).toBe(true);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });
    expect(await api.getMistakes()).toHaveLength(1);

    // Corrects outside MISTAKES between the two leave streak 1 intact.
    const betweenGroup = await groupSession(ENTRIES_UI.group.bank, ENTRIES_UI.group.groupId);
    result = await answerSpelling(target, true, betweenGroup.id);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });
    result = await answerSpelling(target, true);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });

    // The second consecutive MISTAKES-scoped correct resolves the row; global
    // learned stays true and activeMistakes decrements.
    const second = await mistakesSession();
    expect(second.entryIds).toEqual([target]);
    result = await answerSpelling(target, true, second.id);
    expect(result.progress.learned).toBe(true);
    expect(result.mistakeActive).toBe(false);
    expect(mock.mistakes.get(target)).toMatchObject({ active: false, mistakesCorrectStreak: 0 });
    expect(await api.getMistakes()).toEqual([]);
    progress = await api.getProgress();
    expect(progress.summary).toMatchObject({ learned: 1, activeMistakes: 0 });

    // A correct after resolution is inert: no recreation, no streak.
    result = await answerSpelling(target, true);
    expect(result.mistakeActive).toBe(false);
    expect(mock.mistakes.get(target)).toMatchObject({ active: false, mistakesCorrectStreak: 0 });

    // A later wrong answer (any scope) reactivates with streak 0 and history.
    result = await answerSpelling(target, false);
    expect(result.mistakeActive).toBe(true);
    expect(result.progress.learned).toBe(false);
    expect(mock.mistakes.get(target)).toMatchObject({
      active: true,
      mistakeCount: 2,
      mistakesCorrectStreak: 0,
    });
    expect((await api.getMistakes()).map((mistake) => mistake.entryId)).toEqual([target]);
  });

  it('[MISTAKE-07] resets the mistakes-only streak on a wrong answer in a MISTAKES session and requires two fresh MISTAKES-scoped corrects', async () => {
    const mock = setupApi();
    const target = ENTRIES_UI.target;

    // Wrong unscoped activates; one MISTAKES-scoped correct reaches streak 1.
    await answerSpelling(target, false);
    const first = await mistakesSession();
    let result = await answerSpelling(target, true, first.id);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });

    // A wrong answer inside another MISTAKES session resets the streak to 0.
    const second = await mistakesSession();
    result = await answerSpelling(target, false, second.id);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({
      active: true,
      mistakesCorrectStreak: 0,
      mistakeCount: 2,
    });

    // One fresh MISTAKES-scoped correct is not enough.
    const third = await mistakesSession();
    result = await answerSpelling(target, true, third.id);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });

    // The second consecutive MISTAKES-scoped correct resolves it.
    const fourth = await mistakesSession();
    result = await answerSpelling(target, true, fourth.id);
    expect(result.mistakeActive).toBe(false);
    expect(mock.mistakes.get(target)).toMatchObject({ active: false, mistakesCorrectStreak: 0 });
    expect(await api.getMistakes()).toEqual([]);
    expect((await api.getProgress()).summary.activeMistakes).toBe(0);
  });

  it('[MISTAKE-08] MISTAKES session selection includes learned-but-active rows and honours the library filter', async () => {
    const mock = setupApi();
    const learnedActive = 'topics:topic-14:reading';
    const plainActive = 'units:unit-01:able';
    // learnedActive: wrong then two unscoped corrects -> globally LEARNED, still active.
    await answerSpelling(learnedActive, false);
    await answerSpelling(learnedActive, true);
    await answerSpelling(learnedActive, true);
    // plainActive: one wrong -> active, not learned.
    await answerSpelling(plainActive, false);
    expect(mock.entries[learnedActive]).toMatchObject({ learned: true, correctStreak: 2 });
    expect(mock.mistakes.get(learnedActive)).toMatchObject({ active: true });
    expect(mock.mistakes.get(plainActive)).toMatchObject({ active: true });

    const all = await mistakesSession();
    expect(all.plannedCount).toBe(2);
    expect(all.entryIds).toEqual([plainActive, learnedActive]);
    const topics = await api.createSession({
      scopeType: 'mistakes',
      libraryId: 'topics',
      mode: 'spelling',
      plannedCount: 'all',
      shuffle: false,
    });
    expect(topics.entryIds).toEqual([learnedActive]);
    expect(topics.plannedCount).toBe(1);
    const units = await api.createSession({
      scopeType: 'mistakes',
      libraryId: 'units',
      mode: 'spelling',
      plannedCount: 'all',
      shuffle: false,
    });
    expect(units.entryIds).toEqual([plainActive]);
    expect((await api.getMistakes()).length).toBe(2);
    expect((await api.getProgress()).summary.activeMistakes).toBe(2);
  });
});

describe('R26 strict MISTAKES-only clearing (UI)', () => {
  it('[MISTAKE-08] lists and counts a learned-but-active mistake, keeps it after one MISTAKES-scoped correct and clears it after two', async () => {
    const target = ENTRIES_UI.target;
    const entry = entryFor(target);
    const { mock, user } = setupApp('/mistakes', {
      user: makeUser({ defaultMode: 'spelling' }),
      entries: { [target]: progressEntry(2, 2, 0, 2) },
      mistakes: [target],
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Mistakes' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 active mistake');
    const row = mistakeRow();
    expect(row).toHaveTextContent(entry.term);
    // Real global learned state is shown while the row stays active.
    expect(within(row).getByText('Learned')).toBeInTheDocument();
    expect(within(row).getByText('Missed once')).toBeInTheDocument();
    const hint = row.querySelector('span[title]');
    expect(hint).not.toBeNull();
    if (!(hint instanceof HTMLElement)) return;
    expect(hint).toHaveAttribute(
      'title',
      'Marked LEARNED, but still an active mistake until cleared with two consecutive correct answers in a Mistakes re-test.',
    );
    expect(screen.getByText(/Wrong answers stay here until you clear them with two consecutive correct answers in Mistakes re-tests\./)).toBeInTheDocument();
    expect(
      screen.getByText(/a word marked LEARNED elsewhere still stays here until then/),
    ).toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toContain('twice in a row');
    expect(document.body.textContent ?? '').not.toContain(
      'two correct answers anywhere',
    );

    // First Mistakes re-test: the learned-but-active word is selected; one
    // MISTAKES-scoped correct leaves it active.
    const retest = screen.getByRole('link', { name: /Re-test all mistakes/ });
    expect(retest).toHaveAttribute('href', '/test/mistakes/all/spelling');
    await user.click(retest);
    expect(await screen.findByText('Question 1 of 1')).toBeInTheDocument();
    expect(mock.sessions[0]).toMatchObject({ scopeType: 'mistakes', entryIds: [target] });
    await submitSpelling(user, entry, true);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Perfect round!' })).toBeInTheDocument();
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });
    await user.click(screen.getByRole('link', { name: 'Back to Mistakes' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mistakes' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 active mistake');
    expect(mistakeRow()).toHaveTextContent(entry.term);
    expect(within(mistakeRow()).getByText('Learned')).toBeInTheDocument();

    // Second Mistakes re-test: a second consecutive MISTAKES-scoped correct
    // resolves the row and the UI shows the empty state.
    await user.click(screen.getByRole('link', { name: /Re-test all mistakes/ }));
    expect(await screen.findByText('Question 1 of 1')).toBeInTheDocument();
    expect(mock.sessions[1]).toMatchObject({ scopeType: 'mistakes', entryIds: [target] });
    await submitSpelling(user, entry, true);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Perfect round!' })).toBeInTheDocument();
    expect(mock.mistakes.get(target)).toMatchObject({ active: false, mistakesCorrectStreak: 0 });
    await user.click(screen.getByRole('link', { name: 'Back to Mistakes' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mistakes' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('0 active mistakes');
    expect(document.querySelector('.mistake-row')).toBeNull();
    expect(screen.queryByRole('link', { name: /Re-test all mistakes/ })).not.toBeInTheDocument();
    expect(mock.mistakesResponse()).toEqual([]);
    expect(mock.progressResponse().summary.activeMistakes).toBe(0);
  });

  it('[MISTAKE-08] shows the learned-but-active mistake in the Progress review list with its real learned state and strict copy', async () => {
    const target = ENTRIES_UI.target;
    const entry = entryFor(target);
    setupApp('/progress', {
      user: makeUser(),
      entries: { [target]: progressEntry(2, 2, 0, 2) },
      mistakes: [target],
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Progress' })).toBeInTheDocument();
    const section = screen
      .getByRole('heading', { level: 2, name: 'Worth another look' })
      .closest('section');
    if (!(section instanceof HTMLElement)) throw new Error('No review section');
    expect(within(section).getByText('1 to revisit')).toBeInTheDocument();
    const row = within(section).getByText(entry.term).closest('.review-row');
    if (!(row instanceof HTMLElement)) throw new Error('No review row');
    expect(within(row).getByText('Learned')).toBeInTheDocument();
    expect(row.querySelector('span[title]')?.getAttribute('title')).toBe(
      'Marked LEARNED, but still an active mistake until cleared with two consecutive correct answers in a Mistakes re-test.',
    );
    // The old global streak pips are not shown in mistake contexts.
    expect(row.querySelector('.streak-pips')).toBeNull();
    expect(section.querySelector('.streak-pips')).toBeNull();
  });

  it('[MISTAKE-08] renders the strict MISTAKES-only copy in Chinese (复习/错题) without old clearing claims', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const target = ENTRIES_UI.target;
    setupApp('/mistakes', {
      user: makeUser(),
      entries: { [target]: progressEntry(2, 2, 0, 2) },
      mistakes: [target],
    });
    expect(await screen.findByRole('heading', { level: 1, name: '错题' })).toBeInTheDocument();
    expect(
      screen.getByText('答错的词条会留在这里，直到你在错题重测中连续答对两次将其清除。'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        '重测会涵盖每个待复习错题一次。错题需要在错题重测中连续答对两次才会清除；在其他地方标记为已学会也不会移出列表，答错会重置进度。',
      ),
    ).toBeInTheDocument();
    const row = mistakeRow();
    expect(within(row).getByText('已学会')).toBeInTheDocument();
    const hint = row.querySelector('span[title]');
    expect(hint).not.toBeNull();
    if (!(hint instanceof HTMLElement)) return;
    expect(hint).toHaveAttribute(
      'title',
      '已标记为已学会，但在错题重测中连续答对两次清除前，仍属于待复习错题。',
    );
    expect(document.body.textContent ?? '').not.toContain('直到你连续答对两次');
    expect(document.body.textContent ?? '').not.toContain('连续答对同一词条两次即可');
    expect(document.body.textContent ?? '').not.toContain('答对两次即可清除');
  });
});
