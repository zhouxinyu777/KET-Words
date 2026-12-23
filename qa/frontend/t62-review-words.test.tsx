import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../src/App';
import { AuthProvider } from '../../src/context/AuthContext';
import { PreferencesProvider } from '../../src/context/PreferencesContext';
import { I18nProvider, LANGUAGE_STORAGE_KEY } from '../../src/i18n/I18nContext';
import { resetEffectRuntime } from '../../src/lib/effectsRuntime';
import { getGloss } from '../../src/lib/gloss';
import { MockApi, getGeneratedEntry, makeUser, type MockApiOptions } from '../../src/test/mockApi';
import type { Entry, PracticeMode } from '../../src/types';

/**
 * Independent QA verification for t62 / R25 (Review Words follow-up phase):
 *   REVIEW-01  trigger after the initial round, first queue, same mode, scopes/modes
 *   REVIEW-02  re-queue loop, pass order, termination and fresh options
 *   REVIEW-03  official initial result vs review acknowledgment; sessionId/no-sessionId
 *              accounting; strict mistake behavior for unscoped review answers
 *   REVIEW-04  EN/中文 labels (Review Words / 复习单词; never Recall Words; Word recall
 *              mode unchanged), accessible announcements, results acknowledgment
 *   REVIEW-05  navigation/feedback/combo/audio/learned coherence, guest mistakes re-test
 *
 * Real app + product MockApi in jsdom; no Playwright/Chromium/browser automation.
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
  resetEffectRuntime();
  window.localStorage.clear();
  document.documentElement.lang = 'en';
  document.documentElement.dataset.theme = 'dark';
  for (const mock of Object.values(audioMocks)) mock.mockClear();
  speechMocks.speakWord.mockClear();
  speechMocks.primeSpeech.mockClear();
  speechMocks.canSpeak.mockReturnValue(true);
});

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
  return api.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/complete'));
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

/** Answers every initial question (correct except the given wrong ids) and advances. */
async function answerInitialRound(
  user: ReturnType<typeof userEvent.setup>,
  entries: readonly Entry[],
  wrongIds: readonly string[] = [],
): Promise<void> {
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entryAt(entries, index);
    const correct = !wrongIds.includes(entry.id);
    await submitCurrent(user, entry, correct);
    await advance(user, correct ? 'next' : 'ok');
    if (index < entries.length - 1) {
      expect(await screen.findByText(`Question ${index + 2} of ${entries.length}`)).toBeInTheDocument();
    }
  }
}

function metricValue(label: string): string {
  const labelElement = screen.getByText(label, { selector: '.metric-label' });
  return labelElement.closest('.metric')?.querySelector('.metric-value')?.textContent ?? '';
}

function stage(): HTMLElement {
  const element = document.querySelector('.quiz-stage');
  if (!(element instanceof HTMLElement)) throw new Error('No quiz stage');
  return element;
}

/* --------------------------------------------------------------------------
   REVIEW-01 — trigger, first queue, same mode, scopes and modes
   -------------------------------------------------------------------------- */

describe('R25 Review Words', () => {
  it('[REVIEW-01] starts only after the initial round with misses and reviews the missed entries in initial question order with the same mode', async () => {
    const { api, user } = setup(GROUP_PATH, { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);
    const missed = [entryAt(entries, 1), entryAt(entries, 3)];
    const missedIds = missed.map((entry) => entry.id);

    for (let index = 0; index < entries.length; index += 1) {
      const entry = entryAt(entries, index);
      const correct = !missedIds.includes(entry.id);
      await submitCurrent(user, entry, correct);
      // Never before the initial round is complete.
      expect(screen.queryByText('Review Words')).not.toBeInTheDocument();
      await advance(user, correct ? 'next' : 'ok');
      if (index < entries.length - 1) {
        expect(await screen.findByText(`Question ${index + 2} of 6`)).toBeInTheDocument();
      }
    }

    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Nice progress!' })).not.toBeInTheDocument();
    expect(stage()).toHaveAttribute('data-phase', 'review');
    expect(stage()).toHaveAttribute('data-review-pass', '1');
    expect(document.querySelector('.prompt-word')).toHaveTextContent(missed[0]?.term ?? '');
    expect(screen.getByText('Review progress')).toBeInTheDocument();
    expect(screen.getByText('Review question 1 of 2')).toBeInTheDocument();
    expect(screen.getByText('Pass 1 · Meaning match')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    // Official counters still show the initial round only.
    expect(metricValue('Correct')).toBe('4');
    expect(metricValue('Accuracy')).toBe('67%');

    await submitCurrent(user, missed[0] as Entry, true);
    await advance(user, 'next');
    expect(await screen.findByText('Review question 2 of 2')).toBeInTheDocument();
    expect(document.querySelector('.prompt-word')).toHaveTextContent(missed[1]?.term ?? '');
    await submitCurrent(user, missed[1] as Entry, true);
    await advance(user, 'next');

    expect(await screen.findByRole('heading', { level: 1, name: 'Nice progress!' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Score: 67 percent' })).toHaveTextContent('4 / 6');
    expect(await screen.findByText('Review Words cleared')).toBeInTheDocument();

    const calls = answerCalls(api);
    expect(calls).toHaveLength(8);
    for (const call of calls.slice(0, 6)) {
      expect(call.body).toMatchObject({ sessionId: api.sessions[0]?.id });
    }
    for (const call of calls.slice(6)) {
      expect(call.body).not.toHaveProperty('sessionId');
    }
  });

  it('[REVIEW-01] bypasses Review Words entirely when every initial answer is correct', async () => {
    const { api, user } = setup(GROUP_PATH, { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);
    await answerInitialRound(user, entries);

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
    for (const call of calls) expect(call.body).toMatchObject({ sessionId: session?.id });
  });

  it('[REVIEW-01] covers the library (zh-en/Word recall) and all-libraries scopes', async () => {
    // Library scope, Word recall mode: the mode name stays "Word recall".
    const library = setup('/test/units/all/zh-en?count=10&shuffle=0', { user: makeUser() });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const libraryEntries = initialEntries(library.api);
    const libraryMiss = entryAt(libraryEntries, 0);
    await answerInitialRound(library.user, libraryEntries, [libraryMiss.id]);
    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    expect(screen.getByText('Pass 1 · Word recall')).toBeInTheDocument();
    expect(screen.getByText('Review question 1 of 1')).toBeInTheDocument();
    await submitCurrent(library.user, libraryMiss, true);
    await advance(library.user, 'next');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Outstanding work!' }),
    ).toBeInTheDocument();
    const librarySession = library.api.sessions[0];
    expect(librarySession).toMatchObject({
      scopeType: 'library',
      libraryId: 'units',
      status: 'completed',
      correct: 9,
      total: 10,
    });
    expect(library.api.sessions).toHaveLength(1);
    library.unmount();

    // All-libraries scope.
    const all = setup('/test/libraries/all/en-zh?count=10&shuffle=0', { user: makeUser() });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const allEntries = initialEntries(all.api);
    const allMiss = entryAt(allEntries, 2);
    await answerInitialRound(all.user, allEntries, [allMiss.id]);
    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    expect(screen.getByText('Review question 1 of 1')).toBeInTheDocument();
    await submitCurrent(all.user, allMiss, true);
    await advance(all.user, 'next');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Outstanding work!' }),
    ).toBeInTheDocument();
    const allSession = all.api.sessions[0];
    expect(allSession).toMatchObject({
      scopeType: 'libraries',
      libraryId: null,
      groupId: null,
      status: 'completed',
      correct: 9,
      total: 10,
    });
    expect(all.api.sessions).toHaveLength(1);
    all.unmount();
  });

  it('[REVIEW-01] keeps each mixed-mode assignment and spelling in review with a fresh empty spelling input', async () => {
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

    for (const entry of wrong) {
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
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(document.querySelector('.review-result')).toHaveTextContent(
      `You reviewed ${wrong.length} missed words until each was correct.`,
    );
    const session = api.sessions[0];
    expect(session).toMatchObject({
      status: 'completed',
      correct: initialCorrect,
      total: entries.length,
    });
    const calls = answerCalls(api);
    expect(
      calls.slice(entries.length).every((call) => !('sessionId' in (call.body as object))),
    ).toBe(true);
  });

  /* ------------------------------------------------------------------------
     REVIEW-02 — re-queue loop, pass order, termination, fresh options
     ------------------------------------------------------------------------ */

  it('[REVIEW-02] re-queues wrong review words after the current pass, never re-queues correct ones, and regenerates fresh options', async () => {
    const { api, user } = setup(GROUP_PATH, { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);
    const wrong = [entryAt(entries, 0), entryAt(entries, 2), entryAt(entries, 4)];
    await answerInitialRound(user, entries, wrong.map((entry) => entry.id));

    // Pass 1: wrong, correct, wrong.
    expect(document.querySelector('.prompt-word')).toHaveTextContent(wrong[0]?.term ?? '');
    const firstOptions = answerOptions();
    const firstOccurrence = stage().dataset.occurrence;
    await submitCurrent(user, wrong[0] as Entry, false);
    expect(document.querySelector('.review-announcement')).toHaveTextContent(
      `${wrong[0]?.term} will come back in Review Words pass 2.`,
    );
    // The wrong entry does not jump ahead of the remaining current-pass entries.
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
    expect(stage()).toHaveAttribute('data-review-pass', '2');
    expect(document.querySelector('.review-phase__meta')).toHaveTextContent('Pass 2 · Meaning match');
    expect(document.querySelector('.prompt-word')).toHaveTextContent(wrong[0]?.term ?? '');
    const secondOptions = answerOptions();
    for (const previous of firstOptions) expect(secondOptions).not.toContain(previous);
    expect(stage().dataset.occurrence).not.toBe(firstOccurrence);
    await submitCurrent(user, wrong[0] as Entry, true);
    await advance(user, 'next');
    expect(await screen.findByText('Review question 2 of 2')).toBeInTheDocument();
    expect(document.querySelector('.prompt-word')).toHaveTextContent(wrong[2]?.term ?? '');
    await submitCurrent(user, wrong[2] as Entry, false);
    await advance(user, 'ok');

    // Pass 3 contains only the still-wrong word; a clean pass finishes.
    expect(await screen.findByText('Review question 1 of 1')).toBeInTheDocument();
    expect(stage()).toHaveAttribute('data-review-pass', '3');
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
    expect(session).toMatchObject({ status: 'completed', correct: 3, total: 6 });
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
    for (const call of calls.slice(6)) expect(call.body).not.toHaveProperty('sessionId');
  });

  /* ------------------------------------------------------------------------
     REVIEW-03 — official initial result vs review acknowledgment/accounting
     ------------------------------------------------------------------------ */

  it('[REVIEW-03] keeps the initial round official, acknowledges review, and sends review answers without sessionId while unscoped review corrects never clear an active mistake', async () => {
    const { api, user } = setup(GROUP_PATH, { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);
    const missed = entryAt(entries, 1);
    await answerInitialRound(user, entries, [missed.id]);

    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    expect(metricValue('Correct')).toBe('5');
    expect(metricValue('Accuracy')).toBe('83%');
    expect(api.sessions[0]?.status).toBe('active');
    expect(completeCalls(api)).toHaveLength(0);
    // The initial wrong answer created an active mistake.
    expect(api.mistakes.get(missed.id)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });

    await submitCurrent(user, missed, true);
    await advance(user, 'next');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Outstanding work!' }),
    ).toBeInTheDocument();

    // Official result is initial-only: 5 / 6, one missed row, review acknowledgment separate.
    expect(screen.getByRole('img', { name: 'Score: 83 percent' })).toHaveTextContent('5 / 6');
    expect(screen.getByRole('heading', { level: 2, name: 'Worth another look' })).toBeInTheDocument();
    expect(document.querySelectorAll('.missed-row')).toHaveLength(1);
    const reviewResult = document.querySelector('.review-result');
    expect(reviewResult).toHaveAttribute('role', 'status');
    expect(reviewResult).toHaveTextContent('Review Words cleared');
    expect(reviewResult).toHaveTextContent(
      'You reviewed 1 missed word until each was correct. Review answers are not part of your official score.',
    );
    const session = api.sessions[0];
    expect(session).toMatchObject({ status: 'completed', correct: 5, total: 6 });
    expect(api.sessions).toHaveLength(1);
    expect(completeCalls(api)).toHaveLength(1);

    const calls = answerCalls(api);
    expect(calls).toHaveLength(7);
    for (const call of calls.slice(0, 6)) {
      expect(call.body).toMatchObject({ sessionId: session?.id });
    }
    expect(calls[6]?.body).toEqual({
      entryId: missed.id,
      mode: 'en-zh',
      answer: getGloss(missed),
    });
    expect(calls[6]?.body).not.toHaveProperty('sessionId');

    // Review corrects still update global progress (one correct after the wrong
    // answer -> streak 1, not learned), but the unscoped correct does not clear
    // or advance the strict MISTAKES-only streak.
    expect(api.entries[missed.id]).toMatchObject({
      seen: 2,
      correct: 1,
      wrong: 1,
      correctStreak: 1,
      learned: false,
    });
    expect(api.mistakes.get(missed.id)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });
    expect(api.progressResponse().summary.activeMistakes).toBe(1);
    expect(api.mistakesResponse().map((mistake) => mistake.entryId)).toEqual([missed.id]);

    // No Review Words-specific endpoint or server change is used by the frontend.
    const allowedPrefixes = [
      '/api/auth/',
      '/api/libraries',
      '/api/progress',
      '/api/mistakes',
      '/api/ranking',
      '/api/sessions',
      '/api/answers',
    ];
    for (const call of api.calls) {
      expect(allowedPrefixes.some((prefix) => call.path.startsWith(prefix))).toBe(true);
      expect(call.path.toLowerCase()).not.toContain('review');
    }
  });

  /* ------------------------------------------------------------------------
     REVIEW-04 — EN/中文 labels, accessibility, results acknowledgment
     ------------------------------------------------------------------------ */

  it('[REVIEW-04] labels and announces Review Words accessibly in English, switches to 复习单词 live, and acknowledges review in Chinese results without any Recall Words naming', async () => {
    const { api, user } = setup(GROUP_PATH, { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);
    const missed = entryAt(entries, 0);
    await answerInitialRound(user, entries, [missed.id]);

    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    expect(document.querySelector('.review-phase__label')).toHaveTextContent('Review Words');
    expect(document.querySelector('.review-phase__meta')).toHaveTextContent('Pass 1 · Meaning match');
    expect(screen.getByText('Review progress')).toBeInTheDocument();
    expect(screen.getByText('Review question 1 of 1')).toBeInTheDocument();
    const announcement = document.querySelector('.review-announcement');
    expect(announcement).toHaveAttribute('role', 'status');
    expect(announcement).toHaveAttribute('aria-live', 'polite');
    expect(announcement).toHaveAttribute('aria-atomic', 'true');
    expect(announcement).toHaveTextContent('Review Words started: 1 missed word to review.');
    expect(document.querySelector('h1.sr-only')).toHaveTextContent('Review Words');
    expect(document.body.textContent ?? '').not.toContain('Recall Words');
    expect(document.body.textContent ?? '').not.toContain('回忆');

    // Wrong review answer: requeue announcement, still accessible.
    await submitCurrent(user, missed, false);
    expect(document.querySelector('.review-announcement')).toHaveTextContent(
      `${missed.term} will come back in Review Words pass 2.`,
    );
    expect(document.querySelector('.review-announcement')).toHaveAttribute('role', 'status');

    // Live switch to Chinese re-translates the phase, progress, aria and announcement.
    await user.click(screen.getByRole('button', { name: '中文' }));
    expect(await screen.findByText('复习单词')).toBeInTheDocument();
    expect(screen.getByText('复习进度')).toBeInTheDocument();
    expect(screen.getByText('复习第 1 / 1 题')).toBeInTheDocument();
    expect(screen.getByText('第 1 轮 · 英译中')).toBeInTheDocument();
    expect(document.querySelector('h1.sr-only')).toHaveTextContent('复习单词');
    expect(document.querySelector('.review-announcement')).toHaveTextContent(
      `${missed.term} 将在第 2 轮复习中再次出现。`,
    );
    expect(document.body.textContent ?? '').not.toContain('Review Words');
    expect(document.body.textContent ?? '').not.toContain('Recall Words');

    await advance(user, 'ok');
    expect(await screen.findByText('复习第 1 / 1 题')).toBeInTheDocument();
    expect(screen.getByText('第 2 轮 · 英译中')).toBeInTheDocument();
    await submitCurrent(user, missed, true);
    await advance(user, 'next');

    const reviewResult = document.querySelector('.review-result');
    expect(reviewResult).toHaveAttribute('role', 'status');
    expect(reviewResult).toHaveTextContent('复习单词已完成');
    expect(reviewResult).toHaveTextContent(
      '你已复习 1 个错词，直到全部答对。复习答题不计入正式成绩。',
    );
    expect(document.body.textContent ?? '').not.toContain('Recall Words');
    expect(api.sessions[0]).toMatchObject({ correct: 5, total: 6, status: 'completed' });
  });

  /* ------------------------------------------------------------------------
     REVIEW-05 — navigation, feedback, combo, audio, learned, guest
     ------------------------------------------------------------------------ */

  it('[REVIEW-05] keeps PREVIOUS/NEXT read-only on a revisited review answer and never bypasses the queue', async () => {
    const { api, user } = setup(GROUP_PATH, { user: makeUser() });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);
    const missed = [entryAt(entries, 0), entryAt(entries, 1)];
    await answerInitialRound(user, entries, missed.map((entry) => entry.id));

    expect(await screen.findByText('Review question 1 of 2')).toBeInTheDocument();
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
    // A revisited answered review question never re-arms auto-advance or re-submits.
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
    expect(completeCalls(api)).toHaveLength(1);
  });

  it('[REVIEW-05] keeps feedback, combo, auto-advance and auto-play coherent in review', async () => {
    const { api, user } = setup(GROUP_PATH, { user: makeUser({ autoPlayAudio: true }) });
    expect(await screen.findByText('Question 1 of 6')).toBeInTheDocument();
    const entries = initialEntries(api);
    const missed = entryAt(entries, 0);
    await answerInitialRound(user, entries, [missed.id]);

    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    // Combo = consecutive correct across the quiz, review included: 5 initial
    // correct answers after the miss, then the review question starts at x5.
    expect(metricValue('Combo')).toBe('x5');
    // en-zh auto-play speaks the review occurrence too.
    const spokenTerm = missed.term.replace(/\s*\/\s*/g, ' or ');
    await waitFor(() => expect(speechMocks.speakWord).toHaveBeenLastCalledWith(spokenTerm));

    // Let the previous answer's short effect-hold window elapse (a real user
    // reads the question), then a wrong review answer waits for OK (no
    // auto-advance), resets combo and plays the wrong cue.
    await new Promise((resolve) => setTimeout(resolve, 300));
    const wrongCueBefore = audioMocks.playWrongFeedback.mock.calls.length;
    await submitCurrent(user, missed, false);
    expect(audioMocks.playWrongFeedback.mock.calls.length).toBeGreaterThan(wrongCueBefore);
    expect(metricValue('Combo')).toBe('x0');
    await new Promise((resolve) => setTimeout(resolve, 950));
    expect(screen.getByText('Review question 1 of 1')).toBeInTheDocument();
    expect(stage()).toHaveAttribute('data-review-pass', '1');
    expect(answerCalls(api)).toHaveLength(7);
    // No false LEARNED badge: one review correct after the initial wrong is streak 1.
    expect(document.querySelector('.learned-badge')).toBeNull();

    await advance(user, 'ok');
    expect(await screen.findByText('Review question 1 of 1')).toBeInTheDocument();
    expect(stage()).toHaveAttribute('data-review-pass', '2');

    // A correct review answer auto-advances into results (no NEXT click), plays
    // the success cue and is still not LEARNED (correctStreak 1).
    const successCueBefore = audioMocks.playSuccessChime.mock.calls.length;
    await submitCurrent(user, missed, true);
    expect(audioMocks.playSuccessChime.mock.calls.length).toBeGreaterThan(successCueBefore);
    expect(document.querySelector('.learned-badge')).toBeNull();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Outstanding work!' }, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(document.querySelector('.review-result')).toHaveTextContent(
      'You reviewed 1 missed word until each was correct.',
    );
    expect(completeCalls(api)).toHaveLength(1);
    expect(api.sessions[0]).toMatchObject({ status: 'completed', correct: 5, total: 6 });
    expect(api.entries[missed.id]).toMatchObject({ correctStreak: 1, learned: false });
  });

  it('[REVIEW-05] works for Review Words in a guest mistakes re-test and the unscoped review correct leaves the active mistake', async () => {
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
    await submitCurrent(user, entryAt(entries, 1), true);
    await advance(user, 'next');

    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    expect(document.querySelector('.prompt-word')).toHaveTextContent(missed.term);
    await submitCurrent(user, missed, true);
    await advance(user, 'next');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Good effort!' }),
    ).toBeInTheDocument();
    expect(document.querySelector('.review-result')).toHaveTextContent(
      'You reviewed 1 missed word until each was correct.',
    );
    const session = api.sessions[0];
    expect(session).toMatchObject({
      scopeType: 'mistakes',
      status: 'completed',
      correct: 1,
      total: 2,
    });
    expect(api.sessions).toHaveLength(1);
    // The unscoped review correct does not resolve or advance the strict mistake.
    expect(api.mistakes.get(missed.id)).toMatchObject({ active: true, mistakesCorrectStreak: 0 });
    expect(api.mistakesResponse().map((mistake) => mistake.entryId)).toContain(missed.id);
    expect(api.progressResponse().summary.activeMistakes).toBeGreaterThanOrEqual(1);
  });
});
