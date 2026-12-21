/**
 * Shared vocabulary types for the backend. These mirror the app's Entry shape
 * (src/types.ts) so API payloads can be consumed without translation. The file
 * is intentionally self-contained: the server compiles with its own rootDir
 * and never imports frontend sources.
 */

export const BANK_IDS = ['units', 'topics', 'roots'] as const;
export type BankId = (typeof BANK_IDS)[number];

export const PRACTICE_MODES = ['en-zh', 'zh-en', 'spelling'] as const;
export type PracticeMode = (typeof PRACTICE_MODES)[number];

export const SESSION_MODES = [...PRACTICE_MODES, 'mixed'] as const;
export type SessionMode = (typeof SESSION_MODES)[number];

/** A unit, a topic, or one of Prefixes / Roots / Suffixes. */
export interface VocabGroup {
  id: string;
  order: number;
  title: string;
  titleZh?: string;
}

/** The exact Entry shape the frontend consumes. */
export interface Entry {
  id: string;
  bank: BankId;
  groupId: string;
  term: string;
  variants: string[];
  pos: string[];
  clue: string;
}

export interface BankData {
  groups: VocabGroup[];
  entries: Entry[];
}

export type VocabData = Record<BankId, BankData>;

export function isBankId(value: unknown): value is BankId {
  return typeof value === 'string' && (BANK_IDS as readonly string[]).includes(value);
}

export function isPracticeMode(value: unknown): value is PracticeMode {
  return typeof value === 'string' && (PRACTICE_MODES as readonly string[]).includes(value);
}

export function isSessionMode(value: unknown): value is SessionMode {
  return typeof value === 'string' && (SESSION_MODES as readonly string[]).includes(value);
}

/**
 * The account-level default test mode may be any session mode, including
 * 'mixed'. Stored in `users.default_mode` and returned as `User.defaultMode`.
 */
export const DEFAULT_MODES = SESSION_MODES;
export type DefaultMode = SessionMode;

export function isDefaultMode(value: unknown): value is DefaultMode {
  return isSessionMode(value);
}
