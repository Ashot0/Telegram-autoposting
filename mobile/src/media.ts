import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { fetch } from 'expo/fetch';
import { videoDocument } from './videoDocument';

export async function prepareMedia(uri: string, token: string, isVideo: boolean, signal: AbortSignal) {
  const response = await fetch(uri, { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || `Не удалось загрузить медиа (HTTP ${response.status}).`);
  }
  const type = response.headers.get('content-type')?.split(';')[0] || '';
  if (!(isVideo ? type === 'video/mp4' : ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(type))) throw new Error('Формат медиа не поддерживается.');
  if (Number(response.headers.get('content-length')) > 20 * 1024 * 1024) throw new Error('Файл превышает 20 МБ.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (signal.aborted) throw new Error('Загрузка отменена.');
  if (bytes.length > 20 * 1024 * 1024) throw new Error('Файл превышает 20 МБ.');
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    return { uri: url, dispose: () => URL.revokeObjectURL(url) };
  }
  const extension = isVideo ? 'mp4' : type.split('/')[1];
  const file = new File(Paths.cache, `autopost-${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`);
  let player: File | undefined;
  file.create();
  try {
    file.write(bytes);
    if (isVideo) {
      player = new File(Paths.cache, `autopost-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
      player.create();
      player.write(videoDocument(await file.base64()));
      file.delete();
    }
    return { uri: player?.uri || file.uri,
      dispose: () => { if (file.exists) file.delete(); if (player?.exists) player.delete(); } };
  } catch (error) { if (file.exists) file.delete(); if (player?.exists) player.delete(); throw error; }
}
