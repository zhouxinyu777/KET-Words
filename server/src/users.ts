import type { RowDataPacket } from 'mysql2/promise';
import { toIsoString } from './db/values.ts';

export interface UserRow extends RowDataPacket {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  auto_play_audio: number | boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

/** The only user fields that ever leave the server. Never includes the hash. */
export interface PublicUser {
  id: string;
  username: string;
  email: string;
  autoPlayAudio: boolean;
  createdAt: string;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    autoPlayAudio: Boolean(row.auto_play_audio),
    createdAt: toIsoString(row.created_at),
  };
}
