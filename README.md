# ZeBook

ZeBook is a public-domain ebook library with three parts:

- **Website** (`web/`) — React + Vite
- **Android app** (`mobile/`) — Expo / React Native
- **API and database** (`backend/`) — Express + MySQL

Both clients use the same REST API. The catalog file `backend/data/books.json` lists **378** unique Standard Ebooks titles. The server imports that file on startup unless `BOOK_TARGET=0`. `GET /api/health/db` reports `catalogReady` when the database has at least 200 books.

## Required features

| # | Requirement | Where it lives |
|---|-------------|----------------|
| 1 | At least 200 unique books on both platforms | `backend/data/books.json`, importer, Discover on web and Android |
| 2 | Guest mode, 5 downloads | `POST /api/auth/guest`. The cap follows the device key, so a new guest session on the same browser or phone does not reset it |
| 3 | Registered mode, 10 downloads | Counted per account and enforced in a transaction |
| 4 | Registration, login, logout | bcrypt, Zod, JWT plus a revocable server session, login lockout, password change, and reset codes |
| 5 | Search by title, author, and category | Separate title and author fields plus category chips on both clients |
| 6 | Book information and a legal download | `/book/:id` and the Android book screen. The text file is served only after a download is recorded |
| 7 | Agentic assistant on both apps | Gemini tools when `GEMINI_API_KEY` is set. Otherwise the catalog assistant searches, compares, recommends, and asks before saving |
| 8 | My Library and favorites | `/library` and `/favorites` on the website, and the same tabs in the Android app |
| 9 | Synced profile, downloads, and reading place | Same account on both clients. A guest who registers keeps the books already downloaded |
| 10 | Admin dashboard | `/admin` on the website for `role = admin` |
| 11 | Shared database and REST API | One MySQL database. OpenAPI at `GET /api/openapi.json` |
| 12 | Security, tests, deploy | Helmet, CORS lock in production, protected import route, `npm test`, Dockerfile, GitHub Actions, `wasmer.toml` |

## Local run

Copy `.env.example` to `.env` (or `backend/.env.example` to `backend/.env` if you start the API from `backend/`). Create a MySQL database named `zebook`. `JWT_SECRET` must be at least 32 characters.

```powershell
npm install
npm --prefix web install
npm --prefix mobile install
npm start
```

In a second terminal:

```powershell
npm --prefix web run dev
```

The website dev server proxies `/api` to `http://localhost:5000`. The Android app uses `API_URL` in `mobile/src/config.js`.

```powershell
npm test
```

## Accounts and the assistant

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to create the administrator on startup. The password needs a letter and a number. Log in on the website and open **Admin**.

Without `GEMINI_API_KEY`, the assistant still answers from the catalog and will not save or favorite a book until you confirm. With a key, Gemini uses the same catalog tools. Reset codes are returned by the API outside production so the flow can be tried without an email server. Set `PASSWORD_RESET_DEBUG=false` in production and send the code by email from your own mailer before going live.

`GET /api/health/import-now` requires an admin session or the `IMPORT_TOKEN` header `x-import-token`.

## Deploy

`Dockerfile` builds the website and runs the API. GitHub Actions (`.github/workflows/ci.yml`) installs dependencies, runs `npm test`, and builds the website. `wasmer.toml` is the Edge app manifest: set `JWT_SECRET` and the database variables on the host, and set `AUTO_MIGRATE=true` for the first boot.
