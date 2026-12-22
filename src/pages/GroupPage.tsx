import { useId, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Search, X } from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { useVocab } from '../context/VocabContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useI18n } from '../i18n/I18nContext';
import type { BankId, Entry, EntryStatus } from '../types';
import { getEntryStatus } from '../lib/progress';
import { getCollectionStats, formatCount } from '../lib/stats';
import { getGloss } from '../lib/gloss';
import { getGardenProgress } from '../lib/garden';
import { bankPath } from '../lib/banks';
import { useFullBloomReveal } from '../hooks/useFullBloomReveal';
import { AudioButton } from '../components/AudioButton';
import { StreakPips, StatusPill } from '../components/ProgressUi';
import { LearnedSummary } from '../components/LearnedSummary';
import { TestLauncher } from '../components/TestLauncher';

type StatusFilter = 'all' | EntryStatus;

const FILTER_ORDER: StatusFilter[] = ['all', 'new', 'learning', 'learned'];

interface EntryRowProps {
  entry: Entry;
  status: EntryStatus;
  streak: number;
  /** Global visibility switches for the whole list. */
  showEnglish: boolean;
  showChinese: boolean;
  /** Per-entry overrides used while the matching global switch is off. */
  englishRevealed: boolean;
  chineseRevealed: boolean;
  onToggleEnglish: () => void;
  onToggleChinese: () => void;
}

/**
 * One FULL LIST row. English and Chinese have independent global switches,
 * and each hidden field is itself the per-row reveal/hide control. While the
 * English field is hidden its audio button is hidden with it. The word-type
 * (POS) badge belongs to the Chinese field: hiding Chinese hides the badge
 * with the clue, and revealing that row reveals (or re-hides) both together.
 */
function EntryRow({
  entry,
  status,
  streak,
  showEnglish,
  showChinese,
  englishRevealed,
  chineseRevealed,
  onToggleEnglish,
  onToggleChinese,
}: EntryRowProps) {
  const { m } = useI18n();
  const englishVisible = showEnglish || englishRevealed;
  const chineseVisible = showChinese || chineseRevealed;
  const pipsLabel = englishVisible
    ? m.learn.streakEntryAria(entry.term, Math.min(streak, 2))
    : m.learn.streakAria(Math.min(streak, 2));

  return (
    <li className="entry-row">
      <div className="entry-row__word">
        {englishVisible ? (
          <>
            {showEnglish ? (
              <span className="entry-row__term">{entry.term}</span>
            ) : (
              <button
                type="button"
                className="entry-row__term entry-row__term--revealed"
                aria-label={m.groupPage.hideEnglish}
                title={m.groupPage.hideEnglish}
                onClick={onToggleEnglish}
              >
                {entry.term}
              </button>
            )}
            {entry.bank !== 'roots' && (
              <AudioButton text={entry.term} label={m.common.listenTo(entry.term)} size={15} />
            )}
          </>
        ) : (
          <button
            type="button"
            className="entry-reveal entry-reveal--english"
            aria-label={m.groupPage.revealEnglish}
            title={m.groupPage.showEnglish}
            onClick={onToggleEnglish}
          >
            <EyeOff size={14} aria-hidden="true" />
            <span>{m.groupPage.showEnglish}</span>
          </button>
        )}
      </div>

      <div className="gloss entry-row__gloss">
        {chineseVisible && entry.pos.length > 0 && (
          <span className="gloss__pos">
            <span className="pos-badge">{entry.pos.join('/')}.</span>
          </span>
        )}
        {chineseVisible ? (
          showChinese ? (
            <span className="gloss__clue" lang="zh-Hans">
              {entry.clue}
            </span>
          ) : (
            <button
              type="button"
              className="gloss__clue entry-row__clue--revealed"
              lang="zh-Hans"
              aria-label={m.groupPage.hideChinese}
              title={m.groupPage.hideChinese}
              onClick={onToggleChinese}
            >
              {entry.clue}
            </button>
          )
        ) : (
          <button
            type="button"
            className="entry-reveal entry-reveal--chinese"
            aria-label={m.groupPage.revealChinese}
            title={m.groupPage.showChinese}
            onClick={onToggleChinese}
          >
            <EyeOff size={14} aria-hidden="true" />
            <span lang="zh-Hans">{m.groupPage.showChinese}</span>
          </button>
        )}
      </div>

      <div className="entry-row__status">
        <StatusPill status={status} />
        <StreakPips streak={streak} label={pipsLabel} />
      </div>
    </li>
  );
}

export function GroupPage({ bank }: { bank: BankId }) {
  const { m } = useI18n();
  const meta = m.banks[bank];
  const { groupId = '' } = useParams();
  const { store } = useVocab();
  const { progress } = useProgress();
  const group = store.getGroupInfo(bank, groupId);

  useDocumentTitle(group ? `${group.title} · ${meta.title}` : meta.title);

  // One-time full-bloom celebration when this group is (now) all-learned.
  useFullBloomReveal(
    group
      ? [
          {
            id: group.id,
            bank,
            fullBloom: getGardenProgress(getCollectionStats(group.entries, progress)).fullBloom,
          },
        ]
      : [],
  );

  const searchId = useId();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  // Language visibility for the FULL LIST. Both languages start visible; each
  // entry can reveal a hidden field on its own until the global switch changes.
  const [showEnglish, setShowEnglish] = useState(true);
  const [showChinese, setShowChinese] = useState(true);
  const [revealedEnglish, setRevealedEnglish] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [revealedChinese, setRevealedChinese] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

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

  /** Global switch: flips every entry and drops per-row reveals for that language. */
  function toggleGlobalEnglish() {
    setShowEnglish((visible) => !visible);
    setRevealedEnglish(new Set());
  }

  function toggleGlobalChinese() {
    setShowChinese((visible) => !visible);
    setRevealedChinese(new Set());
  }

  function toggleEntryEnglish(entryId: string) {
    setRevealedEnglish((previous) => {
      const next = new Set(previous);
      if (next.has(entryId)) next.delete(entryId);
      else next.add(entryId);
      return next;
    });
  }

  function toggleEntryChinese(entryId: string) {
    setRevealedChinese((previous) => {
      const next = new Set(previous);
      if (next.has(entryId)) next.delete(entryId);
      else next.add(entryId);
      return next;
    });
  }

  const groupIntro =
    group.entries.length < 10
      ? meta.groupIntroSmall(group.entries.length)
      : meta.groupIntroDefault(group.entries.length);

  return (
    <div className={`group-main bank-tone--${bank}`}>
      <div className="group-topline">
        <Link className="back-link" to={bankPath(bank)}>
          <ArrowLeft size={15} aria-hidden="true" /> {meta.backToAll}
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
            {meta.groupHeaderDesc(formatCount(group.entries.length))}
          </p>
        </div>

        <LearnedSummary stats={stats} className="group-header__summary" />
      </header>

      <TestLauncher
        bank={bank}
        scopeId={group.id}
        scopeEntries={group.entries}
        title={m.groupPage.testTitle(group.title)}
        intro={groupIntro}
      />

      <section className="section-block entries-section" aria-labelledby="entries-heading">
        <div className="section-heading section-heading--with-search">
          <div>
            <p className="eyebrow">{m.groupPage.fullList}</p>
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
                aria-label={m.common.clearSearch}
                onClick={() => setQuery('')}
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="entries-toolbar">
          <div className="entries-toolbar__controls">
            <div
              className="entry-visibility"
              role="group"
              aria-label={m.groupPage.visibilityAria}
            >
              <button
                type="button"
                className="entry-visibility__toggle"
                aria-pressed={showEnglish}
                aria-label={showEnglish ? m.groupPage.hideEnglish : m.groupPage.showEnglish}
                title={showEnglish ? m.groupPage.hideEnglish : m.groupPage.showEnglish}
                onClick={toggleGlobalEnglish}
              >
                {showEnglish ? (
                  <Eye size={14} aria-hidden="true" />
                ) : (
                  <EyeOff size={14} aria-hidden="true" />
                )}
                <span>En</span>
              </button>
              <button
                type="button"
                className="entry-visibility__toggle"
                aria-pressed={showChinese}
                aria-label={showChinese ? m.groupPage.hideChinese : m.groupPage.showChinese}
                title={showChinese ? m.groupPage.hideChinese : m.groupPage.showChinese}
                onClick={toggleGlobalChinese}
              >
                {showChinese ? (
                  <Eye size={14} aria-hidden="true" />
                ) : (
                  <EyeOff size={14} aria-hidden="true" />
                )}
                <span lang="zh-Hans">中文</span>
              </button>
            </div>

            <div className="filter-chips" role="group" aria-label={m.groupPage.filterAria}>
              {FILTER_ORDER.map((filter) => (
                <button
                  key={filter}
                  type="button"
                  className={`filter-chip${statusFilter === filter ? ' is-active' : ''}`}
                  aria-pressed={statusFilter === filter}
                  onClick={() => setStatusFilter(filter)}
                >
                  {filter === 'all' ? m.learn.all : m.learn.status[filter]}
                  <span className="filter-chip__count">{counts[filter]}</span>
                </button>
              ))}
            </div>
          </div>
          <p className="result-count" role="status" aria-live="polite">
            {hasActiveFilter
              ? m.groupPage.entriesShown(filteredEntries.length, group.entries.length)
              : m.groupPage.entriesTotal(group.entries.length)}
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
                  showEnglish={showEnglish}
                  showChinese={showChinese}
                  englishRevealed={revealedEnglish.has(entry.id)}
                  chineseRevealed={revealedChinese.has(entry.id)}
                  onToggleEnglish={() => toggleEntryEnglish(entry.id)}
                  onToggleChinese={() => toggleEntryChinese(entry.id)}
                />
              );
            })}
          </ul>
        ) : (
          <div className="empty-panel empty-panel--action">
            <Search size={22} aria-hidden="true" />
            <p>{m.groupPage.empty}</p>
            <button type="button" className="text-button" onClick={clearFilters}>
              {m.groupPage.clearFilters}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
