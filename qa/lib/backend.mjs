// Launch and drive the KET Words backend against the isolated QA test database.
// Discovers the backend commands from the root package.json scripts (owned by
// backend-engineer) or from QA_*_CMD overrides in qa/.env.test.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { readConfig, backendEnv, ROOT_DIR } from './config.mjs';

/** Default root script names by contract with backend-engineer. */
export const BACKEND_SCRIPTS = Object.freeze({
  migrate: ['db:migrate', 'db:setup', 'migrate'],
  seed: ['db:seed', 'seed'],
  buildServer: ['build:server'],
  // `pnpm server` runs server/src/index.ts directly on Node 26 (no watch, no build) —
  // the most deterministic choice for QA. `start` (built dist) and `dev:server` are fallbacks.
  start: ['server', 'start', 'server:start'],
  devServer: ['dev:server'],
});

export function readRootScripts() {
  const pkgFile = path.join(ROOT_DIR, 'package.json');
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
    return pkg.scripts || {};
  } catch (error) {
    throw new Error(`Cannot read root package.json scripts: ${error.message}`);
  }
}

function firstExisting(candidates, scripts) {
  return candidates.find((name) => Object.prototype.hasOwnProperty.call(scripts, name)) || null;
}

/** Resolve the backend workflow. Throws a clear error listing what is missing. */
export function resolveBackendCommands(cfg = readConfig()) {
  const scripts = readRootScripts();
  const override = cfg.commands;
  const resolved = {
    migrate: override.migrate ? { raw: override.migrate } : { script: firstExisting(BACKEND_SCRIPTS.migrate, scripts) },
    seed: override.seed ? { raw: override.seed } : { script: firstExisting(BACKEND_SCRIPTS.seed, scripts) },
    buildServer: { script: firstExisting(BACKEND_SCRIPTS.buildServer, scripts) },
    start: override.start
      ? { raw: override.start }
      : { script: firstExisting(BACKEND_SCRIPTS.start, scripts) || firstExisting(BACKEND_SCRIPTS.devServer, scripts) },
    // `server` means server/src/index.ts (no watch) per backend-engineer contract.
    devServer: { script: firstExisting(BACKEND_SCRIPTS.devServer, scripts) },
  };
  const missing = [];
  if (!resolved.migrate.script && !resolved.migrate.raw) missing.push('migrate script (expected one of: db:migrate, db:setup)');
  if (!resolved.seed.script && !resolved.seed.raw) missing.push('seed script (expected: db:seed)');
  if (!resolved.start.script && !resolved.start.raw) missing.push('start script (expected: start or dev:server)');
  if (missing.length) {
    throw new Error(
      `Backend commands are not available yet. Missing: ${missing.join('; ')}.\n` +
        'The root package.json scripts are owned by backend-engineer (t1/t2). ' +
        'You can also set QA_MIGRATE_CMD / QA_SEED_CMD / QA_START_CMD in qa/.env.test.',
    );
  }
  return resolved;
}

/** PATH additions so `node`, `pnpm`/`npm` and node_modules/.bin resolve in child shells. */
function toolPath() {
  const dirs = [];
  dirs.push(path.dirname(process.execPath));
  if (process.env.APPDATA) dirs.push(path.join(process.env.APPDATA, 'npm'));
  if (process.env.npm_config_prefix) dirs.push(path.join(process.env.npm_config_prefix, 'bin'));
  dirs.push(path.join(ROOT_DIR, 'node_modules', '.bin'));
  return dirs.join(path.delimiter);
}

function childEnv(cfg) {
  const env = backendEnv(cfg);
  const key = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
  env[key] = `${toolPath()}${path.delimiter}${env[key] || ''}`;
  return env;
}

function findPackageManager() {
  // Prefer the pnpm shim that is installed on this machine; fall back to npm.
  const candidates = [];
  if (process.env.APPDATA) {
    candidates.push(path.join(process.env.APPDATA, 'npm', 'pnpm.cmd'));
    candidates.push(path.join(process.env.APPDATA, 'npm', 'npm.cmd'));
  }
  const nodeDir = path.dirname(process.execPath);
  candidates.push(path.join(nodeDir, 'npm.cmd'));
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function commandFor(step, pm) {
  if (step.raw) return step.raw;
  if (!step.script) return null;
  if (!pm) throw new Error(`No pnpm/npm shim found to run root script "${step.script}". Set QA_*_CMD overrides.`);
  const name = path.basename(pm).toLowerCase();
  if (name.startsWith('pnpm')) return `"${pm}" run ${step.script}`;
  return `"${pm}" run ${step.script}`;
}

function spawnShell(command, { cwd = ROOT_DIR, env, timeoutMs = 180_000, logFile = null } = {}) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(command, {
      cwd,
      env,
      shell: true,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
    }, timeoutMs);
    child.stdout.on('data', (d) => {
      stdout += d.toString();
      if (logFile) fs.appendFileSync(logFile, d);
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
      if (logFile) fs.appendFileSync(logFile, d);
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: `${stderr}\n${error.message}`, timedOut, durationMs: Date.now() - startedAt, command });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr, timedOut, durationMs: Date.now() - startedAt, command });
    });
  });
}

/** Kill a process tree started by this harness (Windows: taskkill /T /F). */
export function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, encoding: 'utf8' });
  } else {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        /* already gone */
      }
    }
  }
}

/** Run a backend step (migrate / seed / build) to completion. */
export async function runBackendStep(stepName, { cfg = readConfig(), logFile = null, timeoutMs = 180_000 } = {}) {
  if (!logFile) {
    fs.mkdirSync(cfg.logDir, { recursive: true });
    logFile = path.join(cfg.logDir, `harness-${new Date().toISOString().replace(/[:.]/g, '-')}.log`);
  }
  const commands = resolveBackendCommands(cfg);
  const step = commands[stepName];
  if (!step) throw new Error(`Unknown or unconfigured backend step: ${stepName}`);
  const pm = findPackageManager();
  const command = commandFor(step, pm);
  if (!command) throw new Error(`Backend step ${stepName} is not configured`);
  fs.appendFileSync(logFile, `\n\n$ [${new Date().toISOString()}] ${command}\n`);
  const result = await spawnShell(command, { env: childEnv(cfg), timeoutMs, logFile });
  return { ...result, logFile, stepName, command };
}

function bindable(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', (error) => resolve(error.code === 'EADDRNOTAVAIL' || error.code === 'EAFNOSUPPORT'));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(port, host);
  });
}

/** Check whether a TCP port is free on both loopback stacks (127.0.0.1 and ::1). */
export async function checkPortFree(port) {
  const v4 = await bindable(port, '127.0.0.1');
  const v6 = await bindable(port, '::1');
  return v4 && v6;
}

function connectable(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (value) => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(800, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/** True when something is listening on the given local TCP port (IPv4 or IPv6 loopback). */
export async function isPortListening(port) {
  if (await connectable(port, '127.0.0.1')) return true;
  return connectable(port, '::1');
}

/** PIDs listening on a local TCP port according to netstat (Windows; [] elsewhere). */
export function listenerPids(port) {
  if (process.platform !== 'win32') return [];
  const result = spawnSync('netstat', ['-ano'], { encoding: 'utf8', windowsHide: true });
  if (result.status !== 0 || !result.stdout) return [];
  const pids = new Set();
  for (const line of result.stdout.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 5) continue;
    const [proto, local, , state, pid] = parts;
    if (!/^TCP/i.test(proto)) continue;
    if (!/LISTENING/i.test(state)) continue;
    if (!local.endsWith(`:${port}`)) continue;
    pids.add(Number(pid));
  }
  return [...pids].sort((a, b) => a - b);
}

async function waitForHealth(baseUrl, { timeoutMs = 60_000, proc, getLog } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'no response yet';
  while (Date.now() < deadline) {
    if (proc && proc.exitCode !== null) {
      return { ok: false, error: `backend process exited early with code ${proc.exitCode}`, log: getLog?.() };
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${baseUrl}/api/health`, { signal: controller.signal });
      clearTimeout(timer);
      const text = await res.text();
      if (res.status === 200) {
        let body = null;
        try {
          body = JSON.parse(text);
        } catch {
          /* keep null */
        }
        return { ok: true, status: res.status, body, text };
      }
      lastError = `HTTP ${res.status}: ${text.slice(0, 200)}`;
    } catch (error) {
      lastError = error.message;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return { ok: false, error: `health check timed out after ${timeoutMs}ms: ${lastError}`, log: getLog?.() };
}

/**
 * Start the backend on the dedicated QA API port with the test env.
 * Refuses to start if the port is already in use (never kills unknown processes).
 * Returns a handle with stop()/logs.
 */
export async function startBackend({ cfg = readConfig(), timeoutMs = 60_000, logFile = null } = {}) {
  const commands = resolveBackendCommands(cfg);
  const free = await checkPortFree(cfg.api.port);
  if (!free) {
    throw new Error(
      `QA API port ${cfg.api.port} is already in use. Refusing to start or kill anything. ` +
        'Free the port (or set QA_API_PORT) and retry.',
    );
  }
  if (!logFile) {
    fs.mkdirSync(cfg.logDir, { recursive: true });
    logFile = path.join(cfg.logDir, 'backend-qa.log');
  }
  const step = commands.start;
  const pm = findPackageManager();
  const command = commandFor(step, pm);
  fs.appendFileSync(logFile, `\n\n$ [${new Date().toISOString()}] ${command}\n`);
  const env = childEnv(cfg);
  // Use the built server when available (deterministic); fall back to whatever start is.
  const child = spawn(command, {
    cwd: ROOT_DIR,
    env,
    shell: true,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (d) => {
    logs += d.toString();
    fs.appendFileSync(logFile, d);
  });
  child.stderr.on('data', (d) => {
    logs += d.toString();
    fs.appendFileSync(logFile, d);
  });

  let stopped = false;
  const handle = {
    proc: child,
    pid: child.pid,
    command,
    logFile,
    baseUrl: cfg.api.baseUrl,
    port: cfg.api.port,
    getLogs: () => logs,
    async stop() {
      if (stopped) return;
      stopped = true;
      if (child.exitCode === null) {
        killTree(child.pid);
        await new Promise((resolve) => {
          const t = setTimeout(resolve, 4000);
          child.once('close', () => {
            clearTimeout(t);
            resolve();
          });
        });
      }
    },
  };

  const health = await waitForHealth(cfg.api.baseUrl, {
    timeoutMs,
    proc: child,
    getLog: () => logs.slice(-4000),
  });
  if (!health.ok) {
    await handle.stop();
    const error = new Error(
      `Backend failed to become healthy at ${cfg.api.baseUrl}/api/health: ${health.error}\n` +
        `--- backend log tail (${logFile}) ---\n${(health.log || logs).slice(-3000)}`,
    );
    error.logs = logs;
    error.logFile = logFile;
    throw error;
  }
  handle.health = health;
  return handle;
}

export { waitForHealth };
