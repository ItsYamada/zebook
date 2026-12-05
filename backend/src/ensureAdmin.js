import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { query } from './db.js';
import { passwordProblem } from './lib/passwords.js';

/** Creates the first administrator when ADMIN_EMAIL and ADMIN_PASSWORD are set. */
export async function ensureAdmin() {
  const email = config.admin.email;
  const password = config.admin.password;
  if (!email || !password) return;
  const problem = passwordProblem(password, email);
  if (problem) {
    console.error(`ADMIN_PASSWORD was not applied: ${problem}`);
    return;
  }
  const { rows } = await query('SELECT id, role FROM users WHERE email = ?', [email]);
  if (!rows.length) {
    const hash = await bcrypt.hash(password, 12);
    await query(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [config.admin.name, email, hash, 'admin'],
    );
    console.log(`Admin account created for ${email}`);
    return;
  }
  if (rows[0].role !== 'admin') {
    await query('UPDATE users SET role = ? WHERE id = ?', ['admin', rows[0].id]);
    console.log(`Promoted ${email} to admin`);
  }
}
