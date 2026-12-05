import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { Meter } from '../components/Layout.jsx';

export default function Account() {
  const { me, logout, refresh, beginUpgrade } = useAuth();
  const { used, limit } = me.downloads;
  const [name, setName] = useState(me.user?.name || '');
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  const [downloads, setDownloads] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api('/books/downloaded').then((data) => setDownloads(data.books)).catch(() => {});
  }, [used]);

  return (
    <main className="content narrow">
      <h2 className="page-title">Account</h2>

      <section className="card">
        <dl className="details">
          <div><dt>Name</dt><dd>{me.isGuest ? 'Guest visitor' : me.user.name}</dd></div>
          <div><dt>Email</dt><dd>{me.isGuest ? 'Not signed in' : me.user.email}</dd></div>
          <div><dt>Access level</dt><dd><span className="pill">{me.isGuest ? 'Guest' : me.user.role === 'admin' ? 'Administrator' : 'Registered user'}</span></dd></div>
        </dl>
      </section>

      <section className="card">
        <h3>Download allowance</h3>
        <p className="muted">
          {me.isGuest ? 'Guests can download up to 5 books on this device.' : 'Registered users can download up to 10 books.'}
          {' '}The limit is enforced by the server, so it is the same on web and Android.
        </p>
        <Meter used={used} limit={limit} />
        <p className="muted small">{limit - used} download{limit - used === 1 ? '' : 's'} remaining</p>
      </section>

      {!me.isGuest && (
        <section className="card">
          <h3>Profile</h3>
          <form className="stack" onSubmit={async (event) => {
            event.preventDefault();
            setError('');
            setMessage('');
            try {
              await api('/auth/me', { method: 'PATCH', body: { name } });
              await refresh();
              setMessage('Name saved. It will show on the Android app the next time that account refreshes.');
            } catch (err) {
              setError(err.message);
            }
          }}>
            <label>Name<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
            <button className="btn primary sm" type="submit">Save name</button>
          </form>
        </section>
      )}

      {!me.isGuest && (
        <section className="card">
          <h3>Password</h3>
          <form className="stack" onSubmit={async (event) => {
            event.preventDefault();
            setError('');
            setMessage('');
            try {
              const data = await api('/auth/password', { method: 'POST', body: passwords });
              setPasswords({ currentPassword: '', newPassword: '' });
              setMessage(data.message);
            } catch (err) {
              setError(err.message);
            }
          }}>
            <label>Current password<input type="password" value={passwords.currentPassword} onChange={(event) => setPasswords({ ...passwords, currentPassword: event.target.value })} required /></label>
            <label>New password<input type="password" value={passwords.newPassword} onChange={(event) => setPasswords({ ...passwords, newPassword: event.target.value })} minLength={8} required /></label>
            <button className="btn ghost sm" type="submit">Change password</button>
          </form>
        </section>
      )}

      <section className="card">
        <h3>Downloaded books</h3>
        {downloads.length === 0 && <p className="muted">Nothing downloaded on this account yet.</p>}
        <ul className="library-list">
          {downloads.map((book) => (
            <li key={book.id} className="library-item">
              <div>
                <strong><Link to={`/book/${book.id}`}>{book.title}</Link></strong>
                <span className="muted">{book.author}</span>
              </div>
              <Link to={`/read/${book.id}`} className="btn sm read">Read</Link>
            </li>
          ))}
        </ul>
      </section>

      {message && <div className="notice">{message}</div>}
      {error && <div className="alert" role="alert">{error}</div>}

      <div className="row">
        {me.isGuest && <button type="button" className="btn primary" onClick={beginUpgrade}>Create an account</button>}
        <button className="btn ghost" onClick={logout}>Log out</button>
      </div>
    </main>
  );
}
