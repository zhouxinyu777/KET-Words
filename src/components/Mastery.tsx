import type { EntryStatus } from '../types';

const STATUS_LABELS: Record<EntryStatus, string> = {
  new: 'New',
  learning: 'Learning',
  mastered: 'Mastered',
};

export function StatusPill({ status }: { status: EntryStatus }) {
  return <span className={`status-pill status-pill--${status}`}>{STATUS_LABELS[status]}</span>;
}

export function MasteryDots({ level, label }: { level: number; label?: string }) {
  return (
    <span
      className="mastery-dots"
      role="img"
      aria-label={label ?? `Mastery level ${level} of 5`}
    >
      {Array.from({ length: 5 }, (_, index) => (
        <span
          key={index}
          className={`mastery-dots__dot${index < level ? ' is-filled' : ''}`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

interface MasteryBarProps {
  newCount: number;
  learningCount: number;
  masteredCount: number;
  className?: string;
}

/** A compact three-part progress bar for new / learning / mastered entries. */
export function MasteryBar({ newCount, learningCount, masteredCount, className = '' }: MasteryBarProps) {
  const total = newCount + learningCount + masteredCount;
  const width = (count: number) => (total > 0 ? `${(count / total) * 100}%` : '0%');

  return (
    <div
      className={`mastery-bar ${className}`.trim()}
      role="img"
      aria-label={`${masteredCount} mastered, ${learningCount} learning, ${newCount} not started`}
    >
      <span className="mastery-bar__part mastery-bar__part--mastered" style={{ width: width(masteredCount) }} />
      <span className="mastery-bar__part mastery-bar__part--learning" style={{ width: width(learningCount) }} />
      <span className="mastery-bar__part mastery-bar__part--new" style={{ width: width(newCount) }} />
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
      className={`progress-bar ${className}`.trim()}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
    >
      <span className="progress-bar__fill" style={{ width: `${percent}%` }} />
    </div>
  );
}
