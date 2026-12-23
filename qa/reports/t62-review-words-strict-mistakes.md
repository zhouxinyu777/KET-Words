# t62 — Independent QA verification: Review Words (R25) and strict MISTAKES-only removal (R26)

Date: 2026-12-23. Owner: qa-v13. Scope: `qa/frontend/`, `qa/tests/`, `qa/reports/`,
`qa/README.md`, `qa/tests/README.md` only. No product (`src/**`), server (`server/**`),
root README/docs, traceability (`qa/traceability/**`), e2e, screenshot or package edits.
No Playwright/Chromium/browser automation/e2e and no screenshot refresh. No commit.

## 1. What was verified

- **R25 Review Words** (EN `Review Words`, 中文 `复习单词`; the old "Recall Words" name
  appears nowhere): a required follow-up phase inside the same quiz after all initial
  planned questions; no-miss bypass; first queue = initially wrong entries in initial
  question order with their initial mode (en-zh/zh-en/spelling/mixed assignments); wrong
  review answers re-queued for the next pass after the current pass, correct ones not;
  passes until a clean pass; initial round remains the official result (score, accuracy,
  missed list, completion) with a separate review acknowledgment; initial answers carry
  `sessionId`, review answers use the existing API without `sessionId`; no review-specific
  endpoint/server change; accessible EN/中文 labels and announcements; navigation/feedback,
  combo, auto-advance, auto-play, and strict unscoped-review mistake behavior; guest
  mistakes re-test and library/all-libraries scopes.
- **R26 strict MISTAKES-only removal**: separate persistent mistakes-only streak in
  `user_mistakes` via migration 006 (fresh, 005→006 upgrade, idempotent, default 0);
  global LEARNED independent (active mistakes may be learned and still active; a learned
  word still needs two fresh MISTAKES-scoped corrects); one active MISTAKES-scoped correct
  advances to streak 1 but never clears; two consecutive active MISTAKES-scoped corrects
  clear (`active=0`, `resolved_at`, streak 0); wrong in any scope/unscoped resets and
  reactivates; corrects outside MISTAKES or unscoped (including Review Words) neither
  increment nor clear and leave streak 1 intact; `GET /api/mistakes`,
  `progress.activeMistakes`, MISTAKES session selection and optional library filter include
  learned-but-active rows with real global learnt/correctStreak; `mistakeActive` is actual
  active state; no new request/response fields or endpoints (exact key sets asserted).

## 2. Commands and results (final runs)

| Command | Result | Evidence |
|---|---|---|
| `pnpm test` | **21 files / 246 tests pass** | `qa/artifacts/t62-vitest.txt` |
| `pnpm exec vitest run --config qa/frontend/vitest.config.ts` | **11 files / 173 tests pass** (new t62 files: 10 + 6 tests) | `qa/artifacts/t62-qa-frontend.txt` |
| `node qa/tools/run-api-tests.mjs` | **16 test files / 78 tests, 78 pass, 0 fail**; `ket_words` unchanged before/after | `qa/artifacts/t62-api-final.txt` |
| `node --test qa/tests/docs-contract.test.mjs` | **6 tests, 6 pass** | `qa/artifacts/t62-docs-contract.txt` |
| `node qa/tools/check-plan.mjs` | **26/26 requirements, 122 cases, E01–E37, PLAN CHECK PASS** (R25: REVIEW-01…05; R26: MISTAKE-03/04/06/07/08) | `qa/artifacts/t62-plan.txt` |
| `node qa/tools/check-guards.mjs` | **GUARDS PASS (28 checks)** | `qa/artifacts/t62-guards.txt` |
| `pnpm typecheck` | exit 0 | `qa/artifacts/t62-typecheck.txt` |
| `pnpm typecheck:server` | exit 0 | `qa/artifacts/t62-typecheck-server.txt` |
| `pnpm build` | exit 0 — `index-DU8wuOHT.css` 105.74 kB, `index-Cb361pOP.js` 435.50 kB | `qa/artifacts/t62-build.txt` |
| `git diff --check` | exit 0 (only LF/CRLF warnings) | `qa/artifacts/t62-diff-check.txt` |

Targeted new/updated API run: **37 tests / 37 pass** (`qa/artifacts/t62-api-targeted.txt`).

## 3. New QA frontend tests

### `qa/frontend/t62-review-words.test.tsx` — 10 tests

- `[REVIEW-01]` ×4: trigger only after the initial round with misses (never before), queue
  order and same initial mode; no-miss bypass with unchanged results and all six answer
  requests carrying `sessionId`; library (zh-en / rendered `Word recall` mode name stays
  unchanged) and all-libraries scopes with session scope fields; mixed-mode assignments
  including spelling preserved in review with a fresh empty spelling input and no
  `sessionId` on review requests.
- `[REVIEW-02]` ×1: wrong review words return only in the next pass after the remaining
  current-pass entries, in pass order; correct words are never re-queued; multiple passes
  end on a clean pass; fresh option elements and occurrence key per appearance; official
  session correct/total stay initial-only.
- `[REVIEW-03]` ×1: official score/accuracy/missed list/review acknowledgment; initial 6
  answers with `sessionId`, one review answer body equals `{entryId, mode, answer}` with
  no `sessionId`; one session, one completion; review updates global progress
  (correctStreak 1, not learned) but the unscoped review correct leaves the active mistake
  and its mistakes-only streak at 0 and `GET /api/mistakes` still lists it; all client
  calls stay on existing API paths and none contains `review`.
- `[REVIEW-04]` ×1: English accessible labels/announcements (`Review Words`, `Review
  progress`, `Review question 1 of 1`, role=status/aria-live=polite/aria-atomic, sr-only
  h1, requeue announcement), live switch to 中文 (`复习单词`, `复习进度`, `复习第 1 / 1 题`,
  `第 1 轮 · 英译中`, Chinese requeue announcement), Chinese results acknowledgment
  (`复习单词已完成`, body, role=status), and no `Recall Words`/`回忆` anywhere.
- `[REVIEW-05]` ×3: PREVIOUS/NEXT bounds and read-only revisit (no re-POST, no re-armed
  timer, options disabled); feedback/combo/auto-advance/auto-play coherence (combo x5 into
  review, wrong resets x0 and waits for OK, wrong cue plays, no false learned badge,
  en-zh auto-play speaks the review occurrence, correct auto-advances into results with
  success cue and correctStreak 1); guest mistakes re-test with Review Words, session
  scopeType mistakes, one session, and the unscoped review correct not clearing the active
  mistake.

### `qa/frontend/t62-strict-mistakes.test.tsx` — 6 tests

- `[MISTAKE-07]` ×2: direct MockApi/API flow — wrong unscoped activates/streak 0; two
  unscoped corrects make it globally learned while the active row/streak stay 0; group
  correct inert; MISTAKES selection includes learned-but-active; one MISTAKES correct →
  streak 1/active/learned; group + unscoped corrects between leave streak 1; second
  MISTAKES correct resolves (active false/streak 0, learned stays true); post-resolution
  correct inert; later wrong reactivates with count 2/streak 0; answer and progress JSON
  key sets exact and no streak field exposed. Second flow: wrong inside another MISTAKES
  session resets to 0 and count increments; one fresh MISTAKES correct is not enough; two
  resolve and `activeMistakes` reaches 0.
- `[MISTAKE-08]` ×4: MISTAKES selection includes learned-but-active rows in newest-first
  order with `topics`/`units` library filters (MockApi); Mistakes page lists/counts a
  learned-but-active row with its real `Learned` pill and `learnedStillActive` tooltip,
  strict EN copy with no "twice in a row"/"anywhere" claim, re-test includes it, one
  MISTAKES correct keeps it, second clears and shows `0 active mistakes`/empty state; no
  global streak pips in the Progress review row, real `Learned` state + tooltip; Chinese
  `错题` page copy (`答错的词条会留在这里…`, `重测会涵盖…`, `已学会`, tooltip) and no old
  clearing claims.

## 4. New API/DB tests

### `qa/tests/strict-mistakes.test.mjs` — 3 tests

- `[MISTAKE-06]` migration 006: main `ket_words_test` records `006_mistakes_streak` once
  with sha-256; column `mistakes_correct_streak` is `int unsigned NOT NULL DEFAULT 0`,
  directly after `active`; fresh scratch DB applies 001–006 (`6 applied, 0 already`) and
  seeds 3/76/2843; scratch DB built at 005 with active + resolved mistake rows applies only
  006 (`1 applied, 5 already`), both rows default to streak 0, active/resolved state,
  mistake_count and counts are preserved; hand-running 006 twice and rerunning migrate
  (`0 applied, 6 already`) keep one column and preserve a later non-zero streak=1; scratch
  databases dropped in finally blocks.
- `[MISTAKE-07]` strict streak on the real API/DB: wrong in a library session, group
  session, all-libraries session, MISTAKES session, and unscoped (Review Words shape)
  resets a streak of 1 to 0 and keeps active=1; wrong inside MISTAKES after streak 1 then
  requires two fresh consecutive MISTAKES corrects; a word globally LEARNED before/when
  wrong (and re-learned by outside/unscoped corrects) remains active with streak 0; first
  MISTAKES-scoped correct → streak 1/active/learned; group + unscoped corrects between
  leave streak 1; second MISTAKES correct resolves regardless of global learned (learned
  stays true, resolved_at set, streak 0); post-resolution correct inert; later wrong
  reactivates with streak 0/count 2.
- `[MISTAKE-08]` read surfaces on the real API/DB: GET /api/mistakes exact keys
  (`MISTAKE_KEYS`/`MISTAKE_PROGRESS_KEYS`), learned-but-active row with
  `progress.learned=true`/`correctStreak=2`, no streak field; progress.activeMistakes counts
  it; MISTAKES sessions (all, topics filter, units filter) include it newest-first;
  answer JSON keys exact (`ANSWER_KEYS`/`ANSWER_PROGRESS_KEYS`); `mistakeActive` true after
  the first MISTAKES correct while learned, false after the second; activeMistakes
  decrements only on resolution; wrong reactivates with mistakeActive true; fresh user
  with no active mistakes still gets 409 NO_MISTAKES.

## 5. Stale QA expectations fixed (all under `qa/**`)

The baseline API run had **12 failures / 76 tests** from QA tests written before
migration 006 and R26 (product was correct); all were updated:

- `qa/tests/helpers.mjs` — `mistakeRow` now reads `mistakes_correct_streak`; user snapshots
  include it (so rejected writes cannot silently change the internal streak).
- `qa/tests/data.test.mjs` — DATA-01 expects six migrations incl. `006_mistakes_streak`;
  DATA-08 treats `activeMistakesThatAreLearned` as an allowed counted value (asserts it
  equals the real SQL count and is unchanged by rejected writes) instead of an orphan.
- `qa/tests/default-mode.test.mjs` — DATA-09 migration list includes 006.
- `qa/tests/guest.test.mjs` — runner rerun reports `0 migration(s) applied, 6 already
  applied`; clean 001/002 scratch applies 003/004/005/006 (`4 applied, 2 already`), each
  recorded once; 006 rerun counts updated.
- `qa/tests/STREAK-03` (`streak.test.mjs`) — schema now has the two allowed streak columns
  (`user_entry_progress.correct_streak` and internal `user_mistakes.mistakes_correct_streak`);
  API responses still expose no streak-like field.
- `qa/tests/robustness.test.mjs` — orphan sum ignores the now-allowed learned-but-active
  count; all true invariants must remain zero.
- `qa/tests/answers-learned.test.mjs` — LEARN-04 title/expectations updated: global
  LEARNED no longer resolves a mistake, learned-but-active row stays listed with real
  progress; LEARN-06 title/final invariant replaced by per-user strict row assertions.
- `qa/tests/mistakes.test.mjs` — the old MISTAKE-02 test was removed (case marked
  SUPERSEDED by R26/MISTAKE-07); MISTAKE-03 rewritten to resolve via two MISTAKES-scoped
  corrects then reactivate via wrong, with a learned-no-prior-row creation check;
  MISTAKE-04 rewritten to include learned-but-active rows in selection/library filters,
  one-vs-two MISTAKES corrects, wrong-in-MISTAKES reset, and clearing all active rows
  through consecutive MISTAKES sessions.
- `qa/tests/priority.test.mjs` — COUNT-08 mistakes test title/comment updated: R26 changes
  active membership/removal, not newest-first ordering or whole-pool shuffle.
- `qa/tests/README.md`, `qa/README.md` — updated for 16 API files / 78 tests,
  11 frontend files / 173 tests, migration 006/R25/R26, and the t62 addendum.

## 6. Findings

**Product defects: none found.** No product, server, root README or docs edits were made
by QA.

Observations / residuals (non-blocking):

1. `qa/lib/verify.mjs` (outside this task's in-scope file list) still exposes
   `activeMistakesThatAreLearned` as a zero-expected "orphan check". R26 makes active
   learned mistakes valid, so `data.test.mjs` and `robustness.test.mjs` now ignore that
   count while asserting it equals the real SQL count / stays stable. Any harness command
   that sums `orphanChecks` directly (e.g. legacy `qa smoke`) may still flag it; a follow-up
   QA task should rename/remove that invariant in `qa/lib/verify.mjs`.
   **Resolved in t65:** `qa/lib/verify.mjs` removed the key from `orphanChecks()` and added
   `learnedActiveMistakeCount()`; `qa/tools/smoke.mjs` reports the valid count without
   failing; `data.test.mjs` / `robustness.test.mjs` / `strict-mistakes.test.mjs` assert the
   new contract; smoke was proven with 0 active mistakes and with 1 learned-but-active row.
   See `qa/reports/t65-review-followups.md`.
2. In the jsdom effect test, a wrong review cue emitted within the 200 ms effect-hold
   window after the preceding correct answer can be suppressed by the existing effect rate
   limiter. The QA test lets 300 ms elapse (real-user reading time) before asserting the
   wrong cue; this is existing controller behavior, not a regression.
3. No Playwright/Chromium/e2e or screenshot work was performed; real-device visual/audio
   behavior and the full browser suite remain outside this task's scope.

## 7. Evidence files

- `qa/artifacts/t62-vitest.txt`, `t62-qa-frontend.txt`, `t62-api-final.txt`,
  `t62-api-targeted.txt`, `t62-docs-contract.txt`, `t62-plan.txt`, `t62-guards.txt`,
  `t62-typecheck.txt`, `t62-typecheck-server.txt`, `t62-build.txt`, `t62-diff-check.txt`.
- Scratch DBs `ket_words_test_m6fresh` / `ket_words_test_m6upgrade` were dropped; the API
  runner reported `ket_words unchanged` before/after.