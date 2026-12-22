import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../src/App';
import { AmbientParticles } from '../../src/components/AmbientParticles';
import { SensoryLayer } from '../../src/components/SensoryLayer';
import { AuthProvider } from '../../src/context/AuthContext';
import {
  PREFERENCE_KEYS,
  PreferencesProvider,
  usePreferences,
} from '../../src/context/PreferencesContext';
import {
  useFullBloomReveal,
  type FullBloomGroup,
} from '../../src/hooks/useFullBloomReveal';
import { I18nProvider } from '../../src/i18n/I18nContext';
import {
  dispatchEffectEvent,
  resetEffectRuntime,
  subscribeVisualEffects,
  type EffectRuntimeSettings,
  type VisualEffectInstance,
} from '../../src/lib/effectsRuntime';
import type { Entry } from '../../src/types';
import {
  MockApi,
  getGeneratedEntry,
  makeUser,
  type MockApiOptions,
} from '../../src/test/mockApi';

/**
 * Independent QA verification for the Sensory Garden effects layer (t31, R17;
 * v9 single rich profile corrections in t36, R19). jsdom + Testing Library
 * only: the real components, contexts, effect mapper/controller and runtime are
 * used, while Web Audio, speech and the Vibration API are mocked at the browser
 * boundary. No Playwright/Chromium.
 */

const speechMocks = vi.hoisted(() => ({
  canSpeak: vi.fn(() => true),
  speakWord: vi.fn(),
  primeSpeech: vi.fn(() => true),
}));

const audioMocks = vi.hoisted(() => ({
  playSuccessChime: vi.fn(() => 'played' as const),
  playComboApplause: vi.fn(() => 'played' as const),
  playSoftCorrect: vi.fn(() => 'played' as const),
  playUiTick: vi.fn(() => 'played' as const),
  playWrongFeedback: vi.fn(() => 'played' as const),
  playComboArpeggio: vi.fn(() => 'played' as const),
  playFullBloomBell: vi.fn(() => 'played' as const),
  playResultsFanfare: vi.fn(() => 'played' as const),
  startAmbientSound: vi.fn(() => 'played' as const),
  pauseAmbientSound: vi.fn(),
  stopAmbientSound: vi.fn(),
  unlockAudio: vi.fn(() => true),
}));

vi.mock('../../src/lib/speech', () => ({
  canSpeak: speechMocks.canSpeak,
  speakWord: speechMocks.speakWord,
  primeSpeech: speechMocks.primeSpeech,
}));

// Every export the app can reach through the audio namespace. The EffectsHost
// and effectsRuntime look these names up dynamically, so partial mocks would
// throw on module access.
vi.mock('../../src/lib/audio', () => ({
  playSuccessChime: audioMocks.playSuccessChime,
  playComboApplause: audioMocks.playComboApplause,
  playSoftCorrect: audioMocks.playSoftCorrect,
  playUiTick: audioMocks.playUiTick,
  playWrongFeedback: audioMocks.playWrongFeedback,
  playComboArpeggio: audioMocks.playComboArpeggio,
  playFullBloomBell: audioMocks.playFullBloomBell,
  playResultsFanfare: audioMocks.playResultsFanfare,
  startAmbientSound: audioMocks.startAmbientSound,
  pauseAmbientSound: audioMocks.pauseAmbientSound,
  stopAmbientSound: audioMocks.stopAmbientSound,
  unlockAudio: audioMocks.unlockAudio,
}));

const PLAY_CUES = [
  'playSuccessChime',
  'playComboApplause',
  'playSoftCorrect',
  'playUiTick',
  'playWrongFeedback',
  'playComboArpeggio',
  'playFullBloomBell',
  'playResultsFanfare',
] as const;

function clearAudioMocks() {
  for (const name of Object.keys(audioMocks) as Array<keyof typeof audioMocks>) {
    audioMocks[name].mockClear();
  }
}

function stubVibrate(implementation: (pattern: number | number[]) => boolean = () => true) {
  const mock = vi.fn(implementation);
  Object.defineProperty(window.navigator, 'vibrate', {
    configurable: true,
    writable: true,
    value: mock,
  });
  return mock;
}

function clearVibrate() {
  try {
    delete (window.navigator as unknown as Record<string, unknown>).vibrate;
  } catch {
    // Ignore: the stub may already be gone.
  }
}

function setVisibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

function restoreVisibility() {
  try {
    delete (document as unknown as Record<string, unknown>).visibilityState;
  } catch {
    // Ignore: jsdom may not allow deleting the own property.
  }
}

function runtimeSettings(
  overrides: Partial<EffectRuntimeSettings> = {},
): EffectRuntimeSettings {
  return { soundEffects: true, haptics: true, ...overrides };
}

function renderApp(path: string, options: MockApiOptions = {}) {
  const api = new MockApi(options);
  api.install();
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <PreferencesProvider>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </PreferencesProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
  return { api, user, ...view };
}

function setup(path: string, options: MockApiOptions = {}) {
  return renderApp(path, options);
}

function PreferencesProbe() {
  const pref = usePreferences();
  return (
    <div>
      <output data-testid="background">{String(pref.backgroundSound)}</output>
      <output data-testid="sound-effects">{String(pref.soundEffects)}</output>
      <output data-testid="ambient">{String(pref.ambientSound)}</output>
      <output data-testid="haptics">{String(pref.haptics)}</output>
      <output data-testid="haptics-supported">{String(pref.hapticsSupported)}</output>
      <button type="button" onClick={() => pref.toggleBackgroundSound()}>
        toggle-sound
      </button>
      <button type="button" onClick={() => pref.toggleAmbientSound()}>
        toggle-ambient
      </button>
      <button type="button" onClick={() => pref.toggleHaptics()}>
        toggle-haptics
      </button>
    </div>
  );
}

function renderPreferences() {
  const user = userEvent.setup();
  const view = render(
    <PreferencesProvider>
      <PreferencesProbe />
    </PreferencesProvider>,
  );
  return { user, ...view };
}

function optionText(index: number, entry: Entry): string {
  const letter = String.fromCharCode(65 + index);
  const pos = entry.pos.length > 0 ? `${entry.pos.join('/')}.` : '';
  return `${letter}${pos}${entry.clue}`;
}

function answerOptions(): HTMLElement[] {
  return within(screen.getByRole('group', { name: 'Answer choices' })).getAllByRole('button');
}

function correctOptionFor(entry: Entry): HTMLElement {
  const option = answerOptions().find(
    (candidate, index) => candidate.textContent === optionText(index, entry),
  );
  if (!option) throw new Error(`No correct option for ${entry.term}`);
  return option;
}

function wrongOptionFor(entry: Entry): HTMLElement {
  const option = answerOptions().find(
    (candidate, index) => candidate.textContent !== optionText(index, entry),
  );
  if (!option) throw new Error(`No wrong option for ${entry.term}`);
  return option;
}

beforeEach(() => {
  clearAudioMocks();
  resetEffectRuntime();
  window.localStorage.clear();
  speechMocks.speakWord.mockClear();
  speechMocks.primeSpeech.mockClear();
  speechMocks.canSpeak.mockReturnValue(true);
  clearVibrate();
  delete document.documentElement.dataset.theme;
  document.documentElement.classList.remove('quiz-route');
  // There is no intensity preference any more; the html attribute must never
  // be reintroduced by mounting the providers.
  delete document.documentElement.dataset.effectsIntensity;
});

afterEach(() => {
  resetEffectRuntime();
  clearVibrate();
  restoreVisibility();
  vi.useRealTimers();
});

/* --------------------------------------------------------------------------
   Device preferences: defaults, persistence, migration safety
   -------------------------------------------------------------------------- */

describe('R17 Effects preferences (device-local)', () => {
  it('has no intensity preference: sounds on, ambient off, haptics off without vibration', async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('unexpected network')));
    vi.stubGlobal('fetch', fetchSpy);
    const { user, unmount } = renderPreferences();

    // The removed intensity setting is gone from the preference keys and the
    // usePreferences API, and nothing mirrors it onto <html>.
    expect('effectsIntensity' in PREFERENCE_KEYS).toBe(false);
    expect(document.documentElement.dataset.effectsIntensity).toBeUndefined();
    expect(screen.queryByTestId('intensity')).toBeNull();
    expect(screen.getByTestId('background')).toHaveTextContent('true');
    // "Sound effects" is the same switch as the existing backgroundSound.
    expect(screen.getByTestId('sound-effects')).toHaveTextContent('true');
    expect(screen.getByTestId('ambient')).toHaveTextContent('false');
    expect(screen.getByTestId('haptics')).toHaveTextContent('false');
    expect(screen.getByTestId('haptics-supported')).toHaveTextContent('false');

    await waitFor(() =>
      expect(window.localStorage.getItem(PREFERENCE_KEYS.backgroundSound)).toBe('1'),
    );
    expect(window.localStorage.getItem(PREFERENCE_KEYS.ambientSound)).toBe('0');
    expect(window.localStorage.getItem(PREFERENCE_KEYS.haptics)).toBe('0');
    expect(window.localStorage.getItem('ket-words:effects-intensity')).toBeNull();
    expect(document.documentElement.dataset.effectsIntensity).toBeUndefined();

    await user.click(screen.getByRole('button', { name: 'toggle-ambient' }));
    await user.click(screen.getByRole('button', { name: 'toggle-haptics' }));
    await user.click(screen.getByRole('button', { name: 'toggle-sound' }));
    expect(window.localStorage.getItem(PREFERENCE_KEYS.ambientSound)).toBe('1');
    expect(window.localStorage.getItem(PREFERENCE_KEYS.haptics)).toBe('1');
    expect(window.localStorage.getItem(PREFERENCE_KEYS.backgroundSound)).toBe('0');
    expect(screen.getByTestId('background')).toHaveTextContent('false');
    expect(screen.getByTestId('sound-effects')).toHaveTextContent('false');

    // Remount: every remaining device preference is restored from localStorage.
    unmount();
    renderPreferences();
    expect(screen.getByTestId('ambient')).toHaveTextContent('true');
    expect(screen.getByTestId('haptics')).toHaveTextContent('true');
    expect(screen.getByTestId('background')).toHaveTextContent('false');
    expect(document.documentElement.dataset.effectsIntensity).toBeUndefined();

    // None of the effects settings ever calls the backend.
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('turns haptics on by default only where the Vibration API exists', async () => {
    stubVibrate();
    const first = renderPreferences();
    expect(screen.getByTestId('haptics-supported')).toHaveTextContent('true');
    expect(screen.getByTestId('haptics')).toHaveTextContent('true');
    await waitFor(() =>
      expect(window.localStorage.getItem(PREFERENCE_KEYS.haptics)).toBe('1'),
    );

    await first.user.click(screen.getByRole('button', { name: 'toggle-haptics' }));
    expect(screen.getByTestId('haptics')).toHaveTextContent('false');
    expect(window.localStorage.getItem(PREFERENCE_KEYS.haptics)).toBe('0');
    first.unmount();

    // An explicit opt-out survives on a capable device.
    renderPreferences();
    expect(screen.getByTestId('haptics-supported')).toHaveTextContent('true');
    expect(screen.getByTestId('haptics')).toHaveTextContent('false');
  });

  it('reads legacy backgroundSound and invalid/corrupted values safely, ignoring a stale intensity', async () => {
    stubVibrate();
    window.localStorage.setItem('ket-words:theme', 'light');
    window.localStorage.setItem('ket-words:background-sound', '0');
    // A stale v8 intensity value must be ignored entirely (no read-side effect,
    // no html attribute, no rewrite under a new key).
    window.localStorage.setItem('ket-words:effects-intensity', 'loud');
    window.localStorage.setItem('ket-words:ambient-sound', 'maybe');
    window.localStorage.setItem('ket-words:haptics', 'sometimes');
    window.localStorage.setItem('ket-words:other-preference', 'keep-me');

    renderPreferences();
    expect(screen.getByTestId('background')).toHaveTextContent('false');
    expect(screen.getByTestId('ambient')).toHaveTextContent('false');
    // Invalid haptics value falls back to the capability default.
    expect(screen.getByTestId('haptics')).toHaveTextContent('true');
    await waitFor(() =>
      expect(window.localStorage.getItem(PREFERENCE_KEYS.backgroundSound)).toBe('0'),
    );
    expect(window.localStorage.getItem(PREFERENCE_KEYS.ambientSound)).toBe('0');
    expect(window.localStorage.getItem(PREFERENCE_KEYS.haptics)).toBe('1');
    expect(document.documentElement.dataset.effectsIntensity).toBeUndefined();
    // The stale key is left untouched and unused; no new intensity key exists.
    expect(window.localStorage.getItem('ket-words:effects-intensity')).toBe('loud');
    expect(Object.keys(PREFERENCE_KEYS).sort()).toEqual(
      ['ambientSound', 'backgroundSound', 'haptics', 'theme'],
    );
    // Existing unrelated preferences are untouched, and the theme still works.
    expect(window.localStorage.getItem('ket-words:other-preference')).toBe('keep-me');
    expect(window.localStorage.getItem('ket-words:theme')).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');

    // A legacy stored 'calm' value is not honored either: ambient/haptics are
    // still restored normally and the old key never becomes an html attribute.
    window.localStorage.setItem('ket-words:effects-intensity', 'calm');
    window.localStorage.setItem('ket-words:ambient-sound', '1');
    window.localStorage.setItem('ket-words:haptics', '0');
    render(
      <PreferencesProvider>
        <PreferencesProbe />
      </PreferencesProvider>,
    );
    expect(screen.getAllByTestId('ambient').at(-1)).toHaveTextContent('true');
    expect(screen.getAllByTestId('haptics').at(-1)).toHaveTextContent('false');
    expect(document.documentElement.dataset.effectsIntensity).toBeUndefined();
    expect(screen.queryByTestId('intensity')).toBeNull();
  });

  it('keeps working from memory when localStorage reads and writes throw', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    try {
      const { user } = renderPreferences();
      expect(screen.getByTestId('background')).toHaveTextContent('true');
      expect(screen.getByTestId('ambient')).toHaveTextContent('false');
      expect(screen.getByTestId('haptics')).toHaveTextContent('false');
      expect(document.documentElement.dataset.effectsIntensity).toBeUndefined();

      await user.click(screen.getByRole('button', { name: 'toggle-ambient' }));
      expect(screen.getByTestId('ambient')).toHaveTextContent('true');
      expect(screen.getByTestId('haptics')).toHaveTextContent('false');
      await user.click(screen.getByRole('button', { name: 'toggle-haptics' }));
      expect(screen.getByTestId('haptics')).toHaveTextContent('true');
      await user.click(screen.getByRole('button', { name: 'toggle-sound' }));
      expect(screen.getByTestId('sound-effects')).toHaveTextContent('false');
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });
});

/* --------------------------------------------------------------------------
   Runtime adapter: sound/haptic/visual dispatch and rate limiting
   -------------------------------------------------------------------------- */

describe('R17 runtime dispatch adapter', () => {
  it('maps a correct answer to exactly one chime and one correct pulse, with no particle overlay', () => {
    const vibrate = stubVibrate();
    const seen: VisualEffectInstance[] = [];
    subscribeVisualEffects((instance) => seen.push(instance));

    const plan = dispatchEffectEvent(
      { type: 'answer.correct', tone: 'units', key: 'a1' },
      runtimeSettings(),
    );
    expect(plan).not.toBeNull();
    expect(audioMocks.playSuccessChime).toHaveBeenCalledTimes(1);
    expect(audioMocks.playUiTick).not.toHaveBeenCalled();
    expect(audioMocks.playSoftCorrect).not.toHaveBeenCalled();
    expect(audioMocks.playWrongFeedback).not.toHaveBeenCalled();
    expect(audioMocks.playComboArpeggio).not.toHaveBeenCalled();
    expect(audioMocks.playComboApplause).not.toHaveBeenCalled();
    expect(audioMocks.playFullBloomBell).not.toHaveBeenCalled();
    expect(audioMocks.playResultsFanfare).not.toHaveBeenCalled();
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(16);
    expect(seen).toHaveLength(0);
  });

  it('sends UI ticks, wrong answers and full bloom through their own families', () => {
    const vibrate = stubVibrate();
    const seen: VisualEffectInstance[] = [];
    subscribeVisualEffects((instance) => seen.push(instance));

    dispatchEffectEvent({ type: 'ui.tick', key: 't1' }, runtimeSettings(), { x: 40, y: 60 });
    expect(audioMocks.playUiTick).toHaveBeenCalledTimes(1);
    expect(audioMocks.playUiTick).toHaveBeenCalledWith();
    expect(vibrate).toHaveBeenLastCalledWith(8);
    expect(seen.at(-1)).toMatchObject({ cue: { kind: 'press' }, point: { x: 40, y: 60 } });

    const afterTick = seen.length;
    dispatchEffectEvent({ type: 'answer.wrong', key: 'w1' }, runtimeSettings());
    expect(audioMocks.playWrongFeedback).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenLastCalledWith([12, 36, 14]);
    expect(seen).toHaveLength(afterTick);

    dispatchEffectEvent(
      { type: 'garden.full-bloom', tone: 'topics', key: 'g1' },
      runtimeSettings(),
    );
    expect(audioMocks.playFullBloomBell).toHaveBeenCalledTimes(1);
    // The single rich profile: the bell family takes no intensity argument.
    expect(audioMocks.playFullBloomBell).toHaveBeenCalledWith();
    expect(vibrate).toHaveBeenLastCalledWith([20, 50, 20, 50, 28, 40, 40]);
    expect(seen.at(-1)!.cue).toMatchObject({
      kind: 'full-bloom',
      tone: 'topics',
      particles: 36,
      still: false,
    });
  });

  it('plays the combo arpeggio/applause once each and the results fanfare once', () => {
    const vibrate = stubVibrate();
    const seen: VisualEffectInstance[] = [];
    subscribeVisualEffects((instance) => seen.push(instance));

    dispatchEffectEvent(
      { type: 'combo.milestone', combo: 20, tone: 'roots', key: 'c20' },
      runtimeSettings(),
    );
    expect(audioMocks.playComboArpeggio).toHaveBeenCalledTimes(1);
    expect(audioMocks.playComboArpeggio).toHaveBeenCalledWith(20);
    expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(1);
    expect(audioMocks.playSuccessChime).not.toHaveBeenCalled();
    expect(vibrate).toHaveBeenLastCalledWith([18, 40, 18, 40, 30]);
    expect(seen.at(-1)!.cue).toMatchObject({
      kind: 'combo',
      tier: '20',
      particles: 26,
      tone: 'roots',
    });

    // A new results key within the combo's 1s hold is refused as a stacked
    // celebration; after the hold it plays exactly once.
    expect(
      dispatchEffectEvent(
        { type: 'results.complete', accuracy: 90, key: 'r1' },
        runtimeSettings(),
      ),
    ).toBeNull();
    // The module controller reads Date.now(), so let the 1s hold elapse for real.
    return waitForRealClock(1_050).then(() => {
      const plan = dispatchEffectEvent(
        { type: 'results.complete', accuracy: 90, key: 'r1' },
        runtimeSettings(),
      );
      expect(plan).not.toBeNull();
      expect(audioMocks.playResultsFanfare).toHaveBeenCalledTimes(1);
      expect(audioMocks.playResultsFanfare).toHaveBeenCalledWith('great');
      expect(vibrate).toHaveBeenLastCalledWith([18, 40, 18, 40, 30]);
      expect(seen.at(-1)!.cue).toMatchObject({ kind: 'results', tier: 'great', particles: 28 });
    });
  });

  it('always uses the single rich profile and ignores a stale intensity value at runtime', async () => {
    const vibrate = stubVibrate();
    const seen: VisualEffectInstance[] = [];
    subscribeVisualEffects((instance) => seen.push(instance));
    const legacySettings = {
      soundEffects: true,
      haptics: true,
      effectsIntensity: 'calm',
    } as unknown as EffectRuntimeSettings;

    dispatchEffectEvent({ type: 'answer.correct', key: 'rich-1' }, legacySettings);
    expect(audioMocks.playSuccessChime).toHaveBeenCalledTimes(1);
    expect(audioMocks.playSoftCorrect).not.toHaveBeenCalled();
    expect(seen).toHaveLength(0);
    expect(vibrate).toHaveBeenLastCalledWith(16);

    dispatchEffectEvent({ type: 'combo.milestone', combo: 10, key: 'rich-c10' }, legacySettings);
    expect(audioMocks.playComboArpeggio).toHaveBeenLastCalledWith(10);
    expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)!.cue).toMatchObject({ kind: 'combo', still: false, particles: 18 });

    // Results may not stack on the combo hold; after it expires they use the
    // rich perfect profile with no intensity argument.
    await waitForRealClock(1_050);
    dispatchEffectEvent(
      { type: 'results.complete', accuracy: 100, key: 'rich-r1' },
      legacySettings,
    );
    expect(audioMocks.playResultsFanfare).toHaveBeenLastCalledWith('perfect');
    expect(seen.at(-1)!.cue).toMatchObject({ kind: 'results', still: false, particles: 34 });
  });

  it('honours prefers-reduced-motion: still visuals, no press ripple, sound/haptics intact', () => {
    const vibrate = stubVibrate();
    const seen: VisualEffectInstance[] = [];
    subscribeVisualEffects((instance) => seen.push(instance));
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );

    // The press ripple is motion-only and is not emitted, but the tick sound
    // and the light haptic still fire.
    const tickPlan = dispatchEffectEvent(
      { type: 'ui.tick', key: 'reduced-tick' },
      runtimeSettings(),
    );
    expect(tickPlan).not.toBeNull();
    expect(tickPlan!.visual).toBeNull();
    expect(seen).toHaveLength(0);
    expect(audioMocks.playUiTick).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenLastCalledWith(8);

    // A routine answer stays visually quiet while sound/haptics continue.
    dispatchEffectEvent({ type: 'answer.correct', key: 'reduced-1' }, runtimeSettings());
    expect(seen).toHaveLength(0);
    expect(audioMocks.playSuccessChime).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenLastCalledWith(16);

    // Still visual clusters are capped and remain still under reduced motion.
    dispatchEffectEvent(
      { type: 'garden.full-bloom', key: 'reduced-bloom' },
      runtimeSettings(),
    );
    expect(seen.at(-1)!.cue).toMatchObject({ kind: 'full-bloom', still: true });
    expect(seen.at(-1)!.cue.particles).toBeLessThanOrEqual(8);
    expect(audioMocks.playFullBloomBell).toHaveBeenCalledWith();
  });

  it('keeps Sound effects and haptics independent of visuals', () => {
    const vibrate = stubVibrate();
    const seen: VisualEffectInstance[] = [];
    subscribeVisualEffects((instance) => seen.push(instance));

    dispatchEffectEvent(
      { type: 'answer.correct', key: 'silent-1' },
      runtimeSettings({ soundEffects: false }),
    );
    for (const name of PLAY_CUES) {
      expect(audioMocks[name], `${name} must stay silent`).not.toHaveBeenCalled();
    }
    expect(vibrate).toHaveBeenCalledWith(16);
    expect(seen).toHaveLength(0);

    dispatchEffectEvent(
      { type: 'combo.milestone', combo: 10, key: 'silent-c10' },
      runtimeSettings({ soundEffects: false }),
    );
    expect(seen).toHaveLength(1);
    expect(seen[0]!.cue).toMatchObject({ kind: 'combo' });
    expect(vibrate).toHaveBeenCalledTimes(2);

    dispatchEffectEvent(
      { type: 'combo.milestone', combo: 20, key: 'no-haptics-c20' },
      runtimeSettings({ haptics: false }),
    );
    expect(vibrate).toHaveBeenCalledTimes(2);
    expect(audioMocks.playComboArpeggio).toHaveBeenCalledTimes(1);
    expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(1);
    expect(seen).toHaveLength(2);
  });

  it('suppresses duplicate cues and lower-priority clicks inside the hold window', () => {
    stubVibrate();
    expect(
      dispatchEffectEvent({ type: 'answer.correct', key: 'dup' }, runtimeSettings()),
    ).not.toBeNull();
    expect(
      dispatchEffectEvent({ type: 'answer.correct', key: 'dup' }, runtimeSettings()),
    ).toBeNull();
    expect(
      dispatchEffectEvent({ type: 'ui.tick', key: 'click' }, runtimeSettings()),
    ).toBeNull();
    expect(audioMocks.playSuccessChime).toHaveBeenCalledTimes(1);
    expect(audioMocks.playUiTick).not.toHaveBeenCalled();

    // A new logical answer key is accepted immediately (not a duplicate).
    expect(
      dispatchEffectEvent({ type: 'answer.correct', key: 'next' }, runtimeSettings()),
    ).not.toBeNull();
    expect(audioMocks.playSuccessChime).toHaveBeenCalledTimes(2);
  });

  it('does not render a visual while the tab is hidden, but audio still degrades safely', () => {
    stubVibrate();
    const seen: VisualEffectInstance[] = [];
    subscribeVisualEffects((instance) => seen.push(instance));
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    dispatchEffectEvent({ type: 'answer.correct', key: 'hidden-1' }, runtimeSettings());
    expect(seen).toHaveLength(0);
    expect(audioMocks.playSuccessChime).toHaveBeenCalledTimes(1);
  });

  it('survives a throwing audio function or visual listener and still serves the others', () => {
    stubVibrate();
    audioMocks.playComboArpeggio.mockImplementationOnce(() => {
      throw new Error('audio exploded');
    });
    const first = vi.fn(() => {
      throw new Error('broken listener');
    });
    const second = vi.fn();
    subscribeVisualEffects(first);
    subscribeVisualEffects(second);

    let plan: ReturnType<typeof dispatchEffectEvent> = null;
    expect(() => {
      plan = dispatchEffectEvent(
        { type: 'combo.milestone', combo: 10, key: 'boom' },
        runtimeSettings(),
      );
    }).not.toThrow();
    expect(plan).not.toBeNull();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });
});

function waitForRealClock(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* --------------------------------------------------------------------------
   Account menu: accessible, localized Effects controls, no API calls
   -------------------------------------------------------------------------- */

describe('R17 account-menu Effects settings', () => {
  it('exposes an accessible Effects section, persists choices, and never calls the API', async () => {
    const vibrate = stubVibrate();
    const { api, user, unmount } = setup('/', { user: makeUser() });
    await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' });
    await new Promise((resolve) => setTimeout(resolve, 80));

    await user.click(screen.getByRole('button', { name: 'Account menu: alice' }));
    const section = screen.getByRole('region', { name: 'Effects' });
    const sound = within(section).getByRole('checkbox', { name: 'Sound effects' });
    const ambient = within(section).getByRole('checkbox', { name: 'Ambient sound' });
    const haptics = within(section).getByRole('checkbox', { name: 'Haptics' });

    // The removed intensity selector must not come back in any form.
    expect(within(section).queryByRole('group', { name: /intensity/i })).toBeNull();
    expect(within(section).queryByRole('button', { name: 'Calm' })).toBeNull();
    expect(within(section).queryByRole('button', { name: 'Standard' })).toBeNull();
    expect(within(section).queryByRole('button', { name: 'Festive' })).toBeNull();
    expect(section).not.toHaveTextContent(/Effects intensity/);

    // The region explains the single rich profile and that sound effects never
    // affect pronunciation.
    expect(section).toHaveTextContent(
      /One rich effects profile is always on\. Sound effects covers feedback and game sounds only\. Word pronunciation and Auto-play audio are separate\./,
    );
    expect(sound).toBeChecked();
    expect(ambient).not.toBeChecked();
    expect(haptics).toBeChecked(); // Vibration API is available in this test.
    expect(section).toHaveTextContent('Short vibration feedback where this device supports it');

    // Auto-play pronunciation is a separate account setting, outside Effects.
    expect(screen.getByRole('checkbox', { name: /Auto-play audio/i })).toBeInTheDocument();
    expect(within(section).queryByRole('checkbox', { name: /Auto-play audio/i })).toBeNull();

    const callsBefore = api.calls.length;

    // Keyboard operation: Space toggles the focused Ambient sound checkbox.
    ambient.focus();
    await user.keyboard(' ');
    expect(ambient).toBeChecked();
    await waitFor(() => expect(audioMocks.startAmbientSound).toHaveBeenCalledWith());

    await user.click(sound);
    expect(sound).not.toBeChecked();
    await waitFor(() => expect(audioMocks.stopAmbientSound).toHaveBeenCalled());
    expect(window.localStorage.getItem(PREFERENCE_KEYS.backgroundSound)).toBe('0');

    await user.click(haptics);
    expect(haptics).not.toBeChecked();
    expect(window.localStorage.getItem(PREFERENCE_KEYS.haptics)).toBe('0');

    // Effects are device-local: no auth/progress/vocab request is made, and
    // the account-settings PATCH endpoint is not touched.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(api.calls.length).toBe(callsBefore);
    expect(
      api.calls.filter((call) => call.method === 'PATCH' && call.path === '/api/auth/settings'),
    ).toHaveLength(0);
    // Haptic presses still happened for the UI while the preference was on.
    expect(vibrate).toHaveBeenCalled();

    // Local choices survive an app remount.
    unmount();
    const second = setup('/', { user: makeUser() });
    await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' });
    await second.user.click(screen.getByRole('button', { name: 'Account menu: alice' }));
    const restored = screen.getByRole('region', { name: 'Effects' });
    expect(within(restored).queryByRole('group', { name: /intensity/i })).toBeNull();
    expect(restored).not.toHaveTextContent(/Effects intensity/);
    expect(within(restored).getByRole('checkbox', { name: 'Sound effects' })).not.toBeChecked();
    expect(within(restored).getByRole('checkbox', { name: 'Ambient sound' })).toBeChecked();
    expect(within(restored).getByRole('checkbox', { name: 'Haptics' })).not.toBeChecked();
    expect(document.documentElement.dataset.effectsIntensity).toBeUndefined();
  });

  it('localizes the complete Effects section in Chinese with the same semantics', async () => {
    window.localStorage.setItem('ket-words:language', 'zh');
    const { user } = setup('/', { user: makeUser() });
    const trigger = await screen.findByRole('button', { name: '账户菜单：alice' });
    await user.click(trigger);

    const section = screen.getByRole('region', { name: '特效' });
    // No intensity group/buttons in Chinese either.
    expect(within(section).queryByRole('group', { name: '特效强度' })).toBeNull();
    expect(within(section).queryByRole('button', { name: '轻柔' })).toBeNull();
    expect(within(section).queryByRole('button', { name: '标准' })).toBeNull();
    expect(within(section).queryByRole('button', { name: '节日' })).toBeNull();
    expect(section).toHaveTextContent(
      '始终使用同一套丰富特效。“音效”只控制答题反馈与游戏音效；单词发音和自动朗读独立设置，不受影响。',
    );
    expect(within(section).getByRole('checkbox', { name: '音效' })).toBeChecked();
    expect(within(section).getByRole('checkbox', { name: '环境音' })).not.toBeChecked();
    const haptics = within(section).getByRole('checkbox', { name: '触感反馈' });
    expect(haptics).not.toBeChecked(); // No Vibration API in jsdom.
    expect(section).toHaveTextContent('此设备不支持振动');

    await user.click(within(section).getByRole('checkbox', { name: '环境音' }));
    expect(within(section).getByRole('checkbox', { name: '环境音' })).toBeChecked();
    expect(window.localStorage.getItem(PREFERENCE_KEYS.ambientSound)).toBe('1');
    await waitFor(() => expect(audioMocks.startAmbientSound).toHaveBeenCalledWith());
    expect(document.documentElement.dataset.effectsIntensity).toBeUndefined();
  });

  it('pauses/resumes the ambient loop with tab visibility and respects Sound effects', async () => {
    window.localStorage.setItem(PREFERENCE_KEYS.ambientSound, '1');
    const { unmount } = setup('/', { user: makeUser() });
    await waitFor(() => expect(audioMocks.startAmbientSound).toHaveBeenCalledWith());

    setVisibility('hidden');
    await waitFor(() => expect(audioMocks.pauseAmbientSound).toHaveBeenCalled());
    const startsBefore = audioMocks.startAmbientSound.mock.calls.length;
    setVisibility('visible');
    await waitFor(() =>
      expect(audioMocks.startAmbientSound.mock.calls.length).toBeGreaterThan(startsBefore),
    );

    // Unmounting the app tears the ambient loop down.
    unmount();
    expect(audioMocks.stopAmbientSound).toHaveBeenCalled();
  });
});

/* --------------------------------------------------------------------------
   Quiz integration: one cue per moment, mute independence, combo tiers
   -------------------------------------------------------------------------- */

describe('R17 quiz sound/haptic/visual integration', () => {
  async function startQuiz(options: MockApiOptions = {}) {
    const result = setup('/test/units/unit-01/en-zh?count=10&shuffle=0', {
      user: makeUser({ autoPlayAudio: true }),
      ...options,
    });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const session = result.api.sessions[0];
    if (!session) throw new Error('session missing');
    const entryAt = (index: number) => getGeneratedEntry(session.entryIds[index] ?? '');
    return { ...result, entryAt };
  }

  it('fires exactly one correct-answer moment (no duplicate chime) while pronunciation still speaks', async () => {
    const vibrate = stubVibrate();
    const { user, entryAt } = await startQuiz();
    await waitFor(() => expect(speechMocks.speakWord).toHaveBeenCalledTimes(1));

    await user.click(correctOptionFor(entryAt(0)));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(audioMocks.playSuccessChime).toHaveBeenCalledTimes(1);
    expect(audioMocks.playSoftCorrect).not.toHaveBeenCalled();
    expect(audioMocks.playWrongFeedback).not.toHaveBeenCalled();
    expect(audioMocks.playComboArpeggio).not.toHaveBeenCalled();
    expect(audioMocks.playComboApplause).not.toHaveBeenCalled();
    expect(audioMocks.playFullBloomBell).not.toHaveBeenCalled();
    expect(audioMocks.playResultsFanfare).not.toHaveBeenCalled();
    expect(vibrate).toHaveBeenCalledWith(16);
    // The old -button press cue is layered (ui-tick + correct chime), never a
    // second chime.
    expect(audioMocks.playUiTick.mock.calls.length).toBeGreaterThanOrEqual(1);

    // Routine answers deliberately have no particle overlay: the feedback card
    // and selected-option state are the visual confirmation.
    expect(document.querySelector('.sensory-effect--correct')).toBeNull();
    const layer = document.querySelector('.sensory-layer') as HTMLElement | null;
    if (layer) {
      expect(layer).toHaveAttribute('aria-hidden', 'true');
      expect(layer.querySelectorAll('button, a, input, select, [tabindex]')).toHaveLength(0);
      expect(layer.textContent).toBe('');
    }

    // Nothing replays the chime after the moment (no delayed duplicate).
    await new Promise((resolve) => setTimeout(resolve, 280));
    expect(audioMocks.playSuccessChime).toHaveBeenCalledTimes(1);
    // Auto-play pronunciation remains independent of the feedback sounds.
    expect(speechMocks.speakWord).toHaveBeenCalledTimes(1);
  });

  it('fires exactly one gentle wrong cue, holds on the feedback, and leaves pronunciation alone', async () => {
    const vibrate = stubVibrate();
    const { user, entryAt } = await startQuiz();
    await waitFor(() => expect(speechMocks.speakWord).toHaveBeenCalledTimes(1));

    await user.click(wrongOptionFor(entryAt(0)));
    expect(await screen.findByText('Not quite.')).toBeInTheDocument();
    expect(audioMocks.playWrongFeedback).toHaveBeenCalledTimes(1);
    expect(audioMocks.playSuccessChime).not.toHaveBeenCalled();
    expect(vibrate).toHaveBeenCalledWith([12, 36, 14]);
    expect(document.querySelector('.sensory-effect--wrong')).toBeNull();

    // Wrong answers do not auto-advance: the round waits for OK or NEXT.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.getByText('Question 1 of 10')).toBeInTheDocument();
    expect(audioMocks.playWrongFeedback).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question 2 of 10')).toBeInTheDocument();
    await waitFor(() => expect(speechMocks.speakWord).toHaveBeenCalledTimes(2));
  });

  it('mutes all feedback sounds while haptics, visuals and word audio continue', async () => {
    window.localStorage.setItem(PREFERENCE_KEYS.backgroundSound, '0');
    const vibrate = stubVibrate();
    const { user, entryAt } = await startQuiz();
    await waitFor(() => expect(speechMocks.speakWord).toHaveBeenCalledTimes(1));

    const soundToggle = screen.getByRole('checkbox', { name: 'Sound effects' });
    expect(soundToggle).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Auto-play word audio' })).toBeChecked();

    await user.click(correctOptionFor(entryAt(0)));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    for (const name of PLAY_CUES) {
      expect(audioMocks[name], `${name} must be muted`).not.toHaveBeenCalled();
    }
    expect(vibrate).toHaveBeenCalledWith(16);
    // Routine answers have no particle overlay regardless of the sound switch.
    expect(document.querySelector('.sensory-effect--correct')).toBeNull();
    // Pronunciation is not tied to the sound switch either.
    expect(speechMocks.speakWord).toHaveBeenCalledTimes(1);
  });

  it('fires one tiered combo arpeggio/applause at the 10-answer milestone with a richer overlay', async () => {
    stubVibrate();
    const { user, entryAt } = await startQuiz();

    for (let index = 0; index < 10; index += 1) {
      await user.click(correctOptionFor(entryAt(index)));
      await waitFor(() =>
        expect(document.querySelector('.feedback')).toHaveTextContent('Correct!'),
      );
      if (index < 9) {
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(await screen.findByText(`Question ${index + 2} of 10`)).toBeInTheDocument();
      }
    }

    expect(await screen.findByText('10 in a row!')).toBeInTheDocument();
    expect(audioMocks.playSuccessChime).toHaveBeenCalledTimes(10);
    expect(audioMocks.playComboArpeggio).toHaveBeenCalledTimes(1);
    expect(audioMocks.playComboArpeggio).toHaveBeenCalledWith(10);
    expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(1);
    expect(audioMocks.playResultsFanfare).not.toHaveBeenCalled();

    // Legacy Word Garden celebration is untouched (14 petals)...
    const celebration = document.querySelector('.combo-celebration') as HTMLElement;
    expect(celebration).toHaveAttribute('data-combo-tier', '10');
    expect(celebration.querySelectorAll('.combo-petal')).toHaveLength(14);

    // ...and the single rich sensory overlay uses the restored 18-particle count.
    const overlays = document.querySelectorAll('.sensory-effect--combo');
    expect(overlays).toHaveLength(1);
    const overlay = overlays[0] as HTMLElement;
    expect(overlay).toHaveAttribute('data-effect-tier', '10');
    expect(overlay.querySelectorAll('.sensory-particle')).toHaveLength(18);
  });
});

/* --------------------------------------------------------------------------
   Decorative layers: ARIA, caps, pointer-events, timers, cleanup
   -------------------------------------------------------------------------- */

describe('R17 SensoryLayer DOM and cleanup', () => {
  it('renders a decorative, non-interactive, particle-capped layer', () => {
    render(<SensoryLayer />);

    // A press cue is positioned at the pointer coordinates with a single ring.
    act(() => {
      dispatchEffectEvent(
        { type: 'ui.tick', key: 'p1' },
        runtimeSettings({ soundEffects: false, haptics: false }),
        { x: 12, y: 34 },
      );
    });
    const layer = document.querySelector('.sensory-layer') as HTMLElement;
    expect(layer).not.toBeNull();
    expect(layer).toHaveAttribute('aria-hidden', 'true');
    expect(layer).toHaveAttribute('data-sensory-layer', 'true');
    expect(layer.textContent).toBe('');
    const press = layer.querySelector('.sensory-effect--press') as HTMLElement;
    expect(press).not.toBeNull();
    expect(press.style.getPropertyValue('--sensory-x')).toBe('12px');
    expect(press.style.getPropertyValue('--sensory-y')).toBe('34px');
    expect(press.querySelectorAll('.sensory-press')).toHaveLength(1);
    expect(press.querySelectorAll('.sensory-particle')).toHaveLength(0);

    // A routine answer stays visually quiet, even when it supersedes the press.
    act(() => {
      dispatchEffectEvent(
        { type: 'answer.correct', tone: 'units', key: 'a1' },
        runtimeSettings({ soundEffects: false, haptics: false }),
      );
    });
    expect(layer.querySelector('.sensory-effect--correct')).toBeNull();

    // A milestone supersedes the quiet press and renders fine dust.
    act(() => {
      dispatchEffectEvent(
        { type: 'combo.milestone', combo: 10, tone: 'units', key: 'c1' },
        runtimeSettings({ soundEffects: false, haptics: false }),
      );
    });
    expect(layer.querySelectorAll('button, a, input, select, textarea, [tabindex]')).toHaveLength(0);
    const effect = layer.querySelector('.sensory-effect--combo') as HTMLElement;
    expect(effect).toHaveAttribute('data-effect-kind', 'combo');
    expect(effect).toHaveClass('bank-tone--units');
    // Restored rich profile: 18 particles for the 10-combo milestone.
    expect(effect.querySelectorAll('.sensory-particle')).toHaveLength(18);
  });

  it('caps simultaneously held moments at three while keeping the newest', () => {
    render(<SensoryLayer />);
    act(() => {
      for (const key of ['k1', 'k2', 'k3']) {
        dispatchEffectEvent(
          { type: 'combo.milestone', combo: 10, key },
          runtimeSettings({ soundEffects: false, haptics: false }),
        );
      }
    });
    expect(document.querySelectorAll('.sensory-effect--combo')).toHaveLength(3);

    act(() => {
      dispatchEffectEvent(
        { type: 'combo.milestone', combo: 20, key: 'k4' },
        runtimeSettings({ soundEffects: false, haptics: false }),
      );
    });
    const effects = document.querySelectorAll('.sensory-effect--combo');
    expect(effects).toHaveLength(3);
    // No element ever exceeds the hard per-effect particle cap.
    for (const effect of effects) {
      expect(effect.querySelectorAll('.sensory-particle').length).toBeLessThanOrEqual(40);
    }
  });

  it('removes each moment on its own timer and clears every timer on unmount', () => {
    vi.useFakeTimers();
    const view = render(<SensoryLayer />);
    act(() => {
      dispatchEffectEvent(
        { type: 'combo.milestone', combo: 10, key: 't1' },
        runtimeSettings({ soundEffects: false, haptics: false }),
      );
    });
    expect(document.querySelectorAll('.sensory-effect--combo')).toHaveLength(1);
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    act(() => {
      vi.advanceTimersByTime(1749);
    });
    expect(document.querySelectorAll('.sensory-effect--combo')).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(document.querySelectorAll('.sensory-effect--combo')).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);

    act(() => {
      dispatchEffectEvent(
        { type: 'garden.full-bloom', key: 't2' },
        runtimeSettings({ soundEffects: false, haptics: false }),
      );
    });
    expect(document.querySelectorAll('.sensory-effect--full-bloom')).toHaveLength(1);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(document.querySelector('.sensory-layer')).toBeNull();
  });

  it('clears effects and timers while the tab is hidden, then resumes on new moments', () => {
    vi.useFakeTimers();
    render(<SensoryLayer />);
    act(() => {
      dispatchEffectEvent(
        { type: 'ui.tick', key: 'v1' },
        runtimeSettings({ soundEffects: false, haptics: false }),
      );
    });
    expect(document.querySelectorAll('.sensory-effect').length).toBe(1);

    setVisibility('hidden');
    expect(document.querySelectorAll('.sensory-effect').length).toBe(0);
    expect(vi.getTimerCount()).toBe(0);

    // Dispatches while hidden add no DOM effect...
    act(() => {
      dispatchEffectEvent(
        { type: 'ui.tick', key: 'v2' },
        runtimeSettings({ soundEffects: false, haptics: false }),
      );
    });
    expect(document.querySelectorAll('.sensory-effect').length).toBe(0);

    restoreVisibility();
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    act(() => {
      // A new key outside the previous hold still renders after returning.
      vi.advanceTimersByTime(250);
      dispatchEffectEvent(
        { type: 'ui.tick', key: 'v3' },
        runtimeSettings({ soundEffects: false, haptics: false }),
      );
    });
    expect(document.querySelectorAll('.sensory-effect').length).toBe(1);
  });
});

describe('R17 AmbientParticles', () => {
  function renderAmbient(variant: 'home' | 'library' = 'home') {
    const view = render(
      <PreferencesProvider>
        <AmbientParticles variant={variant} tone={variant === 'library' ? 'topics' : 'neutral'} />
      </PreferencesProvider>,
    );
    return view;
  }

  it('shows the single rich 14-particle profile and stays aria-hidden/non-interactive', () => {
    // A stale stored intensity must not change the count.
    window.localStorage.setItem('ket-words:effects-intensity', 'festive');
    const view = renderAmbient();
    const layer = view.container.querySelector('.ambient-particles') as HTMLElement;
    expect(layer).not.toBeNull();
    expect(layer).toHaveAttribute('aria-hidden', 'true');
    expect(layer).toHaveAttribute('data-ambient-count', '14');
    expect(layer.querySelectorAll('.ambient-particle')).toHaveLength(14);
    expect(layer.textContent).toBe('');
    expect(layer.querySelectorAll('button, a, input, select, [tabindex]')).toHaveLength(0);
    expect(layer.children.length).toBeLessThanOrEqual(24);
    view.unmount();
  });

  it('shows a small static ensemble under prefers-reduced-motion', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );
    const view = renderAmbient();
    const layer = view.container.querySelector('.ambient-particles') as HTMLElement;
    expect(layer).toHaveClass('is-static');
    expect(layer).toHaveAttribute('data-ambient-count', '4');
    expect(layer.querySelectorAll('.ambient-particle')).toHaveLength(4);
    view.unmount();
  });

  it('pauses through the hidden-tab class and resumes when visible', () => {
    const view = renderAmbient('library');
    const layer = () => view.container.querySelector('.ambient-particles') as HTMLElement;
    expect(layer()).not.toHaveClass('is-paused');

    setVisibility('hidden');
    expect(layer()).toHaveClass('is-paused');
    setVisibility('visible');
    expect(layer()).not.toHaveClass('is-paused');
    expect(layer()).toHaveClass('bank-tone--topics');
  });
});

/* --------------------------------------------------------------------------
   One-time full-bloom reveal
   -------------------------------------------------------------------------- */

function BloomProbe({ groups }: { groups: FullBloomGroup[] }) {
  useFullBloomReveal(groups);
  return null;
}

describe('R17 one-time full-bloom reveal', () => {
  const FULL = (id: string): FullBloomGroup => ({ id, bank: 'units', fullBloom: true });

  it('celebrates an unseen all-learned group exactly once and remembers it on the device', async () => {
    const view = render(
      <PreferencesProvider>
        <BloomProbe groups={[FULL('unit-01')]} />
      </PreferencesProvider>,
    );
    await waitFor(() => expect(audioMocks.playFullBloomBell).toHaveBeenCalledTimes(1));
    expect(audioMocks.playFullBloomBell).toHaveBeenCalledWith();
    const seen = JSON.parse(window.localStorage.getItem('ket-words:full-bloom-seen') ?? '[]');
    expect(seen).toContain('units:unit-01');

    // Re-rendering with the same group does not replay the reveal.
    view.rerender(
      <PreferencesProvider>
        <BloomProbe groups={[FULL('unit-01')]} />
      </PreferencesProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(audioMocks.playFullBloomBell).toHaveBeenCalledTimes(1);

    // A not-yet-full group adds no reveal.
    view.rerender(
      <PreferencesProvider>
        <BloomProbe groups={[FULL('unit-01'), { id: 'unit-02', bank: 'units', fullBloom: false }]} />
      </PreferencesProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(audioMocks.playFullBloomBell).toHaveBeenCalledTimes(1);

    // A brand-new all-learned group reveals once, on top of the remembered one.
    view.rerender(
      <PreferencesProvider>
        <BloomProbe groups={[FULL('unit-01'), FULL('unit-02')]} />
      </PreferencesProvider>,
    );
    await waitFor(() => expect(audioMocks.playFullBloomBell).toHaveBeenCalledTimes(2));
    const seenAfter = JSON.parse(window.localStorage.getItem('ket-words:full-bloom-seen') ?? '[]');
    expect(seenAfter).toEqual(expect.arrayContaining(['units:unit-01', 'units:unit-02']));
  });

  it('does not replay groups already recorded as celebrated', async () => {
    window.localStorage.setItem('ket-words:full-bloom-seen', JSON.stringify(['units:unit-09']));
    render(
      <PreferencesProvider>
        <BloomProbe groups={[FULL('unit-09')]} />
      </PreferencesProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(audioMocks.playFullBloomBell).not.toHaveBeenCalled();
  });

  it('recovers from corrupted seen-data and marks the group on the next reveal', async () => {
    window.localStorage.setItem('ket-words:full-bloom-seen', '{not json');
    render(
      <PreferencesProvider>
        <BloomProbe groups={[FULL('unit-03')]} />
      </PreferencesProvider>,
    );
    await waitFor(() => expect(audioMocks.playFullBloomBell).toHaveBeenCalledTimes(1));
    expect(JSON.parse(window.localStorage.getItem('ket-words:full-bloom-seen') ?? '[]')).toContain(
      'units:unit-03',
    );
  });

  it('never reveals the same group twice when several groups are already full-bloom on arrival', async () => {
    const view = render(
      <PreferencesProvider>
        <BloomProbe groups={[FULL('unit-04'), FULL('unit-05')]} />
      </PreferencesProvider>,
    );
    await waitFor(() => expect(audioMocks.playFullBloomBell).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 80));

    // Current implementation announces each unseen group once (1–2 bells);
    // a serialized implementation would announce one now and defer the other.
    // Either way there is at most one reveal per group and no duplicate.
    const callsAfterFirstPass = audioMocks.playFullBloomBell.mock.calls.length;
    expect(callsAfterFirstPass).toBeGreaterThanOrEqual(1);
    expect(callsAfterFirstPass).toBeLessThanOrEqual(2);
    const seen = JSON.parse(window.localStorage.getItem('ket-words:full-bloom-seen') ?? '[]');
    expect(seen.length).toBe(callsAfterFirstPass);
    expect(new Set(seen).size).toBe(seen.length);
    for (const key of seen) {
      expect(['units:unit-04', 'units:unit-05']).toContain(key);
    }

    // Re-rendering with the same groups never replays a recorded reveal.
    view.rerender(
      <PreferencesProvider>
        <BloomProbe groups={[FULL('unit-04'), FULL('unit-05')]} />
      </PreferencesProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(audioMocks.playFullBloomBell.mock.calls.length).toBe(callsAfterFirstPass);
    expect(audioMocks.playSuccessChime).not.toHaveBeenCalled();
    expect(audioMocks.playComboApplause).not.toHaveBeenCalled();
  });
});
