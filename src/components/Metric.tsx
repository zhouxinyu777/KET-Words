import type { ReactNode } from 'react';

interface MetricProps {
  value: ReactNode;
  label: string;
  className?: string;
}

/** One cell of the metrics strip shared by Home, Progress, and the test screen. */
export function Metric({ value, label, className = '' }: MetricProps) {
  return (
    <div className={`metric ${className}`.trim()}>
      <div className="metric-value">{value}</div>
      <div className="metric-rule" aria-hidden="true" />
      <div className="metric-label">{label}</div>
    </div>
  );
}
