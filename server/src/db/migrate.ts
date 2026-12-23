import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import type { Connection, RowDataPacket } from 'mysql2/promise';
import { formatConfigError, loadConfig } from '../config.ts';
import type { AppConfig } from '../config.ts';
import { isMainModule } from '../lib/is-main.ts';
import { connectionOptions, SESSION_INIT_SQL } from './pool.ts';

const MIGRATION_FILE_PATTERN = /^(\d+)_[A-Za-z0-9_-]+\.sql$/;

/**
 * Narrow compatibility exceptions for a migration whose file was rewritten
 * after release without needing a data backfill. An applied database may still
 * hold the historical checksum; accepting only these exact known values lets
 * the runner refresh that checksum while every other modified applied
 * migration still fails loudly.
 *
 * 003_guest_account: the existence guard changed from
 *   id + username + email -> username = 'guest'
 * which does not change any row on already-provisioned databases.
 */
const LEGACY_APPLIED_CHECKSUMS: Readonly<Record<string, readonly string[]>> = {
  '003_guest_account': ['d417e291a632c12f0ded634e0427adf1f7b580407da51850dc3bd65a410b9a4c'],
};

export interface MigrationFile {
  /** File name without the `.sql` suffix, e.g. `001_initial_schema`. */
  version: string;
  filename: string;
  sql: string;
  checksum: string;
}

export interface MigrationResult {
  database: string;
  applied: string[];
  skipped: string[];
}

interface AppliedMigrationRow extends RowDataPacket {
  version: string;
  checksum: string;
}

function checksumOf(sql: string): string {
  return createHash('sha256').update(sql, 'utf8').digest('hex');
}

/** Loads migration files in numeric-prefix order. CRLF is normalised to LF. */
export async function loadMigrations(migrationsDir: string): Promise<MigrationFile[]> {
  const entries = await readdir(migrationsDir, { withFileTypes: true });
  const filenames = entries
    .filter((entry) => entry.isFile() && MIGRATION_FILE_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => {
      const numberA = Number(MIGRATION_FILE_PATTERN.exec(a)?.[1] ?? 0);
      const numberB = Number(MIGRATION_FILE_PATTERN.exec(b)?.[1] ?? 0);
      return numberA - numberB || a.localeCompare(b, 'en');
    });

  const migrations: MigrationFile[] = [];
  for (const filename of filenames) {
    const sql = (await readFile(path.join(migrationsDir, filename), 'utf8')).replace(/\r\n/g, '\n');
    if (sql.trim() === '') {
      throw new Error(`Migration ${filename} is empty.`);
    }
    migrations.push({
      version: filename.replace(/\.sql$/, ''),
      filename,
      sql,
      checksum: checksumOf(sql),
    });
  }
  return migrations;
}

/**
 * Creates the configured database when it is missing. The name is validated
 * by loadConfig (letters, digits, underscores only), so interpolating it as a
 * quoted identifier is safe.
 */
export async function ensureDatabase(config: AppConfig): Promise<void> {
  const admin = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    connectTimeout: 5000,
    timezone: 'Z',
  });
  try {
    await admin.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.db.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
  } finally {
    await admin.end();
  }
}

async function openMigrationConnection(config: AppConfig): Promise<Connection> {
  const connection = await mysql.createConnection({
    ...connectionOptions(config.db),
    connectionLimit: undefined,
    // A migration file contains several DDL statements; only this short-lived
    // connection allows multiple statements. The application pool never does.
    multipleStatements: true,
  });
  for (const sql of SESSION_INIT_SQL) {
    await connection.query(sql);
  }
  return connection;
}

/**
 * Applies every pending migration in order. Applied migrations are recorded
 * with a SHA-256 checksum so a later run skips them; editing a migration that
 * was already applied is rejected instead of silently drifting. Running the
 * command repeatedly is therefore safe and idempotent.
 */
export async function runMigrations(
  config: AppConfig,
  log: (message: string) => void = () => {},
): Promise<MigrationResult> {
  await ensureDatabase(config);
  const connection = await openMigrationConnection(config);
  try {
    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`schema_migrations\` (
        \`version\` VARCHAR(191) NOT NULL,
        \`checksum\` CHAR(64) NOT NULL,
        \`applied_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`version\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    const [appliedRows] = await connection.query<AppliedMigrationRow[]>(
      'SELECT `version`, `checksum` FROM `schema_migrations`',
    );
    const applied = new Map(appliedRows.map((row) => [row.version, row.checksum]));
    const migrations = await loadMigrations(config.paths.migrationsDir);
    const result: MigrationResult = { database: config.db.name, applied: [], skipped: [] };

    for (const migration of migrations) {
      const existingChecksum = applied.get(migration.version);
      if (existingChecksum !== undefined) {
        if (existingChecksum !== migration.checksum) {
          const legacyChecksums = LEGACY_APPLIED_CHECKSUMS[migration.version];
          if (!legacyChecksums?.includes(existingChecksum)) {
            throw new Error(
              `Migration ${migration.filename} was modified after it was applied ` +
                '(checksum mismatch). Add a new migration instead of editing an applied one.',
            );
          }
          await connection.query(
            'UPDATE `schema_migrations` SET `checksum` = ? WHERE `version` = ?',
            [migration.checksum, migration.version],
          );
          log(
            `Refreshed the recorded checksum for ${migration.filename} ` +
              '(compatible in-place rewrite; no data replay needed).',
          );
        }
        result.skipped.push(migration.version);
        continue;
      }

      try {
        await connection.query(migration.sql);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Migration ${migration.filename} failed: ${message}`);
      }
      await connection.query(
        'INSERT INTO `schema_migrations` (`version`, `checksum`) VALUES (?, ?)',
        [migration.version, migration.checksum],
      );
      result.applied.push(migration.version);
      log(`Applied migration ${migration.filename}`);
    }

    return result;
  } finally {
    await connection.end();
  }
}

async function main(): Promise<void> {
  try {
    const config = loadConfig();
    const result = await runMigrations(config, (message) => console.log(message));
    console.log(
      `Database \`${result.database}\` is ready: ${result.applied.length} migration(s) applied, ` +
        `${result.skipped.length} already applied.`,
    );
  } catch (error) {
    console.error(`Migration failed.\n${formatConfigError(error)}`);
    process.exitCode = 1;
  }
}

if (isMainModule(import.meta.url)) {
  await main();
}
