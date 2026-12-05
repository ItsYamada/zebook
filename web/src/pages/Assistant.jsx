import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

const PROMPTS = [
  'Recommend a short classic mystery.',
  'Compare two adventure books.',
  'Something philosophical.',
];

export default function Assistant() {
  const { me, refresh, beginUpgrade } = useAuth();
  const [configured, setConfigured] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const endRef = useRef(null);
  const limitReached = me.downloads.used >= me.downloads.limit;

  useEffect(() => {
    api('/assistant/status')
      .then((d) => setConfigured(d.configured))
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, sending]);

  async function send(text) {
    const message = (text ?? draft).trim();
    if (!message || sending || configured === false) return;
    const history = [...messages.map(({ role, text: prior }) => ({ role, text: prior })), { role: 'user', text: message }];
    setMessages((list) => [...list, { role: 'user', text: message }]);
    setDraft('');
    setError('');
    setSending(true);
    try {
      const data = await api('/assistant/chat', { method: 'POST', body: { messages: history }, timeout: 70000 });
      setMessages((list) => [...list, {
        role: 'model',
        text: data.reply,
        books: data.books || [],
        pending: data.pending || null,
      }]);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  function patchMessage(index, change) {
    setMessages((list) => list.map((item, i) => (i === index ? { ...item, ...change } : item)));
  }

  async function decide(index, pending, accept) {
    patchMessage(index, { deciding: true });
    try {
      const data = await api(`/assistant/actions/${pending.id}/${accept ? 'confirm' : 'cancel'}`, { method: 'POST' });
      patchMessage(index, { deciding: false, pending: { ...pending, status: accept ? 'confirmed' : 'cancelled' }, decision: data.message });
    } catch (err) {
      patchMessage(index, { deciding: false });
      setError(err.message);
    }
  }

  async function download(index, book) {
    setBusyId(book.id);
    try {
      await api(`/books/${book.id}/download`, { method: 'POST' });
      setMessages((list) => list.map((item, i) => (
        i === index
          ? { ...item, books: item.books.map((entry) => (entry.id === book.id ? { ...entry, downloaded: true } : entry)) }
          : item
      )));
    } catch (err) {
      setError(err.message);
    } finally {
      await refresh();
      setBusyId(null);
    }
  }

  return (
    <main className="assistant">
      <header className="assistant-head">
        <h2>AI Assistant</h2>
        <p className="muted">Ask in plain language. Recommendations come from the catalog, and a book is saved only after you confirm.</p>
      </header>

      {configured === false && (
        <div className="notice">
          The assistant is ready to connect. Add <code>GEMINI_API_KEY</code> to the server environment and restart.
        </div>
      )}
      {error && <div className="alert" role="alert">{error}</div>}

      <div className="chat-log" aria-live="polite">
        {messages.length === 0 && configured !== false && (
          <div className="prompts">
            {PROMPTS.map((prompt) => (
              <button key={prompt} type="button" className="prompt-btn" onClick={() => send(prompt)} disabled={sending || configured === null}>
                {prompt}
              </button>
            ))}
          </div>
        )}

        {messages.map((message, index) => (
          <div key={index} className={`bubble ${message.role === 'user' ? 'user' : 'bot'}`}>
            <p>{message.text}</p>
            {!!message.books?.length && (
              <div className="picks">
                {message.books.map((book) => (
                  <div key={book.id} className="pick">
                    <div>
                      <strong>{book.title}</strong>
                      <span className="muted">{book.author}{book.year ? ` · ${book.year}` : ''} · {book.genre}</span>
                    </div>
                    {book.downloaded ? (
                      <Link to={`/read/${book.id}`} className="btn sm read">Read</Link>
                    ) : (
                      <button type="button" className="btn sm primary" disabled={busyId === book.id || limitReached} onClick={() => download(index, book)}>
                        {busyId === book.id ? 'Preparing…' : limitReached ? 'Limit reached' : 'Download'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {message.pending && !message.pending.status && (
              me.isGuest ? (
                <p className="muted small">Create an account to save books.</p>
              ) : (
                <div className="bubble-actions">
                  <button type="button" className="btn sm primary" disabled={message.deciding} onClick={() => decide(index, message.pending, true)}>Yes, save it</button>
                  <button type="button" className="btn sm ghost" disabled={message.deciding} onClick={() => decide(index, message.pending, false)}>Not now</button>
                </div>
              )
            )}
            {message.decision && <p className="muted small">{message.decision}</p>}
          </div>
        ))}
        {sending && <div className="bubble bot"><p className="typing">Looking through the catalog…</p></div>}
        <div ref={endRef} />
      </div>

      {me.isGuest && (
        <p className="muted small">Guests can ask for recommendations. <button type="button" className="text-btn" onClick={beginUpgrade}>Create an account</button> to save a book.</p>
      )}

      <form className="chat-form" onSubmit={(event) => { event.preventDefault(); send(); }}>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={configured === false ? 'Waiting for a Gemini API key…' : 'Ask for a book…'}
          aria-label="Message"
          maxLength={1500}
          disabled={sending || configured === false}
        />
        <button className="btn primary" type="submit" disabled={sending || configured !== true || !draft.trim()}>
          {sending ? 'Sending…' : 'Send'}
        </button>
      </form>
    </main>
  );
}
