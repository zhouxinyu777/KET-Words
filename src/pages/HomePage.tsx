import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { useVocab } from '../context/VocabContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useI18n } from '../i18n/I18nContext';
import { BANK_ORDER, bankPath } from '../lib/banks';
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
  const { m } = useI18n();
  const bankMessages = m.banks[bank];
  const entries = store.bankEntries[bank];
  const groups = store.bankGroups[bank];
  const stats = getCollectionStats(entries, progress);

  return (
    <Link
      className={`library-card library-card--${bank}`}
      to={bankPath(bank)}
      aria-label={m.home.openLibraryAria(
        library.title,
        formatCount(stats.totalEntries),
        formatCount(stats.learnedCount),
      )}
    >
      <div className="library-card-top">
        <span className="library-icon" aria-hidden="true">
          <BankIcon bank={bank} size={21} />
        </span>
        <span className="library-count">{bankMessages.countGroups(groups.length)}</span>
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
          {m.home.libraryFooter(
            formatCount(stats.totalEntries),
            formatCount(stats.learnedCount),
          )}
        </span>
        <span className="library-open">
          {m.home.open}
          <ArrowRight size={13} aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

export function HomePage() {
  const { m } = useI18n();
  useDocumentTitle(m.nav.home);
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
          {m.home.heroPill}
        </div>
        <h1 id="hero-title">{m.home.heroTitle}</h1>
        <p className="hero-lead">{m.home.heroLead}</p>

        {wordOfDay && (
          <div className="wotd-inline" aria-label={m.home.wordOfDayAria(wordOfDay.term)}>
            <span className="wotd-inline-label">{m.home.wordOfDay}</span>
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
                label={m.common.listenTo(wordOfDay.term)}
                size={19}
              />
            )}
          </div>
        )}
      </section>

      <section className="library-section" aria-label={m.home.librariesAria}>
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
            <p>{m.home.emptyLibraries}</p>
          </div>
        )}
      </section>

      <section className="metrics-panel metrics-panel--four" aria-label={m.home.metricsAria}>
        <Metric value={`${overview.todayAnswered}/${overview.dailyGoal}`} label={m.home.todayGoal} />
        <Metric value={formatCount(overview.practised)} label={m.home.explored} />
        <Metric value={formatCount(overview.learnedCount)} label={m.home.learned} />
        <Metric
          value={overview.accuracy === null ? '—' : `${overview.accuracy}%`}
          label={m.home.accuracy}
        />
      </section>
    </div>
  );
}
