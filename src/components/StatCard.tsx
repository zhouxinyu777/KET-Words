import type { LucideIcon } from 'lucide-react';

export type StatTone = 'green' | 'amber' | 'coral' | 'indigo' | 'lime';

interface StatCardProps {
  icon: LucideIcon;
  tone?: StatTone;
  label: string;
  value: string;
  unit?: string;
  hint?: string;
}

export function StatCard({ icon: Icon, tone = 'green', label, value, unit, hint }: StatCardProps) {
  return (
    <article className={`stat-card stat-card--${tone}`}>
      <span className="stat-card__icon" aria-hidden="true">
        <Icon size={20} />
      </span>
      <div className="stat-card__body">
        <p className="stat-card__label">{label}</p>
        <p className="stat-card__value">
          {value}
          {unit && <span className="stat-card__unit">{unit}</span>}
        </p>
        {hint && <p className="stat-card__hint">{hint}</p>}
      </div>
    </article>
  );
}
