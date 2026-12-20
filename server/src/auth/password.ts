import bcrypt from 'bcryptjs';

/** bcrypt cost factor. 10 is the standard interactive-login baseline. */
export const BCRYPT_ROUNDS = 10;
export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt only reads the first 72 bytes of a password, so longer input is rejected. */
export const PASSWORD_MAX_BYTES = 72;
export const PASSWORD_MAX_LENGTH = 72;

// Compared against when an account does not exist, so a failed login takes
// roughly the same time whether or not the identifier is registered.
const TIMING_EQUALIZER_HASH = bcrypt.hashSync('ket-words-timing-equalizer-not-a-password', BCRYPT_ROUNDS);

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

/** Verifies a password against a stored bcrypt hash; null hash fails safely. */
export async function verifyPassword(password: string, hash: string | null): Promise<boolean> {
  if (hash === null) {
    await bcrypt.compare(password, TIMING_EQUALIZER_HASH);
    return false;
  }
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}
