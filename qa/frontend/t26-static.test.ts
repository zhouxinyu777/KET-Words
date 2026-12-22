import { describe, expect, it } from 'vitest';
import css from '../../src/styles.css?raw';
import quiz from '../../src/pages/QuizPage.tsx?raw';
import group from '../../src/pages/GroupPage.tsx?raw';
import bank from '../../src/pages/BankPage.tsx?raw';
import app from '../../src/App.tsx?raw';
import quickTest from '../../src/pages/QuickTestPage.tsx?raw';
import launcher from '../../src/components/TestLauncher.tsx?raw';
import banks from '../../src/lib/banks.ts?raw';
import modes from '../../src/lib/modes.ts?raw';
import en from '../../src/i18n/en.ts?raw';
import zh from '../../src/i18n/zh.ts?raw';
import appTests from '../../src/App.test.tsx?raw';
import styleTests from '../../src/styles.test.ts?raw';

/**
 * Independent QA source/CSS review for the v7 UI phase (t26/t27).
 *
 * jsdom cannot measure a real phone viewport, so the responsive claims are
 * pinned here against the shipped stylesheet and JSX. The rules below are the
 * minimum needed for the approved behaviour; real-device confirmation remains
 * a documented residual check (see the t27 report).
 */

/** Extract the bodies of every block whose header starts with `header`. */
function mediaBodies(source: string, header: string): string[] {
  const bodies: string[] = [];
  let from = 0;
  while (from < source.length) {
    const start = source.indexOf(header, from);
    if (start === -1) break;
    const open = source.indexOf('{', start);
    if (open === -1) break;
    let depth = 0;
    let index = open;
    for (; index < source.length; index += 1) {
      if (source[index] === '{') depth += 1;
      if (source[index] === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    bodies.push(source.slice(open + 1, index));
    from = index + 1;
  }
  return bodies;
}

const mobile = mediaBodies(css, '@media (max-width: 920px)').join('\n');
const tablet = mediaBodies(css, '@media (max-width: 700px)').join('\n');
const smallPhone = mediaBodies(css, '@media (max-width: 560px)').join('\n');

function classBlocks(segment: string, selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...segment.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'g'))].map((match) => match[1]!);
}

function block(segment: string, selector: string): string {
  const blocks = classBlocks(segment, selector);
  expect(blocks.length, `expected a ${selector} rule`).toBeGreaterThan(0);
  return blocks.at(-1)!;
}

describe('UI-14 mobile quiz toolbar CSS (static)', () => {
  it('keeps the collapsed toolbar on one line with truncating labels', () => {
    // A legacy wrap rule may exist earlier; the last mobile .quiz-toolbar rule
    // must win the cascade with nowrap.
    const toolbarBlocks = classBlocks(mobile, '.quiz-toolbar');
    expect(toolbarBlocks.length).toBeGreaterThan(0);
    expect(toolbarBlocks.at(-1)).toMatch(/flex-wrap:\s*nowrap;/);
    const active = block(mobile, '.quiz-toolbar');
    expect(active).toMatch(/position:\s*relative;/);
    expect(active).toMatch(/flex:\s*1 1 auto;/);
    expect(active).toMatch(/min-width:\s*0;/);
    expect(active).toMatch(/max-width:\s*100%;/);

    const label = block(mobile, '.quiz-toolbar .toolbar-label');
    expect(label).toMatch(/flex:\s*0 1 auto;/);
    expect(label).toMatch(/min-width:\s*0;/);
    expect(label).toMatch(/overflow:\s*hidden;/);
    expect(label).toMatch(/text-overflow:\s*ellipsis;/);

    // Controls that must not shrink.
    expect(block(mobile, '.quiz-toolbar > .btn-muted')).toMatch(/flex-shrink:\s*0;/);
    expect(
      classBlocks(css, '.quiz-settings-toggle').some((body) => /flex-shrink:\s*0;/.test(body)),
    ).toBe(true);
  });

  it('makes Settings and Exit icon-only on phones while keeping their labels in the DOM', () => {
    // Desktop: settings toggle hidden, full settings row visible.
    expect(
      classBlocks(css, '.quiz-settings-toggle').some(
        (body) => /display:\s*none;/.test(body) && /flex-shrink:\s*0;/.test(body),
      ),
    ).toBe(true);
    expect(
      classBlocks(css, '.quiz-toolbar__settings').some((body) => /display:\s*flex;/.test(body)),
    ).toBe(true);

    const toggle = block(mobile, '.quiz-settings-toggle');
    expect(toggle).toMatch(/display:\s*inline-flex;/);
    expect(toggle).toMatch(/justify-content:\s*center;/);
    expect(toggle).toMatch(/min-width:\s*36px;/);
    expect(mobile).toMatch(
      /\.quiz-settings-toggle__text,\s*\.quiz-settings-toggle__chevron\s*\{\s*display:\s*none;/,
    );
    expect(block(mobile, '.quiz-toolbar__exit-label')).toMatch(/display:\s*none;/);
    const exit = block(mobile, '.quiz-toolbar .quiz-toolbar__exit');
    expect(exit).toMatch(/min-width:\s*36px;/);
    expect(exit).toMatch(/min-height:\s*36px;/);
    expect(exit).toMatch(/gap:\s*0;/);

    // JSX keeps the text spans (desktop labels) and supplies accessible names.
    expect(quiz).toContain('aria-label={m.quiz.settings}');
    expect(quiz).toContain('title={m.quiz.settingsTitle}');
    expect(quiz).toContain('<span className="quiz-settings-toggle__text">{m.quiz.settings}</span>');
    expect(quiz).toContain('aria-label={m.quiz.exitAria(exitLabel)}');
    expect(quiz).toContain('title={m.quiz.exitAria(exitLabel)}');
    expect(quiz).toContain('<span className="quiz-toolbar__exit-label">{m.quiz.exit}</span>');
    expect(quiz).toMatch(/<LogOut size=\{16\} aria-hidden="true" \/>/);
  });

  it('drops the settings panel below the bar without wrapping it and keeps every control', () => {
    const panel = classBlocks(mobile, '.quiz-toolbar__settings').find((body) =>
      /position:\s*absolute;/.test(body),
    );
    expect(panel).toBeTruthy();
    expect(panel).toMatch(/position:\s*absolute;/);
    expect(panel).toMatch(/top:\s*calc\(100% \+ 6px\);/);
    expect(panel).toMatch(/right:\s*0;/);
    expect(panel).toMatch(/left:\s*0;/);
    expect(panel).toMatch(/z-index:\s*40;/);
    expect(panel).toMatch(/display:\s*none;/);
    expect(block(mobile, '.quiz-toolbar__settings.is-open')).toMatch(/display:\s*flex;/);
    expect(block(css, '.quiz-settings-toggle svg.is-open')).toMatch(/transform:\s*rotate\(180deg\);/);

    // The panel is the last child before the Exit link and holds all secondary
    // controls; scope/mode stay outside it.
    const panelStart = quiz.indexOf('className={`quiz-toolbar__settings');
    const panelEnd = quiz.indexOf('className="btn-muted quiz-toolbar__exit"');
    expect(panelStart).toBeGreaterThan(0);
    expect(panelEnd).toBeGreaterThan(panelStart);
    const panelJsx = quiz.slice(panelStart, panelEnd);
    expect(panelJsx).toContain('<AudioButton');
    expect(panelJsx).toContain('m.quiz.autoPlayAria');
    // v8 renamed "Background sounds" to the clearer "Sound effects" while keeping
    // the same backgroundSound preference and quiz-toolbar placement.
    expect(panelJsx).toContain('m.quiz.soundEffectsAria');
    expect(panelJsx).toContain('<ThemeToggle plain />');
    expect(panelJsx).toContain('<LanguageToggle />');
    const beforePanel = quiz.slice(quiz.indexOf('<nav className="toolbar quiz-toolbar"'), panelStart);
    expect(beforePanel).toContain('{scopeLabel}');
    expect(beforePanel).toContain('{toolbarLabel}');
    expect(beforePanel).not.toContain('AudioButton');
  });

  it('hides the phone scrollbar through :has and the route class without disabling scrolling', () => {
    expect(block(mobile, '.quiz-main')).toMatch(/scrollbar-width:\s*none;/);
    expect(mobile).toMatch(/\.quiz-main::-webkit-scrollbar\s*\{\s*display:\s*none;/);
    expect(block(mobile, 'html:has(.quiz-main)')).toMatch(/scrollbar-width:\s*none;/);
    expect(block(mobile, 'html:has(.quiz-main)')).toMatch(/-ms-overflow-style:\s*none;/);
    expect(mobile).toMatch(/html:has\(\.quiz-main\)::-webkit-scrollbar\s*\{\s*display:\s*none;/);
    expect(block(mobile, 'html.quiz-route')).toMatch(/scrollbar-width:\s*none;/);
    expect(block(mobile, 'html.quiz-route')).toMatch(/-ms-overflow-style:\s*none;/);
    expect(mobile).toMatch(/html\.quiz-route::-webkit-scrollbar\s*\{\s*display:\s*none;/);

    // No .quiz-main rule may turn scrolling off.
    for (const body of [...classBlocks(css, '.quiz-main'), ...classBlocks(mobile, '.quiz-main')]) {
      expect(body).not.toMatch(/overflow(?:-[xy])?\s*:\s*hidden/);
    }

    // App applies the route-level fallback while a /test/... route is mounted.
    expect(app).toContain("const isQuiz = pathname.startsWith('/test/');");
    expect(app).toContain("root.classList.toggle('quiz-route', isQuiz);");
    expect(app).toContain("root.classList.remove('quiz-route');");
    expect(app).toContain('<QuizRouteClass />');
  });

  it('keeps the compact phone spacing and the progress/counter order', () => {
    expect(block(mobile, '.quiz-stage')).toMatch(/padding:\s*6px 0 10px;/);
    expect(block(mobile, '.prompt-word')).toMatch(/margin:\s*0;/);
    expect(block(mobile, '.prompt-gloss-block')).toMatch(/margin:\s*0;/);
    expect(block(mobile, '.prompt-row')).toMatch(/gap:\s*10px;/);
    expect(block(mobile, '.answers')).toMatch(/gap:\s*10px;/);
    expect(block(mobile, '.answers')).toMatch(/margin-top:\s*14px;/);
    expect(block(mobile, '.quiz-progress-wrap')).toMatch(/margin:\s*0 0 14px;/);
    expect(block(smallPhone, '.prompt-word')).toMatch(/margin:\s*0;/);
    expect(block(smallPhone, '.quiz-toolbar .toolbar-divider')).toMatch(/display:\s*none;/);

    // Source order: progress → prompt → answers → question counter → nav.
    const start = quiz.indexOf('className="quiz-progress-wrap"');
    const prompt = quiz.indexOf('className="prompt-row"');
    const answers = quiz.indexOf('className="answers"');
    const counter = quiz.indexOf('className="question-mark"');
    const nav = quiz.indexOf('className="quiz-nav"');
    expect(start).toBeGreaterThan(0);
    expect(prompt).toBeGreaterThan(start);
    expect(answers).toBeGreaterThan(prompt);
    expect(counter).toBeGreaterThan(answers);
    expect(nav).toBeGreaterThan(counter);
    // Both the 3-option and spelling paths keep the counter after their inputs.
    const spelling = quiz.indexOf('className="spelling-form"');
    expect(spelling).toBeGreaterThan(0);
    expect(counter).toBeGreaterThan(spelling);
  });
});

describe('UI-15 FULL LIST language visibility CSS and source (static)', () => {
  it('swaps the gloss and status slots on phones while desktop keeps three columns', () => {
    const desktop = classBlocks(css, '.entry-row');
    expect(
      desktop.some((body) =>
        /grid-template-columns:\s*minmax\(160px, 1\.1fr\) minmax\(0, 1\.55fr\) auto;/.test(body),
      ),
    ).toBe(true);
    expect(classBlocks(css, '.entry-row__word').some((body) => /display:\s*flex;/.test(body))).toBe(
      true,
    );
    expect(
      classBlocks(css, '.entry-row__status').some((body) => /flex-direction:\s*column;/.test(body)),
    ).toBe(true);

    const row = block(tablet, '.entry-row');
    expect(row).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) minmax\(0, 1\.2fr\);/);
    expect(block(tablet, '.entry-row__word')).toMatch(/grid-column:\s*1;/);
    expect(block(tablet, '.entry-row__word')).toMatch(/grid-row:\s*1;/);
    const gloss = block(tablet, '.entry-row__gloss');
    expect(gloss).toMatch(/grid-column:\s*2;/);
    expect(gloss).toMatch(/grid-row:\s*1;/);
    expect(gloss).toMatch(/justify-self:\s*end;/);
    const status = block(tablet, '.entry-row__status');
    expect(status).toMatch(/grid-row:\s*2;/);
    expect(status).toMatch(/grid-column:\s*1 \/ -1;/);
    expect(status).toMatch(/flex-direction:\s*row;/);
    // The old stacked gloss row is gone.
    expect(tablet).not.toMatch(/\.entry-row__gloss\s*\{[^}]*grid-column:\s*1 \/ -1;/);
  });

  it('styles the En / 中文 switches, per-entry reveal controls and focus states', () => {
    expect(css).toMatch(/\.entry-visibility\s*\{/);
    expect(css).toMatch(/\.entry-visibility__toggle\s*\{/);
    expect(css).toMatch(/\.entry-visibility__toggle\[aria-pressed='true'\]\s*\{/);
    expect(css).toMatch(/\.entry-reveal\s*\{/);
    expect(css).toMatch(/\.entry-row__term--revealed\s*\{/);
    expect(css).toMatch(/\.entry-row__clue--revealed\s*\{/);
    expect(css).toMatch(/\.entry-visibility__toggle:focus-visible\s*\{/);
    expect(css).toMatch(
      /\.entry-reveal:focus-visible,\s*\.entry-row__term--revealed:focus-visible,\s*\.entry-row__clue--revealed:focus-visible\s*\{/,
    );
  });

  it('keeps the two languages independent and per-entry reveals resettable', () => {
    // Defaults: both shown, per-row sets empty.
    expect(group).toContain('const [showEnglish, setShowEnglish] = useState(true);');
    expect(group).toContain('const [showChinese, setShowChinese] = useState(true);');
    expect(group).toMatch(/const \[revealedEnglish, setRevealedEnglish\] = useState<ReadonlySet<string>>/);
    expect(group).toMatch(/const \[revealedChinese, setRevealedChinese\] = useState<ReadonlySet<string>>/);
    expect(group).toContain('const englishVisible = showEnglish || englishRevealed;');
    expect(group).toContain('const chineseVisible = showChinese || chineseRevealed;');

    // Global switches are aria-pressed buttons labelled by state.
    expect(group).toContain('role="group"');
    expect(group).toContain('aria-label={m.groupPage.visibilityAria}');
    expect(group).toContain('aria-pressed={showEnglish}');
    expect(group).toContain('aria-pressed={showChinese}');
    expect(group).toContain('aria-label={showEnglish ? m.groupPage.hideEnglish : m.groupPage.showEnglish}');
    expect(group).toContain('aria-label={showChinese ? m.groupPage.hideChinese : m.groupPage.showChinese}');
    expect(group).toContain('title={showEnglish ? m.groupPage.hideEnglish : m.groupPage.showEnglish}');
    expect(group).toContain('title={showChinese ? m.groupPage.hideChinese : m.groupPage.showChinese}');
    expect(group).toContain('<span>En</span>');
    expect(group).toContain('<span lang="zh-Hans">中文</span>');

    // Global toggles reset the matching per-row reveal set.
    expect(group).toContain('setRevealedEnglish(new Set());');
    expect(group).toContain('setRevealedChinese(new Set());');

    // Per-entry toggles add/remove only that entry id.
    const toggleEnglish = group.slice(
      group.indexOf('function toggleEntryEnglish'),
      group.indexOf('function toggleEntryChinese'),
    );
    expect(toggleEnglish).toContain('if (next.has(entryId)) next.delete(entryId);');
    expect(toggleEnglish).toContain('else next.add(entryId);');
    const toggleChinese = group.slice(group.indexOf('function toggleEntryChinese'));
    expect(toggleChinese).toContain('if (next.has(entryId)) next.delete(entryId);');
    expect(toggleChinese).toContain('else next.add(entryId);');
  });

  it('hides audio with English, hides POS with Chinese, and uses keyboard buttons', () => {
    // Audio lives inside the englishVisible branch. The POS/word-type badge is
    // gated by chineseVisible together with the clue, so hiding Chinese hides
    // both; per-row reveals render the same branch for both.
    const englishBranch = group.indexOf('englishVisible ? (');
    const audio = group.indexOf('<AudioButton');
    const glossStart = group.indexOf('className="gloss entry-row__gloss"');
    const pos = group.indexOf('{chineseVisible && entry.pos.length > 0 && (');
    const chineseBranch = group.indexOf('chineseVisible ? (');
    expect(englishBranch).toBeGreaterThan(0);
    expect(audio).toBeGreaterThan(englishBranch);
    expect(glossStart).toBeGreaterThan(audio);
    expect(pos).toBeGreaterThan(glossStart);
    expect(chineseBranch).toBeGreaterThan(pos);
    expect(group).toContain("{entry.bank !== 'roots' && (");
    // The badge must no longer be rendered unconditionally.
    expect(group).not.toContain('{entry.pos.length > 0 && (');

    // Hidden fields are clickable buttons with reveal labels; revealed fields
    // stay buttons that hide again.
    expect(group).toContain('className="entry-reveal entry-reveal--english"');
    expect(group).toContain('className="entry-reveal entry-reveal--chinese"');
    expect(group).toContain('aria-label={m.groupPage.revealEnglish}');
    expect(group).toContain('aria-label={m.groupPage.revealChinese}');
    expect(group).toContain('aria-label={m.groupPage.hideEnglish}');
    expect(group).toContain('aria-label={m.groupPage.hideChinese}');
    expect(group).toContain('className="entry-row__term entry-row__term--revealed"');
    expect(group).toContain('className="gloss__clue entry-row__clue--revealed"');
    const entryRow = group.slice(group.indexOf('function EntryRow'), group.indexOf('export function GroupPage'));
    expect((entryRow.match(/<button/g) ?? []).length).toBeGreaterThanOrEqual(4);
    for (const match of entryRow.matchAll(/<button([^>]*)>/g)) {
      expect(match[1]).toMatch(/type="button"/);
    }
  });

  it('preserves search, status filters, status flags and streak pips', () => {
    expect(group).toContain("const [query, setQuery] = useState('');");
    expect(group).toContain("const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');");
    expect(group).toContain("if (statusFilter !== 'all' && status !== statusFilter) return false;");
    expect(group).toContain("entry.term.toLowerCase().includes(normalizedQuery)");
    expect(group).toContain("entry.clue.toLowerCase().includes(normalizedQuery)");
    expect(group).toContain('<StatusPill status={status} />');
    expect(group).toContain('<StreakPips streak={streak} label={pipsLabel} />');
    expect(group).toContain('const pipsLabel = englishVisible');
    // The test suite independently covers search/filter while English is hidden.
    expect(appTests).toContain(
      "it('switches English and Chinese visibility independently in the FULL LIST'",
    );
    expect(appTests).toContain("within(visibility()).getByRole('button', { name: 'Hide English' })");
    expect(styleTests).toContain("it('swaps gloss and status on phones while desktop keeps three columns'");
  });

  it('ships EN and 中文 copy for every visibility label, including the word-type wording', () => {
    for (const key of [
      'visibilityAria:',
      'hideEnglish:',
      'showEnglish:',
      'hideChinese:',
      'showChinese:',
      'revealEnglish:',
      'revealChinese:',
    ]) {
      expect(en, `en.ts missing ${key}`).toContain(key);
      expect(zh, `zh.ts missing ${key}`).toContain(key);
    }
    expect(en).toContain("visibilityAria: 'Show or hide English and Chinese, including the word type'");
    expect(en).toContain("hideEnglish: 'Hide English'");
    expect(en).toContain("hideChinese: 'Hide Chinese and word type'");
    expect(en).toContain("showChinese: 'Show Chinese and word type'");
    expect(en).toContain("revealChinese: 'Reveal Chinese and word type'");
    expect(zh).toContain("visibilityAria: '显示或隐藏英文和中文（含词性）'");
    expect(zh).toContain("hideEnglish: '隐藏英文'");
    expect(zh).toContain("hideChinese: '隐藏中文和词性'");
    expect(zh).toContain("showChinese: '显示中文和词性'");
    expect(zh).toContain("revealChinese: '显示该词条中文和词性'");
  });
});

describe('UI-16 Quick Test page CSS and source (static)', () => {
  it('removes the inline library launcher and adds a header button for each library', () => {
    expect(bank).not.toContain('TestLauncher');
    expect(bank).not.toContain('className="launcher');
    expect(bank).toContain('import { groupPath, quickTestPath }');
    expect(bank).toContain('className="btn-primary library-header__quick-test"');
    expect(bank).toContain('to={quickTestPath(bank)}');
    expect(bank).toContain('<Zap size={16} aria-hidden="true" /> {m.bankPage.quickTest}');

    const factsEnd = bank.indexOf('</ul>');
    const quickLink = bank.indexOf('library-header__quick-test');
    const headerEnd = bank.indexOf('</header>');
    expect(factsEnd).toBeGreaterThan(0);
    expect(quickLink).toBeGreaterThan(factsEnd);
    expect(headerEnd).toBeGreaterThan(quickLink);
    expect(bank).toContain('formatCount(entries.length)');
    expect(bank).toContain('m.bankPage.factsAria');

    expect(banks).toContain('export function quickTestPath(bank: BankId): string {');
    expect(banks).toContain('return `/quick-test/${bank}`;');
  });

  it('registers a protected quick-test route for all three libraries', () => {
    for (const bankId of ['units', 'topics', 'roots']) {
      expect(app).toContain(`path="/quick-test/${bankId}" element={<QuickTestPage bank="${bankId}" />}`);
    }
    expect(app).toContain("import { QuickTestPage } from './pages/QuickTestPage';");
    const quickRoute = app.indexOf('path="/quick-test/units"');
    const protectedStart = app.indexOf('<Route element={<ProtectedRoute />}>');
    const layoutStart = app.indexOf('<Route element={<Layout />}>');
    const testRoute = app.indexOf('path="/test/:bank/:scopeId/:mode"');
    expect(protectedStart).toBeGreaterThan(0);
    expect(layoutStart).toBeGreaterThan(protectedStart);
    expect(quickRoute).toBeGreaterThan(layoutStart);
    expect(testRoute).toBeGreaterThan(quickRoute);
  });

  it('reuses TestLauncher with scope all, a back link and the library fallback', () => {
    expect(quickTest).toContain('scopeId="all"');
    expect(quickTest).toContain('scopeEntries={entries}');
    expect(quickTest).toContain('bankPath(bank)');
    expect(quickTest).toContain('if (!library) return <Navigate to={bankPath(bank)} replace />;');
    expect(quickTest).toContain('<TestLauncher');
    expect(quickTest).toContain('useDocumentTitle(m.quickTest.heading(meta.title));');
    // TestLauncher offers 10/20/30/50 for whole-library scope "all" and
    // 10/20/30/All for group scopes (R18). Since t40/F3 the options come from
    // the shared SESSION_COUNTS / GROUP_SESSION_COUNTS allow-lists: the source
    // must import and use them (no hard-coded numeric choice arrays), so the
    // buttons cannot drift from the constants. The rendered labels are pinned
    // in qa/frontend/t41-quick-test-copy.test.tsx against the same imports.
    expect(launcher).toContain("const allowsAll = scopeId !== 'all';");
    expect(launcher).toMatch(
      /import \{\s*GROUP_SESSION_COUNTS,\s*SESSION_COUNTS,\s*getModeDescription,/s,
    );
    expect(launcher).toMatch(
      /allowsAll\s*\?\s*\[\.\.\.GROUP_SESSION_COUNTS,\s*'all'\]\s*:\s*SESSION_COUNTS/,
    );
    expect(launcher).toContain('countValues.map((value) => ({');
    // The pre-t40 hard-coded choices must be gone.
    expect(launcher).not.toMatch(/\{ value: 10, used: Math\.min\(10, available\) \}/);
    expect(launcher).not.toContain('{ value: 50 as const, used: Math.min(50, available) }');
    expect(launcher).not.toMatch(/\[\s*10\s*,\s*20\s*,\s*30\s*,\s*50\s*\]/);
    // The shared allow-lists themselves (source of truth for both scopes).
    expect(modes).toContain('export const SESSION_COUNTS = [10, 20, 30, 50] as const;');
    expect(modes).toContain('export const GROUP_SESSION_COUNTS = [10, 20, 30] as const;');
    expect(launcher).not.toContain('10 or 20');
    expect(en).toContain("libraryOnlyHint: 'Whole-library tests use 10, 20, 30 or 50 questions.'");
    expect(zh).toContain("libraryOnlyHint: '整库测试仅提供 10、20、30 或 50 道题。'");
    // Group pages keep their launcher with the group id scope.
    expect(group).toContain('<TestLauncher');
    expect(group).toContain('scopeId={group.id}');
    expect(group).toContain('scopeEntries={group.entries}');
    expect(appTests).toContain(
      "it('offers 10/20/30/All for group scopes, runs every entry, and offers 10/20/30/50 for whole-library tests'",
    );
    expect(styleTests).toContain("it('styles the library Quick Test header button and setup page'");
  });

  it('styles the header button and the dedicated setup page', () => {
    expect(css).toMatch(/\.library-header__quick-test\s*\{[^}]*margin-top:\s*18px;/);
    expect(css).toMatch(/\.library-header__quick-test\s*\{[^}]*align-self:\s*flex-start;/);
    expect(css).toMatch(/\.quick-test-main\s*\{[^}]*display:\s*flex;/);
    expect(css).toMatch(/\.quick-test-head h1\s*\{/);
    expect(css).toMatch(/\.quick-test-head p\s*\{/);
    // The setup page receives the same responsive gutters as library/group pages.
    expect(css).toMatch(/\.library-main,\s*\.group-main,\s*\.quick-test-main\s*\{[^}]*display:\s*flex;/);
    expect(en).toContain('quickTest: {');
    expect(zh).toContain('quickTest: {');
    for (const key of ['heading:', 'back:', 'lead:']) {
      expect(en, `en.ts quickTest missing ${key}`).toContain(key);
      expect(zh, `zh.ts quickTest missing ${key}`).toContain(key);
    }
    expect(en).toContain("quickTest: 'Quick test'");
    expect(zh).toContain("quickTest: '快速测试'");
  });
});
