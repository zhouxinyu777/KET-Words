import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../src/App';
import { AuthProvider } from '../../src/context/AuthContext';
import { PreferencesProvider } from '../../src/context/PreferencesContext';
import { I18nProvider } from '../../src/i18n/I18nContext';
import { en } from '../../src/i18n/en';
import { zh } from '../../src/i18n/zh';
import { GROUP_SESSION_COUNTS, SESSION_COUNTS } from '../../src/lib/modes';
import { MockApi, makeUser, type MockApiOptions } from '../../src/test/mockApi';

/**
 * Independent QA verification for t40/t41 (R18, F1/F3):
 *   F1  the rendered Quick Test hint is accurate in English and Chinese and
 *       the removed "10 or 20" copy cannot render.
 *   F3  the launcher's count buttons come from SESSION_COUNTS (whole-library
 *       10/20/30/50) and GROUP_SESSION_COUNTS + All (group 10/20/30/All), so
 *       the options and the shared constants cannot drift.
 *
 * Real app + jsdom + the in-memory MockApi only. No Playwright/Chromium and no
 * screenshots; layout/real-device checks stay residual in the QA report.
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

const BANKS = ['units', 'topics', 'roots'] as const;

// Only the removed addenda. "10, 20, 30 or 50" is the current hint and must match.
const OLD_EN_HINT = /10 or 20|10\/20 only/;
const OLD_ZH_HINT = /10 或 20|整库测试仅提供 10、20 或 50/;

beforeEach(() => {
  window.localStorage.clear();
  for (const mock of Object.values(audioMocks)) mock.mockClear();
  speechMocks.speakWord.mockClear();
  speechMocks.primeSpeech.mockClear();
  speechMocks.canSpeak.mockReturnValue(true);
});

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

describe('R18/F1/F3 Quick Test hint copy and count options', () => {
  it('pins SESSION_COUNTS and GROUP_SESSION_COUNTS and their rendered hint copy', () => {
    // Shared allow-lists (tariff): whole-library 10/20/30/50; group 10/20/30 + All.
    expect(SESSION_COUNTS).toEqual([10, 20, 30, 50]);
    expect(GROUP_SESSION_COUNTS).toEqual([10, 20, 30]);
    for (const count of GROUP_SESSION_COUNTS) {
      expect(SESSION_COUNTS).toContain(count);
    }

    // Exact current hint values in both catalogs.
    expect(en.launcher.libraryOnlyHint).toBe(
      'Whole-library tests use 10, 20, 30 or 50 questions.',
    );
    expect(zh.launcher.libraryOnlyHint).toBe('整库测试仅提供 10、20、30 或 50 道题。');
    const enCounts = SESSION_COUNTS.map(String);
    const zhCounts = SESSION_COUNTS.map(String);
    expect(enCounts).toEqual(['10', '20', '30', '50']);
    expect(zhCounts).toEqual(['10', '20', '30', '50']);
    // The hint names every allow-listed count and none of the removed 10/20-only copy.
    for (const count of enCounts) {
      expect(en.launcher.libraryOnlyHint).toContain(count);
      expect(zh.launcher.libraryOnlyHint).toContain(count);
    }
    expect(en.launcher.libraryOnlyHint).not.toMatch(/10 or 20/);
    expect(zh.launcher.libraryOnlyHint).not.toMatch(/10 或 20/);
  });

  it('renders 10/20/30/50 buttons and the accurate English hint on every /quick-test/:bank page', async () => {
    for (const bank of BANKS) {
      const view = renderApp(`/quick-test/${bank}`, { user: makeUser() });
      expect(
        await screen.findByRole('heading', {
          level: 1,
          name: en.quickTest.heading(en.banks[bank].title),
        }),
      ).toBeInTheDocument();

      const counts = screen.getByRole('group', { name: 'Number of questions' });
      expect(
        within(counts)
          .getAllByRole('button')
          .map((button) => button.textContent),
        `${bank}: count labels come from SESSION_COUNTS`,
      ).toEqual(SESSION_COUNTS.map(String));
      expect(within(counts).queryByRole('button', { name: 'All' })).toBeNull();

      const hint = within(counts).getByText(en.launcher.libraryOnlyHint);
      expect(hint).toHaveClass('choice-group__hint');
      expect(hint).toHaveTextContent('Whole-library tests use 10, 20, 30 or 50 questions.');
      expect(hint).not.toHaveTextContent(/10 or 20/);
      // The removed stale hint cannot appear anywhere on the rendered page.
      expect(within(counts).queryByText(/10 or 20/)).toBeNull();
      expect(document.body.textContent ?? '').not.toMatch(OLD_EN_HINT);
      expect(document.body.textContent ?? '').not.toContain('10 或 20');

      // Clicking the new 30/50 options builds the whole-library test URLs.
      const launcher = document.querySelector('.launcher') as HTMLElement;
      await view.user.click(within(counts).getByRole('button', { name: '30' }));
      expect(
        within(launcher).getByRole('link', { name: /Start test/ }),
      ).toHaveAttribute('href', `/test/${bank}/all/en-zh?count=30`);
      await view.user.click(within(counts).getByRole('button', { name: '50' }));
      expect(
        within(launcher).getByRole('link', { name: /Start test/ }),
      ).toHaveAttribute('href', `/test/${bank}/all/en-zh?count=50`);
      await view.user.click(within(counts).getByRole('button', { name: '20' }));
      expect(
        within(launcher).getByRole('link', { name: /Start test/ }),
      ).toHaveAttribute('href', `/test/${bank}/all/en-zh?count=20`);
      await view.user.click(within(counts).getByRole('button', { name: '10' }));
      expect(
        within(launcher).getByRole('link', { name: /Start test/ }),
      ).toHaveAttribute('href', `/test/${bank}/all/en-zh?count=10`);
      view.unmount();
    }
  });

  it('renders 10/20/30/50 buttons and the accurate Chinese hint on every /quick-test/:bank page', async () => {
    window.localStorage.setItem('ket-words:language', 'zh');
    for (const bank of BANKS) {
      const view = renderApp(`/quick-test/${bank}`, { user: makeUser() });
      expect(
        await screen.findByRole('heading', {
          level: 1,
          name: zh.quickTest.heading(zh.banks[bank].title),
        }),
      ).toBeInTheDocument();

      const counts = screen.getByRole('group', { name: '题目数量' });
      expect(
        within(counts)
          .getAllByRole('button')
          .map((button) => button.textContent),
        `${bank}: count labels come from SESSION_COUNTS`,
      ).toEqual(SESSION_COUNTS.map(String));
      expect(within(counts).queryByRole('button', { name: '全部' })).toBeNull();

      const hint = within(counts).getByText(zh.launcher.libraryOnlyHint);
      expect(hint).toHaveClass('choice-group__hint');
      expect(hint).toHaveTextContent('整库测试仅提供 10、20、30 或 50 道题。');
      expect(hint).not.toHaveTextContent(/10 或 20/);
      expect(within(counts).queryByText(/10 或 20/)).toBeNull();
      expect(document.body.textContent ?? '').not.toMatch(OLD_ZH_HINT);
      expect(document.body.textContent ?? '').not.toMatch(/10 or 20/);
      view.unmount();
    }
  });

  it('keeps group scopes on GROUP_SESSION_COUNTS + All (10/20/30/All, never 50) and their own URLs', async () => {
    const view = renderApp('/units/unit-01', { user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Unit 01' }),
    ).toBeInTheDocument();

    const counts = screen.getByRole('group', { name: 'Number of questions' });
    expect(
      within(counts)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([...GROUP_SESSION_COUNTS, 'all'].map((value) => (value === 'all' ? 'All' : String(value))));
    expect(within(counts).queryByRole('button', { name: '50' })).toBeNull();
    // The whole-library-only hint must not render for a group scope, and the
    // removed 10/20-only copy must not appear either.
    expect(within(counts).queryByText(en.launcher.libraryOnlyHint)).toBeNull();
    expect(document.body.textContent ?? '').not.toMatch(/10 or 20/);

    const launcher = document.querySelector('.launcher') as HTMLElement;
    const startLink = () =>
      within(launcher).getByRole('link', { name: /Start test/ });
    await view.user.click(within(counts).getByRole('button', { name: '30' }));
    expect(startLink()).toHaveAttribute('href', '/test/units/unit-01/en-zh?count=30');
    await view.user.click(within(counts).getByRole('button', { name: 'All' }));
    expect(startLink()).toHaveAttribute('href', '/test/units/unit-01/en-zh?count=all');
    expect(within(counts).getByText(en.launcher.allHint(58))).toBeInTheDocument();
    await view.user.click(within(counts).getByRole('button', { name: '20' }));
    expect(startLink()).toHaveAttribute('href', '/test/units/unit-01/en-zh?count=20');
    await view.user.click(within(counts).getByRole('button', { name: '10' }));
    expect(startLink()).toHaveAttribute('href', '/test/units/unit-01/en-zh?count=10');
  });
});
