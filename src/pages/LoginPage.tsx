import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthShell } from '../components/AuthShell';
import { useAuth } from '../context/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { getErrorMessage, isApiError } from '../lib/api';
import { fieldErrorsFromApi, validateLoginFields, type FieldErrors } from '../lib/authForm';

/** Sign-in screen. A successful login flips auth state; GuestRoute redirects to the target. */
export function LoginPage() {
  useDocumentTitle('Sign in');
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFormError('');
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
        setFormError('Incorrect username/email or password. Please try again.');
      } else {
        setFormError(getErrorMessage(error));
      }
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Welcome back."
      lead="Sign in to keep your learned words, mistakes, and audio settings with your account."
      footer={
        <>
          New to KET Words?{' '}
          <Link className="text-link" to="/register">
            Create an account
          </Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate aria-busy={submitting || undefined}>
        <div className="field">
          <label className="field__label" htmlFor="login-identifier">
            Username or email
          </label>
          <input
            id="login-identifier"
            className={`field__input${errors.identifier ? ' is-invalid' : ''}`}
            type="text"
            name="identifier"
            autoComplete="username"
            placeholder="username or you@example.com"
            value={identifier}
            onChange={(event) => {
              setIdentifier(event.target.value);
              if (errors.identifier) setErrors((current) => ({ ...current, identifier: '' }));
            }}
            aria-invalid={Boolean(errors.identifier) || undefined}
            aria-describedby={errors.identifier ? 'login-identifier-error' : undefined}
            required
          />
          {errors.identifier && (
            <p className="field__error" id="login-identifier-error">
              {errors.identifier}
            </p>
          )}
        </div>

        <div className="field">
          <label className="field__label" htmlFor="login-password">
            Password
          </label>
          <input
            id="login-password"
            className={`field__input${errors.password ? ' is-invalid' : ''}`}
            type="password"
            name="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (errors.password) setErrors((current) => ({ ...current, password: '' }));
            }}
            aria-invalid={Boolean(errors.password) || undefined}
            aria-describedby={errors.password ? 'login-password-error' : undefined}
            required
          />
          {errors.password && (
            <p className="field__error" id="login-password-error">
              {errors.password}
            </p>
          )}
        </div>

        {formError && (
          <p className="form-alert" role="alert">
            {formError}
          </p>
        )}

        <button type="submit" className="btn-primary auth-submit" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthShell>
  );
}
