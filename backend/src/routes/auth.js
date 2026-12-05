import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import crypto from 'node:crypto';
import { pool, query } from '../db.js';
import { config } from '../config.js';
import { signToken, requireAuth } from '../middleware/auth.js';
import { passwordProblem } from '../lib/passwords.js';
import { claimGuestDownloads } from '../lib/claimGuest.js';
import { deviceKeyFrom, downloadPredicate } from '../lib/owner.js';

const router = Router();

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const failures = new Map();

function locked(email) {
  const row = failures.get(email);
  if (!row) return false;
  if (Date.now() > row.until) {
    failures.delete(email);
    return false;
  }
  return row.count >= 8;
}

function noteFailure(email) {
  const row = failures.get(email) || { count: 0, until: Date.now() + 15 * 60 * 1000 };
  row.count += 1;
  row.until = Date.now() + 15 * 60 * 1000;
  failures.set(email, row);
}

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(8).max(72),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

// Helper: Creates a session row in MySQL and returns a signed JWT
async function issueUserToken(user) {
  const sessionId = crypto.randomUUID();
  const days = config.userSessionDays || 7;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  await query(
    `INSERT INTO sessions (id, user_id, is_guest, expires_at)
     VALUES (?, ?, 0, ?)`,
    [sessionId, user.id, expiresAt]
  );
  return signToken({ sid: sessionId, uid: user.id, role: user.role }, `${days}d`);
}

// POST /api/auth/register
router.post('/register', authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please check the highlighted fields', details: parsed.error.flatten().fieldErrors });
  }
  const { name, email, password } = parsed.data;
  const problem = passwordProblem(password, email);
  if (problem) return res.status(400).json({ error: problem, details: { password: [problem] } });

  const exists = await query('SELECT 1 FROM users WHERE email = ?', [email]);
  if (exists.rowCount > 0) return res.status(409).json({ error: 'That email is already registered' });

  const passwordHash = await bcrypt.hash(password, 12);
  const [result] = await pool.execute(
    'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
    [name, email, passwordHash]
  );

  const userId = result.insertId;
  const user = { id: userId, name, email, role: 'user' };

  const token = await issueUserToken(user);
  const claimed = await claimGuestDownloads(userId, req.body?.handoffToken);
  res.status(201).json({ token, user, claimedDownloads: claimed.moved });
});

// POST /api/auth/login
router.post('/login', authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email and password' });
  const { email, password } = parsed.data;
  if (locked(email)) return res.status(429).json({ error: 'Too many sign-in attempts. Try again in a few minutes.' });

  const { rows } = await query(
    'SELECT id, name, email, role, password_hash FROM users WHERE email = ?',
    [email]
  );
  const user = rows[0];
  const ok = user && (await bcrypt.compare(password, user.password_hash));
  if (!ok) {
    noteFailure(email);
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  failures.delete(email);

  const token = await issueUserToken(user);
  const claimed = await claimGuestDownloads(user.id, req.body?.handoffToken);
  delete user.password_hash;
  res.json({ token, user, claimedDownloads: claimed.moved });
});

// POST /api/auth/guest
router.post('/guest', authLimiter, async (req, res) => {
  const sessionId = crypto.randomUUID();
  const hours = config.guestSessionHours || 24;
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);
  const deviceKey = deviceKeyFrom(req);

  await query(
    `INSERT INTO sessions (id, user_id, is_guest, expires_at, device_key)
     VALUES (?, NULL, 1, ?, ?)`,
    [sessionId, expiresAt, deviceKey]
  );
  const token = signToken({ sid: sessionId, role: 'guest', guest: true }, `${hours}h`);
  res.status(201).json({ token, guest: true, downloadLimit: config.limits.guest });
});

// POST /api/auth/logout
router.post('/logout', requireAuth, async (req, res) => {
  await query('UPDATE sessions SET revoked_at = NOW() WHERE id = ?', [req.auth.sessionId]);
  res.json({ message: 'Logged out' });
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res) => {
  const { userId, isGuest } = req.auth;
  const owner = downloadPredicate(req.auth);
  const { rows } = await query(`SELECT COUNT(DISTINCT book_id) AS n FROM downloads WHERE ${owner.sql}`, owner.params);

  const used = rows[0]?.n || 0;
  res.json({
    isGuest,
    user: isGuest ? null : { id: userId, name: req.auth.name, email: req.auth.email, role: req.auth.role },
    downloads: { used, limit: isGuest ? config.limits.guest : config.limits.user },
  });
});

const profileSchema = z.object({ name: z.string().trim().min(2).max(100) });
const passwordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(72),
});

router.patch('/me', requireAuth, async (req, res) => {
  if (req.auth.isGuest) return res.status(403).json({ error: 'Create an account before editing a profile.' });
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a name between 2 and 100 characters.' });
  await query('UPDATE users SET name = ? WHERE id = ?', [parsed.data.name, req.auth.userId]);
  res.json({ user: { id: req.auth.userId, name: parsed.data.name, email: req.auth.email, role: req.auth.role } });
});

router.post('/password', requireAuth, async (req, res) => {
  if (req.auth.isGuest) return res.status(403).json({ error: 'Guests do not have a password.' });
  const parsed = passwordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Check the password fields.' });
  const problem = passwordProblem(parsed.data.newPassword, req.auth.email);
  if (problem) return res.status(400).json({ error: problem });
  const { rows } = await query('SELECT password_hash FROM users WHERE id = ?', [req.auth.userId]);
  const ok = rows[0] && await bcrypt.compare(parsed.data.currentPassword, rows[0].password_hash);
  if (!ok) return res.status(401).json({ error: 'The current password is wrong.' });
  const hash = await bcrypt.hash(parsed.data.newPassword, 12);
  await query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.auth.userId]);
  res.json({ message: 'Password updated.' });
});

router.post('/forgot', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const payload = { message: 'If that email is registered, a reset code is ready.' };
  if (!z.string().email().safeParse(email).success) return res.json(payload);
  const { rows } = await query('SELECT id FROM users WHERE email = ?', [email]);
  if (!rows.length) return res.json(payload);
  const code = String(crypto.randomInt(10000000, 99999999));
  const tokenHash = crypto.createHash('sha256').update(code).digest('hex');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
  await query('UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [rows[0].id]);
  await query('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)', [rows[0].id, tokenHash, expiresAt]);
  if (config.resetCodeInResponse) payload.resetCode = code;
  res.json(payload);
});

router.post('/reset', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();
  const password = String(req.body?.password || '');
  const problem = passwordProblem(password, email);
  if (problem) return res.status(400).json({ error: problem });
  const tokenHash = crypto.createHash('sha256').update(code).digest('hex');
  const { rows } = await query(
    `SELECT r.id, r.user_id FROM password_resets r
       JOIN users u ON u.id = r.user_id
      WHERE u.email = ? AND r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > NOW()`,
    [email, tokenHash],
  );
  if (!rows.length) return res.status(400).json({ error: 'That reset code is invalid or expired.' });
  const hash = await bcrypt.hash(password, 12);
  await query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, rows[0].user_id]);
  await query('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [rows[0].id]);
  await query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [rows[0].user_id]);
  res.json({ message: 'Password updated. Log in with the new password.' });
});

export default router;