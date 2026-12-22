import { describe, expect, it } from 'vitest';
import css from '../../src/styles.css?raw';
import app from '../../src/App.tsx?raw';
import preferences from '../../src/context/PreferencesContext.tsx?raw';
import effects from '../../src/lib/effects.ts?raw';
import effectsRuntime from '../../src/lib/effectsRuntime.ts?raw';
import audio from '../../src/lib/audio.ts?raw';
import haptics from '../../src/lib/haptics.ts?raw';
import useEffects from '../../src/hooks/useEffects.ts?raw';
import useFullBloomReveal from '../../src/hooks/useFullBloomReveal.ts?raw';
import usePageHidden from '../../src/hooks/usePageHidden.ts?raw';
import usePrefersReducedMotion from '../../src/hooks/usePrefersReducedMotion.ts?raw';
import sensoryLayer from '../../src/components/SensoryLayer.tsx?raw';
import ambientParticles from '../../src/components/AmbientParticles.tsx?raw';
import effectsHost from '../../src/components/EffectsHost.tsx?raw';
import audioUnlock from '../../src/components/AudioUnlock.tsx?raw';
import accountMenu from '../../src/components/AccountMenu.tsx?raw';
import dailyChart from '../../src/components/DailyProgressChart.tsx?raw';
import quizPage from '../../src/pages/QuizPage.tsx?raw';
import homePage from '../../src/pages/HomePage.tsx?raw';
import bankPage from '../../src/pages/BankPage.tsx?raw';
import groupPage from '../../src/pages/GroupPage.tsx?raw';
import i18nEn from '../../src/i18n/en.ts?raw';
import i18nZh from '../../src/i18n/zh.ts?raw';
import packageJson from '../../package.json?raw';

/**
 * Independent QA static/source review for the v8 "Sensory Garden" layer (t31,
 * R17). These checks pin the parts that jsdom cannot see (CSS motion/static
 * variants, stacking, pointer-events, imports and no-backend guarantees).
 * Behaviour is covered by t31-effects-core.test.ts and t31-effects-ui.test.tsx.
 */

/** Extract the bodies of top-level rules whose selector starts a line. */
function rule(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = [...source.matchAll(new RegExp(`^${escaped}\\s*\\{([\\s\\S]*?)^\\}`, 'gm'))];
  expect(matches.length, `expected a ${selector} rule`).toBeGreaterThan(0);
  return matches.at(-1)![1]!;
}

/** Extract every body of a top-level at-rule whose header matches exactly. */
function mediaBodies(source: string, header: string): string[] {
  const bodies: string[] = [];
  let from = 0;
  while (from < source.length) {
    const start = source.indexOf(header, from);
    if (start === -1) break;
    const open = source.indexOf('{', start);
    if (open === -1) break;
    let depth = 0;
    let index = open;
    for (; index < source.length; index += 1) {
      if (source[index] === '{') depth += 1;
      if (source[index] === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    bodies.push(source.slice(open + 1, index));
    from = index + 1;
  }
  return bodies;
}

function section(source: string, startToken: string, endToken: string, label: string): string {
  const start = source.indexOf(startToken);
  expect(start, `${label}: missing ${startToken}`).toBeGreaterThan(-1);
  const end = source.indexOf(endToken, start);
  expect(end, `${label}: missing ${endToken}`).toBeGreaterThan(start);
  return source.slice(start, end);
}

/** All `fire` animations/keyframe names referenced by a rule body. */
function animationNames(body: string): string[] {
  return [...body.matchAll(/animation(?:-name)?:\s*([^;]+);/g)].map((match) => match[1]!.trim());
}

describe('R17/R19 effects preferences are device-local, preserve Sound effects semantics and have no intensity', () => {
  it('keeps the existing backgroundSound key and the ambient/haptics keys, but no intensity key or API', () => {
    for (const key of [
      'ket-words:background-sound',
      'ket-words:ambient-sound',
      'ket-words:haptics',
    ]) {
      expect(preferences).toContain(`'${key}'`);
    }
    expect(preferences).toContain("const AMBIENT_SOUND_KEY = 'ket-words:ambient-sound';");
    expect(preferences).toContain("const HAPTICS_KEY = 'ket-words:haptics';");
    expect(preferences).not.toContain('effects-intensity');
    expect(preferences).not.toContain('EFFECTS_INTENSITY');
    expect(preferences).not.toContain('effectsIntensity');
    expect(preferences).not.toContain('EffectsIntensity');
    // Sound effects is literally the old backgroundSound preference.
    expect(preferences).toContain('soundEffects: backgroundSound,');
    expect(preferences).toContain("window.localStorage.getItem(BACKGROUND_SOUND_KEY) !== '0'");
  });

  it('defaults sounds on / ambient off / haptics on-where-supported, guards bad storage and never mirrors intensity', () => {
    expect(preferences).toContain("window.localStorage.getItem(AMBIENT_SOUND_KEY) === '1'");
    expect(preferences).toMatch(/readHaptics\(supported: boolean\)[\s\S]*?return supported;/);
    expect(preferences).toContain("typeof candidate.vibrate === 'function'");
    // Every storage read/write is guarded with try/catch (theme + background
    // sound + ambient sound + haptics are read through guarded helpers, and
    // each write is wrapped).
    expect(preferences.match(/localStorage\.getItem\(/g)).toHaveLength(4);
    expect(preferences.match(/catch \{/g)!.length).toBeGreaterThanOrEqual(8);
    for (const key of ['THEME', 'BACKGROUND_SOUND', 'AMBIENT_SOUND', 'HAPTICS']) {
      expect(preferences).toContain(`localStorage.setItem(${key}_KEY`);
    }
    // The old html data attribute is gone: nothing intensity-related is set.
    // (A doc comment may mention the removed setting, so check code wiring.)
    expect(preferences).not.toContain('dataset.effectsIntensity');
    expect(preferences).not.toContain('dataset.effects-intensity');
    expect(preferences).not.toContain('effectsIntensity');
  });

  it('never calls the backend or the pronunciation layer from the effects preferences/hooks', () => {
    for (const [name, source] of Object.entries({ preferences, useEffects, effects, effectsRuntime, haptics })) {
      expect(source, `${name} must not call fetch`).not.toMatch(/\bfetch\s*\(/);
      expect(source, `${name} must not import the API client`).not.toMatch(/from ['"][^'"]*lib\/api['"]/);
      expect(source, `${name} must not import speech`).not.toMatch(/from ['"][^'"]*lib\/speech['"]/);
      expect(source, `${name} must not call speakWord`).not.toContain('speakWord');
    }
    expect(useEffects).toContain('soundEffects: backgroundSound,');
    expect(useEffects).toContain('dispatchEffectEvent(event, settings, point)');
  });
});

describe('R17 account-menu Effects controls and localization', () => {
  const effectsSection = section(
    accountMenu,
    'className="account-effects"',
    '{error !== null',
    'AccountMenu Effects section',
  );

  it('renders one accessible Effects region with only the three remaining controls and no intensity selector', () => {
    expect(effectsSection).toContain('aria-labelledby="account-effects-heading"');
    expect(effectsSection).toContain('<h3 id="account-effects-heading"');
    // The intensity group/buttons/aria-pressed wiring is gone.
    expect(effectsSection).not.toMatch(/intensity/i);
    expect(effectsSection).not.toContain('role="group"');
    expect(effectsSection).not.toContain('aria-pressed');
    expect(effectsSection).not.toContain('EFFECTS_INTENSITIES');
    for (const label of ['soundEffectsLabel', 'ambientSoundLabel', 'hapticsLabel']) {
      expect(effectsSection).toContain(`aria-label={m.account.${label}}`);
    }
    expect(effectsSection).toContain('type="checkbox"');
    // Wrapped labels associate each checkbox without extra htmlFor plumbing.
    expect(effectsSection).not.toContain('htmlFor=');
    // The region explains the fixed rich profile and the capability fallback.
    expect(effectsSection).toContain('{m.account.effectsHint}');
    expect(effectsSection).toContain('hapticsSupported ? m.account.hapticsHint : m.account.hapticsUnsupportedHint');
  });

  it('wires the controls only to local preference setters, never to account PATCH calls', () => {
    expect(effectsSection).toContain('onChange={() => toggleBackgroundSound()}');
    expect(effectsSection).toContain('onChange={() => toggleAmbientSound()}');
    expect(effectsSection).toContain('onChange={() => toggleHaptics()}');
    expect(effectsSection).not.toContain('updateAutoPlayAudio');
    expect(effectsSection).not.toContain('updateDefaultMode');
    expect(effectsSection).not.toContain('fetch(');
    expect(effectsSection).not.toContain('handleToggle');
    // The existing account PATCH handlers remain, untouched, outside Effects.
    expect(accountMenu).toContain('await updateAutoPlayAudio(!user.autoPlayAudio);');
    expect(accountMenu).toContain('await updateDefaultMode(next);');
    // Auto-play pronunciation stays its own account setting outside the section.
    const beforeSection = accountMenu.slice(0, accountMenu.indexOf('className="account-effects"'));
    expect(beforeSection).toContain('account-switch__label">{m.account.autoPlayLabel}');
    expect(beforeSection).toContain('account-setting__label" htmlFor="account-default-mode"');
  });

  it('ships complete EN and 中文 Effects copy, the fixed-profile hint, and no legacy labels', () => {
    const keys = [
      'effectsHeading',
      'effectsHint',
      'soundEffectsLabel',
      'soundEffectsHint',
      'ambientSoundLabel',
      'ambientSoundHint',
      'hapticsLabel',
      'hapticsHint',
      'hapticsUnsupportedHint',
    ];
    for (const key of keys) {
      expect(i18nEn, `EN missing ${key}`).toContain(`${key}:`);
      expect(i18nZh, `ZH missing ${key}`).toContain(`${key}:`);
    }
    for (const language of [i18nEn, i18nZh]) {
      // No intensity label, options, or per-intensity copy may remain.
      expect(language).not.toContain('effectsIntensityLabel');
      expect(language).not.toContain('effectsIntensityHint');
      expect(language).not.toMatch(/\bintensity:\s*\{/);
      expect(language).not.toContain("calm: '");
      expect(language).not.toContain("festive: '");
      // The quiz toolbar rename is complete in both languages.
      expect(language).toContain('soundEffectsTitle:');
      expect(language).toContain('soundEffectsLabel:');
      expect(language).toContain('soundEffectsAria:');
      expect(language).not.toContain('backgroundLabel:');
      expect(language).not.toContain('backgroundAria:');
    }
    expect(i18nEn).toContain('One rich effects profile is always on.');
    expect(i18nZh).toContain('始终使用同一套丰富特效。');
  });
});

describe('R17 shared sound engine architecture', () => {
  it('uses one lazily-created AudioContext and one master bus for every cue', () => {
    expect(audio).toContain('let sharedContext: AudioContextLike | null = null;');
    expect(audio).toContain('let masterGain: GainLike | null = null;');
    expect(audio).toContain('let masterOwner: AudioContextLike | null = null;');
    expect(audio).toContain('function getOrCreateContext()');
    expect(audio).toContain('sharedContext = new Ctor();');
    expect(audio).toContain('function ensureRunning(');
    expect(audio).toContain('context.resume');
    expect(audio).toContain('function getMasterGain(');
    expect(audio).toContain('gain.connect(context.destination);');
    expect(audio).toContain('gain.connect(getMasterGain(context));');
    expect(audio).toContain('export function unlockAudio(): boolean');
    // A closed context is recreated rather than reused.
    expect(audio).toContain("if (sharedContext && sharedContext.state !== 'closed') return sharedContext;");
  });

  it('exports every synthesized cue family and the opt-in ambient loop', () => {
    for (const name of [
      'playUiTick',
      'playSuccessChime',
      'playSoftCorrect',
      'playWrongFeedback',
      'playComboArpeggio',
      'playComboApplause',
      'playFullBloomBell',
      'playResultsFanfare',
      'startAmbientSound',
      'pauseAmbientSound',
      'stopAmbientSound',
      'isAmbientSoundActive',
      'ambientSoundLevel',
      'resetAudioSession',
    ]) {
      expect(audio, `audio.ts must export ${name}`).toContain(`export function ${name}(`);
    }
    // No recorded audio assets / network audio / speech synthesis in this layer.
    expect(audio).not.toMatch(/new Audio\s*\(/);
    expect(audio).not.toMatch(/\.(mp3|wav|ogg|m4a|aac|flac)\b/i);
    expect(audio).not.toMatch(/\bfetch\s*\(|XMLHttpRequest/);
    expect(audio).not.toContain('speechSynthesis');
    // Ambient is created with Web Audio nodes only.
    expect(audio).toContain('createWindBuffer');
    expect(audio).toContain('createOscillator');
    expect(audio).toContain('AMBIENT_CHIRP_INTERVAL_MS = 5200');
    expect(audio).toContain("state.context.state !== 'running'");
    // Ambient cleanup clears its interval and fades/stops its source.
    expect(audio).toContain('clearAmbientTimer');
    expect(audio).toContain('source?.stop(');
    // The module's own timers don't keep Node processes alive (tests/tools).
    expect(audio).toContain('unref');
  });

  it('keeps haptics in one Vibration-API module and fails soft', () => {
    expect(haptics).toContain("typeof candidate.vibrate === 'function'");
    expect(haptics).toContain('try {');
    expect(haptics).toContain('return false;');
    for (const cue of ['light:', 'correct:', 'wrong:', 'milestone:', "'full-bloom':", 'results:']) {
      expect(haptics).toContain(cue);
    }
    // Only the haptics module plays vibration patterns; the preferences module
    // merely feature-detects.
    expect(preferences).not.toContain('target.vibrate?.(');
    expect(effectsHost).not.toContain('navigator.vibrate');
    expect(useEffects).not.toContain('navigator.vibrate');
    expect(effectsRuntime).toContain('if (plan.haptic) vibrate(plan.haptic);');
  });

  it('guards audio namespace calls so a partial/broken platform never breaks the UI', () => {
    expect(effectsRuntime).toContain('function callAudio(');
    expect(effectsRuntime).toContain('if (typeof fn !== \'function\') return;');
    expect(effectsRuntime).toContain('try {');
    expect(effectsRuntime).toContain('} catch {');
    expect(effectsHost).toContain('function callAudio(');
    expect(effectsHost).toContain('if (typeof fn !== \'function\') return;');
    expect(effectsHost).toContain('try {');
    expect(effectsRuntime).toContain('prefersReducedMotion()');
    expect(effectsRuntime).toContain("document.visibilityState === 'hidden'");
  });
});

describe('R17 effect mapping, priority and rate limits (source rules)', () => {
  it('caps particles, orders effect priorities and hard-codes the single rich profile', () => {
    expect(effects).toContain('export const MAX_PARTICLES = 40;');
    expect(effects).toContain('export const MAX_AMBIENT_PARTICLES = 24;');
    expect(effects).toContain('export const MAX_ACTIVE_VISUAL_EFFECTS = 3;');
    expect(effects).not.toMatch(/intensity/i);
    expect(effects).toMatch(/'ui\.tick': 10,[\s\S]*'answer\.wrong': 20,[\s\S]*'answer\.correct': 22,[\s\S]*'combo\.milestone': 30,[\s\S]*'results\.complete': 35,[\s\S]*'garden\.full-bloom': 40,/);
    expect(effects).toContain('export const EFFECT_COOLDOWNS');
    expect(effects).toContain('export const EFFECT_HOLD_MS');
    // Restored single rich profile: the original counts are hard-coded and
    // routine answers have no visual; reduced motion still clamps to 8.
    expect(effects).toMatch(/perfect: 34,\s*great: 28,\s*good: 22,\s*fair: 16,\s*'keep-going': 10,/);
    expect(effects).toMatch(/10: 18,\s*20: 26,\s*30: 34,/);
    expect(effects).toContain('baseParticles: 36');
    expect(effects).toContain("sounds: ['combo-arpeggio', 'applause'],");
    expect(effects).toContain("if (rest.kind === 'press' && reducedMotion) return null;");
    expect(effects).toContain('particles = Math.min(particles, 8);');
    expect(effects).toContain('Math.min(MAX_PARTICLES, particles)');
    // The old Calm/Festive transforms are gone for good.
    expect(effects).not.toContain("correct-soft' : cue");
    expect(effects).not.toContain("cue !== 'applause'");
  });

  it('implements the shared channel with cooldown, active hold and priority checks', () => {
    expect(effects).toContain('export function createEffectController(');
    expect(effects).toContain('previous !== undefined &&');
    expect(effects).toContain('at - previous < EFFECT_COOLDOWNS[event.type]');
    expect(effects).toContain('if (at < activeUntil) {');
    expect(effects).toContain('if (plan.priority < activePriority) return null;');
    expect(effects).toContain("if (activePriority >= EFFECT_PRIORITIES['combo.milestone'])");
    expect(effects).toContain('activeUntil = at + plan.holdMs;');
    expect(effects).toContain('reset() {');
  });
});

describe('R17 app integration: one coherent moment per action', () => {
  it('mounts AudioUnlock before a single mount-wide EffectsHost', () => {
    const unlockAt = app.indexOf('<AudioUnlock />');
    const hostAt = app.indexOf('<EffectsHost />');
    expect(unlockAt).toBeGreaterThan(-1);
    expect(hostAt).toBeGreaterThan(unlockAt);
    expect(app.match(/<EffectsHost \/>/g)).toHaveLength(1);
    expect(app.match(/<AudioUnlock \/>/g)).toHaveLength(1);
    expect(audioUnlock).toContain("const UNLOCK_EVENTS = ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'click'] as const;");
    expect(audioUnlock).toContain('unlockAudio();');
    expect(audioUnlock).toContain('primeSpeech();');
  });

  it('routes every quiz answer/celebration through the mapper exactly once', () => {
    // The old direct feedback-audio imports are gone: all feedback now flows
    // through emitEffect so it is rate-limited and respects the switches.
    expect(quizPage).not.toMatch(/from '\.\.\/lib\/audio'/);
    expect(quizPage).not.toContain('playSuccessChime');
    expect(quizPage).not.toContain('playComboApplause');
    expect(quizPage).toContain("import { getComboTier } from '../lib/effects';");
    expect(quizPage).toContain("const { emit: emitEffect } = useEffects();");
    for (const eventType of ['answer.correct', 'answer.wrong', 'combo.milestone', 'results.complete']) {
      expect(quizPage.match(new RegExp(`type: '${eventType.replace('.', '\\.')}'`, 'g'))).toHaveLength(1);
    }
    // The results celebration is guarded to fire once per round on mount.
    expect(quizPage).toContain('resultsEffectRef');
    expect(quizPage).toContain('if (!finished || resultsEffectRef.current) return;');
    expect(quizPage).toContain('resultsEffectRef.current = true;');
    // Existing pronunciation/auto-play logic is still present and separate.
    expect(quizPage).toContain('speakWord(');
    expect(quizPage).toContain('autoPlayControl');
    // The quiz toolbar Sound effects switch drives the existing preference,
    // and never touches the auto-play/pronunciation switch.
    expect(quizPage).toContain('soundEffects={{ enabled: backgroundSound, onToggle: toggleBackgroundSound }}');
    expect(quizPage).toContain("const { backgroundSound, toggleBackgroundSound } = usePreferences();");
    expect(quizPage).toContain('m.quiz.soundEffectsAria');
    expect(quizPage).not.toContain('m.quiz.backgroundAria');
  });

  it('wires ambient particles to Home and library pages only, and full-bloom reveal to group/library pages', () => {
    expect(homePage).toContain('<AmbientParticles variant="home" />');
    expect(bankPage).toContain('<AmbientParticles variant="library" tone={bank} />');
    expect(groupPage).not.toContain('AmbientParticles');
    expect(bankPage).toContain('useFullBloomReveal(');
    expect(groupPage).toContain('useFullBloomReveal(');
    expect(useFullBloomReveal).toContain("const SEEN_KEY = 'ket-words:full-bloom-seen';");
    expect(useFullBloomReveal).toContain('if (plan) {');
    expect(useFullBloomReveal).toContain('seen.add(key);');
    expect(useFullBloomReveal).toContain("type: 'garden.full-bloom'");
    // Corrupted / non-array storage is tolerated.
    expect(useFullBloomReveal).toContain('Array.isArray(parsed)');
    expect(useFullBloomReveal).toContain('catch {');
  });

  it('tears the ambient loop down on unmount and follows visibility/Sound effects', () => {
    expect(effectsHost).toContain('if (ambientSound && backgroundSound) {');
    expect(effectsHost).toContain("if (hidden) callAudio('pauseAmbientSound', []);");
    expect(effectsHost).toContain("else callAudio('startAmbientSound', []);");
    expect(effectsHost).not.toContain('effectsIntensity');
    expect(effectsHost).toContain("callAudio('stopAmbientSound', []);");
    expect(effectsHost).toContain("callAudio('stopAmbientSound', [0]);");
    expect(effectsHost).toContain("window.addEventListener('pointerdown', handlePointerDown, { capture: true, passive: true });");
    expect(effectsHost).toContain("window.removeEventListener('pointerdown', handlePointerDown, true);");
    expect(usePageHidden).toContain("document.addEventListener('visibilitychange', update)");
    expect(usePageHidden).toContain("document.removeEventListener('visibilitychange', update)");
  });

  it('renders the decorative layers as aria-hidden and cleans timers on unmount', () => {
    expect(sensoryLayer).toContain('aria-hidden="true"');
    expect(sensoryLayer).toContain('MAX_ACTIVE_VISUAL_EFFECTS');
    expect(sensoryLayer).toContain('window.clearTimeout(timer)');
    expect(sensoryLayer).toContain("document.addEventListener('visibilitychange', handleVisibility)");
    expect(sensoryLayer).toContain("document.removeEventListener('visibilitychange', handleVisibility)");
    expect(sensoryLayer).toContain('next.slice(next.length - MAX_ACTIVE_VISUAL_EFFECTS)');
    // The layer renders no focusable/interactive or text content.
    expect(sensoryLayer).not.toMatch(/<(button|a |input|select|textarea)/);
    expect(sensoryLayer).not.toContain('tabIndex');
    expect(ambientParticles).toContain('aria-hidden="true"');
    expect(ambientParticles).toContain('usePageHidden()');
    expect(ambientParticles).toContain('is-paused');
    expect(ambientParticles).toContain('is-static');
    expect(ambientParticles).toContain('getAmbientParticleCount(reducedMotion)');
    expect(ambientParticles).not.toContain('effectsIntensity');
    expect(ambientParticles).not.toMatch(/<(button|a |input|select|textarea)/);
    // The sensory effect has no text nodes and no tabbable content either.
    expect(sensoryLayer).not.toContain('<p');
    expect(sensoryLayer).not.toContain('children');
  });
});

describe('R17 progress chart and full-bloom revisit safety (source)', () => {
  it('draws the 30-day chart once per mount and skips under reduced motion (no intensity branch)', () => {
    expect(dailyChart).toContain("const [drawing, setDrawing] = useState<boolean>(");
    expect(dailyChart).toContain('() => !reducedMotion');
    expect(dailyChart).not.toContain('effectsIntensity');
    expect(dailyChart).not.toContain("calm");
    expect(dailyChart).toContain('const timer = window.setTimeout(() => setDrawing(false), 1300);');
    expect(dailyChart).toContain('return () => window.clearTimeout(timer);');
    expect(dailyChart).toContain('if (reducedMotion) setDrawing(false);');
    expect(dailyChart).toContain("data-drawing={drawing ? 'true' : 'false'}");
    // The CSS draw relies on pathLength=1, so no geometry is measured at runtime.
    expect(dailyChart).toContain('pathLength={1}');
    expect(dailyChart.match(/pathLength=\{1\}/g)).toHaveLength(3);
    // Data or language changes do not re-trigger the animation: only the
    // initial state and two "stop now" transitions touch setDrawing.
    expect(dailyChart.match(/setDrawing\(/g)).toHaveLength(2);
  });

  it('has no dependency on the .qa folder or recorded audio assets in runtime source', () => {
    for (const [name, source] of Object.entries({
      audio,
      effects,
      effectsRuntime,
      haptics,
      sensoryLayer,
      ambientParticles,
      effectsHost,
      quizPage,
      preferences,
    })) {
      expect(source, `${name} must not reference .qa`).not.toMatch(/["'`][^"'`]*\.qa\//);
    }
    expect(packageJson).not.toMatch(/howler|tone|soundfont|webaudio|audio/);
    expect(audio).not.toMatch(/\.mp3|\.wav|\.ogg/i);
  });
});

describe('R17/R19 CSS: decorative layers, single rich profile, reduced motion', () => {
  const reduced = mediaBodies(css, '@media (prefers-reduced-motion: reduce)').join('\n');
  const lightReducedMotion = mediaBodies(css, '@media (max-width: 920px)').join('\n');

  it('keeps the overlay fixed and pointer-transparent with zero-size effect roots', () => {
    const layer = rule(css, '.sensory-layer');
    expect(layer).toMatch(/position:\s*fixed;/);
    expect(layer).toMatch(/inset:\s*0;/);
    expect(layer).toMatch(/z-index:\s*70;/);
    expect(layer).toMatch(/overflow:\s*hidden;/);
    expect(layer).toMatch(/pointer-events:\s*none;/);

    const effect = rule(css, '.sensory-effect');
    expect(effect).toMatch(/position:\s*absolute;/);
    expect(effect).toMatch(/width:\s*0;/);
    expect(effect).toMatch(/height:\s*0;/);
    expect(effect).toMatch(/pointer-events:\s*none;/);

    const core = rule(css, '.sensory-effect__core');
    expect(core).toMatch(/position:\s*absolute;/);
    expect(core).toMatch(/pointer-events:\s*none;/);

    // Every particle is absolutely positioned at a zero-size origin, so the
    // overlay cannot affect layout or scroll size.
    const particle = rule(css, '.sensory-particle');
    expect(particle).toMatch(/position:\s*absolute;/);
    expect(particle).toMatch(/top:\s*0;/);
    expect(particle).toMatch(/left:\s*0;/);
    expect(particle).toMatch(/will-change:\s*transform,\s*opacity;/);
  });

  it('animates petals with transform/opacity only (no layout-affecting keyframes)', () => {
    const fly = mediaBodies(css, '@keyframes sensory-particle-fly')[0] ?? '';
    expect(fly).toContain('opacity:');
    expect(fly).toContain('transform:');
    expect(fly).not.toMatch(/\b(top|left|right|bottom|width|height|margin|padding|font-size):/);

    const core = mediaBodies(css, '@keyframes sensory-core-bloom')[0] ?? '';
    expect(core).toContain('opacity:');
    expect(core).toContain('transform:');
    expect(core).not.toMatch(/\b(top|left|right|bottom|width|height|margin|padding):/);

    const press = mediaBodies(css, '@keyframes sensory-press-ring')[0] ?? '';
    expect(press).toContain('opacity:');
    expect(press).toContain('transform:');
    expect(press).not.toMatch(/\b(top|left|right|bottom|width|height|margin|padding):/);

    expect(animationNames(rule(css, '.sensory-particle')).join(' ')).toContain('sensory-particle-fly');
    expect(animationNames(rule(css, '.sensory-effect__core')).join(' ')).toContain('sensory-core-bloom');
    expect(animationNames(rule(css, '.sensory-press')).join(' ')).toContain('sensory-press-ring');
  });

  it('anchors the ambient layer inside Home/library without affecting layout', () => {
    expect(css).toMatch(
      /\.home-main,\s*\.library-main\s*\{\s*position:\s*relative;\s*isolation:\s*isolate;\s*\}/,
    );
    const ambient = rule(css, '.ambient-particles');
    expect(ambient).toMatch(/position:\s*absolute;/);
    expect(ambient).toMatch(/inset:\s*0;/);
    expect(ambient).toMatch(/z-index:\s*-1;/);
    expect(ambient).toMatch(/overflow:\s*hidden;/);
    expect(ambient).toMatch(/pointer-events:\s*none;/);
    const particle = rule(css, '.ambient-particle');
    expect(particle).toMatch(/position:\s*absolute;/);
    expect(particle).not.toMatch(/animation:[^;]*\b(top|left|width|height|margin|padding)\b/);
    expect(rule(css, '.ambient-particles.is-paused .ambient-particle')).toMatch(
      /animation-play-state:\s*paused;/,
    );
    const staticAmbient = rule(css, '.ambient-particles.is-static .ambient-particle');
    expect(staticAmbient).toMatch(/animation:\s*none;/);
    expect(staticAmbient).toMatch(/transform:\s*none;/);
  });

  it('has no intensity selectors or Calm/Festive static variants left in the stylesheet', () => {
    // One fixed rich profile: no html[data-effects-intensity] selectors, no
    // calm/festive/standard variants and no account-menu intensity group CSS.
    expect(css).not.toMatch(/data-effects-intensity/);
    expect(css).not.toContain('effects-intensity');
    expect(css).not.toMatch(/\.account-effects__intensity/);
    // The charts/effects/ambient stay motion-safe only via the reduced-motion
    // media query and the is-static/is-paused classes, never an intensity mode.
    expect(css).not.toMatch(/\bcalm\b/);
    expect(css).not.toMatch(/\bfestive\b/);
  });

  it('turns every effect, ambient and chart animation static under prefers-reduced-motion', () => {
    expect(reduced).not.toBe('');
    expect(reduced).toMatch(/\.sensory-effect \.sensory-particle\s*\{[^}]*animation:\s*none;/);
    expect(reduced).toMatch(/\.sensory-effect \.sensory-effect__core\s*\{[^}]*animation:\s*none;/);
    expect(reduced).toMatch(/\.sensory-effect \.sensory-press\s*\{[^}]*animation:\s*none;/);
    expect(reduced).toMatch(/\.ambient-particles \.ambient-particle\s*\{[^}]*animation:\s*none;/);
    expect(reduced).toMatch(/\.daily-chart__svg \.daily-chart__line[\s\S]*?animation:\s*none;/);
    // The still variants are actually visible (not invisible bursts).
    expect(reduced).toMatch(/\.sensory-effect \.sensory-particle\s*\{[^}]*opacity:\s*0\.82;/);
    expect(reduced).toMatch(/transform:\s*translate\(/);
    // The reduced-motion block does not disable the static ambient layer itself.
    expect(reduced).not.toMatch(/\.ambient-particles\s*\{[^}]*display:\s*none/);
    expect(lightReducedMotion).not.toContain('@media (prefers-reduced-motion');
  });

  it('keeps the one-time chart draw subtle and non-layout-affecting', () => {
    const line = rule(css, '.daily-chart__svg.is-drawing .daily-chart__line');
    expect(line).toMatch(/stroke-dasharray:\s*1;/);
    expect(line).toMatch(/stroke-dashoffset:\s*1;/);
    expect(line).toMatch(/animation:\s*daily-chart-line-draw/);
    const correct = rule(css, '.daily-chart__svg.is-drawing .daily-chart__line--correct');
    expect(correct).toMatch(/animation-delay:\s*0\.14s;/);
    const keyframes = mediaBodies(css, '@keyframes daily-chart-line-draw')[0] ?? '';
    expect(keyframes).toContain('stroke-dashoffset: 0;');
    expect(keyframes).not.toMatch(/\b(width|height|top|left|margin|padding):/);
    // There is no intensity-kill-switch rule left; the only animation disable
    // path is the reduced-motion media query above. The final geometry stays
    // visible because the default dash state is inert without .is-drawing.
    expect(css).not.toMatch(/html\[data-effects-intensity='calm'\]/);
  });

  it('styles the Effects section (without intensity) and keeps the account panel scrollable on short screens', () => {
    expect(css).toMatch(/\.account-effects\s*\{/);
    expect(css).toMatch(/\.account-effects__heading\s*\{/);
    // The removed intensity segmented control CSS must be gone.
    expect(css).not.toMatch(/\.account-effects__intensity\s*\{/);
    expect(css).not.toMatch(/\.account-effects__intensity\s+\.segmented-button/);
    const panel = rule(css, '.account-panel');
    expect(panel).toMatch(/max-height:\s*min\(78vh,\s*680px\);/);
    expect(panel).toMatch(/overflow-y:\s*auto;/);
    expect(panel).toMatch(/overscroll-behavior:\s*contain;/);
    // No expensive blur filters on the particle layers.
    expect(css).not.toMatch(/\.(sensory-particle|ambient-particle)[^{]*\{[^}]*filter:\s*blur/);
  });

  it('restores the rich particle CSS details and the approved fade-timing fix', () => {
    // 42px press ring.
    const press = rule(css, '.sensory-press');
    expect(press).toMatch(/width:\s*42px;/);
    expect(press).toMatch(/height:\s*42px;/);
    expect(press).toMatch(/margin:\s*-21px 0 0 -21px;/);
    expect(press).toMatch(/animation:\s*sensory-press-ring 420ms ease-out both;/);

    // Full-size petals (8px default, 1.5 ratio) with the retained 1100ms fade.
    const particle = rule(css, '.sensory-particle');
    expect(particle).toMatch(/width:\s*var\(--p-size, 8px\);/);
    expect(particle).toMatch(/height:\s*calc\(var\(--p-size, 8px\) \* 1\.5\);/);
    expect(particle).toMatch(/animation:\s*sensory-particle-fly var\(--p-duration, 1100ms\)/);
    expect(particle).toMatch(/opacity:\s*0;/);
    expect(particle).toMatch(/transform:\s*translate\(-50%, -50%\) rotate\(0deg\) scale\(0\.4\);/);
    expect(particle).toMatch(/border-radius:\s*75% 25% 75% 25%;/);

    // Restored sparkle glow, 68% core gradient and 1.6s combo core duration.
    expect(css).toMatch(/\.sensory-particle--sparkle\s*\{[^}]*box-shadow:\s*0 0 10px -1px/);
    expect(css).toMatch(/\.sensory-particle--sparkle\s*\{[^}]*height:\s*var\(--p-size, 8px\);/);
    const core = rule(css, '.sensory-effect__core');
    expect(core).toMatch(/transparent 68%/);
    expect(css).toMatch(/\.sensory-effect--combo \.sensory-effect__core\s*\{[^}]*animation-duration:\s*1\.6s;/);
    expect(core).toMatch(/animation:\s*sensory-core-bloom 1\.8s ease-out both;/);
  });

  it('has no transform/opacity rule that could hide the whole overlay from assistive tech', () => {
    // The overlay relies on aria-hidden at the DOM level; CSS never uses
    // visibility/display to make it interactive or focusable.
    const layer = rule(css, '.sensory-layer');
    expect(layer).not.toMatch(/display:\s*none/);
    expect(layer).not.toMatch(/visibility:\s*hidden/);
    expect(layer).not.toMatch(/pointer-events:\s*auto/);
    expect(css).not.toMatch(/\.sensory-layer[^{]*\{[^}]*pointer-events:\s*auto/);
  });
});
