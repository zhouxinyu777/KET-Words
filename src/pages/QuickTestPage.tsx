import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useI18n } from '../i18n/I18nContext';
import type { BankId } from '../types';
import { bankPath } from '../lib/banks';
import { formatCount } from '../lib/stats';
import { TestLauncher } from '../components/TestLauncher';

/**
 * Dedicated whole-library test setup page. It reuses the shared TestLauncher
 * with scope "all" (10, 20, 30 or 50 questions), so the library page itself
 * can stay focused on its header and group cards. Starting the test uses the
 * normal quiz route, whose Exit/Back link returns to the library.
 */
export function QuickTestPage({ bank }: { bank: BankId }) {
  const { m } = useI18n();
  const meta = m.banks[bank];
  const { store, libraries } = useVocab();
  const library = libraries.find((item) => item.id === bank);
  const entries = store.bankEntries[bank];

  useDocumentTitle(m.quickTest.heading(meta.title));

  if (!library) return <Navigate to={bankPath(bank)} replace />;

  return (
    <div className={`quick-test-main bank-tone--${bank}`}>
      <div className="library-topline">
        <Link className="back-link" to={bankPath(bank)}>
          <ArrowLeft size={15} aria-hidden="true" /> {m.quickTest.back(meta.title)}
        </Link>
        <span className="group-topline__kicker">{meta.kicker}</span>
      </div>

      <header className="quick-test-head">
        <h1>{m.quickTest.heading(meta.title)}</h1>
        <p>{m.quickTest.lead}</p>
      </header>

      <TestLauncher
        bank={bank}
        scopeId="all"
        scopeEntries={entries}
        title={meta.testAllTitle}
        intro={meta.testAllIntro(formatCount(entries.length))}
      />
    </div>
  );
}
