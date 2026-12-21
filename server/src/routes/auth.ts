import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import type { AppConfig } from '../config.ts';
import {
  clearSessionCookie,
  createAuthSession,
  createRequireAuth,
  getAuth,
  readSessionToken,
  setSessionCookie,
  verifySessionToken,
} from '../auth/session.ts';
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  hashPassword,
  verifyPassword,
} from '../auth/password.ts';
import { isDuplicateEntryError } from '../db/values.ts';
import { withTransaction } from '../db/pool.ts';
import { ApiError, asyncHandler } from '../http/errors.ts';
import {
  addUnknownFieldIssues,
  assertNoIssues,
  readRequiredString,
  requireObjectBody,
} from '../http/validation.ts';
import type { FieldIssue } from '../http/validation.ts';
import { isDefaultMode } from '../types.ts';
import type { DefaultMode } from '../types.ts';
import { toPublicUser } from '../users.ts';
import type { UserRow } from '../users.ts';

const USERNAME_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]{2,31}$/;
// Practical email shape: local part, then one or more dot-separated domain labels.
const EMAIL_PATTERN =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** Validates the new-password policy shared by register and change-password. */
function readNewPassword(
  body: Record<string, unknown>,
  field: string,
  issues: FieldIssue[],
): string | undefined {
  const password = readRequiredString(body, field, issues, {
    trim: false,
    min: PASSWORD_MIN_LENGTH,
    max: PASSWORD_MAX_LENGTH,
  });
  if (password === undefined) return undefined;
  if (password.trim().length === 0) {
    issues.push({ field, message: 'Password must not be only whitespace.' });
    return undefined;
  }
  if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
    issues.push({ field, message: `Password must be at most ${PASSWORD_MAX_BYTES} bytes long.` });
    return undefined;
  }
  return password;
}

/** Maps a racing duplicate-key error to the same 409 codes as the pre-check. */
function duplicateUserError(error: unknown): ApiError | null {
  if (!isDuplicateEntryError(error)) return null;
  const message = String((error as { message?: unknown }).message ?? '');
  if (message.includes('uq_users_username')) {
    return new ApiError(409, 'USERNAME_TAKEN', 'That username is already taken.');
  }
  return new ApiError(409, 'EMAIL_TAKEN', 'That email is already registered.');
}

export function createAuthRouter(pool: Pool, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(pool, config);

  // POST /api/auth/register {username, email, password} -> 201 {user} + cookie
  router.post(
    '/register',
    asyncHandler(async (req, res) => {
      const body = requireObjectBody(req.body);
      const issues: FieldIssue[] = [];
      addUnknownFieldIssues(body, ['username', 'email', 'password'], issues);

      const username = readRequiredString(body, 'username', issues, { min: 3, max: 32 });
      if (username !== undefined && !USERNAME_PATTERN.test(username)) {
        issues.push({
          field: 'username',
          message:
            'Username must be 3-32 characters: start with a letter, digit, or underscore, then use letters, digits, "_", ".", or "-".',
        });
      }

      const emailInput = readRequiredString(body, 'email', issues, { min: 3, max: 254 });
      let email: string | undefined;
      if (emailInput !== undefined) {
        const normalized = emailInput.toLowerCase();
        if (!EMAIL_PATTERN.test(normalized)) {
          issues.push({ field: 'email', message: 'Enter a valid email address.' });
        } else {
          email = normalized;
        }
      }

      const password = readNewPassword(body, 'password', issues);
      assertNoIssues(issues);
      const validUsername = username as string;
      const validEmail = email as string;
      const validPassword = password as string;

      // Friendly, specific conflicts first; the unique keys still guard races.
      const [existing] = await pool.query<UserRow[]>(
        'SELECT * FROM `users` WHERE `username` = ? OR `email` = ?',
        [validUsername, validEmail],
      );
      if (existing.some((row) => row.username.toLowerCase() === validUsername.toLowerCase())) {
        throw new ApiError(409, 'USERNAME_TAKEN', 'That username is already taken.');
      }
      if (existing.some((row) => row.email.toLowerCase() === validEmail)) {
        throw new ApiError(409, 'EMAIL_TAKEN', 'That email is already registered.');
      }

      const passwordHash = await hashPassword(validPassword);
      const userId = randomUUID();

      let created: { row: UserRow; session: Awaited<ReturnType<typeof createAuthSession>> };
      try {
        created = await withTransaction(pool, async (connection) => {
          // `default_mode` is intentionally not listed: the column default from
          // migration 002_default_mode ('en-zh') gives every new account the
          // same starting mode as accounts that existed before the migration.
          await connection.query(
            'INSERT INTO `users` (`id`, `username`, `email`, `password_hash`, `auto_play_audio`) ' +
              'VALUES (?, ?, ?, ?, 0)',
            [userId, validUsername, validEmail, passwordHash],
          );
          const [rows] = await connection.query<UserRow[]>(
            'SELECT * FROM `users` WHERE `id` = ? LIMIT 1',
            [userId],
          );
          const row = rows[0];
          if (!row) throw new Error('Inserted user could not be read back.');
          const session = await createAuthSession(connection, config, userId);
          return { row, session };
        });
      } catch (error) {
        const mapped = duplicateUserError(error);
        if (mapped) throw mapped;
        throw error;
      }

      setSessionCookie(res, config, created.session);
      res.status(201).json({ user: toPublicUser(created.row) });
    }),
  );

  // POST /api/auth/login {identifier, password} -> 200 {user} + cookie
  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const body = requireObjectBody(req.body);
      const issues: FieldIssue[] = [];
      addUnknownFieldIssues(body, ['identifier', 'password'], issues);
      const identifier = readRequiredString(body, 'identifier', issues, { min: 1, max: 254 });
      const password = readRequiredString(body, 'password', issues, {
        trim: false,
        min: 1,
        max: 200,
      });
      assertNoIssues(issues);

      // Case-insensitive collation matches username or email in either case.
      const [rows] = await pool.query<UserRow[]>(
        'SELECT * FROM `users` WHERE `username` = ? OR `email` = ? LIMIT 1',
        [identifier as string, (identifier as string).toLowerCase()],
      );
      const row = rows[0];
      const passwordOk = await verifyPassword(
        password as string,
        row ? row.password_hash : null,
      );
      if (!row || !passwordOk) {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect username/email or password.');
      }

      const session = await createAuthSession(pool, config, row.id);
      setSessionCookie(res, config, session);
      res.status(200).json({ user: toPublicUser(row) });
    }),
  );

  // POST /api/auth/logout -> 200 {ok:true}; revokes the session server-side and clears the cookie.
  router.post(
    '/logout',
    asyncHandler(async (req, res) => {
      const token = readSessionToken(req, config);
      if (token) {
        const payload = verifySessionToken(config, token);
        if (payload) {
          await pool.query(
            'DELETE FROM `auth_sessions` WHERE `id` = ? AND `user_id` = ?',
            [payload.sid, payload.sub],
          );
        }
      }
      clearSessionCookie(res, config);
      res.status(200).json({ ok: true });
    }),
  );

  // GET /api/auth/me -> 200 {user}
  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (_req, res) => {
      res.status(200).json({ user: getAuth(res).user });
    }),
  );

  // PATCH /api/auth/settings {autoPlayAudio?, defaultMode?} -> 200 {user}
  // At least one of the two account settings is required. Only the supplied
  // columns are updated, so changing one setting never resets the other.
  router.patch(
    '/settings',
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = requireObjectBody(req.body);
      const issues: FieldIssue[] = [];
      addUnknownFieldIssues(body, ['autoPlayAudio', 'defaultMode'], issues);

      const hasAutoPlayAudio = Object.hasOwn(body, 'autoPlayAudio');
      const hasDefaultMode = Object.hasOwn(body, 'defaultMode');

      let autoPlayAudio: boolean | undefined;
      if (hasAutoPlayAudio) {
        const value = body.autoPlayAudio;
        if (typeof value === 'boolean') autoPlayAudio = value;
        else {
          issues.push({
            field: 'autoPlayAudio',
            message: 'autoPlayAudio must be a boolean when provided.',
          });
        }
      }

      let defaultMode: DefaultMode | undefined;
      if (hasDefaultMode) {
        const value = body.defaultMode;
        if (isDefaultMode(value)) defaultMode = value;
        else {
          issues.push({
            field: 'defaultMode',
            message: 'defaultMode must be one of "en-zh", "zh-en", "spelling", or "mixed".',
          });
        }
      }

      if (!hasAutoPlayAudio && !hasDefaultMode) {
        // Also reached for a body that only contains unknown fields, so the
        // caller gets both the unknown-key issue and this one.
        issues.push({
          field: 'body',
          message: 'At least one of autoPlayAudio or defaultMode is required.',
        });
      }
      assertNoIssues(issues);

      // assertNoIssues guarantees that at least one setting validated above,
      // so `assignments` is never empty here. Column names are constants; the
      // values are bound parameters.
      const assignments: string[] = [];
      const params: Array<string | number> = [];
      if (autoPlayAudio !== undefined) {
        assignments.push('`auto_play_audio` = ?');
        params.push(autoPlayAudio ? 1 : 0);
      }
      if (defaultMode !== undefined) {
        assignments.push('`default_mode` = ?');
        params.push(defaultMode);
      }

      const auth = getAuth(res);
      params.push(auth.user.id);
      await pool.query(
        `UPDATE \`users\` SET ${assignments.join(', ')} WHERE \`id\` = ?`,
        params,
      );
      const [rows] = await pool.query<UserRow[]>(
        'SELECT * FROM `users` WHERE `id` = ? LIMIT 1',
        [auth.user.id],
      );
      const row = rows[0];
      if (!row) throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication required.');
      res.status(200).json({ user: toPublicUser(row) });
    }),
  );

  // POST /api/auth/change-password {currentPassword, newPassword} -> 200 {ok:true}
  // Keeps the current session; revokes every other session of this user.
  router.post(
    '/change-password',
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = requireObjectBody(req.body);
      const issues: FieldIssue[] = [];
      addUnknownFieldIssues(body, ['currentPassword', 'newPassword'], issues);
      const currentPassword = readRequiredString(body, 'currentPassword', issues, {
        trim: false,
        min: 1,
        max: 200,
      });
      const newPassword = readNewPassword(body, 'newPassword', issues);
      assertNoIssues(issues);

      const auth = getAuth(res);
      const currentOk = await verifyPassword(
        currentPassword as string,
        auth.userRow.password_hash,
      );
      if (!currentOk) {
        throw new ApiError(400, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect.');
      }

      const newHash = await hashPassword(newPassword as string);
      await withTransaction(pool, async (connection) => {
        await connection.query('UPDATE `users` SET `password_hash` = ? WHERE `id` = ?', [
          newHash,
          auth.user.id,
        ]);
        await connection.query(
          'DELETE FROM `auth_sessions` WHERE `user_id` = ? AND `id` <> ?',
          [auth.user.id, auth.sessionId],
        );
      });
      res.status(200).json({ ok: true });
    }),
  );

  return router;
}