// Minimal MySQL client wrapper around the official mysql CLI.
// Uses a temporary option file so the password never appears on a command line
// or in logs. Only QA-owned test databases may be addressed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readConfig, assertSafeTestDbName, PROTECTED_DATABASES } from './config.mjs';

const MYSQL_CANDIDATES = [
  process.env.QA_MYSQL_BIN,
  'C:\\Program Files\\MySQL\\MySQL Server 8.4\\bin\\mysql.exe',
  'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe',
  'C:\\xampp\\mysql\\bin\\mysql.exe',
].filter(Boolean);

let cachedMysqlBin = null;

export function findMysqlBin() {
  if (cachedMysqlBin) return cachedMysqlBin;
  for (const candidate of MYSQL_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      cachedMysqlBin = candidate;
      return cachedMysqlBin;
    }
  }
  if (process.env.QA_MYSQL_BIN) {
    throw new Error(`QA_MYSQL_BIN is set but not found: ${process.env.QA_MYSQL_BIN}`);
  }
  throw new Error(
    'mysql CLI not found. Set QA_MYSQL_BIN (or QA_MYSQL_BIN in qa/.env.test) to the full path of mysql.exe.',
  );
}

function optionFile(cfg) {
  // One short-lived option file per invocation; removed in a finally block by caller.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ket-qa-mysql-'));
  const file = path.join(dir, 'client.cnf');
  const escape = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const body = [
    '[client]',
    `host="${escape(cfg.db.host)}"`,
    `port=${cfg.db.port}`,
    `user="${escape(cfg.db.user)}"`,
    `password="${escape(cfg.db.password)}"`,
    'default-character-set=utf8mb4',
    '',
  ].join('\n');
  fs.writeFileSync(file, body, { encoding: 'utf8', mode: 0o600 });
  return { dir, file };
}

/**
 * Run SQL through the mysql CLI. Returns { stdout, stderr } (trimmed).
 * `sql` is piped through stdin so it never appears in process arguments.
 */
export function runMysql(sql, { database = null, cfg = readConfig(), allowNoDb = false, allowProtectedRead = false } = {}) {
  if (database !== null) {
    if (allowProtectedRead && database === 'ket_words') {
      /* read-only snapshot of the protected DB; guarded by callers (never used for writes) */
    } else {
      assertSafeTestDbName(database);
    }
  }
  if (!allowNoDb && database === null) {
    throw new Error('runMysql: database is required (pass allowNoDb:true only for server-level statements).');
  }
  const bin = findMysqlBin();
  const opt = optionFile(cfg);
  try {
    const args = [
      `--defaults-extra-file=${opt.file}`,
      '--batch',
      '--raw',
      '--skip-column-names',
      '--default-character-set=utf8mb4',
    ];
    if (database) args.push(database);
    const result = spawnSync(bin, args, {
      input: sql,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 120_000,
      env: { ...process.env, MYSQL_PWD: undefined },
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(
        `mysql exited with ${result.status}\nSQL: ${sql}\nstderr: ${(result.stderr || '').trim()}`,
      );
    }
    if (result.stderr && !/^mysql: \[Warning\]/m.test(result.stderr.trim())) {
      // Non-warning stderr is unexpected; surface it for diagnosis.
      process.stderr.write(result.stderr);
    }
    return { stdout: (result.stdout || '').trim(), stderr: (result.stderr || '').trim() };
  } finally {
    try {
      fs.rmSync(opt.dir, { recursive: true, force: true });
    } catch {
      /* ignore cleanup errors */
    }
  }
}

/** Run SQL that returns no rows (DDL/setup). */
export function execSql(sql, { database = null, cfg = readConfig(), allowNoDb = false } = {}) {
  return runMysql(sql, { database, cfg, allowNoDb });
}

/** First column of the first row as a string (or null). */
export function sqlScalar(sql, { database, cfg = readConfig(), allowProtectedRead = false } = {}) {
  const { stdout } = runMysql(sql, { database: database ?? cfg.db.name, cfg, allowProtectedRead });
  if (!stdout) return null;
  return stdout.split(/\r?\n/)[0].split('\t')[0];
}

export function sqlNumber(sql, opts = {}) {
  const value = sqlScalar(sql, opts);
  return value === null ? null : Number(value);
}

/**
 * Fetch rows as arrays of strings. `--raw` keeps values intact; suitable for
 * ids, names, counts and integer/timestamp columns. For text with embedded
 * newlines prefer queryJson().
 */
export function queryRows(sql, { database, cfg = readConfig(), allowProtectedRead = false } = {}) {
  const { stdout } = runMysql(sql, { database: database ?? cfg.db.name, cfg, allowProtectedRead });
  if (!stdout) return [];
  return stdout.split(/\r?\n/).map((line) => line.split('\t'));
}

/** Fetch `JSON_OBJECT(...) AS x` rows as parsed objects; safe for any text. */
export function queryJson(selectJsonObjectSql, { database, cfg = readConfig() } = {}) {
  const wrapped = `SELECT COALESCE(JSON_ARRAYAGG(x), JSON_ARRAY()) FROM (${selectJsonObjectSql}) AS qa_rows`;
  const { stdout } = runMysql(wrapped, { database: database ?? cfg.db.name, cfg });
  return JSON.parse(stdout || '[]');
}

/**
 * Internal read-only helpers. QA code may only WRITE to ket_words_test*; reading
 * `ket_words` is allowed solely to prove the harness never modified it.
 */
function readOnlyDbName(dbName, allowProtectedRead) {
  if (allowProtectedRead && dbName === 'ket_words') return dbName;
  return assertSafeTestDbName(dbName);
}

/** List base tables in a QA test database (or read-only in `ket_words` for snapshots). */
export function listTables(dbName, cfg = readConfig(), { allowProtectedRead = false } = {}) {
  readOnlyDbName(dbName, allowProtectedRead);
  const rows = queryRows(
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME",
    { database: dbName, cfg, allowProtectedRead },
  );
  return rows.map((r) => r[0]);
}

export function columnNames(dbName, table, cfg = readConfig(), { allowProtectedRead = false } = {}) {
  readOnlyDbName(dbName, allowProtectedRead);
  if (!/^[A-Za-z0-9_]+$/.test(table)) throw new Error(`unsafe table name: ${table}`);
  return queryRows(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${table}' ORDER BY ORDINAL_POSITION`,
    { database: dbName, cfg, allowProtectedRead },
  ).map((r) => r[0]);
}

export function countRows(dbName, table, cfg = readConfig(), { allowProtectedRead = false } = {}) {
  readOnlyDbName(dbName, allowProtectedRead);
  if (!/^[A-Za-z0-9_]+$/.test(table)) throw new Error(`unsafe table name: ${table}`);
  return sqlNumber(`SELECT COUNT(*) FROM \`${table}\``, { database: dbName, cfg, allowProtectedRead });
}

export function databaseExists(name, cfg = readConfig()) {
  const { stdout } = runMysql(
    `SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = '${name.replace(/'/g, "''")}'`,
    { allowNoDb: true, cfg },
  );
  return stdout.trim() !== '';
}

/**
 * Snapshot of the protected application database `ket_words` (existence +
 * table row counts, read-only). The harness compares before/after every
 * DB-touching step and fails loudly if anything about ket_words changed.
 */
export function snapshotProtectedDb(cfg = readConfig()) {
  const name = 'ket_words';
  const snap = { name, exists: databaseExists(name, cfg), tables: {}, capturedAt: new Date().toISOString() };
  if (!snap.exists) return snap;
  const tables = listTables(name, cfg, { allowProtectedRead: true }).filter((t) => !PROTECTED_DATABASES.includes(t));
  for (const table of tables) {
    snap.tables[table] = { rows: countRows(name, table, cfg, { allowProtectedRead: true }) };
  }
  return snap;
}

export function diffSnapshots(before, after) {
  const diffs = [];
  if (before.exists !== after.exists) diffs.push(`exists: ${before.exists} -> ${after.exists}`);
  for (const table of new Set([...Object.keys(before.tables), ...Object.keys(after.tables)])) {
    const b = before.tables[table]?.rows;
    const a = after.tables[table]?.rows;
    if (b !== a) diffs.push(`${table}: ${b ?? '(missing)'} -> ${a ?? '(missing)'}`);
  }
  return diffs;
}

/**
 * Drop and recreate the isolated QA test database. Refuses anything except
 * ket_words_test(_suffix). Never touches `ket_words`.
 */
export function recreateTestDatabase(cfg = readConfig()) {
  const name = assertSafeTestDbName(cfg.db.name);
  execSql(
    `DROP DATABASE IF EXISTS \`${name}\`;\n` +
      `CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;`,
    { allowNoDb: true, cfg },
  );
  return name;
}
