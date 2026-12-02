import type { ReactNode } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useAnimatedValue, type GestureResponderEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useControl } from '../control';
import { colors } from '../theme';
import { Reveal, useReducedMotion } from './Motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function formatDate(value?: string | null, short = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ru-RU', short ? { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' } : undefined);
}

export function bytes(value?: number | null) { return typeof value === 'number' ? `${(value / 1024 / 1024).toFixed(1)} МБ` : '—'; }

export function Button({ title, onPress, variant = 'primary', icon, disabled = false, busy = false }: {
  title: string; onPress: (event: GestureResponderEvent) => void; variant?: 'primary' | 'secondary' | 'danger'; icon?: keyof typeof Ionicons.glyphMap; disabled?: boolean; busy?: boolean;
}) {
  const scale = useAnimatedValue(1);
  const reduced = useReducedMotion();
  const animate = (value: number) => { if (!reduced) Animated.spring(scale, { toValue: value, speed: 35, bounciness: 5, useNativeDriver: Platform.OS !== 'web' }).start(); };
  return <AnimatedPressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled || busy} onPress={onPress} onPressIn={() => animate(.97)} onPressOut={() => animate(1)}
    style={[styles.button, variant === 'secondary' && styles.buttonSecondary, variant === 'danger' && styles.buttonDanger, (disabled || busy) && { opacity: .62 }, { transform: [{ scale }] }]}>
    {busy ? <ActivityIndicator size="small" color={variant === 'primary' ? colors.accentDark : colors.text} /> : icon ? <Ionicons name={icon} size={18} color={variant === 'primary' ? colors.accentDark : colors.text} /> : null}
    <Text style={[styles.buttonText, variant !== 'primary' && { color: colors.text }]}>{title}</Text>
  </AnimatedPressable>;
}

export function Screen({ title, eyebrow, subtitle, children, right }: { title: string; eyebrow: string; subtitle?: string; children: ReactNode; right?: ReactNode }) {
  const { refresh, refreshing, error, updatedAt } = useControl();
  const insets = useSafeAreaInsets();
  return <View style={styles.screen}><LinearGradient pointerEvents="none" colors={['#273B2590', '#12181400']} style={styles.ambient} /><ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 15 }]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}>
    <View style={styles.screenTop}><View style={{ flex: 1 }}><Text style={styles.eyebrow}>{eyebrow}</Text><Text style={styles.title}>{title}</Text>{subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}</View>{right || <Pressable onPress={() => router.navigate('/settings')} accessibilityRole="button" accessibilityLabel="Подключение" style={styles.settings}><Ionicons name="settings-outline" size={20} color={colors.muted} /></Pressable>}</View>
    {error ? <View style={styles.error}><Ionicons name="alert-circle-outline" size={17} color={colors.danger} /><Text style={styles.errorText}>{error}</Text></View> : null}
    {children}
    <Text style={styles.updated}>{updatedAt ? `Обновлено ${updatedAt.toLocaleTimeString('ru-RU')}` : 'Потяните вниз, чтобы обновить'}</Text>
  </ScrollView></View>;
}

export function Panel({ children, style }: { children: ReactNode; style?: object }) { return <Reveal style={[styles.panel, style]}>{children}</Reveal>; }
export function Eyebrow({ children }: { children: ReactNode }) { return <Text style={styles.eyebrow}>{children}</Text>; }
export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{title}</Text>{action && onAction ? <Pressable onPress={onAction}><Text style={styles.link}>{action} →</Text></Pressable> : null}</View>;
}
export function Metric({ label, value, foot, danger = false }: { label: string; value: string | number; foot?: string; danger?: boolean }) {
  return <Panel style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={[styles.metricValue, danger && { color: colors.danger }]} numberOfLines={1}>{value}</Text>{foot ? <Text style={styles.metricFoot}>{foot}</Text> : null}</Panel>;
}
export function Empty({ title, detail }: { title: string; detail: string }) {
  return <View style={styles.empty}><Ionicons name="layers-outline" size={25} color={colors.faint} /><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyDetail}>{detail}</Text></View>;
}
export function ListRow({ icon, title, subtitle, right, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string; right?: string; onPress?: () => void }) {
  return <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.listRow, pressed && { opacity: .65 }]}><View style={styles.rowIcon}><Ionicons name={icon} size={19} color={colors.accent} /></View><View style={{ flex: 1 }}><Text style={styles.rowTitle} numberOfLines={1}>{title}</Text><Text style={styles.rowSubtitle} numberOfLines={2}>{subtitle}</Text></View>{right ? <Text style={styles.rowRight}>{right}</Text> : null}{onPress ? <Ionicons name="chevron-forward" size={17} color={colors.faint} /> : null}</Pressable>;
}

const styles = StyleSheet.create({
  ambient: { position: 'absolute', top: 0, right: 0, left: 0, height: 340 },
  screen: { flex: 1, backgroundColor: colors.background }, content: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 35, gap: 16, maxWidth: 720, width: '100%', alignSelf: 'center' },
  screenTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 5 }, eyebrow: { color: colors.accent, fontSize: 10, fontWeight: '800', letterSpacing: 2 }, title: { color: colors.text, fontSize: 32, fontWeight: '800', marginTop: 8, letterSpacing: -.6 }, subtitle: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
  settings: { height: 40, width: 40, borderRadius: 11, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  error: { backgroundColor: '#48292D', borderColor: '#845159', borderWidth: 1, borderRadius: 12, padding: 12, flexDirection: 'row', gap: 9 }, errorText: { color: '#FFD3D0', fontSize: 12, lineHeight: 18, flex: 1 },
  panel: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 22, padding: 20, shadowColor: '#000', shadowOpacity: .1, shadowRadius: 20, shadowOffset: { width: 0, height: 8 } },
  button: { backgroundColor: colors.accent, borderWidth: 1, borderColor: '#DFEDAC', minHeight: 48, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 15 }, buttonSecondary: { backgroundColor: colors.surfaceRaised, borderColor: '#475e4d', borderWidth: 1 }, buttonDanger: { backgroundColor: '#613940', borderColor: '#965159', borderWidth: 1 }, buttonText: { color: colors.accentDark, fontSize: 14, fontWeight: '800' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }, sectionTitle: { fontSize: 18, fontWeight: '800', color: colors.text }, link: { color: colors.accent, fontSize: 12, fontWeight: '800' },
  metric: { flex: 1, minWidth: 145, minHeight: 123 }, metricLabel: { color: colors.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.4 }, metricValue: { color: colors.text, fontSize: 24, fontWeight: '800', marginTop: 17 }, metricFoot: { color: colors.faint, fontSize: 11, marginTop: 4 },
  empty: { alignItems: 'center', paddingVertical: 35, paddingHorizontal: 15 }, emptyTitle: { color: colors.text, fontWeight: '700', marginTop: 10 }, emptyDetail: { color: colors.muted, textAlign: 'center', fontSize: 12, lineHeight: 18, marginTop: 5 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13, borderBottomColor: colors.border, borderBottomWidth: 1 }, rowIcon: { height: 37, width: 37, borderRadius: 10, backgroundColor: '#2b4632', alignItems: 'center', justifyContent: 'center' }, rowTitle: { color: colors.text, fontSize: 13, fontWeight: '700' }, rowSubtitle: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 4 }, rowRight: { color: colors.faint, fontSize: 10 }, updated: { color: colors.faint, fontSize: 11, textAlign: 'center', marginTop: 4 },
});
