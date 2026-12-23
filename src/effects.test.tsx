import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';
import { AmbientParticles } from './components/AmbientParticles';
import { SensoryLayer } from './components/SensoryLayer';
import { AuthProvider } from './context/AuthContext';
import { PreferencesProvider, PREFERENCE_KEYS } from './context/PreferencesContext';
import { I18nProvider } from './i18n/I18nContext';
import { GENERATED_VOCAB } from './data/generated';
import { MAX_AMBIENT_PARTICLES, MAX_PARTICLES } from './lib/effects';
import { dispatchEffectEvent, resetEffectRuntime } from './lib/effectsRuntime';
import type { Entry } from './types';
import {
  MockApi,
  getGeneratedEntry,
  makeUser,
  progressEntry,
  type MockApiOptions,
} from './test/mockApi';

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
  unlockAudio: vi.fn(() => true),
  startAmbientSound: vi.fn(() => 'played' as const),
  pauseAmbientSound: vi.fn(),
  stopAmbientSound: vi.fn(),
}));

vi.mock('./lib/speech', () => ({
  canSpeak: speechMocks.canSpeak,
  speakWord: speechMocks.speakWord,
  primeSpeech: speechMocks.primeSpeech,
}));

vi.mock('./lib/audio', () => ({
  playSuccessChime: audioMocks.playSuccessChime,
  playComboApplause: audioMocks.playComboApplause,
  playSoftCorrect: audioMocks.playSoftCorrect,
  playUiTick: audioMocks.playUiTick,
  playWrongFeedback: audioMocks.playWrongFeedback,
  playComboArpeggio: audioMocks.playComboArpeggio,
  playFullBloomBell: audioMocks.playFullBloomBell,
  playResultsFanfare: audioMocks.playResultsFanfare,
  unlockAudio: audioMocks.unlockAudio,
  startAmbientSound: audioMocks.startAmbientSound,
  pauseAmbientSound: audioMocks.pauseAmbientSound,
  stopAmbientSound: audioMocks.stopAmbientSound,
}));

function clearAudioMocks() {
  audioMocks.playSuccessChime.mockClear();
  audioMocks.playComboApplause.mockClear();
  audioMocks.playSoftCorrect.mockClear();
  audioMocks.playUiTick.mockClear();
  audioMocks.playWrongFeedback.mockClear();
  audioMocks.playComboArpeggio.mockClear();
  audioMocks.playFullBloomBell.mockClear();
  audioMocks.playResultsFanfare.mockClear();
  audioMocks.unlockAudio.mockClear();
  audioMocks.startAmbientSound.mockClear();
  audioMocks.pauseAmbientSound.mockClear();
  audioMocks.stopAmbientSound.mockClear();
}

function renderApp(path: string) {
  const user = userEvent.setup();
  const result = render(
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
  return { user, ...result };
}

function setup(path: string, options: MockApiOptions = {}) {
  const api = new MockApi(options);
  api.install();
  return { api, ...renderApp(path) };
}

function stubVibrate(mock = vi.fn((_pattern: number | number[]) => true)) {
  Object.defineProperty(window.navigator, 'vibrate', {
    configurable: true,
    writable: true,
    value: mock,
  });
  return mock;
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

function setVisibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

beforeEach(() => {
  speechMocks.canSpeak.mockReturnValue(true);
  speechMocks.speakWord.mockClear();
  speechMocks.primeSpeech.mockClear();
  clearAudioMocks();
  resetEffectRuntime();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.classList.remove('quiz-route');
});

afterEach(() => {
  resetEffectRuntime();
  try {
    delete (window.navigator as unknown as Record<string, unknown>).vibrate;
  } catch {
    // Ignore: the property may not have been stubbed.
  }
  try {
    delete (document as unknown as Record<string, unknown>).visibilityState;
  } catch {
    // Ignore: the property may not have been stubbed.
  }
  vi.useRealTimers();
});

async function openAccountMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Account menu: Alice' }));
}

describe('Effects settings (account menu, device-local)', () => {
  it('shows one fixed rich profile with sound effects, ambient sound and haptics controls that persist', async () => {
    const vibrate = stubVibrate();
    const first = setup('/', { user: makeUser() });
    await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' });
    await openAccountMenu(first.user);

    const section = screen.getByRole('region', { name: 'Effects' });
    const sound = within(section).getByRole('checkbox', { name: 'Sound effects' });
    const ambient = within(section).getByRole('checkbox', { name: 'Ambient sound' });
    const haptics = within(section).getByRole('checkbox', { name: 'Haptics' });

    // There is no intensity selector or stored intensity preference anymore.
    expect(within(section).queryByRole('group', { name: 'Effects intensity' })).toBeNull();
    expect(within(section).queryByRole('button', { name: 'Calm' })).toBeNull();
    expect(within(section).queryByRole('button', { name: 'Standard' })).toBeNull();
    expect(within(section).queryByRole('button', { name: 'Festive' })).toBeNull();
    expect(window.localStorage.getItem('ket-words:effects-intensity')).toBeNull();
    expect(document.documentElement.getAttribute('data-effects-intensity')).toBeNull();

    // Defaults: sound on (existing backgroundSound), ambient off, haptics on
    // where the device supports vibration.
    expect(sound).toBeChecked();
    expect(ambient).not.toBeChecked();
    expect(haptics).toBeChecked();
    expect(section).toHaveTextContent(
      /One rich effects profile is always on\. Sound effects covers feedback and game sounds only\. Word pronunciation and Auto-play audio are separate\./,
    );
    // Auto-play (pronunciation) is its own control, outside the Effects section.
    expect(screen.getByRole('checkbox', { name: /Auto-play audio/i })).toBeInTheDocument();
    expect(within(section).queryByRole('checkbox', { name: /Auto-play audio/i })).toBeNull();

    expect(window.localStorage.getItem(PREFERENCE_KEYS.backgroundSound)).toBe('1');
    expect(window.localStorage.getItem(PREFERENCE_KEYS.ambientSound)).toBe('0');
    expect(window.localStorage.getItem(PREFERENCE_KEYS.haptics)).toBe('1');

    // Ambient sound is opt-in and starts the single rich loop.
    await first.user.click(ambient);
    expect(ambient).toBeChecked();
    expect(window.localStorage.getItem(PREFERENCE_KEYS.ambientSound)).toBe('1');
    await waitFor(() => expect(audioMocks.startAmbientSound).toHaveBeenCalledWith());

    // Sound effects off keeps the existing background-sound key and mutes ambient.
    await first.user.click(sound);
    expect(sound).not.toBeChecked();
    expect(window.localStorage.getItem(PREFERENCE_KEYS.backgroundSound)).toBe('0');
    await waitFor(() => expect(audioMocks.stopAmbientSound).toHaveBeenCalled());

    // Haptics toggle is local and independent of sound. Press cues vibrate
    // while it is on; after switching it off, later presses stay silent.
    await first.user.click(haptics);
    expect(haptics).not.toBeChecked();
    expect(window.localStorage.getItem(PREFERENCE_KEYS.haptics)).toBe('0');
    const hapticCalls = vibrate.mock.calls.length;
    await first.user.click(ambient);
    expect(ambient).not.toBeChecked();
    expect(window.localStorage.getItem(PREFERENCE_KEYS.ambientSound)).toBe('0');
    await waitFor(() => expect(audioMocks.stopAmbientSound).toHaveBeenCalled());
    expect(vibrate.mock.calls.length).toBe(hapticCalls);

    // Remount: the device preferences are restored from localStorage.
    first.unmount();
    const second = renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' });
    await openAccountMenu(second.user);
    const restored = screen.getByRole('region', { name: 'Effects' });
    expect(within(restored).queryByRole('group', { name: 'Effects intensity' })).toBeNull();
    expect(within(restored).getByRole('checkbox', { name: 'Sound effects' })).not.toBeChecked();
    expect(within(restored).getByRole('checkbox', { name: 'Ambient sound' })).not.toBeChecked();
    expect(within(restored).getByRole('checkbox', { name: 'Haptics' })).not.toBeChecked();
  });

  it('ignores a stale stored intensity and always uses the rich profile', async () => {
    window.localStorage.setItem('ket-words:effects-intensity', 'calm');
    const { container } = render(
      <PreferencesProvider>
        <SensoryLayer />
        <AmbientParticles variant="home" />
      </PreferencesProvider>,
    );
    await waitFor(() => expect(container.querySelector('.ambient-particles')).not.toBeNull());
    expect(container.querySelector('.ambient-particles')?.getAttribute('data-ambient-count')).toBe(
      '14',
    );
    expect(document.documentElement.getAttribute('data-effects-intensity')).toBeNull();

    act(() => {
      dispatchEffectEvent(
        { type: 'combo.milestone', combo: 30, tone: 'units' },
        { soundEffects: false, haptics: false },
      );
    });
    const combo = container.querySelector('.sensory-effect--combo') as HTMLElement;
    expect(combo).not.toHaveClass('is-static');
    expect(combo.querySelectorAll('.sensory-particle')).toHaveLength(34);
    expect(container.querySelector('.sensory-effect')?.textContent).toBe('');
  });

  it('defaults haptics off on devices without vibration and says so', async () => {
    const { user } = setup('/', { user: makeUser() });
    await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' });
    await openAccountMenu(user);
    const section = screen.getByRole('region', { name: 'Effects' });
    expect(within(section).getByRole('checkbox', { name: 'Haptics' })).not.toBeChecked();
    expect(section).toHaveTextContent('This device does not support vibration');
    expect(window.localStorage.getItem(PREFERENCE_KEYS.haptics)).toBe('0');
  });

  it('pauses the ambient loop while the tab is hidden and resumes it when visible', async () => {
    window.localStorage.setItem(PREFERENCE_KEYS.ambientSound, '1');
    setup('/', { user: makeUser() });
    await screen.findByRole('heading', { level: 1, name: 'Test your KET words.' });
    await waitFor(() => expect(audioMocks.startAmbientSound).toHaveBeenCalled());

    setVisibility('hidden');
    await waitFor(() => expect(audioMocks.pauseAmbientSound).toHaveBeenCalled());

    const startsBefore = audioMocks.startAmbientSound.mock.calls.length;
    setVisibility('visible');
    await waitFor(() =>
      expect(audioMocks.startAmbientSound.mock.calls.length).toBeGreaterThan(startsBefore),
    );
  });
});

describe('Effects in the quiz', () => {
  it('plays one feedback moment per answer; Sound effects mutes only sounds and leaves pronunciation/haptics independent', async () => {
    const vibrate = stubVibrate();
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10&shuffle=0', {
      user: makeUser({ autoPlayAudio: true }),
    });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    await waitFor(() => expect(speechMocks.speakWord).toHaveBeenCalledTimes(1));
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const entryAt = (index: number) => getGeneratedEntry(session.entryIds[index] ?? '');

    const soundToggle = screen.getByRole('checkbox', { name: 'Sound effects' });
    expect(soundToggle).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Auto-play word audio' })).toBeChecked();

    await user.click(correctOptionFor(entryAt(0)));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(audioMocks.playSuccessChime).toHaveBeenCalledTimes(1);
    expect(audioMocks.playSoftCorrect).not.toHaveBeenCalled();
    expect(vibrate).toHaveBeenCalledWith(16);

    // Routine answers no longer throw a particle burst; the persistent
    // feedback card and option state carry the visual confirmation.
    expect(document.querySelector('.sensory-effect--correct')).toBeNull();
    const layer = document.querySelector('.sensory-layer') as HTMLElement | null;
    if (layer) {
      expect(layer).toHaveAttribute('aria-hidden', 'true');
      expect(layer.querySelectorAll('button, a, input, [tabindex]')).toHaveLength(0);
      expect(layer.textContent).toBe('');
    }

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Question 2 of 10')).toBeInTheDocument();
    await waitFor(() => expect(speechMocks.speakWord).toHaveBeenCalledTimes(2));

    // Mute feedback sounds from the quiz toolbar (the same backgroundSound key).
    await user.click(screen.getByRole('checkbox', { name: 'Sound effects' }));
    const mutedToggle = screen.getByRole('checkbox', { name: 'Sound effects' });
    expect(mutedToggle).not.toBeChecked();
    expect(window.localStorage.getItem(PREFERENCE_KEYS.backgroundSound)).toBe('0');

    // Let the per-event cooldown from the first answer expire before answering again.
    await new Promise((resolve) => setTimeout(resolve, 160));
    const chimesBefore = audioMocks.playSuccessChime.mock.calls.length;
    await user.click(correctOptionFor(entryAt(1)));
    expect(await screen.findByText('Correct!')).toBeInTheDocument();
    expect(audioMocks.playSuccessChime).toHaveBeenCalledTimes(chimesBefore);
    // Haptics are a separate preference, so the correct pulse still fires.
    const correctPulses = vibrate.mock.calls.filter(([pattern]) => pattern === 16).length;
    expect(correctPulses).toBeGreaterThanOrEqual(2);
    // Word pronunciation (auto-play) still runs while sounds are muted.
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(speechMocks.speakWord).toHaveBeenCalledTimes(3));
  });

  it('fires one tiered combo arpeggio/applause and a richer combo overlay at the 10-answer milestone', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10&shuffle=0', {
      user: makeUser(),
    });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const entryAt = (index: number) => getGeneratedEntry(session.entryIds[index] ?? '');

    for (let index = 0; index < 10; index += 1) {
      await user.click(correctOptionFor(entryAt(index)));
      await waitFor(() => expect(document.querySelector('.feedback')).toHaveTextContent('Correct!'));
      if (index < 9) {
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(await screen.findByText(`Question ${index + 2} of 10`)).toBeInTheDocument();
      }
    }

    expect(await screen.findByText('10 in a row!')).toBeInTheDocument();
    expect(audioMocks.playComboApplause).toHaveBeenCalledTimes(1);
    expect(audioMocks.playComboArpeggio).toHaveBeenCalledTimes(1);
    expect(audioMocks.playComboArpeggio).toHaveBeenCalledWith(10);
    const celebration = document.querySelector('.combo-celebration') as HTMLElement;
    expect(celebration).toHaveAttribute('data-combo-tier', '10');
    expect(celebration.querySelectorAll('.combo-petal')).toHaveLength(14);
    const overlay = document.querySelector('.sensory-effect--combo') as HTMLElement;
    expect(overlay).toHaveAttribute('data-effect-tier', '10');
    expect(overlay.querySelectorAll('.sensory-particle').length).toBe(18);
  });

  it('celebrates results by performance once when a round finishes', async () => {
    const { api, user } = setup('/test/units/unit-01/en-zh?count=10&shuffle=0', {
      user: makeUser(),
    });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();
    const session = api.sessions[0];
    if (!session) throw new Error('session missing');
    const entryAt = (index: number) => getGeneratedEntry(session.entryIds[index] ?? '');

    for (let index = 0; index < 10; index += 1) {
      const last = index === 9;
      await user.click(last ? wrongOptionFor(entryAt(index)) : correctOptionFor(entryAt(index)));
      await waitFor(() =>
        expect(document.querySelector('.feedback')).toHaveTextContent(
          last ? 'Not quite.' : 'Correct!',
        ),
      );
      if (!last) {
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(await screen.findByText(`Question ${index + 2} of 10`)).toBeInTheDocument();
      }
    }

    // The wrong last answer opens Review Words before the official results.
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Review Words')).toBeInTheDocument();
    await user.click(correctOptionFor(entryAt(9)));
    await waitFor(() => expect(document.querySelector('.feedback')).toHaveTextContent('Correct!'));
    await user.click(screen.getByRole('button', { name: 'Next' }));

    // 9 of 10 = 90% official → the "great" tier; the review answer is not scored.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Outstanding work!' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(audioMocks.playResultsFanfare).toHaveBeenCalledWith('great'));
    expect(audioMocks.playResultsFanfare).toHaveBeenCalledTimes(1);
    const overlay = document.querySelector('.sensory-effect--results') as HTMLElement;
    expect(overlay).not.toBeNull();
    expect(overlay).toHaveAttribute('data-effect-tier', 'great');
    const particles = overlay.querySelectorAll('.sensory-particle').length;
    expect(particles).toBeGreaterThan(0);
    expect(particles).toBeLessThanOrEqual(MAX_PARTICLES);
  });
});

describe('Visual layer DOM and accessibility', () => {
  it('renders a pointer-events-free decorative layer with capped particles and no interactive content', () => {
    const { container } = render(<SensoryLayer />);
    act(() => {
      dispatchEffectEvent(
        { type: 'answer.correct', tone: 'units' },
        { soundEffects: false, haptics: false },
      );
    });
    expect(container.querySelector('.sensory-effect--correct')).toBeNull();

    act(() => {
      dispatchEffectEvent(
        { type: 'combo.milestone', combo: 10, tone: 'units' },
        { soundEffects: false, haptics: false },
      );
    });
    expect(container.querySelectorAll('.sensory-layer')).toHaveLength(1);
    const layer = container.querySelector('.sensory-layer') as HTMLElement;
    expect(layer).toHaveAttribute('aria-hidden', 'true');
    expect(layer.textContent).toBe('');
    const effect = layer.querySelector('.sensory-effect--combo') as HTMLElement;
    expect(effect).toHaveClass('bank-tone--units');
    expect(effect.querySelectorAll('.sensory-particle')).toHaveLength(18);
    expect(layer.querySelectorAll('.sensory-particle').length).toBeLessThanOrEqual(MAX_PARTICLES);
    expect(layer.querySelectorAll('button, a, input, select, [tabindex]')).toHaveLength(0);
  });

  it('renders a static reduced variant under prefers-reduced-motion', () => {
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
    render(<SensoryLayer />);
    act(() => {
      dispatchEffectEvent(
        { type: 'answer.correct' },
        { soundEffects: false, haptics: false },
      );
      dispatchEffectEvent(
        { type: 'ui.tick' },
        { soundEffects: false, haptics: false },
      );
      dispatchEffectEvent(
        { type: 'combo.milestone', combo: 10 },
        { soundEffects: false, haptics: false },
      );
    });
    const effect = document.querySelector('.sensory-effect--combo') as HTMLElement;
    expect(effect).toHaveClass('is-static');
    expect(effect.querySelectorAll('.sensory-particle')).toHaveLength(8);
    // The press ripple is motion-only and is not rendered at all under reduced motion.
    expect(document.querySelector('.sensory-effect--press')).toBeNull();
    expect(document.querySelector('.sensory-effect--correct')).toBeNull();
  });

  it('shows the rich ambient Home/library layer, pauses it while hidden and keeps it decorative', async () => {
    const { container } = render(
      <PreferencesProvider>
        <AmbientParticles variant="home" />
      </PreferencesProvider>,
    );
    await waitFor(() => expect(container.querySelector('.ambient-particles')).not.toBeNull());
    const layer = container.querySelector('.ambient-particles') as HTMLElement;
    expect(layer).toHaveAttribute('aria-hidden', 'true');
    expect(layer.getAttribute('data-ambient-count')).toBe('14');
    expect(layer.querySelectorAll('.ambient-particle').length).toBeLessThanOrEqual(
      MAX_AMBIENT_PARTICLES,
    );
    expect(layer.querySelectorAll('button, a, input, [tabindex]')).toHaveLength(0);

    setVisibility('hidden');
    expect(container.querySelector('.ambient-particles')).toHaveClass('is-paused');

    setVisibility('visible');
    expect(container.querySelector('.ambient-particles')).not.toHaveClass('is-paused');
  });
});

describe('One-time full-bloom reveal and progress-chart draw', () => {
  it('reveals a newly all-learned group once per device and remembers it', async () => {
    const group = GENERATED_VOCAB.units.groups[0];
    if (!group) throw new Error('group missing');
    const groupEntries = GENERATED_VOCAB.units.entries.filter(
      (entry) => entry.groupId === group.id,
    );
    const entries = Object.fromEntries(
      groupEntries.map((entry) => [entry.id, progressEntry(4, 4, 0, 2)]),
    );

    const first = setup('/units', { user: makeUser(), entries });
    await screen.findByRole('heading', { level: 1, name: 'Unit Words' });
    await waitFor(() => expect(audioMocks.playFullBloomBell).toHaveBeenCalledTimes(1));
    expect(audioMocks.playFullBloomBell).toHaveBeenCalledWith();
    const overlay = document.querySelector('.sensory-effect--full-bloom');
    expect(overlay).not.toBeNull();
    const seen = JSON.parse(
      window.localStorage.getItem('ket-words:full-bloom-seen') ?? '[]',
    ) as string[];
    expect(seen).toContain(`units:${group.id}`);

    // Returning to the library does not replay the persistent full-bloom reveal.
    first.unmount();
    renderApp('/units');
    await screen.findByRole('heading', { level: 1, name: 'Unit Words' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(audioMocks.playFullBloomBell).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.sensory-effect--full-bloom')).toBeNull();
    // The persistent group-card backdrop/indicator is still there (unchanged).
    expect(document.querySelectorAll('.group-card-wrap.is-full-bloom').length).toBeGreaterThan(0);
  });

  it('draws the 30-day progress chart once on first render', async () => {
    setup('/progress', { user: makeUser() });
    await screen.findByRole('heading', { level: 1, name: 'Progress' });
    const svg = document.querySelector('.daily-chart__svg') as HTMLElement;
    expect(svg).toHaveClass('is-drawing');
    expect(svg).toHaveAttribute('data-drawing', 'true');
    await waitFor(() => expect(svg).not.toHaveClass('is-drawing'), { timeout: 3000 });
    expect(svg).toHaveAttribute('data-drawing', 'false');
  });

  it('skips the progress-chart draw under prefers-reduced-motion', async () => {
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
    setup('/progress', { user: makeUser() });
    await screen.findByRole('heading', { level: 1, name: 'Progress' });
    const svg = document.querySelector('.daily-chart__svg') as HTMLElement;
    expect(svg).not.toHaveClass('is-drawing');
    expect(svg).toHaveAttribute('data-drawing', 'false');
  });
});