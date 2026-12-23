import type { RowDataPacket } from 'mysql2/promise';
import { jsonStringArray, toIsoOrNull, toIsoString } from '../db/values.ts';
import type { SessionMode } from '../types.ts';

export type SessionScopeType = 'library' | 'group' | 'libraries' | 'mistakes';
export type SessionStatus = 'active' | 'completed';
export const SESSION_SCOPE_TYPES = ['library', 'group', 'libraries', 'mistakes'] as const;

export interface SessionRow extends RowDataPacket {
  id: string;
  user_id: string;
  library_id: string | null;
  scope_type: string;
  group_id: string | null;
  mode: string;
  planned_count: number;
  entry_ids: unknown;
  status: string;
  answered_count: number;
  correct_count: number;
  started_at: Date | string;
  completed_at: Date | string | null;
}

/** Shape returned by the session endpoints and embedded in GET /api/progress. */
export interface SessionView {
  id: string;
  libraryId: string | null;
  scopeType: SessionScopeType;
  /** "all" for a whole-library or all-libraries test, the group id for a group test, "mistakes" for a mistake re-test. */
  scopeId: string;
  groupId: string | null;
  mode: SessionMode;
  /** Resolved number of planned questions (the length of entryIds). */
  plannedCount: number;
  entryIds: string[];
  status: SessionStatus;
  correct: number;
  total: number;
  startedAt: string;
  completedAt: string | null;
}

/** Column list for SELECTs that feed toSessionView (table alias must be omitted). */
export const SESSION_COLUMNS =
  '`id`, `user_id`, `library_id`, `scope_type`, `group_id`, `mode`, `planned_count`, ' +
  '`entry_ids`, `status`, `answered_count`, `correct_count`, `started_at`, `completed_at`';

export function scopeIdFor(row: Pick<SessionRow, 'scope_type' | 'group_id'>): string {
  if (row.scope_type === 'group') return row.group_id ?? '';
  if (row.scope_type === 'library' || row.scope_type === 'libraries') return 'all';
  return 'mistakes';
}

export function toSessionView(row: SessionRow): SessionView {
  return {
    id: row.id,
    libraryId: row.library_id,
    scopeType: row.scope_type as SessionScopeType,
    scopeId: scopeIdFor(row),
    groupId: row.group_id,
    mode: row.mode as SessionMode,
    plannedCount: Number(row.planned_count),
    entryIds: jsonStringArray(row.entry_ids),
    status: row.status as SessionStatus,
    correct: Number(row.correct_count),
    total: Number(row.answered_count),
    startedAt: toIsoString(row.started_at),
    completedAt: toIsoOrNull(row.completed_at),
  };
}