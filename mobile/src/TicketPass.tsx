import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import type { Booking } from './api';
import { colors } from './theme';
import { ticketIndex } from './wallet';

export function TicketPass({ tickets }: { tickets: Booking['tickets'] }) {
  const [selected, setSelected] = useState(() => tickets[ticketIndex(tickets, null)]?.id);
  const index = ticketIndex(tickets, selected);
  const { width } = useWindowDimensions();
  const ticket = tickets[index];
  if (!ticket) return null;
  const used = tickets.filter((t) => t.status === 'used').length;
  const group = tickets.length > 1;
  return (
    <View style={styles.pass}>
      <View style={styles.heading}>
        <Text style={styles.name}>{ticket.ticket_type_name}</Text>
        <Text accessibilityLiveRegion="polite" style={styles.position}>
          Vé {index + 1} / {tickets.length}
        </Text>
      </View>
      {ticket.status === 'valid' ? (
        <>
          <View
            style={styles.qr}
            accessible
            accessibilityRole="image"
            accessibilityLabel={'Mã QR vé thứ ' + (index + 1)}
          >
            <QRCode value={ticket.code} size={Math.max(120, Math.min(218, width - 120))} quietZone={16} />
          </View>
          <Text selectable style={styles.code}>
            {ticket.code}
          </Text>
        </>
      ) : (
        <View style={styles.result} accessibilityLiveRegion="polite">
          <Text style={ticket.status === 'used' ? styles.used : styles.void}>
            {ticket.status === 'used' ? 'Đã sử dụng' : 'Vé đã hủy'}
          </Text>
          {ticket.used_at && (
            <Text style={styles.position}>{new Date(ticket.used_at).toLocaleString('vi-VN')}</Text>
          )}
        </View>
      )}
      {group && (
        <>
          <View style={styles.controls}>
            <Pressable
              accessibilityRole="button"
              disabled={index === 0}
              style={[styles.control, index === 0 && styles.disabled]}
              onPress={() => setSelected(tickets[index - 1].id)}
            >
              <Text style={styles.action}>Vé trước</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={index === tickets.length - 1}
              style={[styles.control, index === tickets.length - 1 && styles.disabled]}
              onPress={() => setSelected(tickets[index + 1].id)}
            >
              <Text style={styles.action}>Vé sau</Text>
            </Pressable>
          </View>
          <Text accessibilityLiveRegion="polite" style={styles.count}>
            Đã dùng {used}/{tickets.length} vé
          </Text>
        </>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  pass: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderColor: colors.line,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingBottom: 14,
  },
  name: { fontSize: 18, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  position: { color: colors.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
  qr: { alignItems: 'center', marginTop: 10 },
  code: { color: colors.ink, fontFamily: 'monospace', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  result: { alignItems: 'center', justifyContent: 'center', minHeight: 180, gap: 8 },
  used: { fontSize: 22, fontWeight: '700', color: colors.success },
  void: { fontSize: 22, fontWeight: '700', color: colors.error },
  controls: { flexDirection: 'row', gap: 12, marginTop: 18 },
  control: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.control,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    minHeight: 46,
  },
  disabled: { opacity: 0.45 },
  action: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  count: { marginTop: 14, textAlign: 'center', color: colors.muted, fontSize: 14 },
});
