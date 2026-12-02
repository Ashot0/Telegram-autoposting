import { StyleSheet, View } from 'react-native';
import { colors } from '../theme';

// Original geometric mark: no image files or third-party artwork.
export function PondMark({ size = 44 }: { size?: number }) {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
    <View style={[styles.head, { left: size * .12, top: size * .3, width: size * .76, height: size * .55, borderRadius: size * .26 }]} />
    {[.19, .59].map((left) => <View key={left} style={[styles.eye, { left: size * left, top: size * .17, width: size * .23, height: size * .27, borderRadius: size * .13 }]}><View style={[styles.pupil, { width: size * .075, height: size * .11, borderRadius: size * .05 }]} /></View>)}
    <View style={[styles.smile, { width: size * .27, height: size * .13, left: size * .365, top: size * .54, borderBottomLeftRadius: size * .14, borderBottomRightRadius: size * .14 }]} />
  </View>;
}

export function PondDecor() {
  return <View pointerEvents="none" accessible={false} style={styles.lake}>
    <View style={styles.rippleOuter} /><View style={styles.rippleInner} /><View style={styles.lily}><PondMark size={68} /></View>
    <View style={styles.leaf} /><View style={styles.firefly} />
  </View>;
}

const styles = StyleSheet.create({ head: { position: 'absolute', backgroundColor: colors.accent }, eye: { position: 'absolute', backgroundColor: colors.accent, justifyContent: 'center', alignItems: 'center' }, pupil: { backgroundColor: colors.accentDark }, smile: { position: 'absolute', borderBottomWidth: 2, borderColor: colors.accentDark }, lake: { position: 'absolute', right: -36, top: 12, width: 210, height: 190, opacity: .18, transform: [{ rotate: '-15deg' }] }, rippleOuter: { position: 'absolute', left: 0, top: 50, width: 210, height: 120, borderWidth: 1, borderColor: colors.accent, borderRadius: 110 }, rippleInner: { position: 'absolute', left: 25, top: 66, width: 160, height: 86, borderWidth: 1, borderColor: colors.accent, borderRadius: 90 }, lily: { position: 'absolute', left: 60, top: 47, width: 90, height: 90, borderRadius: 45, alignItems: 'center', justifyContent: 'center', backgroundColor: '#4D653B' }, leaf: { position: 'absolute', left: 15, top: 30, width: 40, height: 20, backgroundColor: colors.accent, borderTopRightRadius: 30, borderBottomLeftRadius: 30, transform: [{ rotate: '-30deg' }] }, firefly: { position: 'absolute', left: 145, top: 25, width: 5, height: 5, borderRadius: 3, backgroundColor: colors.accent } });
