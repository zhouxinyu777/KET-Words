import { useMemo, type CSSProperties } from 'react';
import { usePreferences } from '../context/PreferencesContext';
import { usePageHidden } from '../hooks/usePageHidden';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import {
  buildAmbientParticles,
  getAmbientParticleCount,
  type AmbientParticle,
  type EffectsTone,
} from '../lib/effects';

function ambientStyle(particle: AmbientParticle): CSSProperties {
  return {
    '--a-x': `${particle.x}%`,
    '--a-y': `${particle.y}%`,
    '--a-dx': `${particle.driftX}px`,
    '--a-dy': `${particle.driftY}px`,
    '--a-delay': `${particle.delay}ms`,
    '--a-duration': `${particle.duration}ms`,
    '--a-size': `${particle.size}px`,
  } as CSSProperties;
}

/**
 * Subtle ambient fireflies/pollen behind Home and library content. Purely
 * decorative (aria-hidden), pointer-events-none, absolutely positioned inside
 * a relatively-positioned page wrapper so it never changes layout. The count
 * scales with the Effects intensity, Calm/reduced-motion show a static
 * handful, and the layer pauses while the tab is hidden.
 */
export function AmbientParticles({
  variant,
  tone = 'neutral',
}: {
  variant: 'home' | 'library';
  tone?: EffectsTone;
}) {
  const { effectsIntensity } = usePreferences();
  const reducedMotion = usePrefersReducedMotion();
  const hidden = usePageHidden();
  const count = getAmbientParticleCount(effectsIntensity, reducedMotion);
  const particles = useMemo(
    () => buildAmbientParticles(count, variant === 'home' ? 11 : 29),
    [count, variant],
  );

  if (particles.length === 0) return null;

  return (
    <div
      className={`ambient-particles ambient-particles--${variant} bank-tone--${tone}${
        hidden ? ' is-paused' : ''
      }${reducedMotion ? ' is-static' : ''}`}
      data-ambient-count={particles.length}
      aria-hidden="true"
    >
      {particles.map((particle, index) => (
        <span
          key={index}
          className={`ambient-particle ambient-particle--${particle.kind} ambient-particle--tone-${particle.tone}`}
          style={ambientStyle(particle)}
        />
      ))}
    </div>
  );
}
