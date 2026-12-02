export function videoDocument(base64: string) {
  // Only app-generated media is embedded; no server token or remote URL enters the WebView.
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) throw new Error('Некорректные данные видео.');
  return `<!doctype html><html lang="ru"><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; media-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><style>html,body{margin:0;width:100%;height:100%;background:#101A16}video{width:100%;height:100%;object-fit:contain}</style></head><body><video src="data:video/mp4;base64,${base64}" controls playsinline aria-label="Просмотр видео" onerror="window.ReactNativeWebView.postMessage('video-error')"></video></body></html>`;
}
