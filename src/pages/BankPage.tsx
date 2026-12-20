import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Search, Sparkles, X } from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { useVocab } from '../context/VocabContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { BankId, ProgressState } from '../types';
import type { GroupInfo } from '../lib/vocab';
import { BANK_META, groupPath } from '../lib/banks';
import { formatCount, getAnswerSummary, getCollectionStats } from '../lib/stats';
import { BankIcon } from '../components/BankIcon';
import { LearnedSummary } from '../components/LearnedSummary';
import { ProgressBar } from '../components/ProgressUi';
import { TestLauncher } from '../components/TestLauncher';

function GroupCard({
  bank,
  group,
  progress,
}: {
  bank: BankId;
  group: GroupInfo;
  progress: ProgressState;
}) {
  const stats = getCollectionStats(group.entries, progress);
  const sampleTerms = group.entries
    .slice(0, 4)
    .map((entry) => entry.term)
    .join(' · ');

  return (
    <Link
      className="group-card dash-card"
      to={groupPath(bank, group.id)}
      aria-label={`${group.title}${group.titleZh ? `, ${group.titleZh}` : ''}: ${formatCount(group.entries.length)} entries`}
    >
      <div className="group-card__top">
        <span className="group-card__index">{String(group.order).padStart(2, '0')}</span>
        <span className="group-card__count">{formatCount(group.entries.length)} entries</span>
      </div>

      <div className="group-card__heading">
        <h3>{group.title}</h3>
        {group.titleZh && (
          <span className="group-card__zh" lang="zh-Hans">
            {group.titleZh}
          </span>
        )}
      </div>

      <p className="group-card__sample">{sampleTerms}</p>

      <div className="group-card__progress">
        <ProgressBar
          value={stats.learnedCount}
          max={Math.max(1, stats.totalEntries)}
          label={`${group.title}: ${stats.learnedCount} of ${stats.totalEntries} learned`}
        />
        <div className="group-card__meta">
          <span>{formatCount(stats.learnedCount)} learned</span>
          <span>
            {formatCount(stats.practised)} of {formatCount(group.entries.length)} explored
          </span>
        </div>
      </div>

      <span className="group-card__arrow" aria-hidden="true">
        <ArrowUpRight size={17} />
      </span>
    </Link>
  );
}

export function BankPage({ bank }: { bank: BankId }) {
  const meta = BANK_META[bank];
  useDocumentTitle(meta.title);
  const { store, libraries } = useVocab();
  const { progress } = useProgress();
  const searchId = useId();
  const [query, setQuery] = useState('');

  const library = libraries.find((item) => item.id === bank);
  const entries = store.bankEntries[bank];
  const groups = store.groupInfo[bank];
  const stats = getCollectionStats(entries, progress);
  const answers = getAnswerSummary(progress, bank);
  const normalizedQuery = query.trim().toLowerCase();

  const filteredGroups = groups.filter((group) => {
    if (!normalizedQuery) return true;
    if (
      group.title.toLowerCase().includes(normalizedQuery) ||
      (group.titleZh ?? '').toLowerCase().includes(normalizedQuery)
    ) {
      return true;
    }
    return group.entries.some(
      (entry) =>
        entry.term.toLowerCase().includes(normalizedQuery) ||
        entry.variants.some((variant) => variant.toLowerCase().includes(normalizedQuery)) ||
        entry.clue.toLowerCase().includes(normalizedQuery),
    );
  });

  if (!library) {
    return (
      <div className="library-main">
        <div className="library-topline">
          <Link className="back-link" to="/">
            <ArrowLeft size={15} aria-hidden="true" /> Home
          </Link>
        </div>
        <div className="empty-panel empty-panel--action">
          <p>This library isn&rsquo;t available right now. Please try again later.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`library-main bank-tone--${bank}`}>
      <div className="library-topline">
        <Link className="back-link" to="/">
          <ArrowLeft size={15} aria-hidden="true" /> Home
        </Link>
        <span className="group-topline__kicker">{meta.kicker}</span>
      </div>

      <header className="library-header dash-card">
        <div className="library-header__copy">
          <div className="library-header__title-row">
            <span className="library-header__icon" aria-hidden="true">
              <BankIcon bank={bank} size={22} />
            </span>
            <h1>{library.title}</h1>
          </div>
          <p className="library-header__desc">{library.description}</p>

          <ul className="library-header__facts" aria-label="Library facts">
            <li>
              <strong>{formatCount(entries.length)}</strong>
              <span>entries</span>
            </li>
            <li>
              <strong>{groups.length}</strong>
              <span>{meta.groupNounPlural}</span>
            </li>
            <li>
              <strong>{formatCount(stats.learnedCount)}</strong>
              <span>learned</span>
            </li>
            <li>
              <strong>{answers.accuracy === null ? '—' : `${answers.accuracy}%`}</strong>
              <span>accuracy</span>
            </li>
          </ul>
        </div>

        <LearnedSummary stats={stats} className="library-header__summary" />
      </header>

      <TestLauncher
        bank={bank}
        scopeId="all"
        scopeEntries={entries}
        title={`Test all ${meta.groupNounPlural}`}
        intro={`A quick mix drawn from all ${formatCount(entries.length)} entries in this library.`}
      />

      <section className="section-block" aria-labelledby="groups-heading">
        <div className="section-heading section-heading--with-search">
          <div>
            <p className="eyebrow">Browse the library</p>
            <h2 id="groups-heading">{meta.browseLabel}</h2>
          </div>

          <div className="search-field">
            <Search size={17} aria-hidden="true" />
            <label className="sr-only" htmlFor={searchId}>
              Search {meta.groupNounPlural} or entries
            </label>
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${meta.groupNounPlural} or entries...`}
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

        <p className="result-count" role="status" aria-live="polite">
          {normalizedQuery
            ? `${filteredGroups.length} of ${groups.length} ${meta.groupNounPlural} shown`
            : `${groups.length} ${meta.groupNounPlural}`}
        </p>

        {filteredGroups.length > 0 ? (
          <div className={`group-grid group-grid--${bank}`}>
            {filteredGroups.map((group) => (
              <GroupCard key={group.id} bank={bank} group={group} progress={progress} />
            ))}
          </div>
        ) : (
          <div className="empty-panel empty-panel--action">
            <Search size={22} aria-hidden="true" />
            <p>
              No {meta.groupNounPlural} match <strong>&ldquo;{query.trim()}&rdquo;</strong>. Try an
              English word, a morpheme, or a Chinese meaning.
            </p>
            <button type="button" className="text-button" onClick={() => setQuery('')}>
              Clear search
            </button>
          </div>
        )}
      </section>

      <div className="note-panel">
        <span className="note-panel__icon" aria-hidden="true">
          <Sparkles size={18} />
        </span>
        <p>
          An entry is marked <strong>learned</strong> once you answer it correctly twice in a row.
          A wrong answer resets that run and brings it back for another round.
        </p>
      </div>
    </div>
  );
}
