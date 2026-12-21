# v4 verification report — global language switch (R11) + account default test mode (R12)

Task: **t14 [qa-v4]** — independent API/browser verification of phase-v4 requirements 6
(global English / Chinese language switch for all system copy) and 7 (account default
test mode: `en-zh` | `zh-en` | `spelling` | `mixed`, initial default `en-zh`).
Owner: qa-v4. Date: 2026-12-21 (final runs ~06:11–06:17 UTC). **Verdict: PASS — R11 and
R12 verified, 0 unresolved product defects** (1 layout defect found, reported, fixed by
frontend and re-verified; 1 non-blocking DB nuance documented).

- Backend under test: `server/` at t11 (`002_default_mode.sql`, `defaultMode` in every
  User JSON, `PATCH /api/auth/settings {defaultMode}`), contract `server/API.md`.
- Frontend under test: built `dist/` from the working tree at t12 + t13 + the t13
  follow-up fix; final bundle `index-D_FVEgaA.css` / `index-ChpqViz-.js`.
- Environment: isolated `ket_words_test` + QA backend on `127.0.0.1:3101` (test env),
  headless system Chrome, viewports 1440×960 and 390×844. `ket_words` snapshot
  unchanged before/after every DB-touching run; the user's Vite on 5173 (PID 9232) and
  the user backend on 3001 were never contacted; QA backend stopped at the end of each run.

## Files delivered (only `qa/**`; no commits)

New:

- `qa/tests/default-mode.test.mjs` — DATA-09, AUTH-13, AUTH-14 (3 tests).
- `qa/e2e/specs/i18n-default-mode.mjs` — UI-09, UI-10, UI-11, UI-12 (4 cases × 2 viewports).
- `qa/reports/v4-language-default-mode.md` — this report.
- `qa/artifacts/e2e-summary-t14-final.json`, `qa/artifacts/harness-summary-t14.json`
  (archived copies of the final summaries); 34 new screenshots `ui-09-*`…`ui-12-*`.

Modified:

- `qa/tests/helpers.mjs` — `USER_KEYS` is the 6-key inventory incl. `defaultMode`;
  `userRow`/`userRowByEmail` include `default_mode`.
- `qa/tests/auth.test.mjs` — AUTH-01 checks `defaultMode: "en-zh"` in JSON + DB; AUTH-06
  and AUTH-09 include `PATCH {defaultMode}` in protected / replayed-cookie endpoints;
  AUTH-12 expects the v4 empty-body detail field `body` and `defaultMode: "en-zh"`.
- `qa/tests/data.test.mjs` — DATA-01 expects two migrations
  (`001_initial_schema`, `002_default_mode`).
- `qa/tests/streak.test.mjs` — STREAK-03 User key inventory includes `defaultMode`.
- `qa/e2e/run-e2e.mjs` — registers the new spec (suite 42 cases → 61 runs).
- `qa/e2e/specs/auth-home.mjs` — UI-05 allows `src/i18n/I18nContext.tsx` for the
  device-level language preference (still no other storage usage, no stored progress/auth).
- `qa/e2e/specs/learned-mistakes-audio.mjs` — MISTAKE-04 reads each shuffled re-test
  session's own question order (s2.entryIds) instead of assuming re-test 2 repeats
  re-test 1's order.
- `qa/tools/check-plan.mjs` — supports R1–R12 (R11 language switch, R12 default mode);
  `plan` now reports 12/12 requirements, 85 cases, E01–E21.
- `qa/traceability/requirements-matrix.md`, `qa/traceability/acceptance-test-plan.md`
  (new section O with DATA-09, AUTH-13, AUTH-14, UI-09…UI-12; R11/R12 rows; E20/E21),
  `qa/traceability/fixtures.md` (6-key User JSON, migration 002, v4 UI/label fixtures),
  `qa/README.md`, `qa/e2e/README.md`, `qa/reports/api.md` (v4 addendum),
  `qa/reports/e2e.md` (v4 addendum).
- `qa/artifacts/e2e-summary.json`, `qa/artifacts/harness-summary.json` (final run
  outputs), refreshed screenshots (120 PNGs, 34 new).

Scratch evidence (git-ignored, kept locally): `qa/artifacts/logs/*` and
`qa/artifacts/tmp/probe-921.mjs`.

## Final command evidence

```
$ .\qa\qa.cmd harness        -> HARNESS PASS (guards 28/28; migrate+seed; counts 3/76/2843; migrate+seed again identical; 8 smoke checks; ket_words unchanged; port 5173 untouched)
   log: qa/artifacts/logs/harness-t14.log · summary: qa/artifacts/harness-summary.json (copy harness-summary-t14.json)

$ .\qa\qa.cmd plan           -> requirements: 12/12 present in matrix and plan
                                case IDs: 85 detailed cases, matrix and plan agree
                                edge cases: 21 (E01-E21) all mapped · PLAN CHECK PASS

$ .\qa\qa.cmd api-tests      -> 10 test files, tests 51 / pass 51 / fail 0; exit 0
                                backend healthy 127.0.0.1:3101; backend stopped; ket_words unchanged: OK
   log: qa/artifacts/logs/api-tests-t14-final.log

$ .\qa\qa.cmd e2e            -> 61/61 runs passed · 911 checks (0 failed) · 120 screenshots
                                (42 cases; 34 new screenshots; 0 unexpected console/page/network errors)
                                backend stopped; protected ket_words unchanged: OK
   log: qa/artifacts/logs/e2e-t14-final.log · summary: qa/artifacts/e2e-summary.json
   (archived: qa/artifacts/e2e-summary-t14-final.json)

$ .\qa\qa.cmd guards         -> GUARDS PASS (28 checks)

$ .\qa\qa.cmd db-reset       -> RESET PASS (ket_words_test freshly recreated, migrate+seed, 3 libraries / 76 groups / 2843 entries; ket_words untouched)
   log: qa/artifacts/logs/db-reset-t14.log
```

`ket_words_test` is left freshly seeded as `db-reset` leaves it (no test users).

## Requirement verdicts

| Req | Verdict | Automated evidence |
|---|---|---|
| **R11** global English / Chinese language switch for all system copy | **PASS** | UI-09 (29 checks × 2 viewports) + UI-10 (54 checks × 2 viewports): switch visible/usable on login, register, loading state, boot-error state, signed-in topbar and quiz toolbar; live EN↔中文 without reload (window marker); device persistence across reload (`ket-words:language`, `html lang`, localized `<title>`); Chinese labels/buttons/placeholders/instructions/feedback/aria labels/titles across Home, account menu, library, group, en-zh + spelling quiz, progress (+ chart legend/aria/sr-table) and mistakes; Chinese client validation and server API errors (`DATABASE_UNAVAILABLE` 500, `INVALID_CREDENTIALS` 401, `EMAIL_TAKEN` 409, `INTERNAL_ERROR` 500 boot error, `NO_MISTAKES` 409, failed PATCH settings mapped + re-translated live); no overflow at 1440×960 / 390×844. Existing English-default cases (UI-01…UI-08, etc.) still pass. |
| **R12** account default test mode (`en-zh`/`zh-en`/`spelling`/`mixed`, initial `en-zh`) | **PASS** | DATA-09 + AUTH-13 + AUTH-14 + UI-11 (17 × 2) + UI-12 (19 × 2): migration 002 schema/default/CHECK/self-idempotent/existing-user backfill; every User JSON = 6 keys with `defaultMode`; fresh accounts `en-zh`; PATCH accepts each mode/both fields/partial update, rejects unknown/case/whitespace/wrong types atomically, persists per user across logins, 401-protected, user-isolated; account-menu select (4 options, en-zh initially); topbar Start test, library + group launchers and Mistakes re-test honor the account default; per-test override wins only for that launcher; UI changes send only `{defaultMode}`, update select/launchers/links live for all four modes, and persist across reload, UI sign-out/in, and a fresh login in a new browser context. |

## New case results

| Case | Type | Verdict | Evidence |
|---|---|---|---|
| DATA-09 | API/DB (`default-mode.test.mjs`) | PASS | ket_words_test: `users.default_mode` = `varchar(16) NOT NULL DEFAULT 'en-zh'` (utf8mb4/utf8mb4_bin), `chk_users_default_mode` CHECK allowing exactly the four lower-case modes, migrations `001_initial_schema` + `002_default_mode`. Raw insert without the column → `en-zh`; DB rejects wrong case, `zh_en`, unknown mode, `''`, leading space, tab/newline (no row change); valid mode accepted. `002_default_mode.sql` hand-run twice + `db:migrate` again → exit 0, user row/setting/schema/migration rows unchanged, one CHECK. Upgrade DB `ket_words_test_upgrade002` (001 → insert 2 pre-002 users → 002, then dropped): both rows backfilled `en-zh` with every other column (incl. `updated_at`, `auto_play_audio`) unchanged; second run no-op; existing `spelling` not reset; wrong case rejected; new row defaults `en-zh`. |
| AUTH-13 | API/DB (`default-mode.test.mjs`) | PASS | register/me/login(by email + username) return the 6-key User JSON with `defaultMode:"en-zh"`, `autoPlayAudio:false`; DB `default_mode='en-zh'`; answer + session start/complete leave it unchanged; raw insert default `en-zh`. |
| AUTH-14 | API/DB (`default-mode.test.mjs`) | PASS | each of the four modes → 200 `{user}`, `/me`, DB, fresh login agree; `autoPlayAudio` preserved on defaultMode-only PATCH; both fields applied atomically; autoPlayAudio-only preserves defaultMode; 22 invalid bodies + 4 non-object bodies → 400 `VALIDATION_ERROR` naming the field, snapshots unchanged (all-or-nothing incl. `{autoPlayAudio:false, defaultMode:"bogus"}`); missing/garbage cookie → 401; Alice/Bob isolation incl. rejected identity-spoofing fields; persisted across logout + fresh logins. |
| UI-09 | Browser (desktop + mobile) | PASS | 29 + 29 checks: EN default switch state/title/html lang; 中文 live without reload; Chinese labels/buttons/placeholders/lead; Chinese client validation (login + register); 500 `DATABASE_UNAVAILABLE` → `数据库暂时无法连接，请稍后重试。`; 401 → `用户名/邮箱或密码不正确，请重试。`; switch back to EN live; register 409 `EMAIL_TAKEN` → inline `该邮箱已被注册。`; reload persistence; loading state (`Checking your session…` → `正在检查登录状态…` live, then Chinese login); boot error 500 `INTERNAL_ERROR` → `无法连接 KET Words。` + `服务器出现问题，请重试。` live + `重试` recovers to Chinese login; no overflow. |
| UI-10 | Browser (desktop + mobile) | PASS | 54 + 54 checks: Home/account menu/library/group/en-zh quiz/spelling quiz/progress/mistakes live EN↔中文; quiz at Q3 stays on Q3 through EN→中文; recorded spelling feedback re-translates both ways; failed PATCH settings alert re-translates (`Database unavailable.` ↔ `数据库暂时无法连接，请稍后重试。`); empty-account re-test 409 `NO_MISTAKES` → `无法开始本次测试。` + `目前没有待复习的错题。` + `重试`/`返回错题`; Chinese coverage of every system instruction/button/metric/aria/chart/table; review/session counts matched to API; reload persistence; fresh-context language is EN (device preference); no overflow. Library titles/descriptions are localized UI copy (Chinese titles and descriptions verified on Home and the library page); group titles and vocabulary stay stored API content. |
| UI-11 | Browser (desktop + mobile) | PASS | 17 + 17 checks: fresh account `/me` en-zh (6 keys); account select 4 options en-zh selected; topbar Start test `#/test/units/all/en-zh?count=10`; library launcher 10/20 + en-zh; group launcher 10/20/All + en-zh; All → `?count=all` + hint, 20 → `?count=20`; Spelling override → `.../spelling?count=20` while API/select stay en-zh; reload resets to en-zh; Mistakes re-test `#/test/mistakes/all/en-zh`, Word recall override `zh-en`, reload back to en-zh; no overflow. |
| UI-12 | Browser (desktop + mobile) | PASS | 19 + 19 checks: 6 PATCHes each body exactly `{defaultMode: …}`; `/me` persists each; live updates of launcher + topbar for zh-en → spelling → mixed → en-zh; after reload library launcher + Mistakes re-test follow stored spelling; Word recall override survives an account change to mixed (topbar/select/`/me` mixed, launcher stays zh-en) until reload; `autoPlayAudio` stayed false; reload keeps mixed; UI sign-out/sign-in and fresh-context new login restore mixed (select + Start test `#/test/units/all/mixed?count=10`); no overflow. |

Existing cases adjusted for v4 (all PASS in the final run): AUTH-01, AUTH-06, AUTH-09,
AUTH-12, DATA-01, STREAK-03 (API); UI-05 and MISTAKE-04 (browser). See the addenda in
`qa/reports/api.md` and `qa/reports/e2e.md`.

## Defects and observations

| ID | Severity | Status | Description / evidence |
|---|---|---|---|
| D1 | Medium (layout regression) | **Fixed & re-verified** | Signed-in Home topbar overflowed horizontally at ~921–1159px after adding the language switch. First full v4 E2E run: UI-08 failed `breakpoint: 921px shows desktop toolbar, no overflow`. Probe (`qa/artifacts/tmp/probe-921.mjs`, log `probe-921-t14.log`): at 921×900 `documentElement.scrollWidth` 962 vs viewport 921; `.topbar-actions` right=962 (toolbar 230–649, theme 657–691, language 699–763, account menu 771–962), account trigger/name cut off. 900/920/1440/390 clean. Reported to frontend-v4; fix in `src/styles.css` hides `.topbar-actions .account-name` for 921–1159px (avatar + chevron keep the account button with its aria-label; full name stays in the open panel; returns ≥1160px). After rebuild (`index-D_FVEgaA.css` / `index-ChpqViz-.js`): probe with a max-length 32-char username at 390 and 900/920/921/940/960/980/1000/1024/1080/1100/1160/1200/1280/1440 → `scrollWidth == innerWidth`, 0 overflow offenders; UI-08 passes (desktop 35 + mobile 32 checks); final full run 61/61. |
| O1 | Low (non-blocking, DB only) | Documented, no product-path fix needed | `utf8mb4_bin` is a PAD SPACE collation, so a direct-SQL `'zh-en '` (trailing space) passes `chk_users_default_mode`; DATA-09 asserts this explicitly and restores the row. The API rejects surrounding whitespace on `defaultMode` (AUTH-14), so no app/API path can store it; the frontend also normalizes invalid legacy values to `en-zh`. Revisit only if DB-level exactness is required (e.g. `utf8mb4_0900_bin` or a length/space check via a later migration). |
| Q1 | QA-side (not product) | Fixed | MISTAKE-04 assumed re-test 2 repeats re-test 1's shuffled order; it failed once (`No correct option … reading`) when the second shuffle swapped the two entries. Test now uses `s2.entryIds[0/1]`; passes (22 checks). |
| Q2 | QA-side (not product) | Fixed | UI-05 static scan flagged `src/i18n/I18nContext.tsx`; the device-level language preference is now an explicit allowlist entry (like `PreferencesContext`); progress/auth still server-backed. |
| Q3 | Test-environment (not product) | Resolved | One UI-08 run hit 404 asset responses because a frontend `pnpm build` replaced `dist/assets` while the page held the previous `index.html`. The final full run used a stable build (frontend confirmed it would not rebuild); no product change. |

Unresolved product defects: **0**.

## Notes / residual risks

- **Account name hidden 921–1159px:** by design from the fix; the account trigger keeps
  `aria-label="Account menu: <username>"` / `账户菜单：<username>` and the panel shows the
  full identity. Verified by probe with a 32-char username at every listed width (the
  browser suite's own users use shorter names; the probe covers the max).
- **Library chrome vs. API content in Chinese mode:** library titles/descriptions are
  now localized UI copy (checked on Home and the Unit Words library page in UI-10);
  vocabulary terms/clues and group titles come from the API/database and stay in their
  stored form while system chrome is Chinese.
- **Language scope:** the language preference is per browser (device), not per account;
  a fresh browser context starts at English by design and was verified in UI-10. The
  account default test mode is per user/server, verified across contexts in UI-11/UI-12.
- **Screenshots:** final set is `qa/artifacts/screenshots/` (120 PNGs); the 34 new ones
  are `ui-09-*`, `ui-10-*`, `ui-11-*`, `ui-12-*`. `qa/artifacts/e2e-summary.json` is from
  the final run; `e2e-summary-t14-final.json` is an archived copy.

## How to re-run

```powershell
.\qa\qa.cmd harness          # reset/verify ket_words_test (3/76/2843) + smoke
.\qa\qa.cmd plan             # traceability: 12/12 requirements, 85 cases, E01-E21
.\qa\qa.cmd api-tests        # 10 files, 51 tests (adds DATA-09, AUTH-13, AUTH-14)
pnpm build                   # frontend bundle into dist/ (owned by frontend-engineer)
.\qa\qa.cmd e2e              # 61 runs, 911 checks, 120 screenshots
.\qa\qa.cmd e2e --filter UI-10   # single browser case at both viewports
.\qa\qa.cmd api-tests --file qa/tests/default-mode.test.mjs   # just DATA-09, AUTH-13, AUTH-14
.\qa\qa.cmd db-reset         # leave ket_words_test freshly seeded
```

## Final integration note (2026-12-21)

- The independent reviewer's non-blocking copy advisory was fixed in final integration: the Chinese results sentence in `src/i18n/zh.ts` now reads `你在「英译中」中答对了 10 / 10 题。` (removing the duplicated `中`), with a pinning assertion in `src/i18n/i18n.test.tsx`.
- Final bundle: `index-D_FVEgaA.css` / `index-ChpqViz-.js`. `pnpm typecheck`, `pnpm test` (10 files, 98 tests), and `pnpm build` passed; the full `.\qa\qa.cmd e2e` was rerun against this final bundle: **61/61 runs, 911/911 checks, 120 screenshots**, `ket_words` unchanged. Hash references in this report point at that final bundle.
- Follow-up localization fix: the three library titles/descriptions are now English/Chinese UI copy from `src/i18n/{en,zh}.ts` (`banks.*.title/description`) on Home and library pages; QA `UI-10` verifies the Chinese Home cards and library-page title/description, with the full suite rerun (61/61, 911 checks, 120 screenshots). `ket_words_test` was reset afterwards; `ket_words` and ports 3001/5173 were untouched.
- Follow-up metric removal: the **Today's goal / 今日目标** metric and the `dailyGoal` summary field were removed. Home now shows Explored/Learned/Accuracy; the quiz shows Correct/Accuracy/Combo/Learned. Frontend Vitest 10 files / 98 tests, API/DB 10 files / 51 tests, plan check, and the browser suite (61/61 runs, 911/911 checks, 120 screenshots, `ket_words` unchanged) passed on bundle `index-D_FVEgaA.css` / `index-ChpqViz-.js`.
- Compact quiz follow-up: removed `.prompt-meta` / `.prompt-hint` / `.pos-tag` from the quiz prompt and changed correct/wrong feedback to a fixed floating `.feedback` card (no `.feedback-slot`; click-through background except the OK button), so the quiz is compact on phones; QA checks cover no prompt meta/hints, computed `position: fixed`, no `.feedback-slot`, and NEXT clickability. Unit tests 10 files / 98 tests, plan check and full browser suite 61/61 runs / 911 checks / 120 screenshots passed (bundle `index-D_FVEgaA.css` / `index-ChpqViz-.js`, `ket_words` unchanged).