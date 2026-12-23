/**
 * Display-only username capitalization: uppercase the first character only
 * when it is a lowercase ASCII English letter. Stored and API usernames keep
 * their original case, and login remains case-insensitive.
 */
export function capitalizeEnglishInitial(value: string): string {
  return /^[a-z]/.test(value) ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}
