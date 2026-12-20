import { useId, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowLeft, Search, X } from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { useVocab } from '../context/VocabContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { BankId, Entry, EntryStatus } from '../types';
import { getEntryStatus } from '../lib/progress';
import { getCollectionStats, formatCount } from '../lib/stats';
import { getGloss } from '../lib/gloss';
import { BANK_META, bankPath } from '../lib/banks';
import { AudioButton } from '../components/AudioButton';
import { Gloss } from '../components/Gloss';
import { StreakPips, StatusPill } from '../components/ProgressUi';
import { LearnedSummary } from '../components/LearnedSummary';
import { TestLauncher } from '../components/TestLauncher';

type StatusFilter = 'all' | EntryStatus;

const FILTER_ORDER: StatusFilter[] = ['all', 'new', 'learning', 'learned'];
const FILTER_LABELS: Record<StatusFilter, string> = {
  all: 'All',
  new: 'New',
  learning: 'Learning',
  learned: 'Learned',
};

function EntryRow({
  entry,
  status,
  streak,
}: {
  entry: Entry;
  status: EntryStatus;
  streak: number;
}) {
  return (
    <li className="entry-row">
      <div className="entry-row__word">
        <span className="entry-row__term">{entry.term}</span>
        {entry.bank !== 'roots' && (
          <AudioButton text={entry.term} label={`Listen to ${entry.term}`} size={15} />
        )}
      </div>
      <Gloss pos={entry.pos} clue={entry.clue} className="entry-row__gloss" />
      <div className="entry-row__status">
        <StatusPill status={status} />
        <StreakPips
          streak={streak}
          label={`${entry.term}: ${Math.min(streak, 2)} correct in a row; 2 marks it learned`}
        />
      </div>
    </li>
  );
}

export function GroupPage({ bank }: { bank: BankId }) {
  const meta = BANK_META[bank];
  const { groupId = '' } = useParams();
  const { store } = useVocab();
  const { progress } = useProgress();
  const group = store.getGroupInfo(bank, groupId);

  useDocumentTitle(group ? `${group.title} · ${meta.title}` : meta.title);

  const searchId = useId();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  if (!group) {
    return <Navigate to={bankPath(bank)} replace />;
  }

  const stats = getCollectionStats(group.entries, progress);
  const counts: Record<StatusFilter, number> = {
    all: group.entries.length,
    new: stats.newCount,
    learning: stats.learningCount,
    learned: stats.learnedCount,
  };
  const normalizedQuery = query.trim().toLowerCase();
  const hasActiveFilter = normalizedQuery.length > 0 || statusFilter !== 'all';

  const filteredEntries = group.entries.filter((entry) => {
    const status = getEntryStatus(progress.entries[entry.id]);
    if (statusFilter !== 'all' && status !== statusFilter) return false;
    if (!normalizedQuery) return true;
    return (
      entry.term.toLowerCase().includes(normalizedQuery) ||
      entry.variants.some((variant) => variant.toLowerCase().includes(normalizedQuery)) ||
      entry.clue.toLowerCase().includes(normalizedQuery) ||
      getGloss(entry).toLowerCase().includes(normalizedQuery)
    );
  });

  function clearFilters() {
    setQuery('');
    setStatusFilter('all');
  }

  const groupIntro =
    group.entries.length < 10
      ? `This ${meta.groupNounSingular} has ${group.entries.length} entries, so a test uses all of them.`
      : `A quick mix drawn from the ${group.entries.length} entries in this ${meta.groupNounSingular}.`;

  return (
    <div className={`group-main bank-tone--${bank}`}>
      <div className="group-topline">
        <Link className="back-link" to={bankPath(bank)}>
          <ArrowLeft size={15} aria-hidden="true" /> All {meta.groupNounPlural}
        </Link>
        <span className="group-topline__kicker">{meta.kicker}</span>
      </div>

      <header className="group-header dash-card">
        <div className="group-header__copy">
          <p className="eyebrow">
            {meta.kicker} · {meta.title}
          </p>
          <div className="group-header__title-row">
            <span className="group-header__number" aria-hidden="true">
              {String(group.order).padStart(2, '0')}
            </span>
            <h1>{group.title}</h1>
            {group.titleZh && (
              <span className="group-header__zh" lang="zh-Hans">
                {group.titleZh}
              </span>
            )}
          </div>
          <p className="group-header__desc">
            {formatCount(group.entries.length)} entries in this {meta.groupNounSingular}. Test it on
            its own, or browse the full list below.
          </p>
        </div>

        <LearnedSummary stats={stats} className="group-header__summary" />
      </header>

      <TestLauncher
        bank={bank}
        scopeId={group.id}
        scopeEntries={group.entries}
        title={`Test ${group.title}`}
        intro={groupIntro}
      />

      <section className="section-block entries-section" aria-labelledby="entries-heading">
        <div className="section-heading section-heading--with-search">
          <div>
            <p className="eyebrow">Full list</p>
            <h2 id="entries-heading">{meta.entriesHeading}</h2>
          </div>

          <div className="search-field">
            <Search size={17} aria-hidden="true" />
            <label className="sr-only" htmlFor={searchId}>
              {meta.searchPlaceholder}
            </label>
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={meta.searchPlaceholder}
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                className="search-field__clear"
                aria-label="Clear search"
                onClick={() => setQuery('')}
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="entries-toolbar">
          <div className="filter-chips" role="group" aria-label="Filter by progress">
            {FILTER_ORDER.map((filter) => (
              <button
                key={filter}
                type="button"
                className={`filter-chip${statusFilter === filter ? ' is-active' : ''}`}
                aria-pressed={statusFilter === filter}
                onClick={() => setStatusFilter(filter)}
              >
                {FILTER_LABELS[filter]}
                <span className="filter-chip__count">{counts[filter]}</span>
              </button>
            ))}
          </div>
          <p className="result-count" role="status" aria-live="polite">
            {hasActiveFilter
              ? `${filteredEntries.length} of ${group.entries.length} entries shown`
              : `${group.entries.length} entries`}
          </p>
        </div>

        {filteredEntries.length > 0 ? (
          <ul className="entry-list">
            {filteredEntries.map((entry) => {
              const entryProgress = progress.entries[entry.id];
              return (
                <EntryRow
                  key={entry.id}
                  entry={entry}
                  status={getEntryStatus(entryProgress)}
                  streak={entryProgress?.correctStreak ?? 0}
                />
              );
            })}
          </ul>
        ) : (
          <div className="empty-panel empty-panel--action">
            <Search size={22} aria-hidden="true" />
            <p>No entries match your current search and filter.</p>
            <button type="button" className="text-button" onClick={clearFilters}>
              Clear filters
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
