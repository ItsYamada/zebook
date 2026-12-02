import app from './app.js';
import { config } from './config.js';
import { migrate } from './migrate.js';
import { startImporter, importStatus } from './importBooks.js';

try {
  if (process.env.AUTO_MIGRATE === 'true') await migrate();
} catch (err) {
  console.error('Database setup failed:', err.message);
}

app.listen(config.port, () => {
  console.log(`ZeBook running on port ${config.port}`);
  // Loads backend/data/books.json into the catalog a few seconds after start (set BOOK_TARGET=0 to switch it off).
  if (process.env.BOOK_TARGET === '0') {
    importStatus.state = 'disabled';
    importStatus.note = 'BOOK_TARGET is 0, so the book import is switched off';
  } else {
    importStatus.state = 'waiting';
    importStatus.note = 'The book list is loaded a few seconds after the server starts';
    startImporter();
  }
});
