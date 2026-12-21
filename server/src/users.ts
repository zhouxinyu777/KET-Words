import type { RowDataPacket } from 'mysql2/promise';
import { toIsoString } from './db/values.ts';
import type { DefaultMode } from './types.ts';

export interface UserRow extends RowDataPacket {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  auto_play_audio: number | boolean;
  default_mode: string;
  created_at: Date | string;
  updated_at: Date | string;
}

/** The only user fields that ever leave the server. Never includes the hash. */
export interface PublicUser {
  id: string;
  username: string;
  email: string;
  autoPlayAudio: boolean;
  /** Account default test mode; 'en-zh' until the account changes it. */
  defaultMode: DefaultMode;
  createdAt: string;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    autoPlayAudio: Boolean(row.auto_play_audio),
    // The column is VARCHAR(16) NOT NULL with a CHECK constraint (migration
    // 002_default_mode), so the stored value is always one of DEFAULT_MODES.
    defaultMode: row.default_mode as DefaultMode,
    createdAt: toIsoString(row.created_at),
  };
}
