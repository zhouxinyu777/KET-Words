import { BANK_IDS } from '../types';
import type { BankId, SessionMode } from '../types';
import { en, type Messages } from '../i18n/en';
import type { RequestedCount } from './modes';

/** English bank chrome kept as a stable non-React accessor (pages use the i18n context). */
export type BankMeta = Messages['banks'][BankId];

export const BANK_META: Record<BankId, BankMeta> = en.banks;

export const BANK_ORDER = BANK_IDS;

export function isBankId(value: string | undefined): value is BankId {
  return (BANK_IDS as readonly string[]).includes(value ?? '');
}

export function bankPath(bank: BankId): string {
  return `/${bank}`;
}

export function groupPath(bank: BankId, groupId: string): string {
  return `/${bank}/${groupId}`;
}

/**
 * Route for a test spanning all three libraries (units, topics, roots).
 * The server pools every entry; the topbar shortcut uses 10 questions.
 */
export function allLibrariesTestPath(
  mode: SessionMode,
  count: RequestedCount = 10,
  shuffle = true,
): string {
  return withShuffleParam(`/test/libraries/all/${mode}?count=${count}`, shuffle);
}

/** Dedicated whole-library test setup page for a library. */
export function quickTestPath(bank: BankId): string {
  return `/quick-test/${bank}`;
}

/** Shuffle is on by default; only the off state needs an explicit URL marker. */
function withShuffleParam(path: string, shuffle: boolean): string {
  if (shuffle) return path;
  return `${path}${path.includes('?') ? '&' : '?'}shuffle=0`;
}

export function testPath(
  bank: BankId,
  scopeId: string,
  mode: SessionMode,
  count: RequestedCount,
  shuffle = true,
): string {
  return withShuffleParam(`/test/${bank}/${scopeId}/${mode}?count=${count}`, shuffle);
}

/** Route for a re-test of all active mistakes (server picks every active mistake). */
export function mistakesTestPath(mode: SessionMode, shuffle = true): string {
  return withShuffleParam(`/test/mistakes/all/${mode}`, shuffle);
}
