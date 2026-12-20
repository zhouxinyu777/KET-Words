import { randomUUID } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Pool, PoolConnection } from 'mysql2/promise';
import type { AppConfig } from '../config.ts';
import { ApiError } from '../http/errors.ts';
import { toPublicUser } from '../users.ts';
import type { PublicUser, UserRow } from '../users.ts';

export interface SessionTokenPayload {
  sub: string;
  sid: string;
}

export interface AuthContext {
  user: PublicUser;
  sessionId: string;
  userRow: UserRow;
}

export interface CreatedAuthSession {
  sid: string;
  token: string;
  expiresAt: Date;
  maxAgeMs: number;
}

type Queryable = Pool | PoolConnection;

export function sessionTtlSeconds(config: AppConfig): number {
  return config.sessionTtlHours * 3600;
}

function readCookie(req: Request, name: string): string | null {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[name];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * Creates a server-side session row and a signed HS256 JWT that references it
 * through the `sid` claim. The JWT alone is not enough to authenticate: the
 * session row must still exist, which is what makes logout and password
 * changes revoke a stolen cookie immediately.
 */
export async function createAuthSession(
  db: Queryable,
  config: AppConfig,
  userId: string,
): Promise<CreatedAuthSession> {
  const sid = randomUUID();
  const maxAgeMs = sessionTtlSeconds(config) * 1000;
  const expiresAt = new Date(Date.now() + maxAgeMs);
  await db.query(
    'INSERT INTO `auth_sessions` (`id`, `user_id`, `expires_at`) VALUES (?, ?, ?)',
    [sid, userId, expiresAt],
  );
  const token = jwt.sign({ sub: userId, sid }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: sessionTtlSeconds(config),
  });
  return { sid, token, expiresAt, maxAgeMs };
}

/** Sets the HttpOnly session cookie. Never readable by page JavaScript. */
export function setSessionCookie(
  res: Response,
  config: AppConfig,
  session: Pick<CreatedAuthSession, 'token' | 'maxAgeMs'>,
): void {
  res.cookie(config.sessionCookieName, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: session.maxAgeMs,
  });
}

export function clearSessionCookie(res: Response, config: AppConfig): void {
  res.clearCookie(config.sessionCookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
  });
}

export function readSessionToken(req: Request, config: AppConfig): string | null {
  return readCookie(req, config.sessionCookieName);
}

/** Verifies signature, algorithm, and expiry. Returns null for any bad token. */
export function verifySessionToken(config: AppConfig, token: string): SessionTokenPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    if (typeof decoded !== 'object' || decoded === null) return null;
    const { sub, sid } = decoded as { sub?: unknown; sid?: unknown };
    if (typeof sub !== 'string' || typeof sid !== 'string' || sub.length === 0 || sid.length === 0) {
      return null;
    }
    return { sub, sid };
  } catch {
    return null;
  }
}

interface AuthUserRow extends UserRow {
  auth_session_id: string;
}

/**
 * Resolves a cookie token to the current user. Fails when the JWT is invalid
 * or expired, when the referenced session row was revoked or has expired, or
 * when the session belongs to a different user.
 */
export async function findAuthContext(
  pool: Pool,
  config: AppConfig,
  token: string,
): Promise<AuthContext | null> {
  const payload = verifySessionToken(config, token);
  if (!payload) return null;
  const [rows] = await pool.query<AuthUserRow[]>(
    'SELECT u.*, s.`id` AS `auth_session_id` ' +
      'FROM `auth_sessions` s JOIN `users` u ON u.`id` = s.`user_id` ' +
      'WHERE s.`id` = ? AND s.`user_id` = ? AND s.`expires_at` > ? LIMIT 1',
    [payload.sid, payload.sub, new Date()],
  );
  const row = rows[0];
  if (!row) return null;
  return { user: toPublicUser(row), sessionId: payload.sid, userRow: row };
}

/** Route middleware: 401 UNAUTHENTICATED unless a live session cookie is present. */
export function createRequireAuth(pool: Pool, config: AppConfig): RequestHandler {
  return (req, res, next) => {
    const token = readSessionToken(req, config);
    if (!token) {
      next(new ApiError(401, 'UNAUTHENTICATED', 'Authentication required.'));
      return;
    }
    findAuthContext(pool, config, token)
      .then((context) => {
        if (!context) {
          next(new ApiError(401, 'UNAUTHENTICATED', 'Authentication required.'));
          return;
        }
        res.locals.auth = context;
        next();
      })
      .catch(next);
  };
}

/** Reads the AuthContext stored by createRequireAuth for this request. */
export function getAuth(res: Response): AuthContext {
  const context = res.locals.auth as AuthContext | undefined;
  if (!context) throw new Error('getAuth() called on a route without requireAuth');
  return context;
}
