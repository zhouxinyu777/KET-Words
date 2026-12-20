import type { SessionRecord } from '../types';
import { useVocab } from '../context/VocabContext';
import { formatSessionDate } from '../lib/date';
import { MODE_INFO } from '../lib/modes';
import { getSessionAccuracy } from '../lib/stats';
import { BankIcon } from './BankIcon';

export function SessionList({ sessions }: { sessions: readonly SessionRecord[] }) {
  const { store } = useVocab();

  return (
    <ul className="session-list">
      {sessions.map((session) => {
        const accuracy = getSessionAccuracy(session.correct, session.total);
        const bank = session.libraryId ?? 'units';
        const when = session.completedAt ?? session.startedAt;
        return (
          <li className="session-row" key={session.id}>
            <span className={`session-icon bank-tone--${bank}`} aria-hidden="true">
              <BankIcon bank={bank} size={16} />
            </span>
            <div className="session-body">
              <p className="session-title">{store.getSessionScopeLabel(session)}</p>
              <p className="session-meta">
                {MODE_INFO[session.mode].name} · {formatSessionDate(when)}
              </p>
            </div>
            <div
              className="session-score"
              aria-label={`${session.correct} out of ${session.total}, ${accuracy}%`}
            >
              {session.correct}/{session.total}
              <span>{accuracy}%</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
