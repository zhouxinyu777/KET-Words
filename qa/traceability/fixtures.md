# QA fixtures

Everything here is deterministic and derived from the committed vocabulary source
(`src/data/generated.ts`) and the QA-owned isolated database. The machine-readable
versions live in `qa/lib/fixtures.mjs` (users, entries, groups, expected counts) and
`qa/lib/verify.mjs` (table names and DB checks).

## Environment

| Item | Value | Notes |
|---|---|---|
| Test database | `ket_words_test` (override `QA_DB_NAME=ket_words_test_<suffix>`) | Only names matching `ket_words_test(_suffix)` are accepted. **`ket_words` is never touched.** |
| MySQL server | `127.0.0.1:3306`, user `root` | Password comes from `QA_DB_PASSWORD` in untracked `qa/.env.test` (copy `.env.test.example`). |
| QA API server | `http://127.0.0.1:3101` (`QA_API_PORT`, 3100–3199 only) | Started by the harness via the root `server` script (`node server/src/index.ts` on Node 26) with `NODE_ENV=test`, `HOST=127.0.0.1`, `PORT=3101`, `DB_NAME=ket_words_test`, `JWT_SECRET` (42-char test-only string), `COOKIE_SECURE=false`. |
| Frontend QA port (t8) | `5174` or the QA backend serving `dist/` on `3101` | Never `5173` (user-owned Vite). |
| Backend scripts used | `pnpm db:migrate`, `pnpm db:seed`, `pnpm server` | From root `package.json` (owned by backend-engineer). Overridable with `QA_MIGRATE_CMD`, `QA_SEED_CMD`, `QA_START_CMD`. |
| Protected | `ket_words` database, ports `5173`, `5174` (as backend), `3001`, `3002`, `3306` | The harness snapshots `ket_words` (existence + row counts) and the 5173 listener (PID) before/after and fails loudly on any change. |
| Logs / scratch | `qa/artifacts/logs/`, `qa/artifacts/tmp/`, `qa/artifacts/harness-summary.json` | Logs/scratch are git-ignored; the summary JSON is evidence. |

QA env file: `qa/.env.test` is untracked (ignored twice: root `.gitignore` `.env.*` and
`qa/.gitignore`). Never commit it. It only accepts `QA_*` keys.

## Expected seed data

| Bank / library id | Name (UI) | Groups | Entries |
|---|---|---|---|
| `units` | Unit Words | 30 (`unit-01` … `unit-30`) | 1,486 |
| `topics` | Topic Words | 43 (`topic-01` … `topic-43`) | 1,253 |
| `roots` | Roots & Affixes | 3 (`prefixes`, `word-roots`, `suffixes`) | 104 |
| **Total** | | **76** | **2,843** |

Group entry-count fixtures: `unit-01` = 58, `unit-18` = 61, `unit-30` = 57,
`topic-07` = 87, `topic-01` = 81, `prefixes` = 19, `word-roots` = 49, `suffixes` = 36.
The full set is in `generated.ts` (`qa/lib/fixtures.mjs#loadVocab`).

Entry fixture shape: `{id, bank, groupId, term, variants, pos, clue}` — `bank` equals
the library id (`units`/`topics`/`roots`); DB table `entries` uses `library_id` and
`group_id` with `variants`/`pos` as JSON arrays, plus `order_index`.

## User fixtures

Passwords: `QaPassw0rd!2026` (15 chars, within the backend's 8–72 rule). Emails use the
reserved `.test` TLD. Backend rules: `username` 3–32 chars `[A-Za-z0-9_.-]` (case
preserved, uniqueness/login case-insensitive); email trimmed + lowercased; register
`{username, email, password}`; login `{identifier, password}` (username or email).

| Fixture | username | email | password |
|---|---|---|---|
| Alice | `qa_alice` | `qa.alice@ketwords.test` | `QaPassw0rd!2026` |
| Bob | `qa_bob` | `qa.bob@ketwords.test` | `QaPassw0rd!2026` |
| Carol | `qa_carol` | `qa.carol@ketwords.test` | `QaPassw0rd!2026` |

For tests that must not collide with fixed fixtures or each other, use
`makeUser(prefix)` → `{username: "qa_<prefix>_<token>", email:
"qa.<prefix>.<token>@ketwords.test", password}`. Fixed fixtures assume a freshly reset
DB (or run first); `makeUser` is safe on any DB state.

Expected fresh-user state: `autoPlayAudio:false`; no progress rows; `GET /api/progress`
→ empty entries, summary zeros/`accuracy:null`, `today.answered:0`,
`testsCompleted:0`, `activeMistakes:0`; `GET /api/mistakes` → `{mistakes:[]}`.

## Entry fixtures (verified against `generated.ts`)

| Alias | Entry id | term | variants | pos | clue |
|---|---|---|---|---|---|
| `abroad` | `units:unit-01:abroad` | `abroad` | `["abroad"]` | `["adv"]` | `在国外；到国外` |
| `advertisement` | `units:unit-01:advertisement-ad` | `advertisement/ad` | `["advertisement/ad","advertisement","ad"]` | `["n"]` | `广告` |
| `aeroplane` | `units:unit-01:aeroplane` | `aeroplane` | `["aeroplane"]` | `["n"]` | `飞机` |
| `plane` | `units:unit-20:plane` | `plane` | `["plane"]` | `["n"]` | `飞机` |
| `maths` | `topics:topic-05:maths-mathematics` | `maths/mathematics` | `["maths/mathematics","maths","mathematics"]` | `["n"]` | `数学` |
| `missVerb` | `units:unit-17:miss` | `miss` | `["miss"]` | `["v"]` | `错过；想念` |
| `missNoun` | `units:unit-17:miss-2` | `Miss` | `["Miss"]` | `["n"]` | `（用在未婚女子姓的前面）小姐` |
| `fore` | `roots:prefixes:fore` | `fore-` | `["fore-"]` | `[]` | `表示“预先”` |
| `pre` | `roots:prefixes:pre` | `pre-` | `["pre-"]` | `[]` | `表示“预先”` |

Same-gloss synonym groups (same library, same POS multiset + clue → answers accepted
across them, per backend contract):

- `units` · `n` `飞机`: `units:unit-01:aeroplane` ↔ `units:unit-20:plane`
- `units` · `adv` `几乎，差不多`: `units:unit-01:almost` ↔ `units:unit-17:nearly`
- `units` · `adj` `聪明的`: `units:unit-05:clever` ↔ `units:unit-24:smart`
- `roots` · clue `表示“预先”`: `roots:prefixes:fore` ↔ `roots:prefixes:pre`
- `roots` · clue `表示“写”`: `roots:word-roots:gram` ↔ `graph` ↔ `scrib`

Duplicate-spelling IDs (progress follows the entry, not the spelling):
`units:unit-17:miss` (v, 错过；想念) vs `units:unit-17:miss-2` (n, Miss …小姐).

## Answer payloads (backend contract)

`POST /api/answers` (auth) body `{entryId, mode, answer, sessionId?}`; `mode` ∈
`en-zh | zh-en | spelling` (not `mixed`). Response:

```json
{
  "correct": true,
  "entryId": "units:unit-01:abroad",
  "mode": "en-zh",
  "correctAnswer": { "term": "abroad", "clue": "在国外；到国外", "pos": ["adv"] },
  "progress": {
    "entryId": "units:unit-01:abroad", "status": "learning", "learned": false,
    "correctStreak": 1, "seen": 1, "correct": 1, "wrong": 0,
    "lastAnsweredAt": "2026-…Z"
  },
  "mistakeActive": false
}
```

- `en-zh`: `answer` = the selected option's displayed gloss. Accepted: full gloss
  `pos.join('/') + ' ' + clue` (e.g. `adv 在国外；到国外`, `n 飞机`) **or** clue alone
  (`在国外；到国外`, `飞机`). Server normalization: NFKC, lowercase, trim, collapse
  whitespace, normalize spaces around `/`.
- `zh-en` / `spelling`: `answer` = raw term selected/typed. Accepted set = normalized
  variants (entry `variants` + `term`) of the target **and** same-gloss-key entries in
  the same library. Normalization: NFKC, lowercase, curly apostrophes → `'`, unicode
  dashes + hyphen → space, `. , ( )` → space, strip apostrophes, collapse whitespace,
  trim (old engine rules). Examples: `ABROAD`, ` abroad `, `advertisement`,`ad`,
  `advertisement/ad`, `maths`, `mathematics`, `plane` for target `aeroplane`, `pre-`
  for target `fore-`.
- Empty/whitespace or >500 chars `answer` → 400 `VALIDATION_ERROR`; unknown entry → 404.
- Duplicate `(sessionId, entryId)` → 409 `ALREADY_ANSWERED`, **no state changes**.
  Entry not in the session → 400 `ENTRY_NOT_IN_SESSION`, no state changes. No
  `sessionId` = progress-only answer (every call counts as a new answer).
- State rules: correct → `correctStreak +1`, learned iff `correctStreak >= 2`
  (`status:"learned"`); wrong → `correctStreak 0`, `learned=false`, mistake row
  `active=1`; a learned mistake's row is deactivated (`active=0`, `resolved_at` set) and
  is not returned by `GET /api/mistakes`. Invariant: never `active=1 AND learned=1`.
- Learned status persists per user + entry (any mode, any session).

## Session fixtures (backend contract)

`POST /api/sessions` body `{scopeType, libraryId?, groupId?, mode, plannedCount}` →
201 `{session:{id, libraryId, scopeType, scopeId, groupId, mode, plannedCount, entryIds,
status:"active", correct, total, startedAt, completedAt}}`.

| Case | Request | Expected |
|---|---|---|
| Group 10 / 20 | `{scopeType:"group", libraryId:"units", groupId:"unit-01", mode:"en-zh", plannedCount:10}` | 201; `entryIds.length` 10 / 20; all in `unit-01` |
| Group All | same with `plannedCount:"all"` | `entryIds.length` 58 = every `unit-01` entry; `plannedCount` 58 |
| Group cap | `prefixes` with `plannedCount:20` | resolved `plannedCount` 19; `entryIds.length` 19 |
| Group All (topic) | `topic-07`, `plannedCount:"all"` | 87 entries |
| Library 10/20 | `{scopeType:"library", libraryId:"units", mode:"mixed", plannedCount:20}` | 20 entryIds from `units`; `scopeId:"all"` |
| Library All | `plannedCount:"all"` or `null` | 400 `VALIDATION_ERROR` |
| Mistakes All | `{scopeType:"mistakes", mode:"en-zh", plannedCount:"all"}` (or `null`) | `entryIds` = all active mistakes; 409 `NO_MISTAKES` when none |
| Mistakes 10/20 | `plannedCount:10` | 400 `VALIDATION_ERROR` |
| Invalid | count `0, -1, 5, 11, 21, 1000`, unknown group/library, mode `nope` | 400/404 JSON; no session row |

`POST /api/answers` with `sessionId` tracks `correct`/`total` on the session;
`POST /api/sessions/:id/complete` (no body) → 200 `{session}` (`status:"completed"`,
`completedAt`); repeat → 409 `SESSION_NOT_ACTIVE`; unknown/not owned → 404
`SESSION_NOT_FOUND`. `GET /api/sessions?limit=&status=` → `{sessions:[…]}` own only,
newest first.

## Auth fixtures (backend contract)

- `POST /api/auth/register` `{username, email, password}` → 201 `{user}` + `Set-Cookie:
  ket_session=…; HttpOnly; SameSite=Lax; Path=/; Max-Age=…`. `user` = `{id, username,
  email, autoPlayAudio, createdAt}` only. Errors: 400 `VALIDATION_ERROR` (with
  `error.details`), 409 `USERNAME_TAKEN` / `EMAIL_TAKEN`.
- `POST /api/auth/login` `{identifier, password}` → 200 `{user}` + cookie; 401
  `INVALID_CREDENTIALS` (same for unknown user/bad password).
- `POST /api/auth/logout` → 200 `{ok:true}`, deletes `auth_sessions` row + clears cookie
  → replaying the old cookie gives 401 `UNAUTHENTICATED`.
- `GET /api/auth/me` → `{user}` or 401 `UNAUTHENTICATED`.
- `PATCH /api/auth/settings` `{autoPlayAudio: boolean}` only → 200 `{user}`; anything
  else (unknown field, non-boolean, empty) → 400 `VALIDATION_ERROR`.
- `POST /api/auth/change-password` `{currentPassword, newPassword}` → 200 `{ok:true}`;
  keeps the current session, revokes the user's other sessions.
- DB: `users.password_hash` bcrypt (`$2a$`/`$2b$`, 60 chars); `auth_sessions` rows
  (id, user_id, expires_at).

## Database tables (from `server/migrations/001_initial_schema.sql`)

`schema_migrations`, `libraries`, `groups`, `entries`, `users`, `auth_sessions`,
`user_entry_progress` (PK user_id+entry_id; `learned`, `correct_streak`, `seen_count`,
`correct_count`, `wrong_count`, `last_answered_at`, `learned_at`), `user_mistakes`
(PK user_id+entry_id; `active`, `mistake_count`, `first_mistaken_at`,
`last_mistaken_at`, `resolved_at`), `user_mode_stats` (PK user_id+library_id+mode;
`correct_count`, `total_count`), `user_daily_stats` (PK user_id+stat_date;
`answered_count`, `correct_count`), `test_sessions` (id, user_id, library_id,
scope_type, group_id, mode, planned_count, entry_ids JSON, status, answered_count,
correct_count, started_at, completed_at), `test_session_answers` (PK session_id+
entry_id; user_id, mode, correct, answered_at).

There is deliberately **no day-streak / practice-days column** anywhere; the only
streak is the per-entry `correct_streak` (surfaced as `correctStreak`). `user_daily_stats`
/ `dailyStats` / `summary.today` / `summary.dailyGoal` are soft stats only.

## Reset procedure

```
node qa/tools/run-mysql-harness.mjs          # drop/recreate ket_words_test, migrate, seed, idempotency, smoke
node qa/tools/run-mysql-harness.mjs --no-start  # DB preparation only
node qa/tools/reset-test-db.mjs              # same DB preparation step alone
node qa/tools/reset-test-db.mjs --reseed     # keep DB, re-run migrate + seed (idempotency)
```

The harness uses the backend's own commands; it never edits `server/` or `src/`.
