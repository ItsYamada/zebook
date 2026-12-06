import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

function isMobileClient() {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 860 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export default function Admin() {
  const { me } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [mobileBlocked, setMobileBlocked] = useState(isMobileClient);

  useEffect(() => {
    const onResize = () => setMobileBlocked(isMobileClient());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (me.user?.role !== 'admin' || mobileBlocked) return;
    api('/admin/overview')
      .then(setData)
      .catch((err) => setError(err.message));
  }, [me.user?.role, mobileBlocked]);

  if (me.isGuest || me.user?.role !== 'admin') return <Navigate to="/" replace />;

  if (mobileBlocked) {
    return (
      <main className="content narrow">
        <div className="soon">
          <h2>Desktop only</h2>
          <p className="muted">The ZeBook Admin dashboard is available on desktop screens only.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="content">
      <h2 className="page-title">Admin</h2>
      {error && <div className="alert" role="alert">{error}</div>}
      {!data && !error && <p className="muted">Loading the dashboard…</p>}
      {data && (
        <>
          <section className="stats">
            <div className="stat"><strong>{data.books}</strong><span>Books in catalog</span></div>
            <div className="stat"><strong>{data.users}</strong><span>Registered users</span></div>
            <div className="stat"><strong>{data.downloads}</strong><span>Download records</span></div>
            <div className="stat"><strong>{data.activeGuestSessions}</strong><span>Active guest sessions</span></div>
          </section>
          <p className={data.catalogReady ? 'muted' : 'alert'}>
            {data.catalogReady
              ? `The catalog meets the minimum of ${data.catalogMinimum} books.`
              : `The catalog has ${data.books} books. At least ${data.catalogMinimum} are required.`}
          </p>
          <section className="card">
            <h3>Popular books</h3>
            <table className="table">
              <thead><tr><th>Title</th><th>Author</th><th>Downloads</th></tr></thead>
              <tbody>
                {data.popular.length === 0 && <tr><td colSpan="3">No downloads yet.</td></tr>}
                {data.popular.map((book) => (
                  <tr key={book.id}><td>{book.title}</td><td>{book.author}</td><td>{book.downloads}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="card">
            <h3>Recent accounts</h3>
            <table className="table">
              <thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
              <tbody>
                {data.recentUsers.map((user) => (
                  <tr key={user.id}><td>{user.name}</td><td>{user.email}</td><td>{user.role}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </main>
  );
}
