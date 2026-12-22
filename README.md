# KET Words

A focused **A2 Key (KET) vocabulary trainer** in a dark or light, Qwerty Learner–inspired interface with **English and Chinese (中文) system copy**, backed by MySQL accounts. Three independent libraries (Unit Words, Topic Words, Roots & Affixes), 76 groups and 2,843 entries; every answer, learned state, mistake, test session and account setting is stored server-side for the signed-in user.

![KET Words home page](docs/screenshots/home.png)

> **v2 at a glance** — accounts + MySQL persistence, a dark Qwerty-style UI, `PREVIOUS`/`NEXT` on every question, `10 / 20 / All` for group tests, bright correct-answer feedback with auto-advance, wrong-answer hold with `OK`, LEARNED after two correct answers in a row, a Mistakes page with re-test, a per-user en-zh auto-play switch, and **no day streak**. No `localStorage` progress.
>
> **v3 additions** — a **Shuffle** switch (**On by default**) for every test, a **floating feedback card** (no reserved slot, so showing feedback never shifts the page and the quiz stays compact on phones), a 30-day **daily progress curve** on Progress, a Qwerty-style **light theme**, and a **Background sound** switch that mutes feedback chimes while word pronunciation keeps playing.
>
> **v4 additions** — a global **EN / 中文 language switch** for every piece of system copy (device-level, switchable live on auth, loading, error, app and quiz screens), and an **account-level default test mode** (`en-zh` by default; `zh-en`, `spelling` or `mixed` selectable in the account menu) that preselects the topbar Start test link and every test launcher. Language is remembered per browser; the default mode and auto-play are saved per account. Only UI language, theme and background-sound preferences are stored in the browser; progress and account settings stay server-backed. See [Language and default test mode](#language-and-default-test-mode-v4).
>
> **v5 additions** — **Word Garden** motivation effects over the existing server progress: an explored-progress **garland** around every group card (0% dormant track, partial vine, complete loop once every entry is explored; blossoms only for a fully learned group), a **full-bloom** meadow/petal backdrop only when every entry in a group is LEARNED, and a non-blocking **10-answer combo celebration** in quizzes (introduced as a first-10-streak, once-per-round effect; extended in v6), optional synthesized applause only when Background sound is on, static under reduced motion. Frontend-only: no API, schema, scoring or data changes. See [Word Garden motivation effects](#word-garden-motivation-effects-v5).
>
> **v6 additions** — **New → Learning → Learned session priority** (limited tests fill unseen words first; group `All` keeps tier order; Shuffle only reorders inside a tier; mistakes re-tests unchanged); **fresh options on every new question** (options remounted, stale focus cleared, hover only on hover-capable devices); a **compact phone quiz** with a collapsible **Settings** panel, tighter word-area spacing and no quiz scrollbar indicator, plus the round progress bar above the prompt and **Question N of N** below the answers; the **combo celebration now fires at every 10-combo milestone** (10, 20, 30, …) with the achieved count; **audio unlocks on the first user gesture** (one shared `AudioContext`, SpeechSynthesis priming and English voice selection); and an intermediate **sprouting** garden stage when every entry is explored but not all are learned. This was a **no-Playwright phase**: verified with API/DB tests, Vitest/jsdom, type checks and a production build; no browser automation was run and docs screenshots were **not** refreshed. See [v6 quiz, mobile, audio and session-priority refinements](#v6-quiz-mobile-audio-and-session-priority-refinements).
>
> **v7 additions** — a **one-line phone quiz toolbar**: at ≤920 px the scope/mode labels truncate and **Settings** and **Exit** become icon-only (accessible name + tooltip; the settings panel is absolutely positioned below the bar so opening it never wraps the toolbar); the quiz scrollbar is hidden reliably on phones via `:has` plus an `html.quiz-route` fallback while scrolling still works; **FULL LIST language switches** (`En` / `中文`, both shown by default) with independent per-entry reveal/re-hide, audio hidden with English and the word-type badge kept when Chinese is hidden, and a **swapped mobile row order** ([word + audio][gloss] on row 1, [status + streak] on row 2); and a **Quick test** button in each library header that opens a dedicated `/quick-test/:bank` setup page (whole-library 10 / 20, mode and Shuffle, back and Exit) while the inline whole-library launcher is removed and group-page launchers keep `10 / 20 / All`. This was again a **no-Playwright phase**: verified with Vitest/jsdom, static CSS/source checks, type checks and a production build; no browser automation was run and docs screenshots were **not** refreshed. See [v7 phone toolbar, FULL LIST language controls and Quick Test setup](#v7-phone-toolbar-full-list-language-controls-and-quick-test-setup).

## Personal-use declaration

This project was created solely for personal self-learning and non-commercial educational use. **It is not intended for commercial use, sale, advertising, or monetization**, and no commercial purpose is intended.

## What it does

- **Accounts first** — visitors see login/register; every app page requires an account. Register with username, email and password, sign in/out, persist the auto-play audio and default test mode settings per user, and change the password through the API.
- **Three libraries, 76 groups, 2,843 entries** — Unit Words (30 units, 1,486 entries), Topic Words (43 topics, 1,253 entries), Roots & Affixes (prefixes / roots / suffixes, 3 groups, 104 entries).
- **Four test styles** — Meaning match (`en-zh`), Word recall (`zh-en`), Spelling (`spelling`) and a balanced Mixed challenge. Questions are built from the session's server-selected `entryIds`.
- **Account default test mode** — every account starts with Meaning match (`en-zh`). The account menu's **Default test mode** select saves `en-zh`, `zh-en`, `spelling` or `mixed` per user (`PATCH /api/auth/settings { defaultMode }`); the topbar Start test link, the library Quick Test setup page and group test launchers, and the Mistakes re-test preselect it. Choosing another mode in a launcher overrides it for that launcher only, does not change the account default, and resets to the default on reload. Tests still request their mode explicitly.
- **English / 中文 interface** — a global language switch in the app top bar, auth screens, loading/error screens and quiz toolbar changes all **system copy** live without a reload: navigation, forms and validation, instructions, buttons, feedback (including feedback already on screen), metrics, the progress chart, mistakes, account menu, aria-labels, page titles and server error messages. English is the default; the choice is a **device preference** stored in the browser (`ket-words:language`), not on the account. Library titles/descriptions follow the active UI language; vocabulary terms/clues, group titles and other API content stay as stored in the dataset.
- **Test sizes** — group tests (unit, topic, root group) offer **10 / 20 / All**; `All` means every entry in that group. Whole-library tests keep **10 / 20** only and are set up on the library's dedicated Quick Test page (v7). When a group is smaller than requested the count is capped (e.g. Prefixes 20 → 19, "Learning a Language" 10 → 6).
- **FULL LIST language switches (v7)** — every unit, topic and root-group FULL LIST has independent **En** and **中文** visibility switches (both shown by default, `aria-pressed`, keyboard-native buttons). Hiding English hides each English term and its audio button; hiding Chinese hides only the Chinese clue while the word-type/POS badge stays visible. Each hidden field is itself a per-entry reveal target: activating it shows that entry's term or clue (audio returns with English), and activating the revealed field hides it again. The per-entry reveals are independent within a language and are reset when that language's global switch changes. Status pills, streak pips, search and the All/New/Learning/Learned filters keep working; on phones the rows swap to [word + audio][gloss] on the first line and [status + streak] on the second while desktop keeps its three columns. See [v7 phone toolbar, FULL LIST language controls and Quick Test setup](#v7-phone-toolbar-full-list-language-controls-and-quick-test-setup).
- **Library Quick Test setup page (v7)** — each library page now leads with its header and group cards: the inline whole-library test builder is gone, replaced by a **Quick test** button in the library header. It opens a dedicated `/quick-test/:bank` page (units, topics, roots) that reuses the test builder for the whole library — 10 / 20 only, mode from the account default (overridable for that test), Shuffle on by default, Start, and a back link to the library. Starting runs the normal quiz, whose Exit returns to the library. Group pages keep their own launcher with **10 / 20 / All**, and Mistakes keeps its re-test launcher.
- **Phone quiz toolbar (v7)** — at ≤920 px the quiz toolbar stays on **one line**: scope and mode labels ellipsize, and **Settings** and **Exit** are icon-only while keeping accessible names and tooltips. The settings panel (audio, Auto-play, Background, theme, language) is absolutely positioned below the bar so opening it never wraps the toolbar. The quiz scrollbar indicator is hidden on phones using `:has` plus an `html.quiz-route` route-class fallback, without `overflow: hidden`, so short screens can still scroll. The progress-above-prompt and counter-below-answers order is unchanged. See [v7 phone toolbar, FULL LIST language controls and Quick Test setup](#v7-phone-toolbar-full-list-language-controls-and-quick-test-setup).
- **New → Learning → Learned priority** — every library and group session chooses and orders entries **New** (no progress row, or `seen_count = 0`) → **Learning** (seen, not learned) → **Learned**. A limited 10/20 test fills New first, then Learning, then only as much Learned as it needs; group `All` includes every entry in that three-tier order. Shuffle randomizes only within a tier and never interleaves tiers. Mistakes re-tests are unchanged. See [Test sizes and session rules](#test-sizes-and-session-rules).
- **Fresh options on every question** — answer buttons and the spelling form/input are remounted for each new question, and focus left in the answer area is cleared, so no selection, focus ring or stuck tap-hover carries over. Hover styling is limited to hover-capable devices; touch gets a pressed state. Going back with PREVIOUS still deliberately shows the recorded feedback read-only.
- **Shuffle switch** — every test builder (whole-library Quick Test setup page, group launcher and Mistakes re-test) has a **Shuffle** switch, **On by default**. It sends `shuffle: true/false` with the session request; for library/group sessions the server randomizes the saved question order **within each learning tier** when true and uses source order inside each tier when false, while mistakes re-tests randomize the whole pool. It never changes which entries are selected or moves an entry across tiers.
- **PREVIOUS / NEXT on every question** — `PREVIOUS` is disabled on the first question; `NEXT` stays disabled until the current question is answered, so nothing is skipped. Revisiting an answered question shows its recorded feedback read-only: no second answer is posted, re-scored, or re-timed.
- **Feedback** — correct/wrong feedback is a **floating card** fixed near the bottom of the viewport (above the mobile nav on phones), so it consumes no space in the quiz layout and the page stays compact. There is no POS/instruction meta line. A correct answer shows a check sign and "Correct!", plays a bright three-note Web Audio chime, then auto-advances after about 800 ms. A wrong answer shows a cross sign, "Not quite." and the correct answer/meaning, plays no success chime, and waits for **OK** or **NEXT**.
- **LEARNED** — answering the same entry correctly **twice in a row** marks it LEARNED. A wrong answer resets the streak, clears LEARNED and (re)activates the entry in the Mistakes notebook; the next two consecutive correct answers clear it again.
- **Mistakes** — a Mistakes page lists active mistakes (wrong-answered entries not currently learned), newest first, with how often each was missed. "Re-test all mistakes" runs every active mistake once (in any mode); resolved mistakes drop off the list.
- **Combo** — the quiz metrics show Correct, Accuracy, **Combo** (consecutive correct answers in the round, reset by a wrong answer), and Learned. Reaching 10 in a row shows the non-blocking Word Garden praise ribbon and petal burst; in v6 the celebration fires at **every 10-combo milestone** (10, 20, 30, …), once per milestone in that streak, with the achieved count in the copy and aria.
- **Word Garden garlands** — every group card (units, topics, root groups) on a library page carries a botanical garland whose filled length follows **explored** entries (seen at least once) / total: 0% shows a quiet dormant track, partial progress a partial vine, and 100% a complete loop. Two blossoms appear only when the group is fully learned. A group whose entries are all explored but not all learned shows the intermediate **sprouting** stage instead (four extra shoots and a soft sprout backdrop, no blossoms). The garland replaces the old horizontal learned bar; numeric **learned** and **explored** labels remain, the card link's accessible name exposes both counts (plus full bloom or sprouting when earned), and the garland itself is a labelled `role="progressbar"`. Bank tones are indigo for units, violet for topics and sky for roots, with separate dark and light tokens.
- **Full bloom and sprouting** — when **every entry** in a group is LEARNED (`learnedCount === totalEntries`, non-empty group), the card gains a full-bloom garden backdrop: a luminous halo behind the card plus meadow, pollen and petal layers inside it, bank-toned with warm gold/green accents. It is persistent (derived from server progress), theme-aware and absolutely positioned, so it never shifts the card grid. 100% explored is not enough — entries must be learned. A fully explored group that is **not** fully learned gets the separate sprouting stage (shoots + soft backdrop) and never blossoms or a full-bloom layer.
- **Combo celebration at every 10** — a floating "10 in a row!" / "连对 10 题！" praise ribbon and a 14-petal burst appear at 10, 20, 30, … consecutive correct answers, with the achieved count in the title, body and aria (e.g. "20 in a row!" / "连对 20 题！"). They are non-blocking (NEXT, OK and the answers stay usable); the correct-answer auto-advance is held for ~1.6 s at each milestone and then resumes normally. Each milestone fires once per streak; a wrong answer clears the milestone set, so a later new streak can celebrate its own 10 again; revisits and language switches never retrigger. Synthesized applause (Web Audio noise layers plus sparkle notes; no recorded assets) plays only when the **Background** sound switch is on. With `prefers-reduced-motion: reduce` the ribbon and petals are shown as a still burst. Full rules are in [Word Garden motivation effects](#word-garden-motivation-effects-v5).
- **Pronunciation and audio** — a manual audio button speaks the English prompt with the browser's `SpeechSynthesis` (an English voice, en-GB preferred, then en-US, then any English voice; rate 0.85). For en-zh and mixed tests a toolbar switch **Auto-play word audio** speaks each new en-zh prompt once; it is stored per user (`autoPlayAudio`) and mirrored in the account menu. zh-en and spelling prompts never auto-speak. A separate **Background** / **Background sound** switch (quiz toolbar and account menu) mutes the feedback sounds (success chime and combo applause) only — word audio still plays. Chimes and the synthesized combo applause use the Web Audio API — no recorded audio assets. In v6 the first user gesture anywhere in the app creates/resumes one shared `AudioContext` and primes `SpeechSynthesis` (resume, English voice discovery) so later chimes, applause, manual pronunciation and auto-play work on phones; every audio call degrades silently when the browser API is missing or blocked.
- **Progress from the server** — per-entry New / Learning / Learned state, Explored, Learned and Accuracy counts, accuracy by mode, a **Daily progress** chart (last 30 days of answered and correct totals from the user's own daily stats), and recent completed tests. **Day streak was removed** from Home and Progress, and there is no daily-practice gate: a brand-new account can start a test immediately.
- **Dark and light, responsive UI** — Qwerty Learner–style tokens in a dark default theme and a near-white light theme (sun/moon toggle in the app, quiz, auth and loading top bars), centered test stage, four-column quiz metrics strip, fixed mobile bottom navigation, keyboard-friendly controls and reduced-motion support. On phones the quiz's secondary controls (audio, auto-play, Background, theme, language) collapse behind an icon-only **Settings** button, the toolbar stays on one line with truncating scope/mode labels and an icon-only Exit, the word area uses tighter spacing, and the quiz scrollbar indicator is hidden reliably (`:has` plus an `html.quiz-route` fallback) while the content stays scrollable. The round progress bar sits above the prompt and **Question N of N** sits below the answers, before PREVIOUS/NEXT. System fonts only; no external font requests. The theme choice is remembered in the browser; the light palette follows the Qwerty light reference.

| Login | Register |
|---|---|
| ![Login](docs/screenshots/login.png) | ![Register](docs/screenshots/register.png) |

| Unit Words library | Group test launcher (10 / 20 / All) |
|---|---|
| ![Library page](docs/screenshots/library-units.png) | ![Prefixes group with 10 / 20 / All](docs/screenshots/launcher-all.png) |

## Language and default test mode (v4)

### Global English / 中文 language switch (device preference)

- A **language switch** (`EN` / `中文`, `aria-pressed` buttons in a labelled group "Language" / "语言") sits in the app top bar, on the login and register screens, on the loading and boot-error screens and in the quiz toolbar. It switches every piece of **system copy** live, without a reload: navigation, hero and library chrome, forms and validation messages, quiz prompts/instructions/buttons (`Previous`/`Next`, `OK`, `Exit`), feedback (including feedback already on screen), metrics, the Progress chart legend/table/aria labels, Mistakes copy, the account menu, document titles and `<html lang>` (`en` / `zh-CN`).
- **English is the default.** The choice is a **device/browser preference** stored in `localStorage` under `ket-words:language` (the same level as the theme), not on the account: each browser keeps its own language, a fresh browser context starts in English, and switching language does not sign the user out or reload the round. A pre-paint inline script sets `<html lang>` before first paint so the page does not flash the wrong language.
- **Server errors are localized by code.** The client maps every API error code (and client-side `NETWORK_ERROR` / `HTTP_ERROR`) through the active language dictionary while keeping the server's field-level validation details. An alert already on screen — including a failed settings PATCH — re-translates live when the language changes.
- **Library chrome vs. learning content.** The three library titles and descriptions shown on Home and library pages are UI copy and follow the active language (English and Chinese both ship in `src/i18n/*`). Vocabulary terms/clues, group titles (shown with `titleZh` where the dataset provides one) and other API data remain exactly as stored in either UI language. The switch never changes answers, progress, sessions or account data.

### Account default test mode (server-persisted)

- Every account has a **default test mode**, one of `en-zh` (Meaning match), `zh-en` (Word recall), `spelling` (Spelling) or `mixed` (Mixed challenge). New accounts — and accounts that existed before migration `002_default_mode` — start with **`en-zh`**.
- The **account menu** has a labelled **Default test mode** select (`#account-default-mode`, with a hint that it preselects test launchers and can still be changed per test). Changing it sends `PATCH /api/auth/settings { defaultMode }`; the select is controlled by the server-confirmed user value, is disabled while saving, and re-renders from an error alert if the PATCH fails (a `401` expires the session). Choosing the value already stored sends no request, and only `{ defaultMode }` is sent — `autoPlayAudio` is never included and stays untouched. The setting persists across reloads, sign-out/sign-in, new logins and fresh browser contexts because it is per account on the server.
- The default preselects the **topbar Start test** link, the **library Quick Test setup page** / group test launcher (selected mode plus the resulting test link) and the **Mistakes re-test** launcher. Picking another mode in a launcher is a **per-test override**: it changes that launcher only, does not PATCH the account setting, does not move the account-menu select, and is gone after a reload (the launcher returns to the account default). A test still requests its explicit mode via `POST /api/sessions`; the account default is only the starting selection.
- The API accepts `defaultMode` alone, `autoPlayAudio` alone, or both; requires at least one of them; rejects unknown fields, wrong types and any value outside the four lower-case modes; and applies nothing if any field is invalid. Every payload is scoped to the authenticated user, so accounts cannot change each other's settings. Full contract: [docs/API.md](docs/API.md#patch-apiauthsettings).
- MySQL stores `users.default_mode VARCHAR(16) NOT NULL DEFAULT 'en-zh'` (binary collation) with the `chk_users_default_mode` CHECK constraint in [`server/migrations/002_default_mode.sql`](server/migrations/002_default_mode.sql). The upgrade backfills existing accounts to `en-zh`, leaves every other column untouched and is idempotent. See [Database](#database) and the [migration runbook](docs/API.md#database-migrations-and-runbook).

| Home (中文) | Account menu (中文): language + default mode | Account menu in English: default `en-zh` |
|---|---|---|
| ![Home in Chinese](docs/screenshots/language-zh-home.png) | ![Account menu in Chinese](docs/screenshots/language-zh-account-menu.png) | ![Account menu with the default test mode select](docs/screenshots/default-mode-select.png) |

| Login (中文) | Quiz (中文) | Mistakes (中文) |
|---|---|---|
| ![Login in Chinese](docs/screenshots/language-zh-login.png) | ![Quiz in Chinese](docs/screenshots/language-zh-quiz.png) | ![Mistakes in Chinese](docs/screenshots/language-zh-mistakes.png) |

| Progress (中文) | Default changed to Mixed challenge | Mobile home (中文) |
|---|---|---|
| ![Progress in Chinese](docs/screenshots/language-zh-progress.png) | ![Account menu after choosing Mixed challenge](docs/screenshots/default-mode-mixed.png) | ![Mobile home in Chinese](docs/screenshots/language-zh-mobile-home.png) |

## Word Garden motivation effects (v5)

A frontend-only motivation layer over the existing server-backed progress. **No API, schema, scoring, session or data changes**: the rules live in [`src/lib/garden.ts`](src/lib/garden.ts) (pure helpers with unit tests: `getGardenProgress`, `isFullBloom`, `isSprouting`, `shouldCelebrateCombo`), the garland in [`src/components/GardenGarland.tsx`](src/components/GardenGarland.tsx), the card layers in [`src/pages/BankPage.tsx`](src/pages/BankPage.tsx), the quiz celebration in [`src/pages/QuizPage.tsx`](src/pages/QuizPage.tsx), and the visuals in [`src/styles.css`](src/styles.css). v6 extends the garden with the **sprouting** stage and makes the combo celebration fire at **every 10-combo milestone**.

### Explore garland on every group card

- **Data and mapping.** For each group card the app already computes `getCollectionStats(group.entries, progress)`. **Explored** means entries with `seen > 0` (`practised = learning + learned`); `GET /api/progress` is the only source and nothing new is stored. The fill percent is explored / total (0–100, rounded to one decimal; 0 for an empty group). `dormant` at 0% is a quiet dashed track with no leaves; `growing` is a partial masked conic-gradient vine whose 10 leaf nodes unfold as progress passes their thresholds (2, 11, 21, 33, 44, 55, 67, 78, 89, 96%); `complete` at 100% closes the loop, and two small blossoms render only when the group is fully learned.
- **What changed on the card.** The old horizontal learned `ProgressBar` on group cards was removed. The numeric **learned** and **explored** labels remain, and the card link's accessible name lists entries, learned, explored and full-bloom/sprouting status. The garland is a `role="progressbar"` with `aria-valuemin=0`, `aria-valuemax=total`, `aria-valuenow=explored`, `aria-valuetext="<percent>%"` and a localized `aria-label` (`<group>: <explored> of <total> entries explored` / `<group>：已探索 <explored> / <total> 个词条`); leaves, blossoms, shoots and the bloom/sprout layers are `aria-hidden` and `pointer-events: none`. A sprouting group additionally renders four `.garden-garland__sprout` shoots on the garland.
- **Tone and theme.** Units use indigo, topics violet and roots sky (`--garden-*` tokens), with separate light-theme overrides. The garland, blossoms, sprout backdrop and full-bloom layers follow the active dark or light theme.
- **Evidence.** v5 browser QA measured `topic-14` (3 of 6 explored) at `--growing` / 50% / 5 of 10 leaves, `topic-41` (0 of 7) at `--dormant` / 0 leaves, and complete loops with 10 leaves. v6 gates blossoms on full bloom only, so an all-explored-but-not-fully-learned group shows the sprouting stage with 4 shoots and 0 blossoms — covered by `src/lib/garden.test.ts`, `src/App.test.tsx` and `src/styles.test.ts`, not re-checked in a browser this phase. v5 QA verified every group card rendered exactly one garland and no horizontal overflow at 1440×960 or 390×844; v6 responsive CSS is statically asserted only.

### Full-bloom backdrop and sprouting stage

- **Trigger.** Only when `totalEntries > 0 && learnedCount === totalEntries` — every entry in the group is **LEARNED** under the existing two-consecutive-correct rule. A group that is fully explored but not fully learned now shows the sprouting stage instead: the complete garland loop, no blossoms and **no** full-bloom layer. In v5 QA, the Topics page had exactly one bloom card: `topic-30` (7 of 7 learned); `topic-34` (8 of 8 explored, 0 learned) and `topic-35` (9 of 9 explored, 8 of 9 learned) had none.
- **Sprouting stage (v6).** When **every** entry is explored (`practised >= total`, i.e. no New words left) but the group is not fully learned (`learned < total`, non-empty group), the card gets the intermediate sprouting stage: `.is-sprouting`, `data-garden-stage="sprouting"`, a soft bank-toned `.group-card-sprout` backdrop behind the card with two leaf shapes, and the four extra garland shoots. It never shows blossoms or the full-bloom layer; full bloom remains exclusive to `learned === total`. The card's accessible name adds "Sprouting: every entry explored, not all learned yet" / "正在抽芽：全部词条已探索，但尚未全部学会" only in this stage. The backdrop is `aria-hidden`, `pointer-events: none`, theme-aware (a lower-opacity light-theme override), and both sprout animations stop under `prefers-reduced-motion: reduce`. The exact class/data hooks are pinned by `src/styles.test.ts`, `src/lib/garden.test.ts` and `src/App.test.tsx`; no browser visual pass was run in v6.
- **Visual.** An absolutely positioned `.group-card-bloom` halo extends 8 px around the card behind it (`z-index: 0`; the card is `z-index: 1`), with a bank-toned base, green/gold radial meadow light and two rotated petal shapes. The card adds pollen dots, meadow gradients and two large petal layers behind its content (`isolation: isolate; overflow: hidden`) with warm gold/green accents. It persists while the group stays fully learned, re-derives from progress on every render, switches with the theme and never shifts the grid or intercepts clicks.
- **Evidence.** The card's aria-label adds "Full bloom: every entry learned" / "满园花开：全部词条已学会" only when bloom is earned. QA checked the halo geometry, dark and light palettes, EN and 中文 labels, and reduced motion (bloom layer stays, breathe animation off).

### Combo celebration at every 10 (v5, extended in v6)

- **Cadence.** Combo is the existing trailing run of consecutive correct answers in the round (`x0`, `x1`, …); a wrong answer resets it to 0 and clears the set of milestones already celebrated in that streak. On each correct answer the quiz computes `nextCombo = combo + 1` and calls `shouldCelebrateCombo({ combo: nextCombo, celebrated })` with `COMBO_MILESTONE = 10`. It returns true for every positive multiple of 10 (10, 20, 30, …) that is not yet in `celebrated`. The milestone is added to that per-streak set before state is published, so revisiting an answered question, switching EN/中文 or re-rendering never retriggers it. A wrong answer lets a later new streak celebrate its own 10 again; a new round starts with an empty set. **30+ milestones are covered at the helper level only** — the jsdom component tests reach 10 and 20 because a 20-question round cannot reach 30.
- **Overlay.** A fixed `.combo-celebration` ribbon shows `${count} in a row!` / `连对 ${count} 题！` with the body `${count} correct answers in a row. Keep blooming!` / `连续答对 ${count} 题，满园花开，继续保持！`, plus a 14-petal sparkle burst. The wrapper is `pointer-events: none`; NEXT/PREVIOUS and the answers stay usable, the floating wrong-answer OK is unaffected (the ribbon only follows correct answers), and every quiz layout rectangle (toolbar, prompt, answers, progress, nav, metrics) stays fixed. NEXT during the hold advances immediately; PREVIOUS or finishing clears the ribbon.
- **Auto-advance.** On a celebrating question the correct-answer auto-advance hold is **1600 ms** instead of the normal ~800 ms. v5 QA measured ~1592 ms from the ribbon to Q11 on desktop and mobile; v6 did not re-measure end-to-end — the jsdom test asserts a 1500–4000 ms band and the exact `1600 ms` constant is confirmed by source review. On the last question the hold leads to results. The normal success sign/chime and auto-advance are unchanged otherwise.
- **Sound.** Synthesized applause via Web Audio (`playComboApplause`): three band-passed, shaped-noise layers plus three sine sparkle notes; contexts without buffer/filter nodes fall back to the three sparkle notes. No recorded assets. It plays **only when Background sounds are on** — the same device switch that mutes the success chime. With Background off, the celebration still appears and holds but makes no sound. v5 QA's sound-on run recorded the 3-note success chime plus the 3-note sparkle fallback; the sound-off run recorded no new audio nodes. v6 unit tests confirm the applause call is gated by Background sound.
- **Reduced motion.** Under `prefers-reduced-motion: reduce`, the ribbon pop and petal flight are removed and a still, tighter petal burst (opacity 0.85) is shown around the static ribbon; the full-bloom breathe animation and the sprouting animations also stop. The garland and bloom visuals remain. In v6 this combo rule was verified by CSS source review only — it was not unit-asserted and the v5 browser case was not re-run.
- **Language and assistive technology.** The ribbon is a live `role="status"` region (`aria-live="polite"`, `aria-atomic="true"`) with a localized `aria-label` that includes the achieved count ("Combo milestone: 10 correct answers in a row" / "连击里程碑：连续答对 10 题", and the same with 20, 30, …); petals are `aria-hidden`. Switching language while the ribbon is visible updates the copy and aria on the same DOM node without retriggering or remounting the round.
- **Evidence.** v5 browser QA `GARDEN-01`–`GARDEN-04` (6 runs, 149 checks, 30 screenshots) covered the garland, full-bloom gating, first-10 combo, hold, non-blocking NEXT/OK, no layout shift, sound switch, reduced motion, EN/中文 and dark/light palettes. v6 replaces the once-per-round trigger with every-10 milestones and is covered by `src/lib/garden.test.ts` (10/20/30/40/50, duplicate suppression, reset on wrong), `src/App.test.tsx` (10 and 20 milestones, new 10 after a wrong answer, 1600 ms hold band, revisit/language/muted checks) and source review, with **no browser automation run**. The [verification evidence](#verification-evidence-2026-12-22-v6-no-browser-phase) records the t23 QA PASS and t24 review PASS with no blocker/high findings; the residual user-device checks and low advisories are listed under [Known limitations](#known-limitations). Curated screenshots are in [Word Garden (v5) screenshots](#word-garden-v5-screenshots); they were not refreshed for v6.

## v6 quiz, mobile, audio and session-priority refinements

A v6 pass over session selection, quiz ergonomics, mobile audio and the Word Garden. The only backend change is the selection/order logic in [`server/src/routes/sessions.ts`](server/src/routes/sessions.ts) (documented in [docs/API.md](docs/API.md#post-apisessions)); there is **no** schema or response-shape change. The frontend changes live in `src/**`. This phase ran **no browser automation** (see [No-Playwright policy for v6](#no-playwright-policy-for-v6)).

### Session priority: New → Learning → Learned

- **Tier definitions.** New = no `user_entry_progress` row, or `seen_count = 0`; Learning = `seen_count > 0` and `learned = 0`; Learned = `learned = 1`. A zero-seen progress row is therefore New.
- **Ordering and fill.** For library and group sessions, `entryIds` are always ordered New → Learning → Learned, with tiers never interleaved. A limited 10/20 selection fills New first, then Learning, then Learned, topping up lower tiers only as needed and capping at the scope size. Group `All` includes every entry in the same tier order. Picks within a tier are random; selection does not depend on `shuffle`.
- **Shuffle.** `shuffle: true` randomizes order only within each tier; `shuffle: false` keeps source order (`order_index, id`) within each tier. Tiers are not interleaved in either mode, and the selected set at a tier boundary is identical with shuffle on or off.
- **Unchanged.** Mistakes re-tests still return every active mistake newest-first (with shuffle randomizing the whole pool); count resolution/caps, scope validation, stored session totals and the API response shape are unchanged.
- **Evidence.** `qa/tests/priority.test.mjs` adds four `[COUNT-08]` API/DB tests against the real backend: group `All` tier order and within-tier shuffle; group 10/20 fill; library 10/20 fill and identical selection at a tier boundary; mistakes unchanged. The full API suite passes (11 files / 55 tests). See [Test sizes and session rules](#test-sizes-and-session-rules).

### Fresh options and quiz layout

- **Fresh options per question.** Answer buttons are keyed with the question index (`q${index}-…`) and the spelling form/input with the index, so every option/input is remounted for each new question; any focus inside `.answer-area` is blurred when the index changes. Hover styling exists only inside `@media (hover: hover)` and is excluded on disabled options; touch devices get `:active` in `@media (hover: none)`. PREVIOUS deliberately shows the recorded, read-only feedback for an answered question.
- **Progress above, counter below.** The quiz renders the round progress block (`.quiz-progress-wrap`) above the prompt, then feedback (when the question is answered), then the answer area, then "Question N of N" (`.question-mark`), then PREVIOUS/NEXT. This is the same order for multiple-choice and spelling questions; the progressbar aria values and counter text stay correct.
- **Evidence.** jsdom tests assert the DOM order, counts/aria, remounted options, cleared focus and the read-only PREVIOUS path; `src/styles.test.ts` pins the hover/active media rules. The v6 phase did not execute a real browser layout.

### Compact phone quiz and collapsible settings

- **Settings disclosure.** `QuizFrame` renders a **Settings** / **设置** button with `aria-expanded` and `aria-controls` (from `useId`) on the quiz toolbar. The secondary controls — pronunciation audio, Auto-play (where applicable), Background, theme and language — live inside the `.quiz-toolbar__settings` panel; scope, mode and Exit stay outside it. The panel is collapsed by default in state and, at ≤920 px, hidden by CSS until opened; on wider screens it is always expanded and the toggle is hidden.
- **Compact word area.** At ≤920 px the quiz stage, prompt, gloss, spelling hint/form, progress and nav spacing are tightened; at ≤560 px they tighten further. Scope/mode labels ellipsize, and Exit/Settings do not shrink.
- **Scrollbar.** At ≤920 px the quiz's page scrollbar indicator is hidden (`scrollbar-width: none`, `-ms-overflow-style: none`, `::-webkit-scrollbar` for `.quiz-main` and `html:has(.quiz-main)`) without setting `overflow: hidden`: the quiz still scrolls and all content remains reachable.
- **Evidence.** A jsdom test covers the toggle's aria wiring, collapsed/expanded state and control placement; `src/styles.test.ts` pins the media rules, spacing and scrollbar declarations. Real mobile layout, the 920/921 px boundary and the hidden scrollbar still need a browser/device pass (see [Known limitations](#known-limitations)).

### First-gesture audio unlock and speech priming

- **Shared AudioContext.** `src/lib/audio.ts` lazily creates one module-level `AudioContext` and reuses it for the success chime and combo applause (it is no longer closed after each play). Closed contexts are recreated; suspended/interrupted contexts are resumed on each use. `unlockAudio()` creates/resumes the context. Missing/throwing Web Audio still degrades silently (`unsupported` / `failed`).
- **First gesture.** `AudioUnlock` is mounted for guest and signed-in routes. It listens once in the capture phase for the first `pointerdown`, `touchstart`, `mousedown`, `keydown` or `click` anywhere, then calls `unlockAudio()` and `primeSpeech()` and removes all its listeners. It removes them after the first attempt even if an engine failed to unlock, so there is no later-gesture retry (see Known limitations).
- **Speech priming.** `src/lib/speech.ts` resumes `speechSynthesis`, discovers English voices (en-GB first, then en-US, then any English voice, with a `voiceschanged` retry), and speaks one silent, volume-0 utterance; priming is idempotent. `speakWord` then reuses the selected voice at rate 0.85 and cancels prior speech. Manual pronunciation, auto-play, chimes and applause therefore happen after the first gesture; without the APIs everything degrades silently.
- **Evidence.** `src/lib/audio.test.ts` (shared-context reuse, closed-context recreation, suspended resume, unlock, fallbacks), `src/lib/speech.test.ts` (voice order, silent priming, idempotence, rate 0.85, failures) and an `src/App.test.tsx` first-gesture test pass. Real iOS Safari/Android Chrome audio and speech behaviour was not tested this phase.

### No-Playwright policy for v6

The v6 implementation and verification deliberately ran **no Playwright, Chromium, headless browser, `qa.cmd e2e` or other browser automation**, and **no docs screenshots were refreshed**. QA t23 proved this with a static check: `git diff`/`git status` showed no docs/README/screenshot changes before this docs integration, all 150 `qa/artifacts/screenshots` files were byte-identical to the phase baseline, no t23 log mentions a browser tool, and no e2e log was modified. Verification used Node API/DB tests, Vitest/jsdom, TypeScript (`pnpm typecheck`, `pnpm typecheck:server`), `pnpm build`, `pnpm build:server` (backend owner), CSS/source assertions and the QA plan/guards. The t24 reviewer independently re-ran `pnpm test` (13 files / 142 tests), `pnpm typecheck`, `pnpm typecheck:server`, `pnpm build`, `check-plan` and `check-guards`.

Consequence: the v5 browser suite and its screenshots are still the last browser evidence for the UI, while **v6** behavior is verified by API/DB tests, jsdom, unit tests and static CSS checks. The residual user-device checks and low findings are listed under [Known limitations](#known-limitations) and in the [v6 verification evidence](#verification-evidence-2026-12-22-v6-no-browser-phase).

## v7 phone toolbar, FULL LIST language controls and Quick Test setup

A **frontend-only** UI pass (t26) with three user-requested improvements: the phone quiz toolbar and scrollbar, FULL LIST language visibility/reveal controls, and a dedicated library Quick Test setup page. There are **no** API, schema, server, session or storage changes; the tests covering them are described under [Testing](#testing). Like v6, v7 ran **no Playwright/browser automation** and **did not refresh docs screenshots** (see [No-Playwright policy for v7](#no-playwright-policy-for-v7)).

### One-line phone quiz toolbar and hidden scrollbar

- **One line at ≤920 px.** The phone `.quiz-toolbar` is `flex-wrap: nowrap`; scope and mode labels are the only flexible items and truncate with an ellipsis (`min-width: 0; overflow: hidden; text-overflow: ellipsis`). The **Settings** toggle and the **Exit** link are icon-only: their text spans (and the Settings chevron) stay in the DOM but are hidden by the ≤920 px CSS. Settings keeps its `SlidersHorizontal` icon, `aria-label` and `title` plus `aria-expanded`/`aria-controls`; Exit keeps its `LogOut` icon, localized `aria-label` and `title`. At ≤560 px the toolbar divider is hidden.
- **Settings panel.** Audio, Auto-play (where applicable), Background, theme and language remain in `.quiz-toolbar__settings`. On phones the panel is `position: absolute; top: calc(100% + 6px); left/right: 0; z-index: 40`, so opening it drops the controls below the bar without wrapping the toolbar; it is hidden until the toggle's `is-open` state is set. The toggle is an ordinary keyboard-operable button (Enter/Space).
- **Reliable scrollbar hiding.** At ≤920 px the scrollbar is hidden for `.quiz-main` and `html:has(.quiz-main)` with `scrollbar-width: none`, `-ms-overflow-style: none` and `::-webkit-scrollbar { display: none }`. Browsers without `:has` are covered by a route-level fallback: `App.tsx` mounts `QuizRouteClass`, which toggles `quiz-route` on `<html>` while the pathname starts with `/test/` and removes it on cleanup; the same declarations apply to `html.quiz-route`. No quiz rule sets `overflow: hidden`, so a short phone can still scroll to the answers and PREVIOUS/NEXT.
- **Compact spacing, same order.** At ≤920 px the prompt word and gloss-block margins are zero and the stage, progress, answer, counter, nav and feedback spacing is tightened. The DOM order is unchanged: round progress above the prompt → prompt → answers → **Question N of N** → PREVIOUS/NEXT.
- **Accessibility and evidence.** The icon-only controls keep accessible names and tooltips; the panel's controls stay in the `aria-controls` region. `src/App.test.tsx` covers the toggle's aria wiring, keyboard activation, control placement and the `quiz-route` class lifecycle; `src/styles.test.ts` and the QA static tests pin the nowrap cascade, truncation, icon-only rules, absolute panel and scrollbar declarations. Real phone rendering is still a device check (below).

### FULL LIST language switches and per-entry reveal

- **Independent switches.** On every unit, topic and root-group page the FULL LIST toolbar has a labelled group (`Show or hide English and Chinese` / `显示或隐藏英文和中文`) with two native buttons labelled **En** and **中文** (the Chinese label carries `lang="zh-Hans"`). Both default to shown. Each has `aria-pressed`, a state-dependent localized `aria-label`/`title` (Hide/Show English/Chinese) and a visible `:focus-visible` outline.
- **Hiding behavior.** Hiding English removes each row's English term **and** its audio button; hiding Chinese removes only the Chinese clue while the word-type/POS badge (`pos-badge`) remains. Both languages can be hidden at once. Status pill and streak pips stay on every row. When English is hidden, the pips' accessible label drops the term and falls back to the generic "Correct answers in a row: N of 2" / "连续答对：N / 2" wording so the hidden term is not leaked.
- **Per-entry reveal and re-hide.** Each hidden field is itself the reveal control for that row: while English is hidden a row shows a dashed **Show English** button (`aria-label` "Reveal English"), and activating it adds only that entry to the revealed set, showing its term (now a button labelled "Hide English") and its audio button again. The Chinese path is the same (Show Chinese → revealed clue button → Hide Chinese). Reveals are independent per entry and per language.
- **Global reset.** Changing a language's global switch flips every row for that language and clears that language's per-row reveal set. Search and the All / New / Learning / Learned filters are unchanged and still match term, variants, clue and gloss even while a field is hidden.
- **Mobile row swap.** At ≤700 px the row grid becomes two columns: `[word + audio]` in column 1 and `[gloss]` in column 2 on row 1 (right-aligned), with `[status + streak]` spanning the full width on row 2. Desktop keeps the three-column `minmax(160px, 1.1fr) minmax(0, 1.55fr) auto` layout; the DOM order stays word → gloss → status.
- **Accessibility advisory (t28, medium, non-blocking, follow-up recommended).** The per-row reveal accessible names ("Reveal English" / "显示该词条英文") do not contain the visible label ("Show English" / "显示英文"), and a revealed term/clue button's `aria-label` ("Hide English" / "Hide Chinese") replaces the revealed content in its accessible name, so screen readers may not announce the revealed word or clue (root entries have no audio-button label as an alternative). The reviewer recommends a follow-up that includes the visible text in the accessible name and exposes the revealed content (for example `Hide English: <term>` or a separate hide control). Two low advisories accompany it: the global toggles combine a state-dependent label with `aria-pressed` (APG prefers a stable label with pressed state), and the QA report's "≥36×36 px" target wording is slightly overstated for Settings. Keyboard behavior is unaffected. These are follow-ups, not blockers — t28 returned PASS with no blocker/high findings.

### Library Quick Test setup page

- **Library header button.** `BankPage` no longer imports or renders `TestLauncher`; the inline whole-library builder card is gone. A primary link with a `Zap` icon and the localized **Quick test** / **快速测试** label sits inside the library header, after the four library facts and before the learned summary, and points to `/quick-test/:bank` (`quickTestPath` in `src/lib/banks.ts`). The page now leads with the header and group cards.
- **Dedicated route and page.** `App.tsx` registers three protected routes inside the signed-in `Layout`: `/quick-test/units`, `/quick-test/topics` and `/quick-test/roots`. `QuickTestPage` shows a localized heading/lead, a back link to the library and a `TestLauncher` reused with `scopeId="all"` and the library's entries.
- **Whole-library rules unchanged.** `TestLauncher` computes `allowsAll = scopeId !== 'all'`, so the setup pages offer **10 / 20 only** (no `All`); mode starts from the account's default test mode with a per-test override; Shuffle is on by default; the resolved count and Start link are the normal whole-library session (`/test/:bank/all/:mode?count=…`, server tier order New → Learning → Learned, shuffle only within a tier). Starting opens the normal quiz, whose Exit link returns to the library (not the setup page); the setup page's back link also returns to the library.
- **Group pages unchanged.** `GroupPage` still renders its own `TestLauncher` with `scopeId={group.id}`, so unit/topic/root-group tests keep **10 / 20 / All**; Mistakes re-test is untouched.
- **Evidence.** `src/App.test.tsx` covers the header button on all three libraries, the absent inline launcher, the setup page's 10/20-only counts, mode/count/shuffle → Start link, start/exit/back and the group-page `All` launcher; `src/accountDefaultMode.test.tsx` covers default-mode propagation through `/quick-test/units`; `src/styles.test.ts` pins the header/setup-page CSS.

### No-Playwright policy for v7

The v7 implementation (t26), QA (t27), review (t28) and this documentation integration (t29) deliberately ran **no Playwright, Chromium, headless browser, `qa.cmd e2e` or other browser automation**, and **no docs screenshots were refreshed**. QA's t27 compliance capture shows no Playwright/Chromium/Puppeteer references in the QA frontend suite or product diff, no e2e log modified, and `docs/screenshots/` plus `qa/artifacts/screenshots/` latest mtimes still at 2026-12-21 23:58. Verification used `pnpm test` (13 files / 149 tests), the independent QA frontend suite (`qa/frontend`, 2 files / 20 tests: 5 jsdom + 15 source/CSS static), `pnpm typecheck`, `pnpm build`, the plan check (16/16 requirements, 97 cases, E01–E26) and the 28 guard checks; the t28 reviewer independently re-ran those gates. The v5 browser suite remains the last browser-executed evidence. The residual real-device checks and advisories are listed under [Known limitations](#known-limitations) and in the [v7 verification evidence](#verification-evidence-2026-12-22-v7-no-browser-phase).

## Architecture

```text
Browser — React 19 SPA (HashRouter, TypeScript)
   │  same-origin fetch /api/*  (Vite dev proxy in development)
   ▼
Express 5 server — server/src (TypeScript, Node 26)
   │  mysql2 pool (utf8mb4, UTC session time zone)
   ▼
MySQL 8.4 — vocabulary, users, auth sessions, progress, mistakes, stats, test sessions
```

- **Frontend** (`src/`) — React 19, Vite 8, React Router 7 (`HashRouter`), TypeScript, Lucide icons. `src/lib/api.ts` is the typed client for the JSON API; `AuthContext` restores the user from `GET /api/auth/me` and exposes `updateAutoPlayAudio`/`updateDefaultMode`; `AuthedApp` loads the library catalogue, all vocabulary, progress and active mistakes before rendering the protected pages. `src/i18n/` holds the typed English/中文 dictionaries, `I18nProvider`/`useI18n()` and the storage key `ket-words:language`; `LanguageToggle` is the shared switch. `src/lib/audio.ts` reuses one lazily created, gesture-unlocked `AudioContext` for the success chime and combo applause; `AudioUnlock` (mounted in `src/App.tsx`) primes audio and speech on the first user gesture, and `src/lib/speech.ts` selects an English `SpeechSynthesis` voice (en-GB preferred). `src/pages/QuizPage.tsx` holds the one-line phone toolbar (icon-only Settings/Exit at ≤920 px, settings panel below the bar), per-question option reset and every-10 combo; `src/pages/GroupPage.tsx` holds the FULL LIST En/中文 visibility and per-entry reveal state; `src/pages/QuickTestPage.tsx` is the whole-library setup page; `QuizRouteClass` in `src/App.tsx` toggles `html.quiz-route` for the phone scrollbar fallback; `src/lib/garden.ts` adds the sprouting stage. The vocabulary is **not** bundled at runtime — `src/data/generated.ts` exists only as the seed/build input and for tests. There is no `localStorage`/`sessionStorage` progress or auth state; only device-level preferences are stored locally: theme and background sound (`PreferencesContext`) and UI language (`I18nContext`).
- **Backend** (`server/`) — Express 5 + mysql2, organised into `routes/` (`health`, `libraries`, `auth`, `answers`, `progress`, `mistakes`, `sessions`), `auth/`, `answers/evaluate.ts`, `db/` (pool, migrator, seed, value helpers), `http/` (uniform errors + validation) and `sessions/view.ts`. `routes/sessions.ts` resolves and orders library/group entries New → Learning → Learned (limited tests fill tiers in order; `shuffle` reorders only within a tier). It serves `/api/*` and, in production, the built `dist/` frontend with an SPA fallback. Default port **3001**, bound to `127.0.0.1` unless `HOST` changes.
- **Database** — `server/migrations/001_initial_schema.sql` (12 tables with foreign keys, indexes and check constraints) and `server/migrations/002_default_mode.sql` (`users.default_mode` + `chk_users_default_mode`). See [Database](#database).
- **Contract** — the complete endpoint/rule reference is [docs/API.md](docs/API.md) (the same contract as [server/API.md](server/API.md)), including the [database migrations and runbook](docs/API.md#database-migrations-and-runbook). Design decisions are in [docs/DESIGN.md](docs/DESIGN.md).

## Requirements

- **Node.js 26.x** — developed and verified on **Node 26.15.1**. The backend executes TypeScript natively (no build step for development), which requires Node **22.18+ or 23.6+**; other major versions are untested. Node 26 is recommended.
- **pnpm** — developed on **pnpm 12.30.1** (the repo sets `node-linker=hoisted` in [`.npmrc`](.npmrc) and [`pnpm-workspace.yaml`](pnpm-workspace.yaml)). The lockfile is committed.
- **MySQL** — developed on **MySQL 8.4.13** (8.0.16+ for enforced `CHECK` constraints and the `utf8mb4_0900_ai_ci` collation). A local server on `127.0.0.1:3306` with an account that can create databases is assumed; the examples use `root` / `123456`.
- The browser QA suite additionally needs the system **Chrome** and `playwright-core` (`pnpm --dir qa install` once; see [QA runbook](qa/README.md)). The v6 and v7 phases did not run that suite (no browser automation).

## Run it locally

### 1. Install dependencies

```bash
pnpm install
```

> On an existing checkout where pnpm reports `ERR_PNPM_UNEXPECTED_STORE` (the global store differs from the repo-local one), run `pnpm install --store-dir .pnpm-store` so the already-linked store is reused.

### 2. Create your `.env`

```powershell
Copy-Item .env.example .env       # bash: cp .env.example .env
```

Edit `.env` for your machine. A working local configuration looks like this:

```dotenv
NODE_ENV=development
HOST=127.0.0.1
PORT=3001

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=123456          # example local MySQL password — use your own; .env is gitignored
DB_NAME=ket_words
DB_CONNECTION_LIMIT=10

# At least 32 chars; the .env.example placeholder is rejected at startup.
JWT_SECRET=<paste a unique random secret>
SESSION_COOKIE_NAME=ket_session
SESSION_TTL_HOURS=168
COOKIE_SECURE=false
```

Generate a secret with:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

`.env` is gitignored; **never commit real credentials**. Process environment variables win over `.env`, which is how the QA harness targets `ket_words_test` on a different port. `.env.example` documents every variable and contains placeholders only.

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | `production` makes `COOKIE_SECURE` default to `true` |
| `HOST` | `127.0.0.1` | Interface the server binds to |
| `PORT` | `3001` | Backend HTTP port; the Vite dev proxy forwards `/api` to `http://127.0.0.1:3001` |
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `3306` | MySQL address |
| `DB_USER` / `DB_PASSWORD` | `root` / empty | MySQL credentials (`DB_PASSWORD` is not trimmed; set it in `.env`) |
| `DB_NAME` | `ket_words` | Database name; letters, digits, underscores only. `db:migrate` creates it if missing |
| `DB_CONNECTION_LIMIT` | `10` | mysql2 pool size |
| `JWT_SECRET` | — (required) | HS256 signing secret for the session JWT; at least 32 characters; the example placeholder is rejected |
| `SESSION_COOKIE_NAME` | `ket_session` | Name of the HttpOnly cookie |
| `SESSION_TTL_HOURS` | `168` | Login/session lifetime in hours (1–8760) |
| `COOKIE_SECURE` | `true` in production, otherwise `false` | Adds `Secure` to the session cookie (needs HTTPS when true) |

### 3. Create, migrate and seed the database

```bash
pnpm db:setup
```

`db:setup` runs `pnpm db:migrate` then `pnpm db:seed`:

- **`pnpm db:migrate`** connects to MySQL, runs `CREATE DATABASE IF NOT EXISTS ket_words` (utf8mb4), and applies `server/migrations/*.sql` in numeric order. Applied migrations and their SHA-256 checksums are recorded in `schema_migrations`, so re-running is idempotent; editing an already-applied migration is rejected. No build step is needed — the script runs TypeScript directly on Node.

  | Migration | Effect |
  |---|---|
  | [`001_initial_schema.sql`](server/migrations/001_initial_schema.sql) | Creates the 12 tables: vocabulary (`libraries`, `groups`, `entries`), accounts (`users`, `auth_sessions`), learning data (`user_entry_progress`, `user_mistakes`, `user_mode_stats`, `user_daily_stats`) and tests (`test_sessions`, `test_session_answers`), plus `schema_migrations`. |
  | [`002_default_mode.sql`](server/migrations/002_default_mode.sql) | Adds `users.default_mode VARCHAR(16) NOT NULL DEFAULT 'en-zh'` (binary collation) and the `chk_users_default_mode` CHECK constraint allowing exactly `en-zh`, `zh-en`, `spelling`, `mixed`. Existing accounts are backfilled to `en-zh`; every other column is left untouched. The file is self-idempotent (information_schema guards), so even executing it by hand twice is a no-op. |

- **`pnpm db:seed`** reads `src/data/generated.ts`, upserts the 3 libraries, 76 groups and 2,843 entries in one transaction, removes stale rows, and then reads everything back to verify counts **and** every field (entry id, library, group, term, variants JSON, pos JSON, clue, order; group/library metadata) against the source. Re-running is idempotent, preserves existing user progress, and never touches `users` or their settings (including `default_mode` and `auto_play_audio`). It fails loudly if the dataset is not exactly 3 libraries / 76 groups / 2,843 entries (30/1486, 43/1253, 3/104).

Expected tail of the output:

```text
Verified 3 libraries, 76 groups, 2843 entries against src/data/generated.ts: all ids and fields match.
  units: 30 groups, 1486 entries
  topics: 43 groups, 1253 entries
  roots: 3 groups, 104 entries
Seed complete for `ket_words`: 3 libraries, 76 groups, 2843 entries verified.
```

`pnpm db:migrate` and `pnpm db:seed` read `DB_*` from the environment/.env, so the same commands prepare the isolated QA database when `DB_NAME=ket_words_test` is set (the QA harness does this for you).

**Upgrading an existing database (for example a v2/v3 deployment with only migration 001).** Deploy the new code with `server/migrations/002_default_mode.sql`, then run `pnpm db:migrate`. Expected output is `Applied migration 002_default_mode.sql` and `1 migration(s) applied, 1 already applied`: `001_initial_schema` is skipped by checksum, no table is dropped, no data is reset and no reseed is needed. Every existing account immediately reads back with `"defaultMode": "en-zh"`, new accounts get the same default from the column default, and all other columns (including `updated_at` and `auto_play_audio`) are unchanged. Verify with `SHOW COLUMNS FROM users LIKE 'default_mode';`, `SELECT default_mode, COUNT(*) FROM users GROUP BY default_mode;` and `SELECT version FROM schema_migrations;`. Re-running migrate is a no-op (`0 migration(s) applied, 2 already applied`). The full runbook, including rollback, lives in [docs/API.md → Database migrations and runbook](docs/API.md#database-migrations-and-runbook).

### 4. Start the backend and frontend (development)

Two terminals:

```bash
pnpm dev:server     # terminal 1: backend on http://127.0.0.1:3001 (Node --watch, native TS)
pnpm dev            # terminal 2: Vite on http://localhost:5173, proxy /api -> 127.0.0.1:3001
```

Open the URL Vite prints (normally <http://localhost:5173>). You will be redirected to `#/login`; create an account and the app loads the libraries, progress and mistakes from the API. `pnpm preview` serves a built `dist/` with the same `/api` proxy; `VITE_API_PROXY_TARGET` can point the proxy at another backend port.

> Vite 8 keeps one dev-server command lock per project. If a Vite dev server for this project is already running (for example a user-owned server on `http://localhost:5173`), a second `pnpm dev` is refused; start the extra instance on another port with `pnpm dev --port 5175 --strictPort --bypass-lock` instead of disturbing the running server.

### 5. Or run the production build as one server

```bash
pnpm build           # tsc -b + vite build -> dist/
pnpm build:server    # tsc -p tsconfig.server.json -> server/dist/
pnpm start           # node server/dist/index.js: /api + dist/ on http://127.0.0.1:3001
```

Open <http://127.0.0.1:3001>. The Express server serves the built frontend and API from the same origin (no CORS), with an SPA fallback for extension-less GET routes and a JSON 404 for unknown `/api` routes. `pnpm server` runs `server/src/index.ts` directly (no watch, no build) if you only want the API.

### Scripts

| Command | Purpose |
|---|---|
| `pnpm dev` | Vite dev server for the frontend (proxies `/api` to 3001) |
| `pnpm dev:server` | Backend in watch mode via Node's native TypeScript support (default port 3001) |
| `pnpm server` | Backend once, no watch, no build (native TypeScript) |
| `pnpm db:migrate` | Create the database if needed and apply pending migrations |
| `pnpm db:seed` | Idempotently seed and verify libraries/groups/entries from `src/data/generated.ts` |
| `pnpm db:setup` | `db:migrate` then `db:seed` |
| `pnpm data:build` | Re-parse `KetRawWords/*.txt` into `src/data/generated.ts` |
| `pnpm build` | Type-check and build the frontend into `dist/` |
| `pnpm build:server` | Compile the backend into `server/dist/` |
| `pnpm start` | Run the compiled backend (`server/dist/index.js`) serving API + `dist/` |
| `pnpm preview` | Serve the built frontend with Vite (proxies `/api` to 3001) |
| `pnpm typecheck` | Frontend TypeScript project checks |
| `pnpm typecheck:server` | Backend TypeScript checks |
| `pnpm test` | Frontend Vitest suite (13 files / 149 tests) |
| `pnpm test:watch` | Vitest in watch mode |

## Database

`pnpm db:migrate` creates `ket_words` and applies [`server/migrations/001_initial_schema.sql`](server/migrations/001_initial_schema.sql) and [`server/migrations/002_default_mode.sql`](server/migrations/002_default_mode.sql) in order (InnoDB, `utf8mb4_0900_ai_ci`; timestamps are UTC `DATETIME(3)`; the server forces `time_zone = '+00:00'` on every pooled connection). Applied files and checksums live in `schema_migrations`; the upgrade/rollback steps are in [docs/API.md → Database migrations and runbook](docs/API.md#database-migrations-and-runbook).

| Table | Purpose |
|---|---|
| `schema_migrations` | Applied migration versions + checksums |
| `libraries` | The 3 libraries (id, titles, description, order) |
| `groups` | 76 groups keyed by (`library_id`, `id`) with title, optional Chinese title, order. `groups` is a MySQL reserved word, so it is always backtick-quoted |
| `entries` | 2,843 entries keyed by the app `Entry.id`; `variants` and `pos` are JSON arrays; `clue`, `term`, source order; FK to `groups` |
| `users` | Account: unique username/email (case-insensitive), bcrypt `password_hash`, `auto_play_audio` flag, `default_mode` (`VARCHAR(16) NOT NULL DEFAULT 'en-zh'`, binary collation, CHECK `en-zh`/`zh-en`/`spelling`/`mixed`) |
| `auth_sessions` | Server-side session records referenced by the JWT `sid`; deleting a row revokes that cookie immediately |
| `user_entry_progress` | Per user + entry: `learned`, `correct_streak`, seen/correct/wrong counts, `last_answered_at`, `learned_at` |
| `user_mistakes` | Per user + entry: `active`, `mistake_count`, first/last mistaken timestamps, `resolved_at` (resolved rows are kept for history) |
| `user_mode_stats` | Accuracy counters per user × library × practice mode |
| `user_daily_stats` | Per user × UTC date answered/correct totals (no day-streak data) |
| `test_sessions` | Started/completed tests: scope (`library` / `group` / `mistakes`), library/group, mode, resolved `planned_count`, ordered `entry_ids` JSON, status, tracked `answered_count`/`correct_count`, timestamps |
| `test_session_answers` | One row per answered entry in a session (PK `session_id, entry_id`), which makes duplicate submissions impossible |

Foreign keys cascade from users to all user-owned rows and from libraries → groups → entries; 15 foreign keys and indexes for every lookup (user progress, active mistakes, sessions by user/status, entries by library/group/order). There is deliberately **no** practice-day or day-streak table/column: the only streak is `user_entry_progress.correct_streak`.

`002_default_mode.sql` adds `users.default_mode` in place: every existing account is backfilled to `en-zh` by the column default, new accounts get the same default, and the column plus `chk_users_default_mode` are the only schema changes. Because `utf8mb4_bin` is a PAD SPACE collation, a hand-written SQL statement can store a trailing-space value such as `'zh-en '`; the API rejects surrounding whitespace and the client normalises legacy values, so no application path can store one. `pnpm db:seed` never modifies `users`, so re-seeding keeps `default_mode` and `auto_play_audio`.

To rebuild the vocabulary after editing `KetRawWords/`: run `pnpm data:build`, then `pnpm db:seed`. The pinned counts live in `EXPECTED_COUNTS` in [`server/src/db/seed.ts`](server/src/db/seed.ts); update them only if the dataset is intentionally changed.

## How learning works

### LEARNED, streaks and mistakes

- Each user + entry has a `correctStreak` of consecutive correct answers. A correct answer increments it; **any wrong answer resets it to 0**.
- `learned = correctStreak >= 2`. An entry is **LEARNED** once answered correctly **twice in a row** (not necessarily in the same test or mode). Progress rows only exist after a first answer, so the other states are **New** (no progress) and **Learning** (answered, not currently learned).
- A wrong answer creates or updates the entry in the Mistakes notebook: `active = 1`, `mistake_count + 1`, `last_mistaken_at` updated, `resolved_at` cleared. This also happens when a previously LEARNED entry is answered wrongly — LEARNED is cleared and the mistake is reactivated.
- A correct answer that makes the entry LEARNED resolves the mistake (`active = 0`, `resolved_at` set). One correct answer after a wrong one leaves the mistake active because the entry is not learned yet.
- **Active mistakes are exactly the wrong-answered entries that are not currently learned.** `GET /api/mistakes` lists them newest first; the Mistakes page shows the count, how often each entry was missed, and a "Re-test all mistakes" launcher. A re-test runs every active mistake (optionally filtered to one library via the API). Re-testing does not bypass the rule: an entry leaves the list only when it reaches LEARNED.
- Every answer atomically updates progress, mistakes, accuracy by library/mode, today's daily totals and (when a `sessionId` is supplied) the session's counters.

### How answers are judged (server-side)

The browser sends what the learner selected or typed; the server decides correctness — the client cannot claim `correct: true`.

| Mode | What the learner does | What the server accepts |
|---|---|---|
| `en-zh` (Meaning match) | Sees the English term, chooses the Chinese meaning (full gloss with POS labels) | The full gloss (`pos.join('/') + ' ' + clue`, e.g. `adj 有能力的`) **or** the clue alone, compared after NFKC, lower-casing, whitespace collapsing and trimming spaces around the POS `/`. Any same-meaning entry in the **same library** with the same gloss key (POS tokens lower-cased/order-insensitive + clue) is accepted, so synonyms and `n/v` vs `v/n` glosses count |
| `zh-en` (Word recall) | Sees the Chinese clue, chooses the English term | A normalised spelling form of the target **or of a same-meaning entry in the same library** |
| `spelling` | Sees the clue + a letter-shape hint, types the English term | Same accepted set as `zh-en` |

Normalisation for English answers: NFKC, lower-case, curly apostrophes → `'`, dashes and hyphens → space, `. , ( )` → space, apostrophes removed, whitespace collapsed and trimmed. So `advertisement`, `ad`, and `advertisement/ad` all pass for `advertisement/ad`; `pre` matches `pre-`; `nearly` is accepted for `almost` (same-library synonym); the Topics synonym `frightened` is **not** accepted for the Units entry `afraid` because the library boundary is never crossed. Some entries have multiple accepted variants (`bicycle/bike`, `maths/mathematics`, `get/keep fit`, `grand(d)ad`, `e-, ex-`). Multiple-choice distractors never include a same-meaning synonym as a wrong option.

### Test sizes and session rules

Starting a test calls `POST /api/sessions`; the server resolves the planned entries and returns them in question order as `entryIds`. The quiz builds its questions from that list (mixed mode balances the three practice modes across those entries). The mode a launcher preselects comes from the account's `defaultMode` (`en-zh` unless changed); a per-test override in that launcher changes only the `mode` sent with this test, and the session request always carries the mode explicitly.

| Scope | Offered sizes | Server behaviour |
|---|---|---|
| Whole library (`units` / `topics` / `roots`) | `10` or `20` only | Picks from all library entries, ordered **New → Learning → Learned** (New = no progress row or `seen_count = 0`; Learning = seen, not learned; Learned = `learned = 1`). 10/20 fills New first, then Learning, then Learned, picking randomly within each tier; `plannedCount` = min(requested, pool size). Saved order is tier order, with source order (`order_index, id`) within each tier when `shuffle` is false and randomized within each tier when true; tiers are never interleaved |
| Group (unit, topic, root group) | `10`, `20`, `All` | `All` = every entry in the group, in New → Learning → Learned tier order; `10`/`20` use the same priority fill and are capped to the group size (Prefixes 20 → 19; "Learning a Language" 10 → 6). Shuffle reorders only within each tier |
| Mistakes re-test | All active mistakes | Every active mistake; newest-first when `shuffle` is false, randomized when true (no tiering); `409 NO_MISTAKES` if there are none |

The session request accepts an optional boolean `shuffle` (default `false` for the API). Selection is tiered: **New** (no progress row or `seen_count = 0`) → **Learning** (`seen_count > 0`, not learned) → **Learned** (`learned = 1`). For 10/20 the server fills New first, then Learning, then Learned, picking randomly inside each tier; **selection does not depend on `shuffle`**. `shuffle: true` randomizes the order inside each tier only; `shuffle: false` keeps source order (`order_index, id`) inside each tier. Tiers are never interleaved, and group `All` includes every entry in tier order. `entryIds` are already in question order, so the app renders them as returned. The app's launchers send `shuffle` explicitly and default it to **On**; the whole-library "All" count is rejected with `400 VALIDATION_ERROR`. The resolved count is stored/returned as `plannedCount` (the length of `entryIds`), not the requested number. Full contract and examples: [docs/API.md → POST /api/sessions](docs/API.md#post-apisessions).

Each answer is posted once with the session id. Only entries in the session's `entryIds` are accepted (`400 ENTRY_NOT_IN_SESSION`), a repeated `(sessionId, entryId)` returns `409 ALREADY_ANSWERED` with **no** state changes, and a completed session rejects further answers (`409 SESSION_NOT_ACTIVE`). `POST /api/sessions/:id/complete` marks the session completed; its `correct`/`total` come from the tracked answers. Sessions belong to one user: any other user gets `404 SESSION_NOT_FOUND`.

### Quiz flow

1. **Start** — from a library's **Quick test** button (which opens the dedicated `/quick-test/:bank` setup page), a group page, or Mistakes. The launcher shows 10 / 20 (and All for groups), the mode (preselected from the account's default test mode until changed in that launcher), a **Shuffle** switch (On by default), and the resolved question count. The quiz requests a session with that mode and shuffle choice and uses the returned `entryIds` as its question order. Whole-library setup pages offer 10 / 20 only; group pages keep All.
2. **Question** — meaning match shows the term + audio button and four Chinese gloss options (2×2 on desktop, stacked on mobile); word recall shows the gloss and four English options; spelling shows the clue + letter-shape hint and an input. There is no POS/instruction meta line and no reserved feedback slot; the prompt is followed directly by the answers/input, and confirming feedback floats in a fixed card above the page. The round progress bar sits above the prompt; the **Question N of M** counter sits below the answer area, just before PREVIOUS/NEXT. Each new question remounts its options/input and clears stale focus in the answer area, so nothing carries over from the previous question; hover styling is limited to hover-capable devices. On phones the secondary toolbar controls live behind an icon-only **Settings** toggle (collapsed by default; scope, mode and icon-only Exit stay on the one-line toolbar), quiz spacing is compact, and the scrollbar indicator is hidden while the page stays scrollable. A four-column metric strip shows **Correct, Accuracy, Combo, Learned**.
3. **PREVIOUS / NEXT** — both controls appear on every question. `PREVIOUS` is disabled on Q1. `NEXT` is disabled until the current question has been answered; the round finishes only after every question is answered. Going back to an answered question shows its recorded feedback read-only — the answer is not posted again and auto-advance is not re-armed; its options stay remounted/disabled with the recorded feedback (the intentional exception to the fresh-question reset). Manual `NEXT`/`PREVIOUS` during the brief correct-answer delay cancels the pending auto-advance.
4. **Correct answer** — check sign + "Correct!" in the floating feedback card, the success chime (three triangle-wave notes at 880 / 1174.66 / 1567.98 Hz with gain envelopes) unless background sounds are muted, then auto-advance after ~800 ms — or after a ~1600 ms hold when the answer earns a 10-combo milestone (10, 20, 30, …; last question → complete session → results). If the entry just reached two consecutive correct answers, a **LEARNED** badge appears.
5. **Wrong answer** — cross sign + "Not quite." + the correct answer/meaning in the floating feedback card, no chime and no auto-advance. The learner advances with **OK** or **NEXT**. The wrong answer was immediately recorded on the server as a mistake.
6. **Results** — score ring and accuracy, a "Worth another look" list of missed entries, Try again / Back to group / Review mistakes actions. The session is completed on the server and appears in Progress.
7. **Combo** — counts consecutive correct answers within the round: `x1`, `x2`, …; a wrong answer resets it to `x0` and clears the milestones already celebrated in that streak, and a new round starts at `x0` with an empty set. Every 10th consecutive correct answer (10, 20, 30, …) shows the non-blocking Word Garden praise ribbon and 14-petal burst once per milestone, with the achieved count in the copy and aria (applause only when Background sound is on; static under reduced motion) and holds auto-advance ~1.6 s. Revisiting an answered question or switching language never retriggers it; after a wrong answer, a new streak can celebrate its own 10 again. See [Word Garden motivation effects](#word-garden-motivation-effects-v5).
8. **Audio** — audio unlocks on the first user gesture anywhere in the app: one shared `AudioContext` is created/resumed and reused for the chime and applause, and `SpeechSynthesis` is primed (resumed, English voice discovered and selected, one silent utterance), so later pronunciation and feedback work on phones. The toolbar's manual audio button speaks the English word/morpheme (`SpeechSynthesis`, rate 0.85; `/` is read as "or"); the voice prefers en-GB, then en-US, then any English voice (falling back to the `en-GB` language hint). The **Auto-play word audio** switch appears for `en-zh` and `mixed` sessions and in the account menu; toggling it sends `PATCH /api/auth/settings { autoPlayAudio }` (only that field), so the preference follows the user across devices/reloads and leaves `defaultMode` untouched. When on, each newly displayed en-zh prompt (including en-zh questions inside a mixed round and root-group morphemes) is spoken once; zh-en/spelling are never auto-spoken and revisiting a question does not re-speak it. A **Background** switch in the quiz toolbar (and **Background sound** in the account menu) mutes the feedback sounds (success chime and combo applause); word audio is unaffected. It is a device preference stored in `localStorage`, along with the light/dark theme and the UI language. If speech synthesis or Web Audio is unavailable or blocked, the quiz, feedback and auto-advance keep working. See [First-gesture audio unlock and speech priming](#first-gesture-audio-unlock-and-speech-priming).
9. **Language** — the **EN / 中文** switch in the quiz toolbar changes every system label on the stage (round counter, instruction, toolbar, feedback already on screen, navigation, metrics, document title) live without leaving the question or re-answering; words/clues stay as stored. See [Language and default test mode](#language-and-default-test-mode-v4).

### Accounts, sessions and privacy

- `POST /api/auth/register` creates the account (username 3–32 chars, valid email, password 8–72 chars and ≤ 72 UTF-8 bytes), hashes the password with **bcrypt** (`bcryptjs`, cost 10) and signs the user in immediately. Emails are stored lower-case; username/email uniqueness and login are case-insensitive.
- `POST /api/auth/login` accepts `{ identifier, password }` where `identifier` is the username or email; wrong credentials always return the same `401 INVALID_CREDENTIALS` message.
- The session is an **HS256 JWT** in an **HttpOnly, SameSite=Lax** cookie (`Path=/`, `Max-Age` from `SESSION_TTL_HOURS`, `Secure` when enabled). The JWT carries `{ sub, sid }` and is only accepted while the matching `auth_sessions` row exists and has not expired. `POST /api/auth/logout` deletes that row and clears the cookie, so replaying the old cookie returns `401`. `POST /api/auth/change-password` keeps the current session and revokes the user's other sessions; the old password stops working.
- `GET /api/auth/me` restores the signed-in user, including `autoPlayAudio` and `defaultMode`. `PATCH /api/auth/settings` persists `autoPlayAudio` and/or `defaultMode` (at least one field; only the supplied field is written; strict validation; returns the full user). Any `401` on a user-owned request drops the client to the unauthenticated state. Password hashes never leave the server, and every user-owned record and setting is scoped to the authenticated user.
- Password hashing is bcrypt only (never plaintext). The client never stores credentials, progress or settings in browser storage; only device-level preferences are kept in `localStorage`: theme and background sound (`PreferencesContext`) and UI language (`ket-words:language`, `I18nContext`).

## API overview

The full reference — payloads, validation rules, error codes and examples — is [docs/API.md](docs/API.md). All responses are JSON and carry `Cache-Control: no-store`. Errors use one envelope:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Request validation failed.", "details": [ { "field": "email", "message": "Enter a valid email address." } ] } }
```

| Method & path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | — | Liveness + database ping (`200` or `503`) |
| `GET /api/libraries` | — | Library metadata (`3` libraries with group/entry counts) |
| `GET /api/libraries/:libraryId` | — | Library metadata + `groups` + `entries` in the app `Entry` shape |
| `POST /api/auth/register` | — | Create account, set session cookie (`201 { user }`) |
| `POST /api/auth/login` | — | Sign in with username/email + password |
| `POST /api/auth/logout` | cookie | Revoke current session, clear cookie |
| `GET /api/auth/me` | cookie | Current user (`{ id, username, email, autoPlayAudio, defaultMode, createdAt }`) |
| `PATCH /api/auth/settings` | cookie | Persist account settings: `autoPlayAudio` and/or `defaultMode` (`en-zh` \| `zh-en` \| `spelling` \| `mixed`); at least one field; returns the full user |
| `POST /api/auth/change-password` | cookie | Change password; revokes other sessions |
| `POST /api/answers` | cookie | Submit one answer (`entryId`, `mode`, `answer`, optional `sessionId`); server evaluates it and updates all progress atomically |
| `GET /api/progress` | cookie | Per-entry progress, summary counts, today, accuracy by mode, daily stats, recent completed sessions |
| `GET /api/mistakes` | cookie | Active mistakes with entry details and mistake counts |
| `POST /api/sessions` | cookie | Start a test (`scopeType`, `libraryId`/`groupId`, `mode`, `plannedCount`, optional `shuffle`); returns planned `entryIds` in question order (New → Learning → Learned for library/group scopes; shuffle reorders only within a tier) |
| `GET /api/sessions` | cookie | List the caller's sessions (`status=all|active|completed`, `limit=1..50`) |
| `POST /api/sessions/:id/complete` | cookie | Complete a session; final `correct`/`total` come from tracked answers |

Status codes used: `400` (`VALIDATION_ERROR`, `INVALID_JSON`, `INVALID_REQUEST`, `ENTRY_NOT_IN_SESSION`, `INVALID_CURRENT_PASSWORD`), `401` (`UNAUTHENTICATED`, `INVALID_CREDENTIALS`), `404` (`*_NOT_FOUND`), `409` (`USERNAME_TAKEN`, `EMAIL_TAKEN`, `ALREADY_ANSWERED`, `SESSION_NOT_ACTIVE`, `NO_MISTAKES`, `EMPTY_SCOPE`), `413 PAYLOAD_TOO_LARGE`, `500 INTERNAL_ERROR`, `503 DATABASE_UNAVAILABLE`. Unknown fields in request bodies are rejected.

`defaultMode` is returned in every User JSON (register, login, `GET /api/auth/me`, `PATCH /api/auth/settings`). It is an account-level default for the client's test launchers only; `POST /api/sessions` still requires an explicit `mode` for each test, and a per-test mode override never changes `defaultMode`. The settings endpoint accepts `autoPlayAudio` alone, `defaultMode` alone, or both, validates everything before writing (all-or-nothing), and writes only the supplied column(s).

For library and group scopes, `POST /api/sessions` returns `entryIds` ordered **New → Learning → Learned**; limited 10/20 tests fill more-prioritized tiers first, group `All` includes every entry in tier order, and `shuffle` only reorders entries inside a tier. Mistakes re-tests are not tiered. This changes no request fields, response shape, schema or session totals; the full rules and examples are in [docs/API.md → POST /api/sessions](docs/API.md#post-apisessions).

## Vocabulary data

The raw word lists live in [`KetRawWords/`](KetRawWords):

| Source file | Library | Groups | Entries |
|---|---|---:|---:|
| `KET核心词_Unit单词表.txt` | Unit Words | 30 | 1,486 |
| `KET核心词_话题单词表.txt` | Topic Words | 43 | 1,253 |
| `KET核心词_词根词缀.txt` | Roots & Affixes | 3 | 104 |

`pnpm data:build` parses these files into [`src/data/generated.ts`](src/data/generated.ts); do not edit that generated file by hand. `pnpm db:seed` copies it into MySQL and verifies the result. The frontend reads vocabulary only from `/api/libraries*`.

The parser handles the real quirks in the lists:

- Entries are kept distinct by **bank + group + spelling + occurrence**. For example, `miss` appears twice in Unit 17 with different meanings, and `turkey` appears in three topics as food, animal, and country. Each is a separate learnable entry with its own progress and id (`bank:group:slug[-n]`).
- Leading part-of-speech labels such as `n`, `v`, `adj`, `prep/adv`, and `n/v` become badges (`pos`); entries without a label (roots/affixes) have an empty `pos`.
- Accepted spelling variants are expanded into `variants`:
  - slashes: `advertisement/ad`, `bicycle/bike`, `maths/mathematics`
  - shared phrase endings: `get/keep fit` → `get fit`, `keep fit`; `classical/pop/rock music` → `classical music`, `pop music`, `rock music`
  - optional letters: `grand(d)ad`, `blond(e)`, `gram(me)`
  - comma-separated roots/affixes: `e-, ex-`
- Meanings shared by several entries form a group: synonyms are accepted as answers within the same library and never offered as wrong multiple-choice options.
- Punctuation and case are normalised for spelling; hyphens count as spaces and apostrophes are optional.

The vocabulary lists contain **no phonetics or example sentences**, so the app does not invent them. A spelling clue shows the Chinese meaning and a letter-shape hint instead, and pronunciation uses the browser's speech synthesis.

## Screenshots

> **v7 note — screenshots were not refreshed.** The v7 phase (t26–t29) also ran no Playwright/browser automation and made no changes under [`docs/screenshots/`](docs/screenshots/). The v7 changes — the one-line phone quiz toolbar with icon-only Settings/Exit, the FULL LIST En/中文 switches and swapped mobile row order, and the library header Quick Test button with its dedicated setup page — are therefore not shown. All captures below are still from the final **v5** browser runs (bundle `index-BEUU6Tsx.css` / `index-aHWnWiLm.js`).
>
> **v6 note — screenshots were not refreshed.** The v6 phase ran no Playwright/browser automation and made no changes under [`docs/screenshots/`](docs/screenshots/). All captures below are from the final **v5** browser runs (bundle `index-BEUU6Tsx.css` / `index-aHWnWiLm.js`), so they do not show the v6 changes: the progress-above/counter-below order, the collapsed phone Settings panel and compact phone quiz, or the sprouting garden stage. The v6 combo celebration keeps the same visual treatment as the v5 one shown here, now with the achieved count in the copy. Refresh the screenshots in a later browser-enabled phase.

All screenshots below are captures of the built production bundle (`pnpm build`) served by the backend against the isolated QA test database on 2026-12-21. The English dark-theme gallery uses the final QA browser-run artifacts; the Chinese views are final QA captures from the language-switch cases (plus a clean login capture from the same bundle), and the light-theme views were captured from the same bundle with the language switch and default-mode select visible. The v5 Word Garden captures, the refreshed Units library page and the Topics overview are from the final QA `GARDEN` / full E2E run against bundle `index-BEUU6Tsx.css` / `index-aHWnWiLm.js` (browser suite 67/67 runs, 1060/1060 checks). Additional captures are in [`docs/screenshots/`](docs/screenshots/).

| Meaning match | Correct feedback (auto-advances) | Wrong feedback (waits for OK / NEXT) |
|---|---|---|
| ![Meaning match](docs/screenshots/quiz-en-zh.png) | ![Correct feedback](docs/screenshots/quiz-feedback-correct.png) | ![Wrong feedback](docs/screenshots/quiz-feedback-wrong.png) |

| Spelling | Mistakes | Progress |
|---|---|---|
| ![Spelling](docs/screenshots/quiz-spelling.png) | ![Mistakes](docs/screenshots/mistakes.png) | ![Progress](docs/screenshots/progress.png) |

| Results | Unit 01 group page | Group test launcher (10 / 20 / All, default Meaning match) |
|---|---|---|
| ![Results](docs/screenshots/results.png) | ![Unit 01 group page](docs/screenshots/group-unit-01.png) | ![Prefixes group launcher with 10 / 20 / All](docs/screenshots/launcher-all.png) |

| Home (mobile 390×844) | Quiz (mobile) | Progress (mobile) |
|---|---|---|
| ![Mobile home](docs/screenshots/mobile-home.png) | ![Mobile quiz](docs/screenshots/mobile-quiz.png) | ![Mobile progress](docs/screenshots/mobile-progress.png) |

The v4 language-switch and default-mode captures (Chinese home, login, quiz, mistakes, progress, account menu and mobile home; the English account menu with the **Default test mode** select; Mixed challenge saved as the default) are embedded under [Language and default test mode](#language-and-default-test-mode-v4).

### Light theme

The same light palette with the v4 controls in place — language switch in the top bar and the account menu's default-mode select, slider switches and language buttons all use the light tokens.

| Home (light) | Progress with daily curve (light) | Wrong feedback in the floating card (light, spelling) |
|---|---|---|
| ![Home light](docs/screenshots/home-light.png) | ![Progress light](docs/screenshots/progress-light.png) | ![Wrong feedback light](docs/screenshots/quiz-feedback-wrong-light.png) |

| Test builder with Shuffle + default mode (light) | Login (light) | Account menu: language + default test mode (light) |
|---|---|---|
| ![Launcher light](docs/screenshots/launcher-light.png) | ![Login light](docs/screenshots/login-light.png) | ![Account menu in light theme](docs/screenshots/account-default-mode-light.png) |

| Mobile home (light) | Mobile quiz (light) | Mobile progress (light) |
|---|---|---|
| ![Mobile home light](docs/screenshots/mobile-home-light.png) | ![Mobile quiz light](docs/screenshots/mobile-quiz-light.png) | ![Mobile progress light](docs/screenshots/mobile-progress-light.png) |

More captures in [`docs/screenshots/`](docs/screenshots/): [register (light)](docs/screenshots/register-light.png), [Chinese mobile home](docs/screenshots/language-zh-mobile-home.png), [Chinese mistakes](docs/screenshots/language-zh-mistakes.png), [Chinese login](docs/screenshots/language-zh-login.png).

### Word Garden (v5) screenshots

Curated captures from the final QA `GARDEN-01`–`GARDEN-04` runs (copied byte-identically from `qa/artifacts/screenshots/garden-*`) plus the refreshed Units library page from the same final bundle. The library views use a search-filtered single group card so the garland, leaves, blossoms and full-bloom layers are easy to inspect; the full Topics overview (all 43 cards with garlands) is linked below.

| Dormant track (0% explored) | Partial garland (3 of 6 = 50%) | Complete loop, not yet full bloom (8 of 8 explored, 0 learned) |
|---|---|---|
| ![Dormant garland track at 0 percent](docs/screenshots/garden-dormant-0.png) | ![Partial explore garland at 50 percent](docs/screenshots/garden-partial-50.png) | ![Complete garland loop with no full-bloom layer](docs/screenshots/garden-complete-not-bloom.png) |

| Full bloom (dark) | Full bloom (light) | Full bloom (中文) |
|---|---|---|
| ![Full-bloom card in dark theme](docs/screenshots/garden-full-bloom-dark.png) | ![Full-bloom card in light theme](docs/screenshots/garden-full-bloom-light.png) | ![Full-bloom card in Chinese](docs/screenshots/garden-full-bloom-zh.png) |

| 10-combo celebration (desktop) | 10-combo celebration (mobile 390×844) | 10-combo celebration (中文, light, reduced motion) |
|---|---|---|
| ![10-combo celebration on desktop](docs/screenshots/garden-combo-10.png) | ![10-combo celebration on mobile](docs/screenshots/garden-combo-10-mobile.png) | ![10-combo celebration in Chinese, light theme, reduced motion](docs/screenshots/garden-combo-10-light-zh-reduced.png) |

Also: [Topics library overview — every group card with its garland](docs/screenshots/garden-topics-library.png) and the refreshed [Units library page](docs/screenshots/library-units.png).

## Project structure

```text
KetRawWords/                     Source word lists (UTF-8 text)
scripts/build-vocab.mjs          Parser/generator for src/data/generated.ts
src/                             React frontend (runtime reads only the API)
  App.tsx, main.tsx              HashRouter routes + first-gesture AudioUnlock + QuizRouteClass (html.quiz-route phone scrollbar fallback); I18nProvider → PreferencesProvider → AuthProvider at the root
  types.ts                       Entry/progress/session/mistake types
  i18n/
    en.ts, zh.ts                 Typed English / Chinese system-copy dictionaries + API error-code messages
    I18nContext.tsx              I18nProvider, useI18n(), device language (ket-words:language), html lang/title
  lib/
    api.ts                       Typed fetch client, ApiError, all endpoints
    quiz.ts, gloss.ts            Question building + answer/synonym helpers
    dailyChart.ts                Zero-filled 30-day series, axis/path helpers for the Progress chart
    garden.ts                    Word Garden rules: explored garland mapping, full-bloom/sprouting gating, every-10 combo milestones
    audio.ts, speech.ts          Shared gesture-unlocked AudioContext, chime + applause; SpeechSynthesis priming and English voice selection
    progress.ts, stats.ts, date.ts, modes.ts, banks.ts, vocab.ts, authForm.ts, redirect.ts
  context/
    AuthContext.tsx              Session restore via /api/auth/me, login/register/logout, updateAutoPlayAudio/updateDefaultMode
    PreferencesContext.tsx       Device-level theme + background-sound preferences (localStorage)
    AuthedApp.tsx                Loads libraries, vocabulary, progress, mistakes; loading/error states
    VocabContext.tsx             API-loaded vocabulary store
    ProgressContext.tsx          Server-backed progress + mistakes snapshot
  components/                    Layout, RouteGuards, TestLauncher, AccountMenu, LanguageToggle, ThemeToggle,
                                 ToggleSwitch, DailyProgressChart, GardenGarland, AudioButton, AudioUnlock, AppStateScreen, SessionList, …
  pages/                         Login, Register, Home, Bank, Group, QuickTest (v7 setup page), Quiz, Mistakes, Progress
  data/generated.ts              Generated dataset (seed + tests only; not imported at runtime)
  styles.css                     Qwerty dark/light tokens + all component/page styles
server/
  src/
    index.ts, app.ts             Entry point + Express app (API, static dist, SPA fallback)
    config.ts                    .env loading + validation
    routes/                      health, libraries, auth, answers, progress, mistakes, sessions (New → Learning → Learned selection)
    auth/                        bcrypt password helpers; JWT + auth_sessions middleware
    answers/evaluate.ts          Server-side en-zh / zh-en / spelling evaluation
    db/                          pool, migrate, seed, generated-vocab parser, values
    http/                        ApiError envelope, error handler, validation helpers
    sessions/view.ts             Session row -> API shape
    users.ts, types.ts, data/library-meta.ts
  migrations/001_initial_schema.sql   Base schema (12 tables)
  migrations/002_default_mode.sql     users.default_mode + chk_users_default_mode (self-idempotent)
  API.md                         Backend contract (mirrored in docs/API.md)
  dist/                          Compiled server output (gitignored)
docs/
  API.md                         Full API contract + migration runbook (same as server/API.md)
  DESIGN.md                      Design decisions (v7), architecture, priority selection, quiz/mobile/audio rules, Word Garden, FULL LIST visibility, quick-test setup, accessibility, QA
  screenshots/                   Final v5 captures (English, 中文, default mode, Word Garden, light/dark); not refreshed for v6 or v7
qa/                              Independent QA harness, API tests, browser E2E, reports, artifacts
  frontend/                      v7 Vitest/jsdom + source/CSS static suite for the mobile toolbar, FULL LIST controls and Quick Test page (no browser)
  qa.cmd, README.md              Commands + safety rules; reports/ and artifacts/
```

## Testing

### Frontend unit/component tests and builds

```bash
pnpm typecheck          # frontend TypeScript checks
pnpm test               # Vitest: 13 files / 149 tests
pnpm typecheck:server   # backend TypeScript checks
pnpm build              # tsc -b + vite build
pnpm build:server       # tsc -p tsconfig.server.json
```

The 149 Vitest tests (13 files) cover the generated dataset (counts, unique ids, groups, variants), the quiz engine (normalisation, distractors, synonym safety, question building), progress/statistics helpers, the 30-day daily-chart helpers, the typed API client (including `updateSettings` payloads and `defaultMode` normalisation), the shared Web Audio context (chime, applause, first-gesture unlock), the auth-first rendered app with a mocked API (login/register, API-backed quiz round + session completion, PREVIOUS/NEXT gating and read-only revisit, correct auto-advance, wrong hold/OK, Combo, audio switch, mistakes, all counts, no day-streak copy, floating correct/wrong feedback without a reserved slot or prompt meta, Shuffle switches and `shuffle=0`, dark/light persistence, the background-sound chime mute, and the daily progress chart), the v4 additions (`src/i18n/i18n.test.tsx` — English default, live switching and persistence, live re-translation of validation and server errors, error-code mapping, dictionary key-shape coverage; `src/accountDefaultMode.test.tsx` — `en-zh` for new accounts, legacy-missing fallback, all four modes across topbar/library/group/Mistakes launchers, live PATCH + launcher update + per-test override, reload and logout/login persistence, failed-PATCH revert, 401 expiry, disabled-while-saving), the **v5 Word Garden additions** (`src/lib/garden.test.ts` — explored mapping via `getCollectionStats`/`seen > 0` at 0% / partial / 100%, one-decimal rounding, empty and capped counts, full-bloom gating including 100%-explored-not-learned; `src/lib/audio.test.ts` — synthesized applause noise layers, sparkle fallback and graceful failure; `src/App.test.tsx` — garland/bloom on the Units library with aria and a live 中文 switch and silence with Background off), and the **v6 additions**: `src/lib/garden.test.ts` now also covers `isSprouting` (all explored, not all learned) and every-10 milestones (10/20/30/40/50, duplicate suppression, reset on a wrong answer); `src/lib/audio.test.ts` (8 tests — shared-context reuse, closed-context recreation, suspended-context resume, `unlockAudio`, fallbacks) and `src/lib/speech.test.ts` (5 tests — voice priority en-GB → en-US → any English, silent priming, idempotence, rate 0.85, failures); `src/styles.test.ts` (hover/active media rules, mobile settings collapse, compact spacing, hidden scrollbars, sprouting theme/reduced-motion CSS); and `src/App.test.tsx` (fresh options and cleared focus per question, progress-above-prompt / counter-below-answers DOM order, accessible Settings toggle and control placement, 10 and 20 milestones plus a new streak after a wrong answer, 1600 ms hold band, first-gesture audio/speech unlock, sprouting stage and no sprouts on full bloom). The **v7 additions** cover the phone toolbar CSS cascade and semantics (one line, icon-only Settings/Exit with accessible names/titles, absolute settings panel, hidden scrollbar via `:has` and `html.quiz-route`, route-class cleanup), the FULL LIST En/中文 switches (independent defaults, `aria-pressed`, keyboard operation, per-entry reveal/re-hide, global reset, audio hidden with English, POS kept with Chinese hidden, search/filter retention and the ≤700 px row order), and the Quick Test header button plus dedicated setup page (no inline library launcher, 10/20 only, mode/count/Shuffle → Start link, back and library-returning Exit, group-page `All` unchanged). Tests use a mocked API; no database or server is needed.

### Independent QA suite (`qa/`)

The QA suite is owned by QA and self-contained; it tests the **real** backend and MySQL against an isolated database and never touches `ket_words`, `.env`, ports 3001/3002 or the user's Vite server on 5173. Full details: [qa/README.md](qa/README.md) and [qa/e2e/README.md](qa/e2e/README.md).

One-time setup:

```powershell
Copy-Item qa\.env.test.example qa\.env.test   # set QA_DB_PASSWORD (local MySQL password)
pnpm --dir qa install                         # playwright-core for the browser suite (system Chrome is used)
```

On this Windows machine `node` is not always on the default shell PATH; `qa\qa.cmd` finds it automatically. From the repository root:

| Command | What it does |
|---|---|
| `.\qa\qa.cmd harness` | Isolation guard checks; drop/recreate `ket_words_test`; run `db:migrate` + `db:seed` twice (idempotency); verify counts; start the backend on `127.0.0.1:3101`; smoke-test health, libraries and all 2,843 entries against `generated.ts`; stop the backend; prove `ket_words` and port 5173 unchanged |
| `.\qa\qa.cmd plan` | Validate the requirements matrix / acceptance-test plan / case-id consistency (currently **16/16 requirements R1–R16, 97 detailed cases, and 26 edge cases E01–E26**; PLAN CHECK PASS) |
| `pnpm exec vitest run --config qa/frontend/vitest.config.ts` | Independent QA frontend suite added in v7: **2 files / 20 tests** (5 jsdom + 15 source/CSS static) covering UI-14–UI-16 without a browser; run from the repository root |
| `.\qa\qa.cmd guards` | Self-test the QA safety guards (test DB name, ports, env targeting) |
| `.\qa\qa.cmd db-reset` | Drop/recreate + migrate + seed + counts for `ket_words_test` (`--reseed` keeps the DB and only re-runs migrate + seed) |
| `.\qa\qa.cmd smoke` | Smoke-test an already running QA backend on 3101 |
| `.\qa\qa.cmd start-backend` | Start a QA backend on 3101 (until Ctrl+C) |
| `.\qa\qa.cmd api-tests` | API/DB acceptance suite: resets the test DB, starts the backend on 3101, runs **55 `node:test` tests (11 files)** — v6 adds four `[COUNT-08]` priority-selection tests in `qa/tests/priority.test.mjs` (group `All` tier order and within-tier shuffle; group 10/20 fill; library 10/20 fill and identical selection at a tier boundary; mistakes unchanged); v4's DATA-09, AUTH-13 and AUTH-14 and all earlier data/auth/evaluation/session checks remain — stops the backend, confirms `ket_words` unchanged. v7 is frontend-only and did **not** re-run this suite |
| `.\qa\qa.cmd e2e` | Browser/visual suite: requires a fresh `pnpm build` (and `pnpm --dir qa install` once); auto-starts/stops the QA backend on 3101, runs 46 cases → 67 runs at 1440×960 and 390×844 in headless system Chrome (v4 adds UI-09–UI-12; v5 adds GARDEN-01–GARDEN-04 — 6 runs / 149 checks / 30 screenshots), captures screenshots under `qa/artifacts/screenshots/`. **Last executed in v5 (t18).** The v6 phase (t22–t25) deliberately did **not** run this suite or refresh screenshots; v6 cases UI-13, COMBO-02, AUDIO-07 and GARDEN-05 are covered without a browser instead. The v7 phase (t26–t29) likewise ran no browser automation and added UI-14–UI-16, covered by Vitest/jsdom and static checks only |

QA uses `qa/.env.test` (gitignored; copy from `qa/.env.test.example`, set `QA_DB_PASSWORD`) and only accepts database names matching `ket_words_test*` and ports 3100–3199. Flags go directly after the command (e.g. `.\qa\qa.cmd e2e --filter NAV`).

### Verification evidence — v5 browser runs (2026-12-21)

These are the final **v5** results, retained for history (they describe the v5 code and bundle). Neither v6 nor v7 reran the browser suite or refreshed these screenshots; their no-browser evidence follows below.

| Suite | Result | Report / artifacts |
|---|---|---|
| Frontend Vitest | **11 files / 115 tests passed** (`pnpm test`; includes `garden.test.ts` 11, `audio.test.ts` +3 and `App.test.tsx` +3) | run `pnpm test`; [src/lib/garden.test.ts](src/lib/garden.test.ts) |
| Type checks + builds | Final v5 gates: `pnpm typecheck`, `pnpm test`, `pnpm build` all exit 0 — 2,290 modules, bundle `index-BEUU6Tsx.css` (82.60 kB) / `index-aHWnWiLm.js` (391.70 kB), the same hashed build QA and review tested. Earlier v4 also ran `pnpm typecheck:server` and `pnpm build:server` exit 0; server code is unchanged by v5 | — |
| QA harness (`qa.cmd harness`, t14 final; unchanged by v5) | 28/28 guard assertions; migrate + seed idempotent with both migrations (`001_initial_schema`, `002_default_mode`); 8/8 smoke checks; counts 3 libraries / 76 groups (30/43/3) / 2,843 entries (1486/1253/104); `ket_words` unchanged; port 5173 untouched | [qa/reports/v4-language-default-mode.md](qa/reports/v4-language-default-mode.md), `qa/artifacts/harness-summary-t14.json` |
| QA traceability (`qa.cmd plan`, t18 final) | **13/13 requirements (R1–R13)** in matrix and plan; **89 detailed cases** agree; **23 edge cases (E01–E23)** mapped; R13 has four cases (GARDEN-01–GARDEN-04); PLAN CHECK PASS | [qa/traceability/requirements-matrix.md](qa/traceability/requirements-matrix.md), [qa/traceability/acceptance-test-plan.md](qa/traceability/acceptance-test-plan.md) |
| QA API/DB acceptance (`qa.cmd api-tests`, t18 final) | **51/51 tests passed, 0 backend defects** (suite unchanged by v5; 10 files). v4 coverage remains: DATA-09 (migration 002 column/default/CHECK, DB rejects wrong case/space/unknown values, hand re-run ×2 and migrate again no-op, 001→002 upgrade backfills existing accounts to `en-zh` without touching other columns, in a separate `ket_words_test_upgrade002` DB then dropped), AUTH-13 (6-key User JSON incl. `defaultMode: "en-zh"` in register/me/login/DB), AUTH-14 (all four modes, both fields, partial update preserves the other setting, 22 invalid + 4 non-object bodies rejected atomically, persistence across logins, 401, per-user isolation incl. identity-spoofing fields); all earlier data/counts/FKs, auth/logout revocation, evaluation, LEARNED/mistakes, sessions, progress, auto-play, shuffle and no-day-streak checks remain; `ket_words` unchanged | [qa/reports/word-garden.md](qa/reports/word-garden.md), [qa/reports/api.md](qa/reports/api.md) |
| QA browser/visual acceptance (`qa.cmd e2e`, t18 final) | **46 cases → 67/67 runs passed, 1060/1060 checks (0 failed), 150 screenshots, 0 product defects, 0 unexpected console/page/API errors** at 1440×960 and 390×844 in headless system Chrome against the built bundle on 3101 — all thirteen requirements **R1–R13**. v5 adds **GARDEN-01–GARDEN-04** (6 runs, 149 checks, 30 screenshots): garland 0% / partial / 100% mapping, full-bloom gating (only `topic-30` blooms; 100%-explored-not-learned groups do not), EN/中文, dark/light, reduced motion, aria and no overflow; 10-combo trigger only at the 10th consecutive correct answer, once per round, 1600 ms hold (~1592 ms measured), NEXT hit-test/no layout shift, no retrigger on revisit/language switch; NEXT during the hold and OK after a wrong answer; sound on/off follows Background sound and persists; reduced-motion static ribbon/petals, 中文 copy/aria, light palette and auto-advance to results. The 61 pre-existing v4 runs (including UI-09–UI-12 and the fixed D1 topbar-overflow regression) were re-run unchanged. `ket_words` unchanged | [qa/reports/word-garden.md](qa/reports/word-garden.md), [qa/reports/e2e.md](qa/reports/e2e.md) (v5 addendum), `qa/artifacts/e2e-summary-t18-final.json`, `qa/artifacts/screenshots/` |
| Independent review (t19) | **PASS** — design/UX/accessibility/code review of t17 with the t18 QA evidence; 0 blocker/high findings; **3 low non-blocking advisories** listed under [Known limitations](#known-limitations). No product or QA edits and no commits by the reviewer; documentation integration t20 also edits only README/docs/screenshots | [qa/reports/word-garden.md](qa/reports/word-garden.md), this README |

Earlier v3/v4 regressions (floating feedback, Shuffle, light theme, daily chart, Background sound, language switch, default test mode) were re-run unchanged in the final v5 browser suite. **That v5 run remains the last browser-executed evidence; v6 did not rerun it.** The **Today's goal / dailyGoal** removal and the compact floating quiz feedback follow-up remain covered by the v5 suite. The QA suite found **no unresolved product defects in v5** (`t18` verdict PASS; `t19` review PASS with three low advisories, below). The one v4 layout defect (D1, signed-in topbar overflow at 921–1159 px) was fixed and re-verified; the non-blocking PAD SPACE nuance (direct SQL only, rejected by the API) is documented in [docs/API.md](docs/API.md#database-migrations-and-runbook) and below. QA-side v5 notes (not product defects): the full-bloom card intentionally clips its decorative layers (QA checks each label instead), the global reduced-motion rule computes as `1e-05s` rather than `0s`, and the celebration title colour settles ~100 ms after a theme flip (final light `rgb(120, 53, 15)` verified).

### Verification evidence (2026-12-22, v6 no-browser phase)

| Suite | Result | Report / artifacts |
|---|---|---|
| Frontend Vitest | **13 files / 142 tests passed** (`pnpm test`; also re-run by the t24 reviewer) — adds `src/lib/speech.test.ts`, `src/styles.test.ts` and the v6 `audio.test.ts`/`garden.test.ts`/`App.test.tsx` cases | [qa/reports/t23-priority-quiz.md](qa/reports/t23-priority-quiz.md) |
| Type checks + builds | t21/t22/t23/t24: `pnpm typecheck`, `pnpm typecheck:server`, `pnpm build`, `pnpm build:server` all exit 0. Current v6 build: **2,291 modules**, `index-De02xQ-I.css` (87.11 kB) / `index-6aBPAK_U.js` (395.07 kB) — the same bundle hashes QA and the reviewer tested | [qa/artifacts/t23-build-final.txt](qa/artifacts/t23-build-final.txt) |
| QA API/DB acceptance (`qa/tests`, t23) | **11 files / 55 tests passed, 0 backend defects**; new `qa/tests/priority.test.mjs` (4 `[COUNT-08]` tests) covers group `All` tier order, group 10/20 fill, library 10/20 fill with identical selection at a tier boundary, within-tier-only shuffle, zero-seen = New and unchanged mistakes re-tests. `ket_words` unchanged; `ket_words_test` reset clean (3 libraries / 76 groups / 2,843 entries) | [qa/tests/priority.test.mjs](qa/tests/priority.test.mjs), [qa/reports/t23-priority-quiz.md](qa/reports/t23-priority-quiz.md), `qa/artifacts/t23-api-tests-final.txt` |
| QA traceability | **15/15 requirements (R1–R15), 94 detailed cases, E01–E25; PLAN CHECK PASS**; QA safety guards 28 checks PASS. R14 = priority selection (COUNT-08); R15 = quiz UX refinements (UI-13, COMBO-02, AUDIO-07, GARDEN-05) | [qa/traceability/requirements-matrix.md](qa/traceability/requirements-matrix.md), [qa/traceability/acceptance-test-plan.md](qa/traceability/acceptance-test-plan.md), `qa/artifacts/t23-plan-final.txt` |
| QA no-browser policy (t23) | No Playwright/Chromium/headless/e2e run; no browser executable launched; 150 files in `qa/artifacts/screenshots` byte-identical to the phase baseline; no e2e log modified; before the docs integration, `git diff`/`git status` showed no README/docs/screenshot changes; no t23 log mentions a browser tool | [qa/reports/t23-priority-quiz.md](qa/reports/t23-priority-quiz.md) §6, `qa/artifacts/t23-static-checks-final.txt` |
| Independent review (t24) | **PASS** — source review plus independent `pnpm test` (142), `pnpm typecheck`, `pnpm typecheck:server`, `pnpm build`, `check-plan` and `check-guards`. **0 blocker / high / medium findings; 4 low non-blocking advisories** (real-device verification; docs + screenshots behind code; test-depth; minor robustness nits) — listed under [Known limitations](#known-limitations) | this README; [qa/reports/t23-priority-quiz.md](qa/reports/t23-priority-quiz.md) |
| Docs integration (t25) | This update edits only [`README.md`](README.md) and [`docs/DESIGN.md`](docs/DESIGN.md); no screenshots, product source, server code or QA files were changed; no browser automation was run | this README; [docs/DESIGN.md](docs/DESIGN.md) |

The QA suite found **no unresolved product defects in v6**: t23 reported PASS with 0 product defects, and t24's independent review returned PASS with 0 blocker/high/medium findings. The remaining v6 items are verification gaps and low-severity advisories under the no-Playwright constraint, not detected defects: real mobile layout, iOS Safari / Android Chrome audio and speech, touch hover, exact end-to-end timing, 30+ combo, and the sprouting visual still need a real browser/device pass; v6 screenshots were not refreshed; and a few source comments/test titles still describe the v5 once-per-round combo. See [Known limitations](#known-limitations).

### Verification evidence (2026-12-22, v7 no-browser phase)

| Suite | Result | Report / artifacts |
|---|---|---|
| Frontend Vitest | **13 files / 149 tests passed** in the final run (up from 142 in v6; `src/App.test.tsx` 40, `src/styles.test.ts` 12) — adds the v7 phone-toolbar, FULL LIST visibility/reveal and Quick Test cases. One first run failed once on the unchanged i18n document-title timing test (148/149); the file passed 5/5 isolated reruns and the full suite then passed 149/149 twice | [qa/reports/t26-mobile-full-list-quick-test.md](qa/reports/t26-mobile-full-list-quick-test.md), `qa/artifacts/logs/t27-vitest-final.log` |
| Independent QA frontend suite (`qa/frontend`, t27) | **2 files / 20 tests passed** — 5 jsdom UI checks (keyboard Enter/Space on Settings, DOM order, route-class cleanup, FULL LIST reveal/re-hide/search/filter, Quick Test routing/start/exit) + 15 source/CSS static checks for UI-14–UI-16; **no browser** | [qa/frontend/t26-ui.test.tsx](qa/frontend/t26-ui.test.tsx), [qa/frontend/t26-static.test.ts](qa/frontend/t26-static.test.ts), `qa/artifacts/logs/t27-qa-frontend-final.log` |
| Type checks + builds | t27: `pnpm typecheck` and `pnpm build` exit 0 — **2,292 modules**, `dist/assets/index-BL76Lkin.css` 90.24 kB, `index-DnFTfjYY.js` 400.66 kB; t28 re-ran both independently with the same result. The backend suite was not part of the v7 gate (frontend-only, no server/API changes) | `qa/artifacts/logs/t27-typecheck-final.log`, `qa/artifacts/logs/t27-build-final.log` |
| QA traceability + guards | **16/16 requirements (R1–R16), 97 detailed cases, E01–E26; PLAN CHECK PASS**; QA safety guards **28 checks PASS**. R16 = v7 mobile toolbar/FULL LIST/Quick Test (UI-14, UI-15, UI-16; edge case E26) | [qa/traceability/requirements-matrix.md](qa/traceability/requirements-matrix.md), [qa/traceability/acceptance-test-plan.md](qa/traceability/acceptance-test-plan.md), `qa/artifacts/logs/t27-plan-final.log` |
| QA DB reset (t27) | `ket_words_test` recreated/migrated/seeded: 3 libraries / 76 groups / 2,843 entries; `ket_words` unchanged (12 tables before/after); no QA port left listening on 3101/5174 and the user-owned Vite server on 5173 untouched. The API suite was not re-run because t26 is frontend-only | `qa/artifacts/logs/t27-db-reset.log` |
| QA no-browser policy (t27) | No Playwright/Chromium/Puppeteer/e2e run; no browser executable launched; no screenshot or docs update. `docs/screenshots/` and `qa/artifacts/screenshots/` latest mtimes remain 2026-12-21 23:58; no e2e log modified; the QA frontend suite and product diff contain no browser-automation imports (only an explanatory comment in `qa/frontend/vitest.config.ts`) | [qa/reports/t26-mobile-full-list-quick-test.md](qa/reports/t26-mobile-full-list-quick-test.md) §8, `qa/artifacts/logs/t27-compliance.txt` |
| Independent review (t28) | **PASS (round 1)** — reviewed the t26 diff and t27 evidence; independently re-ran `pnpm test` (149), `qa/frontend` (20), `pnpm typecheck`, `pnpm build`, `check-plan` (16/16, 97 cases) and `check-guards` (28). **0 blocker / high findings**; **1 medium advisory (A1, accessibility, follow-up recommended)** and **3 low advisories (A2–A4)** — listed under [Known limitations](#known-limitations) | this README; [qa/reports/t26-mobile-full-list-quick-test.md](qa/reports/t26-mobile-full-list-quick-test.md) |
| Docs integration (t29) | This update edits only [`README.md`](README.md) and [`docs/DESIGN.md`](docs/DESIGN.md); no screenshots, product source, server code or QA files were changed and no browser automation was run | this README; [docs/DESIGN.md](docs/DESIGN.md) |

The QA suite found **no unresolved product defects in v7**: t27 reported PASS with 0 product defects, and t28's independent review returned PASS with 0 blocker/high findings. The remaining v7 items are verification gaps and non-blocking advisories under the no-Playwright constraint, not detected defects: real rendering/tap-target/scrollbar/overlay behavior on phones, real assistive-technology announcements, browser history around `/quick-test/:bank`, and the A1 medium accessibility advisory (per-row reveal/hide accessible names and revealed-content exposure) — all listed under [Known limitations](#known-limitations).

**User acceptance (2026-12-22):** the project owner tested the v7 build on their phone and reported it good. This is direct user acceptance of the phone experience; it does not replace the recorded automated-verification gaps or the A1 accessibility follow-up, which remain documented below.

## Deployment notes

- Build the frontend (`pnpm build`) and backend (`pnpm build:server`), then run `pnpm start` on a host with MySQL. The server serves `dist/` and `/api` from one origin, so no CORS setup is needed. Set production values: `NODE_ENV=production`, a strong unique `JWT_SECRET`, `DB_*` credentials (ideally a least-privilege MySQL user on the seeded database), `COOKIE_SECURE=true`, and terminate HTTPS at a reverse proxy in front of the server.
- Run `pnpm db:migrate` (and `pnpm db:seed` for a new database) against the production database before starting. On an existing v2/v3 database with only migration 001, `pnpm db:migrate` applies `002_default_mode.sql` in place (existing accounts become `en-zh`; no reset or reseed); the new server code expects that column, so migrate before serving traffic. Rollback and verification queries are in [docs/API.md → Database migrations and runbook](docs/API.md#database-migrations-and-runbook).
- `dist/`, `server/dist/` and `.env` are gitignored and must not be committed. A static host alone (e.g. GitHub Pages) is no longer sufficient: the app needs the Express API and MySQL. Hash routing means the frontend works under any path prefix, and the server also has an SPA fallback for extension-less GET routes.
- Do not expose MySQL publicly; only the Express server port needs to be reachable.

## Known limitations

- **Browser speech and audio only.** Pronunciation uses `SpeechSynthesis` (voice availability/quality varies by OS and browser; en-GB is preferred, then en-US, then any English voice), and the success chime and combo applause share one Web Audio `AudioContext`; no recorded audio assets exist. v6 creates/resumes the shared context and primes speech on the first user gesture, but a real iOS Safari / Android Chrome pass is still required to confirm first-gesture unlock and subsequent chime/applause from async answer flows plus manual/auto-play pronunciation (silent prime, voice discovery, permissions). Unsupported environments degrade gracefully (manual button disabled, no chime, quiz still works; the applause falls back to sparkle notes when noise/filter nodes are unavailable). Auto-play covers en-zh (and en-zh questions in mixed); zh-en/spelling never auto-speak. The **Background** switch mutes feedback sounds only (the success chime and the combo applause) — it never mutes word pronunciation. Theme, background-sound and UI-language preferences are device-level (`localStorage`), not synced to the account; auto-play and the default test mode are the server-persisted account settings.
- **Word Garden review advisories (low, non-blocking, t19; v5 observations).** (R1) In the light theme, the 11 px meta labels on a full-bloom card measure about **4.16–4.27:1** against their background, just under WCAG AA 4.5:1; the labels remain legible and the dark theme is unaffected. (R2) At **390×844**, the v5 10-combo ribbon overlapped the wrapped quiz toolbar's lower-right **Exit** corner by about 19 px during the 1.6 s hold; the overlay is click-through, the Exit label stays unobscured and the control works. R2 was **not** re-measured in v6 (no browser was run), and R1/R3 were not re-checked in a browser. (R3) The i18n key `groupProgressAria` is unused (the horizontal learned bar it labelled was replaced by the garland) and remains in `src/i18n/en.ts` and `src/i18n/zh.ts`. None of these blocks acceptance; the t20 documentation integration intentionally made no product changes.
- **v6 residual user-device verification (t24 review, low non-blocking).** No browser automation ran in v6, so these are covered only by source review, jsdom tests and CSS static assertions and still need a real browser/device pass: (1) **mobile layout** — Settings collapse and compact quiz at 390×844 (plus 320/360), the hidden-but-scrollable quiz scrollbar, and the 920/921 px breakpoint; (2) **real iOS Safari / Android Chrome** — first-gesture `AudioContext` resume followed by chime/applause from async answer flows, and SpeechSynthesis silent prime followed by auto-play/manual pronunciation (voice availability, permission, async behavior); (3) **touch hover/pressed behavior** (no sticky option styling across questions) and the **reduced-motion combo presentation** (the v5 browser case was not re-run); (4) the **exact 1600 ms hold** measured end-to-end on a device (the jsdom test asserts a 1500–4000 ms band) and a **30+ combo** (helper-tested only); (5) a **visual pass on the sprouting stage** in both themes and EN/中文. Minor robustness nits (A4): `AudioUnlock` removes its listeners after the first gesture even if unlock failed, so a later gesture cannot retry; an auto-play save error lives inside the collapsible settings panel and is hidden if the panel is closed; a few source comments/test titles still say "first 10-answer combo / once per round". These are verification gaps under the no-Playwright constraint, not detected product defects; none blocks acceptance.
- **v7 residual real-device verification and accessibility advisories (t28 review, non-blocking).** No browser automation ran in v7. The owner's phone test on 2026-12-22 confirmed the overall v7 experience; these edge-case checks remain unautomated and, where not individually exercised, still need targeted phone/browser/AT verification: (1) **toolbar on narrow phones (320–390 px)** — scope and mode labels truncate cleanly with an ellipsis, with no horizontal overflow or unintended wrapping of the topbar/toolbar, and the icon-only Settings and Exit targets remain comfortably tappable (also with long localized mode names such as 中文 “混合练习”); Settings is at least 36 px wide (`min-width: 36px` with 8 px padding around a 16 px icon, about 36×34; only Exit has `min-height: 36px`); (2) **Settings panel overlay** — opening it shows every secondary control above the quiz content in both themes without clipping, hidden behind other layers or blocking answers/NEXT (panel `z-index: 40`, below the mobile nav 60, account panel 80, feedback 90 and combo celebration 96); (3) **scrollbar suppression** — the page scrollbar/indicator is actually hidden in mobile Safari and Chrome (both the `:has` path and the `html.quiz-route` fallback), while scrolling on a short viewport still reaches PREVIOUS/NEXT and the answer area; (4) **mobile FULL LIST row swap at ≤700 px** — `[word + audio] [gloss]` on row 1 and `[status + streak]` on row 2 look coherent with long words/clues and reveal buttons, the right-aligned gloss is legible, and nothing overflows at 320–390 px; (5) **focus visibility and screen-reader announcements** with a real keyboard/VoiceOver/TalkBack, including focus rings on the visibility/reveal controls and the effect of `aria-pressed` changes; (6) **browser Back/forward navigation** around `/quick-test/:bank` and the started quiz, plus the library-header Quick Test button layout on mobile and desktop.
  - **A1 (medium, accessibility, follow-up recommended).** Per-row reveal buttons are named "Reveal English" / "Reveal Chinese" / "显示该词条英文" / "显示该词条中文" while their visible label is "Show English" / "Show Chinese" / "显示英文" / "显示中文" (a WCAG 2.5.3 label-in-name gap), and after revealing, the term/clue button's `aria-label` "Hide English" / "Hide Chinese" replaces the revealed term/clue in the accessible name, so screen readers may not announce the revealed content (root entries have no audio-button label as an alternative). Recommended follow-up: include the visible label in the accessible name (e.g. "Show English") and expose the revealed content (e.g. "Hide English: <term>" or a separate hide control); keyboard behavior is unaffected.
  - **A2–A4 (low).** The global En/中文 toggles combine a state-dependent label ("Hide English" ↔ "Show English") with `aria-pressed` (APG prefers a stable label plus pressed state); the QA report's "≥36×36 px" target wording is slightly overstated for Settings (at least 36 px wide, about 36×34; only Exit has `min-height: 36px`); and the six real-device checks above remain unautomated. These are non-blocking — t28 returned **PASS with 0 blocker/high findings**; the t29 docs integration made no product changes.
- **Language coverage.** The EN / 中文 switch translates the interface, validation, feedback, aria labels, titles, error-code messages and the three library titles/descriptions. Vocabulary terms/clues, group titles (plus optional `titleZh`) and other API learning data stay exactly as stored in the dataset. The language is a per-browser preference, so signing in on a new browser starts in English until switched; it is not stored on the account.
- **Default test mode is a launcher default, not a saved per-test choice.** A mode picked in a launcher overrides the account default only for that mounted launcher (the test itself always sends its explicit mode) and is forgotten on reload; the account default changes only through the account-menu select. There is no dedicated settings page.
- **Public registration.** Anyone who can reach the server can create an account. There is no email verification, password-reset flow, account deletion, admin UI, or profile editing (username/email are fixed; password change is API-only, and the auto-play switch and default test mode select are the only editable server-side settings in the UI). There is no login rate limiting or lockout — put a rate-limiting proxy in front of a public deployment.
- **No day streak / no daily requirement.** Day-streak tracking and daily goals were removed from the UI, API and schema. Daily boundaries are UTC, so "today" can roll over at an unexpected local hour. There is no practice-day or daily-practice gate.
- **Accounts and sessions are single-server.** Sessions live in MySQL (`auth_sessions`); logging out revokes immediately, and changing the password keeps the current session but revokes the others. There are no refresh tokens, "remember me" options, or cross-origin/CORS support (the client assumes same-origin `/api`).
- **Progress management.** There is no reset-progress, per-library reset, or export/import. The new Daily progress chart shows the last 30 days of the user's answered/correct totals (from `dailyStats`, across all libraries); there is no longer-range or per-library historical chart. Mistakes re-tests cover all active mistakes (optionally by library via the API), and completed tests are shown as recent sessions (latest 20).
- **Selection is not spaced repetition.** Library/group sessions are tiered **New → Learning → Learned**: 10/20 fill New first, then Learning, then Learned (group `All` includes every entry in tier order), and entries within a tier are picked at random; there is no due-date scheduling. Shuffle defaults to On in the UI, so question order is randomized within tiers for normal tests; the API keeps `shuffle` off by default for deterministic callers. The prior v5 unlearned/learned split is superseded by the v6 three-tier order, covered by API/DB tests.
- **Content.** No phonetics or example sentences are invented; the supplied lists contain none. The dataset counts are pinned by the seed verification. Answers for en-zh compare glosses/clues and same-library synonym entries; a hand-typed alternative Chinese wording not present in the dataset is not accepted.
- **DB default-mode nuance.** `users.default_mode` uses `utf8mb4_bin` with a case-sensitive `chk_users_default_mode` CHECK, so MySQL itself rejects wrong case, unknown modes and `NULL`. Because `utf8mb4_bin` is a PAD SPACE collation, a hand-written SQL statement can still store a trailing-space value such as `'zh-en '`; the API rejects surrounding whitespace and the client normalises any legacy/invalid value to `en-zh`, so no application path can store one.
- **QA tooling on Windows.** `qa\qa.cmd` is a Windows batch launcher (the Node scripts themselves are portable when `node` is on PATH); the browser suite uses the system Chrome and `playwright-core`, not bundled browsers. QA screenshots/artifacts under `qa/artifacts/` are generated, and `.qa/` design previews are reference material only — neither is a runtime dependency. **The v6 and v7 phases (t22–t25 and t26–t29) used no Playwright/browser automation and updated no QA or docs screenshots**: the docs captures remain final v5 images, and the browser suite (last run v5: 46 cases → 67 runs / 1060 checks) is available for a later browser-enabled phase. v7 adds the QA-owned `qa/frontend/` Vitest/jsdom + source/CSS static suite (2 files / 20 tests) and the report [qa/reports/t26-mobile-full-list-quick-test.md](qa/reports/t26-mobile-full-list-quick-test.md).
- **v6/v7 screenshots not refreshed.** The captures in [`docs/screenshots/`](docs/screenshots/) predate the v6 quiz layout (progress above prompt, counter below answers), the collapsed phone Settings panel and compact phone quiz, the sprouting stage, and the v7 changes: the one-line phone toolbar with icon-only Settings/Exit, the FULL LIST En/中文 switches with per-entry reveal and swapped mobile row order, and the library header Quick Test button with its dedicated `/quick-test/:bank` setup page. They are retained as v5 evidence; refresh them only in a browser-enabled phase.

## Documentation

- [docs/API.md](docs/API.md) — complete API contract: auth/cookies, the 6-key User JSON with `defaultMode`, `PATCH /api/auth/settings` (`autoPlayAudio` and/or `defaultMode`), validation, answer evaluation, LEARNED/mistakes/session rules, progress shape, error codes, and the [database migrations and runbook](docs/API.md#database-migrations-and-runbook) (mirrors [server/API.md](server/API.md)).
- [docs/DESIGN.md](docs/DESIGN.md) — product/design decisions (v7): Qwerty visual language, architecture, data model, localisation, account default test mode, New → Learning → Learned session priority, quiz/mobile/audio refinements (fresh options, layout, Settings panel, first-gesture audio, every-10 combo), Word Garden rules incl. the sprouting stage, v7 phone toolbar/FULL LIST visibility/Quick Test setup rules, learning rules, accessibility, security and QA.
- [qa/README.md](qa/README.md) — QA harness, isolation rules and commands; [qa/reports/v4-language-default-mode.md](qa/reports/v4-language-default-mode.md) is the v4 verification report and [qa/reports/word-garden.md](qa/reports/word-garden.md) the v5 Word Garden report (including the t19 review PASS and its low advisories); the **v6 report is [qa/reports/t23-priority-quiz.md](qa/reports/t23-priority-quiz.md)** (priority selection + quiz refinements, with the no-browser static evidence and t24 review PASS); the **v7 report is [qa/reports/t26-mobile-full-list-quick-test.md](qa/reports/t26-mobile-full-list-quick-test.md)** (phone toolbar, FULL LIST reveal controls, Quick Test setup page, t27 QA PASS and t28 review PASS with advisories); all reports are in [qa/reports/](qa/reports).
