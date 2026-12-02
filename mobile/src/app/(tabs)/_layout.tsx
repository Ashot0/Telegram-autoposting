import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const icons: Record<string, keyof typeof Ionicons.glyphMap> = { index: 'leaf-outline', queue: 'layers-outline', scheduled: 'time-outline', database: 'server-outline', logs: 'receipt-outline', performance: 'pulse-outline' };

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return <Tabs screenOptions={({ route }) => ({ headerShown: false, animation: 'fade', tabBarActiveBackgroundColor: '#2B3D25', tabBarItemStyle: { borderRadius: 16, marginHorizontal: 3, marginVertical: 7 }, tabBarActiveTintColor: colors.accent, tabBarInactiveTintColor: colors.faint,
    tabBarStyle: { backgroundColor: '#111F18', borderTopColor: colors.border, height: 72 + insets.bottom, paddingTop: 2, paddingBottom: insets.bottom + 2 }, tabBarLabelStyle: { fontSize: 10, fontWeight: '700', paddingBottom: 5 },
    tabBarIcon: ({ color, size }) => <Ionicons name={icons[route.name] || 'ellipse-outline'} size={size} color={color} /> })}>
    <Tabs.Screen name="index" options={{ title: 'Обзор' }} />
    <Tabs.Screen name="queue" options={{ title: 'Очередь' }} />
    <Tabs.Screen name="scheduled" options={{ title: 'Отложенные' }} />
    <Tabs.Screen name="database" options={{ title: 'База' }} />
    <Tabs.Screen name="logs" options={{ title: 'Логи' }} />
    <Tabs.Screen name="performance" options={{ title: 'Метрики' }} />
  </Tabs>;
}
