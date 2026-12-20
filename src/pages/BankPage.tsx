import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Search, X } from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { BankId, ProgressState } from '../types';
import { BANK_ENTRIES, BANK_GROUP_INFO, type GroupInfo } from '../lib/vocab';
import { BANK_META, groupPath } from '../lib/banks';
import { formatCount, getAnswerSummary, getCollectionStats } from '../lib/stats';
import { BankIcon } from '../components/BankIcon';
import { MasteryBar, MasteryDots } from '../components/Mastery';
import { MasterySummary } from '../components/MasteryRing';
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
      className="group-card"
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
        <MasteryBar
          newCount={stats.newCount}
          learningCount={stats.learningCount}
          masteredCount={stats.masteredCount}
        />
        <div className="group-card__meta">
          <span>{formatCount(stats.masteredCount)} mastered</span>
          <span>
            {formatCount(stats.explored)} of {formatCount(group.entries.length)} explored
          </span>
        </div>
      </div>

      <span className="group-card__arrow" aria-hidden="true">
        <ArrowUpRight size={18} />
      </span>
    </Link>
  );
}

export function BankPage({ bank }: { bank: BankId }) {
  const meta = BANK_META[bank];
  useDocumentTitle(meta.title);
  const { progress } = useProgress();
  const searchId = useId();
  const [query, setQuery] = useState('');

  const entries = BANK_ENTRIES[bank];
  const groups = BANK_GROUP_INFO[bank];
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

  return (
    <div className={`page-stack bank-page bank-tone--${bank}`}>
      <header className="library-header panel">
        <div className="library-header__copy">
          <Link className="back-link" to="/">
            <ArrowLeft size={15} aria-hidden="true" /> Home
          </Link>
          <p className="eyebrow">{meta.kicker}</p>
          <div className="library-header__title-row">
            <span className="library-header__icon" aria-hidden="true">
              <BankIcon bank={bank} size={26} />
            </span>
            <h1>{meta.title}</h1>
          </div>
          <p className="library-header__desc">{meta.description}</p>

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
              <strong>{formatCount(stats.masteredCount)}</strong>
              <span>mastered</span>
            </li>
            <li>
              <strong>{answers.accuracy === null ? '—' : `${answers.accuracy}%`}</strong>
              <span>accuracy</span>
            </li>
          </ul>
        </div>

        <MasterySummary stats={stats} size={118} className="library-header__summary" />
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
            <Search size={18} aria-hidden="true" />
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
                <X size={16} aria-hidden="true" />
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

      <div className="bank-page__footer-note">
        <span className="bank-page__footer-icon" aria-hidden="true">
          <MasteryDots level={4} label="Mastery starts at level four" />
        </span>
        <p>
          An entry becomes <strong>mastered</strong> at level four. Correct answers move it up; a
          wrong answer lowers its level by one, so review keeps everything fresh.
        </p>
      </div>
    </div>
  );
}
