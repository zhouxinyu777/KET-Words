interface BrandMarkProps {
  className?: string;
}

/** The gradient "K" tile used in the top bar and on the account screens. */
export function BrandMark({ className = '' }: BrandMarkProps) {
  return (
    <span className={`brand-mark ${className}`.trim()} aria-hidden="true">
      K
    </span>
  );
}
