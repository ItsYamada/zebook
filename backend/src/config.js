import 'dotenv/config';

const env = process.env;

// Locally:  DATABASE_URL=mysql://root:password@localhost:3306/zebook   (in .env)
// On Wasmer: the managed database injects DB_HOST, DB_PORT, DB_NAME, DB_USERNAME, DB_PASSWORD.
function databaseConfig() {
  if (env.DB_HOST) {
    return {
      host: env.DB_HOST,
      port: Number(env.DB_PORT || 3306),
      user: env.DB_USERNAME,
      password: env.DB_PASSWORD,
      database: env.DB_NAME,
    };
  }
  if (env.DATABASE_URL) {
    const u = new URL(env.DATABASE_URL);
    return {
      host: u.hostname,
      port: Number(u.port || 3306),
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: u.pathname.slice(1),
    };
  }
  return null;
}

// Model ids are path segments in the Gemini URL, so only a plain name is accepted.
function geminiModel() {
  const raw = (env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(raw) ? raw : 'gemini-2.5-flash';
}

export const config = {
  port: env.PORT || (env.NODE_ENV === 'production' ? 8000 : 5000),
  db: databaseConfig(),
  dbSsl: env.DB_SSL === 'true',
  jwtSecret: env.JWT_SECRET,
  corsOrigin: env.CORS_ORIGIN
    ? env.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean)
    : env.NODE_ENV === 'production'
      ? false
      : '*',
  limits: { guest: 5, user: 10 },
  guestSessionHours: 24,
  userSessionDays: 7,
  importToken: env.IMPORT_TOKEN || '',
  admin: {
    email: (env.ADMIN_EMAIL || '').trim().toLowerCase(),
    password: env.ADMIN_PASSWORD || '',
    name: env.ADMIN_NAME || 'Administrator',
  },
  // Empty until GEMINI_API_KEY is set. The catalog assistant still answers.
  geminiApiKey: env.GEMINI_API_KEY || '',
  geminiModel: geminiModel(),
  ai: {
    apiKey: env.AI_API_KEY || '',
    baseUrl: (env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    model: env.AI_MODEL || 'gpt-4o-mini',
  },
  resetCodeInResponse: env.NODE_ENV !== 'production' || env.PASSWORD_RESET_DEBUG === 'true',
};

if (!config.db) {
  throw new Error('Set DATABASE_URL (local) or the DB_* variables (Wasmer) to connect to MySQL');
}
if (!config.jwtSecret || config.jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be set and at least 32 characters');
}
