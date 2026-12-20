import { PRACTICE_MODES } from '../types';
import type { Entry, PracticeMode, ProgressState, SessionMode } from '../types';
import { getGloss, getGlossKey } from './gloss';

export interface QuizOption {
  /** The value compared against the correct answer. */
  value: string;
  /** The text shown on the option button. */
  text: string;
  /** Present for meaning options so they can render part-of-speech badges. */
  pos?: string[];
  clue?: string;
}

export interface QuizQuestion {
  id: string;
  entry: Entry;
  mode: PracticeMode;
  options: QuizOption[];
  answer: string;
  /** Normalised spelling answers (empty for multiple-choice questions). */
  acceptedAnswers: string[];
}

export type RandomSource = () => number;

/**
 * Lowercases and tidies an answer for comparison. Hyphens, dots and brackets
 * become spaces; apostrophes are optional. This lets "ice-cream" and
 * "ice cream", or "Dr." and "Dr", all count for the same entry.
 */
export function normalizeAnswer(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[\u2010-\u2015\u2212-]/g, ' ')
    .replace(/[.,()]/g, ' ')
    .replace(/'/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isAnswerCorrect(question: QuizQuestion, response: string): boolean {
  if (question.mode === 'spelling') {
    const normalized = normalizeAnswer(response);
    return normalized.length > 0 && question.acceptedAnswers.includes(normalized);
  }
  return response === question.answer;
}

export function shuffle<T>(items: readonly T[], rng: RandomSource = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(rng() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function randomFraction(rng: RandomSource): number {
  const value = rng();
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 0.999999999);
}

/**
 * Entries that are new get the most attention, followed by shaky entries.
 * Items practised in the last few hours are temporarily deprioritised so a
 * session does not repeat the same handful of answers.
 */
export function getEntryWeight(progress: ProgressState, entryId: string, now: Date = new Date()): number {
  const entryProgress = progress.entries[entryId];
  if (!entryProgress || entryProgress.seen === 0) return 5;

  let weight = Math.max(0.8, 5 - entryProgress.level);
  if (entryProgress.wrong > entryProgress.correct) weight += 0.8;

  if (entryProgress.lastPractisedAt) {
    const lastPractised = new Date(entryProgress.lastPractisedAt).getTime();
    const hoursSince = (now.getTime() - lastPractised) / 3_600_000;
    if (hoursSince >= 0 && hoursSince < 12) weight *= 0.35;
    else if (hoursSince >= 0 && hoursSince < 24) weight *= 0.65;
  }

  return Math.max(0.25, weight);
}

/** Weighted sampling without replacement. */
export function selectEntriesForSession(
  entries: readonly Entry[],
  progress: ProgressState,
  count: number,
  rng: RandomSource = Math.random,
  now: Date = new Date(),
): Entry[] {
  const pool = entries.map((entry) => ({
    entry,
    weight: getEntryWeight(progress, entry.id, now),
  }));
  const chosen: Entry[] = [];
  const target = Math.max(0, Math.min(count, pool.length));

  while (chosen.length < target && pool.length > 0) {
    const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
    let ticket = randomFraction(rng) * totalWeight;
    let chosenIndex = pool.length - 1;

    for (let index = 0; index < pool.length; index += 1) {
      ticket -= pool[index].weight;
      if (ticket < 0) {
        chosenIndex = index;
        break;
      }
    }

    const [picked] = pool.splice(chosenIndex, 1);
    chosen.push(picked.entry);
  }

  return chosen;
}

/** Spelling accepts the display term, its variants, and same-meaning synonyms in the bank. */
function getAcceptedSpellingAnswers(entry: Entry, bankEntries: readonly Entry[]): string[] {
  const targetGlossKey = getGlossKey(entry);
  const accepted = new Set<string>();

  for (const candidate of bankEntries) {
    if (getGlossKey(candidate) !== targetGlossKey) continue;
    for (const variant of candidate.variants) {
      const normalized = normalizeAnswer(variant);
      if (normalized) accepted.add(normalized);
    }
  }

  // Always include the target, even if the caller passed a partial bank list.
  for (const variant of entry.variants) {
    const normalized = normalizeAnswer(variant);
    if (normalized) accepted.add(normalized);
  }

  return [...accepted];
}

function optionKey(entry: Entry, mode: PracticeMode): string {
  return mode === 'en-zh' ? getGlossKey(entry) : normalizeAnswer(entry.term);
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
 * never used as wrong options, so recall questions have one defensible answer.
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
      acceptedAnswers: getAcceptedSpellingAnswers(entry, bankEntries),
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

    // A word with the same meaning would also be a correct answer.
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
    acceptedAnswers: [],
  };
}

export interface CreateQuizInput {
  /** The unit, topic, affix group, or all entries of a bank. */
  scopeEntries: readonly Entry[];
  /** All entries of the same bank; used for fallbacks and synonym answers. */
  bankEntries: readonly Entry[];
  progress: ProgressState;
  mode: SessionMode;
  count: number;
  rng?: RandomSource;
  now?: Date;
}

/**
 * Builds a full round. In mixed mode the three question styles are balanced:
 * every third question is a spelling prompt, for example.
 */
export function createQuiz({
  scopeEntries,
  bankEntries,
  progress,
  mode,
  count,
  rng = Math.random,
  now = new Date(),
}: CreateQuizInput): QuizQuestion[] {
  const selected = selectEntriesForSession(scopeEntries, progress, count, rng, now);
  const modes = selected.map((_, index) => PRACTICE_MODES[index % PRACTICE_MODES.length]);
  const mixedModes = shuffle(modes, rng);

  return selected.map((entry, index) => {
    const questionMode = mode === 'mixed' ? mixedModes[index] : mode;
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
