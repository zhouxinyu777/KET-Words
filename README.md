# KET Words

A focused **A2 Key (KET) vocabulary trainer** with three separate test libraries: Unit Words, Topic Words, and Roots & Affixes.

The app is a static, client-side React application. Progress lives in `localStorage`, so there is no account or backend to run.

![KET Words home page](docs/screenshots/home.png)

## What it does

- **Three independent libraries** — each keeps its own groups, tests, accuracy, and mastery.
  - **Unit Words** — 30 units, 1,486 entries.
  - **Topic Words** — 43 topics, 1,253 entries.
  - **Roots & Affixes** — 19 prefixes, 49 roots, and 36 suffixes, 104 entries total.
- **Four test styles** — Meaning match, Word recall, Spelling, and a balanced Mixed challenge.
- **Smart selection** — unseen and shaky entries are prioritised, while entries practised in the last few hours are temporarily deprioritised.
- **Immediate feedback** — every answer shows the correct entry and its Chinese meaning. Missed entries are listed again on the results screen.
- **Progress that adds up** — entries move between New, Learning, and Mastered; sessions, daily answer goals, streaks, and accuracy by mode are tracked.
- **English pronunciation** — English entries can be read aloud with the browser's British-English speech synthesis, where available.
- **Responsive, keyboard-friendly UI** — warm editorial styling, desktop top navigation, and mobile bottom navigation.

![A spelling question](docs/screenshots/quiz-spelling.png)

## Vocabulary data

The raw word lists live in [`KetRawWords/`](KetRawWords) and are transcribed from _KET核心词图解+联想巧记速练_:

| Source file | Library | Groups | Entries |
|---|---|---:|---:|
| `KET核心词_Unit单词表.txt` | Unit Words | 30 | 1,486 |
| `KET核心词_话题单词表.txt` | Topic Words | 43 | 1,253 |
| `KET核心词_词根词缀.txt` | Roots & Affixes | 3 | 104 |

`pnpm run data:build` parses these files into [`src/data/generated.ts`](src/data/generated.ts). Do not edit that generated file by hand.

The parser handles the real quirks in the lists:

- Entries are kept distinct by **bank + group + spelling + occurrence**. For example, `miss` appears twice in Unit 17 with different meanings, and `turkey` appears in three topics as food, animal, and country. Each is a separate learnable entry with its own mastery.
- Leading part-of-speech labels such as `n`, `v`, `adj`, `prep/adv`, and `n/v` become badges; entries without a label still work.
- Spelling variants are accepted:
  - slashes: `advertisement/ad`, `bicycle/bike`, `maths/mathematics`
  - shared phrase endings: `get/keep fit` → `get fit`, `keep fit`; `classical/pop/rock music` → `classical music`, `pop music`, `rock music`
  - optional letters: `grand(d)ad`, `blond(e)`, `gram(me)`
  - comma-separated roots/affixes: `e-, ex-`
- Meanings that are shared by several entries are treated as a group. A recall question never offers a same-meaning synonym as a wrong option, and spelling accepts every equivalent entry from that bank.
- Punctuation and case are normalised for spelling; hyphens count as spaces and apostrophes are optional.

The book lists contain **no phonetics or example sentences**, so the app does not invent them. A spelling clue shows the Chinese meaning and a letter-shape hint instead.

## Run locally

Requirements: Node.js 20.19+ (developed on Node 26.15) and pnpm.

```bash
pnpm install
pnpm dev
```

Open the URL printed by Vite (usually `http://localhost:5173`). Other scripts:

| Command | Purpose |
|---|---|
| `pnpm dev` | Start the Vite development server |
| `pnpm build` | Type-check and build `dist/` for production |
| `pnpm preview` | Serve the production build locally |
| `pnpm test` | Run the Vitest suite |
| `pnpm test:watch` | Run tests in watch mode |
| `pnpm typecheck` | Run TypeScript project checks |
| `pnpm data:build` | Re-parse `KetRawWords/` into `src/data/generated.ts` |

The project sets `node-linker=hoisted` in [`.npmrc`](.npmrc) and [`pnpm-workspace.yaml`](pnpm-workspace.yaml) for a flat, portable `node_modules` tree. The test suite uses Vitest worker threads.

## How progress works

- Each answer changes an entry's **level** (0–5): +1 for a correct answer, −1 for a wrong one.
- An entry is **Mastered at level 4**. `correctStreak` is tracked separately.
- Test selection weights new entries highest, then lower-level entries; entries seen in the last 12–24 hours get a temporary reduction so a round does not repeat the same handful.
- A test of 10 or 20 questions is capped automatically by the size of the chosen unit or topic. For example, "Learning a Language" has 6 entries, so its test has 6 questions.
- Progress is stored under `ket-words:progress:v2` in `localStorage`, validated on load, and can be reset from the Progress page. The **Reset all progress** action clears every library; there is no server copy.

![Results screen](docs/screenshots/results.png)

![Progress screen](docs/screenshots/progress.png)

## Project structure

```text
KetRawWords/                 Source word lists (UTF-8 text)
scripts/build-vocab.mjs      Parser and data generator
src/
  App.tsx                    Routes, scroll behaviour
  main.tsx                   Fonts, HashRouter, progress provider
  types.ts                   Entry, bank, progress, and session types
  data/generated.ts          Generated vocabulary dataset (do not edit)
  lib/
    banks.ts                 Library metadata and URL helpers
    vocab.ts                 Indexed banks, groups, scope lookups
    gloss.ts                 Gloss formatting/equality
    quiz.ts                  Weighted picking, question building, scoring
    progress.ts              Pure reducers, validation, localStorage
    stats.ts                 Mastery, accuracy, streaks, review sorting
    modes.ts                 Mode labels, copy, URL parsing
    date.ts, speech.ts       Date helpers and browser speech
  context/ProgressContext.tsx
  components/                Layout, launcher, gloss, mastery, audio, cards
  pages/                     Home, Bank, Group, Quiz, Progress
  styles.css                 Design tokens and all component/page styles
  **/*.test.ts(x)            Dataset, engine, storage, stats, UI flows
```

## Testing

```bash
pnpm test
```

44 tests cover:

- the generated dataset (counts, unique IDs, group population, variant expansion, duplicate spellings);
- answer normalisation, question construction, distractor safety, same-meaning synonyms, mixed-mode balance, weighting, and a valid round for every group and mode;
- level changes, bank/mode/daily totals, session history, storage validation, and round-tripping;
- date streaks, mastery statistics, mode accuracy, review sorting, and the entry of the day;
- rendered flows for the home page, navigation/search/filtering, a meaning-match round, spelling feedback, resetting progress, and invalid-test redirects.

Browser QA was run against the production build in headless Chrome at desktop (1440 × 1000) and mobile (390 × 844) widths: launcher-to-spelling flow, a complete six-question mixed round, try-again, results, progress persistence, roots pages, and overflow checks.

## Deployment

The build is static and uses relative asset paths (`base: './'`) with hash routing (`HashRouter`), so it works from a GitHub Pages project path without extra rewrite rules:

1. Run `pnpm build`.
2. Publish the contents of `dist/` with any static host (GitHub Pages, Netlify, Cloudflare Pages, an S3 bucket, and so on).

No environment variables or server-side services are required.

## Content note

The source lists are transcribed from a published KET vocabulary book. Check that you have permission to redistribute them before keeping this repository public or publishing the built site. The interface, code, tests, and design in this repository were written for this project.

## Possible next steps

- Add phonetics and example sentences from a verified source.
- Per-library reset and progress export/import.
- An optional cross-library "due for review" test.
- A PWA/offline shell.
- A curated round of missed entries from the results screen.
