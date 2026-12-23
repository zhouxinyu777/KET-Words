import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { useVocab } from '../context/VocabContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useI18n } from '../i18n/I18nContext';
import type { BankId } from '../types';
import { BANK_ORDER } from '../lib/banks';
import { getGloss } from '../lib/gloss';
import {
  formatCount,
  getAnswerSummary,
  getCollectionStats,
  getModeAccuracies,
} from '../lib/stats';
import { DailyProgressChart } from '../components/DailyProgressChart';
import { Gloss } from '../components/Gloss';
import { RankingCard } from '../components/RankingCard';
import { StatusPill } from '../components/ProgressUi';
import { LearnedSummary } from '../components/LearnedSummary';
import { Metric } from '../components/Metric';
import { SessionList } from '../components/SessionList';

type BankFilter = 'all' | BankId;

export function ProgressPage() {
  const { m } = useI18n();
  useDocumentTitle(m.progress.heading);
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
    .filter(
      (session) =>
        activeBank === undefined ||
        // All-libraries tests are global; only the All libraries view lists them.
        (session.scopeType !== 'libraries' && session.libraryId === activeBank),
    )
    .slice(0, 6);

  return (
    <div className={`progress-main${activeBank ? ` bank-tone--${activeBank}` : ''}`}>
      <header className="progress-head">
        <div>
          <h1>{m.progress.heading}</h1>
          <p>{m.progress.lead}</p>
        </div>
        <div className="segmented" role="group" aria-label={m.progress.libraryFilterAria}>
          <button
            type="button"
            className={`segmented-button${bankFilter === 'all' ? ' is-active' : ''}`}
            aria-pressed={bankFilter === 'all'}
            onClick={() => setBankFilter('all')}
          >
            {m.progress.allLibraries}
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
              {m.banks[bank].navLabel}
            </button>
          ))}
        </div>
      </header>

      <section className="metrics-panel metrics-panel--four" aria-label={m.progress.metricsAria}>
        <Metric value={formatCount(collection.practised)} label={m.progress.explored} />
        <Metric
          value={answers.accuracy === null ? '—' : `${answers.accuracy}%`}
          label={m.progress.accuracy}
        />
        <Metric value={formatCount(collection.learnedCount)} label={m.progress.learned} />
        <Metric value={formatCount(progress.summary.testsCompleted)} label={m.progress.tests} />
      </section>

      <section className="dash-card daily-chart-card" aria-labelledby="daily-progress-heading">
        <div className="dash-head">
          <h2 id="daily-progress-heading">{m.progress.dailyHeading}</h2>
          <span className="dash-head-meta">{m.progress.dailyMeta}</span>
        </div>
        <DailyProgressChart
          dailyStats={progress.dailyStats}
          endDate={progress.summary.today.date}
        />
      </section>

      {/* Global over all libraries: deliberately outside the bank-filtered sections. */}
      <RankingCard />

      <div className="progress-grid">
        <section className="dash-card" aria-labelledby="learned-heading">
          <div className="dash-head">
            <h2 id="learned-heading">{m.progress.learningProgressHeading}</h2>
            <span className="dash-head-meta">
              {m.progress.entriesMeta(formatCount(collection.totalEntries))}
            </span>
          </div>
          <LearnedSummary stats={collection} />
        </section>

        <section className="dash-card" aria-labelledby="accuracy-heading">
          <div className="dash-head">
            <h2 id="accuracy-heading">{m.progress.accuracyByModeHeading}</h2>
            <span className="dash-head-meta">
              {m.progress.answersMeta(formatCount(answers.totalAnswers))}
            </span>
          </div>

          <div className="mode-list">
            {modeAccuracies.map((mode) => {
              const modeName = m.modes[mode.mode].name;
              return (
                <div className="mode-row" key={mode.mode}>
                  <div className="mode-row-head">
                    <span className="mode-row-name">{modeName}</span>
                    <span className="mode-row-pct">
                      {mode.accuracy === null ? '—' : `${mode.accuracy}%`}
                    </span>
                  </div>
                  <div
                    className="progress-track"
                    role="img"
                    aria-label={
                      mode.total > 0
                        ? m.progress.modeAccuracyAria(
                            modeName,
                            mode.accuracy ?? 0,
                            formatCount(mode.correct),
                            formatCount(mode.total),
                          )
                        : m.progress.modeNotPractisedAria(modeName)
                    }
                  >
                    <span
                      className="progress-fill"
                      style={{ width: `${mode.accuracy ?? 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <div className="progress-grid">
        <section className="dash-card" aria-labelledby="review-heading">
          <div className="dash-head">
            <h2 id="review-heading">{m.progress.worthAnotherLook}</h2>
            <span className="dash-head-meta">
              {reviewMistakes.length > 0
                ? m.progress.toRevisit(reviewMistakes.length)
                : m.progress.allClear}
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
                      aria-label={m.progress.reviewAria(
                        entry.term,
                        getGloss(entry),
                        group?.title ?? entry.groupId,
                      )}
                    >
                      <div className="review-row__main">
                        <span className="review-word">{entry.term}</span>
                        <Gloss pos={entry.pos} clue={entry.clue} className="review-meaning" />
                      </div>
                      <span
                        title={
                          mistake.progress.learned
                            ? m.mistakes.learnedStillActive
                            : undefined
                        }
                      >
                        <StatusPill status={mistake.progress.learned ? 'learned' : 'learning'} />
                      </span>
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
                  ? m.progress.emptyFirstTest
                  : m.progress.emptyNoMistakes}
              </p>
            </div>
          )}

          <div className="review-footer">
            <Link className="text-link" to="/mistakes">
              {m.progress.reviewAllMistakes} <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </section>

        <section className="dash-card" aria-labelledby="recent-progress-heading">
          <div className="dash-head">
            <h2 id="recent-progress-heading">{m.progress.recentTests}</h2>
            <span className="dash-head-meta">
              {progress.summary.testsCompleted > 0
                ? m.progress.totalTests(formatCount(progress.summary.testsCompleted))
                : m.progress.noTests}
            </span>
          </div>

          {visibleSessions.length > 0 ? (
            <SessionList sessions={visibleSessions} />
          ) : (
            <div className="empty-panel">
              <Sparkles size={20} aria-hidden="true" />
              <p>{m.progress.emptyTests}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}