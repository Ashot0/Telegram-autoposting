import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Empty, Panel, Screen } from '../../components/Kit';
import { useControl } from '../../control';
import { colors } from '../../theme';
import { logLevelLabel } from '../../api';

type Level = 'all' | 'error' | 'warn' | 'info' | 'log';
export default function Logs() {
  const { logs } = useControl();
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState<Level>('all');
  const filtered = useMemo(() => logs.filter((entry) => (level === 'all' || entry.level === level) && (!search.trim() || entry.message.toLowerCase().includes(search.trim().toLowerCase()))).slice().reverse(), [logs, level, search]);
  return <Screen title="Логи процесса" eyebrow="ДИАГНОСТИКА" subtitle="Последние записи текущего запуска бота.">
    <View style={styles.searchBox}><Ionicons name="search-outline" size={19} color={colors.faint} /><TextInput style={styles.search} placeholder="Поиск по сообщению" placeholderTextColor={colors.faint} value={search} onChangeText={setSearch} accessibilityLabel="Поиск в логах" /></View>
    <View style={styles.filters}>{([['all', 'Все'], ['error', 'Ошибки'], ['warn', 'Внимание'], ['info', 'Инфо'], ['log', 'Прочее']] as const).map(([key, label]) => <Pressable key={key} onPress={() => setLevel(key)} style={[styles.chip, level === key && styles.chipActive]}><Text style={[styles.chipText, level === key && styles.chipTextActive]}>{label}</Text></Pressable>)}</View>
    <Text style={styles.count}>{filtered.length} записей · новые сверху</Text>
    <Panel>{filtered.length ? filtered.map((entry) => <View key={entry.id} style={styles.log}><View style={styles.logHead}><Text style={[styles.level, entry.level === 'error' && { color: colors.danger }, entry.level === 'warn' && { color: colors.warning }]}>{logLevelLabel(entry.level)}</Text><Text style={styles.time}>{new Date(entry.at).toLocaleString('ru-RU')}</Text></View><Text style={styles.message}>{entry.message}</Text></View>) : <Empty title="Записей нет" detail={search || level !== 'all' ? 'Сбросьте поиск или фильтр.' : 'Новые события появятся здесь автоматически.'} />}</Panel>
  </Screen>;
}

const styles = StyleSheet.create({
  searchBox: { backgroundColor: '#152419', borderColor: colors.border, borderWidth: 1, borderRadius: 11, minHeight: 47, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 9 }, search: { color: colors.text, flex: 1, height: 46, fontSize: 13 }, filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, chip: { borderColor: '#455e4b', borderWidth: 1, borderRadius: 100, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.surface }, chipActive: { backgroundColor: '#324f39', borderColor: '#527c5d' }, chipText: { color: colors.muted, fontSize: 11, fontWeight: '700' }, chipTextActive: { color: '#dce9d3' }, count: { color: colors.faint, fontSize: 11 }, log: { paddingVertical: 14, borderBottomColor: colors.border, borderBottomWidth: 1 }, logHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 }, level: { color: colors.accent, fontSize: 10, fontWeight: '900', letterSpacing: 1 }, time: { color: colors.faint, fontSize: 10 }, message: { color: colors.text, fontSize: 12, lineHeight: 19, marginTop: 8 },
});
