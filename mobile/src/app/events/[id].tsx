import { useCallback, useRef, useState } from 'react';
import * as Crypto from 'expo-crypto';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { showTime } from '../../wallet';
import { api, ConnectionError, type Booking, type EventDetail } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token, email } = useSession();
  const { height, fontScale } = useWindowDimensions();
  const inline = height < 540 || fontScale > 1.35;
  const reload = useRef<() => void>(() => {});
  const [loadError, setLoadError] = useState('');
  const [pendingFor, setPendingFor] = useState<string | null>(null);
  const uncertain = !!email && email === pendingFor;
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const attempt = useRef<{ selection: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let latest = 0;
      let timer: ReturnType<typeof setTimeout>;
      async function fetchEvent() {
        const request = ++latest;
        clearTimeout(timer);
        setLoadError('');
        try {
          const data = await api<EventDetail>(`/events/${id}`);
          if (request !== latest) return;
          setEvent(data);
          const now = Date.parse(data.server_time);
          const times = [data.starts_at, ...data.ticketTypes.flatMap((t) => [t.sale_starts_at, t.sale_ends_at])];
          const next = Math.min(30_000, ...times.map((t) => Date.parse(t) - now).filter((ms) => ms > 0));
          timer = setTimeout(() => void fetchEvent(), next + 100);
        } catch (cause) {
          if (request === latest) setLoadError((cause as Error).message);
        }
      }
      reload.current = () => void fetchEvent();
      void fetchEvent();
      return () => {
        reload.current = () => {};
        latest++;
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
      const selection = JSON.stringify({ id, email, items });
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
      setPendingFor(null);
      setQuantities({});
      router.push({ pathname: '/bookings/[id]', params: { id: booking.id } });
    } catch (cause) {
      const lost = cause instanceof ConnectionError;
      setPendingFor(lost ? email : null);
      if (!lost) setError((cause as Error).message);
      reload.current();
    } finally {
      setBusy(false);
    }
  }
  const retryLoad = loadError ? (
    <View>
      <Text accessibilityRole="alert" style={styles.error}>
        {loadError}
      </Text>
      <Pressable accessibilityRole="button" onPress={() => reload.current()}>
        <Text style={styles.link}>Tải lại sự kiện</Text>
      </Pressable>
    </View>
  ) : null;
  if (!event) return <View style={styles.page}>{retryLoad ?? <ActivityIndicator color={colors.accent} />}</View>;
  const now = Date.parse(event.server_time);
  const started = Date.parse(event.starts_at) <= now;
  const saleOpen = (t: EventDetail['ticketTypes'][number]) =>
    !started && !event.sales_paused && Date.parse(t.sale_starts_at) <= now && Date.parse(t.sale_ends_at) > now;
  const invalid = event.ticketTypes.some((t) => (quantities[t.id] ?? 0) > (saleOpen(t) ? t.available : 0));
  const total = event.ticketTypes.reduce((sum, t) => sum + Number(t.price) * (quantities[t.id] ?? 0), 0);
  const count = Object.values(quantities).reduce((sum, quantity) => sum + quantity, 0);
  const tooMany = Object.values(quantities).filter((value) => value > 0).length > 10;
  const limit = tooMany
    ? 'Mỗi đơn tối đa 10 hạng vé.'
    : total > 9999999999
      ? 'Tổng tiền vượt giới hạn. Hãy giảm số vé.'
      : '';
  const disabled = busy || (!uncertain && (event.sales_paused || started || !count || invalid || !!limit));
  let action = !token && count ? 'Đăng nhập để giữ vé' : 'Giữ vé';
  if (started) action = 'Đã đóng bán';
  else if (event.sales_paused) action = 'Tạm dừng bán';
  if (uncertain) action = 'Thử lại';
  if (busy) action = 'Đang giữ vé…';
  const footer = (
    <View style={styles.checkout}>
      {uncertain && (
        <>
          <Text accessibilityRole="alert" style={styles.error}>
            Chưa nhận được kết quả. Thử lại cùng yêu cầu để tránh giữ vé hai lần.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => router.push('/bookings')}>
            <Text style={styles.link}>Kiểm tra Vé của tôi</Text>
          </Pressable>
        </>
      )}
      {error || limit ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error || limit}
        </Text>
      ) : null}
      {!uncertain && invalid && (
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
        disabled={disabled}
        style={[styles.button, disabled && styles.disabled]}
        onPress={() => void reserve()}
      >
        <Text style={styles.buttonText}>{action}</Text>
      </Pressable>
      <Text style={styles.note}>Thanh toán giả lập, không thu tiền thật.</Text>
    </View>
  );
  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.page}>
        {retryLoad}
        <Text accessibilityRole="header" style={styles.title}>
          {event.title}
        </Text>
        <Text style={styles.meta}>
          {showTime(event.starts_at)} · {event.venue_name}
        </Text>
        {event.description ? <Text style={styles.description}>{event.description}</Text> : null}
        {event.updates.length > 0 && (
          <View style={styles.notice}>
            <Text style={styles.name}>Thông báo từ ban tổ chức</Text>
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
          const minusDisabled = busy || uncertain || quantity === 0;
          const plusDisabled = busy || uncertain || !onSale || quantity >= Math.min(10, type.available);
          return (
            <View key={type.id} style={styles.card}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{type.name}</Text>
                  <Text style={styles.muted}>{type.available} vé còn lại</Text>
                </View>
                <Text style={styles.price}>
                  {Number(type.price) === 0 ? 'Miễn phí' : Number(type.price).toLocaleString('vi-VN') + ' ₫'}
                </Text>
              </View>
              {(onSale || quantity > 0) && (
                <View style={styles.controls}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Giảm vé ' + type.name}
                    disabled={minusDisabled}
                    style={[styles.step, minusDisabled && styles.inactive]}
                    onPress={() => {
                      setError('');
                      setQuantities({ ...quantities, [type.id]: quantity - 1 });
                    }}
                  >
                    <Text style={styles.sign}>−</Text>
                  </Pressable>
                  <Text accessibilityLiveRegion="polite" style={styles.name}>
                    {quantity}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Thêm vé ' + type.name}
                    disabled={plusDisabled}
                    style={[styles.step, plusDisabled && styles.inactive]}
                    onPress={() => {
                      setError('');
                      setQuantities({ ...quantities, [type.id]: quantity + 1 });
                    }}
                  >
                    <Text style={styles.sign}>+</Text>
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
        {inline && footer}
      </ScrollView>
      {!inline && footer}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, width: '100%', alignSelf: 'center', maxWidth: 680 },
  link: { color: colors.accent, fontWeight: '600', paddingVertical: 12 },
  checkout: { padding: 16, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  notice: { backgroundColor: colors.pale, padding: 14, borderRadius: 8, marginTop: 12 },
  total: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  disabled: { backgroundColor: colors.muted },
  page: { flexGrow: 1, padding: 20, backgroundColor: colors.background },
  title: { color: colors.ink, fontSize: 25, fontWeight: '700', marginTop: 8 },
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
  muted: { color: colors.muted, fontSize: 13, marginTop: 4 },
  price: { color: colors.ink, fontWeight: '700', fontSize: 16, flexShrink: 1 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 16 },
  inactive: { opacity: 0.4 },
  sign: { fontSize: 21, color: colors.ink },
  step: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderColor: colors.control,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: { backgroundColor: colors.accent, borderRadius: 8, padding: 16, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '700' },
  note: { color: colors.muted, fontSize: 13, marginTop: 12, textAlign: 'center' },
  error: { color: '#a61b35', marginVertical: 12 },
});
