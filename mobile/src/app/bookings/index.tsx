import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';

type BookingSummary = { id: string; status: string; total_amount: string; created_at: string };
export default function MyBookings() {
  const { token } = useSession();
  const [bookings, setBookings] = useState<BookingSummary[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  function load() { if (!token) return; setLoading(true); api<BookingSummary[]>('/bookings', 'GET', undefined, token).then(setBookings).catch((cause: Error) => setError(cause.message)).finally(() => setLoading(false)); }
  useEffect(() => { if (token) api<BookingSummary[]>('/bookings', 'GET', undefined, token).then(setBookings).catch((cause: Error) => setError(cause.message)); }, [token]);
  if (!token) return <View style={styles.page}><Text style={styles.title}>Vé của tôi</Text><Text style={styles.muted}>Đăng nhập để xem các đơn đặt vé.</Text><Pressable style={styles.button} onPress={() => router.push('/account')}><Text style={styles.buttonText}>Đăng nhập</Text></Pressable></View>;
  return <View style={styles.page}><Text style={styles.title}>Vé của tôi</Text>{error ? <Text style={styles.error}>{error}</Text> : null}<FlatList data={bookings} keyExtractor={(item) => item.id} refreshing={loading} onRefresh={load} ListEmptyComponent={<Text style={styles.muted}>Chưa có đơn đặt vé.</Text>} renderItem={({ item }) => <Pressable style={styles.card} onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: item.id } })}><Text style={styles.name}>Đơn {item.id.slice(0, 8)}</Text><Text style={styles.muted}>{new Date(item.created_at).toLocaleString('vi-VN')} · {item.status}</Text><Text style={styles.price}>{Number(item.total_amount).toLocaleString('vi-VN')} ₫</Text></Pressable>} /></View>;
}
const styles = StyleSheet.create({ page: { flex: 1, padding: 20, backgroundColor: colors.background }, title: { fontSize: 28, fontWeight: '700', color: colors.ink, marginBottom: 18 }, muted: { color: colors.muted }, card: { padding: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 10, marginBottom: 10 }, name: { color: colors.ink, fontWeight: '700' }, price: { color: colors.accent, fontWeight: '700', marginTop: 10 }, button: { backgroundColor: colors.accent, padding: 15, borderRadius: 8, marginTop: 20, alignItems: 'center' }, buttonText: { color: '#fff', fontWeight: '700' }, error: { color: '#a61b35', marginBottom: 12 } });
