import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, bookingLabels, type BookingSummary } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';

export default function MyBookings() {
  const { token } = useSession();
  const [bookings, setBookings] = useState<BookingSummary[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);
  const load = useCallback(async () => {
    if (!token) return;
    const request = ++latest.current;
    setLoading(true);
    try {
      const data = await api<BookingSummary[]>('/bookings', 'GET', undefined, token);
      if (request !== latest.current) return;
      setBookings(data);
      setError('');
    } catch (cause) {
      if (request === latest.current) setError((cause as Error).message);
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [token]);
  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        latest.current++;
      };
    }, [load]),
  );
  if (!token)
    return (
      <View style={styles.page}>
        <Text style={styles.title}>Vé của tôi</Text>
        <Text style={styles.muted}>Đăng nhập để xem các đơn đặt vé.</Text>
        <Pressable style={styles.button} onPress={() => router.push('/account')}>
          <Text style={styles.buttonText}>Đăng nhập</Text>
        </Pressable>
      </View>
    );
  return (
    <View style={styles.page}>
      <Text style={styles.title}>Vé của tôi</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FlatList
        data={bookings}
        keyExtractor={(item) => item.id}
        refreshing={loading}
        onRefresh={() => void load()}
        ListEmptyComponent={<Text style={styles.muted}>{loading ? 'Đang tải…' : 'Chưa có đơn đặt vé.'}</Text>}
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: item.id } })}
          >
            <Text style={styles.name}>{item.title}</Text>
            <Text style={styles.muted}>Đơn #{item.id.slice(0, 8)}</Text>
            <Text style={styles.muted}>
              {new Date(item.created_at).toLocaleString('vi-VN')} ·{' '}
              {item.event_status === 'cancelled' ? 'Sự kiện đã hủy' : bookingLabels[item.status]}
            </Text>
            {item.notice && (
              <Text numberOfLines={2} style={styles.notice}>
                {item.notice}
              </Text>
            )}
            <Text style={styles.price}>{Number(item.total_amount).toLocaleString('vi-VN')} ₫</Text>
          </Pressable>
        )}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  notice: { marginTop: 10, color: colors.ink, lineHeight: 20 },
  page: { flex: 1, padding: 20, backgroundColor: colors.background },
  title: { fontSize: 28, fontWeight: '700', color: colors.ink, marginBottom: 18 },
  muted: { color: colors.muted },
  card: {
    padding: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    marginBottom: 10,
  },
  name: { color: colors.ink, fontWeight: '700' },
  price: { color: colors.accent, fontWeight: '700', marginTop: 10 },
  button: { backgroundColor: colors.accent, padding: 15, borderRadius: 8, marginTop: 20, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '700' },
  error: { color: '#a61b35', marginBottom: 12 },
});
