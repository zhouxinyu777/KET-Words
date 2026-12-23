import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useProgress } from '../context/ProgressContext';
import { useVocab } from '../context/VocabContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useI18n } from '../i18n/I18nContext';
import { SESSION_MODES } from '../types';
import type { SessionMode } from '../types';
import { mistakesTestPath } from '../lib/banks';
import { normalizeDefaultMode } from '../lib/modes';
import { AudioButton } from '../components/AudioButton';
import { ModeIcon } from '../components/BankIcon';
import { Gloss } from '../components/Gloss';
import { StatusPill } from '../components/ProgressUi';
import { ToggleSwitch } from '../components/ToggleSwitch';

/**
 * Review page for active mistakes. A mistake is cleared only by two consecutive
 * correct answers in Mistakes re-tests — not by answering correctly elsewhere
 * or by reaching LEARNED. The server returns every active row, including
 * globally learned-but-active entries; the list shows their real learned status.
 *
 * "Re-test all mistakes" starts a server session over every active mistake.
 * The re-test mode starts from the account's default mode and follows it until
 * the learner explicitly picks a different mode for this re-test.
 */
export function MistakesPage() {
  const { m } = useI18n();
  useDocumentTitle(m.mistakes.heading);
  const { user } = useAuth();
  const { store } = useVocab();
  const { mistakes } = useProgress();
  const accountDefaultMode = normalizeDefaultMode(user?.defaultMode);
  const [modeOverride, setModeOverride] = useState<SessionMode | null>(null);
  const mode = modeOverride ?? accountDefaultMode;
  // Every test shuffles by default; the switch is carried into the re-test URL.
  const [shuffle, setShuffle] = useState(true);
  const count = mistakes.length;

  return (
    <div className="mistakes-main">
      <header className="progress-head">
        <div>
          <h1>{m.mistakes.heading}</h1>
          <p>{m.mistakes.lead}</p>
        </div>
        <span className="mistakes-count" role="status" aria-live="polite">
          <strong>{count}</strong> {m.mistakes.activeCount(count)}
        </span>
      </header>

      <section className="dash-card mistakes-retest" aria-labelledby="retest-heading">
        <div className="dash-head">
          <h2 id="retest-heading">{m.mistakes.retestHeading}</h2>
          <span className="dash-head-meta">
            {count > 0 ? m.mistakes.toReview(count) : m.mistakes.allClear}
          </span>
        </div>

        {count > 0 ? (
          <>
            <p className="mistakes-lead">{m.mistakes.retestLead}</p>
            <div className="choice-group" role="group" aria-label={m.launcher.questionStyleAria}>
              <p className="choice-group__label">{m.launcher.questionStyleLabel}</p>
              <div className="mode-choice-grid mistakes-modes">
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
                      <span>{m.modes[option].description}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div className="choice-group mistakes-options" role="group" aria-label={m.launcher.wordOrderAria}>
              <p className="choice-group__label">{m.launcher.wordOrderLabel}</p>
              <ToggleSwitch
                label={m.launcher.shuffleLabel}
                hint={m.mistakes.shuffleHint}
                checked={shuffle}
                onChange={setShuffle}
              />
            </div>
            <div className="mistakes-retest__footer">
              <p>
                <strong>{m.launcher.questionCount(count)}</strong>
                <span>{m.mistakes.retestFooterMode(m.modes[mode].name)}</span>
              </p>
              <Link className="btn-primary" to={mistakesTestPath(mode, shuffle)}>
                {m.mistakes.retestHeading} <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
          </>
        ) : (
          <div className="empty-panel">
            <Sparkles size={20} aria-hidden="true" />
            <p>{m.mistakes.retestEmpty}</p>
          </div>
        )}
      </section>

      <section className="dash-card" aria-labelledby="mistakes-list-heading">
        <div className="dash-head">
          <h2 id="mistakes-list-heading">{m.mistakes.listHeading}</h2>
          <span className="dash-head-meta">
            {count > 0 ? m.mistakes.listEntries(count) : m.mistakes.nothingToReview}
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
                          label={m.common.listenTo(entry.term)}
                          size={15}
                        />
                      )}
                    </div>
                    <Gloss pos={entry.pos} clue={entry.clue} className="entry-row__gloss" />
                  </div>
                  <div className="mistake-row__meta">
                    <span className="mistake-row__count">
                      {mistake.mistakeCount === 1
                        ? m.mistakes.missedOnce
                        : m.mistakes.missedTimes(mistake.mistakeCount)}
                    </span>
                    <span
                      title={
                        mistake.progress.learned
                          ? m.mistakes.learnedStillActive
                          : undefined
                      }
                    >
                      <StatusPill status={mistake.progress.learned ? 'learned' : 'learning'} />
                    </span>
                    <Link className="text-link" to={groupPathTo}>
                      {group?.title ?? m.mistakes.openGroup}
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="empty-panel">
            <Sparkles size={20} aria-hidden="true" />
            <p>{m.mistakes.emptyList}</p>
          </div>
        )}
      </section>
    </div>
  );
}
