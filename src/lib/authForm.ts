import { isApiError } from './api';
import type { ValidationMessageKey } from '../i18n/en';

/** A client-validation key or an untranslated server field detail. */
export type FieldError =
  | { type: 'validation'; key: ValidationMessageKey }
  | { type: 'server'; field: string; message: string };

export type FieldErrors = Partial<Record<string, FieldError>>;

function invalid(key: ValidationMessageKey): FieldError {
  return { type: 'validation', key };
}

// Same rules as the server; the server remains the final authority.
const USERNAME_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]{2,31}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validates the sign-in form. Messages are returned as keys so the page can
 * render them in whichever language is active, including after a live switch.
 */
export function validateLoginFields(identifier: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!identifier.trim()) errors.identifier = invalid('identifierRequired');
  if (!password) errors.password = invalid('loginPasswordRequired');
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
    errors.username = invalid('usernameRequired');
  } else if (!USERNAME_PATTERN.test(trimmedUsername)) {
    errors.username = invalid('usernamePattern');
  }

  const trimmedEmail = email.trim();
  if (!trimmedEmail) {
    errors.email = invalid('emailRequired');
  } else if (trimmedEmail.length > 254 || !EMAIL_PATTERN.test(trimmedEmail.toLowerCase())) {
    errors.email = invalid('emailInvalid');
  }

  if (!password) {
    errors.password = invalid('registerPasswordRequired');
  } else if (password.length < 8 || password.length > 72) {
    errors.password = invalid('passwordLength');
  } else if (password.trim().length === 0) {
    errors.password = invalid('passwordWhitespace');
  } else if (new TextEncoder().encode(password).length > 72) {
    errors.password = invalid('passwordBytes');
  }

  return errors;
}

/** Maps a 400 VALIDATION_ERROR's `details` onto form fields. */
export function fieldErrorsFromApi(error: unknown): FieldErrors {
  if (!isApiError(error)) return {};
  const errors: FieldErrors = {};
  for (const issue of error.details) {
    if (!(issue.field in errors)) {
      errors[issue.field] = { type: 'server', field: issue.field, message: issue.message };
    }
  }
  return errors;
}