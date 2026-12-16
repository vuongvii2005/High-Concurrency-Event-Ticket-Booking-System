import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TicketPass } from '../../TicketPass';
import { showTime } from '../../wallet';
import { api, bookingLabels, type Booking } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';

export default function BookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  if (!token)
    return (
      <View style={styles.page}>
        <Text>Vui lòng đăng nhập.</Text>
        <Pressable onPress={() => router.push('/account')}>
          <Text style={styles.link}>Đăng nhập</Text>
        </Pressable>
      </View>
    );
  return <BookingDetail key={id} id={id} token={token} />;
}

function BookingDetail({ id, token }: { id: string; token: string }) {
  const path = '/bookings/' + id;
  const [booking, setBooking] = useState<Booking | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const latest = useRef(0);

  const load = useCallback(
    async (afterActionError = false) => {
      const request = ++latest.current;
      try {
        const data = await api<Booking>(path, 'GET', undefined, token);
        if (request !== latest.current) return;
        if (!afterActionError || data.status !== 'held' || !secondsLeft(data)) setError('');
        setRemaining(secondsLeft(data));
        setBooking(data);
      } catch (cause) {
        if (request === latest.current) setError((cause as Error).message);
      }
    },
    [path, token],
  );

  const watching =
    booking?.status === 'confirmed' &&
    booking.tickets.some((t) => t.status === 'valid') &&
    Date.parse(booking.server_time) < Date.parse(booking.ends_at);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let timer: ReturnType<typeof setTimeout>;
      let generation = 0;
      function refresh() {
        const run = ++generation;
        clearTimeout(timer);
        if (AppState.currentState === 'background') return;
        void load().finally(() => {
          if (active && generation === run) timer = setTimeout(refresh, watching ? 5000 : 30000);
        });
      }
      refresh();
      const sub = AppState.addEventListener('change', refresh);
      return () => {
        active = false;
        sub.remove();
        clearTimeout(timer);
        latest.current++;
      };
    }, [load, watching]),
  );

  useEffect(() => {
    if (booking?.status !== 'held' || !secondsLeft(booking)) return;
    const end = Date.now() + Date.parse(booking.expires_at) - Date.parse(booking.server_time);
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) {
        clearInterval(timer);
        void load();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [booking, load]);

  async function update(action: 'pay-simulated' | 'cancel') {
    if (busy || remaining <= 0) return;
    latest.current++;
    setBusy(true);
    setError('');
    try {
      const updated = await api<Booking>(path + '/' + action, 'POST', undefined, token);
      latest.current++;
      setBooking(updated);
    } catch (cause) {
      setError((cause as Error).message);
      await load(true);
    } finally {
      setConfirmCancel(false);
      setBusy(false);
    }
  }

  const refresh = (
    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void load()}>
      <Text style={styles.link}>Cập nhật đơn</Text>
    </Pressable>
  );
  if (!booking)
    return (
      <View style={styles.page}>
        {error ? (
          <>
            <Text style={styles.error}>{error}</Text>
            {refresh}
          </>
        ) : (
          <ActivityIndicator color={colors.accent} />
        )}
      </View>
    );

  const status = booking.status === 'held' && !remaining && !busy ? 'expired' : booking.status;
  const pad = (value: number) => String(value).padStart(2, '0');
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.kicker}>Đơn #{booking.id.slice(0, 8)}</Text>
      <Text accessibilityRole="header" style={styles.title}>
        {booking.title}
      </Text>
      <Text style={styles.meta}>
        {showTime(booking.starts_at)} · {booking.venue_name}
      </Text>
      <Text accessibilityLiveRegion="polite" style={styles.state}>
        {booking.event_status === 'cancelled' ? 'Sự kiện đã hủy' : bookingLabels[status]}
      </Text>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {status === 'confirmed' && booking.event_status !== 'cancelled' && <TicketPass tickets={booking.tickets} />}
      {booking.notice && (
        <View style={styles.notice}>
          <Text style={styles.kicker}>Thông báo từ ban tổ chức</Text>
          <Text style={styles.meta}>{booking.notice}</Text>
        </View>
      )}
      {booking.refunded && (
        <Text style={styles.note}>
          Đã hoàn tiền giả lập. Vé không còn hiệu lực và không có giao dịch tiền thật.
        </Text>
      )}
      {booking.items.map((item) => (
        <View key={item.ticket_type_name} style={styles.row}>
          <Text style={styles.label}>
            {item.ticket_type_name} × {item.quantity}
          </Text>
          <Text>{Number(item.unit_price).toLocaleString('vi-VN')} ₫/vé</Text>
        </View>
      ))}
      <View style={styles.total}>
        <Text>Tổng tiền</Text>
        <Text style={styles.amount}>{Number(booking.total_amount).toLocaleString('vi-VN')} ₫</Text>
      </View>
      {status === 'held' && (
        <>
          <View style={styles.hold}>
            <Text style={styles.label}>Thời gian giữ vé còn lại</Text>
            <Text style={styles.timer}>
              {pad(Math.floor(remaining / 60))}:{pad(remaining % 60)}
            </Text>
          </View>
          <Text style={styles.note}>
            {confirmCancel
              ? 'Hủy giữ chỗ sẽ trả toàn bộ vé của đơn cho người khác. Bạn muốn tiếp tục?'
              : 'Thanh toán giả lập — không thu tiền thật.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.button}
            disabled={busy || !remaining}
            onPress={() => void update(confirmCancel ? 'cancel' : 'pay-simulated')}
          >
            <Text style={styles.buttonText}>
              {busy ? 'Đang xử lý…' : confirmCancel ? 'Xác nhận hủy giữ chỗ' : 'Xác nhận thanh toán giả lập'}
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => setConfirmCancel(!confirmCancel)}>
            <Text style={styles.link}>{confirmCancel ? 'Tiếp tục giữ vé' : 'Hủy giữ chỗ'}</Text>
          </Pressable>
        </>
      )}
      {(status === 'cancelled' || status === 'expired') && (
        <Pressable accessibilityRole="button" onPress={() => router.replace('/')}>
          <Text style={styles.link}>Tìm sự kiện khác</Text>
        </Pressable>
      )}
      {status === 'expired' && (
        <Text style={styles.note}>Đã hết thời gian giữ vé. Vui lòng đặt lại nếu sự kiện còn vé.</Text>
      )}
      {status === 'confirmed' && (
        <Text style={styles.note}>Đã thanh toán giả lập. Mỗi mã QR chỉ dùng một lần tại cửa.</Text>
      )}
      {refresh}
    </ScrollView>
  );
}

function secondsLeft(booking: Booking) {
  return Math.max(0, Math.ceil((Date.parse(booking.expires_at) - Date.parse(booking.server_time)) / 1000));
}

const styles = StyleSheet.create({
  notice: { backgroundColor: colors.pale, padding: 14, borderRadius: 8, marginBottom: 14 },
  meta: { color: colors.muted, marginTop: 8, lineHeight: 20 },
  hold: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    padding: 14,
    backgroundColor: colors.pale,
    marginBottom: 12,
    borderRadius: 8,
  },
  timer: { fontVariant: ['tabular-nums'], fontSize: 22, fontWeight: '700', color: colors.accent },
  page: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    padding: 18,
    backgroundColor: colors.background,
  },
  kicker: { color: colors.accent, fontSize: 13, fontWeight: '700', letterSpacing: 0.3 },
  title: { color: colors.ink, fontSize: 24, fontWeight: '700', marginTop: 8 },
  state: { color: colors.accent, fontWeight: '700', marginTop: 8, marginBottom: 14 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  label: { color: colors.muted, flexShrink: 1 },
  total: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 20 },
  amount: { color: colors.ink, fontWeight: '700', fontSize: 18 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  button: { backgroundColor: colors.accent, borderRadius: 8, padding: 16, alignItems: 'center', marginTop: 18 },
  buttonText: { color: '#fff', fontWeight: '700' },
  error: { color: colors.error, marginBottom: 14 },
  link: { color: colors.accent, paddingVertical: 16, fontWeight: '600' },
});
