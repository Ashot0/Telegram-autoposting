import { Stack } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { ControlProvider, useControl } from '../control';
import { colors } from '../theme';

function Navigation() {
  const { restoring, session } = useControl();
  return <View style={{ flex: 1 }}><Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: colors.background } }}>
    <Stack.Protected guard={!session}><Stack.Screen name="connect" /></Stack.Protected>
    <Stack.Protected guard={!!session}><Stack.Screen name="(tabs)" /><Stack.Screen name="settings" options={{ presentation: 'modal' }} /></Stack.Protected>
  </Stack>{restoring ? <View style={styles.loading}><ActivityIndicator color={colors.accent} size="large" /></View> : null}</View>;
}

export default function RootLayout() {
  return <SafeAreaProvider><ControlProvider><StatusBar style="light" /><Navigation /></ControlProvider></SafeAreaProvider>;
}

const styles = StyleSheet.create({ loading: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' } });
