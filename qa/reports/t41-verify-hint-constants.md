# t41 — Independent QA verification: t40 F1/F3 repair, F2 traceability cleanup, and full gates

- Date: 2026-12-22
- Task: t41 (QA verification of t40; attempt 2)
- Owner: qa-v12
- Scope verified: `src/**` at the current working tree (t40 F1 hint fix, F3 count
  constants, plus t34/t35/t39 product work) — **read-only** for QA.
- QA edits: `qa/**` only. **No** `src/**`, `server/**`, `README.md` or `docs/**`
  edits; **no** Playwright/Chromium/e2e run and **no** screenshots.

## Verdict

**PASS** — F1 and F3 are correctly repaired and independently proven by rendering
tests, F2 traceability is marked superseded where it described the removed v8
Calm/Standard/Festive profile and pre-v9 counts, all gates pass, `ket_words` is
unchanged (row counts + `CHECKSUM TABLE` identical before/after), and `ket_words_test`
is clean with the guest row. **0 defects** (blocker/high/medium/low) in this task's
scope. Residual real-device checks are listed at the end.

## F1 — Quick Test hint (t40 repair verified)

Source read independently:

- `src/i18n/en.ts:286` — `libraryOnlyHint: 'Whole-library tests use 10, 20, 30 or 50 questions.'`
- `src/i18n/zh.ts:290` — `libraryOnlyHint: '整库测试仅提供 10、20、30 或 50 道题。'`
- `src/components/TestLauncher.tsx:135` — the hint renders only when `!allowsAll`
  (whole-library scope), using `m.launcher.libraryOnlyHint`; group scopes show
  nothing library-specific (the All hint appears only after choosing All).
- No other "10 or 20"/"10 或 20" hint copy remains in `src/i18n/**`; the old e2e
  expectation was removed (see below).

New QA rendering proof: `qa/frontend/t41-quick-test-copy.test.tsx` mounts the real
app + MockApi and, for **all three** `/quick-test/units|topics|roots` pages:

- asserts count buttons `['10','20','30','50']` and no `All`;
- asserts the exact EN hint (`Whole-library tests use 10, 20, 30 or 50 questions.`)
  and its `choice-group__hint` class, and the exact ZH hint
  (`整库测试仅提供 10、20、30 或 50 道题。`) with the Chinese count-group aria-label
  `题目数量`;
- asserts the removed copy cannot render: no `/10 or 20/` / `/10 或 20/` in the
  count group or the whole rendered `document.body.textContent`;
- clicks 30/50/20/10 and asserts the Start hrefs carry `count=30/50/20/10`;
- group `/units/unit-01` renders exactly `10/20/30/All` (never 50) and its URLs
  carry `count=30/all/20/10`, with no whole-library hint.

Product-level evidence (re-run, not just read): `src/App.test.tsx` asserts the hint
and absence of "10 or 20"; `src/i18n/i18n.test.tsx` renders the page in EN and ZH
and asserts both localized hints; `pnpm test` → 17 files / 210 tests pass.

t40 residual fixed in QA scope: `qa/e2e/specs/i18n-default-mode.mjs` now expects
`整库测试仅提供 10、20、30 或 50 道题。` (not the old `10 或 20` text). The legacy
spec was **not** run; it still has broader pre-v7 structural staleness (it expects a
launcher on `/units` and `['10','20']` count labels) — recorded as a low observation
below, not a product defect.

## F3 — Count options and shared constants cannot drift

- `src/lib/modes.ts` — `SESSION_COUNTS = [10, 20, 30, 50] as const`,
  `GROUP_SESSION_COUNTS = [10, 20, 30] as const`; `parseSessionCount` accepts
  10/20/30/50 and `"all"` (else 10).
- `src/components/TestLauncher.tsx` — `countValues = allowsAll ?
  [...GROUP_SESSION_COUNTS, 'all'] : SESSION_COUNTS`; choices are mapped from it;
  no hard-coded `[10, 20, 30, 50]` array or `value: 50` literal remains; the group
  view appends `All` only.
- `src/lib/modes.test.ts` pins both constants and the parser (product suite).
- QA rendering test imports **the same exported constants** and compares rendered
  labels to `SESSION_COUNTS.map(String)` (EN and ZH) and
  `GROUP_SESSION_COUNTS` + `All` for the group; a drift now fails QA, not just the
  product test.
- QA static `qa/frontend/t26-static.test.ts` `[UI-16]` was updated for the t40
  refactor (it previously expected the removed hard-coded choice array): it now
  requires the import of both constants, the `allowsAll ? [...GROUP_SESSION_COUNTS,
  'all'] : SESSION_COUNTS` derivation, absence of the old literals, the exact
  constant declarations and the current EN/ZH hint strings. This test legitimately
  fails against the pre-t40 launcher.
- `qa/tests/docs-contract.test.mjs` checks the derivation, the constants, the hint
  catalog values, that the stale copy exists nowhere in `en.ts`/`zh.ts`, and that
  the render-proof test file covers the labels/hint (the old wrong-file grep of
  `QuickTestPage.tsx` was removed).
- End to end: QA frontend `t36-ui` still starts library 30/50, group 30/All
  (including 6-entry cap) sessions and posts the exact `plannedCount`; API/DB suite
  `COUNT-05/COUNT-08/COUNT-09` against the t34 backend pass (13 files / 68 tests).

## F2 — Stale traceability cleanup

`qa/traceability/requirements-matrix.md`:

- R17 row and E27 row are prefixed **SUPERSEDED (v9, R19)** with pointers to
  R19/FX-05/FX-06/E30. The legend now carries a SUPERSEDED note for R17,
  FX-01…FX-04 and E27 (the Calm/Standard/Festive selector and older tuning are
  historical, not current expectations).
- R6, R16, E08 and E26 pre-v9 statements were amended in place: whole-library
  10/20-only claims now note v9 R18 (10/20/30/50), group 10/20/All now notes
  10/20/30/All, and the old "POS stays when Chinese is hidden" claim notes v9 R20
  (badge hides with Chinese).

`qa/traceability/acceptance-test-plan.md`:

- The v8 addendum heading and a new banner mark the whole section **SUPERSEDED
  (v9, R19)**; FX-01, FX-02, FX-03, FX-04 headings are each prefixed
  `SUPERSEDED (v8, historical)`. FX-05/FX-06 remain the current cases.
- Pre-v9 count expectations in COUNT-04/COUNT-05/COUNT-06, UI-01, UI-11, UI-12,
  UI-16 and the v7 evidence block were amended to the current v9 allow-lists; the
  old product test title reference was replaced with the current one.

Other QA docs: `qa/README.md` v8 addendum is marked historical and a t41 addendum
was added; `qa/tests/README.md` describes the updated docs-contract suite;
`qa/reports/t31-sensory-garden.md` carries a SUPERSEDED banner.

New docs-contract guard (`[R17/R19/F2]`): R17/E27 rows must say SUPERSEDED and
point at R19/E30; every matrix table row or prose block that mentions
Calm/Festive/Effects intensity must be superseded/removed/ignored (so the current
v9 rows cannot regress into v8 claims); the v8 banner and FX-01…FX-04 headings must
say SUPERSEDED; FX-05/FX-06 must stay the current cases; stale count strings
(`whole-library stays 10/20 only`, `scope all stays 10/20`, `only 10/20 count
choices`, `library = 10/20 only`) must be absent. A separate `[R18/F1]` test pins
the updated Chinese hint in the un-run e2e spec.

## Gates (final, after QA edits)

| Gate | Result | Log |
|---|---|---|
| Product `pnpm test` | **17 files / 210 tests pass** | `qa/artifacts/t41-vitest.txt` |
| QA frontend `pnpm exec vitest run --config qa/frontend/vitest.config.ts` | **8 files / 144 tests pass** (new t41 file: 4; t26-static updated) | `qa/artifacts/t41-qa-frontend.txt` |
| API/DB `node qa/tools/run-api-tests.mjs` | **13 files / 68 tests, 0 fail** (docs-contract 5, +2 new; `ket_words` unchanged by runner) | `qa/artifacts/t41-api-tests.txt` |
| `pnpm typecheck` | exit 0 | `qa/artifacts/t41-typecheck.txt` |
| `pnpm build` | exit 0 (built in 531 ms) | `qa/artifacts/t41-build.txt` |
| `pnpm typecheck:server` | exit 0 | `qa/artifacts/t41-typecheck-server.txt` |
| `pnpm build:server` | exit 0 | `qa/artifacts/t41-build-server.txt` |
| `node qa/tools/check-plan.mjs` | **22/22 requirements, 109 cases, E01–E33, PLAN CHECK PASS** | `qa/artifacts/t41-plan.txt` |
| `node qa/tools/check-guards.mjs` | **GUARDS PASS (28 checks)** | `qa/artifacts/t41-guards.txt` |
| `node qa/tools/reset-test-db.mjs --json` | `ok: true`; 3/76/2,843; migrations 001/002/003 | `qa/artifacts/t41-reset-test-db.txt` |
| docs-contract targeted | 5/5 pass | (included in API log) |

Database state:

- `ket_words` **untouched**: row counts and `CHECKSUM TABLE` identical before and
  after (`qa/artifacts/t41-ket_words-before.txt` vs
  `qa/artifacts/t41-ket_words-after.txt`); production DB still has
  `schema_migrations=2` (001/002) and its existing 1 user / 28 sessions / 141
  answers etc.
- `ket_words_test` after reset: 3 libraries / 76 groups / 2,843 entries;
  `users=1` — `guest` / `guest@guest.com` / `auto_play_audio=0` /
  `default_mode=en-zh` / bcrypt `$2b$10$…`; all other user tables empty
  (auth_sessions 0, sessions 0, answers 0, progress 0, mistakes 0, daily stats 0,
  mode stats 0); `schema_migrations` = 001/002/003
  (`qa/artifacts/t41-db-state.txt`). Only `ket_words` and `ket_words_test` (plus
  MySQL system schemas) exist.

## Changed QA files

- `qa/frontend/t41-quick-test-copy.test.tsx` (new, 4 tests)
- `qa/frontend/t26-static.test.ts` (UI-16 static expects the constant-derived launcher)
- `qa/tests/docs-contract.test.mjs` (3 → 5 tests; wrong-file grep removed)
- `qa/traceability/requirements-matrix.md`, `qa/traceability/acceptance-test-plan.md`
- `qa/e2e/specs/i18n-default-mode.mjs` (Chinese hint only; not run)
- `qa/README.md`, `qa/tests/README.md`, `qa/reports/api.md`,
  `qa/reports/t31-sensory-garden.md`, `qa/reports/t41-verify-hint-constants.md`
- evidence under `qa/artifacts/t41-*`

## Residual real-device checks (not run; no browser automation/screenshots)

1. Actual browser rendering of the EN and ZH hint at 1440×960 and 390×844
   (wrapping/length in the launcher, especially the longer Chinese hint) and the
   10/20/30/50 / 10/20/30/All button row on a real phone viewport.
2. Screen-reader announcement of the localized count group aria-labels and hint.
3. Actual audio/speech behavior after the v9/t40 changes (already residual from
   t36; not re-checked here).
4. The legacy Playwright e2e suite remains un-run and still structurally stale
   beyond the hint (pre-v7 library page/launcher expectations); it is not a
   release gate for t41.

## Observations (non-blocking)

- **O1 (low, legacy QA only):** `qa/e2e/specs/i18n-default-mode.mjs` was updated
  only for the Chinese hint as instructed; its `/units` block still assumes a
  launcher exists on the library page and `countLabels = ['10','20']`, which has
  not been true since v7. The spec is not run and is not authoritative.
- **O2 (low, QA static vs rendering):** the docs-contract node tests are static
  plus references to the render-proof file; the actual rendering assertions are
  executed in the QA frontend suite (`t41-quick-test-copy.test.tsx`), both run in
  this task. A static-only pass would not be sufficient evidence; see the gate
  table for the executed suite.
