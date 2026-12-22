import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  buildEffectParticles,
  MAX_ACTIVE_VISUAL_EFFECTS,
  type EffectParticle,
  type VisualCue,
} from '../lib/effects';
import {
  subscribeVisualEffects,
  type EffectPoint,
  type VisualEffectInstance,
} from '../lib/effectsRuntime';

/** How long each decorative moment stays mounted (CSS animations finish sooner). */
const EFFECT_DURATIONS: Record<VisualCue['kind'], number> = {
  press: 420,
  correct: 950,
  wrong: 1050,
  combo: 1750,
  'full-bloom': 2100,
  results: 2100,
};

function particleStyle(particle: EffectParticle): CSSProperties {
  return {
    '--p-x': `${particle.x}px`,
    '--p-y': `${particle.y}px`,
    '--p-rotate': `${particle.rotate}deg`,
    '--p-delay': `${particle.delay}ms`,
    '--p-size': `${particle.size}px`,
  } as CSSProperties;
}

function effectStyle(point?: EffectPoint): CSSProperties | undefined {
  if (!point) return undefined;
  return {
    '--sensory-x': `${point.x}px`,
    '--sensory-y': `${point.y}px`,
  } as CSSProperties;
}

function SensoryEffect({ effect }: { effect: VisualEffectInstance }) {
  const { cue, point } = effect;
  const particles = buildEffectParticles(cue, effect.id);
  const hasCore = cue.kind === 'full-bloom' || cue.kind === 'results' || cue.kind === 'combo';

  return (
    <div
      className={`sensory-effect sensory-effect--${cue.kind}${cue.still ? ' is-static' : ''} bank-tone--${cue.tone}`}
      data-effect-kind={cue.kind}
      data-effect-tier={cue.tier}
      style={effectStyle(point)}
    >
      {cue.kind === 'press' ? <span className="sensory-press" /> : null}
      {hasCore ? <span className="sensory-effect__core" /> : null}
      {particles.length > 0 ? (
        <div className="sensory-effect__field">
          {particles.map((particle, index) => (
            <span
              key={index}
              className={`sensory-particle sensory-particle--${particle.kind} sensory-particle--tone-${particle.tone}`}
              style={particleStyle(particle)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Fixed, pointer-events-none visual layer for the v8 effects. It renders only
 * decorative petals/leaves/seeds/sparkles (aria-hidden), never text, buttons
 * or layout-affecting boxes. At most three moments are held at once, each is
 * removed on its own timer, timers are cleared on unmount, and everything is
 * cleared while the tab is hidden so animations do not run in the background.
 */
export function SensoryLayer() {
  const [effects, setEffects] = useState<VisualEffectInstance[]>([]);
  const timersRef = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    const timers = timersRef.current;
    const unsubscribe = subscribeVisualEffects((instance) => {
      setEffects((previous) => {
        const next = [...previous, instance];
        return next.length > MAX_ACTIVE_VISUAL_EFFECTS
          ? next.slice(next.length - MAX_ACTIVE_VISUAL_EFFECTS)
          : next;
      });
      if (timers.has(instance.id)) return;
      const timer = window.setTimeout(() => {
        timers.delete(instance.id);
        setEffects((previous) => previous.filter((effect) => effect.id !== instance.id));
      }, EFFECT_DURATIONS[instance.cue.kind]);
      timers.set(instance.id, timer);
    });

    return () => {
      unsubscribe();
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    function handleVisibility() {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') return;
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
      setEffects([]);
    }
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  if (effects.length === 0) return null;

  return (
    <div className="sensory-layer" data-sensory-layer="true" aria-hidden="true">
      {effects.map((effect) => (
        <SensoryEffect key={effect.id} effect={effect} />
      ))}
    </div>
  );
}