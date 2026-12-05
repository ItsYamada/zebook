import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { config } from './config.js';
import { query } from './db.js';
import { importStatus, requestImport } from './importBooks.js';
import { CATALOG_MINIMUM } from './lib/bookMeta.js';
import { requireAuth, requireAdmin } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import bookRoutes from './routes/books.js';
import assistantRoutes from './routes/assistant.js';
import libraryRoutes from './routes/library.js';
import adminRoutes from './routes/admin.js';
import { openApiSpec } from './openapi.js';

const app = express();

// Allow book cover images from https sites (Project Gutenberg); keep the other secure defaults.
const csp = helmet.contentSecurityPolicy.getDefaultDirectives();
csp['img-src'] = ["'self'", 'data:', 'https:'];
delete csp['upgrade-insecure-requests']; // lets the site also work over http://localhost
app.use(helmet({ contentSecurityPolicy: { directives: csp } }));

app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

// Checks the database connection (shows only an error code, never secrets). Handy right after deploying.
app.get('/api/health/db', async (_req, res) => {
  try {
    const { rows } = await query('SELECT COUNT(*) AS books FROM books');
    const books = Number(rows[0].books);
    res.json({
      db: 'ok',
      books,
      catalogReady: books >= CATALOG_MINIMUM,
      minimum: CATALOG_MINIMUM,
      import: importStatus,
    });
  } catch (err) {
    res.status(500).json({ db: 'error', code: err.code || 'UNKNOWN' });
  }
});
function importTokenMatches(req) {
  const provided = req.get('x-import-token') || '';
  const expected = config.importToken || '';
  if (!expected || provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

app.get('/api/health/import-now', (req, res, next) => {
  if (importTokenMatches(req)) {
    requestImport().then(({ started }) => res.json({ started, import: importStatus })).catch(next);
    return;
  }
  requireAuth(req, res, () => requireAdmin(req, res, () => {
    requestImport().then(({ started }) => res.json({ started, import: importStatus })).catch(next);
  }));
});
app.get('/api/openapi.json', (_req, res) => res.json(openApiSpec()));
app.use('/api/auth', authRoutes);
app.use('/api/books', bookRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/library', libraryRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', (req, res) => res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` }));

// Serve the built website (web/dist) from the same server, so one Wasmer app hosts web + API.
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(join(dist, 'index.html')); // single-page app fallback (/login, /register, ...)
  });
}

app.use((req, res) => res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` }));

// Express 5 forwards errors from async handlers here
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

export default app;
