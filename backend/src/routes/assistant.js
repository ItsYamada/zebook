import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { pool, query } from '../db.js';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { GeminiError, generateContent } from '../gemini.js';
import { catalogReply } from '../assistant/execute.js';

const router = Router();

const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => String(req.auth?.userId || req.auth?.sessionId || 'anon'),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: 'Too many questions in a short time. Try again in a few minutes.', code: 'RATE_LIMIT' });
  },
});

const chatSchema = z.object({
  messages: z.array(z.object({
    role: z.enum(['user', 'model']),
    text: z.string().trim().min(1).max(1500),
  })).min(1).max(12),
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'book', 'books', 'something', 'recommend', 'please', 'about', 'what', 'would', 'could', 'should', 'like']);

function searchWords(raw) {
  const words = String(raw || '')
    .toLowerCase()
    .split(/[^a-z0-9']+/)
    .filter((word) => word.length >= 3 && !STOP.has(word));
  return [...new Set(words)].slice(0, 6);
}

function bookCard(row) {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    genre: row.genre,
    year: row.year ?? null,
  };
}

async function searchCatalog({ query: q, genre }) {
  const words = searchWords(q);
  const genreName = String(genre || '').trim().slice(0, 80);
  if (!words.length && !genreName) return { books: [], note: 'Pass a query, a genre, or both.' };

  const clauses = [];
  const params = [];
  for (const word of words) {
    const like = `%${escapeLike(word)}%`;
    clauses.push('(b.title LIKE ? OR b.author LIKE ? OR b.genre LIKE ? OR b.description LIKE ?)');
    params.push(like, like, like, like);
  }
  let where = clauses.length ? clauses.join(' OR ') : '1 = 1';
  if (genreName) {
    where = `(${where}) AND b.genre LIKE ?`;
    params.push(`%${escapeLike(genreName)}%`);
  }

  const { rows } = await query(
    `SELECT b.id, b.title, b.author, b.genre, b.\`year\` AS year, LEFT(b.description, 320) AS description
       FROM books b
      WHERE ${where}
      ORDER BY b.title
      LIMIT 40`,
    params
  );

  const ranked = rows
    .map((row) => {
      const title = row.title.toLowerCase();
      const author = row.author.toLowerCase();
      const genreText = row.genre.toLowerCase();
      const description = (row.description || '').toLowerCase();
      let score = 0;
      for (const word of words) {
        if (title.includes(word)) score += 5;
        if (author.includes(word)) score += 4;
        if (genreText.includes(word)) score += 3;
        if (description.includes(word)) score += 1;
      }
      if (genreName && genreText.includes(genreName.toLowerCase())) score += 3;
      return { row, score };
    })
    .sort((a, b) => b.score - a.score || a.row.title.localeCompare(b.row.title))
    .slice(0, 8)
    .map(({ row }) => row);

  return {
    books: ranked.map((row) => ({ ...bookCard(row), description: row.description || '' })),
    note: ranked.length ? 'Recommend only these books.' : 'No catalog match. Say so instead of inventing a title.',
  };
}

async function getBook(id) {
  const bookId = Number(id);
  if (!Number.isInteger(bookId) || bookId < 1) return { error: 'bookId must be a number from search_catalog.' };
  const { rows } = await query(
    'SELECT id, title, author, genre, `year` AS year, LEFT(description, 500) AS description FROM books WHERE id = ?',
    [bookId]
  );
  if (!rows.length) return { error: 'No book with that id.' };
  return { book: { ...bookCard(rows[0]), description: rows[0].description || '' } };
}

async function proposeSave(auth, bookId) {
  if (auth.isGuest || !auth.userId) {
    return { error: 'This person is a guest and cannot save books. Ask them to create an account.' };
  }
  const found = await getBook(bookId);
  if (found.error) return found;

  const already = await query('SELECT 1 FROM user_library WHERE user_id = ? AND book_id = ?', [auth.userId, found.book.id]);
  if (already.rowCount) {
    return { alreadySaved: true, book: bookCard(found.book), note: 'Already in My Library. Do not ask them to confirm again.' };
  }

  const id = crypto.randomUUID();
  const book = bookCard(found.book);
  await query(
    `INSERT INTO pending_actions (id, user_id, action, payload, status) VALUES (?, ?, 'save_to_library', CAST(? AS JSON), 'pending')`,
    [id, auth.userId, JSON.stringify({ bookId: book.id, title: book.title, author: book.author })]
  );
  return {
    pending: { id, book },
    note: 'Not saved yet. The app is showing Yes / Not now. Tell them to confirm. Do not say it is already in My Library.',
  };
}

const searchTool = {
  name: 'search_catalog',
  description: 'Search the ZeBook catalog by words in the title, author, genre, or description. Returns real books only.',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Words to match, such as "mystery holmes" or an author name.' },
      genre: { type: 'string', description: 'Optional genre, such as Mystery or Classics.' },
    },
  },
};

const bookTool = {
  name: 'get_book',
  description: 'Look up one catalog book by the numeric id returned from search_catalog.',
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'integer', description: 'Book id from search_catalog.' },
    },
    required: ['id'],
  },
};

const saveTool = {
  name: 'propose_save',
  description: 'Offer to save one catalog book to My Library. Does not save it. The user must confirm in the app.',
  parameters: {
    type: 'object',
    properties: {
      bookId: { type: 'integer', description: 'Book id from search_catalog or get_book.' },
    },
    required: ['bookId'],
  },
};

function systemPrompt(auth, genres) {
  const name = String(auth.name || '').replace(/[\r\n]/g, ' ').slice(0, 100);
  const who = auth.isGuest
    ? 'The person is browsing as a guest. They can ask for recommendations but cannot save books. If they ask to save one, tell them to create an account.'
    : `The person is a registered user${name ? ` named ${name}` : ''}. Call propose_save only when they clearly want one specific book kept. That call only prepares a suggestion. Never say the book is already in My Library.`;
  return [
    'You are ZeBook\'s reading assistant. You help people choose a public-domain book from this library.',
    'Recommend, compare, and describe only books returned by search_catalog or get_book. Never invent a title, author, or id.',
    'If a search returns nothing, say so and ask for a different author or genre.',
    'Write a few plain sentences. No markdown, no bullet lists.',
    who,
    genres ? `Genres in this catalog: ${genres}.` : 'The catalog genre list is unavailable.',
  ].join('\n');
}

function remember(picks, books) {
  for (const book of books) {
    const card = bookCard(book);
    const existing = picks.findIndex((item) => item.id === card.id);
    if (existing >= 0) picks.splice(existing, 1);
    picks.unshift(card);
  }
  picks.splice(6);
}

async function runTool(auth, call, picks) {
  if (call.name === 'search_catalog') {
    const result = await searchCatalog(call.args || {});
    if (result.books.length) picks.splice(0, picks.length, ...result.books.slice(0, 6).map(bookCard));
    return result;
  }
  if (call.name === 'get_book') {
    const result = await getBook(call.args?.id);
    if (result.book) remember(picks, [result.book]);
    return result;
  }
  if (call.name === 'propose_save') {
    const result = await proposeSave(auth, call.args?.bookId);
    if (result.pending) remember(picks, [result.pending.book]);
    if (result.book) remember(picks, [result.book]);
    return result;
  }
  return { error: `Unknown tool ${call.name}.` };
}

// GET /api/assistant/status  -> whether a key is configured (never the key itself)
router.get('/status', requireAuth, (_req, res) => {
  const gemini = Boolean(config.geminiApiKey);
  res.json({
    configured: true,
    engine: gemini ? 'gemini' : 'catalog',
    model: gemini ? config.geminiModel : 'catalog',
  });
});

// POST /api/assistant/chat  { messages: [{ role: 'user'|'model', text }] }
router.post('/chat', requireAuth, chatLimiter, async (req, res) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Send a short message.', code: 'BAD_MESSAGE' });
  const messages = parsed.data.messages;
  if (messages[messages.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'The latest message has to be from you.', code: 'BAD_MESSAGE' });
  }
  if (!config.geminiApiKey) {
    const last = messages[messages.length - 1].text;
    return res.json(await catalogReply(last, req.auth));
  }

  const genreRows = await query('SELECT genre FROM books GROUP BY genre ORDER BY genre');
  const genres = genreRows.rows.map((row) => row.genre).join(', ');
  const tools = [{ functionDeclarations: req.auth.isGuest ? [searchTool, bookTool] : [searchTool, bookTool, saveTool] }];
  const contents = messages.map((message) => ({ role: message.role, parts: [{ text: message.text }] }));
  const picks = [];
  let pending = null;

  try {
    let reply = '';
    for (let round = 0; round < 4; round += 1) {
      // The last turn has to answer in words, using the catalog results already gathered.
      const turn = await generateContent({
        system: systemPrompt(req.auth, genres),
        contents,
        tools: round < 3 ? tools : undefined,
      });
      if (!turn.calls.length) {
        reply = turn.text;
        break;
      }
      contents.push(turn.content);
      const parts = [];
      for (const call of turn.calls) {
        const result = await runTool(req.auth, call, picks);
        if (result.pending) pending = result.pending;
        parts.push({
          functionResponse: {
            name: call.name,
            ...(call.id ? { id: call.id } : {}),
            response: result,
          },
        });
      }
      contents.push({ role: 'user', parts });
      reply = turn.text;
    }

    res.json({
      reply: reply || 'I searched the catalog but could not put an answer together. Try naming an author or a genre.',
      books: picks.slice(0, 6),
      pending,
    });
  } catch (err) {
    if (err instanceof GeminiError) {
      console.warn('Gemini failed, using the catalog assistant:', err.message);
      const last = messages[messages.length - 1].text;
      return res.json(await catalogReply(last, req.auth));
    }
    throw err;
  }
});

function parsePayload(payload) {
  if (Buffer.isBuffer(payload)) return JSON.parse(payload.toString('utf8'));
  if (typeof payload === 'string') return JSON.parse(payload);
  return payload;
}

// POST /api/assistant/actions/:id/confirm  -> writes My Library only after the user agrees
router.post('/actions/:id/confirm', requireAuth, async (req, res) => {
  if (req.auth.isGuest || !req.auth.userId) return res.status(403).json({ error: 'Create an account to save books.' });
  const id = String(req.params.id || '');
  if (!UUID.test(id)) return res.status(400).json({ error: 'Unknown suggestion.' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      'SELECT action, payload, status FROM pending_actions WHERE id = ? AND user_id = ? FOR UPDATE',
      [id, req.auth.userId]
    );
    const row = rows[0];
    if (!row || row.status !== 'pending' || (row.action !== 'save_to_library' && row.action !== 'favorite')) {
      await conn.rollback();
      return res.status(404).json({ error: 'That suggestion has already been answered.' });
    }
    const payload = parsePayload(row.payload);
    const bookId = Number(payload?.bookId);
    if (!Number.isInteger(bookId) || bookId < 1) {
      await conn.rollback();
      return res.status(400).json({ error: 'That suggestion is missing a book.' });
    }
    if (row.action === 'favorite') {
      await conn.query(
        `INSERT INTO user_library (user_id, book_id, is_favorite) VALUES (?, ?, 1)
         ON DUPLICATE KEY UPDATE is_favorite = 1`,
        [req.auth.userId, bookId],
      );
    } else {
      await conn.query(
        'INSERT INTO user_library (user_id, book_id, is_favorite) VALUES (?, ?, 0) ON DUPLICATE KEY UPDATE added_at = added_at',
        [req.auth.userId, bookId],
      );
    }
    await conn.query("UPDATE pending_actions SET status = 'confirmed' WHERE id = ?", [id]);
    await conn.commit();
    const kept = row.action === 'favorite' ? 'your favorites' : 'My Library';
    res.json({ message: `“${payload.title}” is in ${kept}.`, book: payload });
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
});

// POST /api/assistant/actions/:id/cancel
router.post('/actions/:id/cancel', requireAuth, async (req, res) => {
  if (req.auth.isGuest || !req.auth.userId) return res.status(403).json({ error: 'Create an account to save books.' });
  const id = String(req.params.id || '');
  if (!UUID.test(id)) return res.status(400).json({ error: 'Unknown suggestion.' });

  const updated = await query(
    "UPDATE pending_actions SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'pending'",
    [id, req.auth.userId]
  );
  if (!updated.rowCount) return res.status(404).json({ error: 'That suggestion has already been answered.' });
  res.json({ message: 'Left it out of My Library.' });
});

export default router;
