interface GlossProps {
  pos?: string[];
  clue: string;
  className?: string;
}

/** Renders part-of-speech labels as small badges, followed by the Chinese meaning. */
export function Gloss({ pos = [], clue, className = '' }: GlossProps) {
  return (
    <span className={`gloss ${className}`.trim()}>
      {pos.length > 0 && (
        <span className="gloss__pos">
          {pos.map((token, index) => (
            <span className="pos-badge" key={`${token}-${index}`}>
              {token}.
            </span>
          ))}
        </span>
      )}
      <span className="gloss__clue" lang="zh-Hans">
        {clue}
      </span>
    </span>
  );
}
