import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { api, getToken, hasToken, loadToken, setToken } from './api';

const FLAG = 'zebook_returning'; // set once someone has used the app on this phone

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  // me = GET /auth/me: { isGuest, user, downloads: { used, limit } }
  const [me, setMe] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login'); // which tab the auth screen opens on
  const [returning, setReturning] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setMe(await api('/auth/me'));
    } catch (e) {
      if (e.status === 401) { await setToken(null); setMe(null); }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try { setReturning((await SecureStore.getItemAsync(FLAG)) === '1'); } catch { /* ignore */ }
      await loadToken();
      if (hasToken()) await refresh();
      else setLoading(false);
    })();
  }, [refresh]);

  async function startSession(path, body, handoff = false) {
    let handoffToken;
    if (handoff) {
      try { handoffToken = await SecureStore.getItemAsync('zebook_handoff'); } catch { handoffToken = null; }
      try { await SecureStore.deleteItemAsync('zebook_handoff'); } catch { /* ignore */ }
    }
    const data = await api(path, { method: 'POST', body: { ...body, handoffToken } });
    await setToken(data.token);
    setReturning(true);
    try { await SecureStore.setItemAsync(FLAG, '1'); } catch { /* ignore */ }
    await refresh();
  }

  const value = {
    me, loading, refresh, authMode, setAuthMode, returning,
    login: (email, password) => startSession('/auth/login', { email, password }, true),
    register: (name, email, password) => startSession('/auth/register', { name, email, password }, true),
    continueAsGuest: () => startSession('/auth/guest'),
    async logout() {
      try { await api('/auth/logout', { method: 'POST' }); } catch { /* already invalid */ }
      await setToken(null);
      setMe(null);
    },
    async goRegister() { // keep the guest session until register claims its downloads
      setAuthMode('register');
      const current = getToken();
      if (current) {
        try { await SecureStore.setItemAsync('zebook_handoff', current); } catch { /* ignore */ }
      }
      await setToken(null);
      setMe(null);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
