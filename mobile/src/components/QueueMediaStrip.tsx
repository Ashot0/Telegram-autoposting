import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { QueueTask } from '../api';
import { useControl } from '../control';
import { colors } from '../theme';
import { MediaViewer } from './MediaViewer';

type MediaTask = Pick<QueueTask, 'id' | 'items'>;

const labels: Record<string, string> = {
  photo: 'Фото', video: 'Видео', animation: 'GIF', video_note: 'Видеосообщение',
  audio: 'Аудио', voice: 'Голосовое', document: 'Документ', sticker: 'Стикер',
  media: 'Медиа',
};
export const mediaLabel = (type: string) => labels[type] || (type === 'text' ? 'Текст' : type);

const icons: Record<string, keyof typeof Ionicons.glyphMap> = {
  photo: 'image-outline', video: 'videocam-outline', animation: 'film-outline',
  video_note: 'videocam-outline', audio: 'musical-notes-outline',
  voice: 'mic-outline', document: 'document-outline', sticker: 'happy-outline',
};

function MediaTile({ task, index, collection, onOpen }: { task: MediaTask; index: number; collection: string; onOpen: () => void }) {
  const { session } = useControl();
  const [failed, setFailed] = useState(false);
  const item = task.items[index];
  const label = mediaLabel(item.type);
  const source = session && item.preview ? {
    uri: `${session.baseUrl}/api/control/${collection}/${task.id}/media/${index}/preview?v=${item.previewVersion || ''}`,
    headers: { Authorization: `Bearer ${session.token}` },
  } : null;

  const openable = !item.unavailableReason && ['photo', 'video', 'video_note', 'animation'].includes(item.type);
  return <Pressable style={styles.tile} onPress={onOpen} disabled={!openable} accessibilityRole={openable ? 'button' : undefined} accessibilityLabel={`${openable ? 'Открыть: ' : ''}${label}${item.fileName ? `, ${item.fileName}` : ''}`}>
    {source && !failed ? <Image source={source} style={styles.image} resizeMode="cover" onError={() => setFailed(true)} /> :
      <Ionicons name={icons[item.type] || 'attach-outline'} size={30} color={colors.accent} />}
    <Text style={styles.label} numberOfLines={1}>{item.fileName || label}</Text>
  </Pressable>;
}

export function QueueMediaStrip({ task, collection = 'queue' }: { task: MediaTask; collection?: 'queue' | 'scheduled' }) {
  const { session } = useControl();
  const [selected, setSelected] = useState<number | null>(null);
  const indexes = task.items.map((item, index) => item.type === 'text' ? -1 : index).filter((index) => index >= 0);
  if (!indexes.length) return null;
  const item = selected === null ? null : task.items[selected];
  const isVideo = item && ['video', 'video_note', 'animation'].includes(item.type);
  return <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
    {indexes.map((index) => <MediaTile key={`${task.id}:${index}:${task.items[index].previewVersion}`} task={task} index={index} collection={collection} onOpen={() => setSelected(index)} />)}
  </ScrollView>{task.items.some((entry) => entry.unavailableReason) ? <Text style={{ color: colors.warning, marginTop: 8 }}>{task.items.find((entry) => entry.unavailableReason)?.unavailableReason}</Text> : null}{item && session ? <MediaViewer key={`${collection}:${task.id}:${selected}`} uri={`${session.baseUrl}/api/control/${collection}/${task.id}/media/${selected}/${isVideo ? 'file' : 'preview?full=1'}`} token={session.token} title={item.fileName || mediaLabel(item.type)} isVideo={Boolean(isVideo)} onClose={() => setSelected(null)} /> : null}</View>;
}

const styles = StyleSheet.create({
  strip: { gap: 8, paddingTop: 11, paddingBottom: 2 },
  tile: { width: 96, height: 90, borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  image: { position: 'absolute', width: '100%', height: '100%' },
  label: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 5, paddingVertical: 4, backgroundColor: '#101A16D9', color: colors.text, textAlign: 'center', fontSize: 10, fontWeight: '700' },
});
