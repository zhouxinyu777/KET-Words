import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BadgeCheck,
  BookOpen,
  Flame,
  RotateCcw,
  Sparkles,
  Target,
} from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { BankId } from '../types';
import { BANK_ENTRIES, ALL_ENTRIES, getEntryGroup } from '../lib/vocab';
import { BANK_META, BANK_ORDER, groupPath } from '../lib/banks';
import {
  formatCount,
  formatSharePercent,
  getAnswerSummary,
  getCollectionStats,
  getEntryAccuracy,
  getModeAccuracies,
  getOverview,
  getReviewEntries,
} from '../lib/stats';

import { BankIcon, ModeIcon } from '../components/BankIcon';
import { Gloss } from '../components/Gloss';
import { MasteryDots, ProgressBar } from '../components/Mastery';
import { MasterySummary } from '../components/MasteryRing';
import { SessionList } from '../components/SessionList';
import { StatCard } from '../components/StatCard';

type BankFilter = 'all' | BankId;

export function ProgressPage() {
  useDocumentTitle('Progress');
  const { progress, resetProgress } = useProgress();
  const [bankFilter, setBankFilter] = useState<BankFilter>('all');
  const [confirmingReset, setConfirmingReset] = useState(false);

  const activeBank = bankFilter === 'all' ? undefined : bankFilter;
  const entries = activeBank ? BANK_ENTRIES[activeBank] : ALL_ENTRIES;
  const collection = getCollectionStats(entries, progress);
  const answers = getAnswerSummary(progress, activeBank);
  const overview = getOverview(ALL_ENTRIES, progress);
  const modeAccuracies = getModeAccuracies(progress, activeBank);
  const reviewEntries = getReviewEntries(entries, progress, 6);
  const visibleSessions = progress.sessions
    .filter((session) => activeBank === undefined || session.bank === activeBank)
    .slice(0, 6);
  const hasAnyProgress = Object.keys(progress.entries).length > 0 || progress.totalSessions > 0;

  function handleReset() {
    resetProgress();
    setConfirmingReset(false);
    setBankFilter('all');
  }

  return (
    <div className={`page-stack progress-page${activeBank ? ` bank-tone--${activeBank}` : ''}`}>
      <header className="page-heading">
        <div>
          <p className="eyebrow">Your learning record</p>
          <h1>Progress</h1>
          <p className="page-heading__lead">
            Every test is saved in this browser. Watch entries move from new to mastered.
          </p>
        </div>
        <div className="page-heading__aside">
          <span className="streak-pill">
            <Flame size={16} aria-hidden="true" />
            {overview.streak} {overview.streak === 1 ? 'day' : 'days'} streak
          </span>
        </div>
      </header>

      <div className="segmented" role="group" aria-label="Choose a library for these statistics">
        <button
          type="button"
          className={`segmented__button${bankFilter === 'all' ? ' is-active' : ''}`}
          aria-pressed={bankFilter === 'all'}
          onClick={() => setBankFilter('all')}
        >
          All libraries
        </button>
        {BANK_ORDER.map((bank) => (
          <button
            key={bank}
            type="button"
            className={`segmented__button bank-tone--${bank}${
              bankFilter === bank ? ' is-active' : ''
            }`}
            aria-pressed={bankFilter === bank}
            onClick={() => setBankFilter(bank)}
          >
            <BankIcon bank={bank} size={16} aria-hidden="true" />
            {BANK_META[bank].navLabel}
          </button>
        ))}
      </div>

      <section className="stat-grid" aria-label="Selected library summary">
        <StatCard
          icon={BookOpen}
          tone="green"
          label="Entries explored"
          value={formatCount(collection.explored)}
          unit={`/ ${formatCount(collection.totalEntries)}`}
          hint={`${formatSharePercent(collection.exploredPercent, collection.explored > 0)}% of this collection`}
        />
        <StatCard
          icon={BadgeCheck}
          tone="amber"
          label="Mastered"
          value={formatCount(collection.masteredCount)}
          hint={`${formatSharePercent(collection.masteredPercent, collection.masteredCount > 0)}% at level 4 or higher`}
        />
        <StatCard
          icon={Target}
          tone="coral"
          label="Accuracy"
          value={answers.accuracy === null ? '—' : `${answers.accuracy}%`}
          hint={
            answers.totalAnswers > 0
              ? `${formatCount(answers.totalAnswers)} ${answers.totalAnswers === 1 ? 'answer' : 'answers'}`
              : 'No answers yet'
          }
        />
        <StatCard
          icon={Flame}
          tone="indigo"
          label="Practice streak"
          value={String(overview.streak)}
          unit={overview.streak === 1 ? 'day' : 'days'}
          hint="Across all libraries"
        />
      </section>

      <div className="progress-grid">
        <section className="panel mastery-panel" aria-labelledby="mastery-heading">
          <header className="panel__head">
            <div>
              <p className="eyebrow">Mastery</p>
              <h2 id="mastery-heading">At a glance</h2>
            </div>
            <span className="panel__badge">
              {formatCount(collection.totalEntries)} entries
            </span>
          </header>

          <MasterySummary stats={collection} size={150} className="progress-summary" />

          <p className="panel__lead">
            An entry becomes mastered at level four. Correct answers move it up; a wrong answer
            lowers its level by one.
          </p>
        </section>

        <section className="panel" aria-labelledby="accuracy-heading">
          <header className="panel__head">
            <div>
              <p className="eyebrow">Question styles</p>
              <h2 id="accuracy-heading">Accuracy by mode</h2>
            </div>
          </header>

          <ul className="accuracy-list">
            {modeAccuracies.map((mode) => (
              <li className="accuracy-row" key={mode.mode}>
                <div className="accuracy-row__head">
                  <span className="accuracy-row__label">
                    <ModeIcon mode={mode.mode} size={16} aria-hidden="true" />
                    {mode.name}
                  </span>
                  <strong>{mode.accuracy === null ? '—' : `${mode.accuracy}%`}</strong>
                </div>
                <ProgressBar
                  value={mode.accuracy ?? 0}
                  max={100}
                  label={`${mode.name} accuracy`}
                />
                <p className="accuracy-row__meta">
                  {mode.total > 0
                    ? `${formatCount(mode.correct)} correct out of ${formatCount(mode.total)} ${
                        mode.total === 1 ? 'answer' : 'answers'
                      }`
                    : 'Not practised yet'}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="progress-grid">
        <section className="panel" aria-labelledby="progress-review-heading">
          <header className="panel__head">
            <div>
              <p className="eyebrow">Smart review</p>
              <h2 id="progress-review-heading">Worth another look</h2>
            </div>
            <span className="panel__badge">
              {reviewEntries.length > 0 ? `${reviewEntries.length} to revisit` : 'All clear'}
            </span>
          </header>

          {reviewEntries.length > 0 ? (
            <ul className="review-list">
              {reviewEntries.map((entry) => {
                const entryProgress = progress.entries[entry.id];
                const group = getEntryGroup(entry);
                return (
                  <li key={entry.id}>
                    <Link
                      className={`review-row bank-tone--${entry.bank}`}
                      to={groupPath(entry.bank, entry.groupId)}
                    >
                      <div className="review-row__main">
                        <span className="review-row__term">{entry.term}</span>
                        <Gloss pos={entry.pos} clue={entry.clue} className="review-row__gloss" />
                      </div>
                      <div className="review-row__meta">
                        <span className="review-row__group">
                          <BankIcon bank={entry.bank} size={14} aria-hidden="true" />
                          {group?.title ?? entry.groupId}
                        </span>
                        <span className="review-row__accuracy">
                          {getEntryAccuracy(entryProgress) ?? 0}% accuracy
                        </span>
                        <MasteryDots
                          level={entryProgress?.level ?? 0}
                          label={`${entry.term}: mastery level ${entryProgress?.level ?? 0} of 5`}
                        />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="empty-panel">
              <Sparkles size={20} aria-hidden="true" />
              <p>
                {answers.totalAnswers === 0
                  ? 'Your review list will appear after your first test.'
                  : 'Nothing to revisit right now. New entries are waiting in the libraries.'}
              </p>
            </div>
          )}
        </section>

        <section className="panel" aria-labelledby="recent-progress-heading">
          <header className="panel__head">
            <div>
              <p className="eyebrow">Keep going</p>
              <h2 id="recent-progress-heading">Recent tests</h2>
            </div>
            <span className="panel__badge">
              {visibleSessions.length > 0 ? 'Latest first' : 'No tests yet'}
            </span>
          </header>

          {visibleSessions.length > 0 ? (
            <SessionList sessions={visibleSessions} />
          ) : (
            <div className="empty-panel">
              <Sparkles size={20} aria-hidden="true" />
              <p>Completed tests will show up here, including score, mode, and scope.</p>
            </div>
          )}
        </section>
      </div>

      <section className="panel reset-panel" aria-labelledby="reset-heading">
        <div className="reset-panel__copy">
          <p className="eyebrow">This device</p>
          <h2 id="reset-heading">Start fresh</h2>
          <p>
            Progress stays in this browser. Resetting clears every score, streak, and mastery
            level, and cannot be undone.
          </p>
        </div>

        {confirmingReset ? (
          <div className="reset-confirm" role="group" aria-label="Confirm reset">
            <p>
              <strong>Reset all progress?</strong>
              <span>This cannot be undone.</span>
            </p>
            <div className="reset-confirm__actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setConfirmingReset(false)}
              >
                Cancel
              </button>
              <button type="button" className="btn btn--danger" onClick={handleReset}>
                Reset everything
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn--ghost-danger"
            disabled={!hasAnyProgress}
            title={hasAnyProgress ? undefined : 'There is no progress to reset yet'}
            onClick={() => setConfirmingReset(true)}
          >
            <RotateCcw size={16} aria-hidden="true" /> Reset all progress
          </button>
        )}
      </section>
    </div>
  );
}