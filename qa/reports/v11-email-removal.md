# v11 — username-only accounts, full regression and refreshed screenshots

Date: 2026-12-23

## Scope

Remove email from the account model and all current account documentation/UI:

- registration is `{username, password}` and rejects an email field as unknown;
- login uses the username (the API field remains `identifier`);
- the public User JSON has five keys: `id`, `username`, `autoPlayAudio`, `defaultMode`, `createdAt`;
- migration `005_remove_email.sql` drops the legacy `users.email` column and `uq_users_email` unique key;
- auth screens, account menu and docs expose no email field/value;
- the full Playwright/Chrome suite was modernized and re-run, and all 45 documentation screenshots were refreshed.

Historical migrations `001`/`003` still create/seed the legacy column before `005` removes it; fresh and upgraded databases end with username as the only account identifier.

## Final regression evidence

| Gate | Result |
|---|---|
| Product Vitest (`pnpm test`) | **18 files / 223 tests passed** (repeated final runs green after making document-title assertions await the title effect) |
| QA frontend (`qa/frontend`) | **9 files / 157 tests passed** |
| QA API/DB (`node qa/tools/run-api-tests.mjs`) | **15 files / 76 tests passed, 0 fail**; `ket_words` unchanged |
| Docs contract | **6/6** |
| Plan / guards | **24/24 requirements, 114 cases, E01–E35, PLAN CHECK PASS**; **28 guard checks PASS** |
| Type checks / builds | `pnpm typecheck`, `pnpm build`, `pnpm typecheck:server`, `pnpm build:server` exit 0 |
| Playwright/Chrome (`qa\qa.cmd e2e`, unfiltered) | **67/67 runs, 1,079 checks, 0 failures, 152 screenshots**; `filter: null`; `protectedDatabaseUnchanged: true` |
| Documentation screenshots | **45/45 refreshed** from the final Playwright artifacts plus a light-theme pass via `node qa/tools/refresh-docs-screenshots.mjs` |

The Playwright run used system Chrome at 1440×960 and 390×844 against the built app on 3101 and the isolated `ket_words_test` database. There were **no product defects** and no unexpected console/page/API errors. Its summary is `qa/artifacts/e2e-summary.json`.

## Notable coverage added/updated

- API/DB: five migrations, absence of the legacy email column, migration 005 idempotency through the runner, email-shaped login identifiers rejected, registration without email, guest/migration conflicts and old-003 checksum compatibility.
- Product/QA frontend: username-only validation/forms, five-key User fixtures, no email fields in auth/account sources, error copy, guest entry and account default mode.
- Browser: email-free login/register/account menu, capitalized display names, guest entry, phone Settings, FULL LIST language/POS controls, Quick Test 10/20/30/50 and 10/20/30/All, current chime/wrong/tick and Garden effects, the all-libraries Start test and the Progress Ranking card.
- Docs: `README`, `docs/DESIGN.md`, `docs/API.md` (mirrored from `server/API.md`), QA traceability/fixtures/READMEs, and the screenshot gallery notes.

## Residual manual items

Real-device iOS Safari/Android Chrome audio/speech unlock, haptics feel, loudness/balance/clipping, low-end phone performance and a screen-reader spot check remain manual. The browser suite covers desktop/phone layout, overflow, focus/aria structure, current copy and visual states.

## Tooling

- `qa/e2e/capture-docs-light.mjs` — regenerates light-theme docs captures through the e2e harness.
- `qa/tools/refresh-docs-screenshots.mjs` — copies the current dark/Chinese/mobile/garden artifacts and runs the light capture pass.
