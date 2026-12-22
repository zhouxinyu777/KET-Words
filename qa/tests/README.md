# qa/tests — API/DB acceptance suite (t7)

Node built-in test runner (`node:test`) + `node:assert/strict`. No npm dependencies.

## Conventions

- Files: `qa/tests/<area>.test.mjs` (e.g. `data.test.mjs`, `auth.test.mjs`,
  `answers-learned.test.mjs`, `mistakes.test.mjs`, `sessions-progress.test.mjs`,
  `audio-settings.test.mjs`, `streak.test.mjs`, `robustness.test.mjs`, `shuffle.test.mjs`).
- Every test name starts with the plan case ID in brackets, e.g.
  `test('[AUTH-01] register creates a user, sets cookie, returns safe user JSON', ...)`,
  so `run-api-tests.mjs --filter "^\\[AUTH-"` and the traceability matrix line up.
- Base URL: `process.env.QA_API_BASE_URL || 'http://127.0.0.1:3101'`. DB helpers target
  `QA_DB_NAME || 'ket_words_test'` only (helpers in `../lib/`).
- Create isolated users with `makeUser()` from `../lib/fixtures.mjs`; do not depend on
  test execution order or fixed emails unless the test is the first to register them.
- Import helpers: `ApiClient` (`../lib/http.mjs`), `queryJson/sqlNumber/queryRows`
  (`../lib/mysql.mjs`), `collectDbState/orphanChecks/findDayStreakColumns`
  (`../lib/verify.mjs`), fixtures (`../lib/fixtures.mjs`).
- Session-create/answer test cases use the backend contract recorded in
  `../traceability/fixtures.md`.
- Runner: `node qa/tools/run-api-tests.mjs` resets the DB, starts the backend on the QA
  port, runs all files serially (`--test-concurrency=1`), stops the backend, and checks
  that `ket_words` was untouched.

## Files → plan areas (currently 11 test files / 55 tests, all passing)

| File | Cases |
|---|---|
| `helpers.mjs` | shared client/user/answer/session/DB-snapshot helpers (not a test file) |
| `data.test.mjs` | DATA-01…DATA-08 (counts, seed idempotency, schema/FKs, vocab API equality, edge lookups, DB persistence, fresh-process persistence on port 3102, orphans) |
| `auth.test.mjs` | AUTH-01…AUTH-10, AUTH-12 (register, duplicates, validation, login/logout lifecycle, uniform credential errors, 401 matrix incl. forged/alg-none/tampered cookies, bcrypt + no-leak, cookie flags/claims, server-side logout revocation, user isolation, settings validation + change-password) |
| `answers-learned.test.mjs` | ANS-03 (all modes, variants, synonyms, cross-library boundary, validation), ANS-04, ANS-05 (duplicate in-session 409 with no state changes, invalid session cases, no-sessionId behavior), LEARN-01…LEARN-06 |
| `mistakes.test.mjs` | MISTAKE-01…MISTAKE-05 (active list shape/order, active = not learned, reactivation, mistakes re-test scope+filter+resolve flow+NO_MISTAKES, per-user isolation) |
| `sessions-progress.test.mjs` | COUNT-05 (start matrix, group caps, mistakes scope, invalid payloads), COUNT-06 (unique/scope/All sets), COUNT-07 (completion totals/progress), SESS-01 (ownership/list filters), SESS-02 + SESS-02b (resume after login, atomic rejections), PROG-01 (empty + known history), PROG-02 (logout/login persistence, Bob isolation) |
| `audio-settings.test.mjs` | AUDIO-02, AUDIO-05 API side (autoPlayAudio persistence/validation and per-user isolation) |
| `streak.test.mjs` | STREAK-03 (no day-streak keys in any response; only `user_entry_progress.correct_streak` column), STREAK-04 API side (no daily-practice gate; fresh user with 0 today can start/complete) |
| `robustness.test.mjs` | API-01 (malformed JSON, non-object bodies, 413, unknown fields, wrong types, unknown routes/methods, malformed URL, SQLi-shaped inputs, no leakage, no-store, nothing written) |
| `shuffle.test.mjs` | v3 SHUFFLE-01 (optional `shuffle` boolean accepts true/false, defaults false; randomizes saved order for All/library/mistakes without changing the selected set; strict boolean validation) |
| `default-mode.test.mjs` | v4 DATA-09, AUTH-13, AUTH-14 (default test mode column/API/settings persistence) |
| `priority.test.mjs` | v6 COUNT-08 (New → Learning → Learned selection/order for group/library 10/20/All, tier fill-up, shuffle only within tiers, zero-seen rows = New, mistakes re-tests unchanged). Group tiers are staged through the real answer API; library tiers stage `user_entry_progress` rows in `ket_words_test` to reach the tier boundaries; all assertions go through `/api/sessions` and `/api/mistakes`. |

Browser-only parts of cases (UI-*, NAV-*, COUNT-01…04, ANS-01/02/06/07, COMBO-01,
AUDIO-01/03/04/06, STREAK-01/02/04-copy/05, AUTH-11, UI portions of COUNT-07/PROG-02/
AUDIO-02/AUDIO-05) are executed in t8 (`qa/e2e/`). Run the API suite with
`.\qa\qa.cmd api-tests`; the final archived run is `qa/artifacts/api-tests-final.log`,
results are in `qa/reports/api.md`.

## Result reporting

After the run, fill `qa/reports/api.md`: per-case verdict (`PASS`/`FAIL`/`BLOCKED`/
`NOT RUN`), evidence (status/body excerpt, DB row, command), and defects with
reproduction. Report defects with case IDs to backend-engineer (CC captain for
blockers). Re-run after fixes and append re-test evidence.
