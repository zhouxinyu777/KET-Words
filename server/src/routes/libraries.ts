import { Router } from 'express';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import { ApiError, asyncHandler } from '../http/errors.ts';
import type { Entry } from '../types.ts';

interface LibraryRow extends RowDataPacket {
  id: string;
  title: string;
  title_zh: string | null;
  description: string;
  order_index: number;
  group_count: number;
  entry_count: number;
}

interface GroupRow extends RowDataPacket {
  id: string;
  title: string;
  title_zh: string | null;
  order_index: number;
  entry_count: number;
}

interface EntryRow extends RowDataPacket {
  id: string;
  library_id: string;
  group_id: string;
  term: string;
  variants: unknown;
  pos: unknown;
  clue: string;
}

export interface LibrarySummary {
  id: string;
  title: string;
  titleZh: string | null;
  description: string;
  order: number;
  groupCount: number;
  entryCount: number;
}

export interface GroupSummary {
  id: string;
  order: number;
  title: string;
  titleZh?: string;
  entryCount: number;
}

const LIBRARY_SELECT = `
  SELECT
    l.\`id\`,
    l.\`title\`,
    l.\`title_zh\`,
    l.\`description\`,
    l.\`order_index\`,
    (SELECT COUNT(*) FROM \`groups\` g WHERE g.\`library_id\` = l.\`id\`) AS \`group_count\`,
    (SELECT COUNT(*) FROM \`entries\` e WHERE e.\`library_id\` = l.\`id\`) AS \`entry_count\`
  FROM \`libraries\` l
`;

function toLibrarySummary(row: LibraryRow): LibrarySummary {
  return {
    id: row.id,
    title: row.title,
    titleZh: row.title_zh,
    description: row.description,
    order: Number(row.order_index),
    groupCount: Number(row.group_count),
    entryCount: Number(row.entry_count),
  };
}

function toGroupSummary(row: GroupRow): GroupSummary {
  const group: GroupSummary = {
    id: row.id,
    order: Number(row.order_index),
    title: row.title,
    entryCount: Number(row.entry_count),
  };
  if (row.title_zh !== null) group.titleZh = row.title_zh;
  return group;
}

/** mysql2 returns JSON columns as parsed values or strings depending on version/options. */
function jsonStringArray(value: unknown): string[] {
  let parsed: unknown = value;
  if (typeof value === 'string') parsed = JSON.parse(value);
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) {
    throw new Error('Unexpected JSON column value: expected an array of strings');
  }
  return parsed as string[];
}

/** Returns the Entry exactly in the app's Entry shape. */
function toEntry(row: EntryRow): Entry {
  return {
    id: row.id,
    bank: row.library_id as Entry['bank'],
    groupId: row.group_id,
    term: row.term,
    variants: jsonStringArray(row.variants),
    pos: jsonStringArray(row.pos),
    clue: row.clue,
  };
}

export function createLibrariesRouter(pool: Pool): Router {
  const router = Router();

  // GET /api/libraries -> catalogue metadata ordered by library order.
  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const [rows] = await pool.query<LibraryRow[]>(
        `${LIBRARY_SELECT} ORDER BY l.\`order_index\` ASC, l.\`id\` ASC`,
      );
      res.status(200).json({ libraries: rows.map(toLibrarySummary) });
    }),
  );

  // GET /api/libraries/:libraryId -> library metadata + groups + entries.
  router.get(
    '/:libraryId',
    asyncHandler(async (req, res) => {
      const rawId: unknown = req.params.libraryId;
      const libraryId = typeof rawId === 'string' ? rawId : '';
      if (libraryId.length === 0 || libraryId.length > 32) {
        throw new ApiError(404, 'LIBRARY_NOT_FOUND', 'Library not found.');
      }

      const [libraryRows] = await pool.query<LibraryRow[]>(
        `${LIBRARY_SELECT} WHERE l.\`id\` = ? LIMIT 1`,
        [libraryId],
      );
      const libraryRow = libraryRows[0];
      if (!libraryRow) {
        throw new ApiError(404, 'LIBRARY_NOT_FOUND', 'Library not found.');
      }

      const [groupRows] = await pool.query<GroupRow[]>(
        'SELECT g.`id`, g.`title`, g.`title_zh`, g.`order_index`, ' +
          '(SELECT COUNT(*) FROM `entries` e WHERE e.`library_id` = g.`library_id` AND e.`group_id` = g.`id`) AS `entry_count` ' +
          'FROM `groups` g WHERE g.`library_id` = ? ORDER BY g.`order_index` ASC, g.`id` ASC',
        [libraryId],
      );

      const [entryRows] = await pool.query<EntryRow[]>(
        'SELECT `id`, `library_id`, `group_id`, `term`, `variants`, `pos`, `clue` ' +
          'FROM `entries` WHERE `library_id` = ? ORDER BY `order_index` ASC, `id` ASC',
        [libraryId],
      );

      res.status(200).json({
        library: toLibrarySummary(libraryRow),
        groups: groupRows.map(toGroupSummary),
        entries: entryRows.map(toEntry),
      });
    }),
  );

  return router;
}