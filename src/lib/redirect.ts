export interface PostAuthState {
  from?: unknown;
}

/**
 * Safe post-login destination from the location state set by ProtectedRoute.
 * Only same-app absolute paths are accepted (never protocol-relative or auth pages).
 */
export function getPostAuthPath(state: unknown): string {
  if (typeof state !== 'object' || state === null) return '/';
  const from = (state as PostAuthState).from;
  if (typeof from !== 'string') return '/';
  if (!from.startsWith('/') || from.startsWith('//')) return '/';
  if (from === '/login' || from.startsWith('/login?') || from === '/register' || from.startsWith('/register?')) {
    return '/';
  }
  return from;
}
