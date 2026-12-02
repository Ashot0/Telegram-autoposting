export type Credentials = { baseUrl: string; token: string };
export type BotStatus = { botReady: boolean; paused: boolean; databaseConnected: boolean; queueCount: number | null; nextRun: string | null };
export type Metrics = { uptimeSeconds: number; cpuPercent: number; rssBytes: number; heapUsedBytes: number; heapTotalBytes: number; eventLoopP95Ms: number };
export type QueueTask = { id: string; createdAt: string; editVersion?: number; status: 'pending' | 'processing'; items: { type: string; text: string; fileName: string | null; fileSize: number | null; duration: number | null; preview: boolean; previewVersion: string | null; unavailableReason?: string }[] };
export type ScheduledTask = Omit<QueueTask, 'status'> & { sendDate: string; status: 'pending' | 'processing' | 'failed' };
export type EditPost = { editVersion: number; items?: { index?: number; uploadId?: string; type?: string; text: string }[]; sendDate?: string };
export type Scheduled = { _id: string; sendDate: string; status: string; createdAt: string };
export type Database = { pending: number; processing: number; scheduled: number; failed: number; recentScheduled: Scheduled[] };
export type LogEntry = { id: number; at: string; level: 'log' | 'info' | 'warn' | 'error'; message: string };
export const logLevelLabel = (level: LogEntry['level']) => ({ log: 'Событие', info: 'Информация', warn: 'Предупреждение', error: 'Ошибка' })[level];

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export function normalizeAddress(value: string) {
  let address: URL;
  try { address = new URL(value.trim()); }
  catch { throw new Error('Укажите корректный адрес сервера.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(address.hostname);
  if ((address.protocol !== 'https:' && !(local && address.protocol === 'http:')) ||
    address.username || address.password || address.search || address.hash || address.pathname !== '/') {
    throw new Error('Нужен HTTPS-адрес без пути. HTTP разрешён только для localhost.');
  }
  return address.origin;
}

export async function apiRequest<T>(credentials: Credentials, method: string, endpoint: string, body?: unknown, timeoutMs = 10000): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${credentials.baseUrl}/api/control${endpoint}`, {
      method,
      headers: { Authorization: `Bearer ${credentials.token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok) throw new ApiError(result.error || `Ошибка HTTP ${response.status}`, response.status);
    return result as T;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Сервер не ответил вовремя.');
    throw error;
  } finally { clearTimeout(timeout); }
}
