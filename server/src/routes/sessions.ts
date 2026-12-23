import { randomInt, randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { AppConfig } from '../config.ts';
import { createRequireAuth, getAuth } from '../auth/session.ts';
import { withTransaction } from '../db/pool.ts';
import { ApiError, asyncHandler } from '../http/errors.ts';
import {
  addUnknownFieldIssues,
  assertNoIssues,
  readRequiredString,
  requireObjectBody,
} from '../http/validation.ts';
import type { FieldIssue } from '../http/validation.ts';
import { SESSION_COLUMNS, SESSION_SCOPE_TYPES, toSessionView } from '../sessions/view.ts';
import type { SessionRow, SessionScopeType } from '../sessions/view.ts';
import { isSessionMode } from '../types.ts';
import type { SessionMode } from '../types.ts';

interface ScopeEntryRow extends RowDataPacket {
  id: string;
  learned: number | boolean;
  seenCount: number | string | null;
}

interface ScopeIdRow extends RowDataPacket {
  id: string;
}

interface EntryIdRow extends RowDataPacket {
  id: string;
}

/** Fisher-Yates shuffle using cryptographic randomness. */
function shuffled(items: readonly string[]): string[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const target = randomInt(index + 1);
    const current = copy[index];
    const other = copy[target];
    if (current === undefined || other === undefined) continue;
    copy[index] = other;
    copy[target] = current;
  }
  return copy;
}

function parseOptionalId(
  body: Record<string, unknown>,
  field: 'libraryId' | 'groupId',
  maxLength: number,
  issues: FieldIssue[],
): string | undefined {
  const raw = body[field];
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') {
    issues.push({ field, message: `${field} must be a string when provided.` });
    return undefined;
  }
  const value = raw.trim();
  if (value.length === 0 || value.length > maxLength) {
    issues.push({ field, message: `${field} must be 1-${maxLength} characters when provided.` });
    return undefined;
  }
  return value;
}

/**
 * Test session endpoints.
 *
 * POST /api/sessions            start a session and get its planned entryIds
 * GET  /api/sessions            list the caller's sessions (newest first)
 * POST /api/sessions/:id/complete  finish a session; totals come from tracked answers
 *
 * Scope rules:
 *   library    plannedCount 10, 20, 30 or 50 only (never "all"); requires libraryId
 *   group      plannedCount 10, 20, 30, "all" or null ("all"/null = every entry in the group)
 *   libraries  all three libraries (units, topics, roots) in one test; plannedCount
 *              10, 20, 30 or 50 only; libraryId/groupId must be absent or null
 *   mistakes  plannedCount "all" or null only; pool = every active mistake row,
 *             including globally learned-but-active entries (409 NO_MISTAKES if none)
 * When fewer entries exist than requested, plannedCount resolves to the pool size.
 *
 * Optional `shuffle` (boolean, default false): when true, the saved question
 * order is randomized within each learning tier. The selected set is the same
 * either way; shuffle only changes its order. The app sends shuffle=true by
 * default (the UI switch).
 *
 * Library, group, and all-libraries sessions always order entries by learning priority:
 *   New      (no progress row, or seen_count = 0)
 *   Learning (seen at least once, learned = 0)
 *   Learned  (learned = 1)
 * Numeric selections (10/20/30/50 for a library or all libraries, 10/20/30 for a
 * group) fill New first, then Learning, then Learned, and only take from a lower
 * tier to reach the target. Shuffle never moves an entry into another tier.
 * Mistake re-tests keep their own ordering.
 *
 * Source order (used when shuffle is false and as the tie-break order for each
 * tier) is entry order_index within a library for library/group scopes. For an
 * all-libraries session it is library order_index (units, topics, roots) first,
 * then entry order_index within each library, then entry id.
 */
export function createSessionsRouter(pool: Pool, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(pool, config);

  router.post(
    '/',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = getAuth(res).user.id;
      const body = requireObjectBody(req.body);
      const issues: FieldIssue[] = [];
      addUnknownFieldIssues(
        body,
        ['scopeType', 'libraryId', 'groupId', 'mode', 'plannedCount', 'shuffle'],
        issues,
      );

      let shuffle = false;
      if (body.shuffle !== undefined) {
        if (typeof body.shuffle === 'boolean') {
          shuffle = body.shuffle;
        } else {
          issues.push({ field: 'shuffle', message: 'shuffle must be a boolean when provided.' });
        }
      }

      const scopeInput = readRequiredString(body, 'scopeType', issues, { min: 1, max: 16 });
      let scopeType: SessionScopeType | undefined;
      if (scopeInput !== undefined) {
        if ((SESSION_SCOPE_TYPES as readonly string[]).includes(scopeInput)) {
          scopeType = scopeInput as SessionScopeType;
        } else {
          issues.push({
            field: 'scopeType',
            message: 'scopeType must be one of "library", "group", "libraries", or "mistakes".',
          });
        }
      }

      const modeInput = readRequiredString(body, 'mode', issues, { min: 1, max: 16 });
      let mode: SessionMode | undefined;
      if (modeInput !== undefined) {
        if (isSessionMode(modeInput)) mode = modeInput;
        else issues.push({ field: 'mode', message: 'mode must be one of "en-zh", "zh-en", "spelling", or "mixed".' });
      }

      const libraryId = parseOptionalId(body, 'libraryId', 32, issues);
      const groupId = parseOptionalId(body, 'groupId', 100, issues);
      const hasGroupId = body.groupId !== undefined && body.groupId !== null;
      const hasLibraryId = body.libraryId !== undefined && body.libraryId !== null;

      // plannedCount is required unless noted; null is the explicit "All" marker
      // allowed for group and mistakes scopes. Missing is distinct from null.
      const rawPlanned = body.plannedCount;
      if (scopeType === 'library') {
        if (libraryId === undefined && !hasLibraryId) {
          issues.push({ field: 'libraryId', message: "libraryId is required when scopeType is 'library'." });
        }
        if (hasGroupId) {
          issues.push({ field: 'groupId', message: "groupId is only allowed when scopeType is 'group'." });
        }
        if (!(rawPlanned === 10 || rawPlanned === 20 || rawPlanned === 30 || rawPlanned === 50)) {
          issues.push({
            field: 'plannedCount',
            message: "plannedCount must be 10, 20, 30, or 50 when scopeType is 'library'.",
          });
        }
      } else if (scopeType === 'group') {
        if (libraryId === undefined && !hasLibraryId) {
          issues.push({ field: 'libraryId', message: "libraryId is required when scopeType is 'group'." });
        }
        if (groupId === undefined && !hasGroupId) {
          issues.push({ field: 'groupId', message: "groupId is required when scopeType is 'group'." });
        }
        if (!(rawPlanned === 10 || rawPlanned === 20 || rawPlanned === 30 || rawPlanned === 'all' || rawPlanned === null)) {
          issues.push({
            field: 'plannedCount',
            message: "plannedCount must be 10, 20, 30, \"all\", or null when scopeType is 'group'.",
          });
        }
      } else if (scopeType === 'libraries') {
        // "libraries" spans all three libraries, so it must not be narrowed by
        // a library or group id: both fields have to be absent or null.
        if (hasLibraryId) {
          issues.push({
            field: 'libraryId',
            message: "libraryId must be absent or null when scopeType is 'libraries'.",
          });
        }
        if (hasGroupId) {
          issues.push({
            field: 'groupId',
            message: "groupId must be absent or null when scopeType is 'libraries'.",
          });
        }
        if (!(rawPlanned === 10 || rawPlanned === 20 || rawPlanned === 30 || rawPlanned === 50)) {
          issues.push({
            field: 'plannedCount',
            message: "plannedCount must be 10, 20, 30, or 50 when scopeType is 'libraries'.",
          });
        }
      } else if (scopeType === 'mistakes') {
        if (hasGroupId) {
          issues.push({ field: 'groupId', message: "groupId is only allowed when scopeType is 'group'." });
        }
        if (!(rawPlanned === 'all' || rawPlanned === null)) {
          issues.push({
            field: 'plannedCount',
            message: "plannedCount must be \"all\" or null when scopeType is 'mistakes'.",
          });
        }
      } else if (scopeType !== undefined) {
        // Unreachable with the allowed set above, kept for exhaustiveness.
        issues.push({ field: 'scopeType', message: 'Unsupported scopeType.' });
      }

      // A malformed id (present but wrong type/too long) has already produced an
      // issue; the required checks above only fire when the field was absent.
      assertNoIssues(issues);

      const validScope = scopeType as SessionScopeType;
      const validMode = mode as SessionMode;

      if (validScope === 'library' || validScope === 'group') {
        const [libraryRows] = await pool.query<ScopeIdRow[]>(
          'SELECT `id` FROM `libraries` WHERE `id` = ? LIMIT 1',
          [libraryId],
        );
        if (!libraryRows[0]) throw new ApiError(404, 'LIBRARY_NOT_FOUND', 'Library not found.');
      }
      if (validScope === 'mistakes' && libraryId !== undefined) {
        const [libraryRows] = await pool.query<ScopeIdRow[]>(
          'SELECT `id` FROM `libraries` WHERE `id` = ? LIMIT 1',
          [libraryId],
        );
        if (!libraryRows[0]) throw new ApiError(404, 'LIBRARY_NOT_FOUND', 'Library not found.');
      }
      if (validScope === 'group') {
        const [groupRows] = await pool.query<ScopeIdRow[]>(
          'SELECT `id` FROM `groups` WHERE `library_id` = ? AND `id` = ? LIMIT 1',
          [libraryId, groupId],
        );
        if (!groupRows[0]) throw new ApiError(404, 'GROUP_NOT_FOUND', 'Group not found.');
      }

      let entryIds: string[];

      if (validScope === 'mistakes') {
        // Every active mistake row is eligible, including rows whose entry is
        // globally LEARNED: global LEARNED does not clear a mistake under the
        // strict MISTAKES-only rule (migration 006). Only an inactive row
        // (cleared by two consecutive MISTAKES-scoped correct answers) is out.
        const params: unknown[] = [userId];
        let sql =
          'SELECT m.`entry_id` AS `id` FROM `user_mistakes` m ' +
          'JOIN `entries` e ON e.`id` = m.`entry_id` ' +
          'WHERE m.`user_id` = ? AND m.`active` = 1';
        if (libraryId !== undefined) {
          sql += ' AND e.`library_id` = ?';
          params.push(libraryId);
        }
        sql += ' ORDER BY m.`last_mistaken_at` DESC, m.`entry_id` ASC';
        const [rows] = await pool.query<EntryIdRow[]>(sql, params);
        if (rows.length === 0) {
          throw new ApiError(409, 'NO_MISTAKES', 'There are no active mistakes to review.');
        }
        entryIds = rows.map((row) => row.id);
        if (shuffle) entryIds = shuffled(entryIds);
      } else {
        // Library/group scopes are limited to one library and use that
        // library's entry order. The all-libraries scope pools every entry and
        // uses the catalogue order: library order_index (units, topics, roots)
        // first, then entry order_index within each library.
        let params: unknown[];
        let sql =
          'SELECT e.`id`, COALESCE(p.`learned`, 0) AS `learned`, ' +
          'COALESCE(p.`seen_count`, 0) AS `seenCount` FROM `entries` e ';
        if (validScope === 'libraries') {
          params = [userId];
          sql +=
            'JOIN `libraries` l ON l.`id` = e.`library_id` ' +
            'LEFT JOIN `user_entry_progress` p ON p.`user_id` = ? AND p.`entry_id` = e.`id` ' +
            'ORDER BY l.`order_index` ASC, e.`order_index` ASC, e.`id` ASC';
        } else {
          params = [userId, libraryId];
          sql +=
            'LEFT JOIN `user_entry_progress` p ON p.`user_id` = ? AND p.`entry_id` = e.`id` ' +
            'WHERE e.`library_id` = ?';
          if (validScope === 'group') {
            sql += ' AND e.`group_id` = ?';
            params.push(groupId);
          }
          sql += ' ORDER BY e.`order_index` ASC, e.`id` ASC';
        }
        const [rows] = await pool.query<ScopeEntryRow[]>(sql, params);
        const allIds = rows.map((row) => row.id);

        // Tier 0 = New, 1 = Learning, 2 = Learned. Rows arrive in source order,
        // so each tier list is in source order too.
        const tiers: [string[], string[], string[]] = [[], [], []];
        for (const row of rows) {
          const tier =
            Number(row.learned) === 1 ? 2 : Number(row.seenCount) > 0 ? 1 : 0;
          tiers[tier].push(row.id);
        }

        if (validScope === 'group' && (rawPlanned === 'all' || rawPlanned === null)) {
          // All: every entry, always grouped New -> Learning -> Learned.
          entryIds = shuffle ? tiers.flatMap((tier) => shuffled(tier)) : tiers.flat();
        } else {
          // Validation above guarantees a numeric 10/20/30 (library: also 50).
          const requested = typeof rawPlanned === 'number' ? rawPlanned : 10;
          let remaining = Math.min(requested, allIds.length);
          entryIds = [];
          for (const tier of tiers) {
            if (remaining === 0) break;
            const take = Math.min(remaining, tier.length);
            if (take === 0) continue;
            // Random selection within a tier does not depend on shuffle; shuffle
            // only controls whether the picked tier is saved in random or source order.
            const picked = shuffled(tier).slice(0, take);
            if (shuffle) {
              entryIds.push(...picked);
            } else {
              const chosen = new Set(picked);
              entryIds.push(...tier.filter((id) => chosen.has(id)));
            }
            remaining -= take;
          }
        }
        if (entryIds.length === 0) {
          throw new ApiError(409, 'EMPTY_SCOPE', 'No entries are available in this scope.');
        }
      }

      const sessionId = randomUUID();
      const now = new Date();
      // Only library and group scopes carry a library id. Mistakes may carry an
      // optional library filter; an all-libraries session is always NULL.
      const libraryIdForRow =
        validScope === 'library' || validScope === 'group' ? (libraryId as string) : (libraryId ?? null);
      const groupIdForRow = validScope === 'group' ? (groupId as string) : null;

      const session = await withTransaction(pool, async (connection) => {
        await connection.query(
          'INSERT INTO `test_sessions` ' +
            '(`id`, `user_id`, `library_id`, `scope_type`, `group_id`, `mode`, `planned_count`, ' +
            '`entry_ids`, `status`, `answered_count`, `correct_count`, `started_at`) ' +
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, 0, ?)",
          [
            sessionId,
            userId,
            libraryIdForRow,
            validScope,
            groupIdForRow,
            validMode,
            entryIds.length,
            JSON.stringify(entryIds),
            now,
          ],
        );
        const [rows] = await connection.query<SessionRow[]>(
          `SELECT ${SESSION_COLUMNS} FROM \`test_sessions\` WHERE \`id\` = ? AND \`user_id\` = ? LIMIT 1`,
          [sessionId, userId],
        );
        const row = rows[0];
        if (!row) throw new Error('Inserted test session could not be read back.');
        return toSessionView(row);
      });

      res.status(201).json({ session });
    }),
  );

  // GET /api/sessions?limit=20&status=all|active|completed
  router.get(
    '/',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = getAuth(res).user.id;
      const issues: FieldIssue[] = [];

      let limit = 20;
      if (req.query.limit !== undefined) {
        const raw = req.query.limit;
        if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
          issues.push({ field: 'limit', message: 'limit must be an integer between 1 and 50.' });
        } else {
          const value = Number(raw);
          if (value < 1 || value > 50) {
            issues.push({ field: 'limit', message: 'limit must be an integer between 1 and 50.' });
          } else {
            limit = value;
          }
        }
      }

      let status: 'all' | 'active' | 'completed' = 'all';
      if (req.query.status !== undefined) {
        const raw = req.query.status;
        if (raw === 'all' || raw === 'active' || raw === 'completed') {
          status = raw;
        } else {
          issues.push({ field: 'status', message: 'status must be one of "all", "active", or "completed".' });
        }
      }
      assertNoIssues(issues);

      const params: unknown[] = [userId];
      let where = '`user_id` = ?';
      if (status !== 'all') {
        where += ' AND `status` = ?';
        params.push(status);
      }
      const [rows] = await pool.query<SessionRow[]>(
        `SELECT ${SESSION_COLUMNS} FROM \`test_sessions\` WHERE ${where} ` +
          'ORDER BY `started_at` DESC, `id` DESC LIMIT ?',
        [...params, limit],
      );
      res.status(200).json({ sessions: rows.map(toSessionView) });
    }),
  );

  // POST /api/sessions/:id/complete (no body required); totals come from tracked answers.
  router.post(
    '/:id/complete',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = getAuth(res).user.id;
      const rawId: unknown = req.params.id;
      const sessionId = typeof rawId === 'string' ? rawId : '';
      if (sessionId.length === 0 || sessionId.length > 64) {
        throw new ApiError(404, 'SESSION_NOT_FOUND', 'Test session not found.');
      }
      const now = new Date();

      const session = await withTransaction(pool, async (connection) => {
        const [rows] = await connection.query<SessionRow[]>(
          `SELECT ${SESSION_COLUMNS} FROM \`test_sessions\` WHERE \`id\` = ? AND \`user_id\` = ? FOR UPDATE`,
          [sessionId, userId],
        );
        const row = rows[0];
        if (!row) throw new ApiError(404, 'SESSION_NOT_FOUND', 'Test session not found.');
        if (row.status !== 'active') {
          throw new ApiError(409, 'SESSION_NOT_ACTIVE', 'Test session is no longer active.');
        }
        await connection.query(
          "UPDATE `test_sessions` SET `status` = 'completed', `completed_at` = ? " +
            'WHERE `id` = ? AND `user_id` = ?',
          [now, sessionId, userId],
        );
        row.status = 'completed';
        row.completed_at = now;
        return toSessionView(row);
      });

      res.status(200).json({ session });
    }),
  );

  return router;
}