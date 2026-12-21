import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthShell } from '../components/AuthShell';
import { useAuth } from '../context/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useI18n } from '../i18n/I18nContext';
import { isApiError } from '../lib/api';
import { fieldErrorsFromApi, validateRegisterFields, type FieldErrors } from '../lib/authForm';

type RegisterFormError = { kind: 'api'; error: unknown };

/** Registration screen. The new account is signed in immediately (guest route redirects). */
export function RegisterPage() {
  const { m, formatError, formatFieldError } = useI18n();
  useDocumentTitle(m.auth.createTitle);
  const { register } = useAuth();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<RegisterFormError | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function clearFieldError(field: string) {
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFormError(null);
    const nextErrors = validateRegisterFields(username, email, password);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await register({ username: username.trim(), email: email.trim(), password });
      // Auth state is now authenticated; GuestRoute navigates to the saved target.
    } catch (error) {
      if (isApiError(error) && error.code === 'USERNAME_TAKEN') {
        setErrors({ username: { type: 'validation', key: 'usernameTaken' } });
      } else if (isApiError(error) && error.code === 'EMAIL_TAKEN') {
        setErrors({ email: { type: 'validation', key: 'emailTaken' } });
      } else {
        const fieldErrors = fieldErrorsFromApi(error);
        if (Object.keys(fieldErrors).length > 0) {
          setErrors(fieldErrors);
        } else {
          setFormError({ kind: 'api', error });
        }
      }
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title={m.auth.createHeading}
      lead={m.auth.createLead}
      footer={
        <>
          {m.auth.haveAccount}{' '}
          <Link className="text-link" to="/login">
            {m.auth.signInLink}
          </Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate aria-busy={submitting || undefined}>
        <div className="field">
          <label className="field__label" htmlFor="register-username">
            {m.auth.usernameLabel}
          </label>
          <input
            id="register-username"
            className={`field__input${errors.username ? ' is-invalid' : ''}`}
            type="text"
            name="username"
            autoComplete="username"
            placeholder={m.auth.usernamePlaceholder}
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
              {formatFieldError(errors.username)}
            </p>
          )}
        </div>

        <div className="field">
          <label className="field__label" htmlFor="register-email">
            {m.auth.emailLabel}
          </label>
          <input
            id="register-email"
            className={`field__input${errors.email ? ' is-invalid' : ''}`}
            type="email"
            name="email"
            autoComplete="email"
            placeholder={m.auth.emailPlaceholder}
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
              {formatFieldError(errors.email)}
            </p>
          )}
        </div>

        <div className="field">
          <label className="field__label" htmlFor="register-password">
            {m.auth.registerPasswordLabel}
          </label>
          <input
            id="register-password"
            className={`field__input${errors.password ? ' is-invalid' : ''}`}
            type="password"
            name="password"
            autoComplete="new-password"
            placeholder={m.auth.registerPasswordPlaceholder}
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
              {formatFieldError(errors.password)}
            </p>
          )}
        </div>

        {formError && (
          <p className="form-alert" role="alert">
            {formatError(formError.error)}
          </p>
        )}

        <button type="submit" className="btn-primary auth-submit" disabled={submitting}>
          {submitting ? m.auth.creatingAccount : m.auth.createAccountButton}
        </button>
      </form>
    </AuthShell>
  );
}