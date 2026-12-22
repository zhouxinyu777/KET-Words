# t23 — QA verification: priority selection + quiz refinements (no browser)

Task: **t23** — independently verify t21 (New → Learning → Learned priority selection) and
t22 (option reset, mobile quiz/settings, progress/counter swap, every-10 combo, mobile
audio, sprouting decorators) for the latest user request.
Owner: qa-v7. Date: 2026-12-22 (Asia/Shanghai; command logs use UTC).
Verdict: **PASS** — all four acceptance criteria satisfied; **0 product defects**; three
low-severity test-depth notes (none blocking) are listed in §8.

- Code under test: `HEAD ac5cd94` (feat: add Word Garden motivation effects) **plus** the
  uncommitted t21/t22 working-tree changes (`server/src/routes/sessions.ts`,
  `server/API.md`, `src/**`). QA did not edit product code.
- Environment: Node 26.15.1, pnpm 12.30.1, MySQL 8.4.13 at 127.0.0.1:3306; QA backend on
  `127.0.0.1:3101`; isolated database `ket_words_test`.
- QA changes are confined to `qa/**`. No Playwright, Chromium, headless browser, `qa.cmd
  e2e`, or screenshot update was run (evidence in §6).

## 1. Commands and results

| # | Command | Result | Evidence |
|---|---|---|---|
| 1 | `node qa/tools/run-api-tests.mjs --file qa/tests/priority.test.mjs` | **exit 0** — 4 tests, 4 pass; DB reset; `ket_words` unchanged | `artifacts/logs/t23-api-priority-iter1.log` |
| 2 | `node qa/tools/run-api-tests.mjs` (full suite) | **exit 0** — 11 files, **55 tests, 55 pass**; `ket_words` unchanged | `artifacts/logs/t23-api-full.log` |
| 3 | `pnpm test` | **exit 0** — **13 files, 142 tests, 142 pass** | `artifacts/logs/t23-vitest.log` |
| 4 | `pnpm typecheck` | **exit 0** | `artifacts/logs/t23-typecheck.log` |
| 5 | `pnpm build` | **exit 0** — built in 527 ms; `index-De02xQ-I.css` 87.11 kB, `index-6aBPAK_U.js` 395.07 kB | `artifacts/logs/t23-build.log` |
| 6 | `node qa/tools/check-guards.mjs` | **exit 0** — GUARDS PASS (28 checks) | `artifacts/logs/t23-guards.log` |
| 7 | `node qa/tools/check-plan.mjs` | **exit 0** — 15/15 requirements, 94 cases, E01–E25, PLAN CHECK PASS | `artifacts/logs/t23-plan.log` |
| 8 | `node qa/tools/reset-test-db.mjs --json` | **exit 0** — `ket_words_test` dropped/recreated/migrated/seeded; 3 libraries / 76 groups / 2,843 entries; all user tables empty; `protectedUnchanged: true` | `artifacts/logs/t23-db-reset-final.log` |
| 9 | Static isolation checks (git + SHA-256) | docs/root README unchanged; 150 QA screenshots byte-identical; no t23 log mentions Playwright/Chromium/headless; no e2e log modified | `artifacts/logs/t23-static-checks.log` |

Summary file: `artifacts/logs/t23-verification-summary.txt`. Archived copies for integration
(the repo's `*.log` ignore rule does not cover these): `qa/artifacts/t23-api-tests-final.txt`,
`t23-api-priority-final.txt`, `t23-vitest-final.txt`, `t23-typecheck-final.txt`,
`t23-build-final.txt`, `t23-guards-final.txt`, `t23-plan-final.txt`, `t23-db-reset-final.txt`,
`t23-static-checks-final.txt`, `t23-verification-summary-final.txt`,
`t23-baseline-screenshots-final.txt`. No active listener remained on 3101/3102 after the
runs; user services on 3001 and the user Vite on 5173 were left alone.

## 2. API/DB — COUNT-08 (R14)

New file `qa/tests/priority.test.mjs` (4 tests, all `[COUNT-08]`). Group tier state is built
through the **real answer API**; library tier state stages `user_entry_progress` rows
directly in `ket_words_test` (via `qa/lib/mysql.mjs`, test DB only) so tier boundaries are
reachable without hundreds of requests. All selection/order assertions go through
`POST /api/sessions`; mistakes are cross-checked against `GET /api/mistakes`.

| Test | What it proves |
|---|---|
| `[COUNT-08] group All orders New → Learning → Learned and shuffle only reorders within tiers` | `roots/prefixes` (19 entries; 8 New, 6 Learning, 5 Learned): `plannedCount:"all"` and `null` return every entry in New → Learning → Learned source order, not plain source order; `shuffle:true` keeps the same 19 entries and the 8/6/5 tier slices, randomizes order inside tiers and never crosses tiers. |
| `[COUNT-08] group 10/20 fill New then Learning then Learned; shuffle preserves tier priority` | 10 = all 8 New (source order) + 2 random Learning (source order), no Learned; shuffle keeps the New block first; 20 requested on the 19-entry group resolves to 19 in full tier order. Fresh 3 New + 4 Learning + 12 Learned state: 10 = 3 New + 4 Learning + 3 Learned; shuffle keeps 3/4/3 contiguous tiers. |
| `[COUNT-08] library 10/20 fill New → Learning → Learned; shuffle never changes the selection at a tier boundary` | `roots` (104 entries) with 8 New (2 stored as zero-seen progress rows, 6 with no row) + 12 Learning + 84 Learned: 10 = 8 New + 2 Learning; 20 = exactly 8 New + 12 Learning (ids 1–20) with **identical selected set** for `shuffle:false` and `shuffle:true`, only within-tier order changes. Second state 4 New + 6 Learning + 94 Learned: 10 = 4 New + 6 Learning; 20 = 4 New + 6 Learning + 10 Learned, source order inside tiers, shuffle keeps 4/6/10 tiers. Zero-seen rows are selected as New. |
| `[COUNT-08] mistakes re-tests are unchanged: all active mistakes newest-first, never tiered` | A wrong once, B learned-then-wrong, C wrong, D learned-never-wrong: re-test returns exactly `[C, B, A]` newest-first, equals `GET /api/mistakes`, excludes D; `shuffle:true` keeps the same 3-entry pool. |

Full-suite regression: all 51 pre-existing API/DB tests still pass with the new selection
semantics (55 total, 11 files); no existing test needed modification. The runner reset
`ket_words_test` before each run and verified `ket_words` by per-table row-count snapshot
before/after (`unchanged: OK` in both logs).

## 3. Frontend — R15 behaviors, tests inspected and results

`pnpm test` (Vitest/jsdom): 13 files / 142 tests pass. Source files were read alongside the
tests to check the tests actually exercise the implementation.

| Required behavior | Test evidence (file → test) | Static/source confirmation | Verdict |
|---|---|---|---|
| Option reset/remount per question | `src/App.test.tsx` → “starts each new question with fresh options and clears focus/selection carry-over”: focused/selected option, NEXT, then every second-question option node is a different DOM element, enabled, without `is-correct`/`is-wrong`/`is-dimmed`, not focused, no `.feedback`, focus outside the answer group; PREVIOUS still reopens read-only feedback. `src/styles.test.ts` → hover rules exist only inside `@media (hover: hover)` (exactly two `.answer:hover` rules, dark + light); touch gets `:active` inside `@media (hover: none)`. | `src/pages/QuizPage.tsx`: option keys `q${index}-…`, spelling form/input keys per index, blur effect on index change; CSS hover rules only in the hover-capable media block. | **PASS** |
| Progress bar above prompt / counter below answers | `src/App.test.tsx` → “places round progress above the prompt and the question counter below the answers, before navigation”: DOM order `.quiz-progress-wrap` → `.prompt-row` → `.answers` → `.question-mark` → `.quiz-nav` on Q1 and Q2; progressbar aria 0/1/10 then 2; “1 / 10” then “2 / 10”; “Question 1/2 of 10”. | `QuizPage.tsx` renders that order for meaning and spelling modes. | **PASS** |
| Collapsible mobile settings / compact quiz / scrollbar | `src/App.test.tsx` → “collapses the secondary quiz controls behind an accessible settings toggle on mobile”: Settings button `aria-expanded=false`, `aria-controls` → panel, scope/mode/Exit outside panel, Play/Auto-play/Background/theme/language inside; toggling flips expanded + `.is-open` twice. `src/styles.test.ts` → menu hidden on desktop and behind toggle at ≤920px (`display:none`, `.is-open` flex, `order:10`, `flex-basis:100%`), compact spacing at ≤920 and ≤560, hidden scrollbars (`scrollbar-width: none`, `-ms-overflow-style: none`, `::-webkit-scrollbar` for `.quiz-main` and `html:has(.quiz-main)`) with no `overflow:hidden` on `.quiz-main`. | `QuizFrame` uses `useId`; CSS rules at `src/styles.css` 5964–6170. | **PASS** (responsive media queries are checked statically; jsdom cannot evaluate them) |
| Every-10 combo milestones | `src/lib/garden.test.ts` → “fires at every positive multiple of 10 and nowhere else” (false at 1/5/9/11/15/19/21/29/31; true at 10/20/30/40/50), “fires once for each milestone within the same streak” (10/10/20/20/30 → 10/20/30), “lets a new streak celebrate 10 again after the set is cleared on a wrong answer”. `src/App.test.tsx` → 10-answer round (10 in a row!, dynamic aria, 14 petals, applause once; no retrigger on PREVIOUS/NEXT or 中文 switch), 20-answer round (10 then 20 with “20 in a row!”, aria count, applause twice, NEXT finishes), wrong-answer-at-10 round (x0, no celebration; new streak 11–20 celebrates 10 again), “holds auto-advance for 1600ms…” (Q10 correct → Q11 after ≥1500 ms and <4000 ms, celebration cleared), silent celebration when Background sounds off (no chime/applause calls). | `src/lib/garden.ts` `shouldCelebrateCombo` (multiple-of-milestone + `celebrated` set); `QuizPage.tsx` `COMBO_CELEBRATION_ADVANCE_MS = 1600`, milestone set cleared on wrong answer, `playComboApplause` gated by `backgroundSound`; i18n copy/aria functions take the achieved count; reduced-motion rules at `styles.css` 5868–5894 (`animation:none`, static petals, opacity 0.85). | **PASS** (notes §8) |
| Shared AudioContext / first-gesture unlock / speech priming | `src/lib/audio.test.ts` (8 tests): chime = 1 context + 3 triangle oscillators 880/1174.66/1567.98 with gain envelopes; 2 chimes + applause reuse 1 context and never close it; closed context recreated; suspended context resumed on each use; `unlockAudio()` creates/resumes and later chime/applause reuse it; missing/broken Web Audio degrades (`unsupported`/`failed`/`false`). `src/lib/speech.test.ts` (5 tests): en-GB then en-US then any English then lang hint; silent prime utterance volume 0; `voiceschanged` picks a voice; prime is idempotent; `speakWord` reuses voice, cancels prior speech, rate 0.85; failures return false. `src/App.test.tsx` → “primes Web Audio and speech on the first user gesture…”: nothing on render, first click calls `unlockAudio` + `primeSpeech` once, later clicks do not re-prime, manual pronunciation calls `speakWord`; auto-play tests gate speech to en-zh + per-user setting and skip revisits. | `src/components/AudioUnlock.tsx` listens once (capture) for pointer/touch/mouse/key/click and removes all listeners after the first; `AppRoutes` mounts `<AudioUnlock />`; `audio.ts` one lazy module-level shared context; `speech.ts` sticky preferred voice + one-time silent priming. | **PASS** |
| All-explored garden decorators vs full bloom | `src/lib/garden.test.ts`: 3/3 explored & 0 learned → `state:complete`, `fullBloom:false`, `sprouting:true`; all learned → bloom true / sprouting false; partial → neither; empty → neither; `isSprouting` needs practiced ≥ total and learned < total; malformed counts capped. `src/App.test.tsx` → “grows an explore garland…”: unit-01 learned → `is-full-bloom`, 2 blossoms, no sprout artefacts; unit-04 all explored once → `is-sprouting`, `data-garden-stage="sprouting"`, 4 garland shoots, 0 blossoms, 0 learned, botanical sprouting aria copy; unit-02 half explored → growing/neither; unit-03 → dormant; 中文 switch localizes labels/aria. `src/styles.test.ts` → sprouting stage theme-aware CSS and reduced-motion `animation:none`. | `src/lib/garden.ts` `isSprouting` + `sprouting`; `GardenGarland.tsx` `garden-garland--sprouting` + 4 sprouts, blossoms only when `fullBloom`; `BankPage.tsx` `is-sprouting`/`data-garden-stage`/group-card-sprout; CSS 6172–6276. | **PASS** |

Source-review result: the t21/t22 implementations match their reported contracts. No
functional defect was found. The render/lifecycle tests exercise the new keys, blur effect,
timer hold, ref-based milestone set, shared-context lifecycle, speech priming and garden
state classes; the responsive CSS is pinned by `styles.test.ts` but cannot execute media
queries in jsdom.

## 4. t21 backend review notes

- Tier classification is `learned = 1` → Learned; else `seen_count > 0` → Learning; else
  New; the query already returns rows in `order_index, id` source order.
- Limited selections compute `remaining = min(requested, pool size)` and consume New →
  Learning → Learned; random pick within each tier is independent of `shuffle`; with
  `shuffle:false` the picked ids are re-emitted in source order. Group All uses the same
  three tiers and is never interleaved across tiers.
- Mistakes branch is untouched apart from the shared `shuffle` helper: active mistakes
  (`active = 1 AND learned = 0`), newest-first, shuffle randomizes the whole pool.
- `server/API.md` and the sessions route comment document exactly these rules.

## 5. t22 frontend review notes

- `App.tsx` mounts `AudioUnlock` for both guest and signed-in routes.
- `QuizPage.tsx`: per-question option/spelling keys; blur of answer-area focus; progress
  above prompt, counter below answers; Settings panel with `useId` + `aria-expanded`; combo
  milestone set (cleared on wrong), 1600 ms hold + normal 800 ms auto-advance, normal
  background-sound gating; `ComboCelebration` receives the achieved streak.
- `audio.ts`: one lazy shared context, `unlockAudio`, `resetAudioSession` (tests only),
  no per-call close; `ensureRunning` resumes suspended/interrupted contexts.
- `speech.ts`: module-level preferred voice, one-time silent prime, `voiceschanged` retry,
  language/voice selection order.
- `garden.ts`/`GardenGarland.tsx`/`BankPage.tsx`: `sprouting` is true only when
  `practiced >= total && learned < total` in a non-empty group; full bloom remains
  `learned === total`; shoots/blossoms are mutually exclusive; labels/aria and light/dark
  and reduced-motion rules added.
- Tests cover the changes above; no product source was modified by QA.

## 6. No browser automation / no docs or screenshot changes

`qa/artifacts/logs/t23-static-checks.log` records:

- `git diff --name-only HEAD -- docs README.md docs/screenshots` → **(none)**;
  `git status --porcelain` for docs, root README, `docs/screenshots`, `qa/artifacts/screenshots`,
  `qa/e2e`, and the e2e summary JSON files → **(none)**.
- All **150** files in `qa/artifacts/screenshots` have the same SHA-256 as the phase
  baseline taken before any command ran (baseline: `t23-baseline-screenshots.txt`).
- No t23 log contains `playwright`, `chromium`, `headless`, or `puppeteer`.
- No e2e log was modified during the phase (mtime check).
- Commands actually run this phase were Node `node:test` API/MySQL suites, Vitest/jsdom,
  TypeScript, Vite build, and the MySQL reset script — no browser executable was launched.
- Port 3101/3102 have no listener after the phase; the user services on 3001 and Vite 5173
  were not contacted.

## 7. Isolation and database state

- All API runs used `ket_words_test` only; the runner dropped/recreated it before each run,
  applied the 2 migrations, reseeded 3 libraries / 76 groups / 2,843 entries, and compared
  `ket_words` row counts before/after (`unchanged: OK`).
- `priority.test.mjs` stage-writes progress rows only for its freshly registered users in
  `ket_words_test`; no test touches `ket_words`.
- After verification, `node qa/tools/reset-test-db.mjs --json` left `ket_words_test` clean:
  3 libraries, 76 groups (30/43/3), 2,843 entries (1486/1253/104), 0 users / sessions /
  answers / progress / mistakes; `protectedUnchanged: true` for `ket_words`. Full details:
  `qa/artifacts/logs/t23-db-reset-final.log`.

## 8. Gaps, observations, defects

**Product defects: 0.** No blocking findings; downstream work can proceed.

Low-severity test-depth gaps (not product defects):

1. **30-combo is tested at the decision-function level only.** `garden.test.ts` covers
   10/20/30/40/50 and duplicate suppression through `shouldCelebrateCombo`; the jsdom
   `App.test.tsx` milestone tests cover 10 and 20 (the 20-question round cannot reach 30).
   The component uses the same function, so risk is low.
2. **Combo reduced motion has no dedicated automated assertion.** The rule exists in
   `src/styles.css` (`.combo-celebration__ribbon` and `.combo-petal` `animation:none`,
   static petal, opacity 0.85) and was verified by source review; `styles.test.ts` only
   asserts reduced motion for the sprouting stage. The prior browser case GARDEN-04
   exercised it in t18 but was not re-run in t23.
3. **1600 ms hold is measured as a band.** The jsdom test asserts Q10 → Q11 elapsed
   ≥1500 ms and <4000 ms; the exact design constant (1600 ms) was confirmed by source
   review, not by an exact fake-timer test.
4. **Responsive behavior is not browser-executed in this phase.** Mobile collapse,
   compact spacing and hidden scrollbars are covered by a jsdom DOM-toggle test plus CSS
   source assertions; media-query behavior and real-device audio unlock await a browser
   phase (intentionally out of scope here).

Minor QA-maintenance note: the older App test title “celebrates the 10-answer combo once
per round…” now describes only the within-round non-retrigger check; the new every-10
semantics are covered by the added tests. No action required for this task.

## 9. Traceability and QA files changed

- `qa/tests/priority.test.mjs` — new `[COUNT-08]` API/DB tests.
- `qa/tests/README.md` — new row, test count, staging note.
- `qa/traceability/requirements-matrix.md` — added R14 (priority selection) and R15 (quiz
  UX refinements); revised R13/E22/E23 for every-10 combo + sprouting; added E24/E25; case
  index updated (UI-13, COUNT-08, COMBO-02, AUDIO-07, GARDEN-05).
- `qa/traceability/acceptance-test-plan.md` — v6 addendum with detailed cases COUNT-08,
  UI-13, COMBO-02, AUDIO-07, GARDEN-05 and a supersession note for the t18 combo/audio
  expectations.
- `qa/tools/check-plan.mjs` — validates R1–R15 (and the new requirements' coverage).
- `qa/README.md` — v6 addendum.
- `qa/reports/t23-priority-quiz.md` — this report.
- Logs (ignored by git per `qa/.gitignore`, present on disk): `qa/artifacts/logs/t23-*`.
- No files outside `qa/**` were changed by QA; the only other working-tree changes are the
  t21/t22 product edits that were already present at phase start.

## 10. Final verdict

**PASS.** t21 and t22 are independently verified for the latest request: tier-priority
selection and ordering (group/library, 10/20/All, shuffle within tiers, tier fill-up,
zero-seen = New, mistakes unchanged) is proven by 4 new API/DB tests and the full 55-test
API suite; the frontend changes are covered by 142 passing Vitest/jsdom tests, typecheck
and build exit 0, and CSS/source review. No browser automation or screenshot/docs update
occurred; `ket_words` remained untouched and `ket_words_test` was reset and documented.
