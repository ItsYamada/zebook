import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/AuthContext';
import AuthScreen from './src/screens/AuthScreen';
import DiscoverScreen from './src/screens/DiscoverScreen';
import AssistantScreen from './src/screens/AssistantScreen';
import LibraryScreen from './src/screens/LibraryScreen';
import ReaderScreen from './src/screens/ReaderScreen';
import BookScreen from './src/screens/BookScreen';
import AccountScreen from './src/screens/AccountScreen';
import Logo from './src/components/Logo';
import Meter from './src/components/Meter';
import { ThemeProvider, useTheme } from './src/theme';

const TABS = [
  { key: 'discover', label: 'Discover', icon: '⌕' },
  { key: 'library', label: 'My Library', icon: '▤' },
  { key: 'favorites', label: 'Favorites', icon: '♡' },
  { key: 'assistant', label: 'Assistant', icon: '✦' },
  { key: 'account', label: 'Account', icon: '○' },
];

function Main() {
  const insets = useSafeAreaInsets();
  const { me } = useAuth();
  const { colors, isDark, toggleTheme } = useTheme();
  const [tab, setTab] = useState('discover');
  const [reading, setReading] = useState(null);
  const [detailId, setDetailId] = useState(null);

  return (
    <View style={{ flex: 1, backgroundColor: colors.paper }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={[styles.topbar, { paddingTop: insets.top + 8, backgroundColor: colors.surface, borderBottomColor: colors.line }]}>
        <Logo size={26} dark={isDark} />
        <View style={styles.topRight}>
          <Pressable
            onPress={toggleTheme}
            style={[styles.themeBtn, { backgroundColor: colors.paper, borderColor: colors.line }]}
            accessibilityLabel={`Switch to ${isDark ? 'light' : 'dark'} mode`}
          >
            <Text style={{ color: colors.ink, fontSize: 15 }}>{isDark ? '☀' : '☾'}</Text>
          </Pressable>
          <Meter used={me.downloads.used} limit={me.downloads.limit} />
        </View>
      </View>

      {me.isGuest && (
        <View style={[styles.banner, { backgroundColor: colors.warnBg, borderBottomColor: colors.warnLine }]}>
          <Text style={[styles.bannerText, { color: colors.ink }]}>
            Browsing as a guest: {me.downloads.limit} downloads per session. Create an account for 10 downloads, My Library and favorites.
          </Text>
        </View>
      )}

      <View style={{ flex: 1 }}>
        {tab === 'discover' && <DiscoverScreen onRead={setReading} onOpen={(book) => setDetailId(book.id)} />}
        {tab === 'library' && <LibraryScreen onRead={setReading} />}
        {tab === 'favorites' && <LibraryScreen favoritesOnly onRead={setReading} />}
        {tab === 'assistant' && <AssistantScreen onRead={setReading} />}
        {tab === 'account' && <AccountScreen />}
      </View>

      {detailId && (
        <BookScreen
          bookId={detailId}
          onClose={() => setDetailId(null)}
          onRead={(book) => { setDetailId(null); setReading(book); }}
        />
      )}
      {reading && <ReaderScreen book={reading} onClose={() => setReading(null)} />}

      <View style={[styles.tabbar, { paddingBottom: insets.bottom + 6, backgroundColor: colors.surface, borderTopColor: colors.line }]}>
        {TABS.map((t) => {
          const on = tab === t.key;
          return (
            <Pressable key={t.key} style={styles.tab} onPress={() => setTab(t.key)} accessibilityRole="button" accessibilityLabel={t.label}>
              <Text style={[styles.tabIcon, { color: on ? colors.teal : colors.inkSoft, opacity: on ? 1 : 0.7 }]}>{t.icon}</Text>
              <Text style={[styles.tabLabel, { color: on ? colors.teal : colors.inkSoft, fontWeight: on ? '700' : '500' }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Root() {
  const { me, loading } = useAuth();
  const { colors } = useTheme();
  if (loading) {
    return (
      <View style={[styles.splash, { backgroundColor: '#221e1a' }]}>
        <StatusBar style="light" />
        <Logo size={48} dark />
        <ActivityIndicator color={colors.brass} style={{ marginTop: 18 }} />
      </View>
    );
  }
  if (!me) return (<><StatusBar style="light" /><AuthScreen /></>);
  return <Main />;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <Root />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  themeBtn: { width: 34, height: 34, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  banner: { borderBottomWidth: 1, paddingHorizontal: 16, paddingVertical: 8 },
  bannerText: { fontSize: 12 },
  tabbar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 4 },
  tabIcon: { fontSize: 19 },
  tabLabel: { fontSize: 10.5 },
});
