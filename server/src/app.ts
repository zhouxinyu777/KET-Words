import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import type { Express } from 'express';
import type { Pool } from 'mysql2/promise';
import type { AppConfig } from './config.ts';
import { createErrorHandler, errorBody } from './http/errors.ts';
import { createAnswersRouter } from './routes/answers.ts';
import { createAuthRouter } from './routes/auth.ts';
import { createHealthRouter } from './routes/health.ts';
import { createLibrariesRouter } from './routes/libraries.ts';
import { createMistakesRouter } from './routes/mistakes.ts';
import { createProgressRouter } from './routes/progress.ts';
import { createRankingRouter } from './routes/ranking.ts';
import { createSessionsRouter } from './routes/sessions.ts';

export interface CreateAppOptions {
  config: AppConfig;
  pool: Pool;
  logger?: Pick<Console, 'error'>;
}

/**
 * Builds the Express application.
 *
 *   /api/health            liveness + database ping
 *   /api/libraries         library metadata list
 *   /api/libraries/:id     library metadata, groups, and entries
 *   /api/auth/*            register, login, logout, me, settings, change-password
 *   /api/answers           answer one question (auth; server-side evaluation)
 *   /api/progress          per-entry progress, summary, mode/daily stats, sessions (auth)
 *   /api/ranking           top 10 users by learned/learning counts plus the caller (auth)
 *   /api/mistakes          active mistakes (auth)
 *   /api/sessions          start/list/complete test sessions (auth)
 *   /api/*                 JSON 404 (never the SPA shell)
 *   everything else        dist/ static files, then SPA fallback for path-like
 *                          GET requests so client-side routes survive a reload
 *
 * No CORS middleware is needed: in development Vite proxies /api to this
 * server, and in production the same process serves the built frontend, so
 * every request is same-origin.
 */
export function createApp({ config, pool, logger = console }: CreateAppOptions): Express {
  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // API responses (especially user-owned data) must never be cached by
  // browsers or intermediary proxies. This runs before the body parser so even
  // malformed-request errors carry the header.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api/health', createHealthRouter(pool));
  app.use('/api/libraries', createLibrariesRouter(pool));
  app.use('/api/auth', createAuthRouter(pool, config));
  app.use('/api/answers', createAnswersRouter(pool, config));
  app.use('/api/progress', createProgressRouter(pool, config));
  app.use('/api/ranking', createRankingRouter(pool, config));
  app.use('/api/mistakes', createMistakesRouter(pool, config));
  app.use('/api/sessions', createSessionsRouter(pool, config));

  // Unknown API endpoints always answer with the JSON error envelope.
  app.use('/api', (_req, res) => {
    res.status(404).json(errorBody('NOT_FOUND', 'API route not found.'));
  });

  const distDir = config.paths.distDir;
  const indexFile = path.join(distDir, 'index.html');

  // Built frontend assets (Vite output). Missing files fall through below.
  app.use(express.static(distDir, { index: 'index.html', fallthrough: true }));

  // SPA fallback for extension-less GET/HEAD requests (e.g. /login, /units).
  // A missing asset such as /assets/app.js keeps its 404 instead of receiving
  // index.html, which would mask a broken build behind a MIME error.
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    if (path.extname(req.path) !== '') {
      next();
      return;
    }
    if (!fs.existsSync(indexFile)) {
      res.status(404).json(
        errorBody(
          'FRONTEND_NOT_BUILT',
          'The frontend build (dist/index.html) is not available. Run `pnpm build` first.',
        ),
      );
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile, (error) => {
      if (error) next(error);
    });
  });

  app.use((_req, res) => {
    res.status(404).json(errorBody('NOT_FOUND', 'Resource not found.'));
  });

  app.use(createErrorHandler({ logger }));

  return app;
}