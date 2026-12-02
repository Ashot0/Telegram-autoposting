import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { QueueTask, ScheduledTask } from '../api';
import { useControl } from '../control';
import { draftItems, futureDate, localDate, moveItem, uploadFiles } from '../postEditor';
import { colors } from '../theme';
import { Button } from './Kit';
import { mediaLabel } from './QueueMediaStrip';

export function PostEditor({ task, collection, onClose }: { task: QueueTask | ScheduledTask; collection: 'queue' | 'scheduled'; onClose: () => void }) {
  const { session, updatePost } = useControl();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState(() => draftItems(task));
  const [date, setDate] = useState('sendDate' in task ? localDate(task.sendDate) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const addFiles = async () => {
    if (!session) return;
    setBusy(true); setError(null);
    try { await uploadFiles(session, (item) => setItems((previous) => previous.length === 1 && previous[0].type === 'text'
      ? [{ ...item, text: previous[0].text }] : [...previous, item]), 10 - items.length); }
    catch (caught) { setError((caught as Error).message); }
    finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const sendDate = collection === 'scheduled' && 'sendDate' in task && date !== localDate(task.sendDate) ? futureDate(date) : undefined;
      await updatePost(task.id, collection, { editVersion: task.editVersion || 0, sendDate,
        items: items.map(({ index, uploadId, type, text }) => ({ index, uploadId, type, text })) });
      onClose();
    } catch (caught) { setError((caught as Error).message); }
    finally { setBusy(false); }
  };
  return <Modal visible animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}><View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
    <View style={styles.header}><Text style={styles.title}>Редактирование поста</Text><Pressable disabled={busy} onPress={onClose} accessibilityRole="button" accessibilityLabel="Закрыть редактор"><Text style={styles.link}>Закрыть</Text></Pressable></View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {collection === 'scheduled' ? <View><Text style={styles.label}>Время отправки в часовом поясе устройства</Text><TextInput value={date} onChangeText={setDate} editable={!busy} placeholder="ГГГГ-ММ-ДД ЧЧ:ММ" placeholderTextColor={colors.faint} accessibilityLabel="Время отправки" style={styles.input} /></View> : null}
      {items.map((item, index) => <View key={item.uploadId || `source:${item.index ?? 'text'}`} style={styles.item}>
        <Text style={styles.label}>{index + 1}. {item.fileName || mediaLabel(item.type)}</Text>
        {item.unavailableReason ? <Text style={styles.warning}>{item.unavailableReason}</Text> : null}
        <TextInput multiline value={item.text} editable={!busy && !['sticker', 'video_note'].includes(item.type)} onChangeText={(text) => setItems((previous) => previous.map((entry, at) => at === index ? { ...entry, text } : entry))} accessibilityLabel={item.type === 'text' ? 'Текст поста' : `Подпись файла ${index + 1}`} placeholder={item.type === 'text' ? 'Текст поста' : 'Подпись'} placeholderTextColor={colors.faint} style={[styles.input, styles.caption]} />
        <View style={styles.actions}><Button title="Вверх" variant="secondary" disabled={busy || index === 0} onPress={() => setItems((previous) => moveItem(previous, index, -1))} /><Button title="Вниз" variant="secondary" disabled={busy || index === items.length - 1} onPress={() => setItems((previous) => moveItem(previous, index, 1))} /><Button title="Удалить" variant="danger" disabled={busy} onPress={() => setItems((previous) => previous.filter((_, at) => at !== index))} /></View>
      </View>)}
      {!items.length ? <Button title="Добавить текст" variant="secondary" disabled={busy} onPress={() => setItems([{ type: 'text', text: '' }])} /> : null}
      <Button title="Добавить файлы" icon="attach-outline" variant="secondary" disabled={busy || items.length >= 10} onPress={addFiles} />
      <Text style={styles.label}>До 10 файлов, до 20 МБ каждый. Файлы загружаются через бота в чат администратора.</Text>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <Button title="Сохранить изменения" busy={busy} disabled={!items.length} onPress={save} />
    </ScrollView>
  </View></Modal>;
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.background }, header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 18 }, title: { color: colors.text, fontSize: 20, fontWeight: '700' }, link: { color: colors.accent, padding: 8 }, content: { padding: 18, gap: 16 }, label: { color: colors.muted, fontSize: 12, marginBottom: 8 }, input: { color: colors.text, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12 }, caption: { minHeight: 85, textAlignVertical: 'top' }, item: { backgroundColor: colors.surface, borderRadius: 12, padding: 14 }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }, error: { color: colors.danger }, warning: { color: colors.warning, marginBottom: 8 } });
