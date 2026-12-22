import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock3, Zap } from 'lucide-react';
import { SESSION_MODES } from '../types';
import type { BankId, Entry, SessionMode } from '../types';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { testPath } from '../lib/banks';
import {
  GROUP_SESSION_COUNTS,
  SESSION_COUNTS,
  getModeDescription,
  normalizeDefaultMode,
  type RequestedCount,
} from '../lib/modes';
import { ModeIcon } from './BankIcon';
import { ToggleSwitch } from './ToggleSwitch';

interface TestLauncherProps {
  bank: BankId;
  /** "all" for a whole library, or a group id. */
  scopeId: string;
  scopeEntries: readonly Entry[];
  title: string;
  intro?: string;
}

interface CountChoice {
  value: RequestedCount;
  used: number;
}

/**
 * The test builder shared by library pages and group pages. Whole-library
 * scopes offer 10, 20, 30 and 50 questions; group scopes offer 10, 20, 30 and
 * All (every entry in the group). The options come from SESSION_COUNTS and
 * GROUP_SESSION_COUNTS so the buttons cannot drift from the shared allow-list.
 * It only builds the URL; the quiz page starts the server session.
 *
 * The selected mode follows the account's default mode until the learner picks
 * a mode for this test; that per-test override wins until the launcher unmounts.
 */
export function TestLauncher({ bank, scopeId, scopeEntries, title, intro }: TestLauncherProps) {
  const { m } = useI18n();
  const { user } = useAuth();
  const headingId = useId();
  const accountDefaultMode = normalizeDefaultMode(user?.defaultMode);
  const [modeOverride, setModeOverride] = useState<SessionMode | null>(null);
  const mode = modeOverride ?? accountDefaultMode;
  const [requestedCount, setRequestedCount] = useState<RequestedCount>(10);
  // Shuffle is the default for every test; it only changes question order.
  const [shuffle, setShuffle] = useState(true);

  const available = scopeEntries.length;
  const allowsAll = scopeId !== 'all';
  const usedCount =
    requestedCount === 'all' ? available : Math.min(requestedCount, available);
  const countValues: readonly RequestedCount[] = allowsAll
    ? [...GROUP_SESSION_COUNTS, 'all']
    : SESSION_COUNTS;
  const countChoices: CountChoice[] = countValues.map((value) => ({
    value,
    used: value === 'all' ? available : Math.min(value, available),
  }));
  const minutes = Math.max(1, Math.round(usedCount * 0.2));
  const scopeNoun = m.banks[bank].scopeNoun;

  return (
    <section className={`launcher dash-card bank-tone--${bank}`} aria-labelledby={headingId}>
      <div className="launcher__head">
        <div>
          <p className="eyebrow">
            <Zap size={13} aria-hidden="true" /> {m.launcher.eyebrow}
          </p>
          <h2 id={headingId}>{title}</h2>
          <p className="launcher__intro">{intro ?? m.launcher.defaultIntro}</p>
        </div>
        <div className="launcher__estimate" aria-label={m.launcher.estimateAria(minutes)}>
          <Clock3 size={16} aria-hidden="true" />
          <span>{m.launcher.estimate(minutes)}</span>
        </div>
      </div>

      <div className="launcher__controls">
        <div className="choice-group" role="group" aria-label={m.launcher.questionStyleAria}>
          <p className="choice-group__label">{m.launcher.questionStyleLabel}</p>
          <div className="mode-choice-grid">
            {SESSION_MODES.map((option) => (
              <button
                key={option}
                type="button"
                className={`mode-choice${mode === option ? ' is-selected' : ''}`}
                aria-pressed={mode === option}
                onClick={() => setModeOverride(option)}
              >
                <span className="mode-choice__icon" aria-hidden="true">
                  <ModeIcon mode={option} size={18} />
                </span>
                <span className="mode-choice__text">
                  <strong>{m.modes[option].name}</strong>
                  <span>{getModeDescription(option, bank, m)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="choice-group" role="group" aria-label={m.launcher.questionsAria}>
          <p className="choice-group__label">{m.launcher.questionsLabel}</p>
          <div className="count-choice-row">
            {countChoices.map((choice) => {
              const active = requestedCount === choice.value;
              const label = choice.value === 'all' ? m.launcher.all : String(choice.value);
              const detail =
                choice.value === 'all'
                  ? m.launcher.allScopeTitle(choice.used, scopeNoun)
                  : m.launcher.questionCount(choice.used);
              return (
                <button
                  key={String(choice.value)}
                  type="button"
                  className={`count-choice${active ? ' is-selected' : ''}`}
                  aria-pressed={active}
                  title={detail}
                  onClick={() => setRequestedCount(choice.value)}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {allowsAll && requestedCount === 'all' && (
            <p className="choice-group__hint">{m.launcher.allHint(available)}</p>
          )}
          {!allowsAll && <p className="choice-group__hint">{m.launcher.libraryOnlyHint}</p>}
        </div>

        <div className="choice-group" role="group" aria-label={m.launcher.wordOrderAria}>
          <p className="choice-group__label">{m.launcher.wordOrderLabel}</p>
          <ToggleSwitch
            className="launcher__shuffle"
            label={m.launcher.shuffleLabel}
            hint={m.launcher.shuffleHint}
            checked={shuffle}
            onChange={setShuffle}
          />
        </div>
      </div>

      <div className="launcher__footer">
        <p>
          <strong>{m.launcher.questionCount(usedCount)}</strong>
          <span>{m.launcher.footerMode(m.modes[mode].name, available)}</span>
        </p>
        <Link className="btn-primary" to={testPath(bank, scopeId, mode, requestedCount, shuffle)}>
          {m.launcher.startTest} <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
