import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, radius } from '../theme';

type Props = { style?: StyleProp<ViewStyle>; children?: React.ReactNode; gold?: boolean; gradient?: readonly [string, string, ...string[]] };

export default function GlassCard({ style, children, gold, gradient }: Props) {
  return (
    <View style={[styles.card, gold && styles.gold, style]}>
      <LinearGradient
        colors={gradient ?? ['rgba(255,255,255,0.10)', 'rgba(255,255,255,0.03)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: 'rgba(8,30,52,0.55)',
    overflow: 'hidden',
    padding: 16,
  },
  gold: { borderColor: colors.goldBorder },
});
