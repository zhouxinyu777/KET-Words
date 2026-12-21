import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock3, Zap } from 'lucide-react';
import { SESSION_MODES } from '../types';
import type { BankId, Entry, SessionMode } from '../types';
import { testPath } from '../lib/banks';
import { MODE_INFO, getModeDescription, type RequestedCount } from '../lib/modes';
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
 * The test builder shared by library pages and group pages. Group scopes offer
 * 10, 20 and All (every entry in the group); whole-library scopes keep 10/20.
 * It only builds the URL; the quiz page starts the server session.
 */
export function TestLauncher({ bank, scopeId, scopeEntries, title, intro }: TestLauncherProps) {
  const headingId = useId();
  const [mode, setMode] = useState<SessionMode>('mixed');
  const [requestedCount, setRequestedCount] = useState<RequestedCount>(10);
  // Shuffle is the default for every test; it only changes question order.
  const [shuffle, setShuffle] = useState(true);

  const available = scopeEntries.length;
  const allowsAll = scopeId !== 'all';
  const usedCount =
    requestedCount === 'all' ? available : Math.min(requestedCount, available);
  const countChoices: CountChoice[] = [
    { value: 10, used: Math.min(10, available) },
    { value: 20, used: Math.min(20, available) },
    ...(allowsAll ? [{ value: 'all' as const, used: available }] : []),
  ];
  const minutes = Math.max(1, Math.round(usedCount * 0.2));

  return (
    <section className={`launcher dash-card bank-tone--${bank}`} aria-labelledby={headingId}>
      <div className="launcher__head">
        <div>
          <p className="eyebrow">
            <Zap size={13} aria-hidden="true" /> Quick test
          </p>
          <h2 id={headingId}>{title}</h2>
          <p className="launcher__intro">
            {intro ??
              'Smart selection gives extra attention to entries you have not learned yet.'}
          </p>
        </div>
        <div className="launcher__estimate" aria-label={`About ${minutes} minutes`}>
          <Clock3 size={16} aria-hidden="true" />
          <span>About {minutes} min</span>
        </div>
      </div>

      <div className="launcher__controls">
        <div className="choice-group" role="group" aria-label="Question style">
          <p className="choice-group__label">Question style</p>
          <div className="mode-choice-grid">
            {SESSION_MODES.map((option) => (
              <button
                key={option}
                type="button"
                className={`mode-choice${mode === option ? ' is-selected' : ''}`}
                aria-pressed={mode === option}
                onClick={() => setMode(option)}
              >
                <span className="mode-choice__icon" aria-hidden="true">
                  <ModeIcon mode={option} size={18} />
                </span>
                <span className="mode-choice__text">
                  <strong>{MODE_INFO[option].name}</strong>
                  <span>{getModeDescription(option, bank)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="choice-group" role="group" aria-label="Number of questions">
          <p className="choice-group__label">Questions</p>
          <div className="count-choice-row">
            {countChoices.map((choice) => {
              const active = requestedCount === choice.value;
              const label = choice.value === 'all' ? 'All' : String(choice.value);
              const detail =
                choice.value === 'all'
                  ? `All ${choice.used} entries in this ${bank === 'roots' ? 'group' : bank === 'units' ? 'unit' : 'topic'}`
                  : `${choice.used} ${choice.used === 1 ? 'question' : 'questions'}`;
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
            <p className="choice-group__hint">
              Every entry in this group: {available} questions in total.
            </p>
          )}
          {!allowsAll && (
            <p className="choice-group__hint">
              Whole-library tests use 10 or 20 questions.
            </p>
          )}
        </div>

        <div className="choice-group" role="group" aria-label="Word order">
          <p className="choice-group__label">Word order</p>
          <ToggleSwitch
            className="launcher__shuffle"
            label="Shuffle words"
            hint="Randomise the order of questions in this test"
            checked={shuffle}
            onChange={setShuffle}
          />
        </div>
      </div>

      <div className="launcher__footer">
        <p>
          <strong>{usedCount} questions</strong>
          <span>
            {' '}
            · {MODE_INFO[mode].name} · {available} available
          </span>
        </p>
        <Link className="btn-primary" to={testPath(bank, scopeId, mode, requestedCount, shuffle)}>
          Start test <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}