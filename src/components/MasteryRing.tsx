import type { CollectionStats } from '../lib/stats';

interface MasteryRingProps {
  stats: CollectionStats;
  size?: number;
  className?: string;
}

/** Donut showing the share of mastered, learning, and not-started entries. */
export function MasteryRing({ stats, size = 112, className = '' }: MasteryRingProps) {
  const mastered = stats.masteredPercent;
  const learning = stats.learningPercent;
  const learningEnd = Math.min(100, mastered + learning);
  const gradient = `conic-gradient(var(--ring-mastered) 0% ${mastered}%, var(--ring-learning) ${mastered}% ${learningEnd}%, var(--ring-new) ${learningEnd}% 100%)`;

  return (
    <div
      className={`mastery-ring ${className}`.trim()}
      style={{ width: size, height: size, background: gradient }}
      role="img"
      aria-label={`${stats.masteredCount} mastered, ${stats.learningCount} learning, ${stats.newCount} not started`}
    >
      <div className="mastery-ring__inner">
        <strong>{mastered}%</strong>
        <span>mastered</span>
      </div>
    </div>
  );
}

interface MasterySummaryProps {
  stats: CollectionStats;
  size?: number;
  className?: string;
}

/** Ring plus a compact colour key, shared by library, group, and progress pages. */
export function MasterySummary({ stats, size = 112, className = '' }: MasterySummaryProps) {
  return (
    <div className={`mastery-summary ${className}`.trim()}>
      <MasteryRing stats={stats} size={size} />
      <ul className="mastery-legend">
        <li>
          <span className="legend-dot legend-dot--mastered" aria-hidden="true" />
          <span>Mastered</span>
          <strong>{stats.masteredCount}</strong>
        </li>
        <li>
          <span className="legend-dot legend-dot--learning" aria-hidden="true" />
          <span>Learning</span>
          <strong>{stats.learningCount}</strong>
        </li>
        <li>
          <span className="legend-dot legend-dot--new" aria-hidden="true" />
          <span>Not started</span>
          <strong>{stats.newCount}</strong>
        </li>
      </ul>
    </div>
  );
}
