import { Link } from 'react-router-dom';
import { BrandMark } from './BrandMark';

interface BrandProps {
  /** Pass null to render the lockup without a link (account screens). */
  to?: string | null;
  className?: string;
}

/** Brand lockup: gradient mark plus the lavender gradient wordmark. */
export function Brand({ to = '/', className = '' }: BrandProps) {
  const content = (
    <>
      <BrandMark />
      <span className="brand-name">KET Words</span>
    </>
  );

  if (to === null) {
    return <span className={`brand ${className}`.trim()}>{content}</span>;
  }

  return (
    <Link to={to} className={`brand ${className}`.trim()} aria-label="KET Words home">
      {content}
    </Link>
  );
}
