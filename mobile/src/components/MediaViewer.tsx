import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { prepareMedia } from '../media';
import { colors } from '../theme';
import VideoPlayer from './VideoPlayer';

export function MediaViewer({ uri, token, isVideo, title, onClose }: {
  uri: string; token: string; isVideo: boolean; title: string; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let dispose: (() => void) | undefined;
    const timer = setTimeout(() => controller.abort(), 35000);
    prepareMedia(uri, token, isVideo, controller.signal).then((media) => {
      if (!active) { media.dispose(); return; }
      dispose = media.dispose;
      setSource(media.uri);
    }).catch((caught) => {
      if (active) { setError(controller.signal.aborted ? 'Сервер не ответил вовремя. Попробуйте ещё раз.' : caught.message); setLoading(false); }
    }).finally(() => clearTimeout(timer));
    return () => { active = false; controller.abort(); clearTimeout(timer); dispose?.(); };
  }, [uri, token, isVideo]);
  return <Modal visible animationType="fade" onRequestClose={onClose}>
    <View style={[styles.screen, { paddingTop: insets.top + 10, paddingBottom: insets.bottom }]}>
      <View style={styles.header}><Text style={styles.title} numberOfLines={1}>{title}</Text><Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Закрыть просмотр медиа" style={styles.close}><Text style={styles.closeText}>Закрыть</Text></Pressable></View>
      {error ? <Text style={styles.error}>{error}</Text> : source ? isVideo
        ? <VideoPlayer uri={source} dom={{ style: styles.media, scrollEnabled: false, allowsInlineMediaPlayback: true }} onError={async () => setError('Не удалось воспроизвести видео.')} />
        : <View style={styles.media}><Image source={{ uri: source }} style={styles.media} resizeMode="contain" onLoadEnd={() => setLoading(false)} onError={() => setError('Не удалось открыть фото.')} />{loading ? <ActivityIndicator style={styles.spinner} color={colors.accent} /> : null}</View>
        : <ActivityIndicator color={colors.accent} />}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 16 }, title: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '700' }, close: { padding: 12 }, closeText: { color: colors.accent }, media: { flex: 1, width: '100%' }, spinner: { position: 'absolute', top: '45%', left: '45%' }, error: { color: colors.danger, fontSize: 14, padding: 20 },
});
