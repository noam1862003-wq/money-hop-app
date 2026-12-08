import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, View, type DimensionValue } from 'react-native';
import { useApp } from '../state/AppContext';
import { colors, radius } from '../theme';
import { NATIVE_DRIVER, useReducedMotion } from '../utils/anim';
import GlassCard from './GlassCard';
import PressableScale from './PressableScale';
import Txt from './Txt';

export function Skeleton({ width = '100%', height = 16, style }: { width?: DimensionValue; height?: number; style?: object }) {
  const a = useState(() => new Animated.Value(0.35))[0];
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return; // static placeholder when the OS asks for reduced motion
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 0.8, duration: 700, useNativeDriver: NATIVE_DRIVER }),
        Animated.timing(a, { toValue: 0.35, duration: 700, useNativeDriver: NATIVE_DRIVER }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [a, reduced]);
  return <Animated.View style={[{ width, height, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.14)', opacity: a }, style]} />;
}

export function SkeletonList({ rows = 6 }: { rows?: number }) {
  return (
    <View style={{ gap: 12 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Skeleton width={36} height={36} style={{ borderRadius: 18 }} />
          <View style={{ flex: 1, gap: 6 }}>
            <Skeleton width="40%" height={14} />
            <Skeleton width="65%" height={11} />
          </View>
          <Skeleton width={70} height={18} />
        </View>
      ))}
    </View>
  );
}

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  const { t } = useApp();
  return (
    <GlassCard style={{ alignItems: 'center', gap: 10, paddingVertical: 28 }}>
      <Text style={{ fontSize: 40 }}>📡</Text>
      <Txt align="center" style={{ fontSize: 18, fontWeight: '800' }}>
        {t('errorTitle')}
      </Txt>
      <Txt dim align="center">
        {t('errorBody')}
      </Txt>
      <PressableScale onPress={onRetry} style={styles.retry} testID="retry">
        <Text style={styles.retryTxt}>↻ {t('retry')}</Text>
      </PressableScale>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  retry: { marginTop: 6, backgroundColor: colors.gold, paddingHorizontal: 22, paddingVertical: 11, borderRadius: radius.pill },
  retryTxt: { color: colors.navy, fontWeight: '800', fontSize: 15 },
});
