import { config } from '../config.js';

export function deviceKeyFrom(req) {
  const raw = String(req.get('x-device-key') || '').trim();
  return /^[A-Za-z0-9-]{8,64}$/.test(raw) ? raw : null;
}

/** Stable key for reading progress: the account on every device, otherwise the guest device. */
export function progressOwner(auth) {
  if (!auth.isGuest && auth.userId) return `u:${auth.userId}`;
  if (auth.deviceKey) return `d:${auth.deviceKey}`;
  return `s:${auth.sessionId}`;
}

/** SQL fragment that finds this visitor's download rows. Pass an alias when the table is aliased. */
export function downloadPredicate(auth, alias = '') {
  const col = (name) => (alias ? `${alias}.${name}` : name);
  if (!auth.isGuest) return { sql: `${col('user_id')} = ?`, params: [auth.userId], limit: config.limits.user };
  if (auth.deviceKey) {
    return {
      sql: `(${col('device_key')} = ? OR ${col('session_id')} = ?)`,
      params: [auth.deviceKey, auth.sessionId],
      limit: config.limits.guest,
    };
  }
  return { sql: `${col('session_id')} = ?`, params: [auth.sessionId], limit: config.limits.guest };
}
