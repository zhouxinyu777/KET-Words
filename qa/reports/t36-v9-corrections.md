# t36 — Independent QA verification: v9 corrections (R18–R22)

- Date: 2026-12-22
- Task: t36 (independent QA verification of t34, t35 and the t39 guest migration)
- Owner: qa-v11
- Scope verified (read-only for QA): `server/src/routes/sessions.ts` + `server/API.md`
  (t34), `server/migrations/003_guest_account.sql` (t39), and the t35 frontend changes
  under `src/**` (effects profile, sound, particles, FULL LIST POS badge, Quick Test
  counts, female-first voice, GUEST ENTRY, hidden signed-in email). QA changes are
  confined to `qa/**`; no product source, server code, README/docs or screenshots were
  changed by QA.
- Method: the real backend on the QA port 3101 + isolated `ket_words_test` (plus
  transient `ket_words_test_guest*` scratch databases), QA-owned Vitest/jsdom +
  source/CSS static suites, the product Vitest suite, `pnpm typecheck`, `pnpm build`,
  `pnpm typecheck:server`, `pnpm build:server`, plan and guard checks, and the DB reset
  tool. **No Playwright, Chromium, browser automation, `qa.cmd e2e` or screenshot
  updates were used or run.**

## Verdict

**PASS** — the assigned acceptance criteria for R18–R22 are met, the independent
API/DB and frontend suites pass, and the product suite/typecheck/build are green.
No blocking or high-severity defect was found. Two low-severity observations and the
real-device residual checks are recorded below.

| Acceptance criterion | Result |
|---|---|
| API tests cover library 10/20/30/50 success + invalid rejection, group 10/20/30/all/null success + rejection, tiered selection order/shuffle for numeric counts, unchanged mistakes, and the guest migration (exact row, bcrypt, login by username/email, shared data, idempotency/conflict, registration uniqueness) on a reset `ket_words_test` | **PASS** — 13 API files / 66 tests, all pass; 003 guest scratch conflict scenarios pass; `ket_words` unchanged |
| QA frontend tests/source checks cover intensity removal, single rich profile, particle policy/counts/restoration, sound retuning/noise/fallbacks, female voice selection/fallbacks, Chinese badge, Quick Test library 30/50 + group 30/All | **PASS** — QA frontend 7 files / 140 tests, all pass (18 new t36 tests + 2 additional restoration cases; many existing cases rewritten with expanded assertions) |
| QA frontend tests cover GUEST ENTRY directly below Sign In (direct login, busy/error, EN/ZH labels), no signed-in page displays email while login/register fields remain, guest sharing in mocks/evidence | **PASS** — `t36-ui.test.tsx` GUEST-02 tests + API `guest.test.mjs` |
| Existing product tests + QA suite pass; typecheck, build, plan, guards pass; traceability/report updated | **PASS** — product 16 files / 207 tests; plan 22/22 requirements, 109 cases, E01–E33; guards 28 checks; reset PASS |
| No Playwright/Chromium/e2e, no screenshots/docs changes; residual real-device checks and defects reported; verdict PASS/FAIL | **PASS** — no browser automation; `docs/**` untouched by QA; residuals + 2 low observations below |

## Commands run (final results)

| Command | Result | Log / evidence |
|---|---|---|
| `node qa/tools/run-api-tests.mjs` | **exit 0 — 13 files / 66 tests, 66 pass, 0 fail; `ket_words` unchanged before/after** | `qa/artifacts/logs/t36-api-full.log` |
| targeted API (`guest`, `docs-contract`, `data`, `default-mode`) | exit 0 — 21/21 tests | `qa/artifacts/logs/t36-api-targeted.log` |
| `pnpm exec vitest run --config qa/frontend/vitest.config.ts` | **exit 0 — 7 files / 140 tests pass** | `qa/artifacts/logs/t36-qa-frontend-final.log` |
| `pnpm test` (product) | **exit 0 — 16 files / 207 tests pass** on rerun (first full run had one transient i18n title race; see O1) | `qa/artifacts/logs/t36-vitest-rerun.log`, `t36-vitest.log`, `t36-vitest-i18n.log` |
| `pnpm typecheck` | exit 0 | `qa/artifacts/logs/t36-typecheck.log` |
| `pnpm build` | exit 0 — `dist/index-CM7_I0q8.css` 98.72 kB, `dist/index-eUtydC9F.js` 426.18 kB | `qa/artifacts/logs/t36-build.log` |
| `pnpm typecheck:server` / `pnpm build:server` | exit 0 / exit 0 | `qa/artifacts/logs/t36-typecheck-server.log`, `t36-build-server.log` |
| `node qa/tools/check-plan.mjs` | **PLAN CHECK PASS — 22/22 requirements, 109 cases, E01–E33** | `qa/artifacts/logs/t36-plan.log` |
| `node qa/tools/check-guards.mjs` | **GUARDS PASS (28 checks)** | `qa/artifacts/logs/t36-guards.log` |
| `node qa/tools/reset-test-db.mjs` | **RESET PASS** — 3 libraries / 76 groups / 2,843 entries; `ket_words` untouched; `ket_words_test` recreated+migrated+seeded (003 applied) | `qa/artifacts/logs/t36-reset-db.log`, `t36-reset-db-final.log` |

QA frontend suite composition: `t26-ui` 5, `t26-static` 15, `t31-effects-core` 43 (+1),
`t31-effects-ui` 31, `t31-effects-static` 28 (+1), `t36-ui` 8, `t36-voice` 10 = 140
tests (18 new in t36 + 2 additional restoration cases; the pre-existing t26/t31 files
were updated to the v9 contract with expanded assertions, not merely left green).

Tracked evidence copies (the `qa/artifacts/logs/` originals are gitignored transient
logs): `qa/artifacts/t36-api-tests-final.txt`, `t36-api-targeted.txt`,
`t36-qa-frontend-final.txt`, `t36-vitest-final.txt`, `t36-vitest-first-run.txt`,
`t36-vitest-i18n-alone.txt`, `t36-typecheck-final.txt`, `t36-build-final.txt`,
`t36-typecheck-server.txt`, `t36-build-server.txt`, `t36-plan-final.txt`,
`t36-guards-final.txt`, `t36-reset-test-db-final.txt`.

## Backend verification (R18, R22)

### t34 — Quick Test counts (R18)
Independently re-read `server/src/routes/sessions.ts` and the updated `server/API.md`,
then exercised the real API:

- **Library allow-list**: `plannedCount` 10/20/30/50 accepted; 5, 0, -1, 21, 25, 40,
  51, 1000, `"10"`, `"30"`, `"50"`, 10.5, 30.5, `"all"`, `null`, missing → 400
  `VALIDATION_ERROR` (`details` array) with **no session rows created**.
- **Group allow-list**: 10/20/30/`"all"`/`null` accepted; 5, 0, 11, 21, 25, 31, 40,
  50, `"10"`, `"30"`, 30.5, missing → 400. `prefixes` 30 → 19, `topic-14` 30 → 6,
  unit-01 30 → 30 unique group entries (min(requested, available)).
- **Numeric request fix**: selection uses `typeof rawPlanned === 'number'`; 30/50 no
  longer fall back to 10. Verified 50-entry library sessions return exactly 50
  unique entries for `roots`/`topics`/`units`, and 30-entry group sessions return 30.
- **Tiered selection**: `roots` (104) with 8 New (two zero-seen rows) + 12 Learning +
  84 Learned → 30 = 8 New + 12 Learning + 10 Learned (source order), 50 = 8 New + 12
  Learning + 30 Learned; `shuffle=true` keeps New first, Learning second, Learned last
  and never moves entries across tiers. `unit-01` (58) with 12 New + 18 Learning + 28
  Learned → 30 = exactly all New + all Learning (deterministic set, shuffle only
  reorders within tiers, repeated 30 requests select the same set). Existing 10/20,
  group All/null, and the 3-tier fill cases remain green.
- **Mistakes unchanged**: all active mistakes newest-first, `plannedCount` all/null
  only, shuffle randomizes the whole pool; the existing `[COUNT-08]` mistakes test
  still passes.
- **Docs**: `server/API.md` documents library `10`,`20`,`30`,`50` only, group
  `10`,`20`,`30`,`"all"`,`null`, min(requested, size), and the unchanged mistakes
  rules; a docs-contract test guards against regressions to "10 or 20". No schema
  change.

Note: on the seeded data every library has >50 entries (104/1253/1486), so the
"requested > available" cap for the library scope cannot be observed through the API
without deleting entries; the cap was verified for the shared numeric path through
group 30 (topic-14 → 6, prefixes → 19) and library 30/50 exact counts. No library
`plannedCount` outside {10,20,30,50} is accepted, so a library request can never
exceed 50 entries anyway.

### t39 — Shared guest account (R22 / GUEST-01)
`qa/tests/guest.test.mjs` (7 tests) against the real migrated `ket_words_test`:

- **Exact row**: one guest-identifying user; `schema_migrations` records
  `003_guest_account` exactly once; row = id `b33293d5-21fc-4a30-927b-a9a2d167e16c`,
  username `guest`, email `guest@guest.com`, `auto_play_audio = 0`,
  `default_mode = 'en-zh'`; `password_hash` matches `$2[b|y]$10$…` (cost 10),
  `bcrypt.getRounds = 10`, `bcrypt.compare('12345678', hash) = true`, near-miss and
  other passwords false.
- **Login**: identifiers `guest`, `guest@guest.com`, `GUEST`, `Guest@Guest.com` +
  `12345678` → 200 with the same fixed user id and normal user JSON; `/me` works;
  wrong password → 401 `INVALID_CREDENTIALS`, no session.
- **Shared data**: two independent sessions; PATCH `{autoPlayAudio:true,
  defaultMode:'spelling'}` through A is visible through B's `/me`; a correct answer
  posted through A (`units:unit-01:abroad`) is visible in B's and a third login's
  `/api/progress` (`seen` +1); defaults restored afterwards.
- **Idempotency**: after setting the guest to non-default settings, running the 003
  SQL by hand leaves the row and user count identical (settings preserved);
  re-running `pnpm db:migrate` returns exit 0 with "0 migration(s) applied, 3 already
  applied", row unchanged, 003 recorded once; defaults restored.
- **Registration collisions**: username `guest`/`Guest` → 409 `USERNAME_TAKEN`;
  email `guest@guest.com`/`GUEST@GUEST.COM` → 409 `EMAIL_TAKEN`; no user created.
- **Conflicts on isolated scratch DBs** (`ket_words_test_guestu/gueste/guesti`,
  built from 001+002 only with the migrate-runner checksums reproduced):
  pre-existing username `Guest`, email `GUEST@guest.com`, or the reserved id makes
  `pnpm db:migrate` exit non-zero with `003_guest_account.sql` + `uq_users_username`
  / `uq_users_email` / `PRIMARY` in the output, does **not** record 003, leaves the
  existing row byte-identical (id/username/email/hash/`auto_play_audio=1`/`zh-en`),
  inserts no guest row, and leaves exactly one user. All scratch DBs are dropped
  afterwards.
- **Clean scratch apply**: `ket_words_test_guestok` → migrate applies 003 once
  ("1 migration(s) applied, 2 already applied"), guest row exact + bcrypt valid;
  after changing guest settings in SQL, a rerun reports "0 migration(s) applied, 3
  already applied", preserves the changes and keeps one user.
- **Source**: 003 is a single `INSERT INTO users … SELECT … WHERE NOT EXISTS`
  statement — no ALTER/CREATE/DROP/UPDATE/DELETE; docs describe credentials,
  idempotency, conflict handling and "no table, column, or endpoint".

## Frontend verification (R19, R20, R21, R18/UI-17, R22/GUEST-02)

### R19 — One rich effects profile + restored particles (FX-05)
Updated `t31-effects-core/ui/static` to the v9 contract and added restoration checks:

- **Intensity removed**: the effects module exposes no `EFFECTS_INTENSITIES` /
  `isEffectsIntensity` / `DEFAULT_EFFECTS_INTENSITY`; preferences expose no
  `effectsIntensity` key/API; no `dataset.effectsIntensity`, no stale
  `ket-words:effects-intensity` writes, no `html[data-effects-intensity]` or
  Calm/Festive rules in `styles.css`; the account menu has no intensity group or
  Calm/Standard/Festive buttons (EN and 中文); the hint text says one rich profile is
  always on. A legacy runtime settings object with `effectsIntensity:'calm'` maps
  exactly like the rich plan; stored `loud`/`calm`/`festive` values are ignored.
- **Routine answers**: `answer.correct` → `['correct']`, `visual:null`; `answer.wrong`
  → `['wrong']`, `visual:null`; quiz integration asserts no
  `.sensory-effect--correct/-wrong` overlay; the `ui.tick` press stays a ring with 0
  particles.
- **Counts and restoration**: combo 10/20/30/40 → 18/26/34/34; full-bloom 36; results
  100/90/70/50/10 → 34/28/22/16/10; hard caps 40 particles / 24 ambient / 3 moments.
  Particle layout: combo 18 = 15 petals + 3 sparkles (size 8–14), full-bloom 36 = 24
  petals + 12 leaves (size 9–16), results 34 = 26 petals + 8 sparkles (size 6–12),
  legacy `correct` = sparkle/petal alternation and `wrong` = 2 seeds + 4 leaves (the
  helper retains them even though routine answers no longer request a visual);
  deterministic layouts, travel > 80px, >10 distinct rotations, source order/stagger
  constraints. CSS restored: 42px press ring (`margin:-21px 0 0 -21px`, 420ms ring),
  8px default petal (`height calc(size*1.5)`, 75%/25% radius), `sensory-particle-fly
  … 1100ms`, sparkle 10px glow, 68% core gradient, `sensory-core-bloom 1.8s`,
  combo core `animation-duration: 1.6s`; reduced-motion block still disables effect/
  ambient/chart animations, opacity 0.82, no press visual, sound/haptics unchanged;
  legacy `.combo-celebration` 14 petals and ambient 14 particles (4 static) intact.
- **Preferences/storage**: default Sound effects on, ambient off, haptics on only
  with Vibration API; toggles persist; storage-throw and invalid-value tolerance;
  no backend call / no PATCH from Effects controls; Auto-play audio stays outside.
- Product `src/effects.test.tsx`, `src/styles.test.ts`, `src/lib/effects.test.ts`
  remain green.

### R19 — Restored/enriched sound (FX-06)
Real `src/lib/audio.ts` driven with the recording fake `AudioContext`:

- **Master/context**: one shared context, unlock/resume idempotent, lazy resume,
  closed-context recreation, reset closes; exactly one master gain at **0.75**.
- **Retained cues**: correct 329.63/392/493.88 sine ×0.1; soft correct 293.66/369.99
  quieter; UI tick 246.94 / soft 220; wrong 246.94 → 196 descending, sine; every
  oscillator started/stopped.
- **Combo arpeggio**: high triangle notes 523.25, 659.25, 783.99, 1046.5 (tier 10);
  + 1318.51, 1567.98 (tier 20); + 1975.53, 2349.32 (tier 30+); volume **0.095** on
  every note; staggered starts.
- **Applause**: 5 bandpass noise layers 1700/2300/1300/2900/1100 Hz from one 1.4 s
  buffer, gains 0.06–0.09 into master, no timers, plus 3 high sparkles 1046.5/
  1318.51/1567.98; a context without buffer/filter nodes falls back to the 3
  sparkles.
- **Full-bloom**: 13 oscillators = 5 bells (523.25, 659.25, 783.99, 1046.5, 1318.51)
  with octave shimmer + 3 pad (261.63/329.63/392), main volume 0.08, plus 2 noise
  swells (3200/1400 Hz bandpass).
- **Results**: keep-going 392/440; perfect 6 high notes + 3-note chord = 9; great 4 +
  chord = 7; fair 2; triangle runs at 0.085/0.075/0.055/0.048 × 1.15 velocity; every
  tier gets a 3600 Hz airy layer and perfect/great add a 1700 Hz cheer layer.
- **Ambient**: level 0.055, 2 s looping grained wind → 720 Hz low-pass → gain →
  master with exp fade-in; same bed/gain reused; chirps only after 5200 ms while
  running; pause fades to 0.0001 and clears timer; resume fades to 0.055 and re-arms;
  stop/reset free source/timer/context. Grain/white-grain/gust synth present.
- **Fallbacks**: no `AudioContext` → `unlockAudio` false, cues `unsupported`, ambient
  `unsupported`; throwing constructor → false/`failed`; broken node factories →
  `failed` without throwing; missing speech/noise nodes skip gracefully; no recorded
  assets/fetch/speech in the audio module.
- Product `src/lib/audio.test.ts` remains green.

### R20 — FULL LIST Chinese visibility controls the POS badge (UI-18)
Updated `t26-ui`/`t26-static` and re-ran the real app + MockApi:

- Default: clue + `.pos-badge` visible; hide Chinese global ("Hide Chinese and word
  type") removes both clue and badge from every row while English term/audio, status
  `Learned`, streak pips and the En switch stay; per-row reveal ("Reveal Chinese and
  word type") restores both on that row only; per-row hide removes both; global
  show → hide resets reveals and hides all badges/clues; global show restores badges
  on every row. English behavior and per-row English reset unchanged. Search/filters
  with English hidden still work. 中文 group ARIA/buttons/reveal updated; EN copy
  updated; source gate `{chineseVisible && entry.pos.length > 0 && (` with no
  unconditional POS render.

### R21 — Female-first voice selection (VOICE-01)
`qa/frontend/t36-voice.test.ts` (10 tests) with the real `src/lib/speech.ts` and a
fake SpeechSynthesis boundary:

- **Selection**: en-GB female (Kate) beats en-US female / en-GB male/unknown; no
  en-GB female → en-US female Samantha; then en-AU female Karen; allowlist names
  (Zira, Moira, "Female" marker, Google UK English Female) recognized; "female"
  wins over "male" deny-list inside the same class.
- **Male exclusion/fallbacks**: for each of Daniel, Alex, Fred, David, Mark, George,
  Guy, Ryan, Christopher, Eric, Brian, Roger, Steffan alongside an unknown English
  voice, the unknown en-GB voice wins; male-only → `null`; "Male" marker excluded;
  non-English-only/empty → `null`; token matching (Alexa/Daniela are unknown, URI
  tokens participate).
- **Behavior**: `speakWord` uses Kate, lang en-GB, rate **0.85**, cancel before
  speak, resume, second call reuses; male-only list → prime speaks one silent
  utterance (volume 0, rate 1) with voice unset/lang en-GB, prime idempotent,
  speakWord keeps voice unset; async empty `getVoices()` subscribes once to
  `voiceschanged`, later supplies female voice and the next word uses it; prime →
  manual/auto-play reuse; no SpeechSynthesis → canSpeak/prime/speak false; throwing
  engine → false without throwing.
- **Wiring/source**: AudioUnlock primes on the first of
  pointerdown/touchstart/mousedown/keydown/click; AudioButton speaks manually
  (disabled when unsupported); QuizPage auto-speaks en-zh only when auto-play is on
  and `canSpeak()`; no audio assets/network; browser gender-metadata limitation and
  heuristic allow/deny lists documented in source. Product `speech.test.ts` and
  App auto-play/first-gesture tests remain green.

### R18 — Quick Test 30/50 frontend (UI-17)
`t26-ui` + `t36-ui` + `t26-static`:

- Library Quick Test pages (`/quick-test/{units,topics,roots}`) offer 10/20/30/50
  (no All); group `/units/unit-01` launcher offers 10/20/30/All; Start default URL
  unchanged.
- URLs and POST payloads: `/test/units/all/spelling?count=30&shuffle=0` → one
  session POST `{scopeType:'library',libraryId:'units',mode:'spelling',plannedCount:30,shuffle:false}`
  and `Question 1 of 30`; `count=50` → 50; group `count=30` → 30;
  `count=all` → `plannedCount:'all'`, 58 questions; `topic-14 count=30` caps at 6;
  cross-scope `all` on a library and `50` on a group normalize to `plannedCount:10`
  and `Question 1 of 10`. No duplicate session requests.
- Source: TestLauncher builds 10/20/30 + (All for group | 50 for whole-library);
  `modes.ts` counts/types; MockApi validation mirrors t34. Product App tests stay
  green.

### R22 — GUEST ENTRY and hidden signed-in email (GUEST-02)
`qa/frontend/t36-ui.test.tsx` (8 tests: 3 guest, 3 email, 2 Quick Test) with the real
App + MockApi:

- **Placement/labels**: on `/login` the Sign In button's immediate next element
  sibling is a native enabled `GUEST ENTRY` button (no aria-busy) with the shared
  guest hint; fields empty; MockApi auto-provisions guest / guest@guest.com /
  12345678 (mirrors migration 003).
- **Direct login/shared data**: clicking posts exactly
  `{identifier:'guest',password:'12345678'}`, lands home as `user-guest` with
  `guest@guest.com` still in API data, shows seeded progress for the shared row,
  never renders the email in body text/innerHTML or the opened account panel; sign
  out + GUEST ENTRY again resolves to the same id and progress.
- **Localized/error/busy**: with `zh` preference → heading 欢迎回来。 → button 访客进入,
  hint 使用共享访客账户登录；访客进度为共享数据。; queued 401 → alert
  用户名/邮箱或密码不正确，请重试。; no 请输入用户名或邮箱。/请输入密码。 field errors; button
  enabled without aria-busy; login body unchanged. Gated fetch → `Entering guest…`
  disabled + aria-busy=true and `Signing in…` disabled; release → home as guest;
  no premature login request.
- **Email privacy**: normal account `alice@example.com` on home + opened account
  panel shows username but never the email (API user still has it); register form
  keeps its `type=email` input and typed value, after account creation neither home
  nor the account panel contains the email; all signed-in page/component TSX
  (excluding Login/Register) contain no `.email` access or email literal; LoginPage
  keeps GUEST_CREDENTIALS and RegisterPage its email field.

## Defects and observations

**Product defects: 0 blocking/high/medium.** Two low-severity observations:

- **O1 (low, test flake, not caused by t35):** during the first full `pnpm test`
  run, `src/i18n/i18n.test.tsx > global language switch > translates the
  authenticated home, navigation and account menu` failed once: the document title
  was still `正在加载你的词库… · KET Words` instead of `首页 · KET Words` (loading-state
  race under the parallel product run). The file passed alone (14/14) and the full
  product suite passed on rerun (16 files / 207 tests). No product functional impact
  observed; no QA-owned test flake occurred in the final QA suite. Recommend the
  frontend owner consider awaiting the settled load state in that product test when
  convenient.
- **O2 (low, scope not user-visible):** the library "requested > available" cap is
  not directly observable through the API because the smallest seeded library has
  104 entries (>50) and the validator only allows ≤50 for libraries; the cap is
  verified via the shared numeric selection path with group 30 (topic-14 → 6,
  prefixes → 19). No defect.

No API/DB defects; no guest migration defects; `ket_words` was never modified
(snapshot checks passed in every runner command; reset tool reported it unchanged).

## Residual real-device checks (not run; no browser automation allowed)

1. Audible loudness/balance/clipping of the restored combo arpeggio, applause noise
   layers, full-bloom/results noise swells and ambient wind/chirps on phone speakers,
   headphones and desktop (Web Audio output can only be characterized on real audio
   hardware; QA asserts gain/frequency/noise structure, not sound quality).
2. Which voice a real browser actually selects (SpeechSynthesis exposes no reliable
   gender metadata; the allow/deny heuristics depend on each engine's voice names),
   speech rate 0.85 audibility, async `voiceschanged` behavior and iOS/Android
   auto-play/unlock after the first gesture.
3. Haptics feel, reduced-motion behavior and particle/animation performance on real
   low-end phones; charts/particles are verified structurally in jsdom/CSS only.
4. Phone layout of the FULL LIST POS badge/reveal controls, the account menu, and
   the login GUEST ENTRY button/hint at narrow widths (CSS/jdsom only; no viewport).
5. Sharing a single guest account is intentional but public: any visitor to the login
   page can use GUEST ENTRY and see/change guest progress/settings; real-device/
   product acceptance of that tradeoff remains a product decision, not a QA defect.

## Scope compliance

- QA edits only under `qa/**` (tests, tools/check-plan, traceability, README,
  reports, logs); no `src/**`, `server/**`, `README.md` or `docs/**` edits by QA; no
  commits.
- Housekeeping: an early QA Vitest invocation wrote a JSON report relative to the
  `qa/frontend` config root, leaving an empty `qa/frontend/qa/artifacts` directory.
  The workspace ACL denies deleting that subdirectory (inherited
  `DeleteSubdirectoriesAndFiles` deny); it contains no files and is excluded from
  git via `qa/.gitignore`. No product or evidence files are affected.
- No Playwright/Chromium/e2e run; `qa/e2e/**` untouched; no screenshots regenerated.
- `ket_words` untouched; `ket_words_test` owned by QA and reset; transient
  `ket_words_test_guest*` scratch DBs dropped. Verified after cleanup: the only
  `ket_words_test*` database is `ket_words_test` (guest row present after the final
  reset; 3 libraries / 76 groups / 2,843 entries).
