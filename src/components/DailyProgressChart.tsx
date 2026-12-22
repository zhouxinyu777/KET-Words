import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { DailyStat } from '../types';
import { usePreferences } from '../context/PreferencesContext';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import { useI18n } from '../i18n/I18nContext';
import {
  buildDailySeries,
  buildSmoothPath,
  formatChartDate,
  niceAxisMax,
  type ChartPoint,
} from '../lib/dailyChart';

interface DailyProgressChartProps {
  dailyStats: readonly DailyStat[];
  /** Server "today" date (YYYY-MM-DD) so the axis matches the server's daily keys. */
  endDate: string;
  days?: number;
}

const CHART_HEIGHT = 224;
const PADDING = { top: 18, right: 18, bottom: 32, left: 40 };
const FALLBACK_WIDTH = 720;

function tickIndexes(days: number, width: number): number[] {
  const last = days - 1;
  if (days <= 1) return [0];
  if (width < 460) return [...new Set([0, Math.floor(last / 2), last])];
  return [...new Set([0, Math.round(last * 0.24), Math.round(last * 0.48), Math.round(last * 0.72), last])];
}

/**
 * Per-user daily curve for the Progress page. It reads the user's own daily
 * totals from GET /api/progress, zero-fills the last 30 days, and draws both
 * answered and correct counts as smooth curves, with a screen-reader table.
 */
export function DailyProgressChart({ dailyStats, endDate, days = 30 }: DailyProgressChartProps) {
  const { m, language } = useI18n();
  const { effectsIntensity } = usePreferences();
  const reducedMotion = usePrefersReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  // The 30-day curve draws itself once when the chart first appears. After the
  // initial draw (or immediately under Calm / reduced motion) it stays static,
  // so data refreshes and language switches never replay the animation.
  const [drawing, setDrawing] = useState<boolean>(
    () => !reducedMotion && effectsIntensity !== 'calm',
  );
  const gradientId = `daily-fill-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  useEffect(() => {
    if (!drawing) return;
    const timer = window.setTimeout(() => setDrawing(false), 1300);
    return () => window.clearTimeout(timer);
  }, [drawing]);

  useEffect(() => {
    if (reducedMotion || effectsIntensity === 'calm') setDrawing(false);
  }, [reducedMotion, effectsIntensity]);

  // Track the rendered container width so SVG text keeps a readable pixel size
  // on mobile instead of being scaled down with the viewBox.
  useEffect(() => {
    const element = containerRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const next = Math.max(280, Math.floor(element.getBoundingClientRect().width));
      setWidth((current) => (Math.abs(current - next) > 1 ? next : current));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const series = useMemo(
    () => buildDailySeries(dailyStats, endDate, days),
    [dailyStats, endDate, days],
  );

  const totalAnswered = series.reduce((sum, point) => sum + point.answered, 0);
  const totalCorrect = series.reduce((sum, point) => sum + point.correct, 0);
  const maxAnswered = series.reduce((max, point) => Math.max(max, point.answered), 0);
  const axisMax = niceAxisMax(maxAnswered);
  const innerWidth = Math.max(120, width - PADDING.left - PADDING.right);
  const innerHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;
  const bottom = PADDING.top + innerHeight;

  const xAt = (index: number) =>
    PADDING.left + (series.length <= 1 ? 0 : (index / (series.length - 1)) * innerWidth);
  const yAt = (value: number) => PADDING.top + innerHeight - (value / axisMax) * innerHeight;

  const answerPoints: ChartPoint[] = series.map((point, index) => ({
    x: xAt(index),
    y: yAt(point.answered),
  }));
  const correctPoints: ChartPoint[] = series.map((point, index) => ({
    x: xAt(index),
    y: yAt(point.correct),
  }));
  const answerPath = buildSmoothPath(answerPoints);
  const correctPath = buildSmoothPath(correctPoints);
  const firstPoint = answerPoints[0];
  const lastPoint = answerPoints[answerPoints.length - 1];
  const areaPath =
    firstPoint && lastPoint
      ? `${answerPath} L ${lastPoint.x.toFixed(2)} ${bottom} L ${firstPoint.x.toFixed(2)} ${bottom} Z`
      : '';

  const ticks = [0, axisMax / 2, axisMax].filter(
    (value, index, list) => list.indexOf(value) === index,
  );
  const xTicks = tickIndexes(series.length, width);
  const label = m.chart.ariaLabel(
    series.length,
    String(totalAnswered),
    String(totalCorrect),
  );

  return (
    <div className="daily-chart" ref={containerRef}>
      <div className="daily-chart__legend" aria-hidden="true">
        <span className="daily-chart__legend-item">
          <span className="daily-chart__swatch daily-chart__swatch--answered" />
          {m.chart.answered}
        </span>
        <span className="daily-chart__legend-item">
          <span className="daily-chart__swatch daily-chart__swatch--correct" />
          {m.chart.correct}
        </span>
        <span className="daily-chart__legend-total">
          {m.chart.totalAnswers(String(totalAnswered), series.length)}
        </span>
      </div>

      <svg
        className={`daily-chart__svg${drawing ? ' is-drawing' : ''}`}
        data-drawing={drawing ? 'true' : 'false'}
        viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
        width="100%"
        height={CHART_HEIGHT}
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" style={{ stopColor: 'var(--indigo-2)', stopOpacity: 0.28 }} />
            <stop offset="100%" style={{ stopColor: 'var(--indigo-2)', stopOpacity: 0 }} />
          </linearGradient>
        </defs>

        {ticks.map((tick) => (
          <g key={`y-${tick}`}>
            <line
              className="daily-chart__grid"
              x1={PADDING.left}
              x2={width - PADDING.right}
              y1={yAt(tick)}
              y2={yAt(tick)}
            />
            <text
              className="daily-chart__axis-label"
              x={PADDING.left - 9}
              y={yAt(tick) + 3.5}
              textAnchor="end"
            >
              {tick}
            </text>
          </g>
        ))}

        {xTicks.map((index) => {
          const point = series[index];
          if (!point) return null;
          const x = xAt(index);
          return (
            <text
              key={point.date}
              className="daily-chart__axis-label"
              x={x}
              y={CHART_HEIGHT - 8}
              textAnchor={index === 0 ? 'start' : index === series.length - 1 ? 'end' : 'middle'}
            >
              {formatChartDate(point.date, language)}
            </text>
          );
        })}

        <path
          className="daily-chart__area"
          d={areaPath}
          fill={`url(#${gradientId})`}
          pathLength={1}
        />
        <path
          className="daily-chart__line daily-chart__line--answers"
          d={answerPath}
          pathLength={1}
        />
        <path
          className="daily-chart__line daily-chart__line--correct"
          d={correctPath}
          pathLength={1}
        />

        {series.map((point, index) => {
          if (point.answered === 0) return null;
          const x = xAt(index);
          const y = yAt(point.answered);
          return (
            <circle
              key={point.date}
              className="daily-chart__point"
              cx={x}
              cy={y}
              r={3}
              tabIndex={-1}
            >
              <title>
                {m.chart.pointTitle(
                  formatChartDate(point.date, language),
                  String(point.answered),
                  String(point.correct),
                )}
              </title>
            </circle>
          );
        })}
      </svg>

      {totalAnswered === 0 && <p className="daily-chart__empty">{m.chart.empty(series.length)}</p>}

      <table className="sr-only">
        <caption>{m.chart.caption(series.length)}</caption>
        <thead>
          <tr>
            <th scope="col">{m.chart.date}</th>
            <th scope="col">{m.chart.answeredColumn}</th>
            <th scope="col">{m.chart.correctColumn}</th>
          </tr>
        </thead>
        <tbody>
          {series.map((point) => (
            <tr key={point.date}>
              <th scope="row">{point.date}</th>
              <td>{point.answered}</td>
              <td>{point.correct}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
