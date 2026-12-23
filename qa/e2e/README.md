# qa/e2e — browser & visual acceptance suite (t8; v4 additions in t14; v5 additions in t18)

Headless-Chrome end-to-end checks for the built KET Words app served by the QA backend
on **127.0.0.1:3101** with the isolated `ket_words_test` database. Desktop viewport
**1440×960**, mobile **390×844**; a 921/920 breakpoint spot check runs in UI-08.
Never uses the user's Vite server on 5173, never touches `ket_words`.

> **v11 addendum (2026-12-23 — username-only accounts, full browser regression, refreshed docs captures):**
> The legacy suite was modernized for the current v6–v11 product: phone Settings/compact quiz,
> capitalized display names, FULL LIST labels/POS behavior, Quick Test counts (library
> 10/20/30/50, group 10/20/30/All), current Sound effects/Effects labels, the restored chime,
> wrong cue/tick, Garden sprouting/full-bloom/20-combo behavior, all-libraries Start test,
> Progress Ranking card, GUEST ENTRY and email-free username-only auth/account screens.
> **Final unfiltered run: 67/67 runs, 1,079 checks, 0 failures, 152 screenshots**; the summary
> is `../artifacts/e2e-summary.json` (`filter: null`, `protectedDatabaseUnchanged: true`), and
> there were no product defects or unexpected console/page/API errors. The v5/v4 addenda
> below are historical. `capture-docs-light.mjs` regenerates the light-theme documentation
> images; `../tools/refresh-docs-screenshots.mjs` copies the current artifacts and runs it.
>
> **v5 addendum (2026-12-21, t18 — Word Garden, R13):** `specs/garden.mjs` adds **GARDEN-01**
> (explore garland at 0% / partial / 100% + full bloom only when every entry of a non-empty
> group is learned; EN/中文, dark/light, reduced motion, aria, no overflow), **GARDEN-02**
> (10-answer combo: trigger only at the 10th consecutive correct, once per round, ~1600ms
> auto-advance hold, no layout shift, NEXT hit-testable, no retrigger on revisit or
> language switch), **GARDEN-03** (NEXT during the hold, OK after a wrong answer, chime +
> applause follow the Background sound switch, device persistence) and **GARDEN-04**
> (reduced-motion static ribbon/petals, Chinese copy/aria, light palette, auto-advance to
> results). GARDEN-01/02 run at both viewports, GARDEN-03/04 at desktop. The suite is now
> **46 cases → 67 runs**; results are in `../reports/word-garden.md`, the v5 addendum of
> `../reports/e2e.md`, and `../artifacts/e2e-summary.json`. All GARDEN users are fresh and
> seeded through the real answer API (or the quiz UI); `ket_words` stays untouched.
> **Final t18 full run: 67/67 runs, 1060/1060 checks, 150 screenshots** (GARDEN alone:
> 6 runs, 149 checks, 30 screenshots; logs `../artifacts/logs/e2e-t18-final.log`,
> `garden-iter3.log`).

> **v4 addendum (2026-12-21, t14):** `specs/i18n-default-mode.mjs` adds **UI-09** (language
> switch on login/register + loading/boot-error states, Chinese validation/API errors,
> live EN↔中文, persistence), **UI-10** (signed-in Home/library/group/en-zh + spelling
> quiz/progress/mistakes live translation, Chinese copy/aria/feedback, NO_MISTAKES + PATCH
> error mapping), **UI-11** (fresh account default mode en-zh drives select/Start
> test/launchers/Mistakes re-test; per-test override) and **UI-12** (account-menu default
> change → `PATCH {defaultMode}` only, live updates for all four modes, override wins
> until reload, persistence across reload/sign-out-in/fresh login). The suite is now
> **42 cases → 61 runs** (4 new cases × 2 viewports). UI-05 now allows the device-level
> language preference in `src/i18n/I18nContext.tsx` (`ket-words:language`) alongside the
> `PreferencesContext` UI prefs; MISTAKE-04 reads each shuffled re-test session's own
> entry order. Results are in `../reports/e2e.md` (v4 addendum) and
> `../reports/v4-language-default-mode.md`.

Results of the final t8 run: [`../reports/e2e.md`](../reports/e2e.md) ·
machine-readable [`../artifacts/e2e-summary.json`](../artifacts/e2e-summary.json) ·
screenshots in [`../artifacts/screenshots/`](../artifacts/screenshots/).

## Run it

```powershell
# 0. one-time: install the QA dev dependency (playwright-core; already in qa/pnpm-lock.yaml)
pnpm --dir qa install

# 1. clean seeded test DB (drop/recreate ket_words_test + db:migrate + db:seed)
.\qa\qa.cmd db-reset

# 2. build the frontend (needs Node on PATH; dist/ is git-ignored and served by the backend)
pnpm build

# 3. run the suite; if nothing listens on 3101 the runner starts the QA backend with the
#    test env (DB_NAME=ket_words_test, PORT=3101) and stops it afterwards.
.\qa\qa.cmd e2e
.\qa\qa.cmd e2e --list                 # list cases + viewports
.\qa\qa.cmd e2e --filter NAV           # only cases whose id/title contains "NAV" (keeps screenshots)
.\qa\qa.cmd e2e --filter MISTAKE-04
```

Or directly: `node qa/e2e/run-e2e.mjs` (use the full `node.exe` path when `node` is not on
PATH; `qa\qa.cmd` resolves it). Note: do **not** put `--` between the command and its flags
with `qa\qa.cmd` (`.\qa\qa.cmd e2e --filter NAV`, not `... e2e -- --filter NAV`).

Environment overrides:

| Variable | Default | Meaning |
|---|---|---|
| `QA_APP_BASE` | `http://127.0.0.1:3101` | app/API origin under test (must be the QA backend serving `dist/`) |
| `QA_CHROME` | `C:\Program Files\Google\Chrome\Application\chrome.exe` | Chrome/Chromium executable for `playwright-core` |

Safety: the runner snapshots `ket_words` (existence + row counts) before and after and
exits non-zero on any change; it refuses to start if something already owns 3101 (it
never kills unknown processes); it only stops the backend it started itself. A full run
(no `--filter`) clears old `*.png` from `qa/artifacts/screenshots/` first.

## Files

| File | Role |
|---|---|
| `run-e2e.mjs` | runner: selects cases/viewports, ensures backend, launches Chrome once, runs each case in a fresh context, writes `qa/artifacts/e2e-summary.json`, prints PASS/FAIL per run |
| `lib/e2e.mjs` | app base/Chrome/viewports, API user factory, page instrumentation init script, per-case context + error tracking + checks/screenshots, result gates |
| `lib/quiz.mjs` | quiz/page helpers: route navigation, question counter, answer clicking (multiple choice + spelling), feedback/metrics/overflow/qa-state readers, API-via-page reads, seeding helpers |
| `specs/auth-home.mjs` | UI-01…UI-07, AUTH-11, STREAK-01/02/04/05 |
| `specs/quiz.mjs` | COUNT-01…04, COUNT-07, NAV-01…06, ANS-01/02/06/07, COMBO-01 |
| `specs/learned-mistakes-audio.mjs` | MISTAKE-04/05, AUDIO-01…06 |
| `specs/sweep.mjs` | UI-08 route/console/overflow sweep, PROG-02 UI persistence |
| `specs/i18n-default-mode.mjs` | UI-09, UI-10 (EN/中文 language switch), UI-11, UI-12 (account default test mode) |
| `specs/garden.mjs` | GARDEN-01…GARDEN-04 — Word Garden explore garland, full-bloom gating, 10-combo celebration (t18) |

Each case runs in a **fresh browser context** (and, unless `auth: false`, with a fresh
user registered through the real `POST /api/auth/register`; the session cookie is injected
into the context). Cases declare `viewports: ['desktop','mobile']` when they run at both
sizes; `prepare(user)` seeds progress/mistakes through the API before the browser starts.
`openRoute()` forces a real document load between routes so assertions never read stale
DOM or stale in-memory app state.

## Instrumentation (installed before page scripts)

`window.__qa` records:

- `spoken: [{text, lang, rate, at}]` — every `SpeechSynthesisUtterance` passed to
  `speechSynthesis.speak` (the app uses `lang: 'en-GB'`, `rate: 0.85`, and reads "/" as
  " or ").
- `audio: {contexts, oscillators, gains, resumed, types, frequencies}` — fake
  `AudioContext` counters; the success chime is 3 triangle oscillators at 880 / 1174.66 /
  1567.98 Hz.

Per-context modes: `audioMode: 'fake' | 'none' | 'throw'` (missing or throwing
`AudioContext`), `speechMode: 'fake' | 'none'` (`SpeechSynthesisUtterance` undefined so
`canSpeak()` is false). All modes are exercised in ANS-06 / AUDIO-06.

Timing is measured with `Date.now()` around the answer click → feedback selector →
next question counter (or results card). PASS band for the correct-answer auto-advance is
**0.4–2.5 s** (design delay 800 ms; measured ≈ 0.85 s). Wrong answers must not advance
within **2.5 s**; the suite then presses OK/NEXT.

## Console / network error policy

- Allowed globally: one `Failed to load resource: the server responded with a status of
  401 (Unauthorized)` console message and the matching `401 GET /api/auth/me` response —
  the auth probe a signed-out visitor triggers on boot. Counts are reported as
  `filteredNoise` in the summary.
- Cases may allow specific expected failures with `t.allowNetwork(regex)` /
  `t.allowConsole(regex)`: AUTH-11 (`401 POST /api/auth/login` for the wrong-password
  check), MISTAKE-04 (`409 POST /api/sessions` for the empty re-test error state),
  AUDIO-02 (`500 PATCH /api/auth/settings` simulated failure).
- Everything else — any other console error, `pageerror`, failed same-origin request or
  API response ≥ 400 — fails the case with the captured text.
- Every case asserts "no unexpected console/page errors" and "no unexpected failed API
  responses" as its final checks.

## Selectors & semantics used (verified against the live DOM)

| Area | Selector / behavior |
|---|---|
| Login | h1 "Welcome back."; fields labelled `Username` (name=identifier) / `Password`; button `Sign in`; wrong credentials → `.form-alert[role=alert]` "Incorrect username or password. Please try again." |
| Register | h1 "Create your account."; fields `Username`, `Password`; no email field; button `Create account`; validation → `.field__error` under fields |
| Account menu | `button[aria-label="Account menu: <username>"]`; panel `.account-panel` with identity, checkbox /Auto-play audio/i, button `Sign out`; topbar `.account-name` |
| Home | h1 "Test your KET words."; `.library-card` ×3 (Unit Words / Topic Words / Roots & Affixes); `.wotd-inline[aria-label^="Word of the day:"]`; `.metrics-panel[aria-label="Progress at a glance"]` = Explored, Learned, Accuracy |
| Library / group | library h1 = title, `.group-card` ×N (30 units); group h1 = title, `.entry-row` list, `a.back-link` |
| Launcher | `.launcher`; count buttons inside `[role=group][aria-label="Number of questions"]` named exactly `10`/`20`/`All` (groups) or `10`/`20` (libraries); mode buttons `.launcher .mode-choice` (Meaning match / Word recall / Spelling / Mixed challenge); footer `.launcher__footer strong` = "N questions"; start link `.launcher a.btn-primary` (`?count=all` for All) |
| Quiz shell | `.quiz-toolbar` (scope + mode labels, audio button, auto-play switch, Exit `.btn-muted`); question counter `.question-mark` "Question N of M"; prompt `.prompt-word` (en-zh) or `.prompt-gloss` (zh-en/spelling); **no `.prompt-meta` / `.prompt-hint` / `.pos-tag` / reserved `.feedback-slot`**; `.answers .answer` ×4 (en-zh/zh-en) with `.answer-term` for terms; spelling input `#spelling-answer` + submit `Check answer`; round progress `.quiz-progress-wrap`; metrics `.metrics-panel .metric` (label/value) = Correct, Accuracy, Combo, Learned |
| Feedback | `.feedback[role=status][aria-live=polite]` is a **fixed floating card** (computed `position: fixed`, no `.feedback-slot` in the DOM), `.feedback--correct` / `.feedback--incorrect`, `.feedback__title` "Correct!" / "Not quite.", `.feedback__icon svg`, `.learned-badge` "LEARNED", wrong also shows "Correct meaning:" or "Correct answer:" + term/gloss and a button named exactly `OK`; correct has no OK; `.answers .answer.is-correct` / `.is-wrong` |
| Nav | `[role=group][aria-label="Question navigation"]` with buttons exactly `Previous` and `Next`; both visible on every question; PREVIOUS disabled on Q1; NEXT disabled until the current question is answered (t5 contract: no skipping); results only after all questions are answered |
| Auto-play | `input[type=checkbox][aria-label="Auto-play word audio"]` in `nav.quiz-toolbar`, shown for en-zh/mixed, hidden for zh-en/spelling; server-backed (`/api/auth/me`, `PATCH /api/auth/settings {autoPlayAudio}`); failed PATCH → `.toolbar-alert[role=alert]` and switch stays at server value; manual `.prompt-row .audio-button` still works |
| Results | `.results-card`, h1 `#results-title`, `.score-ring__inner` ("67% 4 / 6"), buttons `Try again`, link `Back to <scope>` (e.g. `Back to Mistakes`) |
| Mistakes page | h1 "Mistakes"; `.mistakes-count` "N active mistake(s)"; `.mistake-row` ×N with `.mistake-row__count` ("Missed once" / "Missed N times") newest first; `.mistakes-modes .mode-choice`; link `Re-test all mistakes` → `#/test/mistakes/all/<mode>`; empty panels "No active mistakes…" and no re-test link; direct empty re-test → `.quiz-state[role=alert]` h1 "We couldn't start this test." + "There are no active mistakes to review." + `Try again` + `Back to Mistakes` (Chinese: 错题 / 重测全部错题 / 无法开始本次测试。/ 目前没有待复习的错题。/ 重试 / 返回错题) |
| Language switch (v4) | `.language-switch` (`role=group`, aria-label `Language` / `语言`) with buttons `EN` / `中文` (`aria-pressed`); visible on `.auth-topbar`, `.state-shell`, `.topbar`, `.quiz-toolbar`; `localStorage["ket-words:language"]` = `en`/`zh`; `html lang` = `en`/`zh-CN`; titles `<localized> · KET Words`; switching is live (no reload); Chinese quiz: 第 N / M 题, 上一题/下一题, 测试控制栏, 自动播放单词发音, 自动朗读, 回答正确！/ 答错了。, 正确释义：/ 正确答案：/ 你的答案：/ 确定, 检查答案, 题库/进度/错题 Chinese headings |
| Default test mode (v4; topbar URL updated for v10 R23 — legacy browser suite, not re-run) | Account panel `#account-default-mode` (label `Default test mode` / `默认测试模式`) options en-zh/zh-en/spelling/mixed → `PATCH /api/auth/settings {defaultMode}`; `.main-toolbar a.btn-primary` topbar Start test → `#/test/libraries/all/<mode>?count=10` (v10 all-libraries test; ALL-03 verifies this without a browser; the old `#/test/units/all/<mode>?count=10` topbar expectation is SUPERSEDED by ALL-03); library/group launchers and Mistakes re-test follow `user.defaultMode` with an in-memory per-test override (library launcher URL stays `#/test/units/all/<mode>?count=10`); after reload the account default wins again |
| Word Garden (v5) | Each group card is a `.group-card-wrap[data-garden-state="dormant|growing|complete"]` containing `a.group-card` + a `.garden-garland[role=progressbar]` (aria-label localized, aria-valuemin 0, aria-valuemax total, aria-valuenow explored, aria-valuetext "N%"); 10 `.garden-garland__leaf` nodes (`.is-grown` once the vine passes), 2 `.garden-garland__blossom` only at `complete`, `.garden-garland__ring` conic gradient driven by `--garden-progress`, `.garden-garland__track` dashed. Full bloom: `.group-card-wrap.is-full-bloom` + `.group-card.is-full-bloom` + `.group-card-bloom` halo (absolute, inset -8px, z-index 0 behind the card, pointer-events none, 6s breathe animation), only when total > 0 and learned === total. Combo: `.combo-celebration[role=status][aria-live=polite][aria-atomic=true]` (fixed, pointer-events none) with `.combo-celebration__ribbon`, title "10 in a row!" / "连对 10 题！", 14 `.combo-petal` (aria-hidden); clears on Previous/Next/finish; held 1600ms before the normal auto-advance; reduced motion = no animation, still petals (opacity 0.85). Background sound switch is `input[aria-label="Background sounds"]` in `.quiz-toolbar`, stored in `localStorage["ket-words:background-sound"]` = "1"/"0" |
| Progress page | h1 "Progress"; `.progress-main .metrics-panel .metric` = Explored, Accuracy, Learned, Tests; `.learned-summary .legend`; `.review-list .review-row` (active mistakes); `.session-row` with `.session-score` (completed tests) |
| Navigation shells | `.main-toolbar` (desktop, ≥ 921 px, includes Mistakes + Start test); `.mobile-nav` with 6 `.mobile-nav__link` (≤ 920 px); `.account-name` in topbar |

## Cases implemented (46 cases → 67 runs; v5 adds GARDEN-01…GARDEN-04)

- `GARDEN-01` (d,m) group-card explore garland at 0% / partial / 100% + full-bloom gating
  (7/7 learned vs 8/8 explored-0-learned vs 9/9 explored-8-learned), EN/中文, dark/light,
  reduced motion, aria labels, no overflow/clipped labels
- `GARDEN-02` (d,m) 10-combo celebration trigger/cadence: no celebration before the 10th,
  exactly one at the 10th, auto-advance held ~1600ms then proceeds, no layout shift,
  NEXT hit-testable, no retrigger on revisit or language switch, once per round
- `GARDEN-03` (d) NEXT advances immediately during the hold; OK usable after a wrong
  answer; chime + synthesized applause with Background sound on, both muted off (switch
  persists across reload), celebration still shows when muted
- `GARDEN-04` (d) reduced-motion static ribbon/petals, Chinese celebration copy/aria,
  light palette, no overflow, auto-advance to results

v4 adds UI-09…UI-12 at both viewports:

HARNESS/t7 API+DB cases (`DATA-*`, `AUTH-01..10/12`, `ANS-03..05`, `LEARN-*`, `MISTAKE-01..03`,
`AUDIO-02/05` API side, `COUNT-05/06`, `SESS-*`, `PROG-01`, `STREAK-03/04` API side, `API-01`)
are covered by `qa/tests/` (`qa/reports/api.md`); this suite covers the browser/visual side:

- `UI-01` (d,m) visual tokens/login+home · `UI-02` (d,m) Home + library/group browsing ·
  `UI-03` (d,m) quiz layout + LEARNED badge · `UI-04` (d,m) Progress layout · `UI-05` no
  `.qa`, no browser-storage progress source, same-origin production bundle · `UI-06` (d,m)
  auth-first gating + deep-link return · `UI-07` a11y/keyboard/reduced motion ·
  `UI-08` (d,m) route/console/overflow sweep + breakpoint
- `AUTH-11` register validation / home / account menu / sign out / wrong password / login
- `STREAK-01` (d,m) Home, `STREAK-02` (d,m) Progress, `STREAK-04` no daily gate,
  `STREAK-05` quiz metrics
- `COUNT-01` (d,m) launchers, `COUNT-02` All runs whole group, `COUNT-03` 10/20 caps,
  `COUNT-04` (d,m) library 10/20 only + count=all fallback, `COUNT-07` results vs server
- `NAV-01` (d,m) nav rendered on every question, `NAV-02` PREVIOUS read-only, `NAV-03`
  NEXT/timer, `NAV-04` revisit wrong/correct, `NAV-05` timer cancellation, `NAV-06` no skipping
- `ANS-01` (d,m) correct sign + chime + auto-advance timing (en-zh desktop+mobile; zh-en and
  spelling desktop), `ANS-02` (d,m) wrong sign + correct answer + wait/OK/NEXT, `ANS-06`
  chime + missing/throwing AudioContext, `ANS-07` keyboard/live region, `COMBO-01`
- `MISTAKE-05` empty/two rows/counts/order, `MISTAKE-04` re-test all + LEARNED clear +
  empty + 409 error state
- `AUDIO-01` (d,m) switch presence, `AUDIO-02` toggle persistence + failure handling,
  `AUDIO-03` auto-speak exactness, `AUDIO-04` off/manual/next-question, `AUDIO-05` per-user
  isolation, `AUDIO-06` other modes + missing SpeechSynthesis
- `PROG-02` (d,m) persistence after reload / storage clear / fresh context
- `UI-09` (d,m) language switch on login/register + loading/boot-error states; Chinese
  client validation + API errors (500 DATABASE_UNAVAILABLE, 401 INVALID_CREDENTIALS, 409
  INTERNAL_ERROR); live no-reload switch; reload persistence
- `UI-10` (d,m) signed-in Home/library/group/en-zh + spelling quiz/progress/mistakes in
  Chinese; live EN↔中文 including recorded feedback + raw error alert; NO_MISTAKES and
  failed PATCH settings mapped to Chinese; reload persistence; fresh-context device
  default EN
- `UI-11` (d,m) fresh account default en-zh: select, Start test, library/group launchers,
  Mistakes re-test; per-test override does not change the account
- `UI-12` (d,m) account-menu default change PATCHes only `{defaultMode}`; live updates
  for all four modes; override wins until reload; persists across reload, UI sign-out/in
  and a fresh API login + browser context

## Adding a case

Add an entry to a `specs/*.mjs` `cases` array: `{ id: 'CASE-ID', title, tag: 'short',
viewports?: [...], auth?: false, prepare?: async (user) => {...}, run: async (t) => {...} }`.
Use `t.check(name, cond, detail)`, `t.info(label, data)`, `t.shot(slug, {fullPage})`,
`t.openPage({auth, audioMode, speechMode, reducedMotion})`, `t.api` (Node API client for the
primary user), `t.allowNetwork(regex)` / `t.allowConsole(regex)` for expected failures.
Screenshots are saved as `qa/artifacts/screenshots/<case-id>-<slug>-<viewport>.png`. Keep
the case ID aligned with `../traceability/acceptance-test-plan.md`.
