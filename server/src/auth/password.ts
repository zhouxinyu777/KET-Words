import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';

/** bcrypt cost factor. 10 is the standard interactive-login baseline. */
export const BCRYPT_ROUNDS = 10;
/** Passwords may be as short as one non-empty character. */
export const PASSWORD_MIN_LENGTH = 1;
/** Practical cap: the JSON body limit, not a password policy minimum/maximum. */
export const PASSWORD_MAX_LENGTH = 100_000;

/**
 * bcrypt only consumes the first 72 UTF-8 bytes. Passwords longer than that
 * are pre-hashed with SHA-256 to a 64-byte hex digest before bcrypt; the
 * stored value keeps the inner hash and carries this marker. Shorter legacy
 * hashes stay plain bcrypt so existing accounts keep verifying unchanged.
 */
const BCRYPT_SHA256_PREFIX = 'bcrypt-sha256$';
const BCRYPT_MAX_BYTES = 72;

function prehashPassword(password: string): string {
  return createHash('sha256').update(password, 'utf8').digest('hex');
}

// Compared against when an account does not exist, so a failed login takes
// roughly the same time whether or not the identifier is registered.
const TIMING_EQUALIZER_HASH = bcrypt.hashSync('ket-words-timing-equalizer-not-a-password', BCRYPT_ROUNDS);

export async function hashPassword(password: string): Promise<string> {
  if (Buffer.byteLength(password, 'utf8') > BCRYPT_MAX_BYTES) {
    const inner = await bcrypt.hash(prehashPassword(password), BCRYPT_ROUNDS);
    return `${BCRYPT_SHA256_PREFIX}${inner}`;
  }
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

/** Verifies a password against a stored bcrypt or bcrypt-sha256 hash; null fails safely. */
export async function verifyPassword(password: string, hash: string | null): Promise<boolean> {
  if (hash === null) {
    await bcrypt.compare(password, TIMING_EQUALIZER_HASH);
    return false;
  }
  try {
    if (hash.startsWith(BCRYPT_SHA256_PREFIX)) {
      return await bcrypt.compare(prehashPassword(password), hash.slice(BCRYPT_SHA256_PREFIX.length));
    }
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}
