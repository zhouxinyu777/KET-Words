import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express';

/** Uniform error envelope for every non-2xx API response. */
export interface ErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export function errorBody(code: string, message: string, details?: unknown): ErrorBody {
  const body: ErrorBody = { error: { code, message } };
  if (details !== undefined) body.error.details = details;
  return body;
}

/** An expected, client-facing failure. Anything else becomes a 500. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function validationError(details: unknown, message = 'Request validation failed.'): ApiError {
  return new ApiError(400, 'VALIDATION_ERROR', message, details);
}

/** Express 5 forwards rejected promises itself; this also supports Express 4 style tests. */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}

/** MySQL/network error codes that mean the database itself is unreachable. */
const DATABASE_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EHOSTUNREACH',
  'ER_ACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR',
  'ER_CON_COUNT_ERROR',
  'PROTOCOL_CONNECTION_LOST',
  'POOL_CLOSED',
]);

interface ErrorLike {
  type?: string;
  status?: number;
  statusCode?: number;
  code?: string;
}

export interface ErrorHandlerOptions {
  logger?: Pick<Console, 'error'>;
}

/**
 * Converts every thrown value into the uniform JSON error envelope. Expected
 * ApiErrors keep their status/code; malformed request bodies get precise 4xx
 * codes; unexpected errors are logged server-side and returned as a generic
 * 500 without leaking stack traces or SQL details. When the database cannot
 * be reached, a 503 is returned instead of a misleading 500.
 */
export function createErrorHandler(options: ErrorHandlerOptions = {}): ErrorRequestHandler {
  const logger = options.logger ?? console;

  return (error: unknown, req: Request, res: Response, next: NextFunction): void => {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error instanceof ApiError) {
      res.status(error.status).json(errorBody(error.code, error.message, error.details));
      return;
    }

    const like = (typeof error === 'object' && error !== null ? error : {}) as ErrorLike;

    if (like.type === 'entity.parse.failed') {
      res.status(400).json(errorBody('INVALID_JSON', 'Request body is not valid JSON.'));
      return;
    }
    if (like.type === 'entity.too.large') {
      res.status(413).json(errorBody('PAYLOAD_TOO_LARGE', 'Request body is too large.'));
      return;
    }
    if (like.type === 'charset.unsupported' || like.type === 'encoding.unsupported') {
      res.status(415).json(errorBody('UNSUPPORTED_MEDIA_TYPE', 'Request body encoding is not supported.'));
      return;
    }
    if (error instanceof URIError) {
      res.status(400).json(errorBody('INVALID_REQUEST', 'Malformed request path or parameter.'));
      return;
    }
    if (typeof like.code === 'string' && DATABASE_UNAVAILABLE_CODES.has(like.code)) {
      logger.error(`Database unavailable while handling ${req.method} ${req.originalUrl}:`, error);
      res.status(503).json(errorBody('DATABASE_UNAVAILABLE', 'The database is unavailable.'));
      return;
    }

    logger.error(`Unhandled error while handling ${req.method} ${req.originalUrl}:`, error);
    res.status(500).json(errorBody('INTERNAL_ERROR', 'An unexpected error occurred.'));
  };
}