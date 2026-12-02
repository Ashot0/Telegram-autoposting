import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Button, Empty, ListRow, Metric, Panel, Screen, SectionTitle, formatDate } from '../../components/Kit';
import { useControl } from '../../control';
import { logLevelLabel } from '../../api';
import { colors } from '../../theme';
import { PondDecor } from '../../components/PondMark';

export default function Overview() {
  const { status, database, queue, logs, pause, sendNext } = useControl();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const toggle = async () => {
    if (busy || !status) return;
    setBusy(true);
    try { await pause(!status.paused); setMessage(status.paused ? 'Автоотправка возобновлена.' : 'Автоотправка приостановлена.'); }
    catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  };

  const confirmSend = () => Alert.alert('Отправить следующий пост?', 'Первый ожидающий пост будет сразу опубликован в канале.', [
    { text: 'Отмена', style: 'cancel' },
    { text: 'Отправить', onPress: async () => {
      setBusy(true);
      try {
        const result = await sendNext();
        setMessage({ sent: 'Пост отправлен.', empty: 'Очередь пуста.', paused: 'Сначала снимите паузу.' }[result] || 'Команда выполнена.');
      } catch (error) { setMessage((error as Error).message); }
      finally { setBusy(false); }
    } },
  ]);

  const running = Boolean(status?.botReady);
  const healthy = running && !status?.paused;
  return <Screen title="Обзор системы" eyebrow="ЦЕНТР УПРАВЛЕНИЯ" subtitle="Состояние бота и публикаций в реальном времени.">
    <LinearGradient colors={['#356240', '#284a31', '#223b28']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
      <PondDecor />
      <View style={styles.heroTop}><View style={[styles.dot, { backgroundColor: healthy ? colors.good : colors.warning }]} /><Text style={styles.heroLabel}>СОСТОЯНИЕ БОТА</Text><Ionicons name="paper-plane-outline" size={27} color="#b9d1a8" style={{ marginLeft: 'auto' }} /></View>
      <Text style={styles.heroTitle}>{running ? status?.paused ? 'Публикации на паузе' : 'Бот работает стабильно' : 'Бот запускается'}</Text>
      <Text style={styles.heroCopy}>{running ? status?.paused ? 'Очередь сохранена. Автоматическая отправка остановлена.' : 'Публикации идут по расписанию.' : 'Сервер доступен, ожидаем запуска Telegram-бота.'}</Text>
      <View style={styles.heroActions}><View style={{ flex: 1 }}><Button title={status?.paused ? 'Возобновить' : 'Пауза'} icon={status?.paused ? 'play-outline' : 'pause-outline'} onPress={toggle} busy={busy} disabled={!running} /></View><View style={{ flex: 1 }}><Button title="Отправить пост" icon="send-outline" variant="secondary" onPress={confirmSend} disabled={busy || !running || status?.paused || !status?.queueCount} /></View></View>
    </LinearGradient>
    {message ? <Panel style={styles.message}><Text style={styles.messageText}>{message}</Text></Panel> : null}
    <View style={styles.grid}><Metric label="В ОЧЕРЕДИ" value={status?.queueCount ?? '—'} foot="ждут отправки" /><Metric label="БАЗА ДАННЫХ" value={status?.databaseConnected ? 'На связи' : 'Нет связи'} foot="MongoDB" /><Metric label="ОТЛОЖЕНЫ" value={database?.scheduled ?? '—'} foot="по расписанию" /><Metric label="ОТПРАВКА" value={formatDate(status?.nextRun, true)} foot="следующая" /></View>
    <SectionTitle title="Следующие в очереди" action="Все" onAction={() => router.push('/queue')} />
    <Panel>{queue.length ? queue.slice(0, 3).map((task) => <ListRow key={task.id} icon={task.items.length > 1 ? 'albums-outline' : 'paper-plane-outline'} title={task.items.map((item) => item.type).join(', ') || 'Сообщение'} subtitle={task.items.map((item) => item.text).filter(Boolean).join(' · ') || task.status} right={formatDate(task.createdAt, true)} />) : <Empty title="Очередь пуста" detail="Новые посты появятся после отправки боту." />}</Panel>
    <SectionTitle title="Последние события" action="Все" onAction={() => router.push('/logs')} />
    <Panel>{logs.length ? logs.slice(-3).reverse().map((entry) => <ListRow key={entry.id} icon={entry.level === 'error' ? 'alert-circle-outline' : 'document-text-outline'} title={entry.message} subtitle={logLevelLabel(entry.level)} right={new Date(entry.at).toLocaleTimeString('ru-RU')} />) : <Empty title="Событий пока нет" detail="Логи текущего запуска появятся здесь." />}</Panel>
  </Screen>;
}

const styles = StyleSheet.create({
  hero: { overflow: 'hidden', borderRadius: 26, borderColor: '#426d4d', borderWidth: 1, padding: 23, minHeight: 225, justifyContent: 'space-between' }, heroTop: { flexDirection: 'row', alignItems: 'center', gap: 8 }, dot: { width: 8, height: 8, borderRadius: 4 }, heroLabel: { color: '#c7d5bd', fontSize: 10, fontWeight: '900', letterSpacing: 1.4 }, heroTitle: { color: '#FFF', fontSize: 25, fontWeight: '900', marginTop: 13 }, heroCopy: { color: '#d1dbca', fontSize: 12, marginTop: 6, lineHeight: 18 }, heroActions: { flexDirection: 'row', gap: 9, marginTop: 23 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, message: { paddingVertical: 11 }, messageText: { color: colors.accent, fontSize: 12 },
});
