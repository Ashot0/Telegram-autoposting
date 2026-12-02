import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { apiRequest, ApiError, normalizeAddress, type BotStatus, type Credentials, type Database, type LogEntry, type Metrics, type QueueTask, type ScheduledTask } from './api';

const STORAGE_KEY = 'autopost-control-session';
type Data = { status: BotStatus | null; metrics: Metrics | null; database: Database | null; queue: QueueTask[]; scheduled: ScheduledTask[]; scheduledTotal: number; logs: LogEntry[] };
const initialData: Data = { status: null, metrics: null, database: null, queue: [], scheduled: [], scheduledTotal: 0, logs: [] };
type ControlContextValue = Data & {
  session: Credentials | null;
  restoring: boolean;
  refreshing: boolean;
  updatedAt: Date | null;
  error: string | null;
  connect: (address: string, token: string) => Promise<void>;
  disconnect: () => Promise<void>;
  refresh: () => Promise<void>;
  pause: (paused: boolean) => Promise<void>;
  sendNext: () => Promise<string>;
  deleteTask: (id: string) => Promise<void>;
  saveProfile: () => Promise<void>;
};

const ControlContext = createContext<ControlContextValue | null>(null);

export function ControlProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Credentials | null>(null);
  const sessionRef = useRef<Credentials | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Data>(initialData);
  const logCursor = useRef(0);

  const refresh = useCallback(async () => {
    const active = sessionRef.current;
    if (!active || refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      const results = await Promise.allSettled([
        apiRequest<BotStatus>(active, 'GET', '/status'),
        apiRequest<Metrics>(active, 'GET', '/metrics'),
        apiRequest<Database>(active, 'GET', '/database'),
        apiRequest<{ tasks: QueueTask[] }>(active, 'GET', '/queue'),
        apiRequest<{ entries: LogEntry[] }>(active, 'GET', `/logs?after=${logCursor.current}`),
        apiRequest<{ tasks: ScheduledTask[]; total: number }>(active, 'GET', '/scheduled'),
      ]);
      if (sessionRef.current !== active) return;
      const status = results[0].status === 'fulfilled' ? results[0].value : null;
      const metrics = results[1].status === 'fulfilled' ? results[1].value : null;
      const database = results[2].status === 'fulfilled' ? results[2].value : null;
      const queue = results[3].status === 'fulfilled' ? results[3].value : null;
      const logs = results[4].status === 'fulfilled' ? results[4].value : null;
      const scheduled = results[5].status === 'fulfilled' ? results[5].value : null;
      if (logs) for (const entry of logs.entries) logCursor.current = Math.max(logCursor.current, entry.id);
      setData((previous) => ({
        status: status || previous.status,
        metrics: metrics || previous.metrics,
        database: database || previous.database,
        queue: queue ? queue.tasks : previous.queue,
        scheduled: scheduled ? scheduled.tasks : previous.scheduled,
        scheduledTotal: scheduled ? scheduled.total : previous.scheduledTotal,
        logs: logs ? [...previous.logs, ...logs.entries].slice(-100) : previous.logs,
      }));
      setUpdatedAt(new Date());
      const failure = results.find((result) => result.status === 'rejected');
      if (failure?.status === 'rejected' && failure.reason instanceof ApiError && failure.reason.status === 401) {
        sessionRef.current = null;
        setSession(null);
        await SecureStore.deleteItemAsync(STORAGE_KEY);
        setError('Токен больше не подходит. Подключитесь заново.');
      } else setError(failure?.status === 'rejected' ? `Часть данных недоступна: ${failure.reason.message}` : null);
    } catch (caught) { setError((caught as Error).message); }
    finally { refreshingRef.current = false; setRefreshing(false); }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await SecureStore.getItemAsync(STORAGE_KEY);
        if (saved && active) {
          const credentials = JSON.parse(saved) as Credentials;
          credentials.baseUrl = normalizeAddress(credentials.baseUrl);
          if (!credentials.token) throw new Error('Сохранённый токен пуст.');
          if (active) { sessionRef.current = credentials; setSession(credentials); }
        }
      } catch (caught) { if (active) setError(`Не удалось восстановить подключение: ${(caught as Error).message}`); }
      finally { if (active) setRestoring(false); }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!session) return;
    refresh();
    const timer = setInterval(() => { if (AppState.currentState === 'active') refresh(); }, 5000);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [session, refresh]);

  const connect = async (address: string, token: string) => {
    const credentials = { baseUrl: normalizeAddress(address), token: token.trim() };
    if (!credentials.token) throw new Error('Введите токен доступа.');
    await apiRequest<BotStatus>(credentials, 'GET', '/status');
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(credentials));
    logCursor.current = 0;
    setData(initialData);
    setError(null);
    sessionRef.current = credentials;
    setSession(credentials);
  };

  const disconnect = async () => {
    try { await SecureStore.deleteItemAsync(STORAGE_KEY); }
    catch (caught) { setError(`Не удалось удалить токен: ${(caught as Error).message}`); return; }
    sessionRef.current = null;
    setSession(null);
    setData(initialData);
    setUpdatedAt(null);
    logCursor.current = 0;
    setError(null);
  };

  const requireSession = () => {
    if (!sessionRef.current) throw new Error('Сначала подключитесь к серверу.');
    return sessionRef.current;
  };

  const pause = async (paused: boolean) => {
    const result = await apiRequest<{ paused: boolean }>(requireSession(), 'POST', '/pause', { paused });
    setData((previous) => ({ ...previous, status: previous.status ? { ...previous.status, paused: result.paused } : null }));
    await refresh();
  };

  const sendNext = async () => {
    const result = await apiRequest<{ status: string }>(requireSession(), 'POST', '/send-next');
    await refresh();
    return result.status;
  };

  const deleteTask = async (id: string) => {
    if (!/^[a-f\d]{24}$/i.test(id)) throw new Error('Неверный ID записи.');
    await apiRequest(requireSession(), 'DELETE', `/queue/${id}`);
    await refresh();
  };

  const saveProfile = async () => {
    const profile = await apiRequest<object>(requireSession(), 'POST', '/profile', undefined, 20000);
    const file = new File(Paths.cache, `bot-${Date.now()}.cpuprofile`);
    file.create();
    file.write(JSON.stringify(profile));
    if (!await Sharing.isAvailableAsync()) throw new Error('На этом устройстве недоступно сохранение файла.');
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Сохранить CPU-профиль' });
  };

  return <ControlContext.Provider value={{ ...data, session, restoring, refreshing, updatedAt, error, connect, disconnect, refresh, pause, sendNext, deleteTask, saveProfile }}>{children}</ControlContext.Provider>;
}

export function useControl() {
  const context = useContext(ControlContext);
  if (!context) throw new Error('ControlProvider не найден');
  return context;
}
