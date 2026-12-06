import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import Cover from '../components/Cover';
import { serif, useTheme } from '../theme';

const PAGE = 20;

export default function DiscoverScreen({ onRead, onOpen }) {
  const { me, refresh } = useAuth();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const cardW = (width - 16 * 2 - 14) / 2;

  const [books, setBooks] = useState([]);
  const [genres, setGenres] = useState([]);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [titleQuery, setTitleQuery] = useState('');
  const [authorQuery, setAuthorQuery] = useState('');
  const [genre, setGenre] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('loading');
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState(null);
  const reqId = useRef(0);

  const { used, limit } = me.downloads;
  const limitReached = used >= limit;
  const firstName = me.isGuest ? 'Reader' : (me.user?.name || 'Reader').split(' ')[0];

  useEffect(() => { api('/books/genres').then((d) => setGenres(d.genres)).catch(() => {}); }, []);

  useEffect(() => {
    const t = setTimeout(() => { setTitleQuery(title.trim()); setAuthorQuery(author.trim()); }, 350);
    return () => clearTimeout(t);
  }, [title, author]);

  const load = useCallback(async (pageToLoad, replace) => {
    const id = ++reqId.current;
    if (replace) setStatus('loading'); else setLoadingMore(true);
    try {
      const qs = new URLSearchParams({ title: titleQuery, author: authorQuery, genre, page: String(pageToLoad), limit: String(PAGE) });
      const d = await api(`/books?${qs}`);
      if (id !== reqId.current) return;
      setBooks((prev) => (replace ? d.books : [...prev, ...d.books]));
      setPage(d.page);
      setTotalPages(d.totalPages);
      setTotal(d.total);
      setStatus('ready');
    } catch (e) {
      if (id !== reqId.current) return;
      setError(e.message);
      setStatus('error');
    } finally {
      if (id === reqId.current) setLoadingMore(false);
    }
  }, [titleQuery, authorQuery, genre]);

  useEffect(() => { load(1, true); }, [load]);

  const loadMore = () => {
    if (status === 'ready' && !loadingMore && page < totalPages) load(page + 1, false);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  async function download(book) {
    setBusyId(book.id);
    try {
      const d = await api(`/books/${book.id}/download`, { method: 'POST' });
      setBooks((list) => list.map((b) => (b.id === book.id ? { ...b, downloaded: true } : b)));
      setToast({ type: 'ok', msg: d.message, book });
    } catch (e) {
      setToast({ type: 'error', msg: e.message });
    } finally {
      await refresh();
      setBusyId(null);
    }
  }

  const header = (
    <View>
      <View style={[styles.hero, { backgroundColor: colors.surface, borderBottomColor: colors.line }]}>
        <Text style={[styles.kicker, { color: colors.brass }]}>EDITORIAL CATALOG</Text>
        <Text style={[styles.heroTitle, { color: colors.ink }]}>Happy reading, {firstName}</Text>
        <View style={[styles.searchBox, { backgroundColor: colors.paper, borderColor: colors.line }]}>
          <TextInput
            style={[styles.searchInput, { color: colors.ink }]} value={title} onChangeText={setTitle}
            placeholder="Search by title…" placeholderTextColor={colors.inkSoft}
            returnKeyType="search" autoCapitalize="none" autoCorrect={false}
          />
        </View>
        <View style={[styles.searchBox, { backgroundColor: colors.paper, borderColor: colors.line }]}>
          <TextInput
            style={[styles.searchInput, { color: colors.ink }]} value={author} onChangeText={setAuthor}
            placeholder="Search by author…" placeholderTextColor={colors.inkSoft}
            returnKeyType="search" autoCapitalize="words" autoCorrect={false}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
          <Chip label="All" on={genre === ''} onPress={() => setGenre('')} colors={colors} />
          {genres.map((g) => <Chip key={g.genre} label={`${g.genre} ${g.count}`} on={genre === g.genre} onPress={() => setGenre(g.genre)} colors={colors} />)}
        </ScrollView>
      </View>
      <View style={styles.resultsHead}>
        <Text style={[styles.resultsTitle, { color: colors.ink }]}>{genre || 'All books'}</Text>
        <Text style={[styles.muted, { color: colors.inkSoft }]}>{status === 'ready' ? `${total} ${total === 1 ? 'book' : 'books'}` : ''}</Text>
      </View>
      {status === 'error' && <View style={[styles.alert, { backgroundColor: colors.dangerBg }]}><Text style={{ color: colors.danger }}>{error}</Text></View>}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.paper }}>
      <FlatList
        data={books}
        keyExtractor={(b) => String(b.id)}
        numColumns={2}
        columnWrapperStyle={{ gap: 14, paddingHorizontal: 16 }}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingBottom: 90, gap: 18 }}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          status === 'loading' ? <ActivityIndicator style={{ marginTop: 40 }} color={colors.teal} size="large" /> :
          status === 'ready' ? (
            <View style={[styles.empty, { borderColor: colors.line, backgroundColor: colors.surface }]}>
              <Text style={[styles.emptyTitle, { color: colors.ink }]}>{titleQuery || authorQuery || genre ? 'No books match your search' : 'The library is empty'}</Text>
              <Text style={[styles.muted, { color: colors.inkSoft }]}>{titleQuery || authorQuery || genre ? 'Try a different title, author or category.' : 'Add books to the database and they will appear here.'}</Text>
            </View>
          ) : null
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator style={{ marginVertical: 16 }} color={colors.teal} /> : null}
        renderItem={({ item: b }) => (
          <View style={{ width: cardW, gap: 6 }}>
            <Pressable onPress={() => onOpen?.(b)}><Cover book={b} /></Pressable>
            <Pressable onPress={() => onOpen?.(b)} style={{ minHeight: 40 }}>
              <Text style={[styles.bookTitle, { color: colors.ink }]} numberOfLines={1}>{b.title}</Text>
              <Text style={[styles.bookMeta, { color: colors.inkSoft }]} numberOfLines={1}>{b.author}{b.year ? ` · ${b.year}` : ''}</Text>
            </Pressable>
            {b.downloaded ? (
              <Pressable style={[styles.dl, { backgroundColor: colors.tealSoft }]} onPress={() => onRead(b)}>
                <Text style={[styles.dlReadText, { color: colors.tealDark }]}>📖 Read</Text>
              </Pressable>
            ) : (
              <Pressable style={[styles.dl, { backgroundColor: colors.ink }, (busyId === b.id || limitReached) && { opacity: 0.55 }]} onPress={() => download(b)} disabled={busyId === b.id || limitReached}>
                <Text style={[styles.dlText, { color: colors.surface }]}>{busyId === b.id ? 'Preparing…' : limitReached ? 'Limit reached' : 'Download'}</Text>
              </Pressable>
            )}
          </View>
        )}
      />

      {toast && (
        <View style={[styles.toast, { backgroundColor: toast.type === 'error' ? colors.danger : colors.ink }]}>
          <Text style={[styles.toastText, { color: toast.type === 'error' ? '#fff' : colors.surface }]} numberOfLines={3}>{toast.msg}</Text>
          {!!toast.book && <Pressable onPress={() => { onRead(toast.book); setToast(null); }}><Text style={[styles.toastLink, { color: colors.brass }]}>Read now</Text></Pressable>}
          <Pressable onPress={() => setToast(null)} hitSlop={10}><Text style={{ color: toast.type === 'error' ? '#fff' : colors.surface, fontSize: 16 }}>✕</Text></Pressable>
        </View>
      )}
    </View>
  );
}

function Chip({ label, on, onPress, colors }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, { borderColor: on ? colors.ink : colors.line, backgroundColor: on ? colors.ink : colors.paper }]}>
      <Text style={[styles.chipText, { color: on ? colors.surface : colors.inkSoft, fontWeight: on ? '700' : '500' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16, gap: 10, borderBottomWidth: 1 },
  kicker: { fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  heroTitle: { fontFamily: serif, fontWeight: '700', fontSize: 28 },
  searchBox: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, paddingHorizontal: 12 },
  searchInput: { flex: 1, paddingVertical: 11, fontSize: 15 },
  chip: { borderWidth: 1.5, borderRadius: 99, paddingHorizontal: 13, paddingVertical: 6 },
  chipText: { fontSize: 13 },
  resultsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 16, paddingVertical: 14 },
  resultsTitle: { fontFamily: serif, fontWeight: '700', fontSize: 22 },
  muted: { fontSize: 13 },
  alert: { margin: 16, borderRadius: 10, padding: 12 },
  empty: { margin: 16, padding: 28, alignItems: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 14, gap: 6 },
  emptyTitle: { fontFamily: serif, fontWeight: '700', fontSize: 20, textAlign: 'center' },
  bookTitle: { fontWeight: '700', fontSize: 14 },
  bookMeta: { fontSize: 12 },
  dl: { borderRadius: 10, paddingVertical: 9, alignItems: 'center' },
  dlText: { fontWeight: '700', fontSize: 13 },
  dlReadText: { fontWeight: '700', fontSize: 13 },
  toast: { position: 'absolute', left: 12, right: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, elevation: 8 },
  toastText: { flex: 1, fontSize: 14 },
  toastLink: { fontWeight: '700' },
});
