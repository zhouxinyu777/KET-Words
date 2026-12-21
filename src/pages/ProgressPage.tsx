import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { useVocab } from '../context/VocabContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { BankId } from '../types';
import { BANK_META, BANK_ORDER } from '../lib/banks';
import { getGloss } from '../lib/gloss';
import {
  formatCount,
  getAnswerSummary,
  getCollectionStats,
  getModeAccuracies,
} from '../lib/stats';
import { DailyProgressChart } from '../components/DailyProgressChart';
import { Gloss } from '../components/Gloss';
import { StreakPips } from '../components/ProgressUi';
import { LearnedSummary } from '../components/LearnedSummary';
import { Metric } from '../components/Metric';
import { SessionList } from '../components/SessionList';

type BankFilter = 'all' | BankId;

export function ProgressPage() {
  useDocumentTitle('Progress');
  const { store } = useVocab();
  const { progress, mistakes } = useProgress();
  const [bankFilter, setBankFilter] = useState<BankFilter>('all');

  const activeBank = bankFilter === 'all' ? undefined : bankFilter;
  const entries = activeBank ? store.bankEntries[activeBank] : store.allEntries;
  const collection = getCollectionStats(entries, progress);
  const answers = getAnswerSummary(progress, activeBank);
  const modeAccuracies = getModeAccuracies(progress, activeBank);
  const reviewMistakes = mistakes
    .filter((mistake) => activeBank === undefined || mistake.entry.bank === activeBank)
    .slice(0, 6);
  const visibleSessions = progress.sessions
    .filter((session) => activeBank === undefined || session.libraryId === activeBank)
    .slice(0, 6);

  return (
    <div className={`progress-main${activeBank ? ` bank-tone--${activeBank}` : ''}`}>
      <header className="progress-head">
        <div>
          <h1>Progress</h1>
          <p>Every answer is saved to your account.</p>
        </div>
        <div className="segmented" role="group" aria-label="Library filter">
          <button
            type="button"
            className={`segmented-button${bankFilter === 'all' ? ' is-active' : ''}`}
            aria-pressed={bankFilter === 'all'}
            onClick={() => setBankFilter('all')}
          >
            All libraries
          </button>
          {BANK_ORDER.map((bank) => (
            <button
              key={bank}
              type="button"
              className={`segmented-button bank-tone--${bank}${
                bankFilter === bank ? ' is-active' : ''
              }`}
              aria-pressed={bankFilter === bank}
              onClick={() => setBankFilter(bank)}
            >
              <span className="segmented-dot" aria-hidden="true" />
              {BANK_META[bank].navLabel}
            </button>
          ))}
        </div>
      </header>

      <section className="metrics-panel metrics-panel--four" aria-label="Progress at a glance">
        <Metric value={formatCount(collection.practised)} label="Explored" />
        <Metric
          value={answers.accuracy === null ? '—' : `${answers.accuracy}%`}
          label="Accuracy"
        />
        <Metric value={formatCount(collection.learnedCount)} label="Learned" />
        <Metric value={formatCount(progress.summary.testsCompleted)} label="Tests" />
      </section>

      <section className="dash-card daily-chart-card" aria-labelledby="daily-progress-heading">
        <div className="dash-head">
          <h2 id="daily-progress-heading">Daily progress</h2>
          <span className="dash-head-meta">Last 30 days · all libraries</span>
        </div>
        <DailyProgressChart
          dailyStats={progress.dailyStats}
          endDate={progress.summary.today.date}
        />
      </section>

      <div className="progress-grid">
        <section className="dash-card" aria-labelledby="learned-heading">
          <div className="dash-head">
            <h2 id="learned-heading">Learning progress</h2>
            <span className="dash-head-meta">{formatCount(collection.totalEntries)} entries</span>
          </div>
          <LearnedSummary stats={collection} />
        </section>

        <section className="dash-card" aria-labelledby="accuracy-heading">
          <div className="dash-head">
            <h2 id="accuracy-heading">Accuracy by mode</h2>
            <span className="dash-head-meta">{formatCount(answers.totalAnswers)} answers</span>
          </div>

          <div className="mode-list">
            {modeAccuracies.map((mode) => (
              <div className="mode-row" key={mode.mode}>
                <div className="mode-row-head">
                  <span className="mode-row-name">{mode.name}</span>
                  <span className="mode-row-pct">
                    {mode.accuracy === null ? '—' : `${mode.accuracy}%`}
                  </span>
                </div>
                <div
                  className="progress-track"
                  role="img"
                  aria-label={
                    mode.total > 0
                      ? `${mode.name}: ${mode.accuracy}% accuracy, ${formatCount(mode.correct)} correct out of ${formatCount(mode.total)} ${mode.total === 1 ? 'answer' : 'answers'}`
                      : `${mode.name}: not practised yet`
                  }
                >
                  <span
                    className="progress-fill"
                    style={{ width: `${mode.accuracy ?? 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="progress-grid">
        <section className="dash-card" aria-labelledby="review-heading">
          <div className="dash-head">
            <h2 id="review-heading">Worth another look</h2>
            <span className="dash-head-meta">
              {reviewMistakes.length > 0 ? `${reviewMistakes.length} to revisit` : 'All clear'}
            </span>
          </div>

          {reviewMistakes.length > 0 ? (
            <ul className="review-list">
              {reviewMistakes.map((mistake) => {
                const { entry } = mistake;
                const group = store.getEntryGroup(entry);
                return (
                  <li key={mistake.entryId}>
                    <Link
                      className="review-row"
                      to={store.getGroupPathForEntry(entry)}
                      aria-label={`Review ${entry.term}: ${getGloss(entry)} in ${group?.title ?? entry.groupId}`}
                    >
                      <div className="review-row__main">
                        <span className="review-word">{entry.term}</span>
                        <Gloss pos={entry.pos} clue={entry.clue} className="review-meaning" />
                      </div>
                      <StreakPips
                        streak={mistake.progress.correctStreak}
                        label={`${entry.term}: ${Math.min(mistake.progress.correctStreak, 2)} correct in a row; 2 marks it learned`}
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="empty-panel">
              <Sparkles size={20} aria-hidden="true" />
              <p>
                {progress.summary.totalAnswers === 0
                  ? 'Your review list will appear after your first test.'
                  : 'No active mistakes right now. Wrong answers stay here until you answer them correctly twice in a row.'}
              </p>
            </div>
          )}

          <div className="review-footer">
            <Link className="text-link" to="/mistakes">
              Review all mistakes <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </section>

        <section className="dash-card" aria-labelledby="recent-progress-heading">
          <div className="dash-head">
            <h2 id="recent-progress-heading">Recent tests</h2>
            <span className="dash-head-meta">
              {progress.summary.testsCompleted > 0
                ? `${formatCount(progress.summary.testsCompleted)} total`
                : 'No tests yet'}
            </span>
          </div>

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
    </div>
  );
}
