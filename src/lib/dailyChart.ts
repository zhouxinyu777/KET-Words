import type { DailyStat } from '../types';
import type { Language } from '../i18n/en';

export interface DailyChartPoint {
  date: string;
  answered: number;
  correct: number;
}

export interface ChartPoint {
  x: number;
  y: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Shift a YYYY-MM-DD calendar date by a number of UTC days. */
function shiftDate(date: string, offset: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const shifted = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + offset));
  return shifted.toISOString().slice(0, 10);
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Build a zero-filled series for the last `days` days ending at `endDate`
 * (inclusive). Server daily stats are sparse (only days with activity), so the
 * chart always gets one point per calendar day.
 */
export function buildDailySeries(
  dailyStats: readonly DailyStat[],
  endDate: string,
  days = 30,
): DailyChartPoint[] {
  const safeEnd = DATE_PATTERN.test(endDate) ? endDate : todayKey();
  const byDate = new Map<string, DailyStat>();
  for (const stat of dailyStats) {
    if (DATE_PATTERN.test(stat.date)) byDate.set(stat.date, stat);
  }
  const count = Math.max(1, Math.floor(days));
  const series: DailyChartPoint[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = shiftDate(safeEnd, -offset);
    const stat = byDate.get(date);
    series.push({
      date,
      answered: Math.max(0, Number(stat?.answered ?? 0)),
      correct: Math.max(0, Number(stat?.correct ?? 0)),
    });
  }
  return series;
}

/** "21 Dec" (or "12月21日" in Chinese) for a YYYY-MM-DD date, without timezone drift. */
export function formatChartDate(date: string, language: Language = 'en'): string {
  const [, month, day] = date.split('-').map(Number);
  if (!month || !day || month < 1 || month > 12) return date;
  if (language === 'zh') return `${month}月${day}日`;
  return `${day} ${MONTHS[month - 1]}`;
}

/** A friendly even tick maximum (4, 6, 8, 10, 20, ...). */
export function niceAxisMax(value: number): number {
  if (!Number.isFinite(value) || value <= 4) return 4;
  if (value <= 10) return Math.ceil(value / 2) * 2;
  return Math.ceil(value / 10) * 10;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Catmull-Rom -> cubic Bezier path through the points, giving the curve a
 * smooth Test-Focus-style line without needing a charting dependency.
 */
export function buildSmoothPath(points: readonly ChartPoint[]): string {
  if (points.length === 0) return '';
  const first = points[0];
  if (!first) return '';
  if (points.length === 1) return `M ${round(first.x)} ${round(first.y)}`;

  let path = `M ${round(first.x)} ${round(first.y)}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] ?? points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] ?? p2;
    if (!p0 || !p1 || !p2 || !p3) continue;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    path += ` C ${round(cp1x)} ${round(cp1y)}, ${round(cp2x)} ${round(cp2y)}, ${round(p2.x)} ${round(p2.y)}`;
  }
  return path;
}