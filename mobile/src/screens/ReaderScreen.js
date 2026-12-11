import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { serif, useTheme } from '../theme';

export default function ReaderScreen({ book, onClose }) {
  const insets = useSafeAreaInsets();
  const { colors, isDark, toggleTheme } = useTheme();
  const scroller = useRef(null);
  const progressKey = `zebook_page_${book.id}`;

  const [page, setPage] = useState(null);
  const [size, setSize] = useState(18);
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    (async () => {
      let p = 1;
      try {
        const remote = await api(`/books/${book.id}/progress`);
        if (remote?.page) p = remote.page;
        else {
          const saved = await SecureStore.getItemAsync(progressKey);
          if (saved) p = parseInt(saved, 10) || 1;
        }
        const s = await SecureStore.getItemAsync('zebook_font');
        if (s) setSize(parseInt(s, 10) || 18);
      } catch { /* storage unavailable */ }
      setPage(p);
    })();
  }, [progressKey]);

  const load = useCallback(async (p) => {
    setStatus('loading');
    try {
      const d = await api(`/books/${book.id}/read?page=${p}`);
      setData(d);
      setStatus('ready');
      scroller.current?.scrollTo({ y: 0, animated: false });
      if (d.page !== p) setPage(d.page);
      try { await SecureStore.setItemAsync(progressKey, String(d.page)); } catch { /* ignore */ }
      api(`/books/${book.id}/progress`, { method: 'PUT', body: { page: d.page } }).catch(() => {});
    } catch (e) {
      setError(e);
      setStatus('error');
    }
  }, [book.id, progressKey]);

  useEffect(() => { if (page !== null) load(page); }, [page, retry, load]);

  const changeSize = async (delta) => {
    const next = Math.min(28, Math.max(14, size + delta));
    setSize(next);
    try { await SecureStore.setItemAsync('zebook_font', String(next)); } catch { /* ignore */ }
  };

  const total = data?.totalPages ?? 1;
  const current = data?.page ?? page ?? 1;
  const blockedFirst = status === 'error' && !data;

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.screen, { paddingTop: insets.top, backgroundColor: colors.readerBg }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.readerBg} />
        <View style={styles.bar}>
          <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close book" hitSlop={8}>
            <Text style={[styles.closeText, { color: colors.teal }]}>← Library</Text>
          </Pressable>
          <View style={styles.fontCtl}>
            <Pressable onPress={toggleTheme} style={[styles.fontBtn, { borderColor: colors.line, backgroundColor: colors.surface }]} accessibilityLabel="Toggle theme">
              <Text style={{ fontWeight: '700', color: colors.ink }}>{isDark ? '☀' : '☾'}</Text>
            </Pressable>
            <Pressable onPress={() => changeSize(-2)} style={[styles.fontBtn, { borderColor: colors.line, backgroundColor: colors.surface }]} accessibilityLabel="Smaller text">
              <Text style={{ fontWeight: '700', color: colors.ink }}>A−</Text>
            </Pressable>
            <Pressable onPress={() => changeSize(2)} style={[styles.fontBtn, { borderColor: colors.line, backgroundColor: colors.surface }]} accessibilityLabel="Larger text">
              <Text style={{ fontWeight: '700', color: colors.ink }}>A+</Text>
            </Pressable>
          </View>
        </View>
        <View style={styles.heading}>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>{book.title}</Text>
          <Text style={{ color: colors.inkSoft, fontSize: 13 }} numberOfLines={1}>{book.author}</Text>
        </View>
        <View style={[styles.progress, { backgroundColor: colors.line }]}>
          <View style={[styles.progressFill, { backgroundColor: colors.teal, width: `${data ? (data.page / data.totalPages) * 100 : 0}%` }]} />
        </View>

        {blockedFirst ? (
          <View style={styles.center}>
            <Text style={[styles.errTitle, { color: colors.ink }]}>{error?.status === 403 ? 'Download this book first' : 'Cannot open the book right now'}</Text>
            <Text style={[styles.errText, { color: colors.inkSoft }]}>{error?.message}</Text>
            {error?.status !== 403 && (
              <Pressable style={[styles.primary, { backgroundColor: colors.ink }]} onPress={() => setRetry(retry + 1)}>
                <Text style={{ color: colors.surface, fontWeight: '700' }}>Try again</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <ScrollView ref={scroller} contentContainerStyle={styles.textWrap}>
            {!data ? (
              <ActivityIndicator color={colors.teal} size="large" style={{ marginTop: 40 }} />
            ) : (
              <View style={{ opacity: status === 'loading' ? 0.45 : 1 }}>
                {(data.text || '').split('\n\n').map((p, i) => (
                  <Text key={i} style={[styles.para, { color: colors.readerText, fontSize: size, lineHeight: size * 1.7 }]}>{p}</Text>
                ))}
              </View>
            )}
            {status === 'error' && data && <Text style={{ color: colors.danger, marginTop: 8 }}>{error?.message}</Text>}
          </ScrollView>
        )}

        <View style={[styles.nav, { paddingBottom: insets.bottom + 10, borderTopColor: colors.line, backgroundColor: colors.readerBg }]}>
          <Pressable style={[styles.navBtn, { borderColor: colors.line, backgroundColor: colors.surface }, current <= 1 && styles.disabled]} disabled={current <= 1 || status === 'loading'} onPress={() => setPage(current - 1)}>
            <Text style={[styles.navText, { color: colors.ink }]}>← Previous</Text>
          </Pressable>
          <Text style={{ color: colors.inkSoft, fontSize: 13 }}>{data ? `Page ${data.page} of ${total}` : ' '}</Text>
          <Pressable style={[styles.navBtn, { backgroundColor: colors.ink, borderColor: colors.ink }, (!data || current >= total) && styles.disabled]} disabled={!data || current >= total || status === 'loading'} onPress={() => setPage(current + 1)}>
            <Text style={[styles.navText, { color: colors.surface }]}>Next →</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 8 },
  closeBtn: { paddingVertical: 6, paddingHorizontal: 4 },
  closeText: { fontWeight: '700', fontSize: 15 },
  fontCtl: { flexDirection: 'row', gap: 6 },
  fontBtn: { borderWidth: 1.5, borderRadius: 8, paddingHorizontal: 11, paddingVertical: 5 },
  heading: { paddingHorizontal: 16, paddingBottom: 8 },
  title: { fontFamily: serif, fontWeight: '700', fontSize: 20 },
  progress: { height: 3 },
  progressFill: { height: '100%' },
  textWrap: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 30 },
  para: { fontFamily: serif, marginBottom: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  errTitle: { fontFamily: serif, fontWeight: '700', fontSize: 22, textAlign: 'center' },
  errText: { textAlign: 'center', fontSize: 15 },
  primary: { borderRadius: 10, paddingVertical: 12, paddingHorizontal: 22 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 10, borderTopWidth: 1 },
  navBtn: { borderWidth: 1.5, borderRadius: 10, paddingVertical: 9, paddingHorizontal: 14 },
  navText: { fontWeight: '700', fontSize: 14 },
  disabled: { opacity: 0.4 },
});