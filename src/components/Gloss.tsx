interface GlossProps {
  pos?: string[];
  clue: string;
  className?: string;
}

/** Renders the part-of-speech label followed by the Chinese meaning. */
export function Gloss({ pos = [], clue, className = '' }: GlossProps) {
  return (
    <span className={`gloss ${className}`.trim()}>
      {pos.length > 0 && (
        <span className="gloss__pos">
          <span className="pos-badge">{pos.join('/')}.</span>
        </span>
      )}
      <span className="gloss__clue" lang="zh-Hans">
        {clue}
      </span>
    </span>
  );
}
