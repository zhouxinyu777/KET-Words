interface BrandMarkProps {
  size?: number;
  className?: string;
}

/** The little "K" stamp used in the header and on the home hero. */
export function BrandMark({ size = 44, className = '' }: BrandMarkProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="KET Words"
    >
      <rect width="64" height="64" rx="18" fill="#173b31" />
      <path
        d="M20 17v30M20 32l17-15M27 27l13 20"
        fill="none"
        stroke="#dceca0"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="47" cy="18" r="4" fill="#f3b84e" />
    </svg>
  );
}
