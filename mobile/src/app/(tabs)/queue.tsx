import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Empty, Panel, Screen, formatDate } from '../../components/Kit';
import { QueueMediaStrip, mediaLabel } from '../../components/QueueMediaStrip';
import { useControl } from '../../control';
import { colors } from '../../theme';

type Filter = 'all' | 'pending' | 'processing';
export default function Queue() {
  const { queue, status, deleteTask } = useControl();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const filtered = useMemo(() => queue.filter((task) => (filter === 'all' || task.status === filter) &&
    (!search.trim() || `${task.status} ${task.items.map((item) => `${mediaLabel(item.type)} ${item.type} ${item.text} ${item.fileName || ''}`).join(' ')}`.toLowerCase().includes(search.trim().toLowerCase()))), [queue, search, filter]);

  const confirmDelete = (id: string) => Alert.alert('Удалить пост?', 'Он исчезнет из очереди и не будет опубликован.', [
    { text: 'Отмена', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: async () => {
      setBusyId(id);
      try { await deleteTask(id); setFeedback('Пост удалён из очереди.'); }
      catch (error) { setFeedback((error as Error).message); }
      finally { setBusyId(null); }
    } },
  ]);

  return <Screen title="Очередь постов" eyebrow="ПУБЛИКАЦИИ" subtitle={`Показано ${queue.length} из ${status?.queueCount ?? '—'} записей.`}>
    <View style={styles.searchBox}><Ionicons name="search-outline" size={19} color={colors.faint} /><TextInput style={styles.search} placeholder="Поиск по тексту или типу" placeholderTextColor={colors.faint} value={search} onChangeText={setSearch} accessibilityLabel="Поиск в очереди" /></View>
    <View style={styles.filters}>{([['all', 'Все'], ['pending', 'Ожидают'], ['processing', 'В работе']] as const).map(([key, label]) => <Pressable key={key} onPress={() => setFilter(key)} style={[styles.chip, filter === key && styles.chipActive]}><Text style={[styles.chipText, filter === key && styles.chipTextActive]}>{label}</Text></Pressable>)}</View>
    {feedback ? <Text style={styles.feedback}>{feedback}</Text> : null}
    <Panel>{filtered.length ? filtered.map((task) => <View key={task.id} style={styles.row}>
      <View style={styles.rowTop}><View style={styles.icon}><Ionicons name={task.items.length > 1 ? 'albums-outline' : 'paper-plane-outline'} size={20} color={colors.accent} /></View><View style={{ flex: 1 }}><Text style={styles.title} numberOfLines={1}>{task.items.map((item) => mediaLabel(item.type)).join(', ') || 'Сообщение'}</Text><Text style={styles.date}>{formatDate(task.createdAt)}</Text></View><Text style={[styles.status, task.status === 'processing' && styles.statusProcessing]}>{task.status === 'processing' ? 'В работе' : 'Ожидает'}</Text></View>
      <QueueMediaStrip task={task} />
      <Text style={styles.preview} numberOfLines={3}>{task.items.map((item) => item.text || item.fileName).filter(Boolean).join(' · ') || `${task.items.length} элементов без подписи`}</Text>
      {task.status === 'pending' ? <Pressable disabled={busyId === task.id} onPress={() => confirmDelete(task.id)} accessibilityRole="button" accessibilityLabel="Удалить пост из очереди" style={styles.delete}><Ionicons name="trash-outline" size={16} color={colors.danger} /><Text style={styles.deleteText}>{busyId === task.id ? 'Удаление…' : 'Удалить из очереди'}</Text></Pressable> : null}
    </View>) : <Empty title={search || filter !== 'all' ? 'Ничего не найдено' : 'Очередь пуста'} detail={search || filter !== 'all' ? 'Попробуйте другой поиск или фильтр.' : 'Новые посты появятся после отправки боту.'} />}</Panel>
  </Screen>;
}

const styles = StyleSheet.create({
  searchBox: { backgroundColor: '#0E1C2B', borderColor: colors.border, borderWidth: 1, borderRadius: 11, minHeight: 47, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 9 }, search: { color: colors.text, flex: 1, height: 46, fontSize: 13 }, filters: { flexDirection: 'row', gap: 8 }, chip: { borderColor: '#38536A', borderWidth: 1, borderRadius: 100, paddingHorizontal: 15, paddingVertical: 8, backgroundColor: colors.surface }, chipActive: { backgroundColor: '#23505D', borderColor: '#3D8391' }, chipText: { color: colors.muted, fontSize: 12, fontWeight: '700' }, chipTextActive: { color: '#C8F4F3' }, feedback: { color: colors.accent, fontSize: 12 },
  row: { paddingVertical: 16, borderBottomColor: colors.border, borderBottomWidth: 1 }, rowTop: { flexDirection: 'row', alignItems: 'center', gap: 11 }, icon: { height: 39, width: 39, backgroundColor: '#1C4554', borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, title: { color: colors.text, fontSize: 13, fontWeight: '800' }, date: { color: colors.faint, fontSize: 11, marginTop: 3 }, status: { color: colors.good, backgroundColor: '#1C443D', overflow: 'hidden', borderRadius: 7, paddingHorizontal: 8, paddingVertical: 5, fontSize: 10, fontWeight: '800' }, statusProcessing: { color: colors.warning, backgroundColor: '#463A29' }, preview: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 12 }, delete: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingTop: 13 }, deleteText: { color: colors.danger, fontSize: 12, fontWeight: '700' },
});
