import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut } from 'lucide-react';
import { SESSION_MODES } from '../types';
import type { SessionMode } from '../types';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useI18n } from '../i18n/I18nContext';
import { isSessionMode, normalizeDefaultMode } from '../lib/modes';
import { capitalizeEnglishInitial } from '../lib/displayName';

/**
 * Top-bar account control: shows the signed-in username, the account's default
 * test mode, the per-user auto-play audio switch, and one Effects section
 * (sound effects, ambient sound, haptics) plus Sign out. Account settings
 * persist through PATCH /api/auth/settings; the Effects controls are device
 * preferences stored locally (the backgroundSound key/semantics are kept for
 * Sound effects). The signed-in email is never displayed in the UI.
 */
export function AccountMenu() {
  const { user, logout, updateAutoPlayAudio, updateDefaultMode } = useAuth();
  const {
    backgroundSound,
    toggleBackgroundSound,
    ambientSound,
    toggleAmbientSound,
    haptics,
    toggleHaptics,
    hapticsSupported,
  } = usePreferences();
  const { m, formatError } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'toggle' | 'mode' | 'logout' | null>(null);
  // Store the raw error so the alert re-translates if the language switches.
  const [error, setError] = useState<unknown | null>(null);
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

  const defaultMode = normalizeDefaultMode(user.defaultMode);

  async function handleDefaultModeChange(next: SessionMode) {
    if (!user || busy !== null) return;
    if (next === defaultMode) return;
    setError(null);
    setBusy('mode');
    try {
      await updateDefaultMode(next);
    } catch (modeError) {
      // The select stays controlled by the server-confirmed user state.
      setError(modeError);
    } finally {
      setBusy(null);
    }
  }

  async function handleToggleAutoPlay() {
    if (!user || busy !== null) return;
    setError(null);
    setBusy('toggle');
    try {
      await updateAutoPlayAudio(!user.autoPlayAudio);
    } catch (toggleError) {
      setError(toggleError);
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
      setError(logoutError);
      setBusy(null);
    }
  }

  const displayName = capitalizeEnglishInitial(user.username);

  return (
    <div className="account-menu" ref={rootRef}>
      <button
        type="button"
        className="account-trigger"
        aria-expanded={open}
        aria-controls="account-panel"
        aria-label={m.account.menuAria(displayName)}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="account-avatar" aria-hidden="true">
          {displayName.slice(0, 1)}
        </span>
        <span className="account-name">{displayName}</span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={open ? 'account-chevron is-open' : 'account-chevron'}
        />
      </button>

      {open && (
        <div className="account-panel" id="account-panel">
          <div className="account-identity">
            <strong>{displayName}</strong>
          </div>

          <div className="account-setting">
            <label className="account-setting__label" htmlFor="account-default-mode">
              {m.account.defaultModeLabel}
            </label>
            <span className="account-setting__hint" id="account-default-mode-hint">
              {m.account.defaultModeHint}
            </span>
            <select
              id="account-default-mode"
              className="account-select"
              value={defaultMode}
              disabled={busy !== null}
              aria-describedby="account-default-mode-hint"
              onChange={(event) => {
                const next = event.target.value;
                if (isSessionMode(next)) void handleDefaultModeChange(next);
              }}
            >
              {SESSION_MODES.map((option) => (
                <option key={option} value={option}>
                  {m.modes[option].name}
                </option>
              ))}
            </select>
          </div>

          <label className="account-switch">
            <span className="account-switch__copy">
              <span className="account-switch__label">{m.account.autoPlayLabel}</span>
              <span className="account-switch__hint">{m.account.autoPlayHint}</span>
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

          <section
            className="account-effects"
            aria-labelledby="account-effects-heading"
          >
            <div className="account-effects__head">
              <h3 id="account-effects-heading" className="account-effects__heading">
                {m.account.effectsHeading}
              </h3>
              <p className="account-effects__hint">{m.account.effectsHint}</p>
            </div>

            <label className="account-switch">
              <span className="account-switch__copy">
                <span className="account-switch__label">{m.account.soundEffectsLabel}</span>
                <span className="account-switch__hint" id="account-sound-effects-hint">
                  {m.account.soundEffectsHint}
                </span>
              </span>
              <input
                type="checkbox"
                className="switch-input"
                aria-label={m.account.soundEffectsLabel}
                aria-describedby="account-sound-effects-hint"
                checked={backgroundSound}
                onChange={() => toggleBackgroundSound()}
              />
              <span className="switch-track" aria-hidden="true">
                <span className="switch-thumb" />
              </span>
            </label>

            <label className="account-switch">
              <span className="account-switch__copy">
                <span className="account-switch__label">{m.account.ambientSoundLabel}</span>
                <span className="account-switch__hint" id="account-ambient-sound-hint">
                  {m.account.ambientSoundHint}
                </span>
              </span>
              <input
                type="checkbox"
                className="switch-input"
                aria-label={m.account.ambientSoundLabel}
                aria-describedby="account-ambient-sound-hint"
                checked={ambientSound}
                onChange={() => toggleAmbientSound()}
              />
              <span className="switch-track" aria-hidden="true">
                <span className="switch-thumb" />
              </span>
            </label>

            <label className="account-switch">
              <span className="account-switch__copy">
                <span className="account-switch__label">{m.account.hapticsLabel}</span>
                <span className="account-switch__hint" id="account-haptics-hint">
                  {hapticsSupported ? m.account.hapticsHint : m.account.hapticsUnsupportedHint}
                </span>
              </span>
              <input
                type="checkbox"
                className="switch-input"
                aria-label={m.account.hapticsLabel}
                aria-describedby="account-haptics-hint"
                checked={haptics}
                onChange={() => toggleHaptics()}
              />
              <span className="switch-track" aria-hidden="true">
                <span className="switch-thumb" />
              </span>
            </label>
          </section>

          {error !== null && (
            <p className="account-error" role="alert">
              {formatError(error)}
            </p>
          )}

          <button
            type="button"
            className="btn-ghost account-logout"
            onClick={() => void handleLogout()}
            disabled={busy !== null}
          >
            <LogOut size={15} aria-hidden="true" />
            {busy === 'logout' ? m.account.signingOut : m.account.signOut}
          </button>
        </div>
      )}
    </div>
  );
}
