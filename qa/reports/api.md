# t7 — Independent backend/API verification report

Task: t7 [qa2] — Independent backend/API verification against MySQL.
Owner: qa-engineer. Date: 2026-12-20 (UTC). Verdict: **PASS — 47/47 t7 tests + 1 v3 shuffle test = 48/48, 0 backend defects**. See the v3 addendum at the end for the 2026-12-21 rerun.

- Backend under test: `server/` at t1+t2 complete, contract `server/API.md` (started via
  the root `server` script = `node server/src/index.ts` on Node 26, native TS).
- Database: isolated `ket_words_test` (dropped/recreated + `db:migrate` + `db:seed` by
  the QA runner at the start of the run).
- Artifacts: full run log `qa/artifacts/api-tests-final.log`; run via
  `.\qa\qa.cmd api-tests` (`node qa/tools/run-api-tests.mjs`); test sources
  `qa/tests/{data,auth,answers-learned,mistakes,sessions-progress,audio-settings,streak,robustness}.test.mjs`
  + `qa/tests/helpers.mjs`.
- No file outside `qa/**` was modified. No backend defects were found; nothing to send
  back to backend-engineer. (Failures during authoring were test-harness mistakes and
  were fixed in `qa/tests/` — see "Authoring notes".)

## Final command evidence

```
$ .\qa\qa.cmd api-tests
[api-tests 14:38:55] preparing ket_words_test: drop/recreate + migrate + seed + counts
[api-tests 14:38:57]   migrate: pnpm.cmd run db:migrate -> exit 0 (421ms) OK
[api-tests 14:38:57]   seed: pnpm.cmd run db:seed -> exit 0 (393ms) OK
[api-tests 14:38:58]   protected database ket_words unchanged: OK
[api-tests 14:38:59]   counts: libraries=3, groups=76 ({"roots":3,"topics":43,"units":30}), entries=2843 ({"roots":104,"topics":1253,"units":1486})
[api-tests 14:38:59] backend healthy at http://127.0.0.1:3101 (pid 15472), 8 test file(s)
ℹ tests 47
ℹ suites 0
ℹ pass 47
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 50062.9806
[api-tests 14:39:50] node --test exited with 0
[api-tests 14:39:50] backend stopped (pid 15472)
[api-tests 14:39:51] ket_words unchanged: OK
```

- Runner checks around the suite: `ket_words` snapshot (existence + per-table row counts)
  before/after → **unchanged**; QA backend on `127.0.0.1:3101` started/stopped cleanly;
  user Vite on 5173 was never contacted.
- Node test runner exit code 0; 8 test files run serially (`--test-concurrency=1`) in the t7 run; the v3 addendum adds a ninth file (`shuffle.test.mjs`).

## Case results (t7 scope)

All cases below are automated in the tests named in brackets; each test name is prefixed
with the plan case ID. `PASS` = run 2026-12-20 14:38–14:39 UTC.

### Data / MySQL (R2, R4)

| Case | Verdict | Test & evidence (assertions exercised) |
|---|---|---|
| DATA-01 | PASS | `[DATA-01]`: `libraries=3`, `groups=76` (`units=30, topics=43, roots=3`), `entries=2843` (`1486/1253/104`), all 12 tables present, `schema_migrations=1`, library order `units, topics, roots`, group-id families (30 `unit-NN`, 43 `topic-NN`, roots `prefixes/word-roots/suffixes`). |
| DATA-02 | PASS | `[DATA-02]`: after registering a user + 2 answers, re-ran `db:migrate` + `db:seed` (both exit 0); all table row counts identical, user/progress/mistake/mode/daily rows identical, libraries API identical, `ket_words` snapshot diff `[]`. Seed preserves existing user data. |
| DATA-03 | PASS | `[DATA-03]`: 15 FK constraints / 16 FK column pairs on the expected tables; PKs exact (incl. composite `user_entry_progress(user_id,entry_id)`, `user_mistakes(user_id,entry_id)`, `test_session_answers(session_id,entry_id)`, `groups(library_id,id)`); unique keys `uq_users_email`, `uq_users_username`; `entries.variants`, `entries.pos`, `test_sessions.entry_ids` are JSON; no day-streak/practice-days column. |
| DATA-04 | PASS | `[DATA-04]`: `GET /api/libraries` (3, counts 30/1486, 43/1253, 3/104, order fields); `GET /api/libraries/{units,topics,roots}` entries **deep-equal to `generated.ts`** in order with exact keys `{id,bank,groupId,term,variants,pos,clue}` (all 2,843), groups equal on `{id,order,title,titleZh?,entryCount}` (all 76); public without cookie; `Cache-Control: no-store`. |
| DATA-05 | PASS | `[DATA-05]`: unknown library ids (`nope`, `units-extra`, 200-char id) → 404 `{error:{code:"LIBRARY_NOT_FOUND",message}}` (exact keys); nested path → 404 `NOT_FOUND`; query string ignored; no cookie needed. |
| DATA-06 | PASS | `[DATA-06]`: after wrong+2 correct answers: `user_entry_progress` (able: learned 1, streak 2, seen 2, correct 2, wrong 0, learned_at set; abroad: learned 0, streak 0, seen 1, wrong 1, learned_at null) equals API; `user_mistakes` active 1 / mistake_count 1 / resolved_at null; `user_mode_stats` rows `units/en-zh 1/2`, `units/zh-en 1/1`; `user_daily_stats` one UTC row 3 answered / 2 correct; `auth_sessions` row present; modeStats/dailyStats/today API values match DB. |
| DATA-07 | PASS | `[DATA-07]`: started a **brand-new backend process on 127.0.0.1:3102** against the same DB (same `JWT_SECRET`) → fresh login returns identical progress + mistakes; an answer written through the new process is visible to the original 3101 client; temp process stopped, port released. |
| DATA-08 | PASS | `[DATA-08]`: `orphanChecks` all zero (incl. `activeMistakesThatAreLearned=0`); unknown entry answer → 404 `ENTRY_NOT_FOUND` with zero state change; unknown group session → 404 `GROUP_NOT_FOUND` with zero state change; orphans still zero. |

### Auth & users (R3)

| Case | Verdict | Test & evidence |
|---|---|---|
| AUTH-01 | PASS | `[AUTH-01]`: register → 201 `{user}` only; keys exact `{id,username,email,autoPlayAudio,createdAt}`; uuid id; email lower-cased; ISO UTC createdAt; `autoPlayAudio:false`; cookie `ket_session` JWT with `HttpOnly; SameSite=Lax; Path=/; Max-Age>0`, no `Secure` under `COOKIE_SECURE=false`; `/me` equal; DB row with bcrypt `$2b$10$…` (60 chars) ≠ password, `auto_play_audio=0`; one `auth_sessions` row. |
| AUTH-02 | PASS | `[AUTH-02]`: email case variant → 409 `EMAIL_TAKEN`; username case variants → 409 `USERNAME_TAKEN`; still one user row per email/username; original login works. |
| AUTH-03 | PASS | `[AUTH-03]`: 16 register validation cases (missing fields, username 2/33 chars, bad chars, leading hyphen, bad email/no-dot email, password 7/73 chars/all-whitespace, wrong types, unknown field) → 400 `VALIDATION_ERROR` with `details` naming the field; no user rows created; non-object JSON bodies rejected 400; malformed JSON → 400 `INVALID_JSON`; 6 login validation cases → 400 with details. |
| AUTH-04 | PASS | `[AUTH-04]`: login by email, upper-case email, username (uppercase + surrounding spaces) → 200 `{user}` + independent cookies; `/me` on all clients; logout → 200 `{ok:true}` + clearing cookie; logged-out client `/me` 401; other sessions survive; re-login works. |
| AUTH-05 | PASS | `[AUTH-05]`: wrong password, unknown email, unknown username, wrong-case password, SQLi-shaped identifier/password → all 401 `INVALID_CREDENTIALS` with identical message; no cookie; no SQL text; correct login still works. |
| AUTH-06 | PASS | `[AUTH-06]`: 6 credential variants (none, garbage, 3-part garbage, tampered signature, forged HS256 with wrong secret, `alg:none`) × 9 protected endpoints = 54 responses, all 401 `UNAUTHENTICATED`, no data keys leaked, no 5xx; logout without cookie returns 200/401 (not 5xx); real session still valid. |
| AUTH-07 | PASS | `[AUTH-07]`: unique marker password stored only as bcrypt `$2b$10$` 60-char hash; plaintext not in any DB hash; marker and hash absent from 12 JSON responses across register/login/me/settings/answers(2)/progress/mistakes/sessions list/complete and from `qa/artifacts/logs/backend-api-tests.log`; no `password_hash` keys in responses. |
| AUTH-08 | PASS | `[AUTH-08]`: cookie flags/name; JWT header `alg:HS256`; claims `{sub,sid,iat,exp}` only (no password/email/hash); `exp>iat`; two logins → different tokens and different `sid`s, both valid; token not in `/me` body. |
| AUTH-09 | PASS | `[AUTH-09]`: after logout, `auth_sessions` rows for the user drop 2→1, replaying the old cookie on `/me`, settings, answers and progress → 401 `UNAUTHENTICATED`; zero progress rows written; second session (B) still works and its cookie unchanged. |
| AUTH-10 | PASS | `[AUTH-10]`: Bob reads empty progress (`accuracy:null`, entries `{}`), no mistakes, no sessions; `?userId=` overrides ignored; Bob completing Alice's session → 404 `SESSION_NOT_FOUND`; Bob answering with Alice's `sessionId` → 404; identity fields in bodies (`userId`) → 400 `VALIDATION_ERROR`; Bob's own state unchanged; Alice's full row state unchanged (bit-for-bit snapshot); Alice still sees her data/settings. |
| AUTH-12 | PASS | `[AUTH-12]`: `autoPlayAudio` default false, PATCH true/false → 200 `{user}` + DB `users.auto_play_audio` 1/0 + `/me`; 7 invalid bodies (missing, string, 1, 0, null, array, unknown field) → 400 `VALIDATION_ERROR` naming the field, stored value unchanged; change-password: wrong current → 400 `INVALID_CURRENT_PASSWORD`, weak new → 400 `VALIDATION_ERROR`, success → 200 `{ok:true}`, current session stays valid, other login revoked (401), old password 401, new password 200, hash changed to new bcrypt, `auth_sessions` count 2 (current + new login). |

### Answers, LEARNED, mistakes (R4, R7, R8, R9)

| Case | Verdict | Test & evidence |
|---|---|---|
| ANS-03 | PASS | `[ANS-03]` (evaluation table, 40+ assertions): en-zh full gloss, clue-only, case/whitespace normalisation, multi-POS gloss (`prep/adv 在上面` true, `adv/prep` false), same-bank synonyms (`n 飞机`/`飞机` for aeroplane/plane), distractor rejected; zh-en variants/case/whitespace, `advertisement`/`ad`/`advertisement/ad` true, `advert` false, aeroplane↔plane, almost↔nearly, roots fore↔pre- (`fore`, `pre`), maths variants, **cross-library rejected** (`frightened` wrong for units `afraid`, accepted within topics; topics afraid↔frightened both ways); spelling same rules incl. `break (a nose)`/`break a nose`/`break`/`break-a-nose` accepted; `correctAnswer` equals target `{term,clue,pos}` on every response; empty/blank/>500-char/mixed/unknown-mode/missing fields/wrong types/unknown field/unknown entry → 400/404 with **zero state change**. |
| ANS-04 | PASS | `[ANS-04]`: client claim fields (`correct`, `isCorrect`, `learned`, `correctStreak`, `progress`) → 400 `VALIDATION_ERROR` naming them, no state change; answer omitted with `correct:true` → 400; same wrong text without claims evaluated wrong (learned false, streak 0, mistake active; DB `learned=0`, `correct_streak=0`, `wrong_count=1`, `user_mistakes.active=1`). |
| ANS-05 | PASS | `[ANS-05]`: in-session correct answer recorded (session total 1/correct 1); resubmitting same `(sessionId, entryId)` with wrong and with correct text → 409 `ALREADY_ANSWERED`, full DB snapshot identical (progress, mistakes, mode/daily stats, session counters, `test_session_answers`); entry not in session → 400 `ENTRY_NOT_IN_SESSION` no writes; random-uuid session → 404 `SESSION_NOT_FOUND`; non-string sessionId → 400; answer to completed session → 409 `SESSION_NOT_ACTIVE` no writes; **without `sessionId`** two correct answers both count (streak 1→2, learned true). |
| LEARN-01 | PASS | `[LEARN-01]`: first correct → `correct:true`, learned false, status `learning`, streak 1, seen 1, correct 1, wrong 0, `mistakeActive:false`, ISO `lastAnsweredAt`; DB `learned=0, correct_streak=1, learned_at NULL`; progress entry/summary exact (practised 1, learning 1, learned 0, new 2842, totalAnswers 1, correctAnswers 1, accuracy 100, today 1/1, activeMistakes 0). |
| LEARN-02 | PASS | `[LEARN-02]`: second consecutive correct in a different mode → learned true, status `learned`, streak 2, seen 2; DB `learned=1, correct_streak=2, learned_at` set; progress learned 1/learning 0; mistakes empty. Session-tracked variant: correct in session 1 (All) then correct in session 2 after completing session 1 → learned true in DB; second All session includes the same entry. |
| LEARN-03 | PASS | `[LEARN-03]`: correct→wrong→correct → streak 1, learned false, `learning`, seen 3/correct 2/wrong 1, `mistakeActive:true`; DB learned 0, streak 1, learned_at null, mistake active 1; mistakes list contains the entry with progress streak 1; progress learned 0, activeMistakes 1. |
| LEARN-04 | PASS | `[LEARN-04]`: wrong→correct once (still active, streak 1, not learned)→correct again (learned true, streak 2, `mistakeActive:false`; DB `user_mistakes.active=0`, `resolved_at` set, count 1; mistakes list empty)→wrong (learned false, status learning, streak 0, seen 4/correct 2/wrong 2, `mistakeActive:true`; DB `learned=0`, `learned_at NULL`, `active=1`, `mistake_count=2`, `resolved_at NULL`; mistakes list has it with `mistakeCount 2`; progress learned 0, activeMistakes 1). Learned entry with no prior mistake row then wrong → row created active 1/count 1. |
| LEARN-05 | PASS | `[LEARN-05]`: Alice learned abroad + one correct on able; Bob's first correct on abroad → his own entry streak 1/not learned, only 1 progress entry; Bob's second correct → Bob learned, Alice's rows unchanged (streak abroad 2, able 1); fresh Alice login sees learned 1/learning 1 and no data rows changed. |
| LEARN-06 | PASS | `[LEARN-06]`: direct columns after 2 corrects (`learned=1, correct_streak=2, seen=2, correct=2, wrong=0, learned_at set, last_answered_at set`) then wrong (`learned=0, correct_streak=0, seen=3, correct=2, wrong=1, learned_at NULL`); `user_mistakes` active 1/count 1/timestamps/resolved_at NULL; `user_mode_stats` `units/en-zh 2/3`; `user_daily_stats` answered 3/correct 2; global invariant `activeMistakesThatAreLearned=0`. |
| MISTAKE-01 | PASS | `[MISTAKE-01]`: wrong answer → mistake item keys exact `{entryId,mistakeCount,firstMistakenAt,lastMistakenAt,entry,progress}`, `mistakeCount 1`, timestamps ISO/equal on first wrong, `entry` deep-equal to full Entry, progress exact `{learned:false,correctStreak:0,seen:1,correct:0,wrong:1}`; DB row active 1/count 1/resolved_at NULL; newer second mistake listed first with complete entry. |
| MISTAKE-02 | PASS | `[MISTAKE-02]`: one correct keeps entry active and listed (streak 1, DB active 1); second consecutive correct → learned, `mistakeActive:false`, list drops it (B remains), DB active 0 + `resolved_at` set + count 1 retained; no active row is learned; progress learned 1/activeMistakes 1. |
| MISTAKE-03 | PASS | `[MISTAKE-03]`: resolved mistake (active 0/count 1) → wrong after learned → active 1, `mistake_count=2`, `first_mistaken_at` preserved, `last_mistaken_at` newer, `resolved_at NULL`, listed with `mistakeCount 2`, progress learned false; learned entry without a mistake row → wrong creates active row count 1 and it is listed. |
| MISTAKE-04 | PASS | `[MISTAKE-04]`: 4 wrong answers, one learned (resolved) → mistakes re-test `{scopeType:"mistakes", plannedCount:"all"}` returns exactly the 3 active mistakes newest-first `[C,B,A]`, excludes the learned one, `planCount 3`, `scopeId "mistakes"`, `libraryId/groupId null`; `null` count = all; `libraryId` filter → topics `[C]`, units `[B,A]`; invalid mistakes payloads (10, 20, missing, unknown library, groupId) → 400/404 and no session rows; re-test flow: first correct keeps C active → complete (1/1) → next re-test still has C → second consecutive correct → learned, `mistakeActive:false`, complete, list drops C; wrong on B in a re-test keeps it active/mistakeCount 2; learning both B and A empties the list; empty re-test (all and null) → 409 `NO_MISTAKES`; progress activeMistakes 0/learned 4. |
| MISTAKE-05 | PASS | `[MISTAKE-05]`: Bob with no mistakes → `{mistakes:[]}` and progress activeMistakes 0; `?userId=<alice>` returns `{mistakes:[]}`; Bob's own wrong shows only his item; Alice's list (2 entries, her wrong count) and full row snapshot unchanged. |

### Settings / audio API side (R9)

| Case | Verdict | Test & evidence |
|---|---|---|
| AUDIO-02 (API part) | PASS (UI part → t8) | `[AUDIO-02]`: default false; PATCH true → response/`/me`/DB=1; fresh login restores true; new client read true; PATCH false → response/DB=0/fresh login false; invalid toggles → 400 and stored value unchanged; setting survives answers, fresh logins and logout. Browser toggle + speech auto-play is t8. |
| AUDIO-05 (API part) | PASS (UI part → t8) | `[AUDIO-05]`: Alice ON does not change Bob (DB 1 vs 0, `/me` false); Bob ON independently; Alice OFF leaves Bob ON; Bob's cookie/`userId` body cannot flip Alice's flag (row snapshot unchanged); fresh logins restore each user's own value. |

### Sessions, counts & progress (R4, R6, R10)

| Case | Verdict | Test & evidence |
|---|---|---|
| COUNT-05 | PASS | `[COUNT-05]`: fresh user with `today.answered:0` starts library 10 → 201 (no daily-practice gate); library 10/20 valid (`scopeId "all"`, `groupId null`, 10/20 unique entries in the library); group `unit-01` 10/20 valid; group all = 58 entries in exact source order; group null = all; `prefixes` 20 → resolved `plannedCount 19`; `topic-14` 10 → resolved 6; `topic-07` all → 87; roots prefixes/word-roots/suffixes all exact; mistakes all/null → 2 active mistakes newest-first (null `libraryId/groupId`); 28 invalid payloads (listed in plan) → expected 400 `VALIDATION_ERROR`/404 `LIBRARY_NOT_FOUND`/`GROUP_NOT_FOUND` with details; array body 400; zero session rows created by rejected starts; fresh user can still start after. |
| COUNT-06 | PASS | `[COUNT-06]`: single-mode group 10/20 unique and inside `unit-01` for all 3 modes; library 10/20 + mixed across units/topics/roots unique and in-scope; group All exact/complete/unique/source order for `unit-01` (58), `unit-18` (61), `unit-30` (57), `topic-07` (87), `topic-14` (6), `prefixes` (19), `word-roots` (49), `suffixes` (36); mixed group All same; roots `prefixes` 10 in-scope/unique. |
| COUNT-07 | PASS (UI results part → t8) | `[COUNT-07]`: session with 2 correct + 1 wrong answers tracked as `correct 2, total 3` while active; progress `testsCompleted 0`, `sessions []`; complete → 200 `{session}` with status completed, correct 2, total 3, ISO `completedAt`; progress testsCompleted 1, embedded completed session equal, totalAnswers 3, correctAnswers 2, accuracy 67, practised 3, learning 3, activeMistakes 1, today 3/2, modeStats `units/en-zh 2/3`, entries e0/e1 exact; `?status=completed`/`active` filters; re-complete → 409 `SESSION_NOT_ACTIVE`; unknown id → 404 `SESSION_NOT_FOUND`; completing an unanswered session → 200 0/0, testsCompleted 2, sessions newest-first; post-completion answer → 409 and zero state change. |
| SESS-01 | PASS | `[SESS-01]`: 3 sessions newest `startedAt` first with exact session keys and planned counts (10, 20, 58); `?status=active|completed`, `?limit=1|2|50` correct; invalid `status`/`limit` (bogus, 0, 51, abc, 1.5) → 400 `VALIDATION_ERROR` with details naming the field; Bob's session list empty, Bob completing/answering Alice's session → 404 `SESSION_NOT_FOUND` with Alice's rows unchanged and Bob having no progress/session rows; Alice completes → completed 0/0 + filters update; re-complete 409; random uuid 404; malformed id 400/404; new session appears first; Bob still empty. |
| SESS-02 + SESS-02b | PASS | `[SESS-02]`: 2 answers with sessionId, logout, fresh login → session still active correct 1/total 2, progress preserved, completion later yields 1/2. `[SESS-02b]`: entry outside session → 400 `ENTRY_NOT_IN_SESSION` zero writes; unknown entry → 404 `ENTRY_NOT_FOUND` zero writes; foreign user's session → 404 `SESSION_NOT_FOUND`, zero writes for both; `mode:"mixed"` answer → 400 `VALIDATION_ERROR` zero writes; answer after completion → 409 `SESSION_NOT_ACTIVE` zero writes; progress-only answers still work afterwards. |
| PROG-01 | PASS | `[PROG-01]` (empty): entries `{}`, summary exact `{totalEntries:2843, practised:0, learned:0, learning:0, new:2843, totalAnswers:0, correctAnswers:0, accuracy:null, today:{date:UTC today, answered:0, correct:0}, activeMistakes:0, testsCompleted:0}` (no `dailyGoal`), modeStats zero-filled for all 3 libraries × 3 modes, dailyStats `[]`, sessions `[]`, no day-streak keys. `[PROG-01]` (history): 7-step known history across units/topics/roots & 3 modes → per-entry rows exact (abroad learned streak 2; able learning 1/1 wrong 1; maths learning streak 1; fore learning streak 0/2 wrong); practised 4, learned 1, learning 3, new 2839, totalAnswers 7, correctAnswers 4, accuracy 57, activeMistakes 2, testsCompleted 0; modeStats exact 3×3 matrix; dailyStats aggregate equals answers (by UTC date of each `lastAnsweredAt`); today matches current UTC date; mistakes list = able + fore (`mistakeCount 1`/`2`). |
| PROG-02 | PASS (UI persistence part → t8) | `[PROG-02]`: Alice's progress identical after logout + fresh login; `autoPlayAudio` true persists; Bob's progress/mistakes empty and setting false; Bob's wrong answer changes only Bob (1 entry, learned 0, active mistake 1) while Alice's data rows snapshot and progress are unchanged and her mistakes still only her own entry. |
| STREAK-03 | PASS | `[STREAK-03]`: schema scan — only `user_entry_progress.correct_streak` is streak-like, zero day-streak/practice-days columns or tables; 12 response bodies from health/libraries/library detail/me/settings/answers/progress/mistakes/sessions list/complete/session complete → no forbidden key path (`dayStreak`, `day_streak`, `practiceDays`, `streak`, `streakDays`, `dailyStreak`, …); key inventories exact (user, summary, today, progress entry, session, dailyStats); `correctStreak` (per-entry) is the only streak; `dailyGoal` is absent from the summary. |
| STREAK-04 (API part) | PASS (UI copy part → t8) | `[STREAK-04]`: fresh user with `today.answered 0` starts library/group topic/group roots tests (201) immediately; completing an unanswered round allowed (0/0); progress still today 0 answered, testsCompleted 1; a new mixed test still starts; no gating fields in progress/session responses; mistakes re-test with no mistakes → 409 `NO_MISTAKES`, not a daily-practice error. |
| API-01 | PASS | `[API-01]`: malformed JSON on register/login/answers/sessions → 400 `INVALID_JSON`; 5 non-object JSON bodies × 5 endpoints → 400 (`VALIDATION_ERROR`/`INVALID_REQUEST`/`INVALID_JSON`); 120 kB bodies on register and answers → 413 `PAYLOAD_TOO_LARGE`; `text/plain` JSON body → 400; 4 unknown-field cases → 400 `VALIDATION_ERROR` naming the field; 6 wrong-type cases → 400; 9 unknown route/method requests → 404/405 JSON (not HTML); malformed URL `%E0%A4%A` → 400 `INVALID_REQUEST`; 7 SQLi-shaped inputs → expected 401/400/404 codes with no SQL errors; every error response JSON envelope + `Cache-Control: no-store` + no stack/SQL/secret/hash leakage; full user snapshot and DB counts unchanged; healthy answer still works afterwards. |

## Task coverage checklist (t7 assignment → cases)

| Required coverage | Cases | Verdict |
|---|---|---|
| Migration/seed counts 3/76/2843 and referential integrity | DATA-01, DATA-02, DATA-03, DATA-08 (+ t6 HARNESS-01) | PASS |
| Register / login / logout / me | AUTH-01, AUTH-04 | PASS |
| Cookie auth and password hashing / no hash leak | AUTH-06, AUTH-07, AUTH-08, AUTH-09 | PASS |
| Duplicate / invalid input | AUTH-02, AUTH-03, AUTH-05, API-01 | PASS |
| User isolation | AUTH-10, SESS-01, PROG-02, MISTAKE-05, AUDIO-05 | PASS |
| Progress updates + accuracy/mode/daily aggregation | DATA-06, PROG-01, COUNT-07 | PASS |
| Answer evaluation all modes + accepted spelling variants | ANS-03, ANS-04 | PASS |
| Learned after two consecutive corrects | LEARN-01, LEARN-02, LEARN-05, LEARN-06 | PASS |
| Wrong resets learned/streak and reactivates active mistake | LEARN-03, LEARN-04, LEARN-06, MISTAKE-03 | PASS |
| Mistakes listing / active mistakes / re-test | MISTAKE-01, MISTAKE-02, MISTAKE-03, MISTAKE-04, MISTAKE-05 | PASS |
| Settings autoPlayAudio persistence | AUTH-12, AUDIO-02, AUDIO-05 | PASS |
| All session counts + 10/20 caps | COUNT-05, COUNT-06 | PASS |
| Session start/complete/list + ownership | SESS-01, SESS-02, COUNT-07, ANS-05 | PASS |
| Progress has no day-streak fields (API + schema) | STREAK-03, STREAK-04, PROG-01 | PASS |

Defects: **none** in the backend. No unresolved defect; nothing retested after a backend fix.

## Authoring notes (test-harness bugs found & fixed during t7, not product defects)

- Missing `able`/`above`/`afraid` entry fixtures in `qa/lib/fixtures.mjs` (added; verified
  against `generated.ts`).
- `entriesByGroup` is async in the fixture module; the session tests now use an awaited
  `groupIds()` cache in source order.
- Snapshot comparisons included `auth_sessions`, which legitimately changes on fresh
  login; switched those assertions to `snapshotUserData()` (excludes auth sessions).
- `getProgress()`/`getMistakes()`/`answerCorrect()` return parsed bodies (not response
  objects); a few assertions incorrectly accessed `.body` — corrected in the tests.
- Strict-schema behavior confirmed against `server/API.md`: unknown JSON fields are
  rejected (`400 VALIDATION_ERROR`), so ANS-04/AUTH-10 assert rejection (stronger than
  ignoring claims); non-object JSON primitives return `INVALID_JSON`; a non-UUID
  `sessionId` string is looked up and returns `404 SESSION_NOT_FOUND` (not a 400). The
  plan text was updated accordingly (ANS-04, AUTH-06, AUTH-10, COUNT-05).

## State left behind / hand-off to t8

- The API run leaves test users and their progress in `ket_words_test`; the final run
  log is archived at `qa/artifacts/api-tests-final.log`. The 3101 backend is stopped;
  the temporary 3102 backend used by DATA-07 was stopped and its port released.
- Before browser QA (t8), reset the test DB: `.\qa\qa.cmd db-reset` (or the harness)
  so screenshots/tests start from a clean seeded DB with 0 users.
- `ket_words` was only read for before/after snapshots; the runner reported
  `ket_words unchanged: OK`. Port 5173 was never touched.
- Browser-only cases remain for t8: UI-01…UI-08, NAV-01…NAV-06, COUNT-01…COUNT-04,
  ANS-01, ANS-02, ANS-06, ANS-07, COMBO-01, AUDIO-01, AUDIO-03, AUDIO-04, AUDIO-06,
  STREAK-01, STREAK-02, STREAK-05, AUTH-11, and the UI parts of COUNT-07, PROG-02,
  AUDIO-02, AUDIO-05, STREAK-04.

## v3 addendum (2026-12-21)

- `server/src/routes/sessions.ts` now accepts an optional boolean `shuffle` (default false) on `POST /api/sessions`. When true the saved `entryIds` order is randomized; when false it stays deterministic (source order for library/group, newest-first for mistakes); the selected set is unchanged. `server/API.md` and `docs/API.md` document the field.
- New test file `qa/tests/shuffle.test.mjs` (`SHUFFLE-01`) covers explicit false/omitted order, shuffled All ordering (same set), source order for a 20-entry library selection, mistakes re-test ordering, and strict boolean validation.
- Final command `.\qa\qa.cmd api-tests` exit 0: **9 test files, tests 48 / pass 48 / fail 0**, backend stopped, `ket_words unchanged: OK`; updated log at `qa/artifacts/api-tests-final.log`. `ket_words_test` is left as the runner leaves it; reset with `.\qa\qa.cmd db-reset` before further QA.

## v4 addendum (2026-12-21, t14) — language switch + account default test mode

Task: t14 [qa-v4], independent verification of phase-v4 requirements 6 (global EN/中文
language switch) and 7 (account default test mode, initial `en-zh`). Owner: qa-v4.
Backend under test: `server/` at t11 (`002_default_mode.sql`, `defaultMode` in every
User JSON, `PATCH /api/auth/settings {defaultMode}`), contract `server/API.md`.

### Final command evidence

```
$ .\qa\qa.cmd api-tests
[api-tests 06:11:03] preparing ket_words_test: drop/recreate + migrate + seed + counts
[api-tests 06:11:05]   migrate: pnpm.cmd run db:migrate -> exit 0 (693ms) OK
[api-tests 06:11:05]   seed: pnpm.cmd run db:seed -> exit 0 (557ms) OK
[api-tests 06:11:07]   protected database ket_words unchanged: OK
[api-tests 06:11:08]   counts: libraries=3, groups=76 ({"roots":3,"topics":43,"units":30}), entries=2843 ({"roots":104,"topics":1253,"units":1486})
[api-tests 06:11:09] backend healthy at http://127.0.0.1:3101 (pid 15604), 10 test file(s)
ℹ tests 51
ℹ pass 51
ℹ fail 0
[api-tests 06:12:28] node --test exited with 0
[api-tests 06:12:28] backend stopped (pid 15604)
[api-tests 06:12:29] ket_words unchanged: OK
```

- Full log: `qa/artifacts/logs/api-tests-t14-final.log`. 10 test files
  (`answers-learned`, `audio-settings`, `auth`, `data`, `default-mode`, `mistakes`,
  `robustness`, `sessions-progress`, `shuffle`, `streak`), serial. `ket_words`
  snapshot (existence + per-table counts) unchanged before/after; backend started and
  stopped cleanly on 3101; user Vite on 5173 and ports 3001/3002 were never contacted.
- New/updated tests: `qa/tests/default-mode.test.mjs` (DATA-09, AUTH-13, AUTH-14);
  `qa/tests/helpers.mjs` `USER_KEYS` now the 6-key inventory incl. `defaultMode` and
  `userRow`/`userRowByEmail` include `default_mode`; `auth.test.mjs` AUTH-01 asserts the
  en-zh default in JSON + DB, AUTH-06/AUTH-09 protect `PATCH {defaultMode}`, AUTH-12
  expects the v4 empty-body detail field `body` and `defaultMode: "en-zh"`;
  `data.test.mjs` DATA-01 expects two migrations
  (`001_initial_schema`, `002_default_mode`); `streak.test.mjs` STREAK-03 key inventory
  includes `defaultMode`.

### Case results (v4 API side)

| Case | Verdict | Evidence (assertions exercised) |
|---|---|---|
| DATA-09 | PASS | `[DATA-09]` on ket_words_test: `users.default_mode` is `varchar(16) NOT NULL DEFAULT 'en-zh'`, utf8mb4/utf8mb4_bin; `chk_users_default_mode` CHECK exists naming all four modes; `schema_migrations` = `001_initial_schema`, `002_default_mode`. Raw insert without `default_mode` → `en-zh`; direct updates to `EN-ZH`, `Zh-En`, `SPELLING`, `Mixed`, `en_zh`, `zh_en`, `listening`, `''`, `' zh-en'`, `'mixed\t'`, `'mixed\n'` are rejected by the DB CHECK with no row change; valid `zh-en` accepted. User at `mixed`: hand-running `002_default_mode.sql` twice + `db:migrate` again → exit 0, row/settings/schema/migration rows unchanged, still one CHECK. Upgrade scenario on `ket_words_test_upgrade002` (dropped afterwards): apply 001, insert two pre-002 users (one `auto_play_audio=1`, explicit `created_at`), apply 002 → column/CHECK added, both rows backfilled `en-zh`, every other column incl. `updated_at` byte-identical; second 002 run no-op with one CHECK; existing `spelling` not reset; `EN-ZH` rejected; new row defaults `en-zh`. Observation: utf8mb4_bin is PAD SPACE, so `'zh-en '` (trailing space) passes the DB CHECK — direct SQL only; the API rejects surrounding whitespace (AUTH-14), so no app path can store it. |
| AUTH-13 | PASS | `[AUTH-13]`: register 201 → 6-key User JSON `{autoPlayAudio, createdAt, defaultMode, email, id, username}` with `defaultMode:"en-zh"`, `autoPlayAudio:false`; DB `default_mode='en-zh'`; `/api/auth/me` equals register user; login by email and username return the same JSON; after a correct answer + session start/complete, `/me`, DB and fresh login still `en-zh`; raw DB insert without `default_mode` → `en-zh`. |
| AUTH-14 | PASS | `[AUTH-14]`: each of `zh-en`, `spelling`, `mixed`, `en-zh` → 200 `{user}` (6 keys), `/me`, DB and fresh login agree, `autoPlayAudio` stays false; `{autoPlayAudio:true, defaultMode:"mixed"}` applies both; autoPlayAudio-only preserves defaultMode; defaultMode-only preserves autoPlayAudio (DB 1). 22 invalid bodies → 400 `VALIDATION_ERROR` with details naming `body`/`defaultMode`/`autoPlayAudio`/`role`/`userId`/`id` and no row change: `{}`, wrong case, surrounding whitespace, `zh_en`, unknown mode, `''`, `null`, number, boolean, array, object, unknown fields, wrong-typed autoPlayAudio alone and combined with valid/invalid defaultMode (all-or-nothing); 4 non-object JSON bodies → 400; missing/garbage cookies → 401 `UNAUTHENTICATED` with nothing written. Isolation: Alice `mixed` leaves Bob `en-zh`; Bob `spelling` leaves Alice `mixed`; Bob requests carrying Alice's `userId`/`id`/`username`/`email` rejected with both user snapshots unchanged. After answers + logout, fresh logins restore each user's persisted mode; DB rows match. |

Defects from the API/DB side: **0 product defects** (the trailing-space DB nuance is a
non-blocking observation, unreachable via the API). The database was reset by the runner
at the start of this run and is left in that state; run `.\qa\qa.cmd db-reset` before
further QA.

### Latest follow-up: removal of `dailyGoal`

`summary.dailyGoal` (the constant 10 soft daily goal) was removed from `GET /api/progress`.
PROG-01 and STREAK-03 now assert the exact summary key inventory without `dailyGoal`, and
`summary.today` / `dailyStats` remain informational. The full API/DB suite passed again:
**10 files / 51 tests**; no product defects.

### v6 addendum (t23, 2026-12-22) — session priority selection (R14)

New API/DB tests: `qa/tests/priority.test.mjs` — 4 `[COUNT-08]` tests proving that
library and group sessions select and order **New → Learning → Learned** for 10/20/All,
fill from lower tiers only when the higher tier is exhausted, keep tier order with
`shuffle` on/off (shuffle reorders only within a tier and does not change the selected set
at a tier boundary), treat zero-seen progress rows as New, cap at scope size, and leave
mistakes re-tests unchanged (all active mistakes, newest-first, shuffle randomizes the
pool). Group tiers are staged through the real answer API; library tiers stage
`user_entry_progress` rows in `ket_words_test`; assertions run through
`POST /api/sessions` and `GET /api/mistakes`.

- Run: `node qa/tools/run-api-tests.mjs --file qa/tests/priority.test.mjs` → **exit 0,
  4/4**; then the full suite `node qa/tools/run-api-tests.mjs` → **exit 0, 11 files /
  55 tests, 55 pass**, `ket_words` unchanged before/after, backend 3101 started/stopped.
  Logs: `qa/artifacts/logs/t23-api-priority-iter1.log`, `t23-api-full.log`.
- No pre-existing API test needed changes; the 51 earlier tests still pass with the new
  selection semantics. The runner reset `ket_words_test` before the runs; after t23 the
  test DB was reset again (`node qa/tools/reset-test-db.mjs --json` → 3 / 76 / 2,843,
  user tables empty, `protectedUnchanged: true`; `t23-db-reset-final.log`).
- Result: **0 backend defects** in the priority-selection change. Full details, frontend
  R15 results, gaps and the no-browser evidence are in `qa/reports/t23-priority-quiz.md`.

### v9 addendum (t34/t36, 2026-12-22) — Quick Test 30/50/group 30 (R18) and the shared guest migration (R22)

New/extended API and DB coverage, run against the real backend on port 3101 and the
isolated `ket_words_test` (53 existing tests kept green; **13 files / 66 tests** total):

| File | What it proves in v9 |
|---|---|
| `qa/tests/sessions-progress.test.mjs` (extended) | `[COUNT-05]` library 30/50 succeed with exact unique counts; library invalid counts now include 25/40/51/`"30"`/`"50"`/30.5 plus the existing 5/0/-1/21/1000/`"10"`/10.5/`"all"`/`null`/missing (all 400 VALIDATION_ERROR, no session rows); group 30 on unit-01 → 30, topic-14 → 6, prefixes → 19; group invalid counts include 25/31/40/50/`"30"`/30.5; `[COUNT-06]` includes library 30/50 unique/scope checks. |
| `qa/tests/priority.test.mjs` (extended) | `[COUNT-08]` now also covers library 30/50 tiered selection (30 = 8 New + 12 Learning + 10 Learned; 50 = 8 New + 12 Learning + 30 Learned; shuffle stays within tiers) and new `[COUNT-09]` group 30 = 12 New + 18 Learning exactly at the boundary (shuffle only reorders; repeated request same set); mistakes re-test test unchanged. |
| `qa/tests/guest.test.mjs` (new, 7 tests) | `[GUEST-01]` migration 003 exact row (reserved UUID, guest, guest@guest.com, bcrypt cost-10 hash of 12345678, auto_play_audio 0, default_mode en-zh) and `schema_migrations` once; login by username/email (any case) + wrong password 401; shared settings/progress across independent sessions; hand SQL rerun and `pnpm db:migrate` rerun no-ops preserving guest changes; registration collisions (case-insensitive) → 409 USERNAME_TAKEN/EMAIL_TAKEN; isolated scratch `ket_words_test_guestu/gueste/guesti` (001+002 only) conflict runs fail clearly via `uq_users_username`/`uq_users_email`/`PRIMARY`, record no 003 and leave the existing row unchanged; clean `ket_words_test_guestok` applies 003 once, records it, and a rerun after guest changes is a no-op. Scratch DBs are dropped in `finally`. |
| `qa/tests/docs-contract.test.mjs` (new, 3 tests) | `[R18]` `server/API.md` documents library 10/20/30/50 + group 10/20/30/all/null + min(requested,size) + mistakes rules and no stale "10 or 20" wording; `[R22]` docs cover guest credentials/UUID/idempotency/conflict keys/no schema change and 003 is a single INSERT-only `WHERE NOT EXISTS` statement; frontend source/comments have no stale 10/20-only Quick Test or signed-in email claims. |
| `qa/tests/data.test.mjs`, `qa/tests/default-mode.test.mjs` (updated) | Migration inventory is now 3 (`001_initial_schema`, `002_default_mode`, `003_guest_account`) instead of 2; no other expectation changed. |

Run evidence: `qa/artifacts/logs/t36-api-targeted.log` (guest/docs/data/default-mode
4 files / 21 tests pass) and `qa/artifacts/logs/t36-api-full.log` (**13 files / 66
tests, 66 pass, 0 fail; backend stopped; `ket_words` unchanged before/after**). The
runner reset `ket_words_test` at the start; a final `node qa/tools/reset-test-db.mjs`
returns the DB to a clean 3/76/2,843 seed (`t36-reset-db-final.log`).

Observations (not defects): the library "requested > available" cap cannot be
exercised via the seeded libraries (>50 entries each; ≤50 allowed), so the shared
numeric cap is proven on groups; the first product `pnpm test` run had a transient
`src/i18n/i18n.test.tsx` title race (passed alone and on rerun) — details in
`qa/reports/t36-v9-corrections.md` (O1/O2). Final verdict: **0 API/DB defects; 66/66
pass**. Full report: `qa/reports/t36-v9-corrections.md`.

### t41 addendum (2026-12-22) — F1/F3 repair verification and F2 docs-contract guards

- qa/tests/docs-contract.test.mjs grew from 3 to **5 tests** (full API/DB run:
  **13 files / 68 tests, 0 fail**):
  - [R18/R22] now checks the Quick Test hint in the **i18n catalogs** (EN/ZH exact
    copy), that the removed 10/20-only copy is absent from both catalogs, that
    TestLauncher derives its buttons from SESSION_COUNTS/GROUP_SESSION_COUNTS
    (no hard-coded array) and that src/lib/modes.ts declares the expected values;
    the old wrong-file grep of QuickTestPage.tsx was removed.
  - [R18/F1] pins the updated Chinese hint in the legacy (un-run)
    qa/e2e/specs/i18n-default-mode.mjs.
  - [R17/R19/F2] requires the R17/E27 matrix rows and FX-01…FX-04 plan headings to
    be marked SUPERSEDED, and fails if a current matrix row or prose block presents
    Calm/Standard/Festive or Effects intensity as current behavior (allowed wording:
    superseded / removed / ignored / no intensity). It also rejects the pre-v9 count
    strings (whole-library stays 10/20 only, scope all stays 10/20,
    only 10/20 count choices, library = 10/20 only).
- qa/frontend/t41-quick-test-copy.test.tsx (new, 4 tests) is the rendered proof for
  F1/F3: all three /quick-test/:bank pages in EN and ZH, count buttons equal to
  SESSION_COUNTS, exact localized hints, absence of the stale copy, 30/50 Start
  hrefs, and the group 10/20/30/All launcher. QA frontend suite: **8 files / 144
  tests** pass. qa/frontend/t26-static.test.ts [UI-16] was updated for the t40
  constant-derived launcher (it previously asserted the removed hard-coded choices).
- Traceability cleanup: R17 row, E27 row, the v8 addendum banner and FX-01…FX-04
  headings are marked SUPERSEDED (v8 historical; replaced by R19 / FX-05 / FX-06 /
  E30); pre-v9 count/POS claims in R6/R16/E08/E26 and COUNT-04/05/06, UI-01/11/12/16
  were amended. qa/tests/README.md and the v8 qa/README.md addendum were updated.
- No Playwright/Chromium/e2e run; no screenshots; no product/README/docs edits. Full
  report: qa/reports/t41-verify-hint-constants.md; logs qa/artifacts/t41-*.
