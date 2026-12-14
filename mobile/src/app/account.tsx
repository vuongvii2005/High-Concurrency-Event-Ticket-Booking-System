import { useState } from 'react';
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
  async function submit() { setBusy(true); setError(''); try { await login(email, password, register ? name : undefined); router.back(); } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); } }
  if (signedIn) return <View style={styles.page}><Text style={styles.title}>Tài khoản</Text><Text style={styles.label}>{signedIn}</Text><Pressable style={styles.button} onPress={logout}><Text style={styles.buttonText}>Đăng xuất</Text></Pressable></View>;
  return <ScrollView contentContainerStyle={styles.page}><Text style={styles.title}>{register ? 'Tạo tài khoản' : 'Chào mừng trở lại'}</Text><Text style={styles.note}>Dùng tài khoản khách hàng để giữ vé và xem đơn của bạn.</Text>{register && <TextInput style={styles.input} placeholder="Họ tên" value={name} onChangeText={setName} autoCapitalize="words" />}<TextInput style={styles.input} placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" /><TextInput style={styles.input} placeholder="Mật khẩu (ít nhất 10 ký tự)" value={password} onChangeText={setPassword} secureTextEntry autoComplete={register ? 'new-password' : 'current-password'} />{error ? <Text style={styles.error}>{error}</Text> : null}<Pressable style={styles.button} disabled={busy} onPress={() => void submit()}><Text style={styles.buttonText}>{busy ? 'Đang xử lý…' : register ? 'Tạo tài khoản' : 'Đăng nhập'}</Text></Pressable><Pressable onPress={() => { setRegister(!register); setError('') }}><Text style={styles.switch}>{register ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'}</Text></Pressable></ScrollView>;
}
const styles = StyleSheet.create({ page: { flexGrow: 1, padding: 24, paddingTop: 42, backgroundColor: colors.background }, title: { fontSize: 28, fontWeight: '700', color: colors.ink }, note: { color: colors.muted, marginTop: 8, marginBottom: 24 }, label: { color: colors.muted, marginTop: 16 }, input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: 8, padding: 14, marginBottom: 12, color: colors.ink }, button: { padding: 16, backgroundColor: colors.accent, borderRadius: 8, alignItems: 'center', marginTop: 8 }, buttonText: { color: '#fff', fontWeight: '700' }, switch: { color: colors.accent, textAlign: 'center', marginTop: 24, fontWeight: '600' }, error: { color: '#a61b35', marginBottom: 10 } });
