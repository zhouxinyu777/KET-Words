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

describe('R17 effects preferences are device-local and preserve Sound effects semantics', () => {
  it('keeps the existing backgroundSound key and adds the three new local keys', () => {
    for (const key of [
      'ket-words:background-sound',
      'ket-words:effects-intensity',
      'ket-words:ambient-sound',
      'ket-words:haptics',
    ]) {
      expect(preferences).toContain(`'${key}'`);
    }
    expect(preferences).toContain("const EFFECTS_INTENSITY_KEY = 'ket-words:effects-intensity';");
    expect(preferences).toContain("const AMBIENT_SOUND_KEY = 'ket-words:ambient-sound';");
    expect(preferences).toContain("const HAPTICS_KEY = 'ket-words:haptics';");
    // Sound effects is literally the old backgroundSound preference.
    expect(preferences).toContain('soundEffects: backgroundSound,');
    expect(preferences).toContain("window.localStorage.getItem(BACKGROUND_SOUND_KEY) !== '0'");
  });

  it('defaults Standard / sounds on / ambient off / haptics on-where-supported and guards bad storage', () => {
    expect(preferences).toMatch(/readEffectsIntensity\(\)[\s\S]*?return 'standard';/);
    expect(preferences).toMatch(/isEffectsIntensity\(stored\)\s*\?\s*stored\s*:\s*'standard'/);
    expect(preferences).toContain("window.localStorage.getItem(AMBIENT_SOUND_KEY) === '1'");
    expect(preferences).toMatch(/readHaptics\(supported: boolean\)[\s\S]*?return supported;/);
    expect(preferences).toContain("typeof candidate.vibrate === 'function'");
    // Every storage read/write is guarded with try/catch (theme + four new/old
    // preferences are read through guarded helpers, and each write is wrapped).
    expect(preferences.match(/localStorage\.getItem\(/g)).toHaveLength(5);
    expect(preferences.match(/catch \{/g)!.length).toBeGreaterThanOrEqual(9);
    for (const key of ['EFFECTS_INTENSITY', 'BACKGROUND_SOUND', 'AMBIENT_SOUND', 'HAPTICS']) {
      expect(preferences).toContain(`localStorage.setItem(${key}_KEY`);
    }
    // The intensity is mirrored onto <html> for the CSS Calm/Festive variants.
    expect(preferences).toContain('document.documentElement.dataset.effectsIntensity = effectsIntensity;');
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

  it('renders one accessible Effects region with labelled controls', () => {
    expect(effectsSection).toContain('aria-labelledby="account-effects-heading"');
    expect(effectsSection).toContain('<h3 id="account-effects-heading"');
    expect(effectsSection).toContain('role="group"');
    expect(effectsSection).toContain('aria-labelledby="account-effects-intensity-label"');
    expect(effectsSection).toContain('aria-describedby="account-effects-intensity-hint"');
    expect(effectsSection).toContain('aria-pressed={effectsIntensity === option}');
    expect(effectsSection).toContain('type="button"');
    for (const label of ['soundEffectsLabel', 'ambientSoundLabel', 'hapticsLabel']) {
      expect(effectsSection).toContain(`aria-label={m.account.${label}}`);
    }
    expect(effectsSection).toContain('type="checkbox"');
    // Wrapped labels associate each checkbox without extra htmlFor plumbing.
    expect(effectsSection).not.toContain('htmlFor=');
    // Haptics explains the capability fallback.
    expect(effectsSection).toContain('hapticsSupported ? m.account.hapticsHint : m.account.hapticsUnsupportedHint');
  });

  it('wires the controls only to local preference setters, never to account PATCH calls', () => {
    expect(effectsSection).toContain('setEffectsIntensity(option)');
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

  it('ships complete EN and 中文 Effects copy with no legacy Background labels', () => {
    const keys = [
      'effectsHeading',
      'effectsHint',
      'effectsIntensityLabel',
      'effectsIntensityHint',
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
      expect(language).toMatch(/intensity:\s*\{[\s\S]*?calm:[\s\S]*?standard:[\s\S]*?festive:/);
      // The quiz toolbar rename is complete in both languages.
      expect(language).toContain('soundEffectsTitle:');
      expect(language).toContain('soundEffectsLabel:');
      expect(language).toContain('soundEffectsAria:');
      expect(language).not.toContain('backgroundLabel:');
      expect(language).not.toContain('backgroundAria:');
    }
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
  it('caps particles and orders effect priorities', () => {
    expect(effects).toContain('export const MAX_PARTICLES = 40;');
    expect(effects).toContain('export const MAX_AMBIENT_PARTICLES = 24;');
    expect(effects).toContain('export const MAX_ACTIVE_VISUAL_EFFECTS = 3;');
    expect(effects).toContain("export const DEFAULT_EFFECTS_INTENSITY: EffectsIntensity = 'standard';");
    expect(effects).toMatch(/'ui\.tick': 10,[\s\S]*'answer\.wrong': 20,[\s\S]*'answer\.correct': 22,[\s\S]*'combo\.milestone': 30,[\s\S]*'results\.complete': 35,[\s\S]*'garden\.full-bloom': 40,/);
    expect(effects).toContain('export const EFFECT_COOLDOWNS');
    expect(effects).toContain('export const EFFECT_HOLD_MS');
    // Calm/Festive transform rules, reduced-motion clamp, and hard clamps.
    expect(effects).toContain("(cue === 'correct' ? 'correct-soft' : cue)");
    expect(effects).toContain("filter((cue) => cue !== 'applause')");
    expect(effects).toContain("if (rest.kind === 'press' && (reducedMotion || intensity === 'calm')) return null;");
    expect(effects).toContain('Math.min(MAX_PARTICLES, particles)');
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
    expect(effectsHost).toContain("else callAudio('startAmbientSound', [effectsIntensity]);");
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
    expect(ambientParticles).toContain('getAmbientParticleCount(effectsIntensity, reducedMotion)');
    expect(ambientParticles).not.toMatch(/<(button|a |input|select|textarea)/);
    // The sensory effect has no text nodes and no tabbable content either.
    expect(sensoryLayer).not.toContain('<p');
    expect(sensoryLayer).not.toContain('children');
  });
});

describe('R17 progress chart and full-bloom revisit safety (source)', () => {
  it('draws the 30-day chart once per mount and skips under Calm/reduced motion', () => {
    expect(dailyChart).toContain("const [drawing, setDrawing] = useState<boolean>(");
    expect(dailyChart).toContain("() => !reducedMotion && effectsIntensity !== 'calm'");
    expect(dailyChart).toContain('const timer = window.setTimeout(() => setDrawing(false), 1300);');
    expect(dailyChart).toContain('return () => window.clearTimeout(timer);');
    expect(dailyChart).toContain("if (reducedMotion || effectsIntensity === 'calm') setDrawing(false);");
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

describe('R17 CSS: decorative layers, Calm/Festive, reduced motion', () => {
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

  it('has explicit Calm static variants for effects, ambient layer and chart', () => {
    const calm = "html\\[data-effects-intensity='calm'\\]";
    // The effect core/press/particle animation kill-switch is a grouped rule.
    expect(css).toMatch(
      new RegExp(
        `${calm}\\s+\\.sensory-effect\\s+\\.sensory-particle,\\s*` +
          `${calm}\\s+\\.sensory-effect\\s+\\.sensory-effect__core,\\s*` +
          `${calm}\\s+\\.sensory-effect\\s+\\.sensory-press\\s*\\{[^}]*animation:\\s*none;`,
      ),
    );
    expect(
      rule(css, "html[data-effects-intensity='calm'] .ambient-particles .ambient-particle"),
    ).toMatch(/animation:\s*none;/);
    // The chart line/area/point animation kill-switch is another grouped rule.
    expect(css).toMatch(
      new RegExp(
        `${calm}\\s+\\.daily-chart__svg\\s+\\.daily-chart__line,[\\s\\S]*?` +
          `animation:\\s*none;`,
      ),
    );
    // Calm effect particles are placed statically at their offsets.
    const calmParticle = rule(css, "html[data-effects-intensity='calm'] .sensory-effect .sensory-particle");
    expect(calmParticle).toContain('--p-x');
    expect(calmParticle).toContain('--p-y');
    expect(calmParticle).toContain('transform:');
    // There is no Festive-only animation rule that could leak into Calm; Festive
    // richness comes from the JS particle counts and audio volumes.
    expect(css).not.toMatch(/data-effects-intensity=['"]festive['"]/);
    expect(css).not.toMatch(/data-effects-intensity=['"]standard['"]/);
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
    // Calm disables the draw entirely and leaves the final geometry visible.
    expect(css).toMatch(
      /html\[data-effects-intensity='calm'\]\s+\.daily-chart__svg\s+\.daily-chart__line,[\s\S]*?stroke-dasharray:\s*none;[\s\S]*?stroke-dashoffset:\s*0;[\s\S]*?animation:\s*none;/,
    );
  });

  it('styles the Effects section and keeps the account panel scrollable on short screens', () => {
    expect(css).toMatch(/\.account-effects\s*\{/);
    expect(css).toMatch(/\.account-effects__heading\s*\{/);
    expect(css).toMatch(/\.account-effects__intensity\s*\{/);
    expect(css).toMatch(/\.account-effects__intensity\s+\.segmented-button\s*\{[^}]*flex:\s*1 1 0;/);
    const panel = rule(css, '.account-panel');
    expect(panel).toMatch(/max-height:\s*min\(78vh,\s*680px\);/);
    expect(panel).toMatch(/overflow-y:\s*auto;/);
    expect(panel).toMatch(/overscroll-behavior:\s*contain;/);
    // No expensive blur filters on the particle layers.
    expect(css).not.toMatch(/\.(sensory-particle|ambient-particle)[^{]*\{[^}]*filter:\s*blur/);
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
