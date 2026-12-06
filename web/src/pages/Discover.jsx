import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import Cover from '../components/Cover.jsx';

function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function Discover() {
  const { me, refresh } = useAuth();
  const [books, setBooks] = useState([]);
  const [genres, setGenres] = useState([]);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [genre, setGenre] = useState('');
  const [sort, setSort] = useState('title');
  const [page, setPage] = useState(1);
  const [pageInfo, setPageInfo] = useState({ total: 0, totalPages: 1 });
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState(null);

  const titleQuery = useDebounced(title.trim());
  const authorQuery = useDebounced(author.trim());
  const { used, limit } = me.downloads;
  const limitReached = used >= limit;
  const firstName = me.isGuest ? 'Reader' : (me.user?.name || 'Reader').split(' ')[0];

  useEffect(() => {
    api('/books/genres').then((d) => setGenres(d.genres)).catch(() => {});
  }, []);

  useEffect(() => { setPage(1); }, [titleQuery, authorQuery, genre, sort]);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    const qs = new URLSearchParams({ title: titleQuery, author: authorQuery, genre, sort, page, limit: 24 });
    api(`/books?${qs}`)
      .then((d) => {
        if (cancelled) return;
        setBooks(d.books);
        setPageInfo({ total: d.total, totalPages: d.totalPages });
        setStatus('ready');
      })
      .catch((e) => { if (!cancelled) { setError(e.message); setStatus('error'); } });
    return () => { cancelled = true; };
  }, [titleQuery, authorQuery, genre, sort, page]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  const download = useCallback(async (book) => {
    setBusyId(book.id);
    try {
      const d = await api(`/books/${book.id}/download`, { method: 'POST' });
      setBooks((list) => list.map((b) => (b.id === book.id ? { ...b, downloaded: true } : b)));
      setToast({ type: 'ok', msg: d.message, readId: book.id });
    } catch (e) {
      setToast({ type: 'error', msg: e.message });
    } finally {
      await refresh();
      setBusyId(null);
    }
  }, [refresh]);

  return (
    <>
      <section className="hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <span className="hero-kicker">Editorial Catalog</span>
            <h1>Happy reading, {firstName}</h1>
            <p>Browse timeless classics, inspect full book details, and keep your reading going anywhere.</p>
          </div>

          <div className="filters">
            <input type="search" placeholder="Search by title…" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Filter by title" />
            <input type="search" placeholder="Search by author…" value={author} onChange={(e) => setAuthor(e.target.value)} aria-label="Filter by author" />
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort books">
              <option value="title">Sort by title</option>
              <option value="author">Sort by author</option>
            </select>
          </div>

          <div className="chips" role="group" aria-label="Filter by category">
            <button className={`chip-btn ${genre === '' ? 'on' : ''}`} onClick={() => setGenre('')}>All</button>
            {genres.map((g) => (
              <button key={g.genre} className={`chip-btn ${genre === g.genre ? 'on' : ''}`} onClick={() => setGenre(g.genre)}>
                {g.genre} <small>{g.count}</small>
              </button>
            ))}
          </div>
        </div>
      </section>

      <main className="content">
        <div className="results-head">
          <h2>{genre || 'All books'}</h2>
          <span className="muted">{status === 'ready' ? `${pageInfo.total} ${pageInfo.total === 1 ? 'book' : 'books'}` : ' '}</span>
        </div>

        {status === 'error' && <div className="alert" role="alert">{error}</div>}

        {status === 'ready' && books.length === 0 && (
          <div className="empty">
            <h3>{titleQuery || authorQuery || genre ? 'No books match your search' : 'The library is empty'}</h3>
            <p className="muted">{titleQuery || authorQuery || genre ? 'Try a different title, author or category.' : 'Add books to the database and they will appear here.'}</p>
          </div>
        )}

        <ul className={`books ${status === 'loading' ? 'dim' : ''}`}>
          {books.map((b) => (
            <li key={b.id} className="book">
              <Link to={`/book/${b.id}`} className="cover-link" aria-label={`Open ${b.title}`}>
                <Cover book={b} />
              </Link>
              <div className="meta">
                <strong title={b.title}><Link to={`/book/${b.id}`}>{b.title}</Link></strong>
                <span>{b.author}{b.year ? ` · ${b.year}` : ''}</span>
              </div>
              {b.downloaded ? (
                <Link to={`/read/${b.id}`} className="btn read sm">📖 Read</Link>
              ) : (
                <button className="btn primary sm" onClick={() => download(b)} disabled={busyId === b.id || limitReached}>
                  {busyId === b.id ? 'Preparing…' : limitReached ? 'Limit reached' : 'Download'}
                </button>
              )}
            </li>
          ))}
        </ul>

        {pageInfo.totalPages > 1 && (
          <nav className="pager" aria-label="Pagination">
            <button className="btn ghost sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button>
            <span>Page {page} of {pageInfo.totalPages}</span>
            <button className="btn ghost sm" disabled={page >= pageInfo.totalPages} onClick={() => setPage(page + 1)}>Next →</button>
          </nav>
        )}
      </main>

      {toast && (
        <div className={`toast ${toast.type}`} role="status">
          <span>{toast.msg}</span>
          {toast.readId && <Link to={`/read/${toast.readId}`}>Read now</Link>}
          <button aria-label="Dismiss" onClick={() => setToast(null)}>×</button>
        </div>
      )}
    </>
  );
}
