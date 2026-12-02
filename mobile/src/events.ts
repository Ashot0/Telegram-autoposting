import { fetch } from 'expo/fetch';
import { ApiError, type Credentials } from './api';

export async function streamControl(credentials: Credentials, onEvent: (event: string, data: unknown) => void, signal: AbortSignal) {
  const response = await fetch(`${credentials.baseUrl}/api/control/events`, {
    headers: { Authorization: `Bearer ${credentials.token}`, Accept: 'text/event-stream' }, redirect: 'error', signal,
  });
  if (!response.ok) throw new ApiError('Не удалось подключить обновления сервера.', response.status);
  if (!response.body) throw new Error('Сервер не поддерживает поток обновлений.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      if (buffer.length > 65536) throw new Error('Некорректный поток обновлений.');
      let end;
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const event = frame.split('\n').find((line) => line.startsWith('event:'))?.slice(6).trim();
        const data = frame.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
        if (event === 'refresh' || event === 'metrics') onEvent(event, data ? JSON.parse(data) : {});
      }
    }
    if (!signal.aborted) throw new Error('Соединение обновлений закрыто.');
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
