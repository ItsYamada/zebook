import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { colors, serif } from '../theme';

const PROMPTS = [
  'Recommend a short classic mystery.',
  'Compare two adventure books.',
  'Something philosophical.',
];

export default function AssistantScreen({ onRead }) {
  const { me, refresh, goRegister } = useAuth();
  const [configured, setConfigured] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const scrollRef = useRef(null);
  const limitReached = me.downloads.used >= me.downloads.limit;

  useEffect(() => {
    api('/assistant/status').then((d) => setConfigured(d.configured)).catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [messages, sending]);

  async function send(text) {
    const message = (text ?? draft).trim();
    if (!message || sending || configured !== true) return;
    const history = [...messages.map(({ role, text: prior }) => ({ role, text: prior })), { role: 'user', text: message }];
    setMessages((list) => [...list, { role: 'user', text: message }]);
    setDraft('');
    setError('');
    setSending(true);
    try {
      const data = await api('/assistant/chat', { method: 'POST', body: { messages: history }, timeout: 70000 });
      setMessages((list) => [...list, { role: 'model', text: data.reply, books: data.books || [], pending: data.pending || null }]);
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
        i === index ? { ...item, books: item.books.map((entry) => (entry.id === book.id ? { ...entry, downloaded: true } : entry)) } : item
      )));
    } catch (err) {
      setError(err.message);
    } finally {
      await refresh();
      setBusyId(null);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Text style={styles.pageTitle}>AI Assistant</Text>
        <Text style={styles.muted}>Ask in plain language. Recommendations come from the catalog, and a book is saved only after you confirm.</Text>

        {configured === false && (
          <View style={styles.notice}><Text style={styles.noticeText}>The assistant is ready to connect. Add GEMINI_API_KEY on the server and restart.</Text></View>
        )}
        {!!error && <View style={styles.alert}><Text style={styles.alertText}>{error}</Text></View>}

        {messages.length === 0 && configured !== false && (
          <View style={styles.prompts}>
            {PROMPTS.map((prompt) => (
              <Pressable key={prompt} style={styles.prompt} onPress={() => send(prompt)} disabled={sending || configured === null}>
                <Text style={styles.promptText}>{prompt}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {messages.map((message, index) => {
          const mine = message.role === 'user';
          return (
            <View key={`${index}-${message.role}`} style={[styles.bubble, mine ? styles.user : styles.bot]}>
              <Text style={{ color: mine ? '#fff' : colors.ink }}>{message.text}</Text>
              {!!message.books?.length && message.books.map((book) => (
                <View key={book.id} style={styles.pick}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pickTitle}>{book.title}</Text>
                    <Text style={styles.pickMeta}>{book.author}{book.year ? ` · ${book.year}` : ''} · {book.genre}</Text>
                  </View>
                  {book.downloaded ? (
                    <Pressable style={styles.read} onPress={() => onRead(book)}><Text style={styles.readText}>Read</Text></Pressable>
                  ) : (
                    <Pressable style={[styles.save, (busyId === book.id || limitReached) && { opacity: 0.55 }]} disabled={busyId === book.id || limitReached} onPress={() => download(index, book)}>
                      <Text style={styles.saveText}>{busyId === book.id ? '…' : limitReached ? 'Limit' : 'Download'}</Text>
                    </Pressable>
                  )}
                </View>
              ))}
              {message.pending && !message.pending.status && (
                me.isGuest ? (
                  <Pressable onPress={goRegister}><Text style={[styles.pickMeta, { marginTop: 8 }]}>Create an account to save books.</Text></Pressable>
                ) : (
                  <View style={styles.actions}>
                    <Pressable style={[styles.save, message.deciding && { opacity: 0.55 }]} disabled={message.deciding} onPress={() => decide(index, message.pending, true)}>
                      <Text style={styles.saveText}>Yes, save it</Text>
                    </Pressable>
                    <Pressable style={styles.no} disabled={message.deciding} onPress={() => decide(index, message.pending, false)}>
                      <Text style={styles.noText}>Not now</Text>
                    </Pressable>
                  </View>
                )
              )}
              {!!message.decision && <Text style={[styles.pickMeta, { marginTop: 8 }]}>{message.decision}</Text>}
            </View>
          );
        })}
        {sending && (
          <View style={[styles.bubble, styles.bot, styles.row]}>
            <ActivityIndicator color={colors.teal} size="small" />
            <Text style={styles.muted}>Looking through the catalog…</Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.form}>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder={configured === false ? 'Waiting for a Gemini API key…' : 'Ask for a book…'}
          placeholderTextColor="#8a93a3"
          editable={configured === true && !sending}
          maxLength={1500}
          onSubmitEditing={() => send()}
          returnKeyType="send"
        />
        <Pressable style={[styles.send, (sending || configured !== true || !draft.trim()) && { opacity: 0.55 }]} disabled={sending || configured !== true || !draft.trim()} onPress={() => send()}>
          <Text style={styles.saveText}>{sending ? '…' : 'Send'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 10, paddingBottom: 16 },
  pageTitle: { fontFamily: serif, fontWeight: '700', fontSize: 30, color: colors.ink },
  muted: { color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
  notice: { backgroundColor: colors.warnBg, borderWidth: 1, borderColor: colors.warnLine, borderRadius: 8, padding: 12 },
  noticeText: { color: colors.ink, fontSize: 14 },
  alert: { backgroundColor: colors.dangerBg, borderRadius: 8, padding: 12 },
  alertText: { color: colors.danger },
  prompts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  prompt: { borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7 },
  promptText: { color: colors.ink, fontSize: 13 },
  bubble: { maxWidth: '88%', padding: 12, borderRadius: 14, gap: 8 },
  user: { alignSelf: 'flex-end', backgroundColor: colors.teal, borderBottomRightRadius: 4 },
  bot: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderBottomLeftRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'center' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.paper, borderRadius: 10, padding: 8 },
  pickTitle: { color: colors.ink, fontWeight: '700', fontSize: 14 },
  pickMeta: { color: colors.inkSoft, fontSize: 12 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  save: { backgroundColor: colors.teal, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12 },
  saveText: { color: '#fff', fontWeight: '700' },
  no: { borderWidth: 2, borderColor: colors.line, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  noText: { color: colors.ink, fontWeight: '700' },
  read: { borderWidth: 2, borderColor: colors.teal, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  readText: { color: colors.tealDark, fontWeight: '700' },
  form: { flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.surface },
  input: { flex: 1, backgroundColor: colors.paper, borderWidth: 1.5, borderColor: colors.line, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, color: colors.ink, fontSize: 16 },
  send: { backgroundColor: colors.teal, borderRadius: 8, paddingHorizontal: 16, justifyContent: 'center' },
});
