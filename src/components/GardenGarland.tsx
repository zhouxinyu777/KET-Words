import type { CSSProperties } from 'react';
import type { GardenProgress } from '../lib/garden';

interface GardenLeaf {
  x: string;
  y: string;
  rotate: string;
  /** The vine has to reach this explored percentage before the leaf unfolds. */
  at: number;
}

/**
 * Leaves are placed clockwise from the top centre, following the conic vine.
 * Their positions sit on the card edge so they read as a garland rather than
 * a progress ring; at 0% every leaf is still a bud (hidden).
 */
const GARDEN_LEAVES: readonly GardenLeaf[] = [
  { x: '50%', y: '-1px', rotate: '-32deg', at: 2 },
  { x: '76%', y: '-1px', rotate: '30deg', at: 11 },
  { x: 'calc(100% + 1px)', y: '18%', rotate: '68deg', at: 21 },
  { x: 'calc(100% + 1px)', y: '48%', rotate: '112deg', at: 33 },
  { x: '92%', y: 'calc(100% + 1px)', rotate: '150deg', at: 44 },
  { x: '64%', y: 'calc(100% + 1px)', rotate: '205deg', at: 55 },
  { x: '34%', y: 'calc(100% + 1px)', rotate: '235deg', at: 67 },
  { x: '8%', y: 'calc(100% + 1px)', rotate: '170deg', at: 78 },
  { x: 'calc(0% - 1px)', y: '68%', rotate: '115deg', at: 89 },
  { x: 'calc(0% - 1px)', y: '32%', rotate: '55deg', at: 96 },
];

/**
 * Little shoots that appear once every word has been explored but the group
 * is not fully learned yet. They sit between the leaves, on the card edge.
 */
const GARDEN_SPROUTS: readonly GardenLeaf[] = [
  { x: '36%', y: '-1px', rotate: '-14deg', at: 0 },
  { x: '64%', y: '-1px', rotate: '14deg', at: 0 },
  { x: 'calc(100% + 1px)', y: '64%', rotate: '92deg', at: 0 },
  { x: 'calc(0% - 1px)', y: '54%', rotate: '84deg', at: 0 },
];

/**
 * Botanical garland around a group card. The ring is a masked conic gradient
 * driven by `--garden-progress` (0-100), and each leaf unfolds once the vine
 * reaches its spot. A complete loop stays green while the group is sprouting
 * (every entry explored, not all learned); only a fully learned group grows
 * the two small blossoms, so full bloom stays exclusive to all-learned cards.
 */
export function GardenGarland({
  progress,
  label,
}: {
  progress: GardenProgress;
  label: string;
}) {
  const style = { '--garden-progress': progress.percent } as CSSProperties;

  return (
    <span
      className={`garden-garland garden-garland--${progress.state}${
        progress.sprouting ? ' garden-garland--sprouting' : ''
      }${progress.fullBloom ? ' garden-garland--full-bloom' : ''}`}
      style={style}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={progress.total}
      aria-valuenow={progress.explored}
      aria-valuetext={`${progress.percent}%`}
    >
      <span className="garden-garland__track" aria-hidden="true" />
      <span className="garden-garland__ring" aria-hidden="true" />
      {GARDEN_LEAVES.map((leaf, index) => (
        <span
          key={index}
          className={`garden-garland__leaf${progress.percent >= leaf.at ? ' is-grown' : ''}`}
          style={
            {
              '--leaf-x': leaf.x,
              '--leaf-y': leaf.y,
              '--leaf-rotate': leaf.rotate,
            } as CSSProperties
          }
          aria-hidden="true"
        />
      ))}
      {progress.sprouting &&
        GARDEN_SPROUTS.map((sprout, index) => (
          <span
            key={`sprout-${index}`}
            className="garden-garland__sprout"
            style={
              {
                '--leaf-x': sprout.x,
                '--leaf-y': sprout.y,
                '--leaf-rotate': sprout.rotate,
                '--sprout-delay': `${index * 160}ms`,
              } as CSSProperties
            }
            aria-hidden="true"
          />
        ))}
      {progress.fullBloom && (
        <>
          <span className="garden-garland__blossom garden-garland__blossom--a" aria-hidden="true" />
          <span className="garden-garland__blossom garden-garland__blossom--b" aria-hidden="true" />
        </>
      )}
    </span>
  );
}
