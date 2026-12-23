import { useState, type FormEvent, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthShell } from '../components/AuthShell';
import { useAuth } from '../context/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useI18n } from '../i18n/I18nContext';
import { isApiError } from '../lib/api';
import { fieldErrorsFromApi, validateLoginFields, type FieldErrors } from '../lib/authForm';

type LoginFormError = { kind: 'invalidCredentials' } | { kind: 'api'; error: unknown };

/** Shared guest credentials provisioned by the backend guest-account migration. */
export const GUEST_CREDENTIALS = {
  identifier: 'guest',
  password: '12345678',
} as const;

/** Sign-in screen. A successful login flips auth state; GuestRoute redirects to the target. */
export function LoginPage() {
  const { m, formatError, formatFieldError } = useI18n();
  useDocumentTitle(m.auth.signInTitle);
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<LoginFormError | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFormError(null);
    const nextErrors = validateLoginFields(identifier, password);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await login({ identifier: identifier.trim(), password });
      // Auth state is now authenticated; GuestRoute navigates to the saved target.
    } catch (error) {
      const fieldErrors = fieldErrorsFromApi(error);
      if (Object.keys(fieldErrors).length > 0) {
        setErrors(fieldErrors);
      } else if (isApiError(error) && error.code === 'INVALID_CREDENTIALS') {
        setFormError({ kind: 'invalidCredentials' });
      } else {
        setFormError({ kind: 'api', error });
      }
      setSubmitting(false);
    }
  }

  /**
   * GUEST ENTRY skips the normal field validation and signs directly into the
   * shared guest account through the same login flow. It still exposes the
   * busy/disabled state and localized error handling of a regular sign-in.
   */
  async function handleGuestEntry() {
    if (submitting) return;
    setErrors({});
    setFormError(null);
    setSubmitting(true);
    try {
      await login({ ...GUEST_CREDENTIALS });
      // Auth state is now authenticated; GuestRoute navigates to the saved target.
    } catch (error) {
      if (isApiError(error) && error.code === 'INVALID_CREDENTIALS') {
        setFormError({ kind: 'invalidCredentials' });
      } else {
        setFormError({ kind: 'api', error });
      }
      setSubmitting(false);
    }
  }

  /** The guest entry is a real anchor for keyboard/link semantics; same-tab activation signs in. */
  function handleGuestClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (submitting) return;
    void handleGuestEntry();
  }

  const formErrorMessage =
    formError === null
      ? ''
      : formError.kind === 'invalidCredentials'
        ? m.auth.invalidCredentials
        : formatError(formError.error);

  return (
    <AuthShell
      title={m.auth.signInHeading}
      lead={m.auth.signInLead}
      footer={
        <>
          {m.auth.newHere}{' '}
          <Link className="text-link" to="/register">
            {m.auth.createAccountLink}
          </Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate aria-busy={submitting || undefined}>
        <div className="field">
          <label className="field__label" htmlFor="login-identifier">
            {m.auth.identifierLabel}
          </label>
          <input
            id="login-identifier"
            className={`field__input${errors.identifier ? ' is-invalid' : ''}`}
            type="text"
            name="identifier"
            autoComplete="username"
            placeholder={m.auth.identifierPlaceholder}
            value={identifier}
            onChange={(event) => {
              setIdentifier(event.target.value);
              if (errors.identifier) setErrors((current) => ({ ...current, identifier: undefined }));
            }}
            aria-invalid={Boolean(errors.identifier) || undefined}
            aria-describedby={errors.identifier ? 'login-identifier-error' : undefined}
            required
          />
          {errors.identifier && (
            <p className="field__error" id="login-identifier-error">
              {formatFieldError(errors.identifier)}
            </p>
          )}
        </div>

        <div className="field">
          <label className="field__label" htmlFor="login-password">
            {m.auth.loginPasswordLabel}
          </label>
          <input
            id="login-password"
            className={`field__input${errors.password ? ' is-invalid' : ''}`}
            type="password"
            name="password"
            autoComplete="current-password"
            placeholder={m.auth.loginPasswordPlaceholder}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (errors.password) setErrors((current) => ({ ...current, password: undefined }));
            }}
            aria-invalid={Boolean(errors.password) || undefined}
            aria-describedby={errors.password ? 'login-password-error' : undefined}
            required
          />
          {errors.password && (
            <p className="field__error" id="login-password-error">
              {formatFieldError(errors.password)}
            </p>
          )}
        </div>

        {formErrorMessage && (
          <p className="form-alert" role="alert">
            {formErrorMessage}
          </p>
        )}

        <button type="submit" className="btn-primary auth-submit" disabled={submitting}>
          {submitting ? m.auth.signingIn : m.auth.signInButton}
        </button>
        <Link
          className="auth-guest"
          to="/login"
          aria-disabled={submitting || undefined}
          aria-busy={submitting || undefined}
          aria-describedby="auth-guest-hint"
          onClick={handleGuestClick}
        >
          {submitting ? m.auth.guestEntryBusy : m.auth.guestEntry}
        </Link>
        <p className="auth-guest__hint" id="auth-guest-hint">
          {m.auth.guestEntryHint}
        </p>
      </form>
    </AuthShell>
  );
}