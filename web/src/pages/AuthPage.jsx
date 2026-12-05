import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext.jsx';
import { api } from '../api.js';

// Decorative shelf: each spine is [width, height, color]
const SPINES = [
  [34, 62, '#e0a526'], [22, 78, '#f2efe6'], [40, 54, '#2a9d8f'], [28, 86, '#c8553d'],
  [36, 70, '#f2efe6'], [24, 58, '#e0a526'], [44, 80, '#3d5a80'], [26, 66, '#f2efe6'],
  [38, 90, '#2a9d8f'], [30, 60, '#c8553d'], [22, 74, '#e0a526'], [42, 68, '#f2efe6'],
];

function Shelf() {
  return (
    <div className="shelf" aria-hidden="true">
      {SPINES.map(([w, h, c], i) => (
        <span key={i} className="spine" style={{ width: w, height: `${h}%`, background: c }} />
      ))}
    </div>
  );
}

// Remembers (on this device) that someone has used ZeBook before, so the first visit says "Welcome to ZeBook".
const FLAG = 'zebook_returning';
const wasHere = () => { try { return localStorage.getItem(FLAG) === '1'; } catch { return false; } };
const markHere = () => { try { localStorage.setItem(FLAG, '1'); } catch { /* storage unavailable */ } };

function Recovery({ mode }) {
  const isReset = mode === 'reset';
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const data = isReset
        ? await api('/auth/reset', { method: 'POST', body: { email, code, password } })
        : await api('/auth/forgot', { method: 'POST', body: { email } });
      setMessage(data.resetCode ? `${data.message} Your reset code is ${data.resetCode}.` : data.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <section className="auth-art">
        <h1 className="brand">Ze<span>Book</span></h1>
        <p className="tagline">Reset the password for your ZeBook account.</p>
        <Shelf />
      </section>
      <section className="auth-panel">
        <form onSubmit={onSubmit} className="auth-form">
          <h2>{isReset ? 'Choose a new password' : 'Reset your password'}</h2>
          <p className="muted">{isReset ? 'Enter the code from the previous step and a new password.' : 'We will prepare a reset code for this email.'}</p>
          {error && <div className="alert" role="alert">{error}</div>}
          {message && <div className="notice">{message}</div>}
          <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          {isReset && (
            <>
              <label>Reset code<input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" required /></label>
              <label>New password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /><span className="hint">At least 8 characters, with a letter and a number.</span></label>
            </>
          )}
          <button className="btn primary" disabled={busy}>{busy ? 'Please wait…' : isReset ? 'Update password' : 'Send reset code'}</button>
          <p className="switch">
            {isReset ? <Link to="/login">Back to log in</Link> : <Link to="/reset">I have a code</Link>}
            {' · '}
            <Link to="/login">Log in</Link>
          </p>
        </form>
      </section>
    </main>
  );
}

export default function AuthPage({ mode }) {
  if (mode === 'forgot' || mode === 'reset') return <Recovery mode={mode} />;
  const isRegister = mode === 'register';
  const { login, register, continueAsGuest } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [returning] = useState(wasHere); // read once, so the heading does not change while logging in

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function run(action) {
    setBusy(true);
    setError('');
    setFieldErrors({});
    try {
      await action();
      markHere();
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
      setFieldErrors(err.details || {});
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e) {
    e.preventDefault();
    run(() => (isRegister
      ? register(form.name, form.email, form.password)
      : login(form.email, form.password)));
  }

  const fieldError = (k) => fieldErrors[k]?.[0];

  return (
    <main className="auth">
      <section className="auth-art">
        <h1 className="brand">Ze<span>Book</span></h1>
        <p className="tagline">Your digital library on the web and on your phone, with an AI assistant that helps you find what to read next.</p>
        <Shelf />
      </section>

      <section className="auth-panel">
        <form onSubmit={onSubmit} noValidate className="auth-form">
          <h2>{isRegister ? 'Create your account' : returning ? 'Welcome back' : 'Welcome to ZeBook'}</h2>
          <p className="muted">
            {isRegister ? 'Registered readers can download up to 10 books.' : returning ? 'Log in to open your library.' : 'Log in, create an account, or continue as a guest to start reading.'}
          </p>

          {error && <div className="alert" role="alert">{error}</div>}

          {isRegister && (
            <label>
              Full name
              <input value={form.name} onChange={set('name')} autoComplete="name" required />
              {fieldError('name') && <span className="field-error">{fieldError('name')}</span>}
            </label>
          )}

          <label>
            Email
            <input type="email" value={form.email} onChange={set('email')} autoComplete="email" required />
            {fieldError('email') && <span className="field-error">{fieldError('email')}</span>}
          </label>

          <label>
            Password
            <input
              type="password"
              value={form.password}
              onChange={set('password')}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              minLength={isRegister ? 8 : undefined}
              required
            />
            {isRegister && !fieldError('password') && <span className="hint">At least 8 characters, with a letter and a number.</span>}
            {fieldError('password') && <span className="field-error">{fieldError('password')}</span>}
          </label>

          <button className="btn primary" disabled={busy}>
            {busy ? 'Please wait…' : isRegister ? 'Create account' : 'Log in'}
          </button>

          <div className="divider"><span>or</span></div>

          <button type="button" className="btn ghost" disabled={busy} onClick={() => run(continueAsGuest)}>
            Continue as guest (5 downloads)
          </button>

          {!isRegister && <p className="switch"><Link to="/forgot">Forgot your password?</Link></p>}
          <p className="switch">
            {isRegister ? 'Already have an account?' : 'New here?'}{' '}
            <Link to={isRegister ? '/login' : '/register'}>{isRegister ? 'Log in' : 'Create an account'}</Link>
          </p>
        </form>
      </section>
    </main>
  );
}
