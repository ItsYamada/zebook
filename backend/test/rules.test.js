import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decideDownload } from '../src/lib/downloadQuota.js';
import { passwordProblem } from '../src/lib/passwords.js';
import { publicationYear, sourceInfo, CATALOG_MINIMUM } from '../src/lib/bookMeta.js';
import { planMessage } from '../src/assistant/plan.js';

test('download cap allows a repeat and blocks the next new book', () => {
  assert.deepEqual(decideDownload({ already: true, used: 5, limit: 5 }), { allowed: true, consumes: false, used: 5, remaining: 0 });
  assert.equal(decideDownload({ already: false, used: 5, limit: 5 }).allowed, false);
  assert.equal(decideDownload({ already: false, used: 9, limit: 10 }).used, 10);
  assert.equal(decideDownload({ already: false, used: 4, limit: 5 }).remaining, 0);
});

test('password rules reject common and email-based passwords', () => {
  assert.equal(passwordProblem('password1', 'ada@example.com'), 'Choose a less common password');
  assert.equal(passwordProblem('short1', 'ada@example.com'), 'Use at least 8 characters');
  assert.equal(passwordProblem('adalovelace', 'ada@example.com'), 'Use both letters and a number');
  assert.equal(passwordProblem('ada-lovelace1', 'ada@example.com'), 'Do not include your email name in the password');
  assert.equal(passwordProblem('Library-reader-19', 'ada@example.com'), null);
});

test('publication year and source come from the description and URL', () => {
  assert.equal(publicationYear('Published in 1813 and still read.'), 1813);
  assert.equal(sourceInfo('https://standardebooks.org/ebooks/jane-austen/emma').name, 'Standard Ebooks');
  assert.match(sourceInfo('https://www.gutenberg.org/ebooks/1342').license, /Public domain/);
});

test('assistant plan recognizes search, compare, save, and confirm', () => {
  assert.equal(planMessage('compare Emma and Persuasion').intent, 'compare');
  assert.equal(planMessage('Recommend a mystery').intent, 'recommend');
  assert.equal(planMessage('Recommend a mystery').genre, 'Mystery');
  assert.equal(planMessage('save Pride and Prejudice to my library').intent, 'save');
  assert.equal(planMessage('yes, save it').intent, 'confirm');
  assert.equal(planMessage('books by Jane Austen').author, 'Jane Austen');
});

test('the catalog file has at least 200 unique books', async () => {
  const raw = await readFile(new URL('../data/books.json', import.meta.url), 'utf8');
  const books = JSON.parse(raw);
  const keys = new Set(books.map((book) => `${book.title}\n${book.author}`));
  assert.ok(keys.size >= CATALOG_MINIMUM);
  assert.equal(keys.size, books.length);
});
