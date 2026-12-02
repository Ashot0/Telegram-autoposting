import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import type { QueueTask, ScheduledTask } from '../api';
import { useControl } from '../control';
import { colors } from '../theme';
import { Button } from './Kit';
import { PostEditor } from './PostEditor';

export function PostActions({ task, collection }: { task: QueueTask | ScheduledTask; collection: 'queue' | 'scheduled' }) {
  const { deleteTask } = useControl();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = () => Alert.alert('Удалить пост?', 'Пост будет удалён из очереди и не будет опубликован.', [
    { text: 'Отмена', style: 'cancel' }, { text: 'Удалить', style: 'destructive', onPress: async () => {
      setBusy(true); setError(null);
      try { await deleteTask(task.id, collection); }
      catch (caught) { setError((caught as Error).message); }
      finally { setBusy(false); }
    } },
  ]);
  if (task.status === 'processing') return null;
  return <View style={styles.container}><View style={styles.actions}>
    <Button title="Редактировать" icon="create-outline" variant="secondary" disabled={busy} onPress={() => setEditing(true)} />
    <Button title="Удалить" icon="trash-outline" variant="danger" busy={busy} onPress={remove} />
  </View>{error ? <Text style={styles.error}>{error}</Text> : null}
    {editing ? <PostEditor task={task} collection={collection} onClose={() => setEditing(false)} /> : null}
  </View>;
}

const styles = StyleSheet.create({ container: { marginTop: 13 }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, error: { color: colors.danger, marginTop: 8 } });
