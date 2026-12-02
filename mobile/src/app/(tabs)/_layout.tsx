import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme';

const icons: Record<string, keyof typeof Ionicons.glyphMap> = { index: 'grid-outline', queue: 'list-outline', scheduled: 'time-outline', database: 'server-outline', logs: 'document-text-outline', performance: 'speedometer-outline' };

export default function TabsLayout() {
  return <Tabs screenOptions={({ route }) => ({ headerShown: false, tabBarActiveTintColor: colors.accent, tabBarInactiveTintColor: colors.faint,
    tabBarStyle: { backgroundColor: '#101C2B', borderTopColor: colors.border, height: 65, paddingTop: 7 }, tabBarLabelStyle: { fontSize: 10, fontWeight: '700', paddingBottom: 5 },
    tabBarIcon: ({ color, size }) => <Ionicons name={icons[route.name] || 'ellipse-outline'} size={size} color={color} /> })}>
    <Tabs.Screen name="index" options={{ title: 'Обзор' }} />
    <Tabs.Screen name="queue" options={{ title: 'Очередь' }} />
    <Tabs.Screen name="scheduled" options={{ title: 'Отложенные' }} />
    <Tabs.Screen name="database" options={{ title: 'База' }} />
    <Tabs.Screen name="logs" options={{ title: 'Логи' }} />
    <Tabs.Screen name="performance" options={{ title: 'Метрики' }} />
  </Tabs>;
}
