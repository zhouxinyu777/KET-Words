# t46 — Independent QA verification: all-libraries Start test and Progress ranking (R23, R24)

Date: 2026-12-23. Owner: qa-v13. Scope: `qa/**` only; no product code, README/docs, or commit.
No Playwright/Chromium/browser automation and no screenshot changes.

## 1. What was verified

- **R23 / ALL-01…ALL-03** — the topbar `Start test` shortcut opens an all-libraries test
  (`/test/libraries/all/<default mode>?count=10`); `POST /api/sessions` with
  `scopeType:"libraries"` (migration 004) draws 10/20/30/50 from the 2,843-entry union of
  units, topics and roots with New → Learning → Learned tier fill, catalogue source order
  with `shuffle:false`, tier-local randomization with `shuffle:true`, strict validation, and
  NULL `library_id`/`group_id`; the quiz labels the round `All libraries`, exits Home, and is
  never treated as a mistakes re-test; Progress shows the session globally only under the
  `All libraries` filter; library/group/mistakes behavior is unchanged.
- **R24 / RANK-01, RANK-02** — authenticated `GET /api/ranking` ranks every account
  (including guest and zero-progress accounts) by learned DESC then learning DESC with
  competition ranks, top 10 + always `currentUser` + `totalUsers`, counts matching
  `/api/progress`, no email/password/hash, read-only; the Progress Ranking card covers
  loading/error/retry/populated, current rank/total, top-10 table, current-row highlight,
  outside-top-10 tfoot, shared ranks, capitalized usernames, EN/ZH live copy, accessible
  semantics, no email, and independence from the bank filter.

## 2. Commands and results (final runs)

| Command | Result | Evidence |
|---|---|---|
| `node qa/tools/run-api-tests.mjs` | **PASS — 15 test files / 76 tests, 76 pass, 0 fail**; `ket_words` unchanged before/after | `qa/artifacts/t46-api-final.txt` |
| `pnpm exec vitest run --config qa/frontend/vitest.config.ts` | **PASS — 9 files / 157 tests** (t46 file: 13 tests) | `qa/artifacts/t46-qa-frontend-final.txt` |
| `pnpm test` | **PASS — 18 files / 223 tests** | `qa/artifacts/t46-vitest-final.txt` |
| `pnpm typecheck` | **exit 0** | `qa/artifacts/t46-typecheck-final.txt` |
| `pnpm build` | **exit 0** — `dist/index.html` 1.19 kB, `index-DQfTwQkG.css` 104.25 kB, `index-CReRVEVp.js` 432.22 kB | `qa/artifacts/t46-build-final.txt` |
| `node qa/tools/check-plan.mjs` | **PLAN CHECK PASS — 24/24 requirements, 114 cases, E01–E35** | `qa/artifacts/t46-plan-final.txt` |
| `node qa/tools/check-guards.mjs` | **GUARDS PASS (28 checks)** | `qa/artifacts/t46-guards-final.txt` |

Targeted API run for the new and updated files: **31 tests / 31 pass**
(`qa/artifacts/t46-api-targeted2.txt`).

## 3. New API/DB tests

### `qa/tests/all-libraries.test.mjs` — 4 tests (R23)

- `[ALL-01] all-libraries scope: 10/20/30/50 from the union, tier fill, catalogue order and shuffle`
  — fresh user: each count returns a `libraries`/`all` session with NULL ids, unique entry ids
  of that size inside the union, saved in whole-catalogue order with `shuffle:false`
  (selection is random within the New tier, matching the library/group rule), and a
  differently ordered unique set with `shuffle:true`; all four modes accepted; explicit
  `null` ids accepted; stored row `scope_type='libraries'`, NULL `library_id`/`group_id`,
  `planned_count` and JSON length match. Staged 6 New (2 zero-seen rows + 4 no-row) + 4
  Learning + 2,833 Learned: 10 = exactly New+Learning in source order and the same set
  reordered under `shuffle:true`; 20/30/50 fill Learned in source order with
  `shuffle:false` and keep New first / Learning second / Learned last with `shuffle:true`;
  a repeated request is stable.
- `[ALL-01] all-libraries validation rejects bad counts, ids, modes and scope with no session rows created`
  — 19 invalid `plannedCount` values + missing, 8 non-null `libraryId` values, 7 non-null
  `groupId` values, both ids, 8 invalid modes + missing, 7 invalid scopes + missing, and an
  unknown field all return 400 `VALIDATION_ERROR` naming the field; unauthenticated POST →
  401 UNAUTHENTICATED; zero rows created; one valid request afterwards stores exactly one
  session.
- `[ALL-02] migration 004 allows "libraries" in chk_sessions_scope_type and keeps the other scopes`
  — `004_libraries_scope` recorded once with a sha-256 checksum; the CHECK clause allows
  library/group/libraries/mistakes; `chk_sessions_scope_columns` still exists; raw SQL
  accepts a valid `libraries` row (NULL ids), rejects `scope_type='all'`, rejects updating
  to `bogus`, and rejects a `libraries` row carrying `group_id`; throwaway rows deleted.
- `[ALL-02] existing library, group and mistakes session behavior is unchanged`
  — library 10/20/30/50 stay scoped to `units` with `scopeId:"all"` and reject
  all/null/25/40; group 10/all (`prefixes` = 19) still work and reject 50/25/"bogus";
  mistakes with no active mistakes → 409 NO_MISTAKES, then after one wrong answer the
  re-test carries that entry with NULL library/group and `scopeId:"mistakes"`.

### `qa/tests/ranking.test.mjs` — 3 tests (R24)

- `[RANK-01] GET /api/ranking requires authentication` — anonymous, forged cookie and
  logged-out real session all → 401 UNAUTHENTICATED with no ranking payload.
- `[RANK-01] counts match progress; order, competition ties, top 10, currentUser, totalUsers and privacy`
  — 13 staged accounts with tie groups inside and outside the top 10; the expected ranking
  is recomputed from MySQL (`users LEFT JOIN` aggregated `user_entry_progress`) and each
  caller's whole response is compared deep-equal (response keys, 10 entries, currentUser,
  totalUsers = `COUNT(*) users` = DB total > 10, `topLimit:10`, row keys exactly
  `rank`,`username`,`learned`,`learning`,`isCurrentUser`). Explicit tie/rank checks
  (D/E tie, F = tie+2; K/L tie, M = tie+2), ordering checks, caller inside vs outside the
  top 10, only the caller's row flagged, counts equal `/api/progress` (190/1 and 260/4),
  guest login sees its own DB-derived row, no email/password/hash anywhere (no `@`), and
  row counts for users/progress/sessions/answers unchanged after all GETs.
- `[RANK-01] zero-progress accounts are ranked with 0 learned / 0 learning` — a brand-new
  account has 0/0 and its DB-derived rank with totalUsers including it; after a zero-seen
  progress row, progress still reports learned 0 / learning 0 (summary.new remains 2,843)
  and the ranking still reports 0/0.

## 4. New QA frontend tests

### `qa/frontend/t46-libraries-ranking.test.tsx` — 13 tests

- `[ALL-03]` ×5: topbar href for all four default modes; all-libraries quiz route (POST body
  exactly `{scopeType:'libraries',mode,plannedCount,shuffle}` with no ids, session fields,
  valid pooled entries, first rendered question matches the first planned entry, `All
  libraries` label, Home exit, no `Mistakes re-test`); counts 20/30/50 with spelling mode;
  unsupported counts fall back to 10, a non-`all` scope goes Home without posting, and a
  legacy `/test/units/all` stays a library session; Progress recent-tests label and
  All-libraries-filter-only visibility.
- `[RANK-02]` ×8: loading (role=status, aria-live, no table/rank before release, then
  ready); error + localized alert + retry recovery; populated focus `#4 of 5` + meta +
  caption + scoped headers + six rows/counts + single `aria-current` row + `You` badge +
  capitalized names + no email + no tfoot + bank-filter independence without refetch; outside
  top 10 (`#13 of 14`, 10 tbody rows, separated tfoot row `#13 0 0`, exactly one current
  row, 中文 copy + live EN switch without refetch); tied totals (Amy/Ben/Zoe #1, Cara #4,
  Alice/Guest #5, only Alice current, no tfoot); Chinese populated copy and live switch;
  MockApi ranking semantics (caller + guest, ignored caller seed, shared ranks, username
  order, top 10 + caller, totals 4/14, ranks 3/13, live progress, no `@`); MockApi
  `POST /api/sessions` `libraries` behavior (10/20/30/50 pooled sessions, validation naming
  fields, no rejected sessions stored, explicit null ids, shuffle changes order only).

## 5. Stale QA tests/docs fixed (all under `qa/**`)

The baseline API run before QA changes was **13 files / 68 tests, 5 failures** because
migration 004 (`libraries` scope) changed documented/expected counts. QA-owned files were
updated:

- `qa/tests/data.test.mjs` — DATA-01 now expects 4 migrations including `004_libraries_scope`.
- `qa/tests/default-mode.test.mjs` — DATA-09 migration list now includes `004_libraries_scope`.
- `qa/tests/guest.test.mjs` — runner rerun now reports `0 migration(s) applied, 4 already
  applied`; a clean 001/002 scratch DB applies 003 **and** 004 (`2 migration(s) applied, 2
  already applied`), 004 recorded once; rerun reports 4 already applied. The conflict
  scenarios still fail at 003 as before.
- `qa/tests/docs-contract.test.mjs` — `[R18]` resolved-count wording follows the current
  `server/API.md` ("for a library or all-libraries test or ... for a group"); added a new
  `[R23/R24]` contract test for the all-libraries scope row, migration 004 CHECK/ALTER
  statements, and the ranking auth/order/ties/top-10/currentUser/no-credentials/read-only
  documentation (6 docs-contract tests now).
- `qa/traceability/requirements-matrix.md` — added R23/R24 rows, E34/E35 edge cases, v10
  legend, case index rows; intro/scope updated to R1–R24.
- `qa/traceability/acceptance-test-plan.md` — added the v10 addendum with ALL-01, ALL-02,
  ALL-03, RANK-01, RANK-02 and the verification-run record; GUEST-01 migration-count wording
  amended for 004.
- `qa/traceability/fixtures.md` — migration list/DB section updated for 004 and the new
  fixtures.
- `qa/tools/check-plan.mjs` — R1–R24 validation, new `ALL`/`RANK` case prefixes.
- `qa/tests/README.md` — file table updated for 15 test files, new files, 004 expectations,
  docs-contract 6 tests.
- `qa/README.md` — t46 addendum and current counts.

## 6. Findings

**Product defects: none found.** No product code was modified by QA.

Low observations (non-blocking, no fix requested in this task):

1. **MockApi all-libraries selection differs from the backend.** `src/test/mockApi.ts`
   deterministically takes the first N entries of each tier (`tier.slice(0, remaining)`) and,
   with `shuffle:true`, shuffles the whole `entryIds` list; the real backend picks randomly
   within each tier and, with `shuffle:false`, sorts the picked set into source order, with
   `shuffle:true` randomizing only inside each tier. The product test
   `src/App.test.tsx` ("parses supported all-libraries counts … first entries come from
   units") therefore only holds under MockApi; against the real backend the selected set
   varies per request and the first entry may be from topics/roots (by documented design).
   The product UI handles any pooled entry correctly, so this is a test-harness fidelity
   observation, not a product defect. The new QA tests avoid asserting the first bank for
   the backend; the API test verifies source order of the selected set and tier-local
   shuffle.
2. **Session `mode`/`scopeType` are trimmed by `readRequiredString`.** Values such as
   `"mixed "` or `"libraries "` are accepted after trimming (not documented as invalid), so
   the QA validation matrix uses values that remain invalid after trimming. This is existing
   API behavior, not introduced by the v10 features.
3. **Baseline QA failures were stale expectations, not product failures.** All five baseline
   failures were caused by the pre-004 QA migration-count/doc assertions; fixed as above.

## 7. Residual / not covered

- No real-browser visual/layout verification of the Ranking card or topbar (no
  Playwright/Chromium by instruction); jsdom + product MockApi + static docs only. Real
  device/browser placement, overflow and screen-reader output remain a manual residual.
- The ranking API test uses the test DB's account population plus 13 staged accounts
  (and the all-libraries test's staged account); it does not exercise a production-size
  account list. The DB-derived expectation is population-independent.
- No commit was made; `git status` shows only QA-owned files added/modified by this task
  (`qa/**`), plus the pre-existing teammate changes under `server/**` and `src/**`.
