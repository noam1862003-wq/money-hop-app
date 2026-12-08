import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useIsRTL } from '../state/AppContext';
import { colors, radius } from '../theme';
import { NATIVE_DRIVER } from '../utils/anim';
import Txt from './Txt';

type Props = {
  text: string;
  hint?: string;
  compact?: boolean;
  /** Included so a language switch retriggers the bubble even if memoised. */
  lang?: string;
};

/**
 * Glassy speech bubble with a tail pointing toward the mascot (start side).
 * 2.1.0: text only — Hoppy no longer speaks, so there is no voice toggle.
 * The fade is a one-shot native-driver animation that runs only when the text changes.
 */
function SpeechBubbleImpl({ text, hint, compact, lang }: Props) {
  const isRTL = useIsRTL();
  const fade = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 320, useNativeDriver: NATIVE_DRIVER }).start();
  }, [text, hint, lang, fade]);

  const translateY = fade.interpolate({ inputRange: [0, 1], outputRange: [6, 0] });

  return (
    <View style={styles.wrap}>
      <View style={[styles.tail, isRTL ? styles.tailRight : styles.tailLeft]} />
      <View style={[styles.bubble, compact && { paddingVertical: 10 }]}>
        <Animated.View style={{ opacity: fade, transform: [{ translateY }] }}>
          <Txt style={[styles.text, compact && { fontSize: 14 }]} testID="mascot-phrase">
            {text}
          </Txt>
        </Animated.View>
        {hint ? (
          <View style={styles.footer}>
            <Txt faint style={styles.hint} numberOfLines={1}>
              {hint}
            </Txt>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export default React.memo(SpeechBubbleImpl);

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center' },
  bubble: {
    backgroundColor: 'rgba(250,246,234,0.97)',
    borderRadius: radius.lg,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 2,
    borderColor: colors.gold,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  text: { color: '#13233A', fontSize: 15.5, lineHeight: 22, fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 8 },
  hint: { flex: 1, fontSize: 11.5, color: 'rgba(19,35,58,0.55)' },
  tail: {
    position: 'absolute',
    top: '50%',
    marginTop: -9,
    width: 18,
    height: 18,
    backgroundColor: 'rgba(250,246,234,0.97)',
    borderColor: colors.gold,
    transform: [{ rotate: '45deg' }],
    zIndex: 2,
  },
  tailLeft: { left: -7, borderLeftWidth: 2, borderBottomWidth: 2 },
  tailRight: { right: -7, borderRightWidth: 2, borderTopWidth: 2 },
});
