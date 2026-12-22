import { PRACTICE_MODES, SESSION_MODES } from '../types';
import type { BankId, PracticeMode, SessionMode } from '../types';
import { en, type Messages } from '../i18n/en';

export type ModeInfo = Messages['modes'][SessionMode];

export const MODE_INFO: Record<SessionMode, ModeInfo> = en.modes;

/** Whole-library Quick Test counts. Group scopes use 10/20/30 plus "all". */
export const SESSION_COUNTS = [10, 20, 30, 50] as const;
export const GROUP_SESSION_COUNTS = [10, 20, 30] as const;

/** New accounts and legacy servers without a saved mode start on Meaning match. */
export const DEFAULT_TEST_MODE: SessionMode = 'en-zh';

/** Coerces an untrusted account `defaultMode` to a valid test mode (default en-zh). */
export function normalizeDefaultMode(value: unknown): SessionMode {
  return typeof value === 'string' && isSessionMode(value) ? value : DEFAULT_TEST_MODE;
}

/**
 * Planned question counts: whole-library 10/20/30/50; group scopes 10/20/30
 * plus "all"; mistakes re-tests use "all".
 */
export type RequestedCount = 10 | 20 | 30 | 50 | 'all';

export function isPracticeMode(value: string | undefined): value is PracticeMode {
  return (PRACTICE_MODES as readonly string[]).includes(value ?? '');
}

export function isSessionMode(value: string | undefined): value is SessionMode {
  return (SESSION_MODES as readonly string[]).includes(value ?? '');
}

/** Reads `?count=` from a test URL: 10, 20, 30, 50, or "all" (10 is the fallback). */
export function parseSessionCount(value: string | null): RequestedCount {
  if (value === 'all') return 'all';
  const numeric = Number(value);
  return numeric === 20 || numeric === 30 || numeric === 50 ? numeric : 10;
}

/** Bank-aware description for the launcher's mode cards. */
export function getModeDescription(
  mode: SessionMode,
  bank: BankId,
  messages: Messages = en,
): string {
  const noun = messages.modeCopy.noun(bank);
  return messages.modeCopy.description[mode](noun);
}
