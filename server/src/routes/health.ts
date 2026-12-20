import { Router } from 'express';
import type { Pool } from 'mysql2/promise';
import { asyncHandler } from '../http/errors.ts';

/**
 * GET /api/health
 * 200 when the API is up and MySQL answers a trivial query; 503 with the same
 * shape plus an error envelope when the database cannot be reached.
 */
export function createHealthRouter(pool: Pool): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const timestamp = new Date().toISOString();
      try {
        await pool.query('SELECT 1');
        res.status(200).json({ ok: true, status: 'ok', database: 'up', timestamp });
      } catch {
        res.status(503).json({
          ok: false,
          status: 'error',
          database: 'down',
          timestamp,
          error: { code: 'DATABASE_UNAVAILABLE', message: 'The database is not reachable.' },
        });
      }
    }),
  );

  return router;
}