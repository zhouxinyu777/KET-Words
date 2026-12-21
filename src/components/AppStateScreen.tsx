import { CircleAlert, LoaderCircle } from 'lucide-react';
import { Brand } from './Brand';
import { SkipLink } from './SkipLink';
import { ThemeToggle } from './ThemeToggle';

interface AppStateScreenProps {
  variant: 'loading' | 'error';
  title: string;
  message?: string;
  onRetry?: () => void;
}

/**
 * Full-screen Qwerty-styled loading/error state used while the session check
 * or the initial vocabulary/progress fetch is in flight or has failed.
 */
export function AppStateScreen({ variant, title, message, onRetry }: AppStateScreenProps) {
  const isLoading = variant === 'loading';
  return (
    <div className="state-shell">
      <SkipLink />
      <header className="auth-topbar">
        <Brand to={null} />
        <ThemeToggle />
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
            A2 Key vocabulary
          </div>
          <span className={`state-icon${isLoading ? ' is-loading' : ''}`} aria-hidden="true">
            {isLoading ? <LoaderCircle size={26} /> : <CircleAlert size={26} />}
          </span>
          <h1>{title}</h1>
          {message && <p className="auth-lead">{message}</p>}
          {!isLoading && onRetry && (
            <button type="button" className="btn-primary state-retry" onClick={onRetry}>
              Try again
            </button>
          )}
        </section>
      </main>
    </div>
  );
}
