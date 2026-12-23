import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from './App';
import { AuthProvider } from './context/AuthContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { en } from './i18n/en';
import { I18nProvider, LANGUAGE_STORAGE_KEY } from './i18n/I18nContext';
import { zh } from './i18n/zh';
import { api } from './lib/api';
import { MockApi, getGeneratedEntry, makeUser, progressEntry, type MockApiOptions } from './test/mockApi';
import type { BankId, Entry, SessionRecord } from './types';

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

async function groupSession(
  bank: BankId,
  groupId: string,
  shuffle = false,
): Promise<SessionRecord> {
  return api.createSession({
    scopeType: 'group',
    libraryId: bank,
    groupId,
    mode: 'spelling',
    plannedCount: 'all',
    shuffle,
  });
}

async function mistakesSession(shuffle = false): Promise<SessionRecord> {
  return api.createSession({
    scopeType: 'mistakes',
    mode: 'spelling',
    plannedCount: 'all',
    shuffle,
  });
}

/** Types a spelling answer in the live quiz and waits for its recorded feedback. */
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

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = 'en';
  document.documentElement.dataset.theme = 'dark';
});

describe('strict MISTAKES-only mistake clearing in MockApi/API', () => {
  it('keeps global LEARNED independent: outside corrects never clear or advance the Mistakes streak, and only two MISTAKES-scoped corrects resolve', async () => {
    const mock = setupApi();
    const target = 'topics:topic-14:reading';

    // Wrong anywhere (unscoped here) activates the row and starts streak 0.
    let result = await answerSpelling(target, false);
    expect(result.mistakeActive).toBe(true);
    expect(result.progress.learned).toBe(false);
    expect(mock.mistakes.get(target)).toMatchObject({
      active: true,
      mistakeCount: 1,
      mistakesCorrectStreak: 0,
    });

    // Two corrects outside MISTAKES (unscoped + group) make it globally LEARNED
    // but leave the mistake active with its mistakes-only streak still 0.
    result = await answerSpelling(target, true);
    expect(result.progress.learned).toBe(false);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });

    const topicGroup = await groupSession('topics', 'topic-14');
    expect(topicGroup.entryIds).toContain(target);
    result = await answerSpelling(target, true, topicGroup.id);
    expect(result.progress).toMatchObject({ learned: true, correctStreak: 2 });
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });

    // Read surfaces keep the learned-but-active row with real global progress
    // and the existing key sets (no mistakes-only streak field).
    const listed = await api.getMistakes();
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ entryId: target, progress: { learned: true, correctStreak: 2 } });
    expect(Object.keys(listed[0] as object).sort()).toEqual([
      'entry',
      'entryId',
      'firstMistakenAt',
      'lastMistakenAt',
      'mistakeCount',
      'progress',
    ]);
    expect(Object.keys(listed[0]?.progress as object).sort()).toEqual([
      'correct',
      'correctStreak',
      'learned',
      'seen',
      'wrong',
    ]);
    let progress = await api.getProgress();
    expect(progress.summary.learned).toBe(1);
    expect(progress.summary.activeMistakes).toBe(1);

    // MISTAKES-scoped selection includes the learned-but-active row.
    const firstMistakes = await mistakesSession();
    expect(firstMistakes.entryIds).toEqual([target]);
    expect(firstMistakes.plannedCount).toBe(1);
    result = await answerSpelling(target, true, firstMistakes.id);
    expect(result.progress.learned).toBe(true);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });
    expect(await api.getMistakes()).toHaveLength(1);

    // A correct outside MISTAKES between the two does not advance streak 1.
    const secondGroup = await groupSession('topics', 'topic-14');
    result = await answerSpelling(target, true, secondGroup.id);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });

    // The second fresh MISTAKES-scoped correct resolves the row.
    const secondMistakes = await mistakesSession();
    result = await answerSpelling(target, true, secondMistakes.id);
    expect(result.progress.learned).toBe(true);
    expect(result.mistakeActive).toBe(false);
    expect(mock.mistakes.get(target)).toMatchObject({ active: false, mistakesCorrectStreak: 0 });
    expect(await api.getMistakes()).toEqual([]);
    progress = await api.getProgress();
    expect(progress.summary.activeMistakes).toBe(0);
    expect(progress.summary.learned).toBe(1);

    // Inert correct after resolution does not recreate or increment anything.
    result = await answerSpelling(target, true);
    expect(result.mistakeActive).toBe(false);
    expect(mock.mistakes.get(target)).toMatchObject({ active: false, mistakesCorrectStreak: 0 });

    // A later wrong answer reactivates the resolved row, resets the streak and
    // preserves the mistake history count.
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

  it('leaves a mistake active after two corrects in Unit/Topic/Roots groups while making it globally LEARNED', async () => {
    const cases: Array<{ bank: BankId; groupId: string; entryId: string }> = [
      { bank: 'units', groupId: 'unit-01', entryId: 'units:unit-01:able' },
      { bank: 'topics', groupId: 'topic-14', entryId: 'topics:topic-14:reading' },
      { bank: 'roots', groupId: 'prefixes', entryId: 'roots:prefixes:a' },
    ];

    for (const item of cases) {
      const mock = setupApi();
      let result = await answerSpelling(item.entryId, false); // wrong activates
      expect(result.mistakeActive).toBe(true);
      expect(mock.mistakes.get(item.entryId)).toMatchObject({
        active: true,
        mistakesCorrectStreak: 0,
      });

      for (let attempt = 0; attempt < 2; attempt += 1) {
        const session = await groupSession(item.bank, item.groupId);
        expect(session.entryIds).toContain(item.entryId);
        result = await answerSpelling(item.entryId, true, session.id);
        // Group corrects are inert for the mistakes-only streak.
        expect(result.mistakeActive).toBe(true);
        expect(mock.mistakes.get(item.entryId)).toMatchObject({
          active: true,
          mistakesCorrectStreak: 0,
        });
      }
      expect(result.progress).toMatchObject({ learned: true, correctStreak: 2 });

      const listed = await api.getMistakes();
      expect(listed.map((mistake) => mistake.entryId)).toContain(item.entryId);
      const row = listed.find((mistake) => mistake.entryId === item.entryId);
      expect(row?.progress).toMatchObject({ learned: true, correctStreak: 2 });
      expect(mock.mistakes.get(item.entryId)?.mistakeCount).toBe(1);
      expect((await api.getProgress()).summary.activeMistakes).toBe(1);
    }
  });

  it('resets the mistakes-only streak on a wrong answer anywhere and requires two fresh MISTAKES-scoped corrects', async () => {
    const mock = setupApi();
    const target = 'topics:topic-14:spelling';

    // Wrong unscoped (the same request shape Review Words uses) activates.
    let result = await answerSpelling(target, false);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });

    // Unscoped corrects (including Review Words attempts) never increment.
    result = await answerSpelling(target, true);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });

    // First MISTAKES-scoped correct -> streak 1, still active.
    const first = await mistakesSession();
    result = await answerSpelling(target, true, first.id);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });

    // Corrects outside MISTAKES leave streak 1 intact (group + unscoped).
    const outsideGroup = await groupSession('topics', 'topic-14');
    result = await answerSpelling(target, true, outsideGroup.id);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });
    result = await answerSpelling(target, true);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });

    // A wrong answer anywhere (unscoped) resets the streak to 0.
    result = await answerSpelling(target, false);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });

    // One MISTAKES-scoped correct after the reset only reaches streak 1.
    const second = await mistakesSession();
    result = await answerSpelling(target, true, second.id);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });

    // A wrong answer inside another MISTAKES session also resets to 0.
    const third = await mistakesSession();
    result = await answerSpelling(target, false, third.id);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });

    // Two fresh consecutive MISTAKES-scoped corrects are now required.
    const fourth = await mistakesSession();
    result = await answerSpelling(target, true, fourth.id);
    expect(result.mistakeActive).toBe(true);
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });

    const fifth = await mistakesSession();
    result = await answerSpelling(target, true, fifth.id);
    expect(result.mistakeActive).toBe(false);
    expect(mock.mistakes.get(target)).toMatchObject({ active: false, mistakesCorrectStreak: 0 });
    expect(await api.getMistakes()).toEqual([]);
    expect((await api.getProgress()).summary.activeMistakes).toBe(0);
  });
});

describe('Mistakes UI with the strict MISTAKES-only rule', () => {
  it('lists a learned-but-active mistake, keeps it through the first Mistakes-scoped correct, and clears it after the second', async () => {
    const target = 'topics:topic-14:reading';
    const entry = entryFor(target);
    const { mock, user } = setupApp('/mistakes', {
      user: makeUser({ defaultMode: 'spelling' }),
      entries: { [target]: progressEntry(2, 2, 0, 2) },
      mistakes: [target],
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Mistakes' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 active mistake');
    expect(mistakeRow()).toHaveTextContent(entry.term);
    // The real global learned state is shown while the row remains active.
    expect(within(mistakeRow()).getByText('Learned')).toBeInTheDocument();
    expect(within(mistakeRow()).getByText('Missed once')).toBeInTheDocument();
    const learnedHint = mistakeRow().querySelector('span[title]');
    expect(learnedHint).not.toBeNull();
    if (!(learnedHint instanceof HTMLElement)) return;
    expect(learnedHint).toHaveAttribute('title', en.mistakes.learnedStillActive);
    expect(screen.getByText(en.mistakes.lead)).toBeInTheDocument();
    expect(screen.getByText(en.mistakes.retestLead)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('twice in a row');

    const retest = screen.getByRole('link', { name: /Re-test all mistakes/ });
    expect(retest).toHaveAttribute('href', '/test/mistakes/all/spelling');

    // First re-test: one MISTAKES-scoped correct leaves the mistake active.
    await user.click(retest);
    expect(await screen.findByText('Question 1 of 1')).toBeInTheDocument();
    expect(mock.sessions[0]?.scopeType).toBe('mistakes');
    expect(mock.sessions[0]?.entryIds).toEqual([target]);
    await submitSpelling(user, entry, true);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Perfect round!' }),
    ).toBeInTheDocument();
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 1 });
    await user.click(screen.getByRole('link', { name: 'Back to Mistakes' }));
    await screen.findByRole('heading', { level: 1, name: 'Mistakes' });
    expect(screen.getByRole('status')).toHaveTextContent('1 active mistake');
    expect(mistakeRow()).toHaveTextContent(entry.term);
    expect(within(mistakeRow()).getByText('Learned')).toBeInTheDocument();

    // Second re-test: a fresh MISTAKES-scoped correct resolves the row.
    await user.click(screen.getByRole('link', { name: /Re-test all mistakes/ }));
    expect(await screen.findByText('Question 1 of 1')).toBeInTheDocument();
    expect(mock.sessions[1]?.entryIds).toEqual([target]);
    await submitSpelling(user, entry, true);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Perfect round!' }),
    ).toBeInTheDocument();
    expect(mock.mistakes.get(target)).toMatchObject({ active: false, mistakesCorrectStreak: 0 });
    await user.click(screen.getByRole('link', { name: 'Back to Mistakes' }));
    await screen.findByRole('heading', { level: 1, name: 'Mistakes' });
    expect(screen.getByRole('status')).toHaveTextContent('0 active mistakes');
    expect(document.querySelector('.mistake-row')).toBeNull();
    expect(screen.queryByRole('link', { name: /Re-test all mistakes/ })).not.toBeInTheDocument();
    expect((await api.getProgress()).summary.activeMistakes).toBe(0);
    expect(await api.getMistakes()).toEqual([]);
  });

  it('uses Mistakes-re-test copy in English and Chinese and never claims two correct answers anywhere clear a mistake', async () => {
    const target = 'topics:topic-14:reading';
    const english = setupApp('/mistakes', {
      user: makeUser(),
      entries: { [target]: progressEntry(2, 2, 0, 2) },
      mistakes: [target],
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Mistakes' })).toBeInTheDocument();
    expect(screen.getByText(en.mistakes.lead)).toBeInTheDocument();
    expect(screen.getByText(en.mistakes.retestLead)).toBeInTheDocument();
    expect(document.body.textContent).toContain('two consecutive correct answers in Mistakes re-tests');
    expect(document.body.textContent).not.toContain('twice in a row');
    expect(document.body.textContent).not.toContain('mark it LEARNED and clear it from this list');
    expect(within(mistakeRow()).getByText('Learned')).toBeInTheDocument();
    // A learned-but-active row carries the explanatory tooltip.
    const learnedHint = mistakeRow().querySelector('span[title]');
    expect(learnedHint).not.toBeNull();
    if (!(learnedHint instanceof HTMLElement)) return;
    expect(learnedHint).toHaveAttribute('title', en.mistakes.learnedStillActive);
    english.unmount();

    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const chinese = setupApp('/mistakes', {
      user: makeUser(),
      entries: { [target]: progressEntry(2, 2, 0, 2) },
      mistakes: [target],
    });
    expect(await screen.findByRole('heading', { level: 1, name: '错题' })).toBeInTheDocument();
    expect(screen.getByText(zh.mistakes.lead)).toBeInTheDocument();
    expect(screen.getByText(zh.mistakes.retestLead)).toBeInTheDocument();
    expect(document.body.textContent).toContain('错题重测中连续答对两次');
    expect(document.body.textContent).not.toContain('直到你连续答对两次');
    expect(document.body.textContent).not.toContain('连续答对同一词条两次即可标记为已学会');
    expect(within(mistakeRow()).getByText('已学会')).toBeInTheDocument();
    chinese.unmount();

    // The Progress empty-review copy also points at Mistakes re-tests.
    expect(en.progress.emptyNoMistakes).toContain('Mistakes re-tests');
    expect(zh.progress.emptyNoMistakes).toContain('错题重测中连续答对两次');
  });

  it('shows a learned-but-active mistake in the Progress review list with its real learned state', async () => {
    const target = 'topics:topic-14:reading';
    const entry = entryFor(target);
    setupApp('/progress', {
      user: makeUser(),
      entries: { [target]: progressEntry(2, 2, 0, 2) },
      mistakes: [target],
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Progress' })).toBeInTheDocument();
    const section = screen
      .getByRole('heading', { level: 2, name: 'Worth another look' })
      .closest('section') as HTMLElement;
    expect(within(section).getByText('1 to revisit')).toBeInTheDocument();
    const row = within(section).getByText(entry.term).closest('.review-row');
    if (!(row instanceof HTMLElement)) throw new Error('No review row');
    expect(within(row).getByText('Learned')).toBeInTheDocument();
    expect(row.querySelector('span[title]')?.getAttribute('title')).toBe(
      en.mistakes.learnedStillActive,
    );
  });

  it('keeps a Review Words correct answer (unscoped) from clearing an active mistake', async () => {
    const target = 'topics:topic-14:reading';
    const entry = entryFor(target);
    const { mock, user } = setupApp('/test/topics/topic-14/spelling?count=all&shuffle=0', {
      user: makeUser({ defaultMode: 'spelling' }),
    });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const session = mock.sessions[0];
    if (!session) throw new Error('No session');
    const entries = session.entryIds.map((entryId) => getGeneratedEntry(entryId));
    const first = entryFor(target);
    expect(entries[0]?.id).toBe(target);

    // Initial round: first answer wrong (activates the mistake), rest correct.
    for (let index = 0; index < entries.length; index += 1) {
      const current = entries[index] as Entry;
      await submitSpelling(user, current, index !== 0);
      await user.click(screen.getByRole('button', { name: 'Next' }));
      if (index < entries.length - 1) {
        expect(await screen.findByText(`Question ${index + 2} of 6`)).toBeInTheDocument();
      }
    }
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });

    // Review Words re-asks the missed word without sessionId (unscoped).
    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    expect(document.querySelector('.prompt-gloss-block')).toHaveTextContent(entry.clue);
    await submitSpelling(user, first, true);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Outstanding work!' }),
    ).toBeInTheDocument();

    // The unscoped Review Words correct neither increments nor clears the row.
    expect(mock.mistakes.get(target)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });
    expect(mock.entries[target]?.learned).toBe(false);
    expect(await api.getMistakes()).toHaveLength(1);
    expect((await api.getProgress()).summary.activeMistakes).toBe(1);
  });
});