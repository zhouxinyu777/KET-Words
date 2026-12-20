import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock3, Zap } from 'lucide-react';
import { SESSION_MODES } from '../types';
import type { BankId, Entry, SessionMode } from '../types';
import { testPath } from '../lib/banks';
import { MODE_INFO, SESSION_COUNTS, getModeDescription } from '../lib/modes';
import { ModeIcon } from './BankIcon';

interface TestLauncherProps {
  bank: BankId;
  /** "all" for a whole library, or a group id. */
  scopeId: string;
  scopeEntries: readonly Entry[];
  title: string;
  intro?: string;
}

/**
 * The test builder shared by library pages and group pages. It only builds the
 * URL; the quiz page validates the path and turns it into questions.
 */
export function TestLauncher({ bank, scopeId, scopeEntries, title, intro }: TestLauncherProps) {
  const headingId = useId();
  const [mode, setMode] = useState<SessionMode>('mixed');
  const [requestedCount, setRequestedCount] = useState<number>(SESSION_COUNTS[0]);

  const available = scopeEntries.length;
  const usedCount = Math.min(requestedCount, available);
  const countChoices = SESSION_COUNTS.map((requested) => ({
    requested,
    used: Math.min(requested, available),
  })).filter(
    (choice, index, all) => all.findIndex((item) => item.used === choice.used) === index,
  );
  const minutes = Math.max(1, Math.round(usedCount * 0.2));

  function countLabel(used: number): string {
    return used === available && available < 20 ? `All ${used}` : `${used} questions`;
  }

  return (
    <section className={`launcher panel bank-tone--${bank}`} aria-labelledby={headingId}>
      <div className="launcher__head">
        <div>
          <p className="eyebrow">
            <Zap size={14} aria-hidden="true" /> Quick test
          </p>
          <h2 id={headingId}>{title}</h2>
          <p className="launcher__intro">
            {intro ??
              'Smart selection gives extra attention to entries you have not mastered yet.'}
          </p>
        </div>
        <div className="launcher__estimate" aria-label={`About ${minutes} minutes`}>
          <Clock3 size={17} aria-hidden="true" />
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
                  <ModeIcon mode={option} size={19} />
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
              const active = usedCount === choice.used;
              return (
                <button
                  key={choice.requested}
                  type="button"
                  className={`count-choice${active ? ' is-selected' : ''}`}
                  aria-pressed={active}
                  onClick={() => setRequestedCount(choice.requested)}
                >
                  {countLabel(choice.used)}
                </button>
              );
            })}
          </div>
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
        <Link className="btn btn--accent" to={testPath(bank, scopeId, mode, requestedCount)}>
          Start test <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
