# t65 — QA follow-ups after t63 review PASS: final Review Words / strict-MISTAKES traceability, orphan-helper fix and concurrency regression

Date: 2026-12-23. Owner: qa-v13. In scope: `qa/traceability/`, `qa/tools/`, `qa/lib/`,
`qa/tests/`, `qa/reports/`. No product, server, root README/docs, frontend, e2e or
screenshot edits; no Playwright/browser automation; no new API or migration. No commit.

## 1. A1 (medium) — R25/R26 traceability marked implemented/verified

Updated `qa/traceability/requirements-matrix.md` and
`qa/traceability/acceptance-test-plan.md`:

- Removed the "Contract (t50, pre-implementation)", "CONTRACT ONLY (t50)", "to be
  implemented and verified", "planned verification" and "Not run at t50" wording for R25
  and R26.
- R25 Review Words is now **Implemented (t51) and independently verified (t62 QA; t63
  review PASS)**; R26 strict MISTAKES-only removal + migration 006 is **Implemented (t60
  backend/migration 006, t61 frontend mocks/UI/product tests) and verified (t62 QA; t63
  review PASS)**. E36/E37, case-index rows, legends, evidence lines and the case status
  lines (REVIEW-01…REVIEW-05, MISTAKE-06…MISTAKE-08) were updated to the same status.
- R26 wording now names the real migration `server/migrations/006_mistakes_streak.sql` and
  the real internal column `user_mistakes.mistakes_correct_streak` (`INT UNSIGNED NOT NULL
  DEFAULT 0` directly after `active`).
- Evidence now cites t51/t60/t61/t62/t63, the QA test files
  (`qa/frontend/t62-review-words.test.tsx`, `qa/frontend/t62-strict-mistakes.test.tsx`,
  `qa/tests/strict-mistakes.test.mjs`), the report
  `qa/reports/t62-review-words-strict-mistakes.md`, and the final gate counts:
  product 21 files / 246 tests; QA frontend 11 files / 173 tests; API/DB 16 files / 78
  tests; docs-contract 6/6; plan 26/26 requirements / 122 cases / E01–E37; guards 28
  checks; client + server typecheck/build passed.
- Replaced the two "verification plan (t50)" sections with actual "verification run"
  sections (t51/t60/t61 implementation + t62 QA + t63 review), including the t65 follow-up
  (valid learned-but-active helper state and the committed concurrency regression).
- Legend/scope wording no longer calls R25/R26 pre-implementation. The plan's old DATA-08
  line ("zero active=1 AND learned=1 rows") was corrected to the R26 rule: learned-but-active
  mistakes are valid; `orphanChecks()` all zero; `learnedActiveMistakeCount()` reports the
  valid count.

`node qa/tools/check-plan.mjs` → **requirements 26/26; 122 detailed cases; R25 5 cases
(REVIEW-01…05); R26 5 cases (MISTAKE-03/04/06/07/08); E01–E37; PLAN CHECK PASS**.

## 2. A3 (low) — stale `activeMistakesThatAreLearned` orphan assumption fixed

- `qa/lib/verify.mjs`: removed `activeMistakesThatAreLearned` from `orphanChecks()`
  (every remaining entry is a true orphan/invariant and must be 0). Added
  `learnedActiveMistakeCount(cfg)`: counts active mistakes whose entry is globally
  LEARNED — a valid R26 state that may legitimately be non-zero.
- `qa/tools/smoke.mjs`: imports `learnedActiveMistakeCount`, requires all
  `orphanChecks()` values to be 0, and reports the valid state in the DB check detail:
  `learnedButActiveMistakes=<n> (valid R26 state)` — zero and non-zero both pass.
- `qa/tests/data.test.mjs` (DATA-08): asserts all `orphanChecks()` zero, asserts the
  learned-active key is not in `orphanChecks()`, and asserts
  `learnedActiveMistakeCount()` equals the direct SQL count before/after rejected writes.
- `qa/tests/robustness.test.mjs`: invariant sum is now exactly `orphanChecks()` (no
  special-case filtering needed).
- `qa/tests/strict-mistakes.test.mjs` (MISTAKE-08): asserts
  `learnedActiveMistakeCount() >= 1` while a learned-but-active row exists,
  `orphanChecks()` has no learned-active key and stays all zero.
- `qa/traceability/acceptance-test-plan.md` DATA-08 steps/expected/evidence updated.

Smoke state proof (`qa/artifacts/t65-smoke-states.txt`), using `runSmoke()` against a real
backend on 3101 + isolated `ket_words_test`:

- **State A — freshly reset/seeded DB with no active mistakes**:
  `STATE_A {"ok":true,"activeMistakes":0,"db":{"ok":true,"detail":"libraries=3, groups=76, entries=2843, orphans=0, learnedButActiveMistakes=0 (valid R26 state)"}}`
- **State B — one learned-but-active mistake row** (raw test-DB rows: global progress
  learned=1 + `user_mistakes.active=1`):
  `STATE_B {"ok":true,"learnedActive":1,"db":{"ok":true,"detail":"libraries=3, groups=76, entries=2843, orphans=0, learnedButActiveMistakes=1 (valid R26 state)"}}`
- The test DB was reset/seeded again afterwards (`FINAL_RESET true`).

## 3. A4 (low) — committed concurrency regression

Added to `qa/tests/strict-mistakes.test.mjs`:

`[MISTAKE-07] two simultaneous MISTAKES-scoped correct answers on the same active mistake
resolve it exactly once`

- Fresh user; one unscoped wrong answer creates the active row (streak 0); two independent
  active MISTAKES-scoped sessions are started before either answer so both contain the same
  entry (different session ids, no ALREADY_ANSWERED collision).
- Both `POST /api/answers` correct requests are fired together with `Promise.all` through
  the real backend + MySQL row locks. Assertions: exactly one response has
  `mistakeActive:true` (the streak 0→1 branch) and one `false` (the resolve branch); final
  `user_mistakes` row `active=0`, `mistakes_correct_streak=0`, `resolved_at` set,
  `mistake_count=1`; global progress `correct_streak=2`, `learned=1`; active list empty;
  `summary.activeMistakes=0`; no orphan/invariant violations.
- Deterministic in the test DB (two sessions, same progress/mistake row locks; isolated
  fresh user). The targeted run passed this test. This makes the suite's strict-mistakes
  file **4 tests**.

## 4. Commands and results (final runs)

| Command | Result | Evidence |
|---|---|---|
| `node qa/tools/check-plan.mjs` | **26/26 requirements, 122 cases, E01–E37, PLAN CHECK PASS** | `qa/artifacts/t65-plan.txt` |
| `node qa/tools/check-guards.mjs` | **GUARDS PASS (28 checks)** | `qa/artifacts/t65-guards.txt` |
| `node qa/tools/run-api-tests.mjs` | **16 files / 79 tests, 79 pass, 0 fail**; `ket_words` unchanged | `qa/artifacts/t65-api-final.txt` |
| `node qa/tools/smoke.mjs` (CLI against real backend on 3101) | **SMOKE PASS (8 checks)** | `qa/artifacts/t65-smoke-cli.txt` |
| `runSmoke()` state proof via QA harness (real backend on 3101) | **PASS in both states** — no active mistakes (0) and one learned-but-active row (1); see section 2 | `qa/artifacts/t65-smoke-states.txt` |
| `git diff --check` | exit 0 | `qa/artifacts/t65-diff-check.txt` |

Supporting runs: targeted API (`strict-mistakes`, `data`, `robustness`) **13 tests / 13
pass** (`qa/artifacts/t65-api-targeted.txt`); `node --test
qa/tests/docs-contract.test.mjs` **6/6 pass** (`qa/artifacts/t65-docs-contract.txt`).

## 5. Files changed (QA only)

- `qa/traceability/requirements-matrix.md`, `qa/traceability/acceptance-test-plan.md`
- `qa/lib/verify.mjs`, `qa/tools/smoke.mjs`
- `qa/tests/strict-mistakes.test.mjs`, `qa/tests/data.test.mjs`,
  `qa/tests/robustness.test.mjs`, `qa/tests/README.md`
- `qa/reports/t62-review-words-strict-mistakes.md` (resolution note),
  `qa/reports/t65-review-followups.md` (this report)

No product/server/root README/docs/frontend/e2e/screenshot edits; no API/migration change;
no commit. No product defects found; the only finding was the QA-side stale orphan
assumption, now fixed and proven with smoke in both states.
