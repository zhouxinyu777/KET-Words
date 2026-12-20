import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  Flame,
  Sparkles,
  Target,
} from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ALL_ENTRIES, BANK_ENTRIES, BANK_GROUPS, getEntryGroup } from '../lib/vocab';
import { BANK_META, BANK_ORDER, bankPath, groupPath, testPath } from '../lib/banks';
import { getGreeting } from '../lib/date';
import {
  formatCount,
  formatSharePercent,
  getCollectionStats,
  getEntryOfTheDay,
  getFreshEntries,
  getOverview,
  getReviewEntries,
} from '../lib/stats';
import type { BankId } from '../types';
import { AudioButton } from '../components/AudioButton';
import { BankIcon } from '../components/BankIcon';
import { Gloss } from '../components/Gloss';
import { MasteryBar, MasteryDots, ProgressBar } from '../components/Mastery';
import { SessionList } from '../components/SessionList';
import { StatCard } from '../components/StatCard';

function scrollToLibraries() {
  const element = document.getElementById('libraries');
  if (element && typeof element.scrollIntoView === 'function') {
    element.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function BankCard({ bank }: { bank: BankId }) {
  const { progress } = useProgress();
  const meta = BANK_META[bank];
  const stats = getCollectionStats(BANK_ENTRIES[bank], progress);
  const groups = BANK_GROUPS[bank];

  return (
    <article className={`bank-card bank-tone--${bank}`}>
      <div className="bank-card__top">
        <span className="bank-card__icon" aria-hidden="true">
          <BankIcon bank={bank} size={22} />
        </span>
        <span className="bank-card__kicker">
          {groups.length} {meta.groupNounPlural}
        </span>
      </div>

      <h3 className="bank-card__title">{meta.title}</h3>
      <p className="bank-card__description">{meta.cardDescription}</p>

      <div className="bank-card__numbers">
        <div>
          <strong>{formatCount(stats.masteredCount)}</strong>
          <span>mastered</span>
        </div>
        <div>
          <strong>{formatCount(stats.explored)}</strong>
          <span>of {formatCount(stats.totalEntries)} explored</span>
        </div>
      </div>

      <MasteryBar
        newCount={stats.newCount}
        learningCount={stats.learningCount}
        masteredCount={stats.masteredCount}
      />

      <div className="bank-card__actions">
        <Link className="btn btn--ink" to={testPath(bank, 'all', 'mixed', 10)}>
          Quick mixed test <ArrowRight size={16} aria-hidden="true" />
        </Link>
        <Link className="text-link" to={bankPath(bank)}>
          {meta.browseCta} <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export function HomePage() {
  useDocumentTitle('Home');
  const { progress } = useProgress();
  const overview = getOverview(ALL_ENTRIES, progress);
  const greeting = getGreeting();
  const wordOfDay = getEntryOfTheDay(ALL_ENTRIES);
  const groupOfTheDay = wordOfDay ? getEntryGroup(wordOfDay) : undefined;
  const reviewEntries = getReviewEntries(ALL_ENTRIES, progress, 4);
  const freshEntries = reviewEntries.length === 0 ? getFreshEntries(ALL_ENTRIES, progress, 4) : [];
  const recentSessions = progress.sessions.slice(0, 3);
  const dailyDone = overview.todayAnswered >= overview.dailyGoal;
  const remaining = Math.max(0, overview.dailyGoal - overview.todayAnswered);

  return (
    <div className="page-stack home-page">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero__copy">
          <p className="eyebrow eyebrow--light">
            <Sparkles size={14} aria-hidden="true" /> A2 Key vocabulary
          </p>
          <h1 id="hero-title" className="hero__title">
            {greeting}. Let&rsquo;s grow your <em>word bank.</em>
          </h1>
          <p className="hero__lead">
            Three focused libraries. Short, smart tests. A few minutes a day is all it takes.
          </p>

          <div className="hero__actions">
            <button type="button" className="btn btn--lime" onClick={scrollToLibraries}>
              Choose a library <ArrowDown size={17} aria-hidden="true" />
            </button>
            <Link className="btn btn--ghost-light" to="/progress">
              Your progress
            </Link>
          </div>

          <div className="daily-goal">
            <div className="daily-goal__top">
              <span>
                <Target size={16} aria-hidden="true" /> Today&rsquo;s goal
              </span>
              <strong>
                {overview.todayAnswered} / {overview.dailyGoal} answers
              </strong>
            </div>
            <ProgressBar
              value={overview.todayAnswered}
              max={overview.dailyGoal}
              label="Daily answer goal progress"
            />
            <p className="daily-goal__hint">
              {dailyDone
                ? 'Goal complete — lovely work today.'
                : `${remaining} more ${remaining === 1 ? 'answer' : 'answers'} to reach today's goal.`}
            </p>
          </div>
        </div>

        {wordOfDay && (
          <aside className="wotd" aria-label={`Word of the day: ${wordOfDay.term}`}>
            <div className="wotd__top">
              <span className="wotd__label">Word of the day</span>
              <span className="wotd__badge">A2</span>
            </div>

            <div className="wotd__term-row">
              <h2 className="wotd__term">{wordOfDay.term}</h2>
              {wordOfDay.bank !== 'roots' && (
                <AudioButton text={wordOfDay.term} variant="bare" />
              )}
            </div>

            <Gloss pos={wordOfDay.pos} clue={wordOfDay.clue} className="wotd__gloss" />

            <footer className="wotd__footer">
              <span className="wotd__source">
                <BankIcon bank={wordOfDay.bank} size={16} aria-hidden="true" />
                {BANK_META[wordOfDay.bank].title}
                {groupOfTheDay ? ` · ${groupOfTheDay.title}` : ''}
              </span>
              <Link
                className="text-link"
                to={groupPath(wordOfDay.bank, wordOfDay.groupId)}
              >
                Open <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </footer>
          </aside>
        )}
      </section>

      <section className="stat-grid" aria-label="Your progress at a glance">
        <StatCard
          icon={BookOpen}
          tone="green"
          label="Entries explored"
          value={formatCount(overview.explored)}
          unit={`/ ${formatCount(overview.totalEntries)}`}
          hint={`${formatSharePercent(overview.exploredPercent, overview.explored > 0)}% of the word bank`}
        />
        <StatCard
          icon={BadgeCheck}
          tone="amber"
          label="Mastered"
          value={formatCount(overview.masteredCount)}
          hint={`${formatSharePercent(overview.masteredPercent, overview.masteredCount > 0)}% at level 4 or higher`}
        />
        <StatCard
          icon={Target}
          tone="coral"
          label="Accuracy"
          value={overview.accuracy === null ? '—' : `${overview.accuracy}%`}
          hint={
            overview.totalAnswers > 0
              ? `${formatCount(overview.totalAnswers)} ${overview.totalAnswers === 1 ? 'answer' : 'answers'} so far`
              : 'No answers yet'
          }
        />
        <StatCard
          icon={Flame}
          tone="indigo"
          label="Practice streak"
          value={String(overview.streak)}
          unit={overview.streak === 1 ? 'day' : 'days'}
          hint={overview.streak > 0 ? 'Keep the chain going' : 'Answer one to start'}
        />
      </section>

      <section className="section-block" id="libraries" aria-labelledby="libraries-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Three libraries</p>
            <h2 id="libraries-title">Choose what to practise</h2>
          </div>
          <p className="section-heading__note">
            Each library keeps its own tests and progress.
          </p>
        </div>

        <div className="bank-grid">
          {BANK_ORDER.map((bank) => (
            <BankCard key={bank} bank={bank} />
          ))}
        </div>
      </section>

      <div className="home-columns">
        <section className="panel" aria-labelledby="review-title">
          <header className="panel__head">
            <div>
              <p className="eyebrow">Smart review</p>
              <h2 id="review-title">Worth another look</h2>
            </div>
            <span className="panel__badge">
              {reviewEntries.length > 0
                ? `${reviewEntries.length} to revisit`
                : freshEntries.length > 0
                  ? 'Fresh picks'
                  : 'All clear'}
            </span>
          </header>

          {reviewEntries.length > 0 && (
            <ul className="review-list">
              {reviewEntries.map((entry) => {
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
                        <MasteryDots
                          level={progress.entries[entry.id]?.level ?? 0}
                          label={`${entry.term}: mastery level ${progress.entries[entry.id]?.level ?? 0} of 5`}
                        />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}

          {reviewEntries.length === 0 && freshEntries.length > 0 && (
            <>
              <p className="panel__lead">
                Nothing to revisit yet. Here are a few fresh entries to start with.
              </p>
              <ul className="fresh-list">
                {freshEntries.map((entry) => (
                  <li key={entry.id}>
                    <Link
                      className={`fresh-row bank-tone--${entry.bank}`}
                      to={groupPath(entry.bank, entry.groupId)}
                    >
                      <span className="fresh-row__term">{entry.term}</span>
                      <Gloss pos={entry.pos} clue={entry.clue} className="fresh-row__gloss" />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          {reviewEntries.length === 0 && freshEntries.length === 0 && (
            <div className="empty-panel">
              <Sparkles size={20} aria-hidden="true" />
              <p>Every entry has been explored. Keep testing to earn mastery levels.</p>
            </div>
          )}
        </section>

        <section className="panel" aria-labelledby="recent-title">
          <header className="panel__head">
            <div>
              <p className="eyebrow">Keep going</p>
              <h2 id="recent-title">Recent tests</h2>
            </div>
            <span className="panel__badge">
              {overview.totalSessions > 0
                ? `${overview.totalSessions} ${overview.totalSessions === 1 ? 'test' : 'tests'}`
                : 'No tests yet'}
            </span>
          </header>

          {recentSessions.length > 0 ? (
            <SessionList sessions={recentSessions} />
          ) : (
            <div className="empty-panel">
              <Sparkles size={20} aria-hidden="true" />
              <p>
                Your first completed test will appear here. Start with any library above.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
