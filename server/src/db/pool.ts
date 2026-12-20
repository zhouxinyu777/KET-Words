import mysql from 'mysql2/promise';
import type { Pool, PoolConnection, PoolOptions } from 'mysql2/promise';
import type { AppConfig, DatabaseConfig } from '../config.ts';

/**
 * Connection options shared by the application pool and migration/seed
 * connections. The session time zone is forced to UTC so DATETIME defaults and
 * JS Date values agree; mysql2's `timezone: 'Z'` makes it parse and serialise
 * dates as UTC regardless of the host's local time zone.
 */
export function connectionOptions(db: DatabaseConfig): PoolOptions {
  return {
    host: db.host,
    port: db.port,
    user: db.user,
    password: db.password,
    database: db.name,
    charset: 'UTF8MB4_0900_AI_CI',
    timezone: 'Z',
    connectTimeout: 5000,
    waitForConnections: true,
    connectionLimit: db.connectionLimit,
    queueLimit: 0,
    // Multi-statement queries are only enabled for the migration runner.
    multipleStatements: false,
  };
}

/** SQL run on every new pooled connection before it is handed to callers. */
export const SESSION_INIT_SQL = [
  "SET time_zone = '+00:00'",
  "SET NAMES utf8mb4 COLLATE utf8mb4_0900_ai_ci",
] as const;

export function createPool(config: AppConfig): Pool {
  const pool = mysql.createPool(connectionOptions(config.db));
  // `pool.pool` is the underlying callback pool; its 'connection' event fires
  // once per physical connection, in order before the first query on it.
  pool.pool.on('connection', (connection) => {
    for (const sql of SESSION_INIT_SQL) {
      connection.query(sql);
    }
  });
  return pool;
}

export async function pingDatabase(pool: Pool): Promise<void> {
  await pool.query('SELECT 1');
}

/**
 * Runs `work` inside a transaction on a dedicated connection. Commits on
 * success, rolls back on any error, and always releases the connection.
 */
export async function withTransaction<T>(
  pool: Pool,
  work: (connection: PoolConnection) => Promise<T>,
): Promise<T> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    try {
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      try {
        await connection.rollback();
      } catch {
        // The original error is more useful than a rollback failure.
      }
      throw error;
    }
  } finally {
    connection.release();
  }
}
