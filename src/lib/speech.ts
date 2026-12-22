/**
 * English pronunciation via the browser's SpeechSynthesis API.
 *
 * Mobile browsers only allow speech after a user gesture, so the app calls
 * `primeSpeech()` from the first gesture (see AudioUnlock). Priming resumes the
 * engine, loads the voice list and speaks one silent utterance to unlock it.
 * `speakWord` then reuses the selected English voice on every later call,
 * including auto-play after an API response.
 */

let preferredVoice: SpeechSynthesisVoice | null = null;
let primed = false;
let waitingForVoices = false;

export function canSpeak(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

function englishVoices(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  return voices.filter((voice) => (voice.lang ?? '').toLowerCase().startsWith('en'));
}

/** KET is a Cambridge English exam, so en-GB wins, then any English voice. */
function pickEnglishVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const english = englishVoices(voices);
  return (
    english.find((voice) => /^en[-_]gb\b/i.test(voice.lang)) ??
    english.find((voice) => /^en[-_]us\b/i.test(voice.lang)) ??
    english[0] ??
    null
  );
}

function refreshVoice(): void {
  if (!canSpeak()) return;
  try {
    const synth = window.speechSynthesis;
    if (typeof synth.getVoices !== 'function') return;
    const voices = synth.getVoices() ?? [];
    if (voices.length > 0) {
      preferredVoice = pickEnglishVoice(voices) ?? preferredVoice;
      waitingForVoices = false;
      return;
    }
    // Safari and Chrome often populate voices asynchronously; try again once
    // the browser announces that the list is ready.
    if (
      !waitingForVoices &&
      typeof synth.addEventListener === 'function'
    ) {
      waitingForVoices = true;
      synth.addEventListener(
        'voiceschanged',
        () => {
          waitingForVoices = false;
          refreshVoice();
        },
        { once: true },
      );
    }
  } catch {
    // Voice discovery is best-effort; speaking can still use the lang fallback.
  }
}

/**
 * Unlocks SpeechSynthesis on the first user gesture: resumes the engine, loads
 * and selects an English voice, and speaks one silent utterance. Idempotent;
 * returns false when the API is unavailable or throws.
 */
export function primeSpeech(): boolean {
  if (!canSpeak()) return false;
  try {
    const synth = window.speechSynthesis;
    refreshVoice();
    if (typeof synth.resume === 'function') synth.resume();
    if (!primed) {
      primed = true;
      const utterance = new SpeechSynthesisUtterance(' ');
      utterance.lang = preferredVoice?.lang ?? 'en-GB';
      if (preferredVoice) utterance.voice = preferredVoice;
      utterance.volume = 0;
      utterance.rate = 1;
      synth.speak(utterance);
    }
    return true;
  } catch {
    primed = false;
    return false;
  }
}

/** Speaks a word in British English, using the primed English voice if known. */
export function speakWord(text: string): boolean {
  if (!canSpeak()) return false;
  try {
    refreshVoice();
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = preferredVoice?.lang ?? 'en-GB';
    if (preferredVoice) utterance.voice = preferredVoice;
    utterance.rate = 0.85;
    if (typeof synth.resume === 'function') synth.resume();
    synth.cancel();
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
