import { useEffect } from 'react';
import { unlockAudio } from '../lib/audio';
import { primeSpeech } from '../lib/speech';

/**
 * Mobile browsers only permit Web Audio and SpeechSynthesis after a user
 * gesture. This listens (capture phase, so it runs before the button's own
 * handler) for the first pointer/touch/mouse/key gesture anywhere in the app,
 * then unlocks the shared AudioContext and primes the speech engine.
 */
const UNLOCK_EVENTS = ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'click'] as const;

export function AudioUnlock() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const unlock = () => {
      unlockAudio();
      primeSpeech();
      cleanup();
    };
    const cleanup = () => {
      for (const type of UNLOCK_EVENTS) {
        window.removeEventListener(type, unlock, true);
      }
    };

    for (const type of UNLOCK_EVENTS) {
      window.addEventListener(type, unlock, { capture: true, passive: true });
    }
    return cleanup;
  }, []);

  return null;
}