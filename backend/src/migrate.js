import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import mysql from 'mysql2/promise';
import { config } from './config.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'db');
const read = (name) => readFileSync(join(dir, name), 'utf8');

/**
 * Creates the tables, and loads the demo books when the catalog is empty.
 * Enabled with AUTO_MIGRATE=true. Everything is idempotent, so running it twice is safe.
 * A separate connection is used because only this one is allowed to run multi-statement SQL.
 */
async function addColumn(conn, table, column, definition) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  if (!rows.length) await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
}

async function addIndex(conn, table, name, columns) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, name],
  );
  if (!rows.length) await conn.query(`CREATE INDEX \`${name}\` ON \`${table}\` (${columns})`);
}

export async function migrate({ seed = false } = {}) {
  const conn = await mysql.createConnection({
    ...config.db,
    ssl: config.dbSsl ? { rejectUnauthorized: false } : undefined,
    charset: 'utf8mb4',
    multipleStatements: true,
  });
  try {
    await conn.query(read('schema.sql'));
    await addColumn(conn, 'sessions', 'device_key', 'VARCHAR(64) NULL');
    await addColumn(conn, 'downloads', 'device_key', 'VARCHAR(64) NULL');
    await addIndex(conn, 'sessions', 'idx_sessions_device', 'device_key');
    await addIndex(conn, 'downloads', 'idx_downloads_device', 'device_key');
    const [rows] = await conn.query('SELECT COUNT(*) AS n FROM books');
    if (seed && rows[0].n === 0) {
      await conn.query(read('seed_sample.sql'));
      console.log('Migration: tables ready, demo books loaded');
    } else {
      console.log(`Migration: tables ready (${rows[0].n} books already present)`);
    }
  } finally {
    await conn.end();
  }
}
