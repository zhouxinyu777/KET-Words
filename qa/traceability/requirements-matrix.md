# KET Words v2 — requirements traceability matrix

Owner: qa-engineer (t6; v4 additions in t14; v5 additions in t18). Source of truth for
*what must be proven*, mapping the ten original requested changes (R1–R10), the two v4
additions — R11 (global English / Chinese language switch) and R12 (account default test
mode) — the v5 addition R13 (Word Garden motivation effects: explore garland, full-bloom
backdrop, 10-answer combo celebration) — and the agreed edge cases to concrete, executable
test cases in [`acceptance-test-plan.md`](./acceptance-test-plan.md).

Legend

- **API/DB** — automated against the real backend + isolated `ket_words_test` MySQL database
  (QA phase t7, `qa/tests/`).
- **UI** — planned headless-Chrome browser checks at 1440×960 and 390×844 against the built
  app served by the QA backend on port 3101 (QA phase t8, `qa/e2e/`).
- **Harness** — automated by this task's self-contained harness (`qa/tools/`).
- Status values used in test reports: `PASS`, `FAIL`, `BLOCKED`, `NOT RUN`.
  This matrix lists planned coverage only; results and evidence are recorded per phase in
  `qa/reports/api.md` (t7), `qa/reports/e2e.md` (t8) and `qa/artifacts/`; the v5 Word
  Garden evidence is in `qa/reports/word-garden.md` (t18).

Scope notes agreed by the team

- LEARNED = two **consecutive** correct answers for the same entry; a wrong answer resets
  the streak, deactivates learned status, and (re)activates the entry as an active mistake.
- Active mistakes = wrong-answered entries that are not currently learned. Mistakes re-test
  runs **all** active mistakes.
- `All` is offered for group scopes (unit / topic / root group), never for whole-library
  tests; whole-library tests remain 10/20.
- Auth-first: unauthenticated visitors see login/register; every app page requires an account.
- The day streak and daily-goal metric were removed; today's answered/correct totals remain informational in the API only.
- Audio: browser `SpeechSynthesis` for English pronunciation (en-zh), Web Audio API for
  feedback chimes; no recorded assets.

---

## 1. Requirement → test coverage

| Req | Requested change | Acceptance criteria (observable) | API/DB cases | UI (browser) cases | Evidence produced by |
|---|---|---|---|---|---|
| **R1** | Qwerty Learner-style UI per approved mockups | Dark theme matches the approved `.qa/preview` home/quiz/progress mockups (palette, typography, layout); works at 1440×960 and 390×844; no horizontal overflow; no console errors; production code never reads `.qa/`; approved metrics panels present (Correct, Accuracy, Combo, Learned); quiz prompt has no POS/instruction meta or hint line and correct/wrong feedback is a fixed floating card with no reserved slot, keeping NEXT clickable | UI-05 (static scan), UI-07 (a11y/DOM hooks) | UI-01, UI-02, UI-03, UI-04, UI-05, UI-07, UI-08 | t8 browser QA, screenshots under `qa/artifacts/screenshots/`, `qa/reports/e2e.md` |
| **R2** | MySQL backend | Clean `ket_words_test` can be created from scratch and seeded with the backend's own migrate/seed commands; 3 libraries / 76 groups / 2,843 entries; API reads vocabulary from MySQL; data survives server restart; QA never touches `ket_words` | DATA-01, DATA-02, DATA-04, DATA-07, HARNESS-01, HARNESS-02 | UI-05 | `qa/tools/run-mysql-harness.mjs`, t7 DB/API suite, `qa/reports/api.md` |
| **R3** | User management | Register / login / logout / me with validation, duplicate-email rejection, bcrypt hashing, HttpOnly cookie auth, uniform errors, protected APIs 401, account settings, strict per-user isolation; unauthenticated visitors see login/register; logout clears access | AUTH-01…AUTH-10, AUTH-12…AUTH-14 | UI-06, AUTH-11, AUDIO-05 | t7 auth suite, t8 browser QA |
| **R4** | DB stores libraries / groups / entries / user progress / user mistakes | Schema contains those tables (+ mode stats, daily stats, sessions) with FKs/keys; all 2,843 entries match `generated.ts`; answer writes update progress + mistakes rows; no orphan rows; seed preserves user data | DATA-01…DATA-08, LEARN-06, MISTAKE-01 | PROG-02 | t7 schema + DB assertions |
| **R5** | PREVIOUS / NEXT on every quiz question | Both controls are rendered on every question in every mode and scope; PREVIOUS returns to the previous question showing its recorded feedback without re-scoring; NEXT goes forward / to results; edge questions disable rather than hide the control; works with auto-advance timer; skipped questions are not counted | — | NAV-01, NAV-02, NAV-03, NAV-04, NAV-05, NAV-06 | t8 browser QA |
| **R6** | Test counts 10 / 20 / All for group scopes | Group launchers (unit, topic, root group) offer 10/20/All; All = every entry in the group (fixtures: 58, 87/61, 49/36/19); 10/20 capped at group size; whole-library stays 10/20 only; session API validates counts and stores them; no duplicate entries in a single-mode round; completion totals consistent | COUNT-05, COUNT-06, COUNT-07 | COUNT-01, COUNT-02, COUNT-03, COUNT-04 | t7 API suite, t8 browser QA |
| **R7** | Correct → sign + bright success sound then auto-advance; wrong → sign + correct answer, waits for OK/NEXT | Correct: visible success sign, Web Audio success chime, automatic advance after a short delay with no user action. Wrong: visible error sign and the correct answer text, does **not** auto-advance, waits for OK or NEXT. Correctness is computed server-side for en-zh, zh-en and spelling (case/variants/same-meaning synonyms); double submission is harmless; feedback is announced/accessible | ANS-03, ANS-04, ANS-05 (API side) | ANS-01, ANS-02, ANS-06, ANS-07 | t7 evaluation suite, t8 browser QA (timing measured) |
| **R8** | Mark LEARNED after answering the same entry correctly twice | First correct → streak 1, not learned. Second consecutive correct (same entry) → learned. Correct→wrong→correct → not learned. Wrong after learned → learned cleared, streak reset, entry returns to active mistakes. Learned state is per user + entry and persists across sessions; shown as LEARNED in UI | LEARN-01…LEARN-06, MISTAKE-02, MISTAKE-03 | UI-03 (LEARNED badge visible after two corrects), PROG-01 | t7 learned suite, t8 browser QA |
| **R9** | en-zh auto-play word audio switch persisted per user | Switch is present in the en-zh quiz, initial value comes from the signed-in user's server settings; toggling persists immediately to MySQL; after reload and fresh login the same value is restored; other users are unaffected; when on, each en-zh question automatically speaks the English word via `speechSynthesis`; when off, no auto speech (manual play still works); graceful when speech is unavailable | AUTH-12, AUDIO-02, AUDIO-05 (API persistence) | AUDIO-01, AUDIO-03, AUDIO-04, AUDIO-05, AUDIO-06 | t7 settings suite, t8 browser QA |
| **R10** | Remove day-streak from Home and Progress; no daily-practice requirement | No day-streak / streak-days metric or copy on Home, Progress or the quiz metrics panel; no day-streak fields in API responses or schema (no `practiceDays`, no `streak` days); no daily-practice gate — a test can be started any time even with zero answers today; no daily-goal metric exists and `dailyGoal` is absent from the API | STREAK-03, PROG-01, COUNT-05 (start with 0 today) | STREAK-01, STREAK-02, STREAK-04, STREAK-05 | t7 schema/API suite, t8 browser QA |
| **R11** | Global English / Chinese language switch for all system copy (v4 requirement 6) | An EN / 中文 switch is visible and usable on login/register, loading and boot-error states, the signed-in app (topbar), the quiz toolbar and progress/mistakes; switching translates every consumer live without a page reload; the choice persists per browser across real reloads (`ket-words:language`, `html lang`, document title) and is device-level (not account data); Chinese covers system instructions, buttons, feedback, validation, server API error codes and aria-labels/titles/placeholders; library titles/descriptions are localized; vocabulary terms, clues, group titles and other API learning data remain untouched; no horizontal overflow at 1440×960 or 390×844 | — (browser-only; API copy is mapped by error code in the UI) | UI-09, UI-10 | t8/v4 browser QA (`qa/e2e/specs/i18n-default-mode.mjs`, screenshots, `qa/reports/e2e.md` v4 addendum) |
| **R12** | Account default test mode setting: en-zh / zh-en / spelling / mixed, initial default en-zh (v4 requirement 7) | `users.default_mode` exists (VARCHAR(16) NOT NULL DEFAULT 'en-zh', exact CHECK on the four modes); migration 002 backfills existing accounts to en-zh without touching other columns and is idempotent (runner + hand re-run); every User JSON has exactly 6 keys incl. `defaultMode`; new accounts are en-zh; `PATCH /api/auth/settings` accepts `defaultMode` (and both fields), rejects unknown/invalid/case/whitespace/wrong-type values atomically, preserves the other setting, persists per user across logins, and is isolated/401-protected; account menu has a labelled 4-option select; default-mode changes PATCH only `{defaultMode}` and update the select, topbar Start test, library/group launchers and Mistakes re-test live; per-test override wins for that launcher until it unmounts; persists across reload, UI sign-out/in and a fresh browser login | DATA-09, AUTH-13, AUTH-14 | UI-11, UI-12 | t14 API suite + v4 browser QA (`qa/e2e/specs/i18n-default-mode.mjs`, `qa/reports/api.md` + `e2e.md` v4 addenda) |
| **R13** | Word Garden motivation effects: explore garland, full-bloom backdrop, 10-answer combo celebration (v5, t17 implementation / t18 QA) | Every group card shows an explore garland mapped from **explored** (`seen > 0`) / total entries: 0% dormant dashed track with no grown leaves, partial grows the ring/leaves proportionally, 100% completes the ring + 2 blossoms; at most one `role=progressbar` per card with localized aria (`value now/min/max`, `valuetext`) and coherent card labels/aria. Full bloom (halo + meadow/pollen/petal layers + `.is-full-bloom`) appears **only** when `totalEntries > 0 && learnedCount === totalEntries` — never for merely 100%-explored or partially learned groups. A quiz round celebrates the first 10-answer consecutive-correct combo exactly once: trigger on the 10th correct only, holds auto-advance ~1600ms, adds no layout shift, overlay is fixed + pointer-events none and NEXT stays immediately usable, no retrigger on revisit or language switch (and no later 10+ streak in the same round), sound (chime + synthesized applause) follows the Background sound switch, reduced motion shows a static ribbon/petals, copy/aria localize EN/中文, dark/light tokens apply. No API/schema changes (frontend-only). | — (frontend-only; existing COMBO-01 metric API-side coverage is unaffected) | GARDEN-01, GARDEN-02, GARDEN-03, GARDEN-04 | t18 browser QA (`qa/e2e/specs/garden.mjs`), screenshots `garden-*`, `qa/reports/word-garden.md` + `qa/reports/e2e.md` v5 addendum |

## 2. Edge case → test coverage

| Edge ID | Edge case | What must be true | Test cases |
|---|---|---|---|
| **E01** | Auth & session lifecycle | Register/login/logout/me work; invalid credentials give uniform errors; cookies HttpOnly; logout invalidates; tampered/missing cookies rejected; validation on bad input | AUTH-01…AUTH-09, API-01 |
| **E02** | User isolation | User B can never read or mutate user A's progress, mistakes, sessions, settings; API ignores any client-supplied user id; Bob cannot complete Alice's session | AUTH-10, SESS-01, PROG-02, MISTAKE-05, AUDIO-05 |
| **E03** | Data counts | Exactly 3 libraries, 76 groups (30/43/3), 2,843 entries (1486/1253/104); counts match `generated.ts` | DATA-01, DATA-02, DATA-04, DATA-08, HARNESS-01 |
| **E04** | Learned after two corrects | First correct not learned; second consecutive correct learned; persisted per user+entry; UI marks it | LEARN-01, LEARN-02, LEARN-05, UI-03 |
| **E05** | Wrong resets learned/streak | Wrong after learned clears learned, resets streak to 0 and reactivates the mistake; correct→wrong→correct never reaches learned | LEARN-03, LEARN-04, LEARN-06 |
| **E06** | Active mistakes | Wrong answer creates an active mistake; list contains only wrong-answered, not-currently-learned entries; second correct removes it from active list; reactivated on later wrong | MISTAKE-01, MISTAKE-02, MISTAKE-03, MISTAKE-05, LEARN-04 |
| **E07** | Mistake re-test | Runs all active mistakes; completing answers updates progress; zero active mistakes is handled gracefully; other users' mistakes never included | MISTAKE-04, MISTAKE-05 |
| **E08** | All option | Offered for unit/topic/root-group scopes only; yields exactly the group's entry count; absent/rejected for whole-library tests; 10/20 capped by group size; invalid counts rejected server-side | COUNT-01, COUNT-02, COUNT-03, COUNT-04, COUNT-05, COUNT-06, COUNT-07 |
| **E09** | PREVIOUS / NEXT | On every question in every mode; navigate both ways; disabled at ends, never hidden; returning to answered questions preserves feedback and does not re-submit; interacts safely with auto-advance | NAV-01, NAV-02, NAV-03, NAV-04, NAV-05, NAV-06 |
| **E10** | Correct auto-advance timing | After a correct answer: success sign + chime appear, then advance automatically after the designed delay (band checked by browser QA) without input; timer must not double-advance | ANS-01, ANS-05, ANS-06, NAV-05 |
| **E11** | Wrong answer wait / OK | Wrong answer shows error sign and the correct answer; does not advance on its own after the auto-advance delay; advances only on OK or NEXT | ANS-02, ANS-07, NAV-03 |
| **E12** | Combo | Quiz Combo metric increments on each consecutive correct (x1, x2, x3…), resets to 0/— on a wrong answer, resets for a new round | COMBO-01 |
| **E13** | Audio switch persistence | Default comes from server; toggle persisted to DB; survives reload/re-login; per-user isolated; drives en-zh auto-play on/off; other modes unaffected; speech unavailable is graceful | AUDIO-01, AUDIO-02, AUDIO-03, AUDIO-04, AUDIO-05, AUDIO-06, AUTH-12 |
| **E14** | No day-streak fields | No day-streak UI on Home/Progress/quiz; no streak/practiceDays in API or schema; no daily-practice gate; no daily-goal metric or `dailyGoal` field exists | STREAK-01, STREAK-02, STREAK-03, STREAK-04, STREAK-05, PROG-01 |
| **E15** | Answer evaluation | en-zh, zh-en, spelling accepted/rejected correctly incl. case/whitespace, variants (`advertisement/ad`, `ad`, `maths`), and same-gloss synonyms in the same bank (`aeroplane`↔`plane`); server computes correctness | ANS-03, ANS-04, LEARN-02 |
| **E16** | Session ownership & lifecycle | Sessions created for the authenticated user only; planned count 10/20/all; completion only by owner; list only own; double complete handled; unknown ids 404; mid-test answers already recorded | SESS-01, SESS-02, COUNT-05, COUNT-07, ANS-05 |
| **E17** | Progress persistence | Progress survives logout/login, reload and server restart; aggregates (per bank/mode accuracy, today's answered, tests completed) are correct; no cross-user leak; no streak fields | PROG-01, PROG-02, DATA-07 |
| **E18** | Harness isolation & seed repeatability | `ket_words_test` recreated from scratch, migrate+seed repeatable, never touches `ket_words` or port 5173, refuses unsafe DB names/ports | HARNESS-01, HARNESS-02, DATA-02 |
| **E19** | API robustness | Malformed JSON, wrong types, unknown routes/methods, duplicate keys, SQL-injection-shaped payloads, oversized strings → 4xx JSON errors (no 5xx), no stack traces/secrets, parameterized SQL | API-01 |
| **E20** | Language switch & device persistence | EN/中文 switch present and usable on auth, loading, error, app, quiz, progress and mistakes; live switch without reload; persists across reload; device-level default EN in a fresh context; Chinese validation + API error code mapping + aria/system copy; no overflow at 390px/desktop | UI-09, UI-10 |
| **E21** | Default test mode | Fresh + upgraded accounts default to en-zh; User JSON exact 6 keys; PATCH defaultMode (each mode/both/partial) validates strictly and persists per user; select + launchers + Mistakes re-test + Start test honor the default; per-test override wins until reload; account-menu change updates UI live and survives reload/re-login | DATA-09, AUTH-13, AUTH-14, UI-11, UI-12 |
| **E22** | Word Garden: explore garland & full-bloom gating | Garland maps explored (`seen > 0`) / total: 0% dormant dashed track, partial ring + leaves, 100% complete ring + 2 blossoms; progressbar aria (label/min/max/now/valuetext) is coherent with the card labels; the full-bloom layer appears only when the group is non-empty and `learnedCount === totalEntries` — never at 100% explored with 0 or partial learned; theme-aware (dark/light); reduced motion disables the bloom breathe animation; no page overflow at 1440×960 / 390×844 | GARDEN-01 |
| **E23** | Word Garden: 10-combo celebration cadence & non-blocking | The first 10-answer consecutive-correct run triggers exactly one celebration per round (not before 10, not again for 11+, a wrong answer resets the combo); auto-advance is held ~1600ms then proceeds; the fixed pointer-events-none overlay adds no layout shift; NEXT advances immediately during the hold; OK stays usable after a wrong answer; no retrigger on revisit or language switch; chime + applause follow the Background sound switch; reduced motion keeps a static ribbon/petals; EN/中文 copy + aria; dark/light palettes | GARDEN-02, GARDEN-03, GARDEN-04 |

## 3. Case index (must exist in the acceptance test plan)

The plan below is the detailed, executable version. `qa/tools/check-plan.mjs` enforces that
this matrix and the plan agree (every requirement R1–R13 and case ID on both sides).

| Area | Case IDs | Primary environment |
|---|---|---|
| Harness | HARNESS-01, HARNESS-02 | Node harness + MySQL CLI (`qa/tools/`) |
| Visual / UI baseline | UI-01…UI-12 | Headless Chrome, 1440×960 + 390×844 |
| Data & MySQL | DATA-01…DATA-09 | Backend migrate/seed + MySQL + API |
| Auth & users | AUTH-01…AUTH-14 | API + browser |
| Language switch (R11) | UI-09, UI-10 | Browser (headless Chrome) |
| Default test mode (R12) | DATA-09, AUTH-13, AUTH-14, UI-11, UI-12 | API + MySQL + browser |
| Quiz navigation | NAV-01…NAV-06 | Browser |
| Test counts | COUNT-01…COUNT-07 | Browser + session API |
| Answer feedback | ANS-01…ANS-07, COMBO-01 | Browser + answer API |
| Learned state | LEARN-01…LEARN-06 | Answer API + MySQL |
| Mistakes | MISTAKE-01…MISTAKE-05 | Answer/mistakes API + MySQL |
| Audio auto-play | AUDIO-01…AUDIO-06 | Browser + settings API |
| Day-streak removal | STREAK-01…STREAK-05 | Browser + API + schema |
| Sessions & progress | SESS-01, SESS-02, PROG-01, PROG-02 | API + browser |
| API robustness | API-01 | API |
| Word Garden (R13) | GARDEN-01…GARDEN-04 | Browser (headless Chrome) |
