import { useEffect, useState } from 'react';
import { CircleX, LoaderCircle, RotateCcw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useProgress } from '../context/ProgressContext';
import { useI18n } from '../i18n/I18nContext';
import { api, isApiError, type RankingEntry, type RankingResponse } from '../lib/api';
import { capitalizeEnglishInitial } from '../lib/displayName';
import { formatCount } from '../lib/stats';

type RankingState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | { status: 'ready'; ranking: RankingResponse };

const RANKING_HEADING_ID = 'ranking-heading';

/** The caller's row is flagged by the server; matching the name covers older fixtures. */
function isCurrentRow(entry: RankingEntry, currentUser: RankingEntry): boolean {
  return (
    entry.isCurrentUser === true ||
    entry.username.toLowerCase() === currentUser.username.toLowerCase()
  );
}

/**
 * Global ranking across every library. The signed-in learner's rank is the
 * focal point; the top ten is a quiet, semantic table beneath it. The card is
 * intentionally independent of the Progress library filter because the API
 * always ranks over all libraries.
 */
export function RankingCard() {
  const { m, formatError } = useI18n();
  const { expireSession } = useAuth();
  const { progress } = useProgress();
  const [state, setState] = useState<RankingState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // Ranking counts change only when the learner's learned/learning totals do.
  const signature = `${progress.summary.learned}:${progress.summary.learning}`;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    // A background refresh keeps the previous list visible; retrying after an
    // error shows the loading state again.
    setState((previous) => (previous.status === 'ready' ? previous : { status: 'loading' }));

    api
      .getRanking(controller.signal)
      .then((ranking) => {
        if (active) setState({ status: 'ready', ranking });
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (isApiError(error) && error.status === 401) {
          expireSession();
          return;
        }
        setState({ status: 'error', error });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, signature, expireSession]);

  return (
    <section className="dash-card ranking-card" aria-labelledby={RANKING_HEADING_ID}>
      <div className="dash-head">
        <h2 id={RANKING_HEADING_ID}>{m.ranking.heading}</h2>
        {state.status === 'ready' && (
          <span className="dash-head-meta">
            {m.ranking.meta(formatCount(state.ranking.totalUsers))}
          </span>
        )}
      </div>

      {state.status === 'loading' && (
        <div className="ranking-state" role="status" aria-live="polite">
          <span className="state-icon is-loading" aria-hidden="true">
            <LoaderCircle size={20} />
          </span>
          <p className="ranking-state__message">{m.ranking.loading}</p>
        </div>
      )}

      {state.status === 'error' && (
        <div className="ranking-state ranking-state--error" role="alert">
          <span className="state-icon" aria-hidden="true">
            <CircleX size={20} />
          </span>
          <div className="ranking-state__copy">
            <p className="ranking-state__title">{m.ranking.errorTitle}</p>
            <p className="ranking-state__message">{formatError(state.error)}</p>
          </div>
          <button
            type="button"
            className="btn-ghost ranking-state__retry"
            onClick={() => setAttempt((current) => current + 1)}
          >
            <RotateCcw size={14} aria-hidden="true" /> {m.ranking.retry}
          </button>
        </div>
      )}

      {state.status === 'ready' && <RankingBoard ranking={state.ranking} />}
    </section>
  );
}

function RankingBoard({ ranking }: { ranking: RankingResponse }) {
  const { m } = useI18n();
  const { currentUser, entries, topLimit, totalUsers } = ranking;
  // The API always returns the caller's row; show it on its own when the top
  // ten does not already include it.
  const currentOutsideTop = !entries.some((entry) => isCurrentRow(entry, currentUser));

  return (
    <div className="ranking-layout">
      <div className="ranking-focus">
        <p className="ranking-focus__eyebrow">{m.ranking.yourRank}</p>
        <p className="ranking-focus__figure">
          <span className="ranking-focus__hash" aria-hidden="true">
            #
          </span>
          <strong>{formatCount(currentUser.rank)}</strong>
          <span className="ranking-focus__total">{m.ranking.ofTotal(formatCount(totalUsers))}</span>
        </p>
        <p className="ranking-focus__name">{capitalizeEnglishInitial(currentUser.username)}</p>
        <dl className="ranking-focus__stats">
          <div>
            <dt>{m.ranking.learnedColumn}</dt>
            <dd>{formatCount(currentUser.learned)}</dd>
          </div>
          <div>
            <dt>{m.ranking.learningColumn}</dt>
            <dd>{formatCount(currentUser.learning)}</dd>
          </div>
        </dl>
        <p className="ranking-focus__note">{m.ranking.note}</p>
      </div>

      <div className="ranking-board">
        <table className="ranking-table">
          <caption className="sr-only">{m.ranking.tableCaption}</caption>
          <colgroup>
            <col className="ranking-col-rank" />
            <col />
            <col className="ranking-col-learned" />
            <col className="ranking-col-learning" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{m.ranking.rankColumn}</th>
              <th scope="col">{m.ranking.learnerColumn}</th>
              <th scope="col" className="ranking-col-num">
                {m.ranking.learnedColumn}
              </th>
              <th scope="col" className="ranking-col-num">
                {m.ranking.learningColumn}
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <RankingRow
                key={`${entry.rank}:${entry.username}`}
                entry={entry}
                current={isCurrentRow(entry, currentUser)}
              />
            ))}
          </tbody>
          {currentOutsideTop && (
            <tfoot className="ranking-table__you">
              <tr>
                <th scope="rowgroup" colSpan={4} className="ranking-you-caption">
                  {m.ranking.outsideTop(topLimit)}
                </th>
              </tr>
              <RankingRow entry={currentUser} current />
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

function RankingRow({ entry, current }: { entry: RankingEntry; current: boolean }) {
  const { m } = useI18n();
  return (
    <tr
      className={`ranking-row${current ? ' is-current' : ''}`}
      aria-current={current ? 'true' : undefined}
    >
      <td className="ranking-rank">
        <span aria-hidden="true">#</span>
        {formatCount(entry.rank)}
      </td>
      <th scope="row" className="ranking-learner">
        <span className="ranking-name">{capitalizeEnglishInitial(entry.username)}</span>
        {current && <span className="ranking-you">{m.ranking.you}</span>}
      </th>
      <td className="ranking-count">{formatCount(entry.learned)}</td>
      <td className="ranking-count">{formatCount(entry.learning)}</td>
    </tr>
  );
}
