import type { ReactNode } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { Brand } from './Brand';
import { LanguageToggle } from './LanguageToggle';
import { SkipLink } from './SkipLink';
import { ThemeToggle } from './ThemeToggle';

interface AuthShellProps {
  title: string;
  lead: string;
  children: ReactNode;
  footer: ReactNode;
}

/** Centered dark panel shared by the sign-in and registration shells. */
export function AuthShell({ title, lead, children, footer }: AuthShellProps) {
  const { m } = useI18n();

  return (
    <div className="auth-shell">
      <SkipLink />
      <header className="auth-topbar">
        {/* Account screens are a dead end until signed in: no link back into the app. */}
        <Brand to={null} />
        <div className="auth-topbar__actions">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="auth-main">
        <section className="auth-card dash-card" aria-labelledby="auth-title">
          <div className="hero-pill">
            <span className="hero-pill-dot" aria-hidden="true" />
            {m.common.appPill}
          </div>
          <h1 id="auth-title">{title}</h1>
          <p className="auth-lead">{lead}</p>
          {children}
        </section>
        <p className="auth-footer">{footer}</p>
      </main>
    </div>
  );
}
