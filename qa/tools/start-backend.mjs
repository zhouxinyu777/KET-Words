#!/usr/bin/env node
// Start the KET Words backend against the isolated QA test DB on the dedicated
// QA port and keep it running until Ctrl+C. Only this process tree is stopped.
// The database must already be prepared (run run-mysql-harness.mjs first).
//
// Usage: node qa/tools/start-backend.mjs [--json]
import { readConfig } from '../lib/config.mjs';
import { startBackend, isPortListening } from '../lib/backend.mjs';
import { databaseExists } from '../lib/mysql.mjs';

const cfg = readConfig();
if (!databaseExists(cfg.db.name, cfg)) {
  console.error(`Database ${cfg.db.name} does not exist yet. Run: node qa/tools/run-mysql-harness.mjs`);
  process.exit(1);
}
if (!process.argv.includes('--json')) {
  console.log(`[qa] starting backend on ${cfg.api.baseUrl} with DB ${cfg.db.name} (test env); Ctrl+C to stop`);
}
let handle;
try {
  handle = await startBackend({ cfg });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ baseUrl: cfg.api.baseUrl, port: cfg.api.port, database: cfg.db.name, pid: handle.pid, health: handle.health.body, logFile: handle.logFile }));
} else {
  console.log(`[qa] backend healthy at ${cfg.api.baseUrl}/api/health — pid ${handle.pid}, DB ${cfg.db.name}, log ${handle.logFile}`);
  console.log('[qa] ready for qa/tools/smoke.mjs, API tests, or browser QA. Never use port 5173.');
}
let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  if (!process.argv.includes('--json')) console.log(`\n[qa] ${signal}: stopping backend (pid ${handle.pid})...`);
  await handle.stop();
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline && (await isPortListening(cfg.api.port))) await new Promise((r) => setTimeout(r, 200));
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
// Keep the event loop alive (child process handles also keep it alive while running).
await new Promise(() => {});
