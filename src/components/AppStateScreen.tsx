import { CircleAlert, LoaderCircle } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useI18n } from '../i18n/I18nContext';
import { Brand } from './Brand';
import { LanguageToggle } from './LanguageToggle';
import { SkipLink } from './SkipLink';
import { ThemeToggle } from './ThemeToggle';

interface AppStateScreenProps {
  variant: 'loading' | 'error';
  /** Already-localized title (pass a message from the i18n dictionary). */
  title: string;
  message?: string;
  onRetry?: () => void;
}

/**
 * Full-screen Test-Focus-styled loading/error state used while the session check
 * or the initial vocabulary/progress fetch is in flight or has failed. It lives
 * above the app router data, so the language switch is available here too.
 */
export function AppStateScreen({ variant, title, message, onRetry }: AppStateScreenProps) {
  const { m } = useI18n();
  const isLoading = variant === 'loading';
  useDocumentTitle(title);

  return (
    <div className="state-shell">
      <SkipLink />
      <header className="auth-topbar">
        <Brand to={null} />
        <div className="auth-topbar__actions">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="state-main">
        <section
          className="state-card dash-card"
          role={isLoading ? 'status' : 'alert'}
          aria-live="polite"
          aria-busy={isLoading || undefined}
        >
          <div className="hero-pill">
            <span className="hero-pill-dot" aria-hidden="true" />
            {m.common.appPill}
          </div>
          <span className={`state-icon${isLoading ? ' is-loading' : ''}`} aria-hidden="true">
            {isLoading ? <LoaderCircle size={26} /> : <CircleAlert size={26} />}
          </span>
          <h1>{title}</h1>
          {message && <p className="auth-lead">{message}</p>}
          {!isLoading && onRetry && (
            <button type="button" className="btn-primary state-retry" onClick={onRetry}>
              {m.common.tryAgain}
            </button>
          )}
        </section>
      </main>
    </div>
  );
}
