import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { useVocab } from '../context/VocabContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { SESSION_MODES } from '../types';
import type { SessionMode } from '../types';
import { mistakesTestPath } from '../lib/banks';
import { MODE_INFO } from '../lib/modes';
import { AudioButton } from '../components/AudioButton';
import { ModeIcon } from '../components/BankIcon';
import { Gloss } from '../components/Gloss';
import { StreakPips } from '../components/ProgressUi';
import { ToggleSwitch } from '../components/ToggleSwitch';

/**
 * Review page for active mistakes (wrong-answered entries that are not yet
 * LEARNED). "Re-test all mistakes" starts a server session over every active
 * mistake; entries answered correctly twice in a row leave this list.
 */
export function MistakesPage() {
  useDocumentTitle('Mistakes');
  const { store } = useVocab();
  const { mistakes } = useProgress();
  const [mode, setMode] = useState<SessionMode>('mixed');
  // Every test shuffles by default; the switch is carried into the re-test URL.
  const [shuffle, setShuffle] = useState(true);
  const count = mistakes.length;

  return (
    <div className="mistakes-main">
      <header className="progress-head">
        <div>
          <h1>Mistakes</h1>
          <p>Wrong answers stay here until you answer them correctly twice in a row.</p>
        </div>
        <span className="mistakes-count" role="status" aria-live="polite">
          <strong>{count}</strong> active {count === 1 ? 'mistake' : 'mistakes'}
        </span>
      </header>

      <section className="dash-card mistakes-retest" aria-labelledby="retest-heading">
        <div className="dash-head">
          <h2 id="retest-heading">Re-test all mistakes</h2>
          <span className="dash-head-meta">{count > 0 ? `${count} to review` : 'All clear'}</span>
        </div>

        {count > 0 ? (
          <>
            <p className="mistakes-lead">
              A re-test runs every active mistake once. Answer an entry correctly twice in a
              row to mark it LEARNED and clear it from this list.
            </p>
            <div className="choice-group" role="group" aria-label="Question style">
              <p className="choice-group__label">Question style</p>
              <div className="mode-choice-grid mistakes-modes">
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
                      <span>{MODE_INFO[option].description}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div className="choice-group mistakes-options" role="group" aria-label="Word order">
              <p className="choice-group__label">Word order</p>
              <ToggleSwitch
                label="Shuffle words"
                hint="Randomise the order of questions in this re-test"
                checked={shuffle}
                onChange={setShuffle}
              />
            </div>
            <div className="mistakes-retest__footer">
              <p>
                <strong>
                  {count} {count === 1 ? 'question' : 'questions'}
                </strong>
                <span> · {MODE_INFO[mode].name} · re-tests all active mistakes</span>
              </p>
              <Link className="btn-primary" to={mistakesTestPath(mode, shuffle)}>
                Re-test all mistakes <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
          </>
        ) : (
          <div className="empty-panel">
            <Sparkles size={20} aria-hidden="true" />
            <p>
              No active mistakes right now. Wrong answers stay here until you answer them
              correctly twice in a row.
            </p>
          </div>
        )}
      </section>

      <section className="dash-card" aria-labelledby="mistakes-list-heading">
        <div className="dash-head">
          <h2 id="mistakes-list-heading">Active mistakes</h2>
          <span className="dash-head-meta">
            {count > 0 ? `${count} ${count === 1 ? 'entry' : 'entries'}` : 'Nothing to review'}
          </span>
        </div>

        {count > 0 ? (
          <ul className="mistake-list">
            {mistakes.map((mistake) => {
              const { entry } = mistake;
              const group = store.getEntryGroup(entry);
              const groupPathTo = store.getGroupPathForEntry(entry);
              return (
                <li className="mistake-row" key={mistake.entryId}>
                  <div className="mistake-row__main">
                    <div className="entry-row__word">
                      <Link className="entry-row__term" to={groupPathTo}>
                        {entry.term}
                      </Link>
                      {entry.bank !== 'roots' && (
                        <AudioButton
                          text={entry.term}
                          label={`Listen to ${entry.term}`}
                          size={15}
                        />
                      )}
                    </div>
                    <Gloss pos={entry.pos} clue={entry.clue} className="entry-row__gloss" />
                  </div>
                  <div className="mistake-row__meta">
                    <span className="mistake-row__count">
                      {mistake.mistakeCount === 1
                        ? 'Missed once'
                        : `Missed ${mistake.mistakeCount} times`}
                    </span>
                    <StreakPips
                      streak={mistake.progress.correctStreak}
                      label={`${entry.term}: ${Math.min(mistake.progress.correctStreak, 2)} correct in a row; 2 marks it learned`}
                    />
                    <Link className="text-link" to={groupPathTo}>
                      {group?.title ?? 'Open group'}
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="empty-panel">
            <Sparkles size={20} aria-hidden="true" />
            <p>
              No active mistakes. Wrong answers will appear here until you&rsquo;ve answered them
              correctly twice in a row.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
