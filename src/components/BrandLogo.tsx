import React, { useState } from 'react';
import { I18nManager, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { FONT_DISPLAY, FONT_UI } from '../utils/brandFonts';
import SecretLetterModal from './SecretLetterModal';

const AVATAR = require('../../assets/hoppy-avatar.png');

export default function BrandLogo({
  subtitle,
  size = 'header',
}: {
  subtitle?: string;
  size?: 'header' | 'intro';
}) {
  const intro = size === 'intro';
  const [secretOpen, setSecretOpen] = useState(false);
  const avatar = (
    <Image
      source={AVATAR}
      style={[styles.avatar, intro ? styles.avatarIntro : null]}
      accessibilityLabel={intro ? 'Hoppy' : undefined}
      accessible={intro}
    />
  );
  return (
    <View style={styles.wrap} accessibilityRole="header" testID="brand-logo">
      <View
        style={[
          styles.row,
          // RN remaps 'row' in RTL, which would put the avatar on the right.
          // Force avatar → wordmark, left-to-right, in every language.
          { flexDirection: I18nManager.isRTL ? 'row-reverse' : 'row', direction: 'ltr' },
        ]}
      >
        {intro ? (
          avatar
        ) : (
          <Pressable
            onPress={() => setSecretOpen(true)}
            accessibilityRole="image"
            accessibilityLabel="Hoppy"
            hitSlop={6}
          >
            {avatar}
          </Pressable>
        )}
        <Text style={[styles.title, intro ? styles.titleIntro : null]}>Money Hop</Text>
      </View>
      {subtitle ? (
        <Text style={[styles.sub, intro ? styles.subIntro : null]} numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}
      {!intro && <SecretLetterModal visible={secretOpen} onClose={() => setSecretOpen(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', alignItems: 'center', justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    direction: 'ltr',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.navy,
    borderWidth: 1.5,
    borderColor: 'rgba(232,184,74,0.55)',
  },
  avatarIntro: { width: 52, height: 52, borderRadius: 26 },
  title: {
    color: colors.gold,
    fontFamily: FONT_DISPLAY,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 0.8,
    textShadowColor: 'rgba(232,184,74,0.35)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 12,
  },
  titleIntro: { fontSize: 38, letterSpacing: 1.1 },
  sub: {
    marginTop: 3,
    color: colors.textDim,
    fontFamily: FONT_UI,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  subIntro: { marginTop: 6, fontSize: 14, color: colors.goldSoft },
});
