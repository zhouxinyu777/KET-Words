# v5 verification report — Word Garden motivation effects (R13)

Task: **t18 [qa-v6]** — independent QA verification of the Word Garden effects implemented
in t17: explore garland on group cards, full-bloom backdrop, and the 10-answer combo
celebration. Owner: qa-v6. Date: 2026-12-21 (final runs ~15:52–15:59 UTC / 23:52–23:59
Asia/Shanghai). **Verdict: PASS — R13 verified, 0 unresolved product defects, no product
code changed by QA.**

- Implementation under test (t17, frontend-only): `src/lib/garden.ts`,
  `src/components/GardenGarland.tsx`, `src/pages/BankPage.tsx`, `src/pages/QuizPage.tsx`,
  `src/lib/audio.ts`, `src/styles.css`, `src/i18n/{en,zh}.ts`. No API/schema/scoring
  change; the API suite is unchanged.
- Frontend under test: production build from the current working tree —
  `pnpm build` exit 0, 2290 modules, `dist/assets/index-BEUU6Tsx.css` (82.60 kB) +
  `dist/assets/index-aHWnWiLm.js` (391.70 kB). No `src/**` file was newer than the build.
- Environment: isolated **`ket_words_test`** MySQL DB (3 libraries / 76 groups / 2,843
  entries) + QA backend on **`127.0.0.1:3101`** (test env; auto-started and stopped by the
  runner), headless system Chrome (`playwright-core@1.66.1`), viewports **1440×960**
  (desktop) and **390×844** (mobile). `ket_words` was snapshotted before/after every
  DB-touching run and **never changed**; the user's Vite on 5173 and the user backend on
  3001 were never contacted. QA changed only `qa/**`; nothing was committed.

## Files delivered (only `qa/**`)

New:

- `qa/e2e/specs/garden.mjs` — **GARDEN-01…GARDEN-04** (6 browser runs, 149 checks,
  30 screenshots).
- `qa/reports/word-garden.md` — this report.
- `qa/artifacts/e2e-summary-t18-final.json` — archived copy of the final full-run
  summary (`qa/artifacts/e2e-summary.json` is the same final run).
- 30 new screenshots `qa/artifacts/screenshots/garden-*`.

Modified:

- `qa/e2e/run-e2e.mjs` — registers the garden spec (suite 42 cases / 61 runs →
  **46 cases / 67 runs**).
- `qa/tools/check-plan.mjs` — supports R13 and the `GARDEN` case prefix (`plan` now
  reports 13/13 requirements, 89 cases, E01–E23).
- `qa/traceability/requirements-matrix.md` — R13 row, E22/E23, case index.
- `qa/traceability/acceptance-test-plan.md` — new section P with GARDEN-01…GARDEN-04.
- `qa/traceability/fixtures.md` — v5 Word Garden fixtures (seed matrix, aria strings,
  combo/audio expectations).
- `qa/e2e/README.md`, `qa/README.md` — v5 addenda, selectors, case list.
- `qa/reports/e2e.md` — v5 addendum with the final full-run numbers.

Logs / scratch (git-ignored, kept locally): `qa/artifacts/logs/garden-iter1.log`,
`garden-iter2.log`, `garden-iter3.log`, `garden-04-probe.log`, `unit-t18-*.log`,
`api-tests-t18-final.log`, `db-reset-t18.log`, `e2e-t18-final.log`,
`plan-check-t18-iter1.log`.

## Final command evidence

```
$ pnpm typecheck                 -> exit 0 (tsc -b --pretty false)
$ pnpm test                      -> exit 0: 11 test files, 115/115 tests passed
                                   (includes garden.test.ts 11, audio.test +3, App.test +3)
$ pnpm build                     -> exit 0: 2290 modules; dist index-BEUU6Tsx.css 82.60 kB,
                                   index-aHWnWiLm.js 391.70 kB
$ .\qa\qa.cmd plan               -> requirements: 13/13 present in matrix and plan
                                   case IDs: 89 detailed cases, matrix and plan agree
                                   R13: 4 cases (GARDEN-01, GARDEN-02, GARDEN-03, GARDEN-04)
                                   edge cases: 23 (E01-E23) all mapped · PLAN CHECK PASS
$ .\qa\qa.cmd api-tests          -> 10 files / tests 51 / pass 51 / fail 0; exit 0;
                                   backend 127.0.0.1:3101; ket_words unchanged: OK
$ .\qa\qa.cmd db-reset           -> RESET PASS: ket_words_test recreated + migrated + seeded
                                   (libraries=3, groups=76, entries=2843; ket_words untouched)
$ .\qa\qa.cmd e2e                -> exit 0
[e2e] started QA backend on http://127.0.0.1:3101 (pid 19700, DB ket_words_test)
[e2e] ... 46 case(s) ...
[e2e] stopped the QA backend started by this run
[e2e] protected ket_words unchanged: OK
[e2e] 67/67 runs passed · 1060 checks (0 failed) · 150 screenshots
```

- Full-run window: `2026-12-21T15:54:02Z` → `2026-12-21T15:58:47Z` (~4 min 45 s).
- Gates: **0** unexpected console errors, **0** page errors, **0** unexpected failed API
  responses, **0** exceptions across 67 runs; 102 expected filtered messages (401 auth
  probe on signed-out pages, the intentional 500/409/401 checks in existing cases).
- Regression: all 61 pre-existing runs re-run unchanged and pass; 1060 checks = 911
  previous + 149 new.
- Artifacts: `qa/artifacts/logs/e2e-t18-final.log`,
  `qa/artifacts/e2e-summary.json` / `e2e-summary-t18-final.json`, 150 PNGs under
  `qa/artifacts/screenshots/` (30 new `garden-*`).

## DB isolation and reset

- Every DB-touching QA command targets `ket_words_test` only (`assertSafeTestDbName` +
  env overrides; the API runner and browser runner snapshot `ket_words` before/after and
  fail on any change). The main `ket_words` DB was **not written to** in this task.
- Reset used before the final browser run:
  `.\qa\qa.cmd db-reset` → drop/recreate `ket_words_test`, `db:migrate`, `db:seed`, counts
  3/76/2843 (log `qa/artifacts/logs/db-reset-t18.log`; `RESET PASS (ket_words_test ready;
  ket_words untouched)`).
- `.\qa\qa.cmd api-tests` performs its own drop/recreate/migrate/seed of `ket_words_test`
  (log `api-tests-t18-final.log`), then the browser suite ran after the `db-reset` above.
- GARDEN-01/02 create **fresh users** per case/run and seed progress through the real
  `POST /api/answers` endpoint (progress-only answers, no session); GARDEN-02/03/04 answer
  through the quiz UI. No test relies on pre-existing rows; the documented reset procedure
  is in `qa/traceability/fixtures.md` → "Reset procedure" and `qa/README.md`.

## New case results (all PASS)

| Case | Viewports | Runs | Checks | Screenshots | Coverage summary |
|---|---|---|---|---|---|
| GARDEN-01 | 1440×960 + 390×844 | 2 | 39 + 39 | 11 + 11 | Garland at 0% / partial / 100% + full-bloom gating; EN/中文; dark/light; reduced motion; aria; overflow |
| GARDEN-02 | 1440×960 + 390×844 | 2 | 23 + 23 | 2 + 2 | 10-combo trigger/cadence, 1600 ms hold, no layout shift, NEXT hit-test, no retrigger on revisit/language switch |
| GARDEN-03 | 1440×960 | 1 | 16 | 2 | NEXT during the hold, OK usability, sound on/off follows Background sound, switch persists |
| GARDEN-04 | 1440×960 (reduced motion) | 1 | 9 | 2 | Reduced-motion fallback, Chinese copy/aria, light palette, auto-advance to results |
| **Total** | | **6** | **149** | **30** | |

### GARDEN-01 — garland mapping and full-bloom gating

Seed matrix (fresh user, answer API, `en-zh` correct): `topic-30` 7/7 entries correct
twice → explored 7/7, learned 7/7; `topic-34` 8/8 correct once → explored 8/8, learned 0;
`topic-35` 8 entries twice + 1 once → explored 9/9, learned 8/9; `topic-14` 3/6 correct
once → explored 3/6 (50%); `topic-41` untouched → 0/7.

Measured (both viewports, identical):

| Group | State | `aria-valuenow/max` | `valuetext` | `--garden-progress` | Grown leaves | Blossoms | Bloom layer |
|---|---|---|---|---|---|---|---|
| topic-30 | `complete` | 7 / 7 | 100% | 100 | 10/10 | 2 | **1** (`.is-full-bloom`) |
| topic-34 | `complete` | 8 / 8 | 100% | 100 | 10/10 | 2 | 0 |
| topic-35 | `complete` | 9 / 9 | 100% | 100 | 10/10 | 2 | 0 |
| topic-14 | `growing` | 3 / 6 | 50% | 50 | 5/10 | 0 | 0 |
| topic-41 | `dormant` | 0 / 7 | 0% | 0 | 0/10 | 0 | 0 |

- Topics page: 43 cards, 43 `role=progressbar` garlands, states `complete 3 / growing 1 /
  dormant 39`, exactly **one** `.group-card-bloom` layer and **one**
  `.group-card.is-full-bloom` card — owned by `topic-30` (`#/topics/topic-30`).
- **Full bloom is gated on learned, not explored**: 100%-explored groups with 0 learned
  (`topic-34`) or 8/9 learned (`topic-35`) have the complete loop + blossoms but no halo,
  no `.is-full-bloom`, and no "Full bloom"/"满园花开" claim in card aria.
- Full-bloom layer: `position: absolute`, `z-index 0` behind the card (`z-index 1`),
  `pointer-events: none`, `inset: -8px` (measured halo rect = wrap rect expanded 8 px on
  every side), card `isolation: isolate; overflow: hidden`, `animation-name:
  garden-bloom-breathe` 6 s.
- Aria: garland `role=progressbar`, `aria-valuemin=0`, `aria-valuemax=total`,
  `aria-valuenow=explored`, `aria-valuetext="<percent>%"`; EN labels e.g.
  `Days of the Week: 7 of 7 entries explored`, `Learning a Language: 3 of 6 entries
  explored`, `Measurements: 0 of 7 entries explored`; 中文 labels e.g.
  `Days of the Week：已探索 7 / 7 个词条` … `Measurements：已探索 0 / 7 个词条`; card
  aria-label + visible meta agree (`7 entries · 7 learned · 7 of 7 explored · Full
  bloom: every entry learned`; 中文 `7 个词条 · 已学会 7 个 · 已探索 7 / 7 个 · 满园花开：
  全部词条已学会`).
- Layout: headings/count/meta labels not clipped and inside the card (only the sample line
  is intentionally single-line ellipsized); the garland rect equals the card rect; no
  horizontal page overflow at either viewport; garland never steals pointer events.
- 中文: states unchanged, exactly one bloom, localized aria/meta, no overflow.
- Light theme: states and single bloom unchanged; card + halo backgrounds switch to light
  tokens (computed backgrounds differ from dark); animation still applied; non-bloom
  groups still have no bloom; no overflow.
- Reduced motion (fresh context): bloom layer stays with `animation-name: none`, opacity
  0.94; wrapper `transform: none` and transition collapsed to ~0 (global 0.01 ms rule
  computes `1e-05s`); aria unchanged; no overflow.

### GARDEN-02 — 10-answer combo trigger/cadence (desktop + mobile)

Round: `topic-07` (House and Home), 20 questions, `en-zh`, shuffle on; entries follow the
session `entryIds` order.

- Q1–Q9 correct: `.combo-celebration` count 0 after each; Combo metric x9 at Q10.
- Q10 correct: exactly one `.combo-celebration`, `role=status`, `aria-live=polite`,
  `aria-atomic=true`, `aria-label="Combo milestone: 10 correct answers in a row"`, title
  `10 in a row!`, body `Ten correct answers in a row. Keep blooming!`, 14 `.combo-petal`
  (petals container `aria-hidden=true`), fixed position, `pointer-events: none`, inside
  the viewport, no horizontal overflow.
- No layout shift: rects of `.quiz-toolbar`, `.question-mark`, `.prompt-row`, `.answers`,
  `.quiz-progress-wrap`, `.quiz-nav`, `.metrics-panel`, `.quiz-stage` and
  `scrollHeight`/`scrollWidth` are identical before the answer and while the celebration
  is visible (desktop + mobile).
- NEXT: enabled and the top hit target (`elementFromPoint` → `button.btn-primary`) while
  the celebration is visible; success feedback still the fixed floating card; Combo x10.
- Hold: still on Q10 with the celebration visible 1 s after it appeared; then the normal
  auto-advance fires. Measured celebration → Q11: **1592 ms desktop / 1591 ms mobile**
  (design 1600 ms; accepted band 1300–2600 ms); click → Q11 total 1674 / 1671 ms.
- Cadence after: celebration clears on Q11; language switch to 中文 at Q11 keeps Q11 and
  does **not** re-show the celebration; Previous back to Q10 does not retrigger it and
  does not resume auto-advance (still Q10 after 1.1 s); Q11–Q19 correct never show it;
  Q20 correct (Combo x20) shows none; results 20/20 with no celebration.

### GARDEN-03 — non-blocking overlay + sound switch

- Background sound switch (`input[aria-label="Background sounds"]`) present in the quiz
  toolbar, on by default.
- Sound ON, Q10: audio delta = **6 oscillators across 2 new contexts** — 3 `triangle`
  chime notes 880 / 1174.66 / 1567.98 Hz + 3 `sine` applause sparkle notes 1046.5 /
  1318.51 / 1567.98 Hz (the QA fake `AudioContext` has no buffer/filter, so the
  synthesized applause uses its 3-note fallback; no recorded assets).
- 中文 while the celebration is visible: title `连对 10 题！`, body `连续答对 10 题，满园花开，
  继续保持！`, aria `连击里程碑：连续答对 10 题`; the same DOM node stays (marker preserved,
  no remount), still one celebration, 14 petals, role=status.
- NEXT during the hold: 下一题 clicked **214 ms** after the celebration appeared (while
  visible) → Q11 in **30 ms**; the 1600 ms hold was not waited for; celebration cleared.
- OK usability: Q11 wrong shows `答错了。` + a 确定 button that is enabled and the top hit
  target (`button.btn-primary`); no celebration overlay remains; clicking 确定 advances to
  Q12. (By design the celebration exists only after correct answers, so OK cannot coexist
  with the ribbon; the overlay is pointer-events-none and never intercepts the OK/NEXT
  coordinates.)
- Sound OFF: toggle → unchecked and `ket-words:background-sound = "0"`; survives a reload
  (still off); a fresh 10-question round answers all 10 correctly — the celebration still
  appears with full copy/petals, but **0** new audio contexts / oscillators / gains; the
  celebration still holds and auto-advances to 10/10 results.

### GARDEN-04 — reduced motion + 中文 + light theme

- Reduced-motion context (`prefers-reduced-motion: reduce`), 10-question round, 中文 at
  Q10: celebration shows 连对 10 题！ / 连续答对 10 题，满园花开，继续保持！ / aria
  连击里程碑：连续答对 10 题, role=status, aria-live=polite, aria-atomic=true, 14 petals.
- `animation-name: none` on both `.combo-celebration__ribbon` and `.combo-petal`; first
  petal opacity 0.85 with a static transform (still burst); ribbon fixed, click-through,
  inside the viewport.
- Theme toggle while the celebration is visible: same DOM node (marker) stays; title
  color changes from dark `rgb(254, 243, 199)` to light `rgb(120, 53, 15)` (#78350f);
  ribbon background switches to the light gradient; animations still none; no horizontal
  overflow.
- Auto-advance still holds then reaches the 10/10 results card with no celebration left
  (measured celebration → results 2008 ms, includes the screenshot/check overhead).

## Requirement / acceptance mapping

| Contract acceptance criterion | Evidence | Status |
|---|---|---|
| Browser verification at 1440×960 and 390×844 covers garland 0/partial/100%, full bloom only for fully learned groups, combo trigger/cadence | GARDEN-01 (39 checks × 2 viewports) + GARDEN-02 (23 checks × 2 viewports); 30 screenshots | **PASS** |
| Tests cover NEXT/OK usability while celebrating, no layout shift, reduced-motion fallback, sound toggle, revisit/language-switch non-retrigger, bilingual copy/aria, dark/light themes | GARDEN-02 (layout snapshot, NEXT hit-test, language switch, revisit, cadence); GARDEN-03 (NEXT during hold 214 ms→30 ms, OK hit-test/advance, sound on/off, persistence, 中文 copy/aria); GARDEN-04 (reduced motion, 中文, light palette); GARDEN-01 (EN/中文, dark/light, reduced motion) | **PASS** |
| Existing unit/browser regression green and QA traceability/reports updated with exact results + screenshots | `pnpm typecheck` 0; `pnpm test` 11 files/115 tests; `pnpm build` 0; QA API 51/51; browser 67/67 runs, 1060/1060 checks, 150 screenshots; `qa.cmd plan` 13/13 reqs, 89 cases, 23 edges; matrix/plan/fixtures/README/e2e report updated | **PASS** |
| No main-database writes; `ket_words_test` used; reset documented; verdict/defects reported | `protectedDatabaseUnchanged: true` in the full run; API runner "ket_words unchanged: OK"; `db-reset` log "RESET PASS (ket_words_test ready; ket_words untouched)"; reset steps in `fixtures.md`/`qa/README.md`; this report | **PASS** |

## Defects and QA observations

- **Product defects in R13: none.** No blocking or non-blocking defect was found in the
  garland, full-bloom or combo-celebration behavior; no frontend/backend change was
  requested.
- QA-side test assumptions corrected while writing the spec (not product defects):
  1. The full-bloom card intentionally clips decorative `::before/::after` layers, so
     `scrollWidth > clientWidth` on the card is expected; the check now validates each
     text label's own clipping/containment and the intentional ellipsis of the sample
     line instead.
  2. Under reduced motion the global rule sets `transition-duration: 0.01ms !important`,
     which Chrome computes as `1e-05s` (not `0s`); the check accepts ≤ 0.001 s.
  3. The celebration title color settles ~100 ms after the theme attribute flips
     (`rgb(254,243,199)` → `rgb(120,53,15)`); the check waits for the final computed
     value. The final light palette is correct (verified in the screenshot
     `garden-04-combo-10-zh-light-reduced-desktop.png`).
- No pre-existing test needed changing for the garden work; all 61 previous browser runs
  and 51 API tests passed unchanged.

## Screenshot evidence (30 new PNGs under `qa/artifacts/screenshots/`)

GARDEN-01 (11 per viewport): `garden-01-topics-garden-{desktop,mobile}.png`,
`garden-01-full-bloom-dark-*`, `garden-01-full-bloom-zh-*`,
`garden-01-topics-garden-zh-*`, `garden-01-partial-50-*`,
`garden-01-almost-complete-no-bloom-*`, `garden-01-complete-no-bloom-*`,
`garden-01-zero-dormant-*`, `garden-01-topics-garden-light-*`,
`garden-01-full-bloom-light-*`, `garden-01-full-bloom-reduced-*` (full-page library
shots + search-filtered close-ups at 1440×960 and 390×844).

GARDEN-02: `garden-02-combo-10-celebration-{desktop,mobile}.png`,
`garden-02-results-{desktop,mobile}.png`.

GARDEN-03: `garden-03-combo-10-sound-on-desktop.png`,
`garden-03-combo-10-sound-off-desktop.png`.

GARDEN-04: `garden-04-combo-10-zh-light-reduced-desktop.png`,
`garden-04-results-zh-desktop.png`.

## How to reproduce

```powershell
pnpm typecheck
pnpm test
pnpm build
.\qa\qa.cmd plan
.\qa\qa.cmd api-tests          # resets ket_words_test only; 51 tests
.\qa\qa.cmd db-reset           # drop/recreate ket_words_test + migrate + seed
.\qa\qa.cmd e2e --filter GARDEN  # 4 cases / 6 runs / 149 checks
.\qa\qa.cmd e2e                # full suite: 46 cases / 67 runs / 1060 checks
```
