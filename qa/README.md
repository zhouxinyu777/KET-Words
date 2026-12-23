# qa/ — QA harness, traceability and acceptance tests

Self-contained QA tooling for the KET Words v2 work. Owned by **qa-engineer**.

> **t62 addendum (2026-12-23 — independent verification of Review Words (R25) and strict
> MISTAKES-only removal (R26), no Playwright):** QA frontend adds
> `qa/frontend/t62-review-words.test.tsx` (10 tests: `[REVIEW-01]` ×4 — trigger after the
> initial round, no-miss bypass, library zh-en/Word recall + all-libraries scopes,
> mixed/spelling mode fidelity; `[REVIEW-02]` ×1 — re-queue loop/pass order/termination/fresh
> options; `[REVIEW-03]` ×1 — official initial result vs review acknowledgment, sessionId on
> initial answers vs no sessionId on review answers, strict unscoped-review mistake behavior,
> no new endpoint; `[REVIEW-04]` ×1 — EN `Review Words` / 中文 `复习单词`, accessible
> announcements, live language switch, Chinese results acknowledgment, never "Recall Words";
> `[REVIEW-05]` ×3 — read-only revisit/navigation, feedback/combo/auto-advance/auto-play,
> guest mistakes re-test with unscoped review not clearing the mistake) and
> `qa/frontend/t62-strict-mistakes.test.tsx` (6 tests: `[MISTAKE-07]` ×2 — MockApi/API flow
> for global LEARNED independence, inert outside/unscoped corrects, one-vs-two MISTAKES-scoped
> corrects, wrong resets/reactivation, JSON key sets; `[MISTAKE-08]` ×4 — MISTAKES selection
> incl. learned-but-active + library filter, Mistakes page learned-but-active display and
> two re-tests to clear, Progress review list, EN/中文 strict copy). Final QA frontend suite
> **11 files / 173 tests pass**. API/DB adds `qa/tests/strict-mistakes.test.mjs` (3 tests:
> MISTAKE-06 migration 006 fresh/005-upgrade/idempotency/default-0/internal-only;
> MISTAKE-07 strict streak across library/group/all-libraries/MISTAKES/unscoped scopes;
> MISTAKE-08 read surfaces/selection/`mistakeActive`/JSON shapes) and updates stale QA
> expectations for 006 and R26 in data/default-mode/guest/streak/answers-learned/mistakes/
> priority/robustness/helpers (old MISTAKE-02 test removed as SUPERSEDED). Final API/DB
> suite **16 files / 78 tests pass**, `ket_words` unchanged. Product `pnpm test` **21 files /
> 246 tests pass**; `pnpm typecheck`, `pnpm typecheck:server`, `pnpm build` and
> `git diff --check` exit 0; docs-contract **6 tests** pass; plan **26/26 requirements, 122
> cases, E01–E37**; guards **28 checks**. No product defects found; no Playwright/browser
> automation/e2e/screenshots; QA edits only in `qa/frontend/`, `qa/tests/`, `qa/reports/`
> and QA READMEs. Evidence: `qa/reports/t62-review-words-strict-mistakes.md`,
> `qa/artifacts/t62-*`.
>
> **v11 addendum (email removed from accounts):** registration/login now use username + password only; the User JSON has five keys (`id`, `username`, `autoPlayAudio`, `defaultMode`, `createdAt`); migration 005 removes the legacy email column and unique key; the account menu and auth screens have no email field. The v9 addenda below describe the earlier hidden-email phase and are superseded by v11. API/DB suite **15 files / 76 tests** and QA frontend **9 files / 157 tests** pass; product **18 files / 223 tests** pass; the full Playwright suite passed **67/67 runs, 1,079 checks, 152 screenshots**, with no product defects. All 45 documentation screenshots were refreshed from that run plus a light-theme pass (`node qa/tools/refresh-docs-screenshots.mjs`). See [qa/reports/v11-email-removal.md](reports/v11-email-removal.md).

> **t46 addendum (2026-12-23 — independent verification of the all-libraries Start test and
> the Progress ranking, R23/R24, no Playwright):** API/DB adds
> `qa/tests/all-libraries.test.mjs` (4 tests: `[ALL-01]` ×2 — libraries scope 10/20/30/50 from
> the 2,843-entry union, tier fill, catalogue source order, tier-local shuffle, DB row and
> validation; `[ALL-02]` ×2 — migration 004 CHECK via information_schema + raw SQL, and
> unchanged library/group/mistakes sessions) and `qa/tests/ranking.test.mjs` (3 `[RANK-01]`
> tests — 401, DB-derived ranking comparison for 13 staged accounts, learned/learning order,
> competition ties, top-10 cutoff, currentUser inside/outside, guest, zero-progress,
> totalUsers, counts equal `/api/progress`, no credentials/private account data, read-only). The full API
> suite is **15 files / 76 tests pass** against the real backend + `ket_words_test`, with
> `ket_words` unchanged. QA frontend adds `qa/frontend/t46-libraries-ranking.test.tsx`
> (13 tests: `[ALL-03]` ×5 — topbar href for every default mode, quiz POST payload/labels/
> exit/counts/fallback, Progress session label + All-libraries-filter visibility;
> `[RANK-02]` ×8 — loading/error/retry/populated, rank/total, top-10 table, highlight,
> outside-top-10 tfoot, ties, EN/ZH live switch, accessibility, no private account data, bank-filter
> independence, MockApi libraries/ranking behavior). Final QA frontend suite **9 files /
> 157 tests pass**; product `pnpm test` **18 files / 223 tests pass**; `pnpm typecheck` and
> `pnpm build` exit 0; plan **24/24 requirements, 114 cases, E01–E35**; guards **28 checks**.
> Stale QA expectations for migration 004 were fixed in `qa/tests/data.test.mjs`,
> `default-mode.test.mjs`, `guest.test.mjs` and `docs-contract.test.mjs`; traceability
> (R23/R24, E34/E35, ALL-01…03, RANK-01…02) and `qa/tests/README.md` are updated. No product
> defects found; low observations (MockApi deterministic first-N selection vs backend
> random-within-tier selection; trimmed session mode/scope strings) are in
> `qa/reports/t46-libraries-ranking.md`; evidence in `qa/artifacts/t46-*`.
>
> **t41 addendum (2026-12-22 — independent verification of t40 F1/F3 + F2 traceability
> cleanup, no Playwright):** `qa/frontend/t41-quick-test-copy.test.tsx` (4 tests) renders
> `/quick-test/units|topics|roots` in EN and ZH with the real app + MockApi and proves the
> rendered count buttons equal `SESSION_COUNTS` (10/20/30/50), the hint is the current
> localized copy, the removed "10 or 20" wording cannot render, and the group launcher
> uses `GROUP_SESSION_COUNTS` + All (10/20/30/All, never 50). `qa/tests/docs-contract.test.mjs`
> now checks the i18n catalogs (not the old QuickTestPage comment), the constant
> derivation, and that the R17 row / FX-01…FX-04 headings / E27 row are marked
> **SUPERSEDED** (further intensity claims must be marked superseded/removed/ignored);
> it also guards the updated Chinese hint in the legacy e2e spec. The v8 addendum below
> and `qa/reports/t31-sensory-garden.md` are historical records. Final QA frontend
> **8 files / 144 tests**; docs-contract **5 tests**; no browser automation/e2e/screenshots;
> evidence in `qa/reports/t41-verify-hint-constants.md` and `qa/artifacts/t41-*`.
>
> **v9 addendum (2026-12-22, t34/t35/t36/t39 — Quick Test 30/50, single rich effects
> profile, restored sound/particles, Chinese POS badge, female-first voice, guest
> entry/username-only accounts, R18–R22):** the traceability matrix/plan now cover **R18**
> (whole-library Quick Test 10/20/30/50, group 10/20/30/All, mistakes unchanged,
> min(requested, available), tiered selection/shuffle), **R19** (effects intensity
> removed, one fixed rich profile, particle-free routine answers, restored counts
> 18/26/34 · 36 · 34/28/22/16/10, restored CSS/fade fix, restored/enriched combo
> arpeggio, applause, full-bloom, results and ambient sound, fallbacks), **R20** (FULL
> LIST Chinese visibility hides/shows the POS/word-type badge with the clue; per-row
> reveals and global reset), **R21** (female-first English voice: en-GB priority,
> allowlist/male exclusion, unknown/male-only/no-English fallbacks, async voices,
> prime/manual/auto-play, rate 0.85) and **R22** (guest migration 003 exact row/bcrypt,
> idempotency/conflict handling, login by username, shared guest data, GUEST
> ENTRY below Sign In with busy/error/EN-ZH states, username-only account UI) —
> alongside R1–R17 (`node qa/tools/check-plan.mjs` → **22/22 requirements, 109 cases,
> E01–E33**). QA-owned `qa/frontend/` grew with **t36-ui.test.tsx** (8 tests: guest
> entry, username-only accounts, Quick Test payloads) and **t36-voice.test.ts** (10 tests: real
> speech module + fake SpeechSynthesis), and the pre-existing t26/t31 files were
> updated to the v9 contract with additional restoration checks — final QA frontend
> suite **7 files / 140 tests** pass. API/DB suite adds **guest.test.mjs** (7) and
> **docs-contract.test.mjs** (3), and extends sessions/priority/data/default-mode —
> final **13 files / 66 tests** pass against the real backend + `ket_words_test`
> (including transient `ket_words_test_guest*` conflict DBs, dropped after use).
> Product `pnpm test` **16 files / 207 tests** pass (one transient i18n title-race
> failure on the first full run; file passed alone and the suite passed on rerun — low
> observation O1); `pnpm typecheck`, `pnpm typecheck:server`, `pnpm build` and
> `pnpm build:server` exit 0; plan 22/22 / 109 cases / E01–E33; guards 28 checks;
> `node qa/tools/reset-test-db.mjs` RESET PASS. **No Playwright/Chromium/e2e run, no
> screenshot refresh, no `docs/**` or `server/**` edits by QA.** Evidence:
> `qa/reports/t36-v9-corrections.md`, logs `qa/artifacts/logs/t36-*.log`;
> real-device residuals and low observations are recorded there.
>
> **v8 addendum (2026-12-22, t30/t31 — Sensory Garden effects layer, R17) — HISTORICAL,
> SUPERSEDED in v9 by the single rich effects profile (R19 / FX-05 / FX-06 / E30):** the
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

- **[traceability/requirements-matrix.md](traceability/requirements-matrix.md)** — the 26
  requirements + 37 edge cases mapped to case IDs.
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
| — | `pnpm exec vitest run --config qa/frontend/vitest.config.ts` | QA-owned frontend jsdom + source/CSS static checks (v7 t26/t27 + v8 t31 + v10 t46; no browser) |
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

# Validate the plan documents (R1-R26, case IDs, edge cases, referenced files):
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