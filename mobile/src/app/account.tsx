import { useRef, useState, type ComponentRef } from 'react';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSession } from '../session';
import { colors } from '../theme';

export default function Account() {
  const { email: signedIn, login, logout } = useSession();
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const address = useRef<ComponentRef<typeof TextInput>>(null);
  const secret = useRef<ComponentRef<typeof TextInput>>(null);
  async function submit() {
    if (busy) return;
    if (register && !name.trim()) return setError('Nhập họ tên của bạn.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Kiểm tra lại địa chỉ email.');
    if (!password || (register && password.length < 10))
      return setError(register ? 'Mật khẩu cần ít nhất 10 ký tự.' : 'Nhập mật khẩu.');
    setBusy(true);
    setError('');
    try {
      await login(email.trim(), password, register ? name.trim() : undefined);
      setPassword('');
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (signedIn)
    return (
      <View style={styles.page}>
        <Text style={styles.label}>Đang đăng nhập bằng</Text>
        <Text style={styles.email}>{signedIn}</Text>
        <Pressable accessibilityRole="button" onPress={() => router.navigate('/bookings')} style={styles.button}>
          <Text style={styles.buttonText}>Vé của tôi</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            logout();
            setPassword('');
            setVisible(false);
          }}
        >
          <Text style={styles.switch}>Đăng xuất</Text>
        </Pressable>
      </View>
    );
  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={styles.title}>
        {register ? 'Tạo tài khoản' : 'Đăng nhập'}
      </Text>
      <Text style={styles.note}>
        {register ? 'Dùng email này để đăng nhập và xem vé.' : 'Giữ vé và mở mã QR khi đến sự kiện.'}
      </Text>
      {register && (
        <>
          <Text style={styles.label}>Họ tên</Text>
          <TextInput
            maxLength={120}
            accessibilityLabel="Họ tên"
            style={styles.input}
            placeholder="Tên của bạn"
            placeholderTextColor={colors.muted}
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            autoComplete="name"
            returnKeyType="next"
            onSubmitEditing={() => address.current?.focus()}
          />
        </>
      )}
      <Text style={styles.label}>Email</Text>
      <TextInput
        maxLength={255}
        ref={address}
        accessibilityLabel="Email"
        style={styles.input}
        placeholder="ten@example.com"
        placeholderTextColor={colors.muted}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        returnKeyType="next"
        onSubmitEditing={() => secret.current?.focus()}
      />
      <View style={styles.row}>
        <Text style={styles.label}>Mật khẩu</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          onPress={() => setVisible(!visible)}
        >
          <Text style={styles.toggle}>{visible ? 'Ẩn' : 'Hiện'}</Text>
        </Pressable>
      </View>
      <TextInput
        maxLength={1024}
        ref={secret}
        accessibilityLabel="Mật khẩu"
        style={styles.input}
        placeholder={register ? 'Ít nhất 10 ký tự' : ''}
        placeholderTextColor={colors.muted}
        value={password}
        onChangeText={setPassword}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={register ? 'new-password' : 'current-password'}
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Pressable accessibilityRole="button" style={styles.button} disabled={busy} onPress={() => void submit()}>
        <Text style={styles.buttonText}>{busy ? 'Đang xử lý…' : register ? 'Tạo tài khoản' : 'Đăng nhập'}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => {
          setRegister(!register);
          setError('');
          setVisible(false);
        }}
      >
        <Text style={styles.switch}>{register ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'}</Text>
      </Pressable>
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  page: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    padding: 22,
    paddingTop: 36,
    backgroundColor: colors.background,
  },
  title: { fontSize: 26, fontWeight: '700', color: colors.ink },
  note: { color: colors.muted, marginTop: 8, marginBottom: 20, fontSize: 15, lineHeight: 22 },
  email: { fontSize: 18, fontWeight: '600', color: colors.ink, marginTop: 6 },
  label: { fontSize: 14, color: colors.ink, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  input: {
    borderWidth: 1,
    borderColor: colors.control,
    backgroundColor: colors.surface,
    borderRadius: 6,
    padding: 12,
    marginBottom: 10,
    marginTop: 6,
    color: colors.ink,
    fontSize: 16,
    minHeight: 46,
  },
  button: { padding: 15, backgroundColor: colors.accent, borderRadius: 6, alignItems: 'center', marginTop: 18 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  toggle: { color: colors.accent, paddingVertical: 14, fontWeight: '600', minWidth: 44, textAlign: 'right' },
  switch: { color: colors.accent, textAlign: 'center', paddingVertical: 20, fontWeight: '600' },
  error: { color: colors.error, lineHeight: 20 },
});
