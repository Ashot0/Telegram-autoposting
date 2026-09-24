import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { QueueTask } from '../api';
import { useControl } from '../control';
import { colors } from '../theme';

const labels: Record<string, string> = {
  photo: 'Фото', video: 'Видео', animation: 'GIF', video_note: 'Видеосообщение',
  audio: 'Аудио', voice: 'Голосовое', document: 'Документ', sticker: 'Стикер',
};
export const mediaLabel = (type: string) => labels[type] || (type === 'text' ? 'Текст' : type);

const icons: Record<string, keyof typeof Ionicons.glyphMap> = {
  photo: 'image-outline', video: 'videocam-outline', animation: 'film-outline',
  video_note: 'videocam-outline', audio: 'musical-notes-outline',
  voice: 'mic-outline', document: 'document-outline', sticker: 'happy-outline',
};

function MediaTile({ task, index }: { task: QueueTask; index: number }) {
  const { session } = useControl();
  const [failed, setFailed] = useState(false);
  const item = task.items[index];
  const label = mediaLabel(item.type);
  const source = session && item.preview ? {
    uri: `${session.baseUrl}/api/control/queue/${task.id}/media/${index}/preview?v=${item.previewVersion || ''}`,
    headers: { Authorization: `Bearer ${session.token}` },
  } : null;

  return <View style={styles.tile} accessible accessibilityLabel={`${label}${item.fileName ? `, ${item.fileName}` : ''}`}>
    {source && !failed ? <Image source={source} style={styles.image} resizeMode="cover" onError={() => setFailed(true)} /> :
      <Ionicons name={icons[item.type] || 'attach-outline'} size={30} color={colors.accent} />}
    <Text style={styles.label} numberOfLines={1}>{item.fileName || label}</Text>
  </View>;
}

export function QueueMediaStrip({ task }: { task: QueueTask }) {
  const indexes = task.items.map((item, index) => item.type === 'text' ? -1 : index).filter((index) => index >= 0);
  if (!indexes.length) return null;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
    {indexes.map((index) => <MediaTile key={`${task.id}:${index}`} task={task} index={index} />)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  strip: { gap: 8, paddingTop: 11, paddingBottom: 2 },
  tile: { width: 96, height: 90, borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  image: { position: 'absolute', width: '100%', height: '100%' },
  label: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 5, paddingVertical: 4, backgroundColor: '#0B1420D9', color: colors.text, textAlign: 'center', fontSize: 10, fontWeight: '700' },
});
