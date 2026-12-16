import { Platform } from 'react-native';

export const API =
  process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === 'android' ? 'http://10.0.2.2:3000/api' : 'http://localhost:3000/api');
type EventInfo = { id: string; title: string; venue_name: string; starts_at: string; currency: string } & {
  sales_paused: boolean;
};
export const saleLabels = {
  on_sale: 'Đang bán',
  paused: 'Tạm dừng bán',
  upcoming: 'Sắp mở bán',
  sold_out: 'Hết vé',
  started: 'Đã bắt đầu',
  closed: 'Đã đóng bán',
};
export type EventSummary = EventInfo & { sale_state: keyof typeof saleLabels; price_from: string | null };
export type TicketType = {
  id: string;
  name: string;
  price: string;
  available: number;
  sale_starts_at: string;
  sale_ends_at: string;
};
export type EventDetail = EventInfo & {
  server_time: string;
  updates: { id: string; message: string; created_at: string }[];
  description: string | null;
  ticketTypes: TicketType[];
};
export const bookingLabels = {
  held: 'Đang giữ vé',
  confirmed: 'Đã xác nhận',
  expired: 'Đã hết hạn',
  cancelled: 'Đã hủy',
};
export type BookingSummary = {
  id: string;
  title: string;
  event_status: 'published' | 'cancelled';
  notice: string | null;
  status: keyof typeof bookingLabels;
  total_amount: string;
  expires_at: string;
  created_at: string;
};
export type Booking = BookingSummary & {
  refunded: boolean;
  venue_name: string;
  starts_at: string;
  server_time: string;
  items: { ticket_type_name: string; quantity: number; unit_price: string }[];
  tickets: { code: string; status: 'valid' | 'used' | 'void'; used_at: string | null; ticket_type_name: string }[];
};

export async function api<T>(path: string, method = 'GET', body?: unknown, token?: string): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      Array.isArray(data.message) ? data.message.join(', ') : (data.message ?? `HTTP ${response.status}`),
    );
  return data as T;
}
