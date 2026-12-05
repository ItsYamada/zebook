import { Router } from 'express';
import { query } from '../db.js';
import { requireAuth, requireUser } from '../middleware/auth.js';

const router = Router();

function bookIdOf(value) {
  const bookId = Number.parseInt(value, 10);
  return Number.isInteger(bookId) && bookId > 0 ? bookId : null;
}

async function libraryList(userId, favoritesOnly) {
  const { rows } = await query(
    `SELECT b.id, b.title, b.author, b.genre, b.\`year\` AS year, ul.is_favorite,
            EXISTS (SELECT 1 FROM downloads d WHERE d.book_id = b.id AND d.user_id = ?) AS downloaded
       FROM user_library ul
       JOIN books b ON b.id = ul.book_id
      WHERE ul.user_id = ? AND (? = 0 OR ul.is_favorite = 1)
      ORDER BY ul.added_at DESC`,
    [userId, userId, favoritesOnly ? 1 : 0],
  );
  return rows.map((row) => ({ ...row, downloaded: Boolean(row.downloaded), isFavorite: Boolean(row.is_favorite) }));
}

router.get('/', requireAuth, requireUser, async (req, res) => {
  const favoritesOnly = req.query.favorites === '1' || req.query.favorites === 'true';
  res.json({ books: await libraryList(req.auth.userId, favoritesOnly) });
});

router.get('/favorites', requireAuth, requireUser, async (req, res) => {
  res.json({ books: await libraryList(req.auth.userId, true) });
});

router.post('/:bookId', requireAuth, requireUser, async (req, res) => {
  const bookId = bookIdOf(req.params.bookId);
  if (!bookId) return res.status(400).json({ error: 'Invalid book id' });
  const found = await query('SELECT id, title FROM books WHERE id = ?', [bookId]);
  if (!found.rowCount) return res.status(404).json({ error: 'Book not found' });
  await query(
    'INSERT INTO user_library (user_id, book_id, is_favorite) VALUES (?, ?, 0) ON DUPLICATE KEY UPDATE added_at = added_at',
    [req.auth.userId, bookId],
  );
  res.status(201).json({ message: `“${found.rows[0].title}” is in My Library.` });
});

router.delete('/:bookId', requireAuth, requireUser, async (req, res) => {
  const bookId = bookIdOf(req.params.bookId);
  if (!bookId) return res.status(400).json({ error: 'Invalid book id' });
  await query('DELETE FROM user_library WHERE user_id = ? AND book_id = ?', [req.auth.userId, bookId]);
  res.json({ message: 'Removed from My Library.' });
});

router.put('/:bookId/favorite', requireAuth, requireUser, async (req, res) => {
  const bookId = bookIdOf(req.params.bookId);
  if (!bookId) return res.status(400).json({ error: 'Invalid book id' });
  const found = await query('SELECT id, title FROM books WHERE id = ?', [bookId]);
  if (!found.rowCount) return res.status(404).json({ error: 'Book not found' });
  const on = req.body?.isFavorite !== false;
  if (on) {
    await query(
      `INSERT INTO user_library (user_id, book_id, is_favorite) VALUES (?, ?, 1)
       ON DUPLICATE KEY UPDATE is_favorite = 1`,
      [req.auth.userId, bookId],
    );
  } else {
    await query('UPDATE user_library SET is_favorite = 0 WHERE user_id = ? AND book_id = ?', [req.auth.userId, bookId]);
  }
  res.json({ message: on ? `“${found.rows[0].title}” is a favorite.` : `“${found.rows[0].title}” is no longer a favorite.`, isFavorite: on });
});

export default router;
