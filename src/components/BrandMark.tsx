interface BrandMarkProps {
  className?: string;
}

/** The app icon tile used in the top bar and on the account screens. */
export function BrandMark({ className = '' }: BrandMarkProps) {
  return (
    <img
      src="./app-icon.png"
      alt=""
      className={`brand-mark ${className}`.trim()}
      aria-hidden="true"
    />
  );
}
