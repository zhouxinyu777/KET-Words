import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * True when the module referenced by `moduleUrl` is the process entry point.
 * Used so CLI scripts can be imported by tests without running immediately.
 */
export function isMainModule(moduleUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  const entryPath = path.resolve(entry);
  const modulePath = path.resolve(fileURLToPath(moduleUrl));
  return process.platform === 'win32'
    ? entryPath.toLowerCase() === modulePath.toLowerCase()
    : entryPath === modulePath;
}
