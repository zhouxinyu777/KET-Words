import { describe, expect, it } from 'vitest';
import css from './styles.css?raw';

/**
 * Responsive CSS cannot be exercised by jsdom, so these tests pin the rules
 * that keep the quiz usable on phones: hover only on hover-capable devices,
 * a collapsed settings panel, compact spacing and the hidden quiz scrollbar.
 */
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

const hoverCapable = mediaBodies(css, '@media (hover: hover)').join('\n');
const touchOnly = mediaBodies(css, '@media (hover: none)').join('\n');
const mobile = mediaBodies(css, '@media (max-width: 920px)').join('\n');
const tablet = mediaBodies(css, '@media (max-width: 700px)').join('\n');
const smallPhone = mediaBodies(css, '@media (max-width: 560px)').join('\n');
const reducedMotion = mediaBodies(css, '@media (prefers-reduced-motion: reduce)').join('\n');

describe('quiz option hover gating', () => {
  it('only styles answer hover on hover-capable devices', () => {
    expect(hoverCapable).toContain('.answer:hover:not(:disabled)');
    expect(hoverCapable).toContain("html[data-theme='light'] .answer:hover:not(:disabled)");
    expect(hoverCapable).toContain('.quiz-autoplay:hover');
    // No top-level hover rule can stick after a tap: the only two `.answer:hover`
    // occurrences are the dark and light rules inside the hover media block.
    expect(css.match(/\.answer:hover/g) ?? []).toHaveLength(2);
  });

  it('gives touch devices a pressed state instead', () => {
    expect(touchOnly).toContain('.answer:active:not(:disabled)');
    expect(touchOnly).toContain("html[data-theme='light'] .answer:active:not(:disabled)");
  });
});

describe('mobile quiz settings', () => {
  it('keeps settings expanded on desktop and behind a toggle on phones', () => {
    expect(css).toMatch(/\.quiz-toolbar__settings\s*\{[^}]*display:\s*flex;/);
    expect(css).toMatch(/\.quiz-settings-toggle\s*\{[^}]*display:\s*none;/);

    expect(mobile).toMatch(/\.quiz-settings-toggle\s*\{\s*display:\s*inline-flex;/);
    expect(mobile).toMatch(/\.quiz-toolbar__settings\s*\{[^}]*display:\s*none;/);
    expect(mobile).toMatch(/\.quiz-toolbar__settings\.is-open\s*\{\s*display:\s*flex;/);
    // The panel floats below the one-line toolbar instead of widening or
    // wrapping it.
    expect(mobile).toMatch(/\.quiz-toolbar__settings\s*\{[^}]*position:\s*absolute;/);
    expect(mobile).toMatch(/\.quiz-toolbar__settings\s*\{[^}]*top:\s*calc\(100% \+ 6px\);/);
    expect(mobile).toMatch(/\.quiz-toolbar__settings\s*\{[^}]*z-index:\s*40;/);
    expect(mobile).toMatch(/\.quiz-toolbar\s*\{[^}]*position:\s*relative;/);
  });

  it('keeps the collapsed toolbar on one line with icon-only Settings and Exit', () => {
    expect(mobile).toMatch(/\.quiz-toolbar\s*\{[^}]*flex-wrap:\s*nowrap;/);
    expect(mobile).toMatch(/\.quiz-toolbar\s*\{[^}]*min-width:\s*0;/);
    expect(mobile).toMatch(/\.quiz-toolbar\s*\{[^}]*flex:\s*1 1 auto;/);
    // The text labels are hidden on phones; accessible names and titles remain.
    expect(mobile).toMatch(/\.quiz-settings-toggle__text,\s*\.quiz-settings-toggle__chevron\s*\{\s*display:\s*none;/);
    expect(mobile).toMatch(/\.quiz-toolbar__exit-label\s*\{\s*display:\s*none;/);
    expect(mobile).toMatch(/\.quiz-settings-toggle\s*\{[^}]*min-width:\s*36px;/);
    expect(mobile).toMatch(/\.quiz-toolbar \.quiz-toolbar__exit\s*\{[^}]*min-width:\s*36px;/);
    // Scope and mode labels are the flexible items and truncate.
    expect(mobile).toMatch(/\.quiz-toolbar \.toolbar-label\s*\{[^}]*flex:\s*0 1 auto;/);
    expect(mobile).toMatch(/\.quiz-toolbar \.toolbar-label\s*\{[^}]*text-overflow:\s*ellipsis;/);
  });
});

describe('compact mobile quiz', () => {
  it('tightens the stage, prompt, answers and progress spacing', () => {
    expect(mobile).toMatch(/\.quiz-stage\s*\{\s*padding:\s*6px 0 10px;/);
    // No extra blank space above or below the prompt word on phones.
    expect(mobile).toMatch(/\.prompt-word\s*\{\s*margin:\s*0;/);
    expect(mobile).toMatch(/\.prompt-gloss-block\s*\{\s*margin:\s*0;/);
    expect(mobile).toMatch(/\.answers\s*\{[^}]*gap:\s*10px;[^}]*margin-top:\s*14px;/);
    expect(mobile).toMatch(/\.quiz-progress-wrap\s*\{\s*margin:\s*0 0 14px;/);
    expect(smallPhone).toMatch(/\.quiz-stage\s*\{\s*padding:\s*4px 0 8px;/);
    expect(smallPhone).toMatch(/\.prompt-word\s*\{[^}]*margin:\s*0;/);
    expect(smallPhone).toMatch(/\.answers\s*\{[^}]*gap:\s*8px;[^}]*margin-top:\s*10px;/);
  });

  it('hides the quiz page scrollbar on phones without removing scrolling', () => {
    expect(mobile).toContain('scrollbar-width: none');
    expect(mobile).toContain('-ms-overflow-style: none');
    expect(mobile).toContain('html:has(.quiz-main)');
    expect(mobile).toMatch(/\.quiz-main::-webkit-scrollbar\s*\{\s*display:\s*none;/);
    expect(mobile).toMatch(/html:has\(\.quiz-main\)::-webkit-scrollbar\s*\{\s*display:\s*none;/);
    // Route-level fallback for browsers without :has.
    expect(mobile).toMatch(/html\.quiz-route\s*\{[^}]*scrollbar-width:\s*none;[^}]*-ms-overflow-style:\s*none;/);
    expect(mobile).toMatch(/html\.quiz-route::-webkit-scrollbar\s*\{\s*display:\s*none;/);
    // Nothing sets overflow: hidden, so the content stays scrollable/reachable.
    expect(mobile).not.toMatch(/\.quiz-main\s*\{[^}]*overflow(-y)?:\s*hidden;/);
  });

  it('keeps long labels inside the toolbar width', () => {
    expect(mobile).toMatch(/\.quiz-toolbar\s*\{[^}]*max-width:\s*100%;/);
    expect(mobile).toMatch(/\.quiz-toolbar \.toolbar-label\s*\{[^}]*text-overflow:\s*ellipsis;/);
    expect(mobile).toMatch(/\.quiz-toolbar > \.btn-muted\s*\{\s*flex-shrink:\s*0;/);
  });
});

describe('full list mobile layout and language visibility', () => {
  it('swaps gloss and status on phones while desktop keeps three columns', () => {
    // Desktop: word, gloss, status side by side.
    expect(css).toMatch(
      /\.entry-row\s*\{[^}]*grid-template-columns:\s*minmax\(160px, 1\.1fr\) minmax\(0, 1\.55fr\) auto;/,
    );
    // Phones: [word + audio] [gloss] on row 1, [status + streak] on row 2.
    expect(tablet).toMatch(
      /\.entry-row\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) minmax\(0, 1\.2fr\);/,
    );
    expect(tablet).toMatch(
      /\.entry-row__word\s*\{[^}]*grid-column:\s*1;[^}]*grid-row:\s*1;/,
    );
    expect(tablet).toMatch(
      /\.entry-row__gloss\s*\{[^}]*grid-column:\s*2;[^}]*grid-row:\s*1;/,
    );
    expect(tablet).toMatch(
      /\.entry-row__gloss\s*\{[^}]*justify-self:\s*end;/,
    );
    expect(tablet).toMatch(
      /\.entry-row__status\s*\{[^}]*grid-row:\s*2;[^}]*grid-column:\s*1 \/ -1;[^}]*flex-direction:\s*row;/,
    );
    // The old stacked layout is gone.
    expect(tablet).not.toMatch(/\.entry-row__gloss\s*\{[^}]*grid-column:\s*1 \/ -1;/);
  });

  it('styles the En / 中文 visibility switches and per-entry reveal targets', () => {
    expect(css).toMatch(/\.entry-visibility__toggle\s*\{/);
    expect(css).toMatch(/\.entry-visibility__toggle\[aria-pressed='true'\]\s*\{/);
    expect(css).toMatch(/\.entry-reveal\s*\{/);
    expect(css).toMatch(/\.entry-row__term--revealed\s*\{/);
    expect(css).toMatch(/\.entry-row__clue--revealed\s*\{/);
    // Keyboard focus is visible on the new controls.
    expect(css).toMatch(/\.entry-visibility__toggle:focus-visible\s*\{/);
    expect(css).toMatch(/\.entry-reveal:focus-visible,\s*\.entry-row__term--revealed:focus-visible,\s*\.entry-row__clue--revealed:focus-visible\s*\{/);
  });

  it('styles the library Quick Test header button and setup page', () => {
    expect(css).toMatch(/\.library-header__quick-test\s*\{[^}]*margin-top:\s*18px;/);
    expect(css).toMatch(/\.quick-test-main\s*\{[^}]*display:\s*flex;/);
    expect(css).toMatch(/\.quick-test-head h1\s*\{/);
  });
});

describe('ranking card styling', () => {
  it('stacks the current rank above the table on phones and highlights the current row', () => {
    expect(mobile).toMatch(/\.ranking-layout\s*\{[^}]*grid-template-columns:\s*1fr;/);
    expect(mobile).toMatch(/\.ranking-focus\s*\{[^}]*border-bottom:\s*1px solid/);
    expect(css).toMatch(/\.ranking-table\s*\{[^}]*table-layout:\s*fixed;/);
    expect(css).toMatch(/\.ranking-row\.is-current\s*\{[^}]*background:\s*rgba\(99, 102, 241, 0\.1\);/);
    expect(css).toMatch(/\.ranking-row\.is-current > :first-child\s*\{[^}]*box-shadow:\s*inset 2px 0 0 var\(--indigo-2\);/);
    expect(css).toContain("html[data-theme='light'] .ranking-row.is-current");
    // Quiet, readable labels in both themes instead of low-contrast decoration.
    expect(css).toMatch(/\.ranking-table thead th\s*\{[^}]*color:\s*var\(--muted\);/);
    expect(css).toMatch(/\.ranking-focus__note\s*\{[^}]*color:\s*var\(--muted\);/);
  });
});

describe('Review Words styling', () => {
  it('styles a review-specific phase band and a separate results acknowledgment in both themes', () => {
    expect(css).toMatch(/\.review-phase\s*\{/);
    expect(css).toMatch(/\.review-phase__label\s*\{/);
    expect(css).toMatch(/\.review-phase \+ \.quiz-progress-wrap\s*\{[^}]*margin-top:\s*4px;/);
    expect(css).toMatch(/\.review-result\s*\{/);
    expect(css).toContain("html[data-theme='light'] .review-phase");
    expect(css).toContain("html[data-theme='light'] .review-result");
  });
});

describe('v8 sensory effects layer styling', () => {
  it('keeps the decorative layers fixed, non-blocking and capped off the layout', () => {
    expect(css).toMatch(/\.sensory-layer\s*\{[^}]*position:\s*fixed;[^}]*pointer-events:\s*none;/);
    expect(css).toMatch(/\.sensory-effect\s*\{[^}]*pointer-events:\s*none;/);
    expect(css).toMatch(/\.ambient-particles\s*\{[^}]*position:\s*absolute;[^}]*pointer-events:\s*none;/);
    expect(css).toMatch(/\.home-main,\s*\.library-main\s*\{[^}]*position:\s*relative;/);
    // No continuous blur on the new particle layers.
    expect(css).not.toMatch(/\.sensory-particle[^{]*\{[^}]*filter:\s*blur/);
    expect(css).not.toMatch(/\.ambient-particle[^{]*\{[^}]*filter:\s*blur/);
  });

  it('styles the Effects settings section and the one-time chart draw', () => {
    expect(css).toMatch(/\.account-effects\s*\{/);
    expect(css).not.toMatch(/\.account-effects__intensity/);
    expect(css).not.toMatch(/data-effects-intensity/);
    expect(css).toMatch(/\.daily-chart__svg\.is-drawing\s+\.daily-chart__line\s*\{[^}]*stroke-dasharray:\s*1;/);
    expect(css).toMatch(/@keyframes\s+daily-chart-line-draw/);
  });

  it('restores the rich particle profile with the approved fade-timing fix', () => {
    // 42px press ring, full-size particles, 1100ms fade and 1.6s combo core.
    expect(css).toMatch(/\.sensory-press\s*\{[^}]*width:\s*42px;[^}]*height:\s*42px;[^}]*margin:\s*-21px 0 0 -21px;/);
    expect(css).toMatch(/\.sensory-press\s*\{[^}]*animation:\s*sensory-press-ring 420ms ease-out both;/);
    expect(css).toMatch(/\.sensory-particle\s*\{[^}]*width:\s*var\(--p-size, 8px\);/);
    expect(css).toMatch(/\.sensory-particle\s*\{[^}]*sensory-particle-fly var\(--p-duration, 1100ms\)/);
    expect(css).toMatch(/\.sensory-effect--combo \.sensory-effect__core\s*\{[^}]*animation-duration:\s*1\.6s;/);
    expect(css).toMatch(/\.sensory-particle--sparkle\s*\{[^}]*box-shadow:\s*0 0 10px -1px/);
  });

  it('pauses ambient motion when hidden and reduces/static under reduced motion', () => {
    expect(css).toMatch(/\.ambient-particles\.is-paused\s+\.ambient-particle\s*\{\s*animation-play-state:\s*paused;/);
    expect(css).toMatch(/\.ambient-particles\.is-static\s+\.ambient-particle\s*\{[^}]*animation:\s*none;/);
    expect(css).toMatch(/\.sensory-effect\.is-static\s+\.sensory-particle\s*\{[^}]*animation:\s*none;/);
    expect(css).not.toMatch(/data-effects-intensity/);
    expect(reducedMotion).toMatch(/\.sensory-effect\s+\.sensory-particle\s*\{[^}]*animation:\s*none;/);
    expect(reducedMotion).toMatch(/\.ambient-particles\s+\.ambient-particle\s*\{[^}]*animation:\s*none;/);
    expect(reducedMotion).toMatch(/\.daily-chart__svg\s+\.daily-chart__line[\s\S]*?animation:\s*none;/);
  });
});

describe('sprouting garden styling', () => {
  it('has a dedicated, theme-aware stage between growing and full bloom', () => {
    expect(css).toMatch(/\.group-card-wrap\.is-sprouting > \.group-card\s*\{[^}]*border-color:\s*var\(--garden-vine-soft\);/);
    expect(css).toMatch(/\.group-card-sprout\s*\{[^}]*var\(--garden-vine-soft\)/);
    expect(css).toMatch(/\.garden-garland__sprout\s*\{[^}]*var\(--garden-leaf\)/);
    expect(css).toContain("html[data-theme='light'] .group-card-sprout");
  });

  it('turns off sprouting animations with reduced motion', () => {
    expect(reducedMotion).toMatch(
      /\.group-card-sprout,\s*\.garden-garland__sprout\s*\{\s*animation:\s*none;/,
    );
  });
});
