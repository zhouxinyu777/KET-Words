import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { getErrorMessage } from '../lib/api';

/**
 * Top-bar account control: shows the signed-in username, the per-user
 * auto-play audio switch (PATCH /api/auth/settings), and Sign out.
 */
export function AccountMenu() {
  const { user, logout, updateAutoPlayAudio } = useAuth();
  const { backgroundSound, toggleBackgroundSound } = usePreferences();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'toggle' | 'logout' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!user) return null;

  async function handleToggleAutoPlay() {
    if (!user || busy !== null) return;
    setError(null);
    setBusy('toggle');
    try {
      await updateAutoPlayAudio(!user.autoPlayAudio);
    } catch (toggleError) {
      setError(getErrorMessage(toggleError));
    } finally {
      setBusy(null);
    }
  }

  async function handleLogout() {
    if (busy !== null) return;
    setError(null);
    setBusy('logout');
    try {
      await logout();
    } catch (logoutError) {
      setError(getErrorMessage(logoutError));
      setBusy(null);
    }
  }

  return (
    <div className="account-menu" ref={rootRef}>
      <button
        type="button"
        className="account-trigger"
        aria-expanded={open}
        aria-controls="account-panel"
        aria-label={`Account menu: ${user.username}`}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="account-avatar" aria-hidden="true">
          {user.username.slice(0, 1).toUpperCase()}
        </span>
        <span className="account-name">{user.username}</span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={open ? 'account-chevron is-open' : 'account-chevron'}
        />
      </button>

      {open && (
        <div className="account-panel" id="account-panel">
          <div className="account-identity">
            <strong>{user.username}</strong>
            <span>{user.email}</span>
          </div>

          <label className="account-switch">
            <span className="account-switch__copy">
              <span className="account-switch__label">Auto-play audio</span>
              <span className="account-switch__hint">
                Speak English words in meaning-match tests
              </span>
            </span>
            <input
              type="checkbox"
              className="switch-input"
              checked={user.autoPlayAudio}
              disabled={busy !== null}
              onChange={() => void handleToggleAutoPlay()}
            />
            <span className="switch-track" aria-hidden="true">
              <span className="switch-thumb" />
            </span>
          </label>

          <label className="account-switch">
            <span className="account-switch__copy">
              <span className="account-switch__label">Background sound</span>
              <span className="account-switch__hint">
                Feedback chimes; word audio still plays
              </span>
            </span>
            <input
              type="checkbox"
              className="switch-input"
              checked={backgroundSound}
              onChange={() => toggleBackgroundSound()}
            />
            <span className="switch-track" aria-hidden="true">
              <span className="switch-thumb" />
            </span>
          </label>

          {error && (
            <p className="account-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="button"
            className="btn-ghost account-logout"
            onClick={() => void handleLogout()}
            disabled={busy !== null}
          >
            <LogOut size={15} aria-hidden="true" />
            {busy === 'logout' ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      )}
    </div>
  );
}
