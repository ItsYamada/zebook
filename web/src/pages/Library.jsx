import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function Library({ favoritesOnly = false }) {
  const { me, refresh, beginUpgrade } = useAuth();
  const [books, setBooks] = useState([]);
  const [status, setStatus] = useState(me.isGuest ? 'guest' : 'loading');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const limitReached = me.downloads.used >= me.downloads.limit;
  const title = favoritesOnly ? 'Favorites' : 'My Library';

  useEffect(() => {
    if (me.isGuest) return;
    const path = favoritesOnly ? '/library/favorites' : '/library';
    api(path)
      .then((data) => { setBooks(data.books); setStatus('ready'); })
      .catch((err) => { setError(err.message); setStatus('error'); });
  }, [me.isGuest, favoritesOnly]);

  async function download(book) {
    setBusyId(book.id);
    try {
      await api(`/books/${book.id}/download`, { method: 'POST' });
      setBooks((list) => list.map((item) => (item.id === book.id ? { ...item, downloaded: true } : item)));
    } catch (err) {
      setError(err.message);
    } finally {
      await refresh();
      setBusyId(null);
    }
  }

  async function remove(book) {
    setBusyId(`remove-${book.id}`);
    try {
      if (favoritesOnly) {
        await api(`/library/${book.id}/favorite`, { method: 'PUT', body: { isFavorite: false } });
        setBooks((list) => list.filter((item) => item.id !== book.id));
      } else {
        await api(`/library/${book.id}`, { method: 'DELETE' });
        setBooks((list) => list.filter((item) => item.id !== book.id));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="content narrow">
      <h2 className="page-title">{title}</h2>
      {status === 'guest' && (
        <div className="notice">
          This feature is for registered users. <button type="button" className="text-btn" onClick={beginUpgrade}>Create an account</button> to keep books on both the website and the Android app.
        </div>
      )}
      {error && <div className="alert" role="alert">{error}</div>}
      {status === 'loading' && <p className="muted">Loading your books…</p>}
      {status === 'ready' && books.length === 0 && (
        <div className="empty">
          <h3>{favoritesOnly ? 'No favorites yet' : 'Nothing saved yet'}</h3>
          <p className="muted">Open a book and save it, or ask the assistant and confirm.</p>
          <Link to="/" className="btn primary">Browse the catalog</Link>
        </div>
      )}
      {status === 'ready' && books.length > 0 && (
        <ul className="library-list">
          {books.map((book) => (
            <li key={book.id} className="library-item">
              <div>
                <strong><Link to={`/book/${book.id}`}>{book.title}</Link></strong>
                <span className="muted">{book.author}{book.year ? ` · ${book.year}` : ''} · {book.genre}</span>
              </div>
              <div className="row">
                {book.downloaded ? (
                  <Link to={`/read/${book.id}`} className="btn sm read">Read</Link>
                ) : (
                  <button type="button" className="btn sm primary" disabled={busyId === book.id || limitReached} onClick={() => download(book)}>
                    {busyId === book.id ? 'Preparing…' : limitReached ? 'Limit reached' : 'Download'}
                  </button>
                )}
                <button type="button" className="btn sm ghost" disabled={busyId === `remove-${book.id}`} onClick={() => remove(book)}>
                  {favoritesOnly ? 'Unfavorite' : 'Remove'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
