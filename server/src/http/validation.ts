import { validationError } from './errors.ts';

/** One human-readable problem with a request field. */
export interface FieldIssue {
  field: string;
  message: string;
}

const MAX_REPORTED_ISSUES = 20;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Request bodies must be JSON objects; primitives, arrays, and null are rejected. */
export function requireObjectBody(body: unknown): Record<string, unknown> {
  if (!isPlainObject(body)) {
    throw validationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
  }
  return body;
}

/** Reject unrecognised keys instead of silently ignoring them. */
export function addUnknownFieldIssues(
  body: Record<string, unknown>,
  allowed: readonly string[],
  issues: FieldIssue[],
): void {
  const allowedKeys = new Set(allowed);
  for (const key of Object.keys(body)) {
    if (issues.length >= MAX_REPORTED_ISSUES) return;
    if (!allowedKeys.has(key)) issues.push({ field: key, message: 'Unknown field.' });
  }
}

export interface StringOptions {
  /** Trim surrounding whitespace before length checks (default true). */
  trim?: boolean;
  min?: number;
  max?: number;
}

/**
 * Reads a required string field. Returns undefined and records an issue when
 * the field is missing, not a string, or outside the length bounds.
 */
export function readRequiredString(
  body: Record<string, unknown>,
  field: string,
  issues: FieldIssue[],
  options: StringOptions = {},
): string | undefined {
  const raw = body[field];
  if (typeof raw !== 'string') {
    issues.push({ field, message: `${field} is required and must be a string.` });
    return undefined;
  }
  const value = options.trim === false ? raw : raw.trim();
  const min = options.min ?? 1;
  const max = options.max ?? 500;
  if (value.length < min || value.length > max) {
    issues.push({
      field,
      message: `${field} must be between ${min} and ${max} characters.`,
    });
    return undefined;
  }
  return value;
}

/** Throws the uniform 400 VALIDATION_ERROR envelope when anything failed. */
export function assertNoIssues(issues: FieldIssue[]): void {
  if (issues.length > 0) throw validationError(issues);
}
