import type { CollectionStats } from '../lib/stats';
import { SegmentedBar } from './ProgressUi';

interface LearnedSummaryProps {
  stats: CollectionStats;
  className?: string;
}

/** Learned percentage, stacked bar, and colour key shared by library and group headers. */
export function LearnedSummary({ stats, className = '' }: LearnedSummaryProps) {
  return (
    <div className={`learned-summary ${className}`.trim()}>
      <div className="learned-number-row">
        <span className="learned-number">{stats.learnedPercent}%</span>
        <span className="learned-caption">learned</span>
      </div>
      <SegmentedBar
        newCount={stats.newCount}
        learningCount={stats.learningCount}
        learnedCount={stats.learnedCount}
      />
      <ul className="legend">
        <li>
          <span className="legend-dot legend-dot--learned" aria-hidden="true" />
          Learned <strong>{stats.learnedCount}</strong>
        </li>
        <li>
          <span className="legend-dot legend-dot--learning" aria-hidden="true" />
          Learning <strong>{stats.learningCount}</strong>
        </li>
        <li>
          <span className="legend-dot legend-dot--new" aria-hidden="true" />
          Not started <strong>{stats.newCount}</strong>
        </li>
      </ul>
    </div>
  );
}
