import type { Server } from 'node:http';
import { createApp } from './app.ts';
import { formatConfigError, loadConfig } from './config.ts';
import { createPool } from './db/pool.ts';

/** Starts the HTTP server and wires graceful shutdown for the pool. */
function main(): void {
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    console.error(formatConfigError(error));
    process.exitCode = 1;
    return;
  }

  const pool = createPool(config);
  const app = createApp({ config, pool });

  const server: Server = app.listen(config.port, config.host, () => {
    console.log(
      `KET Words server listening on http://${config.host}:${config.port} ` +
        `(database: ${config.db.name}, env: ${config.nodeEnv})`,
    );
  });

  server.on('error', (error: NodeJS.ErrnoException) => {
    console.error(`Server failed to start on ${config.host}:${config.port}: ${error.message}`);
    void pool
      .end()
      .catch(() => undefined)
      .finally(() => {
        process.exit(1);
      });
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; closing the HTTP server...`);
    // Do not let a stuck keep-alive connection hang shutdown forever.
    const forceExit = setTimeout(() => {
      console.error('Shutdown timed out; exiting.');
      process.exit(1);
    }, 8000);
    forceExit.unref();

    server.close((error) => {
      void pool
        .end()
        .catch(() => undefined)
        .finally(() => {
          clearTimeout(forceExit);
          if (error) {
            console.error(`Error while closing the server: ${error.message}`);
            process.exit(1);
          }
          process.exit(0);
        });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();