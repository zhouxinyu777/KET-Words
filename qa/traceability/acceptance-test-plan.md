# KET Words v2 — acceptance test plan

Companion to [`requirements-matrix.md`](./requirements-matrix.md). Every case ID in the
matrix has an executable description here. Test IDs in brackets (e.g. `[AUTH-01]`) are the
literal strings automated tests must include in their test names so results can be traced
back to this plan.

- Phase owner: qa-engineer. API/DB cases are executed in **t7** (`qa/reports/api.md`);
  browser cases are executed in **t8** (`qa/reports/e2e.md`, screenshots in
  `qa/artifacts/screenshots/`). Harness cases are executed in **t6**
  (`qa/reports/harness-t6.md`).
- Environment, commands, fixtures and safety rules: [`../README.md`](../README.md),
  [`fixtures.md`](./fixtures.md). All runtime data is the isolated `ket_words_test` DB and
  QA ports only (backend `3101`, optional Vite QA `5174`). **Never** use `ket_words`, port
  `5173`, or ports 3001/3002/3306 for QA actions.
- v7 (t26/t27) frontend cases **UI-14…UI-16** are verified **without browser automation**:
  product `pnpm test`, the QA-owned `qa/frontend/` Vitest/jsdom + source/CSS static suite,
  `pnpm typecheck` and `pnpm build`. No Playwright/Chromium run and no screenshot refresh.
- v8 (t30/t31) frontend cases **FX-01…FX-04** are verified **without browser automation**:
  the QA-owned `qa/frontend/t31-effects-core.test.ts`, `t31-effects-ui.test.tsx` and
  `t31-effects-static.test.ts` (real effect mapper/controller, real haptics, real audio
  engine against a recording fake Web Audio graph, real components via Testing Library,
  source/CSS static reads), plus the product Vitest suite, `pnpm typecheck` and `pnpm build`.
  No Playwright/Chromium/e2e run, no screenshot or product-docs changes.

### Plan revisions after the t5 implementation contract (2026-12-20)

- **NAV-03 / NAV-06 (superseded wording, per the t5 task contract):** NEXT is rendered on
  every question but **disabled until the current question is answered** — unanswered
  questions cannot be skipped. PREVIOUS is disabled on Q1 and enabled from Q2 onwards
  (even while the current question is unanswered). A round reaches results only after
  every question has been answered. PREVIOUS on an answered question shows its recorded
  feedback read-only (answers disabled, no second POST, no re-armed timer, no re-speak).
- **Timing:** the correct-answer auto-advance design delay is 800 ms (measured ~0.85 s);
  the PASS band stays 0.4–2.5 s. Wrong answers never auto-advance (verified ≥ 2.5 s).
- **Metric labels:** the mockup's "Mastered" slot is rendered as **Learned**; the quiz
  metrics panel reads Correct, Accuracy, Combo, Learned. Home metrics: Explored, Learned,
  Accuracy. Progress metrics: Explored, Accuracy, Learned, Tests. There is no daily-goal
  or today's-answered metric.
- **Auto-play switch:** visible in the quiz toolbar for en-zh and mixed sessions; hidden
  for pure zh-en / spelling sessions. The per-user setting is also mirrored in the
  account menu (`input[type=checkbox]`, accessible name /Auto-play audio/i).
- **Feedback copy:** correct = "Correct!" + check icon + 3-note triangle Web Audio arpeggio
  (880 / 1174.66 / 1567.98 Hz); wrong = "Not quite." + "Correct meaning:"/"Correct answer:"
  + correct term/gloss + an extra `OK` button (no OK on correct). LEARNED badge text
  "LEARNED" appears only when the server returns `progress.learned === true`.
- **Quiz prompt & feedback layout:** the quiz prompt has no `.prompt-meta` / `.prompt-hint`
  / `.pos-tag` line. Correct/wrong feedback renders as a fixed floating `.feedback` card
  (`position: fixed`, no `.feedback-slot`, no reserved space); the card background is
  click-through so NEXT stays usable, while its OK button accepts clicks.
- **Auth shell note:** the login/register card reuses `.dash-card`; "no app content"
  checks use app-specific markers (`.hero`, `.library-card`, `.group-card`, `.answers`,
  `.quiz-stage`, `.progress-head`, …).
- **Expected console noise:** one `401 (Unauthorized)` from the signed-out
  `GET /api/auth/me` probe per anonymous page load is filtered by the browser runner;
  everything else fails the case (see `qa/e2e/README.md`).

## 0. How to execute

1. **Prepare the isolated database + backend** (from the repo root):

   ```
   node qa/tools/run-mysql-harness.mjs
   ```

   This snapshots `ket_words` (must stay unchanged), drops/recreates `ket_words_test`,
   runs the backend's migrate + seed commands against it, starts the backend on
   `127.0.0.1:3101` with the QA env, runs the smoke request, and stops the backend.
   Details in `qa/README.md`.

2. **API/DB suite (t7)**: implement Node tests under `qa/tests/*.test.mjs` using
   `node:test` + the helpers in `qa/lib/` (`ApiClient`, `mysql.mjs`, `fixtures.mjs`).
   Each test name starts with `[<CASE-ID>]`. `node qa/tools/run-api-tests.mjs` (or the
   documented runner) resets the DB, starts the backend, runs all tests, stops the
   backend, and writes `qa/reports/api.md` with pass/fail/evidence per case.

   For direct DB assertions use `qa/lib/mysql.mjs` (`queryJson`, `sqlNumber`,
   `columnNames`, `listTables`) against `ket_words_test` only. Table/column names are
   fixed by the backend migration; discover them with `SHOW TABLES` /
   `information_schema` and record the mapping in `qa/reports/api.md`. The expected
   domain tables are libraries, groups, entries, users, user progress, user mistakes,
   user mode stats, user daily stats, sessions. If a name differs, map it in the report
   rather than changing this plan's intent.

3. **Browser suite (t8)**: build the frontend (`pnpm build`), start the QA backend on
   3101 serving `dist/` (production mode, single origin), and drive headless Chrome
   (`playwright-core`, system Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe`
   — see `qa/e2e/README.md`) at 1440×960 and 390×844. Never use `5173`. Alternative:
   Vite dev/preview on `5174` proxying `/api` to `3101`.

4. **Record results** as a table per case: `ID | verdict (PASS/FAIL/BLOCKED/NOT RUN) |
   evidence (file path / screenshot / DB row dump / response excerpt) | notes`.
   For every FAIL, file a minimal reproduction and message the owning engineer
   (backend-engineer or frontend-engineer) with the failing case ID.

### Browser test conventions

- Selector policy: prefer accessible roles/names and visible text (e.g. button named
  "Next"/"Previous"/"OK", the textbox labelled for spelling, headings). If the UI exposes
  `data-testid`, list them in `qa/e2e/README.md`; never invent selectors that do not exist
  — inspect the DOM first (reconnaissance-then-action).
- Web Audio: inject an init script before page load that wraps/records
  `AudioContext`/`webkitAudioContext` creation, `OscillatorNode.start`, `GainNode`
  ramps, and `SpeechSynthesisUtterance`/`speechSynthesis.speak` calls. Record
  `{at: performance.now(), kind}` events. Do not block real audio.
- Timing measurement: use `performance.now()` around the answer click, the first
  feedback paint (mutation/DOM poll), and the question index change. Never use fixed
  `sleep` longer than needed; poll with short intervals and a cap.
- Viewports: desktop 1440×960, mobile 390×844. Overflow check:
  `document.documentElement.scrollWidth <= window.innerWidth + 1` at every screen.
- Console: collect `console.error`, `pageerror`, failed requests (>399, except expected
  401 checks). Any unexpected error fails the case.
- Test users: create fresh users via the API/registration per case (helper `makeUser()`),
  then log in through the UI; never reuse fixed fixture usernames across runs that did not
  reset the DB.
- "Auto-advance timing band": the exact feedback delay is a frontend implementation
  detail. PASS band = advance happens with no user input, after the success feedback is
  visible, within **0.4 s – 2.5 s** of the answer click; wrong answers must **not**
  advance within **2.5 s** (observe ≥ 2.5 s, then press OK/NEXT). Record the measured
  value in the report. If the implementation intentionally uses another delay, record it
  and confirm with the captain before failing.

### API test conventions

- Use a fresh `ApiClient` per user; cookies are captured automatically.
- Assert status codes, JSON error shape (uniform `{ error: ... }`), and that responses
  never include `password`, `password_hash`, or stack traces.
- For every user-owned write, assert the owning row in `ket_words_test` and that a second
  user (Bob) cannot read/modify it.
- Expected quantities: see [`fixtures.md`](./fixtures.md).

---

## A. Harness

### HARNESS-01 — Clean test DB prepared from scratch + smoke request (R2, R4)
- Type: Harness (Node + MySQL CLI). Priority: P0.
- Automation: `qa/tools/run-mysql-harness.mjs` (t6).
- Preconditions: no process listening on the QA API port (default 3101); MySQL reachable;
  `qa/.env.test` present (copy of `qa/.env.test.example` with local password).
- Steps:
  1. Record the `ket_words` snapshot (existence + per-table row counts) and whether port
     5173 is listening.
  2. Drop and recreate only `ket_words_test`.
  3. Run the backend migrate command, then the seed command, with the QA env
     (`DB_NAME=ket_words_test`, `PORT=3101`, etc., see `qa/lib/config.mjs`).
  4. Verify counts in the test DB: libraries 3; groups 76 (30 units, 43 topics, 3 roots);
     entries 2,843 (1486/1253/104).
  5. Run migrate + seed a second time and verify counts and content are unchanged and
     the exit codes are 0.
  6. Start the backend on `127.0.0.1:3101`; poll `GET /api/health`.
  7. Smoke: `GET /api/health` → 200; `GET /api/libraries` → 3 libraries with the correct
     bank ids; vocabulary endpoints return expected group/entry counts.
  8. Stop the backend; compare the `ket_words` snapshot and 5173 listener with step 1.
- Expected: exit code 0; report shows `HARNESS PASS`; `ket_words` unchanged (or still
  absent); 5173 listener unchanged; backend stopped; no leftover process on 3101.
- Evidence: console summary + `qa/artifacts/logs/harness-*.log`; record in
  `qa/reports/harness-t6.md`.

### HARNESS-02 — Isolation guards reject unsafe targets (R2)
- Type: Harness unit check. Priority: P0.
- Automation: `qa/tools/check-guards.mjs` (run automatically at the start of
  HARNESS-01).
- Steps:
  1. Assert `assertSafeTestDbName` accepts `ket_words_test`, `ket_words_test_ci`;
     rejects `ket_words`, `mysql`, `information_schema`, `ket_words_test; DROP DATABASE
     ket_words`, empty string.
  2. Assert `assertSafeApiPort` accepts 3101/3100/3199; rejects 5173, 5174, 3001, 3002,
     3306, 80, 0, `abc`.
  3. Assert `backendEnv()` sets `DB_NAME`, `DB_DATABASE`, `MYSQL_DATABASE`,
     `DATABASE_URL` to the test DB and `PORT` to the QA port only.
  4. Config check: `qa/.env.test` (if present) is git-ignored (`git check-ignore`).
- Expected: all assertions pass; script prints `GUARDS PASS`.

---

## B. Visual / UI baseline (browser, t8)

Reference mockups: `.qa/preview/home.png`, `quiz.png`, `progress.png` and their HTML/CSS
(`.qa/preview/*.html`, `preview.css`); palette tokens: `--bg #111827`, `--bg-deep
#0c1322`, `--panel #1f2937`, indigo accent `#6366f1`/`#818cf8`, text `#e5e7eb`,
success `#34d399`, danger `#fb7185`; system UI sans + mono. Screenshots go to
`qa/artifacts/screenshots/<case>-<viewport>.png`.

### UI-01 — Dark Test-Focus visual tokens match approved mockups (R1)
- Type: UI (static + computed style). Priority: P0.
- Steps: 1. Load login and Home at 1440×960. 2. Evaluate computed
  `document.documentElement` color-scheme, body background-color / gradient base,
  primary panel background, text color, accent color and font families for body and
  logo/mono elements. 3. Compare to the mockup tokens above and side-by-side with the
  mockup PNGs.
- Expected: dark theme (`color-scheme: dark`; background resolves to the deep navy/indigo
  family of `#111827`/`#0c1322`, not light/cream); panel surfaces are the raised navy
  family; text is light (`#e5e7eb` family); accent is indigo (`#6366f1`/`#818cf8`);
  success/danger colors are green/rose families; system sans + mono typography; no
  light "warm editorial" leftover.
- Evidence: screenshots + computed-style JSON in `qa/reports/e2e.md`.

### UI-02 — Home layout at desktop and mobile (R1, R10)
- Type: UI. Priority: P0.
- Preconditions: logged-in fixture user with some progress (answer a few entries via
  API or UI first).
- Steps: 1. Open Home at 1440×960; screenshot; assert brand/top bar, hero h1 "Test your
  KET words.", word of the day (`.wotd-inline`, aria-label "Word of the day: …"), three
  library cards (Unit Words, Topic Words, Roots & Affixes) and the three overview metrics
  (Explored, Learned, Accuracy) matching `GET /api/progress`. 2. Repeat at
  390×844. 3. Browse: click the Unit Words card → library h1 + 30 `.group-card`s → click
  Unit 01 → group h1 + entry rows → back link returns to the library. 4. Check no
  horizontal overflow and no console errors.
- Expected: layout follows `home.png`; all three library cards navigate; metrics match
  the API; **no day-streak metric** (also covered by STREAK-01); no overflow at either
  viewport.
- Evidence: `qa/artifacts/screenshots/ui-02-*.png`.

### UI-03 — Quiz layout + LEARNED indicator (R1, R3, R7, R8, R9, R10)
- Type: UI. Priority: P0.
- Steps: 1. Seed one prior correct answer per entry of topic-14 (API, progress-only), so
  the next correct in the UI is the second consecutive one. 2. Open the topic-14 group
  page, choose All + Meaning match, start the test. 3. Screenshot the question at
  1440×960 and 390×844. 4. Assert: quiz toolbar with scope label, mode label, audio play
  control, auto-play switch, Exit; question counter "Question 1 of 6"; prompt word;
  no `.prompt-meta` / `.prompt-hint` / `.pos-tag` and no reserved `.feedback-slot`;
  four answers; round progress bar; PREVIOUS/NEXT controls; metrics panel with Correct,
  Accuracy, Combo, Learned (initial Correct 0, Combo x0). 5. Answer Q1
  correctly: "Correct!" + check icon + `.answer.is-correct` + the LEARNED badge
  (`.learned-badge` text "LEARNED"); feedback has role=status; no OK button.
- Expected: matches `quiz.png` dark layout; auto-play switch visible in en-zh; metrics
  panel present with Combo but **no day-streak**; LEARNED indicator is visible after the
  second consecutive correct; no overflow/console errors.
- Evidence: `qa/artifacts/screenshots/ui-03-*.png` + checklist in `qa/reports/e2e.md`.

### UI-04 — Progress layout (R1, R10)
- Type: UI. Priority: P0.
- Steps: 1. Open Progress at 1440×960 and 390×844 with progress present. 2. Assert per-
  library and overall summary, mastery stats, accuracy, recent sessions/results,
  mistakes/review link. 3. Assert no day-streak metric/section and no overflow/console
  errors.
- Expected: matches `progress.png`; **no day-streak**; daily-answered/today stat allowed;
  data agrees with API (`GET /api/progress`) totals.
- Evidence: screenshots.

### UI-05 — No runtime dependency on `.qa/`; production build serves the new UI (R1, R2)
- Type: Static scan + runtime. Priority: P0.
- Steps: 1. `grep` `src/`, `index.html`, `public/` and built `dist/` for `.qa` references
  — expect none. 2. Build (`pnpm build`) and serve `dist/` from the QA backend on 3101
  (or Vite preview on 5174 with API proxy to 3101). 3. Load the app from that server;
  it must render and talk to `/api/*` on the same origin.
- Expected: no `.qa` reference in shipped code or bundle; built app works without the
  `.qa` folder being served; only same-origin `/api` requests for data.
- Evidence: grep output, build log, network log sample.

### UI-06 — Auth-first gating and redirects (R1, R3)
- Type: UI. Priority: P0.
- Steps: 1. With no cookies, visit `/`, `/progress`, `/units`, `/units/unit-01`, `/test/...`,
  `/mistakes` (actual route paths per `src/App.tsx`). 2. Assert unauthenticated visitors
  see the login/register UI (no app data, no quiz, no library list). 3. Register or log in
  through the UI; land on Home. 4. Visit a protected deep link while logged out → after
  login, land on the original page (or Home if the implementation does not preserve
  deep links — record actual behavior). 5. Log out from the UI; assert protected routes
  show login/register again and the session cookie is gone.
- Expected: auth-first everywhere; no protected content flashes before redirect; login
  and register forms validate and show inline errors for bad input; logout returns to
  auth screen; back button does not reveal protected pages.
- Evidence: screenshots + URL log.

### UI-07 — Accessibility baseline and reduced motion (R1)
- Type: UI/static. Priority: P1.
- Steps: 1. On login, Home, quiz and Progress, assert each screen has an `h1`, inputs have
  labels, buttons have accessible names, focus is visible on keyboard Tab, and quiz
  answer options are keyboard-operable (Enter/Space). 2. Emulate
  `prefers-reduced-motion: reduce` and confirm animations are reduced/near-zero. 3.
  Check the feedback live region exists (announces correct/incorrect). 4. Optional
  axe-core/contrast spot check for the main text on panels.
- Expected: no keyboard traps; answerable quiz via keyboard; reduced-motion honoured;
  no obvious contrast failures on primary text (≥ 4.5:1 target for body text).
- Evidence: notes in `qa/reports/e2e.md`.

### UI-08 — Console/network/overflow sweep across routes and viewports (R1)
- Type: UI. Priority: P0.
- Steps: Visit login, register, Home, library pages (units/topics/roots), a group page,
  quiz (all four modes), mistakes page, Progress — at both viewports — logged in where
  required. Record console errors, page errors, failed API requests, and
  `scrollWidth > innerWidth`.
- Expected: zero console errors, zero page errors, no failed API requests,
  no horizontal overflow; screenshots for every visited route.
- Evidence: `qa/reports/e2e.md` route matrix + screenshots folder.

---

## C. Data & MySQL (API/DB, t7)

Fixtures: `ket_words_test` freshly prepared by HARNESS-01; counts in `fixtures.md`.

### DATA-01 — Clean DB migration + seed counts (R2, R4)
- Type: DB. Priority: P0.
- Steps: 1. Harness output / direct SQL: count libraries, groups per bank, entries per
  bank, total. 2. Assert 3 / 30+43+3=76 / 1486+1253+104=2843.
- Expected: exact counts; all three bank ids present (`units`, `topics`, `roots`);
  group ids include `unit-01`…`unit-30`, `topic-01`…`topic-43`, `prefixes`,
  `word-roots`, `suffixes`.
- Evidence: SQL result + harness report.

### DATA-02 — Migration and seed are repeatable/idempotent (R2, R4)
- Type: DB. Priority: P0.
- Steps: 1. Run migrate + seed again on the already-seeded `ket_words_test` (harness
  does this). 2. Compare libraries/groups/entries counts and a checksum sample (entry
  ids + terms) before/after. 3. Create a fixture user with some progress, re-run the
  seed, confirm the user + progress rows still exist and entry counts unchanged (seed
  must not truncate user data; if the documented contract makes seed wipe users, record
  and flag to backend-engineer).
- Expected: exit 0 both runs; no duplicate rows; counts identical; user data preserved.
- Evidence: command output + before/after counts.

### DATA-03 — Schema completeness, keys and FKs (R4)
- Type: DB. Priority: P0.
- Steps: 1. `SHOW TABLES` in `ket_words_test`; expected tables from
  `server/migrations/001_initial_schema.sql`: `libraries`, `groups`, `entries`, `users`,
  `auth_sessions`, `user_entry_progress`, `user_mistakes`, `user_mode_stats`,
  `user_daily_stats`, `test_sessions`, `test_session_answers`, `schema_migrations`
  (helpers/constants in `qa/lib/verify.mjs`). 2. For each: list columns, PK, unique
  keys, FKs (`information_schema.KEY_COLUMN_USAGE` / `REFERENTIAL_CONSTRAINTS`).
  3. Check PKs: libraries(id); groups(library_id,id); entries(id); users(id),
  UNIQUE(username) (migration 005 removes the legacy email column); auth_sessions(id); user_entry_progress(user_id,
  entry_id); user_mistakes(user_id, entry_id); user_mode_stats(user_id, library_id,
  mode); user_daily_stats(user_id, stat_date); test_sessions(id);
  test_session_answers(session_id, entry_id). Check FKs: groups→libraries,
  entries→groups, progress/mistakes/mode stats/daily stats/sessions/auth sessions→users,
  entries→groups, session answers→sessions/users/entries. 4. Check no column named
  `day_streak`, `streak_days`, `practice_days`, `daily_streak` (allowed: per-entry
  `correct_streak` — see STREAK-03).
- Expected: all listed tables and keys/FKs exist; the composite `test_session_answers`
  PK prevents duplicate per-session answers; password stored as `password_hash` only;
  `user_entry_progress.learned`/`correct_streak` present; seed leaves `auto_play_audio`
  default 0.
- Evidence: schema dump in `qa/reports/api.md`.

### DATA-04 — Vocabulary API matches `generated.ts` (R2, R4)
- Type: API + DB. Priority: P0.
- Steps: 1. `GET /api/libraries` → `{libraries:[{id,title,titleZh,description,order,
  groupCount,entryCount}]}` ordered `units`, `topics`, `roots`; counts 30/1486,
  43/1253, 3/104. 2. For each bank, `GET /api/libraries/:bank` →
  `{library, groups:[{id,order,title,titleZh?,entryCount}], entries:[{id,bank,groupId,
  term,variants,pos,clue}]}`; compare against `fixtures.loadVocab()`: group
  ids/order/titles/titleZh/entryCount and entry id, bank, groupId, term, variants, pos,
  clue for ALL 2,843 entries (deep equality, arrays element-wise). 3. Check entry counts
  per group (unit-01=58, unit-18=61, unit-30=57, topic-07=87, prefixes=19,
  word-roots=49, suffixes=36; all 76 groups in `generated.ts`). 4. Unknown bank → 404
  `{error:{code:"LIBRARY_NOT_FOUND",message}}`; unknown `/api/*` route → 404
  `{error:{code:"NOT_FOUND",...}}`. 5. Vocabulary reads are public (no cookie needed).
- Expected: full equality with `generated.ts`; group counts exact; error contract exact.
- Evidence: diff summary (0 mismatches) in `qa/reports/api.md`.

### DATA-05 — Library/group API contract and edge lookups (R2, R4)
- Type: API. Priority: P1.
- Steps: 1. `GET /api/libraries/:bank` for each valid bank (200, JSON content-type).
  2. Unknown bank (`nope`, `UNITS`, `units%00`, very long id) → 404/400 JSON, never
  500. 3. If group/entry lookup endpoints exist (e.g. `GET /api/groups/:id`, entry
  detail), check valid + unknown ids. 4. If absent, record the contract omits them.
- Expected: consistent JSON envelopes, uniform error shape, no 5xx.
- Evidence: response excerpts.

### DATA-06 — User progress and mistakes are stored in MySQL (R4)
- Type: API + DB. Priority: P0.
- Steps: 1. Register Alice; submit one wrong answer and two correct answers for fixture
  entries (no sessionId). 2. Query `user_entry_progress`, `user_mistakes`,
  `user_mode_stats`, `user_daily_stats` via SQL (helpers in `qa/lib/mysql.mjs`:
  `queryJson('SELECT JSON_OBJECT(...) AS x FROM ...')`, `sqlNumber`). 3. Assert rows
  exist keyed by Alice's user id and the right entry ids; DB values match API responses;
  Bob has no rows; `user_mode_stats` has correct_count/total_count per library+mode;
  `user_daily_stats` has answered_count/correct_count for today's UTC date.
- Expected: progress/mistakes/stats persisted in DB, not only in responses; per-user
  scoping; JSON columns `variants`/`pos` stored natively.
- Evidence: SQL row dumps + API responses in `qa/reports/api.md`.

### DATA-07 — API serves data from MySQL (survives restart; no localStorage source) (R2, R4)
- Type: API + DB/browser. Priority: P0.
- Steps: 1. Create user + progress via API. 2. Restart the backend (harness stop/start)
  against the same `ket_words_test`; log in again with a fresh `ApiClient`; assert
  progress/mistakes/settings identical. 3. In the browser, clear `localStorage`/
  `sessionStorage` and reload while logged in; progress remains (UI-05/UI-06 context).
  4. Verify the frontend source does not use `localStorage` as the progress source of
  truth (grep `src/`; localStorage for non-progress UI prefs is acceptable if documented).
- Expected: data survives restart and client storage clearing; API responses equal DB
  contents.
- Evidence: before/after responses + grep results.

### DATA-08 — Referential integrity / no orphans (R4)
- Type: DB. Priority: P0.
- Steps: run `orphanChecks()` from `qa/lib/verify.mjs` (SQL left-join orphan checks for
  entries→groups, groups→libraries, progress→users/entries, mistakes→users/entries,
  sessions→users, session answers→sessions, auth sessions→users) plus
  `learnedActiveMistakeCount()` for the valid active-and-globally-learned state (R26:
  active mistakes may legitimately be globally learned and stay active until cleared by two
  MISTAKES-scoped corrects; this is reported separately and is not an orphan/invariant),
  then try to create progress/answers for an unknown entry (API → 4xx, no inserted row).
- Expected: zero orphan rows (every `orphanChecks()` value is 0); active mistakes that are
  globally learned are allowed and reported as a valid count by
  `learnedActiveMistakeCount()` (zero or non-zero); unknown entry/user/session IDs are
  rejected with 4xx and no partial writes.
- Evidence: SQL counts all zero; `qa/tests/data.test.mjs` (`[DATA-08]`) asserts all
  `orphanChecks()` zero and `learnedActiveMistakeCount()` equal to the real SQL count;
  `qa/tools/smoke.mjs` reports `learnedButActiveMistakes=<n> (valid R26 state)` without
  failing; t65.

---

## D. Auth & users (API/DB t7; UI t8)

### AUTH-01 — Register a new user succeeds (R3)
- Type: API. Priority: P0.
- Steps: `POST /api/auth/register` with `{username, password}` (fresh
  `makeUser()` from `qa/lib/fixtures.mjs`).
- Expected: 201 `{user}` with exactly `id` (uuid), `username`, `autoPlayAudio: false`,
  `defaultMode: "en-zh"`, `createdAt` (ISO-8601 UTC) — no other user fields, no
  `password`/`password_hash`; sets session cookie `ket_session`
  (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` from `SESSION_TTL_HOURS`);
  `GET /api/auth/me` with the same client returns the same user; DB `users` has exactly
  one new row with a bcrypt `password_hash`.
- Evidence: response headers + body + DB row.

### AUTH-02 — Duplicate username rejected (R3)
- Type: API. Priority: P0.
- Steps: register user U. Then register again with (a) the same username in different case
  (`QA_ALICE`) → expect 409 `USERNAME_TAKEN`; (b) the same username lower-case → 409
  `USERNAME_TAKEN`; (c) a new username with a different password → succeeds (separate user).
- Expected: 409 uniform JSON error; no second row for the duplicate; the original
  password still works. Username uniqueness is case-insensitive (utf8mb4_0900_ai_ci).
- Evidence: responses + DB count.

### AUTH-03 — Registration and login input validation (R3)
- Type: API. Priority: P0.
- Steps: attempt register/login with: missing fields, empty body, username 2 chars /
  33 chars / invalid chars (`bad name!`), non-string types (`password: 12345678`,
  `username: true`), a supplied email field (now an unknown field), and malformed JSON.
- Expected: 400 `VALIDATION_ERROR` with `error.details` (or clear message); no user
  created; no 5xx; no stack traces; passwords never echoed. Passwords are any
  non-empty, non-whitespace-only string (1-char and >72-byte accepted); username
  3–32 `[A-Za-z0-9_.-]`.
- Evidence: table of input → status/body.

### AUTH-04 — Login / me / logout lifecycle (R3)
- Type: API. Priority: P0.
- Steps: 1. Register Alice (`POST /api/auth/register`). 2. New client:
  `POST /api/auth/login` with `{identifier: username, password}` → 200 `{user}` + cookie.
  Repeat with the username in a different case and surrounding spaces → works. 3. `GET
  /api/auth/me` → same user. 4. `POST /api/auth/logout` → 200 `{ok:true}` and cookie
  cleared (`Set-Cookie` with empty/expired value). 5. `GET /api/auth/me` after logout →
  401 `UNAUTHENTICATED`. 6. Login again works.
- Expected: full lifecycle works; logout clears the cookie and revokes the server-side
  session (`auth_sessions` row deleted).
- Evidence: response excerpts + `auth_sessions` count.

### AUTH-05 — Wrong credentials produce uniform errors (R3)
- Type: API. Priority: P0.
- Steps: login with existing username + wrong password; login with an unknown username;
  login with wrong-case password; login with empty password; login with SQL-injection-shaped
  identifier/password.
- Expected: all 401 `INVALID_CREDENTIALS` with the same generic message (no user
  enumeration, no SQL error); no cookie set; account still logs in with correct
  credentials; malformed/missing fields → 400 `VALIDATION_ERROR`.
- Evidence: responses.

### AUTH-06 — Protected APIs require a valid session (R3)
- Type: API. Priority: P0.
- Steps: call each protected endpoint (`GET /api/auth/me`, `PATCH /api/auth/settings`,
  `POST /api/answers`, `GET /api/progress`, `GET /api/mistakes`, `GET/POST /api/sessions`,
  `POST /api/sessions/:id/complete`, `POST /api/auth/change-password`) with: no cookie,
  garbage cookie string, a tampered `ket_session` JWT (flip a signature character), a
  forged HS256 token signed with a different secret, and an `alg: none` token. Also call
  `POST /api/auth/logout` without a cookie and record the behavior (idempotent 200
  `{ok:true}` or 401 — `server/API.md` allows the session to simply not exist).
- Expected: 401 JSON (`UNAUTHENTICATED`) for every protected endpoint, never 200 with
  data, never 500; `GET /api/health` and vocabulary endpoints behave per contract
  (public); logout without a session is never 5xx. (A well-formed token whose `sid` row
  was deleted is covered by AUTH-09's replay test.)
- Evidence: endpoint × credential matrix.

### AUTH-07 — Password hashing and no secret leakage (R3)
- Type: DB + API. Priority: P0.
- Steps: 1. After AUTH-01, inspect the `users` row: `password_hash` is a bcrypt hash
  (`$2a$`/`$2b$`, 60 chars), not the plaintext; check all API responses for `password`,
  `password_hash`, `hash` fields (none). 2. Register with a unique password string and
  grep all DB text columns and responses for it. 3. Check logs/health for secrets/env.
- Expected: bcrypt hash only; zero occurrences of plaintext password or hash in API
  responses.
- Evidence: DB excerpt (hash truncated) + grep results.

### AUTH-08 — Session cookie flags (R3)
- Type: API. Priority: P1.
- Steps: inspect `Set-Cookie` from register/login: cookie name `ket_session`,
  `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age`/`Expires` matching
  `SESSION_TTL_HOURS`, `Secure` absent/false with `COOKIE_SECURE=false` in QA env
  (production defaults true — check `server/src/config.ts`). Verify the token is not
  readable from JS (`document.cookie` in browser — also covered in UI-06) and not in the
  JSON body.
- Expected: `HttpOnly` present; `SameSite=Lax`; `Path=/`; cookie value is the only place
  the JWT appears.
- Evidence: raw `Set-Cookie` lines.

### AUTH-09 — Logout invalidates the session server-side (R3)
- Type: API. Priority: P0.
- Steps: login and save the cookie; record the `auth_sessions` row count; logout; replay
  the saved cookie manually to `GET /api/auth/me` and to `POST /api/answers`.
- Expected: replaying a logged-out cookie fails with 401 `UNAUTHENTICATED`; the
  `auth_sessions` row for that login is gone; other users' sessions are unaffected.
- Evidence: response + `auth_sessions` before/after.

### AUTH-10 — User isolation (R3, R4)
- Type: API. Priority: P0.
- Steps: 1. Alice and Bob register separate clients. 2. Alice answers questions, has
  mistakes, settings `autoPlayAudio:true`, a session. 3. Bob queries progress, mistakes,
  sessions, me; tries to complete Alice's session id; tries to post an answer with
  extra `userId: <alice>`/`id` fields; tries to PATCH Alice's settings via body/query
  fields (`userId`, `id`).
- Expected: Bob never sees Alice's data; Bob cannot mutate Alice's rows; query-string
  identity parameters (`?userId=`) are ignored (Bob still sees only his own data);
  client-supplied identity fields in JSON bodies (`userId`, …) are rejected as unknown
  fields → 400 `VALIDATION_ERROR` (per `server/API.md`, strict schema); Alice's rows and
  Bob's own rows are unchanged by the rejected attempts.
- Evidence: response matrix + DB before/after.

### AUTH-11 — UI register/login/logout flow (R3)
- Type: UI. Priority: P0.
- Steps: 1. Unauthenticated → auth screen. 2. Register a fresh user via the form (bad
  input first → inline error, then valid). 3. Land on Home with the user's identity
  shown. 4. Reload → still signed in. 5. Logout → auth screen. 6. Login again via form
  (username + password) → Home. 7. Try wrong password in UI → visible error,
  no navigation. 8. Check `document.cookie` on an app page does not expose `ket_session`.
- Expected: full flow works, errors are visible and non-destructive, no app content
  before auth; session survives reload via HttpOnly cookie.
- Evidence: screenshots + network log.

### AUTH-12 — Account settings API (autoPlayAudio) validation/persistence (R3, R9)
- Type: API + DB. Priority: P0.
- Steps: 1. After register, `GET /api/auth/me` returns `{user}` with exactly
  `{id, username, autoPlayAudio, defaultMode, createdAt}` (v4: `defaultMode` added
  by migration 002); default `autoPlayAudio` is false and `defaultMode` is `"en-zh"`.
  2. `PATCH /api/auth/settings` with `{autoPlayAudio: true}` → 200 `{user}` with true;
     re-read returns true; DB `users.auto_play_audio = 1`. 3. Invalid bodies:
  `{autoPlayAudio:"yes"}`, `{autoPlayAudio:1}`, `{autoPlayAudio:null}`, `{}` (v4: details
  field `body` because at least one of `autoPlayAudio`/`defaultMode` is required), unknown
  field `{autoPlayAudio:true, role:"admin"}` → 400 `VALIDATION_ERROR`, state unchanged.
  `defaultMode` validation/persistence is specified in AUTH-14.
  4. `POST /api/auth/change-password` with wrong current password → 401/400; with valid
  current+new → 200 `{ok:true}`, old password fails, new works, current session still
  valid and other sessions of the same user are revoked. 5. Bob's setting unaffected.
- Expected: boolean-only validation, persisted per user, reflected in `me`.
- Evidence: responses + DB row.

---

## E. Quiz navigation (browser, t8)

### NAV-01 — PREVIOUS and NEXT are present on every question (R5)
- Type: UI. Priority: P0.
- Steps: start a 10-question group test in each mode (en-zh, zh-en, spelling, mixed) and
  for each scope type (unit, topic, root group, whole library, mistakes re-test). For
  every question index 1…N assert both controls exist and are visible (disabled at
  boundaries is fine; hidden is not).
- Expected: both PREVIOUS and NEXT present on every question, in every mode/scope,
  desktop and mobile; labels/aria readable.
- Evidence: DOM assertion log + screenshots (first/middle/last question).

### NAV-02 — PREVIOUS navigates back (R5)
- Type: UI. Priority: P0.
- Steps: on Q1, assert PREVIOUS is disabled or a no-op (and still visible). Answer Q1
  (take note of feedback), go NEXT to Q2, click PREVIOUS.
- Expected: returns to Q1 with the same entry/prompt; the previously given feedback is
  shown (correct/incorrect + correct answer if wrong); the question counter returns to
  "Question 1 of N"; no duplicate answer request is sent for the re-displayed question.
- Evidence: screenshots + network log.

### NAV-03 — NEXT navigates forward one step and reaches results from the last question (R5, R7)
- Type: UI. Priority: P0.
- Steps: 1. On unanswered Q1, assert NEXT is disabled; force-clicking it does nothing
  (no question change, no answer POST). 2. Answer Q1 correctly, then click NEXT during
  the auto-advance delay → exactly one step forward (Q2); wait ≥ 1.1 s and assert the
  timer was cancelled (still Q2, no double advance). 3. Answer Q2–Q5, using NEXT after
  each feedback (manual NEXT cancels the pending timer); answer Q6 correctly and let the
  auto-advance fire → results card. 4. Assert results ring shows 6 / 6, the session is
  completed with total 6/correct 6, and exactly 6 answer POSTs were sent.
- Expected: NEXT advances one question per click; is disabled while the current
  question is unanswered; manual NEXT during the delay cancels the timer (no double
  advance); on the last question NEXT/auto-advance ends the round (results).
- Evidence: question counter log, network POST count, session API, results screenshot.

### NAV-04 — Returning to answered questions preserves state without re-scoring (R5)
- Type: UI. Priority: P0.
- Steps: 1. Answer Q1 correctly and let it auto-advance to Q2. 2. Answer Q2 wrongly (OK
  shown, no auto-advance). 3. PREVIOUS to Q1: assert recorded "Correct!" feedback, 4
  disabled answers, no OK, no auto-advance after waiting, no new answer POST. 4. NEXT
  back to Q2: assert recorded "Not quite." feedback + the correct meaning, answers
  disabled, OK present, no new POST. 5. Click OK → advances to Q3. 6. Compare
  `GET /api/progress` totalAnswers/correctAnswers with the 2 answers submitted.
- Expected: revisited answered questions show their recorded result read-only, never
  re-submit/re-score, never re-arm auto-advance; OK on a revisited wrong answer advances.
- Evidence: network log (no extra POST) + progress API before/after + screenshots.

### NAV-05 — Navigation vs. auto-advance timer (R5, R7)
- Type: UI. Priority: P0.
- Steps: 1. Q1 correct → natural auto-advance to Q2. 2. Answer Q2 correctly and click
  PREVIOUS during the delay → goes to Q1 and stays there for ≥ 1.2 s (timer cancelled).
  3. NEXT → Q2 (read-only) → NEXT → Q3. 4. Answer Q3 correctly and click NEXT during
  the delay → advances exactly one position (Q4); wait ≥ 1.1 s, still Q4. 5. Answer Q4
  correctly and wait → auto-advance fires exactly once to Q5 (measure 0.4–2.5 s).
  6. Finish the round; exactly 6 answers are posted/recorded.
- Expected: the pending timer never fires after manual navigation from that question;
  no skipped questions or double jumps; natural auto-advance fires exactly once.
- Evidence: question index timeline log + measured timing.

### NAV-06 — Unanswered questions cannot be skipped; PREVIOUS stays enabled later (R5, R6)
- Type: UI. Priority: P0.
- Steps: 1. Q1 (unanswered): PREVIOUS disabled, NEXT disabled; force-click NEXT → still
  Q1, no answer POST. 2. Answer Q1, NEXT to Q2: PREVIOUS enabled, NEXT disabled; force-
  click NEXT → still Q2, no new POST. 3. PREVIOUS from unanswered Q2 → Q1 (answered);
  NEXT → Q2 (still unanswered, NEXT disabled). 4. Answer every remaining question and
  finish: results show 6 / 6; progress totalAnswers === 6 and exactly 6 answer POSTs.
- Expected (per the t5 contract, superseding the earlier skip wording): a round can only
  reach results after every question is answered; unanswered questions are never
  recorded as answers and cannot be skipped with NEXT; PREVIOUS works from later
  unanswered questions; no stale/skipped entries in results.
- Evidence: network log + progress API counts + results screenshot.

---

## F. Test counts (browser t8 + API t7)

Fixtures: `unit-01` has 58 entries; `unit-18` 61; `topic-07` 87; `prefixes` 19;
`word-roots` 49; `suffixes` 36. Whole library: units 1,486 / topics 1,253 / roots 104.

### COUNT-01 — Group launchers offer 10 / 20 / All (R6)
- Type: UI. Priority: P0.
- Steps: open a unit group page, a topic group page, and a root group page (Prefixes,
  Word Roots, Suffixes); inspect the test count chooser in the launcher.
- Expected: all three groups show exactly the options 10, 20, All (not 30/50 etc.);
  one is selected by default sensibly (e.g. 10); the displayed "actual questions" count
  matches the chosen count/cap.
- Evidence: screenshots.

### COUNT-02 — All runs the whole group (R6)
- Type: UI + API. Priority: P0.
- Steps: 1. Start an All test for `prefixes` (19 entries) and for `unit-01` (58) /
  `topic-07` (87) (at least one topic and one unit) in a single mode. 2. Assert the
  question counter reads "Question 1 of 19" (resp. 58/87); step through with NEXT and
  collect every prompt id/term via the API/network or DOM. 3. Compare the set to all
  entries in the group; assert no duplicates and full coverage. 4. Complete the round:
  session record shows total = group size.
- Expected: All = the entire group, each entry exactly once (single mode), counter and
  results/session totals = group size.
- Evidence: counter/screenshot, collected terms vs expected list, session API row.

### COUNT-03 — 10 and 20 counts and small-group capping (R6)
- Type: UI + API. Priority: P0.
- Steps: 1. Start 10-question and 20-question tests on `unit-01` (58) and `topic-07` (87)
  → counter "Question 1 of 10" / "of 20". 2. Try 20 on `prefixes` (19) → actual is 19
  (capped) and the launcher advertises this or the round ends at 19; record behavior.
  3. Collect all terms → count equals actual.
- Expected: 10→10, 20→20 for large groups; cap at group size for smaller groups; no
  duplicates; session record total = actual count.
- Evidence: counters, collected lists, session row.

### COUNT-04 — Whole-library tests kept 10/20 only in v7; v9 (R18) extends to 10/20/30/50 — see COUNT-09 (R6)
- Type: UI + API. Priority: P0.
- **AMENDED (v9, R18):** the whole-library allow-list is now 10/20/30/50 (still no All);
  the current case is COUNT-09/UI-17. The steps below are the historical v7 record.
- Steps: 1. Open Units, Topics, Roots library pages: the whole-library test launcher must
  offer only 10 and 20 (no All) — v9: the dedicated `/quick-test/:bank` launcher offers
  10/20/30/50. 2. Drive the session API directly with
  `scopeType: library`/`scope: all` and a count `all` (and a large numeric count like
  1000) — expect 400 for `all`/unsupported counts; 10/20 accepted (v9: 30/50 also
  accepted; 1000 still rejected).
- Expected: no All option for whole-library tests in UI; backend rejects it with 400;
  no unintended 2,843-question round (v9: with 10/20/30/50 accepted and capped at the
  library size).
- Evidence: launcher DOM/screenshot + API responses; v9 evidence in COUNT-09/UI-17.

### COUNT-05 — Session start validates scope and planned count (R6)
- Type: API. Priority: P0.
- Steps: 1. `POST /api/sessions` with `{scopeType, libraryId?, groupId?, mode,
  plannedCount}` → 201 `{session:{id, libraryId, scopeType, scopeId, groupId, mode,
  plannedCount, entryIds, status:"active", correct, total, startedAt, completedAt}}`.
  2. Valid: group scope `unit-01` with 10, 20, `"all"` and `null` (null = all) — v9:
  30 is also valid; library scope `units` with 10, 20 (v9: 30 and 50 too; see COUNT-09);
  mistakes scope with `"all"` and with `null` (when active
  mistakes exist) plus optional `libraryId` filter; `prefixes` (19 entries) with 20 →
  entryIds.length 19 and stored/returned `plannedCount` 19; `topic-14` (6 entries) with
  10 → `plannedCount` 6; group All sets equal the group's entries in source order.
  3. Invalid: `plannedCount` 0, -1, 5, 11, 21, 1000, `10.5`, `"10"`, `"all"` for a
  library scope, `null` for a library scope, missing count for any scope, `10`/`20` for
  a mistakes scope, `11`/`21`/`5` for group, unknown group (`GROUP_NOT_FOUND`), unknown
  library (`LIBRARY_NOT_FOUND`), group from another library (`GROUP_NOT_FOUND`),
  missing/extra fields, invalid mode, array body. 4. Start with `today answered = 0` to
  confirm no daily-practice gate. 5. Empty mistakes (`NO_MISTAKES` 409).
- Expected: valid combos accepted; `plannedCount` is required for every scope; library =
  10/20/30/50 only since v9 R18 (originally 10/20; `"all"`/null/missing → 400
  `VALIDATION_ERROR`); group = 10/20/30/`"all"`/null since v9 R18
  with `plannedCount = min(requested, group size)` (or full group size); mistakes =
  `"all"`/null only, resolved count = active mistakes; invalid inputs → 400/404 JSON; no
  session row created on failure; no daily-requirement error.
- Evidence: request → response table + DB `test_sessions` rows.

### COUNT-06 — No duplicate questions within a round (R6)
- Type: API. Priority: P0.
- Steps: for 10/20/All group sessions (`unit-01` 58, `prefixes` 19, `topic-07` 87;
  v9 also 30) and 10/20 whole-library sessions in each single mode (en-zh, zh-en,
  spelling; v9 also 30/50), start the session and inspect `entryIds`.
- Expected: `entryIds.length` = resolved `plannedCount`; all entries belong to the
  requested scope (group entries or library entries); within a single-mode session every
  entry appears exactly once (no duplicates); for a group All session the set equals
  every entry in the group. Mixed mode: record whether an entry repeats across modes and
  verify the total equals the resolved planned count.
- Evidence: set-comparison summary.

### COUNT-07 — Session completion totals and results (R6, R7)
- Type: API + UI. Priority: P1.
- Steps: 1. Start a 10-question session; answer 3 questions with `sessionId` (2 correct,
  1 wrong); inspect the session (correct=2, total/answered=3). 2. Complete it:
  `POST /api/sessions/:id/complete` (no body) → 200 `{session}` with
  `status:"completed"`, `completedAt`, correct/total from tracked answers; inspect
  `GET /api/progress` (`summary.testsCompleted` increments once). 3. Complete again →
  409 `SESSION_NOT_ACTIVE`; complete an unknown id → 404 `SESSION_NOT_FOUND`; complete
  a freshly started session with zero answers → allowed, totals 0/0. 4. UI: finish a
  round and compare the results screen numbers with the server session.
- Expected: totals match tracked answers; tests count increments once; double complete
  rejected without double counting; results screen numbers match the server.
- Evidence: responses + DB rows.

---

## G. Answer evaluation & feedback (API t7; browser t8)

### ANS-01 — Correct answer: success sign, chime and auto-advance (R7)
- Type: UI. Priority: P0.
- Steps: 1. Start a 10-question en-zh test with audio instrumentation. 2. Click the
  correct answer. 3. Record: success indicator visible (check/✓/"Correct"/green state),
  Web Audio chime event (oscillator/gain), time until the question index changes
  without any further input. 4. Repeat for one zh-en multiple-choice and one spelling
  correct answer.
- Expected: success sign appears immediately (≤ ~300 ms); success sound is triggered via
  Web Audio (bright chime, distinct from error sound if any); feedback is a fixed floating
  card with no reserved `.feedback-slot`; the next question appears automatically after
  the feedback delay (PASS band 0.4–2.5 s, recorded), exactly one step; counter increments;
  no extra input; `[ANS-01]` timing record in report.
- Evidence: screenshots of success state (desktop+mobile), timing log, audio event log.

### ANS-02 — Wrong answer: error sign + correct answer, waits for OK/NEXT (R7)
- Type: UI. Priority: P0.
- Steps: 1. On a question, click a wrong option (en-zh), submit a wrong spelling, and
  click a wrong zh-en option. 2. Observe for ≥ 2.5 s without input. 3. Assert error
  sign/indicator and the correct answer text are shown. 4. Press OK (or NEXT) and assert
  advance.
- Expected: error sign visible + the correct answer clearly displayed (e.g. the correct
  Chinese meaning with POS, or the correct English term/spelling); feedback is a fixed
  floating card with no reserved `.feedback-slot`, and NEXT remains clickable through the
  card background while OK is clickable in the card; question does NOT
  auto-advance within 2.5 s; both "OK" and "NEXT" (if both exist) advance; no chime that
  would be mistaken for success (record sound behavior).
- Evidence: screenshots + timing log (no advance until input).

### ANS-03 — Server-side answer evaluation across modes (R7)
- Type: API. Priority: P0.
- Steps: use `POST /api/answers` with `{entryId, mode:"en-zh"|"zh-en"|"spelling",
  answer, sessionId?}`; response is `{correct, entryId, mode, correctAnswer:{term, clue,
  pos}, progress:{entryId, status, learned, correctStreak, seen, correct, wrong,
  lastAnsweredAt}, mistakeActive}`. Cases (fresh user per group where state matters):
  - en-zh: full gloss `pos.join('/') + ' ' + clue` (e.g. `adv 在国外；到国外` for
    `units:unit-01:abroad`) → correct; clue alone `在国外；到国外` → correct; a
    distractor's gloss → wrong. Same-meaning synonym option accepted: target
    `units:unit-01:aeroplane`, answer `n 飞机` (or `飞机`) → correct.
  - zh-en: correct term → correct; another term → wrong; same-gloss synonym in the same
    library accepted (`units:unit-01:aeroplane` answered `plane`; check both directions).
  - spelling: exact term; different case (`ABROAD`); surrounding/extra whitespace;
    variant forms of `units:unit-01:advertisement-ad` (`advertisement/ad`,
    `advertisement`, `ad`); `topics:topic-05:maths-mathematics` (`maths`,
    `mathematics`, `maths/mathematics`); same-gloss synonym (`units:unit-01:aeroplane`
    answered `plane`; `roots:prefixes:fore` answered `pre-`? — same-gloss entries in
    roots: test `fore-` target with `pre-` if within the same library); unrelated word
    → wrong. Normalization from the old engine: NFKC, lowercase, curly apostrophes→',
    unicode dashes + hyphen→space, `. , ( )`→space, strip apostrophes, collapse spaces.
    `break (a nose)` variants: `break a nose`, `break`, `break (a nose)` → accepted.
  - Empty/whitespace answer or >500 chars → 400 `VALIDATION_ERROR`; unknown entry →
    404; `mode:"mixed"` → 400.
- Expected: responses have `correct` true/false consistent with the rules; wrong
  distractors never accepted; accepted variants/synonyms recorded in report.
- Evidence: case table in `qa/reports/api.md`.

### ANS-04 — Correctness is computed server-side (R7)
- Type: API. Priority: P0.
- Steps: submit a wrong `answer` together with extra client-claimed fields (`correct:
  true`, `isCorrect: true`, `learned: true`, `correctStreak: 99`, `progress: {...}`);
  also omit `answer` entirely while sending `correct: true`; then submit the same wrong
  text without claims.
- Expected (per `server/API.md`: unknown JSON fields are rejected): claim requests →
  400 `VALIDATION_ERROR` naming the offending fields and **no state change**; omitting
  `answer` → 400 `VALIDATION_ERROR`; the plain wrong text is evaluated by the server as
  wrong (`learned=false`, streak 0, mistake active). No forged learned/streak state.
- Evidence: responses + DB rows.

### ANS-05 — No duplicate processing on rapid double submit (R7)
- Type: API + UI. Priority: P1.
- Steps: 1. API with a session: start a session and submit the same `{sessionId,
  entryId}` answer twice → second response 409 `ALREADY_ANSWERED` with **no state
  changes** (progress counters, streak, mode stats, daily stats, session totals and the
  `test_session_answers` row count unchanged — verify via DB/API before and after).
  2. Answer without a `sessionId` twice: each call is a new answer per contract (progress
  increments twice) — record this documented behavior. 3. UI: double-click an answer
  option / press Enter twice quickly; assert only one POST and one advance.
- Expected: duplicate in-session answer is rejected atomically; no double increment; no
  double advance in the UI.
- Evidence: network log + DB counts before/after.

### ANS-06 — Feedback sound implementation & fallback (R7)
- Type: UI. Priority: P1.
- Steps: 1. With instrumentation, answer correctly and wrongly; record Web Audio usage
  (AudioContext created/resumed, oscillator start, gain envelope). 2. Simulate missing
  audio support (`window.AudioContext = undefined` via init script) and replay; assert
  no crash and the quiz continues. 3. Simulate `AudioContext` suspended (autoplay
  policy) and click answer → context resumes or failure is swallowed.
- Expected: success chime produced by Web Audio on correct answers; wrong answers do
  not play the success chime; missing/suspended audio degrades gracefully with no
  console errors breaking the flow.
- Evidence: instrumented event log + report notes.

### ANS-07 — Feedback accessibility and keyboard (R7)
- Type: UI. Priority: P1.
- Steps: answer with keyboard only (Tab/arrow to option, Enter); assert focus moves to
  feedback/OK/NEXT; assert the aria-live region text includes the result (and correct
  answer for wrong); press Enter on OK/NEXT to advance.
- Expected: fully keyboard-operable quiz path; feedback announced via live region; focus
  management does not trap or lose the user.
- Evidence: accessibility snapshot + notes.

### COMBO-01 — Combo metric increments and resets (R7, R1)
- Type: UI. Priority: P0.
- Steps: 1. Start a 10-question test; answer Q1–Q3 correctly; read the Combo metric in
  the metrics panel after each. 2. Answer Q4 wrongly; read Combo. 3. Continue correctly
  and observe Combo restart. 4. Finish and start a new round; assert Combo starts fresh
  (0/—/x0 per UI convention).
- Expected: Combo displays consecutive-correct count (x1, x2, x3…); resets to 0/— on a
  wrong answer; restarts after a wrong; new round resets; matches the mockup metrics
  panel; no backend day-streak implications.
- Evidence: metric values per step in `qa/reports/e2e.md` + screenshots.

---

## H. LEARNED state (API/DB, t7 + UI badge t8)

### LEARN-01 — First correct answer is not learned (R8)
- Type: API + DB. Priority: P0.
- Steps: fresh user; submit one correct answer for `units:unit-01:abroad` (e.g. en-zh
  `adv 在国外；到国外`, no sessionId so every call is a new answer); inspect the answer
  response `progress` and the `user_entry_progress` row.
- Expected: `correct` true; `progress.learned` false; `progress.status` `"learning"`
  (not `"learned"`); `correctStreak` 1; `seen` 1; `correct` 1; `wrong` 0;
  `mistakeActive` false; DB `learned=0`, `correct_streak=1`, `correct_count=1`,
  `learned_at IS NULL`; `GET /api/progress` entries shows the same and `summary.learned`
  does not count it.
- Evidence: response + DB row.

### LEARN-02 — Second consecutive correct marks LEARNED (R8)
- Type: API + DB. Priority: P0.
- Steps: continue with a second correct answer for the same entry (no sessionId; any
  mode — e.g. spelling `abroad` or zh-en `abroad`); inspect response/DB/progress.
  Repeat the learned state through a session (`sessionId` present, same entry answered
  in a later session correctly) to check persistence.
- Expected: `correct` true; `learned` true; `status:"learned"`; `correctStreak` 2;
  DB `learned=1`, `correct_streak=2`, `learned_at` not null; `GET /api/progress`
  marks it learned and `summary.learned` increments; `GET /api/mistakes` excludes it
  because this entry was never answered wrongly (no active mistake row). Under R26 a
  learned entry that has an active mistake row is still listed (global LEARNED does not
  resolve mistakes).
- Evidence: response + DB row + progress excerpt.

### LEARN-03 — Correct → wrong → correct does not mark learned (R8)
- Type: API + DB. Priority: P0.
- Steps: fresh entry/user: correct, wrong, correct for the same entry (no sessionId);
  inspect after each step.
- Expected: after the 3rd answer (second correct, but non-consecutive) `correctStreak` 1,
  learned false, status `"learning"`; `mistakeActive` true (from the wrong); the entry
  is listed in `GET /api/mistakes`.
- Evidence: response sequence + DB row.

### LEARN-04 — Wrong after learned clears learned and reactivates the mistake (R8, R9)
- Type: API + DB. Priority: P0.
- Steps: reach learned on an entry (two corrects); then submit a wrong answer for it;
  inspect response, DB, `GET /api/progress`, `GET /api/mistakes`.
- Expected: `correct` false; `learned` false; `status:"learning"`; `correctStreak` 0;
  `mistakeActive` true; DB `learned=0`, `correct_streak=0`, `user_mistakes.active=1`
  (row reactivated if it existed, created if not; under R26 the mistakes-only streak is
  reset to 0); `GET /api/mistakes` includes the entry with incremented `mistakeCount`;
  progress `summary.learned` decrements.
- Evidence: responses + DB rows.

### LEARN-05 — Learned is per user and per entry, and persists (R8)
- Type: API + DB. Priority: P1.
- Steps: Alice learns `abroad`; Bob answers `abroad` once (first correct → not learned);
  Alice checks another entry of hers stays unlearned; Alice logs in with a fresh client
  and re-reads progress; restart the backend (harness stop/start or documented helper)
  and re-read Alice's progress.
- Expected: independence per user/entry; learned persists across sessions, clients and
  a backend restart.
- Evidence: response comparison.

### LEARN-06 — Streak and learned updates are persisted in MySQL (R4, R8)
- Type: DB. Priority: P0.
- Steps: after LEARN-02 and LEARN-04, inspect `user_entry_progress` columns directly:
  `learned`, `correct_streak`, `seen_count`, `correct_count`, `wrong_count`,
  `last_answered_at`, `learned_at`; and `user_mistakes.active`, `mistake_count`,
  `resolved_at`.
- Expected: DB values equal the API's values (e.g. `correct_streak=2`, `learned=1`,
  `learned_at` set; then `correct_streak=0`, `learned=0` after wrong and
  `user_mistakes.active=1`); `last_answered_at` updated; rows scoped to `user_id` +
  `entry_id`; the invariant `active=1 AND learned=1` never occurs.
- Evidence: SQL dump.

---

## I. Mistakes (API/DB, t7 + UI t8)

### MISTAKE-01 — A wrong answer creates an active mistake (R9, R4)
- Type: API + DB. Priority: P0.
- Steps: fresh user; answer `units:unit-01:abroad` wrongly (no sessionId); call
  `GET /api/mistakes`; query `user_mistakes`.
- Expected: `GET /api/mistakes` → `{mistakes:[{entryId, mistakeCount,
  firstMistakenAt, lastMistakenAt, entry:{...full Entry}, progress:{learned,
  correctStreak, seen, correct, wrong}}]}` containing the entry with complete Entry
  fields; DB row for (user, entry) with `active=1`, `mistake_count=1`; API list is keyed
  to the cookie user only.
- Evidence: response + DB row.

### MISTAKE-02 — Active mistakes = wrong-answered, not currently learned — SUPERSEDED by R26/MISTAKE-07 (R8, R9)
- Type: API + DB. Priority: P0. **SUPERSEDED (t50, R26):** the old rule below ("learned
  removes the entry from active mistakes") is historical and is replaced by the strict
  MISTAKES-only contract (R26 / MISTAKE-06…MISTAKE-08). Do not use this case as current
  acceptance evidence; active mistakes stay active even when globally LEARNED and resolve
  only after two fresh consecutive correct answers inside active MISTAKES-scoped sessions.
- Historical steps (superseded): 1. Create mistakes on two entries A and B (wrong once
  each). 2. Answer A correctly once → still an active mistake (`mistakeActive` true, list
  still has A). 3. Answer A correctly a second consecutive time → learned;
  `GET /api/mistakes` must drop A while B remains. 4. Check DB: no row with `active=1`
  whose progress is `learned=1`; record A's active/resolved_at (expected active=0,
  resolved_at set per schema contract; the API must exclude it either way).
- Historical expected (superseded): A stays until learned, then leaves the active list;
  B remains; only active (wrong-answered, not learned) entries are returned.
- Evidence: historical t7 only; current replacement is MISTAKE-06…MISTAKE-08.

### MISTAKE-03 — Wrong on a learned entry reactivates it and resets the mistakes-only streak (R9, R26)
- Type: API + DB. Priority: P0. (Amended by R26/t50.)
- Steps: learn entry B (two corrects in any scope, so global learned=true), then answer B
  wrongly (any scope, e.g. unscoped or in a session); `GET /api/mistakes`; inspect DB
  `user_mistakes` row (active=1, resolved_at NULL, mistake_count incremented, mistakes-only
  streak 0). Then check R26 coherence: a later correct answer in a non-MISTAKES scope does
  not clear it, and only two consecutive corrects inside active MISTAKES-scoped sessions
  resolve it (MISTAKE-07 covers the full matrix).
- Expected: B reappears in active mistakes immediately (active=1, mistakes-only streak
  reset to 0); global learned becomes false and global correctStreak 0 as before. If B was
  already active while globally learned, a wrong answer still reactivates/resets it;
  learned-but-active rows are valid under R26.
- Evidence: responses + DB row; full strict semantics in MISTAKE-07.

### MISTAKE-04 — Mistakes re-test runs all active mistakes including learned-but-active; two MISTAKES-scoped corrects resolve (R9, R26)
- Type: API + DB + UI. Priority: P0. (Amended by R26/t50.)
- Steps: 1. With 3 active mistakes — including at least one entry that is globally
  LEARNED but still active — plus a globally learned entry that has no active mistake
  row, start a mistakes re-test via `POST /api/sessions {scopeType:"mistakes",
  plannedCount:"all", mode}` (and via the UI button on Home/Progress/Mistakes page).
  2. Inspect `session.entryIds`: it includes all 3 active rows (including the
  learned-but-active one) in newest-first order and excludes the non-active learned
  entry. 3. Answer inside the MISTAKES-scoped session(s): an entry needs two consecutive
  correct answers in active MISTAKES-scoped sessions to leave the active list; a wrong
  answer (there or in any other scope/unscoped) keeps/reactivates it and resets the
  mistakes-only streak; a correct answer in another scope/unscoped neither increments nor
  clears that streak. Because a session's planned entries are fixed at start, start
  further mistakes sessions for the remaining active entries as needed. 4. Re-test until
  the active mistakes are empty; assert UI empty state and `POST /api/sessions
  {scopeType:"mistakes"}` → 409 `NO_MISTAKES`. 5. Optional `libraryId` filter on the
  mistakes session restricts entryIds to that library (still including learned-but-active
  rows in that library).
- Expected: re-test includes exactly all active mistakes (3, including learned-but-active,
  never the non-active learned entry), `plannedCount` = active mistake count; only two
  consecutive corrects inside active MISTAKES-scoped sessions resolve an entry; no
  daily-practice gate; empty → 409 `NO_MISTAKES` and friendly UI empty state.
- Evidence: session entryIds, DB rows, UI screenshots, final mistakes list; full strict
  matrix in MISTAKE-06…MISTAKE-08.

### MISTAKE-05 — Mistakes list ownership, shape and empty state (R9)
- Type: API + UI. Priority: P1.
- Steps: Bob's `GET /api/mistakes`; fresh user with no mistakes; UI mistakes page (or
  review section) for a user with mistakes and one without.
- Expected: Bob sees only his mistakes (none of Alice's); empty user sees
  `{mistakes:[]}` and a friendly empty state; entry fields complete; no other user data
  in the response.
- Evidence: responses + screenshots.

---

## J. Audio auto-play (API t7 + browser t8)

### AUDIO-01 — en-zh auto-play switch exists and reflects server state (R9)
- Type: UI + API. Priority: P0.
- Steps: 1. Login as a user whose `autoPlayAudio` is false; start an en-zh test; find the
  auto-play word audio switch (toggle); assert off. 2. PATCH settings to true via API,
  reload, start en-zh → switch shows on. 3. Check the switch is present (visible,
  labelled) in the en-zh quiz; record whether it is hidden in other modes.
- Expected: a labelled switch/toggle for auto-play word audio in the en-zh quiz, state
  from server settings (default off), not from localStorage only.
- Evidence: screenshots + DOM state.

### AUDIO-02 — Toggling the switch persists to the server/DB (R9, R3)
- Type: UI + DB + API. Priority: P0.
- Steps: 1. In the en-zh quiz, toggle the switch on; watch network for the settings
  request; assert success. 2. Check DB user/settings row and `GET /api/auth/me`. 3.
  Toggle off; assert persistence again. 4. Simulate a failing settings request (optional,
  via route interception) and confirm the UI handles it (reverts or shows error) rather
  than lying. 5. Reload and verify state restored both times.
- Expected: each toggle immediately persists per user via API; DB matches; reload keeps
  the value; failure does not silently corrupt state.
- Evidence: network log + DB row + reload screenshot.

### AUDIO-03 — Auto-play on speaks the English word for each en-zh question (R9)
- Type: UI. Priority: P0.
- Steps: with auto-play on, start an en-zh 10-question test with SpeechSynthesis
  instrumented (`speak` calls recorded: text/lang/at). Advance through at least 3
  questions (auto or NEXT); record each `speak` call.
- Expected: each new en-zh question triggers exactly one automatic `speak` for that
  English word (utterance text = the entry's term/headword in English; lang `en-GB` or
  `en-US`); no Chinese clue is spoken; timing coincides with question display (not on
  answer); manual play button remains available.
- Evidence: speech event log + question terms.

### AUDIO-04 — Auto-play off: silence on question display, manual play still works (R9)
- Type: UI. Priority: P0.
- Steps: with auto-play off, start en-zh 10-question test with instrumentation; advance
  through 2 questions; then click the manual play/audio button on the question.
- Expected: zero automatic `speak` calls on question display; clicking the manual audio
  button calls `speak` for the word; toggling the switch on mid-round makes the next
  question auto-play.
- Evidence: speech event log.

### AUDIO-05 — Switch value is per user and persists across fresh logins (R9, R3)
- Type: API + UI. Priority: P0.
- Steps: Alice enables auto-play; Bob (separate client) reads his settings (must be
  off/default) and sees off in the quiz; log Alice in with a brand-new client (fresh
  cookies, e.g. new browser context) and check `me`/settings + quiz switch; logout/login
  Alice again.
- Expected: Alice true, Bob false; fresh logins get the stored per-user value; no
  cross-user bleed.
- Evidence: API responses + UI state per user.

### AUDIO-06 — Other modes don't auto-play; speech unavailable is graceful (R9)
- Type: UI. Priority: P1.
- Steps: 1. With auto-play on, start a zh-en test and a spelling test: assert no
  automatic word speech (or record implemented behavior). 2. Remove
  `window.speechSynthesis` / `SpeechSynthesisUtterance` via init script, run an en-zh
  question with auto-play on and click manual play: assert no crash, quiz continues, and
  the play control is disabled or shows an unavailable state.
- Expected: auto-play is an en-zh (word-prompt) behavior; missing speech API degrades
  gracefully with zero console errors.
- Evidence: event log + notes.

---

## K. Day-streak removal (API/DB t7 + browser t8)

### STREAK-01 — Home has no day-streak metric (R10)
- Type: UI. Priority: P0.
- Steps: open Home at both viewports; read the full visible text and metric cards.
- Expected: no day-streak metric ("streak", "连续", "天", fire icon count) anywhere on
  Home; Home shows only Explored, Learned, Accuracy (no daily-goal or today's-answered
  metric) and the approved mockup content.
- Evidence: screenshot + DOM text grep (`/streak|连续|练.*天/i` empty).

### STREAK-02 — Progress has no day-streak or daily-goal metric (R10)
- Type: UI. Priority: P0.
- Steps: open Progress at both viewports with data; inspect all sections.
- Expected: no day-streak metric or "practice days"/calendar streak section; no
  daily-goal metric; rest matches `progress.png`.
- Evidence: screenshot + DOM text grep.

### STREAK-03 — No day-streak in API responses or schema (R10, R2)
- Type: API + DB. Priority: P0.
- Steps: 1. Grep all JSON API responses (`me`, progress, libraries, sessions, answers,
  mistakes) recursively for keys matching `/day.?streak|practice.?days|streakDays/i`.
  2. Inspect `information_schema.COLUMNS` in `ket_words_test` for columns matching
  `/day.?streak|streak.?days|practice.?days|daily.?streak/i` (helper
  `findDayStreakColumns` in `qa/lib/verify.mjs`). 3. Distinguish the allowed per-entry
  correct streak (`user_entry_progress.correct_streak` / progress `correctStreak`) from
  any daily streak. 4. `summary` has `today` and `dailyStats` as informational stats (no
  consecutive-day calculation) and no `dailyGoal` key.
- Expected: no day-streak / practice-days field or `dailyGoal` in any response or table
  (only the per-entry `correct_streak`); `today` allowed.
- Evidence: key inventory + schema column list.

### STREAK-04 — No daily-practice requirement or gating (R10)
- Type: UI + API. Priority: P0.
- Steps: 1. Fresh user with 0 answers today: start tests (10/20/All) from every scope
  directly → must work; no blocking dialog/copy requiring daily practice. 2. Search UI
  copy for "daily practice", "practice today", "keep your streak", "每日练习" gates on
  Home/Progress/quiz. 3. Start a test after a day with no practice (fresh user
  simulates this) — allowed.
- Expected: tests can be started any time; no daily-practice requirement message or
  gate; today's answered/correct totals remain informational in the API and no daily
  goal exists.
- Evidence: flows + screenshots + copy grep.

### STREAK-05 — Quiz metrics panel has no day-streak (R10, R1)
- Type: UI. Priority: P1.
- Steps: start a test; read the metrics panel.
- Expected: panel metrics are Correct, Accuracy, Combo, Learned (the mockup's "Mastered"
  slot) — no day-streak or daily-goal value; layout matches `quiz.png`.
- Evidence: screenshot.

---

## L. Sessions & progress (API/DB, t7 + persistence UI t8)

### SESS-01 — Session create/list/complete ownership (R4, R6)
- Type: API. Priority: P0.
- Steps: 1. Alice creates sessions (group 10, group all, library 20, mistakes all);
   list sessions (`GET /api/sessions?limit=&status=`) → only Alice's, newest first;
   check each session has id, libraryId, scopeType, scopeId, groupId, mode,
   plannedCount, entryIds, status, correct, total, startedAt, completedAt. 2. Bob
   lists sessions → none of Alice's; Bob calls `POST /api/sessions/<aliceSession>/complete`
   → 404 `SESSION_NOT_FOUND`; unknown session id → 404. 3. Alice completes her session
   → 200 `{session}` with `status:"completed"`, `correct`/`total` from tracked answers,
   `completedAt`; list reflects completed state; completing again → 409
   `SESSION_NOT_ACTIVE`. 4. Invalid mode/scope payloads → 400 `VALIDATION_ERROR`.
- Expected: strict ownership on every session endpoint (non-owned ids behave as not
  found); create/list/complete behave as documented; no cross-user leakage.
- Evidence: request matrix + DB `test_sessions` rows.

### SESS-02 — Session and answer lifecycle edge cases (R4, R7)
- Type: API. Priority: P1.
- Steps: 1. Start a session, answer 2 questions with its `sessionId`, leave it
   incomplete, log out, log in; `GET /api/sessions` shows it still active with
   `total=2`, and answers are already persisted; complete it later. 2. Submit an answer
   with a `sessionId` for an entry not in that session's `entryIds` → 400
   `ENTRY_NOT_IN_SESSION` with no state changes (progress/mistakes/mode/daily/session/
   `test_session_answers` unchanged). 3. Submit an answer for an unknown entry id →
   404 with no progress row. 4. Submit with another user's session id → 404
   `SESSION_NOT_FOUND`, no state changes. 5. `mode:"mixed"` on an answer → 400.
- Expected: defined, non-500 behavior; answers immediately persisted per user; no partial
  rows on invalid input.
- Evidence: responses + DB counts.

### PROG-01 — Progress aggregates are correct and contain no streak (R4, R10)
- Type: API. Priority: P0.
- Steps: build a known history for a fresh user: answers across two libraries/modes
  with known correct/wrong outcomes, one learned entry, one active mistake, one
  completed session. Query `GET /api/progress`; inspect:
  - `entries` map keyed by entryId → `{entryId, status, learned, correctStreak, seen,
    correct, wrong, lastAnsweredAt}`;
  - `summary` → `{totalEntries, practised, learned, learning, new, totalAnswers,
    correctAnswers, accuracy, today:{date, answered, correct}, activeMistakes,
    testsCompleted}`;
  - `modeStats[bank][mode]` → `{correct, total}`;
  - `dailyStats` → `[{date, answered, correct}]`;
  - `sessions` list.
- Expected: aggregates equal the hand-computed history; `accuracy` = integer 0–100 (or
  null with no answers) consistent with correct/total; `today.answered` counts today's
  answers (UTC date); `testsCompleted` matches completed sessions; no `practiceDays` /
  `streak` / `dayStreak` keys anywhere (only per-entry `correctStreak`); only the user's
  own data.
- Evidence: response + hand-computed expectations.

### PROG-02 — Progress persists and is user-scoped across sessions (R4, R10)
- Type: API + UI. Priority: P0.
- Steps: 1. Alice answers/learns entries; logout/login fresh client → same progress.
  2. Bob → empty/own progress only. 3. Browser: reload, clear storage, new browser
  context logged in as Alice → Home/Progress show the same learned/mistakes/stats from
  the API. 4. If a reset-progress endpoint exists, it affects only the current user and
  is confirmed; otherwise record that none exists.
- Expected: database-backed persistence across clients, no cross-user data; UI reflects
  server values after reload/storage clear.
- Evidence: responses + browser screenshots.

---

## M. API robustness

### API-01 — API robustness and error handling (R2, R3)
- Type: API. Priority: P1.
- Steps: for auth, answers, sessions, settings endpoints: malformed JSON body (`{`),
  wrong `Content-Type`, empty body, oversized payload (>1 MB), unknown fields, unknown
  IDs, wrong types, SQL-injection-shaped strings (`' OR 1=1 --`, `"; DROP TABLE`),
  path traversal-ish ids, HTTP methods not allowed, unknown routes (`/api/nope`,
  `/api/libraries/units/../../etc`).
- Expected: 4xx JSON errors with uniform shape; no 5xx; no stack traces/SQL errors;
  data untouched (DB row counts unchanged); parameterized queries hold; unknown routes
  return JSON 404 (not HTML).
- Evidence: request → status/body table.

---

## N. Execution checklist for t7 / t8

1. Run HARNESS-01 (fresh `ket_words_test`, backend on 3101) and HARNESS-02 guards.
2. t7: implement `qa/tests/*.test.mjs` covering every API/DB case ID, run the full suite
   against the harness-managed backend, write `qa/reports/api.md` (per-case verdict +
   evidence + defects).
3. t8: build and serve the app (3101 production or 5174 proxied), run browser checks for
   every UI case at both viewports, capture `qa/artifacts/screenshots/`, write
   `qa/reports/e2e.md`.
4. Update the matrix status columns/evidence in the reports; report remaining
   failures/blockers to the captain and owning engineers with case IDs.

---

## O. v4 additions — language switch (R11) and account default test mode (R12)

Owner: qa-v4 (t14). API cases run in `qa/tests/default-mode.test.mjs`; browser cases run
in `qa/e2e/specs/i18n-default-mode.mjs` against the built app served by the QA backend on
3101 with isolated `ket_words_test`. Results: `qa/reports/v4-language-default-mode.md`
plus the v4 addenda in `qa/reports/api.md` / `qa/reports/e2e.md`.

### DATA-09 — Migration 002_default_mode: schema, default, CHECK, self-idempotency, existing-user backfill (R2, R4, R12)
- Type: API/DB (API runner, `[DATA-09]`). Priority: P0.
- Steps: 1. On `ket_words_test`, inspect `information_schema`: `users.default_mode` is
  `varchar(16) NOT NULL DEFAULT 'en-zh'`, utf8mb4 / utf8mb4_bin; named CHECK
  `chk_users_default_mode` exists and lists the four modes; `schema_migrations` has
  exactly `001_initial_schema` and `002_default_mode`. 2. Insert a raw user without
  `default_mode` → DB default `en-zh`; direct updates to `EN-ZH`, `Zh-En`, `SPELLING`,
  `Mixed`, `en_zh`, `zh_en`, `listening`, `''`, leading-space and tab/newline values are
  rejected by the DB CHECK with no row change; valid modes are accepted. (Observation:
  utf8mb4_bin is PAD SPACE, so a trailing-space value passes the CHECK — only reachable
  via direct SQL; the API rejects surrounding whitespace in AUTH-14.) 3. Give a user
  `defaultMode: "mixed"`, execute `002_default_mode.sql` twice by hand → no error, user
  row/settings/schema unchanged, `schema_migrations` unchanged, still one CHECK; run
  `db:migrate` again → exit 0, nothing applied, settings preserved. 4. Upgrade path: on
  the throwaway DB `ket_words_test_upgrade002` apply `001_initial_schema.sql`, insert two
  pre-002 users (one with `auto_play_audio=1`, explicit `created_at`), then apply
  `002_default_mode.sql` as the runner does → column/default/CHECK added, both rows
  backfilled to `en-zh` with every other column (incl. `updated_at`, `auto_play_audio`)
  unchanged; a second application is a no-op with one CHECK; an existing non-default
  mode is not reset; `EN-ZH` is rejected; a new row defaults to `en-zh`; the throwaway DB
  is dropped.
- Expected: migration is safe for fresh and existing accounts, never rewrites user data,
  and enforces the four exact modes at the DB level (except the documented PAD SPACE
  trailing-space nuance, which the API blocks).
- Evidence: information_schema rows, SQL error excerpts, before/after row snapshots.

### AUTH-13 — New accounts start with defaultMode "en-zh" in every User JSON (R3, R12)
- Type: API + DB (API runner, `[AUTH-13]`). Priority: P0.
- Steps: 1. Register → 201 `{user}` with keys out of `{autoPlayAudio, createdAt,
  defaultMode, id, username}` and `defaultMode: "en-zh"`, `autoPlayAudio: false`;
  DB `users.default_mode = 'en-zh'`. 2. `GET /api/auth/me` equals the register user JSON.
  3. Login by username (including case variants) with fresh clients → same User JSON, `defaultMode:
  "en-zh"`. 4. Answer + create/complete a session (unrelated activity) → `/me`, login and
  DB still `en-zh`. 5. Raw SQL insert without `default_mode` → `en-zh`.
- Expected: the en-zh default is returned in every User JSON (register/login/me) and
  persisted; learning activity never mutates it.
- Evidence: responses + DB row.

### AUTH-14 — PATCH /api/auth/settings defaultMode: modes, both fields, validation, persistence, isolation (R3, R12)
- Type: API + DB (API runner, `[AUTH-14]`). Priority: P0.
- Steps: 1. For each of `zh-en`, `spelling`, `mixed`, `en-zh`: PATCH `{defaultMode}` →
  200 `{user}` only, 5-key User JSON, `defaultMode` matches, `autoPlayAudio` unchanged,
  `/me`, DB `users.default_mode` and a fresh login all agree. 2. PATCH
  `{autoPlayAudio: true, defaultMode: "mixed"}` → both applied together;
  autoPlayAudio-only leaves defaultMode; defaultMode-only leaves autoPlayAudio
  (true/DB 1). 3. Invalid requests → 400 `VALIDATION_ERROR` with details naming the
  field and no state change: `{}` (field `body`), wrong case (`EN-ZH`, `ZH-EN`, `Mixed`,
  `Spelling`), surrounding whitespace, `zh_en`, unknown mode, `''`, `null`, number,
  boolean, array, object; unknown fields `role`/`userId`/`id`; wrong-typed
  autoPlayAudio alone and mixed with a valid/invalid defaultMode (all-or-nothing);
  non-object JSON bodies. 4. Missing/garbage cookie → 401 `UNAUTHENTICATED`. 5. Per-user
  isolation: Alice's `mixed` does not touch Bob's `en-zh`; Bob's `spelling` does not
  touch Alice; Bob's requests carrying Alice's `userId`/`id`/`username` are
  rejected and Alice's snapshot is byte-identical. 6. After answers and logout, fresh
  logins restore each user's own mode; DB rows match.
- Expected: exact enum validation, atomic updates, partial updates preserve the other
  setting, persistence and isolation.
- Evidence: response matrix + DB rows + before/after user snapshots.

### UI-09 — Language switch on login/register, loading and boot-error states; live translation, persistence, Chinese validation + API errors (R11)
- Type: Browser (desktop 1440×960 + mobile 390×844). Priority: P0.
- Steps: 1. Anonymous `/login` (fresh context): one visible EN/中文 switch, EN pressed,
  `html lang=en`, stored `en`, English title. 2. Click 中文 → heading, labels, button,
  link, placeholder, lead and pill become Chinese live without a reload (marker on
  `window` survives), switch group label 语言, `html lang=zh-CN`, stored `zh`, title
  登录 · KET Words; English system copy gone; no horizontal overflow. 3. Empty submit →
  Chinese client field errors. 4. Login with a 500 `DATABASE_UNAVAILABLE` response →
  Chinese form alert; button re-enabled. 5. Wrong credentials (401) → Chinese invalid
  credentials alert, stays on `#/login`. 6. Switch back to EN and to 中文 live. 7. Go to
  register: heading/labels/button Chinese; empty and invalid submits show Chinese rule
  messages. 8. Register with an existing username (409 `USERNAME_TAKEN`) → Chinese inline
  username error, no form alert, stays on `#/register`. 9. Real reload → still Chinese.
  10. Loading state: hold `GET /api/auth/me`; `Checking your session…` shows the switch;
      click 中文 → `正在检查登录状态…` + message live; release → Chinese login page
      (still no reload before release); switch visible + usable. 11. Boot error: fulfill
      `/api/auth/me` with 500 `INTERNAL_ERROR`; English error screen with localized
      message + Try again + switch; click 中文 → `无法连接 KET Words。` +
      `服务器出现问题，请重试。` + `重试` live without reload; no overflow.
      Unroute, click 重试 → Chinese login page.
- Expected: EN/中文 is visible and usable on every auth/loading/error surface, switches
  live without reload, persists, and all client/server errors and aria labels are Chinese.
- Evidence: check log, screenshots `ui-09-*`.

### UI-10 — Signed-in app language switch: Home/library/group/quiz/progress/mistakes live, persistence, Chinese copy/aria/feedback + API error mapping (R11)
- Type: Browser (desktop + mobile). Priority: P0. Prepare: `seedHomeProgress`
  (learned entry, active mistake, completed test).
- Steps: 1. Home (EN default): topbar switch visible, EN pressed. 2. 中文 → live
  (no reload, hash `#/`), `html lang=zh-CN`, stored `zh`, switch group 语言; hero, lead,
  每日一词, library-card chrome, metrics panel aria 进度概览 with 已练习/已学会/正确率, nav 首页/单元/话题/词根/错题/进度/开始测试, account trigger 账户菜单：<username>;
  English system strings gone; word-of-the-day aria 每日一词：…; no overflow. API
  home and library-page titles/descriptions are localized Chinese UI copy (单元词汇/话题词汇/词根词缀 and their Chinese descriptions); group titles and vocabulary remain stored API content.
  3. Account menu: 默认测试模式 select with 英译中/中译英/拼写/混合挑战, 自动播放发音 and
  背景音效 switches, 退出登录. 4. Library page: launcher 快速测试/测试全部单元/整库提示,
  题目数量 group with 10/20 only in v7 (v9 R18: 10/20/30/50), Chinese mode choices,
  selected 英译中, en-zh link.
  5. Group page: 全部单元 back link, 本单元包含…, 题目类型/题目数量/题目顺序 groups,
  打乱顺序, status chips 未学习/已学会; 全部 → `?count=all` + 本组全部词条 hint; 20 →
  `20 道题`. 6. en-zh quiz: counter 第 1 / 10 题, no prompt-meta/prompt-hint/pos-tag,
  toolbar 测试控制栏 + 英译中 + switch 语言 + 退出, answers group 答案选项, nav group
  题目导航 with 上一题/下一题 (disabled at Q1/unanswered), auto-play checkbox aria
  自动播放单词发音 + label 自动朗读 + 背景音效 + 朗读 <term> audio button, metrics
  答对/正确率/连击/已学会 + 本轮进度; no overflow; English quiz copy gone.
  Correct answer → 回答正确！, success icon, no 确定, auto-advances to 第 2 / 10 题.
  Wrong answer → 答错了。, 正确释义：<gloss>, error icon, 确定; no auto-advance after
  1.3 s; 确定 advances to 第 3 / 10 题. 7. Live EN on Q3 (no reload; counter
  Question 3 of 10, no prompt-meta/prompt-hint/pos-tag, toolbar Test controls,
  Previous/Next, English metrics) and live back to 中文 at Q3. 8. Failed
  `PATCH /api/auth/settings` (500 DATABASE_UNAVAILABLE) on the auto-play switch →
  toolbar alert 数据库暂时无法连接，请稍后重试。, switch stays off + enabled; switching EN
  shows `Database unavailable.` and back shows the Chinese text (raw error re-translates
  live). 9. Exit 退出 returns to `#/units/unit-01` with 全部单元. 10. Spelling quiz:
      no prompt-meta/prompt-hint/pos-tag, 字母提示, 检查答案, input label 输入你的拼写答案,
      placeholder 输入英文单词或词素..., no auto-play switch, switch visible; wrong
      `zzzzqqq` → 答错了。 + 正确答案：<term> + 你的答案：zzzzqqq + 确定; live EN switch
      re-translates the recorded feedback (Not quite. / Correct answer: / You wrote: /
      OK) and live 中文 switches it back with the input still `zzzzqqq`. 11. Progress:
      h1 学习进度; metrics 已练习/正确率/已学会/测试次数; headings 每日进度/近 30 天 · 全部词库/
      学习进度/各题型正确率/再复习一下/最近测试; chart legend 答题数/答对数; chart
      aria-label 近 30 天每日进度：答题 N 道，答对 N 道。; sr-only table headers
      日期/答题数/答对数 + Chinese caption; review rows = min(API mistakes, 6) and
      session rows = min(API completed sessions, 6); review aria 复习 …; no day-streak
      wording; no overflow. 12. Mistakes: h1 错题; count & rows match `/api/mistakes`
      (N 个待复习错题, 答错 N 次); re-test copy 重测全部错题/重测会涵盖每个待复习错题一次,
      selected 英译中 + `#/test/mistakes/all/en-zh`; live EN switch translates heading,
      count, re-test link and mode without reload; live back. 13. Empty account: direct
      mistakes re-test → 409 `NO_MISTAKES` mapped to 无法开始本次测试。 + 目前没有待复习的
      错题。 + 重试/返回错题; Chinese toolbar 测试控制栏/退出; no overflow. 14. Reload →
      still Chinese (title 错题 · KET Words, html lang, stored zh, group 语言). Fresh
      browser context (same account) → language starts EN (device preference, not
      account data) and 中文 works independently.
- Expected: all system copy, aria labels, instructions, feedback and API errors translate
  live in both directions; persisted per browser; 390px/desktop layouts do not overflow.
- Evidence: check log, screenshots `ui-10-*`.

### UI-11 — Fresh account default test mode en-zh drives select, Start test, launchers and Mistakes re-test; per-test override wins for that test only (R12)
- Type: Browser (desktop + mobile). Priority: P0. **Legacy browser case (not re-run since v7).**
  v10 (R23) note: the topbar `Start test` shortcut now opens an all-libraries test
  (`#/test/libraries/all/<mode>?count=10`), verified without a browser by ALL-03 (t46). The
  old topbar expectation `#/test/units/all/en-zh?count=10` is **SUPERSEDED by ALL-03**. The
  library-launcher URLs in this case (`#/test/units/all/...`) are unchanged and are distinct
  from the topbar shortcut.
- Steps: 1. `GET /api/auth/me` → 5-key User JSON with `defaultMode: "en-zh"`. 2. Home
  topbar Start test href `#/test/libraries/all/en-zh?count=10` (v10 R23; the old
  `#/test/units/all/en-zh?count=10` topbar expectation is SUPERSEDED by ALL-03). 3. Account menu: labelled
  Default test mode select, options `en-zh/zh-en/spelling/mixed` labelled Meaning
  match/Word recall/Spelling/Mixed challenge, value en-zh, aria-describedby hint. 4.
  Library launcher (not the topbar; URL unchanged): Meaning match selected, href
  `#/test/units/all/en-zh?count=10`, counts 10/20 only in v7 (v9 R18: 10/20/30/50). 5. Group launcher: Meaning match selected, href
  `#/test/units/unit-01/en-zh?count=10`, counts 10/20/All in v7 (v9 R18: 10/20/30/All); All → `?count=all` + English
  hint; 20 → `?count=20`. 6. Per-test override: choose Spelling → selected, link
  `.../spelling?count=20`; `/api/auth/me` and the account select stay en-zh; reload →
  launcher back to Meaning match/en-zh. 7. Seed one active mistake: Mistakes re-test
  starts at Meaning match + `#/test/mistakes/all/en-zh`; override Word recall → link
  `#/test/mistakes/all/zh-en` with account still en-zh; reload → en-zh again; no
  overflow; screenshots.
- Expected: fresh accounts use en-zh everywhere the default applies; overrides are
  per-test only and never mutate the account setting.
- Evidence: check log, screenshots `ui-11-*`.

### UI-12 — Account-menu default mode change: PATCH {defaultMode} only, live updates for all four modes, override wins until reload, persistence across reload/re-login/fresh session (R12)
- Type: Browser (desktop + mobile). Priority: P0. **Legacy browser case (not re-run since v7).**
  v10 (R23) note: the topbar `Start test` href now follows the all-libraries route
  (`#/test/libraries/all/<mode>?count=10`); its default-mode behavior is verified without a
  browser by ALL-03 (t46) and the old topbar URL expectation is **SUPERSEDED by ALL-03**.
  Library-launcher URLs remain `#/test/units/all/<mode>?count=10`.
- Steps: 1. Seed one active mistake; on the group page launcher and topbar Start test
  start at en-zh. 2. Via the account select choose Word recall → exactly one PATCH
  request with body `{defaultMode:"zh-en"}` (no other key), `/api/auth/me` persists;
  launcher and topbar Start test update live (no reload). 3. Repeat for Spelling
  (`{defaultMode:"spelling"}`), Mixed challenge (`{defaultMode:"mixed"}`) and Meaning
  match (`{defaultMode:"en-zh"}`) — each time launcher selected state/href and topbar
  href follow live and `/me` matches. 4. Choose spelling; reload `/units` → library
  launcher (not the topbar) Spelling selected + `#/test/units/all/spelling?count=10` (counts 10/20 in v7; v9 R18: 10/20/30/50);
  reload `/mistakes` → Spelling selected + `#/test/mistakes/all/spelling`. 5. Group
  launcher at the stored spelling default; click Word recall override; change the
  account default to mixed via the select → launcher stays Word recall/zh-en (override
  wins while mounted) while the select, `/me` and topbar Start test become mixed;
  reload → launcher shows Mixed challenge/mixed. 6. Exactly 6 settings PATCHes, each
  `{defaultMode}` only; `autoPlayAudio` stayed false. 7. Reload → select mixed,
  launcher Mixed challenge. Screenshot account menu. Sign out + sign in through the
  UI → select and launcher still mixed, topbar href mixed. 8. Fresh API login + fresh
  browser context (new session, no stored preference) → account select mixed and topbar
  Start test href `#/test/libraries/all/mixed?count=10` restored from the server (v10 R23;
  the old `#/test/units/all/mixed?count=10` topbar expectation is SUPERSEDED by ALL-03). No overflow.
- Expected: the setting is server-persisted per user, UI updates immediately, all four
  modes work, overrides remain per-test, and the value survives reload, re-login and a
  new session.
- Evidence: check log, request bodies, API `/me` reads, screenshots `ui-12-*`.

## P. v5 additions — Word Garden motivation effects (R13)

Implemented frontend-only in t17 (`src/lib/garden.ts`, `src/components/GardenGarland.tsx`,
`src/pages/BankPage.tsx`, `src/pages/QuizPage.tsx`, `src/lib/audio.ts`, `src/styles.css`,
i18n copy). Verified independently by QA in t18 through the browser suite only
(`qa/e2e/specs/garden.mjs`): no API/schema/scoring change was made, so no new API/DB case
is required. Fresh users are seeded through the real `POST /api/answers` endpoint
(progress-only, no session) or through the quiz UI. All runs use `ket_words_test`; the
main `ket_words` database is snapshotted before/after and must not change. Evidence:
`qa/reports/word-garden.md`, `qa/reports/e2e.md` v5 addendum,
`qa/artifacts/e2e-summary.json`, screenshots `garden-*`.

### GARDEN-01 — Group cards: explore garland at 0% / partial / 100% and full bloom only when every entry is learned; EN/中文, dark/light, reduced motion, aria, no overflow (R13)
- Type: Browser (desktop 1440×960 + mobile 390×844). Priority: P0.
- Prepare: fresh user seeded through the answer API — topic-30 all 7 entries correct
  twice (7/7 learned → full bloom); topic-34 all 8 correct once (8/8 explored, 0 learned);
  topic-35 8 entries correct twice + 1 correct once (9/9 explored, 8/9 learned); topic-14
  3 of 6 correct once (3/6 = 50%); topic-41 untouched (0/7).
- Steps: 1. Open the Topics library. 2. Assert 43 cards, one explore-garland
  `role=progressbar` per card, garland states 3 complete / 1 growing / 39 dormant, and the
  **only** `.group-card-bloom` layer and `.group-card.is-full-bloom` card belong to
  topic-30. 3. 0%: topic-41 dormant — ring hidden, dashed track visible, 0 grown
  leaves/blossoms, `aria-valuenow=0`, `aria-valuemax=7`, `aria-valuetext="0%"`, garland
  aria `Measurements: 0 of 7 entries explored`, card label 0 learned / 0 of 7 explored.
  4. Partial: topic-14 growing — `--garden-progress` 50, 5 of 10 leaves grown, no
  blossoms, ring visible, aria `Learning a Language: 3 of 6 entries explored`, card label
  3 of 6 explored / 0 learned. 5. 100% explored without bloom: topic-34 (8/8 explored,
  0 learned) and topic-35 (9/9 explored, 8/9 learned) — complete ring + 2 gold blossoms,
  10 grown leaves, no bloom layer/card, no "Full bloom" claim in the card aria. 6. Full
  bloom: topic-30 — 100% ring, 10 leaves, 2 blossoms, `.group-card-bloom` halo
  (absolute, 8px beyond the card on every side, behind the card in z-order,
  pointer-events none, 6s `garden-bloom-breathe`), `.is-full-bloom` card (isolation
  isolate, overflow hidden), card aria includes "Full bloom: every entry learned",
  "7 learned", "7 of 7 explored". 7. Labels: headings/count/meta not clipped and inside
  the card (only the sample line is intentionally ellipsized); the garland rect equals
  the card rect; garland never steals pointer events; no horizontal page overflow.
  8. Filter each group through the search box and screenshot each state. 9. 中文: card
  aria/meta and garland aria labels localize (满园花开：全部词条已学会, 已学会 7 个,
  已探索 7 / 7 个, `Days of the Week：已探索 7 / 7 个词条` …), states and the single bloom
  are unchanged, non-bloom groups never claim 满园花开, no overflow. 10. Light theme:
  same states and single bloom; halo/card backgrounds differ from dark, animation still
  applied, non-bloom groups still have no bloom, no overflow. 11. Reduced motion (fresh
  context, `prefers-reduced-motion: reduce`): the bloom layer remains with
  `animation-name: none`, opacity 0.94, wrapper transform none and transition ~0,
  aria unchanged, no overflow.
- Expected: the garland maps explored (`seen > 0`) / total; full bloom appears only for
  a non-empty group with `learnedCount === totalEntries`; EN/中文 + dark/light +
  reduced-motion all coherent; no overflow or clipped labels at either viewport.
  Screenshots: `garden-01-{topics-garden,topics-garden-zh,topics-garden-light,
  full-bloom-dark,full-bloom-zh,full-bloom-light,full-bloom-reduced,partial-50,
  complete-no-bloom,almost-complete-no-bloom,zero-dormant}-{desktop,mobile}.png`.
- Evidence: check log, `qa/reports/word-garden.md`, screenshots.

### GARDEN-02 — 10-answer combo celebration: trigger only at the 10th consecutive correct, once per round, auto-advance hold, no layout shift, NEXT hit-testable, no retrigger on revisit or language switch (R13)
- Type: Browser (desktop 1440×960 + mobile 390×844). Priority: P0.
- Steps: 1. Start a 20-question en-zh round from topic-07 (House and Home; shuffle on).
  2. Answer Q1–Q9 correctly with manual NEXT: `.combo-celebration` count 0 after each;
  Combo metric x9. 3. Answer Q10 correctly: exactly one `.combo-celebration` appears with
  role=status, aria-live=polite, aria-atomic=true, aria-label "Combo milestone: 10 correct
  answers in a row", title "10 in a row!", body "Ten correct answers in a row. Keep
  blooming!", 14 petals (aria-hidden); fixed position, pointer-events none, inside the
  viewport. 4. Layout neutrality: rects of `.quiz-toolbar`, `.question-mark`,
  `.prompt-row`, `.answers`, `.quiz-progress-wrap`, `.quiz-nav`, `.metrics-panel`,
  `.quiz-stage` plus `scrollHeight`/`scrollWidth` are identical before the answer and
  while the celebration is visible; NEXT is enabled and the top hit target
  (`elementFromPoint`); success feedback still shown as the floating card; Combo x10;
  no horizontal overflow. 5. Hold: still on Q10 with the celebration visible 1s after it
  appeared; wait for auto-advance to Q11 — hold (celebration → Q11) must be 1300–2600ms
  (design 1600ms), then the celebration clears. 6. Language switch to 中文 after the
  milestone: stays on Q11 and does not re-show the celebration; back to EN. 7. Revisit
  with Previous to Q10: no celebration and no resumed auto-advance after 1.1s; Next back
  to Q11. 8. Q11–Q19 correct: no celebration at any step; Q20 correct (combo x20): no
  celebration; Next → results (20/20) with no celebration.
- Expected: trigger exactly at the 10th consecutive correct, once per round; auto-advance
  held then proceeds; no layout shift; NEXT usable; no retrigger on revisit/language
  switch. Screenshots: `garden-02-combo-10-celebration-{desktop,mobile}.png`,
  `garden-02-results-*`.
- Evidence: check log, timing info in `e2e-summary.json` (`auto-advance timing`),
  `qa/reports/word-garden.md`.

### GARDEN-03 — Celebration is non-blocking (NEXT during the hold, OK after a wrong answer) and sound follows the Background sound switch (R13)
- Type: Browser (desktop 1440×960). Priority: P0.
- Steps: 1. Start a 20-question en-zh round from topic-07; answer Q1–Q9 correctly. 2. On
  Q10 (Background sound switch present and checked): answer correctly; audio delta is 6
  oscillators across 2 new contexts — 3 triangle chime notes 880 / 1174.66 / 1567.98 Hz
  plus 3 sine applause sparkles 1046.5 / 1318.51 / 1567.98 Hz (synthesized, no assets).
  3. While the celebration is visible switch to 中文: title 连对 10 题！, body 连续答对 10
  题，满园花开，继续保持！, aria-label 连击里程碑：连续答对 10 题, same DOM node (no
  remount), still 14 petals, role=status. 4. Click 下一题 immediately while the
  celebration is visible: advances to Q11 in <900ms, i.e. without waiting for the
  1600ms hold; celebration cleared. 5. Answer Q11 wrong: 答错了。 + 确定 shown, the 确定
  button is enabled and the top hit target, no celebration overlay remains; clicking it
  advances to Q12. 6. Fresh context: toggle Background sound off — unchecked and
  `ket-words:background-sound=0`; reload keeps it off; start a 10-question round, answer
  all 10 correctly — the celebration still shows with full copy/petals, but zero new
  audio contexts/oscillators/gains (chime + applause muted); the celebration still holds
  and auto-advances to 10/10 results.
- Expected: NEXT/OK remain usable during/after the celebration; the chime and applause
  follow the sound switch; the switch persists per device. Screenshots:
  `garden-03-combo-10-sound-on-desktop.png`, `garden-03-combo-10-sound-off-desktop.png`.
- Evidence: check log, audio instrumentation in `e2e-summary.json`, `qa/reports/word-garden.md`.

### GARDEN-04 — Reduced-motion + Chinese + light-theme celebration: static ribbon/petals, localized copy/aria, light palette, auto-advance to results (R13)
- Type: Browser (desktop 1440×960; context has `prefers-reduced-motion: reduce`).
  Priority: P1.
- Steps: 1. Start a 10-question en-zh round from topic-07; answer Q1–Q9 correctly; at
  Q10 switch to 中文. 2. Answer Q10 correctly: celebration appears with 连对 10 题！ /
  连续答对 10 题，满园花开，继续保持！ / aria 连击里程碑：连续答对 10 题, role=status,
  aria-live=polite, aria-atomic=true, 14 petals. 3. Reduced motion: `.combo-celebration__ribbon`
  and `.combo-petal` animation-name none; the first petal stays visible (opacity 0.85)
  with a static transform (still burst); the ribbon remains fixed, pointer-events none,
  inside the viewport. 4. Toggle the theme to light while the celebration is visible:
  same DOM node stays on screen; title color rgb(120, 53, 15) (#78350f), ribbon
  background switches to the light gradient (differs from dark); animations still none;
  no horizontal overflow. 5. Screenshot; wait for results — the celebration still holds
  ≥1.3s then auto-advances to the 10/10 results card with no celebration left.
- Expected: reduced-motion fallback is a still, readable announcement; Chinese copy/aria
  and the light palette apply; auto-advance to results still works. Screenshots:
  `garden-04-combo-10-zh-light-reduced-desktop.png`,
  `garden-04-results-zh-desktop.png`.
- Evidence: check log, `qa/reports/word-garden.md`.

---

## v6 addendum (t23) — priority selection + quiz refinements (R14, R15)

The t21/t22 changes supersede parts of the t18 GARDEN-02/03/04 expectations above:
the combo celebration now fires at **every** 10th consecutive correct answer (10, 20,
30, …), not only the first 10; the success chime + combo applause now share one
`AudioContext` unlocked by the first gesture (so a milestone adds zero new contexts);
and fully explored but not fully learned groups now render a sprouting stage instead of
plain completion. GARDEN-01–GARDEN-04 remain the historical t18 browser results;
GARDEN-05, COMBO-02, UI-13, AUDIO-07 and COUNT-08 below describe the current v6
criteria. t23 verified these **without any browser automation**: Node API/DB tests,
Vitest/jsdom, CSS static tests and source review.

### COUNT-08 — Priority selection: library/group sessions fill New → Learning → Learned; shuffle within tiers; mistakes unchanged (R14)
- Type: API/DB (Node test + real backend + `ket_words_test`). Priority: P0.
- Steps: (group, API-driven state) Answer 6 entries once (Learning), 5 entries twice
  (Learned) and leave 8 New in `roots` / `prefixes`. 1. Start All with `shuffle:false`:
  expect every entry in New (source order) → Learning (source order) → Learned (source
  order); `plannedCount:null` behaves the same. 2. Start All with `shuffle:true`: same
  19 entries, slices 8/6/5 stay New/Learning/Learned, order inside each tier randomized.
  3. Start 10: all 8 New first, then 2 of the 6 Learning in source order, no Learned.
  4. Start 20 on the 19-entry group: resolves to 19, full tier order. 5. Fresh user with
  3 New + 4 Learning + 12 Learned: 10 = 3 New + 4 Learning + 3 of 12 Learned, ordered
  New → Learning → Learned, shuffle keeps the tiers contiguous. (library, staged DB rows)
  6. `roots` with 8 New (2 as zero-seen progress rows) + 12 Learning + 84 Learned:
  10 = 8 New + 2 Learning; 20 = 8 New + 12 Learning exactly (same selected set with
  `shuffle:false` and `shuffle:true`; only within-tier order changes). 7. `roots` with
  4 New + 6 Learning + 94 Learned: 10 = 4 New + 6 Learning; 20 = 4 New + 6 Learning +
  10 Learned in source order. 8. Mistakes: wrong A, make B learned then wrong, wrong
  C, leave D learned-and-never-wrong; a re-test returns all 3 active mistakes
  newest-first (C, B, A), matches `GET /api/mistakes`, excludes D, and `shuffle:true`
  keeps the same pool.
- Expected: tier priority is applied to selection and ordering for library and group
  scopes, 10/20/All and both shuffle settings; shuffle never crosses tiers or changes
  the selection at a tier boundary; zero-seen rows count as New; mistakes re-tests keep
  their newest-first/all-active ordering and shuffle semantics (R26 t50 later amends
  which entries are active — learned-but-active stay active — while this ordering/shuffle
  case remains valid for the active set).
- Evidence: `qa/tests/priority.test.mjs` (`[COUNT-08]`, 4 tests, 4/4 pass),
  `qa/artifacts/logs/t23-api-full.log` (full suite 11 files / 55 tests pass),
  `qa/reports/t23-priority-quiz.md`.

### UI-13 — Per-question option reset, progress/counter order, collapsible phone settings and compact quiz CSS (R15)
- Type: Vitest/jsdom + CSS static tests (no browser). Priority: P0/P1.
- Steps: 1. In a jsdom quiz round, focus the first option, answer correctly, NEXT to Q2:
  expect the option button nodes are all new (remounted), none has `is-correct`,
  `is-wrong` or `is-dimmed`, none is focused, no feedback remains, and focus is not in
  the answer group; PREVIOUS still reopens the recorded feedback read-only. 2. Check
  the DOM order within `.quiz-stage`: `.quiz-progress-wrap` → prompt → `.answers` →
  `.question-mark` → `.quiz-nav`; the progressbar's aria values and "1 / 10" label
  advance with the round; the counter reads "Question N of M". 3. Open the Settings
  button (`aria-expanded` false→true→false, `aria-controls` points at the panel with
  `.is-open`), with scope/mode/Exit outside the panel and Play pronunciation, Auto-play,
  Background sounds, theme and language inside it. 4. CSS static tests: `.answer:hover`
  rules exist only inside `@media (hover: hover)` (exactly two rules, dark + light),
  touch uses `@media (hover: none)` `:active`; `.quiz-settings-toggle` is hidden by
  default/desktop and inline-flex at ≤920px where `.quiz-toolbar__settings` is
  `display:none`, becomes flex with `.is-open`, wraps (`order:10`, `flex-basis:100%`);
  compact spacing rules and hidden scrollbars (`scrollbar-width:none`,
  `-ms-overflow-style:none`, `::-webkit-scrollbar` display none for `.quiz-main` and
  `html:has(.quiz-main)`) exist without `overflow:hidden` on `.quiz-main`.
- Expected: no state carries over between questions; progress is above the prompt and
  the counter below the answers; mobile settings remain accessible behind the toggle;
  the CSS is limited to hover-capable devices and keeps the page scrollable.
- Evidence: `src/App.test.tsx` (`starts each new question with fresh options…`,
  `places round progress above…`, `collapses the secondary quiz controls…`),
  `src/styles.test.ts` (hover/mobile/compact/sprouting suites); t23 `pnpm test` 13
  files / 142 tests pass; CSS source review; `qa/reports/t23-priority-quiz.md`.

### COMBO-02 — Every-10 combo milestones (10/20/30), new streak, no revisit/language retrigger, 1600ms hold, sound and reduced motion (R13, R15)
- Type: Vitest/jsdom + CSS static tests (no browser). Priority: P0/P1.
- Steps: 1. `shouldCelebrateCombo` returns false for 1/5/9/11/15/19/21/29/31 and true
  for 10/20/30/40/50; with a `celebrated` set, 10/10/20/20/30 fires once per milestone;
  clearing the set (wrong answer) lets a new streak fire 10 again. 2. jsdom: 10
  consecutive correct answers show "10 in a row!" with role=status, aria-live=polite,
  aria-label "Combo milestone: 10 correct answers in a row", 14 petals, applause once;
  PREVIOUS then NEXT, and switching to 中文, do not re-show it. 3. 20-question round:
  celebration at 10 and 20 with dynamic count copy/aria, applause twice; NEXT usable
  during the hold and finishes the round. 4. Wrong answer at the would-be 10th clears
  the streak (x0, no celebration); questions 11–20 form a new 10 streak that celebrates
  again. 5. With Q10 correct, auto-advance to Q11 takes ≥1500ms (design constant
  `COMBO_CELEBRATION_ADVANCE_MS = 1600`) and <4000ms; the celebration is gone. 6.
  Background sounds off: the 10-answer celebration still shows, with no chime/applause
  calls. 7. CSS static review + existing rules: `@media (prefers-reduced-motion:
  reduce)` sets `.combo-celebration__ribbon` and `.combo-petal` `animation:none` and a
  static petal transform/opacity 0.85.
- Expected: exactly one celebration per 10-milestone within a correct streak, again in
  a fresh streak after a wrong answer, never on revisit/language switch; auto-advance
  held 1600ms; sound follows the Background switch; reduced motion yields a still
  announcement.
- Evidence: `src/lib/garden.test.ts` (combo cadence suite), `src/App.test.tsx`
  (`celebrates…once per round…`, `…silent when Background sounds are off`,
  `…every 10th…`, `…new streak…`, `…holds auto-advance for 1600ms…`);
  `src/styles.css` reduced-motion block; t23 `pnpm test`; `qa/reports/t23-priority-quiz.md`.
  Note: the 30-milestone is covered at the pure-decision level (10/20 are covered in
  the component test); combo reduced motion is covered by CSS static review, not by a
  jsdom assertion.

### AUDIO-07 — First-gesture unlock of one shared AudioContext and SpeechSynthesis priming/voice selection (R15)
- Type: Vitest/jsdom + unit tests (no browser). Priority: P0/P1.
- Steps: 1. `audio.test.ts`: a success chime creates one context and three triangle
  oscillators (880 / 1174.66 / 1567.98 Hz) with gain envelopes; repeated chimes and
  applause reuse the same context (no close, one context for 2 chimes + applause);
  a suspended context is resumed each time it is used; a closed context is recreated;
  `unlockAudio()` creates/resumes the shared context and later chime/applause reuse
  it; missing Web Audio → `unsupported`, broken constructor → `failed`/`false`
  without throwing. 2. `speech.test.ts`: prefer en-GB, then en-US, then any English
  voice, then lang hint; `primeSpeech` resumes once, loads voices asynchronously via
  `voiceschanged`, speaks one silent (`volume 0`) utterance, is idempotent; later
  `speakWord` reuses the selected voice, cancels the previous utterance and sets
  rate 0.85; missing API/errors return false without throwing. 3. `App.test.tsx`:
  rendering the quiz does not call unlock/prime; the first user click calls each
  exactly once; later clicks do not re-prime; manual Play pronunciation still calls
  `speakWord`; auto-play speech is gated to en-zh and to the per-user setting.
- Expected: mobile browsers receive the unlock/prime inside the first real gesture;
  a single AudioContext and a selected English voice are reused afterwards; failures
  degrade silently.
- Evidence: `src/lib/audio.test.ts`, `src/lib/speech.test.ts`, `src/App.test.tsx`
  (first-gesture and auto-play tests), `src/components/AudioUnlock.tsx`,
  `src/lib/audio.ts`, `src/lib/speech.ts` source review; t23 `pnpm test`;
  `qa/reports/t23-priority-quiz.md`.

### GARDEN-05 — Sprouting stage for fully explored but not fully learned groups; full bloom stays exclusive (R13, R15)
- Type: Vitest/jsdom + CSS static tests (no browser). Priority: P1.
- Steps: 1. Unit: `getGardenProgress` for 3/3 explored, 0 learned → state complete,
  fullBloom false, sprouting true; all learned → fullBloom true, sprouting false;
  partial explored → neither; empty group → neither; `isSprouting` needs practiced ≥
  total and learned < total. 2. jsdom `/units` cards: unit-01 all learned → full-bloom
  card + 2 blossoms, no sprout class/backdrop/shoots; unit-04 fully explored once but
  not learned → `is-sprouting`, `data-garden-stage="sprouting"`, sprout backdrop,
  4 garland shoots, zero blossoms, ARIA label contains the sprouting copy, "0 learned"
  + "n of n explored"; unit-02 half explored → growing, neither sprouting nor bloom;
  unit-03 untouched → dormant; switching to 中文 localizes labels while the bloom
  stays. 3. CSS static tests: dedicated theme-aware sprouting border/sprout/shoot
  rules (incl. light theme), reduced-motion disables the sprout animations.
- Expected: the intermediate sprouting stage appears only when every entry is explored
  and at least one is not learned; full bloom remains exclusive to all-learned groups.
- Evidence: `src/lib/garden.test.ts`, `src/App.test.tsx` (`grows an explore garland…`),
  `src/styles.test.ts` (sprouting suite), `src/lib/garden.ts`,
  `src/components/GardenGarland.tsx`, `src/pages/BankPage.tsx`; t23 `pnpm test`;
  `qa/reports/t23-priority-quiz.md`.

## v7 addendum (t26/t27) — phone quiz toolbar, FULL LIST language reveal, library Quick Test (R16)

The t26 changes are frontend-only. They are verified without any browser automation by the
product Vitest/jsdom suite, the QA-owned `qa/frontend/` Vitest/jsdom + source/CSS static
suite, and static review of the shipped CSS/JSX. Because jsdom has no layout engine, the
one-line toolbar and the mobile row swap are pinned by stylesheet rules; actual phone
rendering remains a documented real-device residual check in the t27 report.

### UI-14 — Phone quiz toolbar: one line, icon-only Settings/Exit, reachable secondary controls, hidden scrollbar, progress/counter order (R16)
- Type: Vitest/jsdom + source/CSS static checks (no browser). Priority: P0/P1.
- Steps: 1. Render `/test/units/unit-01/en-zh?count=10` signed in. Expect
  `html.quiz-route`; the toolbar nav contains scope label `Unit 01`, mode label
  `Meaning match`, the Settings button (`aria-expanded=false`, `aria-label="Settings"`,
  `title="Show or hide test settings"`, `aria-controls` pointing at
  `.quiz-toolbar__settings` without `.is-open`), and the Exit link
  (`aria-label`/`title="Exit test and return to Unit 01"`, `href=/units/unit-01`,
  `.quiz-toolbar__exit-label` present in the DOM, icon `aria-hidden`). 2. The Settings
  panel holds Play pronunciation, Auto-play word audio, Sound effects (the renamed
  Background-sound preference; label "Sound effects" from v8), the theme button
  and the Language group. Focus Settings and press Enter then Space: `aria-expanded` and
  `.is-open` flip both ways. 3. DOM order in `.quiz-stage`: `.quiz-progress-wrap` →
  `.prompt-row` → `.answers` → `.question-mark` → `.quiz-nav`; the progressbar is
  `aria-valuenow=1`, the counter reads `Question 1 of 10`. 4. Clicking Exit navigates to
  `/units/unit-01` and removes `html.quiz-route`. 5. CSS: in `@media (max-width: 920px)`
  the last `.quiz-toolbar` rule sets `flex-wrap: nowrap`, `position: relative`,
  `flex: 1 1 auto`, `min-width: 0`; `.toolbar-label` truncates (`flex: 0 1 auto`,
  `overflow: hidden`, `text-overflow: ellipsis`); `.quiz-settings-toggle__text`/chevron and
  `.quiz-toolbar__exit-label` are `display: none`; Settings and Exit keep ≥36px targets and
  `flex-shrink: 0`; the settings panel is absolutely positioned below the bar
  (`top: calc(100% + 6px)`, `z-index: 40`) and becomes `display:flex` with `.is-open`;
  compact prompt/answers/stage spacing; the scrollbar is hidden through
  `.quiz-main`, `html:has(.quiz-main)` and the `html.quiz-route` fallback
  (`scrollbar-width:none`, `-ms-overflow-style:none`, `::-webkit-scrollbar{display:none}`)
  with no `overflow:hidden` on `.quiz-main`.
- Expected: the collapsed phone bar is structurally a single nowrap row; Settings and Exit
  are icon-only but keep accessible names and tooltips; all secondary controls stay
  reachable; scrolling remains possible while its indicator is hidden; the previously
  requested progress/counter order is unchanged.
- Evidence: `src/App.test.tsx` (`collapses the secondary quiz controls behind an accessible
  settings toggle on mobile`, `places round progress above the prompt and the question
  counter below the answers, before navigation`), `src/styles.test.ts` (`keeps the
  collapsed toolbar on one line with icon-only Settings and Exit`, `hides the quiz page
  scrollbar on phones without removing scrolling`), QA `qa/frontend/t26-ui.test.tsx`
  (`[UI-14] …`) and `qa/frontend/t26-static.test.ts` (`UI-14 mobile quiz toolbar CSS`);
  `qa/reports/t26-mobile-full-list-quick-test.md`.

### UI-15 — FULL LIST: swapped mobile row order, independent En/中文 switches, per-entry reveal/re-hide, audio/POS/status/search rules (R16)
- Type: Vitest/jsdom + source/CSS static checks (no browser). Priority: P0/P1.
- Steps: 1. Render `/topics/topic-14` signed in with one entry at a 2-correct streak. Both
  language switches are present in the `Show or hide English and Chinese` group with
  `aria-pressed=true`; the first row shows term, `Listen to <term>`, clue, POS badge,
  `Learned` status and streak pips (`<term>: 2 correct in a row; 2 marks it learned`).
  Row children stay in DOM order word → gloss → status. 2. Click Hide English: every row
  loses `.entry-row__term` and `.audio-button`; the Chinese clue stays; pips switch to the
  generic `Correct answers in a row: 2 of 2`; the global button becomes Show English
  (`aria-pressed=false`). 3. Focus the first row's Reveal English and press Enter: only
  that row shows its term and audio button; press Space on the revealed term
  (`aria-label=Hide English`) to hide it again. 4. Reveal two rows, click Show English
  then Hide English: both per-row reveals are reset. 5. Hide Chinese: the clue disappears
  but the POS badge and English term stay. Reveal/hide Chinese per row, then flip the
  global switch twice: per-row Chinese reveals reset. 6. With English hidden, type the
  clue into search (one row remains), clear it, use the Learned/New/All status filters,
  and confirm status flags still render. 7. Switch the app to 中文: the group label,
  Hide/Show names and En/中文 labels localize. 8. CSS: desktop `.entry-row` keeps three
  columns; `@media (max-width: 700px)` uses two columns with word (col 1, row 1), gloss
  (col 2, row 1, right-aligned) and status (row 2, span both columns, row direction);
  focus-visible styles exist for the switches and reveal controls.
- Expected: the two language switches are independent and keyboard-operable; hidden fields
  reveal/re-hide per entry and reset on the matching global toggle; audio is hidden with
  English; POS stays when Chinese is hidden; search, status filters, flags and streak pips
  keep working; the mobile row order matches the approved `[word+audio][gloss]` /
  `[status+streak]` layout.
- Evidence: `src/App.test.tsx` (`switches English and Chinese visibility independently in
  the FULL LIST`), `src/styles.test.ts` (`swaps gloss and status on phones while desktop
  keeps three columns`, `styles the En / 中文 visibility switches and per-entry reveal
  targets`), QA `qa/frontend/t26-ui.test.tsx` (`[UI-15] …`) and
  `qa/frontend/t26-static.test.ts` (`UI-15 …`); `qa/reports/t26-mobile-full-list-quick-test.md`.

### UI-16 — Library Quick Test: no inline launcher, header button for all three libraries, setup page scope all, start/back/exit, group pages unchanged (R16)
- Type: Vitest/jsdom + source/CSS static checks (no browser). Priority: P0/P1.
- Steps: 1. For `/units`, `/topics`, `/roots`: no `.launcher` and no `Number of questions`
  group on the library page; a `Quick test` link with the library icon sits inside
  `.library-header` after the Library facts list and points to `/quick-test/<bank>`.
  2. Follow it: heading `Quick test · <library>`, back link to the library, a `.launcher`
  from TestLauncher with scope `all`, and only 10 and 20 count choices (no All) in v7; v9 R18
  extends this to 10/20/30/50 (see UI-17); the Start link is
  `/test/<bank>/all/en-zh?count=10` by default. 3. On `/quick-test/topics`, pick
  Spelling, 20 questions and Shuffle off: the Start link is
  `/test/topics/all/spelling?count=20&shuffle=0`; clicking it opens the quiz at
  `Question 1 of 20`, posts a session with `scopeType: library`, `libraryId: topics`,
  `mode: spelling`, `plannedCount: 20`, `shuffle: false`, and the Exit link returns to
  `/topics` (not the setup page). 4. `/units/unit-01` still has its own launcher with
  10/20/All (v9 R18: 10/20/30/All) and Start `/test/units/unit-01/en-zh?count=10`. 5. Source: BankPage imports no
  TestLauncher; App registers three protected `/quick-test/:bank` routes; QuickTestPage
  uses `scopeId="all"` and a `Navigate` fallback; `TestLauncher` still offers All only when
  `scopeId !== 'all'`; new CSS covers the header button and `.quick-test-main`/`.quick-test-head`.
- Expected: whole-library tests are launched from a dedicated setup page for every library
  while group pages keep their existing launchers and counts; back/start/exit behavior is
  intact.
- Evidence: `src/App.test.tsx` (`shows a Quick Test button in every library header and no
  inline launcher`, `sets up a whole-library test on the dedicated quick-test page`,
  `offers 10/20/30/All for group scopes, runs every entry, and offers 10/20/30/50 for whole-library tests`; v9 adds `src/lib/modes.test.ts`),
  `src/accountDefaultMode.test.tsx` (quick-test route uses the account default mode),
  `src/styles.test.ts` (`styles the library Quick Test header button and setup page`), QA
  `qa/frontend/t26-ui.test.tsx` (`[UI-16] …`) and `qa/frontend/t26-static.test.ts`
  (`UI-16 …`); `qa/reports/t26-mobile-full-list-quick-test.md`.

### v7 verification run (t27)
- `pnpm test`: 13 files / 149 tests pass.
- QA-owned suite: `pnpm exec vitest run --config qa/frontend/vitest.config.ts` → 2 files /
  20 tests pass (5 jsdom + 15 source/CSS static).
- `pnpm typecheck` exit 0; `pnpm build` exit 0; `node qa/tools/check-plan.mjs` → 16/16
  requirements, 97 cases, E01–E26, PLAN CHECK PASS; `node qa/tools/check-guards.mjs` → 28
  checks pass; `node qa/tools/reset-test-db.mjs` → RESET PASS (ket_words unchanged).
- No Playwright/Chromium/e2e run, no screenshot regeneration, no `docs/**` or `server/**`
  edits by t26/t27; `ket_words` untouched and `ket_words_test` reset.

## v8 addendum (t30/t31) — Sensory Garden effects layer: sound, particles, haptics and Effects settings (R17) — SUPERSEDED

> **SUPERSEDED (v9, R19): historical verification record only.** FX-01…FX-04 below
> describe the v8 device-local Calm/Standard/Festive intensity selector, the older
> intensity-dependent sound/particle tuning (e.g. 6/14/22 ambient, 7/11/13 full-bloom
> oscillators, 3-layer applause, 2/3/4/6-note results fanfare, pre-v9 counts) and the
> v8 effects-settings contract. v9 removed effects intensity and replaced this with one
> fixed rich profile (R19): current expectations are **FX-05**, **FX-06** and **E30** in
> the v9 addendum, plus the requirements matrix R19. Any Calm/Festive/Standard-intensity
> wording in this section is historical and must not be cited as current behavior.

t30/t31 changed frontend code only. Everything below is verified **without browser
automation** by the QA-owned `qa/frontend/t31-*` Vitest/jsdom + source/CSS static suite:
`t31-effects-core.test.ts` drives the real effect mapper/controller, haptics module and
Web Audio engine with a recording fake `AudioContext`; `t31-effects-ui.test.tsx` renders
the real providers/components/quiz with Web Audio, speech and the Vibration API mocked at
the browser boundary; `t31-effects-static.test.ts` pins imports, defaults, ARIA wiring,
CSS stacking and motion rules. Product tests (`pnpm test`), `pnpm typecheck` and
`pnpm build` remain the regression gate. Real-device behaviour (audio character, iOS/
Android unlock, vibration feel, low-end performance, actual phone rendering) is listed as
a residual check in `qa/reports/t31-sensory-garden.md`; no Playwright/Chromium/e2e run,
no screenshot refresh and no `server/**`/`docs/**` edits.

### FX-01 — SUPERSEDED (v8, historical): Effects settings: device defaults/persistence, accessible EN/中文 account-menu controls, no backend call, unchanged backgroundSound semantics (R17)
- Type: Vitest/jsdom + source static checks (no browser). Priority: P0.
- Steps: 1. Render a `usePreferences()` probe inside `PreferencesProvider` with empty
  storage and no `navigator.vibrate`: intensity `standard`, backgroundSound `true`,
  soundEffects `true` (same value), ambientSound `false`, haptics `false`/
  hapticsSupported `false`; `<html data-effects-intensity="standard">`; after mount
  `ket-words:effects-intensity=standard`, `ket-words:background-sound=1`,
  `ket-words:ambient-sound=0`, `ket-words:haptics=0`. 2. With `navigator.vibrate` stubbed,
  a fresh provider defaults haptics/hapticsSupported to true and stores `1`; toggling off
  stores `0` and survives a remount. 3. Seed `ket-words:theme=light`,
  `ket-words:background-sound=0`, invalid `effects-intensity=loud`,
  `ambient-sound=maybe`, `haptics=sometimes` and an unrelated key: intensity and ambient
  fall back (standard/off), haptics falls back to the capability default (on), the legacy
  background-sound `0` is honored, theme/unrelated keys are untouched; stored
  `calm`/`1`/`0` are honored verbatim. 4. Make `Storage.prototype.getItem/setItem` throw:
  defaults render, toggles still update React state and `<html data-effects-intensity>`,
  nothing throws. 5. Signed-in app → account menu: one `region` named "Effects" with a
  group "Effects intensity" (three `type=button` buttons with `aria-pressed`, Standard
  default), checkboxes Sound effects (checked) / Ambient sound (unchecked) / Haptics
  (checked with vibrate), hints, and the explanation that Sound effects covers feedback
  and game sounds only while pronunciation/Auto-play are separate. Auto-play audio is a
  checkbox outside the region. Focus Calm + Space toggles it; toggling all four updates
  storage, the `<html>` attribute and ambient audio (start with `calm`, then stop when
  Sound effects goes off); `MockApi.calls` is unchanged and no
  `PATCH /api/auth/settings` exists. 6. With stored language `zh`: region 特效, group
  特效强度, buttons 轻柔/标准/节日, checkboxes 音效/环境音/触感反馈 and the
  unsupported-vibration hint; choosing 节日 persists. 7. Source: the five preference
  keys, guarded reads/writes, `soundEffects: backgroundSound`, Standard/off/capability
  defaults, no fetch/API/speech import in preferences/effects modules; the Effects section
  uses only local setters while `updateAutoPlayAudio`/`updateDefaultMode` PATCH handlers
  remain outside; EN and 中文 contain all new keys and no legacy `backgroundLabel`/
  `backgroundAria`.
- Expected: preferences are device-local, default correctly, survive legacy/corrupt
  storage and storage failures; the account menu exposes accessible, localized controls;
  toggling effects never calls the backend and never changes pronunciation/account state.
- Evidence: `qa/frontend/t31-effects-ui.test.tsx` (`R17 Effects preferences (device-local)`,
  `R17 account-menu Effects settings`), `qa/frontend/t31-effects-static.test.ts`
  (`R17 effects preferences are device-local…`, `R17 account-menu Effects controls and
  localization`), product `src/effects.test.tsx` (`Effects settings (account menu,
  device-local)`); `qa/reports/t31-sensory-garden.md`.

### FX-02 — SUPERSEDED (v8, historical): Synthesized sound engine (shared context/master bus/unlock, cue families, ambient loop, fallbacks) and haptics (R17)
- Type: Vitest/jsdom against the real modules with a recording fake Web Audio graph +
  source static checks (no browser). Priority: P0/P1.
- Steps: 1. Stub `AudioContext` with a suspended state: `unlockAudio()` creates exactly
  one context, resumes it once (idempotent second call), and `playUiTick`/
  `playSuccessChime`/`playWrongFeedback`/`playComboArpeggio`/`playFullBloomBell`/
  `playResultsFanfare` all reuse it. Exactly one gain connects to `context.destination`
  (master, initial gain 0.9); every other gain connects to that master. A cue called with
  no prior unlock lazily creates + resumes the context. Marking the context `closed`
  makes the next cue create a new context + master and stop using the old one. 2. Verify
  the synthesized families by oscillator count/frequency/type and gain ramps: UI tick
  740 Hz (soft 560 Hz, low volume, 1 osc); correct chime 3 triangle notes
  880/1174.66/1567.98 staggered; soft correct 2 sine notes at lower volume; wrong
  392→311.13 Hz descending; combo arpeggio 4/6/8 notes at 10/20/40 with Calm < Standard <
  Festive volume; applause 3 bandpass noise layers (one 1.25 s buffer, non-looping,
  start<stop, each layer → master) + 3 sparkle notes and zero timers, plus a no-buffer
  context falling back to the 3 sparkles; full-bloom bell/pad 7/11/13 oscillators for
  Calm/Standard/Festive with octave shimmer and pad; results fanfare 2/3/4/6 notes by
  tier with a closing 3-note chord only for perfect/great and Calm < Festive volume.
  Every oscillator gets a start and a later stop. 3. Ambient: levels 0.022/0.038/0.055;
  start creates a 2 s looping wind buffer → lowpass (420 Hz) → ambient gain (exp ramp to
  the intensity level) → the same master; retune reuses the bed and fades; with fake
  timers there are no oscillators before 5200 ms and exactly two per chirp after; a
  suspended context queues no chirps; `pauseAmbientSound` fades gain to 0.0001, clears
  the timer and keeps state; resuming re-arms the timer/fades to the new level; stop
  fades and stops the source, clears the timer, frees state; `resetAudioSession` closes
  the context and clears everything. 4. Fallbacks: no AudioContext → `unlockAudio` false
  and all cue/ambient functions return `unsupported` without throwing; a throwing
  constructor → `unlockAudio` false and cues/ambient return `failed`; a context whose
  node factories throw → `failed` without throwing. 5. Source: one shared context/master
  bus/unlock implementation, all cue + ambient exports, no `new Audio()`/asset
  extensions/fetch/XHR/speechSynthesis, ambient timer unref, guarded audio-namespace
  calls in the runtime/host. 6. Haptics: without `navigator.vibrate` → `canVibrate`
  false and every `vibrate` returns false; with a stub, exact patterns light 8, correct
  16, wrong [12,36,14], milestone/results [18,40,18,40,30], full-bloom
  [20,50,20,50,28,40,40]; returned arrays are copies; a rejected/`false`/throwing vibrate
  never throws and returns false; a non-function vibrate is unsupported; only
  `haptics.ts` invokes the pattern.
- Expected: one shared, gesture-unlocked master-bus audio engine synthesizes every cue
  family and the opt-in ambient loop, degrades safely everywhere, and haptics are
  capability-detected and failure-proof.
- Evidence: `qa/frontend/t31-effects-core.test.ts` (`R17 sound engine: shared context and
  master bus`, `R17 sound engine: synthesized cue families`, `R17 sound engine: graceful
  fallbacks`, `R17 ambient sound loop`, `R17 haptics feature detection and patterns`),
  `qa/frontend/t31-effects-ui.test.tsx` (`R17 runtime dispatch adapter`),
  `qa/frontend/t31-effects-static.test.ts` (`R17 shared sound engine architecture`),
  product `src/lib/audio.test.ts`; `qa/reports/t31-sensory-garden.md`.

### FX-03 — SUPERSEDED (v8, historical): Effect mapping/queue, particle and ambient DOM accessibility, one-time full-bloom and chart draw (R17)
- Type: Vitest/jsdom + source/CSS static checks (no browser). Priority: P0/P1.
- Steps: 1. For every event type (ui.tick, answer.correct, answer.wrong,
  combo.milestone, garden.full-bloom, results.complete), `mapEffectEvent` returns one plan
  with a sound list ≤2, one haptic and one visual; priorities strictly increasing
  tick 10 < wrong 20 < correct 22 < combo 30 < results 35 < full-bloom 40; hold/cooldown
  tables exist. Sounds off empties only `sounds`; haptics off nulls only `haptic`.
  Calm: correct→correct-soft, no applause at combo, still=true, particle caps (≤4 micro,
  ≤10 celebrations), press visual null. Festive: press visual returns, particles increase
  but stay ≤40 (full-bloom/perfect results exactly 40). Reduced motion: still=true,
  particle caps ≤4/≤8, press null, sound/haptics unchanged even in Festive. Combo tiers
  10/20/30 → 18/26/34 particles and labels; results tiers perfect/great/good/fair/
  keep-going → 34/28/22/16/10 particles; bad accuracy/Infinity fall back. 2. Controller
  with injected clock: duplicate key inside cooldown/hold → null; same key after hold →
  null; new keyed answer immediately accepted; lower-priority tick/wrong inside an
  answer hold → null, accepted after 200 ms; results may supersede a quiet answer but
  full bloom cannot stack on results; a combo rides on its correct answer while results,
  full bloom and a keyless combo are refused during its hold; only a new-keyed same-kind
  celebration may replace its predecessor; reset clears the active window and cooldown;
  `isMomentActive` follows the window. 3. Particle helpers: caps 40/effect, 24/ambient,
  3 simultaneous effects; press cues produce no particles; deterministic layouts; wrong
  particles fall downward; still clusters have zero delay and a smaller radius; ambient
  count 6/14/22, 4 under reduced motion, positions 0–100, kinds firefly/pollen, count 0
  → empty. 4. Runtime dispatch (audio mocked, real haptics + mapper): correct →
  playSuccessChime once, 16 ms pulse, one 8-petal `correct` cue with the bank tone; tick →
  one playUiTick + `light` + a positioned press cue; wrong → playWrongFeedback once +
  wrong haptic + 5 particles; combo → playComboArpeggio(combo, intensity) once +
  playComboApplause once (zero times in Calm); full bloom → playFullBloomBell once +
  long pulse; results → playResultsFanfare(tier, intensity) once; a second key inside
  cooldown is suppressed; hidden tab emits no visual; a throwing audio call or visual
  listener never breaks dispatch or other listeners. 5. SensoryLayer: fixed layer has
  `aria-hidden="true"` + `data-sensory-layer`, empty text, no button/a/input/select/
  textarea/[tabindex]; particles ≤40; press cue at pointer CSS vars with one ring; four
  keyed correct moments keep only 3 effects; each effect removed after its duration
  timer; unmount clears timers and layer; visibilityhidden clears effects + timers, and
  moments resume after visible. 6. AmbientParticles: aria-hidden, no text/interactive,
  counts 6/14/22 from stored intensity, reduced-motion → 4 + `.is-static`, hidden tab →
  `.is-paused`, library tone class. 7. `useFullBloomReveal`: an unseen all-learned group
  fires one full-bloom bell (`standard`) and records `units:<id>` in
  `ket-words:full-bloom-seen`; re-render/not-full bloom/no-op do not replay; corrupt JSON
  recovers; a second unseen group adds one more reveal; when two unseen groups arrive
  together, each group is revealed at most once and no duplicate is stored or replayed
  (the current implementation emits one per group immediately and records both — see the
  report's low-severity note; a serialized implementation would reveal one now and defer
  the other, and the test accepts either). 8. Chart: `.daily-chart__svg.is-drawing` +
  `data-drawing=true` initially, clears after 1300 ms, never returns while mounted;
  initial Calm skips the draw; `pathLength={1}` on the three paths; reduced-motion/Calm
  CSS sets `animation:none`/final dash state. 9. Static CSS: `.sensory-layer` fixed/
  inset 0/overflow hidden/pointer-events none; `.sensory-effect` absolute zero-size
  pointer-events none; particles/core/press absolute; keyframes animate only
  transform/opacity; Home/library relatively positioned + isolated with the ambient
  layer absolute/inset 0/z-index -1/pointer-events none/overflow hidden; .is-paused uses
  animation-play-state paused; .is-static/Calm/reduced-motion make effect, ambient and
  chart animations none; no blur filter on particles; account panel has max-height +
  overflow-y auto.
- Expected: the effect channel produces exactly one priority- and rate-limited moment per
  action; every decorative element is non-interactive, hidden from assistive tech,
  capped, laid out without affecting page geometry, and cleaned up; ambient/full-bloom/
  chart extras are bounded and Calm/reduced-motion safe.
- Evidence: `qa/frontend/t31-effects-core.test.ts` (`R17 pure event → effect mapping`,
  `R17 effect queue: priority and rate limiting`, `R17 particle layout caps`),
  `qa/frontend/t31-effects-ui.test.tsx` (`R17 runtime dispatch adapter`,
  `R17 SensoryLayer DOM and cleanup`, `R17 AmbientParticles`, `R17 one-time full-bloom
  reveal`), `qa/frontend/t31-effects-static.test.ts` (`R17 effect mapping, priority and
  rate limits`, `R17 progress chart and full-bloom revisit safety`, `R17 CSS: decorative
  layers, Calm/Festive, reduced motion`), product `src/lib/effects.test.ts` and
  `src/effects.test.tsx`; `qa/reports/t31-sensory-garden.md`.

### FX-04 — SUPERSEDED (v8, historical): Quiz integration (one cue per action, mute independence, combo/results) and regression of existing behavior (R17)
- Type: Vitest/jsdom + product/QA suites, no browser. Priority: P0.
- Steps: 1. Signed-in `/test/units/unit-01/en-zh?count=10&shuffle=0` with vibrate
  stubbed and auto-play on: answer Q1 correctly → exactly one playSuccessChime, zero
  soft/wrong/combo/full-bloom/results cues, one 16 ms vibrate, one `.sensory-effect--correct`
  (`bank-tone--units`) with 8 petals inside the aria-hidden layer, no delayed replay
  after 280 ms; the word still auto-speaks once. (The press tick is layered separately,
  never a second chime.) 2. Wrong Q1 → one playWrongFeedback, no success, vibrate
  [12,36,14], one `wrong` effect, still "Question 1 of 10" after 300 ms, Next advances to
  Q2 and speech speaks again. 3. With stored `ket-words:background-sound=0`: the toolbar
  "Sound effects" checkbox is unchecked (Auto-play audio still checked); a correct
  answer makes zero play* calls, but haptics (16), the petals and word auto-speech still
  happen. 4. Ten correct answers in a row (Next between questions): 10 success chimes,
  exactly one combo arpeggio `(10, 'standard')`, exactly one applause, zero results
  fanfare; "10 in a row!" ribbon with tier 10 + 14 petals; one `.sensory-effect--combo`
  tier 10 with 18 particles. 5. Product regression suites stay green: `pnpm test`
  (16 files / 195 tests) covers the existing Word Garden, combo, FULL LIST En/中文
  reveal, Quick Test, priority, PREVIOUS/NEXT, feedback card, audio unlock and speech
  cases; the QA frontend suite (5 files / 120 tests) includes the updated t26 UI/static
  contract (v8 rename "Sound effects", complete audio mocks). 6. `pnpm typecheck`,
  `pnpm build`, `node qa/tools/check-plan.mjs`, `node qa/tools/check-guards.mjs` pass;
  no Playwright/e2e invocation; screenshots and `docs/**` unchanged; `ket_words` is never
  touched and `ket_words_test` is reset through the QA tool.
- Expected: each quiz action produces one coherent, rate-limited effect moment; the
  Sound effects switch mutes only feedback/game sound while haptics, visuals and
  pronunciation stay independent; the Word Garden, FULL LIST, Quick Test and quiz flows
  remain green.
- Evidence: `qa/frontend/t31-effects-ui.test.tsx` (`R17 quiz sound/haptic/visual
  integration`), `qa/frontend/t31-effects-static.test.ts` (`R17 app integration`,
  `R17 progress chart and full-bloom revisit safety`), product `src/effects.test.tsx`
  (`Effects in the quiz`, `One-time full-bloom reveal and progress-chart draw`) and
  `src/App.test.tsx`, QA `qa/frontend/t26-ui.test.tsx` / `t26-static.test.ts`;
  `qa/reports/t31-sensory-garden.md`.

### v8 verification run (t31)
- Product `pnpm test`: 16 files / 195 tests pass.
- QA-owned suite: `pnpm exec vitest run --config qa/frontend/vitest.config.ts` → 5 files /
  120 tests pass (42 core + 31 UI + 27 static new for R17; 20 existing t26 tests kept
  green after updating the old "Background sounds" label and audio mocks).
- `pnpm typecheck` exit 0; `pnpm build` exit 0; `node qa/tools/check-plan.mjs` → 17/17
  requirements, 101 cases, E01–E27, PLAN CHECK PASS; `node qa/tools/check-guards.mjs` →
  pass; `node qa/tools/reset-test-db.mjs` → RESET PASS (`ket_words` unchanged).
- No Playwright/Chromium/e2e run, no screenshot regeneration, no `docs/**` or `server/**`
  edits by t30/t31; `ket_words` untouched and `ket_words_test` reset.
- One low-severity, non-blocking defect is recorded in
  `qa/reports/t31-sensory-garden.md` (two groups already full-bloom on arrival each
  mirror their once-only reveal immediately instead of the hook's comment promising
  they wait for a later visit); real-device checks remain manual residuals.

## v9 addendum (t34/t35/t36/t39) — Quick Test 30/50, single rich effects profile, restored sound/particles, Chinese POS badge, female-first voice, guest entry and username-only accounts (R18–R22)

The v9 corrections are verified **without browser automation** by the QA-owned
`qa/frontend/` Vitest/jsdom + source/CSS static suite (updated t26/t31 files plus new
`t36-ui.test.tsx` and `t36-voice.test.ts`), the QA API/DB suite against the real backend
and isolated `ket_words_test` (`sessions-progress.test.mjs`, `priority.test.mjs`,
`guest.test.mjs`, `docs-contract.test.mjs`), and the product Vitest/typecheck/build
gate. The v9 guest migration adds no API route or schema column; the removed effects
intensity leaves no preference key, dataset attribute or CSS branch. No
Playwright/Chromium/e2e run, no screenshot refresh, no `docs/**` edit and no
`ket_words` write; residual real-device checks are listed in
`qa/reports/t36-v9-corrections.md`.

### COUNT-09 — Quick Test 30/50 for libraries and 30 for groups: validation, tiered selection, caps, shuffle and unchanged mistakes (R18)
- Type: API/DB (Node test + real backend + `ket_words_test`). Priority: P0.
- Steps: 1. `POST /api/sessions` library (`units`/`topics`/`roots`): `plannedCount` 10,
   20, 30 and 50 return 201 with `scopeType=library`, `scopeId=all`, `plannedCount` =
   requested, `entryIds` unique, sized exactly 30/50 and inside the library. 2. Library
   invalid counts 5, 0, -1, 21, 25, 40, 51, 1000, "10"/"30"/"50", 10.5, 30.5, `"all"`,
   `null`, missing → 400 VALIDATION_ERROR and no session rows created. 3. Group 30 on
   unit-01 (58) → 30 unique group entries; group 30 on topic-14 (6) and prefixes (19)
   resolves to 6/19 (min cap); group invalid counts 5, 0, 11, 21, 25, 31, 40, 50,
   "10"/"30", 30.5, missing → 400. 4. Priority selection (staged progress rows in the
   test DB): `roots` (104) with 8 New (two zero-seen rows) + 12 Learning + 84 Learned —
   30 = 8 New + 12 Learning + 10 of 84 Learned in source order; 50 = 8 New + 12
   Learning + 30 of 84 Learned; with `shuffle:true` the New tier stays first, Learning
   second, Learned last, and the selection at the 20 tier boundary is identical to
   `shuffle:false`. `unit-01` with 12 New + 18 Learning + 28 Learned — 30 = all 12 New
   + all 18 Learning exactly (deterministic set), `shuffle:true` reorders only inside
   the tiers, and a repeated 30 request selects the same set. 5. Group All/null and
   group 10/20 behavior, shuffle inside tiers, and mistakes re-tests (all active
   mistakes newest-first; shuffle randomizes the whole pool; learned/wrong rules) were
   unchanged at v9; `COUNT-05`, `COUNT-06`, `COUNT-08` remain green. R26 (t50) later
   amends active-mistake membership (learned-but-active rows stay active) and removal
   (two MISTAKES-scoped corrects) while newest-first order and whole-pool shuffle stay
   unchanged. 6. `server/API.md` documents library 10/20/30/50, group 10/20/30/"all"/null,
   min(requested, size) and the mistakes rules as they stood at v9; no stale "10 or 20"
   rule remains.
- Expected: the session API validates and resolves the new 30/50/30 counts from the
  actual request, fills New → Learning → Learned with caps and tier-local shuffle, and
  leaves all other scope/count rules untouched.
- Evidence: `qa/tests/sessions-progress.test.mjs` (`[COUNT-05]`, `[COUNT-06]` extended),
  `qa/tests/priority.test.mjs` (`[COUNT-08]` extended plus `[COUNT-09]`),
  `qa/tests/docs-contract.test.mjs` (`[R18] server/API.md …`);
  `qa/reports/t36-v9-corrections.md`; logs `qa/artifacts/logs/t36-api-*.log`.

### UI-17 — Frontend Quick Test counts: library 10/20/30/50, group 10/20/30/All, URLs/payloads and cross-scope fallback (R18)
- Type: Vitest/jsdom + source static checks (no browser). Priority: P0/P1.
- Steps: 1. Open `/quick-test/{units,topics,roots}`: the launcher count group offers
  10, 20, 30, 50 (no All); default Start href `/test/<bank>/all/en-zh?count=10`.
  2. On `/quick-test/topics`, choose Spelling then 30/50/20: the Start link becomes
   `/test/topics/all/spelling?count=30`, `?count=50`, then `?count=20&shuffle=0`
   after toggling Shuffle off; starting 20 posts `plannedCount: 20`. 3. Launch
   `/test/units/all/spelling?count=30&shuffle=0`, `/test/units/all/en-zh?count=50&shuffle=0`,
   `/test/units/unit-01/en-zh?count=30&shuffle=0`, `/test/units/unit-01/en-zh?count=all&shuffle=0`,
   `/test/topics/topic-14/en-zh?count=30&shuffle=0`: each shows `Question 1 of 30/50/30/58/6`
   and posts exactly one session with `plannedCount` 30/50/30/"all"/30 and the matching
  scope type/id; the mock resolves plannedCount to min(requested, available). 4. The
  group launcher on `/units/unit-01` offers 10/20/30/All; library source uses
  `{ value: 50 … }` only when `scopeId === 'all'` and All only for group scopes.
  5. Cross-scope URLs: `/test/units/all/en-zh?count=all` and
   `/test/units/unit-01/en-zh?count=50` normalize to `plannedCount: 10` and
  `Question 1 of 10` (never send a rejected count). 6. `src/App.test.tsx`,
  `src/lib/modes.ts` (`SESSION_COUNTS` 10/20/30/50, `GROUP_SESSION_COUNTS` 10/20/30,
  `parseSessionCount`), `src/lib/api.ts` (`PlannedCount`) and `src/test/mockApi.ts` are
  aligned; product Vitest stays green.
- Expected: the UI offers and sends the new counts only in their valid scopes and
  degrades invalid cross-scope URLs to 10 before calling the API.
- Evidence: `qa/frontend/t26-ui.test.tsx` (`[UI-16]` updated), `qa/frontend/t36-ui.test.tsx`
  (`R18 Quick Test 30/50 …`), `qa/frontend/t26-static.test.ts` (`UI-16 …` updated),
  product `src/App.test.tsx` (`offers 10/20/30/All for group scopes … 10/20/30/50 …`);
  `qa/reports/t36-v9-corrections.md`.

### FX-05 — Single rich effects profile: intensity removed, particle-free routine answers, restored counts/shapes, fade fix, reduced motion and legacy Garden (R19)
- Type: Vitest/jsdom + source/CSS static checks (no browser). Priority: P0/P1.
- Steps: 1. `mapEffectEvent` with a legacy settings object carrying
   `effectsIntensity:'calm'` equals the plain rich plan; the effects module exports no
   `EFFECTS_INTENSITIES`/`isEffectsIntensity`/`DEFAULT_EFFECTS_INTENSITY`; unknown
   events still throw. 2. Routine `answer.correct` → `['correct']`, `visual:null`,
   haptic `correct`; `answer.wrong` → `['wrong']`, `visual:null`; `ui.tick` → press
   visual with 0 particles and `buildEffectParticles` returns `[]`. 3. Counts:
   combo 10/20/30/40 → 18/26/34/34 particles; full-bloom → 36; results
   100/90/70/50/10 → 34/28/22/16/10; hard caps 40/24/3 remain; shapes are
   petal/leaf/seed/sparkle; sizes/radii/travel/rotation/opacity and 42px press ring
   CSS are present (static CSS checks in the product styles suite and QA focus). 4.
   Reduced motion: milestone visuals `still:true` and clamped ≤8, press visual null,
   sounds and haptics unchanged (still `['correct']`). 5. Preferences: no
   `effects-intensity` key/dataset; stale stored `loud`/`calm`/`festive` is ignored
   (no `<html>` attribute, no rewritten key, counts stay 14/18/36/34); Sound
   effects/Ambient sound/Haptics toggles and storage-throw tolerance stay. 6. Account
   menu: one Effects region with only the three checkboxes (no group/button named
   Effects intensity / Calm / Standard / Festive); the hint text describes one fixed
   rich profile; auto-play audio stays outside; no API call on any toggle. 7. Legacy
   Word Garden `combo-celebration` still renders 14 petals; ambient shows 14 (4
   static reduced); full-bloom one-time reveal and 1100 ms particle fade / 1.6 s combo
   core remain; CSS has no `data-effects-intensity` selectors or calm/festive rules.
- Expected: one fixed rich profile everywhere; no intensity preference/UI/CSS
  remains; routine answers stay visually quiet; milestone counts and legacy effects
  are restored and motion-safe.
- Evidence: `qa/frontend/t31-effects-core.test.ts` (`R17 pure event → effect mapping`,
  `R17 particle layout caps`), `qa/frontend/t31-effects-ui.test.tsx` (`R17 Effects
  preferences`, `R17 runtime dispatch adapter`, `R17 account-menu Effects settings`,
  `R17 quiz sound/haptic/visual integration`, `R17 SensoryLayer DOM and cleanup`,
  `R17 AmbientParticles`), `qa/frontend/t31-effects-static.test.ts` (`R17/R19 …`),
  product `src/effects.test.tsx`, `src/styles.test.ts`, `src/lib/effects.test.ts`;
  `qa/reports/t36-v9-corrections.md`.

### FX-06 — Restored/enriched synthesized sound families, noise layers, ambient loop and fallbacks (R19)
- Type: Vitest/jsdom against the real audio module with the recording fake Web Audio graph + source static checks (no browser). Priority: P0/P1.
- Steps: 1. Shared master: one context/master gain 0.75, unlock/resume, closed-context
   recreation; every cue reuses it. 2. Retained approved cues: correct 329.63/392/493.88
   sine at 0.1; soft-correct 293.66/369.99 quieter; UI tick 246.94/soft 220; wrong
   246.94 → 196 descending. 3. Restored combo arpeggio: triangle notes at volume 0.095
   — tier 10 = 523.25/659.25/783.99/1046.5 (4), tier 20 adds 1318.51/1567.98 (6), tier
   30+ adds 1975.53/2349.32 (8), staggered starts, same volume each note. 4. Applause:
   5 bandpass layers 1700/2300/1300/2900/1100 Hz from one 1.4 s noise buffer, gains
   0.06–0.09 routed to master, no timers, plus sparkle 1046.5/1318.51/1567.98;
   missing buffer/filter nodes fall back to the three high sparkles only. 5. Full bloom:
   13 oscillators (5 bells × base+octave + 3 sine pad) at base 0.08, 2 noise swells
   3200/1400 Hz; results: keep-going 392/440 (2), perfect 6 high notes + 3-note chord
   (9), great 4 + chord (7), fair 2, triangle notes at richer velocity (×1.15), a
   3600 Hz airy layer per tier + 1700 Hz cheer layer for perfect/great; all oscillators
   start and stop later. 6. Ambient: level 0.055, looping 2 s grained wind buffer →
   720 Hz lowpass → gain → master with fade-in, same bed reused on restart, 5200 ms
   chirps only while running/visible, pause fades to 0.0001 and clears timer, resume
   fades to 0.055, stop/reset free state/source and clear timers. 7. Fallbacks: no
   AudioContext → unsupported; broken factories/constructor → failed/false; no throw;
   `resetAudioSession` closes; source has no recorded assets/fetch/speech/mp3 etc.
- Expected: the approved low cues are unchanged, the requested families are restored
  to their higher/richer/noisier character, and every path still degrades safely.
- Evidence: `qa/frontend/t31-effects-core.test.ts` (`R17 sound engine: shared context
  and master bus`, `R17 sound engine: synthesized cue families`, `R17 sound engine:
  graceful fallbacks`, `R17 ambient sound loop`), `qa/frontend/t31-effects-static.test.ts`
  (`R17 shared sound engine architecture`), product `src/lib/audio.test.ts`;
  `qa/reports/t36-v9-corrections.md`.

### UI-18 — FULL LIST Chinese visibility hides/shows the POS/word-type badge with the clue; EN/中文 copy/ARIA; English/status unaffected (R20)
- Type: Vitest/jsdom + source/CSS static checks (no browser). Priority: P0/P1.
- Steps: 1. Default FULL LIST row shows term, audio, clue and POS badge, status
   `Learned` and streak pips. 2. Click the Chinese global switch (EN accessible name
   "Hide Chinese and word type"): the clue and `.pos-badge` disappear from every row;
   the English term/audio, status and streak pips remain; the En switch stays
   `aria-pressed=true`. 3. Per-row reveal ("Reveal Chinese and word type") restores
   BOTH clue and `.pos-badge` on that row only; its hide control removes both again.
   Reveal two rows then flip the global switch twice: all per-row Chinese reveals
   reset and every badge/clue is hidden, then shown again. 4. English behavior stays
   independent (hide English removes term + audio; per-row reveal/re-hide; global
   reset). 5. Search with hidden English still finds clues; Learned/New/All filters,
   status, streak pips stay intact. 6. Switch to 中文: group ARIA
   "显示或隐藏英文和中文（含词性）", buttons 隐藏中文和词性 / 显示中文和词性, reveal
   显示该词条中文和词性; EN copy "Show or hide English and Chinese, including the word
   type" / "Hide Chinese and word type". Source: the badge is gated by
   `{chineseVisible && entry.pos.length > 0 && (` (no unconditional POS render);
   glossary markup keeps the reveal button in the same branch.
- Expected: Chinese visibility controls both the clue and POS badge consistently,
  per-row and globally, without changing English, status, streak, search or filters.
- Evidence: `qa/frontend/t26-ui.test.tsx` (`[UI-15] …` updated), `qa/frontend/t26-static.test.ts`
  (`hides audio with English, hides POS with Chinese …`, i18n copy checks), product
  `src/App.test.tsx` FULL LIST test and `src/i18n/i18n.test.tsx`;
  `qa/reports/t36-v9-corrections.md`.

### VOICE-01 — Female-first English voice selection (en-GB first), male exclusion/fallbacks, async discovery, prime/manual/auto-play, rate 0.85 (R21)
- Type: Vitest/jsdom against the real speech module with a fake SpeechSynthesis/SpeechSynthesisUtterance + source checks (no browser). Priority: P0/P1.
- Steps: 1. `pickEnglishVoice` with [Daniel en-GB, Samantha en-US, Kate en-GB, English
   en-GB] → Kate (female en-GB); with no female en-GB → Samantha (female en-US);
   with no female en-GB/en-US → female en-AU Karen; "Google UK English Female" beats
   "Google UK English Male"; "English Female", Zira, Moira are recognized. 2. For
   each of Daniel, Alex, Fred, David, Mark, George, Guy, Ryan, Christopher, Eric,
   Brian, Roger, Steffan: only that known male + an unknown-gender en-GB + unknown
   en-US → the en-GB unknown voice wins (never the male); male-only lists → null;
   "Male" marker excluded; no English voices → null. 3. Token matching: "Alexa",
   "Daniela" are unknown (not male), and a voiceURI containing "Kate" is female.
   4. `speakWord('apple')` with the female list selects Kate, lang en-GB, rate 0.85,
   cancels once and resumes; a second call cancels again and reuses Kate. 5. With
   only known male voices, `primeSpeech()` speaks one silent (volume 0, rate 1)
   utterance with voice unset and lang en-GB, is idempotent, and `speakWord` keeps
   voice unset with en-GB/rate 0.85. 6. Async: empty `getVoices()` subscribes to
   `voiceschanged`; after the event supplies a female voice, the next speakWord uses
   it. 7. Prime-once and manual/auto-play reuse: silent prime then speakWord keeps
   the same Kate voice; source wiring: AudioUnlock primes on the first gesture
   (pointerdown/touchstart/mousedown/keydown/click), AudioButton calls speakWord
   (disabled when unsupported), QuizPage auto-speaks en-zh only when auto-play is on
   and `canSpeak()`; missing SpeechSynthesis → canSpeak false / prime false /
   speakWord false, throwing engine → false without throwing; no audio assets/fetch;
   the code documents the browser gender-metadata limitation and heuristic lists.
- Expected: a known female English voice is preferred (en-GB first), male voices are
  never explicitly chosen, unknown/male-only/no-English cases fall back as specified,
  and the rest of the speech lifecycle is unchanged.
- Evidence: `qa/frontend/t36-voice.test.ts` (10 tests), product `src/lib/speech.test.ts`,
  `src/App.test.tsx` auto-play and first-gesture tests; `qa/reports/t36-v9-corrections.md`.

### GUEST-01 — Shared guest migration + username-only accounts: row/hash/defaults, idempotency, conflicts, shared data (R22)
- Type: API/DB (Node test + real backend + `ket_words_test` + isolated `ket_words_test_guest_*` scratch DBs). Priority: P0.
- Steps: 1. On the migrated test DB: `schema_migrations` records 003, 004 and 005 once; exactly
   one row has username guest and reserved id `b33293d5-21fc-4a30-927b-a9a2d167e16c`;
   `auto_play_audio=0`, `default_mode='en-zh'`; `password_hash` is bcrypt cost 10 and
   verifies `12345678` (near-miss/other passwords fail); the legacy email column and
   unique key are gone after migration 005.
- 2. Login with identifier guest, GUEST or Guest + 12345678 → 200, same user id, five-key
   User JSON; /me works; wrong password → 401 INVALID_CREDENTIALS and no session.
- 3. Two independent sessions PATCH/read the same settings and one session's correct answer
   is visible in the other and in a third session's `/api/progress`; restore defaults.
- 4. Re-run `pnpm db:migrate` after guest settings change → exit 0 "0 migration(s) applied,
   5 already applied"; row unchanged, 003 still once; restore defaults.
- 5. Register attempts with username guest/Guest → 409 USERNAME_TAKEN, no new user.
- 6. Scratch DBs at 001/002: a pre-existing account with username "Guest" → migrate succeeds,
   records 003, leaves that row untouched and inserts no fixed-id guest row; the reserved id
   (with no guest-named account) → migrate exits non-zero naming 003 and PRIMARY, records no
   003, leaves the existing row unchanged and inserts no guest row. A scratch DB with 003
   recorded under the old checksum → migrate refreshes the checksum and applies 004/005.
   7. A clean 001/002 scratch DB → migrate applies 003, 004 and 005 once each; guest row exact
   + bcrypt valid; changing guest settings and rerunning preserves them and leaves one user.
- Expected: the shared guest is provisioned once and safely, an existing guest-named account
  is left untouched, login is by username with the exact password, sessions share one row,
  fixed-id conflicts fail clearly without overwriting anyone, and migration 005 leaves
  username as the sole account identifier.
- Evidence: `qa/tests/guest.test.mjs` (7 tests), `qa/tests/docs-contract.test.mjs` (`[R22]`),
  `server/migrations/003_guest_account.sql`, `server/migrations/005_remove_email.sql`,
  `server/API.md`.

### GUEST-02 — Login GUEST ENTRY below Sign In (direct login, busy/error, EN/ZH) and username-only forms (R22)
- Type: Vitest/jsdom (real app + MockApi) + source checks; browser regression in v11.
- Steps: 1. Open `/login`: `Sign in` is followed immediately (`nextElementSibling`) by the
   native `GUEST ENTRY` link (real anchor, enabled, no aria-disabled/aria-busy) with the hint
   "Signs in to the shared guest account; guest progress is shared."; username and password
   fields stay empty. 2. Click GUEST ENTRY → home; one `POST /api/auth/login` with exactly
   `{identifier:'guest',password:'12345678'}`; MockApi auto-provisions guest / 12345678;
   logged-in user is `user-guest`; seeded progress is visible on the shared guest row.
   3. Sign out and enter again → same `user-guest` id and shared progress. 4. With language zh:
   link 访客进入, hint 使用共享访客账户登录；访客进度为共享数据。, queued 401 → localized alert,
   no empty-field errors, link re-enabled without aria-busy. 5. Gate the login fetch: clicking
   shows Entering guest… link with aria-disabled/aria-busy and Signing in… disabled; release →
   home as guest. 6. Signed-in normal account ax: home + account panel show the username only.
   7. Register through the form: there is no Email field; username/password-only registration
   lands home; the account menu shows the username; the auth/signed-in component sources
   contain no email reference; LoginPage still holds GUEST_CREDENTIALS.
- Expected: GUEST ENTRY is directly under Sign In, signs in through the normal login flow with
  busy/error/localized states, and accounts are username-only with no email field.
- Evidence: `qa/frontend/t36-ui.test.tsx` (GUEST ENTRY and username-only account tests),
  product `src/App.test.tsx`, `src/test/mockApi.ts`.

### v9 verification run (t36)
- Product `pnpm test`: **16 files / 207 tests pass** on the final rerun. The first
  full run had one transient failure in `src/i18n/i18n.test.tsx` (document title still
  "正在加载你的词库…" instead of "首页"); the file passed alone (14/14) and the full suite
  passed on rerun. Recorded as low observation O1 in the t36 report; not caused by the
  QA edits.
- QA-owned suite: `pnpm exec vitest run --config qa/frontend/vitest.config.ts` → **7
  files / 140 tests pass** (`t26-ui` 5, `t26-static` 15, `t31-effects-core` 43,
  `t31-effects-ui` 31, `t31-effects-static` 28, `t36-ui` 8, `t36-voice` 10).
- API/DB suite against the real backend + `ket_words_test`: `node
  qa/tools/run-api-tests.mjs` → **13 files / 66 tests, 66 pass, 0 fail**, `ket_words`
  unchanged before/after; guest conflict/idempotency scenarios verified on transient
  `ket_words_test_guest*` scratch databases (dropped afterwards).
- `pnpm typecheck` exit 0; `pnpm build` exit 0 (index-CM7_I0q8.css 98.72 kB /
  index-eUtydC9F.js 426.18 kB); `pnpm typecheck:server` exit 0; `pnpm build:server`
  exit 0.
- `node qa/tools/check-plan.mjs` → **22/22 requirements, 109 cases, E01–E33, PLAN
  CHECK PASS**; `node qa/tools/check-guards.mjs` → **GUARDS PASS (28 checks)**;
  `node qa/tools/reset-test-db.mjs` → **RESET PASS** (3 libraries / 76 groups / 2,843
  entries; 003 applied; `ket_words` unchanged; `ket_words_test` ready).
- No Playwright/Chromium/e2e run, no screenshot regeneration, no `docs/**` or
  `server/**` edits by t36; `ket_words` untouched and `ket_words_test` reset. Residual
  real-device checks and the two low observations (O1 product i18n test flake, O2
  library cap not directly observable with seeded data) are listed in
  `qa/reports/t36-v9-corrections.md`.

---

## v10 addendum (t44/t45/t46) — all-libraries topbar Start test, migration 004 and the global Progress ranking (R23–R24)

The v10 features are verified **without browser automation**: API/DB via
`qa/tests/all-libraries.test.mjs` and `qa/tests/ranking.test.mjs` against the real
backend and isolated `ket_words_test`; frontend via
`qa/frontend/t46-libraries-ranking.test.tsx` (Vitest/jsdom + the product MockApi);
plus the product Vitest/typecheck/build gate. No Playwright/Chromium/e2e run, no
screenshot refresh, no `docs/**` or product edits by QA, no commit. Residual real-device
checks (visual placement of the Ranking card in a real browser, actual ranking against a
production-size account list) are noted in `qa/reports/t46-libraries-ranking.md`.

### ALL-01 — All-libraries session scope: 10/20/30/50 from the union, tier fill, catalogue order, tier-local shuffle and validation (R23)
- Type: API/DB (Node test + real backend + `ket_words_test`). Priority: P0.
- Steps: 1. Fresh account: `POST /api/sessions` with `{scopeType:"libraries", mode:"en-zh",
  plannedCount:10|20|30|50, shuffle:false}` returns 201 with Session keys, `scopeType:"libraries"`,
  `libraryId:null`, `groupId:null`, `scopeId:"all"`, `plannedCount` equal to the request,
  unique `entryIds` of that size, all inside the 2,843-entry union and saved in whole-catalogue
  source order (units, then topics, then roots; selection itself is random within the New
  tier, matching the library/group rule). The stored row has `scope_type='libraries'`,
  NULL `library_id`/`group_id`, `planned_count` and `JSON_LENGTH(entry_ids)` = N. The same
  request with `shuffle:true` also returns N unique union entries in a shuffled order
  (selection is random within the New tier); at the staged 10 boundary below the selected
  set is identical and only its order changes. 2. All four modes
  (`en-zh`, `zh-en`, `spelling`, `mixed`) are accepted for the scope; explicit
  `libraryId:null, groupId:null` behaves like absent ids. 3. Staged progress (6 New = 2
  zero-seen rows + 4 with no row, 4 Learning, 2,833 Learned): 10 = all 6 New + all 4
  Learning in source order (exact boundary); 20/30/50 = 6 New + 4 Learning + 10/20/40
  Learned in source order with `shuffle:false`; with `shuffle:true` New stays first,
  Learning second, Learned last, and 10 keeps the same set. A repeated 20 request keeps
  the tier order. 4. Validation: `plannedCount` 5, 0, -1, 21, 25, 40, 51, 1000, 10.5, 30.5,
  "10"/"20"/"30"/"50", "all", null, true, [], {}, missing; non-null `libraryId`
  ("units", "topics", "roots", "", 33 chars, 5, {}, []) and `groupId` ("unit-01", "topic-05",
  "prefixes", "", 101 chars, 5, {}, []); both ids; modes "en", "EN-ZH", "zh", "mixed ",
  "", "listening", 5, null, missing; scopes "all", "libraries ", "unit", "LIBRARIES", "",
  5, null, missing; unknown field `library_id` — all 400 `VALIDATION_ERROR` naming the
  field, and no session row is created. Unauthenticated POST → 401 UNAUTHENTICATED, no
  row. A valid request immediately afterwards creates exactly one session.
- Expected: the all-libraries scope draws from the 2,843-entry union with the same tier
  priority and count rules as a library, stores NULL ids, and rejects every invalid
  payload atomically.
- Evidence: `qa/tests/all-libraries.test.mjs` (`[ALL-01]` two tests), logs
  `qa/artifacts/t46-*`.

### ALL-02 — Migration 004 CHECK constraint and unchanged library/group/mistakes behavior (R23)
- Type: API/DB + direct MySQL constraint checks. Priority: P0.
- Steps: 1. `schema_migrations` records `004_libraries_scope` exactly once with a sha-256
  checksum. 2. `information_schema.CHECK_CONSTRAINTS` (joined to `test_sessions` for
  `chk_sessions_scope_type`) contains `'library'`, `'group'`, `'libraries'` and
  `'mistakes'`; `chk_sessions_scope_columns` still exists and mentions `group_id`.
  3. Raw insert of a throwaway `libraries` session (NULL ids) succeeds; raw insert with
  `scope_type='all'` fails `chk_sessions_scope_type`; updating the valid row to `bogus`
  fails the same CHECK; inserting `libraries` with `group_id='prefixes'` fails
  `chk_sessions_scope_columns`; the throwaway rows are removed. 4. Library 10/20/30/50
  remain scoped to `units` with `scopeId:"all"`; library `all`/null/25/40 are rejected.
  Group 10/20/30/all still work (`prefixes` all = 19, `scopeId:"prefixes"`); group
  50/25/"bogus" are rejected. Mistakes with no active mistakes → 409 NO_MISTAKES; after
  one wrong answer the re-test carries that entry with NULL library/group and
  `scopeId:"mistakes"`.
- Expected: 004 widens only the scope-type CHECK and all pre-existing scopes/counts behave
  exactly as before (at v10; R26 t50 later amends active-mistake membership/removal so
  learned-but-active rows stay active until two MISTAKES-scoped corrects, while the 004
  CHECK, session row shape, optional library filter and newest-first order remain).
- Evidence: `qa/tests/all-libraries.test.mjs` (`[ALL-02]` two tests);
  `qa/tests/data.test.mjs` and `qa/tests/guest.test.mjs` / `qa/tests/default-mode.test.mjs`
  updated for the fourth migration; logs `qa/artifacts/t46-*`.

### ALL-03 — Topbar Start test and all-libraries quiz route / Progress session label (R23)
- Type: Vitest/jsdom (real app + MockApi) (no browser). Priority: P0/P1.
- Steps: 1. Home at `/` for each account `defaultMode` (`en-zh`, `zh-en`, `spelling`,
  `mixed`): the `Primary navigation` region's `Start test` link href is
  `/test/libraries/all/<mode>?count=10`. 2. `/test/libraries/all/en-zh?count=10&shuffle=0`
  renders `Question 1 of 10`, posts exactly one session with body
  `{scopeType:"libraries",mode:"en-zh",plannedCount:10,shuffle:false}` (no `libraryId` or
  `groupId`), creates a `libraries`/`all` session with NULL ids whose 10 entry ids all
  resolve in the generated catalogue, renders the first planned session entry as the first
  question, shows the `All libraries` scope label and the `Exit test and return to Home`
  link to `/`, and never renders `Mistakes re-test`. 3. `/test/libraries/all/spelling?count=20|30|50`
  posts the matching plannedCount with `shuffle:true` and `Question 1 of N`. 4. `count=all`
  and `count=25` fall back to 10; `/test/libraries/unit-01/en-zh` redirects Home and posts
  nothing; a legacy `/test/units/all/en-zh` remains a `library`/`units` session and shows
  no `All libraries` label. 5. `/progress` with one completed `libraries` session and one
  completed session per bank: default All libraries filter lists all; the Units filter
  hides the all-libraries row while keeping All units; the Topics filter hides it while
  keeping All topics; returning to All libraries shows it again; the session label is
  never `Mistakes re-test`.
- Expected: the topbar launches the all-libraries round in the account's default mode,
  the quiz sends the libraries payload and labels/exits correctly, and Progress shows the
  session globally only under the All libraries filter.
- Evidence: `qa/frontend/t46-libraries-ranking.test.tsx` (`[ALL-03]` five tests), product
  `src/App.test.tsx`; logs `qa/artifacts/t46-*`.

### RANK-01 — GET /api/ranking: authentication, counts, order, competition ties, top 10, currentUser, totalUsers, guest/zero-progress accounts and no credentials (R24)
- Type: API/DB (Node test + real backend + `ket_words_test`). Priority: P0.
- Steps: 1. Anonymous GET → 401 UNAUTHENTICATED with no `entries`/`currentUser`/
  `totalUsers`; an invalid cookie → 401; a logged-out real session → 401. 2. Create 13
  accounts and stage 13 (learned, learning) pairs that include tie groups inside and
  outside the top 10 (260/4, 250/3, 240/3, 230/5, 230/5, 230/1, 220/2, 220/2, 210/6,
  210/0, 200/3, 200/3, 190/1). Recompute the expected ranking from MySQL
  (`users LEFT JOIN` aggregated `user_entry_progress`) and compare each caller's whole
  response deep-equal: response keys, 10-entry top 10, `currentUser`, `totalUsers` =
  `COUNT(*) users` = DB-derived total > 10, `topLimit:10`, and row keys exactly
  `rank`, `username`, `learned`, `learning`, `isCurrentUser`. 3. Tie/rank assertions:
  identical counts share a rank, the next distinct count skips a rank (D/E → F, K/L → M),
  ordering is learned DESC then learning DESC and equal-count rows are username-ordered
  (case-insensitive), and only the caller's row is flagged (`isCurrentUser` once inside
  the top 10, none in `entries` when outside). 4. Caller outside the top 10 (M): `entries`
  is the global top 10 with no current row, `currentUser` carries M's rank > 10, counts
  190/1 and `isCurrentUser:true`; tied K/L outside the top 10 both see the shared rank.
  5. Counts equal `GET /api/progress` (`summary.learned`/`summary.learning`) for M
  (190/1) and A (260/4). 6. The shared guest logs in with guest/12345678 and receives its
  own DB-derived row (`currentUser.username:"guest"`, `totalUsers` unchanged). 7. No key
  in the response matches password/hash/private account data, the JSON contains no `@` or fixture
  password, and each row has exactly the five allowed keys. 8. A brand-new account with no
  progress has 0/0 and its DB-derived rank; after staging one zero-seen progress row it
  still reports 0/0 (progress counts it as New). 9. Row counts for users,
  `user_entry_progress`, `test_sessions` and `test_session_answers` are identical before
  and after all ranking GETs.
- Expected: ranking is authenticated, global over every account, competition-ranked with
  the documented order and cutoff, always returns the caller's row and the total, matches
  progress, exposes no credentials, and writes nothing.
- Evidence: `qa/tests/ranking.test.mjs` (`[RANK-01]` three tests), logs
  `qa/artifacts/t46-*`.

### RANK-02 — Progress ranking card states, rank/total, top-10 table, highlight, outside-top-10 row, ties, capitalization, EN/ZH, accessibility, no private account data, bank-filter independence and MockApi (R24)
- Type: Vitest/jsdom (real app + MockApi) + direct MockApi checks (no browser). Priority: P0/P1.
- Steps: 1. Loading: gate `GET /api/ranking`; Progress renders a `region` named `Ranking`
  with a level-2 heading, a `role=status` `aria-live=polite` message `Loading the
  ranking…`, no `Your rank` and no table; releasing the request shows `Your rank`, `5
  learners`, the table, and exactly one ranking call. 2. Error/retry: a 500 for
  `/api/ranking` renders a `role=alert` with `We couldn't load the ranking.` and the
  localized server error, no table/rank; `Try again` recovers to the table with two total
  calls. 3. Populated (Alice 2/1 from live entries; seeds Bob 5/0, Carol 3/1, Dave 2/3;
  Guest 0/0): focus shows `#4 of 5`, Alice, Learned 2 / Learning 1; meta shows `5
  learners`; the table has the caption `Learners ranked by learned and learning words
  across all libraries`, scoped column headers Rank/Learner/Learned/Learning, six rows
  in order Bob #1 5/0, Carol #2 3/1, Dave #3 2/3, Alice #4 2/1, Guest #5 0/0; every row
  has a scoped rowheader; Alice's row alone has `aria-current="true"`, `is-current` and
  the `You` badge; no tfoot; names render as Bob/Carol/Dave/Guest/Alice; the page
  contains no `alice@example.com`, no `guest@guest.com` and no `@`. Clicking the Units
  filter keeps the whole global table and `of 5` and does not refetch. 4. Outside top 10
  (12 seeded learners 50..39/0; Alice and Guest 0/0): focus `#13 of 14`, `14 learners`,
  tbody has exactly 10 rows (Learner01..Learner10; no Learner11, no Alice) with no
  current flag, a tfoot contains `Outside the top 10` and Alice's current row `#13 0 0`
  with `You`, and the whole table has exactly one `aria-current="true"`. Switching to
  中文 shows `排行榜`, `我的排名`, `共 14 人`, `共 14 位学习者`, `未进入前 10 名`, `我`
  and the Chinese caption, and switching back to EN restores `Outside the top 10`
  without refetching. 5. Ties (seeds zoe/amy/ben 4/2, cara 4/1; Alice and Guest 0/0):
  rows are Amy #1, Ben #1, Zoe #1, Cara #4, Alice #5, Guest #5; only Alice is current;
  no tfoot (inside the top 10). 6. Chinese copy in the populated state (seeded via
  `ket-words:language`): region `排行榜`, heading `排行榜`, meta `共 5 位学习者`, focus
  `我的排名`, `共 5 人`, `#4`, Alice, Chinese caption and column headers 排名/学习者/
  已学会/学习中, Alice's row `#4 2 1` with `我`, no English leftovers, no `@`; clicking
  EN re-translates live to `Ranking`/`Your rank`/`5 learners` with one ranking call.
  7. MockApi: ranking includes the caller and guest, ignores a seed for the caller,
  shares ranks, orders ties by username, returns the top 10 plus `currentUser`, totals
  4/14 with the expected ranks (3, 13), follows live progress, and contains no `@`.
  8. MockApi `POST /api/sessions` with `scopeType:"libraries"`: 10/20/30/50 create
  `libraries`/`all` sessions with NULL ids and valid pooled entry ids; non-null
  library/group ids, 25/"all"/null/missing counts, bad mode and bad scope return 400
  VALIDATION_ERROR naming the field and create no session; explicit null ids are
  accepted; shuffle keeps the same 10-entry set in a different order.
- Expected: the Progress card is accessible, localized, privacy-safe, global and
  independent of the bank filter, and the MockApi used by the QA harness mirrors the
  backend's all-libraries and ranking behavior.
- Evidence: `qa/frontend/t46-libraries-ranking.test.tsx` (`[RANK-02]` eight tests),
  product `src/ranking.test.tsx`, logs `qa/artifacts/t46-*`.

### v10 verification run (t46)
- API/DB suite: `node qa/tools/run-api-tests.mjs` → **15 test files / 76 tests, 76 pass,
  0 fail**; `ket_words` unchanged before/after (runner snapshot); targeted run of the new
  and updated files 31/31 pass. `qa/artifacts/t46-api-final.txt`.
- QA frontend suite: `pnpm exec vitest run --config qa/frontend/vitest.config.ts` → **9
  files / 157 tests pass** (`t46-libraries-ranking.test.tsx` 13 tests: `[ALL-03]` ×5,
  `[RANK-02]` ×8). `qa/artifacts/t46-qa-frontend-final.txt`.
- Product `pnpm test`: **18 files / 223 tests pass**; `pnpm typecheck` exit 0; `pnpm build`
  exit 0 (`index-DQfTwQkG.css` 104.25 kB / `index-CReRVEVp.js` 432.22 kB).
- Plan: `node qa/tools/check-plan.mjs` → **24/24 requirements, 114 cases, E01–E35, PLAN
  CHECK PASS**; `node qa/tools/check-guards.mjs` → **GUARDS PASS (28 checks)**.
- The baseline API run before QA's changes was 13 files / 68 tests with 5 stale-expectation
  failures caused by migration 004 (DATA-01, DATA-09, the R18 API.md wording test and two
  GUEST-01 migration-count assertions); those QA-owned tests were updated and now pass.
  No product defect was found. Low observations (MockApi deterministic first-N selection vs
  backend random-within-tier selection; trimmed session mode/scope strings) are recorded in
  `qa/reports/t46-libraries-ranking.md`.
- No Playwright/Chromium/e2e run, no screenshot refresh, no product (`src/**`, `server/**`,
  `README.md`, `docs/**`) edits by QA, no commit; `ket_words` unchanged (runner snapshot).

---

## Review Words (R25) — t50 contract, implemented in t51, verified in t62/t63

**Status: IMPLEMENTED (t51) AND VERIFIED (t62 QA; t63 review PASS).** This section is the
t50 Review Words contract, now implemented in `src/lib/review.ts` / `src/pages/QuizPage.tsx`
/ i18n and the product tests, and independently verified in t62 (QA) and t63 (review PASS)
**without a browser**: product and QA-owned Vitest/jsdom (real app + MockApi), the existing
API suite for the sessionId/no-sessionId accounting, `pnpm typecheck`/`pnpm build`. Final
gates: product 21 files / 246 tests; QA frontend 11 files / 173 tests; API/DB 16 files / 78
tests; docs-contract 6/6; plan 26/26 requirements / 122 cases / E01–E37; guards 28 checks;
client + server typecheck/build passed. Evidence:
`qa/frontend/t62-review-words.test.tsx` (10 tests), `qa/tests/strict-mistakes.test.mjs`,
`qa/reports/t62-review-words-strict-mistakes.md`; no Playwright/Chromium/e2e run and no
screenshot refresh.

### Implemented contract decisions (normative)

1. **Trigger and phase placement.** Review Words is a required follow-up phase **inside the
   same quiz** after every initial planned question of the round has been answered. If at
   least one initial attempt was wrong, the quiz enters Review Words before showing results;
   there is no skip-review control. If the initial round has no wrong answers, the existing
   results flow is unchanged (no review phase, no review labels).
2. **First queue.** The review queue contains every entry whose **initial** attempt was
   wrong, in **initial question order**, each using the **same mode as its initial
   question** — a mixed session keeps each question's assigned mode (including spelling
   questions) and pure spelling stays spelling. Entries answered correctly in the initial
   round are never in the review queue.
3. **Passes and re-queueing.** A review pass is one traversal of the current queue. A
   review answer that is **wrong** is queued again for the **next** pass, after the current
   pass has been traversed (it does not jump ahead of the remaining entries of the current
   pass). A review answer that is **correct** is not queued again. Review continues through
   successive passes until a pass has no wrong answers; a word therefore reappears until it
   is answered correctly. Each queued entry appears once per pass. The first pass uses
   initial question order; each later pass contains exactly the entries answered wrong in
   the previous pass. A pass with no wrong answers ends the phase.
4. **Official result vs review.** The initial round remains the official test result:
   score, accuracy, the missed / "Worth another look" list and completion are based only on
   the initial questions. Review attempts are never counted as additional official test
   questions, score or accuracy, and the missed list stays the initially missed entries.
   The results view must acknowledge the review phase when one occurred (for example a
   reviewed/cleared state or summary); the exact copy and state design is left to
   implementation. When no review phase occurred, the existing results view is unchanged.
5. **Answer API accounting.** Initial answers continue to be submitted to the existing
   `POST /api/answers` **with** `sessionId` (existing behavior). Review attempts use the
   existing `POST /api/answers` **without** `sessionId`. Review therefore updates progress,
   LEARNED state and daily/mode stats under the existing answer rules. Under R26 (t50), a
   wrong review answer (any scope, including unscoped) activates/reactivates the mistake
   and resets the mistakes-only streak to 0, while a correct review answer is unscoped (no
   `sessionId`) and neither increments nor clears that streak — it cannot resolve an
   active mistake even when it marks the entry globally LEARNED. Review does not change
   the initial session's `test_sessions.answered_count` / `correct_count` or
   `test_session_answers` rows, does not complete or alter the initial test session, and
   creates no extra session. No server, schema or API change is in scope for Review Words
   and no migration is expected for R25.
6. **Labels and accessibility.** Review questions must be clearly labelled in English
   (`Review Words`) and Chinese (`复习单词` or an approved equivalent), with accessible
   announcements (for example a live region / status announcement on entering review, on a
   wrong answer being re-queued and when review is cleared / results acknowledge review).
   The label and announcements are localized and re-translated live when the language
   switches; vocabulary content remains API data.
7. **Scopes and modes.** The contract covers every quiz scope — library, group,
   all-libraries and mistakes re-test — and every mode — en-zh, zh-en, spelling and mixed
   (including each per-question mixed assignment and spelling).
8. **Existing quiz behavior.** PREVIOUS/NEXT, OK, auto-advance, combo, audio/sound effects,
   the learned badge and guest behavior remain coherent during review. Fresh options are
   regenerated for every review appearance in multiple-choice modes (no reused option order
   or selection from an earlier appearance).
9. **Out of scope / verification.** No server/API/schema change, no migration, no
   Playwright/browser automation/e2e and no screenshot refresh. The feature was implemented
   in t51 and these cases are verified in t62 (QA) and t63 (review PASS) via product + QA
   Vitest/jsdom and the existing API suite (final gates and evidence in the verification
   run below).

### REVIEW-01 — Trigger after the initial round, first queue, mode fidelity and all scopes/modes (R25)
- Type: Vitest/jsdom (real app + MockApi) + source checks; session start through the existing API contract. Priority: P0. **Status: IMPLEMENTED (t51/t60/t61) AND VERIFIED (t62 QA; t63 review PASS).**
- Steps: 1. For every scope (library, group, all-libraries, mistakes re-test) and every
  mode (en-zh, zh-en, spelling, mixed), answer all initial planned questions correctly:
  results appear directly and no `Review Words` phase/label/queue is shown (existing
  results flow unchanged). 2. Repeat each scope/mode with at least one initial wrong
  answer (mixed includes at least one spelling-assigned question): the review phase starts
  only after the last initial planned question is answered, never while initial questions
  remain; it appears before results and cannot be skipped to results. 3. The first review
  queue equals the initially wrong entry ids in initial question order; entries answered
  correctly initially are absent. 4. Every review question uses the mode of that entry's
  initial question: en-zh/zh-en show the corresponding multiple-choice prompt, spelling
  shows the spelling input, and mixed keeps each entry's assigned mode (including spelling
  entries). 5. Initial round counters/progress are not mixed with review progress in the
  UI.
- Expected: review is entered exactly when the initial round has at least one wrong answer
  and all initial questions are answered, with the first queue and per-entry modes exactly
  as defined above for all scopes and modes.
- Evidence: t51 implementation (`src/lib/review.ts`, `src/pages/QuizPage.tsx`,
  `src/reviewWords.test.tsx`); t62 QA `qa/frontend/t62-review-words.test.tsx`
  (`[REVIEW-01]` ×4); t63 review PASS; `qa/reports/t62-review-words-strict-mistakes.md`;
  no Playwright.

### REVIEW-02 — Re-queue loop, pass order, termination and fresh options (R25)
- Type: Vitest/jsdom (real app + MockApi) + source checks. Priority: P0. **Status: IMPLEMENTED (t51/t60/t61) AND VERIFIED (t62 QA; t63 review PASS).**
- Steps: 1. On a first pass with several entries, answer one entry wrong and the rest
  correct: the wrong entry is not repeated immediately before the remaining current-pass
  entries; after the pass ends, the next pass contains exactly that entry. 2. Answer that
  entry wrong again in the next pass: it reappears in the following pass; continue until
  it is answered correctly; after a pass with no wrong answers review ends and results
  (with the review acknowledgment) appear. 3. Across passes with mixed correct/wrong
  answers: correct review answers never reappear; wrong ones reappear only in the next
  pass; no entry appears twice in one pass; each pass contains exactly the previous pass's
  wrong entries. 4. A single-entry queue keeps repeating on wrong answers and terminates
  as soon as it is answered correctly; a pass with no wrong answers ends immediately (no
  empty extra pass). 5. Each review appearance in a multiple-choice mode (en-zh, zh-en,
  including mixed multiple-choice entries) regenerates fresh options (the option
  order/selection is not reused from an earlier appearance and the answer area remounts as
  for a new question); spelling review shows a fresh empty input as for a new question. 6.
  No duplicate submissions or double-advance at pass boundaries.
- Expected: the queue behaves as successive passes of exactly the entries still wrong,
  never loses or duplicates an entry within a pass, terminates on a clean pass, and each
  multiple-choice appearance gets fresh options.
- Evidence: t51 implementation + product `src/reviewWords.test.tsx` (re-queue loop);
  t62 QA `qa/frontend/t62-review-words.test.tsx` (`[REVIEW-02]`); t63 review PASS;
  `qa/reports/t62-review-words-strict-mistakes.md`; no Playwright.

### REVIEW-03 — Official initial result vs review attempts; sessionId and API accounting (R25)
- Type: Vitest/jsdom + existing answer/session API (real backend + `ket_words_test` for the accounting checks); no new server behavior. Priority: P0. **Status: IMPLEMENTED (t51/t60/t61) AND VERIFIED (t62 QA; t63 review PASS).**
- Steps: 1. Initial answers: every initial answer request carries `sessionId`; the initial
  session's answer rows/counters update as today. Start a round with at least one wrong
  initial answer. 2. Review answers: every review request to the existing
  `POST /api/answers` omits `sessionId` (the key is absent/undefined); review creates no
  new session and the existing endpoint accepts the review answers. 3. After the initial
  round and after every review pass: `test_sessions.answered_count`/`correct_count` and
  `test_session_answers` remain exactly the initial-round values (one row per initial
  answered entry; no review rows), and the initial session is neither completed nor
  altered by review. 4. Progress/stats: review updates `user_entry_progress` (including
  `correctStreak`/LEARNED under the existing two-consecutive-correct rule), daily stats and
  mode stats under the existing answer rules; a review correct can mark an entry LEARNED
  and a review wrong resets it and reactivates the mistake. For `user_mistakes` under R26:
  a wrong review answer (unscoped) activates/reactivates the mistake and resets the
  mistakes-only streak to 0, while a correct review answer (no `sessionId`) neither
  increments nor clears the mistakes-only streak and never resolves an active mistake,
  even when it makes the entry globally LEARNED. 5. Results: official score and
  accuracy equal initial correct answers / initial planned questions; the missed /
  "Worth another look" list contains the initially missed entries only; review attempts do
  not change the official score, accuracy, missed list, question count or completion; the
  results view acknowledges the review phase when it occurred (e.g. reviewed/cleared
  state) without counting review attempts as official test questions; with no initial
  wrong answers the results view is unchanged. 6. Contract guard: no new API endpoint,
  request field, response field, schema column/table or migration is introduced; the
  implementation relies only on the existing answer API with/without `sessionId`.
- Expected: initial round accounting is untouched by review, review answers use no
  sessionId and update only the existing progress/mistakes/daily/mode paths, the official
  result is initial-only, and the results view acknowledges review without inflating
  official counts.
- Evidence: t51 implementation + product `src/reviewWords.test.tsx`; t62 QA
  `qa/frontend/t62-review-words.test.tsx` (`[REVIEW-03]`) and API/DB suite
  (`qa/tests/strict-mistakes.test.mjs`, 16 files / 78 tests); t63 review PASS;
  `qa/reports/t62-review-words-strict-mistakes.md`; no Playwright.

### REVIEW-04 — EN/中文 labels, accessible announcements and results acknowledgment (R25)
- Type: Vitest/jsdom (real app + MockApi) + source checks. Priority: P0/P1. **Status: IMPLEMENTED (t51/t60/t61) AND VERIFIED (t62 QA; t63 review PASS).**
- Steps: 1. English: every review question (all passes, all scopes/modes) displays the
  review phase label `Review Words`, visually and programmatically distinguishable from
  the initial round; if a review counter/pass indicator is shown it is review-specific and
  never implies review attempts are official test questions (exact copy design is left to
  implementation). 2. Chinese: the review label is `复习单词` or an approved equivalent;
  switching EN/中文 live re-translates the review label, phase announcement, re-queue and
  cleared state and the results review acknowledgment; vocabulary content remains as
  served by the API. 3. Accessibility: entering the review phase is announced through an
  accessible live region / status (or equivalent), a wrong review answer being re-queued
  is announced, and review cleared / the results acknowledgment is announced; the review
  label is associated with the question (heading/aria, not color-only); existing
  correct/wrong feedback and OK/NEXT accessible names stay intact. 4. Results
  acknowledgment: present when a review phase occurred and clearly separated from the
  official score/accuracy/missed list; absent when no initial wrong answers occurred.
  5. The review label appears for every scope (library, group, all-libraries, mistakes
  re-test) and mode (en-zh, zh-en, spelling, mixed); mixed review shows the mode-specific
  prompt under the review label.
- Expected: review is clearly and accessibly labelled in both languages, announcements
  cover phase start, re-queue and cleared/results states, and the results view
  acknowledges review without presenting it as extra official questions.
- Evidence: t51 i18n/ARIA implementation + product `src/reviewWords.test.tsx`; t62 QA
  `qa/frontend/t62-review-words.test.tsx` (`[REVIEW-04]`); t63 review PASS;
  `qa/reports/t62-review-words-strict-mistakes.md`; no Playwright.

### REVIEW-05 — Existing navigation, feedback, combo, audio/sound effects, learned badge and guest coherence (R25)
- Type: Vitest/jsdom (real app + MockApi; audio/speech mocked at the browser boundary where
  needed) + source checks. Priority: P0/P1. **Status: IMPLEMENTED (t51/t60/t61) AND VERIFIED (t62 QA; t63 review PASS).**
- Steps: 1. PREVIOUS/NEXT on review questions: NEXT is disabled until the current review
  question is answered and PREVIOUS is disabled at the first review question (existing
  boundary rules); results cannot be reached while the review queue is unresolved; the
  initial round's official answers cannot be changed or re-submitted from review
  navigation; revisiting an answered review question shows its recorded feedback
  read-only without another POST, a new re-queue or a re-armed auto-advance timer. 2. OK
  and auto-advance: a correct review answer shows success feedback and auto-advances after
  the existing delay; a wrong review answer shows the error sign and correct answer and
  waits for OK or NEXT (no auto-advance); timers do not double-advance at pass boundaries
  or into results. 3. Combo: consecutive correct review answers increment/reset the combo
  under the existing rules; a wrong review answer resets it; revisits, language switches
  and pass transitions neither double-count nor retrigger celebrations. 4. Audio and sound
  effects: en-zh review auto-play obeys the user's autoPlayAudio setting; manual word
  audio stays available; feedback sounds follow the existing sound preferences/profile
  without duplicate cues at phase or pass transitions; reduced-motion behavior is intact.
  5. Learned badge: review answers update the server progress used by the learned/learning
  badge (LEARNED after the existing consecutive-correct rule; wrong resets it), and the
  initial-round UI state is not corrupted. 6. Guest: review works for the shared guest
  account with the same accounting and no private-account data shown; spelling review
  accepts input and follows the existing submit/feedback/OK/auto-advance flow; mixed review
  keeps each question's mode; library, group, all-libraries and mistakes re-test scopes all
  behave the same for review mechanics.
- Expected: review integrates into the existing quiz interactions without bypassing the
  required phase, duplicating submissions, double-advancing or breaking combo, audio,
  learned-badge or guest behavior, and fresh multiple-choice options are regenerated per
  review appearance.
- Evidence: t51 implementation + product `src/reviewWords.test.tsx`; t62 QA
  `qa/frontend/t62-review-words.test.tsx` (`[REVIEW-05]` ×3); t63 review PASS;
  `qa/reports/t62-review-words-strict-mistakes.md`; no Playwright.

### Review Words verification run (t51 implementation; t62 QA; t63 review)

- **Implemented in t51** under `src/**` only: `src/lib/review.ts`, `src/pages/QuizPage.tsx`,
  i18n and product tests (`src/reviewWords.test.tsx` 10 tests, `src/lib/review.test.ts`).
  No server/API/schema change or migration for Review Words.
- **Verified in t62 (QA) and t63 (review PASS) without a browser**: QA frontend
  `qa/frontend/t62-review-words.test.tsx` (10 tests: REVIEW-01 ×4, REVIEW-02 ×1,
  REVIEW-03 ×1, REVIEW-04 ×1, REVIEW-05 ×3) plus product `pnpm test` and the existing
  API/DB suite. Final gates: product **21 files / 246 tests**; QA frontend **11 files / 173
  tests**; API/DB **16 files / 78 tests**; docs-contract **6/6**; plan **26/26
  requirements / 122 cases / E01–E37**; guards **28 checks**; `pnpm typecheck`,
  `pnpm typecheck:server` and `pnpm build` passed; `git diff --check` passed.
- t63 review verdict: **PASS**, 0 blocker/high product defects. No Playwright/Chromium/e2e
  run and no screenshot refresh. Evidence:
  `qa/reports/t62-review-words-strict-mistakes.md`; logs `qa/artifacts/t62-*`.
- Scope guard: Review Words changes no server/API/schema or migration; REVIEW-03's
  request-body assertions prove initial answers carry `sessionId` and review answers do
  not.

---

## Strict MISTAKES-only mistake removal (R26) — t50 contract, implemented in t60/t61, verified in t62/t63

**Status: IMPLEMENTED (t60 backend + migration 006; t61 frontend mocks/UI/copy/product
tests) AND VERIFIED (t62 QA; t63 review PASS).** This section is the t50 strict
MISTAKES-only contract, now implemented (server migration `006_mistakes_streak.sql` with
internal `user_mistakes.mistakes_correct_streak INT UNSIGNED NOT NULL DEFAULT 0`;
answer/mistakes/session/progress internals; MockApi/UI/copy) and independently verified in
t62/t63 **without a browser**: API/DB tests against the real backend + isolated
`ket_words_test` (including scratch 005→006/fresh migration DBs), QA/product Vitest/jsdom
for read surfaces/UI, `pnpm typecheck`/`pnpm build`. Final gates: product 21 files / 246
tests; QA frontend 11 files / 173 tests; API/DB 16 files / 78 tests; docs-contract 6/6;
plan 26/26 requirements / 122 cases / E01–E37; guards 28 checks; client + server
typecheck/build passed. Evidence: `qa/tests/strict-mistakes.test.mjs` (4 tests),
`qa/frontend/t62-strict-mistakes.test.tsx` (6 tests),
`qa/reports/t62-review-words-strict-mistakes.md`; no Playwright/Chromium/e2e run and no
screenshot refresh.

### Implemented contract decisions (normative)

1. **Separate mistakes-only streak.** A persistent **mistakes-only consecutive-correct
   streak** is stored per `(user_id, entry_id)` on `user_mistakes`, completely independent
   of the global `user_entry_progress.correct_streak` / `learned`. It defaults to 0 for
   every existing and new row. It is internal only and is never added to any request or
   response; existing JSON key sets stay unchanged.
2. **LEARNED no longer removes a mistake.** Active mistakes remain active (`active=1`)
   even when the entry is globally LEARNED (`user_entry_progress.learned=1`). A word that
   is already globally LEARNED — whether learned before the wrong answer or learned again
   by subsequent correct answers — still needs **two fresh consecutive MISTAKES-scoped
   correct answers** before it leaves the active mistakes list.
3. **Increment and resolution.** A correct answer increments the mistakes-only streak
   **only** when it belongs to a valid **active MISTAKES-scoped session** for that caller
   (`sessionId` refers to an existing `test_sessions` row owned by the caller with
   `scope_type='mistakes'` and `status='active'`, and the entry is in the session's planned
   entries under existing validation) and the entry has an active mistake row:
   - first consecutive MISTAKES-scoped correct: streak 1, entry stays active
     (`active=1`, `resolved_at` NULL, `mistakeActive:true`); global progress/LEARNED
     updates normally;
   - second consecutive MISTAKES-scoped correct: entry is **resolved** (`active=0`,
     `resolved_at` set, `mistakeActive:false`) regardless of whether it is globally
     LEARNED. A resolved entry stays resolved through later correct answers; a later wrong
     answer reactivates it with a freshly reset streak 0.
   Correct answers for an entry without an active mistake row never create a mistake row,
   never increment the streak and never resolve anything.
4. **Wrong answer anywhere activates/reactivates and resets.** A wrong answer in **any
   scope** — library, group, all-libraries, mistakes, or unscoped answers without
   `sessionId` (including Review Words attempts) — creates or reactivates the active
   mistake (`active=1`, `resolved_at` cleared, `mistake_count` incremented) and resets the
   mistakes-only streak to **0**. It also resets the global streak/LEARNED as before
   (R8 unchanged).
5. **Correct answers outside MISTAKES are inert for this streak.** Correct answers in
   Unit/Topic/Roots & Affixes sessions, all-libraries sessions, or unscoped answers (no
   `sessionId`, including Review Words attempts) **neither increment nor clear** the
   mistakes-only streak, even when they mark the entry globally LEARNED; they never
   resolve an active mistake. If the streak was 1, such a correct answer leaves it at 1
   (so a later MISTAKES-scoped correct can still resolve). Only a wrong answer resets it
   (to 0) or a MISTAKES-scoped correct increments it.
6. **Read surfaces and status semantics.**
   - `GET /api/mistakes` returns every active row regardless of global learned, with the
     entry's real `progress.learned` / `progress.correctStreak` and the existing Mistake
     JSON keys.
   - `GET /api/progress` `summary.activeMistakes` counts all active rows, including
     learned-but-active ones.
   - `POST /api/sessions` with `scopeType="mistakes"` selects **all** active mistakes,
     including learned-but-active rows (existing newest-first order and optional
     `libraryId` filter unchanged; `plannedCount` = active count; `409 NO_MISTAKES` only
     when there are no active rows, never merely because all active rows are globally
     learned). Because a session's planned `entryIds` are fixed at start and unique, a
     second MISTAKES-scoped correct for the same entry normally requires starting another
     active MISTAKES-scoped session (or continuing within an already planned multi-step
     flow where the entry is still planned); the implementation must not add an
     unplanned/duplicate entry path.
   - `POST /api/answers` `mistakeActive` reflects the DB `active` status for that entry
     after the answer — `true` while the row is active, including when the entry is
     globally LEARNED; `false` after resolution or when no active row exists. It is no
     longer computed as `active && !learned`. Response keys stay exactly
     `{correct, correctAnswer, entryId, mistakeActive, mode, progress}`; no
     `mistakeStreak` or other field is added.
7. **Migration 006.** A new idempotent, additive migration `server/migrations/006_*.sql`
   adds the internal integer mistakes-only streak column to `user_mistakes` with
   `NOT NULL DEFAULT 0` (existing rows become 0; exact column name is finalized by the
   implementation and documented). It is guarded (for example via
   `information_schema.COLUMNS`) so hand-running the SQL again or rerunning
   `pnpm db:migrate` is a no-op; it is recorded once in `schema_migrations` with a
   checksum; a fresh database applies 001–006 and records 006 once; a database already at
   005 applies only 006 and changes no existing row values beyond the new column default;
   no other table, column, row, API field or endpoint is added or changed, and no
   migration from global progress data is performed (all existing mistake rows start at
   0).
8. **Verification scope.** Verified in t62 (QA) and t63 (review PASS): API/DB tests against
   the real backend + isolated `ket_words_test` (including scratch 001–005→006
   upgrade/rerun checks), QA-owned and product Vitest/jsdom for the existing read
   surfaces/UI, `pnpm typecheck`/`pnpm typecheck:server`/`pnpm build`. No
   Playwright/browser automation/e2e and no screenshot refresh. t65 updated
   `qa/lib/verify.mjs` / `qa/tools/smoke.mjs` so learned-but-active rows are a valid state
   and committed the concurrent-resolution regression (see the verification run below).

### MISTAKE-06 — Migration 006: separate mistakes-only streak column, defaults, upgrade/idempotency and no API surface change (R26)
- Type: API/DB + MySQL schema/migration checks (scratch DBs). Priority: P0. **Status: IMPLEMENTED (t51/t60/t61) AND VERIFIED (t62 QA; t63 review PASS).**
- Steps: 1. On an isolated scratch database built at 001–005 (or a reset
  `ket_words_test`), seed at least one active and one resolved `user_mistakes` row, then
  run the migration runner: `schema_migrations` records `006_*` exactly once with a
  sha-256 checksum; `user_mistakes` has the new internal integer streak column,
  `NOT NULL`, default 0; the pre-existing active/resolved rows have streak 0; no other
  table, column or row value changed. 2. A fresh database applies 001–006 in order and
  records 006 once; a 005 database applies only 006 (001–005 are skipped) and leaves all
  data unchanged apart from the new column default. 3. Hand-run the 006 SQL again and
  rerun `pnpm db:migrate`: both are no-ops (one column, same default, recorded once, 0
  migrations applied, data unchanged), proving the idempotency guard. 4. Existing
  `user_mistakes` rows get streak 0 and nothing is backfilled from global
  `user_entry_progress.correct_streak`/`learned` (an entry with global learned=1 and
  streak … starts this streak at 0). 5. No new request/response field or endpoint: the
  existing User, Mistake, Progress, answer-result and Session JSON key sets are unchanged
  and no new route is registered. 6. Re-run the migration after the strict semantics have
  written nonzero streaks: existing streak values are preserved (the migration does not
  reset them on a no-op rerun).
- Expected: 006 adds exactly one internal column with default 0, is fully idempotent and
  upgrade-safe from 005/fresh, preserves existing data/streaks, and introduces no API or
  response change.
- Evidence: t60 migration `006_mistakes_streak.sql`; t62 QA
  `qa/tests/strict-mistakes.test.mjs` (`[MISTAKE-06]`; scratch
  `ket_words_test_m6fresh` / `ket_words_test_m6upgrade` dropped afterwards); t63 review
  PASS; `qa/reports/t62-review-words-strict-mistakes.md`; no Playwright.

### MISTAKE-07 — Strict MISTAKES-only streak semantics across scopes: two fresh MISTAKES-scoped corrects, global learned independence, wrong resets, other-scope inertness (R26)
- Type: API/DB (real backend + `ket_words_test`). Priority: P0. **Status: IMPLEMENTED (t51/t60/t61) AND VERIFIED (t62 QA; t63 review PASS).**
- Steps: 1. **Wrong anywhere activates/reactivates and resets.** For a fresh user, answer
  A wrongly in each of: an active library session, group session, all-libraries session,
  mistakes session (where A is planned), and unscoped (no `sessionId`, including a Review
  Words-style review attempt); repeat on a resolved A. Each wrong answer yields
  `user_mistakes.active=1`, `resolved_at` NULL, `mistake_count` incremented, mistakes-only
  streak 0, global correctStreak 0/learned false. 2. **Global LEARNED does not resolve.**
  (a) Wrong A (unscoped) → active=1, streak 0. Answer A correctly twice unscoped or in
  library/group/all-libraries sessions → global learned=1, but `user_mistakes.active`
  stays 1, `resolved_at` NULL, streak stays 0. (b) Make B globally LEARNED first (two
  corrects in any scope) with no mistake row; then answer B wrongly → active=1, streak 0,
  global learned=false; answer B correctly twice outside MISTAKES (e.g. unscoped or in a
  library session) → global learned=1 again, active still 1, streak still 0. Both still
  require two fresh MISTAKES-scoped corrects. 3. **Only active MISTAKES-scoped corrects
  increment/resolve.** Start an active `POST /api/sessions {scopeType:"mistakes",
  plannedCount:"all", mode}` session whose `entryIds` include A; answer A correctly with
  that `sessionId` → streak 1, active stays 1, `resolved_at` NULL, `mistakeActive:true`,
  global progress/LEARNED update as normal. Start another active mistakes session (the
  entry is still active) and answer A correctly with that `sessionId` → streak 2, A is
  resolved (`active=0`, `resolved_at` set, `mistakeActive:false`), `GET /api/mistakes`
  excludes it and `summary.activeMistakes` decrements, regardless of global learned. 4.
  **Interleavings.** MISTAKES correct (streak 1) → correct in a library/group/
  all-libraries/unscoped answer → streak remains 1 and active remains 1; a subsequent
  MISTAKES correct resolves (streak 2). MISTAKES correct (streak 1) → wrong in any scope
  (library/unscoped/etc.) → active=1 and streak resets to 0; two fresh consecutive
  MISTAKES corrects are again required. MISTAKES correct → wrong in MISTAKES → reset 0.
  5. **Inert corrects never create/resolve.** Correct answers for an entry with no
  `user_mistakes` row (or only a resolved inactive row) do not create a row, do not
  increment and do not resolve; a correct answer with a completed/invalid mistakes
  session is rejected by existing session validation (409 `SESSION_NOT_ACTIVE` etc.) and
  changes no streak; correct answers with a non-MISTAKES `sessionId` or no `sessionId`
  never increment/clear. 6. **Global LEARNED unchanged.** Global `learned` still equals
  global `correctStreak >= 2` (R8); wrong resets both the global and mistakes-only
  streaks; a resolved mistake can coexist with global learned=true/false independently.
- Expected: the strict rule holds for every scope/interleaving — active mistakes persist
  across global LEARNED, only two consecutive corrects inside active MISTAKES-scoped
  sessions resolve an entry, wrong answers anywhere activate/reactivate and reset the
  streak to 0, and all other correct answers are inert for this streak.
- Evidence: t60 backend implementation; t61 MockApi/UI; t62 QA
  `qa/tests/strict-mistakes.test.mjs` (`[MISTAKE-07]` ×2, including the two-simultaneous-
  MISTAKES-corrects concurrency regression) and `qa/frontend/t62-strict-mistakes.test.tsx`
  (`[MISTAKE-07]` ×2); t63 review PASS; `qa/reports/t62-review-words-strict-mistakes.md`;
  no Playwright.

### MISTAKE-08 — Read surfaces, session selection, `mistakeActive` status and existing UI coherence (R26)
- Type: API/DB + Vitest/jsdom (real app + MockApi/existing responses). Priority: P0/P1. **Status: IMPLEMENTED (t51/t60/t61) AND VERIFIED (t62 QA; t63 review PASS).**
- Steps: 1. **`GET /api/mistakes`:** seed A active-and-globally-LEARNED (wrong then two
  corrects outside MISTAKES, or learned before wrong then re-learned). The response
  includes A with the existing Mistake keys `{entryId, mistakeCount, firstMistakenAt,
  lastMistakenAt, entry, progress}` and real `progress.learned=true`,
  `progress.correctStreak>=2`; no entry is filtered out because of learned. No new keys.
  2. **`GET /api/progress`:** `summary.activeMistakes` counts A (learned-but-active)
  together with other active rows; it decrements only when A is resolved by its second
  consecutive MISTAKES-scoped correct; the progress payload key sets stay unchanged. 3.
  **MISTAKES session selection:** `POST /api/sessions {scopeType:"mistakes",
  plannedCount:"all", mode}` includes A in `entryIds` alongside all active rows in the
  existing newest-first order; `plannedCount` equals the active count; an optional
  `libraryId` filter still includes learned-but-active rows in that library; a user whose
  only active mistake is learned-but-active gets 201, not 409 `NO_MISTAKES`; 409/empty
  state only when no active rows exist. 4. **`POST /api/answers` `mistakeActive`:**
  returns true for A while active regardless of global learned (wrong anywhere, a first
  MISTAKES-scoped correct, or a correct answer in another scope when A is already
  learned); false after the second consecutive MISTAKES-scoped correct; false for an
  entry with no active mistake row; true after a wrong answer reactivates a resolved row.
  The answer JSON keys remain exactly `{correct, correctAnswer, entryId, mistakeActive,
  mode, progress}` and no mistakes streak value is exposed. 5. **UI (Vitest/jsdom):** the
  real app renders learned-but-active mistakes from the API/MockApi in the Mistakes page
  and progress review list with their real learned state (not filtered out because
  learned); the Mistakes re-test launcher and the started session include them; after
  the quiz resolves one via two MISTAKES-scoped corrects, it leaves the list and
  `activeMistakes`/empty state update consistently; guest account behavior and existing
  mistake copy/aria remain coherent. 6. **No surface creep:** no new endpoint, no new
  request/response field, existing JSON key sets unchanged; implementation may update
  MockApi/QA fixtures only to mirror the strict status.
- Expected: all read surfaces, session selection, status flags and the existing UI treat
  learned-but-active mistakes as active with their real learned state, and status
  changes only through the R26 streak rule.
- Evidence: t60 backend read surfaces; t61 frontend mocks/UI/copy; t62 QA
  `qa/tests/strict-mistakes.test.mjs` (`[MISTAKE-08]`),
  `qa/frontend/t62-strict-mistakes.test.tsx` (`[MISTAKE-08]` ×4), product
  `src/strictMistakes.test.tsx`; t63 review PASS;
  `qa/reports/t62-review-words-strict-mistakes.md`; no Playwright.

### Strict MISTAKES-only verification run (t60/t61 implementation; t62 QA; t63 review)

- **Implemented in t60** (backend: `server/migrations/006_mistakes_streak.sql`,
  `answers.ts`, `mistakes.ts`, `progress.ts`, `sessions.ts`, `server/API.md`) and
  **t61** (frontend: MockApi, Mistakes/Progress UI/copy, `src/strictMistakes.test.tsx`
  7 tests). Migration 006 is additive/idempotent, adds internal
  `user_mistakes.mistakes_correct_streak INT UNSIGNED NOT NULL DEFAULT 0`, and introduces
  no new request/response field or endpoint.
- **Verified in t62 (QA) and t63 (review PASS) without a browser**: QA API/DB
  `qa/tests/strict-mistakes.test.mjs` (4 tests: MISTAKE-06 migration fresh 001–006 /
  005→006 / idempotency / default 0; MISTAKE-07 strict streak across
  library/group/all-libraries/MISTAKES/unscoped scopes and two simultaneous MISTAKES-scoped
  corrects resolving exactly once; MISTAKE-08 read surfaces/selection/`mistakeActive`/JSON
  keys) and QA frontend `qa/frontend/t62-strict-mistakes.test.tsx` (6 tests). Final gates:
  product **21 files / 246 tests**; QA frontend **11 files / 173 tests**; API/DB **16
  files / 78 tests**; docs-contract **6/6**; plan **26/26 requirements / 122 cases /
  E01–E37**; guards **28 checks**; `pnpm typecheck`, `pnpm typecheck:server` and
  `pnpm build` passed; `git diff --check` passed.
- t63 review verdict: **PASS**, 0 blocker/high product defects. No Playwright/Chromium/e2e
  run and no screenshot refresh. Evidence:
  `qa/reports/t62-review-words-strict-mistakes.md`; logs `qa/artifacts/t62-*`.
- t65 follow-up: `qa/lib/verify.mjs` / `qa/tools/smoke.mjs` now treat
  `learnedActiveMistakeCount()` as a valid (possibly non-zero) state rather than a
  zero-expected orphan; the concurrent-resolution regression is committed in
  `qa/tests/strict-mistakes.test.mjs`. Scope guard: migration 006 is additive/internal
  only; no new request/response fields or endpoints.
