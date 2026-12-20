import { PRACTICE_MODES } from '../types';
import type { Entry, PracticeMode, SessionMode } from '../types';
import { getGloss, getGlossKey } from './gloss';

export interface QuizOption {
  /** The value submitted to POST /api/answers when this option is chosen. */
  value: string;
  /** The text shown on the option button. */
  text: string;
  /** Present for meaning options so they can render part-of-speech labels. */
  pos?: string[];
  clue?: string;
}

export interface QuizQuestion {
  id: string;
  entry: Entry;
  mode: PracticeMode;
  options: QuizOption[];
  /** Canonical correct option value; the server still decides correctness. */
  answer: string;
}

export type RandomSource = () => number;

export function shuffle<T>(items: readonly T[], rng: RandomSource = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(rng() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function optionKey(entry: Entry, mode: PracticeMode): string {
  return mode === 'en-zh' ? getGlossKey(entry) : entry.term;
}

function makeOption(entry: Entry, mode: PracticeMode): QuizOption {
  if (mode === 'en-zh') {
    const text = getGloss(entry);
    return { value: text, text, pos: entry.pos, clue: entry.clue };
  }
  return { value: entry.term, text: entry.term };
}

/**
 * Creates one question. Distractors come from the selected scope first and are
 * topped up from the whole bank. Candidates that share the target's meaning are
 * never used as wrong options, so every distractor is guaranteed wrong under the
 * server's same-meaning synonym rules.
 */
export function buildQuestion(
  entry: Entry,
  mode: PracticeMode,
  scopeEntries: readonly Entry[],
  bankEntries: readonly Entry[],
  rng: RandomSource = Math.random,
): QuizQuestion {
  if (mode === 'spelling') {
    return {
      id: `spelling:${entry.id}`,
      entry,
      mode,
      options: [],
      answer: entry.term,
    };
  }

  const targetGlossKey = getGlossKey(entry);
  const targetOption = makeOption(entry, mode);
  const usedOptionKeys = new Set<string>([optionKey(entry, mode)]);
  const candidates = [...shuffle(scopeEntries, rng), ...shuffle(bankEntries, rng)];
  const distractors: QuizOption[] = [];

  for (const candidate of candidates) {
    if (distractors.length === 3) break;
    if (candidate.id === entry.id) continue;
    // A word with the same meaning would also be accepted as correct by the server.
    if (getGlossKey(candidate) === targetGlossKey) continue;

    const key = optionKey(candidate, mode);
    if (usedOptionKeys.has(key)) continue;
    usedOptionKeys.add(key);
    distractors.push(makeOption(candidate, mode));
  }

  return {
    id: `${mode}:${entry.id}`,
    entry,
    mode,
    options: shuffle([targetOption, ...distractors], rng),
    answer: targetOption.value,
  };
}

export interface BuildQuizInput {
  /** Planned entries in session order (server-selected). */
  entries: readonly Entry[];
  /** Entries of the current group/library, used for distractors first. */
  scopeEntries: readonly Entry[];
  /** All entries of the same library; used for fallback distractors. */
  bankEntries: readonly Entry[];
  mode: SessionMode;
  rng?: RandomSource;
}

/**
 * Builds the round for a server-planned entry list, preserving the session's
 * question order. In mixed mode the three question styles are balanced.
 */
export function buildQuizQuestions({
  entries,
  scopeEntries,
  bankEntries,
  mode,
  rng = Math.random,
}: BuildQuizInput): QuizQuestion[] {
  const plannedModes = entries.map((_, index) => PRACTICE_MODES[index % PRACTICE_MODES.length]);
  const mixedModes = shuffle(plannedModes, rng);

  return entries.map((entry, index) => {
    const questionMode = mode === 'mixed' ? (mixedModes[index] ?? PRACTICE_MODES[0]) : mode;
    return buildQuestion(entry, questionMode, scopeEntries, bankEntries, rng);
  });
}

/** A shape-only hint that reveals letter count and word breaks, never letters. */
export function letterShape(term: string): string {
  return term
    .split(' ')
    .map((part) => part.replace(/[a-z]/gi, '•'))
    .join('  ');
}
