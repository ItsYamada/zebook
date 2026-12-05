import { Router } from 'express';
import { pool, query } from '../db.js';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { loadPages } from '../bookText.js';
import { resolveCover } from '../covers.js';
import { downloadLimiter, readLimiter } from '../middleware/limits.js';
import { decideDownload } from '../lib/downloadQuota.js';
import { sourceInfo } from '../lib/bookMeta.js';
import { downloadPredicate, progressOwner } from '../lib/owner.js';

const router = Router();

const ownerOf = (auth) => {
  const predicate = downloadPredicate(auth);
  return {
    ...predicate,
    ownedSql: downloadPredicate(auth, 'd').sql,
    lockSql: auth.isGuest
      ? 'SELECT id FROM sessions WHERE id = ? FOR UPDATE'
      : 'SELECT id FROM users WHERE id = ? FOR UPDATE',
    lockValue: auth.isGuest ? auth.sessionId : auth.userId,
  };
};

function bookIdOf(value) {
  const bookId = Number.parseInt(value, 10);
  return Number.isInteger(bookId) && bookId > 0 ? bookId : null;
}

// Escape LIKE wildcards so "100%" searches literally
const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// GET /api/books?title=&author=&search=&genre=&sort=title|author&page=1&limit=24
router.get('/', requireAuth, async (req, res) => {
  const title = String(req.query.title || '').trim().slice(0, 100);
  const author = String(req.query.author || '').trim().slice(0, 100);
  const search = String(req.query.search || '').trim().slice(0, 100);
  const genre = String(req.query.genre || '').trim().slice(0, 80);
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 24, 1), 50);
  const owner = ownerOf(req.auth);
  const order = req.query.sort === 'author' ? 'b.author, b.title' : 'b.title';

  const titleLike = `%${escapeLike(title)}%`;
  const authorLike = `%${escapeLike(author)}%`;
  const like = `%${escapeLike(search)}%`;
  const where = `(? = '' OR b.title LIKE ?)
                 AND (? = '' OR b.author LIKE ?)
                 AND (? = '' OR b.title LIKE ? OR b.author LIKE ? OR b.description LIKE ?)
                 AND (? = '' OR b.genre = ?)`;
  const whereParams = [title, titleLike, author, authorLike, search, like, like, like, genre, genre];

  const count = await query(`SELECT COUNT(*) AS total FROM books b WHERE ${where}`, whereParams);
  const total = Number(count.rows[0].total);

  const { rows } = await query(
    `SELECT b.id, b.title, b.author, b.genre, b.\`year\` AS \`year\`, b.cover_url,
            EXISTS (SELECT 1 FROM downloads d WHERE d.book_id = b.id AND ${owner.ownedSql}) AS downloaded
       FROM books b
      WHERE ${where}
      ORDER BY ${order}
      LIMIT ? OFFSET ?`,
    [...owner.params, ...whereParams, limit, (page - 1) * limit]
  );

  res.json({
    page,
    limit,
    total,
    totalPages: Math.max(Math.ceil(total / limit), 1),
    books: rows.map((r) => ({ ...r, downloaded: Boolean(r.downloaded) })),
  });
});

// GET /api/books/genres  -> for the category chips
router.get('/genres', requireAuth, async (_req, res) => {
  const { rows } = await query('SELECT genre, COUNT(*) AS `count` FROM books GROUP BY genre ORDER BY genre');
  res.json({ genres: rows.map((r) => ({ genre: r.genre, count: Number(r.count) })) });
});

router.get('/downloaded', requireAuth, async (req, res) => {
  const owner = ownerOf(req.auth);
  const { rows } = await query(
    `SELECT b.id, b.title, b.author, b.genre, b.\`year\` AS \`year\`, MAX(d.created_at) AS downloadedAt
       FROM downloads d
       JOIN books b ON b.id = d.book_id
      WHERE ${owner.sql}
      GROUP BY b.id, b.title, b.author, b.genre, b.\`year\`
      ORDER BY downloadedAt DESC`,
    owner.params,
  );
  res.json({ books: rows });
});

router.get('/:id', requireAuth, async (req, res) => {
  const bookId = bookIdOf(req.params.id);
  if (!bookId) return res.status(400).json({ error: 'Invalid book id' });
  const owner = ownerOf(req.auth);
  const { rows } = await query(
    `SELECT b.id, b.title, b.author, b.genre, b.description, b.language, b.\`year\` AS \`year\`, b.file_url,
            EXISTS (SELECT 1 FROM downloads d WHERE d.book_id = b.id AND ${owner.ownedSql}) AS downloaded,
            EXISTS (SELECT 1 FROM user_library ul WHERE ul.book_id = b.id AND ul.user_id = ?) AS inLibrary,
            EXISTS (SELECT 1 FROM user_library ul WHERE ul.book_id = b.id AND ul.user_id = ? AND ul.is_favorite = 1) AS isFavorite
       FROM books b
      WHERE b.id = ?`,
    [...owner.params, req.auth.userId || 0, req.auth.userId || 0, bookId],
  );
  if (!rows.length) return res.status(404).json({ error: 'Book not found' });
  const book = rows[0];
  const source = sourceInfo(book.file_url);
  res.json({
    id: book.id,
    title: book.title,
    author: book.author,
    genre: book.genre,
    description: book.description,
    language: book.language,
    year: book.year,
    downloaded: Boolean(book.downloaded),
    inLibrary: Boolean(book.inLibrary),
    isFavorite: Boolean(book.isFavorite),
    source: source.name,
    sourceUrl: book.file_url,
    license: source.license,
  });
});

// POST /api/books/:id/download  -> enforces 5 (guest) / 10 (user) downloads on the server
router.post('/:id/download', requireAuth, downloadLimiter, async (req, res) => {
  const bookId = bookIdOf(req.params.id);
  if (!bookId) return res.status(400).json({ error: 'Invalid book id' });

  const owner = ownerOf(req.auth);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(owner.lockSql, [owner.lockValue]);

    const [books] = await conn.query('SELECT id, title, file_url FROM books WHERE id = ?', [bookId]);
    if (!books.length) {
      await conn.rollback();
      return res.status(404).json({ error: 'Book not found' });
    }

    const [already] = await conn.query(
      `SELECT 1 FROM downloads WHERE ${owner.sql} AND book_id = ? LIMIT 1`,
      [...owner.params, bookId],
    );
    const [usedRows] = await conn.query(
      `SELECT COUNT(DISTINCT book_id) AS n FROM downloads WHERE ${owner.sql}`,
      owner.params,
    );
    const decision = decideDownload({ already: already.length > 0, used: Number(usedRows[0].n), limit: owner.limit });
    if (!decision.allowed) {
      await conn.rollback();
      return res.status(403).json({
        error: req.auth.isGuest
          ? `Guest limit reached (${owner.limit} downloads). Create an account to download up to ${config.limits.user} books.`
          : `Download limit reached (${owner.limit} books).`,
        code: 'DOWNLOAD_LIMIT',
        used: decision.used,
        limit: owner.limit,
      });
    }
    if (decision.consumes) {
      await conn.query(
        'INSERT INTO downloads (user_id, session_id, book_id, device_key) VALUES (?, ?, ?, ?)',
        [req.auth.userId, req.auth.sessionId, bookId, req.auth.isGuest ? req.auth.deviceKey : null],
      );
    }

    await conn.commit();
    const source = sourceInfo(books[0].file_url);
    res.json({
      message: `“${books[0].title}” is ready`,
      fileUrl: `/api/books/${bookId}/file`,
      sourceUrl: books[0].file_url,
      source: source.name,
      license: source.license,
      downloads: { used: decision.used, limit: owner.limit, remaining: decision.remaining },
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
});

// GET /api/books/:id/cover  -> redirects to the real cover image (public, so <img> tags can use it)
router.get('/:id/cover', async (req, res) => {
  const bookId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(bookId) || bookId < 1) return res.status(400).end();
  const { rows } = await query('SELECT id, title, author, cover_url FROM books WHERE id = ?', [bookId]);
  if (!rows.length) return res.status(404).end();

  let url = await resolveCover(rows[0]);
  if (!url && /^https:\/\/standardebooks\.org\//.test(rows[0].cover_url || '')) url = rows[0].cover_url; // second choice
  if (!url) {
    res.set('Cache-Control', 'public, max-age=300');
    return res.status(404).end(); // the apps then show the drawn cover
  }
  res.set('Cache-Control', 'public, max-age=86400');
  res.redirect(302, url);
});

// GET /api/books/:id/read?page=1  -> one page of the book text (only for books the owner has downloaded)
router.get('/:id/read', requireAuth, readLimiter, async (req, res) => {
  const bookId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(bookId) || bookId < 1) return res.status(400).json({ error: 'Invalid book id' });

  const { rows } = await query('SELECT id, title, author, file_url FROM books WHERE id = ?', [bookId]);
  if (!rows.length) return res.status(404).json({ error: 'Book not found' });

  const owner = ownerOf(req.auth);
  const owned = await query(`SELECT 1 FROM downloads WHERE ${owner.sql} AND book_id = ? LIMIT 1`, [...owner.params, bookId]);
  if (!owned.rowCount) return res.status(403).json({ error: 'Download this book first to read it.', code: 'NOT_DOWNLOADED' });

  const pages = await loadPages(rows[0]);
  if (!pages) return res.status(503).json({ error: 'The book text is temporarily unavailable. Please try again in a little while.', code: 'TEXT_UNAVAILABLE' });

  const totalPages = pages.length;
  const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), totalPages);
  res.json({ book: { id: rows[0].id, title: rows[0].title, author: rows[0].author }, page, totalPages, text: pages[page - 1] });
});

router.get('/:id/progress', requireAuth, async (req, res) => {
  const bookId = bookIdOf(req.params.id);
  if (!bookId) return res.status(400).json({ error: 'Invalid book id' });
  const { rows } = await query('SELECT page FROM reading_progress WHERE owner_key = ? AND book_id = ?', [progressOwner(req.auth), bookId]);
  res.json({ page: rows[0]?.page || 1 });
});

router.put('/:id/progress', requireAuth, async (req, res) => {
  const bookId = bookIdOf(req.params.id);
  const page = Number.parseInt(req.body?.page, 10);
  if (!bookId || !Number.isInteger(page) || page < 1) return res.status(400).json({ error: 'Invalid page' });
  const owner = ownerOf(req.auth);
  const owned = await query(`SELECT 1 FROM downloads WHERE ${owner.sql} AND book_id = ? LIMIT 1`, [...owner.params, bookId]);
  if (!owned.rowCount) return res.status(403).json({ error: 'Download this book first to read it.', code: 'NOT_DOWNLOADED' });
  await query(
    `INSERT INTO reading_progress (owner_key, book_id, page) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE page = VALUES(page)`,
    [progressOwner(req.auth), bookId, page],
  );
  res.json({ page });
});

router.get('/:id/file', requireAuth, downloadLimiter, async (req, res) => {
  const bookId = bookIdOf(req.params.id);
  if (!bookId) return res.status(400).json({ error: 'Invalid book id' });
  const { rows } = await query('SELECT id, title, author, file_url FROM books WHERE id = ?', [bookId]);
  if (!rows.length) return res.status(404).json({ error: 'Book not found' });
  const owner = ownerOf(req.auth);
  const owned = await query(`SELECT 1 FROM downloads WHERE ${owner.sql} AND book_id = ? LIMIT 1`, [...owner.params, bookId]);
  if (!owned.rowCount) return res.status(403).json({ error: 'Download this book first.', code: 'NOT_DOWNLOADED' });
  const pages = await loadPages(rows[0]);
  if (!pages) return res.status(503).json({ error: 'The book text is temporarily unavailable.', code: 'TEXT_UNAVAILABLE' });
  const source = sourceInfo(rows[0].file_url);
  const filename = `${rows[0].title}`.replace(/[^\w\s-]+/g, '').trim().slice(0, 80) || 'book';
  const body = `${rows[0].title}\n${rows[0].author}\n${source.license}\nSource: ${source.name}\n\n${pages.join('\n\n')}\n`;
  res.set('Content-Type', 'text/plain; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${filename}.txt"`);
  res.send(body);
});

export default router;
