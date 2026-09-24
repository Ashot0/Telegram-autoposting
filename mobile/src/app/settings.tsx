import { Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Panel, Screen } from '../components/Kit';
import { useControl } from '../control';
import { colors } from '../theme';

export default function Settings() {
  const { session, disconnect } = useControl();
  const confirmDisconnect = () => Alert.alert('Отключиться от сервера?', 'Сохранённый токен будет удалён с устройства.', [
    { text: 'Отмена', style: 'cancel' }, { text: 'Отключиться', style: 'destructive', onPress: disconnect },
  ]);
  return <Screen title="Подключение" eyebrow="ДОСТУП" subtitle="Настройки сервера и безопасность.">
    <Panel style={styles.panel}><View style={styles.icon}><Ionicons name="server-outline" size={24} color={colors.accent} /></View><Text style={styles.label}>ТЕКУЩИЙ СЕРВЕР</Text><Text style={styles.server} selectable>{session?.baseUrl || '—'}</Text><Text style={styles.copy}>Токен сохранён в защищённом хранилище устройства. Вы можете отключиться и ввести другой сервер или токен.</Text><Button title="Отключиться" variant="danger" icon="log-out-outline" onPress={confirmDisconnect} /></Panel>
  </Screen>;
}

const styles = StyleSheet.create({ panel: { padding: 22 }, icon: { width: 46, height: 46, borderRadius: 12, backgroundColor: '#1C4857', justifyContent: 'center', alignItems: 'center', marginBottom: 18 }, label: { color: colors.muted, fontSize: 10, letterSpacing: 1.5, fontWeight: '800' }, server: { color: colors.text, fontSize: 18, fontWeight: '800', marginTop: 8 }, copy: { color: colors.muted, fontSize: 12, lineHeight: 20, marginTop: 12, marginBottom: 23 } });
