import app from './app.js';
import { config } from './config.js';
import { migrate } from './migrate.js';
import { ensureAdmin } from './ensureAdmin.js';
import { startImporter, importStatus } from './importBooks.js';

app.listen(config.port, '0.0.0.0', async () => {
  console.log(`ZeBook running on port ${config.port}`);
  try {
    await migrate({ seed: process.env.AUTO_MIGRATE === 'true' });
    await ensureAdmin();
  } catch (err) {
    console.error('Database setup failed:', err.message);
  }

  if (process.env.BOOK_TARGET === '0') {
    importStatus.state = 'disabled';
    importStatus.note = 'BOOK_TARGET is 0, so the book import is switched off';
  } else {
    importStatus.state = 'waiting';
    importStatus.note = 'The book list is loaded a few seconds after the server starts';
    startImporter();
  }
});