import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, downloadTextFile } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import Cover from '../components/Cover.jsx';

export default function Book() {
  const { id } = useParams();
  const { me, refresh, beginUpgrade } = useAuth();
  const [book, setBook] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const limitReached = me.downloads.used >= me.downloads.limit;

  useEffect(() => {
    let cancelled = false;
    setBook(null);
    api(`/books/${id}`)
      .then((data) => { if (!cancelled) setBook(data); })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [id]);

  async function run(label, action) {
    setBusy(label);
    setError('');
    try {
      await action();
      setBook(await api(`/books/${id}`));
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  if (!book && !error) return <p className="center-note">Loading…</p>;

  return (
    <main className="content">
      {error && <div className="alert" role="alert">{error}</div>}
      {book && (
        <article className="detail">
          <Cover book={book} />
          <div>
            <p className="pill">{book.genre}</p>
            <h2 className="page-title">{book.title}</h2>
            <p className="muted">{book.author}{book.year ? ` · ${book.year}` : ''} · {book.language || 'English'}</p>
            <p>{book.description || 'No description is stored for this book.'}</p>
            <div className="notice">
              <strong>{book.source}.</strong> {book.license}{' '}
              {book.sourceUrl && <a href={book.sourceUrl} target="_blank" rel="noreferrer">View the source edition</a>}
            </div>
            <div className="row">
              {book.downloaded ? (
                <>
                  <Link to={`/read/${book.id}`} className="btn primary">Read</Link>
                  <button type="button" className="btn ghost" disabled={busy === 'file'} onClick={() => run('file', () => downloadTextFile(book.id, `${book.title}.txt`))}>
                    {busy === 'file' ? 'Saving…' : 'Save text file'}
                  </button>
                </>
              ) : (
                <button type="button" className="btn primary" disabled={!!busy || limitReached} onClick={() => run('download', () => api(`/books/${book.id}/download`, { method: 'POST' }))}>
                  {busy === 'download' ? 'Preparing…' : limitReached ? 'Limit reached' : 'Download'}
                </button>
              )}
              {me.isGuest ? (
                <button type="button" className="btn ghost" onClick={beginUpgrade}>Create an account to save</button>
              ) : (
                <>
                  <button type="button" className="btn ghost" disabled={!!busy} onClick={() => run('library', () => book.inLibrary ? api(`/library/${book.id}`, { method: 'DELETE' }) : api(`/library/${book.id}`, { method: 'POST' }))}>
                    {book.inLibrary ? 'Remove from My Library' : 'Save to My Library'}
                  </button>
                  <button type="button" className="btn ghost" disabled={!!busy} onClick={() => run('favorite', () => api(`/library/${book.id}/favorite`, { method: 'PUT', body: { isFavorite: !book.isFavorite } }))}>
                    {book.isFavorite ? 'Unfavorite' : 'Favorite'}
                  </button>
                </>
              )}
            </div>
          </div>
        </article>
      )}
    </main>
  );
}
