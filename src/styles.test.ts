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
    // The panel wraps under the scope/mode/Exit row rather than widening it.
    expect(mobile).toMatch(/\.quiz-toolbar__settings\s*\{[^}]*flex-basis:\s*100%;/);
    expect(mobile).toMatch(/\.quiz-toolbar__settings\s*\{[^}]*order:\s*10;/);
  });
});

describe('compact mobile quiz', () => {
  it('tightens the stage, prompt, answers and progress spacing', () => {
    expect(mobile).toMatch(/\.quiz-stage\s*\{\s*padding:\s*6px 0 10px;/);
    expect(mobile).toMatch(/\.prompt-word\s*\{\s*margin:\s*0\.18em 0;/);
    expect(mobile).toMatch(/\.answers\s*\{[^}]*gap:\s*10px;[^}]*margin-top:\s*14px;/);
    expect(mobile).toMatch(/\.quiz-progress-wrap\s*\{\s*margin:\s*0 0 14px;/);
    expect(smallPhone).toMatch(/\.quiz-stage\s*\{\s*padding:\s*4px 0 8px;/);
    expect(smallPhone).toMatch(/\.prompt-word\s*\{[^}]*margin:\s*0\.12em 0;/);
    expect(smallPhone).toMatch(/\.answers\s*\{[^}]*gap:\s*8px;[^}]*margin-top:\s*10px;/);
  });

  it('hides the quiz page scrollbar on phones without removing scrolling', () => {
    expect(mobile).toContain('scrollbar-width: none');
    expect(mobile).toContain('-ms-overflow-style: none');
    expect(mobile).toContain('html:has(.quiz-main)');
    expect(mobile).toMatch(/\.quiz-main::-webkit-scrollbar\s*\{\s*display:\s*none;/);
    expect(mobile).toMatch(/html:has\(\.quiz-main\)::-webkit-scrollbar\s*\{\s*display:\s*none;/);
    // Nothing sets overflow: hidden, so the content stays scrollable/reachable.
    expect(mobile).not.toMatch(/\.quiz-main\s*\{[^}]*overflow(-y)?:\s*hidden;/);
  });

  it('keeps long labels inside the toolbar width', () => {
    expect(mobile).toMatch(/\.quiz-toolbar\s*\{[^}]*max-width:\s*100%;/);
    expect(mobile).toMatch(/\.quiz-toolbar \.toolbar-label\s*\{[^}]*text-overflow:\s*ellipsis;/);
    expect(mobile).toMatch(/\.quiz-toolbar > \.btn-muted\s*\{\s*flex-shrink:\s*0;/);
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
