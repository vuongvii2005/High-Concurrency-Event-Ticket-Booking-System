import type { Booking, WalletEntry } from './api';

export function walletLabel(entry: WalletEntry) {
  if (entry.event_status === 'cancelled') return 'Sự kiện đã hủy';
  if (entry.status === 'held') {
    return (
      'Giữ đến ' + new Date(entry.expires_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    );
  }
  if (entry.status === 'expired') return 'Đã hết hạn';
  if (entry.status === 'cancelled') return 'Đã hủy giữ chỗ';
  if (entry.checked_in === entry.quantity) return 'Đã dùng hết vé';
  if (Date.parse(entry.ends_at) <= Date.parse(entry.server_time)) return 'Đã kết thúc';
  return entry.checked_in ? 'Đã dùng ' + entry.checked_in + '/' + entry.quantity + ' vé' : entry.quantity + ' vé';
}

export function showTime(iso: string) {
  const date = new Date(iso);
  return (
    date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) +
    ' · ' +
    date.toLocaleDateString('vi-VN')
  );
}

// Start on an unused ticket, then keep that ticket in view even after a scan.
export function ticketIndex(tickets: Booking['tickets'], selected: string | null) {
  const current = tickets.findIndex((ticket) => ticket.id === selected);
  if (current >= 0) return current;
  return Math.max(
    0,
    tickets.findIndex((ticket) => ticket.status === 'valid'),
  );
}
