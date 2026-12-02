import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { colors } from '../theme';

function NativeVideo({ uri, token }: { uri: string; token: string }) {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    (async () => {
      try {
        const response = await fetch(uri, { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: controller.signal });
        if (!response.ok) throw new Error('Видео недоступно или превышает 20 МБ.');
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (controller.signal.aborted) return;
        const file = new File(Paths.cache, 'autopost-preview.mp4');
        file.create({ overwrite: true });
        file.write(bytes);
        if (!await Sharing.isAvailableAsync()) throw new Error('На устройстве недоступно открытие видео через системное меню.');
        await Sharing.shareAsync(file.uri, { mimeType: 'video/mp4', dialogTitle: 'Открыть или сохранить видео' });
      } catch (caught) { if (!controller.signal.aborted) setError((caught as Error).message); }
      finally { clearTimeout(timer); setLoading(false); }
    })();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [uri, token]);
  return <View style={styles.media}>{loading ? <ActivityIndicator color={colors.accent} /> : null}<Text style={error ? styles.error : styles.message}>{error || (loading ? 'Загружаем видео…' : 'Видео подготовлено для открытия в системном меню.')}</Text></View>;
}

export function MediaViewer({ uri, token, isVideo, title, onClose }: {
  uri: string; token: string; isVideo: boolean; title: string; onClose: () => void;
}) {
  const [webUri, setWebUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    let objectUrl: string | null = null;
    (async () => {
      try {
        const response = await fetch(uri, { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: controller.signal });
        if (!response.ok) throw new Error('Медиа недоступно или превышает 20 МБ.');
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setWebUri(objectUrl);
      } catch { if (!controller.signal.aborted) setError('Не удалось загрузить медиа.'); }
      finally { clearTimeout(timer); }
    })();
    return () => { controller.abort(); clearTimeout(timer); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [uri, token]);
  const source = Platform.OS === 'web' ? webUri && { uri: webUri } : { uri, headers: { Authorization: `Bearer ${token}` } };
  return <Modal visible animationType="fade" onRequestClose={onClose}>
    <View style={styles.screen}>
      <View style={styles.header}><Text style={styles.title} numberOfLines={1}>{title}</Text><Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Закрыть просмотр медиа" style={styles.close}><Text style={styles.closeText}>Закрыть</Text></Pressable></View>
      {error ? <Text style={styles.error}>{error}</Text> : source ? isVideo ? Platform.OS === 'web'
        ? <video src={webUri || undefined} controls playsInline style={{ width: '100%', flex: 1, minHeight: 280 }} />
        : <NativeVideo uri={uri} token={token} /> : <View style={styles.media}>
        <Image source={source} style={styles.media} resizeMode="contain" onLoadEnd={() => setLoading(false)} onError={() => setError('Не удалось открыть фото.')} />
        {loading ? <ActivityIndicator style={styles.spinner} color={colors.accent} /> : null}
      </View> : <ActivityIndicator color={colors.accent} />}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingTop: 48, paddingBottom: 24 }, header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 16 }, title: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '700' }, close: { padding: 12 }, closeText: { color: colors.accent }, media: { flex: 1, width: '100%' }, spinner: { position: 'absolute', top: '45%', left: '45%' }, error: { color: colors.danger, fontSize: 14, padding: 20 }, message: { color: colors.text, padding: 20 },
});
