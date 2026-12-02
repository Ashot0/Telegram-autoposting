import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Empty, Panel, Screen } from '../../components/Kit';
import { QueueMediaStrip, mediaLabel } from '../../components/QueueMediaStrip';
import { PostActions } from '../../components/PostActions';
import { useControl } from '../../control';
import { colors } from '../../theme';

export default function ScheduledQueue() {
  const { scheduled, scheduledTotal } = useControl();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const tasks = useMemo(() => scheduled.filter((task) => (filter === 'all' || task.status === filter) &&
    (!search.trim() || task.items.map((item) => `${mediaLabel(item.type)} ${item.text} ${item.fileName || ''}`).join(' ').toLowerCase().includes(search.trim().toLowerCase()))), [scheduled, search, filter]);

  return <Screen title="Отложенные посты" eyebrow="ПО РАСПИСАНИЮ" subtitle={`Показано ${tasks.length} из ${scheduledTotal}. Отправляются независимо от паузы обычной очереди. Время по Киеву.`}>
    <TextInput value={search} onChangeText={setSearch} placeholder="Поиск по тексту или типу медиа" placeholderTextColor={colors.faint} accessibilityLabel="Поиск в отложенных постах" style={styles.search} />
    <View style={styles.filters}>{([['all', 'Все'], ['pending', 'Ожидают'], ['failed', 'С ошибкой']] as const).map(([key, label]) => <Pressable key={key} onPress={() => setFilter(key)} style={[styles.chip, filter === key && styles.active]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    <Panel>{tasks.length ? tasks.map((task) => <View key={task.id} style={styles.row}>
      <Text style={styles.title}>{task.items.map((item) => mediaLabel(item.type)).join(', ') || 'Сообщение'}</Text>
      <Text style={styles.date}>Отправка: {new Date(task.sendDate).toLocaleString('ru-RU', { timeZone: 'Europe/Kiev' })} (Киев)</Text>
      <Text style={[styles.status, task.status === 'failed' && styles.failed]}>{task.status === 'failed' ? 'Ошибка отправки' : 'Ожидает'}</Text>
      <QueueMediaStrip task={task} collection="scheduled" />
      <Text style={styles.content}>{task.items.map((item) => item.text || item.fileName).filter(Boolean).join('\n\n') || `${task.items.length} элементов без подписи`}</Text>
      <PostActions task={task} collection="scheduled" />
    </View>) : <Empty title="Нет отложенных постов" detail={search || filter !== 'all' ? 'Попробуйте другой поиск или фильтр.' : 'Отправьте боту сообщение с датой в тексте или подписи.'} />}</Panel>
  </Screen>;
}

const styles = StyleSheet.create({
  search: { color: colors.text, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 13 },
  filters: { flexDirection: 'row', gap: 8 }, chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, backgroundColor: colors.surface }, active: { backgroundColor: '#324f39' }, chipText: { color: colors.text, fontSize: 12 },
  row: { paddingVertical: 16, borderBottomColor: colors.border, borderBottomWidth: 1 }, title: { color: colors.text, fontSize: 14, fontWeight: '700' }, date: { color: colors.muted, fontSize: 12, marginTop: 7 }, status: { color: colors.good, fontSize: 12, marginTop: 5 }, failed: { color: colors.danger }, content: { color: colors.text, fontSize: 13, lineHeight: 20, marginTop: 12 },
});
