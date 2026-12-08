/**
 * PERF (2.1.0): tab buttons are memoised and receive one stable onChange; before,
 * every TabBar render created 5 new closures and re-rendered all 5 animated buttons.
 */
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../state/AppContext';
import type { StringKey } from '../i18n';
import { colors } from '../theme';
import { NATIVE_DRIVER } from '../utils/anim';
import { tap } from '../utils/haptics';

export type TabKey = 'home' | 'obsession' | 'nabi' | 'convert' | 'charts' | 'settings';

export const TABS: { key: TabKey; emoji: string; label: StringKey }[] = [
  { key: 'home', emoji: '🏠', label: 'tabHome' },
  { key: 'obsession', emoji: '🎯', label: 'tabObsession' },
  { key: 'nabi', emoji: '🦉', label: 'tabNabi' },
  { key: 'convert', emoji: '💱', label: 'tabConvert' },
  { key: 'charts', emoji: '📈', label: 'tabCharts' },
  { key: 'settings', emoji: '⚙️', label: 'tabSettings' },
];

const TabButton = memo(function TabButton({ tabKey, active, emoji, label, onPress, testID }: { tabKey: TabKey; active: boolean; emoji: string; label: string; onPress: (k: TabKey) => void; testID: string }) {
  const a = useState(() => new Animated.Value(active ? 1 : 0))[0];
  useEffect(() => {
    Animated.spring(a, { toValue: active ? 1 : 0, friction: 6, tension: 120, useNativeDriver: NATIVE_DRIVER }).start();
  }, [active, a]);
  const scale = a.interpolate({ inputRange: [0, 1], outputRange: [1, 1.15] });
  const lift = a.interpolate({ inputRange: [0, 1], outputRange: [0, -2] });
  return (
    <Pressable
      onPress={() => onPress(tabKey)}
      style={styles.tab}
      testID={testID}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
    >
      <Animated.View style={[styles.pill, { opacity: a, transform: [{ scaleX: a }] }]} />
      <Animated.Text style={[styles.emoji, { transform: [{ scale }, { translateY: lift }] }]}>{emoji}</Animated.Text>
      <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
});

function TabBar({ tab, onChange }: { tab: TabKey; onChange: (t: TabKey) => void }) {
  const { t } = useApp();
  const insets = useSafeAreaInsets();
  const tabRef = useRef(tab);
  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);
  const press = useCallback(
    (k: TabKey) => {
      if (tabRef.current !== k) tap('select');
      onChange(k);
    },
    [onChange],
  );
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]} accessibilityRole="tablist">
      {TABS.map((tb) => (
        <TabButton
          key={tb.key}
          tabKey={tb.key}
          active={tab === tb.key}
          emoji={tb.emoji}
          label={t(tb.label)}
          testID={`tab-${tb.key}`}
          onPress={press}
        />
      ))}
    </View>
  );
}

export default memo(TabBar);

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    paddingTop: 8,
    paddingHorizontal: 8,
    backgroundColor: 'rgba(3,18,34,0.92)',
    borderTopWidth: 1,
    borderTopColor: colors.goldBorder,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 4, minHeight: 52 },
  pill: {
    position: 'absolute',
    top: 0,
    width: 56,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(232,184,74,0.18)',
  },
  emoji: { fontSize: 20, height: 28, lineHeight: 28, textAlign: 'center' },
  label: { color: colors.textFaint, fontSize: 10, fontWeight: '600', marginTop: 2 },
  labelActive: { color: colors.gold },
});
