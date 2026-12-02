'use dom';

import type { DOMProps } from 'expo/dom';

export default function VideoPlayer({ uri, onError }: { uri: string; onError: () => Promise<void>; dom?: DOMProps }) {
  return <video src={uri} controls playsInline aria-label="Просмотр видео" onError={() => { void onError(); }}
    style={{ position: 'fixed', inset: 0, display: 'block', width: '100%', height: '100%', background: '#101A16', objectFit: 'contain' }} />;
}
