import { useEffect, useRef } from 'react';
import type { BankId } from '../types';
import { useEffects } from './useEffects';

const SEEN_KEY = 'ket-words:full-bloom-seen';

export interface FullBloomGroup {
  id: string;
  bank: BankId;
  fullBloom: boolean;
}

function readSeen(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((value): value is string => typeof value === 'string'));
  } catch {
    return new Set();
  }
}

function writeSeen(seen: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    // Keep the record small; the newest keys are the ones still relevant.
    window.localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-300)));
  } catch {
    // Storage can be unavailable (private mode); the reveal simply repeats.
  }
}

/**
 * Device-level "full bloom already celebrated" record. When a group appears
 * with every entry learned and is not yet in the record, emit the one-time
 * full-bloom moment (bell/pad + petals + haptic) and remember it. The shared
 * effect rate limiter ensures only one reveal plays at a time; other unseen
 * groups wait for a later visit instead of stacking.
 */
export function useFullBloomReveal(groups: readonly FullBloomGroup[]): void {
  const { emit } = useEffects();
  const emitRef = useRef(emit);
  emitRef.current = emit;

  const fullBloomKey = groups
    .filter((group) => group.fullBloom)
    .map((group) => `${group.bank}:${group.id}`)
    .sort()
    .join('|');

  useEffect(() => {
    if (!fullBloomKey) return;
    const seen = readSeen();
    let changed = false;
    for (const group of groups) {
      if (!group.fullBloom) continue;
      const key = `${group.bank}:${group.id}`;
      if (seen.has(key)) continue;
      const plan = emitRef.current({
        type: 'garden.full-bloom',
        tone: group.bank,
        key: `garden:${key}`,
      });
      if (plan) {
        seen.add(key);
        changed = true;
      }
    }
    if (changed) writeSeen(seen);
    // Only react when the set of full-bloom groups changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullBloomKey]);
}
