import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../src/App';
import { AuthProvider } from '../../src/context/AuthContext';
import { PreferencesProvider } from '../../src/context/PreferencesContext';
import { GENERATED_VOCAB } from '../../src/data/generated';
import { I18nProvider } from '../../src/i18n/I18nContext';
import {
  MockApi,
  makeUser,
  progressEntry,
  type MockApiOptions,
} from '../../src/test/mockApi';

/**
 * Independent QA checks for the v7 UI phase (t26/t27):
 *   UI-14  one-line phone quiz toolbar, icon-only Settings/Exit, progress order
 *   UI-15  FULL LIST language switches + per-entry reveal/re-hide
 *   UI-16  library Quick Test header button + dedicated setup page
 *
 * These tests render the real app with the shared in-memory MockApi and only
 * exercise jsdom behaviour. CSS/layout claims that jsdom cannot measure are
 * pinned by t26-static.test.ts; anything that needs a real phone viewport is
 * listed as a residual device check in qa/reports/t26-mobile-full-list-quick-test.md.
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

// v8's EffectsHost imports the audio namespace dynamically and calls these
// guards, so a complete mock is needed even in tests that only assert on v7 UI.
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

beforeEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.classList.remove('quiz-route');
  speechMocks.speakWord.mockClear();
  speechMocks.primeSpeech.mockClear();
  speechMocks.canSpeak.mockReturnValue(true);
  audioMocks.unlockAudio.mockClear();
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

/** True when `after` follows `before` in document order. */
function follows(before: Element, after: Element): boolean {
  return Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe('UI-14 phone quiz toolbar contract', () => {
  it('[UI-14] keeps scope, mode, icon-only Settings/Exit and the secondary controls in order', async () => {
    const { user } = renderApp('/test/units/unit-01/en-zh?count=10', { user: makeUser() });
    expect(await screen.findByText('Question 1 of 10')).toBeInTheDocument();

    // The route-level scrollbar fallback is applied for /test/... and the
    // effect cleans it up when the quiz route unmounts.
    expect(document.documentElement).toHaveClass('quiz-route');

    const toolbar = screen.getByRole('navigation', { name: 'Test controls' });
    const toggle = within(toolbar).getByRole('button', { name: 'Settings' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-label', 'Settings');
    expect(toggle).toHaveAttribute('title', 'Show or hide test settings');
    expect(toggle).toHaveClass('quiz-settings-toggle');
    const controlsId = toggle.getAttribute('aria-controls');
    expect(controlsId).toBeTruthy();
    const panel = document.getElementById(controlsId as string) as HTMLElement;
    expect(panel).toHaveClass('quiz-toolbar__settings');
    expect(panel).not.toHaveClass('is-open');

    // The text/chevron spans stay in the DOM for desktop; the mobile stylesheet
    // is what hides them (t26-static.test.ts). The accessible name survives.
    expect(toggle.querySelector('.quiz-settings-toggle__text')).toHaveTextContent('Settings');
    expect(toggle.querySelector('.quiz-settings-toggle__chevron')).not.toBeNull();

    // Scope and mode labels precede the controls.
    const labels = [...toolbar.querySelectorAll(':scope > .toolbar-label')];
    expect(labels.map((label) => label.textContent)).toEqual(['Unit 01', 'Meaning match']);
    expect(follows(labels[1] as Element, toggle)).toBe(true);

    const exit = within(toolbar).getByRole('link', {
      name: 'Exit test and return to Unit 01',
    });
    expect(exit).toHaveAttribute('href', '/units/unit-01');
    expect(exit).toHaveAttribute('title', 'Exit test and return to Unit 01');
    expect(exit).toHaveClass('quiz-toolbar__exit');
    expect(exit.querySelector('.quiz-toolbar__exit-label')).toHaveTextContent('Exit');
    const exitIcon = exit.querySelector('svg');
    expect(exitIcon).not.toBeNull();
    expect(exitIcon).toHaveAttribute('aria-hidden', 'true');
    // Settings panel and Exit come after the two labels, with the panel before Exit.
    expect(follows(toggle, panel)).toBe(true);
    expect(follows(panel, exit)).toBe(true);

    // Every secondary control lives inside the collapsible panel.
    expect(within(panel).getByRole('button', { name: 'Play pronunciation' })).toBeInTheDocument();
    expect(within(panel).getByRole('checkbox', { name: 'Auto-play word audio' })).toBeInTheDocument();
    expect(within(panel).getByRole('checkbox', { name: 'Sound effects' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Switch to light mode' })).toBeInTheDocument();
    expect(within(panel).getByRole('group', { name: 'Language' })).toBeInTheDocument();

    // Keyboard operation: focus stays on the toggle and Enter/Space both flip it.
    toggle.focus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panel).toHaveClass('is-open');
    expect(panel.contains(screen.getByRole('checkbox', { name: 'Auto-play word audio' }))).toBe(
      true,
    );
    await user.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(panel).not.toHaveClass('is-open');

    // Progress above the prompt, Question N of N below the answers, before nav.
    const stage = document.querySelector('.quiz-stage') as HTMLElement;
    const progress = stage.querySelector('.quiz-progress-wrap') as HTMLElement;
    const prompt = stage.querySelector('.prompt-row') as HTMLElement;
    const answers = stage.querySelector('.answers') as HTMLElement;
    const counter = stage.querySelector('.question-mark') as HTMLElement;
    const nav = stage.querySelector('.quiz-nav') as HTMLElement;
    expect(progress).not.toBeNull();
    expect(prompt).not.toBeNull();
    expect(answers).not.toBeNull();
    expect(counter).not.toBeNull();
    expect(nav).not.toBeNull();
    expect(follows(progress, prompt)).toBe(true);
    expect(follows(prompt, answers)).toBe(true);
    expect(follows(answers, counter)).toBe(true);
    expect(follows(counter, nav)).toBe(true);
    expect(counter).toHaveTextContent('Question 1 of 10');
    expect(
      within(progress).getByRole('progressbar', { name: 'Round progress' }),
    ).toHaveAttribute('aria-valuenow', '1');

    // Leaving the quiz removes the route-level scrollbar class.
    await user.click(exit);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Unit 01' }),
    ).toBeInTheDocument();
    expect(document.documentElement).not.toHaveClass('quiz-route');
  });
});

describe('UI-15 FULL LIST language switches and reveal', () => {
  it('[UI-15] hides and reveals English/中文 independently, including audio, POS and status', async () => {
    const entries = GENERATED_VOCAB.topics.entries.filter((entry) => entry.groupId === 'topic-14');
    expect(entries.length).toBeGreaterThan(1);
    const first = entries[0]!;
    const second = entries[1]!;
    expect(first.pos.length).toBeGreaterThan(0);

    const { user } = renderApp('/topics/topic-14', {
      user: makeUser(),
      entries: { [first.id]: progressEntry(3, 2, 1, 2) },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Learning a Language' }),
    ).toBeInTheDocument();

    const list = document.querySelector('.entry-list') as HTMLElement;
    const rows = () => within(list).getAllByRole('listitem');
    const visibility = () =>
      screen.getByRole('group', { name: 'Show or hide English and Chinese, including the word type' });
    expect(rows()).toHaveLength(entries.length);

    // DOM order stays [word] [gloss] [status]; the mobile swap is CSS-only.
    expect(rows()[0]!.children[0]).toHaveClass('entry-row__word');
    expect(rows()[0]!.children[1]).toHaveClass('gloss', 'entry-row__gloss');
    expect(rows()[0]!.children[2]).toHaveClass('entry-row__status');

    // Both languages are shown by default and expose aria-pressed.
    const enSwitch = within(visibility()).getByRole('button', { name: 'Hide English' });
    const zhSwitch = within(visibility()).getByRole('button', {
      name: 'Hide Chinese and word type',
    });
    expect(enSwitch).toHaveAttribute('aria-pressed', 'true');
    expect(zhSwitch).toHaveAttribute('aria-pressed', 'true');
    expect(enSwitch).toHaveTextContent('En');
    expect(zhSwitch).toHaveTextContent('中文');
    expect(zhSwitch.querySelector('[lang="zh-Hans"]')).not.toBeNull();

    // Default state: term + audio + clue + POS + status + streak all present.
    expect(within(rows()[0]!).getByText(first.term)).toBeInTheDocument();
    expect(
      within(rows()[0]!).getByRole('button', { name: `Listen to ${first.term}` }),
    ).toBeInTheDocument();
    expect(within(rows()[0]!).getByText(first.clue)).toBeInTheDocument();
    expect(within(rows()[0]!).getByText(`${first.pos.join('/')}.`)).toBeInTheDocument();
    expect(within(rows()[0]!).getByText('Learned')).toBeInTheDocument();
    expect(
      within(rows()[0]!).getByRole('img', {
        name: `${first.term}: 2 correct in a row; 2 marks it learned`,
      }),
    ).toBeInTheDocument();

    // Hide English globally: every term and audio button disappears, Chinese
    // stays on, and the streak aria-label no longer leaks the hidden term.
    await user.click(enSwitch);
    expect(
      within(visibility()).getByRole('button', { name: 'Show English' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(
      within(visibility()).getByRole('button', { name: 'Hide Chinese and word type' }),
    ).toHaveAttribute('aria-pressed', 'true');
    for (const row of rows()) {
      expect(row.querySelector('.entry-row__term')).toBeNull();
      expect(row.querySelector('.audio-button')).toBeNull();
    }
    expect(within(rows()[0]!).getByText(first.clue)).toBeInTheDocument();
    expect(within(rows()[0]!).getByText('Learned')).toBeInTheDocument();
    expect(
      within(rows()[0]!).getByRole('img', { name: 'Correct answers in a row: 2 of 2' }),
    ).toBeInTheDocument();

    // Per-entry reveal is keyboard operable and restores only that row's audio.
    const revealEnglish = within(rows()[0]!).getByRole('button', { name: 'Reveal English' });
    expect(revealEnglish).toHaveAttribute('title', 'Show English');
    revealEnglish.focus();
    await user.keyboard('{Enter}');
    expect(within(rows()[0]!).getByText(first.term)).toBeInTheDocument();
    expect(
      within(rows()[0]!).getByRole('button', { name: `Listen to ${first.term}` }),
    ).toBeInTheDocument();
    expect(within(rows()[1]!).queryByText(second.term)).not.toBeInTheDocument();
    expect(rows()[1]!.querySelector('.audio-button')).toBeNull();

    // The revealed term is itself the hide control; Space hides it again.
    const hideRevealed = within(rows()[0]!).getByRole('button', { name: 'Hide English' });
    expect(hideRevealed).toHaveAttribute('title', 'Hide English');
    hideRevealed.focus();
    await user.keyboard(' ');
    expect(within(rows()[0]!).queryByText(first.term)).not.toBeInTheDocument();
    expect(rows()[0]!.querySelector('.audio-button')).toBeNull();

    // Reveal two rows, flip the global switch twice: per-row reveals reset.
    await user.click(within(rows()[0]!).getByRole('button', { name: 'Reveal English' }));
    await user.click(within(rows()[1]!).getByRole('button', { name: 'Reveal English' }));
    expect(within(rows()[1]!).getByText(second.term)).toBeInTheDocument();
    await user.click(within(visibility()).getByRole('button', { name: 'Show English' }));
    for (const row of rows()) expect(row.querySelector('.entry-row__term')).not.toBeNull();
    await user.click(within(visibility()).getByRole('button', { name: 'Hide English' }));
    for (const row of rows()) {
      expect(row.querySelector('.entry-row__term')).toBeNull();
      expect(within(row).getByRole('button', { name: 'Reveal English' })).toBeInTheDocument();
    }
    await user.click(within(visibility()).getByRole('button', { name: 'Show English' }));

    // Hide Chinese: the clue AND the POS/word-type badge disappear; English
    // term/audio and status indicators stay intact.
    await user.click(
      within(visibility()).getByRole('button', { name: 'Hide Chinese and word type' }),
    );
    expect(within(rows()[0]!).queryByText(first.clue)).not.toBeInTheDocument();
    expect(within(rows()[0]!).queryByText(`${first.pos.join('/')}.`)).not.toBeInTheDocument();
    expect(rows()[0]!.querySelector('.pos-badge')).toBeNull();
    for (const row of rows()) expect(row.querySelector('.pos-badge')).toBeNull();
    expect(within(rows()[0]!).getByText(first.term)).toBeInTheDocument();
    expect(
      within(rows()[0]!).getByRole('button', { name: `Listen to ${first.term}` }),
    ).toBeInTheDocument();
    expect(within(rows()[0]!).getByText('Learned')).toBeInTheDocument();
    expect(
      within(visibility()).getByRole('button', { name: 'Hide English' }),
    ).toHaveAttribute('aria-pressed', 'true');

    // Per-row Chinese reveal restores BOTH the clue and the badge for that row
    // only; the next row stays without clue/badge.
    await user.click(
      within(rows()[0]!).getByRole('button', { name: 'Reveal Chinese and word type' }),
    );
    expect(within(rows()[0]!).getByText(first.clue)).toBeInTheDocument();
    expect(within(rows()[0]!).getByText(`${first.pos.join('/')}.`)).toBeInTheDocument();
    expect(rows()[0]!.querySelector('.pos-badge')).not.toBeNull();
    expect(within(rows()[1]!).queryByText(second.clue)).not.toBeInTheDocument();
    expect(rows()[1]!.querySelector('.pos-badge')).toBeNull();

    // Hiding the revealed row removes both the Chinese clue and the badge again.
    await user.click(
      within(rows()[0]!).getByRole('button', { name: 'Hide Chinese and word type' }),
    );
    expect(within(rows()[0]!).queryByText(first.clue)).not.toBeInTheDocument();
    expect(within(rows()[0]!).queryByText(`${first.pos.join('/')}.`)).not.toBeInTheDocument();
    expect(rows()[0]!.querySelector('.pos-badge')).toBeNull();

    // Reveal two rows, then flip the global switch twice: every per-row
    // Chinese reveal resets and all badges/clues are hidden together.
    await user.click(
      within(rows()[0]!).getByRole('button', { name: 'Reveal Chinese and word type' }),
    );
    await user.click(
      within(rows()[1]!).getByRole('button', { name: 'Reveal Chinese and word type' }),
    );
    expect(rows()[1]!.querySelector('.pos-badge')).not.toBeNull();
    await user.click(
      within(visibility()).getByRole('button', { name: 'Show Chinese and word type' }),
    );
    await user.click(
      within(visibility()).getByRole('button', { name: 'Hide Chinese and word type' }),
    );
    for (const row of rows()) {
      expect(row.querySelector('.gloss__clue')).toBeNull();
      expect(row.querySelector('.pos-badge')).toBeNull();
    }
    await user.click(
      within(visibility()).getByRole('button', { name: 'Show Chinese and word type' }),
    );
    for (const row of rows()) expect(row.querySelector('.pos-badge')).not.toBeNull();

    // Search and status filters keep working while English is hidden.
    await user.click(within(visibility()).getByRole('button', { name: 'Hide English' }));
    const search = screen.getByRole('searchbox');
    await user.type(search, first.clue);
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(rows()[0]!).getByText(first.clue)).toBeInTheDocument();
    await user.clear(search);
    expect(within(list).getAllByRole('listitem')).toHaveLength(entries.length);
    const filters = screen.getByRole('group', { name: 'Filter by progress' });
    await user.click(within(filters).getByRole('button', { name: /^Learned/ }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(rows()[0]!).getByText('Learned')).toBeInTheDocument();
    await user.click(within(filters).getByRole('button', { name: /^New/ }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(entries.length - 1);
    await user.click(within(filters).getByRole('button', { name: /^All/ }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(entries.length);
    await user.click(within(visibility()).getByRole('button', { name: 'Show English' }));

    // EN/中文 copy and aria labels follow the global language switch.
    await user.click(screen.getByRole('button', { name: '中文' }));
    const zhVisibility = await screen.findByRole('group', {
      name: '显示或隐藏英文和中文（含词性）',
    });
    expect(
      within(zhVisibility).getByRole('button', { name: '隐藏英文' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(zhVisibility).getByRole('button', { name: '隐藏中文和词性' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(within(zhVisibility).getByText('En')).toBeInTheDocument();
    expect(within(zhVisibility).getByText('中文')).toBeInTheDocument();
  });
});

describe('UI-16 library Quick Test page', () => {
  it('[UI-16] replaces the inline library launcher with a header button for all three libraries', async () => {
    const cases = [
      { path: '/units', bank: 'units', heading: 'Unit Words' },
      { path: '/topics', bank: 'topics', heading: 'Topic Words' },
      { path: '/roots', bank: 'roots', heading: 'Roots & Affixes' },
    ] as const;

    for (const item of cases) {
      const view = renderApp(item.path, { user: makeUser() });
      expect(
        await screen.findByRole('heading', { level: 1, name: item.heading }),
      ).toBeInTheDocument();

      // No whole-library TestLauncher card on the library page.
      expect(document.querySelector('.launcher')).toBeNull();
      expect(
        screen.queryByRole('group', { name: 'Number of questions' }),
      ).not.toBeInTheDocument();

      const quick = screen.getByRole('link', { name: 'Quick test' });
      expect(quick).toHaveAttribute('href', `/quick-test/${item.bank}`);
      expect(quick).toHaveClass('library-header__quick-test');
      expect(quick.querySelector('svg')).not.toBeNull();

      // The button sits inside the library header below the stats facts.
      const header = document.querySelector('.library-header') as HTMLElement;
      expect(header.contains(quick)).toBe(true);
      const facts = within(header).getByRole('list', { name: 'Library facts' });
      expect(follows(facts, quick)).toBe(true);

      await view.user.click(quick);
      expect(
        await screen.findByRole('heading', {
          level: 1,
          name: `Quick test · ${item.heading}`,
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: `Back to ${item.heading}` }),
      ).toHaveAttribute('href', item.path);
      expect(document.documentElement).not.toHaveClass('quiz-route');

      // The setup page reuses TestLauncher with scope "all": 10/20/30/50.
      const launcher = document.querySelector('.launcher') as HTMLElement;
      expect(launcher).not.toBeNull();
      const counts = screen.getByRole('group', { name: 'Number of questions' });
      expect(
        within(counts).getAllByRole('button').map((button) => button.textContent),
      ).toEqual(['10', '20', '30', '50']);
      expect(within(counts).queryByRole('button', { name: 'All' })).not.toBeInTheDocument();
      expect(
        within(launcher).getByRole('link', { name: /Start test/ }),
      ).toHaveAttribute('href', `/test/${item.bank}/all/en-zh?count=10`);
      view.unmount();
    }
  });

  it('[UI-16] changes mode/count/shuffle, starts the whole-library test and exits to the library', async () => {
    const { api, user } = renderApp('/quick-test/topics', { user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Quick test · Topic Words' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Topic Words' })).toHaveAttribute(
      'href',
      '/topics',
    );

    const styles = screen.getByRole('group', { name: 'Question style' });
    await user.click(within(styles).getByRole('button', { name: /^Spelling/ }));
    const counts = screen.getByRole('group', { name: 'Number of questions' });
    const startLink = () =>
      within(document.querySelector('.launcher') as HTMLElement).getByRole('link', {
        name: /Start test/,
      });
    // The two new whole-library counts (R18) build the expected URLs.
    await user.click(within(counts).getByRole('button', { name: '30' }));
    expect(startLink()).toHaveAttribute('href', '/test/topics/all/spelling?count=30');
    await user.click(within(counts).getByRole('button', { name: '50' }));
    expect(startLink()).toHaveAttribute('href', '/test/topics/all/spelling?count=50');

    await user.click(within(counts).getByRole('button', { name: '20' }));
    const shuffle = screen.getByRole('switch', { name: 'Shuffle words' });
    expect(shuffle).toBeChecked();
    await user.click(shuffle);

    const launcher = document.querySelector('.launcher') as HTMLElement;
    const start = within(launcher).getByRole('link', { name: /Start test/ });
    expect(start).toHaveAttribute('href', '/test/topics/all/spelling?count=20&shuffle=0');
    await user.click(start);

    expect(await screen.findByText('Question 1 of 20')).toBeInTheDocument();
    const createCall = api.calls.find(
      (call) => call.method === 'POST' && call.path === '/api/sessions',
    );
    expect(createCall?.body).toMatchObject({
      scopeType: 'library',
      libraryId: 'topics',
      mode: 'spelling',
      plannedCount: 20,
      shuffle: false,
    });
    // The normal Exit link returns to the library, not the setup page.
    expect(
      screen.getByRole('link', { name: 'Exit test and return to Topic Words' }),
    ).toHaveAttribute('href', '/topics');
  });

  it('[UI-16] leaves group pages with their own launcher and 10/20/30/All counts', async () => {
    renderApp('/units/unit-01', { user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Unit 01' }),
    ).toBeInTheDocument();
    const launcher = document.querySelector('.launcher') as HTMLElement;
    expect(launcher).not.toBeNull();
    const counts = screen.getByRole('group', { name: 'Number of questions' });
    expect(within(counts).getAllByRole('button').map((button) => button.textContent)).toEqual([
      '10',
      '20',
      '30',
      'All',
    ]);
    expect(within(launcher).getByRole('link', { name: /Start test/ })).toHaveAttribute(
      'href',
      '/test/units/unit-01/en-zh?count=10',
    );
  });
});
