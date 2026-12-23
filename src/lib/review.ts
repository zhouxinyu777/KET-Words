import type { Entry, PracticeMode } from '../types';
import { buildQuestion, type QuizQuestion } from './quiz';

/** The initial planned round or a Review Words follow-up pass. */
export type ReviewPhase = 'initial' | 'review';

/**
 * One appearance of a word in the round. Review appearances get a fresh key
 * (and a fresh question id) on every pass so rendering, auto-play and effects
 * can repeat safely without reusing an earlier occurrence.
 */
export interface RoundQuestion {
  key: string;
  question: QuizQuestion;
  phase: ReviewPhase;
  /** 0 for the initial planned round; 1-based pass number for review. */
  pass: number;
}

/** The entry and mode a word must be reviewed in (same mode as its initial question). */
export interface ReviewSource {
  entry: Entry;
  mode: PracticeMode;
}

/** Minimal answer shape needed to decide re-queueing. */
export interface ReviewAnswerLike {
  correct: boolean;
}

export function buildInitialRound(questions: readonly QuizQuestion[]): RoundQuestion[] {
  return questions.map((question, index) => ({
    key: `initial:${index}:${question.id}`,
    question,
    phase: 'initial' as const,
    pass: 0,
  }));
}

/**
 * Builds one review pass from the sources in order. Every call regenerates the
 * question (including fresh multiple-choice options) and gives it a unique key
 * because the same word may be reviewed on several passes.
 */
export function buildReviewPass(
  sources: readonly ReviewSource[],
  pass: number,
  scopeEntries: readonly Entry[],
  bankEntries: readonly Entry[],
): RoundQuestion[] {
  return sources.map((source, position) => {
    const question = buildQuestion(source.entry, source.mode, scopeEntries, bankEntries);
    const occurrenceKey = `review:${pass}:${position}:${source.entry.id}:${source.mode}`;
    return {
      key: occurrenceKey,
      question: { ...question, id: `${occurrenceKey}:${question.id}` },
      phase: 'review' as const,
      pass,
    };
  });
}

function wrongSources(
  occurrences: readonly RoundQuestion[],
  answers: Readonly<Record<number, ReviewAnswerLike>>,
  matches: (occurrence: RoundQuestion) => boolean,
): ReviewSource[] {
  const sources: ReviewSource[] = [];
  occurrences.forEach((occurrence, index) => {
    if (!matches(occurrence)) return;
    const answer = answers[index];
    if (!answer || answer.correct) return;
    sources.push({ entry: occurrence.question.entry, mode: occurrence.question.mode });
  });
  return sources;
}

/**
 * First review queue: every initially wrong entry in initial question order,
 * each with the mode of its initial question. Initial questions answered
 * correctly are never included.
 */
export function initialReviewSources(
  occurrences: readonly RoundQuestion[],
  answers: Readonly<Record<number, ReviewAnswerLike>>,
): ReviewSource[] {
  return wrongSources(occurrences, answers, (occurrence) => occurrence.phase === 'initial');
}

/**
 * Wrong entries of one review pass in pass order. These become exactly the
 * next pass's queue; correct review answers are not queued again.
 */
export function reviewPassWrongSources(
  occurrences: readonly RoundQuestion[],
  answers: Readonly<Record<number, ReviewAnswerLike>>,
  pass: number,
): ReviewSource[] {
  return wrongSources(
    occurrences,
    answers,
    (occurrence) => occurrence.phase === 'review' && occurrence.pass === pass,
  );
}

export interface ReviewPassPosition {
  pass: number;
  /** 1-based position within the current pass. */
  position: number;
  /** Number of questions in the current pass. */
  length: number;
}

/** The caller's position inside the review pass containing `index`, or null for initial. */
export function getReviewPassPosition(
  occurrences: readonly RoundQuestion[],
  index: number,
): ReviewPassPosition | null {
  const current = occurrences[index];
  if (!current || current.phase !== 'review') return null;
  let position = 0;
  let length = 0;
  occurrences.forEach((occurrence, occurrenceIndex) => {
    if (occurrence.phase !== 'review' || occurrence.pass !== current.pass) return;
    length += 1;
    if (occurrenceIndex === index) position = length;
  });
  return position > 0 ? { pass: current.pass, position, length } : null;
}
