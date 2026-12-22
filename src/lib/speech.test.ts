import { afterEach, describe, expect, it, vi } from 'vitest';

interface FakeVoice {
  name: string;
  lang: string;
  default: boolean;
  localService: boolean;
  voiceURI: string;
}

function makeVoice(lang: string, name = lang): FakeVoice {
  return { name, lang, default: false, localService: true, voiceURI: name };
}

class FakeUtterance {
  text: string;
  lang = '';
  rate = 1;
  voice: FakeVoice | null = null;
  volume = 1;
  pitch = 1;

  constructor(text: string) {
    this.text = text;
  }
}

class FakeSynth {
  voices: FakeVoice[] = [];
  spoken: FakeUtterance[] = [];
  cancelled = 0;
  resumed = 0;
  listeners = new Map<string, Array<() => void>>();

  getVoices(): FakeVoice[] {
    return this.voices;
  }

  speak(utterance: FakeUtterance): void {
    this.spoken.push(utterance);
  }

  cancel(): void {
    this.cancelled += 1;
  }

  resume(): void {
    this.resumed += 1;
  }

  addEventListener(type: string, listener: () => void): void {
    const current = this.listeners.get(type) ?? [];
    current.push(listener);
    this.listeners.set(type, current);
  }

  removeEventListener(type: string, listener: () => void): void {
    const current = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      current.filter((candidate) => candidate !== listener),
    );
  }

  emit(type: string): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener();
  }
}

function installSpeech(synth: FakeSynth): void {
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
}

async function loadSpeech() {
  vi.resetModules();
  return import('./speech');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SpeechSynthesis support', () => {
  it('reports unsupported and stays safe when the API is absent', async () => {
    const { canSpeak, primeSpeech, speakWord } = await loadSpeech();
    expect(canSpeak()).toBe(false);
    expect(primeSpeech()).toBe(false);
    expect(speakWord('apple')).toBe(false);
  });

  it('speaks with a British English voice and cancels the previous utterance', async () => {
    const synth = new FakeSynth();
    synth.voices = [makeVoice('en-US', 'US'), makeVoice('en-GB', 'British')];
    installSpeech(synth);
    const { canSpeak, speakWord } = await loadSpeech();

    expect(canSpeak()).toBe(true);
    expect(speakWord('apple')).toBe(true);

    expect(synth.cancelled).toBe(1);
    expect(synth.resumed).toBe(1);
    expect(synth.spoken).toHaveLength(1);
    const utterance = synth.spoken[0] as FakeUtterance;
    expect(utterance.text).toBe('apple');
    expect(utterance.lang).toBe('en-GB');
    expect(utterance.voice).toBe(synth.voices[1]);
    expect(utterance.rate).toBe(0.85);
  });

  it('falls back to another English voice, then to the language hint', async () => {
    const synth = new FakeSynth();
    synth.voices = [makeVoice('fr-FR', 'French'), makeVoice('en-AU', 'Australian')];
    installSpeech(synth);
    const first = await loadSpeech();
    expect(first.speakWord('apple')).toBe(true);
    expect((synth.spoken[0] as FakeUtterance).voice).toBe(synth.voices[1]);

    synth.spoken.length = 0;
    synth.voices = [];
    const second = await loadSpeech();
    expect(second.speakWord('pear')).toBe(true);
    expect((synth.spoken[0] as FakeUtterance).voice).toBeNull();
    expect((synth.spoken[0] as FakeUtterance).lang).toBe('en-GB');
  });

  it('primes once on a gesture: resumes, loads an English voice later, and speaks silently', async () => {
    const synth = new FakeSynth();
    installSpeech(synth);
    const { primeSpeech, speakWord } = await loadSpeech();

    expect(primeSpeech()).toBe(true);
    expect(synth.resumed).toBe(1);
    expect(synth.spoken).toHaveLength(1);
    const primer = synth.spoken[0] as FakeUtterance;
    expect(primer.voice).toBeNull();
    expect(primer.volume).toBe(0);
    expect(primer.lang).toBe('en-GB');
    // The browser announces voices asynchronously; the listener picks one.
    expect(synth.listeners.get('voiceschanged') ?? []).toHaveLength(1);
    synth.voices = [makeVoice('en-GB', 'British')];
    synth.emit('voiceschanged');

    expect(primeSpeech()).toBe(true);
    expect(synth.spoken).toHaveLength(1);
    expect(synth.resumed).toBe(2);

    expect(speakWord('hello')).toBe(true);
    const spoken = synth.spoken[1] as FakeUtterance;
    expect(spoken.text).toBe('hello');
    expect(spoken.voice).toBe(synth.voices[0]);
    expect(spoken.lang).toBe('en-GB');
  });

  it('prefers a known female English voice, en-GB first, then other English locales', async () => {
    const synth = new FakeSynth();
    synth.voices = [
      makeVoice('en-US', 'Samantha'),
      makeVoice('en-GB', 'Daniel'),
      makeVoice('en-GB', 'Google UK English Female'),
      makeVoice('en-US', 'Google US English'),
    ];
    installSpeech(synth);
    const { pickEnglishVoice, speakWord } = await loadSpeech();
    expect(pickEnglishVoice(synth.voices)).toBe(synth.voices[2]);
    expect(speakWord('apple')).toBe(true);
    const utterance = synth.spoken[0] as FakeUtterance;
    expect(utterance.voice).toBe(synth.voices[2]);
    expect(utterance.lang).toBe('en-GB');
    expect(utterance.rate).toBe(0.85);
  });

  it('excludes known male voices and selects a female voice in another English locale', async () => {
    const synth = new FakeSynth();
    synth.voices = [
      makeVoice('en-GB', 'Daniel'),
      makeVoice('en-GB', 'Microsoft Ryan Online (Natural)'),
      makeVoice('en-US', 'Samantha'),
    ];
    installSpeech(synth);
    const { pickEnglishVoice } = await loadSpeech();
    expect(pickEnglishVoice(synth.voices)?.name).toBe('Samantha');

    for (const male of [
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
    ]) {
      expect(
        pickEnglishVoice([
          makeVoice('en-GB', male),
          makeVoice('en-US', 'Samantha'),
        ])?.name,
      ).toBe('Samantha');
    }
  });

  it('uses an unknown-gender English voice before any known male voice', async () => {
    const synth = new FakeSynth();
    synth.voices = [
      makeVoice('en-GB', 'Daniel'),
      makeVoice('en-AU', 'Australian'),
      makeVoice('en-GB', 'Fiona'),
    ];
    installSpeech(synth);
    const { pickEnglishVoice } = await loadSpeech();
    // Fiona is known female and en-GB, so she still wins over unknown/male.
    expect(pickEnglishVoice(synth.voices)?.name).toBe('Fiona');

    const noFemale = [makeVoice('en-GB', 'Daniel'), makeVoice('en-AU', 'Australian')];
    expect(pickEnglishVoice(noFemale)?.name).toBe('Australian');
  });

  it('leaves the voice unset with the en-GB hint when only known male voices exist', async () => {
    const synth = new FakeSynth();
    synth.voices = [makeVoice('en-GB', 'Daniel'), makeVoice('en-US', 'Alex')];
    installSpeech(synth);
    const { pickEnglishVoice, primeSpeech, speakWord } = await loadSpeech();
    expect(pickEnglishVoice(synth.voices)).toBeNull();

    expect(primeSpeech()).toBe(true);
    const primer = synth.spoken[0] as FakeUtterance;
    expect(primer.voice).toBeNull();
    expect(primer.lang).toBe('en-GB');

    expect(speakWord('apple')).toBe(true);
    const utterance = synth.spoken[1] as FakeUtterance;
    expect(utterance.voice).toBeNull();
    expect(utterance.lang).toBe('en-GB');
    expect(utterance.rate).toBe(0.85);
  });

  it('discovers a female voice asynchronously after an initial male-only list', async () => {
    const synth = new FakeSynth();
    synth.voices = [makeVoice('en-GB', 'Daniel')];
    installSpeech(synth);
    const { primeSpeech, speakWord } = await loadSpeech();

    expect(primeSpeech()).toBe(true);
    expect((synth.spoken[0] as FakeUtterance).voice).toBeNull();
    expect(synth.listeners.get('voiceschanged') ?? []).toHaveLength(1);

    synth.voices = [makeVoice('en-GB', 'Daniel'), makeVoice('en-GB', 'Fiona')];
    synth.emit('voiceschanged');
    expect(speakWord('hello')).toBe(true);
    const spoken = synth.spoken[1] as FakeUtterance;
    expect(spoken.voice).toBe(synth.voices[1]);
    expect(spoken.lang).toBe('en-GB');
    expect(spoken.rate).toBe(0.85);
  });

  it('returns false instead of throwing when the speech engine errors', async () => {
    class BrokenSynth extends FakeSynth {
      override getVoices(): FakeVoice[] {
        throw new Error('voices unavailable');
      }

      override speak(): void {
        throw new Error('speech blocked');
      }
    }
    const synth = new BrokenSynth();
    installSpeech(synth);
    const { canSpeak, primeSpeech, speakWord } = await loadSpeech();

    expect(canSpeak()).toBe(true);
    expect(speakWord('apple')).toBe(false);
    // refreshVoice swallows the error, then the speech call itself throws.
    expect(primeSpeech()).toBe(false);
  });
});
