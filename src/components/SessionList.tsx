import type { SessionRecord } from '../types';
import { BANK_META } from '../lib/banks';
import { formatSessionDate } from '../lib/date';
import { MODE_INFO } from '../lib/modes';
import { getSessionAccuracy } from '../lib/stats';
import { getScopeLabel } from '../lib/vocab';
import { BankIcon } from './BankIcon';

export function SessionList({ sessions }: { sessions: readonly SessionRecord[] }) {
  return (
    <ul className="session-list">
      {sessions.map((session, index) => {
        const accuracy = getSessionAccuracy(session.correct, session.total);
        const meta = BANK_META[session.bank];
        return (
          <li className="session-row" key={`${session.completedAt}-${index}`}>
            <span className={`session-row__icon bank-tone--${session.bank}`} aria-hidden="true">
              <BankIcon bank={session.bank} size={18} />
            </span>
            <div className="session-row__body">
              <p className="session-row__title">
                {getScopeLabel(session.bank, session.scopeId)}
                <span className="session-row__mode"> · {MODE_INFO[session.mode].name}</span>
              </p>
              <p className="session-row__meta">
                {meta.navLabel} · {formatSessionDate(session.completedAt)}
              </p>
            </div>
            <div className="session-row__score" aria-label={`${session.correct} out of ${session.total}, ${accuracy}%`}>
              <strong>
                {session.correct}/{session.total}
              </strong>
              <span>{accuracy}%</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
