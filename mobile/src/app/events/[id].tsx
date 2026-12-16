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
  useFocusEffect(useCallback(() => {
    let active = true;
    api<EventDetail>(`/events/${id}`)
      .then(data => { if (active) { setError(''); setEvent(data); } })
      .catch((cause: Error) => { if (active) setError(cause.message); });
    return () => { active = false };
  }, [id]));
  async function reserve() {
    if (busy) return;
    if (!token) { router.push('/account'); return; }
    const items = Object.entries(quantities).filter(([, quantity]) => quantity > 0).map(([ticketTypeId, quantity]) => ({ ticketTypeId, quantity }));
    if (!items.length) { setError('Chọn ít nhất một vé.'); return; }
    setBusy(true); setError('');
    try {
      const selection = JSON.stringify({ id, items });
      if (attempt.current?.selection !== selection) {
        attempt.current = { selection, key: Crypto.randomUUID() };
      }
      const booking = await api<Booking>('/bookings', 'POST', { eventId: id, idempotencyKey: attempt.current.key, items }, token);
      attempt.current = null;
      setQuantities({});
      router.push({ pathname: '/bookings/[id]', params: { id: booking.id } });
    } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
  }
  if (!event) return <View style={styles.page}>{error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.accent} />}</View>;
  return <ScrollView contentContainerStyle={styles.page}><Text style={styles.kicker}>SỰ KIỆN</Text><Text style={styles.title}>{event.title}</Text><Text style={styles.meta}>{event.venue_name} · {new Date(event.starts_at).toLocaleString('vi-VN')}</Text>{event.description ? <Text style={styles.description}>{event.description}</Text> : null}<Text style={styles.heading}>Chọn hạng vé</Text>{event.ticketTypes.map((type) => {
    const quantity = quantities[type.id] ?? 0;
    const onSale = new Date(event.starts_at) > new Date() && new Date(type.sale_starts_at) <= new Date() && new Date(type.sale_ends_at) > new Date();
    return <View key={type.id} style={styles.card}><View style={styles.row}><View><Text style={styles.name}>{type.name}</Text><Text style={styles.muted}>{type.available} vé còn lại</Text></View><Text style={styles.price}>{Number(type.price).toLocaleString('vi-VN')} ₫</Text></View><View style={styles.controls}><Pressable disabled={quantity === 0} style={styles.step} onPress={() => setQuantities({ ...quantities, [type.id]: quantity - 1 })}><Text>−</Text></Pressable><Text>{quantity}</Text><Pressable disabled={!onSale || quantity >= Math.min(10, type.available)} style={styles.step} onPress={() => setQuantities({ ...quantities, [type.id]: quantity + 1 })}><Text>+</Text></Pressable></View>{!onSale ? <Text style={styles.muted}>Chưa trong thời gian mở bán</Text> : null}</View>;
  })}{error ? <Text style={styles.error}>{error}</Text> : null}<Pressable disabled={busy} style={styles.button} onPress={() => void reserve()}><Text style={styles.buttonText}>{busy ? 'Đang giữ vé…' : 'Giữ vé'}</Text></Pressable><Text style={styles.note}>Thanh toán giả lập — không thu tiền thật.</Text></ScrollView>;
}
const styles = StyleSheet.create({ page: { flexGrow: 1, padding: 20, backgroundColor: colors.background }, kicker: { color: colors.accent, fontWeight: '700', fontSize: 11, letterSpacing: 1 }, title: { color: colors.ink, fontSize: 29, fontWeight: '700', marginTop: 8 }, meta: { color: colors.muted, marginTop: 10 }, description: { color: colors.ink, lineHeight: 22, marginTop: 18 }, heading: { color: colors.ink, fontSize: 18, fontWeight: '700', marginTop: 30, marginBottom: 12 }, card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 16, marginBottom: 10 }, row: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 }, name: { color: colors.ink, fontSize: 16, fontWeight: '700' }, muted: { color: colors.muted, fontSize: 12, marginTop: 4 }, price: { color: colors.ink, fontWeight: '700' }, controls: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 16 }, step: { width: 34, height: 34, borderWidth: 1, borderColor: colors.line, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }, button: { backgroundColor: colors.accent, borderRadius: 8, padding: 16, alignItems: 'center', marginTop: 16 }, buttonText: { color: '#fff', fontWeight: '700' }, note: { color: colors.muted, fontSize: 12, marginTop: 12, textAlign: 'center' }, error: { color: '#a61b35', marginVertical: 12 } });
