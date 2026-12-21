import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { getPostAuthPath } from '../lib/redirect';
import { AppStateScreen } from './AppStateScreen';

/**
 * Auth-first guard for every app route. Unauthenticated visitors are sent to
 * /login with the attempted path so they land back there after signing in.
 */
export function ProtectedRoute() {
  const { status, bootError, retry } = useAuth();
  const { m, formatError } = useI18n();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <AppStateScreen
        variant="loading"
        title={m.app.checkingSessionTitle}
        message={m.app.checkingSessionMessage}
      />
    );
  }

  if (status === 'error') {
    return (
      <AppStateScreen
        variant="error"
        title={m.app.bootErrorTitle}
        message={bootError === null ? m.app.bootErrorFallback : formatError(bootError)}
        onRetry={() => void retry()}
      />
    );
  }

  if (status !== 'authenticated') {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <Outlet />;
}

/** Keeps /login and /register for signed-out visitors; signed-in users go to their target. */
export function GuestRoute({ children }: { children: ReactNode }) {
  const { status, bootError, retry } = useAuth();
  const { m, formatError } = useI18n();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <AppStateScreen
        variant="loading"
        title={m.app.checkingSessionTitle}
        message={m.app.checkingSessionMessage}
      />
    );
  }

  if (status === 'error') {
    return (
      <AppStateScreen
        variant="error"
        title={m.app.bootErrorTitle}
        message={bootError === null ? m.app.bootErrorFallback : formatError(bootError)}
        onRetry={() => void retry()}
      />
    );
  }

  if (status === 'authenticated') {
    return <Navigate to={getPostAuthPath(location.state)} replace />;
  }

  return <>{children}</>;
}
