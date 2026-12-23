import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  LoaderCircle,
  LogOut,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { BANK_IDS } from '../types';
import type { BankId, Entry, PracticeMode, SessionMode, SessionRecord } from '../types';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useProgress } from '../context/ProgressContext';
import { useVocab } from '../context/VocabContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useI18n, type Messages } from '../i18n/I18nContext';
import {
  api,
  isApiError,
  type AnswerResult,
  type CreateSessionInput,
} from '../lib/api';
import { bankPath, groupPath, isBankId } from '../lib/banks';
import { getComboTier } from '../lib/effects';
import { shouldCelebrateCombo } from '../lib/garden';
import { buildQuizQuestions, letterShape, type QuizOption, type QuizQuestion } from '../lib/quiz';
import {
  buildInitialRound,
  buildReviewPass,
  getReviewPassPosition,
  initialReviewSources,
  reviewPassWrongSources,
  type ReviewSource,
  type RoundQuestion,
} from '../lib/review';
import { useEffects } from '../hooks/useEffects';
import {
  isSessionMode,
  parseSessionCount,
  type RequestedCount,
} from '../lib/modes';
import { canSpeak, speakWord } from '../lib/speech';
import { formatCount, getOverview, getScoreMessage, getSessionAccuracy } from '../lib/stats';
import { resolveSessionEntries } from '../lib/vocab';
import { AudioButton } from '../components/AudioButton';
import { Brand } from '../components/Brand';
import { Gloss } from '../components/Gloss';
import { LanguageToggle } from '../components/LanguageToggle';
import { Metric } from '../components/Metric';
import { ProgressBar } from '../components/ProgressUi';
import { SkipLink } from '../components/SkipLink';
import { ThemeToggle } from '../components/ThemeToggle';

/** A correct answer shows its sign + chime, then advances after this delay. */
const AUTO_ADVANCE_MS = 800;
/** The 10-combo celebration holds the auto-advance briefly so it can be enjoyed. */
const COMBO_CELEBRATION_ADVANCE_MS = 1600;
/** The floating praise ribbon clears after this long (or sooner on navigation). */
const COMBO_CELEBRATION_MS = 2600;

function scrollToTop() {
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo(0, 0);
  }
}

interface AutoPlayControl {
  enabled: boolean;
  busy: boolean;
  onToggle: () => void;
  /** Raw error; QuizFrame localizes it so it updates with the language switch. */
  error?: unknown;
}

interface SoundEffectsControl {
  enabled: boolean;
  onToggle: () => void;
}

interface QuizFrameProps {
  toneBank: BankId;
  scopeLabel: string;
  toolbarLabel: string;
  exitPath: string;
  exitLabel: string;
  audioEntry?: Entry;
  autoPlay?: AutoPlayControl | null;
  soundEffects?: SoundEffectsControl | null;
  children: ReactNode;
}

/**
 * Full-screen quiz shell: brand, round toolbar, and main area.
 *
 * On phones the secondary controls (audio, auto-play, sound effects, theme,
 * language) sit behind a settings toggle so the scope, mode and Exit stay on
 * one compact row. On wider screens the same controls are always expanded and
 * the toggle is hidden by CSS. The Sound effects switch is the existing
 * backgroundSound preference and never touches word pronunciation.
 */
function QuizFrame({
  toneBank,
  scopeLabel,
  toolbarLabel,
  exitPath,
  exitLabel,
  audioEntry,
  autoPlay,
  soundEffects,
  children,
}: QuizFrameProps) {
  const { m, formatError } = useI18n();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsId = useId();

  return (
    <div className={`app-shell bank-tone--${toneBank}`}>
      <SkipLink />

      <header className="topbar">
        <Brand />

        <nav className="toolbar quiz-toolbar" aria-label={m.quiz.controlsAria}>
          <span className="toolbar-label">{scopeLabel}</span>
          <span className="toolbar-label">{toolbarLabel}</span>
          <span className="toolbar-divider" aria-hidden="true" />
          <button
            type="button"
            className="quiz-settings-toggle"
            aria-expanded={settingsOpen}
            aria-controls={settingsId}
            aria-label={m.quiz.settings}
            title={m.quiz.settingsTitle}
            onClick={() => setSettingsOpen((open) => !open)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span className="quiz-settings-toggle__text">{m.quiz.settings}</span>
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={`quiz-settings-toggle__chevron${settingsOpen ? ' is-open' : ''}`}
            />
          </button>
          <div
            id={settingsId}
            className={`quiz-toolbar__settings${settingsOpen ? ' is-open' : ''}`}
          >
            {audioEntry && (
              <AudioButton
                text={audioEntry.term}
                label={m.quiz.playPronunciation}
                size={19}
              />
            )}
            {autoPlay && (
              <label className="quiz-autoplay" title={m.quiz.autoPlayTitle}>
                <span className="quiz-autoplay__label">{m.quiz.autoPlayLabel}</span>
                <input
                  type="checkbox"
                  className="switch-input"
                  aria-label={m.quiz.autoPlayAria}
                  checked={autoPlay.enabled}
                  disabled={autoPlay.busy}
                  onChange={autoPlay.onToggle}
                />
                <span className="switch-track" aria-hidden="true">
                  <span className="switch-thumb" />
                </span>
              </label>
            )}
            {soundEffects && (
              <label className="quiz-autoplay" title={m.quiz.soundEffectsTitle}>
                <span className="quiz-autoplay__label">{m.quiz.soundEffectsLabel}</span>
                <input
                  type="checkbox"
                  className="switch-input"
                  aria-label={m.quiz.soundEffectsAria}
                  checked={soundEffects.enabled}
                  onChange={soundEffects.onToggle}
                />
                <span className="switch-track" aria-hidden="true">
                  <span className="switch-thumb" />
                </span>
              </label>
            )}
            <ThemeToggle plain />
            <LanguageToggle />
            {autoPlay?.error !== undefined && (
              <span className="toolbar-alert" role="alert">
                {formatError(autoPlay.error)}
              </span>
            )}
          </div>
          <Link
            className="btn-muted quiz-toolbar__exit"
            to={exitPath}
            aria-label={m.quiz.exitAria(exitLabel)}
            title={m.quiz.exitAria(exitLabel)}
          >
            <LogOut size={16} aria-hidden="true" />
            <span className="quiz-toolbar__exit-label">{m.quiz.exit}</span>
          </Link>
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} className="quiz-main">
        {children}
      </main>
    </div>
  );
}

/** Tiered petal counts: 10 → 14 petals, 20 → 20, 30+ → 26. */
const COMBO_PETAL_COUNTS: Record<10 | 20 | 30, number> = { 10: 14, 20: 20, 30: 26 };

function buildComboPetals(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 + 0.2;
    const distance = 104 + (index % 3) * 26;
    return {
      x: Math.round(Math.cos(angle) * distance),
      y: Math.round(Math.sin(angle) * distance * 0.58),
      // A tighter radius for the reduced-motion still burst.
      staticX: Math.round(Math.cos(angle) * distance * 0.55),
      staticY: Math.round(Math.sin(angle) * distance * 0.58 * 0.55),
      rotate: Math.round((angle * 180) / Math.PI + 90),
      delay: (index % 4) * 45,
      tone: index % 3,
    };
  });
}

/**
 * Non-blocking combo praise for every 10-answer milestone: a floating ribbon
 * plus a petal burst sized by the combo tier (10/20/30+). The wrapper ignores
 * pointer events, so NEXT / OK and the answers stay usable underneath, and
 * nothing here changes the quiz layout. Reduced-motion styles keep the ribbon
 * and show the petals as a still burst instead of animating.
 */
function ComboCelebration({ m, streak }: { m: Messages; streak: number }) {
  const tier = getComboTier(streak);
  const petals = buildComboPetals(COMBO_PETAL_COUNTS[tier]);
  return (
    <div
      className={`combo-celebration combo-celebration--tier-${tier}`}
      data-combo-tier={tier}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-label={m.quiz.comboCelebrationAria(streak)}
    >
      <div className="combo-celebration__petals" aria-hidden="true">
        {petals.map((petal, index) => (
          <span
            key={index}
            className={`combo-petal combo-petal--${petal.tone}`}
            style={
              {
                '--petal-x': `${petal.x}px`,
                '--petal-y': `${petal.y}px`,
                '--petal-static-x': `${petal.staticX}px`,
                '--petal-static-y': `${petal.staticY}px`,
                '--petal-rotate': `${petal.rotate}deg`,
                '--petal-delay': `${petal.delay}ms`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="combo-celebration__ribbon">
        <span className="combo-celebration__spark" aria-hidden="true">
          <Sparkles size={20} />
        </span>
        <div className="combo-celebration__copy">
          <p className="combo-celebration__title">{m.quiz.comboCelebrationTitle(streak)}</p>
          <p className="combo-celebration__body">{m.quiz.comboCelebrationBody(streak)}</p>
        </div>
      </div>
    </div>
  );
}

/** Which server scope a round covers. Bank scopes also carry a bank id. */
type QuizScope = 'bank' | 'libraries' | 'mistakes';

interface QuizSessionProps {
  /** null for scopes that span libraries (all-libraries tests and mistakes re-tests). */
  bank: BankId | null;
  /** Explicit scope kind so an all-libraries round is never treated as a mistakes re-test. */
  scope: QuizScope;
  scopeId: string;
  mode: SessionMode;
  requestedCount: RequestedCount;
  /** Randomize the planned question order (the test's Shuffle switch). */
  shuffle: boolean;
}

interface QuizStart {
  session: SessionRecord;
  questions: QuizQuestion[];
  /** Entries of the current scope/library, used to build fresh review options. */
  scopeEntries: readonly Entry[];
  bankEntries: readonly Entry[];
}

type StartState =
  | { status: 'loading' }
  | { status: 'ready'; start: QuizStart }
  // `error: null` is the "no questions" case; any other value is localized by code.
  | { status: 'error'; error: unknown | null };

/**
 * Starts a server session (POST /api/sessions), then builds the round from the
 * planned `entryIds` in question order. Group scopes can request all entries,
 * all-libraries tests pool every bank, and mistakes re-tests always ask for
 * every active mistake.
 */
function QuizSession({ bank, scope, scopeId, mode, requestedCount, shuffle }: QuizSessionProps) {
  const { m, formatError } = useI18n();
  const isMistakes = scope === 'mistakes';
  const isAllLibraries = scope === 'libraries';
  const { store } = useVocab();
  const { expireSession } = useAuth();
  const group =
    scope === 'bank' && bank !== null && scopeId !== 'all'
      ? store.getGroupInfo(bank, scopeId)
      : undefined;
  const scopeEntries = isMistakes
    ? store.allEntries
    : isAllLibraries
      ? store.allEntries
      : bank
        ? store.getScopeEntries(bank, scopeId)
        : store.allEntries;
  const bankEntries = scope === 'bank' && bank ? store.bankEntries[bank] : store.allEntries;
  const scopeLabel = isMistakes
    ? m.mistakes.retestLabel
    : isAllLibraries
      ? m.quiz.allLibrariesScope
      : bank
        ? store.getScopeLabel(bank, scopeId, m)
        : m.mistakes.retestLabel;
  const toneBank: BankId = bank ?? 'units';

  // All-libraries tests leave the quiz to Home; bank scopes return to their group/library.
  let exitPath = '/';
  let exitLabel = m.quiz.libraryFallback;
  if (isMistakes) {
    exitPath = '/mistakes';
    exitLabel = m.nav.mistakes;
  } else if (isAllLibraries) {
    exitPath = '/';
    exitLabel = m.nav.home;
  } else if (bank) {
    exitPath = group ? groupPath(bank, group.id) : bankPath(bank);
    exitLabel = group ? group.title : m.banks[bank].title;
  }

  const [state, setState] = useState<StartState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // Caches the in-flight start request per attempt so React StrictMode's double
  // effect in development cannot create two sessions for one round.
  const requestsRef = useRef(new Map<string, Promise<QuizStart>>());

  useEffect(() => {
    let cancelled = false;
    // Scope is part of the key: bank scopes are keyed by bank id, while
    // all-libraries and mistakes rounds must never share a cached request.
    const key = `${scope === 'bank' ? (bank ?? 'bank') : scope}|${scopeId}|${mode}|${requestedCount}|${shuffle}|${attempt}`;
    const cache = requestsRef.current;
    let request = cache.get(key);

    if (!request) {
      let input: CreateSessionInput;
      if (isMistakes) {
        input = { scopeType: 'mistakes', mode, plannedCount: 'all', shuffle };
      } else if (isAllLibraries) {
        input = {
          scopeType: 'libraries',
          mode,
          plannedCount: requestedCount === 'all' ? 10 : requestedCount,
          shuffle,
        };
      } else if (scopeId === 'all') {
        input = {
          scopeType: 'library',
          libraryId: bank as BankId,
          mode,
          plannedCount: requestedCount === 'all' ? 10 : requestedCount,
          shuffle,
        };
      } else {
        input = {
          scopeType: 'group',
          libraryId: bank as BankId,
          groupId: scopeId,
          mode,
          plannedCount: requestedCount,
          shuffle,
        };
      }

      request = (async () => {
        const session = await api.createSession(input);
        const entries = resolveSessionEntries(store, session.entryIds);
        const questions = buildQuizQuestions({ entries, scopeEntries, bankEntries, mode });
        return { session, questions, scopeEntries, bankEntries };
      })();
      cache.set(key, request);
    }

    setState({ status: 'loading' });
    request
      .then((start) => {
        if (cancelled) return;
        if (start.questions.length === 0) {
          setState({ status: 'error', error: null });
          return;
        }
        setState({ status: 'ready', start });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        cache.delete(key);
        if (isApiError(error) && error.status === 401) {
          expireSession();
          return;
        }
        setState({ status: 'error', error });
      });

    return () => {
      cancelled = true;
    };
  }, [
    attempt,
    bank,
    scope,
    scopeId,
    mode,
    requestedCount,
    shuffle,
    isMistakes,
    isAllLibraries,
    store,
    scopeEntries,
    bankEntries,
    expireSession,
  ]);

  if (state.status === 'ready') {
    return (
      <QuizRound
        key={state.start.session.id}
        bank={bank}
        scope={scope}
        toneBank={toneBank}
        mode={mode}
        scopeLabel={scopeLabel}
        exitPath={exitPath}
        exitLabel={exitLabel}
        hasGroupScope={Boolean(group)}
        session={state.start.session}
        questions={state.start.questions}
        scopeEntries={state.start.scopeEntries}
        bankEntries={state.start.bankEntries}
        onRestart={() => setAttempt((current) => current + 1)}
      />
    );
  }

  return (
    <QuizFrame
      toneBank={toneBank}
      scopeLabel={scopeLabel}
      toolbarLabel={m.modes[mode].name}
      exitPath={exitPath}
      exitLabel={exitLabel}
    >
      {state.status === 'loading' ? (
        <section className="quiz-state dash-card" role="status" aria-live="polite">
          <span className="state-icon is-loading" aria-hidden="true">
            <LoaderCircle size={26} />
          </span>
          <h1>{m.quiz.loadingTitle}</h1>
          <p className="auth-lead">{m.quiz.loadingMessage(scopeLabel)}</p>
        </section>
      ) : (
        <section className="quiz-state dash-card" role="alert">
          <span className="state-icon" aria-hidden="true">
            <CircleX size={26} />
          </span>
          <h1>{m.quiz.startErrorTitle}</h1>
          <p className="auth-lead">
            {state.error === null ? m.quiz.noQuestions : formatError(state.error)}
          </p>
          <div className="quiz-state__actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => setAttempt((current) => current + 1)}
            >
              {m.common.tryAgain}
            </button>
            <Link className="btn-ghost" to={exitPath}>
              {m.quiz.backTo(exitLabel)}
            </Link>
          </div>
        </section>
      )}
    </QuizFrame>
  );
}

interface AnswerRecord {
  entryId: string;
  mode: PracticeMode;
  correct: boolean;
  selected: string;
  correctAnswer: AnswerResult['correctAnswer'];
  progress: AnswerResult['progress'];
  mistakeActive: boolean;
}

type AnswerMap = Record<number, AnswerRecord>;

type ReviewAnnouncement =
  | { kind: 'started'; count: number }
  | { kind: 'requeued'; term: string; pass: number };

/** Where the NEXT button / auto-advance leads from the current occurrence. */
type NextTarget = 'question' | 'start-review' | 'next-pass' | 'finish';

interface QuizRoundProps {
  bank: BankId | null;
  scope: QuizScope;
  toneBank: BankId;
  mode: SessionMode;
  scopeLabel: string;
  exitPath: string;
  exitLabel: string;
  hasGroupScope: boolean;
  session: SessionRecord;
  questions: QuizQuestion[];
  scopeEntries: readonly Entry[];
  bankEntries: readonly Entry[];
  onRestart: () => void;
}

function QuizRound({
  bank,
  scope,
  toneBank,
  mode,
  scopeLabel,
  exitPath,
  exitLabel,
  hasGroupScope,
  session,
  questions,
  scopeEntries,
  bankEntries,
  onRestart,
}: QuizRoundProps) {
  const { m, formatError } = useI18n();
  const { store } = useVocab();
  const { progress, refreshProgress } = useProgress();
  const { user, updateAutoPlayAudio, expireSession } = useAuth();
  const { backgroundSound, toggleBackgroundSound } = usePreferences();
  const { emit: emitEffect } = useEffects();

  // The initial planned round is fixed; review occurrences are appended later.
  const initialCount = questions.length;
  const [occurrences, setOccurrences] = useState<RoundQuestion[]>(() =>
    buildInitialRound(questions),
  );
  const [index, setIndex] = useState(0);
  // Answers and drafts are keyed by occurrence index across initial + review.
  const [answers, setAnswers] = useState<AnswerMap>({});
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [finished, setFinished] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  // Raw errors, localized at render time so alerts follow a live language switch.
  const [actionError, setActionError] = useState<unknown | null>(null);
  const [audioError, setAudioError] = useState<unknown | null>(null);
  const [savingAudio, setSavingAudio] = useState(false);
  const [autoAdvanceIndex, setAutoAdvanceIndex] = useState<number | null>(null);
  // Number of initially missed words that entered Review Words (0 when bypassed).
  const [reviewInitialCount, setReviewInitialCount] = useState(0);
  const [reviewAnnouncement, setReviewAnnouncement] = useState<ReviewAnnouncement | null>(null);
  // `index` is the question whose answer earned the combo celebration; `streak`
  // is the achieved run (10, 20, 30, ...) shown in the ribbon.
  const [celebration, setCelebration] = useState<{
    index: number;
    id: number;
    streak: number;
  } | null>(null);

  const pendingRef = useRef(false);
  const finishingRef = useRef(false);
  // Stops a double NEXT / auto-advance from appending the same review pass twice.
  const advanceKeyRef = useRef<string | null>(null);
  // Milestones (10, 20, ...) already celebrated in the current correct streak.
  // Cleared when a wrong answer breaks the streak, so the next 10 can celebrate.
  const celebratedMilestonesRef = useRef<Set<number>>(new Set());
  const celebrationIdRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const answerAreaRef = useRef<HTMLDivElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);
  // Questions already displayed once (auto-play speaks once per en-zh occurrence).
  const spokenRef = useRef<Set<string>>(new Set());

  // All-library learned count shown in the round metrics.
  const overview = useMemo(() => getOverview(store.allEntries, progress), [store, progress]);

  const occurrence = occurrences[index];
  const question = occurrence.question;
  const entry = question.entry;
  const isReview = occurrence.phase === 'review';
  const current = answers[index];
  const isAnswered = current !== undefined;
  const wasCorrect = current?.correct ?? false;
  const selectedValue = current?.selected ?? null;
  const busy = submitting || completing;
  const isMeaningPrompt = question.mode === 'en-zh';
  const isSpelling = question.mode === 'spelling';
  const showAutoPlay = mode === 'en-zh' || mode === 'mixed';
  const autoPlayEnabled = Boolean(user?.autoPlayAudio);

  // Official counters always come from the initial planned questions only.
  let initialAnswered = 0;
  let initialCorrect = 0;
  for (let cursor = 0; cursor < initialCount; cursor += 1) {
    const record = answers[cursor];
    if (!record) continue;
    initialAnswered += 1;
    if (record.correct) initialCorrect += 1;
  }

  // Combo = consecutive correct answers across the whole quiz, review included;
  // a wrong answer resets it.
  let combo = 0;
  for (let cursor = 0; cursor < occurrences.length; cursor += 1) {
    const record = answers[cursor];
    if (!record) break;
    combo = record.correct ? combo + 1 : 0;
  }

  const runningAccuracy =
    initialAnswered > 0 ? getSessionAccuracy(initialCorrect, initialAnswered) : null;
  const initialProgress = Math.min(index + 1, initialCount);
  const accuracy = getSessionAccuracy(initialCorrect, initialCount);
  const reviewPosition = getReviewPassPosition(occurrences, index);
  // PREVIOUS is disabled at the first review question so the official initial
  // answers cannot be reopened or re-submitted from Review Words.
  const canGoPrevious = index > 0 && index !== initialCount;
  const missedQuestions = finished
    ? questions.filter((_, questionIndex) => {
        const record = answers[questionIndex];
        return Boolean(record && !record.correct);
      })
    : [];

  // Where NEXT / auto-advance leads: next question, into the first review pass,
  // into a later review pass, or to the results.
  let nextTarget: NextTarget = 'finish';
  if (!isReview) {
    if (index < initialCount - 1) {
      nextTarget = 'question';
    } else {
      nextTarget = initialReviewSources(occurrences, answers).length > 0 ? 'start-review' : 'finish';
    }
  } else if (index < occurrences.length - 1) {
    nextTarget = 'question';
  } else {
    nextTarget =
      reviewPassWrongSources(occurrences, answers, occurrence.pass).length > 0
        ? 'next-pass'
        : 'finish';
  }

  const nextButtonTitle =
    nextTarget === 'start-review'
      ? m.quiz.reviewStartTitle
      : nextTarget === 'next-pass'
        ? m.quiz.reviewNextPassTitle
        : m.quiz.nextTitle(nextTarget === 'finish');

  // The review phase label is review-specific; the initial round keeps its own copy.
  const scopeTitle =
    scope === 'bank' ? (bank ? m.banks[bank].title : m.quiz.libraryFallback) : scopeLabel;
  const reviewAnnouncementText =
    reviewAnnouncement?.kind === 'started'
      ? m.quiz.reviewStarted(reviewAnnouncement.count)
      : reviewAnnouncement?.kind === 'requeued'
        ? m.quiz.reviewRequeued(reviewAnnouncement.term, reviewAnnouncement.pass)
        : '';

  const scoreMessage = getScoreMessage(accuracy, m);

  useDocumentTitle(
    finished
      ? m.quiz.resultsTitle
      : isReview
        ? `${m.quiz.reviewWordsLabel} · ${scopeLabel}`
        : `${scopeLabel} · ${m.modes[question.mode].name}`,
  );

  useEffect(() => {
    scrollToTop();
  }, [index]);

  // A new occurrence (initial or review) may be advanced again; this also keeps
  // a deliberate revisit of an answered review question navigable.
  useEffect(() => {
    advanceKeyRef.current = null;
  }, [index]);

  useEffect(() => {
    if (!finished) return;
    scrollToTop();
    resultsHeadingRef.current?.focus({ preventScroll: true });
  }, [finished]);

  useEffect(() => {
    if (finished || !current) return;
    if (!current.correct) {
      okRef.current?.focus({ preventScroll: true });
    } else if (autoAdvanceIndex === index) {
      nextRef.current?.focus({ preventScroll: true });
    }
  }, [finished, current, index, autoAdvanceIndex]);

  // A new question starts clean: drop any focus left in the answer area (for
  // example on the option just clicked). Option buttons are also remounted per
  // question through their keys, so no hover or focus ring can carry over.
  useEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && answerAreaRef.current?.contains(active)) {
      active.blur();
    }
  }, [index]);

  // Focus the spelling input for each new unanswered spelling question.
  useEffect(() => {
    if (finished || current) return;
    if (question.mode === 'spelling') inputRef.current?.focus();
  }, [finished, index, current, question.mode]);

  // Speak each newly displayed en-zh prompt once when auto-play is on. A question
  // is remembered on first display, so toggling the switch mid-question affects
  // the next question, and revisiting an earlier question does not re-speak it.
  useEffect(() => {
    if (finished) return;
    if (spokenRef.current.has(question.id)) return;
    if (current) return;
    spokenRef.current.add(question.id);
    // Every en-zh prompt is spoken, including root-group morphemes and en-zh
    // questions inside a mixed round. Other modes stay silent.
    if (question.mode === 'en-zh' && autoPlayEnabled && canSpeak()) {
      speakWord(entry.term.replace(/\s*\/\s*/g, ' or '));
    }
  }, [finished, index, question, entry, current, autoPlayEnabled]);

  // The praise ribbon lives just long enough to be read, then clears itself.
  useEffect(() => {
    if (!celebration) return;
    const timer = window.setTimeout(() => setCelebration(null), COMBO_CELEBRATION_MS);
    return () => window.clearTimeout(timer);
  }, [celebration]);

  // Results celebration: a fanfare/petal moment scaled by the round's accuracy,
  // emitted once per finished round. The rate limiter also prevents overlaps.
  const resultsEffectRef = useRef(false);
  useEffect(() => {
    if (!finished || resultsEffectRef.current) return;
    resultsEffectRef.current = true;
    emitEffect({
      type: 'results.complete',
      accuracy,
      tone: toneBank,
      key: `results:${session.id}`,
    });
  }, [finished, accuracy, toneBank, emitEffect, session.id]);

  // Correct answers auto-advance after a short delay: to the next question, into
  // Review Words, into the next review pass, or to the results. The 10-combo
  // celebration holds that advance a little longer. Any manual navigation clears
  // autoAdvanceIndex first, which cancels this timer.
  useEffect(() => {
    if (finished || autoAdvanceIndex === null) return;
    if (autoAdvanceIndex !== index) return;
    if (!answers[index]?.correct) return;
    if (submitting || completing) return;

    const celebrating = celebration?.index === index;
    const timer = window.setTimeout(() => {
      setAutoAdvanceIndex(null);
      setCelebration(null);
      advanceRound();
    }, celebrating ? COMBO_CELEBRATION_ADVANCE_MS : AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    autoAdvanceIndex,
    index,
    finished,
    answers,
    submitting,
    completing,
    occurrences,
    initialCount,
    celebration,
  ]);

  async function submitAnswer(response: string) {
    if (finished || pendingRef.current) return;
    if (answers[index]) return;

    pendingRef.current = true;
    setSubmitting(true);
    setActionError(null);
    try {
      // Review Words answers omit sessionId so the initial session's counters
      // and answer rows stay exactly the official initial round.
      const answerInput = { entryId: entry.id, mode: question.mode, answer: response };
      const result = await api.answer(
        isReview ? answerInput : { ...answerInput, sessionId: session.id },
      );
      const record: AnswerRecord = {
        entryId: entry.id,
        mode: question.mode,
        correct: result.correct,
        selected: response,
        correctAnswer: result.correctAnswer,
        progress: result.progress,
        mistakeActive: result.mistakeActive,
      };
      setAnswers((previous) => ({ ...previous, [index]: record }));
      const nextCombo = result.correct ? combo + 1 : 0;
      if (result.correct) {
        // One coherent correct-answer moment (sign, chime, petals, haptic). The
        // Sound effects switch mutes feedback sounds only; word audio is separate.
        emitEffect({
          type: 'answer.correct',
          tone: toneBank,
          key: `answer:${session.id}:${occurrence.key}`,
        });
        setAutoAdvanceIndex(index);
        if (
          shouldCelebrateCombo({
            combo: nextCombo,
            celebrated: celebratedMilestonesRef.current,
          })
        ) {
          // Mark the milestone before any state update so a revisit or a
          // language switch re-render can never trigger it a second time.
          celebratedMilestonesRef.current.add(nextCombo);
          celebrationIdRef.current += 1;
          setCelebration({ index, id: celebrationIdRef.current, streak: nextCombo });
          emitEffect({
            type: 'combo.milestone',
            combo: nextCombo,
            tone: toneBank,
            key: `combo:${session.id}:${occurrence.key}:${nextCombo}`,
          });
        }
      } else {
        // A wrong answer breaks the streak; the next streak can celebrate its 10.
        emitEffect({
          type: 'answer.wrong',
          tone: toneBank,
          key: `answer:${session.id}:${occurrence.key}`,
        });
        celebratedMilestonesRef.current.clear();
        setAutoAdvanceIndex(null);
        if (isReview) {
          // The wrong review word is queued for the next pass; announce it with
          // the pass number so a repeated re-queue is announced again.
          setReviewAnnouncement({
            kind: 'requeued',
            term: entry.term,
            pass: occurrence.pass + 1,
          });
        }
      }
      // Reconcile progress/mistakes in the background; feedback never waits on it.
      void refreshProgress().catch(() => undefined);
    } catch (error) {
      if (isApiError(error) && error.status === 401) {
        expireSession();
        return;
      }
      setActionError(error);
    } finally {
      pendingRef.current = false;
      setSubmitting(false);
    }
  }

  function handleOption(option: QuizOption) {
    if (finished || busy || pendingRef.current || answers[index]) return;
    void submitAnswer(option.value);
  }

  function handleDraftChange(value: string) {
    if (answers[index]) return;
    setDrafts((previous) => ({ ...previous, [index]: value }));
  }

  function handleSpellingSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (finished || busy || pendingRef.current || answers[index]) return;
    const response = (drafts[index] ?? '').trim();
    if (!response) return;
    void submitAnswer(response);
  }

  function handlePrevious() {
    if (finished || busy || pendingRef.current || !canGoPrevious) return;
    setAutoAdvanceIndex(null);
    setCelebration(null);
    setActionError(null);
    setIndex(index - 1);
  }

  async function finishRound() {
    if (finishingRef.current || finished) return;
    finishingRef.current = true;
    setAutoAdvanceIndex(null);
    setCelebration(null);
    setCompleting(true);
    setActionError(null);
    try {
      await api.completeSession(session.id);
    } catch (error) {
      finishingRef.current = false;
      setCompleting(false);
      advanceKeyRef.current = null;
      if (isApiError(error) && error.status === 401) {
        expireSession();
        return;
      }
      setActionError(error);
      return;
    }

    try {
      await refreshProgress();
    } catch {
      // Non-fatal: the next load of the app reconciles progress from the server.
    }
    finishingRef.current = false;
    setCompleting(false);
    setFinished(true);
  }

  /** Appends the first Review Words pass (initial misses, same modes). */
  function beginReview(sources: ReviewSource[]) {
    const firstPass = buildReviewPass(sources, 1, scopeEntries, bankEntries);
    const firstIndex = occurrences.length;
    setOccurrences((previous) => [...previous, ...firstPass]);
    setIndex(firstIndex);
    setReviewInitialCount(sources.length);
    setReviewAnnouncement({ kind: 'started', count: sources.length });
  }

  /** Appends the next review pass from the previous pass's still-wrong entries. */
  function beginNextReviewPass(sources: ReviewSource[], pass: number) {
    const nextPass = buildReviewPass(sources, pass, scopeEntries, bankEntries);
    const firstIndex = occurrences.length;
    setOccurrences((previous) => [...previous, ...nextPass]);
    setIndex(firstIndex);
  }

  /**
   * SINGLE advance path for NEXT, OK and auto-advance. It moves within the
   * initial round, enters Review Words when the last initial answer was wrong,
   * traverses built review passes, appends the next pass when needed and only
   * finishes after a review pass with no wrong answers (or a clean initial run).
   */
  function advanceRound() {
    if (finished) return;
    // Guard against two rapid NEXT/auto-advance calls appending the same pass.
    if (advanceKeyRef.current === occurrence.key) return;
    advanceKeyRef.current = occurrence.key;

    if (!isReview) {
      if (index < initialCount - 1) {
        setIndex(index + 1);
        return;
      }
      // Every initial question is answered at this point.
      const initialMisses = initialReviewSources(occurrences, answers);
      if (initialMisses.length > 0) {
        beginReview(initialMisses);
        return;
      }
      void finishRound();
      return;
    }

    if (index < occurrences.length - 1) {
      setIndex(index + 1);
      return;
    }

    // End of the latest built review pass: re-queue exactly its wrong entries.
    const passMisses = reviewPassWrongSources(occurrences, answers, occurrence.pass);
    if (passMisses.length > 0) {
      beginNextReviewPass(passMisses, occurrence.pass + 1);
      return;
    }
    void finishRound();
  }

  function handleNext() {
    if (finished || busy || pendingRef.current) return;
    // NEXT only advances once the current question has been answered.
    if (!answers[index]) return;
    setAutoAdvanceIndex(null);
    setCelebration(null);
    setActionError(null);
    advanceRound();
  }

  async function handleAutoPlayToggle() {
    if (!user || savingAudio) return;
    setSavingAudio(true);
    setAudioError(null);
    try {
      await updateAutoPlayAudio(!user.autoPlayAudio);
    } catch (error) {
      if (isApiError(error) && error.status === 401) {
        expireSession();
        return;
      }
      setAudioError(error);
    } finally {
      setSavingAudio(false);
    }
  }

  const autoPlayControl: AutoPlayControl | null =
    !finished && showAutoPlay
      ? {
          enabled: autoPlayEnabled,
          busy: savingAudio,
          onToggle: () => void handleAutoPlayToggle(),
          error: audioError ?? undefined,
        }
      : null;

  return (
    <QuizFrame
      toneBank={toneBank}
      scopeLabel={scopeLabel}
      toolbarLabel={finished ? m.quiz.resultsToolbar : m.modes[mode].name}
      exitPath={exitPath}
      exitLabel={exitLabel}
      audioEntry={
        !finished && question.mode === 'en-zh' && entry.bank !== 'roots' ? entry : undefined
      }
      autoPlay={autoPlayControl}
      soundEffects={{ enabled: backgroundSound, onToggle: toggleBackgroundSound }}
    >
      {finished ? (
        <section className="results-card dash-card" aria-labelledby="results-title">
          <div className="results-hero">
            <div
              className="score-ring"
              style={{ '--score-angle': `${accuracy * 3.6}deg` } as CSSProperties}
              role="img"
              aria-label={m.quiz.scoreRingAria(accuracy)}
            >
              <div className="score-ring__inner">
                <strong>{accuracy}%</strong>
                <span>
                  {initialCorrect} / {initialCount}
                </span>
              </div>
            </div>

            <div className="results-hero__copy">
              <p className="eyebrow">{m.quiz.resultsCompleteEyebrow(scopeLabel)}</p>
              <h1 id="results-title" ref={resultsHeadingRef} tabIndex={-1}>
                {scoreMessage.title}
              </h1>
              <p className="results-hero__lead">{scoreMessage.body}</p>
              <p className="results-hero__meta">
                {m.quiz.resultsAnswered.before(m.modes[mode].name)}
                <strong>
                  {m.quiz.resultsAnswered.strong(initialCorrect, initialCount)}
                </strong>
                {m.quiz.resultsAnswered.after(m.modes[mode].name)}
              </p>

              <div className="results-actions">
                <button type="button" className="btn-primary" onClick={onRestart}>
                  <RotateCcw size={16} aria-hidden="true" /> {m.quiz.tryAgain}
                </button>
                <Link className="btn-ghost" to={exitPath}>
                  {m.quiz.backTo(exitLabel)}
                </Link>
              </div>
              {hasGroupScope && bank && (
                <Link className="text-link results-change" to={bankPath(bank)}>
                  {m.banks[bank].chooseAnother}{' '}
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>

          {reviewInitialCount > 0 && (
            <div className="review-result" role="status">
              <span className="review-result__icon" aria-hidden="true">
                <RotateCcw size={20} />
              </span>
              <div>
                <h2>{m.quiz.reviewResultTitle}</h2>
                <p>{m.quiz.reviewResultBody(reviewInitialCount)}</p>
              </div>
            </div>
          )}

          <div className="results-review">
            {missedQuestions.length > 0 ? (
              <>
                <div className="results-review__head">
                  <h2>{m.quiz.worthAnotherLook}</h2>
                  <span className="badge">{m.common.entryCount(missedQuestions.length)}</span>
                </div>
                <ul className="missed-list">
                  {missedQuestions.map((missed) => (
                    <li className="missed-row" key={missed.id}>
                      <div className="missed-row__main">
                        <span className="missed-row__term">{missed.entry.term}</span>
                        <Gloss pos={missed.entry.pos} clue={missed.entry.clue} />
                      </div>
                      <span className="missed-row__mode">{m.modes[missed.mode].shortName}</span>
                    </li>
                  ))}
                </ul>
                <div className="results-review__actions">
                  <Link className="btn-ghost" to="/mistakes">
                    {m.quiz.reviewMistakes}
                  </Link>
                </div>
              </>
            ) : (
              <div className="results-clean">
                <CircleCheck size={24} aria-hidden="true" />
                <div>
                  <h2>{m.quiz.cleanSweepTitle}</h2>
                  <p>{m.quiz.cleanSweepBody}</p>
                </div>
              </div>
            )}
          </div>
        </section>
      ) : (
        <>
          <h1 className="sr-only">
            {m.quiz.srTestHeading(
              isReview ? `${m.quiz.reviewWordsLabel} · ${scopeTitle}` : scopeTitle,
              m.modes[question.mode].name,
            )}
          </h1>

          {reviewAnnouncement && (
            <div
              className="review-announcement sr-only"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {reviewAnnouncementText}
            </div>
          )}

          <section
            className="quiz-stage"
            data-phase={isReview ? 'review' : 'initial'}
            data-review-pass={isReview ? occurrence.pass : undefined}
            data-occurrence={occurrence.key}
            aria-busy={submitting || undefined}
          >
            {isReview && (
              <div className="review-phase">
                <span className="review-phase__label">
                  <RotateCcw size={13} aria-hidden="true" /> {m.quiz.reviewWordsLabel}
                </span>
                <span className="review-phase__meta">
                  {m.quiz.reviewPass(occurrence.pass)} · {m.modes[question.mode].name}
                </span>
              </div>
            )}

            <div className="quiz-progress-wrap">
              <div className="quiz-progress-label">
                <span>{isReview ? m.quiz.reviewProgress : m.quiz.roundProgress}</span>
                <span>
                  {reviewPosition ? reviewPosition.position : initialProgress} /{' '}
                  {reviewPosition ? reviewPosition.length : initialCount}
                </span>
              </div>
              <ProgressBar
                value={reviewPosition ? reviewPosition.position : initialProgress}
                max={reviewPosition ? reviewPosition.length : initialCount}
                label={isReview ? m.quiz.reviewProgress : m.quiz.roundProgress}
              />
            </div>

            {isMeaningPrompt ? (
              <>
                <div className="prompt-row">
                  <p className="prompt-word">{entry.term}</p>
                  {entry.bank !== 'roots' && (
                    <AudioButton
                      text={entry.term}
                      label={m.common.listenTo(entry.term)}
                      size={22}
                    />
                  )}
                </div>
              </>
            ) : (
              <div className="prompt-gloss-block">
                <Gloss pos={entry.pos} clue={entry.clue} className="prompt-gloss" />
              </div>
            )}

            {current && (
              <div
                className={`feedback feedback--${current.correct ? 'correct' : 'incorrect'}`}
                role="status"
                aria-live="polite"
              >
                  <div className="feedback__body">
                    <span className="feedback__icon" aria-hidden="true">
                      {current.correct ? <CircleCheck size={22} /> : <CircleX size={22} />}
                    </span>
                    <div className="feedback__text">
                      <div className="feedback__headline">
                        <p className="feedback__title">
                          {current.correct ? m.quiz.correct : m.quiz.incorrect}
                        </p>
                        {current.progress.learned && (
                          <span
                            className="learned-badge"
                            title={m.learn.learnedBadgeTitle}
                          >
                            {m.learn.learnedBadge}
                          </span>
                        )}
                      </div>
                      <p className="feedback__answer">
                        {!current.correct && (
                          <span>
                            {question.mode === 'en-zh'
                              ? m.quiz.correctMeaning
                              : m.quiz.correctAnswer}
                          </span>
                        )}
                        {question.mode === 'en-zh' ? (
                          <Gloss pos={entry.pos} clue={entry.clue} />
                        ) : (
                          <strong className="feedback__term">{entry.term}</strong>
                        )}
                      </p>
                      {question.mode !== 'en-zh' && (
                        <p className="feedback__gloss">
                          <Gloss pos={entry.pos} clue={entry.clue} />
                        </p>
                      )}
                      {!current.correct && question.mode === 'spelling' && current.selected && (
                        <p className="feedback__yours">
                          {m.quiz.youWrote}
                          <span>{current.selected}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {!current.correct && (
                    <button
                      ref={okRef}
                      type="button"
                      className="btn-primary feedback__ok"
                      onClick={() => void handleNext()}
                      disabled={completing}
                    >
                      {m.quiz.ok}
                    </button>
                  )}
                </div>
              )}

            <div className="answer-area" ref={answerAreaRef}>
            {isSpelling ? (
              <>
                <p className="spelling-hint" id="spelling-hint">
                  <span className="spelling-hint__label">{m.quiz.letterHint}</span>
                  <span className="spelling-hint__shape" aria-hidden="true">
                    {letterShape(entry.term)}
                  </span>
                  <span className="sr-only">
                    {m.quiz.letterCountSr(entry.term.replace(/\s/g, '').length)}
                  </span>
                </p>

                <form
                  key={`spelling-form-${occurrence.key}`}
                  className="spelling-form"
                  onSubmit={handleSpellingSubmit}
                  noValidate
                >
                  <label className="sr-only" htmlFor="spelling-answer">
                    {m.quiz.spellingLabel}
                  </label>
                  <input
                    key={`spelling-input-${occurrence.key}`}
                    ref={inputRef}
                    id="spelling-answer"
                    className={`spelling-input${
                      current ? (current.correct ? ' is-correct' : ' is-wrong') : ''
                    }`}
                    type="text"
                    value={current ? current.selected : (drafts[index] ?? '')}
                    onChange={(event) => handleDraftChange(event.target.value)}
                    placeholder={m.quiz.spellingPlaceholder}
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    readOnly={Boolean(current) || submitting}
                    aria-describedby="spelling-hint"
                    aria-invalid={current && !current.correct ? true : undefined}
                  />
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={
                      Boolean(current) || submitting || (drafts[index] ?? '').trim().length === 0
                    }
                  >
                    {current
                      ? m.quiz.checked
                      : submitting
                        ? m.quiz.checking
                        : m.quiz.checkAnswer}
                  </button>
                </form>
              </>
            ) : (
              <div className="answers" role="group" aria-label={m.quiz.answerChoicesAria}>
                {question.options.map((option, optionIndex) => {
                  const isCorrectOption =
                    isAnswered &&
                    (wasCorrect ? selectedValue === option.value : option.value === question.answer);
                  const isWrongOption =
                    isAnswered && !wasCorrect && selectedValue === option.value;
                  const isDimmed = isAnswered && !isCorrectOption && !isWrongOption;

                  return (
                    <button
                      // Remount every option on each new occurrence (including a
                      // new review appearance): no focus, hover or selection carries over.
                      key={`${occurrence.key}-${option.value}-${optionIndex}`}
                      type="button"
                      className={`answer${isCorrectOption ? ' is-correct' : ''}${
                        isWrongOption ? ' is-wrong' : ''
                      }${isDimmed ? ' is-dimmed' : ''}`}
                      disabled={isAnswered || submitting}
                      onClick={() => handleOption(option)}
                    >
                      <span className="answer-letter" aria-hidden="true">
                        {String.fromCharCode(65 + optionIndex)}
                      </span>
                      <span className="answer-text">
                        {option.pos ? (
                          <Gloss pos={option.pos} clue={option.clue ?? ''} />
                        ) : (
                          <span className="answer-term">{option.text}</span>
                        )}
                      </span>
                      {isCorrectOption && (
                        <Check className="answer-mark" size={18} aria-hidden="true" />
                      )}
                      {isWrongOption && (
                        <X className="answer-mark" size={18} aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
            </div>

            {actionError !== null && (
              <p className="inline-alert" role="alert">
                {formatError(actionError)}
              </p>
            )}

            <div className="question-mark">
              {reviewPosition
                ? m.quiz.reviewQuestionCounter(reviewPosition.position, reviewPosition.length)
                : m.quiz.questionCounter(index + 1, initialCount)}
            </div>

            <div className="quiz-nav" role="group" aria-label={m.quiz.questionNavAria}>
              <button
                type="button"
                className="btn-ghost quiz-nav__button"
                onClick={handlePrevious}
                disabled={!canGoPrevious || busy}
                title={m.quiz.previousTitle}
              >
                <ChevronLeft size={17} aria-hidden="true" /> {m.quiz.previous}
              </button>
              <button
                ref={nextRef}
                type="button"
                className="btn-primary quiz-nav__button"
                onClick={() => void handleNext()}
                disabled={!isAnswered || busy}
                title={nextButtonTitle}
              >
                {completing ? m.quiz.finishing : m.quiz.next}
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </div>
          </section>

          <section className="metrics-panel metrics-panel--four" aria-label={m.quiz.roundStatsAria}>
            <Metric value={String(initialCorrect)} label={m.quiz.metricCorrect} />
            <Metric
              value={runningAccuracy === null ? '—' : `${runningAccuracy}%`}
              label={m.quiz.metricAccuracy}
            />
            <Metric value={`x${combo}`} label={m.quiz.metricCombo} />
            <Metric value={formatCount(overview.learnedCount)} label={m.quiz.metricLearned} />
          </section>

          {celebration && (
            <ComboCelebration key={celebration.id} m={m} streak={celebration.streak} />
          )}
        </>
      )}
    </QuizFrame>
  );
}

/** Validates the route against server-loaded vocab, then mounts a fresh session. */
export function QuizPage() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const { store, libraries } = useVocab();
  const rawBank = params.bank ?? '';
  const mode = isSessionMode(params.mode) ? params.mode : null;
  const scopeId = params.scopeId ?? '';
  // Shuffle is on by default for every test; only ?shuffle=0 turns it off.
  const shuffle = searchParams.get('shuffle') !== '0';

  if (!mode) return <Navigate to="/" replace />;

  if (rawBank === 'libraries') {
    // All-libraries tests pool every entry and only exist for scopeId "all".
    if (scopeId !== 'all') return <Navigate to="/" replace />;
    // Require the full three-library catalogue before offering a whole-bank test.
    if (BANK_IDS.some((bankId) => !libraries.some((library) => library.id === bankId))) {
      return <Navigate to="/" replace />;
    }
    if (store.allEntries.length === 0) return <Navigate to="/" replace />;

    const parsedLibrariesCount = parseSessionCount(searchParams.get('count'));
    // "All" is not a whole-bank option; unsupported URLs fall back to 10.
    const librariesCount: RequestedCount =
      parsedLibrariesCount === 'all' ? 10 : parsedLibrariesCount;
    return (
      <QuizSession
        key={`libraries:${scopeId}:${mode}:${librariesCount}:${shuffle}`}
        bank={null}
        scope="libraries"
        scopeId="all"
        mode={mode}
        requestedCount={librariesCount}
        shuffle={shuffle}
      />
    );
  }

  if (rawBank === 'mistakes') {
    // Mistakes re-tests run every active mistake (mixed across libraries).
    if (scopeId !== 'all') return <Navigate to="/mistakes" replace />;
    return (
      <QuizSession
        key={`mistakes:${mode}:${shuffle}`}
        bank={null}
        scope="mistakes"
        scopeId="mistakes"
        mode={mode}
        requestedCount="all"
        shuffle={shuffle}
      />
    );
  }

  const bank = isBankId(rawBank) ? rawBank : null;
  if (!bank) return <Navigate to="/" replace />;
  if (!libraries.some((library) => library.id === bank)) return <Navigate to="/" replace />;
  if (scopeId !== 'all' && !store.getGroupInfo(bank, scopeId)) {
    return <Navigate to={bankPath(bank)} replace />;
  }
  if (store.getScopeEntries(bank, scopeId).length === 0) {
    return <Navigate to={bankPath(bank)} replace />;
  }

  const parsedCount = parseSessionCount(searchParams.get('count'));
  // "All" only exists for group/mistakes scopes; 50 is whole-library only.
  // Invalid cross-scope URLs fall back to 10 rather than sending a rejected count.
  const requestedCount: RequestedCount =
    (parsedCount === 'all' && scopeId === 'all') || (parsedCount === 50 && scopeId !== 'all')
      ? 10
      : parsedCount;

  return (
    <QuizSession
      key={`${bank}:${scopeId}:${mode}:${requestedCount}:${shuffle}`}
      bank={bank}
      scope="bank"
      scopeId={scopeId}
      mode={mode}
      requestedCount={requestedCount}
      shuffle={shuffle}
    />
  );
}