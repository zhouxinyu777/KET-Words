# KET Words — design notes (v3)

This is the working design for KET Words v3 (the v2 MySQL/account system plus the v3 experience additions). It records the product decisions, architecture, visual language, learning rules and QA approach so later changes stay consistent. The runnable contract is [docs/API.md](API.md); setup and commands are in the [README](../README.md).

## Product goal

Help an A2 Key learner spend a few focused minutes testing vocabulary, see what needs review, and have progress persist across devices through an account. The source material organises vocabulary three ways, so the app keeps **three separate libraries**, each with its own groups and tests:

1. **Unit Words** — the core list by study unit (30 units, 1,486 entries).
2. **Topic Words** — vocabulary grouped by everyday topics (43 topics, 1,253 entries).
3. **Roots & Affixes** — prefixes, roots and suffixes (3 groups, 104 entries).

Libraries are not mixed into one test. There are **76 groups** and **2,843 entries** in total.

### From v1 to v2

v1 was a static, warm-editorial React app whose progress lived in `localStorage`. v2 intentionally replaces that:

- **Accounts and MySQL replace `localStorage`.** Every answer, learned state, mistake, mode/daily statistic and test session lives in MySQL behind an Express API. The runtime bundle no longer imports the vocabulary dataset; it loads vocabulary and progress from the API. Auth-first routing means a signed-out visitor only sees login/register.
- **Qwerty Learner–inspired dark UI replaces the cream/Fraunces look.** The Fontsource/Fraunces/DM Sans dependencies and imports are gone; the interface uses system fonts and the approved palette. The `.qa/` preview mockups were the visual reference only and are never referenced at runtime.
- **Mastery levels were replaced by LEARNED.** An entry is LEARNED after two correct answers in a row; a wrong answer resets the streak, clears LEARNED and reactivates the entry as an active mistake. Progress no longer uses levels 0–5 or "Mastered".
- **Day streak and practice-day tracking were removed** from the UI, API and schema. There is no daily-practice gate; "Today's goal" remains a soft stat (10 answers) alongside today's answered/correct totals.
- **The quiz gained navigation and clearer feedback.** `PREVIOUS`/`NEXT` on every question, `10 / 20 / All` for group tests, correct answers that chime and auto-advance, wrong answers that hold for `OK`/`NEXT`, a Combo metric, and a Mistakes page with re-test.
- **Audio became explicit and per-user.** Web Audio supplies the success chime; British-English `SpeechSynthesis` speaks words; an en-zh auto-play switch is persisted per account.

### From v2 to v3

v3 adds five focused experience changes while keeping the server-backed accounts and MySQL data model:

- **Feedback moved into a reserved upper slot.** The feedback panel now sits directly below the prompt's POS/instruction line and above the answers. A fixed-height `.feedback-slot` is always rendered (136 px desktop, 186 px ≤700 px, 210 px ≤560 px) so showing or hiding feedback never moves the answer grid, spelling form, navigation or page height. `overflow-y: auto` protects the layout if unusually long feedback ever exceeds the slot.
- **Shuffle per test.** The library/group test builders and the Mistakes re-test builder include a Shuffle switch, On by default. `POST /api/sessions` accepts an optional boolean `shuffle`; the server randomizes the saved `entryIds` order when true and orders deterministically when false, without changing the selected set. The API default is false; the UI sends its switch value explicitly. Test URLs only carry `shuffle=0` when off, so older links get the default-on behaviour.
- **Daily progress curve.** The Progress page renders the signed-in user's own last 30 days as a zero-filled SVG line chart with Answered and Correct curves (`src/components/DailyProgressChart.tsx`, helpers in `src/lib/dailyChart.ts`) from `GET /api/progress` → `dailyStats` and `summary.today.date`. The chart is labelled for assistive technology and backed by a screen-reader table; it is currently across all libraries, independent of the library filter.
- **Light theme.** A sun/moon button in the app, quiz, auth and loading top bars switches between the dark default and a Qwerty-style light theme: near-white lilac canvas (`#faf9ff`), white surfaces, indigo icons/actions, soft violet shadows and dark-gray type. The choice is device-level, stored in `localStorage` (key `ket-words:theme`) and applied before first paint via an inline script; `color-scheme` and the theme-color meta follow it.
- **Background sound switch.** A **Background** switch in the quiz toolbar and **Background sound** in the account menu mutes only the feedback chime; word pronunciation (manual button and auto-play) is unaffected. It is a device-level preference in `localStorage` (key `ket-words:background-sound`) and defaults to on.

Only theme and background-sound preferences use browser storage; auth, progress, mistakes, sessions and the server-persisted auto-play flag remain account/MySQL-backed.

## Experience principles

- **One decision at a time.** Home chooses a library; a library page chooses a group or a whole-library test; a group page chooses size/mode; the test focuses on one question.
- **Practice-first, not statistics-first.** Progress is visible, but the main call to action is always to start a test — with no gate based on today's count or a streak.
- **No fabricated learning content.** The lists supply a term and a Chinese meaning. The app adds browser pronunciation and structural hints; it does not invent phonetics, examples or audio assets.
- **Forgiving but honest scoring.** Server-side evaluation accepts spelling variants and same-library same-meaning synonyms, never crosses library boundaries, and never offers a synonym as a wrong multiple-choice option.
- **No surprises about state.** Every answer is persisted immediately; revisiting an answered question is read-only; a rejected answer or duplicate submission changes nothing.
- **Quietly account-backed.** Credentials stay in an HttpOnly cookie; progress lives on the server; the browser stores no progress or auth state in `localStorage`/`sessionStorage`. Only device-level theme and background-sound preferences are local (`PreferencesContext`).

## Visual language — Qwerty study system, dark default and light mode

The approved mockups in `.qa/preview/{home,quiz,progress}` defined the dark visual direction, and the Qwerty Learner light reference guided the light theme; the implementation lives in [`src/styles.css`](../src/styles.css).

- **Dark tokens** (verified equal to the mockups by QA): background `#111827` with deep gradient `#0c1322`; panels `#1f2937`; primary indigo `#6366f1`; lavender accents `#a5b4fc` / `#c7d2fe`; muted text `#9ca3af`; body text `#e5e7eb`; success `#34d399`; danger `#fb7185`; `color-scheme: dark`.
- **Light tokens** (`html[data-theme='light']`): near-white lilac canvas `#faf9ff`, white cards/panels, soft violet shadows, indigo icons/actions (`#4f46e5` accent text, `#6366f1` primary), dark-gray type `#374151` / `#1f2937`, muted `#6b7280`, success `#059669`, danger `#e11d48`, `color-scheme: light`. The dark default palette stays unchanged.
- **Typography**: system UI stack for interface and Chinese text; `ui-monospace` for English headwords, metric numbers and code-like labels. No webfont packages or external font requests; Chinese falls back to the platform's Chinese sans.
- **Surfaces and shape**: rounded dark panels, subtle borders, glowing indigo gradient primary buttons and progress bars, pill chips, soft atmospheric radial glows behind the page. No imagery or icon fonts — icons come from Lucide.
- **Navigation**: a toolbar on desktop (brand, Units / Topics / Roots / Mistakes / Progress plus Start test, a sun/moon theme button, and an account menu). At ≤920 px it becomes a fixed six-item bottom navigation (Home, Units, Topics, Roots, Mistakes, Progress) with the brand, theme toggle and account pill in the top bar. The 921–1080 px band compacts the main toolbar so six nav items plus theme and account controls still fit. The test screen has its own focused top bar (group/topic, mode, audio, Auto-play, Background, theme toggle, Exit) and omits persistent navigation.
- **Home**: centered hero ("Test your KET words."), inline word of the day with audio, three library cards with per-library learned progress, and a four-metric strip — Today's goal, Explored, Learned, Accuracy. No streak pill or daily-practice copy.
- **Library / group pages**: header card with library/group title, learned progress and entry count, a Quick Test launcher (mode + 10 / 20 / All where allowed + **Shuffle** switch on by default + resolved count and estimated time), then the searchable/filterable entry list with status chips (All / New / Learning / Learned) and two-pip streak indicators.
- **Test stage**: sparse centered layout — round label "Question N of M", large monospace English headword with audio button (en-zh) or large Chinese clue (zh-en/spelling), concise instruction, **a fixed-height reserved feedback slot**, 2×2 answer grid or spelling input with letter-shape hint, round progress bar, PREVIOUS / NEXT controls, and a five-column metric strip: **Correct, Accuracy, Combo, Today's goal, Learned**.
- **Feedback**: feedback appears in the fixed slot between the prompt meta and the answers. Correct answers use the green success treatment with a check sign; wrong answers use the rose danger treatment with a cross sign and show the correct answer/meaning; a LEARNED badge appears when the second consecutive correct answer lands.
- **Progress**: four metrics (Explored, Accuracy, Learned, Tests), a **Daily progress** card with the last 30 days as Answered/Correct curves and a screen-reader data table, a Learning progress panel (Learned / Learning / Not started), Accuracy by mode bars, a "Worth another look" review list, and Recent tests from the server. No streak, no reset button, no local-only progress.
- **Mistakes**: header with active-mistake count, a Re-test all mistakes panel (question style, **Shuffle** switch on by default, count, launch button) and the active list with miss counts, audio and entry details.
- **Motion**: restrained hover lifts and progress transitions; all motion collapses to near-zero under `prefers-reduced-motion`.
- **Responsive**: layouts verified at 1440×960 and 390×844 (plus 320/360/768/1021/925/921/920 spot checks) with no horizontal overflow and no out-of-viewport controls. All new controls (theme toggle, Shuffle, Background, fixed feedback slot) were checked at desktop and mobile sizes.

The final QA captures are in [`docs/screenshots/`](screenshots/) and embedded in the README.

## Information architecture

Routing uses `HashRouter` (URLs after `#`), so the built app works under any base path. Every route below except login/register is wrapped in auth guards; signed-out visitors are redirected to `#/login` and returned to their deep link after signing in.

| Route | Screen | Purpose |
|---|---|---|
| `#/login` | Login | Sign in with username or email + password (signed-in users are sent Home) |
| `#/register` | Register | Create an account (username, email, password) and sign in immediately |
| `#/` | Home | Hero, word of the day, library cards with learned progress, Today's goal / Explored / Learned / Accuracy |
| `#/units` `#/topics` `#/roots` | Library | Whole-library test launcher (10 / 20 only) and searchable group grid |
| `#/units/:groupId` etc. | Group | Group header, test launcher (10 / 20 / All + Shuffle), searchable/filterable entries |
| `#/mistakes` | Mistakes | Active mistakes list and "Re-test all mistakes" launcher (with Shuffle) |
| `#/progress` | Progress | Server-backed summary, daily progress curve, accuracy by mode, review list, recent tests |
| `#/test/:bank/:scopeId/:mode?count=10\|20\|all[&shuffle=0]` | Test / Results | Starts a server session, quizzes the returned entries, then shows results |
| `#/test/mistakes/all/:mode[?shuffle=0]` | Mistakes re-test | Runs every active mistake (`scopeType: "mistakes"`, `plannedCount: "all"`) |

`mode` is `en-zh`, `zh-en`, `spelling` or `mixed`; `scopeId` is a group id or `all`. A `count=all` on a whole-library URL falls back to 10; `count=all` is only valid for group scopes. Unknown paths redirect Home (when signed in). Test URLs default Shuffle to on; only `shuffle=0` marks it off.

## Architecture

```text
React SPA (src/) ── fetch /api/*, HttpOnly cookie ──▶ Express 5 API (server/src) ── mysql2 pool ──▶ MySQL 8.4
   HashRouter, AuthProvider, AuthedApp,                 routes + validation + answer evaluation
   VocabProvider, ProgressProvider                      serves API + built dist/ (SPA fallback)
```

### Frontend

- **`src/lib/api.ts`** — the single typed fetch wrapper: same-origin relative URLs, `credentials: 'same-origin'`, JSON bodies, `ApiError` with `status`, `code` and field `details`, plus a network-error path. It exposes every endpoint used by the app.
- **`AuthContext`** — owns `loading / authenticated / unauthenticated / error`. On boot it calls `GET /api/auth/me` (deduplicated across React StrictMode) to restore the user from the HttpOnly cookie; it handles login, register (both auto-sign-in), logout (which revokes the server session and then clears local state), `updateAutoPlayAudio` (PATCH settings), and `expireSession` when any user-owned call returns 401. A non-401 boot failure shows a retry screen.
- **`PreferencesContext`** — device-level theme (`dark`/`light`) and background-sound preference, persisted under `ket-words:theme` / `ket-words:background-sound`. It applies `data-theme` and `color-scheme` to `<html>`, updates the theme-color meta, and is the only runtime use of `localStorage`. An inline script in `index.html` applies a saved light theme before first paint to avoid a dark flash.
- **Route guards** — `ProtectedRoute`/`GuestRoute` implement auth-first routing and safe deep-link restoration; there are no bypass links on the auth screens.
- **`AuthedApp`** — after authentication, loads `GET /api/libraries`, all three `GET /api/libraries/:id`, `GET /api/progress` and `GET /api/mistakes` in parallel/in two steps, shows Qwerty loading or error-with-retry screens, then provides `VocabProvider` (API vocabulary store) and `ProgressProvider` (server progress snapshot + `refreshProgress`).
- **Quiz** — `QuizPage` starts a session with the launcher's `shuffle` choice, resolves the session's `entryIds` against the loaded vocabulary, builds questions in that order with `src/lib/quiz.ts`, posts each answer with the session id, completes the session at the end, and refreshes progress/mistakes. `src/lib/audio.ts` and `src/lib/speech.ts` provide sound; `src/lib/stats.ts` formats derived metrics from server data; `DailyProgressChart`/`dailyChart.ts` render the Progress curve.
- **No runtime dataset; only prefs in storage** — `src/data/generated.ts` is imported only by tests; the production bundle has no `.qa` references and no browser-stored progress/auth. Only `PreferencesContext` writes the theme and background-sound preferences to `localStorage`; the vocabulary and all learning data come from the API.

### Backend

- **Entry**: `server/src/index.ts` loads validated config, creates the mysql2 pool and Express app, listens on `HOST:PORT` (default `127.0.0.1:3001`) and shuts down gracefully on SIGINT/SIGTERM.
- **Config**: `server/src/config.ts` loads the root `.env` with dotenv without overriding process env, validates numbers/booleans/DB name/cookie name, and requires a ≥32-character `JWT_SECRET` that is not the `.env.example` placeholder. Bad configuration exits with a readable error.
- **App**: JSON body parser (100 kB limit), cookie-parser, a `/api` `Cache-Control: no-store` policy (including error responses), security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, no `X-Powered-By`), the API routers, a JSON 404 for unknown `/api` routes, static `dist/` with an SPA fallback for extension-less GET routes, and one error handler.
- **Routers**: `health`, `libraries`, `auth`, `answers`, `progress`, `mistakes`, `sessions`. Shared helpers live in `http/` (uniform errors + field validation), `auth/` (password hashing, JWT/session/cookie handling), `answers/evaluate.ts` (pure answer judgement), `db/` (pool, migrations, seed, value parsing), `sessions/view.ts` and `users.ts`.
- **Database access**: parameterized SQL only, with values bound through mysql2. Multi-statement SQL is enabled only on the short-lived migration connection. All request-time writes that span tables run in `withTransaction` (rollback on any error). The pool forces `time_zone = '+00:00'` and uses `charset=UTF8MB4_0900_AI_CI`, so timestamps parse/serialise as UTC and Chinese clues are stored natively.
- **Build**: Node 26 runs the TypeScript directly in development (`pnpm server`, `pnpm dev:server`, `db:migrate`, `db:seed`); `pnpm build:server` compiles the same sources with `tsconfig.server.json` (`rewriteRelativeImportExtensions`) to `server/dist/` for `pnpm start`.
- **Development serving**: Vite proxies `/api` to `http://127.0.0.1:3001` (override with `VITE_API_PROXY_TARGET`). Production has one origin — Express serves both API and `dist/`. No CORS is configured or needed.

## Data model

### Domain types (frontend `src/types.ts`)

```ts
type BankId = 'units' | 'topics' | 'roots';
type PracticeMode = 'en-zh' | 'zh-en' | 'spelling';
type SessionMode = PracticeMode | 'mixed';
type EntryStatus = 'new' | 'learning' | 'learned';

interface Entry {
  id: string;          // bank:group:slug[-n]
  bank: BankId;
  groupId: string;
  term: string;        // display form, e.g. "advertisement/ad", "e-, ex-"
  variants: string[];  // accepted spelling forms, including the term
  pos: string[];       // leading part-of-speech labels; empty for roots
  clue: string;        // Chinese clue without the leading labels
}
```

Progress, mistakes, session records and the aggregate summary mirror the API shapes in `docs/API.md` (`EntryProgress`, `MistakeRecord`, `SessionRecord`, `ProgressState`, `ProgressSummary`). There is no level field, no practice-day array and no day-streak property.

### Vocabulary source and parsing

`scripts/build-vocab.mjs` reads the three UTF-8 files in `KetRawWords/` and writes `src/data/generated.ts` (`export const GENERATED_VOCAB: VocabData = {...}`):

- Unit headers `Unit NN`; topic headers `N English title 中文标题`; roots sections `前缀` / `词根` / `后缀`.
- Leading POS labels are peeled from the gloss with the whitelist `n`, `v`, `adj`, `adv`, `prep`, `pron`, `conj`, `num`, `int`, `modal`, including slash combinations; the remaining text is the clue.
- Slash, comma and parenthesis variants are expanded into `variants`; a few parenthesised abbreviations get extra accepted forms.
- Entries stay distinct by bank + group + spelling + occurrence, with a `-2` suffix when the same spelling occurs twice in a group (e.g. the two `miss` entries in Unit 17). Progress therefore follows the entry, not the spelling.
- Group ids are `unit-01…unit-30`, `topic-01…topic-43`, `prefixes`, `word-roots`, `suffixes`. Units are titled `Unit NN`; topics and root groups carry `title` and optional `titleZh`.

### MySQL schema

[`server/migrations/001_initial_schema.sql`](../server/migrations/001_initial_schema.sql) defines InnoDB / `utf8mb4_0900_ai_ci` tables; `schema_migrations` tracks applied migration versions and SHA-256 checksums.

| Table | Key relationships and notes |
|---|---|
| `libraries` | PK `id` (`units`, `topics`, `roots`), unique order, English/Chinese title, description |
| `groups` | PK (`library_id`, `id`), unique (`library_id`, `order_index`), FK → `libraries` cascade. `groups` is a MySQL reserved word and is always backtick-quoted |
| `entries` | PK `id` (app Entry id), FK (`library_id`, `group_id`) → `groups` cascade, indexes on library order and library/group/order, JSON `variants`/`pos`, `clue`, `order_index` |
| `users` | UUID PK, unique `username` and `email` (case-insensitive collation), bcrypt `password_hash`, `auto_play_audio`, timestamps |
| `auth_sessions` | UUID PK, FK → `users` cascade, `expires_at`; referenced by the JWT `sid` claim |
| `user_entry_progress` | PK (`user_id`, `entry_id`), FKs cascade; `learned`, `correct_streak`, `seen_count`, `correct_count`, `wrong_count`, `last_answered_at`, `learned_at` |
| `user_mistakes` | PK (`user_id`, `entry_id`), FKs cascade; `active`, `mistake_count`, `first_mistaken_at`, `last_mistaken_at`, `resolved_at` (resolved rows kept for history) |
| `user_mode_stats` | PK (`user_id`, `library_id`, `mode`), FKs; `correct_count`, `total_count`, CHECK mode in the three practice modes |
| `user_daily_stats` | PK (`user_id`, `stat_date` DATE, UTC); `answered_count`, `correct_count` |
| `test_sessions` | UUID PK, FK → `users` cascade, nullable FK → `libraries`; `scope_type` (`library`/`group`/`mistakes`), `group_id`, `mode`, resolved `planned_count`, `entry_ids` JSON, `status` (`active`/`completed`), tracked `answered_count`/`correct_count`, `started_at`, `completed_at`; CHECK constraints on enums, group-id/scope consistency and completed-at/status consistency |
| `test_session_answers` | PK (`session_id`, `entry_id`), FKs → session/user/entry cascade; `mode`, `correct`, `answered_at`; the PK makes duplicate answers in one session impossible |
| `schema_migrations` | `version` PK, `checksum`, `applied_at` |

There are 15 foreign keys and indexes for every user-owned lookup. Nothing in the schema or API stores a day streak or practice days; the only `%streak%` column in the database is `user_entry_progress.correct_streak` (per entry).

### Migrations and seed

- `pnpm db:migrate` creates the configured database if missing, creates `schema_migrations`, then applies pending `server/migrations/NNN_name.sql` files in numeric order. Each applied file's SHA-256 checksum is recorded; a changed applied file fails the run, and re-running with nothing pending is a no-op.
- `pnpm db:seed` parses `src/data/generated.ts` without evaluating it, validates the full `VocabData` shape (unique entry/group ids, valid group references, string arrays), refuses to run unless counts match the pinned `EXPECTED_COUNTS` (3/76/2,843; 30/1486, 43/1253, 3/104), upserts libraries → groups → entries in one transaction in batches, removes rows no longer in the source, then reads everything back and compares counts, metadata and every entry field/order against the source. It preserves existing user rows/progress for entries that still exist. Re-seeding is safe and idempotent (verified by QA including with live user data).

## Accounts and security

- **Passwords**: bcrypt via `bcryptjs`, cost 10, 60-character `$2b$10$…` hashes; 8–72 characters and at most 72 UTF-8 bytes (the bcrypt limit), not whitespace-only; never stored, logged or returned in plaintext. Unknown identifiers are still compared against a dummy hash to keep failure timing roughly uniform.
- **Registration**: username trimmed 3–32 chars `[A-Za-z0-9_][A-Za-z0-9_.-]{2,31}` (case preserved, uniqueness case-insensitive); email trimmed + lower-cased with a practical address shape (max 254); duplicate username/email return `409 USERNAME_TAKEN` / `EMAIL_TAKEN`; unique keys still guard races. A successful registration creates the auth session and sets the cookie (`201 { user }`).
- **Login**: `{ identifier, password }` where identifier is username or email (case-insensitive); failures always return the same `401 INVALID_CREDENTIALS`. Each login creates a new session row and token, so multiple devices are independent.
- **Session cookie**: name `SESSION_COOKIE_NAME` (default `ket_session`), value is an HS256 JWT signed with `JWT_SECRET` with claims `{ sub, sid, iat, exp }`; flags `HttpOnly; SameSite=Lax; Path=/; Max-Age=SESSION_TTL_HOURS*3600` plus `Secure` when `COOKIE_SECURE` (default true in production). The cookie is never readable from page JavaScript.
- **Revocation**: every authenticated request verifies signature/algorithm/expiry, then requires the `auth_sessions` row to exist for that `sid`/`sub` and not be expired. Logout deletes that row and clears the cookie; changing the password deletes the user's other sessions and keeps the current one. Replaying a logged-out or expired token returns `401 UNAUTHENTICATED`. Forged/wrong-secret/`alg:none`/tampered tokens are rejected.
- **Client auth state**: only in React memory, restored from `/api/auth/me`. Any 401 on a user-owned request calls `expireSession` and routing returns to login.
- **Request hardening**: strict JSON bodies (must be an object; unknown fields rejected; wrong types rejected; 100 kB cap); uniform error envelope with `code`, `message` and field-level `details`, no stack traces/SQL/secrets; user-owned endpoints derive the user from the session cookie and never accept a `userId` from the client, so every progress/mistake/session read and write is isolated to the caller (foreign session ids return 404); parameterized SQL everywhere; no CORS (same-origin only); API responses and errors carry `Cache-Control: no-store`; the server disables `X-Powered-By`.
- **Secrets**: `.env` is gitignored; `.env.example` contains placeholders only; the placeholder `JWT_SECRET` is rejected at startup. Process env overrides `.env` (used by QA to target the test database).
- **Not provided**: email verification, password reset, login rate limiting/lockout, account deletion, admin UI, profile editing, refresh tokens. See Known limitations.

## Learning model

- **Per-entry progress** (`user_entry_progress`): `learned`, `correctStreak`, `seen`, `correct`, `wrong`, `lastAnsweredAt`, plus `learnedAt` internally. `learnedAt` is set when an entry becomes learned and cleared when it stops being learned.
- **Answering**: correct → `correctStreak + 1`; wrong → `correctStreak = 0`. `learned = correctStreak ≥ 2`, so an entry becomes **LEARNED after two consecutive correct answers**, even across different tests or modes. Status shown to the client is `learned` or `learning` for entries with progress; missing entries are `new`.
- **Wrong answers and mistakes**: any wrong answer resets the streak, clears `learned`, and upserts a `user_mistakes` row with `active = 1`, `mistake_count + 1`, `last_mistaken_at = now`, `resolved_at = NULL` (first row records `first_mistaken_at`). This also reactivates a previously resolved mistake and increments its count.
- **Resolving**: a correct answer that makes the entry LEARNED sets `active = 0` and `resolved_at = now` on its mistake row. A single correct answer after a wrong one leaves the mistake active because the entry is not learned yet.
- **Active mistakes** are therefore exactly the wrong-answered entries that are not currently learned (`active = 1` and `learned = 0`; the API also joins on progress so the two can never drift). `GET /api/mistakes` returns them newest `last_mistaken_at` first with the full `Entry`, `mistakeCount` and first/last timestamps; resolved rows stay in the table for history but are never listed.
- **Mistakes re-test**: `POST /api/sessions { scopeType: "mistakes", mode, plannedCount: "all" | null }` returns every active mistake (newest first; optional `libraryId` filter). It is a normal session: each entry is answered once, and because the entry must reach two consecutive corrects to be learned, one re-test pass may leave entries active until a second pass; the list empties as entries reach LEARNED. `409 NO_MISTAKES` when nothing is active.
- **Statistics** (all per user):
  - `user_mode_stats`: correct/total per library × practice mode; returned zero-filled as `modeStats[units|topics|roots][en-zh|zh-en|spelling]`.
  - `user_daily_stats`: answered/correct per **UTC** date; `dailyStats` lists days ascending; `summary.today` uses today's UTC date.
  - `summary`: `totalEntries` 2,843, `practised` (seen > 0), `learned`, `learning = practised − learned`, `new = totalEntries − practised`, `totalAnswers`/`correctAnswers` (sums of per-entry seen/correct), rounded integer `accuracy` (`null` with no answers), `dailyGoal` 10, `today`, `activeMistakes`, `testsCompleted`.
  - `progress.sessions` embeds the latest 20 completed sessions (newest completed first).
- **No day streak**: there is no practice-day array, streak counter, streak column or streak key in any response. "Today's goal" is a soft visual stat of 10 answers for today; it never blocks or gates starting a test, and a fresh account can start any test immediately. There is no reset-progress endpoint or button.

## Answer evaluation

Answers are judged **on the server** by [`server/src/answers/evaluate.ts`](../server/src/answers/evaluate.ts); the client sends the displayed option value or typed text and never a correctness claim.

- **Gloss key** (for synonyms): `pos` tokens lower-cased and sorted, joined by `/`, plus `|`, plus the NFKC-normalised clue with collapsed whitespace and trim. Two entries with the same key are same-meaning synonyms.
- **en-zh**: the answer is the full gloss (`pos.join('/') + ' ' + clue`, e.g. `adj 有能力的`) or the clue alone. Normalisation: NFKC, lower-case, trim, collapse whitespace, remove spaces around the POS `/`. Accepted when it equals the full gloss or the clue of the target or of any same-gloss-key entry **in the same library**.
- **zh-en / spelling**: normalise the English answer (NFKC, lower-case, curly apostrophes → `'`, Unicode dashes and hyphen → space, `. , ( )` → space, remove apostrophes, collapse whitespace, trim) and compare it with the normalised `variants` (including the term) of the target and every same-gloss-key entry **in the same library**. The library boundary is never crossed.
  - examples: `advertisement`, `ad` and `advertisement/ad` pass for `advertisement/ad`; `pre` passes for `pre-` and vice versa; `nearly` passes for `almost`; `frightened` is accepted for topics `afraid` but **not** for units `afraid`; `break a nose` / `break (a nose)` / `break-a-nose` normalise alike.
- **Question building** (`src/lib/quiz.ts`): meaning-match options are full glosses of entries; recall options are terms; spelling has no options and shows the Chinese clue plus a letter-shape hint (letters → `•`). Distractors come from the scope first, then the whole library; candidates with the same gloss key as the target are never used as wrong options and duplicate option values are skipped. Mixed sessions distribute the three practice modes across the selected entries, balanced and shuffled.
- **Answer submission**: one `POST /api/answers` per question. With a `sessionId`, the entry must be in the session's planned `entryIds`; a duplicate `(sessionId, entryId)` returns `409 ALREADY_ANSWERED`; a completed session returns `409 SESSION_NOT_ACTIVE`; a foreign/unknown session returns `404 SESSION_NOT_FOUND`. All checks happen before any write, so rejected requests change nothing.

## Sessions, selection and quiz flow

### Session selection (server)

`POST /api/sessions` takes `scopeType` (`library` | `group` | `mistakes`), `libraryId`, `groupId`, `mode` (`en-zh` | `zh-en` | `spelling` | `mixed`), `plannedCount` and an optional boolean `shuffle` (API default `false`), and returns a `Session` whose `entryIds` are the planned questions in order and whose `plannedCount` is the resolved length. `shuffle` only reorders the selected entries; it never changes the selection. `entryIds` are already in question order, so the client renders them as returned. The app sends `shuffle` explicitly and defaults it to On.

| Scope | Allowed `plannedCount` | Pool and selection |
|---|---|---|
| `library` | `10` or `20` only (`"all"`, `null`, missing or other → 400) | All entries of the library. Prefer entries not yet learned (random selection), then learned entries, taking `min(requested, pool size)`. Order: source order when `shuffle=false`, randomized when true |
| `group` | `10`, `20`, `"all"` or `null` (`"all"`/`null` = every entry; missing/other → 400) | Entries of that group. 10/20 use the same learned-deprioritised selection and cap to the group size; All selects every entry. Order: source order when `shuffle=false`, randomized when true |
| `mistakes` | `"all"` or `null` only (10/20/missing → 400) | Every active mistake (optionally filtered by `libraryId`); empty → `409 NO_MISTAKES`; cross-library by default (`libraryId: null`). Order: newest mistake first when `shuffle=false`, randomized when true |

Sessions start `active` with `correct: 0`, `total: 0`; `total` counts tracked answers, not planned questions. `POST /api/sessions/:id/complete` marks the session `completed`, sets `completedAt`, and keeps `correct`/`total` from the tracked answers (an unanswered session may be completed as 0/0). `GET /api/sessions?limit=1..50&status=all|active|completed` lists only the caller's sessions, newest `startedAt` first. Ownership is enforced everywhere (404 for someone else's session).

### Quiz client state machine

- **Question order and modes**: the quiz resolves `session.entryIds` against the loaded vocabulary and builds one question per entry in that order (the server has already applied Shuffle); for `mixed`, a practice mode is assigned per question. A question is identified by its index (not just entry id) so the same entry can never be confused across positions.
- **Feedback slot**: feedback is rendered in a fixed-height `.feedback-slot` between the prompt meta and the answers/spelling form, on every question type. The slot exists before answering (empty), so the answer positions and total page height are identical before and after feedback appears; the insertion never causes a jump or splash. The slot is vertically centered and scrolls internally only for pathologically long feedback.
- **Answering**: selecting an option (or submitting typed spelling) disables further input for that question, posts `POST /api/answers` once with the session id, and stores an `AnswerRecord` (`entryId`, `mode`, `selected`, `correct`). While the request is pending, controls are busy; a failed request leaves the question answerable and shows an error.
- **PREVIOUS / NEXT**: both are rendered on every question. `PREVIOUS` is disabled on question 1 and enabled later. `NEXT` is disabled until the current question has an answer; unanswered questions cannot be skipped. The results view appears only after every question has been answered. Navigating back to an answered question shows its recorded feedback read-only (options disabled, spelling read-only, no OK needed for a correct answer, OK advances a wrong one) and never posts/re-scores or re-arms auto-advance.
- **Correct answer**: immediate "Correct!" with a check sign in the upper feedback slot, correct-option styling, the success chime (skipped when the background-sound switch is off), then an automatic advance after `AUTO_ADVANCE_MS = 800 ms` (last question → `POST /api/sessions/:id/complete` → results). QA measured 845–871 ms end-to-end (rendering/API included). A LEARNED badge shows when `progress.learned` becomes true.
- **Wrong answer**: immediate "Not quite." with a cross sign, the correct answer/meaning in the upper feedback slot, no success chime, and no timer — it stays until **OK** or **NEXT** is activated. Both advance.
- **Timer safety**: manual NEXT/PREVIOUS during the correct-answer delay cancels the pending auto-advance; a single timer keyed to the answered question index prevents double advances; revisiting never restarts a timer.
- **Combo**: trailing run of consecutive correct answers in the round (`x0`, `x1`, `x2`, …); a wrong answer sets it to `x0`, the next correct restarts at `x1`; a new round starts at `x0`.
- **Metrics**: Correct / Accuracy / Combo / Today's goal / Learned update live from the answer responses and the refreshed server progress.
- **Results**: score ring/percentage, title/message, "Worth another look" list of missed entries with their modes, and actions (Try again, Back to group/library, Review mistakes). The completed session is visible in Progress and counts toward `testsCompleted`.
- **Errors and edge cases**: empty mistakes re-test shows the quiz error state (`NO_MISTAKES` message); unknown/missing session shows an error with retry/back; an invalid auto-play toggle shows a toolbar alert and keeps the server value; 401 signs the user out.

## Audio

- **Success chime** ([`src/lib/audio.ts`](../src/lib/audio.ts)): Web Audio API, no assets. Three triangle-wave oscillators at 880 Hz, 1174.66 Hz and 1567.98 Hz, staggered by 65 ms, each with a short exponential gain envelope (peak 0.16, ~0.32 s decay); the AudioContext is resumed if suspended and closed after ~900 ms. Missing/throwing `AudioContext` returns `'unsupported'`/`'failed'` silently — the quiz continues.
- **Word pronunciation** ([`src/lib/speech.ts`](../src/lib/speech.ts)): `SpeechSynthesisUtterance` with `lang = 'en-GB'` and `rate = 0.85`; the term is read in British English (KET is a Cambridge English exam), with `/` expanded to " or " for display terms such as `advertisement/ad`. The manual audio button disables itself when speech synthesis is unavailable.
- **Auto-play switch**: shown in the quiz toolbar for `en-zh` and `mixed` sessions and mirrored in the account menu. It reads the user's `autoPlayAudio` from `GET /api/auth/me` (default off), and toggling sends `PATCH /api/auth/settings { autoPlayAudio }`; the server is the source of truth, so the setting survives reloads, new logins, other devices and answers. When on, each newly displayed en-zh prompt (including en-zh questions in mixed rounds and root-group morphemes) is spoken once; revisiting a question does not re-speak it; toggling mid-question applies from the next question. zh-en and spelling never auto-speak. A failed PATCH shows an alert and leaves the switch at the server value; a 401 expires the session.
- **Background sound switch**: the **Background** control in the quiz toolbar and **Background sound** in the account menu mute only the success chime; `playSuccessChime()` is not called when it is off, while auto-play and manual word pronunciation still work. The preference is device-level (`localStorage`), defaults on, and is applied immediately, including during a test.
- **Privacy/performance**: no network audio requests, no microphone permissions, no recorded files.

## Accessibility and responsiveness

- Every screen has one `h1`; the quiz has a visually hidden page heading and clear round labels; feedback is announced via a `role="status" aria-live="polite"` region that includes the correct answer/meaning.
- Focus is moved deliberately: OK receives focus after a wrong answer, the results heading receives focus when a round ends, and keyboard-only paths work (Enter submits spelling; number/letter shortcuts are not required).
- Inputs and buttons have visible or screen-reader labels; the auto-play switch uses the accessible name "Auto-play word audio" in the quiz (and "Auto-play audio" in the account menu); Shuffle uses a `role="switch"` labelled "Shuffle words"; the background switch is "Background sounds" in the quiz and "Background sound" in the account menu; the theme button names its action ("Switch to light mode" / "Switch to dark mode"); groups of answers use labelled groups; active chips use `aria-pressed`; progress bars have labels; the daily chart has a summary `aria-label` and a screen-reader data table.
- A skip link moves focus to `main`; decorative icons are hidden from assistive technology; focus rings are visible.
- Motion is reduced under `prefers-reduced-motion` (transitions/animations effectively disabled).
- Layouts are responsive from 320 px upward: desktop top toolbar, five-column horizontal metrics strip and 2×2 answer grid; mobile top bar + fixed six-item bottom nav, stacked answers and stacked metrics where needed. QA verified `scrollWidth <= innerWidth + 1` and zero out-of-viewport elements at 1440×960 and 390×844 across all routes and quiz modes, plus the 921/920 px toolbar/mobile-nav boundary.

## Testing and QA

- **Frontend Vitest** (`pnpm test`): 8 files / 69 tests — dataset invariants, quiz engine/normalisation/distractor safety, progress/statistics helpers, daily-chart series/path helpers, typed API client (error envelope, network/401 handling), Web Audio chime (including missing/throwing AudioContext), and the auth-first rendered app with a mocked API (login/register validation, API-backed round + session completion, PREVIOUS/NEXT gating and read-only revisit, correct auto-advance once, wrong hold with OK/NEXT, Combo reset/restart, LEARNED after two corrects, mistakes re-test and empty states, auto-play switch persistence/failure, 10/20/All, no day-streak copy, the fixed upper feedback slot, Shuffle default/`shuffle=0`, theme toggle persistence, background-sound chime mute, and the daily progress curve).
- **QA harness** (`qa/qa.cmd harness`): self-tests 28 isolation guards, drops/recreates `ket_words_test`, runs `db:migrate` + `db:seed` twice (idempotency), checks counts and 8 smoke checks including deep-equality of all 2,843 API entries with `generated.ts`, starts/stops a backend on 3101, and proves `ket_words` and port 5173 were untouched.
- **QA API/DB acceptance** (`qa/qa.cmd api-tests`, t7 + v3 shuffle case): 48/48 tests, 0 backend defects — counts/FKs/seed preservation, fresh-process persistence, auth/logout revocation/forgery matrix, password hashing/no leaks, strict validation/robustness (SQLi-shaped inputs, oversized/malformed bodies), user isolation, answer evaluation/variants/synonyms/cross-library rejection, LEARNED/mistake/reactivation rules, session counts/ownership/completion/tracking, shuffle ordering/validation while keeping the selected set, progress aggregation, autoPlayAudio persistence, and zero day-streak fields.
- **QA browser/visual acceptance** (`qa/qa.cmd e2e`, t8, updated for v3): 53/53 runs, 673/673 checks, 0 product defects, 86 screenshots at 1440×960 and 390×844 in headless system Chrome against the built bundle served by the backend on 3101 — all ten v2 requirements R1–R10, including mocked audio/speech event checks, measured auto-advance timings, reload/storage-clear/fresh-context persistence, keyboard and reduced-motion checks, no overflow, no unexpected console/network errors. QA checks were reconciled with v3: Shuffle POST bodies/order, the background-sound switch in the account panel, and the scoped `PreferencesContext` storage exception.
- **v3 integration browser checks** (during integration, headless Chrome): 34/34 checks across the five new features — fixed-slot feedback geometry with zero answer/nav movement and unchanged page height at 1440×960 and 390×844, Shuffle default/on/off link and session request, light palette (`#faf9ff`, `color-scheme: light`) and reload persistence, 30-day chart totals/curves/legend, background-sound toggle persistence, 921 px toolbar fit, no horizontal overflow and no unexpected console/page errors.
- **Reports and artifacts**: `qa/reports/{harness-t6,api,e2e}.md`, `qa/artifacts/{e2e-summary.json,api-tests-final.log,e2e-final.log,screenshots/}`, traceability in `qa/traceability/`. The curated screenshots in `docs/screenshots/` were refreshed from the built bundle on 2026-12-21 (dark and light theme), including the new daily curve, Shuffle, upper feedback slot and theme toggle.

QA never edits `src/**`, `server/**`, root `package.json` or `.env`; it uses only `ket_words_test*` databases, ports 3100–3199 and its own `qa/.env.test`. No product defects were open at the final runs.

## Deferred decisions / known limitations

- Email verification, password reset, account deletion, profile editing and an admin/account UI beyond the auto-play switch; public registration is open to anyone who can reach the server. Theme and background-sound preferences are device-level rather than account-synced; auto-play is the server-side audio setting.
- Login rate limiting/lockout (put a rate limiter in front of a public deployment).
- Spaced-repetition/due-date scheduling; selection is unlearned-first random. Mistake re-tests cover all active mistakes. Shuffle is On by default in the UI; the API default remains deterministic (`false`).
- Progress reset/export/import and per-library reset; the Daily progress curve covers the last 30 days from `dailyStats` across all libraries, with no longer-range or per-library historical chart beyond that and the latest 20 completed sessions.
- Cross-library "due for review" tests; tests stay within one library/group or the active mistakes pool.
- Richer audio (recorded pronunciation, voice selection, chime volume preference, per-user background-sound sync); current audio relies on browser `SpeechSynthesis` and Web Audio and is limited to en-zh auto-play, the manual button, the success chime and a device-level mute switch.
- Phonetics/example sentences and any additional content not in the source lists.
- Offline/PWA shell, real-time sync across tabs/devices beyond reload, refresh tokens, cross-origin API/CORS, and non-UTC daily boundaries.
- Deployment automation/hosting; the app runs as a single Node server + MySQL and is not deployable as a purely static site anymore.
