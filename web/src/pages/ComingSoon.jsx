import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';

const PAGES = {
  favorites: {
    title: 'Favorites', phase: 'Phase 2', icon: '♡', needsAccount: true,
    text: 'Heart the books you love and find them again in one tap, on any device.',
  },
  admin: {
    title: 'Admin Dashboard', phase: 'Phase 3', icon: '▦', needsAccount: true,
    text: 'Analytics for downloads, users and popular books will appear here.',
  },
};

export default function ComingSoon({ kind }) {
  const { me } = useAuth();
  const page = PAGES[kind];

  if (kind === 'admin' && me.user?.role !== 'admin') return <Navigate to="/" replace />;

  const blocked = page.needsAccount && me.isGuest && kind !== 'admin';

  return (
    <main className="content narrow">
      <div className="soon">
        <div className="soon-icon" aria-hidden="true">{page.icon}</div>
        <h2>{page.title}</h2>
        <p className="muted">{page.text}</p>

        {blocked ? (
          <div className="notice">
            This feature is for registered users.{' '}
            <Link to="/register">Create an account</Link> to use it.
          </div>
        ) : (
          <span className="pill">Planned for {page.phase}</span>
        )}
      </div>
    </main>
  );
}
