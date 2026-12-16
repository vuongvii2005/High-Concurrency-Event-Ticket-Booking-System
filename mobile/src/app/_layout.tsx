import { useEffect } from 'react';
import { Stack, usePathname } from 'expo-router';
import { Platform, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { SessionProvider } from '../session';
import { colors } from '../theme';

function Wordmark() {
  return (
    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
      <Svg width={32} height={32} viewBox="0 0 40 40">
        <Path
          transform="rotate(-16 20 20)"
          fill={colors.accent}
          d="M5 7h30q3 0 3 3v6a4 4 0 0 0 0 8v6q0 3-3 3H5q-3 0-3-3v-6a4 4 0 0 0 0-8v-6q0-3 3-3Z"
        />
        <Path
          transform="rotate(-16 20 20)"
          fill="white"
          d="m16 13 2 4.5 5 .5-3.7 3.4 1 5-4.3-2.5-4.3 2.5 1-5L9 18l5-.5Z"
        />
        <Path transform="rotate(-16 20 20)" stroke="white" strokeWidth={2} strokeDasharray="3 3" d="M26 6v28" />
      </Svg>
      <Text style={{ fontWeight: '700', color: colors.ink, fontSize: 21, letterSpacing: -0.7 }}>EventHub</Text>
    </View>
  );
}

export default function Layout() {
  const path = usePathname();
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const title =
      path === '/account'
        ? 'Tài khoản'
        : path === '/bookings'
          ? 'Vé của tôi'
          : path.startsWith('/bookings/')
            ? 'Đơn đặt vé'
            : path.startsWith('/events/')
              ? 'Chi tiết sự kiện'
              : 'Sự kiện';
    document.title = title + ' · EventHub';
  }, [path]);
  return (
    <SessionProvider>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.ink,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'EventHub', headerTitle: Wordmark }} />
        <Stack.Screen name="account" options={{ title: 'Tài khoản' }} />
        <Stack.Screen name="events/[id]" options={{ title: 'Chi tiết sự kiện' }} />
        <Stack.Screen name="bookings/index" options={{ title: 'Vé của tôi' }} />
        <Stack.Screen name="bookings/[id]" options={{ title: 'Đơn đặt vé' }} />
      </Stack>
    </SessionProvider>
  );
}
