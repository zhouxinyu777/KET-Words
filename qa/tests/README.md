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

## Files → plan areas (currently 15 test files, all passing; test count in `qa/reports/api.md`)

| File | Cases |
|---|---|
| `helpers.mjs` | shared client/user/answer/session/DB-snapshot helpers (not a test file) |
| `data.test.mjs` | DATA-01…DATA-08 (counts, seed idempotency, schema/FKs, vocab API equality, edge lookups, DB persistence, fresh-process persistence on port 3102, orphans; v10: four migrations incl. 003_guest_account and 004_libraries_scope) |
| `auth.test.mjs` | AUTH-01…AUTH-10, AUTH-12 (register, duplicates, validation, login/logout lifecycle, uniform credential errors, 401 matrix incl. forged/alg-none/tampered cookies, bcrypt + no-leak, cookie flags/claims, server-side logout revocation, user isolation, settings validation + change-password) |
| `answers-learned.test.mjs` | ANS-03 (all modes, variants, synonyms, cross-library boundary, validation), ANS-04, ANS-05 (duplicate in-session 409 with no state changes, invalid session cases, no-sessionId behavior), LEARN-01…LEARN-06 |
| `mistakes.test.mjs` | MISTAKE-01…MISTAKE-05 (active list shape/order, active = not learned, reactivation, mistakes re-test scope+filter+resolve flow+NO_MISTAKES, per-user isolation) |
| `sessions-progress.test.mjs` | COUNT-05 (start matrix incl. v9 library 30/50 and group 30/caps, group caps, mistakes scope, invalid payloads incl. 25/31/40/51/strings/decimals), COUNT-06 (unique/scope/All sets incl. library 30/50), COUNT-07 (completion totals/progress), SESS-01 (ownership/list filters), SESS-02 + SESS-02b (resume after login, atomic rejections), PROG-01 (empty + known history), PROG-02 (logout/login persistence, Bob isolation) |
| `audio-settings.test.mjs` | AUDIO-02, AUDIO-05 API side (autoPlayAudio persistence/validation and per-user isolation) |
| `streak.test.mjs` | STREAK-03 (no day-streak keys in any response; only `user_entry_progress.correct_streak` column), STREAK-04 API side (no daily-practice gate; fresh user with 0 today can start/complete) |
| `robustness.test.mjs` | API-01 (malformed JSON, non-object bodies, 413, unknown fields, wrong types, unknown routes/methods, malformed URL, SQLi-shaped inputs, no leakage, no-store, nothing written) |
| `shuffle.test.mjs` | v3 SHUFFLE-01 (optional `shuffle` boolean accepts true/false, defaults false; randomizes saved order for All/library/mistakes without changing the selected set; strict boolean validation) |
| `default-mode.test.mjs` | v4 DATA-09, AUTH-13, AUTH-14 (default test mode column/API/settings persistence; v10: schema_migrations lists 001/002/003/004) |
| `priority.test.mjs` | v6 COUNT-08 (New → Learning → Learned selection/order for group/library 10/20/All, tier fill-up, shuffle only within tiers, zero-seen rows = New, mistakes re-tests unchanged) + v9 COUNT-09 (library 30/50 and group 30 tier fill/caps/shuffle at the numeric request). Group tiers are staged through the real answer API or direct `user_entry_progress` rows; library tiers stage rows in `ket_words_test` to reach the tier boundaries; all assertions go through `/api/sessions` and `/api/mistakes`. |
| `docs-contract.test.mjs` | v9 R18/R22 + t41 R17/R19 + v10 R23/R24 static docs/source contract (now **6 tests**): `server/API.md` documents library 10/20/30/50, group 10/20/30/all/null, all-libraries 10/20/30/50 with NULL ids, mistakes all/null and min(requested, size); 003 guest credentials/idempotency/conflict keys; migration 003 is a single INSERT-only `WHERE NOT EXISTS`; migration 004 widens `chk_sessions_scope_type` to include `libraries`; `GET /api/ranking` auth/order/ties/top-10/currentUser/no-credentials/read-only docs; the identity of the Quick Test hint in the **i18n catalogs** (the old guard grepped the wrong file), the constant-derived launcher buttons and the QA render-proof file; no stale 10/20-only copy or signed-in email claims; the legacy e2e spec's Chinese hint is current; R17/FX-01…FX-04/E27 are marked SUPERSEDED and no current matrix row/prose claims the removed intensity levels, with pre-v9 count claims amended (`[R17/R19/F2]`). |
| `guest.test.mjs` | v9 GUEST-01 / R22: migration 003 exact guest row + valid bcrypt cost-10 hash of 12345678 and defaults; schema_migrations records 003 once; login by username/email (case-insensitive) → same fixed guest id, wrong password 401; shared settings/progress across independent sessions; hand SQL rerun and `pnpm db:migrate` rerun are no-ops preserving guest changes (v10: the runner now reports 4 already applied); registration with guest username/email (any case) → 409; conflict scenarios on isolated `ket_words_test_guest*` scratch DBs: an existing username "Guest" is a no-op that records 003 and leaves the row untouched; email/reserved-id conflicts fail clearly via `uq_users_email`/`PRIMARY` without overwriting the existing account or recording 003; a DB carrying the old 003 checksum gets that checksum refreshed by migrate and then applies 004; clean 001/002 scratch DB applies 003 and 004 once (2 applied, 2 already applied) and a 004 rerun is a no-op. |
| `all-libraries.test.mjs` | v10 R23 ALL-01 (all-libraries scope 10/20/30/50 from the 2,843-entry union, tier fill, catalogue order, tier-local shuffle, DB row, strict validation with no rows created, 401) and ALL-02 (migration 004 CHECK constraint via information_schema and raw SQL, recorded once; unchanged library/group/mistakes session behavior). Staged progress rows live only in `ket_words_test`; every session assertion goes through the real API. |
| `ranking.test.mjs` | v10 R24 RANK-01 (GET /api/ranking: 401 without a valid session; DB-derived expected ranking compared deep-equal for 13 staged accounts; learned DESC/learning DESC; competition ties inside and outside the top 10; top-10 cutoff; currentUser always; guest and zero-progress accounts; `totalUsers`; counts equal `/api/progress`; no email/password/hash; read-only GETs). |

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
