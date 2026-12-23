# KET Words API reference

> This is the developer-facing copy of the backend contract. The source of
> truth maintained next to the implementation is [`server/API.md`](../server/API.md);
> keep the two in sync whenever an endpoint changes.

Base URL: same origin as the app. In development Vite proxies `/api` to
`http://127.0.0.1:3001`; in production this server serves the built frontend
and the API from the same origin. All request and response bodies are JSON
(`Content-Type: application/json`), and every `/api` response carries
`Cache-Control: no-store`.

This document is the integration contract for the frontend and for QA. It
describes the endpoints implemented in `server/src/routes/**`.

## Errors

Every non-2xx API response has one envelope:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Request validation failed.", "details": [ { "field": "username", "message": "Choose a username." } ] } }
```

- `details` is present for `VALIDATION_ERROR` and is a list of `{ field, message }`.
- Unknown JSON fields are rejected (`400 VALIDATION_ERROR`, `field` = the key).
- Request bodies must be a JSON object; arrays/primitives/null are rejected.
- Malformed JSON -> `400 INVALID_JSON`; body over 100 kB -> `413 PAYLOAD_TOO_LARGE`.
- Unexpected errors are logged server-side and returned as `500 INTERNAL_ERROR`
  (or `503 DATABASE_UNAVAILABLE` when MySQL cannot be reached); no stack traces
  or SQL details are returned.

| HTTP | `error.code` | Meaning |
|---:|---|---|
| 400 | `VALIDATION_ERROR` | Missing/invalid field, unknown field, wrong type, bad query param |
| 400 | `INVALID_JSON` / `INVALID_REQUEST` | Body is not JSON / malformed URL |
| 400 | `ENTRY_NOT_IN_SESSION` | `sessionId` given but the entry is not in that session's planned `entryIds` |
| 400 | `INVALID_CURRENT_PASSWORD` | `change-password` current password is wrong |
| 401 | `UNAUTHENTICATED` | Missing, invalid, expired, revoked, or logged-out session cookie |
| 401 | `INVALID_CREDENTIALS` | Wrong login identifier or password |
| 404 | `NOT_FOUND` / `LIBRARY_NOT_FOUND` / `GROUP_NOT_FOUND` / `ENTRY_NOT_FOUND` / `SESSION_NOT_FOUND` | Missing resource. Sessions not owned by the caller also return `404 SESSION_NOT_FOUND` |
| 409 | `USERNAME_TAKEN` | Registration conflict (case-insensitive) |
| 409 | `ALREADY_ANSWERED` | `(sessionId, entryId)` already answered; nothing changed |
| 409 | `SESSION_NOT_ACTIVE` | Session already completed |
| 409 | `NO_MISTAKES` | Tried to start a `mistakes` session with no active mistakes |
| 409 | `EMPTY_SCOPE` | Defensive: the selected library/group/all-libraries pool has no entries |
| 413 | `PAYLOAD_TOO_LARGE` | Body exceeds the JSON limit |

## Authentication

- Cookie name: `SESSION_COOKIE_NAME` (default `ket_session`).
- Cookie flags: `HttpOnly; SameSite=Lax; Path=/; Max-Age=<SESSION_TTL_HOURS*3600>; Secure` (Secure defaults to `NODE_ENV=production`; `COOKIE_SECURE=false` disables it).
- Value: HS256 JWT signed with `JWT_SECRET`, payload `{ sub: userId, sid }`, expiry `SESSION_TTL_HOURS`. The `sid` must still exist in `auth_sessions` (and not be expired), so logout and password change revoke cookies immediately.
- Every user-owned endpoint requires the cookie. Missing/invalid cookies get `401 UNAUTHENTICATED`.

### User JSON

```json
{ "id": "uuid", "username": "Alice", "autoPlayAudio": true, "defaultMode": "en-zh", "createdAt": "2026-12-20T14:00:00.000Z" }
```

- `autoPlayAudio` is always a boolean (default `false`).
- `defaultMode` is always present: the account's default test mode, exactly one
  of `"en-zh"`, `"zh-en"`, `"spelling"`, or `"mixed"`. New accounts and accounts
  that existed before migration `002_default_mode` start with `"en-zh"`. The
  client uses it to preselect the mode in the test launcher; `POST /api/sessions`
  still takes an explicit `mode` for each test. A per-test mode override exists
  only in the client's mounted launcher state: it is not sent to the settings
  endpoint and never changes `defaultMode`.
- The same User JSON (exactly these five keys) is returned by register, login,
  `GET /api/auth/me`, and `PATCH /api/auth/settings`.
- `password_hash` is never returned.

### POST `/api/auth/register`

Body: `{ "username": string, "password": string }` (no other fields; a supplied email field is an unknown field and is rejected).

- `username`: trimmed, 3-32 chars, regex `^[A-Za-z0-9_][A-Za-z0-9_.-]{2,31}$`; case is preserved, uniqueness is case-insensitive.
- `password`: any non-empty password that is not all whitespace; there is no minimum length (practical max 100,000 characters, bounded by the request body). Passwords over 72 UTF-8 bytes are SHA-256 pre-hashed before bcrypt and stored with a `bcrypt-sha256$` marker; shorter passwords use standard bcrypt.
- Success: `201 { "user": User }` and sets the session cookie (user is logged in). New accounts start with `autoPlayAudio: false` and `defaultMode: "en-zh"`.
- Conflicts: `409 USERNAME_TAKEN` (checked case-insensitively).

### POST `/api/auth/login`

Body: `{ "identifier": string, "password": string }`. `identifier` is the username,
matched case-insensitively and trimmed.

- Success: `200 { "user": User }`, sets a new session cookie. Multiple logins create independent sessions.
- Failure: `401 INVALID_CREDENTIALS` with the same message for unknown account and wrong password.
- Shared guest account: migration `003_guest_account.sql` provisions one normal
  user row when no account named `guest` exists. On a fresh database that row has
  username `guest`, password `12345678`, `defaultMode: "en-zh"`,
  `autoPlayAudio: false`, and the fixed UUID
  `b33293d5-21fc-4a30-927b-a9a2d167e16c`; an existing guest-named account is used
  as-is. Logging in with the username returns the same `user.id` and the normal
  session cookie; there is no separate guest endpoint or token. Every guest login
  shares that one row, so progress, mistakes, and settings (including the
  auto-play switch and any password change) are shared across guest sessions by
  design. Registering with username `guest` is handled by the usual uniqueness
  check (`409 USERNAME_TAKEN`).

### POST `/api/auth/logout`

No body required. Deletes the auth session referenced by the current cookie (if
valid), clears the cookie (`Max-Age=0`/past expiry), and returns
`200 { "ok": true }`. Replaying the old cookie afterwards -> `401 UNAUTHENTICATED`.
Other sessions of the same user remain valid.

### GET `/api/auth/me`

Requires auth. Returns `200 { "user": User }`.

### PATCH `/api/auth/settings`

Requires auth. Updates the caller's account settings. The body is a JSON object
with **at least one** of these two fields (both may be sent together):

| Field | Type | Rules |
|---|---|---|
| `autoPlayAudio` | boolean | `true` or `false` only — `0`, `1`, `"true"`, `null`, arrays, and objects are rejected. Persists the per-user en-zh auto-play word audio switch. |
| `defaultMode` | string | Exactly one of `"en-zh"`, `"zh-en"`, `"spelling"`, `"mixed"` — lower-case, no surrounding whitespace, no other value. Persists the account's default test mode. |

- Any other key is rejected; unknown fields are never ignored.
- Neither field (`{}`) -> `400 VALIDATION_ERROR` with
  `details: [{ "field": "body", "message": "At least one of autoPlayAudio or defaultMode is required." }]`.
- A wrong type or an invalid mode -> `400 VALIDATION_ERROR` naming that field:
  `field: "autoPlayAudio"` ("autoPlayAudio must be a boolean when provided.") or
  `field: "defaultMode"` ("defaultMode must be one of \"en-zh\", \"zh-en\", \"spelling\", or \"mixed\".").
- Validation is all-or-nothing: if any field in the body is invalid (including an
  unknown key or an identity field such as `userId`), **no** setting is changed.
  Settings are always scoped to the authenticated account, so one user can never
  change another user's settings.
- Only the supplied settings are written: `{ "autoPlayAudio": true }` leaves
  `defaultMode` untouched and `{ "defaultMode": "zh-en" }` leaves `autoPlayAudio`
  untouched. Sending both updates both in one statement.
- Success: `200 { "user": User }` with the persisted values re-read from the
  database. The same values are returned by `GET /api/auth/me` and a fresh
  login, and they survive logout and server restarts.
- Unauthenticated -> `401 UNAUTHENTICATED`.

Examples:

```json
PATCH /api/auth/settings
{ "defaultMode": "mixed" }

200 { "user": { "id": "uuid", "username": "Alice", "autoPlayAudio": false, "defaultMode": "mixed", "createdAt": "2026-12-20T14:00:00.000Z" } }
```

```json
PATCH /api/auth/settings
{ "autoPlayAudio": true, "defaultMode": "zh-en" }

200 { "user": { "id": "uuid", "username": "Alice", "autoPlayAudio": true, "defaultMode": "zh-en", "createdAt": "2026-12-20T14:00:00.000Z" } }
```

### POST `/api/auth/change-password`

Requires auth. Body: `{ "currentPassword": string, "newPassword": string }`.

- Wrong current password -> `400 INVALID_CURRENT_PASSWORD`.
- `newPassword` follows the registration password policy -> `400 VALIDATION_ERROR`.
- Success: `200 { "ok": true }`. Updates the bcrypt hash, keeps the current
  session, and deletes all other auth sessions of that user (other devices are
  logged out). The OLD password stops working for new logins.

## Vocabulary (public)

- `GET /api/health` -> `200 { ok: true, status: "ok", database: "up", timestamp }`; when MySQL is unreachable -> `503 { ok: false, status: "error", database: "down", timestamp, error: { code: "DATABASE_UNAVAILABLE", message } }`.
- `GET /api/libraries` -> `200 { libraries: [{ id, title, titleZh, description, order, groupCount, entryCount }] }` order `units`, `topics`, `roots`.
- `GET /api/libraries/:libraryId` -> `200 { library, groups: [{ id, order, title, titleZh?, entryCount }], entries: Entry[] }`; unknown id -> `404 LIBRARY_NOT_FOUND`.
- `Entry` is exactly `{ id, bank, groupId, term, variants, pos, clue }`, ordered by the source dataset. `groups` have `titleZh` only when the source defines it.

## POST `/api/answers`

Requires auth. Records exactly one answer, evaluates it on the server, and
updates all user-owned tables in one transaction.

Request:

```json
{ "entryId": "units:unit-01:able", "mode": "en-zh", "answer": "adj 有能力的", "sessionId": "optional-uuid" }
```

- `entryId`: required string; unknown -> `404 ENTRY_NOT_FOUND`.
- `mode`: required, one of `en-zh`, `zh-en`, `spelling` (`mixed` is not a valid answer mode; each question in a mixed test uses its own practice mode).
- `answer`: required string, 1-500 chars, not blank. Empty/whitespace-only -> `400 VALIDATION_ERROR`.
- `sessionId`: optional. Omit it for progress-only answers. When present, the
  session must exist, belong to the caller, and be `active`; otherwise
  `404 SESSION_NOT_FOUND` / `409 SESSION_NOT_ACTIVE`.

### Correctness rules

All comparison is server-side; the client sends what the learner chose/typed.

- **en-zh**: `answer` is the displayed gloss (the app's `getGloss(entry)`:
  `pos.join('/') + ' ' + clue`, e.g. `"adj 有能力的"`). A clue-only answer
  (`"有能力的"`) is also accepted. Normalisation: NFKC, lower-case, trim,
  collapse whitespace, remove spaces around `/` in the POS prefix. Accepted if
  the normalised answer equals the full gloss or the clue of the target entry,
  or of any entry in the **same library** with the same gloss key (POS tokens
  lower-cased and order-insensitive + whitespace-normalised clue). So
  same-meaning synonyms and `n/v` vs `v/n` glosses count.
- **zh-en** and **spelling**: `answer` is the selected English term / typed
  text. Normalisation (identical to the old app's `normalizeAnswer`): NFKC,
  lower-case, curly apostrophes -> `'`, Unicode dashes and hyphen -> space,
  `. , ( )` -> space, apostrophes removed, whitespace collapsed, trimmed.
  Accepted if the normalised answer equals the normalised `variants` of the
  target entry **or of any same-gloss-key entry in the same library**. The
  library boundary is never crossed. Examples: `"advertisement"`, `"ad"` and
  `"advertisement/ad"` all pass for `advertisement/ad`; `"pre"` passes for
  `pre-`; `"nearly"` passes for `almost` (same-bank synonym); `"frightened"`
  (a topics synonym) does **not** pass for units `afraid`.

### LEARNED and mistake rules

- Per-entry `correctStreak` = consecutive correct answers for that entry.
  Correct: `+1`. Wrong: reset to `0`.
- `learned` is exactly `correctStreak >= 2`. `status` is `"learned"` when
  learned, otherwise `"learning"` (progress rows only exist after an answer).
  This global logic is unchanged.
- Wrong answer: resets the global streak, sets `learned = false`, and in **any
  scope** — library, group, all-libraries, mistakes, or an unscoped answer
  without `sessionId` (including Review Words attempts) — creates or reactivates
  the entry in `user_mistakes` (`active = 1`, `mistake_count + 1`,
  `last_mistaken_at = now`, `resolved_at = NULL`, `mistakes_correct_streak = 0`;
  the first row sets `first_mistaken_at`).
- **Strict MISTAKES-only mistake clearing** (migration
  `006_mistakes_streak.sql`): `user_mistakes` carries its own internal
  `mistakes_correct_streak`, completely independent of the global
  `correctStreak` / `learned` and never returned by any endpoint. Only a correct
  answer that carries a `sessionId` for an active session owned by the caller
  with `scope_type = 'mistakes'` and has an active mistake row increments this
  streak: the first consecutive correct leaves the row active with streak 1, and
  the second consecutive correct resolves it (`active = 0`, `resolved_at = now`,
  streak reset to 0). A wrong answer resets the streak to 0 as above. Correct
  answers in library/group/all-libraries sessions and unscoped answers **neither
  increment nor clear** the streak and never resolve an active mistake, even
  when they make the entry globally LEARNED. A correct answer for an entry with
  no active mistake row never creates a row, increments, or resolves anything.
- **Active mistakes** are exactly the `user_mistakes` rows with `active = 1`.
  They are independent of global LEARNED: an entry can be globally learned while
  its row stays active, and it remains visible in `GET /api/mistakes`, counted
  by `summary.activeMistakes`, and selected by `scopeType: "mistakes"` sessions.
  A resolved row (`active = 0`) is kept for history; a later wrong answer
  reactivates it with a fresh streak 0. Global LEARNED alone never clears it.
- `learned_at` is set when an entry becomes learned and cleared when it stops
  being learned.

### Transactional side effects (all-or-nothing)

1. `user_entry_progress`: `learned`, `correct_streak`, `seen_count`, `correct_count`, `wrong_count`, `last_answered_at`, `learned_at`.
2. `user_mistakes`: as above.
3. `user_mode_stats` (`user_id`, `library_id` of the entry, submitted `mode`): `total_count + 1`, `correct_count + correct`.
4. `user_daily_stats` (`user_id`, current UTC date `YYYY-MM-DD`): `answered_count + 1`, `correct_count + correct`.
5. With `sessionId`: inserts `test_session_answers (session_id, entry_id, ...)` and increments the session's `answered_count` (+1) and `correct_count` (+correct).

Session-linked rules:

- A `(sessionId, entryId)` pair can be answered only once. A second attempt ->
  `409 ALREADY_ANSWERED` and **no** state changes (the primary key on
  `test_session_answers` enforces this; progress, stats, and session totals are
  untouched).
- An `entryId` that is not in the session's planned `entryIds` ->
  `400 ENTRY_NOT_IN_SESSION` and no state changes.
- These checks, and the session status/ownership check, run before any write.
- Answers without `sessionId` have no duplicate protection: every call counts.

Success: `200`

```json
{
  "correct": true,
  "entryId": "units:unit-01:able",
  "mode": "en-zh",
  "correctAnswer": { "term": "able", "clue": "有能力的", "pos": ["adj"] },
  "progress": {
    "entryId": "units:unit-01:able",
    "status": "learning",
    "learned": false,
    "correctStreak": 1,
    "seen": 1,
    "correct": 1,
    "wrong": 0,
    "lastAnsweredAt": "2026-12-20T14:20:00.000Z"
  },
  "mistakeActive": false
}
```

`mistakeActive` is true while the entry's `user_mistakes` row is active
(`active = 1`), including when the entry is globally LEARNED; it is false after
the second consecutive MISTAKES-scoped correct answer (or when no active row
exists). There are no day-streak fields in this or any response.

## GET `/api/progress`

Requires auth. Returns only the caller's data.

```json
{
  "entries": {
    "units:unit-01:able": {
      "entryId": "units:unit-01:able",
      "status": "learning",
      "learned": false,
      "correctStreak": 1,
      "seen": 6,
      "correct": 4,
      "wrong": 2,
      "lastAnsweredAt": "2026-12-20T14:20:00.000Z"
    }
  },
  "summary": {
    "totalEntries": 2843,
    "practised": 6,
    "learned": 3,
    "learning": 3,
    "new": 2837,
    "totalAnswers": 22,
    "correctAnswers": 16,
    "accuracy": 73,
    "today": { "date": "2026-12-20", "answered": 22, "correct": 16 },
    "activeMistakes": 3,
    "testsCompleted": 0
  },
  "modeStats": {
    "units": { "en-zh": { "correct": 1, "total": 2 }, "zh-en": { "correct": 0, "total": 0 }, "spelling": { "correct": 0, "total": 0 } },
    "topics": { "en-zh": { "correct": 0, "total": 0 }, "zh-en": { "correct": 0, "total": 0 }, "spelling": { "correct": 0, "total": 0 } },
    "roots": { "en-zh": { "correct": 0, "total": 0 }, "zh-en": { "correct": 0, "total": 0 }, "spelling": { "correct": 0, "total": 0 } }
  },
  "dailyStats": [ { "date": "2026-12-20", "answered": 22, "correct": 16 } ],
  "sessions": [ /* latest 20 completed sessions, same shape as GET /api/sessions */ ]
}
```

- `entries` contains only entries the user has answered (`seen > 0`).
- `summary.practised = learned + learning`; `new = totalEntries - practised`.
- `accuracy` is a rounded integer percentage `0-100`, or `null` when no answers exist.
- `totalAnswers`/`correctAnswers` are sums of per-entry `seen`/`correct`.
- `today` uses the **UTC** date and carries today's `answered`/`correct` totals and the chart's end date. There is no daily-goal setting or `dailyGoal` field.
- `activeMistakes` counts every active mistake row (`active = 1`), including
  learned-but-active rows; `testsCompleted` counts completed test sessions.
- `modeStats` is zero-filled for every library (`units`, `topics`, `roots`) and practice mode (`en-zh`, `zh-en`, `spelling`).
- `dailyStats` is ascending by date and includes only days with answers.
- **There is deliberately no day-streak data.** No `streak`, `dayStreak`, `practiceDays`, or similar key exists in any response. The only streaks are the per-entry `correctStreak` (2 consecutive correct = LEARNED) and the internal `user_mistakes.mistakes_correct_streak` (strict MISTAKES-only clearing; never exposed; migration 006).

## GET `/api/ranking`

Requires auth. Missing/invalid cookie -> `401 UNAUTHENTICATED`. No query
parameters. Returns the Progress-page leaderboard across **all** libraries:

```json
{
  "entries": [
    { "rank": 1, "username": "alice", "learned": 12, "learning": 3, "isCurrentUser": false },
    { "rank": 2, "username": "guest", "learned": 2, "learning": 0, "isCurrentUser": true }
  ],
  "currentUser": { "rank": 2, "username": "guest", "learned": 2, "learning": 0, "isCurrentUser": true },
  "totalUsers": 17,
  "topLimit": 10
}
```

- Counts are per account and span all libraries: `learned` = the number of
  `user_entry_progress` rows with `learned = 1`; `learning` = the number of rows
  with `learned = 0` and `seen_count > 0`. An account with no progress has
  `learned: 0, learning: 0`.
- Every registered account is ranked, including the shared `guest` account.
  `totalUsers` is the number of registered accounts.
- Order: `learned` DESC, then `learning` DESC. Accounts with equal
  (`learned`, `learning`) share a competition rank (for example 1, 2, 2, 4):
  the rank is 1 + the number of accounts with strictly better counts. Username
  (case-insensitive) and then user id order the displayed ties only; they never
  change the rank.
- `entries` is the top 10 in that order (`topLimit: 10`); ties at the cutoff are
  resolved by the display order. `currentUser` is always the caller's own row,
  even when the caller is outside the top 10, and may duplicate its `entries`
  row. `isCurrentUser` is `true` only on the caller's row(s).
- Each row has exactly the keys `rank`, `username`, `learned`, `learning`, and
  `isCurrentUser`. Passwords/hashes and private account data are never returned.
- Read-only: no progress, session, or account row is changed.

## GET `/api/mistakes`

Requires auth. Returns **all** of the caller's active mistakes
(`user_mistakes.active = 1`), newest `last_mistaken_at` first, regardless of the
entries' global LEARNED state:

```json
{
  "mistakes": [
    {
      "entryId": "topics:topic-05:maths-mathematics",
      "mistakeCount": 1,
      "firstMistakenAt": "2026-12-20T14:20:00.000Z",
      "lastMistakenAt": "2026-12-20T14:20:00.000Z",
      "entry": { "id": "topics:topic-05:maths-mathematics", "bank": "topics", "groupId": "topic-05", "term": "maths/mathematics", "variants": ["maths/mathematics", "maths", "mathematics"], "pos": ["n"], "clue": "数学" },
      "progress": { "learned": true, "correctStreak": 2, "seen": 4, "correct": 3, "wrong": 1 }
    }
  ]
}
```

`entry` is the full app `Entry`. The response key set is unchanged: no
mistakes-only streak value or other new field is returned.

- `progress` carries the entry's real global values, so `learned` may be `true`
  (`correctStreak >= 2`) while the mistake row is still active. Active rows are
  never filtered out because the entry is globally learned.
- Active rows include learned-but-active entries. A mistake is cleared only by
  two consecutive correct answers inside active MISTAKES-scoped sessions (see
  "LEARNED and mistake rules"); correct answers in other scopes and unscoped
  answers leave it active.
- Resolved mistakes (`active = 0`) are kept in the database for history but are
  never returned here. A later wrong answer reactivates the row.

## Sessions

A session records a planned test and the answers submitted with its id. Its
`entryIds` are the planned questions **in question order**; each id is unique.

### Session JSON

```json
{
  "id": "uuid",
  "libraryId": "units",
  "scopeType": "library",
  "scopeId": "all",
  "groupId": null,
  "mode": "mixed",
  "plannedCount": 10,
  "entryIds": ["units:unit-01:able", "..."],
  "status": "active",
  "correct": 0,
  "total": 0,
  "startedAt": "2026-12-20T14:20:00.000Z",
  "completedAt": null
}
```

- `scopeType`: `library` | `group` | `libraries` | `mistakes`.
- `scopeId`: `"all"` for a library or all-libraries test, the group id for a group test, `"mistakes"` for a mistake re-test.
- `plannedCount`: the resolved number of planned questions (`entryIds.length`) — the requested 10/20/30/50 for a library or all-libraries test or 10/20/30 for a group, the pool size when smaller, or the full pool for All.
- `correct` / `total`: tracked answers so far (on completion, the final correct/answered counts).
- `total` is **not** the planned count.

### POST `/api/sessions`

Requires auth. Body fields: `scopeType`, `mode`, `plannedCount` (required),
`libraryId`, `groupId`, and optional `shuffle` (boolean, default `false`).
Unknown fields -> `400 VALIDATION_ERROR`.

| `scopeType` | `libraryId` | `groupId` | `mode` | `plannedCount` | Pool / behavior |
|---|---|---|---|---|---|
| `library` | required, must exist | must be omitted/null | `en-zh`/`zh-en`/`spelling`/`mixed` | `10`, `20`, `30`, or `50` only; `"all"`, `null`, missing -> 400 | all entries of the library; ordered New (unseen) -> Learning (seen, not learned) -> Learned. A numeric selection (10/20/30/50) fills New first, then Learning, then Learned, taking lower tiers only to reach the size; picks randomly within each tier, and selection does not depend on `shuffle`. Size = min(requested, pool size); saved order follows the tier order, with each tier in source order when `shuffle` is false and randomized within its tier when true |
| `group` | required, must exist | required, must exist in the library | same | `10`, `20`, `30`, `"all"`, or `null` (`null`/`"all"` = every entry in the group); missing/other -> 400 | entries of that group; 10/20/30 use the same New -> Learning -> Learned priority selection; All selects every entry and orders them New -> Learning -> Learned; saved order follows the tier order, with each tier in source order when `shuffle` is false and randomized within its tier when true; size = min(requested, group size) or full group size |
| `libraries` | must be absent or `null`; any non-null value -> 400 | must be absent or `null`; any non-null value -> 400 | same | `10`, `20`, `30`, or `50` only; missing/`"all"`/`null`/other -> 400 | one test over **all** entries of all three libraries (units, topics, roots). Same New -> Learning -> Learned tier priority and fill-to-requested-count behavior as `library`; picks randomly within each tier and size = min(requested, pool size). Saved order follows tier order, with each tier in source order when `shuffle` is false (source order = library order units, topics, roots, then entry order within each library) and randomized within its tier when true. Session row: `scope_type = 'libraries'`, `library_id = NULL`, `group_id = NULL`; the Session view has `scopeType: "libraries"`, `libraryId: null`, `groupId: null`, `scopeId: "all"` |
| `mistakes` | optional library filter (must exist if given) | must be omitted/null | same | `"all"` or `null` only; missing/numeric/other -> 400 | every active mistake row for the caller, including globally learned-but-active entries (optionally filtered to `libraryId`); saved order is newest mistake first when `shuffle` is false and randomized when true; empty -> `409 NO_MISTAKES` |

- `shuffle` (optional boolean): when `true`, the saved question order is
  randomized **within each learning tier** for library/group/all-libraries
  sessions (for group All, every entry is still included and tiers are never
  interleaved); for mistakes it randomizes the whole pool. When omitted or
  `false`, the order is deterministic (tier order then source order for
  library/group/all-libraries, newest-first for mistakes). Shuffle never changes
  which entries are selected, and never moves an entry into another tier.
  `entryIds` are already in question order, so the client renders them as
  returned. The app sends `shuffle` explicitly and defaults it to **On** in the
  UI.
- Non-boolean `shuffle` values -> `400 VALIDATION_ERROR`.

- Unknown library -> `404 LIBRARY_NOT_FOUND`; unknown group -> `404 GROUP_NOT_FOUND`.
- Success: `201 { "session": Session }` with `status: "active"`, `correct: 0`, `total: 0`, `completedAt: null`.
- Mode `"mixed"` is a planning/session label; each submitted answer still uses one of the three practice modes.

### GET `/api/sessions`

Requires auth. Query params (optional):

- `status`: `all` (default) | `active` | `completed`.
- `limit`: integer 1-50 (default 20).

Invalid values -> `400 VALIDATION_ERROR` with `details` naming `status`/`limit`.
Returns `200 { "sessions": Session[] }` — only the caller's sessions, newest
`startedAt` first. (For the progress page, `GET /api/progress` already embeds
the latest 20 completed sessions.)

### POST `/api/sessions/:id/complete`

Requires auth. No body required.

- Not found or owned by another user -> `404 SESSION_NOT_FOUND`.
- Already completed -> `409 SESSION_NOT_ACTIVE`.
- Success: `200 { "session": Session }` with `status: "completed"`,
  `completedAt` set, and `correct`/`total` taken from the answers tracked
  through `POST /api/answers` with this `sessionId`. Completing with no tracked
  answers is allowed and records `correct: 0, total: 0`.
- After completion, further answers with this `sessionId` -> `409 SESSION_NOT_ACTIVE` and no state changes.

## Recommended frontend flow

1. `POST /api/auth/register` or `/api/auth/login` (cookie stored by the browser; `credentials: 'same-origin'` or `'include'` for the Vite proxy origin).
2. `GET /api/auth/me` to restore the user, `autoPlayAudio`, and `defaultMode`; unauth -> show login/register.
3. `GET /api/libraries` and `GET /api/libraries/:id` to load vocabulary; `GET /api/progress` / `GET /api/mistakes` for state; `GET /api/ranking` for the Progress-page leaderboard (top 10 plus the caller's own row).
4. Start a test with `POST /api/sessions` (optionally with `shuffle: true`); build questions for the returned `entryIds` in that order — the server has already applied the shuffle.
5. For each answered question call `POST /api/answers` once with `{ entryId, mode, answer, sessionId }`; use the response (`correct`, `progress.learned`, `progress.correctStreak`, `mistakeActive`) for feedback.
6. `POST /api/sessions/:id/complete` after the last question, then refresh `GET /api/progress` (or update from responses).

## Notes and limits

- All timestamps are UTC ISO 8601; daily totals use the UTC date (`today.date` is `YYYY-MM-DD`).
- Passwords are hashed with bcrypt (bcryptjs, cost 10). `password_hash` never leaves the server.
- Sessions are revoked server-side on logout and on password change; expired `auth_sessions` rows are rejected by the lookup (`expires_at > now`).
- There is no login rate limiter in this app; put a proxy/rate limit in front of a public deployment.
- The vocabulary and health endpoints are public; every user-owned endpoint requires the session cookie.
- The `users`, `auth_sessions`, `user_entry_progress`, `user_mistakes`, `user_mode_stats`, `user_daily_stats`, `test_sessions`, and `test_session_answers` tables are defined in `server/migrations/001_initial_schema.sql`. `users.default_mode` (and its `chk_users_default_mode` CHECK constraint) is added by `server/migrations/002_default_mode.sql`. `server/migrations/003_guest_account.sql` only inserts the single shared guest account (`guest` / password `12345678`); it adds no table, column, or endpoint. `server/migrations/004_libraries_scope.sql` only replaces the `chk_sessions_scope_type` CHECK constraint on `test_sessions` so `scope_type` may also be `libraries`; it adds no table or column. `server/migrations/005_remove_email.sql` only removes the legacy contact column and its unique key; it adds no table or endpoint. `server/migrations/006_mistakes_streak.sql` only adds the internal `user_mistakes.mistakes_correct_streak` column (`NOT NULL DEFAULT 0`) used for strict MISTAKES-only mistake clearing; it adds no table, endpoint, or API field. No table or column stores a day streak.

## Database migrations and runbook

Migration files live in `server/migrations/` and are applied in numeric-prefix
order by `pnpm db:migrate` (`node server/src/db/migrate.ts`). The target database
comes from `.env` (`DB_NAME`) or from environment variables supplied when the
command is run; the migrator creates the database when it is missing.

| File | What it does |
|---|---|
| `001_initial_schema.sql` | Creates `libraries`, `groups`, `entries`, `users`, `auth_sessions`, `user_entry_progress`, `user_mistakes`, `user_mode_stats`, `user_daily_stats`, `test_sessions`, and `test_session_answers`. |
| `002_default_mode.sql` | Adds `users.default_mode VARCHAR(16) NOT NULL DEFAULT 'en-zh'` (utf8mb4 binary collation) plus the `chk_users_default_mode` CHECK constraint allowing only `en-zh`, `zh-en`, `spelling`, `mixed`. Adding the column with a default backfills every existing account to `en-zh`. |
| `003_guest_account.sql` | Provisions the shared guest account when no account with username `guest` exists: id `b33293d5-21fc-4a30-927b-a9a2d167e16c`, username `guest`, bcrypt (cost 10) hash of `12345678`, `auto_play_audio = 0`, `default_mode = 'en-zh'`. An existing guest-named account is left untouched. The legacy contact value inserted by this historical migration is removed by 005 in the same run. It only inserts that one row; no schema or API change. |
| `004_libraries_scope.sql` | Replaces the `chk_sessions_scope_type` CHECK constraint on `test_sessions` with one that also allows `scope_type = 'libraries'` (`library`, `group`, `libraries`, `mistakes`). `chk_sessions_scope_columns` already forces `group_id` to be NULL for non-group scopes, and the API forces `library_id` to be NULL for all-libraries sessions. No table, column, or row is added or changed. |
| `005_remove_email.sql` | Drops the legacy `users.email` column and its `uq_users_email` unique key, guarded by `information_schema` so it is safe to rerun. Username is the sole login identifier and unique account key; no other column, row, progress, session, or setting is changed. |
| `006_mistakes_streak.sql` | Adds the internal `user_mistakes.mistakes_correct_streak INT UNSIGNED NOT NULL DEFAULT 0` column (after `active`) for the strict MISTAKES-only consecutive-correct streak, guarded by `information_schema` so rerunning is safe. Existing mistake rows start at 0; nothing is backfilled from global progress. No other table, column, row, endpoint, or API field is added or changed. |

Idempotency and safety:

- The runner records each applied file in `schema_migrations` with its SHA-256
  checksum and skips files that are already recorded, so `pnpm db:migrate` can be
  run repeatedly. Editing a migration after it was applied fails with a
  checksum-mismatch error; add a new migration instead. One narrow compatibility
  exception: `003_guest_account` was rewritten in place to detect the guest by
  username without changing any provisioned row. The runner recognizes that
  exact historical checksum, refreshes the recorded checksum, and skips SQL
  replay; any other modified applied migration still fails.
- `002_default_mode.sql` is also self-idempotent: every change is guarded by an
  `information_schema` check executed through prepared statements, so running
  the file by hand a second time is a no-op and never duplicates the column or
  the constraint. The CHECK is exact and case-sensitive (`'EN-ZH'` or `'Mixed'`
  are rejected by MySQL itself), and `NULL` is rejected by `NOT NULL`. One
  low-level nuance: `utf8mb4_bin` is a PAD SPACE collation, so a hand-written
  SQL statement can store a trailing-space value such as `'zh-en '`; the API
  rejects surrounding whitespace, so no application path can store it.
- `003_guest_account.sql` is self-idempotent by username: it inserts the guest
  row only when no account has the username `guest` (case-insensitive; the
  users collation makes `Guest`/`GUEST` count as that name), so running the file
  or `pnpm db:migrate` again is a no-op and never resets the guest's password,
  settings, or progress. An existing guest-named account is left untouched; it
  is the guest by name. Migration 005 then removes the legacy email column from
  `users`, so fresh and upgraded databases end with username-only accounts.
- `004_libraries_scope.sql` is self-idempotent: it drops `chk_sessions_scope_type`
  only when the constraint exists (`information_schema` guard) and then adds the
  widened constraint under the same name. Running the file by hand again, or
  re-running `pnpm db:migrate`, leaves the schema unchanged. It never deletes or
  rewrites session rows, and existing `library`/`group`/`mistakes` sessions
  remain valid.
- `006_mistakes_streak.sql` is self-idempotent: the `ADD COLUMN` is guarded by an
  `information_schema.COLUMNS` check, so hand-running the SQL again or
  re-running `pnpm db:migrate` is a no-op and preserves any non-zero streak
  values already written. It adds only the one column and never resets or
  deletes a mistake row.
- `pnpm db:seed` upserts vocabulary from `src/data/generated.ts` and verifies
  3 libraries / 76 groups / 2,843 entries. It does not touch `users`, sessions,
  progress, or settings, so re-running it is safe and preserves every account's
  `default_mode` and `autoPlayAudio`. `pnpm db:setup` runs migrate then seed.

Upgrade runbook (database already at `001_initial_schema` with existing accounts):

1. Back up the database (for example `mysqldump ... ket_words > backup.sql`).
2. Deploy the new server code together with
   `server/migrations/002_default_mode.sql`.
3. Run `pnpm db:migrate`. Expected output: `Applied migration 002_default_mode.sql`
   and `1 migration(s) applied, 1 already applied`. `001_initial_schema` is
   skipped (its checksum must be unchanged). No table is dropped, no row is
   deleted, and no vocabulary reseed is required.
4. Verify:
   - `SHOW COLUMNS FROM users LIKE 'default_mode';` -> `varchar(16)`, not null,
     default `en-zh`.
   - `SELECT default_mode, COUNT(*) FROM users GROUP BY default_mode;` -> every
     existing account is `en-zh` immediately after the upgrade.
   - `SELECT version FROM schema_migrations ORDER BY version;` -> includes
     `001_initial_schema` and `002_default_mode`.
   - Re-running `pnpm db:migrate` reports `0 migration(s) applied, 2 already applied`.
5. Start or reload the server. Existing users log in with the same credentials
   and receive `"defaultMode": "en-zh"` in register/login/`me`/settings
   responses. A user who changes the setting sees the new value after a reload,
   a fresh login, and a server restart.
6. New accounts created after the upgrade start with `en-zh` from the column
   default; no extra action is needed.

Shared guest account (`003_guest_account.sql`): on an existing database, run
`pnpm db:migrate` again after deploying the migration. A database at 001 + 002
applies 003, 004, 005 and 006 in one run (`4 migration(s) applied, 2 already
applied`); a database at 001-003 applies 004, 005 and 006. The migration only
inserts the guest row (or does nothing when an account with username `guest`
already exists) and never touches other accounts, progress, or settings. After
all six migrations, verify:

- `SHOW COLUMNS FROM users LIKE 'email';` -> no rows: migration 005 removed the
  legacy contact column.
- `SELECT id, username, auto_play_audio, default_mode FROM users WHERE username = 'guest';`
  -> one row: `b33293d5-21fc-4a30-927b-a9a2d167e16c`, `guest`, `0`, `en-zh`.
- `SELECT version FROM schema_migrations ORDER BY version;` -> includes all six
  migrations, including `003_guest_account`, `005_remove_email`, and
  `006_mistakes_streak`.
- `POST /api/auth/login` with `{"identifier":"guest","password":"12345678"}` ->
  `200` with the normal session cookie and `user.defaultMode: "en-zh"`,
  `user.autoPlayAudio: false`.
- Re-running `pnpm db:migrate` reports `0 migration(s) applied, 6 already applied`.

If migration 003 fails on a duplicate-key conflict (for example the fixed guest
id or a legacy contact value owned by another account), it made no changes;
rename or remove that conflicting account, then rerun `pnpm db:migrate`. A
pre-existing account named `guest` (any case) is the guest by name: migration 003
is a no-op and does not insert a second row.

All-libraries scope (`004_libraries_scope.sql`): on a database already at
`001`-`003`, deploy the new server code and run `pnpm db:migrate`. Expected
output: `Applied migration 004_libraries_scope.sql` and
`3 migration(s) applied, 3 already applied` (004, 005 and 006). Only the
`test_sessions` scope CHECK constraint is replaced; no
table, column, or row is added or changed. Verify:

- `SELECT CHECK_CLAUSE FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'chk_sessions_scope_type';`
  -> includes `'library'`, `'group'`, `'libraries'`, `'mistakes'`.
- `SELECT version FROM schema_migrations ORDER BY version;` -> includes
  `004_libraries_scope`.
- `POST /api/sessions` with
  `{"scopeType":"libraries","mode":"en-zh","plannedCount":10}` -> `201` with
  `scopeType: "libraries"`, `libraryId: null`, `scopeId: "all"`; the stored
  `test_sessions` row has `scope_type = 'libraries'`, `library_id IS NULL`, and
  `group_id IS NULL`.
- Re-running `pnpm db:migrate` reports `0 migration(s) applied, 6 already applied`.

Strict MISTAKES-only streak (`006_mistakes_streak.sql`): on a database already
at `001`-`005`, deploy the new server code and run `pnpm db:migrate`. Expected
output: `Applied migration 006_mistakes_streak.sql` and
`1 migration(s) applied, 5 already applied`. Only the internal
`user_mistakes.mistakes_correct_streak` column is added; existing mistake rows
default to 0 and nothing is copied from global progress. No request/response
field or endpoint changes. Verify:

- `SHOW COLUMNS FROM user_mistakes LIKE 'mistakes_correct_streak';` -> one row:
  `int unsigned`, `NO`, default `0`.
- `SELECT COUNT(*) FROM user_mistakes WHERE mistakes_correct_streak <> 0;` -> 0
  immediately after the upgrade (no backfill from global progress).
- `SELECT version FROM schema_migrations ORDER BY version;` -> includes
  `006_mistakes_streak`.
- Answer flow: an active mistake stays active after a correct answer in a
  library/group/all-libraries session or an unscoped answer; only two
  consecutive correct answers with active `scopeType: "mistakes"` sessions
  clear it (`active = 0`, `resolved_at` set, streak back to 0).
- Re-running `pnpm db:migrate` reports `0 migration(s) applied, 6 already applied`.

Fresh database: run `pnpm db:setup` (or `pnpm db:migrate` then `pnpm db:seed`).
The migrator creates the database when it is missing and both steps are
idempotent. For an isolated test database run the same commands with
`DB_NAME=ket_words_test` (environment variables override `.env`); never point
migrate/seed at production data for testing.

Rollback (only if the release has to be reverted; back up first): deploy the
previous server code, then run
`ALTER TABLE users DROP CHECK chk_users_default_mode; ALTER TABLE users DROP COLUMN default_mode; DELETE FROM schema_migrations WHERE version = '002_default_mode';`
Dropping the column discards every account's saved default mode. Never roll
back by resetting the database.

Migration `005_remove_email.sql` is destructive for the legacy contact values;
they are gone after it runs. Restore from a backup if those values must be
recovered. Re-adding the column and unique key would not restore the data.

Rolling back only the strict MISTAKES-only streak
(`006_mistakes_streak.sql`): deploy the previous server code, then run
`ALTER TABLE user_mistakes DROP COLUMN mistakes_correct_streak; DELETE FROM schema_migrations WHERE version = '006_mistakes_streak';`.
Dropping the column discards the internal mistake streaks (so mistakes would
again be resolved by global LEARNED); `active`/`resolved_at` values and all
global progress are untouched. No other migration needs to be rolled back.

Rolling back only the all-libraries scope (`004_libraries_scope.sql`): the
endpoint and UI must stop creating `libraries` sessions first, then any rows
with `scope_type = 'libraries'` must be deleted or re-scoped (they are ordinary
session history; no progress lives on them). After that, replace
`chk_sessions_scope_type` with the original 001 definition
(`scope_type IN ('library', 'group', 'mistakes')`) and delete the
`004_libraries_scope` row from `schema_migrations`. Existing `library`, `group`,
and `mistakes` sessions, progress, and accounts are unaffected.
