import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import Cover from '../components/Cover';
import { serif, useTheme } from '../theme';

export default function BookScreen({ bookId, onClose, onRead }) {
  const insets = useSafeAreaInsets();
  const { me, refresh, goRegister } = useAuth();
  const { colors } = useTheme();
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
      <ScrollView style={{ backgroundColor: colors.paper }} contentContainerStyle={[styles.wrap, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        <Pressable onPress={onClose}><Text style={[styles.back, { color: colors.teal }]}>← Back</Text></Pressable>
        {!book && !error && <ActivityIndicator color={colors.teal} style={{ marginTop: 30 }} />}
        {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
        {book && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <View style={{ width: 155 }}><Cover book={book} /></View>
            <Text style={[styles.genre, { backgroundColor: colors.tealSoft, color: colors.tealDark }]}>{book.genre}</Text>
            <Text style={[styles.title, { color: colors.ink }]}>{book.title}</Text>
            <Text style={{ color: colors.inkSoft }}>{book.author}{book.year ? ` · ${book.year}` : ''}</Text>
            <Text style={[styles.body, { color: colors.ink }]}>{book.description || 'No description is stored for this book.'}</Text>
            <View style={[styles.notice, { backgroundColor: colors.warnBg, borderColor: colors.warnLine }]}>
              <Text style={[styles.body, { color: colors.ink }]}><Text style={{ fontWeight: '700' }}>{book.source}. </Text>{book.license}</Text>
            </View>
            {book.downloaded ? (
              <Pressable style={[styles.primary, { backgroundColor: colors.ink }]} onPress={() => onRead(book)}>
                <Text style={[styles.primaryText, { color: colors.surface }]}>Read</Text>
              </Pressable>
            ) : (
              <Pressable style={[styles.primary, { backgroundColor: colors.ink }, (busy || limitReached) && styles.dim]} disabled={busy || limitReached} onPress={() => act(`/books/${book.id}/download`, { method: 'POST' })}>
                <Text style={[styles.primaryText, { color: colors.surface }]}>{limitReached ? 'Limit reached' : 'Download'}</Text>
              </Pressable>
            )}
            {me.isGuest ? (
              <Pressable style={[styles.ghost, { borderColor: colors.line }]} onPress={goRegister}>
                <Text style={[styles.ghostText, { color: colors.ink }]}>Create an account to save</Text>
              </Pressable>
            ) : (
              <View style={{ gap: 8 }}>
                <Pressable style={[styles.ghost, { borderColor: colors.line }]} disabled={busy} onPress={() => act(`/library/${book.id}`, book.inLibrary ? { method: 'DELETE' } : { method: 'POST' })}>
                  <Text style={[styles.ghostText, { color: colors.ink }]}>{book.inLibrary ? 'Remove from My Library' : 'Save to My Library'}</Text>
                </Pressable>
                <Pressable style={[styles.ghost, { borderColor: colors.line }]} disabled={busy} onPress={() => act(`/library/${book.id}/favorite`, { method: 'PUT', body: { isFavorite: !book.isFavorite } })}>
                  <Text style={[styles.ghostText, { color: colors.ink }]}>{book.isFavorite ? 'Unfavorite' : 'Favorite'}</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 12 },
  back: { fontWeight: '700', fontSize: 16 },
  card: { padding: 16, borderRadius: 16, borderWidth: 1, gap: 10 },
  genre: { alignSelf: 'flex-start', fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, overflow: 'hidden', fontSize: 12 },
  title: { fontFamily: serif, fontWeight: '700', fontSize: 26 },
  body: { fontSize: 15, lineHeight: 22 },
  notice: { borderWidth: 1, borderRadius: 10, padding: 12 },
  primary: { borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  primaryText: { fontWeight: '700' },
  ghost: { borderWidth: 1.5, borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  ghostText: { fontWeight: '700' },
  dim: { opacity: 0.55 },
});
