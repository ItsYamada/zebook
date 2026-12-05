import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { colors, serif } from '../theme';

export default function LibraryScreen({ onRead, favoritesOnly = false }) {
  const { me, refresh, goRegister } = useAuth();
  const [books, setBooks] = useState([]);
  const [status, setStatus] = useState(me.isGuest ? 'guest' : 'loading');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const limitReached = me.downloads.used >= me.downloads.limit;

  useEffect(() => {
    if (me.isGuest) return;
    api(favoritesOnly ? '/library/favorites' : '/library')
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

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Text style={styles.pageTitle}>{favoritesOnly ? 'Favorites' : 'My Library'}</Text>
      {status === 'guest' && (
        <View style={styles.notice}>
          <Text style={{ color: colors.ink }}>This feature is for registered users.</Text>
          <Pressable style={styles.btn} onPress={goRegister}><Text style={styles.btnText}>Create an account</Text></Pressable>
        </View>
      )}
      {!!error && <View style={styles.alert}><Text style={{ color: colors.danger }}>{error}</Text></View>}
      {status === 'loading' && <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />}
      {status === 'ready' && books.length === 0 && (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Nothing saved yet</Text>
          <Text style={styles.muted}>Ask the assistant for a recommendation, then confirm the book you want to keep.</Text>
        </View>
      )}
      {books.map((book) => (
        <View key={book.id} style={styles.item}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{book.title}</Text>
            <Text style={styles.muted}>{book.author}{book.year ? ` · ${book.year}` : ''} · {book.genre}</Text>
          </View>
          {book.downloaded ? (
            <Pressable style={styles.read} onPress={() => onRead(book)}><Text style={styles.readText}>Read</Text></Pressable>
          ) : (
            <Pressable style={[styles.btn, (busyId === book.id || limitReached) && { opacity: 0.55 }]} disabled={busyId === book.id || limitReached} onPress={() => download(book)}>
              <Text style={styles.btnText}>{busyId === book.id ? 'Preparing…' : limitReached ? 'Limit reached' : 'Download'}</Text>
            </Pressable>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 12, paddingBottom: 100 },
  pageTitle: { fontFamily: serif, fontWeight: '700', fontSize: 30, color: colors.ink },
  muted: { color: colors.inkSoft, fontSize: 13, lineHeight: 18 },
  notice: { backgroundColor: colors.warnBg, borderWidth: 1, borderColor: colors.warnLine, borderRadius: 8, padding: 14, gap: 10, alignItems: 'center' },
  alert: { backgroundColor: colors.dangerBg, borderRadius: 8, padding: 12 },
  empty: { padding: 24, alignItems: 'center', borderWidth: 2, borderStyle: 'dashed', borderColor: colors.line, borderRadius: 12, gap: 6 },
  emptyTitle: { fontFamily: serif, fontWeight: '700', fontSize: 20, color: colors.ink },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12 },
  title: { color: colors.ink, fontWeight: '700', fontSize: 15 },
  btn: { backgroundColor: colors.teal, borderRadius: 8, paddingVertical: 9, paddingHorizontal: 14 },
  btnText: { color: '#fff', fontWeight: '700' },
  read: { borderWidth: 2, borderColor: colors.teal, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 14 },
  readText: { color: colors.tealDark, fontWeight: '700' },
});
