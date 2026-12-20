import type { PracticeMode } from '../types.ts';

/**
 * The minimum entry information needed to judge an answer. Mirrors the app's
 * Entry shape so the rules match the frontend's existing quiz engine exactly.
 */
export interface EvaluationEntry {
  id: string;
  term: string;
  variants: string[];
  pos: string[];
  clue: string;
}

/** Full gloss as shown in the UI: "adj 有能力的". */
export function getGloss(entry: Pick<EvaluationEntry, 'pos' | 'clue'>): string {
  return entry.pos.length > 0 ? `${entry.pos.join('/')} ${entry.clue}` : entry.clue;
}

/**
 * Canonical meaning key: part-of-speech order is ignored and the clue is
 * NFKC-normalised with collapsed whitespace. Two entries with the same key are
 * same-meaning synonyms for answer purposes.
 */
export function getGlossKey(entry: Pick<EvaluationEntry, 'pos' | 'clue'>): string {
  const pos = [...entry.pos]
    .map((token) => token.toLowerCase())
    .sort()
    .join('/');
  const clue = entry.clue.normalize('NFKC').replace(/\s+/g, ' ').trim();
  return `${pos}|${clue}`;
}

/**
 * Normalises an English answer (zh-en and spelling), mirroring the frontend's
 * normalizeAnswer: NFKC, lowercase, curly apostrophes unified, dashes/hyphens
 * become spaces, .,() become spaces, apostrophes removed, whitespace collapsed.
 * So "ice-cream", "ice cream", "Dr." and "Dr" all compare equal to their
 * stored variants, and case/extra spaces never matter.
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

/**
 * Normalises a Chinese gloss answer (en-zh): NFKC, lowercase (POS tokens),
 * whitespace collapsed, and spaces around the POS "/" separator removed.
 */
export function normalizeGlossText(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Decides whether `answer` is correct for `target` in `mode`.
 *
 * - en-zh: the answer is compared (as a gloss or as a clue alone) with the
 *   target and with every same-meaning entry in the same library.
 * - zh-en / spelling: the answer is compared with the normalised `variants`
 *   of the target and of every same-meaning entry in the same library. The
 *   library (bank) boundary is deliberately not crossed.
 *
 * `bankEntries` should contain every entry of the target's library.
 */
export function evaluateAnswer(
  target: EvaluationEntry,
  bankEntries: readonly EvaluationEntry[],
  mode: PracticeMode,
  answer: string,
): boolean {
  const targetKey = getGlossKey(target);
  const synonyms = bankEntries.filter(
    (candidate) => candidate.id !== target.id && getGlossKey(candidate) === targetKey,
  );
  const candidates = [target, ...synonyms];

  if (mode === 'en-zh') {
    const submitted = normalizeGlossText(answer);
    if (submitted.length === 0) return false;
    for (const candidate of candidates) {
      if (submitted === normalizeGlossText(getGloss(candidate))) return true;
      if (submitted === normalizeGlossText(candidate.clue)) return true;
    }
    return false;
  }

  const submitted = normalizeAnswer(answer);
  if (submitted.length === 0) return false;
  for (const candidate of candidates) {
    for (const variant of candidate.variants) {
      if (normalizeAnswer(variant) === submitted) return true;
    }
  }
  return false;
}