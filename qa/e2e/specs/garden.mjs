// Word Garden motivation effects (plan: GARDEN-01..GARDEN-04, requirement R13).
// Independent QA for the t17 frontend work: explore garland mapping, full-bloom
// gating, 10-answer combo celebration. Isolated QA backend + ket_words_test only.
//
// GARDEN-01: group-card explore garland at 0% / partial / 100%, full bloom only when
//            every entry of a non-empty group is learned, EN/中文, dark/light, reduced
//            motion, aria labels, no overflow.
// GARDEN-02: 10-combo trigger + cadence (once per round), auto-advance hold, no layout
//            shift, NEXT hit-testable, no retrigger on revisit / language switch.
// GARDEN-03: NEXT during the celebration, OK usability, sound follows the Background
//            sound switch (chime + applause on, both muted off, device persistence).
// GARDEN-04: reduced-motion fallback, Chinese celebration copy/aria, light theme, and
//            auto-advance to results under reduced motion.
import {
  openRoute, waitQuestion, waitAdvance, waitResults, questionInfo, feedbackState, metrics,
  submitAnswer, startDirect, entryMap, qaState, noOverflow, sleep, apiAnswer, openQuizSettings, closeQuizSettings,
} from '../lib/quiz.mjs';
import { entriesByGroup } from '../../lib/fixtures.mjs';

const GARDEN_GROUPS = [
  { key: 'bloom', id: 'topic-30', title: 'Days of the Week', total: 7 },
  { key: 'exploredOnly', id: 'topic-34', title: 'Opinions and Suggestions', total: 8 },
  { key: 'almost', id: 'topic-35', title: 'Greetings and Interjections', total: 9 },
  { key: 'partial', id: 'topic-14', title: 'Learning a Language', total: 6 },
  { key: 'dormant', id: 'topic-41', title: 'Measurements', total: 7 },
];
const IDS = GARDEN_GROUPS.map((g) => g.id);
const TOTAL_GROUPS = 43;

const EN_COMBO = {
  title: '10 in a row!',
  body: '10 correct answers in a row. Keep blooming!',
  aria: 'Combo milestone: 10 correct answers in a row',
};
const EN_COMBO_20 = {
  title: '20 in a row!',
  body: '20 correct answers in a row. Keep blooming!',
  aria: 'Combo milestone: 20 correct answers in a row',
};
const ZH_COMBO = {
  title: '连对 10 题！',
  body: '连续答对 10 题，满园花开，继续保持！',
  aria: '连击里程碑：连续答对 10 题',
};

const round1 = (n) => Math.round(n * 10) / 10;
const near = (a, b, tolerance = 1.2) => Math.abs(a - b) <= tolerance;

/**
 * Seed one fresh user through the real answer API (progress-only answers, no session):
 *  - topic-30: all 7 entries correct twice            -> learned 7/7  (FULL BLOOM)
 *  - topic-34: all 8 entries correct once             -> explored 8/8, learned 0 (NO bloom)
 *  - topic-35: 8 entries correct twice + 1 correct once -> explored 9/9, learned 8/9 (NO bloom)
 *  - topic-14: 3 of 6 entries correct once            -> explored 3/6 (growing 50%)
 *  - topic-41: untouched                              -> 0/7 (dormant)
 */
async function seedGarden(user) {
  const { client } = user;
  for (const group of GARDEN_GROUPS) {
    const entries = await entriesByGroup('topics', group.id);
    if (entries.length !== group.total) {
      throw new Error(`fixture drift: ${group.id} has ${entries.length} entries, expected ${group.total}`);
    }
  }
  for (const entry of await entriesByGroup('topics', 'topic-30')) {
    await apiAnswer(client, entry, 'en-zh', true);
    await apiAnswer(client, entry, 'en-zh', true);
  }
  for (const entry of await entriesByGroup('topics', 'topic-34')) {
    await apiAnswer(client, entry, 'en-zh', true);
  }
  const almost = await entriesByGroup('topics', 'topic-35');
  for (let i = 0; i < almost.length; i += 1) {
    await apiAnswer(client, almost[i], 'en-zh', true);
    if (i < almost.length - 1) await apiAnswer(client, almost[i], 'en-zh', true);
  }
  const partial = await entriesByGroup('topics', 'topic-14');
  for (const entry of partial.slice(0, 3)) await apiAnswer(client, entry, 'en-zh', true);
}

async function readCards(page, ids) {
  return page.evaluate((targetIds) => {
    const round = (n) => Math.round(n * 10) / 10;
    const rectOf = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: round(r.x), y: round(r.y), w: round(r.width), h: round(r.height) };
    };
    const result = {};
    for (const id of targetIds) {
      const link = [...document.querySelectorAll('.group-card')].find((a) => (a.getAttribute('href') || '').endsWith(`/${id}`));
      if (!link) {
        result[id] = null;
        continue;
      }
      const wrap = link.closest('.group-card-wrap');
      const garland = wrap.querySelector('.garden-garland');
      const ring = garland.querySelector('.garden-garland__ring');
      const track = garland.querySelector('.garden-garland__track');
      const bloom = wrap.querySelector('.group-card-bloom');
      const linkStyle = getComputedStyle(link);
      const wrapStyle = getComputedStyle(wrap);
      const bloomStyle = bloom ? getComputedStyle(bloom) : null;
      const garlandStyle = getComputedStyle(garland);
      result[id] = {
        state: wrap.getAttribute('data-garden-state'),
        linkAria: link.getAttribute('aria-label') || '',
        meta: (link.querySelector('.group-card__meta')?.innerText || '').replace(/\s+/g, ' ').trim(),
        cardText: (link.innerText || '').replace(/\s+/g, ' ').trim(),
        linkClass: link.className,
        linkZ: linkStyle.zIndex,
        linkIsolation: linkStyle.isolation,
        linkOverflow: linkStyle.overflow,
        cardBg: linkStyle.backgroundImage,
        labels: [...link.querySelectorAll('h3, .group-card__zh, .group-card__meta, .group-card__count, .group-card__index')].map((el) => {
          const r = el.getBoundingClientRect();
          return {
            cls: el.className || el.tagName.toLowerCase(),
            text: (el.textContent || '').trim().slice(0, 40),
            overflowX: el.scrollWidth - el.clientWidth,
            rect: { x: round(r.x), y: round(r.y), w: round(r.width), h: round(r.height) },
          };
        }),
        sample: (() => {
          const el = link.querySelector('.group-card__sample');
          if (!el) return null;
          const s = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return {
            textOverflow: s.textOverflow,
            whiteSpace: s.whiteSpace,
            overflow: s.overflow,
            rect: { x: round(r.x), y: round(r.y), w: round(r.width), h: round(r.height) },
          };
        })(),
        garland: {
          role: garland.getAttribute('role'),
          ariaLabel: garland.getAttribute('aria-label'),
          valuemin: garland.getAttribute('aria-valuemin'),
          valuemax: garland.getAttribute('aria-valuemax'),
          valuenow: garland.getAttribute('aria-valuenow'),
          valuetext: garland.getAttribute('aria-valuetext'),
          progressVar: garlandStyle.getPropertyValue('--garden-progress').trim(),
          leaves: garland.querySelectorAll('.garden-garland__leaf').length,
          grown: garland.querySelectorAll('.garden-garland__leaf.is-grown').length,
          sprouts: garland.querySelectorAll('.garden-garland__sprout').length,
          blossoms: garland.querySelectorAll('.garden-garland__blossom').length,
          ringOpacity: getComputedStyle(ring).opacity,
          trackOpacity: getComputedStyle(track).opacity,
          pointerEvents: garlandStyle.pointerEvents,
          rect: rectOf(garland),
          className: garland.className,
        },
        bloom: bloom
          ? {
              rect: rectOf(bloom),
              animationName: bloomStyle.animationName,
              animationDuration: bloomStyle.animationDuration,
              opacity: bloomStyle.opacity,
              pointerEvents: bloomStyle.pointerEvents,
              zIndex: bloomStyle.zIndex,
              position: bloomStyle.position,
              backgroundImage: bloomStyle.backgroundImage,
            }
          : null,
        bloomCount: wrap.querySelectorAll('.group-card-bloom').length,
        wrapClass: wrap.className,
        sproutLayerCount: wrap.querySelectorAll('.group-card-sprout').length,
        cardRect: rectOf(link),
        wrapRect: rectOf(wrap),
        wrapTransform: wrapStyle.transform,
        wrapTransition: wrapStyle.transitionDuration,
      };
    }
    return result;
  }, ids);
}

async function readPage(page) {
  return page.evaluate(() => {
    const wraps = [...document.querySelectorAll('.group-card-wrap')];
    const byState = {};
    for (const wrap of wraps) {
      const state = wrap.getAttribute('data-garden-state') || 'none';
      byState[state] = (byState[state] || 0) + 1;
    }
    return {
      wraps: wraps.length,
      cards: document.querySelectorAll('.group-card').length,
      progressbars: document.querySelectorAll('.group-card-wrap [role="progressbar"]').length,
      byState,
      bloomLayers: document.querySelectorAll('.group-card-bloom').length,
      fullBloomCards: document.querySelectorAll('.group-card.is-full-bloom').length,
      bloomOwners: wraps
        .filter((w) => w.querySelector('.group-card-bloom'))
        .map((w) => w.querySelector('.group-card')?.getAttribute('href') || ''),
      theme: document.documentElement.dataset.theme,
      lang: document.documentElement.lang,
    };
  });
}

async function clickLang(page, code) {
  // On phones the quiz language switch lives inside the collapsible Settings panel.
  await openQuizSettings(page);
  await page.locator('.language-switch:visible').first().getByRole('button', { name: code, exact: true }).click();
  await page.waitForFunction((expected) => document.documentElement.lang === expected, code === 'EN' ? 'en' : 'zh-CN');
}

async function toggleTheme(page) {
  const before = await page.evaluate(() => document.documentElement.dataset.theme);
  const expected = before === 'light' ? 'dark' : 'light';
  await page.locator('.theme-toggle:visible').first().click();
  await page.waitForFunction((target) => document.documentElement.dataset.theme === target, expected);
  return expected;
}

async function filterGroup(page, title) {
  await page.locator('.search-field input').fill(title);
  await page.waitForFunction(
    (target) => {
      const wraps = [...document.querySelectorAll('.group-card-wrap')];
      return wraps.length === 1 && (wraps[0].textContent || '').includes(target);
    },
    title,
    { timeout: 5000 },
  );
  // Bring the filtered card into the viewport so the evidence screenshot shows the
  // garland / bloom itself, not just the search box at the top of the page.
  await page.locator('.group-card-wrap').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await sleep(150);
}

async function clearSearch(page) {
  await page.locator('.search-field input').fill('');
  await page.waitForFunction((n) => document.querySelectorAll('.group-card-wrap').length === n, TOTAL_GROUPS);
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(100);
}

async function counterText(page) {
  return ((await page.locator('.question-mark').innerText()) || '').replace(/\s+/g, ' ').trim();
}

/** Celebration DOM + computed-style snapshot while it is on screen. */
async function celebrationInfo(page) {
  return page.evaluate(() => {
    const el = document.querySelector('.combo-celebration');
    if (!el) return { count: document.querySelectorAll('.combo-celebration').length };
    const style = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const ribbon = el.querySelector('.combo-celebration__ribbon');
    const titleEl = el.querySelector('.combo-celebration__title');
    const petals = [...el.querySelectorAll('.combo-petal')];
    const next = [...document.querySelectorAll('.quiz-nav button')].find((b) =>
      /^(Next|下一题)/.test((b.textContent || '').trim()),
    );
    let nextInfo = null;
    if (next) {
      const nr = next.getBoundingClientRect();
      const hit = document.elementFromPoint(nr.x + nr.width / 2, nr.y + nr.height / 2);
      nextInfo = {
        enabled: !next.disabled,
        hitSelf: hit ? hit.closest('button') === next : false,
        hit: hit ? `${hit.tagName.toLowerCase()}.${String(hit.className || '').split(' ')[0]}` : null,
      };
    }
    return {
      count: document.querySelectorAll('.combo-celebration').length,
      role: el.getAttribute('role'),
      tier: el.getAttribute('data-combo-tier'),
      ariaLive: el.getAttribute('aria-live'),
      ariaAtomic: el.getAttribute('aria-atomic'),
      ariaLabel: el.getAttribute('aria-label'),
      title: (titleEl?.textContent || '').trim(),
      body: (el.querySelector('.combo-celebration__body')?.textContent || '').trim(),
      petals: petals.length,
      petalsAriaHidden: el.querySelector('.combo-celebration__petals')?.getAttribute('aria-hidden') ?? null,
      position: style.position,
      pointerEvents: style.pointerEvents,
      zIndex: style.zIndex,
      inViewport:
        r.left >= -0.5 && r.right <= window.innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5,
      ribbonAnimation: ribbon ? getComputedStyle(ribbon).animationName : null,
      titleColor: titleEl ? getComputedStyle(titleEl).color : null,
      ribbonBackground: ribbon ? getComputedStyle(ribbon).backgroundImage : null,
      petalAnimation: petals[0] ? getComputedStyle(petals[0]).animationName : null,
      petalOpacity: petals[0] ? getComputedStyle(petals[0]).opacity : null,
      petalTransform: petals[0] ? getComputedStyle(petals[0]).transform : null,
      marked: el.__qaMark || null,
      feedback: Boolean(document.querySelector('.feedback')),
      next: nextInfo,
    };
  });
}

/** Geometry of the quiz chrome around the celebration, to prove it is layout-neutral. */
async function layoutSnapshot(page) {
  return page.evaluate(() => {
    const round = (n) => Math.round(n * 10) / 10;
    const selectors = [
      '.quiz-toolbar',
      '.question-mark',
      '.prompt-row',
      '.answers',
      '.quiz-progress-wrap',
      '.quiz-nav',
      '.metrics-panel',
      '.quiz-stage',
    ];
    const out = {};
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) {
        out[sel] = null;
        continue;
      }
      const r = el.getBoundingClientRect();
      out[sel] = [round(r.x), round(r.y), round(r.width), round(r.height)];
    }
    out.scrollHeight = document.documentElement.scrollHeight;
    out.scrollWidth = document.documentElement.scrollWidth;
    out.celebrationCount = document.querySelectorAll('.combo-celebration').length;
    return out;
  });
}

function sameLayout(before, after) {
  const keys = Object.keys(before).filter((key) => key !== 'celebrationCount');
  return keys.every((key) => JSON.stringify(before[key]) === JSON.stringify(after[key]));
}

async function entriesForSession(page, session) {
  const byId = await entryMap();
  return session.entryIds.map((id) => byId.get(id));
}

/** Play the first `count` questions correctly with manual NEXT (no auto-advance waits). */
async function answerCorrectRun(page, entries, from, to) {
  for (let n = from; n <= to; n += 1) {
    await waitQuestion(page, n);
    await submitAnswer(page, entries[n - 1], true);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
}

export const cases = [
  {
    id: 'GARDEN-01',
    title:
      'group cards: explore garland at 0% / partial / 100%, sprouting at 100% explored, full bloom (blossoms + halo) only when every entry is learned (EN/中文, dark/light, reduced motion, aria, no overflow)',
    tag: 'garden01',
    viewports: ['desktop', 'mobile'],
    prepare: seedGarden,
    async run(t) {
      const page = t.page;
      await openRoute(page, '/topics');
      await page.waitForSelector('.group-card-wrap');
      await page.waitForFunction((n) => document.querySelectorAll('.group-card-wrap').length === n, TOTAL_GROUPS);

      const initial = await readCards(page, IDS);
      const totals = await readPage(page);
      t.info('page totals (dark, EN)', totals);

      t.check(
        'topics library: 43 group cards, each with exactly one explore-garland progressbar',
        totals.cards === 43 && totals.wraps === 43 && totals.progressbars === 43,
        JSON.stringify({ cards: totals.cards, wraps: totals.wraps, progressbars: totals.progressbars }),
      );
      t.check(
        'fresh user defaults: dark theme, EN copy',
        totals.theme === 'dark' && totals.lang === 'en',
        `${totals.theme}/${totals.lang}`,
      );
      t.check(
        'garland states reflect only the seeded progress: 3 complete, 1 growing, 39 dormant',
        totals.byState.complete === 3 && totals.byState.growing === 1 && totals.byState.dormant === 39,
        JSON.stringify(totals.byState),
      );
      t.check(
        'exactly one group (topic-30, all entries learned) has the full-bloom layer and card',
        totals.bloomLayers === 1 &&
          totals.fullBloomCards === 1 &&
          totals.bloomOwners.length === 1 &&
          totals.bloomOwners[0].endsWith('/topic-30'),
        JSON.stringify({ layers: totals.bloomLayers, cards: totals.fullBloomCards, owners: totals.bloomOwners }),
      );

      // --- 0% dormant (topic-41, untouched) ---
      const dormant = initial['topic-41'];
      t.check(
        '0% (topic-41): dormant garland — 0/7, 0% progress var, no grown leaves, no sprouts, no blossoms, ring hidden, dashed track visible',
        dormant.state === 'dormant' &&
          dormant.garland.valuenow === '0' &&
          dormant.garland.valuemax === '7' &&
          dormant.garland.valuetext === '0%' &&
          dormant.garland.progressVar === '0' &&
          dormant.garland.grown === 0 &&
          dormant.garland.leaves === 10 &&
          dormant.garland.sprouts === 0 &&
          dormant.garland.blossoms === 0 &&
          dormant.garland.ringOpacity === '0' &&
          dormant.garland.trackOpacity === '0.9',
        JSON.stringify(dormant.garland),
      );
      t.check(
        '0% (topic-41): progressbar aria + card aria are coherent (0 learned, 0 of 7 explored, no bloom claim)',
        dormant.garland.role === 'progressbar' &&
          dormant.garland.valuemin === '0' &&
          dormant.garland.ariaLabel === 'Measurements: 0 of 7 entries explored' &&
          dormant.linkAria.includes('0 learned') &&
          dormant.linkAria.includes('0 of 7 explored') &&
          !dormant.linkAria.includes('Full bloom'),
        dormant.garland.ariaLabel,
      );

      // --- partial 50% (topic-14, 3 of 6 seen) ---
      const partial = initial['topic-14'];
      t.check(
        'partial (topic-14, 3/6): growing garland at 50% with 5 of 10 leaves grown, no sprouts and no blossoms',
        partial.state === 'growing' &&
          partial.garland.valuenow === '3' &&
          partial.garland.valuemax === '6' &&
          partial.garland.valuetext === '50%' &&
          partial.garland.progressVar === '50' &&
          partial.garland.grown === 5 &&
          partial.garland.leaves === 10 &&
          partial.garland.sprouts === 0 &&
          partial.garland.blossoms === 0 &&
          partial.garland.ringOpacity === '1' &&
          partial.garland.trackOpacity === '0.9',
        JSON.stringify(partial.garland),
      );
      t.check(
        'partial (topic-14): progressbar aria + card label say 3 of 6 explored / 0 learned and no bloom',
        partial.garland.ariaLabel === 'Learning a Language: 3 of 6 entries explored' &&
          partial.linkAria.includes('3 of 6 explored') &&
          partial.linkAria.includes('0 learned') &&
          !partial.linkAria.includes('Full bloom') &&
          partial.meta.includes('3 of 6 explored') &&
          partial.bloomCount === 0 &&
          !partial.linkClass.includes('is-full-bloom'),
        partial.garland.ariaLabel,
      );

      // --- 100% explored but NOT learned (topic-34) ---
      const exploredOnly = initial['topic-34'];
      t.check(
        '100% explored / 0 learned (topic-34): complete garland loop + 4 sprouts, NO blossoms, NO full bloom',
        exploredOnly.state === 'complete' &&
          exploredOnly.garland.valuenow === '8' &&
          exploredOnly.garland.valuemax === '8' &&
          exploredOnly.garland.valuetext === '100%' &&
          exploredOnly.garland.progressVar === '100' &&
          exploredOnly.garland.grown === 10 &&
          exploredOnly.garland.sprouts === 4 &&
          exploredOnly.garland.blossoms === 0 &&
          exploredOnly.garland.className.includes('garden-garland--sprouting') &&
          exploredOnly.wrapClass.includes('is-sprouting') &&
          exploredOnly.sproutLayerCount === 1 &&
          exploredOnly.bloomCount === 0 &&
          !exploredOnly.linkClass.includes('is-full-bloom') &&
          !exploredOnly.linkAria.includes('Full bloom'),
        JSON.stringify({ garland: exploredOnly.garland, bloom: exploredOnly.bloomCount, wrap: exploredOnly.wrapClass }),
      );
      t.check(
        '100% explored / 0 learned (topic-34): aria says 8 of 8 explored, 0 learned, sprouting; garland label exact',
        exploredOnly.garland.ariaLabel === 'Opinions and Suggestions: 8 of 8 entries explored' &&
          exploredOnly.linkAria.includes('8 of 8 explored') &&
          exploredOnly.linkAria.includes('0 learned') &&
          exploredOnly.linkAria.includes('Sprouting: every entry explored, not all learned yet') &&
          exploredOnly.meta.includes('8 of 8 explored') &&
          exploredOnly.meta.includes('0 learned'),
        exploredOnly.garland.ariaLabel,
      );

      // --- 100% explored but 8 of 9 learned (topic-35) ---
      const almost = initial['topic-35'];
      t.check(
        '100% explored / 8 of 9 learned (topic-35): complete garland + 4 sprouts, NO blossoms, NO full bloom',
        almost.state === 'complete' &&
          almost.garland.valuenow === '9' &&
          almost.garland.valuemax === '9' &&
          almost.garland.valuetext === '100%' &&
          almost.garland.grown === 10 &&
          almost.garland.sprouts === 4 &&
          almost.garland.blossoms === 0 &&
          almost.garland.className.includes('garden-garland--sprouting') &&
          almost.bloomCount === 0 &&
          !almost.linkClass.includes('is-full-bloom') &&
          !almost.linkAria.includes('Full bloom'),
        JSON.stringify({ garland: almost.garland, bloom: almost.bloomCount }),
      );
      t.check(
        '100% explored / 8 of 9 learned (topic-35): aria says 8 learned, 9 of 9 explored, sprouting, no full-bloom claim',
        almost.garland.ariaLabel === 'Greetings and Interjections: 9 of 9 entries explored' &&
          almost.linkAria.includes('8 learned') &&
          almost.linkAria.includes('9 of 9 explored') &&
          almost.linkAria.includes('Sprouting: every entry explored, not all learned yet') &&
          almost.meta.includes('8 learned') &&
          almost.meta.includes('9 of 9 explored'),
        almost.garland.ariaLabel,
      );

      // --- 100% explored AND 7/7 learned (topic-30) = full bloom ---
      const bloom = initial['topic-30'];
      t.check(
        'full bloom (topic-30, 7/7 learned): complete garland at 100%, 10 grown leaves, 2 blossoms, no sprouts',
        bloom.state === 'complete' &&
          bloom.garland.valuenow === '7' &&
          bloom.garland.valuemax === '7' &&
          bloom.garland.valuetext === '100%' &&
          bloom.garland.progressVar === '100' &&
          bloom.garland.grown === 10 &&
          bloom.garland.leaves === 10 &&
          bloom.garland.sprouts === 0 &&
          bloom.garland.blossoms === 2 &&
          bloom.garland.className.includes('garden-garland--full-bloom') &&
          bloom.garland.ariaLabel === 'Days of the Week: 7 of 7 entries explored',
        JSON.stringify(bloom.garland),
      );
      t.check(
        'full bloom (topic-30): card aria-label + visible meta agree (7 entries, 7 learned, 7 of 7 explored, full bloom)',
        ['7 entries', '7 learned', '7 of 7 explored', 'Full bloom: every entry learned', '一周七天'].every((part) =>
          bloom.linkAria.includes(part),
        ) &&
          bloom.meta.includes('7 learned') &&
          bloom.meta.includes('7 of 7 explored'),
        bloom.linkAria,
      );
      t.check(
        'full bloom (topic-30): card + halo layer present; card clips its meadow layers',
        bloom.bloomCount === 1 &&
          bloom.bloom !== null &&
          bloom.linkClass.includes('is-full-bloom') &&
          bloom.linkIsolation === 'isolate' &&
          bloom.linkOverflow === 'hidden' &&
          bloom.bloom.position === 'absolute',
        JSON.stringify({ bloomCount: bloom.bloomCount, className: bloom.linkClass }),
      );
      t.check(
        'full bloom (topic-30): halo sits behind the card, expanded by 8px on every side, click-through',
        bloom.bloom.zIndex === '0' &&
          bloom.linkZ === '1' &&
          bloom.bloom.pointerEvents === 'none' &&
          near(bloom.bloom.rect.x, bloom.wrapRect.x - 8) &&
          near(bloom.bloom.rect.y, bloom.wrapRect.y - 8) &&
          near(bloom.bloom.rect.w, bloom.wrapRect.w + 16) &&
          near(bloom.bloom.rect.h, bloom.wrapRect.h + 16),
        JSON.stringify({ halo: bloom.bloom.rect, wrap: bloom.wrapRect }),
      );
      t.check(
        'full bloom (topic-30): halo breathes in normal motion (6s garden-bloom-breathe)',
        bloom.bloom.animationName === 'garden-bloom-breathe' && bloom.bloom.animationDuration === '6s',
        `${bloom.bloom.animationName}/${bloom.bloom.animationDuration}`,
      );

      // --- no overflow / no clipped labels ---
      const cardIds = Object.keys(initial);
      const inside = (rect, card) =>
        rect.x >= card.x - 1 && rect.y >= card.y - 1 && rect.x + rect.w <= card.x + card.w + 1 && rect.y + rect.h <= card.y + card.h + 1;
      const clipped = cardIds.filter((id) => {
        const c = initial[id];
        if (!c) return true;
        return (
          c.labels.some((label) => label.overflowX > 1 || !inside(label.rect, c.cardRect)) ||
          !c.sample ||
          !inside(c.sample.rect, c.cardRect)
        );
      });
      t.check(
        'all five checked cards: headings, counts and meta labels are not clipped and stay inside the card (only the sample line is intentionally ellipsized)',
        clipped.length === 0,
        clipped.join(',') || 'labels inside cards',
      );
      t.check(
        'all five checked cards: the sample line keeps its single-line ellipsis (overflow hidden, nowrap)',
        cardIds.every((id) => initial[id].sample.textOverflow === 'ellipsis' && initial[id].sample.whiteSpace === 'nowrap' && initial[id].sample.overflow === 'hidden'),
        cardIds.map((id) => initial[id].sample.textOverflow).join(','),
      );
      const garlandMismatch = cardIds.filter((id) => {
        const c = initial[id];
        return (
          !c ||
          !near(c.garland.rect.x, c.cardRect.x, 0.8) ||
          !near(c.garland.rect.y, c.cardRect.y, 0.8) ||
          !near(c.garland.rect.w, c.cardRect.w, 0.8) ||
          !near(c.garland.rect.h, c.cardRect.h, 0.8)
        );
      });
      t.check('garland ring geometry follows each card exactly (no ring drift outside the card)', garlandMismatch.length === 0, garlandMismatch.join(','));
      const ov = await noOverflow(page);
      t.check('topics library: no horizontal overflow (bloom halo does not widen the page)', ov.ok, JSON.stringify(ov));
      t.check('garland overlays never steal pointer events from the card link', cardIds.every((id) => initial[id].garland.pointerEvents === 'none'), 'pointer-events');
      await t.shot('topics-garden', { fullPage: true });

      // --- filtered dark screenshots of each state ---
      await filterGroup(page, 'Days of the Week');
      const filteredBloom = (await readCards(page, ['topic-30']))['topic-30'];
      t.check(
        'filtered topic-30: full-bloom card keeps its garland/bloom after search re-render',
        filteredBloom.bloomCount === 1 && filteredBloom.linkClass.includes('is-full-bloom') && filteredBloom.garland.grown === 10,
        JSON.stringify({ bloom: filteredBloom.bloomCount, grown: filteredBloom.garland.grown }),
      );
      await t.shot('full-bloom-dark');

      // --- 中文 ---
      await clickLang(page, '中文');
      await page.waitForFunction(() => (document.querySelector('.group-card')?.getAttribute('aria-label') || '').includes('满园花开'));
      const zhBloom = (await readCards(page, ['topic-30']))['topic-30'];
      t.check(
        '中文: full-bloom card aria-label, meta and garland aria are localized (满园花开, 已学会 7 个, 已探索 7 / 7 个)',
        ['一周七天', '7 个词条', '已学会 7 个', '已探索 7 / 7 个', '满园花开：全部词条已学会'].every((part) =>
          zhBloom.linkAria.includes(part),
        ) &&
          zhBloom.meta.includes('已学会 7 个') &&
          zhBloom.meta.includes('已探索 7 / 7 个') &&
          zhBloom.garland.ariaLabel === 'Days of the Week：已探索 7 / 7 个词条' &&
          zhBloom.garland.role === 'progressbar' &&
          zhBloom.garland.valuetext === '100%' &&
          zhBloom.garland.grown === 10,
        zhBloom.garland.ariaLabel,
      );
      t.check(
        '中文: theme stays dark, full-bloom layer still present, html lang zh-CN',
        zhBloom.bloomCount === 1 && zhBloom.linkClass.includes('is-full-bloom') && (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark',
        zhBloom.linkClass,
      );
      // Clicking the toolbar language switch scrolls back to the top; bring the card
      // back into the viewport for the Chinese evidence screenshot.
      await page.locator('.group-card-wrap').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await sleep(150);
      await t.shot('full-bloom-zh');

      await clearSearch(page);
      const zhAll = await readCards(page, IDS);
      const zhTotals = await readPage(page);
      t.check(
        '中文: 43 cards, states unchanged (3 complete / 1 growing / 39 dormant), exactly one bloom',
        zhTotals.wraps === 43 &&
          zhTotals.byState.complete === 3 &&
          zhTotals.byState.growing === 1 &&
          zhTotals.byState.dormant === 39 &&
          zhTotals.bloomLayers === 1,
        JSON.stringify(zhTotals.byState),
      );
      t.check(
        '中文: garland aria labels localized for complete / growing / dormant groups',
        zhAll['topic-35'].garland.ariaLabel === 'Greetings and Interjections：已探索 9 / 9 个词条' &&
          zhAll['topic-34'].garland.ariaLabel === 'Opinions and Suggestions：已探索 8 / 8 个词条' &&
          zhAll['topic-14'].garland.ariaLabel === 'Learning a Language：已探索 3 / 6 个词条' &&
          zhAll['topic-41'].garland.ariaLabel === 'Measurements：已探索 0 / 7 个词条',
        JSON.stringify({
          almost: zhAll['topic-35'].garland.ariaLabel,
          partial: zhAll['topic-14'].garland.ariaLabel,
          dormant: zhAll['topic-41'].garland.ariaLabel,
        }),
      );
      t.check(
        '中文: 100%-explored non-bloom groups say 正在抽芽 and never claim 满园花开',
        zhAll['topic-35'].linkAria.includes('已学会 8 个') &&
          zhAll['topic-35'].linkAria.includes('已探索 9 / 9 个') &&
          zhAll['topic-35'].linkAria.includes('正在抽芽') &&
          !zhAll['topic-35'].linkAria.includes('满园花开') &&
          zhAll['topic-34'].linkAria.includes('已学会 0 个') &&
          zhAll['topic-34'].linkAria.includes('正在抽芽') &&
          !zhAll['topic-34'].linkAria.includes('满园花开') &&
          zhAll['topic-34'].bloomCount === 0 &&
          zhAll['topic-35'].bloomCount === 0 &&
          zhAll['topic-14'].bloomCount === 0 &&
          zhAll['topic-41'].bloomCount === 0,
        zhAll['topic-35'].linkAria,
      );
      const zhOverflow = await noOverflow(page);
      t.check('中文: no horizontal overflow', zhOverflow.ok, JSON.stringify(zhOverflow));
      await t.shot('topics-garden-zh', { fullPage: true });
      await clickLang(page, 'EN');

      // --- dark screenshots of the other states ---
      for (const [title, slug] of [
        ['Learning a Language', 'partial-50'],
        ['Greetings and Interjections', 'almost-complete-no-bloom'],
        ['Opinions and Suggestions', 'complete-no-bloom'],
        ['Measurements', 'zero-dormant'],
      ]) {
        await filterGroup(page, title);
        await t.shot(slug);
      }
      await clearSearch(page);

      // --- light theme ---
      const darkBloom = initial['topic-30'];
      const theme = await toggleTheme(page);
      t.check('theme toggle switches the library to light', theme === 'light', theme);
      const light = await readCards(page, IDS);
      const lightTotals = await readPage(page);
      const lightBloom = light['topic-30'];
      t.check(
        'light theme: states, garland and the single bloom layer are unchanged',
        lightTotals.theme === 'light' &&
          lightTotals.bloomLayers === 1 &&
          lightTotals.fullBloomCards === 1 &&
          lightTotals.byState.complete === 3 &&
          lightTotals.byState.growing === 1 &&
          lightTotals.byState.dormant === 39 &&
          lightBloom.bloomCount === 1 &&
          lightBloom.linkClass.includes('is-full-bloom') &&
          lightBloom.garland.grown === 10 &&
          lightBloom.garland.ariaLabel === 'Days of the Week: 7 of 7 entries explored',
        JSON.stringify(lightTotals.byState),
      );
      t.check(
        'light theme: bloom card + halo use light tokens (backgrounds differ from dark), animation still applied',
        lightBloom.cardBg !== darkBloom.cardBg &&
          lightBloom.bloom.backgroundImage !== darkBloom.bloom.backgroundImage &&
          lightBloom.bloom.animationName === 'garden-bloom-breathe',
        JSON.stringify({ cardChanged: lightBloom.cardBg !== darkBloom.cardBg, haloChanged: lightBloom.bloom.backgroundImage !== darkBloom.bloom.backgroundImage }),
      );
      t.check(
        'light theme: non-bloom groups still have no bloom layer',
        ['topic-34', 'topic-35', 'topic-14', 'topic-41'].every((id) => light[id].bloomCount === 0 && !light[id].linkClass.includes('is-full-bloom')),
        'no-bloom',
      );
      t.check('light theme: no horizontal overflow', (await noOverflow(page)).ok, 'noOverflow');
      await t.shot('topics-garden-light', { fullPage: true });
      await filterGroup(page, 'Days of the Week');
      await t.shot('full-bloom-light');
      await clearSearch(page);

      // --- reduced motion (fresh context, same user, dark/EN defaults) ---
      const reduced = await t.openPage({ label: 'reduced', auth: t.user, reducedMotion: 'reduce' });
      await openRoute(reduced, '/topics');
      await reduced.waitForFunction((n) => document.querySelectorAll('.group-card-wrap').length === n, TOTAL_GROUPS);
      const reducedBloom = (await readCards(reduced, ['topic-30']))['topic-30'];
      t.check(
        'reduced motion: full-bloom layer remains but its breathe animation is disabled (animation none, opacity 0.94)',
        reducedBloom.bloomCount === 1 &&
          reducedBloom.bloom.animationName === 'none' &&
          reducedBloom.bloom.opacity === '0.94' &&
          reducedBloom.linkClass.includes('is-full-bloom'),
        JSON.stringify({ animation: reducedBloom.bloom.animationName, opacity: reducedBloom.bloom.opacity }),
      );
      const reducedDurations = reducedBloom.wrapTransition.split(',').map((value) => parseFloat(value) || 0);
      t.check(
        'reduced motion: card wrapper no longer lifts and its transition duration is collapsed to ~0 (global 0.01ms reduced-motion rule)',
        reducedBloom.wrapTransform === 'none' && reducedDurations.every((value) => value <= 0.001),
        `${reducedBloom.wrapTransform}/${reducedBloom.wrapTransition}`,
      );
      t.check(
        'reduced motion: garland state + aria unchanged and no horizontal overflow',
        reducedBloom.state === 'complete' &&
          reducedBloom.garland.grown === 10 &&
          reducedBloom.garland.ariaLabel === 'Days of the Week: 7 of 7 entries explored' &&
          (await noOverflow(reduced)).ok,
        reducedBloom.garland.ariaLabel,
      );
      await t.shotPage(reduced, 'full-bloom-reduced');
      await reduced.close();
    },
  },

  {
    id: 'GARDEN-02',
    title:
      'combo celebration: triggers at the 10th and 20th consecutive correct (once per milestone), holds auto-advance ~1600ms, adds no layout shift, NEXT hit-testable, no retrigger on revisit or language switch',
    tag: 'garden02',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const page = t.page;
      const session = await startDirect(page, 'topics', 'topic-07', 'en-zh', 20);
      await waitQuestion(page, 1);
      const entries = await entriesForSession(page, session);
      const q1 = await questionInfo(page);
      t.check(
        'round setup: 20 shuffled questions from topic-07 (en-zh)',
        session.plannedCount === 20 && entries.length === 20 && q1.number === 1 && q1.total === 20,
        JSON.stringify({ planned: session.plannedCount, n: entries.length, q: q1.text }),
      );

      // Q1..Q9 correct, manual NEXT after each.
      const early = [];
      for (let i = 0; i < 9; i += 1) {
        await waitQuestion(page, i + 1);
        await submitAnswer(page, entries[i], true);
        early.push(await page.locator('.combo-celebration').count());
        await page.getByRole('button', { name: 'Next', exact: true }).click();
      }
      await waitQuestion(page, 10);
      t.check('no celebration on any of the first 9 consecutive correct answers', early.every((n) => n === 0), early.join(','));
      t.check('Combo metric reads x9 on Q10 before the milestone answer', (await metrics(page)).map.Combo === 'x9', (await metrics(page)).map.Combo);

      // Q10: the milestone answer.
      const before = await layoutSnapshot(page);
      const t0 = Date.now();
      await submitAnswer(page, entries[9], true);
      await page.waitForSelector('.combo-celebration');
      const tCeleb = Date.now();
      const combo = await celebrationInfo(page);
      const after = await layoutSnapshot(page);
      const fb = await feedbackState(page);

      t.check('10th consecutive correct shows exactly one celebration', combo.count === 1, String(combo.count));
      t.check(
        'celebration is an accessible status announcement (role=status, aria-live=polite, aria-atomic, aria-label)',
        combo.role === 'status' && combo.ariaLive === 'polite' && combo.ariaAtomic === 'true' && combo.ariaLabel === EN_COMBO.aria,
        JSON.stringify({ role: combo.role, live: combo.ariaLive, atomic: combo.ariaAtomic, label: combo.ariaLabel }),
      );
      t.check(
        'celebration copy (EN) is the 10-in-a-row praise',
        combo.title === EN_COMBO.title && combo.body === EN_COMBO.body,
        `${combo.title} | ${combo.body}`,
      );
      t.check(
        'celebration renders 14 decorative petals, hidden from assistive tech',
        combo.petals === 14 && combo.petalsAriaHidden === 'true',
        JSON.stringify({ petals: combo.petals, hidden: combo.petalsAriaHidden }),
      );
      t.check(
        'celebration is a fixed, click-through overlay that stays inside the viewport',
        combo.position === 'fixed' && combo.pointerEvents === 'none' && combo.inViewport,
        JSON.stringify({ position: combo.position, pointerEvents: combo.pointerEvents, inViewport: combo.inViewport }),
      );
      t.check(
        'celebration adds no layout shift (toolbar, prompt, answers, progress, nav, metrics, stage, page height unchanged)',
        sameLayout(before, after) && before.celebrationCount === 0 && after.celebrationCount === 1,
        JSON.stringify({ before, after }),
      );
      t.check(
        'NEXT stays enabled and is the top hit target while the celebration is visible',
        combo.next?.enabled === true && combo.next?.hitSelf === true,
        JSON.stringify(combo.next),
      );
      t.check(
        'success feedback still shows as a floating card alongside the celebration',
        fb.present && fb.title === 'Correct!' && fb.position === 'fixed',
        JSON.stringify({ title: fb.title, position: fb.position }),
      );
      t.check('Combo metric reads x10 on the milestone answer', (await metrics(page)).map.Combo === 'x10', (await metrics(page)).map.Combo);
      const ov = await noOverflow(page);
      t.check('no horizontal overflow while the celebration is visible', ov.ok, JSON.stringify(ov));
      await t.shot('combo-10-celebration');

      // Hold: still on Q10 one second after the celebration appeared.
      const remaining = 1000 - (Date.now() - tCeleb);
      if (remaining > 0) await sleep(remaining);
      const at1000 = await questionInfo(page);
      const at1000Count = await page.locator('.combo-celebration').count();
      t.check(
        'auto-advance is held: still on Q10 with the celebration visible 1s after it appeared',
        at1000.number === 10 && at1000Count === 1,
        JSON.stringify({ q: at1000.text, celebration: at1000Count, elapsedMs: Date.now() - tCeleb }),
      );
      await waitAdvance(page, 10);
      const tAdvance = Date.now();
      await waitQuestion(page, 11);
      const hold = tAdvance - tCeleb;
      const total = tAdvance - t0;
      t.check(
        'auto-advance then proceeds to Q11 after the combo hold (design 1600ms; accepted band 1300–2600ms)',
        hold >= 1300 && hold <= 2600,
        JSON.stringify({ holdMs: hold, totalMs: total }),
      );
      t.check('celebration clears after advancing; Q11 has no celebration', (await page.locator('.combo-celebration').count()) === 0, 'cleared');
      t.info('auto-advance timing', { holdMs: hold, totalMs: total });

      // Language switch after the milestone must not re-show the celebration.
      await clickLang(page, '中文');
      await page.waitForFunction(() => (document.querySelector('.question-mark')?.textContent || '').includes('11 / 20'));
      const zhCounter = await counterText(page);
      t.check(
        'language switch after the milestone keeps Q11 and does not re-show the celebration',
        /第\s*11\s*\/\s*20\s*题/.test(zhCounter) && (await page.locator('.combo-celebration').count()) === 0,
        zhCounter,
      );
      await clickLang(page, 'EN');
      await closeQuizSettings(page);
      await waitQuestion(page, 11);

      // Revisit the milestone question: no retrigger, no resumed auto-advance.
      await page.getByRole('button', { name: 'Previous', exact: true }).click();
      await waitQuestion(page, 10);
      await sleep(1100);
      const revisit = await questionInfo(page);
      t.check(
        'revisiting the milestone question does not retrigger the celebration or resume auto-advance',
        revisit.number === 10 && (await page.locator('.combo-celebration').count()) === 0,
        JSON.stringify({ q: revisit.text, celebration: await page.locator('.combo-celebration').count() }),
      );
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await waitQuestion(page, 11);

      // Q11..Q19: combo keeps growing, celebration never returns.
      const later = [];
      for (let i = 10; i < 19; i += 1) {
        await waitQuestion(page, i + 1);
        await submitAnswer(page, entries[i], true);
        later.push(await page.locator('.combo-celebration').count());
        await page.getByRole('button', { name: 'Next', exact: true }).click();
      }
      await waitQuestion(page, 20);
      t.check(
        'no second celebration for Q11–Q19 (combo continues beyond 10)',
        later.every((n) => n === 0),
        later.join(','),
      );

      await submitAnswer(page, entries[19], true);
      await page.waitForSelector('.combo-celebration');
      await sleep(250);
      const q20 = await questionInfo(page);
      const q20Combo = (await metrics(page)).map.Combo;
      const combo20 = await celebrationInfo(page);
      t.check(
        'Q20 (combo x20) shows the 20-tier milestone celebration once (20 petals, 20-in-a-row copy/aria)',
        q20.number === 20 &&
          q20Combo === 'x20' &&
          combo20.count === 1 &&
          combo20.tier === '20' &&
          combo20.title === EN_COMBO_20.title &&
          combo20.body === EN_COMBO_20.body &&
          combo20.ariaLabel === EN_COMBO_20.aria &&
          combo20.petals === 20,
        JSON.stringify({ q: q20.text, combo: q20Combo, celebration: { tier: combo20.tier, title: combo20.title, petals: combo20.petals } }),
      );
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      const results = await waitResults(page);
      t.check(
        'round finishes with 20/20 results and no celebration on the results screen',
        /20 \/ 20/.test(results.ring) && (await page.locator('.combo-celebration').count()) === 0,
        results.ring,
      );
      await t.shot('results');
    },
  },

  {
    id: 'GARDEN-03',
    title:
      'combo celebration is non-blocking: NEXT advances immediately during the hold, OK works after a wrong answer; sound follows the Sound effects switch (chime + applause on, muted off, persisted)',
    tag: 'garden03',
    async run(t) {
      const page = t.page;
      const session = await startDirect(page, 'topics', 'topic-07', 'en-zh', 20);
      await waitQuestion(page, 1);
      const entries = await entriesForSession(page, session);
      await answerCorrectRun(page, entries, 1, 9);
      await waitQuestion(page, 10);

      const bg = page.getByRole('checkbox', { name: 'Sound effects', exact: true });
      const bgCount = await bg.count();
      t.check('Sound effects switch is present in the quiz toolbar and on by default', bgCount === 1 && (await bg.isChecked()), `count=${bgCount}`);

      // --- sound ON (default) at the milestone ---
      const audioBefore = (await qaState(page)).audio;
      await submitAnswer(page, entries[9], true);
      await page.waitForSelector('.combo-celebration');
      const tCeleb = Date.now();
      const audioAfter = (await qaState(page)).audio;
      const deltaTypes = audioAfter.types.slice(audioBefore.types.length);
      const deltaFreq = audioAfter.frequencies.slice(audioBefore.frequencies.length).map(String);
      t.check(
        'sound on: Q10 plays the success chime + combo arpeggio + applause sparkle in the shared AudioContext (4 triangle + 6 sine, optional UI tick)',
        (audioAfter.oscillators - audioBefore.oscillators === 10 || audioAfter.oscillators - audioBefore.oscillators === 11) &&
          audioAfter.contexts - audioBefore.contexts === 0 &&
          deltaTypes.filter((type) => type === 'triangle').length === 4 &&
          deltaTypes.filter((type) => type === 'sine').length >= 6 &&
          deltaTypes.every((type) => type === 'triangle' || type === 'sine'),
        JSON.stringify({ oscillators: audioAfter.oscillators - audioBefore.oscillators, contexts: audioAfter.contexts - audioBefore.contexts, types: deltaTypes, frequencies: deltaFreq }),
      );
      t.check(
        'sound on: success chime 329.63 / 392 / 493.88, combo arpeggio 523.25 / 659.25 / 783.99 / 1046.5 and applause sparkle 1046.5 / 1318.51 / 1567.98 are all scheduled',
        ['329.63', '392', '493.88', '523.25', '659.25', '783.99', '1046.5', '1318.51', '1567.98'].every((frequency) => deltaFreq.includes(frequency)),
        deltaFreq.join(','),
      );

      await page.evaluate(() => {
        document.querySelector('.combo-celebration').__qaMark = 'combo-10';
      });
      await t.shot('combo-10-sound-on');

      // --- 中文 copy/aria while the celebration is visible (no remount) ---
      await clickLang(page, '中文');
      await page.waitForFunction(() => (document.querySelector('.combo-celebration__title')?.textContent || '').trim() === '连对 10 题！');
      const zh = await celebrationInfo(page);
      t.check(
        '中文: celebration title/body/aria localize live without remounting the celebration',
        zh.count === 1 &&
          zh.title === ZH_COMBO.title &&
          zh.body === ZH_COMBO.body &&
          zh.ariaLabel === ZH_COMBO.aria &&
          zh.marked === 'combo-10' &&
          zh.petals === 14 &&
          zh.role === 'status' &&
          zh.ariaLive === 'polite',
        JSON.stringify({ title: zh.title, body: zh.body, aria: zh.ariaLabel, marked: zh.marked }),
      );

      // --- NEXT during the celebration ---
      const visibleBeforeClick = await page.locator('.combo-celebration').count();
      const tClick = Date.now();
      await page.getByRole('button', { name: '下一题', exact: true }).click();
      await page.waitForFunction(
        () => /第\s*11\s*\/\s*20\s*题/.test((document.querySelector('.question-mark')?.textContent || '').replace(/\s+/g, ' ')),
        null,
        { timeout: 3000 },
      );
      const nextMs = Date.now() - tClick;
      t.check(
        'NEXT (下一题) advances immediately while the celebration is visible — no waiting for the 1600ms hold',
        visibleBeforeClick === 1 && tClick - tCeleb < 1450 && nextMs < 900,
        JSON.stringify({ clickedAtMs: tClick - tCeleb, advanceMs: nextMs }),
      );
      t.check('manual NEXT clears the celebration overlay', (await page.locator('.combo-celebration').count()) === 0, 'cleared');

      // --- OK usability after a wrong answer (no celebration overlay left) ---
      await submitAnswer(page, entries[10], false);
      const wrongFb = await feedbackState(page);
      const ok = page.locator('.feedback__ok');
      const okState = await ok.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return {
          count: document.querySelectorAll('.feedback__ok').length,
          text: (el.textContent || '').trim(),
          disabled: el.disabled,
          hitSelf: hit ? hit.closest('button') === el : false,
          hit: hit ? `${hit.tagName.toLowerCase()}.${String(hit.className || '').split(' ')[0]}` : null,
        };
      });
      t.check(
        'wrong answer after the combo shows 答错了。 and a hit-testable 确定 (OK) button; the celebration overlay is gone',
        wrongFb.present &&
          wrongFb.title === '答错了。' &&
          okState.count === 1 &&
          okState.text === '确定' &&
          okState.disabled === false &&
          okState.hitSelf === true &&
          (await page.locator('.combo-celebration').count()) === 0,
        JSON.stringify({ title: wrongFb.title, ok: okState }),
      );
      await ok.click();
      await page.waitForFunction(
        () => /第\s*12\s*\/\s*20\s*题/.test((document.querySelector('.question-mark')?.textContent || '').replace(/\s+/g, ' ')),
        null,
        { timeout: 3000 },
      );
      t.check(
        'OK (确定) advances to Q12 with no celebration/overlay left behind',
        (await page.locator('.combo-celebration').count()) === 0 && (await counterText(page)).includes('12 / 20'),
        await counterText(page),
      );

      // --- sound OFF: a fresh context (device default on), toggle off, reload, play a 10-question round ---
      const off = await t.openPage({ label: 'sound-off', auth: t.user });
      const offSession1 = await startDirect(off, 'topics', 'topic-07', 'en-zh', 10);
      await waitQuestion(off, 1);
      t.check('sound-off context: a fresh context starts with the switch on (device default)', offSession1.plannedCount === 10 && (await off.getByRole('checkbox', { name: 'Sound effects', exact: true }).isChecked()), `planned=${offSession1.plannedCount}`);
      await off.getByRole('checkbox', { name: 'Sound effects', exact: true }).click();
      await off.waitForFunction(() => localStorage.getItem('ket-words:background-sound') === '0');
      t.check(
        'toggling Sound effects off unchecks it and stores ket-words:background-sound=0',
        (await off.getByRole('checkbox', { name: 'Sound effects', exact: true }).isChecked()) === false &&
          (await off.evaluate(() => localStorage.getItem('ket-words:background-sound'))) === '0',
        'stored 0',
      );
      await off.reload({ waitUntil: 'networkidle' });
      await off.waitForSelector('.quiz-toolbar');
      t.check(
        'sound preference survives a reload (switch still off)',
        (await off.getByRole('checkbox', { name: 'Sound effects', exact: true }).isChecked()) === false,
        'still off after reload',
      );

      const offSession = await startDirect(off, 'topics', 'topic-07', 'en-zh', 10);
      await waitQuestion(off, 1);
      const offEntries = await entriesForSession(off, offSession);
      const audio0 = (await qaState(off)).audio;
      await answerCorrectRun(off, offEntries, 1, 9);
      await waitQuestion(off, 10);
      await submitAnswer(off, offEntries[9], true);
      await off.waitForSelector('.combo-celebration');
      const offCombo = await celebrationInfo(off);
      const audio1 = (await qaState(off)).audio;
      t.check(
        'sound off: the 10-combo celebration still appears with its full copy and petals',
        offCombo.count === 1 && offCombo.title === EN_COMBO.title && offCombo.body === EN_COMBO.body && offCombo.petals === 14,
        JSON.stringify({ title: offCombo.title, petals: offCombo.petals }),
      );
      t.check(
        'sound off: neither the success chime nor the combo applause creates audio (0 new oscillators/gains; the first gesture may still unlock the shared AudioContext)',
        audio1.oscillators === audio0.oscillators && audio1.gains === audio0.gains && audio1.contexts - audio0.contexts <= 1,
        JSON.stringify({ before: { contexts: audio0.contexts, oscillators: audio0.oscillators, gains: audio0.gains }, after: { contexts: audio1.contexts, oscillators: audio1.oscillators, gains: audio1.gains } }),
      );
      await t.shotPage(off, 'combo-10-sound-off');
      const offResults = await waitResults(off, { timeout: 6000 });
      t.check(
        'sound-off round: the celebration holds, then auto-advances to 10/10 results',
        /10 \/ 10/.test(offResults.ring) && (await off.locator('.combo-celebration').count()) === 0,
        offResults.ring,
      );
      await off.close();
    },
  },

  {
    id: 'GARDEN-04',
    title:
      'reduced-motion + Chinese + light-theme combo celebration: still ribbon/petals, localized copy/aria, light palette, no overflow, auto-advance to results',
    tag: 'garden04',
    async run(t) {
      const reduced = await t.openPage({ label: 'reduced', auth: t.user, reducedMotion: 'reduce' });
      const session = await startDirect(reduced, 'topics', 'topic-07', 'en-zh', 10);
      await waitQuestion(reduced, 1);
      const entries = await entriesForSession(reduced, session);
      await answerCorrectRun(reduced, entries, 1, 9);
      await waitQuestion(reduced, 10);
      await clickLang(reduced, '中文');
      await reduced.waitForFunction(() =>
        /第\s*10\s*\/\s*10\s*题/.test((document.querySelector('.question-mark')?.textContent || '').replace(/\s+/g, ' ')),
      );

      await submitAnswer(reduced, entries[9], true);
      await reduced.waitForSelector('.combo-celebration');
      const tCeleb = Date.now();
      const combo = await celebrationInfo(reduced);
      t.check(
        '中文 (reduced motion): celebration shows localized title/body/aria as a status announcement',
        combo.count === 1 &&
          combo.title === ZH_COMBO.title &&
          combo.body === ZH_COMBO.body &&
          combo.ariaLabel === ZH_COMBO.aria &&
          combo.role === 'status' &&
          combo.ariaLive === 'polite' &&
          combo.ariaAtomic === 'true' &&
          combo.petals === 14,
        JSON.stringify({ title: combo.title, aria: combo.ariaLabel }),
      );
      t.check(
        'reduced motion: ribbon and petals are not animated (animation-name none); petals remain as a still burst (opacity 0.85, transformed)',
        combo.ribbonAnimation === 'none' &&
          combo.petalAnimation === 'none' &&
          combo.petalOpacity === '0.85' &&
          combo.petalTransform !== 'none',
        JSON.stringify({ ribbon: combo.ribbonAnimation, petal: combo.petalAnimation, opacity: combo.petalOpacity, transform: combo.petalTransform }),
      );
      t.check(
        'reduced motion: the ribbon is still visible, fixed, click-through and inside the viewport',
        combo.position === 'fixed' && combo.pointerEvents === 'none' && combo.inViewport,
        JSON.stringify({ position: combo.position, pointerEvents: combo.pointerEvents, inViewport: combo.inViewport }),
      );

      const darkPalette = { titleColor: combo.titleColor, ribbonBackground: combo.ribbonBackground };
      await reduced.evaluate(() => {
        document.querySelector('.combo-celebration').__qaMark = 'combo-10';
      });
      await reduced.locator('.theme-toggle:visible').first().click();
      await reduced.waitForFunction(() => document.documentElement.dataset.theme === 'light');
      // The title color follows the light palette after a short paint settle; wait for
      // the final computed value instead of racing the theme repaint.
      await reduced.waitForFunction(
        () => getComputedStyle(document.querySelector('.combo-celebration__title')).color === 'rgb(120, 53, 15)',
        null,
        { timeout: 1500 },
      );
      const light = await celebrationInfo(reduced);
      t.check(
        'light theme: the celebration stays on screen (same node) and switches to the light palette',
        light.count === 1 &&
          light.marked === 'combo-10' &&
          light.titleColor === 'rgb(120, 53, 15)' &&
          light.ribbonBackground !== darkPalette.ribbonBackground &&
          light.titleColor !== darkPalette.titleColor,
        JSON.stringify({ titleColor: light.titleColor, darkTitleColor: darkPalette.titleColor, backgroundChanged: light.ribbonBackground !== darkPalette.ribbonBackground }),
      );
      t.check(
        'light theme + reduced motion: still no animation on the ribbon or petals',
        light.ribbonAnimation === 'none' && light.petalAnimation === 'none',
        `${light.ribbonAnimation}/${light.petalAnimation}`,
      );
      const ov = await noOverflow(reduced);
      t.check('no horizontal overflow while the Chinese celebration is visible in the light theme', ov.ok, JSON.stringify(ov));
      await t.shotPage(reduced, 'combo-10-zh-light-reduced');

      const results = await waitResults(reduced, { timeout: 6000 });
      const holdMs = Date.now() - tCeleb;
      t.check(
        'reduced motion: the celebration still holds, then auto-advances to the 10/10 results screen',
        /10 \/ 10/.test(results.ring) && (await reduced.locator('.combo-celebration').count()) === 0 && holdMs >= 1300,
        JSON.stringify({ ring: results.ring, holdMs }),
      );
      await t.shotPage(reduced, 'results-zh');
      await reduced.close();
    },
  },
];
