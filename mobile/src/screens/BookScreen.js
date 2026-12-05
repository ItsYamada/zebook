import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import Cover from '../components/Cover';
import { colors, serif } from '../theme';

export default function BookScreen({ bookId, onClose, onRead }) {
  const insets = useSafeAreaInsets();
  const { me, refresh, goRegister } = useAuth();
  const [book, setBook] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const limitReached = me.downloads.used >= me.downloads.limit;

  async function load() {
    const data = await api(`/books/${bookId}`);
    setBook(data);
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, [bookId]);

  async function act(path, options) {
    setBusy(true);
    setError('');
    try {
      await api(path, options);
      await load();
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <ScrollView contentContainerStyle={[styles.wrap, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        <Pressable onPress={onClose}><Text style={styles.back}>← Back</Text></Pressable>
        {!book && !error && <ActivityIndicator color={colors.teal} style={{ marginTop: 30 }} />}
        {!!error && <Text style={styles.error}>{error}</Text>}
        {book && (
          <>
            <View style={{ width: 150 }}><Cover book={book} /></View>
            <Text style={styles.genre}>{book.genre}</Text>
            <Text style={styles.title}>{book.title}</Text>
            <Text style={styles.muted}>{book.author}{book.year ? ` · ${book.year}` : ''}</Text>
            <Text style={styles.body}>{book.description || 'No description is stored for this book.'}</Text>
            <View style={styles.notice}>
              <Text style={styles.body}><Text style={{ fontWeight: '700' }}>{book.source}. </Text>{book.license}</Text>
            </View>
            {book.downloaded ? (
              <Pressable style={styles.primary} onPress={() => onRead(book)}><Text style={styles.primaryText}>Read</Text></Pressable>
            ) : (
              <Pressable style={[styles.primary, (busy || limitReached) && styles.dim]} disabled={busy || limitReached} onPress={() => act(`/books/${book.id}/download`, { method: 'POST' })}>
                <Text style={styles.primaryText}>{limitReached ? 'Limit reached' : 'Download'}</Text>
              </Pressable>
            )}
            {me.isGuest ? (
              <Pressable style={styles.ghost} onPress={goRegister}><Text style={styles.ghostText}>Create an account to save</Text></Pressable>
            ) : (
              <View style={{ gap: 8 }}>
                <Pressable style={styles.ghost} disabled={busy} onPress={() => act(book.inLibrary ? `/library/${book.id}` : `/library/${book.id}`, book.inLibrary ? { method: 'DELETE' } : { method: 'POST' })}>
                  <Text style={styles.ghostText}>{book.inLibrary ? 'Remove from My Library' : 'Save to My Library'}</Text>
                </Pressable>
                <Pressable style={styles.ghost} disabled={busy} onPress={() => act(`/library/${book.id}/favorite`, { method: 'PUT', body: { isFavorite: !book.isFavorite } })}>
                  <Text style={styles.ghostText}>{book.isFavorite ? 'Unfavorite' : 'Favorite'}</Text>
                </Pressable>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 10, backgroundColor: colors.paper },
  back: { color: colors.teal, fontWeight: '700', fontSize: 16 },
  genre: { alignSelf: 'flex-start', backgroundColor: colors.tealSoft, color: colors.tealDark, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, overflow: 'hidden' },
  title: { fontFamily: serif, fontWeight: '700', fontSize: 28, color: colors.ink },
  muted: { color: colors.inkSoft },
  body: { color: colors.ink, fontSize: 15, lineHeight: 22 },
  notice: { backgroundColor: colors.warnBg, borderWidth: 1, borderColor: colors.warnLine, borderRadius: 8, padding: 12 },
  primary: { backgroundColor: colors.teal, borderRadius: 8, paddingVertical: 12, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '700' },
  ghost: { borderWidth: 2, borderColor: colors.line, borderRadius: 8, paddingVertical: 11, alignItems: 'center' },
  ghostText: { color: colors.ink, fontWeight: '700' },
  error: { color: colors.danger },
  dim: { opacity: 0.55 },
});
