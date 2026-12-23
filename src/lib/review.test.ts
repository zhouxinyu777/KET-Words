import { describe, expect, it } from 'vitest';
import type { Entry, PracticeMode } from '../types';
import type { QuizQuestion } from './quiz';
import {
  buildInitialRound,
  buildReviewPass,
  getReviewPassPosition,
  initialReviewSources,
  reviewPassWrongSources,
} from './review';

function makeEntry(id: string, term: string, clue: string): Entry {
  return {
    id,
    bank: 'units',
    groupId: 'unit-01',
    term,
    variants: [term],
    pos: ['n'],
    clue,
  };
}

const entries = [
  makeEntry('a', 'alpha', '甲'),
  makeEntry('b', 'bravo', '乙'),
  makeEntry('c', 'charlie', '丙'),
  makeEntry('d', 'delta', '丁'),
];
const byId = new Map(entries.map((entry) => [entry.id, entry] as const));

function initialQuestion(entry: Entry, mode: PracticeMode): QuizQuestion {
  return {
    id: `${mode}:${entry.id}`,
    entry,
    mode,
    options: [],
    answer: mode === 'en-zh' ? entry.clue : entry.term,
  };
}

const initialQuestions = [
  initialQuestion(entries[0] as Entry, 'en-zh'),
  initialQuestion(entries[1] as Entry, 'spelling'),
  initialQuestion(entries[2] as Entry, 'zh-en'),
  initialQuestion(entries[3] as Entry, 'en-zh'),
];
const initial = buildInitialRound(initialQuestions);

describe('Review Words round helpers', () => {
  it('keys every initial occurrence uniquely with phase initial and pass 0', () => {
    expect(initial.map((occurrence) => occurrence.phase)).toEqual([
      'initial',
      'initial',
      'initial',
      'initial',
    ]);
    expect(initial.map((occurrence) => occurrence.pass)).toEqual([0, 0, 0, 0]);
    expect(new Set(initial.map((occurrence) => occurrence.key)).size).toBe(4);
  });

  it('builds the first review queue from initial misses in initial order and mode', () => {
    const sources = initialReviewSources(initial, {
      0: { correct: true },
      1: { correct: false },
      2: { correct: false },
      3: { correct: true },
    });
    expect(sources.map((source) => [source.entry.id, source.mode])).toEqual([
      ['b', 'spelling'],
      ['c', 'zh-en'],
    ]);
    // Correct initial answers and unanswered initial questions are not queued.
    expect(
      initialReviewSources(initial, { 0: { correct: true }, 2: { correct: false } }).map(
        (source) => source.entry.id,
      ),
    ).toEqual(['c']);
  });

  it('regenerates fresh questions with unique keys for repeated review passes', () => {
    const sources = [{ entry: byId.get('b') as Entry, mode: 'spelling' as const }];
    const first = buildReviewPass(sources, 1, entries, entries);
    const second = buildReviewPass(sources, 2, entries, entries);
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(first[0]?.phase).toBe('review');
    expect(first[0]?.pass).toBe(1);
    expect(second[0]?.pass).toBe(2);
    expect(first[0]?.key).not.toBe(second[0]?.key);
    expect(first[0]?.question.id).not.toBe(second[0]?.question.id);
    expect(first[0]?.question).not.toBe(second[0]?.question);
    expect(first[0]?.question.mode).toBe('spelling');
    expect(first[0]?.question.entry.id).toBe('b');
  });

  it('turns only the wrong entries of a pass into the next pass in pass order', () => {
    const passOne = buildReviewPass(
      [
        { entry: byId.get('a') as Entry, mode: 'en-zh' },
        { entry: byId.get('b') as Entry, mode: 'spelling' },
        { entry: byId.get('c') as Entry, mode: 'zh-en' },
      ],
      1,
      entries,
      entries,
    );
    const occurrences = [...initial, ...passOne];
    const offset = initial.length;
    const answers = {
      0: { correct: true },
      1: { correct: false }, // initial b: the first review pass is not the queue source here
      2: { correct: true },
      3: { correct: true },
      [offset]: { correct: false },
      [offset + 1]: { correct: true },
      [offset + 2]: { correct: false },
    };
    expect(reviewPassWrongSources(occurrences, answers, 1).map((source) => source.mode)).toEqual([
      'en-zh',
      'zh-en',
    ]);
    expect(reviewPassWrongSources(occurrences, answers, 1).map((source) => source.entry.id)).toEqual([
      'a',
      'c',
    ]);
    // A clean pass produces no next queue.
    expect(reviewPassWrongSources(occurrences, answers, 2)).toEqual([]);
  });

  it('reports the 1-based position and length inside a review pass', () => {
    const passOne = buildReviewPass(
      [
        { entry: byId.get('a') as Entry, mode: 'en-zh' },
        { entry: byId.get('b') as Entry, mode: 'en-zh' },
      ],
      1,
      entries,
      entries,
    );
    const passTwo = buildReviewPass(
      [{ entry: byId.get('a') as Entry, mode: 'en-zh' }],
      2,
      entries,
      entries,
    );
    const occurrences = [...initial, ...passOne, ...passTwo];
    expect(getReviewPassPosition(occurrences, 0)).toBeNull();
    expect(getReviewPassPosition(occurrences, initial.length + 1)).toEqual({
      pass: 1,
      position: 2,
      length: 2,
    });
    expect(getReviewPassPosition(occurrences, occurrences.length - 1)).toEqual({
      pass: 2,
      position: 1,
      length: 1,
    });
  });
});
