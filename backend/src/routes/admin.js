import { Router } from 'express';
import { query } from '../db.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { CATALOG_MINIMUM } from '../lib/bookMeta.js';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/overview', async (_req, res) => {
  const [users, guests, books, downloads, popular, recentUsers] = await Promise.all([
    query('SELECT COUNT(*) AS n FROM users'),
    query('SELECT COUNT(*) AS n FROM sessions WHERE is_guest = 1 AND revoked_at IS NULL AND expires_at > NOW()'),
    query('SELECT COUNT(*) AS n FROM books'),
    query('SELECT COUNT(*) AS n FROM downloads'),
    query(
      `SELECT b.id, b.title, b.author, COUNT(*) AS downloads
         FROM downloads d
         JOIN books b ON b.id = d.book_id
        GROUP BY b.id, b.title, b.author
        ORDER BY downloads DESC, b.title
        LIMIT 8`,
    ),
    query('SELECT id, name, email, role, created_at AS createdAt FROM users ORDER BY created_at DESC LIMIT 8'),
  ]);
  const bookCount = Number(books.rows[0].n);
  res.json({
    users: Number(users.rows[0].n),
    activeGuestSessions: Number(guests.rows[0].n),
    books: bookCount,
    catalogReady: bookCount >= CATALOG_MINIMUM,
    catalogMinimum: CATALOG_MINIMUM,
    downloads: Number(downloads.rows[0].n),
    popular: popular.rows.map((row) => ({ ...row, downloads: Number(row.downloads) })),
    recentUsers: recentUsers.rows,
  });
});

export default router;
