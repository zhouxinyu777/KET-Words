import { describe, expect, it } from 'vitest';
import type { Entry, PracticeMode } from '../types';
import { createEmptyProgress } from './progress';
import {
  buildQuestion,
  createQuiz,
  getEntryWeight,
  isAnswerCorrect,
  normalizeAnswer,
  selectEntriesForSession,
  type QuizQuestion,
} from './quiz';
import { BANK_ENTRIES, BANK_GROUP_INFO, getScopeEntries } from './vocab';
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

describe('answer normalization', () => {
  it('ignores case, surrounding space, hyphens, dots, and apostrophes', () => {
    expect(normalizeAnswer('  Ice-Cream  ')).toBe('ice cream');
    expect(normalizeAnswer('Dr.')).toBe('dr');
    expect(normalizeAnswer('don’t')).toBe('dont');
    expect(normalizeAnswer('T-shirt')).toBe('t shirt');
    expect(normalizeAnswer('   ')).toBe('');
  });

  it('checks spelling answers against normalized accepted forms', () => {
    const entry = makeEntry({
      id: 'test:ad',
      term: 'advertisement/ad',
      variants: ['advertisement/ad', 'advertisement', 'ad'],
      clue: '广告',
    });
    const question = buildQuestion(entry, 'spelling', fixtures, fixtures);

    expect(isAnswerCorrect(question, 'ad')).toBe(true);
    expect(isAnswerCorrect(question, ' Advertisement ')).toBe(true);
    expect(isAnswerCorrect(question, 'advert')).toBe(false);
    expect(isAnswerCorrect(question, '')).toBe(false);
  });
});

describe('multiple-choice questions', () => {
  it('offers four unique options and includes the correct meaning', () => {
    const question = buildQuestion(fixtures[0], 'en-zh', fixtures, fixtures, seededRandom(1));
    expectValidOptions(question);
    expect(question.options.every((option) => option.pos)).toBe(true);
    expect(question.entry.id).toBe('test:apple');
    expect(isAnswerCorrect(question, question.answer)).toBe(true);

    const wrongOption = question.options.find((option) => option.value !== question.answer);
    expect(wrongOption).toBeDefined();
    expect(isAnswerCorrect(question, wrongOption?.value ?? '')).toBe(false);
  });

  it('never uses an entry with the same meaning as a wrong option', () => {
    const synonym = makeEntry({ id: 'test:apple-synonym', term: 'pomme', clue: '苹果' });
    const bankEntries = [...fixtures, synonym];

    const meaningQuestion = buildQuestion(fixtures[0], 'en-zh', bankEntries, bankEntries, seededRandom(2));
    expectValidOptions(meaningQuestion);
    expect(meaningQuestion.options.filter((option) => option.value === 'n 苹果')).toHaveLength(1);

    const recallQuestion = buildQuestion(fixtures[0], 'zh-en', bankEntries, bankEntries, seededRandom(2));
    expectValidOptions(recallQuestion);
    const optionTerms = recallQuestion.options.map((option) => option.text);
    expect(optionTerms).toContain('apple');
    expect(optionTerms).not.toContain('pomme');
  });

  it('tops up distractors from the whole bank when the scope is tiny', () => {
    const scope = [fixtures[0]];
    const question = buildQuestion(fixtures[0], 'zh-en', scope, fixtures, seededRandom(3));
    expectValidOptions(question);
  });

  it('accepts every same-meaning synonym in the bank for spelling', () => {
    const synonym = makeEntry({
      id: 'test:apple-synonym',
      term: 'pomme',
      variants: ['pomme', 'apple'],
      clue: '苹果',
    });
    const bankEntries = [...fixtures, synonym];
    const question = buildQuestion(fixtures[0], 'spelling', [fixtures[0]], bankEntries);

    expect(question.acceptedAnswers).toEqual(expect.arrayContaining(['apple', 'pomme']));
    expect(isAnswerCorrect(question, 'pomme')).toBe(true);
    expect(isAnswerCorrect(question, 'apple')).toBe(true);
  });
});

describe('session creation', () => {
  it('balances the three styles in a mixed round', () => {
    const scope = getScopeEntries('topics', 'topic-01');
    const questions = createQuiz({
      scopeEntries: scope,
      bankEntries: BANK_ENTRIES.topics,
      progress: createEmptyProgress(),
      mode: 'mixed',
      count: 10,
      rng: seededRandom(7),
    });

    expect(questions).toHaveLength(10);
    expect(new Set(questions.map((question) => question.entry.id)).size).toBe(10);

    const counts = new Map<PracticeMode, number>();
    for (const question of questions) {
      counts.set(question.mode, (counts.get(question.mode) ?? 0) + 1);
      expect(scope.some((entry) => entry.id === question.entry.id)).toBe(true);
    }
    expect(counts.get('en-zh')).toBe(4);
    expect(counts.get('zh-en')).toBe(3);
    expect(counts.get('spelling')).toBe(3);
  });

  it('caps a round at the number of entries in a small scope', () => {
    const group = BANK_GROUP_INFO.topics.find((item) => item.title === 'Learning a Language');
    expect(group?.entries).toHaveLength(6);

    const questions = createQuiz({
      scopeEntries: group?.entries ?? [],
      bankEntries: BANK_ENTRIES.topics,
      progress: createEmptyProgress(),
      mode: 'en-zh',
      count: 20,
      rng: seededRandom(4),
    });
    expect(questions).toHaveLength(6);
  });

  it('can create a valid round for every group and every mode', () => {
    for (const bank of ['units', 'topics', 'roots'] as const) {
      for (const group of BANK_GROUP_INFO[bank]) {
        for (const mode of ['en-zh', 'zh-en', 'spelling'] as const) {
          const questions = createQuiz({
            scopeEntries: group.entries,
            bankEntries: BANK_ENTRIES[bank],
            progress: createEmptyProgress(),
            mode,
            count: 4,
            rng: seededRandom(11),
          });

          expect(questions).toHaveLength(4);
          for (const question of questions) {
            expect(question.entry.bank).toBe(bank);
            expect(group.entries.some((entry) => entry.id === question.entry.id)).toBe(true);
            expect(question.mode).toBe(mode);

            if (mode === 'spelling') {
              expect(question.options).toEqual([]);
              expect(question.acceptedAnswers.length).toBeGreaterThan(0);
              expect(question.acceptedAnswers).toContain(normalizeAnswer(question.entry.term));
            } else {
              expectValidOptions(question);
            }
          }
        }
      }
    }
  }, 20_000);

  it('favours shaky or unseen entries over recently mastered ones', () => {
    const now = new Date('2026-12-20T10:00:00Z');
    const progress = createEmptyProgress();
    const old = '2026-12-15T10:00:00.000Z';

    progress.entries['test:apple'] = {
      level: 5,
      seen: 9,
      correct: 9,
      wrong: 0,
      correctStreak: 5,
      lastPractisedAt: old,
    };
    progress.entries['test:banana'] = {
      level: 1,
      seen: 3,
      correct: 1,
      wrong: 2,
      correctStreak: 0,
      lastPractisedAt: old,
    };

    expect(getEntryWeight(progress, 'test:apple', now)).toBeLessThan(
      getEntryWeight(progress, 'test:banana', now),
    );
    expect(getEntryWeight(progress, 'test:unseen', now)).toBe(5);

    const shakyOldWeight = getEntryWeight(progress, 'test:banana', now);
    progress.entries['test:banana'] = {
      ...progress.entries['test:banana'],
      lastPractisedAt: '2026-12-20T08:00:00.000Z',
    };
    expect(getEntryWeight(progress, 'test:banana', now)).toBeLessThan(shakyOldWeight);
  });

  it('samples entries without duplicates', () => {
    const selected = selectEntriesForSession(
      fixtures,
      createEmptyProgress(),
      4,
      seededRandom(9),
    );
    expect(selected).toHaveLength(4);
    expect(new Set(selected.map((entry) => entry.id)).size).toBe(4);
  });
});
