import type { EntryStatus } from '../types';
import { useI18n } from '../i18n/I18nContext';

export function StatusPill({ status }: { status: EntryStatus }) {
  const { m } = useI18n();
  return <span className={`status-pill status-pill--${status}`}>{m.learn.status[status]}</span>;
}

/**
 * Two pips showing how close an entry is to LEARNED: both light up after two
 * consecutive correct answers. A wrong answer resets the streak to zero.
 */
export function StreakPips({ streak, label }: { streak: number; label?: string }) {
  const { m } = useI18n();
  const filled = Math.max(0, Math.min(2, streak));
  return (
    <span
      className="pips"
      role="img"
      aria-label={label ?? m.learn.streakAria(filled)}
    >
      {Array.from({ length: 2 }, (_, index) => (
        <span
          key={index}
          className={`pip${index < filled ? ' is-on' : ''}`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

interface SegmentedBarProps {
  newCount: number;
  learningCount: number;
  learnedCount: number;
  className?: string;
}

/** A compact three-part bar for not-started / learning / learned entries. */
export function SegmentedBar({
  newCount,
  learningCount,
  learnedCount,
  className = '',
}: SegmentedBarProps) {
  const { m } = useI18n();
  const total = newCount + learningCount + learnedCount;
  const width = (count: number) => (total > 0 ? `${(count / total) * 100}%` : '0%');

  return (
    <div
      className={`segmented-bar ${className}`.trim()}
      role="img"
      aria-label={m.learn.segmentAria(learnedCount, learningCount, newCount)}
    >
      <span className="seg-learned" style={{ width: width(learnedCount) }} />
      <span className="seg-learning" style={{ width: width(learningCount) }} />
      <span className="seg-new" style={{ width: width(newCount) }} />
    </div>
  );
}

interface ProgressBarProps {
  value: number;
  max: number;
  label: string;
  className?: string;
}

export function ProgressBar({ value, max, label, className = '' }: ProgressBarProps) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div
      className={`progress-track ${className}`.trim()}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
    >
      <span className="progress-fill" style={{ width: `${percent}%` }} />
    </div>
  );
}
