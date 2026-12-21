import type { CollectionStats } from '../lib/stats';
import { useI18n } from '../i18n/I18nContext';
import { SegmentedBar } from './ProgressUi';

interface LearnedSummaryProps {
  stats: CollectionStats;
  className?: string;
}

/** Learned percentage, stacked bar, and colour key shared by library and group headers. */
export function LearnedSummary({ stats, className = '' }: LearnedSummaryProps) {
  const { m } = useI18n();

  return (
    <div className={`learned-summary ${className}`.trim()}>
      <div className="learned-number-row">
        <span className="learned-number">{stats.learnedPercent}%</span>
        <span className="learned-caption">{m.learn.learnedCaption}</span>
      </div>
      <SegmentedBar
        newCount={stats.newCount}
        learningCount={stats.learningCount}
        learnedCount={stats.learnedCount}
      />
      <ul className="legend">
        <li>
          <span className="legend-dot legend-dot--learned" aria-hidden="true" />
          {m.learn.status.learned} <strong>{stats.learnedCount}</strong>
        </li>
        <li>
          <span className="legend-dot legend-dot--learning" aria-hidden="true" />
          {m.learn.status.learning} <strong>{stats.learningCount}</strong>
        </li>
        <li>
          <span className="legend-dot legend-dot--new" aria-hidden="true" />
          {m.learn.notStarted} <strong>{stats.newCount}</strong>
        </li>
      </ul>
    </div>
  );
}
