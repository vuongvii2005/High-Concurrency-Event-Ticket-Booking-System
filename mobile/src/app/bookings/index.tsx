import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { AppState, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, type WalletEntry } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';
import { showTime, walletLabel } from '../../wallet';

export default function MyBookings() {
  const { token, email } = useSession();
  if (token) return <Wallet key={email} token={token} />;
  return (
    <View style={styles.page}>
      <Text style={styles.name}>Vé của bạn ở đây</Text>
      <Text style={styles.meta}>Đăng nhập để mở mã QR hoặc tiếp tục đơn đang giữ.</Text>
      <Pressable accessibilityRole="button" style={styles.button} onPress={() => router.push('/account')}>
        <Text style={styles.buttonText}>Đăng nhập</Text>
      </Pressable>
    </View>
  );
}

function Wallet({ token }: { token: string }) {
  const [history, setHistory] = useState(false);
  const [page, setPage] = useState(1);
  const choose = (past: boolean) => {
    setHistory(past);
    setPage(1);
  };
  return (
    <View style={styles.page}>
      <View accessibilityRole="tablist" accessibilityLabel="Danh sách đơn" style={styles.tabs}>
        {[false, true].map((past) => (
          <Pressable
            key={String(past)}
            accessibilityRole="tab"
            accessibilityState={{ selected: past === history }}
            style={[styles.tab, past === history && styles.selected]}
            onPress={() => choose(past)}
          >
            <Text style={[styles.tabText, past === history && styles.active]}>
              {past ? 'Lịch sử' : 'Sắp dùng'}
            </Text>
          </Pressable>
        ))}
      </View>
      <Orders key={String(history) + page} history={history} token={token} page={page} setPage={setPage} />
    </View>
  );
}

type Page = { bookings: WalletEntry[]; hasNext: boolean };

function Orders({
  token,
  history,
  page,
  setPage,
}: {
  token: string;
  history: boolean;
  page: number;
  setPage: (page: number) => void;
}) {
  const [data, setData] = useState<Page>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const reload = useRef<() => void>(() => {});
  useFocusEffect(
    useCallback(() => {
      let latest = 0;
      let timer: ReturnType<typeof setTimeout>;
      const query = '?view=' + (history ? 'history' : 'active') + '&page=' + page;
      async function load() {
        const request = ++latest;
        clearTimeout(timer);
        if (AppState.currentState === 'background') return;
        setLoading(true);
        setError('');
        try {
          const result = await api<Page>('/bookings/wallet' + query, 'GET', undefined, token);
          if (request !== latest) return;
          if (page > 1 && !result.bookings.length) {
            setPage(page - 1);
            return;
          }
          setData(result);
          if (!history && result.bookings.length) {
            const delays = result.bookings.map(
              (item) =>
                Date.parse(item.status === 'held' ? item.expires_at : item.ends_at) - Date.parse(item.server_time),
            );
            timer = setTimeout(() => void load(), Math.max(1000, Math.min(30000, ...delays) + 100));
          }
        } catch (cause) {
          if (request === latest) setError((cause as Error).message);
        } finally {
          if (request === latest) setLoading(false);
        }
      }
      reload.current = () => void load();
      void load();
      const sub = AppState.addEventListener('change', () => void load());
      return () => {
        latest++;
        clearTimeout(timer);
        sub.remove();
      };
    }, [token, page, history, setPage]),
  );
  return (
    <>
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      <FlatList
        data={data?.bookings ?? []}
        keyExtractor={(item) => item.id}
        refreshing={loading}
        onRefresh={() => reload.current()}
        ListEmptyComponent={
          loading ? (
            <Text style={styles.meta}>Đang tải vé…</Text>
          ) : error ? undefined : (
            <View style={styles.empty}>
              <Text style={styles.name}>{history ? 'Chưa có đơn cũ' : 'Chưa có vé sắp dùng'}</Text>
              <Text style={styles.meta}>
                {history
                  ? 'Đơn đã dùng, hết hạn hoặc đã hủy sẽ xuất hiện ở đây.'
                  : 'Đơn đang giữ và vé vào cửa sẽ xuất hiện ở đây.'}
              </Text>
              {!history && (
                <Pressable accessibilityRole="button" onPress={() => router.navigate('/')}>
                  <Text style={styles.link}>Tìm sự kiện</Text>
                </Pressable>
              )}
            </View>
          )
        }
        ListFooterComponent={
          <View style={styles.footer}>
            {page > 1 && (
              <Pressable accessibilityRole="button" onPress={() => setPage(page - 1)}>
                <Text style={styles.link}>Trang trước</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" disabled={loading} onPress={() => reload.current()}>
              <Text style={styles.link}>{error ? 'Thử lại' : 'Làm mới'}</Text>
            </Pressable>
            {data?.hasNext && (
              <Pressable accessibilityRole="button" onPress={() => setPage(page + 1)}>
                <Text style={styles.link}>Trang sau</Text>
              </Pressable>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            style={styles.row}
            onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: item.id } })}
          >
            <View style={styles.info}>
              <Text style={styles.time}>{showTime(item.starts_at)}</Text>
              <Text style={styles.name}>{item.title}</Text>
              <Text style={styles.meta}>{item.venue_name}</Text>
              <View style={styles.details}>
                <Text style={history ? styles.muted : styles.status}>{walletLabel(item)}</Text>
                <Text style={styles.muted}>
                  #{item.id.slice(0, 8)} · {Number(item.total_amount).toLocaleString('vi-VN')} ₫
                </Text>
              </View>
              {item.notice && (
                <Text numberOfLines={2} style={styles.notice}>
                  {item.notice}
                </Text>
              )}
            </View>
            <Text style={styles.arrow} accessibilityElementsHidden>
              ›
            </Text>
          </Pressable>
        )}
      />
    </>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 12 },
  tabs: { flexDirection: 'row', gap: 24, borderBottomWidth: 1, borderBottomColor: colors.line },
  tab: { minHeight: 46, justifyContent: 'center', borderBottomWidth: 3, borderColor: 'transparent' },
  selected: { borderColor: colors.accent },
  tabText: { color: colors.muted, fontSize: 16, fontWeight: '600' },
  active: { color: colors.accent },
  empty: { paddingTop: 36, paddingBottom: 18, gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 20,
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
  },
  info: { flex: 1 },
  time: { color: colors.ink, fontWeight: '500', fontVariant: ['tabular-nums'], marginBottom: 6 },
  name: { color: colors.ink, fontWeight: '700', fontSize: 19 },
  meta: { color: colors.muted, fontSize: 15, marginTop: 5, lineHeight: 21 },
  muted: { color: colors.muted, fontSize: 13 },
  details: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  status: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  notice: { marginTop: 12, color: colors.ink, lineHeight: 20 },
  arrow: { fontSize: 26, color: colors.muted },
  button: { borderRadius: 6, marginTop: 20, backgroundColor: colors.accent, padding: 14, alignItems: 'center' },
  buttonText: { fontWeight: '600', color: 'white' },
  error: { color: colors.error, marginTop: 16 },
  footer: { flexDirection: 'row', justifyContent: 'space-evenly', flexWrap: 'wrap', gap: 12, paddingVertical: 12 },
  link: { color: colors.accent, fontWeight: '600', paddingVertical: 14 },
});
