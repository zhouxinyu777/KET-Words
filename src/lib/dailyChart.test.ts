import { describe, expect, it } from 'vitest';
import {
  buildDailySeries,
  buildSmoothPath,
  formatChartDate,
  niceAxisMax,
} from './dailyChart';

describe('daily progress chart helpers', () => {
  it('zero-fills the last 30 days ending at the server date', () => {
    const series = buildDailySeries(
      [
        { date: '2026-12-29', answered: 5, correct: 4 },
        { date: '2026-12-30', answered: 7, correct: 6 },
        { date: '2026-10-01', answered: 99, correct: 99 },
      ],
      '2026-12-30',
    );

    expect(series).toHaveLength(30);
    expect(series[0]?.date).toBe('2026-12-01');
    expect(series[28]).toMatchObject({ date: '2026-12-29', answered: 5, correct: 4 });
    expect(series[29]).toMatchObject({ date: '2026-12-30', answered: 7, correct: 6 });
    expect(series.reduce((sum, point) => sum + point.answered, 0)).toBe(12);
    expect(series.reduce((sum, point) => sum + point.correct, 0)).toBe(10);
    expect(series.filter((point) => point.answered === 0)).toHaveLength(28);
  });

  it('handles month boundaries, short windows, and invalid dates', () => {
    expect(buildDailySeries([], '2026-03-01', 3).map((point) => point.date)).toEqual([
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
    ]);
    expect(buildDailySeries([], 'not-a-date', 2)).toHaveLength(2);
    expect(buildDailySeries([], '2026-12-30', 0)).toHaveLength(1);
  });

  it('formats chart dates without timezone drift', () => {
    expect(formatChartDate('2026-12-30')).toBe('30 Dec');
    expect(formatChartDate('2026-01-01')).toBe('1 Jan');
    expect(formatChartDate('bad')).toBe('bad');
  });

  it('picks friendly even axis maxima', () => {
    expect(niceAxisMax(0)).toBe(4);
    expect(niceAxisMax(4)).toBe(4);
    expect(niceAxisMax(5)).toBe(6);
    expect(niceAxisMax(10)).toBe(10);
    expect(niceAxisMax(13)).toBe(20);
    expect(niceAxisMax(Number.NaN)).toBe(4);
  });

  it('builds smooth cubic paths and handles short series', () => {
    expect(buildSmoothPath([])).toBe('');
    expect(buildSmoothPath([{ x: 5, y: 5 }])).toBe('M 5 5');
    expect(
      buildSmoothPath([
        { x: 0, y: 10 },
        { x: 10, y: 0 },
      ]),
    ).toBe('M 0 10 C 1.67 8.33, 8.33 1.67, 10 0');
  });
});