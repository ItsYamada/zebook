import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db.js';
import { deviceKeyFrom } from '../lib/owner.js';

export const signToken = (payload, expiresIn = '7d') => {
  return jwt.sign(payload, config.jwtSecret, { expiresIn });
};

export const requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication token required' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    const { sid, uid, role, guest } = decoded;

    const { rows } = await query(
      'SELECT id, user_id, is_guest, expires_at, revoked_at FROM sessions WHERE id = ?',
      [sid]
    );

    const session = rows[0];
    if (!session || session.revoked_at || new Date(session.expires_at) < new Date()) {
      return res.status(401).json({ error: 'Session expired or invalid' });
    }

    let userDetails = null;
    if (uid && !guest) {
      const userRes = await query('SELECT id, name, email, role FROM users WHERE id = ?', [uid]);
      userDetails = userRes.rows[0] || null;
    }

    const isGuest = Boolean(guest || session.is_guest);
    req.auth = {
      sessionId: sid,
      userId: uid || null,
      role: isGuest ? 'guest' : (userDetails?.role || role || 'user'),
      isGuest,
      name: userDetails?.name,
      email: userDetails?.email,
      deviceKey: deviceKeyFrom(req),
    };

    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

export function requireUser(req, res, next) {
  if (!req.auth || req.auth.isGuest || !req.auth.userId) {
    return res.status(403).json({ error: 'Create an account to use My Library.', code: 'GUEST' });
  }
  return next();
}

export function requireAdmin(req, res, next) {
  if (!req.auth || req.auth.isGuest || req.auth.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator access required' });
  }
  return next();
}