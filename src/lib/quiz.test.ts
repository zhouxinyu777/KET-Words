import { describe, expect, it } from 'vitest';
import type { Entry, PracticeMode } from '../types';
import { getGloss, getGlossKey } from './gloss';
import { buildQuestion, buildQuizQuestions, letterShape, shuffle, type QuizQuestion } from './quiz';
import { seededRandom } from '../test/random';

function makeEntry(overrides: Partial<Entry> & Pick<Entry, 'id' | 'term' | 'clue'>): Entry {
  return {
    bank: 'units',
    groupId: 'test-group',
    variants: [overrides.term],
    pos: ['n'],
    ...overrides,
  };
}

const fixtures: Entry[] = [
  makeEntry({ id: 'test:apple', term: 'apple', clue: '苹果' }),
  makeEntry({ id: 'test:banana', term: 'banana', clue: '香蕉' }),
  makeEntry({ id: 'test:orange', term: 'orange', clue: '橙' }),
  makeEntry({ id: 'test:pear', term: 'pear', clue: '梨' }),
  makeEntry({ id: 'test:fruit', term: 'fruit', clue: '水果' }),
];

function expectValidOptions(question: QuizQuestion) {
  expect(question.options).toHaveLength(4);
  const values = question.options.map((option) => option.value);
  expect(new Set(values).size).toBe(4);
  expect(values).toContain(question.answer);
}

describe('multiple-choice questions', () => {
  it('offers four unique en-zh options whose submitted value is the displayed gloss', () => {
    const question = buildQuestion(fixtures[0], 'en-zh', fixtures, fixtures, seededRandom(1));
    expectValidOptions(question);
    expect(question.answer).toBe(getGloss(fixtures[0]));
    expect(question.options.every((option) => option.pos)).toBe(true);
    expect(question.entry.id).toBe('test:apple');
    expect(question.options.filter((option) => option.value === question.answer)).toHaveLength(1);
  });

  it('never offers an entry with the same meaning as a wrong option, in any mode', () => {
    const synonym = makeEntry({ id: 'test:apple-synonym', term: 'pomme', clue: '苹果' });
    const bankEntries = [...fixtures, synonym];
    const targetGloss = getGlossKey(fixtures[0]);

    const meaningQuestion = buildQuestion(fixtures[0], 'en-zh', bankEntries, bankEntries, seededRandom(2));
    expectValidOptions(meaningQuestion);
    expect(
      meaningQuestion.options.filter((option) => option.pos && option.clue === '苹果'),
    ).toHaveLength(1);
    expect(meaningQuestion.options.some((option) => option.text.includes('pomme'))).toBe(false);

    const recallQuestion = buildQuestion(fixtures[0], 'zh-en', bankEntries, bankEntries, seededRandom(2));
    expectValidOptions(recallQuestion);
    const optionTerms = recallQuestion.options.map((option) => option.text);
    expect(optionTerms).toContain('apple');
    // The server accepts same-meaning synonyms, so they must never be distractors.
    expect(optionTerms).not.toContain('pomme');
    for (const option of recallQuestion.options) {
      const candidate = bankEntries.find((entry) => entry.term === option.text);
      if (option.value !== recallQuestion.answer) {
        expect(getGlossKey(candidate as Entry)).not.toBe(targetGloss);
      }
    }
  });

  it('tops up distractors from the whole bank when the scope is tiny', () => {
    const question = buildQuestion(fixtures[0], 'zh-en', [fixtures[0]], fixtures, seededRandom(3));
    expectValidOptions(question);
    expect(question.options.map((option) => option.text)).toContain('apple');
  });

  it('builds spelling questions without options and with the term as the answer', () => {
    const question = buildQuestion(fixtures[0], 'spelling', fixtures, fixtures);
    expect(question.options).toEqual([]);
    expect(question.answer).toBe('apple');
    expect(question.mode).toBe('spelling');
  });
});

describe('building a round from server-planned entries', () => {
  const planned: Entry[] = Array.from({ length: 10 }, (_, index) =>
    makeEntry({
      id: `test:word-${index}`,
      term: `word${index}`,
      clue: `词${index}`,
      variants: [`word${index}`],
    }),
  );

  it('keeps the planned session order', () => {
    const questions = buildQuizQuestions({
      entries: planned,
      scopeEntries: planned,
      bankEntries: planned,
      mode: 'en-zh',
      rng: seededRandom(5),
    });
    expect(questions).toHaveLength(10);
    expect(questions.map((question) => question.entry.id)).toEqual(
      planned.map((entry) => entry.id),
    );
    expect(questions.every((question) => question.mode === 'en-zh')).toBe(true);
  });

  it('balances the three styles in a mixed round', () => {
    const questions = buildQuizQuestions({
      entries: planned,
      scopeEntries: planned,
      bankEntries: planned,
      mode: 'mixed',
      rng: seededRandom(7),
    });
    expect(questions).toHaveLength(10);
    const counts = new Map<PracticeMode, number>();
    for (const question of questions) {
      counts.set(question.mode, (counts.get(question.mode) ?? 0) + 1);
      if (question.mode === 'spelling') {
        expect(question.options).toEqual([]);
      } else {
        expectValidOptions(question);
      }
    }
    expect(counts.get('en-zh')).toBe(4);
    expect(counts.get('zh-en')).toBe(3);
    expect(counts.get('spelling')).toBe(3);
  });

  it('supports a smaller round for any mode', () => {
    for (const mode of ['en-zh', 'zh-en', 'spelling'] as const) {
      const questions = buildQuizQuestions({
        entries: planned.slice(0, 4),
        scopeEntries: planned,
        bankEntries: planned,
        mode,
        rng: seededRandom(11),
      });
      expect(questions).toHaveLength(4);
      expect(questions.every((question) => question.mode === mode)).toBe(true);
    }
  });
});

describe('hints and shuffling', () => {
  it('reveals only the letter shape of a term', () => {
    expect(letterShape('apple')).toBe('•••••');
    expect(letterShape('ice cream')).toBe('•••  •••••');
    expect(letterShape('advertisement/ad')).toBe(`${'•'.repeat(13)}/••`);
    expect(letterShape('apple')).not.toMatch(/[a-z]/i);
  });

  it('shuffles a copy deterministically with a seeded RNG', () => {
    const input = [1, 2, 3, 4, 5];
    const first = shuffle(input, seededRandom(3));
    const second = shuffle(input, seededRandom(3));
    expect(first).toEqual(second);
    expect([...first].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });
});
