import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Search, Sparkles, X, Zap } from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { useVocab } from '../context/VocabContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useI18n, type Messages } from '../i18n/I18nContext';
import type { BankId, ProgressState } from '../types';
import type { GroupInfo } from '../lib/vocab';
import { groupPath, quickTestPath } from '../lib/banks';
import { formatCount, getAnswerSummary, getCollectionStats } from '../lib/stats';
import { AmbientParticles } from '../components/AmbientParticles';
import { BankIcon } from '../components/BankIcon';
import { GardenGarland } from '../components/GardenGarland';
import { LearnedSummary } from '../components/LearnedSummary';
import { useFullBloomReveal } from '../hooks/useFullBloomReveal';
import { getGardenProgress } from '../lib/garden';

function GroupCard({
  bank,
  group,
  progress,
  m,
}: {
  bank: BankId;
  group: GroupInfo;
  progress: ProgressState;
  m: Messages;
}) {
  const stats = getCollectionStats(group.entries, progress);
  const garden = getGardenProgress(stats);
  const sampleTerms = group.entries
    .slice(0, 4)
    .map((entry) => entry.term)
    .join(' · ');
  const ariaLabel = [
    `${group.title}${group.titleZh ? ` · ${group.titleZh}` : ''}`,
    m.common.entriesCount(formatCount(stats.totalEntries)),
    m.bankPage.groupLearned(formatCount(stats.learnedCount)),
    m.bankPage.groupExplored(formatCount(garden.explored), formatCount(garden.total)),
    ...(garden.fullBloom ? [m.bankPage.groupFullBloom] : []),
    ...(garden.sprouting ? [m.bankPage.groupSprouting] : []),
  ].join(' · ');

  return (
    <div
      className={`group-card-wrap${garden.fullBloom ? ' is-full-bloom' : ''}${
        garden.sprouting ? ' is-sprouting' : ''
      }`}
      data-garden-state={garden.state}
      data-garden-stage={
        garden.fullBloom ? 'full-bloom' : garden.sprouting ? 'sprouting' : garden.state
      }
    >
      {garden.fullBloom && <span className="group-card-bloom" aria-hidden="true" />}
      {garden.sprouting && <span className="group-card-sprout" aria-hidden="true" />}

      <Link
        className={`group-card dash-card${garden.fullBloom ? ' is-full-bloom' : ''}${
          garden.sprouting ? ' is-sprouting' : ''
        }`}
        to={groupPath(bank, group.id)}
        aria-label={ariaLabel}
      >
        <div className="group-card__top">
          <span className="group-card__index">{String(group.order).padStart(2, '0')}</span>
          <span className="group-card__count">
            {m.common.entriesCount(formatCount(group.entries.length))}
          </span>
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
          <div className="group-card__meta">
            <span>{m.bankPage.groupLearned(formatCount(stats.learnedCount))}</span>
            <span>
              {m.bankPage.groupExplored(
                formatCount(garden.explored),
                formatCount(garden.total),
              )}
            </span>
          </div>
        </div>

        <span className="group-card__arrow" aria-hidden="true">
          <ArrowUpRight size={17} />
        </span>
      </Link>

      <GardenGarland
        progress={garden}
        label={m.bankPage.groupGarlandAria(
          group.title,
          formatCount(garden.explored),
          formatCount(garden.total),
        )}
      />
    </div>
  );
}

export function BankPage({ bank }: { bank: BankId }) {
  const { m } = useI18n();
  const meta = m.banks[bank];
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

  // One-time full-bloom reveal: groups whose every entry is now learned and
  // that have not been celebrated on this device yet. The birthday-card
  // backdrop itself is unchanged; only the effects layer adds the moment.
  useFullBloomReveal(
    groups.map((group) => ({
      id: group.id,
      bank,
      fullBloom: getGardenProgress(getCollectionStats(group.entries, progress)).fullBloom,
    })),
  );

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
            <ArrowLeft size={15} aria-hidden="true" /> {m.common.backToHome}
          </Link>
        </div>
        <div className="empty-panel empty-panel--action">
          <p>{m.bankPage.unavailable}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`library-main bank-tone--${bank}`}>
      <AmbientParticles variant="library" tone={bank} />
      <div className="library-topline">
        <Link className="back-link" to="/">
          <ArrowLeft size={15} aria-hidden="true" /> {m.common.backToHome}
        </Link>
        <span className="group-topline__kicker">{meta.kicker}</span>
      </div>

      <header className="library-header dash-card">
        <div className="library-header__copy">
          <div className="library-header__title-row">
            <span className="library-header__icon" aria-hidden="true">
              <BankIcon bank={bank} size={22} />
            </span>
            <h1>{meta.title}</h1>
          </div>
          <p className="library-header__desc">{meta.description}</p>

          <ul className="library-header__facts" aria-label={m.bankPage.factsAria}>
            <li>
              <strong>{formatCount(entries.length)}</strong>
              <span>{m.common.entriesLabel}</span>
            </li>
            <li>
              <strong>{groups.length}</strong>
              <span>{meta.groupFact}</span>
            </li>
            <li>
              <strong>{formatCount(stats.learnedCount)}</strong>
              <span>{m.common.learnedLabel}</span>
            </li>
            <li>
              <strong>{answers.accuracy === null ? '—' : `${answers.accuracy}%`}</strong>
              <span>{m.common.accuracyLabel}</span>
            </li>
          </ul>

          <Link className="btn-primary library-header__quick-test" to={quickTestPath(bank)}>
            <Zap size={16} aria-hidden="true" /> {m.bankPage.quickTest}
          </Link>
        </div>

        <LearnedSummary stats={stats} className="library-header__summary" />
      </header>

      <section className="section-block" aria-labelledby="groups-heading">
        <div className="section-heading section-heading--with-search">
          <div>
            <p className="eyebrow">{m.bankPage.browseEyebrow}</p>
            <h2 id="groups-heading">{meta.browseLabel}</h2>
          </div>

          <div className="search-field">
            <Search size={17} aria-hidden="true" />
            <label className="sr-only" htmlFor={searchId}>
              {meta.searchGroupsLabel}
            </label>
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={meta.searchGroupsPlaceholder}
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                className="search-field__clear"
                aria-label={m.common.clearSearch}
                onClick={() => setQuery('')}
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <p className="result-count" role="status" aria-live="polite">
          {normalizedQuery
            ? meta.filteredGroups(filteredGroups.length, groups.length)
            : meta.groupsTotal(groups.length)}
        </p>

        {filteredGroups.length > 0 ? (
          <div className={`group-grid group-grid--${bank}`}>
            {filteredGroups.map((group) => (
              <GroupCard key={group.id} bank={bank} group={group} progress={progress} m={m} />
            ))}
          </div>
        ) : (
          <div className="empty-panel empty-panel--action">
            <Search size={22} aria-hidden="true" />
            <p>{meta.emptyGroups(query.trim())}</p>
            <button type="button" className="text-button" onClick={() => setQuery('')}>
              {m.common.clearSearch}
            </button>
          </div>
        )}
      </section>

      <div className="note-panel">
        <span className="note-panel__icon" aria-hidden="true">
          <Sparkles size={18} />
        </span>
        <p>
          {m.learn.note.before}
          <strong>{m.learn.note.strong}</strong>
          {m.learn.note.after}
        </p>
      </div>
    </div>
  );
}
