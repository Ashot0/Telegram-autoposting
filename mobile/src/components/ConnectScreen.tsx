import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Button } from './Kit';
import { Reveal } from './Motion';
import { PondDecor, PondMark } from './PondMark';
import { useControl } from '../control';
import { colors } from '../theme';

export function ConnectScreen() {
  const { connect, error } = useControl();
  const [address, setAddress] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setFormError(null);
    try { await connect(address, token); setToken(''); }
    catch (caught) { setFormError((caught as Error).message); }
    finally { setBusy(false); }
  };

  return <SafeAreaView style={styles.safe}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <View style={styles.brand}><View style={styles.mark}><PondMark size={44} /></View><View><Text style={styles.brandName}>AUTOPOST</Text><Text style={styles.brandSub}>CONTROL STUDIO</Text></View></View>
    <LinearGradient colors={['#325b3c', '#243f2b', '#19291F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
      <PondDecor />
      <View style={styles.heroIcon}><Ionicons name="paper-plane-outline" size={32} color={colors.accent} /></View>
      <Text style={styles.eyebrow}>ВАШ БОТ ВСЕГДА ПОД РУКОЙ</Text><Text style={styles.heading}>Управляйте публикациями откуда угодно.</Text><Text style={styles.heroCopy}>Очередь, база данных, логи и метрики сервера в одном месте.</Text>
    </LinearGradient>
    <Reveal style={styles.form}><Text style={styles.formTitle}>Подключение к серверу</Text><Text style={styles.label}>АДРЕС СЕРВЕРА</Text><TextInput style={styles.input} value={address} onChangeText={setAddress} placeholder="https://bot.example.com" placeholderTextColor={colors.faint} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="next" accessibilityLabel="Адрес сервера" />
      <Text style={styles.label}>ТОКЕН ДОСТУПА</Text><TextInput style={styles.input} value={token} onChangeText={setToken} placeholder="CONTROL_API_TOKEN" placeholderTextColor={colors.faint} autoCapitalize="none" autoCorrect={false} secureTextEntry accessibilityLabel="Токен доступа" />
      {(formError || error) ? <View style={styles.error}><Ionicons name="alert-circle-outline" size={18} color={colors.danger} /><Text style={styles.errorText}>{formError || error}</Text></View> : null}
      <Button title={busy ? 'Подключение…' : 'Подключиться'} onPress={submit} disabled={!address.trim() || !token.trim()} busy={busy} icon="arrow-forward-outline" />
      <View style={styles.secure}><Ionicons name="lock-closed-outline" size={14} color={colors.muted} /><Text style={styles.secureText}>Токен сохраняется в защищённом хранилище устройства. Для удалённого доступа нужен HTTPS.</Text></View>
    </Reveal>
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background }, content: { padding: 22, paddingBottom: 35, maxWidth: 580, width: '100%', alignSelf: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 15, marginBottom: 28 }, mark: { backgroundColor: colors.accent, height: 40, width: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, markText: { color: colors.accentDark, fontSize: 23, fontWeight: '900' }, brandName: { color: colors.text, fontSize: 15, fontWeight: '900', letterSpacing: 2 }, brandSub: { color: colors.faint, fontSize: 9, letterSpacing: 2.4, marginTop: 3 },
  hero: { overflow: 'hidden', borderRadius: 28, borderWidth: 1, borderColor: '#497253', minHeight: 260, padding: 26, justifyContent: 'flex-end' }, heroIcon: { height: 54, width: 54, borderRadius: 16, backgroundColor: '#365c40', alignItems: 'center', justifyContent: 'center', marginBottom: 25 }, eyebrow: { color: colors.accent, fontSize: 10, letterSpacing: 1.7, fontWeight: '800' }, heading: { color: '#FFF', fontSize: 27, fontWeight: '900', lineHeight: 33, marginTop: 8 }, heroCopy: { color: '#cad6c2', fontSize: 13, lineHeight: 20, marginTop: 10 },
  form: { shadowColor: '#000', shadowOpacity: .14, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 21, marginTop: 18 }, formTitle: { color: colors.text, fontSize: 17, fontWeight: '800', marginBottom: 20 }, label: { color: colors.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.3, marginBottom: 8 }, input: { color: colors.text, backgroundColor: '#152419', borderColor: '#465e4c', borderWidth: 1, borderRadius: 10, height: 47, paddingHorizontal: 13, marginBottom: 19 }, error: { flexDirection: 'row', gap: 8, backgroundColor: '#47292C', borderRadius: 9, padding: 10, marginBottom: 13 }, errorText: { color: '#FFD0CE', flex: 1, fontSize: 12 }, secure: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 16 }, secureText: { color: colors.faint, fontSize: 11, lineHeight: 17, flex: 1 },
});
