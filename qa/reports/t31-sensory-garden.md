# t31 — Independent QA verification: v8 Sensory Garden effects layer (R17)

> **SUPERSEDED (v9, R19) — historical report.** The Calm/Standard/Festive intensity
> selector, its preferences/CSS and the older intensity-dependent sound/particle tuning
> described below were removed by v9's single rich effects profile. Current verification:
> `qa/reports/t36-v9-corrections.md`, requirements R19–R22 and cases FX-05/FX-06/E30 plus
> the v9 addendum in `qa/traceability/acceptance-test-plan.md`.

- Date: 2026-12-22
- Task: t31 (QA verification of t30; attempt 2)
- Owner: qa-v10
- Scope verified: `src/**` v8 changes (sound engine, effects mapper/controller,
  haptics, sensory/ambient layers, effects settings, quiz/chart/full-bloom wiring,
  i18n + CSS) — **read-only** for QA. QA changes are confined to `qa/**`.
- Method: Vitest/jsdom + source/CSS static checks + `pnpm typecheck` / `pnpm build` /
  plan/guard checks. **No Playwright, Chromium, browser automation, `qa.cmd e2e`,
  or screenshot updates were used or run.** No product source, server, docs or
  screenshots were modified by QA.

## Verdict

**PASS** — all R17 acceptance criteria are met and the existing product/QA suites
remain green. One **low-severity, non-blocking** finding (D1) and several real-device
residual checks are recorded below.

| Acceptance criterion | Result |
|---|---|
| Settings persist per device, defaults correct, accessible/localized account-menu controls, backgroundSound semantics + pronunciation independence preserved, account PATCH calls untouched | PASS (FX-01) |
| Sound/haptic evidence: shared context/master bus/unlock, synthesized cue families, no duplicate cues, toggles/fallbacks, haptics detection, reduced-motion/Calm | PASS (FX-02, FX-04) |
| Visual-effect evidence: queue/priority/rate limits, DOM/ARIA/pointer-events caps, combo/full-bloom/results/chart/ambient integration, cleanup, no layout-shift risk; CSS intensities/reduced motion | PASS (FX-03) |
| Existing tests green, traceability/report cover R17, no Playwright/e2e/screenshots/docs changes, `ket_words` untouched, `ket_words_test` reset | PASS |
| Clear PASS/FAIL verdict with defects recorded | PASS — this report (D1 low) |

## What was run (all exit code 0)

| Command | Result | Log |
|---|---|---|
| `pnpm typecheck` | exit 0 | `qa/artifacts/logs/t31-typecheck.log` |
| `pnpm test` | **16 files / 195 tests passed** | `qa/artifacts/logs/t31-vitest.log` |
| `pnpm exec vitest run --config qa/frontend/vitest.config.ts` | **5 files / 120 tests passed** | `qa/artifacts/logs/t31-qa-frontend.log` |
| `pnpm build` | exit 0 (built in ~0.6 s) | `qa/artifacts/logs/t31-build.log` |
| `node qa/tools/check-plan.mjs` | **17/17 requirements, 101 cases, E01–E27, PLAN CHECK PASS** | `qa/artifacts/logs/t31-plan-check.log` |
| `node qa/tools/check-guards.mjs` | **GUARDS PASS (28 checks)** | `qa/artifacts/logs/t31-guards.log` |
| `node qa/tools/reset-test-db.mjs` | **RESET PASS** (`ket_words_test` ready; `ket_words` unchanged; 3 libraries / 76 groups / 2,843 entries) | `qa/artifacts/logs/t31-reset-test-db.log` |

QA frontend suite composition: `t26-static.test.ts` (15), `t26-ui.test.tsx` (5),
`t31-effects-core.test.ts` (42, new), `t31-effects-ui.test.tsx` (31, new),
`t31-effects-static.test.ts` (27, new) = **100 new R17 tests** + 20 existing t26 tests.

Not run by design: `pnpm exec playwright …`, `qa.cmd e2e`, any browser/chromium/
screenshot flow. No API/DB test suite was rerun because t30 changed no server code;
`git status` confirms only `src/**` (t30) and `qa/**` (t31) are modified.

## QA test inventory (R17)

### `qa/frontend/t31-effects-core.test.ts` — pure rules + real audio/haptics (42 tests)
- Event → plan for all six event types; channel switches (sound/haptics) independent;
  default intensity guard; Calm (soft correct, no applause, static caps, no press);
  Festive (richer, hard caps 40/24); reduced motion (still, no press, sound intact);
  priority ordering; combo/results tier mapping and particle counts.
- Controller with injected clock: cooldown boundary, keyed duplicates, new key accepted,
  lower-priority suppression, quiet→assertive supersede, celebration non-stacking,
  same-kind new-keyed replacement, reset/`isMomentActive`.
- Particle caps/determinism/wrong downward/still cluster; ambient count by intensity.
- Haptics: feature detection, exact patterns for all six cues, array-copy safety,
  acceptance, false/throwing navigator stub, unsupported non-function property.
- Real `src/lib/audio.ts` against a **recording fake `AudioContext`**:
  - one lazily created shared context, suspended→running resume on unlock, idempotent
    unlock, lazy resume from a cue, closed-context recreation, one master gain wired to
    destination (0.9) with every cue/layer gain routed through it, `resetAudioSession`
    closes the context;
  - synthesized cue families by oscillator count/frequency/type and gain volumes:
    tick 740/560 Hz; success 880/1174.66/1567.98 (3 triangle); soft 880/1174.66 (2 sine,
    lower volume); wrong 392→311.13 descending; combo 4/6/8 notes at 10/20/40 with
    Calm < Standard < Festive volume; applause 3 bandpass noise layers (1.25 s buffer,
    non-looping, start<stop, →master) + 3 sparkle notes and no timer, and a no-noise
    context fallback (3 sparkles); full-bloom 7/11/13 oscillators for Calm/Standard/
    Festive with octave shimmer + pad; results fanfare 2/3/4/6 notes by tier with a
    closing chord only for perfect/great and Calm < Festive volume; every oscillator has
    a finite start and a later stop;
  - ambient: levels 0.022/0.038/0.055, 2 s looping wind buffer → lowpass 420 Hz →
    ambient gain (exp fade) → master, retune reuses the bed, chirps only after 5200 ms
    (2 oscillators each) and not while the context is suspended, pause fades to 0.0001
    and clears the timer, resume refades/re-arms, stop fades/stops the source and clears
    the timer, `resetAudioSession` closes + clears;
  - fallbacks: no AudioContext (`unlockAudio` false, every cue/ambient `unsupported`, no
    throw), throwing constructor (`failed`/false), broken node factories (`failed`).

### `qa/frontend/t31-effects-ui.test.tsx` — jsdom components + integration (31 tests)
- Preferences probe: fresh defaults; Standard/on/off/off-without-vibrate and on-with-
  vibrate; storage keys + `html[data-effects-intensity]`; remount restore; legacy
  `background-sound=0` preserved; invalid/corrupt values fall back; unrelated keys/theme
  preserved; valid calm/1/0 honored; throwing `Storage` falls back to in-memory state;
  no fetch call.
- Account menu (signed-in App + MockApi): accessible `Effects` region; intensity group
  with `aria-pressed` + `type=button`; labelled Sound effects/Ambient sound/Haptics
  checkboxes and capability-aware hint; Auto-play audio outside; keyboard Space toggles
  Calm; all toggles persist, update ambient audio (start with calm, stop when Sound
  effects off); **`MockApi.calls` unchanged and zero `PATCH /api/auth/settings`**;
  remount restore; full 中文 section (特效/特效强度/轻柔/标准/节日/音效/环境音/触感反馈 +
  unsupported hint); ambient pause/resume by tab visibility, stop on unmount.
- Runtime adapter (real runtime/mapper/controller + mocked audio, real haptics):
  one cue per event with exact function calls/args; channel independence; Calm/Festive
  volumes + args; reduced motion (still visuals, no press visual, audio+haptic intact);
  duplicate/lower-priority suppression; hidden tab suppresses visual only; throwing
  audio function and throwing visual listener do not break dispatch/other listeners.
- Quiz (`/test/units/unit-01/en-zh?count=10&shuffle=0`, auto-play on):
  correct → exactly 1 `playSuccessChime`, 0 other cue families, vibrate 16, one
  8-petal `correct` effect (`bank-tone--units`) inside `aria-hidden` layer with no
  interactive/text content, no delayed duplicate after 280 ms, speech still called;
  wrong → 1 `playWrongFeedback`, 0 success, vibrate [12,36,14], no auto-advance after
  300 ms, Next → Q2 and speech again; Sound effects off (`background-sound=0`) →
  **zero play* calls**, haptics/vibrate 16, visual effect and auto-speech still happen;
  10-answer combo → 10 success chimes, exactly one `playComboArpeggio(10,'standard')`
  and one `playComboApplause`, no results fanfare; ribbon tier 10 + 14 petals; one
  overlay tier 10 with 18 particles.
- SensoryLayer: aria-hidden layer, empty text, no interactive/focusable children;
  press cue positioned by pointer CSS vars; correct effect 8 petals + tone; four keyed
  moments held → only 3; each effect removed at its own timer (949/950 ms boundary);
  timers cleared on unmount (setState after unmount avoided) and while hidden; moments
  resume when visible.
- AmbientParticles: counts 6/14/22 by stored intensity, 4 + `.is-static` under
  reduced motion; aria-hidden; no text/interactive; `.is-paused` on hidden; library
  tone class.
- `useFullBloomReveal`: unseen full-bloom group → 1 bell (`standard`) and seen key
  `units:unit-01`; re-render/not-full/no-op do not replay; corrupt seen JSON recovers;
  second unseen group adds one reveal; two groups arriving together never yield more
  than one reveal per group and no duplicate (the current implementation emits once per
  group immediately — 2 bells — and records both; see D1).

### `qa/frontend/t31-effects-static.test.ts` — source/CSS static review (27 tests)
- Preference keys/defaults/guards, no fetch/API/speech from settings/effects modules,
  `soundEffects: backgroundSound`, `<html data-effects-intensity>` mirroring.
- Account-menu Effects section wiring (`aria-labelledby`, `role=group`, `aria-pressed`,
  `aria-label`s, `aria-describedby`, buttons `type=button`), only local setters, PATCH
  handlers untouched; EN/中文 keys present, legacy `backgroundLabel`/`backgroundAria`
  removed.
- Shared-context/master-bus/unlock source patterns; all cue/ambient exports; no
  `new Audio()`, no `.mp3/.wav/...`, no fetch/XHR/speechSynthesis; ambient buffer
  creation + chirp interval + unref; haptics only in `haptics.ts`; guarded audio calls
  in runtime/host and reduced-motion/visibility checks.
- Mapper/controller source rules (caps, priority table, cooldown/hold/priority checks).
- App integration: `AudioUnlock` before a single `EffectsHost`; quiz no longer imports
  feedback audio directly and contains exactly one emit per answer/combo/results event;
  results effect guarded to fire once; pronunciation/auto-play retained; quiz toolbar
  Sound effects bound to `backgroundSound` + `m.quiz.soundEffectsAria`; Home/library
  ambient only; full-bloom reveal seen key/mark-after-accept/corrupt-storage tolerance;
  ambient cleanup/visibility wiring; decorative layers render no interactive/text.
- Chart: once-per-mount state, 1300 ms timeout + cleanup, Calm/reduced skip,
  `data-drawing`, `pathLength={1}` on 3 paths, only two `setDrawing` call sites.
- No `.qa` runtime references; no audio libraries/assets in package.json/audio source.
- CSS: `.sensory-layer` fixed/inset 0/z-index 70/overflow hidden/pointer-events none;
  `.sensory-effect` absolute zero-size pointer-events none; core/particles/press
  absolute; keyframes (`sensory-particle-fly`, `sensory-core-bloom`, `sensory-press-ring`,
  `daily-chart-line-draw`) animate only transform/opacity or stroke-dashoffset; Home/
  library `position: relative; isolation: isolate`; ambient absolute/inset 0/z-index -1/
  pointer-events none/overflow hidden; `.is-paused` animation-play-state paused;
  `.is-static`, Calm (effects/ambient/chart) and the `@media (prefers-reduced-motion:
  reduce)` block disable animations with visible static variants; no blur on particle
  classes; account panel max-height + overflow-y auto.

## Regression coverage (existing behavior green)

- Product `pnpm test`: **16 files / 195 tests** pass, including `src/App.test.tsx`
  (Word Garden, priority/counts, combo/celebration, FULL LIST En/中文 reveal, Quick
  Test, PREVIOUS/NEXT, feedback card, audio unlock, speech), `src/lib/audio.test.ts`,
  `src/styles.test.ts`, `src/i18n/i18n.test.tsx`, `src/lib/effects.test.ts`,
  `src/lib/haptics.test.ts`, `src/effects.test.tsx`.
- QA-owned t26 suite (5 jsdom + 15 static) still passes after two QA-only adjustments
  required by the v8 UI rename:
  - `qa/frontend/t26-static.test.ts`: panel now expects `m.quiz.soundEffectsAria`
    (the label was intentionally renamed from "Background sounds" to "Sound effects").
  - `qa/frontend/t26-ui.test.tsx`: audio mock extended with all v8 exports
    (`EffectsHost` reads the audio namespace dynamically) and the toolbar checkbox is
    found by its new accessible name "Sound effects".
  These are test-harness updates, not product changes.
- `pnpm typecheck` and `pnpm build` both exit 0.
- `qa/tools/check-plan.mjs`: 17/17 requirements, 101 detailed cases, E01–E27; R17
  covered by FX-01…FX-04 in matrix + plan; edge E27 mapped; referenced harness/lib
  files exist.
- `qa/tools/check-guards.mjs`: 28 checks pass.

## Defects and observations

### D1 — Low (non-blocking, documentation/behaviour mismatch): several unseen full-bloom groups announce together
- Files: `src/hooks/useFullBloomReveal.ts` (doc comment lines ~49-57),
  `src/lib/effects.ts` (`createEffectController`, same-kind new-key replacement).
- Observed (QA test `R17 one-time full-bloom reveal` → "never reveals the same group
  twice when several groups are already full-bloom on arrival"): when one hook call
  receives two unseen all-learned groups (e.g. BankPage after progress was earned on
  another device, or two groups became full-bloom before the visit), the loop dispatches
  one `garden.full-bloom` per group. The rate limiter accepts each new key of the same
  kind, so `playFullBloomBell` is called **once per group within the same tick** and
  multiple overlay moments render (the visual layer still caps at 3). The hook comment
  says the rate limiter "ensures only one reveal plays at a time; other unseen groups
  wait for a later visit instead of stacking", which is not what happens.
- Impact: each group's reveal is still one-time per device (both keys are recorded and
  never replay), and the acceptance criteria do not require serialization; the only
  effect is potentially overlapping bell/petal moments when several groups arrive
  full-bloom together. No data or flow breakage.
- Suggested follow-up (product, not done by QA): either correct the hook comment, or
  stop after the first accepted plan so the remaining unseen groups stay unseen for a
  later visit, or gate the loop on `isMomentActive()`.
- Verdict impact: **low / non-blocking**; PASS remains.

### Observations (not defects against the contract)
- **Chart draw is once per mount**: the 30-day line/area/points animate on each mount
  of the Progress page (1300 ms) and do not replay on data/language refresh within that
  mount; Calm and OS reduced motion skip it. This matches the code comment and product
  test ("once on first render"); it is **not** a device-persistent once-ever flag. If
  "one-time" was intended per device, that would need a separate seen flag.
- **Legacy Playwright e2e specs are stale, intentionally untouched**: 
  `qa/e2e/specs/garden.mjs` and `qa/e2e/specs/auth-home.mjs` still locate the old
  "Background sounds" label/2-checkbox account-switch assumption. Under the no-e2e
  policy for t31 they were not run or edited; a future browser suite must update those
  selectors for the v8 "Sound effects" label and the added Effects section.
- **Haptics stored-preference edge**: a previously stored `haptics=1` stays checked on a
  later device without the Vibration API (the hint says the device does not support
  vibration, and calls no-op). No security/functional impact.
- **Reduced motion + haptics**: reduced motion keeps haptic pulses (only visual motion
  is suppressed), consistent with the mapper design and tests.

## Residual real-device checks (honest, under no-Playwright policy)

Not verifiable in jsdom; recommended manual checks before/after release:
1. First-gesture audio unlock/resume on iOS Safari and Android Chrome (including
   resuming after an interruption), and the audible character/volume of the palette and
   ambient wind/chirps on device speakers/headphones.
2. Vibration API support and feel of the six haptic patterns on an Android device
   (iOS does not expose `navigator.vibrate` and should show the unsupported hint/off
   default).
3. Particle/ambient performance and battery on a low-end phone (up to 40 particles per
   moment + 22 ambient fireflies; `will-change` usage), especially during the 10-combo
   and full-bloom moments.
4. Real-browser visual QA of Calm/Standard/Festive and reduced-motion (OS setting) on
   Home, library, quiz, results and Progress, in dark and light themes.
5. Account panel scroll reachability of the new Effects section on short/landscape
   phone screens (CSS has max-height 78vh/680px + overflow-y auto; not measured in a
   real viewport).
6. A screen-reader spot check that the Effects region/labels and the renamed quiz
   "Sound effects" switch are announced sensibly (DOM/ARIA is asserted here, not the
   live AT experience).
7. Real-device round to verify no scroll/pointer interference from the fixed overlay
   (CSS is pointer-events none; hit-testing was not browser-measured).

## QA-owned files changed by t31
- New: `qa/frontend/t31-effects-core.test.ts`, `qa/frontend/t31-effects-ui.test.tsx`,
  `qa/frontend/t31-effects-static.test.ts`.
- Updated for the v8 rename/harness completeness: `qa/frontend/t26-static.test.ts`,
  `qa/frontend/t26-ui.test.tsx`.
- Traceability: `qa/traceability/requirements-matrix.md` (R17, E27, FX index),
  `qa/traceability/acceptance-test-plan.md` (v8 addendum with FX-01…FX-04, UI-14 label
  note), `qa/tools/check-plan.mjs` (R1–R17, FX prefix), `qa/README.md` (v8 addendum).
- Report/logs: this file; logs under `qa/artifacts/logs/t31-*` (ignored by git).
- No product `src/**`, `server/**`, `README.md` or `docs/**` changes; no screenshots
  touched; no commits made.

## Reproduction (from repo root)

```
pnpm typecheck
pnpm test
pnpm exec vitest run --config qa/frontend/vitest.config.ts
pnpm build
node qa/tools/check-plan.mjs
node qa/tools/check-guards.mjs
node qa/tools/reset-test-db.mjs
```

Expected: all exit 0; product 16 files / 195 tests; QA frontend 5 files / 120 tests;
plan 17/17 requirements, 101 cases, E01–E27; guards 28 checks; reset PASS with
`ket_words` unchanged.
