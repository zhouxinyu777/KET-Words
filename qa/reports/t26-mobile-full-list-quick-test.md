# t26 / t27 QA verification — phone quiz toolbar, FULL LIST language reveal, library Quick Test

- **Task:** t27 (independent QA verification of t26), owner `qa-v9`, 2026-12-22.
- **Verdict:** **PASS** — all acceptance criteria verified; **no product defects found**.
  Residual checks that only a real phone/browser layout can answer are listed in §7.
- **Scope verified:** the uncommitted t26 frontend changes (11 modified files + new
  `src/pages/QuickTestPage.tsx`). QA changes are confined to `qa/**`; no product source,
  server, docs, README, package metadata, or `.qa/` runtime dependency was changed by t27.
- **No browser automation:** no Playwright, Chromium, `qa.cmd e2e`, `qa/e2e/**`, or
  screenshot update was run or produced for this phase. Verification used Vitest + jsdom,
  source/CSS static checks, TypeScript, Vite build, plan check, guard self-test and the
  isolated MySQL test DB.

## 1. Commands and results

| Command | Result | Evidence |
|---|---|---|
| `pnpm test` | **PASS** — 13 files / 149 tests (`src/App.test.tsx` 40, `src/styles.test.ts` 12) | `qa/artifacts/logs/t27-vitest-final.log` |
| `pnpm exec vitest run --config qa/frontend/vitest.config.ts` | **PASS** — 2 files / 20 tests (`t26-ui.test.tsx` 5 jsdom + `t26-static.test.ts` 15 source/CSS) | `qa/artifacts/logs/t27-qa-frontend-final.log` |
| `pnpm typecheck` | **PASS** — exit 0 | `qa/artifacts/logs/t27-typecheck-final.log` |
| `pnpm build` | **PASS** — exit 0; `dist/assets/index-BL76Lkin.css` 90.24 kB, `index-DnFTfjYY.js` 400.66 kB | `qa/artifacts/logs/t27-build-final.log` |
| `node qa/tools/check-plan.mjs` | **PASS** — 16/16 requirements, 97 cases, E01–E26, matrix/plan agree | `qa/artifacts/logs/t27-plan-final.log` |
| `node qa/tools/check-guards.mjs` | **PASS** — 28 checks (isolation guards) | `qa/artifacts/logs/t27-guards-final.log` |
| `node qa/tools/reset-test-db.mjs` | **PASS** — `ket_words_test` recreated + migrated + seeded; counts 3 libraries / 76 groups / 2,843 entries; `ket_words` unchanged | `qa/artifacts/logs/t27-db-reset.log` |
| Compliance capture | docs/server/README/package status clean; no Playwright refs in product diff; no QA ports left listening | `qa/artifacts/logs/t27-compliance.txt` |

The API regression suite was **not** re-run: t26 is frontend-only (no `server/**`, schema or
API contract change). The test DB was still reset and verified, and `ket_words` was
snapshotted before/after by `reset-test-db.mjs`.

## 2. UI-14 — Mobile quiz toolbar (one line, icon-only Settings/Exit, scrollbar, order)

Source and test evidence:

- **One-line collapsed bar.** `src/styles.css` base keeps the settings panel visible on
  desktop (`.quiz-toolbar__settings { display:flex }`) and hides the toggle
  (`.quiz-settings-toggle { display:none }`). In `@media (max-width: 920px)` the **last**
  `.quiz-toolbar` rule in cascade order sets `position:relative; flex:1 1 auto;
  flex-wrap:nowrap; gap:4px; min-width:0; max-width:100%`; an earlier legacy `wrap` rule is
  overridden (pinned by `t26-static.test.ts` → "keeps the collapsed toolbar on one line
  with truncating labels"). Scope/mode `.toolbar-label`s are the only flexible items
  (`flex:0 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis`); Settings/Exit are
  `flex-shrink:0`, ≥36×36 px, and the divider is hidden at ≤560 px.
- **Icon-only semantics.** React keeps the text spans (`.quiz-settings-toggle__text`,
  `.quiz-settings-toggle__chevron`, `.quiz-toolbar__exit-label`) in the DOM and hides them
  only in the ≤920 px stylesheet. Settings keeps `aria-label="Settings"` +
  `title={m.quiz.settingsTitle}` (`Show or hide test settings`); Exit keeps
  `aria-label`/`title` `Exit test and return to Unit 01` and a `LogOut` icon with
  `aria-hidden="true"`. The scope and mode labels remain direct children of the toolbar
  before the controls; DOM order is labels → Settings toggle → settings panel → Exit.
- **Secondary controls reachable.** Audio (`Play pronunciation`), Auto-play word audio,
  Background sounds, theme and Language all remain inside `.quiz-toolbar__settings`;
  `aria-expanded`/`aria-controls` drive `.is-open`. jsdom tests confirm Enter and Space on
  the focused Settings button both open and close the panel, and that the controls are
  inside the controlled panel. On phones the panel is `position:absolute; top:calc(100% +
  6px); left/right:0; z-index:40` so opening it never wraps the bar.
- **Scrollbar suppression with scrolling kept.** `@media (max-width: 920px)` hides the
  scrollbar for `.quiz-main` and `html:has(.quiz-main)` (`scrollbar-width:none`,
  `-ms-overflow-style:none`, `::-webkit-scrollbar{display:none}`), plus the
  `html.quiz-route` fallback for browsers without `:has`. No `.quiz-main` rule sets
  `overflow(-x/-y):hidden`. `App.tsx` adds `<QuizRouteClass />`, toggling `quiz-route` on
  `document.documentElement` while `pathname.startsWith('/test/')` and removing it on
  cleanup; the jsdom test confirms the class is present on a quiz and gone after clicking
  Exit to `/units/unit-01`.
- **Compact spacing and progress/counter order preserved.** ≤920 px reduces stage padding,
  zeroes prompt word/gloss-block margins, and tightens prompt/answers/progress gaps; no
  position/order rule changed. The JSX order is `.quiz-progress-wrap` → `.prompt-row` →
  `.answers` → `.question-mark` → `.quiz-nav` (the spelling path also keeps the counter
  after the form). Both the product test `places round progress above the prompt and the
  question counter below the answers, before navigation` and the QA UI-14 test assert the
  order, `aria-valuenow=1` progressbar and `Question 1 of 10` counter.

Evidence: `src/App.test.tsx` (`collapses the secondary quiz controls behind an accessible
settings toggle on mobile`, `places round progress above the prompt and the question
counter below the answers, before navigation`), `src/styles.test.ts` (`keeps the collapsed
toolbar on one line with icon-only Settings and Exit`, `hides the quiz page scrollbar on
phones without removing scrolling`), `qa/frontend/t26-ui.test.tsx` (`[UI-14] …`),
`qa/frontend/t26-static.test.ts` (`UI-14 mobile quiz toolbar CSS (static)`).

## 3. UI-15 — FULL LIST language visibility and reveal controls

Source and test evidence:

- **Independent switches, default shown.** `GroupPage` holds `showEnglish` and `showChinese`
  (both `useState(true)`) plus separate `revealedEnglish`/`revealedChinese` sets. Two
  `type="button"` toggles sit in a `role="group"` labelled
  `Show or hide English and Chinese`, each with `aria-pressed` and a state-dependent
  localized `aria-label`/`title`; visible copy is `En` and `中文` (`lang="zh-Hans"`).
  Keyboard support is native button operation plus explicit `:focus-visible` outlines.
- **Per-entry reveal and re-hide.** When English is hidden, every row renders a
  `Reveal English` button (`.entry-reveal--english`); clicking/Enter adds only that entry id
  to `revealedEnglish` and shows the term (now itself a button labelled `Hide English`) and
  its `AudioButton`. Activating that term button (Space in the QA test) removes the id and
  hides the term/audio again. The Chinese path is identical (`Reveal Chinese` →
  clickable clue `Hide Chinese`), with the clue rendered as a button only while revealed.
- **Global reset.** `toggleGlobalEnglish` calls `setRevealedEnglish(new Set())` and
  `toggleGlobalChinese` calls `setRevealedChinese(new Set())`; toggling the global switch
  therefore shows/hides all rows for that language and clears per-row reveals. Tested by
  revealing two rows, flipping the global switch off/on and confirming all rows are hidden
  with `Reveal English` buttons (same for Chinese).
- **Audio hidden with English.** The `AudioButton` for non-roots entries is rendered only
  inside the `englishVisible` branch; when English is hidden no `.audio-button` exists in
  any row. Revealing one row restores that row's audio only.
- **Chinese hidden keeps POS.** The gloss renders the `pos-badge` whenever `pos.length > 0`
  *before* the `chineseVisible` branch; hiding Chinese removes only the clue (`.gloss__clue`)
  while the POS badge and English term remain. The test asserts the POS text remains.
- **Status, streak, search and filters intact.** Status pill and `StreakPips` stay on every
  row. When English is hidden, pips switch to the generic `Correct answers in a row: 2 of 2`
  label so the hidden term is not leaked. The QA test (with one entry at a 2-correct streak)
  verifies `Learned` status/pips, types the hidden clue into search (1 result), clears it,
  and exercises the Learned (1), New (n−1) and All (n) status filters while English is
  hidden. Switching to 中文 updates the visibility group's accessible name, button names
  and labels.
- **Mobile row order.** Desktop keeps `minmax(160px,1.1fr) minmax(0,1.55fr) auto`. At
  ≤700 px `.entry-row` becomes two columns; `.entry-row__word` is column 1 / row 1,
  `.entry-row__gloss` is column 2 / row 1 (`justify-self:end; text-align:right`), and
  `.entry-row__status` spans `1 / -1` on row 2 as a left-aligned wrapping row. The old
  full-width gloss row is gone. DOM order remains word → gloss → status; only the grid
  placement changes.

Evidence: `src/App.test.tsx` (`switches English and Chinese visibility independently in the
FULL LIST`), `src/styles.test.ts` (`swaps gloss and status on phones while desktop keeps
three columns`, `styles the En / 中文 visibility switches and per-entry reveal targets`),
`qa/frontend/t26-ui.test.tsx` (`[UI-15] …`), `qa/frontend/t26-static.test.ts` (`UI-15
FULL LIST language visibility CSS and source (static)`).

## 4. UI-16 — Library Quick Test setup page

Source and test evidence:

- **Inline launcher removed.** `BankPage.tsx` no longer imports or renders `TestLauncher`;
  no `.launcher` / `Number of questions` remains on `/units`, `/topics`, `/roots`. A
  `btn-primary library-header__quick-test` link with a `Zap` icon sits inside
  `.library-header__copy` after the `Library facts` list and before `LearnedSummary`,
  pointing to `quickTestPath(bank)` (`/quick-test/:bank`, added in `src/lib/banks.ts`).
- **Routes.** `App.tsx` registers three protected routes inside `Layout`:
  `/quick-test/units`, `/quick-test/topics`, `/quick-test/roots`. `QuickTestPage` uses the
  document title, a back link to `bankPath(bank)`, a `Navigate` fallback when the library
  is missing, and reuses `TestLauncher` with `scopeId="all"` and the library entries.
- **Scope all stays 10/20.** `TestLauncher` still computes `allowsAll = scopeId !== 'all'`;
  the QA test confirms the setup pages offer only `10` and `20` (no `All`) for all three
  libraries. With the default `en-zh` account mode the Start link is
  `/test/<bank>/all/en-zh?count=10`.
- **Settings/start/exit.** On `/quick-test/topics` the QA test selects Spelling, 20
  questions and Shuffle off → Start link `/test/topics/all/spelling?count=20&shuffle=0`;
  clicking it opens `Question 1 of 20` and posts `/api/sessions` with
  `{scopeType:'library', libraryId:'topics', mode:'spelling', plannedCount:20, shuffle:false}`.
  The quiz Exit link returns to `/topics` (library, not the setup page). The Back link on
  the setup page returns to the library; the product `accountDefaultMode.test.tsx` also
  covers default-mode propagation through `/quick-test/units`.
- **Group pages unchanged.** `GroupPage.tsx` still renders its own `TestLauncher` with
  `scopeId={group.id}` and `scopeEntries={group.entries}`. The QA test verifies
  `/units/unit-01` still shows its launcher with `10`, `20`, `All` and Start
  `/test/units/unit-01/en-zh?count=10`; the product test `offers All for group scopes, runs
  every entry, and keeps whole-library tests at 10/20` remains green.

Evidence: `src/App.test.tsx` (`shows a Quick Test button in every library header and no
inline launcher`, `sets up a whole-library test on the dedicated quick-test page`,
`offers All for group scopes…`), `src/accountDefaultMode.test.tsx` (quick-test route),
`src/styles.test.ts` (`styles the library Quick Test header button and setup page`),
`qa/frontend/t26-ui.test.tsx` (`[UI-16] …`), `qa/frontend/t26-static.test.ts` (`UI-16 Quick
Test page CSS and source (static)`).

## 5. Coverage review of the t26 tests

The frontend-authored additions cover every acceptance item and were independently re-run:

| Area | t26 test coverage | Independent QA check |
|---|---|---|
| Toolbar labels/icon-only DOM/ARIA, panel reachability, scrollbar class lifecycle, order | `src/App.test.tsx` mobile settings + progress/counter tests | `t26-ui.test.tsx` `[UI-14]` (keyboard Enter/Space, DOM order, aria/title, route-class cleanup) |
| Responsive CSS (nowrap cascade, ellipsis, absolute panel, 36px controls, scrollbar, compact spacing) | `src/styles.test.ts` mobile/compact suites | `t26-static.test.ts` `UI-14` (additional cascade/order/no-overflow-hidden assertions) |
| FULL LIST defaults, independent toggles, reveal/re-hide, global reset, audio/POS, search/filter, 中文 | `src/App.test.tsx` FULL LIST test; `styles.test.ts` row order | `t26-ui.test.tsx` `[UI-15]` (keyboard reveal/re-hide, learned/streak state, status filter while hidden) + `t26-static.test.ts` `UI-15` |
| Quick Test absent on libraries; header link all three; setup page settings/start/back/exit; group launcher | `src/App.test.tsx` Quick Test tests + accountDefaultMode + counts test | `t26-ui.test.tsx` `[UI-16]` loops all three libraries, checks header placement, back link, 10/20 only, start/exit, group `All` |

No untested acceptance item was found. Two test-suite observations:

1. **Non-blocking, pre-existing test stability flake.** The first full-suite run had
   `src/i18n/i18n.test.tsx` fail once on `document.title` (expected `首页 · KET Words`,
   received the loading title), 148/149. That test file and its code path are unchanged by
   t26; the file passed 5/5 isolated reruns and the full suite then passed 149/149 twice
   (`t27-vitest-final.log`, `t27-vitest-rerun.log`). The failed output is retained as
   `qa/artifacts/logs/t27-vitest-flake-attempt1.log` for transparency. It is an existing
   title-effect timing race, not a regression in the t26 behavior.
2. **CSS-only claims.** jsdom has no layout engine; "one line", the toolbar's real width,
   scrollbar rendering, and the mobile row visual swap are proven by static CSS assertions,
   not by a rendered viewport. See §7.

## 6. Traceability updates

- `qa/traceability/requirements-matrix.md` — added **R16** (v7), edge case **E26**, case
  index entries **UI-14/UI-15/UI-16**, and t27 evidence.
- `qa/traceability/acceptance-test-plan.md` — added the v7 addendum with detailed cases
  **UI-14**, **UI-15**, **UI-16** and the verification run summary.
- `qa/tools/check-plan.mjs` — validates **R1–R16** (expected count 16, requirement regex
  accepts R16).
- `qa/README.md` — v7 addendum, 16 requirements / 26 edge cases, `qa/frontend/` suite
  description and command.
- `qa/frontend/` (new, untracked — captain should include these in integration):
  `vitest.config.ts`, `t26-ui.test.tsx`, `t26-static.test.ts`.
- Plan check after the update: **16/16 requirements, 97 cases, E01–E26, PLAN CHECK PASS**.

## 7. Residual real-device checks (not possible in jsdom / not run by policy)

These are not failures; they need a real phone browser (or a later authorized browser
phase) to confirm rendering:

1. **Toolbar on narrow phones (320–390 px):** scope + mode labels truncate cleanly with an
   ellipsis, no horizontal overflow or unintended wrapping of the topbar/toolbar, and the
   Settings/Exit 36 px targets remain comfortably tappable (also with long localized mode
   names such as 中文 “混合练习”).
2. **Settings panel overlay:** opening Settings shows all secondary controls above the
   quiz content without clipping/being hidden behind other layers or blocking answer/NEXT
   interaction, on both dark and light themes.
3. **Scrollbar suppression:** the page scrollbar/indicator is actually hidden in mobile
   Safari and Chrome (including the `:has` path and the `html.quiz-route` fallback), while
   scrolling on a short viewport still reaches PREVIOUS/NEXT and the answer area.
4. **Visual mobile FULL LIST row swap at ≤700 px:** `[word + audio] [gloss]` on row 1 and
   `[status + streak]` row 2 look coherent with long words/clues and hidden-field reveal
   buttons; right-aligned gloss is legible; no overflow at 320–390 px.
5. **Focus visibility and screen-reader announcements** with a real keyboard/VoiceOver/
   TalkBack (focus rings on visibility toggles/reveal buttons and the effect of
   `aria-pressed` state changes).
6. **Quick Test header button layout** inside the library header on mobile/desktop and
   actual browser Back/forward navigation around `/quick-test/:bank` and the started quiz.

## 8. Compliance and data safety

- **No Playwright/Chromium/e2e:** no `qa.cmd e2e`, `qa/e2e/run-e2e.mjs` or browser binary
  was invoked; `qa/frontend` uses Vitest/jsdom only; no Playwright/Chromium/Puppeteer
  imports exist in the QA suite (`qa/artifacts/logs/t27-compliance.txt`); the product diff
  contains no Playwright references.
- **No screenshot/doc updates:** `docs/screenshots/` latest mtime remains 2026-12-21
  23:58:44 and `qa/artifacts/screenshots/` 2026-12-21 23:58:46; `git status` is clean for
  `docs/`, `server/`, `README.md`, `package.json`, `index.html`, `public/`,
  `vite.config.ts`, `tsconfig.server.json`. No server or API files changed.
- **Database safety:** `ket_words` was only snapshotted (12 tables before/after, unchanged);
  `ket_words_test` was dropped/recreated, migrated and seeded (3 libraries / 76 groups /
  2,843 entries) by `node qa/tools/reset-test-db.mjs`. No QA server was left running on
  3101/5174, and the user-owned Vite server on 5173 was not touched.
- **No commits:** all t26/t27 changes remain in the working tree for captain integration;
  no `.env`, `.agents/`, `skills-lock.json`, or `.qa/` files were committed or modified.
