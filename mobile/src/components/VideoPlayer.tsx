import { WebView } from '@expo/dom-webview';
import type { StyleProp, ViewStyle } from 'react-native';

export default function VideoPlayer({ uri, onError, style }: { uri: string; onError: () => Promise<void>; style?: StyleProp<ViewStyle> }) {
  return <WebView source={{ uri }} style={style} containerStyle={style} scrollEnabled={false} allowsInlineMediaPlayback
    useExpoModulesBridge={false} mediaPlaybackRequiresUserAction
    onMessage={(event) => { if (event.nativeEvent.data === 'video-error') void onError(); }}
    onRenderProcessGone={() => { void onError(); }} onContentProcessDidTerminate={() => { void onError(); }} />;
}
