import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';

const THEME_KEY = 'zebook_theme';

function readTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch { /* storage unavailable */ }
  return 'light';
}

export function Logo() {
  return <span className="logo">Ze<b>Book</b></span>;
}

export function Meter({ used, limit }) {
  return (
    <div className="meter" title={`${used} of ${limit} downloads used`}>
      <div className="meter-label"><span>Downloads</span><strong>{used} / {limit}</strong></div>
      <div className="meter-bar">
        <div className={used >= limit ? 'full' : ''} style={{ width: `${Math.min((used / limit) * 100, 100)}%` }} />
      </div>
    </div>
  );
}

const NAV = [
  ['/', 'Discover', '⌕'],
  ['/library', 'My Library', '▤'],
  ['/favorites', 'Favorites', '♡'],
  ['/assistant', 'AI Assistant', '✦'],
];

export default function Layout() {
  const { me, logout, beginUpgrade } = useAuth();
  const [theme, setTheme] = useState(readTheme);
  const isAdmin = me.user?.role === 'admin';
  const items = isAdmin ? [...NAV, ['/admin', 'Admin', '▦']] : NAV;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  return (
    <div className="shell">
      <aside className="rail" aria-label="Primary navigation">
        <Link to="/" className="logo-link rail-brand" aria-label="ZeBook home">
          <Logo />
        </Link>

        <nav className="nav" aria-label="Main">
          {items.map(([to, label, icon]) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) => `${isActive ? 'active' : ''}${to === '/admin' ? ' desktop-only-nav' : ''}`}
            >
              <span className="nav-icon" aria-hidden="true">{icon}</span>
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="rail-foot">
          <button
            type="button"
            className="btn ghost sm theme-btn"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? '☀ Light mode' : '☾ Dark mode'}
          </button>
        </div>
      </aside>

      <div className="shell-main">
        <header className="topbar">
          <Link to="/" className="logo-link mobile-logo" aria-label="ZeBook home"><Logo /></Link>

          <div className="topbar-right">
            <Meter used={me.downloads.used} limit={me.downloads.limit} />
            <button
              type="button"
              className="btn ghost sm icon-btn mobile-theme-btn"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              {theme === 'dark' ? '☀' : '☾'}
            </button>
            <Link to="/account" className="who">{me.isGuest ? 'Guest' : me.user.name}</Link>
            <button className="btn ghost sm" onClick={logout}>Log out</button>
          </div>
        </header>

        {me.isGuest && (
          <div className="banner">
            Browsing as a guest: {me.downloads.limit} downloads on this device.{' '}
            <button type="button" className="text-btn" onClick={beginUpgrade}>Create an account</button> for 10 downloads, My Library and favorites.
          </div>
        )}

        <div className="shell-body">
          <Outlet />
        </div>

        <footer className="footer">ZeBook · Free public-domain e-library · Covers from Open Library</footer>
      </div>
    </div>
  );
}
