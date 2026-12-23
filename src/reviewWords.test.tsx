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
import { getGloss } from './lib/gloss';
import { MockApi, getGeneratedEntry, makeUser, type MockApiOptions } from './test/mockApi';
import type { Entry, PracticeMode } from './types';

const GROUP_PATH = '/test/topics/topic-14/en-zh?count=all&shuffle=0';
const MODE_NAMES: Record<PracticeMode, string> = {
  'en-zh': 'Meaning match',
  'zh-en': 'Word recall',
  spelling: 'Spelling',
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

function setup(path: string, options: MockApiOptions = {}) {
  const api = new MockApi(options);
  api.install();
  return { api, ...renderApp(path) };
}

function entryAt(entries: readonly Entry[], index: number): Entry {
  const entry = entries[index];
  if (!entry) throw new Error(`Missing entry at ${index}`);
  return entry;
}

function initialEntries(api: MockApi): Entry[] {
  const session = api.sessions[0];
  if (!session) throw new Error('Missing session');
  return session.entryIds.map((entryId) => getGeneratedEntry(entryId));
}

function answerCalls(api: MockApi) {
  return api.calls.filter((call) => call.method === 'POST' && call.path === '/api/answers');
}

function completeCalls(api: MockApi) {
  return api.calls.filter(
    (call) => call.method === 'POST' && call.path.endsWith('/complete'),
  );
}

function answerOptions(): HTMLElement[] {
  const group = document.querySelector('.answers');
  if (!group) return [];
  return Array.from(group.querySelectorAll('button'));
}

function optionText(index: number, entry: Entry): string {
  const letter = String.fromCharCode(65 + index);
  const pos = entry.pos.length > 0 ? `${entry.pos.join('/')}.` : '';
  return `${letter}${pos}${entry.clue}`;
}

function correctMeaningOptionFor(entry: Entry): HTMLElement {
  const option = answerOptions().find(
    (candidate, index) => candidate.textContent === optionText(index, entry),
  );
  if (!option) throw new Error(`No correct meaning option for ${entry.term}`);
  return option;
}

function wrongMeaningOptionFor(entry: Entry): HTMLElement {
  const option = answerOptions().find(
    (candidate, index) => candidate.textContent !== optionText(index, entry),
  );
  if (!option) throw new Error(`No wrong meaning option for ${entry.term}`);
  return option;
}

function optionTerm(option: HTMLElement): string {
  return option.querySelector('.answer-term')?.textContent ?? '';
}

function correctWordRecallOptionFor(entry: Entry): HTMLElement {
  const option = answerOptions().find((candidate) => optionTerm(candidate) === entry.term);
  if (!option) throw new Error(`No correct Word recall option for ${entry.term}`);
  return option;
}

function wrongWordRecallOptionFor(entry: Entry): HTMLElement {
  const option = answerOptions().find((candidate) => optionTerm(candidate) !== entry.term);
  if (!option) throw new Error(`No wrong Word recall option for ${entry.term}`);
  return option;
}

/** The mode currently on screen: the prompt, spelling form, or Word recall options. */
function detectMode(): PracticeMode {
  if (document.querySelector('.prompt-word')) return 'en-zh';
  if (document.querySelector('.spelling-form')) return 'spelling';
  return 'zh-en';
}

function advanceButton(via: 'ok' | 'next'): HTMLButtonElement {
  const selector = via === 'ok' ? '.feedback__ok' : '.quiz-nav .btn-primary';
  const button = document.querySelector(selector);
  if (!(button instanceof HTMLButtonElement)) throw new Error(`No ${via} button`);
  return button;
}

async function advance(
  user: ReturnType<typeof userEvent.setup>,
  via: 'ok' | 'next',
): Promise<void> {
  const button = advanceButton(via);
  expect(button).toBeEnabled();
  await user.click(button);
}

/**
 * Answers the visible question in whatever mode it is rendered, then waits for
 * the recorded feedback. It does not advance, so callers control OK/NEXT or
 * auto-advance timing.
 */
async function submitCurrent(
  user: ReturnType<typeof userEvent.setup>,
  entry: Entry,
  correct: boolean,
): Promise<PracticeMode> {
  const mode = detectMode();
  if (mode === 'spelling') {
    const input = document.querySelector('.spelling-input');
    if (!(input instanceof HTMLInputElement)) throw new Error('No spelling input');
    await user.type(input, correct ? entry.term : 'zzzz');
    const check = document.querySelector('.spelling-form .btn-primary');
    if (!(check instanceof HTMLButtonElement)) throw new Error('No spelling check button');
    await user.click(check);
  } else if (mode === 'en-zh') {
    await user.click(correct ? correctMeaningOptionFor(entry) : wrongMeaningOptionFor(entry));
  } else {
    await user.click(
      correct ? correctWordRecallOptionFor(entry) : wrongWordRecallOptionFor(entry),
    );
  }
  await waitFor(() => {
    const feedback = document.querySelector('.feedback');
    expect(feedback).not.toBeNull();
    expect(feedback).toHaveClass(correct ? 'feedback--correct' : 'feedback--incorrect');
  });
  return mode;
}

/** Answers the first round (correct except the given wrong ids) and advances. */
async function answerInitialRound(
  user: ReturnType<typeof userEvent.setup>,
  entries: readonly Entry[],
  wrongIds: readonly string[],
  labels: {
    questionCounter?: (index: number, total: number) => string;
    reviewLabel?: string;
  } = {},
) {
  const questionCounter =
    labels.questionCounter ?? ((index: number, total: number) => `Question ${index} of ${total}`);
  const reviewLabel = labels.reviewLabel ?? 'Review Words';
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entryAt(entries, index);
    const correct = !wrongIds.includes(entry.id);
    await submitCurrent(user, entry, correct);
    await advance(user, correct ? 'next' : 'ok');
    if (index < entries.length - 1) {
      expect(
        await screen.findByText(questionCounter(index + 2, entries.length)),
      ).toBeInTheDocument();
    }
  }
  // The last initial answer has now been advanced; review or results follows.
  await screen.findByText(reviewLabel);
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = 'en';
  document.documentElement.dataset.theme = 'dark';
});

describe('Review Words follow-up phase', () => {
  it('starts only after the initial round with misses, reviews them in order, and keeps the official result initial-only', async () => {
    const { api, user } = setup(GROUP_PATH, { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);
    const missed = [entryAt(entries, 1), entryAt(entries, 3)];
    const missedIds = missed.map((entry) => entry.id);

    for (let index = 0; index < entries.length; index += 1) {
      const entry = entryAt(entries, index);
      const correct = !missedIds.includes(entry.id);
      await submitCurrent(user, entry, correct);
      // Still in the initial round: no Review Words label before advancing the last one.
      expect(screen.queryByText('Review Words')).not.toBeInTheDocument();
      await advance(user, correct ? 'next' : 'ok');
      if (index < entries.length - 1) {
        expect(await screen.findByText(`Question ${index + 2} of 6`)).toBeInTheDocument();
      }
    }

    // Review Words follows the initial round before results/session completion.
    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Nice progress!' })).not.toBeInTheDocument();
    expect(document.querySelector('.quiz-stage')).toHaveAttribute('data-phase', 'review');
    expect(document.querySelector('.quiz-stage')).toHaveAttribute('data-review-pass', '1');
    expect(document.querySelector('.prompt-word')).toHaveTextContent(missed[0]?.term ?? '');
    expect(screen.getByText('Review progress')).toBeInTheDocument();
    expect(screen.getByText('Review question 1 of 2')).toBeInTheDocument();
    expect(screen.getByText('Pass 1 · Meaning match')).toBeInTheDocument();
    expect(document.querySelector('.review-announcement')).toHaveTextContent(
      'Review Words started: 2 missed words to review.',
    );
    expect(document.querySelector('h1.sr-only')).toHaveTextContent('Review Words');
    // Official metrics stay at the initial round while review progresses.
    const metrics = screen.getByRole('region', { name: 'Round statistics' });
    expect(within(metrics).getByText('4')).toBeInTheDocument();
    expect(within(metrics).getByText('67%')).toBeInTheDocument();
    expect(api.sessions[0]?.status).toBe('active');
    expect(completeCalls(api)).toHaveLength(0);

    // First review answer: same entry and same mode, no sessionId.
    await submitCurrent(user, missed[0] as Entry, true);
    await advance(user, 'next');
    expect(await screen.findByText('Review question 2 of 2')).toBeInTheDocument();
    expect(document.querySelector('.prompt-word')).toHaveTextContent(missed[1]?.term ?? '');
    await submitCurrent(user, missed[1] as Entry, true);
    // Before leaving the last review question, official counters are still initial-only.
    const metricsAfterReview = screen.getByRole('region', { name: 'Round statistics' });
    expect(within(metricsAfterReview).getByText('4')).toBeInTheDocument();
    expect(within(metricsAfterReview).getByText('67%')).toBeInTheDocument();
    await advance(user, 'next');

    // Results: official score from the initial round, plus a clear review acknowledgment.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Nice progress!' }),
    ).toBeInTheDocument();
    const ring = screen.getByRole('img', { name: 'Score: 67 percent' });
    expect(ring).toHaveTextContent('4 / 6');
    const reviewResult = document.querySelector('.review-result');
    expect(reviewResult).not.toBeNull();
    expect(reviewResult).toHaveAttribute('role', 'status');
    expect(reviewResult).toHaveTextContent('Review Words cleared');
    expect(reviewResult).toHaveTextContent(
      'You reviewed 2 missed words until each was correct. Review answers are not part of your official score.',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Worth another look' })).toBeInTheDocument();
    expect(document.querySelectorAll('.missed-row')).toHaveLength(2);
    expect(screen.queryByText('Clean sweep')).not.toBeInTheDocument();

    const session = api.sessions[0];
    expect(session?.status).toBe('completed');
    expect(session?.correct).toBe(4);
    expect(session?.total).toBe(6);
    expect(api.sessions).toHaveLength(1);
    expect(completeCalls(api)).toHaveLength(1);

    const calls = answerCalls(api);
    expect(calls).toHaveLength(8);
    for (const call of calls.slice(0, 6)) {
      expect(call.body).toMatchObject({ sessionId: session?.id });
    }
    expect(calls[6]?.body).toEqual({
      entryId: missed[0]?.id,
      mode: 'en-zh',
      answer: getGloss(missed[0] as Entry),
    });
    expect(calls[7]?.body).toEqual({
      entryId: missed[1]?.id,
      mode: 'en-zh',
      answer: getGloss(missed[1] as Entry),
    });
    for (const call of calls.slice(6)) {
      expect(call.body).not.toHaveProperty('sessionId');
    }
    // Review answers still update the existing progress paths.
    expect(api.entries[missed[0]?.id ?? '']).toMatchObject({
      seen: 2,
      correct: 1,
      wrong: 1,
      correctStreak: 1,
      learned: false,
    });
  });

  it('re-queues wrong review words after the current pass, never re-queues correct ones, and regenerates options', async () => {
    const { api, user } = setup(GROUP_PATH, { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);
    const wrong = [entryAt(entries, 0), entryAt(entries, 2), entryAt(entries, 4)];
    await answerInitialRound(user, entries, wrong.map((entry) => entry.id));

    // Pass 1: wrong, correct, wrong.
    expect(document.querySelector('.prompt-word')).toHaveTextContent(wrong[0]?.term ?? '');
    const firstOptions = answerOptions();
    const firstOccurrence = (document.querySelector('.quiz-stage') as HTMLElement).dataset
      .occurrence;
    await submitCurrent(user, wrong[0] as Entry, false);
    expect(document.querySelector('.review-announcement')).toHaveTextContent(
      `${wrong[0]?.term} will come back in Review Words pass 2.`,
    );
    await advance(user, 'ok');
    expect(await screen.findByText('Review question 2 of 3')).toBeInTheDocument();
    expect(document.querySelector('.prompt-word')).toHaveTextContent(wrong[1]?.term ?? '');
    await submitCurrent(user, wrong[1] as Entry, true);
    await advance(user, 'next');
    expect(await screen.findByText('Review question 3 of 3')).toBeInTheDocument();
    expect(document.querySelector('.prompt-word')).toHaveTextContent(wrong[2]?.term ?? '');
    await submitCurrent(user, wrong[2] as Entry, false);
    await advance(user, 'next');

    // Pass 2 contains exactly the previous pass's wrong entries, in pass order.
    expect(await screen.findByText('Review question 1 of 2')).toBeInTheDocument();
    expect(document.querySelector('.quiz-stage')).toHaveAttribute('data-review-pass', '2');
    expect(document.querySelector('.review-phase__meta')).toHaveTextContent(
      'Pass 2 · Meaning match',
    );
    expect(document.querySelector('.prompt-word')).toHaveTextContent(wrong[0]?.term ?? '');
    const secondOptions = answerOptions();
    for (const previous of firstOptions) expect(secondOptions).not.toContain(previous);
    expect((document.querySelector('.quiz-stage') as HTMLElement).dataset.occurrence).not.toBe(
      firstOccurrence,
    );
    await submitCurrent(user, wrong[0] as Entry, true);
    await advance(user, 'next');
    expect(await screen.findByText('Review question 2 of 2')).toBeInTheDocument();
    expect(document.querySelector('.prompt-word')).toHaveTextContent(wrong[2]?.term ?? '');
    await submitCurrent(user, wrong[2] as Entry, false);
    await advance(user, 'ok');

    // Pass 3 contains only the still-wrong word; a correct pass ends the phase.
    expect(await screen.findByText('Review question 1 of 1')).toBeInTheDocument();
    expect(document.querySelector('.quiz-stage')).toHaveAttribute('data-review-pass', '3');
    expect(document.querySelector('.prompt-word')).toHaveTextContent(wrong[2]?.term ?? '');
    await submitCurrent(user, wrong[2] as Entry, true);
    await advance(user, 'next');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Good effort!' }),
    ).toBeInTheDocument();
    expect(document.querySelector('.review-result')).toHaveTextContent(
      'You reviewed 3 missed words until each was correct.',
    );
    expect(document.querySelectorAll('.missed-row')).toHaveLength(3);
    const session = api.sessions[0];
    expect(session?.status).toBe('completed');
    expect(session?.correct).toBe(3);
    expect(session?.total).toBe(6);

    const calls = answerCalls(api);
    expect(calls).toHaveLength(12);
    for (const call of calls.slice(0, 6)) {
      expect(call.body).toMatchObject({ sessionId: session?.id });
    }
    expect(
      calls.slice(6).map((call) => (call.body as { entryId?: string }).entryId),
    ).toEqual([
      wrong[0]?.id,
      wrong[1]?.id,
      wrong[2]?.id,
      wrong[0]?.id,
      wrong[2]?.id,
      wrong[2]?.id,
    ]);
    for (const call of calls.slice(6)) {
      expect(call.body).not.toHaveProperty('sessionId');
    }
  });

  it('bypasses Review Words entirely when every initial answer is correct', async () => {
    const { api, user } = setup(GROUP_PATH, { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);

    for (let index = 0; index < entries.length; index += 1) {
      await submitCurrent(user, entryAt(entries, index), true);
      await advance(user, 'next');
      if (index < entries.length - 1) {
        expect(await screen.findByText(`Question ${index + 2} of 6`)).toBeInTheDocument();
      }
    }

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Perfect round!' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Review Words')).not.toBeInTheDocument();
    expect(document.querySelector('.review-result')).toBeNull();
    expect(document.querySelector('.review-announcement')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Clean sweep' })).toBeInTheDocument();
    const session = api.sessions[0];
    expect(session?.status).toBe('completed');
    expect(session?.correct).toBe(6);
    expect(session?.total).toBe(6);
    const calls = answerCalls(api);
    expect(calls).toHaveLength(6);
    for (const call of calls) {
      expect(call.body).toMatchObject({ sessionId: session?.id });
    }
  });

  it('keeps each mixed question mode in review, including spelling, with a fresh spelling input', async () => {
    const { api, user } = setup('/test/topics/topic-14/mixed?count=all&shuffle=0', {
      user: makeUser(),
    });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);
    const modeByEntry = new Map<string, PracticeMode>();
    const wrong: Entry[] = [];
    let spellingWrongSeen = false;

    for (let index = 0; index < entries.length; index += 1) {
      const entry = entryAt(entries, index);
      const mode = detectMode();
      modeByEntry.set(entry.id, mode);
      let correct = true;
      if (index === 0) correct = false;
      else if (mode === 'spelling' && !spellingWrongSeen) correct = false;
      else if (index === entries.length - 1 && wrong.length < 2) correct = false;
      if (!correct) {
        wrong.push(entry);
        if (mode === 'spelling') spellingWrongSeen = true;
      }
      await submitCurrent(user, entry, correct);
      await advance(user, correct ? 'next' : 'ok');
      if (index < entries.length - 1) {
        expect(await screen.findByText(`Question ${index + 2} of 6`)).toBeInTheDocument();
      }
    }

    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    expect(wrong.length).toBeGreaterThanOrEqual(2);
    expect(wrong.some((entry) => modeByEntry.get(entry.id) === 'spelling')).toBe(true);

    for (let index = 0; index < wrong.length; index += 1) {
      const entry = entryAt(wrong, index);
      const expectedMode = modeByEntry.get(entry.id) as PracticeMode;
      expect(detectMode()).toBe(expectedMode);
      expect(document.querySelector('.review-phase__meta')).toHaveTextContent(
        MODE_NAMES[expectedMode],
      );
      if (expectedMode === 'spelling') {
        const input = document.querySelector('.spelling-input');
        if (!(input instanceof HTMLInputElement)) throw new Error('No spelling input');
        expect(input).toHaveValue('');
        expect(input).not.toHaveAttribute('readonly');
      }
      await submitCurrent(user, entry, true);
      await advance(user, 'next');
    }

    const initialCorrect = entries.length - wrong.length;
    const accuracy = Math.round((initialCorrect / entries.length) * 100);
    expect(
      await screen.findByRole('img', { name: `Score: ${accuracy} percent` }),
    ).toBeInTheDocument();
    expect(document.querySelector('.review-result')).toHaveTextContent(
      `You reviewed ${wrong.length} missed words until each was correct.`,
    );
    const session = api.sessions[0];
    expect(session?.status).toBe('completed');
    expect(session?.correct).toBe(initialCorrect);
    expect(session?.total).toBe(entries.length);
    const calls = answerCalls(api);
    expect(calls.slice(entries.length).every((call) => !('sessionId' in (call.body as object)))).toBe(
      true,
    );
  });

  it('keeps review navigation read-only on a revisited answer without another POST or timer', async () => {
    const { api, user } = setup(GROUP_PATH, { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);
    const missed = [entryAt(entries, 0), entryAt(entries, 1)];
    await answerInitialRound(user, entries, missed.map((entry) => entry.id));

    // First review question: PREVIOUS and NEXT are properly bounded.
    expect(screen.getByText('Review question 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    await submitCurrent(user, missed[0] as Entry, true);
    await advance(user, 'next');
    expect(await screen.findByText('Review question 2 of 2')).toBeInTheDocument();
    expect(document.querySelector('.prompt-word')).toHaveTextContent(missed[1]?.term ?? '');
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();

    const callsBefore = answerCalls(api).length;
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Review question 1 of 2')).toBeInTheDocument();
    expect(document.querySelector('.prompt-word')).toHaveTextContent(missed[0]?.term ?? '');
    expect(document.querySelector('.feedback')).toHaveTextContent('Correct!');
    for (const option of answerOptions()) expect(option).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(answerCalls(api)).toHaveLength(callsBefore);

    // A revisited answered review question never re-arms auto-advance.
    await new Promise((resolve) => setTimeout(resolve, 950));
    expect(screen.getByText('Review question 1 of 2')).toBeInTheDocument();
    expect(answerCalls(api)).toHaveLength(callsBefore);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Review question 2 of 2')).toBeInTheDocument();
    await submitCurrent(user, missed[1] as Entry, true);
    await advance(user, 'next');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Nice progress!' }),
    ).toBeInTheDocument();
    expect(document.querySelector('.review-result')).toHaveTextContent(
      'You reviewed 2 missed words until each was correct.',
    );
    expect(completeCalls(api)).toHaveLength(1);
  });

  it('holds a wrong single review word and auto-advances a correct one to results', async () => {
    const { api, user } = setup(GROUP_PATH, { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);
    const missed = entryAt(entries, 0);

    // Initial round: the single miss is answered wrongly; the last (correct)
    // answer auto-advances into Review Words without a NEXT click.
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entryAt(entries, index);
      const correct = index !== 0;
      await submitCurrent(user, entry, correct);
      if (index < entries.length - 1) {
        await advance(user, correct ? 'next' : 'ok');
        expect(await screen.findByText(`Question ${index + 2} of 6`)).toBeInTheDocument();
      }
    }
    expect(
      await screen.findByText('Review Words', undefined, { timeout: 2500 }),
    ).toBeInTheDocument();

    // A wrong review answer stays put until OK/NEXT and creates the next pass.
    expect(screen.getByText('Review question 1 of 1')).toBeInTheDocument();
    await submitCurrent(user, missed, false);
    await new Promise((resolve) => setTimeout(resolve, 950));
    expect(screen.getByText('Review question 1 of 1')).toBeInTheDocument();
    expect(document.querySelector('.quiz-stage')).toHaveAttribute('data-review-pass', '1');
    expect(answerCalls(api)).toHaveLength(7);
    await advance(user, 'ok');
    expect(await screen.findByText('Review question 1 of 1')).toBeInTheDocument();
    expect(document.querySelector('.quiz-stage')).toHaveAttribute('data-review-pass', '2');

    // A correct review answer auto-advances into the results without NEXT.
    await submitCurrent(user, missed, true);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Outstanding work!' }, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(document.querySelector('.review-result')).toHaveTextContent(
      'You reviewed 1 missed word until each was correct.',
    );
    expect(completeCalls(api)).toHaveLength(1);
    expect(api.sessions[0]?.status).toBe('completed');
    expect(api.sessions[0]?.correct).toBe(5);
    expect(api.sessions[0]?.total).toBe(6);
  });

  it('labels and announces Review Words in Chinese, re-translates live, and acknowledges review in Chinese results', async () => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    const { api, user } = setup(GROUP_PATH, { user: makeUser() });
    expect(await screen.findByText('第 1 / 6 题')).toBeInTheDocument();
    const entries = initialEntries(api);
    const missed = entryAt(entries, 0);
    await answerInitialRound(user, entries, [missed.id], {
      questionCounter: (index, total) => `第 ${index} / ${total} 题`,
      reviewLabel: '复习单词',
    });

    expect(await screen.findByText('复习单词')).toBeInTheDocument();
    expect(screen.getByText('复习进度')).toBeInTheDocument();
    expect(screen.getByText('复习第 1 / 1 题')).toBeInTheDocument();
    expect(screen.getByText('第 1 轮 · 英译中')).toBeInTheDocument();
    expect(document.querySelector('h1.sr-only')).toHaveTextContent('复习单词');
    expect(document.querySelector('.review-announcement')).toHaveTextContent(
      '开始复习单词：有 1 个错词需要复习。',
    );

    await submitCurrent(user, missed, false);
    expect(document.querySelector('.review-announcement')).toHaveTextContent(
      `${missed.term} 将在第 2 轮复习中再次出现。`,
    );

    // Switching to English re-translates the phase, progress, aria and announcement live.
    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    expect(screen.getByText('Review progress')).toBeInTheDocument();
    expect(screen.getByText('Review question 1 of 1')).toBeInTheDocument();
    expect(screen.getByText('Pass 1 · Meaning match')).toBeInTheDocument();
    expect(document.querySelector('h1.sr-only')).toHaveTextContent('Review Words');
    expect(document.querySelector('.review-announcement')).toHaveTextContent(
      `${missed.term} will come back in Review Words pass 2.`,
    );

    await user.click(screen.getByRole('button', { name: '中文' }));
    expect(await screen.findByText('复习单词')).toBeInTheDocument();
    await advance(user, 'ok');
    expect(await screen.findByText('复习第 1 / 1 题')).toBeInTheDocument();
    expect(screen.getByText('第 2 轮 · 英译中')).toBeInTheDocument();
    await submitCurrent(user, missed, true);
    await advance(user, 'next');

    expect(
      await screen.findByRole('heading', { level: 1, name: '表现非常出色！' }),
    ).toBeInTheDocument();
    const reviewResult = document.querySelector('.review-result');
    expect(reviewResult).toHaveAttribute('role', 'status');
    expect(reviewResult).toHaveTextContent('复习单词已完成');
    expect(reviewResult).toHaveTextContent(
      '你已复习 1 个错词，直到全部答对。复习答题不计入正式成绩。',
    );
    expect(api.sessions[0]?.correct).toBe(5);
    expect(api.sessions[0]?.total).toBe(6);
  });

  it('names the phase Review Words / 复习单词 and keeps the Word recall mode name unchanged', () => {
    expect(en.quiz.reviewWordsLabel).toBe('Review Words');
    expect(zh.quiz.reviewWordsLabel).toBe('复习单词');
    expect(en.quiz.reviewWordsLabel.toLowerCase()).not.toContain('recall');
    expect(zh.quiz.reviewWordsLabel).not.toContain('回忆');
    expect(en.modes['zh-en'].name).toBe('Word recall');
    expect(zh.modes['zh-en'].name).toBe('中译英');
  });

  it('works for Review Words in an all-libraries round', async () => {
    const { api, user } = setup('/test/libraries/all/en-zh?count=10&shuffle=0', {
      user: makeUser(),
    });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const entries = initialEntries(api);
    expect(entries).toHaveLength(10);
    const missed = entryAt(entries, 0);

    for (let index = 0; index < entries.length; index += 1) {
      const entry = entryAt(entries, index);
      const correct = index !== 0;
      await submitCurrent(user, entry, correct);
      await advance(user, correct ? 'next' : 'ok');
      if (index < entries.length - 1) {
        expect(await screen.findByText(`Question ${index + 2} of 10`)).toBeInTheDocument();
      }
    }

    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    expect(screen.getByText('All libraries')).toBeInTheDocument();
    expect(document.querySelector('.prompt-word')).toHaveTextContent(missed.term);
    await submitCurrent(user, missed, true);
    await advance(user, 'next');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Outstanding work!' }),
    ).toBeInTheDocument();
    expect(document.querySelector('.review-result')).toHaveTextContent(
      'You reviewed 1 missed word until each was correct.',
    );
    const session = api.sessions[0];
    expect(session?.scopeType).toBe('libraries');
    expect(session?.status).toBe('completed');
    expect(session?.correct).toBe(9);
    expect(session?.total).toBe(10);
  });

  it('works for Review Words in a guest mistakes re-test', async () => {
    const guest = makeUser({ id: 'user-guest', username: 'guest' });
    const { api, user } = setup('/test/mistakes/all/en-zh?shuffle=0', {
      user: guest,
      mistakes: ['units:unit-01:able', 'units:unit-01:about'],
    });
    expect(await screen.findByText('Question 1 of 2')).toBeInTheDocument();
    const entries = initialEntries(api);
    const missed = entryAt(entries, 0);
    await submitCurrent(user, missed, false);
    await advance(user, 'ok');
    expect(await screen.findByText('Question 2 of 2')).toBeInTheDocument();
    const second = entryAt(entries, 1);
    await submitCurrent(user, second, true);
    await advance(user, 'next');

    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    expect(document.querySelector('.prompt-word')).toHaveTextContent(missed.term);
    await submitCurrent(user, missed, true);
    await advance(user, 'next');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Good effort!',
      }),
    ).toBeInTheDocument();
    expect(document.querySelector('.review-result')).toHaveTextContent(
      'You reviewed 1 missed word until each was correct.',
    );
    const session = api.sessions[0];
    expect(session?.scopeType).toBe('mistakes');
    expect(session?.status).toBe('completed');
    expect(session?.correct).toBe(1);
    expect(session?.total).toBe(2);
    expect(api.sessions).toHaveLength(1);
  });
});
