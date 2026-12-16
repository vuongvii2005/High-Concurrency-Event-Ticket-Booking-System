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
export type WalletEntry = BookingSummary & {
  venue_name: string;
  starts_at: string;
  ends_at: string;
  server_time: string;
  quantity: number;
  checked_in: number;
};
export type Booking = BookingSummary & {
  ends_at: string;
  refunded: boolean;
  venue_name: string;
  starts_at: string;
  server_time: string;
  items: { ticket_type_name: string; quantity: number; unit_price: string }[];
  tickets: {
    id: string;
    code: string;
    status: 'valid' | 'used' | 'void';
    used_at: string | null;
    ticket_type_name: string;
  }[];
};

// A transport failure can occur after PostgreSQL has committed a reservation.
export class ConnectionError extends Error {}

export async function api<T>(path: string, method = 'GET', body?: unknown, token?: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let response: Response;
  let data;
  try {
    response = await fetch(`${API}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    data = await response.json();
  } catch {
    throw new ConnectionError('Mất kết nối. Kiểm tra mạng rồi thử lại.');
  } finally {
    clearTimeout(timeout);
  }
  if (response.status >= 500 || !data) throw new ConnectionError('Máy chủ chưa phản hồi. Hãy thử lại.');
  if (!response.ok) {
    if (response.status === 401)
      throw new Error(token ? 'Phiên đã hết hạn. Vui lòng đăng nhập lại.' : 'Email hoặc mật khẩu chưa đúng.');
    const message = data?.message;
    if (message === 'Email already registered') throw new Error('Email đã được đăng ký. Hãy đăng nhập.');
    if (message === 'Ticket class unavailable or sold out')
      throw new Error('Số vé vừa thay đổi. Vui lòng kiểm tra lại hạng vé.');
    if (message === 'Event not found' || message === 'Event is unavailable')
      throw new Error('Sự kiện không còn mở bán.');
    if (message === 'Booking amount too large') throw new Error('Tổng tiền vượt giới hạn. Vui lòng giảm số vé.');
    if (typeof message === 'string' && /[^\u0020-\u007e]/.test(message)) throw new Error(message);
    throw new Error('Chưa thể thực hiện yêu cầu. Kiểm tra thông tin và thử lại.');
  }
  return data as T;
}
