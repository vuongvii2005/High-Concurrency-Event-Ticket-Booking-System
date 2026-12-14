import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, type EventSummary } from '../api';
import { useSession } from '../session';
import { colors } from '../theme';

export default function Home() {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const { email } = useSession();
  function load() { setLoading(true); api<EventSummary[]>('/events').then(setEvents).catch((cause: Error) => setError(cause.message)).finally(() => setLoading(false)); }
  useEffect(() => { api<EventSummary[]>('/events').then(setEvents).catch((cause: Error) => setError(cause.message)).finally(() => setLoading(false)); }, []);
  return <View style={styles.page}>
    <View style={styles.top}><View><Text style={styles.kicker}>SỰ KIỆN ĐANG MỞ</Text><Text style={styles.title}>Đi đâu tiếp?</Text></View><Pressable onPress={() => router.push(email ? '/bookings' : '/account')}><Text style={styles.link}>{email ? 'Vé của tôi' : 'Đăng nhập'}</Text></Pressable></View>
    {error ? <Text style={styles.error}>{error}</Text> : null}
    {loading ? <ActivityIndicator color={colors.accent} /> : <FlatList data={events} keyExtractor={(item) => item.id} refreshing={loading} onRefresh={load} ListEmptyComponent={<Text style={styles.empty}>Chưa có sự kiện đang mở.</Text>} renderItem={({ item }) => <Pressable style={styles.card} onPress={() => router.push({ pathname: '/events/[id]', params: { id: item.id } })}><Text style={styles.date}>{new Date(item.starts_at).toLocaleDateString('vi-VN', { day: '2-digit', month: 'long', year: 'numeric' })}</Text><Text style={styles.name}>{item.title}</Text><Text style={styles.venue}>{item.venue_name}</Text><Text style={styles.more}>Xem hạng vé  →</Text></Pressable>} />}
  </View>;
}
const styles = StyleSheet.create({ page: { flex: 1, padding: 20 }, top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 28 }, kicker: { color: colors.accent, fontSize: 11, fontWeight: '700', letterSpacing: 1 }, title: { color: colors.ink, fontSize: 30, fontWeight: '700', marginTop: 5 }, link: { color: colors.accent, fontWeight: '700' }, card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 20, marginBottom: 12 }, date: { color: colors.accent, fontWeight: '700', fontSize: 12 }, name: { color: colors.ink, fontWeight: '700', fontSize: 20, marginTop: 12 }, venue: { color: colors.muted, marginTop: 6 }, more: { color: colors.accent, fontWeight: '700', marginTop: 20 }, empty: { color: colors.muted, paddingVertical: 40 }, error: { color: '#a61b35', marginBottom: 12 } });
