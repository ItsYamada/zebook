import crypto from 'node:crypto';
import { query } from '../db.js';
import { config } from '../config.js';
import { planMessage } from './plan.js';
import { genreFromText } from '../lib/bookMeta.js';

const escapeLike = (s) => String(s || '').replace(/[\\%_]/g, (c) => `\\${c}`);

function card(row) {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    genre: row.genre,
    year: row.year ?? null,
    description: row.description ? String(row.description).slice(0, 280) : '',
  };
}

async function searchBooks({ title = '', author = '', genre = '', query: q = '', limit = 5 } = {}) {
  const cap = Math.min(Math.max(Number(limit) || 5, 1), 8);
  const titleLike = `%${escapeLike(title)}%`;
  const authorLike = `%${escapeLike(author)}%`;
  const queryLike = `%${escapeLike(q)}%`;
  const { rows } = await query(
    `SELECT id, title, author, genre, \`year\` AS \`year\`, description
       FROM books
      WHERE (? = '' OR title LIKE ?)
        AND (? = '' OR author LIKE ?)
        AND (? = '' OR genre = ?)
        AND (? = '' OR title LIKE ? OR author LIKE ? OR description LIKE ?)
      ORDER BY title
      LIMIT ${cap}`,
    [title, titleLike, author, authorLike, genre, genre, q, queryLike, queryLike, queryLike],
  );
  return rows.map(card);
}

function pickOne(rows, title) {
  if (!rows.length) return null;
  const wanted = String(title || '').trim().toLowerCase();
  const exact = rows.find((row) => row.title.toLowerCase() === wanted);
  if (exact) return exact;
  if (rows.length === 1) return rows[0];
  return null;
}

async function propose(auth, action, title) {
  if (auth.isGuest || !auth.userId) {
    return {
      reply: 'Search and recommendations work for guests. Create an account before I can save a book to My Library or favorites.',
      books: [],
      pending: null,
    };
  }
  const books = await searchBooks({ query: title, limit: 5 });
  const book = pickOne(books, title);
  if (!book) {
    if (!books.length) {
      return { reply: `I could not find “${title || 'that book'}” in the ZeBook catalog.`, books: [], pending: null };
    }
    return {
      reply: 'I found more than one match. Tell me the exact title and I will ask you to confirm before saving it.',
      books,
      pending: null,
    };
  }
  const id = crypto.randomUUID();
  const actionName = action === 'favorite' ? 'favorite' : 'save_to_library';
  const verb = action === 'favorite' ? 'add it to your favorites' : 'save it to My Library';
  await query(
    `INSERT INTO pending_actions (id, user_id, action, payload, status) VALUES (?, ?, ?, ?, 'pending')`,
    [id, auth.userId, actionName, JSON.stringify({ bookId: book.id, title: book.title, author: book.author })],
  );
  return {
    reply: `I found ${book.title} by ${book.author}. Do you want me to ${verb}? I will not change your library until you confirm.`,
    books: [book],
    pending: { id, book: { id: book.id, title: book.title, author: book.author, genre: book.genre } },
  };
}

async function latestPending(userId) {
  const { rows } = await query(
    `SELECT id FROM pending_actions WHERE user_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1`,
    [userId],
  );
  return rows[0]?.id || null;
}

export async function confirmPending(userId, actionId) {
  const { rows } = await query(
    `SELECT id, action, payload, status FROM pending_actions WHERE id = ? AND user_id = ?`,
    [actionId, userId],
  );
  const row = rows[0];
  if (!row) return { reply: 'That confirmation has expired. Ask me again.', books: [], pending: null };
  if (row.status !== 'pending') return { reply: 'That action was already settled.', books: [], pending: null };
  const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
  if (row.action === 'favorite') {
    await query(
      `INSERT INTO user_library (user_id, book_id, is_favorite) VALUES (?, ?, 1)
       ON DUPLICATE KEY UPDATE is_favorite = 1`,
      [userId, payload.bookId],
    );
  } else {
    await query(
      `INSERT INTO user_library (user_id, book_id, is_favorite) VALUES (?, ?, 0)
       ON DUPLICATE KEY UPDATE user_id = user_id`,
      [userId, payload.bookId],
    );
  }
  await query(`UPDATE pending_actions SET status = 'confirmed' WHERE id = ?`, [actionId]);
  const done = row.action === 'favorite' ? 'added to your favorites' : 'saved to My Library';
  return {
    reply: `${payload.title} by ${payload.author} is ${done}. The same list is on the website and the Android app.`,
    books: [{ id: payload.bookId, title: payload.title, author: payload.author }],
    pending: null,
  };
}

async function cancelPending(userId, actionId) {
  if (!actionId) return { reply: 'Nothing is waiting for confirmation.', books: [], pending: null };
  await query(
    `UPDATE pending_actions SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'pending'`,
    [actionId, userId],
  );
  return { reply: 'Cancelled. I did not change your library.', books: [], pending: null };
}

async function localAnswer(message, auth, pendingId) {
  const plan = planMessage(message);
  if (plan.intent === 'help') {
    return {
      reply: 'Ask me to find a book, compare two titles, or recommend something. I only use the ZeBook catalog. Saving to My Library waits for your confirmation.',
      books: [],
      pending: null,
    };
  }
  if (plan.intent === 'confirm') {
    if (auth.isGuest || !auth.userId) return { reply: 'Create an account before I can change My Library.', books: [], pending: null };
    const id = pendingId || await latestPending(auth.userId);
    if (!id) return { reply: 'There is nothing waiting to confirm.', books: [], pending: null };
    return confirmPending(auth.userId, id);
  }
  if (plan.intent === 'cancel') {
    if (auth.isGuest || !auth.userId) return { reply: 'Nothing to cancel.', books: [], pending: null };
    const id = pendingId || await latestPending(auth.userId);
    return cancelPending(auth.userId, id);
  }
  if (plan.intent === 'compare') {
    const left = await searchBooks({ query: plan.a, limit: 1 });
    const right = await searchBooks({ query: plan.b, limit: 1 });
    if (!left.length || !right.length) {
      return {
        reply: 'I need both books to be in the catalog before I can compare them.',
        books: [...left, ...right],
        pending: null,
      };
    }
    const [a, b] = [left[0], right[0]];
    return {
      reply: `${a.title} by ${a.author} is filed under ${a.genre}. ${b.title} by ${b.author} is filed under ${b.genre}. ${a.description || 'No description is stored for the first book.'} ${b.description || ''}`.trim(),
      books: [a, b],
      pending: null,
    };
  }
  if (plan.intent === 'recommend') {
    const genre = plan.genre || genreFromText(message);
    const books = await searchBooks({ genre, query: genre ? '' : plan.query, limit: 3 });
    if (!books.length) return { reply: 'I could not find a matching book in the catalog.', books: [], pending: null };
    const list = books.map((book) => `${book.title} by ${book.author}`).join('; ');
    return {
      reply: `From the catalog${genre ? ` in ${genre}` : ''}, I recommend: ${list}. Say “save” and the title if you want one in My Library. I will ask you to confirm first.`,
      books,
      pending: null,
    };
  }
  if (plan.intent === 'save' || plan.intent === 'favorite') {
    return propose(auth, plan.intent === 'favorite' ? 'favorite' : 'save_to_library', plan.title);
  }
  const books = await searchBooks({
    title: plan.title,
    author: plan.author,
    genre: plan.genre && !plan.title && !plan.author ? plan.genre : '',
    query: plan.title || plan.author ? '' : plan.query,
    limit: 5,
  });
  if (!books.length) return { reply: 'No catalog book matches that. Try a title, an author, or a category such as Mystery.', books: [], pending: null };
  const list = books.map((book) => `${book.title} by ${book.author}`).join('; ');
  return { reply: `I found these in the catalog: ${list}.`, books, pending: null };
}

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'search_books',
      description: 'Search the ZeBook catalog. Only books returned by this tool exist.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          author: { type: 'string' },
          genre: { type: 'string' },
          query: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'recommend_books',
      description: 'Recommend real catalog books, optionally in a genre.',
      parameters: { type: 'object', properties: { genre: { type: 'string' }, query: { type: 'string' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'compare_books',
      description: 'Compare two catalog books by title.',
      parameters: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } }, required: ['a', 'b'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_save',
      description: 'Ask the user to confirm saving a catalog book to My Library. Does not save it yet.',
      parameters: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_favorite',
      description: 'Ask the user to confirm favoriting a catalog book. Does not favorite it yet.',
      parameters: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
    },
  },
];

async function runTool(name, args, auth) {
  if (name === 'search_books') {
    const books = await searchBooks(args || {});
    return { books };
  }
  if (name === 'recommend_books') {
    const books = await searchBooks({ genre: args?.genre || '', query: args?.genre ? '' : (args?.query || ''), limit: 3 });
    return { books };
  }
  if (name === 'compare_books') {
    const left = await searchBooks({ query: args?.a || '', limit: 1 });
    const right = await searchBooks({ query: args?.b || '', limit: 1 });
    return { books: [...left, ...right] };
  }
  if (name === 'propose_save') return propose(auth, 'save_to_library', args?.title || '');
  if (name === 'propose_favorite') return propose(auth, 'favorite', args?.title || '');
  return { books: [] };
}

async function modelAnswer(message, history, auth) {
  const messages = [
    {
      role: 'system',
      content: 'You are the ZeBook catalog assistant. Use tools for every book you mention. Never invent a title, author, or description. To save or favorite a book, call the propose tool and wait for the user to confirm. If a tool returns no books, say the catalog does not have a match.',
    },
    ...(history || [])
      .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && item.content)
      .map((item) => ({ role: item.role, content: String(item.content).slice(0, 1000) })),
    { role: 'user', content: message },
  ];
  let books = [];
  let pending = null;
  for (let step = 0; step < 4; step += 1) {
    const response = await fetch(`${config.ai.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.ai.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: config.ai.model, messages, tools: TOOLS, temperature: 0.2 }),
    });
    if (!response.ok) throw new Error(`Model request failed (${response.status})`);
    const data = await response.json();
    const choice = data.choices?.[0]?.message;
    if (!choice) throw new Error('Model returned no message');
    if (choice.tool_calls?.length) {
      messages.push(choice);
      for (const call of choice.tool_calls) {
        let args = {};
        try { args = JSON.parse(call.function?.arguments || '{}'); } catch { args = {}; }
        const result = await runTool(call.function?.name, args, auth);
        if (result.books?.length) books = result.books;
        if (result.pending) pending = result.pending;
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result).slice(0, 8000) });
      }
      continue;
    }
    return { reply: choice.content || 'I could not find that in the catalog.', books, pending };
  }
  return { reply: 'I searched the catalog but could not finish an answer. Try a shorter question.', books, pending };
}

export async function catalogReply(message, auth) {
  return answer({ message, history: [], auth, pendingId: null });
}

export async function answer({ message, history, auth, pendingId }) {
  const plan = planMessage(message);
  if (plan.intent === 'confirm' || plan.intent === 'cancel' || !config.ai?.apiKey) {
    return localAnswer(message, auth, pendingId);
  }
  try {
    return await modelAnswer(message, history, auth);
  } catch (err) {
    console.warn('assistant model failed, using the catalog agent:', err.message);
    return localAnswer(message, auth, pendingId);
  }
}
