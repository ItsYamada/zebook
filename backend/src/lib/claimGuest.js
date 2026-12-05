import jwt from 'jsonwebtoken';
import { query } from '../db.js';
import { config } from '../config.js';

/**
 * Copies a guest session's books onto a new or existing account, up to the registered limit.
 * The guest session is then revoked so the same five downloads cannot be reused.
 */
export async function claimGuestDownloads(userId, handoffToken) {
  if (!handoffToken) return { moved: 0 };
  let decoded;
  try {
    decoded = jwt.verify(handoffToken, config.jwtSecret);
  } catch {
    return { moved: 0 };
  }
  if (!decoded.guest || !decoded.sid) return { moved: 0 };

  const guestBooks = await query('SELECT DISTINCT book_id FROM downloads WHERE session_id = ?', [decoded.sid]);
  const owned = await query('SELECT DISTINCT book_id FROM downloads WHERE user_id = ?', [userId]);
  const have = new Set(owned.rows.map((row) => row.book_id));
  let used = have.size;
  let moved = 0;
  for (const row of guestBooks.rows) {
    if (have.has(row.book_id)) continue;
    if (used >= config.limits.user) break;
    await query(
      'INSERT INTO downloads (user_id, session_id, book_id) VALUES (?, ?, ?)',
      [userId, decoded.sid, row.book_id],
    );
    have.add(row.book_id);
    used += 1;
    moved += 1;
  }
  await query('UPDATE sessions SET revoked_at = NOW() WHERE id = ? AND revoked_at IS NULL', [decoded.sid]);
  return { moved };
}
