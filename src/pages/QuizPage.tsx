import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, CircleCheck, CircleX, RotateCcw, X } from 'lucide-react';
import type { BankId, SessionAnswer, SessionMode } from '../types';
import { useProgress } from '../context/ProgressContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { BANK_META, bankPath, groupPath, isBankId } from '../lib/banks';
import {
  createQuiz,
  isAnswerCorrect,
  letterShape,
  type QuizOption,
  type QuizQuestion,
} from '../lib/quiz';
import {
  MODE_INFO,
  getModeInstruction,
  isSessionMode,
  parseSessionCount,
} from '../lib/modes';
import { getScoreMessage, getSessionAccuracy } from '../lib/stats';
import {
  BANK_ENTRIES,
  getGroupInfo,
  getScopeEntries,
  getScopeLabel,
} from '../lib/vocab';
import { AudioButton } from '../components/AudioButton';
import { ModeIcon } from '../components/BankIcon';
import { Gloss } from '../components/Gloss';
import { ProgressBar } from '../components/Mastery';

function scrollToTop() {
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo(0, 0);
  }
}

interface QuizSessionProps {
  bank: BankId;
  scopeId: string;
  mode: SessionMode;
  requestedCount: number;
}

function QuizSession({ bank, scopeId, mode, requestedCount }: QuizSessionProps) {
  const meta = BANK_META[bank];
  const group = scopeId === 'all' ? undefined : getGroupInfo(bank, scopeId);
  const scopeEntries = getScopeEntries(bank, scopeId);
  const bankEntries = BANK_ENTRIES[bank];
  const scopeLabel = getScopeLabel(bank, scopeId);
  const { progress, recordAnswer, recordSession } = useProgress();

  const [questions, setQuestions] = useState<QuizQuestion[]>(() =>
    createQuiz({
      scopeEntries,
      bankEntries,
      progress,
      mode,
      count: requestedCount,
    }),
  );
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<SessionAnswer[]>([]);
  const [phase, setPhase] = useState<'answering' | 'feedback' | 'results'>('answering');
  const [draft, setDraft] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const instructionRef = useRef<HTMLParagraphElement>(null);
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);
  const recordedRef = useRef(false);

  const question = questions[index];
  const isLast = index === questions.length - 1;
  const entry = question.entry;
  const correctCount = answers.filter((answer) => answer.correct).length;
  const wasCorrect = phase === 'feedback' && (answers.at(-1)?.correct ?? false);
  const completedQuestions =
    phase === 'results' ? questions.length : index + (phase === 'feedback' ? 1 : 0);
  const exitPath = group ? groupPath(bank, group.id) : bankPath(bank);
  const exitLabel = group ? group.title : meta.title;

  useDocumentTitle(phase === 'results' ? 'Test results' : `${meta.navLabel} test`);

  useEffect(() => {
    scrollToTop();
  }, [index]);

  useEffect(() => {
    if (phase !== 'results') return;
    scrollToTop();
    resultsHeadingRef.current?.focus({ preventScroll: true });
  }, [phase]);

  useEffect(() => {
    if (phase !== 'answering') return;
    if (question.mode === 'spelling') {
      inputRef.current?.focus();
    } else {
      instructionRef.current?.focus({ preventScroll: true });
    }
  }, [index, phase, question.mode]);

  function commitAnswer(correct: boolean, response: string) {
    setSelected(response);
    setPhase('feedback');
    setAnswers((previous) => [
      ...previous,
      { entryId: entry.id, mode: question.mode, correct },
    ]);
    recordAnswer(entry.id, bank, question.mode, correct);
  }

  function handleOption(option: QuizOption) {
    if (phase !== 'answering') return;
    commitAnswer(isAnswerCorrect(question, option.value), option.value);
  }

  function handleSpellingSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase !== 'answering') return;
    const response = draft.trim();
    if (!response) return;
    commitAnswer(isAnswerCorrect(question, draft), response);
  }

  function handleNext() {
    if (phase !== 'feedback') return;

    if (!isLast) {
      setIndex((current) => current + 1);
      setDraft('');
      setSelected(null);
      setPhase('answering');
      return;
    }

    if (!recordedRef.current) {
      recordedRef.current = true;
      recordSession({
        bank,
        scopeId,
        mode,
        correct: correctCount,
        total: questions.length,
      });
    }
    setPhase('results');
  }

  function handleRestart() {
    const nextQuestions = createQuiz({
      scopeEntries,
      bankEntries,
      progress,
      mode,
      count: requestedCount,
    });
    setQuestions(nextQuestions);
    setIndex(0);
    setAnswers([]);
    setDraft('');
    setSelected(null);
    setPhase('answering');
    recordedRef.current = false;
    scrollToTop();
  }

  const accuracy = getSessionAccuracy(correctCount, questions.length);
  const missedQuestions = phase === 'results'
    ? questions.filter((_, questionIndex) => {
        const answer = answers[questionIndex];
        return Boolean(answer && !answer.correct);
      })
    : [];

  return (
    <div className={`quiz-page bank-tone--${bank}`}>
      <div className="quiz-topbar">
        <Link className="quiz-exit" to={exitPath} aria-label={`Exit test and return to ${exitLabel}`}>
          <X size={18} aria-hidden="true" />
          <span>Exit</span>
        </Link>

        <div className="quiz-topbar__center">
          <div className="quiz-topbar__labels">
            <span className="quiz-topbar__scope">{scopeLabel}</span>
            <span className="quiz-topbar__mode">
              <ModeIcon mode={mode} size={14} aria-hidden="true" />
              {MODE_INFO[mode].name}
            </span>
          </div>
          <ProgressBar
            value={completedQuestions}
            max={questions.length}
            label="Test progress"
            className="quiz-progress"
          />
        </div>

        <div className="quiz-score" aria-label={`${correctCount} correct so far`}>
          <Check size={16} aria-hidden="true" />
          <span>{correctCount}</span>
        </div>
      </div>

      {phase === 'results' ? (
        <section className="results-card panel" aria-labelledby="results-title">
          <div className="results-hero">
            <div
              className="score-ring"
              style={{ '--score-angle': `${accuracy * 3.6}deg` } as CSSProperties}
              role="img"
              aria-label={`Score: ${accuracy} percent`}
            >
              <div className="score-ring__inner">
                <strong>{accuracy}%</strong>
                <span>
                  {correctCount} / {questions.length}
                </span>
              </div>
            </div>

            <div className="results-hero__copy">
              <p className="eyebrow">Test complete · {scopeLabel}</p>
              <h1 id="results-title" ref={resultsHeadingRef} tabIndex={-1}>
                {getScoreMessage(accuracy).title}
              </h1>
              <p className="results-hero__lead">{getScoreMessage(accuracy).body}</p>
              <p className="results-hero__meta">
                You answered <strong>{correctCount} of {questions.length}</strong> correctly in{' '}
                {MODE_INFO[mode].name}.
              </p>

              <div className="results-actions">
                <button type="button" className="btn btn--accent" onClick={handleRestart}>
                  <RotateCcw size={16} aria-hidden="true" /> Try again
                </button>
                <Link className="btn btn--ghost" to={exitPath}>
                  Back to {exitLabel}
                </Link>
              </div>
              {group && (
                <Link className="text-link results-change" to={bankPath(bank)}>
                  Choose another {meta.groupNounSingular} <ArrowRight size={15} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>

          <div className="results-review">
            {missedQuestions.length > 0 ? (
              <>
                <div className="results-review__head">
                  <h2>Worth another look</h2>
                  <span className="panel__badge">
                    {missedQuestions.length} {missedQuestions.length === 1 ? 'entry' : 'entries'}
                  </span>
                </div>
                <ul className="missed-list">
                  {missedQuestions.map((missed) => (
                    <li className="missed-row" key={missed.id}>
                      <div className="missed-row__main">
                        <span className="missed-row__term">{missed.entry.term}</span>
                        <Gloss pos={missed.entry.pos} clue={missed.entry.clue} />
                      </div>
                      <span className="missed-row__mode">{MODE_INFO[missed.mode].shortName}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="results-clean">
                <CircleCheck size={24} aria-hidden="true" />
                <div>
                  <h2>Clean sweep</h2>
                  <p>Every entry in this round was answered correctly. Come back later to keep them fresh.</p>
                </div>
              </div>
            )}
          </div>
        </section>
      ) : (
        <article className={`quiz-card quiz-card--${question.mode}`}>
          <h1 className="sr-only">
            {meta.title} · {MODE_INFO[question.mode].name} test
          </h1>
          <header className="quiz-card__meta">
            <span className={`mode-chip mode-chip--${question.mode}`}>
              <ModeIcon mode={question.mode} size={15} aria-hidden="true" />
              {MODE_INFO[question.mode].name}
            </span>
            <span className="quiz-card__count">
              Question {index + 1} of {questions.length}
            </span>
          </header>

          <p
            className="quiz-card__instruction"
            id="quiz-instruction"
            ref={instructionRef}
            tabIndex={-1}
          >
            {getModeInstruction(question.mode, bank)}
          </p>

          {(question.mode === 'en-zh' || question.mode === 'zh-en') && (
            <div
              className={`quiz-prompt ${
                question.mode === 'en-zh' ? 'quiz-prompt--term' : 'quiz-prompt--meaning'
              }`}
            >
              {question.mode === 'en-zh' ? (
                <>
                  <p className="quiz-prompt__term">{entry.term}</p>
                  {entry.bank !== 'roots' && (
                    <AudioButton
                      text={entry.term}
                      label={`Listen to ${entry.term}`}
                      className="quiz-prompt__audio"
                    />
                  )}
                </>
              ) : (
                <Gloss pos={entry.pos} clue={entry.clue} className="quiz-prompt__gloss" />
              )}
            </div>
          )}

          {question.mode === 'spelling' && (
            <>
              <div className="quiz-prompt quiz-prompt--meaning quiz-prompt--spelling">
                <Gloss pos={entry.pos} clue={entry.clue} className="quiz-prompt__gloss" />
                <p className="spelling-hint" id="spelling-hint">
                  <span className="spelling-hint__label">Letter hint</span>
                  <span className="spelling-hint__shape" aria-hidden="true">
                    {letterShape(entry.term)}
                  </span>
                  <span className="sr-only">
                    The answer has {entry.term.replace(/\s/g, '').length} letters.
                  </span>
                </p>
              </div>

              <form className="spelling-form" onSubmit={handleSpellingSubmit} noValidate>
                <label className="sr-only" htmlFor="spelling-answer">
                  Your spelling answer
                </label>
                <input
                  ref={inputRef}
                  id="spelling-answer"
                  className={`spelling-input${
                    phase === 'feedback' ? (wasCorrect ? ' is-correct' : ' is-wrong') : ''
                  }`}
                  type="text"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Type the English word or morpheme..."
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  readOnly={phase === 'feedback'}
                  aria-describedby="spelling-hint"
                  aria-invalid={phase === 'feedback' && !wasCorrect ? true : undefined}
                />
                <button
                  type="submit"
                  className="btn btn--accent"
                  disabled={phase === 'feedback' || draft.trim().length === 0}
                >
                  {phase === 'feedback' ? 'Checked' : 'Check answer'}
                </button>
              </form>
            </>
          )}

          {question.mode !== 'spelling' && (
            <div className="answer-grid" role="group" aria-label="Answer choices">
              {question.options.map((option, optionIndex) => {
                const isCorrectOption = phase === 'feedback' && option.value === question.answer;
                const isWrongOption =
                  phase === 'feedback' && selected === option.value && option.value !== question.answer;
                const isDimmed = phase === 'feedback' && !isCorrectOption && !isWrongOption;

                return (
                  <button
                    key={`${option.value}-${optionIndex}`}
                    type="button"
                    className={`answer-option${isCorrectOption ? ' is-correct' : ''}${
                      isWrongOption ? ' is-wrong' : ''
                    }${isDimmed ? ' is-dimmed' : ''}`}
                    disabled={phase === 'feedback'}
                    onClick={() => handleOption(option)}
                  >
                    <span className="answer-option__letter" aria-hidden="true">
                      {String.fromCharCode(65 + optionIndex)}
                    </span>
                    <span className="answer-option__content">
                      {option.pos ? (
                        <Gloss pos={option.pos} clue={option.clue ?? ''} />
                      ) : (
                        <span className="answer-option__term">{option.text}</span>
                      )}
                    </span>
                    {isCorrectOption && (
                      <Check className="answer-option__mark" size={18} aria-hidden="true" />
                    )}
                    {isWrongOption && (
                      <X className="answer-option__mark" size={18} aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {phase === 'feedback' && (
            <div
              className={`feedback feedback--${wasCorrect ? 'correct' : 'incorrect'}`}
              role="status"
              aria-live="polite"
            >
              <div className="feedback__body">
                <span className="feedback__icon" aria-hidden="true">
                  {wasCorrect ? <CircleCheck size={22} /> : <CircleX size={22} />}
                </span>
                <div className="feedback__text">
                  <p className="feedback__title">{wasCorrect ? 'Correct!' : 'Not quite.'}</p>
                  <p className="feedback__answer">
                    {!wasCorrect && (
                      <span>
                        {question.mode === 'en-zh' ? 'Correct meaning: ' : 'Correct answer: '}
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
                  {!wasCorrect && question.mode === 'spelling' && selected && (
                    <p className="feedback__yours">
                      You wrote: <span>{selected}</span>
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="btn btn--primary feedback__next"
                onClick={handleNext}
                autoFocus
              >
                {isLast ? 'See results' : 'Next question'}{' '}
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          )}
        </article>
      )}
    </div>
  );
}

/** Validates the route, then mounts a fresh session keyed by its settings. */
export function QuizPage() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const bank = isBankId(params.bank) ? params.bank : null;
  const mode = isSessionMode(params.mode) ? params.mode : null;
  const scopeId = params.scopeId ?? '';

  if (!bank || !mode) return <Navigate to="/" replace />;
  if (scopeId !== 'all' && !getGroupInfo(bank, scopeId)) {
    return <Navigate to={bankPath(bank)} replace />;
  }
  if (getScopeEntries(bank, scopeId).length === 0) {
    return <Navigate to={bankPath(bank)} replace />;
  }

  const count = parseSessionCount(searchParams.get('count'));

  return (
    <QuizSession
      key={`${bank}:${scopeId}:${mode}:${count}`}
      bank={bank}
      scopeId={scopeId}
      mode={mode}
      requestedCount={count}
    />
  );
}


