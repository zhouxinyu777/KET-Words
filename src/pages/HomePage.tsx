import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { useVocab } from '../context/VocabContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { BANK_META, BANK_ORDER, bankPath } from '../lib/banks';
import type { LibrarySummary } from '../lib/api';
import { formatCount, getCollectionStats, getEntryOfTheDay, getOverview } from '../lib/stats';
import type { VocabStore } from '../lib/vocab';
import type { BankId } from '../types';
import { AudioButton } from '../components/AudioButton';
import { BankIcon } from '../components/BankIcon';
import { Metric } from '../components/Metric';

function LibraryCard({
  bank,
  library,
  store,
}: {
  bank: BankId;
  library: LibrarySummary;
  store: VocabStore;
}) {
  const { progress } = useProgress();
  const meta = BANK_META[bank];
  const entries = store.bankEntries[bank];
  const groups = store.bankGroups[bank];
  const stats = getCollectionStats(entries, progress);
  const groupNoun = bank === 'roots' ? 'groups' : meta.groupNounPlural;

  return (
    <Link
      className={`library-card library-card--${bank}`}
      to={bankPath(bank)}
      aria-label={`Open ${library.title}: ${formatCount(stats.totalEntries)} entries, ${formatCount(stats.learnedCount)} learned`}
    >
      <div className="library-card-top">
        <span className="library-icon" aria-hidden="true">
          <BankIcon bank={bank} size={21} />
        </span>
        <span className="library-count">
          {groups.length} {groupNoun}
        </span>
      </div>
      <h2>{library.title}</h2>
      <p className="library-description">{library.description}</p>
      <div className="library-progress-row">
        <div className="progress-track" aria-hidden="true">
          <span className="progress-fill" style={{ width: `${stats.learnedPercent}%` }} />
        </div>
        <span className="library-percent">{stats.learnedPercent}%</span>
      </div>
      <div className="library-card-footer">
        <span>
          {formatCount(stats.totalEntries)} entries · {formatCount(stats.learnedCount)} learned
        </span>
        <span className="library-open">
          Open
          <ArrowRight size={13} aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

export function HomePage() {
  useDocumentTitle('Home');
  const { store, libraries } = useVocab();
  const { progress } = useProgress();
  const overview = getOverview(store.allEntries, progress);
  const wordOfDay = getEntryOfTheDay(store.allEntries);
  const libraryByBank = new Map(libraries.map((library) => [library.id, library] as const));
  const visibleBanks = BANK_ORDER.filter((bank) => libraryByBank.has(bank));

  return (
    <div className="home-main">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-pill">
          <span className="hero-pill-dot" aria-hidden="true" />
          A2 Key vocabulary
        </div>
        <h1 id="hero-title">Test your KET words.</h1>
        <p className="hero-lead">Pick a library, sit a short test, and see what sticks.</p>

        {wordOfDay && (
          <div className="wotd-inline" aria-label={`Word of the day: ${wordOfDay.term}`}>
            <span className="wotd-inline-label">Word of the day</span>
            <span className="wotd-inline-word">{wordOfDay.term}</span>
            {wordOfDay.pos.length > 0 && (
              <span className="wotd-inline-pos">{wordOfDay.pos.join('/')}.</span>
            )}
            <span className="wotd-inline-meaning" lang="zh-Hans">
              {wordOfDay.clue}
            </span>
            {wordOfDay.bank !== 'roots' && (
              <AudioButton
                text={wordOfDay.term}
                label={`Listen to ${wordOfDay.term}`}
                size={19}
              />
            )}
          </div>
        )}
      </section>

      <section className="library-section" aria-label="Libraries">
        {visibleBanks.length > 0 ? (
          <div className="libraries">
            {visibleBanks.map((bank) => {
              const library = libraryByBank.get(bank);
              if (!library) return null;
              return <LibraryCard key={bank} bank={bank} library={library} store={store} />;
            })}
          </div>
        ) : (
          <div className="empty-panel empty-panel--action">
            <p>No libraries are available yet. Please try again in a moment.</p>
          </div>
        )}
      </section>

      <section className="metrics-panel metrics-panel--four" aria-label="Progress at a glance">
        <Metric value={`${overview.todayAnswered}/${overview.dailyGoal}`} label="Today's goal" />
        <Metric value={formatCount(overview.practised)} label="Explored" />
        <Metric value={formatCount(overview.learnedCount)} label="Learned" />
        <Metric
          value={overview.accuracy === null ? '—' : `${overview.accuracy}%`}
          label="Accuracy"
        />
      </section>
    </div>
  );
}
