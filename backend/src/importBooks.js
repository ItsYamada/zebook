import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { query } from './db.js';
import { CATALOG_MINIMUM, publicationYear } from './lib/bookMeta.js';

// Loads the book catalog from backend/data/books.json into the database. The file lists about 380 well-known
// public-domain books from Standard Ebooks (title, author, category, description and the book's address), so
// importing needs no internet and cannot fail because an outside website is busy.
// It is safe to run again: books already in the catalog are skipped, so nothing is duplicated.
const DATA_FILE = process.env.BOOK_DATA_FILE || fileURLToPath(new URL('../data/books.json', import.meta.url));

// Shown on /api/health/db so you can see what the importer did.
export const importStatus = { state: 'not started', added: 0, updated: 0, total: null, note: 'The importer has not run yet', lastError: null, updatedAt: null };
function setStatus(patch) { Object.assign(importStatus, patch, { updatedAt: new Date().toISOString() }); }

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
const dropArticle = (s) => String(s || '').replace(/^\s*(the|a|an)\s+/i, '');
const surname = (display) => norm(String(display).split(' & ')[0].split(/\s+/).filter(Boolean).pop());
// two rows are the same book when the title (without "The/A/An") and the first author's surname match
const identity = (title, author) => `${norm(dropArticle(title))}|${surname(author)}`;

export async function importBooks() {
  setStatus({ state: 'running', lastError: null, note: 'Loading the book list…' });
  let books;
  try {
    books = JSON.parse(await readFile(DATA_FILE, 'utf8'));
    if (!Array.isArray(books) || !books.length) throw new Error('the book list is empty');
  } catch (err) {
    setStatus({ state: 'failed', lastError: `Could not read backend/data/books.json: ${err.message}`, note: 'The book list file is missing or damaged' });
    console.error('Book import failed:', err.message);
    return;
  }

  const { rows: existing } = await query('SELECT id, title, author, file_url FROM books');
  const byIdentity = new Map(existing.map((r) => [identity(r.title, r.author), r]));
  let added = 0;
  let updated = 0;

  for (const b of books) {
    if (!b.title || !b.author || !b.url) continue;
    const key = identity(b.title, b.author);
    const have = byIdentity.get(key);
    const cover = `${b.url}/downloads/cover.jpg`;
    const year = publicationYear(b.description);

    if (have) {
      // A book that came from the old source now points to the Standard Ebooks edition (better text, reliable site).
      if (/gutenberg\.org/.test(have.file_url || '')) {
        await query(
          'UPDATE books SET file_url = ?, description = ?, cover_url = ?, `year` = COALESCE(`year`, ?) WHERE id = ?',
          [b.url, String(b.description || '').slice(0, 900), cover, year, have.id],
        );
        have.file_url = b.url;
        updated += 1;
      }
      continue;
    }
    try {
      const r = await query(
        "INSERT IGNORE INTO books (title, author, genre, description, language, `year`, cover_url, file_url) VALUES (?, ?, ?, ?, 'English', ?, ?, ?)",
        [b.title.slice(0, 300), b.author.slice(0, 200), b.genre, String(b.description || '').slice(0, 900), year, cover, b.url]
      );
      if (r.rowCount > 0) { added += 1; byIdentity.set(key, { title: b.title, author: b.author, file_url: b.url }); }
    } catch (err) {
      console.warn(`book import: could not add "${b.title}": ${err.code || err.message}`);
    }
  }

  const { rows } = await query('SELECT COUNT(*) AS n FROM books');
  const total = Number(rows[0].n);
  const short = total < CATALOG_MINIMUM;
  console.log(`Book import: ${added} added, ${updated} updated, the catalog now has ${total} books`);
  setStatus({
    state: short ? 'short' : 'done',
    added,
    updated,
    total,
    lastError: short ? `Catalog has ${total} books, which is under ${CATALOG_MINIMUM}` : null,
    note: short ? `Only ${total} books are loaded. At least ${CATALOG_MINIMUM} are required.` : `The catalog has ${total} books`,
  });
}

// ---------- running it ----------
let started = false;
export function startImporter(_target, delayMs = 4000) {
  setTimeout(() => importBooks().catch((err) => { setStatus({ state: 'failed', lastError: err.message }); console.error('Book import failed:', err.message); }), delayMs);
  started = true;
}
// Used by GET /api/health/import-now
let running = false;
export async function requestImport() {
  if (!started || running) return { started: false };
  running = true;
  importBooks().catch((err) => setStatus({ state: 'failed', lastError: err.message })).finally(() => { running = false; });
  return { started: true };
}
