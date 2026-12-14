import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, type Booking } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';

export default function BookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (id && token) api<Booking>(`/bookings/${id}`, 'GET', undefined, token).then(setBooking).catch((cause: Error) => setError(cause.message)); }, [id, token]);
  async function pay() { if (!token) return; setBusy(true); setError(''); try { setBooking(await api<Booking>(`/bookings/${id}/pay-simulated`, 'POST', undefined, token)); } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); } }
  if (!token) return <View style={styles.page}><Text>Vui lòng đăng nhập.</Text><Pressable onPress={() => router.push('/account')}><Text style={styles.link}>Đăng nhập</Text></Pressable></View>;
  if (!booking) return <View style={styles.page}>{error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.accent} />}</View>;
  return <ScrollView contentContainerStyle={styles.page}><Text style={styles.kicker}>ĐƠN ĐẶT VÉ</Text><Text style={styles.title}>#{booking.id.slice(0, 8)}</Text><Text style={styles.state}>{booking.status === 'confirmed' ? 'Đã xác nhận' : booking.status === 'held' ? 'Đang giữ vé' : 'Đã hết hạn'}</Text>{booking.items.map((item) => <View key={item.ticket_type_name} style={styles.row}><Text style={styles.label}>{item.ticket_type_name} × {item.quantity}</Text><Text>{Number(item.unit_price).toLocaleString('vi-VN')} ₫/vé</Text></View>)}<View style={styles.total}><Text>Tổng tiền</Text><Text style={styles.amount}>{Number(booking.total_amount).toLocaleString('vi-VN')} ₫</Text></View>{booking.status === 'held' ? <><Text style={styles.note}>Giữ đến {new Date(booking.expires_at).toLocaleTimeString('vi-VN')}. Thanh toán bên dưới là giả lập, không thu tiền thật.</Text><Pressable style={styles.button} disabled={busy} onPress={() => void pay()}><Text style={styles.buttonText}>{busy ? 'Đang xử lý…' : 'Xác nhận thanh toán giả lập'}</Text></Pressable></> : null}{booking.tickets.map((ticket) => <View key={ticket.code} style={styles.ticket}><Text style={styles.label}>Mã vé</Text><Text selectable style={styles.code}>{ticket.code}</Text></View>)}{error ? <Text style={styles.error}>{error}</Text> : null}</ScrollView>;
}
const styles = StyleSheet.create({ page: { flexGrow: 1, padding: 20, backgroundColor: colors.background }, kicker: { color: colors.accent, fontSize: 11, fontWeight: '700', letterSpacing: 1 }, title: { color: colors.ink, fontSize: 28, fontWeight: '700', marginTop: 8 }, state: { color: colors.accent, fontWeight: '700', marginTop: 8, marginBottom: 24 }, row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: colors.line }, label: { color: colors.muted }, total: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 20 }, amount: { color: colors.ink, fontWeight: '700', fontSize: 18 }, note: { color: colors.muted, fontSize: 12, lineHeight: 18 }, button: { backgroundColor: colors.accent, borderRadius: 8, padding: 16, alignItems: 'center', marginTop: 18 }, buttonText: { color: '#fff', fontWeight: '700' }, ticket: { marginTop: 16, padding: 16, borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: colors.surface }, code: { color: colors.ink, fontFamily: 'monospace', marginTop: 6 }, error: { color: '#a61b35', marginTop: 14 }, link: { color: colors.accent, marginTop: 12 } });
