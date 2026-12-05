import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import AuthPage from './pages/AuthPage.jsx';
import Layout from './components/Layout.jsx';
import Discover from './pages/Discover.jsx';
import Account from './pages/Account.jsx';
import Reader from './pages/Reader.jsx';
import Assistant from './pages/Assistant.jsx';
import Library from './pages/Library.jsx';
import Book from './pages/Book.jsx';
import Admin from './pages/Admin.jsx';

function Protected({ children }) {
  const { me, loading, nextPath } = useAuth();
  if (loading) return <p className="center-note">Loading…</p>;
  return me ? children : <Navigate to={nextPath || '/login'} replace />;
}

function GuestOnly({ children }) {
  const { me, loading } = useAuth();
  if (loading) return <p className="center-note">Loading…</p>;
  return me ? <Navigate to="/" replace /> : children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly><AuthPage mode="login" /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><AuthPage mode="register" /></GuestOnly>} />
      <Route path="/forgot" element={<GuestOnly><AuthPage mode="forgot" /></GuestOnly>} />
      <Route path="/reset" element={<GuestOnly><AuthPage mode="reset" /></GuestOnly>} />

      <Route element={<Protected><Layout /></Protected>}>
        <Route index element={<Discover />} />
        <Route path="book/:id" element={<Book />} />
        <Route path="library" element={<Library />} />
        <Route path="favorites" element={<Library favoritesOnly />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="admin" element={<Admin />} />
        <Route path="account" element={<Account />} />
        <Route path="read/:id" element={<Reader />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
