const COMMON = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', 'qwerty123',
  'iloveyou', 'admin123', 'letmein1', 'welcome1', 'changeme', 'abc12345',
  'passw0rd', 'qwertyui', '1q2w3e4r', 'zaq12wsx',
]);

/**
 * Returns a human-readable problem, or null when the password is acceptable.
 * Bcrypt only uses the first 72 bytes, so longer passwords are rejected.
 */
export function passwordProblem(password, email = '') {
  const value = String(password || '');
  if (value.length < 8) return 'Use at least 8 characters';
  if (value.length > 72) return 'Use at most 72 characters';
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return 'Use both letters and a number';
  if (COMMON.has(value.toLowerCase())) return 'Choose a less common password';
  const local = String(email || '').split('@')[0].toLowerCase();
  if (local.length >= 3 && value.toLowerCase().includes(local)) return 'Do not include your email name in the password';
  return null;
}
