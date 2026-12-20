import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthShell } from '../components/AuthShell';
import { useAuth } from '../context/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { getErrorMessage, isApiError } from '../lib/api';
import { fieldErrorsFromApi, validateRegisterFields, type FieldErrors } from '../lib/authForm';

/** Registration screen. The new account is signed in immediately (guest route redirects). */
export function RegisterPage() {
  useDocumentTitle('Create account');
  const { register } = useAuth();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function clearFieldError(field: string) {
    if (errors[field]) setErrors((current) => ({ ...current, [field]: '' }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFormError('');
    const nextErrors = validateRegisterFields(username, email, password);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await register({ username: username.trim(), email: email.trim(), password });
      // Auth state is now authenticated; GuestRoute navigates to the saved target.
    } catch (error) {
      if (isApiError(error) && error.code === 'USERNAME_TAKEN') {
        setErrors({ username: 'That username is already taken.' });
      } else if (isApiError(error) && error.code === 'EMAIL_TAKEN') {
        setErrors({ email: 'That email is already registered.' });
      } else {
        const fieldErrors = fieldErrorsFromApi(error);
        if (Object.keys(fieldErrors).length > 0) {
          setErrors(fieldErrors);
        } else {
          setFormError(getErrorMessage(error));
        }
      }
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Create your account."
      lead="Save your learned words, mistakes, and audio settings, and pick up where you left off."
      footer={
        <>
          Already have an account?{' '}
          <Link className="text-link" to="/login">
            Sign in
          </Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate aria-busy={submitting || undefined}>
        <div className="field">
          <label className="field__label" htmlFor="register-username">
            Username
          </label>
          <input
            id="register-username"
            className={`field__input${errors.username ? ' is-invalid' : ''}`}
            type="text"
            name="username"
            autoComplete="username"
            placeholder="3–32 letters, numbers, . _ - (no spaces)"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              clearFieldError('username');
            }}
            aria-invalid={Boolean(errors.username) || undefined}
            aria-describedby={errors.username ? 'register-username-error' : undefined}
            minLength={3}
            maxLength={32}
            required
          />
          {errors.username && (
            <p className="field__error" id="register-username-error">
              {errors.username}
            </p>
          )}
        </div>

        <div className="field">
          <label className="field__label" htmlFor="register-email">
            Email
          </label>
          <input
            id="register-email"
            className={`field__input${errors.email ? ' is-invalid' : ''}`}
            type="email"
            name="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              clearFieldError('email');
            }}
            aria-invalid={Boolean(errors.email) || undefined}
            aria-describedby={errors.email ? 'register-email-error' : undefined}
            required
          />
          {errors.email && (
            <p className="field__error" id="register-email-error">
              {errors.email}
            </p>
          )}
        </div>

        <div className="field">
          <label className="field__label" htmlFor="register-password">
            Password
          </label>
          <input
            id="register-password"
            className={`field__input${errors.password ? ' is-invalid' : ''}`}
            type="password"
            name="password"
            autoComplete="new-password"
            placeholder="8–72 characters"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              clearFieldError('password');
            }}
            aria-invalid={Boolean(errors.password) || undefined}
            aria-describedby={errors.password ? 'register-password-error' : undefined}
            minLength={8}
            maxLength={72}
            required
          />
          {errors.password && (
            <p className="field__error" id="register-password-error">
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
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthShell>
  );
}
