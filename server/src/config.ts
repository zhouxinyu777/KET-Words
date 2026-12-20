import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

/**
 * Project root, resolved from this file rather than process.cwd() so the
 * server finds `.env`, `dist/`, migrations, and the generated vocabulary no
 * matter which directory it was started from. This file lives at
 * server/src/config.ts in development and server/dist/config.js after a build;
 * both are two levels below the root.
 */
export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Values already present in the process environment (for example variables
// supplied by a test harness or a hosting platform) always win over `.env`.
dotenv.config({ path: path.join(ROOT_DIR, '.env'), quiet: true });

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export interface DatabaseConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  name: string;
  connectionLimit: number;
}

export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  host: string;
  port: number;
  db: DatabaseConfig;
  jwtSecret: string;
  sessionCookieName: string;
  sessionTtlHours: number;
  cookieSecure: boolean;
  paths: {
    rootDir: string;
    distDir: string;
    migrationsDir: string;
    generatedVocabPath: string;
  };
}

function readInt(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[name]?.trim();
  if (raw === undefined || raw === '') return fallback;
  if (!/^-?\d+$/.test(raw)) {
    throw new ConfigError(`${name} must be an integer (received "${raw}").`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new ConfigError(`${name} must be between ${min} and ${max} (received ${value}).`);
  }
  return value;
}

function readBoolean(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: boolean,
): boolean {
  const raw = env[name]?.trim().toLowerCase();
  if (raw === undefined || raw === '') return fallback;
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  throw new ConfigError(`${name} must be true or false (received "${env[name]}").`);
}

function readString(env: NodeJS.ProcessEnv, name: string, fallback: string): string {
  const raw = env[name]?.trim();
  return raw === undefined || raw === '' ? fallback : raw;
}

const DB_NAME_PATTERN = /^[A-Za-z0-9_]{1,64}$/;
const COOKIE_NAME_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
export const MIN_JWT_SECRET_LENGTH = 32;
// The value shipped in .env.example must never be usable as a real secret.
export const JWT_SECRET_PLACEHOLDER = 'replace-with-a-long-random-secret-at-least-32-characters';

/**
 * Reads and validates server configuration. Every database command and every
 * server start goes through this function, so a bad value fails fast with a
 * readable message instead of surfacing later as a confusing SQL error.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = readString(env, 'NODE_ENV', 'development').toLowerCase();
  const isProduction = nodeEnv === 'production';

  const host = readString(env, 'HOST', '127.0.0.1');
  const port = readInt(env, 'PORT', 3001, 1, 65535);

  const dbName = (env.DB_NAME ?? 'ket_words').trim();
  if (!DB_NAME_PATTERN.test(dbName)) {
    throw new ConfigError(
      'DB_NAME may contain only letters, digits, and underscores (1-64 characters).',
    );
  }

  const db: DatabaseConfig = {
    host: readString(env, 'DB_HOST', '127.0.0.1'),
    port: readInt(env, 'DB_PORT', 3306, 1, 65535),
    user: readString(env, 'DB_USER', 'root'),
    // Passwords may legitimately contain spaces, so they are not trimmed.
    password: env.DB_PASSWORD ?? '',
    name: dbName,
    connectionLimit: readInt(env, 'DB_CONNECTION_LIMIT', 10, 1, 100),
  };

  const jwtSecret = env.JWT_SECRET ?? '';
  if (jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
    throw new ConfigError(
      `JWT_SECRET is required and must be at least ${MIN_JWT_SECRET_LENGTH} characters. ` +
        'Copy .env.example to .env and set a long random value (for example: ' +
        "node -e \"console.log(require('node:crypto').randomBytes(48).toString('hex'))\").",
    );
  }
  if (jwtSecret === JWT_SECRET_PLACEHOLDER) {
    throw new ConfigError(
      'JWT_SECRET is still the placeholder from .env.example. Generate a unique random value ' +
        "(for example: node -e \"console.log(require('node:crypto').randomBytes(48).toString('hex'))\").",
    );
  }

  const sessionCookieName = readString(env, 'SESSION_COOKIE_NAME', 'ket_session');
  if (!COOKIE_NAME_PATTERN.test(sessionCookieName)) {
    throw new ConfigError('SESSION_COOKIE_NAME may contain only letters, digits, "_" and "-" (1-32 characters).');
  }

  return {
    nodeEnv,
    isProduction,
    host,
    port,
    db,
    jwtSecret,
    sessionCookieName,
    sessionTtlHours: readInt(env, 'SESSION_TTL_HOURS', 168, 1, 8760),
    cookieSecure: readBoolean(env, 'COOKIE_SECURE', isProduction),
    paths: {
      rootDir: ROOT_DIR,
      distDir: path.join(ROOT_DIR, 'dist'),
      migrationsDir: path.join(ROOT_DIR, 'server', 'migrations'),
      generatedVocabPath: path.join(ROOT_DIR, 'src', 'data', 'generated.ts'),
    },
  };
}

/** Formats configuration problems for CLI entry points. */
export function formatConfigError(error: unknown): string {
  if (error instanceof ConfigError) {
    return `Server configuration error:\n  ${error.message}`;
  }
  return error instanceof Error ? error.message : String(error);
}
