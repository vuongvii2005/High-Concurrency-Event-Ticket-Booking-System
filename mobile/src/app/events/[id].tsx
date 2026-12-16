import { useCallback, useRef, useState } from 'react';
import * as Crypto from 'expo-crypto';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, type Booking, type EventDetail } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const attempt = useRef<{ selection: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let timer: ReturnType<typeof setTimeout>;
      async function fetchEvent() {
        try {
          const data = await api<EventDetail>(`/events/${id}`);
          if (!active) return;
          setEvent(data);
          const now = Date.parse(data.server_time);
          const times = [data.starts_at, ...data.ticketTypes.flatMap((t) => [t.sale_starts_at, t.sale_ends_at])];
          const next = Math.min(30_000, ...times.map((t) => Date.parse(t) - now).filter((ms) => ms > 0));
          timer = setTimeout(() => void fetchEvent(), next + 100);
        } catch (cause) {
          if (active) setError((cause as Error).message);
        }
      }
      void fetchEvent();
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }, [id]),
  );
  async function reserve() {
    if (busy) return;
    if (!token) {
      router.push('/account');
      return;
    }
    const items = Object.entries(quantities)
      .filter(([, quantity]) => quantity > 0)
      .map(([ticketTypeId, quantity]) => ({ ticketTypeId, quantity }));
    if (!items.length) {
      setError('Chọn ít nhất một vé.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const selection = JSON.stringify({ id, items });
      if (attempt.current?.selection !== selection) {
        attempt.current = { selection, key: Crypto.randomUUID() };
      }
      const booking = await api<Booking>(
        '/bookings',
        'POST',
        { eventId: id, idempotencyKey: attempt.current.key, items },
        token,
      );
      attempt.current = null;
      setQuantities({});
      router.push({ pathname: '/bookings/[id]', params: { id: booking.id } });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!event)
    return (
      <View style={styles.page}>
        {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.accent} />}
      </View>
    );
  const now = Date.parse(event.server_time);
  const started = Date.parse(event.starts_at) <= now;
  const saleOpen = (t: EventDetail['ticketTypes'][number]) =>
    !started && !event.sales_paused && Date.parse(t.sale_starts_at) <= now && Date.parse(t.sale_ends_at) > now;
  const invalid = event.ticketTypes.some((t) => (quantities[t.id] ?? 0) > (saleOpen(t) ? t.available : 0));
  const total = event.ticketTypes.reduce((sum, t) => sum + Number(t.price) * (quantities[t.id] ?? 0), 0);
  const count = Object.values(quantities).reduce((sum, quantity) => sum + quantity, 0);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.kicker}>SỰ KIỆN</Text>
      <Text style={styles.title}>{event.title}</Text>
      <Text style={styles.meta}>
        {event.venue_name} · {new Date(event.starts_at).toLocaleString('vi-VN')}
      </Text>
      {event.description ? <Text style={styles.description}>{event.description}</Text> : null}
      {event.updates.length > 0 && (
        <View style={styles.notice}>
          <Text style={styles.kicker}>Thông báo từ ban tổ chức</Text>
          <Text style={styles.description}>{event.updates[0].message}</Text>
          <Text style={styles.muted}>{new Date(event.updates[0].created_at).toLocaleString('vi-VN')}</Text>
        </View>
      )}
      <Text style={styles.heading}>
        {started ? 'Sự kiện đã bắt đầu' : event.sales_paused ? 'Tạm dừng bán vé' : 'Chọn hạng vé'}
      </Text>
      {event.sales_paused && !started && (
        <Text style={styles.description}>
          Đơn đang giữ vẫn có thể thanh toán trong mục Vé của tôi cho đến khi hết hạn.
        </Text>
      )}
      {event.ticketTypes.map((type) => {
        const quantity = quantities[type.id] ?? 0;
        const onSale = saleOpen(type);
        return (
          <View key={type.id} style={styles.card}>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{type.name}</Text>
                <Text style={styles.muted}>{type.available} vé còn lại</Text>
              </View>
              <Text style={styles.price}>{Number(type.price).toLocaleString('vi-VN')} ₫</Text>
            </View>
            {(onSale || quantity > 0) && (
              <View style={styles.controls}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={'Giảm vé ' + type.name}
                  disabled={busy || quantity === 0}
                  style={styles.step}
                  onPress={() => setQuantities({ ...quantities, [type.id]: quantity - 1 })}
                >
                  <Text>−</Text>
                </Pressable>
                <Text>{quantity}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={'Thêm vé ' + type.name}
                  disabled={busy || !onSale || quantity >= Math.min(10, type.available)}
                  style={styles.step}
                  onPress={() => setQuantities({ ...quantities, [type.id]: quantity + 1 })}
                >
                  <Text>+</Text>
                </Pressable>
              </View>
            )}
            {!onSale && !event.sales_paused && !started && (
              <Text style={styles.muted}>
                {Date.parse(type.sale_starts_at) > now
                  ? 'Mở bán ' + new Date(type.sale_starts_at).toLocaleString('vi-VN')
                  : 'Đã đóng bán'}
              </Text>
            )}
          </View>
        );
      })}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {invalid && (
        <Text style={styles.error}>
          Số vé đã chọn không còn khả dụng. Hãy giảm số lượng hoặc chọn hạng vé khác.
        </Text>
      )}
      {count > 0 && (
        <View style={styles.total}>
          <Text style={styles.name}>{count} vé</Text>
          <Text style={styles.price}>{total.toLocaleString('vi-VN')} ₫</Text>
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        disabled={busy || event.sales_paused || started || !count || invalid}
        style={[styles.button, (event.sales_paused || started || !count || invalid) && styles.disabled]}
        onPress={() => void reserve()}
      >
        <Text style={styles.buttonText}>
          {busy ? 'Đang giữ vé…' : started ? 'Đã đóng bán' : event.sales_paused ? 'Tạm dừng bán' : 'Giữ vé'}
        </Text>
      </Pressable>
      <Text style={styles.note}>Thanh toán giả lập — không thu tiền thật.</Text>
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  notice: { backgroundColor: colors.pale, padding: 14, borderRadius: 8, marginTop: 12 },
  total: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 24 },
  disabled: { backgroundColor: colors.muted },
  page: { flexGrow: 1, padding: 20, backgroundColor: colors.background },
  kicker: { color: colors.accent, fontWeight: '700', fontSize: 11, letterSpacing: 1 },
  title: { color: colors.ink, fontSize: 29, fontWeight: '700', marginTop: 8 },
  meta: { color: colors.muted, marginTop: 10 },
  description: { color: colors.ink, lineHeight: 22, marginVertical: 14 },
  heading: { color: colors.ink, fontSize: 18, fontWeight: '700', marginTop: 30, marginBottom: 12 },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    padding: 16,
    marginBottom: 10,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  name: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 12, marginTop: 4 },
  price: { color: colors.ink, fontWeight: '700' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 16 },
  step: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: { backgroundColor: colors.accent, borderRadius: 8, padding: 16, alignItems: 'center', marginTop: 16 },
  buttonText: { color: '#fff', fontWeight: '700' },
  note: { color: colors.muted, fontSize: 12, marginTop: 12, textAlign: 'center' },
  error: { color: '#a61b35', marginVertical: 12 },
});
