import { isApiError } from './api';

export type FieldErrors = Record<string, string>;

// Same rules as the server; the server remains the final authority.
const USERNAME_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]{2,31}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLoginFields(identifier: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!identifier.trim()) errors.identifier = 'Enter your username or email.';
  if (!password) errors.password = 'Enter your password.';
  return errors;
}

export function validateRegisterFields(
  username: string,
  email: string,
  password: string,
): FieldErrors {
  const errors: FieldErrors = {};
  const trimmedUsername = username.trim();
  if (!trimmedUsername) {
    errors.username = 'Choose a username.';
  } else if (!USERNAME_PATTERN.test(trimmedUsername)) {
    errors.username =
      'Use 3–32 characters: start with a letter, digit, or underscore, then letters, digits, "_", ".", or "-" (no spaces).';
  }

  const trimmedEmail = email.trim();
  if (!trimmedEmail) {
    errors.email = 'Enter your email address.';
  } else if (trimmedEmail.length > 254 || !EMAIL_PATTERN.test(trimmedEmail.toLowerCase())) {
    errors.email = 'Enter a valid email address.';
  }

  if (!password) {
    errors.password = 'Choose a password.';
  } else if (password.length < 8 || password.length > 72) {
    errors.password = 'Use a password of 8–72 characters.';
  } else if (password.trim().length === 0) {
    errors.password = 'Password must not be only whitespace.';
  } else if (new TextEncoder().encode(password).length > 72) {
    errors.password = 'Password must be at most 72 bytes long.';
  }

  return errors;
}

/** Maps a 400 VALIDATION_ERROR's `details` onto form fields. */
export function fieldErrorsFromApi(error: unknown): FieldErrors {
  if (!isApiError(error)) return {};
  const errors: FieldErrors = {};
  for (const issue of error.details) {
    if (!(issue.field in errors)) errors[issue.field] = issue.message;
  }
  return errors;
}
