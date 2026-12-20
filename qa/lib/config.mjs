// QA harness configuration and safety guards.
// Self-contained: only Node.js built-ins; no root/node_modules dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const QA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT_DIR = path.resolve(QA_DIR, '..');
export const ENV_FILE = path.join(QA_DIR, '.env.test');
export const TMP_DIR = path.join(QA_DIR, 'artifacts', 'tmp');
export const LOG_DIR = path.join(QA_DIR, 'artifacts', 'logs');
export const REPORT_DIR = path.join(QA_DIR, 'reports');

/** Parse a KEY=VALUE env file. Does not expand variables or execute anything. */
export function parseEnvFile(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

/**
 * Load qa/.env.test into process.env for any key that is not already set.
 * Real process environment variables always win over the file.
 */
export function loadQaEnvFile(file = ENV_FILE) {
  if (!fs.existsSync(file)) return { loaded: false, file };
  const values = parseEnvFile(fs.readFileSync(file, 'utf8'));
  for (const [key, value] of Object.entries(values)) {
    if (!/^QA_/.test(key)) continue; // only QA_* variables are accepted from the file
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return { loaded: true, file, keys: Object.keys(values) };
}

loadQaEnvFile();

// ---------------------------------------------------------------------------
// Safety guards: the harness may only touch ket_words_test* and QA ports.
// ---------------------------------------------------------------------------

/** Databases the harness must never create, modify, drop or seed. */
export const PROTECTED_DATABASES = Object.freeze([
  'ket_words',
  'mysql',
  'information_schema',
  'performance_schema',
  'sys',
]);

/** Ports that belong to the user or non-QA services and must never be used/killed. */
export const PROTECTED_PORTS = Object.freeze([3306, 5173, 5174, 3001, 3002, 52733]);

const SAFE_DB_NAME = /^ket_words_test(?:_[a-z0-9]+)?$/;

export function assertSafeTestDbName(name) {
  if (typeof name !== 'string' || !SAFE_DB_NAME.test(name) || PROTECTED_DATABASES.includes(name)) {
    throw new Error(
      `SAFETY: refusing database name ${JSON.stringify(name)}. ` +
        'QA may only use ket_words_test or ket_words_test_<suffix>; ket_words is off-limits.',
    );
  }
  return name;
}

/** QA backend ports live in a dedicated 3100-3199 range. */
export function assertSafeApiPort(rawPort) {
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 3100 || port > 3199) {
    throw new Error(
      `SAFETY: refusing port ${JSON.stringify(rawPort)}. QA backend ports must be in 3100-3199 (default 3101). ` +
        'Never use 5173 (user Vite), 5174 (frontend QA), 3001/3002 (backend) or 3306 (MySQL).',
    );
  }
  return port;
}

export function readConfig() {
  const dbName = assertSafeTestDbName(process.env.QA_DB_NAME || 'ket_words_test');
  const apiPort = assertSafeApiPort(process.env.QA_API_PORT || 3101);
  return {
    rootDir: ROOT_DIR,
    qaDir: QA_DIR,
    tmpDir: TMP_DIR,
    logDir: LOG_DIR,
    envFile: ENV_FILE,
    envFilePresent: fs.existsSync(ENV_FILE),
    db: {
      host: process.env.QA_DB_HOST || '127.0.0.1',
      port: Number(process.env.QA_DB_PORT || 3306),
      user: process.env.QA_DB_USER || 'root',
      password: process.env.QA_DB_PASSWORD ?? '',
      name: dbName,
    },
    api: {
      port: apiPort,
      host: '127.0.0.1',
      baseUrl: `http://127.0.0.1:${apiPort}`,
    },
    mysqlBin: process.env.QA_MYSQL_BIN || null,
    commands: {
      migrate: process.env.QA_MIGRATE_CMD || null,
      seed: process.env.QA_SEED_CMD || null,
      start: process.env.QA_START_CMD || null,
    },
    web: {
      port: Number(process.env.QA_WEB_PORT || 5174),
      url: process.env.QA_WEB_URL || 'http://127.0.0.1:5174',
    },
  };
}

/** Environment handed to every backend command the harness spawns. */
export function backendEnv(cfg = readConfig()) {
  const testDb = cfg.db.name;
  const testSecret = 'qa-only-session-secret-not-for-production';
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    // Common naming variants: backend may read any of these, all point to the test DB.
    DB_HOST: cfg.db.host,
    DB_PORT: String(cfg.db.port),
    DB_USER: cfg.db.user,
    DB_USERNAME: cfg.db.user,
    DB_PASSWORD: cfg.db.password,
    DB_NAME: testDb,
    DB_DATABASE: testDb,
    MYSQL_HOST: cfg.db.host,
    MYSQL_PORT: String(cfg.db.port),
    MYSQL_USER: cfg.db.user,
    MYSQL_PASSWORD: cfg.db.password,
    MYSQL_DATABASE: testDb,
    DATABASE_URL: `mysql://${encodeURIComponent(cfg.db.user)}:${encodeURIComponent(cfg.db.password)}@${cfg.db.host}:${cfg.db.port}/${testDb}`,
    PORT: String(cfg.api.port),
    API_PORT: String(cfg.api.port),
    SERVER_PORT: String(cfg.api.port),
    JWT_SECRET: testSecret,
    SESSION_SECRET: testSecret,
    COOKIE_SECURE: 'false',
    CORS_ORIGIN: cfg.web.url,
    APP_ORIGIN: cfg.web.url,
    WEB_ORIGIN: cfg.web.url,
    QA_DB_NAME: testDb,
    QA_API_PORT: String(cfg.api.port),
  };
  // Never let a stray QA_* command override leak into commands where it could confuse tools.
  delete env.QA_MIGRATE_CMD;
  delete env.QA_SEED_CMD;
  delete env.QA_START_CMD;
  return env;
}
