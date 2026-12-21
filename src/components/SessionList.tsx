import type { SessionRecord } from '../types';
import { useVocab } from '../context/VocabContext';
import { useI18n } from '../i18n/I18nContext';
import { formatSessionDate } from '../lib/date';
import { getSessionAccuracy } from '../lib/stats';
import { BankIcon } from './BankIcon';

export function SessionList({ sessions }: { sessions: readonly SessionRecord[] }) {
  const { store } = useVocab();
  const { m, language } = useI18n();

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
              <p className="session-title">{store.getSessionScopeLabel(session, m)}</p>
              <p className="session-meta">
                {m.modes[session.mode].name} · {formatSessionDate(when, new Date(), language)}
              </p>
            </div>
            <div
              className="session-score"
              aria-label={m.sessions.scoreAria(session.correct, session.total, accuracy)}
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
