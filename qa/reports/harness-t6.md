# t6 — QA harness & acceptance plan: report

Task: t6 [qa1] — Requirements traceability, acceptance test plan, and isolated MySQL test harness.
Owner: qa-engineer. Date: 2026-12-20 (UTC). Verdict: **PASS**.

## Deliverables (all under `qa/`; no edits to root `package.json`, `src/**`, `server/**`)

| Path | What it is |
|---|---|
| `qa/traceability/requirements-matrix.md` | R1–R10 → acceptance criteria → case IDs + edge matrix E01–E19 |
| `qa/traceability/acceptance-test-plan.md` | 78 executable cases: type, priority, automation, steps, expected, evidence |
| `qa/traceability/fixtures.md` | Users, entries, groups, expected counts, API payloads, DB tables, reset procedure |
| `qa/README.md` | Commands, safety rules, step-by-step harness behavior, troubleshooting, t7/t8 hand-off |
| `qa/qa.cmd`, `qa/tools/qa.mjs` | Launcher (`qa\qa.cmd <cmd>`) that finds Node 26 when `node` is not on PATH |
| `qa/lib/config.mjs` | Environment loading (`qa/.env.test`, `QA_*` only) + DB-name/port safety guards + backend env |
| `qa/lib/mysql.mjs` | mysql CLI wrapper (temp option file, no password in argv), read-only `ket_words` snapshot, test-DB recreate |
| `qa/lib/backend.mjs` | Discovers root scripts (`db:migrate`, `db:seed`, `server`), spawns migrate/seed, starts/stops backend on 3101, health poll, port checks, PID listener helper |
| `qa/lib/http.mjs` | Cookie-jar `ApiClient` for API tests (t7) / smoke |
| `qa/lib/fixtures.mjs` | Deterministic fixtures from `src/data/generated.ts` + expected counts |
| `qa/lib/verify.mjs` | DB state collection, seed-count assertions, orphan checks, day-streak column scan |
| `qa/tools/run-mysql-harness.mjs` | HARNESS-01 full flow (guards → DB prep → idempotency → backend → smoke → isolation proof) |
| `qa/tools/reset-test-db.mjs` | Recreate/reseed `ket_words_test`, verify counts, protected-DB diff |
| `qa/tools/smoke.mjs` | Smoke checks: health, libraries, all 2,843 entries vs `generated.ts`, 404 contract, DB orphans |
| `qa/tools/check-guards.mjs` | HARNESS-02 self-test (28 checks) |
| `qa/tools/check-plan.mjs` | Matrix ↔ plan ↔ requirements ↔ edge-case ↔ file-reference consistency |
| `qa/tools/run-api-tests.mjs` | t7 runner: reset DB + start backend + `node --test` over `qa/tests/**/*.test.mjs` (serial) + stop + `ket_words` check |
| `qa/tools/start-backend.mjs` | Start QA backend on 3101 until Ctrl+C (for manual/t8 use) |
| `qa/tests/README.md` | t7 test conventions, case-ID prefixes, planned files |
| `qa/artifacts/harness-summary.json` | Machine-readable evidence of the harness run below |

`qa/.env.test` (local MySQL password) is untracked and git-ignored; only `qa/.env.test.example` is intended for commit.

## Evidence — commands executed (from repo root)

Node 26 is not on PATH in the default shell, so the `qa.cmd` launcher was used (it resolves
`C:\Program Files\nodejs\node.exe`; direct `node qa/tools/...` works when Node is on PATH).

| # | Command | Result |
|---|---|---|
| 1 | `.\qa\qa.cmd guards` | **PASS** — `GUARDS PASS (28 checks)`; rejects `ket_words`/`mysql`/… DB names and ports 5173/5174/3001/3002/3306; accepts only `ket_words_test*` and ports 3100–3199; env targets test DB only; `qa/.env.test` is git-ignored |
| 2 | `.\qa\qa.cmd harness` (`node qa/tools/run-mysql-harness.mjs`) | **PASS**, exit 0 — see output below; summary in `qa/artifacts/harness-summary.json` |
| 3 | `.\qa\qa.cmd plan` (`node qa/tools/check-plan.mjs`) | **PASS** — `PLAN CHECK PASS`: 10/10 requirements in matrix and plan, 78 detailed cases, matrix ↔ plan agree, 19 edge cases E01–E19 mapped, 8 referenced harness/lib files exist |
| 4 | `.\qa\qa.cmd smoke` with no backend running | **Negative control**: exit 1, `FAIL GET /api/health ... backend not reachable at http://127.0.0.1:3101` — smoke does not false-pass |
| 5 | `netstat -ano` after the run | no listener on 3101; 5173 still `[::1]:5173 LISTENING pid 16740`; 3306 untouched |
| 6 | `git check-ignore qa/.env.test qa/artifacts/logs/...` | both ignored (`qa/.gitignore`) |
| 7 | `.\qa\qa.cmd api-tests` (t7 runner before any tests exist) | Prepares `ket_words_test` (migrate/seed exit 0, counts 3/76/2843, `ket_words` unchanged), then exits 1 with `No qa/tests/**/*.test.mjs files found. The API suite is implemented in t7.` — runner wiring verified, no false pass |

### Harness run output (`.\qa\qa.cmd harness`, 2026-12-20T14:14:42Z–14:14:56Z)

```
[harness 14:14:42] database=ket_words_test api=http://127.0.0.1:3101 (protected: ket_words, port 5173)
[harness 14:14:42] guards OK (28 checks)
[harness 14:14:43] ket_words before: exists (12 tables); port 5173 listening=true pids=[16740]
[harness 14:14:44] recreated database ket_words_test (dropped if it existed)
[harness 14:14:45] migrate: pnpm.cmd run db:migrate -> exit 0 (504ms) OK
[harness 14:14:45] seed: pnpm.cmd run db:seed -> exit 0 (477ms) OK
[harness 14:14:46] protected database ket_words unchanged: OK
[harness 14:14:47] counts: libraries=3, groups=76 ({"roots":3,"topics":43,"units":30}), entries=2843 ({"roots":104,"topics":1253,"units":1486})
[harness 14:14:48] idempotency: migrate exit 0 (331ms), seed exit 0 (413ms), counts identical
[harness 14:14:51] idempotency OK (migrate+seed again: exit 0, counts identical)
[harness 14:14:52] backend started: pid=18752 200 {"ok":true,"status":"ok","database":"up","timestamp":"2026-12-20T14:14:52.623Z"}
[harness 14:14:55] PASS GET /api/health -> 200 ok, database up
[harness 14:14:55] PASS GET /api/libraries -> 3 libraries (units, topics, roots) with expected counts
[harness 14:14:55] PASS GET /api/libraries/units -> 30 groups, 1486 entries equal generated.ts
[harness 14:14:55] PASS GET /api/libraries/topics -> 43 groups, 1253 entries equal generated.ts
[harness 14:14:55] PASS GET /api/libraries/roots -> 3 groups, 104 entries equal generated.ts
[harness 14:14:55] PASS GET /api/libraries/nope -> 404 JSON LIBRARY_NOT_FOUND
[harness 14:14:55] PASS GET /api/qa-no-such-route -> 404 JSON NOT_FOUND
[harness 14:14:55] PASS MySQL ket_words_test: 3 libraries, 76 groups, 2843 entries, no orphans
[harness 14:14:55] backend stopped: port 3101 released=true
[harness 14:14:56] ket_words unchanged: OK
[harness 14:14:56] port 5173 untouched: listening=true pids=[16740]
HARNESS PASS — ket_words_test prepared (3 libraries / 76 groups / 2843 entries), migrate+seed idempotent, 8 smoke checks passed against http://127.0.0.1:3101, ket_words untouched, port 5173 untouched.
```

Key evidence details from `qa/artifacts/harness-summary.json`:

- `ok: true`; `database: "ket_words_test"`; `apiPort: 3101`; `baseUrl: "http://127.0.0.1:3101"`.
- `preparation.steps`: migrate exit 0 (504 ms), seed exit 0 (477 ms); counts 3/76/2843 with
  per-bank groups `{roots:3, topics:43, units:30}` and entries `{roots:104, topics:1253, units:1486}`.
- `idempotency.ok: true`, `countsUnchanged: true` (second migrate 331 ms, second seed 413 ms).
- `smoke.checks`: 8/8 passed (list above). `GET /api/libraries/units|topics|roots` compared all
  2,843 entries field-by-field with `src/data/generated.ts` (`id, bank, groupId, term, variants, pos, clue`)
  and all 76 groups (`id, order, title, titleZh, entryCount`): **0 mismatches**.
- `protectedDatabase`: `ket_words` existed before and after (12 tables; it was created by the
  backend engineer's own t1 verification), `unchanged: true`, `diff: []`.
- `port5173`: listening before/after, PID 16740 before/after → `untouched: true`.
- Backend process tree (pid 18752) stopped; port 3101 released; no listener on 3101 afterwards.
- Logs: `qa/artifacts/logs/harness-2026-12-20T14-14-43-476Z.log` (migrate/seed output),
  `qa/artifacts/logs/backend-qa.log` (backend stdout/stderr). Both git-ignored.

## Backend contract used (confirmed with backend-engineer)

- Root scripts: `pnpm db:migrate` (creates/updates DB + migrations), `pnpm db:seed` (upserts from
  `src/data/generated.ts`), `pnpm server` = `node server/src/index.ts` (no watch/build; used by the
  harness), `pnpm start` = built `server/dist/index.js`, `pnpm dev:server` = watch.
- Env set by the harness for every backend command (`backendEnv`): `NODE_ENV=test`,
  `DB_HOST/PORT/USER/PASSWORD`, `DB_NAME=ket_words_test` (plus `DB_DATABASE`, `MYSQL_DATABASE`,
  `DATABASE_URL` aliases), `PORT=3101`, `JWT_SECRET` (42-char QA-only string, backend requires
  ≥ 32), `SESSION_SECRET`, `COOKIE_SECURE=false`, `HOST`/`CORS_ORIGIN`/`APP_ORIGIN` (not needed:
  same-origin, no CORS). Root `.env` does not override process env (dotenv default).
- Schema from `server/migrations/001_initial_schema.sql`: `libraries`, `groups`, `entries`,
  `users`, `auth_sessions`, `user_entry_progress`, `user_mistakes`, `user_mode_stats`,
  `user_daily_stats`, `test_sessions`, `test_session_answers`, `schema_migrations`.
- t2 API contract (auth, answers, sessions, progress, mistakes, settings) is recorded in
  `qa/traceability/fixtures.md` and used to write the t7/t8 plan. At the time of this run only
  t1 endpoints (`/api/health`, `/api/libraries*`) were implemented; the smoke therefore covers
  those. The t7 suite will exercise the t2 endpoints once backend-engineer lands them.

## Test plan summary (for QA2/t7 and QA3/t8)

- 10 requirements, 78 detailed cases, 19 edge cases (E01–E19):
  HARNESS-01/02 · UI-01…08 · DATA-01…08 · AUTH-01…12 · NAV-01…06 · COUNT-01…07 ·
  ANS-01…07 · COMBO-01 · LEARN-01…06 · MISTAKE-01…05 · AUDIO-01…06 · STREAK-01…05 ·
  SESS-01/02 · PROG-01/02 · API-01.
- Every matrix row/edge row maps to detailed cases in the plan; every case heading carries its
  requirement tag(s); `qa/tools/check-plan.mjs` enforces this (currently passing).
- t7 (QA2): implement `qa/tests/*.test.mjs` with `node:test`, test names prefixed `[CASE-ID]`,
  run with `.\qa\qa.cmd api-tests` (resets `ket_words_test`, starts backend on 3101, runs serially,
  stops backend, verifies `ket_words` untouched); write `qa/reports/api.md`.
  `qa/tests/README.md` lists planned files → cases.
- t8 (QA3): build frontend (`pnpm build`), run QA backend on 3101 serving `dist/` (or Vite QA on
  5174 proxying to 3101), headless Chrome at 1440×960 and 390×844, instrument Web Audio /
  SpeechSynthesis, measure auto-advance timing (PASS band 0.4–2.5 s; wrong must not advance within
  2.5 s), screenshots to `qa/artifacts/screenshots/`, report `qa/reports/e2e.md`.

## Notes / limitations

- `pnpm --dir qa run <script>` fails in this environment because `node` is not on PATH; use
  `qa\qa.cmd <command>` or the full `node.exe` path (documented in `qa/README.md`).
- The harness never kills processes it did not start: if port 3101 is occupied it refuses to run.
- `start-backend.mjs` was syntax-checked and shares the tested `startBackend`/`stop` code path with
  the harness; its interactive Ctrl+C loop was not driven headlessly in t6.
- Harness run creates no user rows in `ket_words_test`; the DB was left cleanly seeded
  (3/76/2843, users=0) and the QA backend was stopped.
- No files outside `qa/**` were created or modified by QA. The protected `ket_words` DB stayed
  byte-for-byte row-count identical, and the user's Vite server on 5173 (pid 16740) was never
  contacted or restarted.
