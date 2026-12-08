import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '../theme';
import { flagOf } from '../utils/currencies';
import PressableScale from './PressableScale';

type Props = { code: string; onPress?: () => void; label?: string; style?: StyleProp<ViewStyle>; testID?: string; big?: boolean };

/** Flag + code pill that opens a picker. */
export default function CurrencyChip({ code, onPress, label, style, testID, big }: Props) {
  return (
    <PressableScale onPress={onPress} style={[styles.chip, big && styles.big, style]} testID={testID} accessibilityLabel={label ? `${label}: ${code}` : code}>
      <Text style={[styles.flag, big && { fontSize: 24 }]}>{flagOf(code)}</Text>
      <View>
        {label ? <Text style={styles.label}>{label}</Text> : null}
        <Text style={[styles.code, big && { fontSize: 18 }]}>{code}</Text>
      </View>
      <Text style={styles.caret}>▾</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.cardStrong,
    borderWidth: 1,
    borderColor: colors.border,
  },
  big: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: radius.md },
  flag: { fontSize: 20 },
  label: { color: colors.textFaint, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5 },
  code: { color: colors.text, fontSize: 15, fontWeight: '800', letterSpacing: 0.5 },
  caret: { color: colors.gold, fontSize: 12 },
});
