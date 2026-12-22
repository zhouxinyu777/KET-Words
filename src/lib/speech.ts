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

/**
 * Curated voice-name allow/deny lists. Browsers expose no reliable gender
 * metadata for SpeechSynthesis voices, so this is a heuristic based on the
 * names real engines use (Apple/Google/Microsoft/Android). An unrecognised
 * English voice is treated as unknown-gender and is preferred over a known
 * male voice.
 */
const FEMALE_VOICE_NAMES = new Set([
  'female',
  'woman',
  'samantha',
  'victoria',
  'karen',
  'moira',
  'tessa',
  'serena',
  'fiona',
  'kate',
  'allison',
  'ava',
  'susan',
  'zoe',
  'nicky',
  'joelle',
  'kendra',
  'emily',
  'zira',
  'hazel',
  'libby',
  'sonia',
  'aria',
  'jenny',
  'michelle',
  'eva',
  'catherine',
  'clara',
  'natasha',
  'stephanie',
  'maisie',
  'salli',
  'joanna',
  'kimberly',
  'ivy',
  'ruth',
  'danielle',
  'heather',
  'paige',
  'shelley',
  'sandy',
  'sara',
  'kathy',
  'linda',
  'carol',
  'jill',
  'martha',
  'tina',
  'nora',
  'laila',
  'zariyah',
  'salma',
  'amina',
  'shimmer',
  'alloy',
  'nova',
  'ashley',
  'melissa',
  'amy',
  'emma',
  'olivia',
  'sophie',
  'chloe',
  'abbi',
  'bella',
  'hollie',
  'maisie',
]);

const MALE_VOICE_NAMES = new Set([
  'male',
  'man',
  'boy',
  'daniel',
  'alex',
  'fred',
  'david',
  'mark',
  'george',
  'guy',
  'ryan',
  'christopher',
  'eric',
  'brian',
  'roger',
  'steffan',
  'stefan',
  'thomas',
  'james',
  'michael',
  'richard',
  'paul',
  'tom',
  'lee',
  'rishi',
  'oliver',
  'arthur',
  'aaron',
  'gordon',
  'albert',
  'eddy',
  'rocko',
  'grandpa',
  'reed',
  'edmund',
  'junior',
  'ralph',
  'bruce',
  'henry',
  'william',
  'liam',
  'noah',
  'ethan',
  'lucas',
  'mason',
  'logan',
  'jacob',
  'jack',
  'harry',
  'charlie',
  'aiden',
  'connor',
  'dylan',
  'josh',
  'matthew',
  'andrew',
  'joseph',
  'samuel',
  'benjamin',
  'nathan',
  'nicholas',
  'patrick',
  'peter',
  'simon',
  'steve',
  'stuart',
  'tim',
  'tony',
  'victor',
  'walter',
  'warren',
  'wayne',
  'frank',
  'carl',
  'chad',
  'dean',
  'dennis',
  'derek',
  'don',
  'douglas',
  'edward',
  'felipe',
  'gary',
  'greg',
  'howard',
  'ian',
  'ivan',
  'jason',
  'jeff',
  'jerry',
  'jim',
  'joe',
  'john',
  'jonathan',
  'julian',
  'keith',
  'ken',
  'kevin',
  'kyle',
  'larry',
  'leo',
  'leonard',
  'louis',
  'martin',
  'marvin',
  'max',
  'neil',
  'oscar',
  'phil',
  'philip',
  'ray',
  'raymond',
  'rob',
  'robert',
  'ron',
  'ronald',
  'russell',
  'scott',
  'sean',
  'sergey',
  'shawn',
  'spencer',
  'todd',
  'travis',
  'trevor',
  'tyler',
  'vernon',
  'vincent',
  'wade',
  'wallace',
  'zach',
]);

function voiceTokens(voice: SpeechSynthesisVoice): string[] {
  const label = `${voice.name ?? ''} ${voice.voiceURI ?? ''}`.toLowerCase();
  return label.split(/[^a-z]+/).filter(Boolean);
}

function voiceGender(voice: SpeechSynthesisVoice): 'female' | 'male' | 'unknown' {
  const tokens = voiceTokens(voice);
  // Female wins: "female" itself contains "male", and allow-listed names are
  // checked before the deny list.
  if (tokens.some((token) => FEMALE_VOICE_NAMES.has(token))) return 'female';
  if (tokens.some((token) => MALE_VOICE_NAMES.has(token))) return 'male';
  return 'unknown';
}

/** KET is a Cambridge English exam, so en-GB wins, then other English locales. */
function localeRank(voice: SpeechSynthesisVoice): number {
  const lang = (voice.lang ?? '').toLowerCase();
  if (/^en[-_]gb\b/.test(lang)) return 0;
  if (/^en[-_]us\b/.test(lang)) return 1;
  return 2;
}

/**
 * Picks the preferred English voice: a known female English voice (en-GB
 * first, then en-US, then other English locales); if none exists, an
 * unknown-gender English voice before any known male voice; if only known
 * male English voices exist, returns null so the caller leaves `voice` unset
 * and uses the en-GB language hint instead of explicitly choosing a man.
 */
export function pickEnglishVoice(
  voices: readonly SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  const english = englishVoices(voices);
  if (english.length === 0) return null;
  const byLocale = [...english].sort((a, b) => localeRank(a) - localeRank(b));
  const female = byLocale.find((voice) => voiceGender(voice) === 'female');
  if (female) return female;
  const unknown = byLocale.find((voice) => voiceGender(voice) === 'unknown');
  if (unknown) return unknown;
  return null;
}

function refreshVoice(): void {
  if (!canSpeak()) return;
  try {
    const synth = window.speechSynthesis;
    if (typeof synth.getVoices !== 'function') return;
    const voices = synth.getVoices() ?? [];
    if (voices.length > 0) {
      // Assign even when null: with only known male voices the voice stays
      // unset (en-GB lang hint) rather than selecting a male voice.
      preferredVoice = pickEnglishVoice(voices);
      if (preferredVoice) {
        waitingForVoices = false;
        return;
      }
    }
    // Safari and Chrome often populate voices asynchronously; try again once
    // the browser announces that the list is ready. This also covers a list
    // that currently contains only known male English voices.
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
