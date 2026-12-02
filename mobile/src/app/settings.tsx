import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Panel, Screen } from '../components/Kit';
import { useControl } from '../control';
import { colors } from '../theme';

export default function Settings() {
  const { session, disconnect } = useControl();
  const close = () => router.canGoBack() ? router.back() : router.replace('/');
  const confirmDisconnect = () => Alert.alert('Отключиться от сервера?', 'Сохранённый токен будет удалён с устройства.', [
    { text: 'Отмена', style: 'cancel' }, { text: 'Отключиться', style: 'destructive', onPress: disconnect },
  ]);
  return <Screen title="Настройки" eyebrow="Учётная запись" subtitle="Сервер и безопасность."
    right={<Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Закрыть настройки" style={styles.close}><Ionicons name="close" size={24} color={colors.text} /></Pressable>}>
    <Panel style={styles.panel}><View style={styles.icon}><Ionicons name="server-outline" size={24} color={colors.accent} /></View><Text style={styles.label}>ТЕКУЩИЙ СЕРВЕР</Text><Text style={styles.server} selectable>{session?.baseUrl || '-'}</Text><Text style={styles.copy}>Токен сохранён в защищённом хранилище устройства. Чтобы изменить сервер или токен, отключитесь и подключитесь заново.</Text><Button title="Отключиться" variant="danger" icon="log-out-outline" onPress={confirmDisconnect} /></Panel>
  </Screen>;
}

const styles = StyleSheet.create({ close: { padding: 9, backgroundColor: colors.surfaceRaised, borderRadius: 11 }, panel: { padding: 22 }, icon: { width: 46, height: 46, borderRadius: 12, backgroundColor: '#2b4832', justifyContent: 'center', alignItems: 'center', marginBottom: 18 }, label: { color: colors.muted, fontSize: 10, letterSpacing: 1.5, fontWeight: '800' }, server: { color: colors.text, fontSize: 18, fontWeight: '800', marginTop: 8 }, copy: { color: colors.muted, fontSize: 12, lineHeight: 20, marginTop: 12, marginBottom: 23 } });
