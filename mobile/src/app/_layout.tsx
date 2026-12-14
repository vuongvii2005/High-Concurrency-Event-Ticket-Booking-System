import { Stack } from 'expo-router';
import { SessionProvider } from '../session';
import { colors } from '../theme';

export default function Layout() {
  return <SessionProvider><Stack screenOptions={{ headerStyle: { backgroundColor: colors.background }, headerTintColor: colors.ink, contentStyle: { backgroundColor: colors.background } }}>
    <Stack.Screen name="index" options={{ title: 'EventHub' }} />
    <Stack.Screen name="account" options={{ title: 'Tài khoản' }} />
    <Stack.Screen name="events/[id]" options={{ title: 'Chi tiết sự kiện' }} />
    <Stack.Screen name="bookings/index" options={{ title: 'Vé của tôi' }} />
    <Stack.Screen name="bookings/[id]" options={{ title: 'Đơn đặt vé' }} />
  </Stack></SessionProvider>;
}
