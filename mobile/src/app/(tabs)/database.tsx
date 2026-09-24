import { StyleSheet, Text, View } from 'react-native';
import { Empty, ListRow, Metric, Panel, Screen, SectionTitle, formatDate } from '../../components/Kit';
import { useControl } from '../../control';
import { colors } from '../../theme';

export default function Database() {
  const { status, database } = useControl();
  return <Screen title="База данных" eyebrow="MONGODB" subtitle="Очередь и отложенные отправки на сервере.">
    <View style={[styles.connection, { borderColor: status?.databaseConnected ? '#33725F' : '#795448' }]}><View style={[styles.dot, { backgroundColor: status?.databaseConnected ? colors.good : colors.warning }]} /><View><Text style={styles.connectionTitle}>{status?.databaseConnected ? 'MongoDB подключена' : 'MongoDB недоступна'}</Text><Text style={styles.connectionSub}>Состояние соединения с сервером данных</Text></View></View>
    <View style={styles.grid}><Metric label="ОЖИДАЮТ" value={database?.pending ?? '—'} foot="в очереди" /><Metric label="В РАБОТЕ" value={database?.processing ?? '—'} foot="обрабатываются" /><Metric label="ОТЛОЖЕНЫ" value={database?.scheduled ?? '—'} foot="по расписанию" /><Metric label="ОШИБКИ" value={database?.failed ?? '—'} foot="отложенные отправки" danger /></View>
    <SectionTitle title="Отложенные сообщения" />
    <Panel>{database?.recentScheduled.length ? database.recentScheduled.map((item) => <ListRow key={item._id} icon="time-outline" title={`Отправка ${formatDate(item.sendDate)}`} subtitle={`Статус: ${item.status || 'pending'} · создано ${formatDate(item.createdAt)}`} />) : <Empty title="Нет отложенных сообщений" detail="Запланированные публикации появятся здесь." />}</Panel>
    <Text style={styles.note}>Показаны первые 100 записей. Изменение расписания выполняется через Telegram-бота.</Text>
  </Screen>;
}

const styles = StyleSheet.create({
  connection: { backgroundColor: colors.surface, borderWidth: 1, borderRadius: 14, padding: 17, flexDirection: 'row', alignItems: 'center', gap: 12 }, dot: { width: 9, height: 9, borderRadius: 5 }, connectionTitle: { color: colors.text, fontSize: 14, fontWeight: '800' }, connectionSub: { color: colors.muted, fontSize: 11, marginTop: 4 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, note: { color: colors.faint, fontSize: 11, lineHeight: 16, marginTop: -4 },
});
