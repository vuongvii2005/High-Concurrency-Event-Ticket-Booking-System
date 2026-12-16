import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, saleLabels, type EventSummary } from '../api';
import { useSession } from '../session';
import { colors } from '../theme';

const ranges = ['Tất cả', 'Hôm nay', '7 ngày tới'];
const pageSize = 20;

export default function Home() {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [text, setText] = useState('');
  const [days, setDays] = useState(0);
  const [available, setAvailable] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  const { email } = useSession();
  const term = text.trim();

  const load = useCallback(
    async (after?: string) => {
      const request = ++latest.current;
      setLoading(true);
      setError('');
      const params = new URLSearchParams({ limit: String(pageSize + 1) });
      if (term) params.set('q', term);
      if (available) params.set('available', 'true');
      if (after) params.set('after', after);
      if (days) {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        params.set('from', start.toISOString());
        start.setDate(start.getDate() + days);
        params.set('until', start.toISOString());
      }
      try {
        const results = await api<EventSummary[]>('/events?' + params.toString());
        if (request !== latest.current) return;
        setMore(results.length > pageSize);
        const page = results.slice(0, pageSize);
        setEvents((previous) => (after ? previous.concat(page) : page));
      } catch {
        if (request === latest.current) {
          if (!after) setEvents([]);
          setError('Không tải được sự kiện. Kiểm tra kết nối và thử lại.');
        }
      } finally {
        if (request === latest.current) setLoading(false);
      }
    },
    [term, days, available],
  );

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      const timer = setTimeout(() => void load(), term ? 280 : 0);
      return () => {
        clearTimeout(timer);
        latest.current++;
      };
    }, [load, term]),
  );

  function reset() {
    setText('');
    setDays(0);
    setAvailable(false);
  }

  return (
    <View style={styles.page}>
      <View style={styles.top}>
        <Text accessibilityRole="header" style={styles.title}>
          Sự kiện
        </Text>
        <View style={styles.links}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/bookings')}>
            <Text style={styles.link}>Vé của tôi</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => router.push('/account')}>
            <Text style={styles.link}>{email ? 'Tài khoản' : 'Đăng nhập'}</Text>
          </Pressable>
        </View>
      </View>
      <View style={styles.search}>
        <TextInput
          accessibilityLabel="Tìm sự kiện hoặc địa điểm"
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="Tên sự kiện hoặc địa điểm"
          placeholderTextColor={colors.muted}
          maxLength={120}
          autoCorrect={false}
          returnKeyType="search"
        />
        {text ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Xóa từ khóa" onPress={() => setText('')}>
            <Text style={styles.link}>Xóa</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.filters}>
        {ranges.map((label, index) => {
          const value = [0, 1, 7][index];
          return (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityState={{ selected: days === value }}
              onPress={() => setDays(value)}
              style={[styles.filter, days === value && styles.selected]}
            >
              <Text style={[styles.filterText, days === value && styles.active]}>{label}</Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={available ? 'Bỏ lọc sự kiện còn vé' : 'Chỉ hiện sự kiện còn vé'}
          accessibilityState={{ selected: available }}
          style={[styles.filter, available && styles.selected]}
          onPress={() => setAvailable(!available)}
        >
          <Text style={[styles.filterText, available && styles.active]}>Còn vé</Text>
        </Pressable>
      </View>
      {error && (
        <View style={styles.retry}>
          <Text style={styles.error}>{error}</Text>
          <Pressable onPress={() => void load()}>
            <Text style={styles.link}>Thử lại</Text>
          </Pressable>
        </View>
      )}
      <FlatList
        data={events}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        refreshing={loading}
        onRefresh={() => void load()}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.accent} />
          ) : !error ? (
            <View style={styles.empty}>
              <Text style={styles.name}>Chưa tìm thấy sự kiện</Text>
              {term || days || available ? (
                <Pressable onPress={reset}>
                  <Text style={styles.link}>Xóa bộ lọc</Text>
                </Pressable>
              ) : (
                <Text style={styles.venue}>Hãy quay lại khi có sự kiện mới.</Text>
              )}
            </View>
          ) : undefined
        }
        ListFooterComponent={
          more && events.length > 0 ? (
            <Pressable
              disabled={loading}
              style={styles.next}
              onPress={() => void load(events[events.length - 1].id)}
            >
              <Text style={styles.link}>{loading ? 'Đang tải…' : 'Xem thêm sự kiện'}</Text>
            </Pressable>
          ) : undefined
        }
        renderItem={({ item }) => {
          const start = new Date(item.starts_at);
          const price =
            item.sale_state !== 'on_sale'
              ? saleLabels[item.sale_state]
              : Number(item.price_from) === 0
                ? 'Miễn phí'
                : 'Từ ' + Number(item.price_from).toLocaleString('vi-VN') + ' ₫';
          return (
            <Pressable
              accessibilityRole="button"
              style={styles.card}
              onPress={() => router.push({ pathname: '/events/[id]', params: { id: item.id } })}
            >
              <View style={styles.date}>
                <Text style={styles.month}>Thg {start.getMonth() + 1}</Text>
                <Text style={styles.day}>{String(start.getDate()).padStart(2, '0')}</Text>
              </View>
              <View style={styles.info}>
                <Text style={styles.name}>{item.title}</Text>
                <Text style={styles.venue}>{item.venue_name}</Text>
                <View style={styles.bottom}>
                  <Text style={styles.time}>
                    {start.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} ·{' '}
                    {start.toLocaleDateString('vi-VN', { weekday: 'short' })} · {start.getFullYear()}
                  </Text>
                  <Text style={item.sale_state === 'on_sale' ? styles.price : styles.muted}>{price}</Text>
                </View>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, width: '100%', maxWidth: 780, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 12 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 13,
    gap: 8,
    flexWrap: 'wrap',
  },
  links: { flexDirection: 'row', gap: 16 },
  link: { color: colors.accent, fontWeight: '600', paddingVertical: 13, fontSize: 14 },
  title: { fontSize: 23, fontWeight: '700', color: colors.ink },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.control,
    borderRadius: 6,
  },
  input: { fontSize: 16, color: colors.ink, flex: 1, paddingVertical: 13 },
  filters: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 12, marginBottom: 8 },
  filter: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 8,
    minHeight: 44,
    justifyContent: 'center',
    borderColor: colors.line,
    borderWidth: 1,
  },
  selected: { backgroundColor: colors.pale, borderColor: colors.accent },
  filterText: { fontSize: 13, color: colors.ink },
  active: { color: colors.accent, fontWeight: '600' },
  retry: { marginBottom: 12 },
  error: { color: '#9b1c2d' },
  empty: { paddingVertical: 36, alignItems: 'center', gap: 5 },
  card: {
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  date: {
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    alignItems: 'center',
    backgroundColor: colors.surface,
    minWidth: 52,
  },
  day: { color: colors.ink, fontSize: 22, fontWeight: '600', fontVariant: ['tabular-nums'], marginVertical: 3 },
  month: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
    backgroundColor: colors.pale,
    textAlign: 'center',
    paddingVertical: 3,
    paddingHorizontal: 5,
    width: '100%',
  },
  info: { flex: 1 },
  name: { fontWeight: '700', color: colors.ink, fontSize: 17 },
  venue: { fontSize: 14, marginTop: 4, color: colors.muted },
  bottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    marginTop: 8,
  },
  price: { fontWeight: '600', color: colors.accent, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 13, fontWeight: '500' },
  time: { color: colors.muted, fontSize: 13 },
  next: { alignItems: 'center', paddingBottom: 24 },
});
