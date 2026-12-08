/**
 * PERF (2.1.0): the intro no longer slides/hops a static cut-out. Hoppy is the
 * flipbook (idle → waves via the tap clip); only the container fades (native driver,
 * one-shot). Everything below it in the tree is paused until the intro finishes,
 * so the home walk-in and first render don't compete with it.
 */
import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors } from '../theme';
import { NATIVE_DRIVER } from '../utils/anim';
import BrandLogo from './BrandLogo';
import Mascot from './Mascot';

const WAVE_AT = 450;

/** ~2.3 s intro: Hoppy fades in, waves, title pops, fade out. */
export default function Intro({ onDone }: { onDone: () => void }) {
  const appear = useState(() => new Animated.Value(0))[0];
  const title = useState(() => new Animated.Value(0))[0];
  const fade = useState(() => new Animated.Value(1))[0];
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const d = NATIVE_DRIVER;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      onDone();
    };
    const anim = Animated.sequence([
      Animated.timing(appear, { toValue: 1, duration: 350, easing: Easing.out(Easing.cubic), useNativeDriver: d }),
      Animated.delay(250),
      Animated.timing(title, { toValue: 1, duration: 450, easing: Easing.out(Easing.back(1.6)), useNativeDriver: d }),
      Animated.delay(850),
      Animated.timing(fade, { toValue: 0, duration: 300, useNativeDriver: d }),
    ]);
    const waveTimer = setTimeout(() => setTick(1), WAVE_AT);
    anim.start(({ finished }) => {
      if (finished) finish();
    });
    // Safety net: never block the app if animations are throttled.
    const safety = setTimeout(finish, 3500);
    return () => {
      clearTimeout(waveTimer);
      clearTimeout(safety);
      anim.stop();
    };
  }, [appear, title, fade, onDone]);

  const titleScale = title.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade, zIndex: 100 }]} pointerEvents="none" testID="intro">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.navy }]} />
      <View style={styles.center}>
        <Animated.View style={{ opacity: appear }}>
          <Mascot size={210} mode="idle" cue="wave" cueTick={tick} accessibilityLabel="Hoppy" />
        </Animated.View>
        <Animated.View style={[styles.titleRow, { opacity: title, transform: [{ scale: titleScale }] }]}>
          <BrandLogo size="intro" />
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, direction: 'ltr' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: colors.gold, fontSize: 40, fontWeight: '900', letterSpacing: 0.5 },
  coin: { fontSize: 30 },
});
