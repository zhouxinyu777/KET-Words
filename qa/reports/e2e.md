# t8 — End-to-end browser QA and visual acceptance report

Task: t8 [qa3] — End-to-end browser QA and visual acceptance.
Owner: qa-engineer. Date: 2026-12-20 (UTC). Verdict: **PASS — 53/53 case runs, 673/673 checks,
0 product defects, 86 screenshots**.

- App under test: **built** frontend (`dist/`, `pnpm build` exit 0; `index-BxMHkIUS.js`
  341,556 B + `index-CLycipHd.css` 54,747 B) served by the QA backend on
  `http://127.0.0.1:3101` (test env: `DB_NAME=ket_words_test`, `NODE_ENV=test`,
  `PORT=3101`), backed by the cleanly re-seeded `ket_words_test` DB
  (`db:migrate` + `db:seed`, 3 libraries / 76 groups / 2,843 entries).
- Browser: system Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`,
  headless) driven by `playwright-core@1.66.1` (devDependency in `qa/package.json`).
- Viewports: **1440×960** desktop and **390×844** mobile; extra 921/920 px breakpoint spot
  check in UI-08.
- Suite: `qa/e2e/` — 38 cases → 53 runs (see `qa/e2e/README.md`). Every case runs in a
  fresh browser context with a fresh API-registered user.
- Artifacts: `qa/artifacts/e2e-summary.json` (all checks, measurements, filtered noise,
  screenshot paths), `qa/artifacts/e2e-final.log` (full console output of the final run),
  `qa/artifacts/screenshots/` (86 PNGs).
- Safety: `ket_words` snapshot before/after → **unchanged**; the runner auto-started the
  QA backend on 3101 and stopped it afterwards; port 5173 (user Vite) was never used or
  contacted. QA changed only `qa/**`.

## Final command evidence

```
$ .\qa\qa.cmd db-reset            # exit 0: drop/recreate ket_words_test, migrate, seed, counts 3/76/2843
$ pnpm build                      # exit 0: tsc -b + vite build (2279 modules, built in 392ms)
$ .\qa\qa.cmd e2e                 # exit 0
[e2e] started QA backend on http://127.0.0.1:3101 (pid 16672, DB ket_words_test)
[e2e] http://127.0.0.1:3101 health={"ok":true,"status":"ok","database":"up",...} · 38 case(s) · screenshots -> .../qa/artifacts/screenshots
... 53 PASS lines ...
[e2e] stopped the QA backend started by this run
[e2e] protected ket_words unchanged: OK
[e2e] 53/53 runs passed · 673 checks (0 failed) · 86 screenshots
```

- Summary timestamps: `2026-12-20T15:32:45Z` → `2026-12-20T15:35:57Z` (~3 min 13 s).
- Console/network gates: **0** unexpected console errors, **0** page errors, **0**
  unexpected failed API responses across all 53 runs. **62** expected messages were
  filtered: every one is the signed-out `GET /api/auth/me` 401 probe and its Chrome
  "Failed to load resource … 401 (Unauthorized)" console line (plus the explicitly
  allowed AUTH-11 wrong-password 401, MISTAKE-04 empty-re-test 409 and AUDIO-02 simulated
  500 — each requested by `t.allowNetwork`/`t.allowConsole` inside its case).
- Overflow: `scrollWidth <= innerWidth + 1` and zero out-of-viewport elements on every
  page/quiz/form checked at both viewports (Home, library, group, Mistakes, Progress,
  quiz en-zh/zh-en/spelling/mixed, login, register; 35 desktop + 32 mobile checks in UI-08
  plus every case's own overflow checks).

## Requirement-by-requirement verdict (all 10 covered)

| Req | Requested change | Verdict | Evidence (cases → key checks) |
|---|---|---|---|
| **R1** | Test-Focus Learner-style UI per approved mockups | **PASS** | UI-01: computed tokens equal the approved `.qa/preview` values (`--bg #111827`, `--bg-deep #0c1322`, `--panel #1f2937`, `--indigo #6366f1`, `--text #e5e7eb`, `--success #34d399`, `--danger #fb7185`); `color-scheme: dark`; body bg `rgb(17,24,39)`, text `rgb(229,231,235)`; system UI font stack (no Fraunces/DM Sans, no external font requests); indigo gradient primary button; dark card surfaces. UI-02/03/04: Home / quiz / Progress layouts at 1440×960 and 390×844 match the mockup structure (hero + 3 library cards + metrics; quiz toolbar/prompt/4 answers/feedback/progress/nav/metrics; Progress metrics/learning progress/review/recent tests). UI-05: no `.qa` references in src/public/index.html/dist; production bundle works same-origin. UI-08: every route and all 4 quiz modes clean, no overflow. 86 screenshots. |
| **R2** | MySQL backend | **PASS** | UI-05: production bundle served by the backend on 3101; no `.qa` runtime dependency; no progress/auth in browser storage (v3: only `PreferencesContext` uses `localStorage` for device theme/background-sound preferences); all requests same-origin. PROG-02 (both viewports): Progress UI equals `GET /api/progress`; clearing localStorage/sessionStorage + reload keeps the same metrics/review/sessions; a fresh browser context (new session) shows the same data → server/MySQL is the source of truth. DB backing verified independently in t7 (`qa/reports/api.md`, DATA-01…08). |
| **R3** | User management | **PASS** | UI-06 (both): all 8 protected routes redirect signed-out visitors to `#/login` with no app content; register screen reachable; no bypass link; deep-link `#/progress` → login → lands on Progress; signed-in visitors are redirected away from `/login` and `/register`. AUTH-11: empty/invalid register shows inline `.field__error`s; valid registration lands on Home with username in topbar; reload stays signed in; account panel shows username+email + auto-play switch; Sign out returns to login and `/api/auth/me` → 401; wrong password shows `.form-alert` "Incorrect username/email or password…" without navigation; correct login lands on Home; session cookie not readable from `document.cookie`. API-side auth/isolation in t7 AUTH-01…10/12. |
| **R4** | DB stores libraries / groups / entries / user progress / user mistakes | **PASS** | Browser: UI-02 library/group browsing shows 30 unit groups + entries; quiz starts from server sessions and writes progress (COUNT-07 results ↔ server session 4/6; PROG-02 UI ↔ API); mistakes page lists server active mistakes and clears them after two consecutive corrects (MISTAKE-04/05); progress survives reload/storage clear/new context (PROG-02). DB schema/counts/rows independently verified in t7 DATA-01…08 (3/76/2843, FKs, DB rows). |
| **R5** | PREVIOUS / NEXT on every quiz question | **PASS** | NAV-01 (both): `Previous` and `Next` visible on all 6 questions; PREVIOUS disabled on Q1 and enabled from Q2; NEXT disabled until the current question is answered (t5 contract). NAV-02: PREVIOUS returns to Q1 with read-only "Correct!" feedback, 4 disabled answers, no OK, no extra POST, no re-advance, no second chime. NAV-03: manual NEXT during the 800 ms delay advances exactly one step and cancels the timer (still Q2 after 1.1 s); last question reaches results; 6 answers posted. NAV-04: revisited correct and wrong questions show recorded feedback read-only; OK on the revisited wrong question advances; no re-score (server still 2 answers). NAV-05: PREVIOUS during the delay cancels auto-advance (still Q1 after 1.25 s); NEXT during the delay advances exactly one step; natural auto-advance fires once (measured **854 ms**). NAV-06: unanswered Q1/Q2 cannot be skipped (force-click NEXT does nothing, 0 extra POSTs); PREVIOUS on unanswered Q2 returns to answered Q1; results only after all 6 answered (6 POSTs, server total 6). |
| **R6** | Test counts 10 / 20 / All for group scopes | **PASS** | COUNT-01 (both viewports): unit, topic and root-group launchers show exactly `10`, `20`, `All` (default 10); All footer shows the true count (unit-01 58, topic-14 6, prefixes 19) and the start link carries `count=all`; whole-library launchers show only `10`, `20`. COUNT-02: prefixes All = 19 questions with session `plannedCount 19` + every prefix entry, POST `{scopeType:"group",libraryId:"roots",groupId:"prefixes",mode:"en-zh",plannedCount:"all"}`; topic-14 All completes 6/6 with results ring `6 / 6` and session 6/6/planned 6. COUNT-03: topic-14 10 → 6; prefixes 20 → 19; unit-01 10 → 10; unit-01 20 → 20; topic-07 20 → 20 (counter + session plannedCount + unique entryIds). COUNT-04 (both): whole-library `count=all` URL falls back to 10 (counter "Question 1 of 10", POST plannedCount 10, 10 unique library entryIds); `count=20` still yields 20. COUNT-07: results 67% 4 / 6 equals the server completed session (4/6, planned 6) and progress summary. Backend count validation in t7 COUNT-05/06. |
| **R7** | Correct → sign + bright success sound then auto-advance; wrong → sign + correct answer, waits for OK/NEXT | **PASS** | ANS-01 (desktop+mobile): correct click → "Correct!" within ~48–79 ms, success icon + `.answer.is-correct`/correct input, **3 triangle oscillators at 880 / 1174.66 / 1567.98 Hz** with gain envelopes + new AudioContext, then auto-advance without input: en-zh **871 ms** (mobile 870 ms), zh-en **845 ms**, spelling **864 ms** (all in the 0.4–2.5 s band). ANS-02 (both): wrong → "Not quite." + error icon + `.answer.is-wrong`, correct meaning/answer text shown, **no success chime** (0 oscillators), **no auto-advance after 2.5 s+**; OK advances; NEXT advances; no LEARNED badge on wrong. ANS-06: chime only on correct; with `AudioContext` undefined or throwing, feedback + auto-advance still work with zero errors. ANS-07: feedback live region `role=status aria-live=polite`, correct meaning text announced, keyboard-only wrong→OK→next and correct paths work. COMBO-01: Combo x1→x2→x3, reset x0 on wrong, restart x1/x2, new round x0. |
| **R8** | Mark LEARNED after answering the same entry correctly twice | **PASS** | UI-03 (both): after one seeded prior correct, the first UI correct shows the `.learned-badge` with text **LEARNED** (feedback "Correct!" + icon + live region). MISTAKE-04: re-test 1 (first correct after wrong) shows no badge and the mistake stays active; re-test 2 (second consecutive correct for both entries) shows LEARNED for each; after both are learned the active list is empty, server `learned 2 / activeMistakes 0`. LEARNED state drives progress (UI-04/PROG-02 show Learned counts from API). Backend rules/DB persistence in t7 LEARN-01…06. |
| **R9** | en-zh auto-play word audio switch persisted per user | **PASS** | AUDIO-01 (both): `Auto-play word audio` switch visible in en-zh and mixed quiz toolbars, hidden in zh-en and spelling, default off from `/api/auth/me`. AUDIO-02: toggling sends `PATCH /api/auth/settings {autoPlayAudio}` and persists (`/api/auth/me`, reload keeps state); account menu switch mirrors it; a simulated 500 shows `.toolbar-alert[role=alert]` and the switch stays at the server value; toggling works again afterwards. AUDIO-03: with auto-play ON each newly displayed en-zh question speaks exactly once (en-GB, rate 0.85, English term, "/"→" or "; never the clue); revisits do not re-speak; toggling off mid-question applies from the next question; toggling on applies from the next question; root-group morphemes (prefixes) are auto-spoken once. AUDIO-04: with auto-play OFF nothing is spoken automatically, the manual audio button still speaks the word, and enabling mid-question affects the next question. AUDIO-05: Alice ON / Bob OFF isolated in quiz + account menu; Bob toggling ON does not change Alice; Alice toggling OFF in the account menu leaves Bob ON; a fresh Alice context still shows OFF. AUDIO-06: zh-en and spelling never auto-speak; mixed speaks only en-zh questions (observed across all 6 mixed questions: zh-en/spelling silent, en-zh prompts spoken with the displayed word); with `SpeechSynthesisUtterance` unavailable there are no speak attempts, the manual button is disabled, and the quiz still works. Server-side persistence in t7 AUDIO-02/05 API cases. |
| **R10** | Remove day-streak from Home and Progress; no daily-practice requirement | **PASS** | STREAK-01 (both): Home visible text has no day-streak/daily-practice wording and does not contain "streak" at all; no aria/title/alt carries "streak"; metrics are Explored, Learned, Accuracy (no daily-goal metric). STREAK-02 (both): Progress likewise clean; metrics are Explored, Accuracy, Learned, Tests; today's totals remain informational in the API. STREAK-05: quiz metrics are Correct, Accuracy, Combo, Learned, no streak. STREAK-04: fresh user with 0 answers today can start a whole-library test immediately (Question 1 of 10, session plannedCount 10), no dialog/gate copy, Exit returns to the library; Home has no daily-goal metric. PROG-02/UI-04: today's answered/correct totals remain informational; `dailyGoal` is absent from API responses. API/schema side (no day-streak keys, only `correct_streak`) in t7 STREAK-03/04. |

## Per-case results (final run)

All runs PASS. `d` = 1440×960, `m` = 390×844.

| Case | Viewports | Checks | Key evidence |
|---|---|---|---|
| UI-01 | d, m | 20 + 20 | Tokens/vars/fonts/primary action/card surfaces on login + Home; 0 external requests; no `.qa`; 4 screenshots |
| UI-02 | d, m | 18 + 18 | Hero h1, 3 library cards, word of the day, Home metrics = API (Explored 3, Learned 1, Accuracy 75%; no daily-goal metric); card → Unit Words (30 groups) → Unit 01 (entries) → back; no overflow |
| UI-03 | d, m | 21 + 21 | Quiz layout per mockup; metrics labels/values; PREVIOUS/NEXT; auto-play switch; LEARNED badge "LEARNED" on 2nd consecutive correct |
| UI-04 | d, m | 10 + 10 | Progress metrics = API; learning legend; review row "able"; session row; no streak wording/aria; no overflow |
| UI-05 | d | 9 | 0 `.qa` refs in src/public/index.html/dist; 0 localStorage/sessionStorage calls outside the scoped `PreferencesContext` UI preferences (comments excluded); dist bundles exist; same-origin assets; rendered HTML no `.qa` |
| UI-06 | d, m | 16 + 16 | 8 protected routes → `#/login`, no app content; register screen; no bypass; deep link returns to Progress; signed-in `/login` & `/register` → Home |
| AUTH-11 | d | 15 | Inline register validation; valid registration → Home + username; reload persists; account panel identity/switch; Sign out → login + `/me` 401; wrong password alert; correct login |
| STREAK-01 | d, m | 5 + 5 | No day-streak wording or "streak" text/attributes on Home; metrics unchanged |
| STREAK-02 | d, m | 6 + 6 | No day-streak wording/"streak" text/attributes on Progress |
| STREAK-04 | d | 9 | 0/10 today user starts a 10-question quiz with no gate; plannedCount 10; Exit returns to Unit Words |
| STREAK-05 | d | 5 | Quiz metric labels = Correct/Accuracy/Combo/Learned; no streak wording or daily-goal metric |
| UI-07 | d | 13 | h1 on Home/Progress/Mistakes; all visible buttons/links/inputs named; focus ring on Tab; keyboard wrong→OK→advance and correct path; reduced-motion context: transitions 1e-05 s, animations none, matchMedia true |
| COUNT-01 | d, m | 20 + 20 | unit-01/topic-14/prefixes: exactly 10, 20, All (default 10); All footers 58/6/19; `count=all` hrefs; library pages only 10/20 |
| COUNT-02 | d | 8 | prefixes All: "Question 1 of 19", plannedCount 19, all prefix entryIds, exact POST body; topic-14 All completed: results 6 / 6, server session 6/6 planned 6 |
| COUNT-03 | d | 12 | topic-14 10→6, prefixes 20→19, unit-01 10→10, unit-01 20→20, topic-07 20→20 (counter + session) |
| COUNT-04 | d, m | 8 + 8 | Library `count=all` → 10 questions, POST plannedCount 10, 10 unique entries; `count=20` → 20 |
| NAV-01 | d, m | 8 + 8 | Both controls visible on every question; disabled states; results after last answer (6 / 6) |
| NAV-02 | d | 13 | Q1 revisit read-only, no re-POST (1 answer), no auto-advance after 1.1 s, no second chime; server totalAnswers 1; Q2 unanswered again |
| NAV-03 | d | 9 | Disabled NEXT can't skip; manual NEXT during delay → exactly one step, timer cancelled after 1.1 s; last question → results 6 / 6; 6 POSTs; session completed 6/6 |
| NAV-04 | d | 13 | Revisit correct + wrong feedback read-only, no extra POSTs, no auto-advance on revisited wrong; OK advances; server still exactly 2 answers |
| NAV-05 | d | 7 | PREVIOUS during delay cancels (still Q1 after 1.25 s); NEXT during delay advances one step (still Q4 after 1.15 s); natural auto-advance 854 ms; 6 answers |
| NAV-06 | d | 10 | Unanswered Q1/Q2 not skippable (force-click does nothing, no POST); PREVIOUS from unanswered Q2 → Q1; results only after all 6 answered |
| ANS-01 | d, m | 17 + 7 | Correct feedback latency 77/48/70/79 ms; 3-oscillator arpeggio (triangle, 880/1174.66/1567.98 Hz, gains ≥ 3, 1 context); auto-advance en-zh 871 ms, zh-en 845 ms, spelling 864 ms, mobile en-zh 870 ms; all within 0.4–2.5 s |
| ANS-02 | d, m | 13 + 13 | Wrong: "Not quite." + icon + correct meaning, no badge, OK + NEXT enabled, 0 chime; still Q1 after 2.5 s+; OK → Q2; Q2 wrong holds 1.2 s; NEXT → Q3 |
| ANS-06 | d | 10 | Fake: 3 oscillators + gains + context on correct, none on wrong; AudioContext undefined → works; AudioContext throwing → works; no errors |
| ANS-07 | d | 9 | Labelled answer group; keyboard Enter wrong/correct; role=status/aria-live=polite; correct meaning in live text; OK via Enter advances |
| COMBO-01 | d | 10 | Combo sequence x1, x2, x3, x0 (wrong), x1, x2; new round x0; server 6 answers/5 correct |
| COUNT-07 | d | 8 | Results title "Nice progress!", ring "67% 4 / 6"; server session completed 4/6 planned 6; progress tests 1, total 6, correct 4, accuracy 67; progress embeds same session |
| MISTAKE-05 | d | 12 | Empty state "0 active mistakes", no rows, "No active mistakes", no re-test link; seeded rows newest-first abroad ("Missed 2 times") / able ("Missed once"); "2 active mistakes"; no overflow |
| MISTAKE-04 | d | 22 | List 2 active; link → `#/test/mistakes/all/en-zh`; "Mistakes re-test" toolbar; POST `{scopeType:"mistakes",mode:"en-zh",plannedCount:"all"}`; session entryIds [say, reading] newest-first; re-test 1: both first corrects no badge, results 100% 2/2, still 2 active; re-test 2: both second corrects show LEARNED, results 2/2, list empty (0 active, no rows, no link); server activeMistakes 0/learned 2/tests 2/total 6/correct 4; direct empty re-test → 409 allowed, error state "We couldn't start this test." / "There are no active mistakes to review." + Try again + Back to Mistakes |
| AUDIO-01 | d, m | 9 + 9 | en-zh switch visible/off/default from `/me`; manual audio present; hidden in zh-en + spelling; visible in mixed |
| AUDIO-02 | d | 13 | PATCH `{autoPlayAudio:true}` → `/me` true; reload keeps ON; account menu mirrors ON; OFF persists across reload; simulated 500 → `.toolbar-alert[role=alert]`, switch stays OFF, server stays false; toggle works after unroute |
| AUDIO-03 | d | 13 | Q1 spoken once ("writing" etc., en-GB, 0.85, not the clue); Q2 once; revisit Q1/Q2 no re-speak; toggle off → Q3 silent; toggle on mid-Q3 no immediate speak → Q4 spoken once; roots prefixes Q1 morpheme spoken once |
| AUDIO-04 | d | 7 | OFF: 0 spoken on Q1; manual button speaks the word (en-GB); Q2 not auto-spoken; toggle ON mid-Q2 no immediate speak; Q3 auto-spoken once |
| AUDIO-05 | d | 12 | Alice ON/Bob OFF in quiz; account menus mirror; Bob ON leaves Alice ON; Alice OFF via account menu leaves Bob ON; fresh Alice context still OFF |
| AUDIO-06 | d | 13 | zh-en/spelling silent across 2 questions each; mixed (6 questions, modes spelling/en-zh/zh-en/…): only en-zh prompts spoken with the displayed word, others silent; SpeechSynthesisUtterance unavailable → 0 speak attempts, manual button disabled, Correct! + auto-advance still work |
| UI-08 | d, m | 35 + 32 | 9 routes + 4 quiz modes + login/register at both viewports: headings, no overflow, no console errors; desktop toolbar incl. Mistakes; 921 px toolbar / 920 px mobile nav; mobile nav 6 links; screenshots for every route |
| PROG-02 | d, m | 11 + 11 | Progress UI = API (Explored 3, Accuracy 75%, Learned 1, Tests 1; 1 review row "able"; 1 session row); reload identical; localStorage/sessionStorage cleared (0/0) + reload identical; Home still shows username + Learned 1/Explored 3; fresh browser context identical |

Timing measurements recorded in `qa/artifacts/e2e-summary.json` (`info`):
ANS-01 auto-advance en-zh 871 ms / zh-en 845 ms / spelling 864 ms / mobile en-zh 870 ms
(feedback latency 77/48/70/79 ms); NAV-05 natural auto-advance 854 ms. Design delay 800 ms
(measured includes API + render); PASS band 0.4–2.5 s.

## Defects

**None in the product.** No frontend or backend defect was found; nothing was sent to
frontend-engineer or backend-engineer for a fix and no re-test after a fix was needed.
All API/DB checks passed in t7 (47/47; 48/48 after the v3 SHUFFLE-01 addendum).

Authoring-time failures in the QA suite (test-harness bugs, fixed in `qa/e2e/` only):
1. `openRoute` used hash-only `page.goto`, which left stale DOM/in-memory state for the
   next assertion (COUNT-01 default selection, AUDIO-05 account menu, MISTAKE-04 fetch).
   Fixed by forcing a real document load (via `about:blank`) between routes.
2. `qa\qa.cmd <cmd> -- --flag` passes the literal `--`; the launcher does not strip it.
   Documented flags without the separator (`.\qa\qa.cmd e2e --filter NAV`); README fixed.
3. UI-01 expected a solid indigo `backgroundColor`, but `.btn-primary` uses an indigo
   `linear-gradient` (backgroundColor transparent) — assertion now accepts the gradient
   colours; UI-05 flagged `localStorage` only inside explanatory comments — comments are
   stripped before scanning; UI-05 also navigated to `#/login` as a signed-in user (which
   correctly redirects Home) — now checks the authed Home.
4. UI-06 treated `.dash-card` as app-only, but the auth shell reuses it — app markers are
   now app-specific; auth screens still show no app content.
5. COUNT-02 / MISTAKE-04 compared `JSON.stringify` of POST bodies where key order differs
   — replaced with order-insensitive `sameJson`; MISTAKE-04 read `/api/mistakes` from the
   blank page before navigation — now uses the Node API client.
6. MISTAKE-05 expected "Missed twice"; the UI copy is "Missed 2 times" (matches the t5
   handoff) — assertion corrected.
7. MISTAKE-04 expected only Q1 to become learned in re-test 2; both mistakes had one
   correct from re-test 1, so both reach LEARNED in re-test 2 and the list empties then
   (server tests 2, total 6, correct 4). Flow/assertions corrected.
8. AUDIO-03 expected the instrumentation log to survive a full reload for the roots
   check; `window.__qa` restarts per document — the roots check now expects 1 event in
   the fresh document. AUDIO-06 sampled the "before" speech count after the en-zh prompt
   had already spoken; the mixed check now compares cumulative counts against the number
   of en-zh questions seen across all 6 mixed questions.

## Plan revisions & deviations (documented in `qa/traceability/acceptance-test-plan.md`)

- **NAV-03 / NAV-06** follow the t5 contract (NEXT disabled until the current question is
  answered; no skipping; PREVIOUS enabled from Q2; results only after every question) —
  the earlier plan wording about skipping unanswered questions is superseded and the plan
  text was updated.
- **Metric labels:** the mockup's "Mastered" slot is rendered as **Learned**; Home metrics
  are Explored, Learned, Accuracy; quiz metrics are Correct, Accuracy, Combo, Learned;
  Progress metrics are Explored, Accuracy, Learned, Tests (approved variant, consistent
  across UI, verified against the API). There is no daily-goal metric.
- **Auto-play switch** lives in the quiz toolbar for en-zh/mixed (hidden for pure
  zh-en/spelling) and is mirrored in the account menu; the account-menu instance uses the
  accessible name /Auto-play audio/i, the quiz instance "Auto-play word audio".
- **Mistakes page** copy: "Missed N times" (not "twice"); empty re-test direct URL shows
  the quiz error state instead of an empty quiz.

## Screenshots (86 PNGs in `qa/artifacts/screenshots/`)

Highlights: `ui-01-login-{desktop,mobile}.png`, `ui-01-home-*.png`, `ui-02-home-*`,
`ui-02-library-units-*`, `ui-02-group-unit-01-*`, `ui-03-question-*`, `ui-03-learned-*`,
`ui-04-progress-*`, `ui-06-login-*`, `auth-11-register-errors-desktop.png`,
`auth-11-home-desktop.png`, `auth-11-login-alert-desktop.png`, `streak-0*-*`,
`count-01-launcher-*`, `count-02-prefixes-all-question-desktop.png`,
`count-02-topic14-results-desktop.png`, `count-03-topic14-10-capped-desktop.png`,
`count-03-prefixes-20-capped-desktop.png`, `nav-01-q1-nav-*`, `nav-01-q2-nav-*`,
`nav-02-q1-revisited-readonly-desktop.png`, `nav-03-results-desktop.png`,
`nav-04-q2-revisited-wrong-desktop.png`, `ans-01-correct-feedback-desktop.png`,
`ans-02-wrong-feedback-*`, `combo-01-combo-x3-desktop.png`, `count-07-results-desktop.png`,
`mistake-05-empty-desktop.png`, `mistake-05-two-mistakes-desktop.png`,
`mistake-04-list-desktop.png`, `mistake-04-retest-question-desktop.png`,
`mistake-04-learned-badge-desktop.png`, `mistake-04-empty-after-retests-desktop.png`,
`mistake-04-empty-error-state-desktop.png`, `audio-01-en-zh-toolbar-*`,
`audio-02-switch-on-desktop.png`, `audio-02-switch-failure-desktop.png`,
`audio-03-q1-spoken-desktop.png`, `audio-04-manual-audio-desktop.png`,
`ui-08-{home,units,group,mistakes,progress,quiz-en-zh,quiz-zh-en,quiz-spelling,quiz-mixed,auth-login,auth-register}-{desktop,mobile}.png`,
`prog-02-fresh-context-*.png`. The full list with paths is in
`qa/artifacts/e2e-summary.json` → `results[].screenshots`.

## State left behind / notes

- The final browser run added QA users to `ket_words_test` (normal for QA); the DB was
  cleanly re-seeded before the run. Reset with `.\qa\qa.cmd db-reset` before any later
  phase. The QA backend started by the runner was stopped after the run; nothing listens
  on 3101 now; 3102 is free; the user's Vite server on 5173 was untouched.
- `ket_words` was only read for the before/after snapshot; the runner reported
  `protected ket_words unchanged: OK`.
- The suite is deterministic across runs: cases use fresh users and the entry order of
  sessions returned by the API; random mixed-mode/en-zh question assignment is handled by
  reading the active session's `entryIds` and the DOM per question rather than assuming
  a fixed order.
- Cross-reference: harness/seed evidence in `qa/reports/harness-t6.md`, API/DB evidence in
  `qa/reports/api.md`, traceability in `qa/traceability/requirements-matrix.md`.

## v3 addendum (2026-12-21)

- The browser suite was rerun after the v3 feature work; all **53/53 runs, 673/673 checks** pass again (86 screenshots, `ket_words` unchanged, 5173 untouched). The current `qa/artifacts/e2e-summary.json`, `e2e-final.log`, and `screenshots/` are from this run against the built bundle with the theme toggle, background-sound switch, Shuffle controls, upper feedback slot and daily curve.
- QA spec adjustments for v3: session POST bodies include `shuffle: true` (the UI default); Mistakes re-test entry-order checks are set-based because Shuffle is on; the account-panel check now expects two switches (Auto-play audio + Background sound); UI-05 allows the scoped `PreferencesContext.tsx` localStorage usage for theme/background-sound UI preferences while still asserting no stored progress/auth and no other runtime localStorage calls.
- The five v3 features also have dedicated coverage in frontend Vitest (69 tests) and the QA API suite (`SHUFFLE-01`), plus integration browser checks (34/34) for feedback-slot geometry, Shuffle, light palette/persistence, the daily curve and the background-sound toggle; see the root README verification table. The updated build was `index-Dkt3YlAJ.js` + `index-C6E1d6bg.css`.

## v4 addendum (2026-12-21, t14) — language switch + account default test mode

Task t14 [qa-v4] independently verified phase-v4 requirements 6 (global EN/中文 language
switch) and 7 (account default test mode, default `en-zh`) in the browser.

### Final full run

```
$ .\qa\qa.cmd e2e        (built dist index-D_FVEgaA.css / index-ChpqViz-.js, QA backend 127.0.0.1:3101, DB ket_words_test)
[e2e] 61/61 runs passed · 911 checks (0 failed) · 120 screenshots
[e2e] stopped the QA backend started by this run
[e2e] protected ket_words unchanged: OK
```

- Logs/artifacts: `qa/artifacts/logs/e2e-t14-final.log`,
  `qa/artifacts/e2e-summary.json` (final) and `qa/artifacts/e2e-summary-t14-final.json`
  (archived copy), 120 PNGs under `qa/artifacts/screenshots/` (34 from the new cases).
  Zero unexpected console errors / page errors / failed API responses across the run;
  `ket_words` unchanged; port 5173 untouched; the runner stopped the QA backend it
  started on 3101.
- Suite size: 42 cases → 61 runs (the four new cases run at desktop 1440×960 and mobile
  390×844). Existing 53 runs were re-run unchanged except the two QA-side adjustments
  below; all pass.

### New case results (all PASS)

| Case | Runs | Checks | Screenshots | Coverage summary |
|---|---|---|---|---|
| UI-09 | desktop + mobile | 29 + 29 | 6 | EN/中文 switch on login/register; live translation with no reload (window marker survives); `html lang`, stored `ket-words:language`, localized titles; Chinese labels/buttons/placeholders/lead/pill; Chinese client validation (empty + invalid register); 500 `DATABASE_UNAVAILABLE`, 401 `INVALID_CREDENTIALS`, 409 `EMAIL_TAKEN` mapped to Chinese; reload persistence; loading state (`Checking your session…` → `正在检查登录状态…` live, then Chinese login); boot-error state (500 `INTERNAL_ERROR` localized, live 中文 switch, `重试` recovers to Chinese login); no horizontal overflow at 390/desktop. |
| UI-10 | desktop + mobile | 54 + 54 | 18 | Signed-in switch on Home (topbar), account menu, library, group, en-zh quiz, spelling quiz, progress and mistakes. Live EN↔中文 at the same quiz question and on recorded spelling feedback; raw auto-play PATCH error alert re-translates live; `NO_MISTAKES` empty re-test error in Chinese. Chinese coverage: nav, hero, metrics, launcher counts/All hint/footer, quiz instructions/答案选项/题目导航/上一题/下一题/测试控制栏/自动播放单词发音/自动朗读/背景音效/朗读 `<term>`/metrics/feedback/LEARNED equivalents/确定, spelling hint/字母提示/检查答案/输入你的拼写答案/正确答案/你的答案, progress h1/metrics/headings/chart legend+aria+sr table, mistakes count/rows/re-test/mode, NO_MISTAKES error screen. Reload persistence; fresh context starts EN (device preference); 390/desktop no overflow. |
| UI-11 | desktop + mobile | 17 + 17 | 6 | Fresh account `/api/auth/me` = 6-key User JSON with `defaultMode:"en-zh"`; account-menu select (4 options, en-zh selected, label/hint); topbar Start test → `#/test/units/all/en-zh?count=10`; library launcher (10/20 only) and group launcher (10/20/All, All → `?count=all` + hint, 20 → `?count=20`) link/select en-zh; per-test override (Spelling, Word recall) changes only that launcher and never the account select/API; reload resets override to en-zh; Mistakes re-test link `#/test/mistakes/all/en-zh`, override `zh-en`, reload back to en-zh; no overflow. |
| UI-12 | desktop + mobile | 19 + 19 | 4 | Changing `#account-default-mode` sends exactly 6 PATCHes, each body only `{defaultMode: …}`; `/api/auth/me` matches after each; launcher + topbar Start test update live for zh-en → spelling → mixed → en-zh; after choosing spelling, reloads of `/units` and `/mistakes` show Spelling selected and `#/test/units/all/spelling?count=10` / `#/test/mistakes/all/spelling`; per-test override Word recall survives an account change to mixed (topbar + select + `/me` go mixed, launcher stays Word recall/zh-en) until reload, then launcher follows mixed; `autoPlayAudio` stayed false; reload keeps select mixed + launcher Mixed challenge; UI sign-out/sign-in and a fresh-context new login restore select mixed and Start test `#/test/units/all/mixed?count=10`; no overflow. |

### Product defect found and fixed during t14

1. **Topbar horizontal overflow at 921–1159px after adding the language switch** (Home;
   medium, layout regression). Found by the existing UI-08 breakpoint spot check in the
   first full v4 run (`breakpoint: 921px shows desktop toolbar, no overflow` failed) and
   measured by probe `qa/artifacts/tmp/probe-921.mjs` / `qa/artifacts/logs/probe-921-t14.log`:
   at 921×900, `document.documentElement.scrollWidth` was **962** vs viewport 921;
   `.topbar-actions` spanned to right=962 (toolbar 230–649, theme 657–691, language switch
   699–763, account menu 771–962), cutting off the account trigger/name. 900/920 (mobile
   nav), 1440 and 390 were fine; the new switch pushed the 921 band over. Reported to
   frontend-v4 with the measured boxes. **Fix (frontend-owned `src/styles.css`, t13
   follow-up):** `.topbar-actions .account-name { display: none }` for
   921–1159px (avatar + chevron keep the account-menu button, full name stays in the open
   panel, name returns at ≥1160px) so a max-length (32-char) username fits. **Re-verified
   after rebuild (index-D_FVEgaA.css / index-ChpqViz-.js):** probe at 390 and
   900/920/921/940/960/980/1000/1024/1080/1100/1160/1200/1280/1440 with a 32-char
   username → `scrollWidth == innerWidth`, 0 overflow offenders; UI-08 passes desktop 35
   + mobile 32 checks; final full run 61/61.

### QA-side test adjustments (not product defects)

- **UI-05** static storage scan now allows `src/i18n/I18nContext.tsx` for the
  device-level language preference (`ket-words:language`), alongside
  `src/context/PreferencesContext.tsx` theme/background preferences. Still asserts no
  `.qa` references and no other `localStorage`/`sessionStorage` usage in runtime
  sources; progress/auth remain server-backed.
- **MISTAKE-04** was order-flaky under the default Shuffle: re-test 2 reused the first
  re-test's `entryQ1/entryQ2` although each re-test session gets its own shuffled
  order (run at 14:03 failed with `No correct option for topics:topic-14:reading`).
  The case now reads `s2.entryIds[0/1]` for the second re-test (both entries are active
  and must be answered correctly once in that session). Passes (22 checks).
- **Timing note:** one UI-08 run hit 404 asset errors because a frontend `pnpm build`
  replaced `dist/assets` while the runner had already loaded the previous
  `dist/index.html`. Not a product defect; the final full run was made against a stable
  build (frontend confirmed no rebuilds during it).

### Non-blocking observation (API/DB, documented in `v4-language-default-mode.md`)

`utf8mb4_bin` is a PAD SPACE collation, so a trailing-space value such as `'zh-en '`
passes the DB CHECK if written by direct SQL; the API rejects surrounding whitespace
(AUTH-14), so it is not reachable through the app. No fix required for the product path.

Unresolved product defects at the end of t14: **0**. Fresh API test counts for v4:
see `qa/reports/api.md` v4 addendum (51/51 tests). Consolidated report:
[`v4-language-default-mode.md`](./v4-language-default-mode.md).

## Final integration rerun (post-review copy fix)

The reviewer's only visible-copy advisory (duplicated `中` in the Chinese results sentence) was fixed in `src/i18n/zh.ts` with a pinning assertion in `src/i18n/i18n.test.tsx`. After `pnpm typecheck`, `pnpm test` (10 files, 98 tests) and `pnpm build`, the full `.\qa\qa.cmd e2e` was rerun against the final bundle `index-D_FVEgaA.css` / `index-ChpqViz-.js`: **61/61 runs, 911/911 checks, 120 screenshots**, `protected ket_words unchanged: OK`. The tracked `qa/artifacts/e2e-summary.json`, logs and screenshots reflect this final run; `e2e-summary-t14-final.json` remains the archived t14 snapshot.

A follow-up localization fix moved library titles/descriptions into the i18n `banks` dictionary; UI-10 now verifies the Chinese Home cards and library-page title/description, and the suite was rerun on the rebuilt bundle `index-D_FVEgaA.css` / `index-ChpqViz-.js` with the same **61/61 runs, 911 checks and 120 screenshots**.

The final follow-up removed the **Today's goal / 今日目标** metric and the `dailyGoal` API field. QA assertions now expect Home = Explored/Learned/Accuracy and Quiz = Correct/Accuracy/Combo/Learned; the full suite was rerun against the final bundle `index-D_FVEgaA.css` / `index-ChpqViz-.js`: **61/61 runs, 911/911 checks, 120 screenshots**, and `protected ket_words unchanged: OK`.

Compact quiz follow-up: all `.prompt-meta` / `.prompt-hint` / `.pos-tag` blocks were removed from the quiz prompt, and correct/wrong feedback is now a fixed floating `.feedback` card with no `.feedback-slot`; the card background is click-through so NEXT stays usable while its OK button accepts clicks. QA assertions cover no prompt meta/hints, computed `position: fixed`, missing `.feedback-slot`, and NEXT clickability on mobile. The full suite was rerun: **61/61 runs, 911/911 checks, 120 screenshots**, `protected ket_words unchanged: OK`.

## v5 addendum (2026-12-21, t18) — Word Garden motivation effects (R13)

Task t18 [qa-v6] independently verified the t17 **frontend-only** Word Garden work:
explore garland on group cards, full-bloom backdrop, and the 10-answer combo celebration.
No API/schema/scoring change was made; QA changed only `qa/**`. Full report with the
measurements, seed matrix and defect notes:
[`word-garden.md`](./word-garden.md).

### Final full run

```
$ pnpm typecheck -> exit 0 · pnpm test -> 11 files / 115 tests pass · pnpm build -> exit 0 (2290 modules)
  dist index-BEUU6Tsx.css 82.60 kB + index-aHWnWiLm.js 391.70 kB
$ .\qa\qa.cmd api-tests -> 51/51 tests, ket_words unchanged: OK (isolated ket_words_test reset)
$ .\qa\qa.cmd db-reset  -> RESET PASS (ket_words_test ready; ket_words untouched)
$ .\qa\qa.cmd e2e       (QA backend 127.0.0.1:3101, DB ket_words_test)
[e2e] 67/67 runs passed · 1060 checks (0 failed) · 150 screenshots
[e2e] stopped the QA backend started by this run
[e2e] protected ket_words unchanged: OK
```

- Window `2026-12-21T15:54:02Z` → `2026-12-21T15:58:47Z` (~4 min 45 s); **0**
  unexpected console errors, **0** page errors, **0** unexpected failed API responses,
  **0** exceptions; 102 expected filtered messages; `ket_words` unchanged; port 5173
  untouched; the runner stopped the QA backend it started on 3101.
- Suite size: 42 cases / 61 runs → **46 cases / 67 runs** (GARDEN-01/02 at 1440×960 and
  390×844; GARDEN-03/04 at 1440×960). All 61 pre-existing runs were re-run unchanged and
  pass; 149 checks and 30 screenshots are new (1060 checks = 911 + 149; 150 screenshots =
  120 + 30).
- Logs/artifacts: `qa/artifacts/logs/e2e-t18-final.log`, `qa/artifacts/logs/garden-*.log`,
  `qa/artifacts/e2e-summary.json` (final) and
  `qa/artifacts/e2e-summary-t18-final.json` (archived copy), screenshots `garden-*`.
- `.\qa\qa.cmd plan` → 13/13 requirements, 89 cases, E01–E23; PLAN CHECK PASS.

### New case results (all PASS)

| Case | Runs | Checks | Screenshots | Coverage summary |
|---|---|---|---|---|
| GARDEN-01 | desktop + mobile | 39 + 39 | 11 + 11 | Explore garland at 0% / partial / 100% (dormant 0/7, growing 3/6 = 50 % with 5/10 leaves, complete 8/8 & 9/9 & 7/7 with 10 leaves + 2 blossoms); full-bloom layer/card only for topic-30 (7/7 learned) — none for 8/8-explored/0-learned or 9/9-explored/8-learned; EN/中文 aria; dark/light tokens; reduced motion (`animation-name: none`, opacity 0.94, wrapper transform none); labels not clipped; no page overflow |
| GARDEN-02 | desktop + mobile | 23 + 23 | 2 + 2 | No celebration on Q1–Q9; exactly one at the 10th correct (role=status, aria-live=polite, 14 petals, fixed pointer-events none); no layout shift (8 rects + scroll size identical); NEXT enabled + top hit target; hold 1592 ms (desktop) / 1591 ms (mobile) celebration→Q11 vs design 1600 ms; no retrigger at Q11+, on language switch at Q11, on revisiting Q10, or at Q20 (Combo x20); 20/20 results without celebration |
| GARDEN-03 | desktop | 16 | 2 | Sound ON: 6 oscillators / 2 new contexts (3 triangle chime 880/1174.66/1567.98 + 3 sine applause 1046.5/1318.51/1567.98); 中文 copy/aria live without remount; NEXT during the hold: clicked 214 ms after the celebration → Q11 in 30 ms; wrong answer after the combo shows 答错了。 + hit-testable 确定, advances to Q12; sound OFF: switch stores `ket-words:background-sound=0`, survives reload, 0 new audio contexts/oscillators while the celebration still shows and reaches 10/10 results |
| GARDEN-04 | desktop (reduced motion) | 9 | 2 | Reduced motion + 中文: 连对 10 题！ / 连续答对 10 题，满园花开，继续保持！ / aria 连击里程碑：连续答对 10 题; ribbon + petal `animation-name: none`, petal static at opacity 0.85; light theme while the same celebration node stays: title rgb(120, 53, 15), light ribbon gradient, still no animation; no overflow; auto-advance reaches 10/10 results |

### Product defects

**None in R13.** QA-side assumptions corrected while writing the spec (not product
defects): the full-bloom card's decorative pseudo-elements legitimately exceed the card's
content box (`scrollWidth > clientWidth`), so labels are checked individually; reduced
motion's global 0.01 ms transition rule computes as `1e-05s`; the title color settles
~100 ms after the theme flip, so the check waits for the final `rgb(120, 53, 15)`. No
pre-existing test needed a change for the garden work.

### v6 note (t23, 2026-12-22) — browser suite NOT re-run

t23 verified the t21/t22 changes (priority selection, every-10 combo, shared
AudioContext/speech priming, sprouting garden stage, quiz mobile fixes) **without any
browser automation**, by instruction: Node API/DB tests, 142 Vitest/jsdom tests,
typecheck/build and CSS static review. The browser suite was not executed, no e2e log was
written, and all 150 existing QA screenshots are byte-identical to the phase baseline.
The t18 GARDEN-02/03/04 results above remain historical evidence for the old
once-per-round cadence and per-call AudioContext; the current v6 criteria are specified in
the acceptance-test-plan v6 addendum (COMBO-02, GARDEN-05, UI-13, AUDIO-07) and verified
in `qa/reports/t23-priority-quiz.md` (with low-severity test-depth gaps listed there).
`docs/screenshots/` and the root README were not modified by t23.
