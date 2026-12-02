import type { StyleProp, ViewStyle } from 'react-native';

export default function VideoPlayer({ uri, onError }: { uri: string; onError: () => Promise<void>; style?: StyleProp<ViewStyle> }) {
  return <video src={uri} controls playsInline aria-label="Просмотр видео" onError={() => { void onError(); }}
    style={{ position: 'fixed', inset: 0, display: 'block', width: '100%', height: '100%', background: '#101A16', objectFit: 'contain' }} />;
}
