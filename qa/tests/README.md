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
  test execution order or fixed fixtures unless the test is the first to register them.
- Import helpers: `ApiClient` (`../lib/http.mjs`), `queryJson/sqlNumber/queryRows`
  (`../lib/mysql.mjs`), `collectDbState/orphanChecks/findDayStreakColumns`
  (`../lib/verify.mjs`), fixtures (`../lib/fixtures.mjs`).
- Session-create/answer test cases use the backend contract recorded in
  `../traceability/fixtures.md`.
- Runner: `node qa/tools/run-api-tests.mjs` resets the DB, starts the backend on the QA
  port, runs all files serially (`--test-concurrency=1`), stops the backend, and checks
  that `ket_words` was untouched.

## Files → plan areas (currently 16 test files, all passing; test count in `qa/reports/api.md`)

| File | Cases |
|---|---|
| `helpers.mjs` | shared client/user/answer/session/DB-snapshot helpers (not a test file) |
| `data.test.mjs` | DATA-01…DATA-08 (counts, seed idempotency, schema/FKs, vocab API equality, edge lookups, DB persistence, fresh-process persistence on port 3102, orphans; t62: six migrations incl. 003_guest_account, 004_libraries_scope, 005_remove_email and 006_mistakes_streak; legacy email column/unique key absent; t65: `orphanChecks()` contains only true orphans (all zero) and `learnedActiveMistakeCount()` reports the valid learned-but-active state) |
| `auth.test.mjs` | AUTH-01…AUTH-10, AUTH-12 (register, duplicates, validation, login/logout lifecycle, uniform credential errors, 401 matrix incl. forged/alg-none/tampered cookies, bcrypt + no-leak, cookie flags/claims, server-side logout revocation, user isolation, settings validation + change-password) |
| `answers-learned.test.mjs` | ANS-03 (all modes, variants, synonyms, cross-library boundary, validation), ANS-04, ANS-05 (duplicate in-session 409 with no state changes, invalid session cases, no-sessionId behavior), LEARN-01…LEARN-06. t62 (R26): LEARN-04/06 updated — global LEARNED never resolves an active mistake; mistake active state and the internal mistakes-only streak are independent of global learned |
| `mistakes.test.mjs` | MISTAKE-01, MISTAKE-03, MISTAKE-04, MISTAKE-05 (active list shape/order, wrong reactivation, mistakes re-test scope+filter+strict resolve flow+NO_MISTAKES, per-user isolation). t62 (R26): MISTAKE-02 is SUPERSEDED by MISTAKE-07 and its old "learned clears a mistake" test was removed; MISTAKE-03/04 now require two consecutive MISTAKES-scoped corrects and include learned-but-active rows in the re-test selection |
| `sessions-progress.test.mjs` | COUNT-05 (start matrix incl. v9 library 30/50 and group 30/caps, group caps, mistakes scope, invalid payloads incl. 25/31/40/51/strings/decimals), COUNT-06 (unique/scope/All sets incl. library 30/50), COUNT-07 (completion totals/progress), SESS-01 (ownership/list filters), SESS-02 + SESS-02b (resume after login, atomic rejections), PROG-01 (empty + known history), PROG-02 (logout/login persistence, Bob isolation) |
| `audio-settings.test.mjs` | AUDIO-02, AUDIO-05 API side (autoPlayAudio persistence/validation and per-user isolation) |
| `streak.test.mjs` | STREAK-03 (no day-streak keys in any response; t62: only the global `user_entry_progress.correct_streak` and the internal R26 `user_mistakes.mistakes_correct_streak` columns exist; the latter is never exposed in API JSON), STREAK-04 API side (no daily-practice gate; fresh user with 0 today can start/complete) |
| `robustness.test.mjs` | API-01 (malformed JSON, non-object bodies, 413, unknown fields, wrong types, unknown routes/methods, malformed URL, SQLi-shaped inputs, no leakage, no-store, nothing written; t65: invariant sum uses only true `orphanChecks()` — learned-but-active mistakes are valid, not orphans) |
| `shuffle.test.mjs` | v3 SHUFFLE-01 (optional `shuffle` boolean accepts true/false, defaults false; randomizes saved order for All/library/mistakes without changing the selected set; strict boolean validation) |
| `default-mode.test.mjs` | v4 DATA-09, AUTH-13, AUTH-14 (default test mode column/API/settings persistence; t62: schema_migrations lists 001–006 incl. 006_mistakes_streak) |
| `priority.test.mjs` | v6 COUNT-08 (New → Learning → Learned selection/order for group/library 10/20/All, tier fill-up, shuffle only within tiers, zero-seen rows = New, mistakes re-tests keep active-mistake newest-first ordering/shuffle — R26 changes membership/removal, not this ordering) + v9 COUNT-09 (library 30/50 and group 30 tier fill/caps/shuffle at the numeric request). Group tiers are staged through the real answer API or direct `user_entry_progress` rows; library tiers stage rows in `ket_words_test` to reach the tier boundaries; all assertions go through `/api/sessions` and `/api/mistakes`. |
| `docs-contract.test.mjs` | v9 R18/R22 + t41 R17/R19 + v10 R23/R24 static docs/source contract (now **6 tests**): `server/API.md` documents library 10/20/30/50, group 10/20/30/all/null, all-libraries 10/20/30/50 with NULL ids, mistakes all/null and min(requested, size); username-only guest/migration 003 idempotency, legacy 003-checksum compatibility, migration 005 email-column removal, no EMAIL_TAKEN/password-email claim in the auth contract; migration 004 widens `chk_sessions_scope_type`; `GET /api/ranking` auth/order/ties/top-10/currentUser/no-credentials/read-only docs; Quick Test hint constants and render proof; no email fields in auth/signed-in sources; legacy e2e Chinese hint; R17/FX-01–FX-04/E27 superseded. |
| `guest.test.mjs` | v9/v11 GUEST-01 / R22: migration 003 guest row/hash/defaults; schema_migrations records 003/004/005/006 once; login by username (case-insensitive), wrong password 401; shared settings/progress; migration-runner rerun is a no-op preserving guest changes (6 already applied); registration with guest username → 409; scratch DBs: existing "Guest" username is a no-op, reserved-id conflict fails cleanly, old 003 checksum refreshed then 004/005/006 apply; clean 001/002 scratch DB applies 003/004/005/006 (4 applied, 2 already applied) and final users has no email column. |
| `all-libraries.test.mjs` | v10 R23 ALL-01 (all-libraries scope 10/20/30/50 from the 2,843-entry union, tier fill, catalogue order, tier-local shuffle, DB row, strict validation with no rows created, 401) and ALL-02 (migration 004 CHECK constraint via information_schema and raw SQL, recorded once; unchanged library/group/mistakes session behavior). Staged progress rows live only in `ket_words_test`; every session assertion goes through the real API. |
| `ranking.test.mjs` | v10 R24 RANK-01 (GET /api/ranking: 401 without a valid session; DB-derived expected ranking compared deep-equal for 13 staged accounts; learned DESC/learning DESC; competition ties inside and outside the top 10; top-10 cutoff; currentUser always; guest and zero-progress accounts; `totalUsers`; counts equal `/api/progress`; no credentials/private account data; read-only GETs). |
| `strict-mistakes.test.mjs` | t62/t65 R26 (4 tests) MISTAKE-06 (migration 006 fresh 001–006 apply, 005→006 upgrade, default 0 for existing rows, guarded/idempotent hand + runner reruns preserving a non-zero streak, internal-only column, seed still 3/76/2843), MISTAKE-07 ×2 (separate mistakes-only streak: wrong in library/group/all-libraries/MISTAKES/unscoped resets 0 and reactivates; only active MISTAKES-scoped corrects increment; one never clears even when globally LEARNED; two consecutive MISTAKES-scoped corrects resolve; outside/unscoped corrects inert; global learned independent; t65 concurrency regression: two simultaneous MISTAKES-scoped corrects on the same active mistake resolve exactly once — one response sees streak 1/active, one resolved; final active=0/streak=0/resolved_at set, global learned true, no double-resolve), MISTAKE-08 (GET /api/mistakes/progress.activeMistakes/MISTAKES selection include learned-but-active with real learned/correctStreak, optional library filter, `mistakeActive` actual active, exact JSON key sets; t65 helper contract: `orphanChecks()` has no learned-active key and stays all-zero while `learnedActiveMistakeCount()` reports the valid non-zero state). Uses transient `ket_words_test_m6fresh` and `ket_words_test_m6upgrade` scratch DBs, dropped in finally blocks. |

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
