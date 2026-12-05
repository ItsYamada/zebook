import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../AuthContext';
import { colors, serif } from '../theme';

const PAGES = {
  favorites: { title: 'Favorites', icon: '❤️', phase: 'Phase 2', needsAccount: true, text: 'Heart the books you love and find them again in one tap, on any device.' },
};

export default function SoonScreen({ kind }) {
  const { me, goRegister } = useAuth();
  const page = PAGES[kind];
  const blocked = page.needsAccount && me.isGuest;

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Text style={styles.pageTitle}>{page.title}</Text>
      <View style={styles.card}>
        <View style={styles.iconBox}><Text style={{ fontSize: 30 }}>{page.icon}</Text></View>
        <Text style={styles.muted}>{page.text}</Text>
        {blocked ? (
          <View style={styles.notice}>
            <Text style={{ color: colors.ink }}>This feature is for registered users.</Text>
            <Pressable style={styles.btn} onPress={goRegister}><Text style={styles.btnText}>Create an account</Text></Pressable>
          </View>
        ) : (
          <View style={styles.pill}><Text style={styles.pillText}>Planned for {page.phase}</Text></View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 14, paddingBottom: 100 },
  pageTitle: { fontFamily: serif, fontWeight: '700', fontSize: 30, color: colors.ink },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 24, alignItems: 'center', gap: 14 },
  iconBox: { width: 64, height: 64, borderRadius: 16, backgroundColor: colors.tealSoft, alignItems: 'center', justifyContent: 'center' },
  muted: { color: colors.inkSoft, fontSize: 15, textAlign: 'center', lineHeight: 21 },
  pill: { backgroundColor: colors.tealSoft, borderRadius: 99, paddingHorizontal: 14, paddingVertical: 5 },
  pillText: { color: colors.tealDark, fontWeight: '700', fontSize: 12 },
  notice: { backgroundColor: colors.warnBg, borderWidth: 1, borderColor: colors.warnLine, borderRadius: 8, padding: 14, gap: 10, alignItems: 'center', alignSelf: 'stretch' },
  btn: { backgroundColor: colors.teal, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 18 },
  btnText: { color: '#fff', fontWeight: '700' },
});
