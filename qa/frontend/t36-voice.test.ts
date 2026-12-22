import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import audioButtonSource from '../../src/components/AudioButton.tsx?raw';
import audioUnlockSource from '../../src/components/AudioUnlock.tsx?raw';
import quizSource from '../../src/pages/QuizPage.tsx?raw';
import speechSource from '../../src/lib/speech.ts?raw';

/**
 * Independent QA verification for the v9 female-first English voice selection
 * (t36, R21 / VOICE-01). The real speech module runs against a fake
 * SpeechSynthesis boundary; no Playwright/Chromium is used. The product's
 * manual/auto-play integration is pinned by source checks here and exercised
 * end-to-end by the product Vitest suite.
 *
 * Browsers expose no reliable gender metadata for SpeechSynthesisVoice, so
 * the module uses a curated name allow/deny list; these tests pin that
 * heuristic and its fallbacks, not a claim about any real browser's voices.
 */

interface FakeVoice {
  name: string;
  lang: string;
  voiceURI: string;
  localService: boolean;
  default: boolean;
}

function voice(name: string, lang: string, uri = name): SpeechSynthesisVoice {
  const item: FakeVoice = { name, lang, voiceURI: uri, localService: true, default: false };
  return item as unknown as SpeechSynthesisVoice;
}

class FakeUtterance {
  text: string;
  lang = '';
  voice: SpeechSynthesisVoice | null = null;
  rate = 1;
  volume = 1;
  constructor(text: string) {
    this.text = text;
  }
}

class FakeSynthesis {
  voices: SpeechSynthesisVoice[] = [];
  spoken: FakeUtterance[] = [];
  cancels = 0;
  resumes = 0;
  listeners: Record<string, Array<() => void>> = {};
  getVoices() {
    return this.voices;
  }
  speak(utterance: FakeUtterance) {
    this.spoken.push(utterance);
  }
  cancel() {
    this.cancels += 1;
  }
  resume() {
    this.resumes += 1;
  }
  addEventListener(type: string, callback: () => void) {
    (this.listeners[type] ??= []).push(callback);
  }
  emitVoicesChanged() {
    const callbacks = this.listeners.voiceschanged ?? [];
    this.listeners.voiceschanged = [];
    for (const callback of callbacks) callback();
  }
}

let originalSpeechDescriptor: PropertyDescriptor | undefined;

async function loadSpeech(synth: FakeSynthesis | null): Promise<typeof import('../../src/lib/speech')> {
  vi.resetModules();
  if (synth === null) {
    Reflect.deleteProperty(window, 'speechSynthesis');
    vi.stubGlobal('SpeechSynthesisUtterance', undefined);
  } else {
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: synth,
    });
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  }
  return import('../../src/lib/speech');
}

beforeEach(() => {
  originalSpeechDescriptor = Object.getOwnPropertyDescriptor(window, 'speechSynthesis');
  vi.resetModules();
});

afterEach(() => {
  if (originalSpeechDescriptor) {
    Object.defineProperty(window, 'speechSynthesis', originalSpeechDescriptor);
  } else {
    Reflect.deleteProperty(window, 'speechSynthesis');
  }
  vi.unstubAllGlobals();
  vi.resetModules();
});

const MALE_VOICES = [
  'Daniel',
  'Alex',
  'Fred',
  'David',
  'Mark',
  'George',
  'Guy',
  'Ryan',
  'Christopher',
  'Eric',
  'Brian',
  'Roger',
  'Steffan',
];

describe('R21 female-first English voice selection (pure)', () => {
  it('prefers a known female en-GB voice, then female en-US/other English, then unknown English', async () => {
    const { pickEnglishVoice } = await loadSpeech(new FakeSynthesis());
    // Female allowlist en-GB (Kate) beats an en-US female and en-GB male/unknown.
    expect(
      pickEnglishVoice([
        voice('Daniel', 'en-GB'),
        voice('Samantha', 'en-US'),
        voice('Kate', 'en-GB'),
        voice('English', 'en-GB'),
      ])?.name,
    ).toBe('Kate');

    // With no en-GB female, the en-US female still wins over en-GB male/unknown.
    expect(
      pickEnglishVoice([
        voice('Daniel', 'en-GB'),
        voice('English', 'en-GB'),
        voice('Samantha', 'en-US'),
      ])?.name,
    ).toBe('Samantha');

    // Other English locales are eligible after en-GB/en-US.
    expect(pickEnglishVoice([voice('Daniel', 'en-GB'), voice('Karen', 'en-AU')])?.name).toBe(
      'Karen',
    );

    // Curated "Female" markers win before the male deny-list ("female" contains "male").
    expect(
      pickEnglishVoice([
        voice('Google UK English Male', 'en-GB'),
        voice('Google UK English Female', 'en-GB'),
      ])?.name,
    ).toBe('Google UK English Female');
    expect(pickEnglishVoice([voice('English Female', 'en-GB')])?.name).toBe('English Female');

    // Microsoft/Apple female names from the allowlist are recognized.
    expect(
      pickEnglishVoice([
        voice('Daniel', 'en-GB'),
        voice('Microsoft Zira - English (United States)', 'en-US'),
      ])?.name,
    ).toBe('Microsoft Zira - English (United States)');
    expect(pickEnglishVoice([voice('Moira', 'en-IE')])?.name).toBe('Moira');
  });

  it('excludes known male names and falls back to an unknown-gender English voice', async () => {
    const { pickEnglishVoice } = await loadSpeech(new FakeSynthesis());
    // Known male voices never win when any unknown English voice exists; the
    // unknown en-GB voice is preferred over the unknown en-US one.
    for (const name of MALE_VOICES) {
      const picked = pickEnglishVoice([
        voice(name, 'en-GB'),
        voice('Mystery Voice', 'en-GB', 'mystery-uri'),
        voice('Other Unknown', 'en-US'),
      ]);
      expect(picked?.name, `${name} must be excluded`).toBe('Mystery Voice');
    }

    // A male-only English list returns null (the caller must not pick a man).
    expect(
      pickEnglishVoice(MALE_VOICES.map((name) => voice(name, 'en-GB'))),
    ).toBeNull();

    // Male "Male" markers are excluded as well.
    expect(
      pickEnglishVoice([
        voice('Google UK English Male', 'en-GB'),
        voice('Great Unknown', 'en-GB'),
      ])?.name,
    ).toBe('Great Unknown');
    expect(pickEnglishVoice([voice('Google UK English Male', 'en-GB')])).toBeNull();

    // No English voice at all → null (non-English voices are never chosen).
    expect(pickEnglishVoice([voice('Thomas', 'fr-FR'), voice('Alice', 'de-DE')])).toBeNull();
    expect(pickEnglishVoice([])).toBeNull();
  });

  it('uses token matching, not raw substrings, for the allow/deny lists', async () => {
    const { pickEnglishVoice } = await loadSpeech(new FakeSynthesis());
    // "alexa" is not the male name "alex"; it is an unknown-gender English voice.
    expect(pickEnglishVoice([voice('Alexa', 'en-GB')])?.name).toBe('Alexa');
    // "Daniela" contains "daniel" but is a distinct token → unknown.
    expect(pickEnglishVoice([voice('Daniela', 'en-US')])?.name).toBe('Daniela');
    // Voice URI tokens participate too (name can be opaque, URI exposes the name).
    expect(
      pickEnglishVoice([
        voice('Voice 1', 'en-GB', 'Microsoft Kate - English (United Kingdom)'),
      ])?.name,
    ).toBe('Voice 1');
  });
});

describe('R21 speech engine behavior with the selected voice', () => {
  it('speakWord uses the en-GB female voice, cancels before speaking, resumes, and sets rate 0.85', async () => {
    const synth = new FakeSynthesis();
    synth.voices = [voice('Daniel', 'en-GB'), voice('Samantha', 'en-US'), voice('Kate', 'en-GB')];
    const speech = await loadSpeech(synth);
    expect(speech.canSpeak()).toBe(true);

    expect(speech.speakWord('apple')).toBe(true);
    expect(synth.spoken).toHaveLength(1);
    const utterance = synth.spoken[0]!;
    expect(utterance).toBeInstanceOf(FakeUtterance);
    expect(utterance.text).toBe('apple');
    expect(utterance.voice?.name).toBe('Kate');
    expect(utterance.lang).toBe('en-GB');
    expect(utterance.rate).toBe(0.85);
    expect(synth.cancels).toBe(1);
    expect(synth.resumes).toBeGreaterThanOrEqual(1);

    // A second call reuses the selected voice and cancels the previous one.
    expect(speech.speakWord('banana')).toBe(true);
    expect(synth.spoken).toHaveLength(2);
    expect(synth.cancels).toBe(2);
    expect(synth.spoken[1]!.voice?.name).toBe('Kate');
    expect(synth.spoken[1]!.rate).toBe(0.85);
  });

  it('with only known male voices, leaves the voice unset and uses the en-GB language hint', async () => {
    const synth = new FakeSynthesis();
    synth.voices = [voice('Daniel', 'en-GB'), voice('Alex', 'en-US')];
    const speech = await loadSpeech(synth);
    expect(speech.pickEnglishVoice(synth.voices)).toBeNull();

    // Priming speaks one silent utterance with no selected voice and en-GB.
    expect(speech.primeSpeech()).toBe(true);
    expect(speech.primeSpeech()).toBe(true); // idempotent: no second silent speak
    expect(synth.spoken).toHaveLength(1);
    const silent = synth.spoken[0]!;
    expect(silent.text).toBe(' ');
    expect(silent.volume).toBe(0);
    expect(silent.rate).toBe(1);
    expect(silent.lang).toBe('en-GB');
    expect(silent.voice).toBeNull();
    expect(synth.resumes).toBeGreaterThanOrEqual(1);

    // Words still speak via the en-GB hint, never explicitly as the male voice.
    expect(speech.speakWord('cat')).toBe(true);
    const word = synth.spoken.at(-1)!;
    expect(word.text).toBe('cat');
    expect(word.voice).toBeNull();
    expect(word.lang).toBe('en-GB');
    expect(word.rate).toBe(0.85);
  });

  it('discovers female voices asynchronously through voiceschanged and then reuses them', async () => {
    const synth = new FakeSynthesis();
    synth.voices = [];
    const speech = await loadSpeech(synth);
    // No voices yet: discovery subscribes to voiceschanged once.
    expect(speech.speakWord('early')).toBe(true);
    expect(synth.listeners.voiceschanged?.length ?? 0).toBeGreaterThanOrEqual(1);

    // Safari/Chrome often populate the list after the first call.
    synth.voices = [voice('Daniel', 'en-GB'), voice('Kate', 'en-GB')];
    synth.emitVoicesChanged();

    expect(speech.speakWord('later')).toBe(true);
    expect(synth.spoken.at(-1)!.voice?.name).toBe('Kate');
    expect(synth.spoken.at(-1)!.lang).toBe('en-GB');
    expect(synth.spoken.at(-1)!.rate).toBe(0.85);
  });

  it('primes once from the first gesture and reuses that voice for manual and auto-play speech', async () => {
    const synth = new FakeSynthesis();
    synth.voices = [voice('Samantha', 'en-US'), voice('Kate', 'en-GB')];
    const speech = await loadSpeech(synth);
    expect(speech.primeSpeech()).toBe(true);
    expect(synth.spoken).toHaveLength(1);
    expect(synth.spoken[0]!.text).toBe(' ');
    expect(synth.spoken[0]!.volume).toBe(0);
    expect(synth.spoken[0]!.voice?.name).toBe('Kate');

    // Manual/auto-play calls after priming use the same voice and are not
    // treated as another prime.
    expect(speech.speakWord('hello')).toBe(true);
    expect(speech.primeSpeech()).toBe(true);
    expect(synth.spoken).toHaveLength(2);
    expect(synth.spoken[1]!.voice?.name).toBe('Kate');
    expect(synth.spoken[1]!.rate).toBe(0.85);
  });

  it('degrades safely without SpeechSynthesis or when the engine throws', async () => {
    const speech = await loadSpeech(null);
    expect(speech.canSpeak()).toBe(false);
    expect(speech.primeSpeech()).toBe(false);
    expect(speech.speakWord('apple')).toBe(false);
    // Pure selection still works on an empty list.
    expect(speech.pickEnglishVoice([])).toBeNull();

    const throwing = new FakeSynthesis();
    throwing.voices = [voice('Kate', 'en-GB')];
    throwing.speak = () => {
      throw new Error('speech blocked');
    };
    const speech2 = await loadSpeech(throwing);
    expect(speech2.canSpeak()).toBe(true);
    expect(speech2.speakWord('apple')).toBe(false);
    expect(speech2.primeSpeech()).toBe(false);
  });
});

describe('R21 prime/manual/auto-play wiring and honest limits (source)', () => {
  it('primes from the first gesture and routes manual + auto-play speech through speakWord', () => {
    expect(audioUnlockSource).toContain("import { primeSpeech } from '../lib/speech';");
    expect(audioUnlockSource).toContain('primeSpeech();');
    expect(audioUnlockSource).toContain(
      "const UNLOCK_EVENTS = ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'click'] as const;",
    );
    expect(audioButtonSource).toContain('speakWord(spokenText);');
    expect(audioButtonSource).toContain('disabled={!supported}');
    expect(quizSource).toContain("if (question.mode === 'en-zh' && autoPlayEnabled && canSpeak()) {");
    expect(quizSource).toContain("speakWord(entry.term.replace(/\\s*\\/\\s*/g, ' or '));");
    // Reduced speech support never blocks the quiz; the pronunciation button
    // is disabled and auto-play is gated by canSpeak().
    expect(quizSource).toContain('canSpeak()');
  });

  it('keeps the selection heuristic/source honest: no recorded audio, rate 0.85, en-GB hint', () => {
    expect(speechSource).toContain('const FEMALE_VOICE_NAMES = new Set([');
    expect(speechSource).toContain('const MALE_VOICE_NAMES = new Set([');
    expect(speechSource).toContain("if (tokens.some((token) => FEMALE_VOICE_NAMES.has(token))) return 'female';");
    expect(speechSource).toContain("if (tokens.some((token) => MALE_VOICE_NAMES.has(token))) return 'male';");
    expect(speechSource).toContain("if (/^en[-_]gb\\b/.test(lang)) return 0;");
    expect(speechSource).toContain('utterance.rate = 0.85;');
    expect(speechSource).toContain("preferredVoice?.lang ?? 'en-GB'");
    expect(speechSource).toContain("synth.addEventListener(\n        'voiceschanged',");
    expect(speechSource).toContain('Browsers expose no reliable gender');
    // Synthesized browser speech only: no audio assets/network.
    expect(speechSource).not.toMatch(/\.(mp3|wav|ogg|m4a)\b/i);
    expect(speechSource).not.toContain('Audio(');
    expect(speechSource).not.toMatch(/\bfetch\s*\(|\bXMLHttpRequest\b/);
  });
});