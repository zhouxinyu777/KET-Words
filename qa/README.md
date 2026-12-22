# qa/ — QA harness, traceability and acceptance tests

Self-contained QA tooling for the KET Words v2 work. Owned by **qa-engineer**.

> **v8 addendum (2026-12-22, t30/t31 — Sensory Garden effects layer, R17):** the
> traceability matrix/plan now cover **R17** (device-local Effects settings: intensity
> Calm/Standard/Festive default Standard, ambient sound off, haptics on only where the
> Vibration API exists; the existing `ket-words:background-sound` key/meaning preserved as
> "Sound effects"; accessible EN/中文 account-menu region; no backend change; synthesized
> shared-AudioContext sound engine + ambient loop + haptics; pure priority/rate-limited
> effect mapping; aria-hidden pointer-events-none particle/ambient layers; one-time
> full-bloom reveal and once-per-mount chart draw) alongside R1–R16
> (`node qa/tools/check-plan.mjs` → **17/17 requirements, 101 cases, E01–E27**).
> QA-owned `qa/frontend/` adds **t31-effects-core.test.ts** (42), **t31-effects-ui.test.tsx**
> (31) and **t31-effects-static.test.ts** (27) — 100 new Vitest/jsdom + source/CSS static
> tests, including the real audio module against a recording fake Web Audio graph, the
> real effect controller/haptics and the real components/quiz with audio/speech/vibration
> mocked at the browser boundary. The existing t26 UI/static tests were updated only for
> the v8 label rename ("Background sounds" → "Sound effects") and the complete audio mock.
> Final suite: QA frontend **5 files / 120 tests** pass, product `pnpm test` **16 files /
> 195 tests** pass, `pnpm typecheck` exit 0, `pnpm build` exit 0, guards 28 checks,
> `node qa/tools/reset-test-db.mjs` RESET PASS (`ket_words` unchanged, `ket_words_test`
> reset). **No Playwright/Chromium/e2e run, no screenshot refresh, no `docs/**` or
> `server/**` edits**; the legacy Playwright e2e specs still reference v7 labels and were
> intentionally not updated/run. One low-severity non-blocking finding is recorded (see
> the report): several unseen full-bloom groups arriving together each announce their
> once-only reveal immediately instead of waiting, contrary to the hook comment. Evidence:
> `qa/reports/t31-sensory-garden.md`, logs `qa/artifacts/logs/t31-*.log`. Real-device
> checks (audio character/unlock, vibration feel, low-end performance, true reduced-motion
> and short-screen account-panel rendering) remain manual residuals in that report.
>
> **v7 addendum (2026-12-22, t27 — phone quiz toolbar, FULL LIST reveal controls, library
> Quick Test, R16):** the traceability matrix/plan now cover **R16** (UI-14 one-line phone
> quiz toolbar with icon-only Settings/Exit and hidden scrollbar; UI-15 FULL LIST
> En/中文 visibility switches with per-entry reveal/re-hide and swapped mobile rows;
> UI-16 library Quick Test header button + dedicated setup page) alongside R1–R15
> (`node qa/tools/check-plan.mjs` → 16/16 requirements, 97 cases, E01–E26). R16 is
> frontend-only and verified **without browser automation**: product `pnpm test` (13 files
> / 149 tests), the QA-owned `qa/frontend/` suite
> (`pnpm exec vitest run --config qa/frontend/vitest.config.ts` → 2 files / 20 tests:
> jsdom + source/CSS static), `pnpm typecheck` (exit 0) and `pnpm build` (exit 0). No
> Playwright/Chromium/e2e run and no screenshot refresh; `docs/**` and `server/**` were not
> modified; `ket_words` stayed unchanged and `ket_words_test` was reset by
> `node qa/tools/reset-test-db.mjs`. Evidence:
> `qa/reports/t26-mobile-full-list-quick-test.md`, logs `qa/artifacts/logs/t27-*.log`.
>
> **v6 addendum (2026-12-22, t23 — priority selection + quiz refinements, R14/R15):** the
> traceability matrix/plan now cover **R14** (library/group sessions prioritize New →
> Learning → Learned; COUNT-08, API/DB) and **R15** (per-question option reset,
> progress/counter order, collapsible phone settings/compact quiz, every-10 combo, shared
> AudioContext + speech priming, sprouting garden stage; UI-13, COMBO-02, AUDIO-07,
> GARDEN-05) alongside R1–R13 (`.\qa\qa.cmd plan` → 15/15 requirements, 94 cases,
> E01–E25). `qa/tests/priority.test.mjs` adds 4 `[COUNT-08]` tests (full API suite
> **11 files / 55 tests**, all pass); the R15 cases are verified **without browser
> automation** via `pnpm test` (13 files / 142 tests), `pnpm typecheck` (exit 0) and
> `pnpm build` (exit 0), plus CSS static review. No Playwright/Chromium/browser suite was
> run in t23, no screenshot was regenerated, and `docs/screenshots/` was not modified;
> `ket_words` stayed unchanged and `ket_words_test` was reset by the runner. Evidence:
> `qa/reports/t23-priority-quiz.md`, logs `qa/artifacts/logs/t23-*.log`.
>
> **v3 addendum (2026-12-21):** the API suite grew to **48 tests** (adds `SHUFFLE-01` for the optional `shuffle` session field) and the browser suite was **53 runs / 673 checks** after aligning its selectors and POST-body assertions with the v3 Shuffle default, the second account-menu switch and the scoped `PreferencesContext` UI-preference storage. The five v3 features (feedback slot, Shuffle, daily curve, light theme, background-sound switch) also have dedicated frontend Vitest and integration browser coverage described in the root README; the original ten requirements and case IDs below remain the traceability baseline.
>
> **v4 addendum (2026-12-21, t14):** the traceability matrix/plan now cover **R11** (global English / Chinese language switch, browser-only: UI-09/UI-10) and **R12** (account default test mode en-zh/zh-en/spelling/mixed, default en-zh: DATA-09, AUTH-13, AUTH-14, UI-11, UI-12) alongside R1–R10 (`qa\qa.cmd plan` → 12/12 requirements, 85 cases, 21 edge cases). `qa/tests/default-mode.test.mjs` adds the three API/DB cases; `qa/e2e/specs/i18n-default-mode.mjs` adds the four browser cases (each at 1440×960 and 390×844) and is registered in the runner. `run-api-tests` now runs 10 test files; the API suite is **51 tests** and the browser suite is **61 runs**. Traceability: `qa/reports/v4-language-default-mode.md` + the v4 addenda in `qa/reports/api.md`, `qa/reports/e2e.md`. No test ever touches `ket_words`, ports 3001/3002, or the user Vite on 5173.
>
> **v5 addendum (2026-12-21, t18 — Word Garden, R13):** the traceability matrix/plan now
> cover **R13** (Word Garden motivation effects: explore garland, full-bloom backdrop,
> 10-answer combo celebration) alongside R1–R12 (`qa\qa.cmd plan` → 13/13 requirements,
> 89 cases, 23 edge cases). `qa/e2e/specs/garden.mjs` adds **GARDEN-01…GARDEN-04** (6
> browser runs: GARDEN-01/02 at 1440×960 and 390×844, GARDEN-03/04 at desktop) and is
> registered in the runner; the browser suite is now **46 cases → 67 runs**. These are
> frontend-only effects verified through the browser + the existing unit tests
> (`src/lib/garden.test.ts`, `audio.test.ts`, `App.test.tsx`); no API/DB test was added.
> Evidence: `qa/reports/word-garden.md`, the v5 addendum in `qa/reports/e2e.md`,
> `qa/artifacts/e2e-summary.json`, and screenshots `garden-*`. Final t18 runs: typecheck 0,
> `pnpm test` 11 files / 115 tests, build 0 (index-BEUU6Tsx.css 82.60 kB /
> index-aHWnWiLm.js 391.70 kB), API suite 51/51, full browser suite **67/67 runs ·
> 1060/1060 checks · 150 screenshots** (GARDEN 6 runs / 149 checks / 30 screenshots),
> `ket_words` unchanged. Reset before the final browser run: `.\qa\qa.cmd db-reset`
> (`ket_words_test` recreated + migrated + seeded; `ket_words` untouched). QA still
> touches only `ket_words_test` and QA ports; the runner snapshots `ket_words`
> before/after every run.
>
> **Compact quiz follow-up (2026-12-21):** the quiz prompt's POS/instruction meta line was removed (no `.prompt-meta`, `.prompt-hint`, `.pos-tag`), and correct/wrong feedback is now a fixed floating `.feedback` card (no `.feedback-slot` reserved height; click-through background, clickable OK button). Unit tests, QA traceability, UI-02/UI-03/UI-10 and ANS-01/ANS-02 assertions, and screenshots were updated to match; the browser suite remains **61 runs / 911 checks**.

- **[traceability/requirements-matrix.md](traceability/requirements-matrix.md)** — the 17
  requirements + 27 edge cases mapped to case IDs.
- **[traceability/acceptance-test-plan.md](traceability/acceptance-test-plan.md)** — the
  executable test plan (every case: type, priority, steps, expected result, evidence).
- **[traceability/fixtures.md](traceability/fixtures.md)** — users, entries, groups,
  expected counts, API payload fixtures and DB tables.
- **`lib/`** — dependency-free Node helpers (config/guards, MySQL CLI wrapper, backend
  launcher, HTTP cookie client, fixtures, DB verification).
- **`tools/`** — the harness entry points (below), plus `check-plan.mjs`.
- **`tests/`** — API/DB acceptance tests (added/run in t7), **`e2e/`** — browser suite
  (t8), **`frontend/`** — QA-owned Vitest/jsdom + source/CSS static suite (v7 t26/t27
  and v8 t31; no browser), **`reports/`** — per-phase reports, **`artifacts/`** — logs,
  summaries and screenshots.

The harness and API suite need no dependencies: Node 26 built-ins only (native TS import
for `src/data/generated.ts`, global `fetch`, `mysql.exe`). The browser suite (t8) adds one
dev dependency, `playwright-core` (pinned in `qa/package.json` + `qa/pnpm-lock.yaml`; run
`pnpm --dir qa install` once) and uses the system Chrome. QA does **not** edit root
`package.json`, `src/**` or `server/**`.

## Safety rules (enforced in code and self-tested)

| Never touch | QA uses instead |
|---|---|
| database `ket_words` (or `mysql`/`information_schema`/…) | `ket_words_test` (optionally `ket_words_test_<suffix>`) |
| port `5173` (user-owned Vite) | QA backend `3101`; frontend QA `5174` or 3101 serving `dist/` |
| ports `3001`, `3002`, `3306` | `3100–3199` only, default `3101` |
| `.env` / committed credentials | untracked `qa/.env.test` (`QA_*` vars only) |
| user processes | only process trees the harness itself started (`taskkill /T`) |

- `assertSafeTestDbName` rejects anything that is not `ket_words_test(_suffix)`.
- `assertSafeApiPort` rejects any port outside `3100–3199` (so 5173/5174/3001/3002/3306
  are impossible).
- Every DB-touching command gets an env (see `backendEnv` in `lib/config.mjs`) that
  points **all** common DB variable names (`DB_NAME`, `DB_DATABASE`, `MYSQL_DATABASE`,
  `QA_DB_NAME`, `DATABASE_URL`) at the test DB and `PORT` at the QA port. Real process
  env wins over the root `.env` because the backend uses dotenv without override.
- Before/after snapshots of `ket_words` (existence + per-table row counts) and of the
  port-5173 listener (PID) are compared; any change fails the run with `SAFETY VIOLATION`.
- The harness refuses to start if the QA API port is already in use (it never kills an
  unknown process).

## Prerequisites (one-time)

1. MySQL 8.4 running at `127.0.0.1:3306` with the local dev credentials; `mysql.exe`
   at `C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe` (auto-detected; override
   with `QA_MYSQL_BIN`).
2. Create the untracked env file:

   ```powershell
   Copy-Item qa\.env.test.example qa\.env.test
   # edit qa\.env.test: set QA_DB_PASSWORD to the local MySQL password
   ```

   `qa/.env.test` is git-ignored (root `.gitignore` `.env.*` + `qa/.gitignore`). Only
   `QA_*` keys are read from it; process environment variables take precedence.
3. Root `package.json` must expose the backend scripts (owned by backend-engineer):
   `db:migrate`, `db:seed`, and `server` (runs `server/src/index.ts`; `start`/`dev:server`
   also accepted). Override with `QA_MIGRATE_CMD`, `QA_SEED_CMD`, `QA_START_CMD` if the
   names change.
4. Node 26. `node` is **not on PATH** in the default shell on this machine (it lives at
   `C:\Program Files\nodejs\node.exe`). Use the `qa\qa.cmd` launcher below — it finds
   `node` automatically — or call `node`/`node.exe` by full path. The `qa/package.json`
   scripts (`pnpm --dir qa run ...`) only work when `node` is on PATH.

## Commands (run from the repo root)

`qa\qa.cmd <command> [args...]` is the short form; each command is also a standalone
`node qa\tools\<script>` (use the full `node.exe` path if `node` is not on PATH):

| Short command | Equivalent | Purpose |
|---|---|---|
| `qa\qa.cmd harness` | `node qa\tools\run-mysql-harness.mjs` | Full HARNESS-01/02 flow (below) |
| `qa\qa.cmd harness --no-start` | `… --no-start` | Prepare/verify the DB only |
| `qa\qa.cmd db-reset` | `node qa\tools\reset-test-db.mjs` | Drop/recreate + migrate + seed + counts |
| `qa\qa.cmd db-reset --reseed` | `… --reseed` | Keep DB, re-run migrate + seed |
| `qa\qa.cmd guards` | `node qa\tools\check-guards.mjs` | Isolation guard self-test |
| `qa\qa.cmd plan` | `node qa\tools\check-plan.mjs` | Validate matrix/plan consistency |
| — | `pnpm exec vitest run --config qa/frontend/vitest.config.ts` | QA-owned frontend jsdom + source/CSS static checks (v7 t26/t27 + v8 t31; no browser) |
| `qa\qa.cmd smoke` | `node qa\tools\smoke.mjs` | Smoke a running QA backend on 3101 |
| `qa\qa.cmd api-tests` | `node qa\tools\run-api-tests.mjs` | API/DB suite (t7) |
| `qa\qa.cmd e2e` | `node qa\e2e\run-e2e.mjs` | Browser/visual suite (t8; needs `pnpm build` + clean DB; auto-starts/stops the QA backend on 3101) |
| `qa\qa.cmd start-backend` | `node qa\tools\start-backend.mjs` | Backend on 3101 until Ctrl+C |

Flags go directly after the command (no `--` separator): `.\qa\qa.cmd e2e --filter NAV`,
`.\qa\qa.cmd harness --no-start`, `.\qa\qa.cmd db-reset --reseed`,
`.\qa\qa.cmd smoke --json`.

```powershell
# Full harness (HARNESS-01/02): guards -> drop/recreate ket_words_test -> migrate -> seed
# -> verify 3/76/2843 -> migrate+seed again (idempotency) -> start backend on 3101
# -> smoke (health, libraries, all 2,843 entries vs generated.ts, 404s, DB orphans)
# -> stop backend -> prove ket_words and port 5173 untouched.
.\qa\qa.cmd harness

# Prepare/verify the test DB only (no backend, no smoke)
.\qa\qa.cmd harness --no-start

# Prepare the DB alone (drop + recreate + migrate + seed + counts):
.\qa\qa.cmd db-reset
# Keep the DB, only re-run migrate + seed (idempotency check):
.\qa\qa.cmd db-reset --reseed

# Start a backend on 3101 for manual/API work (keeps running until Ctrl+C):
.\qa\qa.cmd start-backend

# Smoke against an already-running QA backend on 3101:
.\qa\qa.cmd smoke
.\qa\qa.cmd smoke --base-url http://127.0.0.1:3101 --json

# Isolation guard self-test only:
.\qa\qa.cmd guards

# Validate the plan documents (R1-R17, case IDs, edge cases, referenced files):
.\qa\qa.cmd plan

# API/DB acceptance suite (t7; no tests exist yet -> exits 1 with a clear message):
.\qa\qa.cmd api-tests
```

Direct form (when `node` is on PATH, or by full path): `node qa\tools\run-mysql-harness.mjs`,
`node qa\tools\smoke.mjs`, `node qa\tools\check-plan.mjs`, etc.

Exit codes: `0` = pass, `1` = failure (details on stderr/stdout), `2` = bad CLI usage.
`--json` prints a machine-readable summary. Every harness run writes
`qa/artifacts/harness-summary.json` and logs under `qa/artifacts/logs/`
(`harness-<timestamp>.log` includes migrate/seed output, `backend-qa.log` includes the
backend stdout/stderr).

### What the harness does, step by step

1. `runGuardChecks()` — 28 assertions covering DB-name/port guards, env targeting,
   `JWT_SECRET` length, and `qa/.env.test` being git-ignored.
2. Snapshot `ket_words` + port-5173 listener PIDs.
3. `DROP DATABASE IF EXISTS ket_words_test; CREATE DATABASE ket_words_test ...`
   (or keep it with `--reseed`).
4. `pnpm db:migrate` then `pnpm db:seed`, spawned with the QA env
   (`NODE_ENV=test`, `DB_NAME=ket_words_test`, `PORT=3101`, `JWT_SECRET` test string,
   `COOKIE_SECURE=false`, etc.). Both run from the repo root through the local
   `pnpm.cmd` shim with `node` added to the child `PATH`.
5. Counts from MySQL: libraries 3, groups 76 (30/43/3), entries 2,843 (1486/1253/104).
6. Runs migrate + seed a second time and requires identical counts.
7. Starts the backend (`pnpm server` → `node server/src/index.ts`) on
   `127.0.0.1:3101`, waits for `GET /api/health` 200, runs smoke checks, then kills the
   process tree it started and waits for port 3101 to be released.
8. Compares the `ket_words` snapshot and 5173 listener PIDs with step 2.

The smoke checks (`tools/smoke.mjs`):
- `GET /api/health` → 200, `{ok:true, database:"up"}`
- `GET /api/libraries` → 3 libraries in order `units`, `topics`, `roots` with
  `groupCount`/`entryCount` 30/1486, 43/1253, 3/104
- `GET /api/libraries/{units,topics,roots}` → groups (id/order/title/titleZh/entryCount
  in generated order) and **all 2,843 entries deep-equal** to `generated.ts` on
  `{id, bank, groupId, term, variants, pos, clue}`
- `GET /api/libraries/nope` → 404 `LIBRARY_NOT_FOUND`; unknown `/api/*` → 404 `NOT_FOUND`
- MySQL: expected tables exist, counts match, zero orphan rows
  (`qa/lib/verify.mjs#orphanChecks`)

## QA phases and where things go

| Phase | Task | What to produce |
|---|---|---|
| t6 | this harness + plan | `qa/lib`, `qa/tools`, traceability docs, report in `qa/reports/harness-t6.md` |
| t7 (QA2) | API/DB acceptance | `qa/tests/*.test.mjs` (`node:test`, test names prefixed `[CASE-ID]`), runner `qa/tools/run-api-tests.mjs`, `qa/reports/api.md` |
| t8 (QA3) | browser/visual acceptance | `qa/e2e/` (playwright-core **devDependency in `qa/package.json`** + system Chrome, viewports 1440×960 / 390×844), `qa/artifacts/screenshots/`, `qa/artifacts/e2e-summary.json`, `qa/reports/e2e.md` — see `qa/e2e/README.md` |
| defects | after t7/t8 | minimal reproduction + case ID sent to backend-engineer/frontend-engineer; re-test after fix |

t7: tests reuse `qa/lib/http.mjs` (`ApiClient` with cookie jar), `qa/lib/mysql.mjs`
(queries against `ket_words_test`), `qa/lib/fixtures.mjs`, `qa/lib/verify.mjs`. Each API
test should reset state as needed using fresh `makeUser()` users rather than re-seeding
per test; the runner (or the harness) prepares the DB and backend once.

t8: build the frontend (`pnpm build`), then run the QA backend on 3101 (it serves
`dist/` with SPA fallback) for a production-like same-origin run, or Vite preview/dev on
5174 with `/api` proxied to 3101. See `qa/e2e/README.md` (created in t8). Capture
screenshots and measured timings/audio events in the report.

## Extending config

Copy `qa/.env.test.example` to `qa/.env.test` and set any of: `QA_DB_*`,
`QA_DB_NAME=ket_words_test_<suffix>`, `QA_API_PORT` (3100–3199), `QA_MIGRATE_CMD`,
`QA_SEED_CMD`, `QA_START_CMD`, `QA_MYSQL_BIN`, `QA_WEB_PORT`, `QA_WEB_URL`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Backend commands are not available yet` | Root `package.json` lacks the backend scripts (backend-engineer t1). Wait or set `QA_*_CMD`. |
| `QA API port 3101 is already in use` | Some process owns 3101. It is not killed automatically; stop the one you started (`node qa/tools/start-backend.mjs` cleans up on Ctrl+C) or pick another `QA_API_PORT` in 3100–3199. |
| `mysql CLI not found` | Set `QA_MYSQL_BIN` to the full `mysql.exe` path. |
| `Unknown database 'ket_words_test'` | Run the harness (it creates the DB via `db:migrate`). |
| Backend fails health check | Read the tail printed by the harness and `qa/artifacts/logs/backend-qa.log`; usually a missing env var (`JWT_SECRET` ≥ 32 chars is required) or a migration/seed failure (see the harness log). |
| `SAFETY VIOLATION: ket_words changed` | A backend command ignored `DB_NAME` and touched the real DB — stop, report the backend bug, and do not reseed until fixed. |
| Backend startup writes nothing useful | Try `QA_START_CMD="pnpm run start"` after `pnpm build:server`, or `QA_START_CMD="pnpm run dev:server"`. |