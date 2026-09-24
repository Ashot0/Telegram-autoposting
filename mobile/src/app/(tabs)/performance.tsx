import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Metric, Panel, Screen, bytes } from '../../components/Kit';
import { useControl } from '../../control';
import { colors } from '../../theme';

export default function Performance() {
  const { metrics, saveProfile } = useControl();
  const [profiling, setProfiling] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const record = async () => {
    if (profiling) return;
    setProfiling(true);
    setMessage('Записываем профиль 10 секунд…');
    try { await saveProfile(); setMessage('Профиль готов. Выберите приложение для сохранения.'); }
    catch (error) { setMessage((error as Error).message); }
    finally { setProfiling(false); }
  };
  const hours = Math.floor((metrics?.uptimeSeconds || 0) / 3600);
  const minutes = Math.floor(((metrics?.uptimeSeconds || 0) % 3600) / 60);
  return <Screen title="Производительность" eyebrow="ДИАГНОСТИКА" subtitle="Нагрузка процесса бота на сервере.">
    <View style={styles.grid}><Metric label="CPU" value={metrics ? `${metrics.cpuPercent}%` : '—'} foot="с прошлого замера" /><Metric label="ПАМЯТЬ RSS" value={bytes(metrics?.rssBytes)} foot="весь процесс" /><Metric label="КУЧА JS" value={bytes(metrics?.heapUsedBytes)} foot={metrics ? `из ${bytes(metrics.heapTotalBytes)}` : '—'} /><Metric label="ЦИКЛ СОБЫТИЙ P95" value={metrics ? `${metrics.eventLoopP95Ms} мс` : '—'} foot="задержка за интервал" /><Metric label="ВРЕМЯ РАБОТЫ" value={metrics ? `${hours} ч ${minutes} мин` : '—'} foot="после запуска" /></View>
    <Panel style={styles.profile}><View style={styles.icon}><Ionicons name="pulse-outline" size={27} color={colors.accent} /></View><Text style={styles.title}>CPU-профиль</Text><Text style={styles.copy}>Запись длится 10 секунд. Файл .cpuprofile можно открыть в Chromium DevTools для поиска медленных функций.</Text><Button title={profiling ? 'Идёт запись…' : 'Записать и сохранить'} icon="download-outline" onPress={record} busy={profiling} />{message ? <Text style={styles.feedback}>{message}</Text> : null}</Panel>
  </Screen>;
}

const styles = StyleSheet.create({ grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, profile: { padding: 22 }, icon: { width: 47, height: 47, borderRadius: 12, backgroundColor: '#1C4857', justifyContent: 'center', alignItems: 'center', marginBottom: 16 }, title: { color: colors.text, fontSize: 19, fontWeight: '800' }, copy: { color: colors.muted, lineHeight: 20, fontSize: 12, marginTop: 8, marginBottom: 22 }, feedback: { color: colors.accent, fontSize: 11, marginTop: 14 } });
