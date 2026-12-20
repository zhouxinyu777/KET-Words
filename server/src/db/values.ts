/** Helpers for values coming back from mysql2 rows. */

export function toIsoString(value: Date | string): string {
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Unexpected timestamp value from the database.');
  }
  return parsed.toISOString();
}

export function toIsoOrNull(value: Date | string | null): string | null {
  return value === null ? null : toIsoString(value);
}

/**
 * mysql2 returns JSON columns as parsed values, but older versions and some
 * column types hand back the raw JSON text. Accept both and insist on an
 * array of strings.
 */
export function jsonStringArray(value: unknown): string[] {
  let parsed: unknown = value;
  if (typeof value === 'string') parsed = JSON.parse(value);
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) {
    throw new Error('Unexpected JSON column value: expected an array of strings.');
  }
  return parsed as string[];
}

/** True for MySQL duplicate-key errors (ER_DUP_ENTRY, errno 1062). */
export function isDuplicateEntryError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { code?: unknown; errno?: unknown };
  return candidate.code === 'ER_DUP_ENTRY' || candidate.errno === 1062;
}
