# KET Words — design notes

This is the working design for the KET Words app. It records the decisions behind the interface and the test engine so later changes stay consistent.

## Product goal

Help an A2 Key learner spend a few focused minutes testing vocabulary, see what needs review, and feel progress accumulate. The source material has three different ways of organising vocabulary, so those become **three separate libraries**, each with its own groups, tests, and progress:

1. **Unit Words** — the core list by study unit.
2. **Topic Words** — vocabulary grouped by everyday topics.
3. **Roots & Affixes** — prefixes, roots, and suffixes.

The libraries are not mixed into one test in v1. This keeps "test this unit/topic" simple and makes each section's progress meaningful on its own.

## Experience principles

- **One decision at a time.** Home chooses a library; a library page chooses a unit/topic or a whole-library test; the test focuses on one question.
- **Practice-first, not statistics-first.** Progress is visible, but the main call to action is always "start a test".
- **No fabricated learning content.** The supplied lists provide a term and a Chinese meaning. The app adds pronunciation via the browser and structural hints, but does not invent phonetics or examples.
- **Forgiving scoring.** Spelling accepts equivalent entries with the same meaning and common variant forms. Recall never offers a synonym as a wrong option.
- **Quietly local.** No account, no network calls at runtime, progress stored in the browser.

## Visual language

**Warm editorial study desk** — paper, type, a little ink, and colour used to signal the library.

- Background: warm cream `#f4efe3`, with very soft lime/amber atmospheric gradients.
- Ink: deep green-black `#1d2b24`; primary surfaces: `#fffdf8`.
- Hero: deep forest `#173b31` with lime `#dceca0` highlights and amber `#eab34f` accents.
- Library tones:
  - Units — forest green
  - Topics — terracotta
  - Roots — indigo
- Display type: **Fraunces Variable** (English headings, headwords, card titles, score numerals).
- Interface type: **DM Sans Variable**; Chinese text falls back to the platform's Chinese sans; no extra Chinese webfont is downloaded.
- Shape: 22–32 px corner radii on large cards, fine warm borders, deep low-opacity shadows, paper-white floating cards.
- Texture: a subtle dot field behind the hero, monogram mark, tiny italic ordinals, dashed separators. No stock illustrations.
- Interaction: understated lift on hover, a short rise-in on page load, strong focus rings. All motion is reduced to near-zero when `prefers-reduced-motion` is set.
- Layout: 1160 px content column. Desktop uses a top navigation pill; at 820 px and below it becomes a fixed five-item bottom navigation. Test screens switch to a focus layout with an Exit control and no navigation.
- Sections use a shared tone system (`bank-tone--units/topics/roots`) so primary buttons, chips, rings, bars, and progress markers take the library accent.

## Information architecture

| Route | Screen | Purpose |
|---|---|---|
| `/` | Home | Greeting, daily goal, word of the day, overview stats, three library cards, smart review, recent tests |
| `/units` `/topics` `/roots` | Library | Library stats, whole-library test builder, searchable group grid |
| `/:bank/:groupId` | Group | Group header, group-scoped test builder, searchable/filterable entry list |
| `/test/:bank/:scopeId/:mode?count=10` | Test | Validated quiz session or results |
| `/progress` | Progress | Per-library/all summary, mastery, accuracy by mode, review list, history, reset |

The mode parameter is one of `en-zh`, `zh-en`, `spelling`, `mixed`. `scopeId` is either a group id or `all`.

## Domain model

```ts
type BankId = 'units' | 'topics' | 'roots';
type PracticeMode = 'en-zh' | 'zh-en' | 'spelling';
type SessionMode = PracticeMode | 'mixed';

interface Entry {
  id: string;          // bank:group:slug[-2]
  bank: BankId;
  groupId: string;
  term: string;        // display form, e.g. "advertisement/ad", "e-, ex-"
  variants: string[];  // accepted spelling forms, including term
  pos: string[];       // leading part-of-speech labels; empty for roots
  clue: string;        // Chinese clue without the leading labels, e.g. "广告"
}
```

- Group ids: `unit-01` … `unit-30`, `topic-01` … `topic-43`, `prefixes`, `word-roots`, `suffixes`.
- Topic groups keep an English `title` and a Chinese `titleZh` (for example "Food and Drink" + "食物和饮"). Unit groups are just "Unit NN".
- A Chinese gloss is `pos` badges + `clue`. The full gloss used in answer comparisons is derived, not stored separately.
- IDs include the bank and group, and a `-2` suffix when the same spelling occurs twice in a group (e.g. the two `miss` entries in Unit 17). Progress therefore follows the entry, not the spelling.

### Parsing

`scripts/build-vocab.mjs` reads the three UTF-8 text files:

- Unit headers: `Unit NN`; entries are `term | gloss`.
- Topic headers: `N English title 中文标题`; entries are `term | gloss`.
- Roots section headers: `前缀`, `词根`, `后缀`.
- Leading POS labels are peeled from the gloss with a whitelist of tokens (`n`, `v`, `adj`, `adv`, `prep`, `pron`, `conj`, `num`, `int`, `modal`), including slash-separated combinations.
- Slash/comma/parenthesis variants are expanded for spelling. A few parenthesised abbreviations get one extra accepted form.

The generated file is `src/data/generated.ts`; it contains the complete 2,843-entry dataset. It is committed so the app builds without running the parser, but `pnpm data:build` regenerates it deterministically.

## Question engine

1. **Pick entries.** Weighted sampling without replacement:
   - unseen: 5
   - seen: `max(0.8, 5 - level)`, plus 0.8 if wrong answers exceed correct answers
   - practised in the last 12 h: ×0.35; 12–24 h: ×0.65.
2. **Choose a mode.** For mixed, the three modes are balanced across the selected entries (e.g. 4 meaning / 3 recall / 3 spelling for a 10-question round).
3. **Build the prompt.**
   - Meaning match: show the term; options are full Chinese glosses, with POS badges.
   - Word recall: show the gloss; options are terms.
   - Spelling: show the gloss + a shape hint (letters become `•`); accept normalised variants.
4. **Pick distractors.** Same group first, then the whole bank. Candidates that share the target's full gloss (same POS set + clue) are never used as wrong options. Duplicate option values are skipped.
5. **Accept answers.**
   - Spelling: lower-case, NFKC, hyphens/dots/brackets become spaces, apostrophes are optional, whitespace is collapsed. The accepted set includes all variants of all same-gloss entries in that bank.
   - Multiple choice: compare the selected option value; options are already canonical.

Every round records an answer as it is submitted, so leaving mid-test still keeps entry and daily statistics. A completed test adds a session record with bank, scope, mode, score, and total.

## Mastery and statistics

- Each entry has `level` (0–5), `seen`, `correct`, `wrong`, `correctStreak`, and `lastPractisedAt`.
- Correct: level +1 (max 5); incorrect: level −1 (min 0). Mastered means level ≥ 4.
- `modeStats` are kept per bank and mode; `dailyStats` per local calendar day; `practiceDays` powers the streak; `sessions` keeps the latest 20 and `totalSessions` the all-time count.
- A day streak counts back from today, or from yesterday if today has no practice yet. Two missed days break it.
- Progress is validated before use. Unknown shapes, wrong versions, negative numbers, and invalid sessions are ignored or clamped, so edited storage cannot crash a quiz.

## Design system pieces

- `Button` styles are CSS classes (`btn`, plus `btn--lime/ghost-light/ink/accent/primary/ghost/danger/ghost-danger`).
- `Gloss` renders POS badges + Chinese clue; `MasteryDots`, `MasteryBar`, `MasteryRing`, `StatusPill`, and `ProgressBar` share the tone variables.
- `TestLauncher` is shared by library and group pages. It controls mode, requested question count, and displays the actual capped count. The URL keeps the requested count (10/20); the quiz page caps it to the number of entries in scope.
- `AudioButton` uses `SpeechSynthesisUtterance` with `en-GB`, is disabled when unavailable, and is hidden for root/affix entries.
- Icons come from Lucide; no icon font or remote asset is loaded.

## Accessibility notes

- Every screen has an `h1`; quiz questions have a visually hidden page `h1` and a focused instruction so keyboard/screen-reader users land on the next task.
- Feedback is announced through a live region; the Next button receives focus after an answer.
- Results heading receives focus when the round ends.
- Inputs have visible labels or hidden labels, search fields are labelled, chips use `aria-pressed`, and progress elements have ARIA progressbar labels.
- The skip link moves focus to the main landmark without touching the hash router.
- Decorative icons are hidden from assistive technology.
- The mobile test layout omits the persistent navigation; Exit is always available in the quiz top bar.

## Testing and QA

- Unit tests cover the data pipeline results, quiz invariants across every group/mode, progress reducers/validation, statistics, and date logic.
- Integration tests cover home, navigation/search/filtering, meaning-match answering and local persistence, spelling feedback, invalid routes, and reset.
- Production browser QA: full desktop and mobile flows in headless Chrome, checking console errors and horizontal overflow at every major screen. Screenshots live in `docs/screenshots/`.

## Deferred decisions

- Cross-library "due for review" tests (deliberately excluded from v1).
- Server sync/accounts; current persistence is browser-local.
- Enriching the lists with verified phonetics and examples.
- Import/export of progress and per-library reset.
- Deployment workflow and custom domain; the build is static and Pages-ready.
