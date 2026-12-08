import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useApp } from '../state/AppContext';
import { colors, radius } from '../theme';
import { openExchangeMap } from '../utils/maps';
import PressableScale from './PressableScale';
import Txt from './Txt';

/** "Currency exchange near me" → Google Maps search (Android app / web tab). */
function MapsButtonImpl({ compact }: { compact?: boolean }) {
  const { t } = useApp();
  return (
    <PressableScale
      onPress={() => void openExchangeMap(t('mapsExchangeQuery'))}
      style={[styles.btn, compact && styles.compact]}
      accessibilityLabel={t('mapsExchangeBtn')}
      accessibilityHint={t('mapsExchangeHint')}
      testID="maps-exchange"
    >
      <Text style={styles.pin}>📍</Text>
      <Txt style={styles.txt} numberOfLines={1}>
        {t('mapsExchangeBtn')}
      </Txt>
    </PressableScale>
  );
}

export default React.memo(MapsButtonImpl);

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    backgroundColor: 'rgba(232,184,74,0.14)',
  },
  compact: { paddingVertical: 9 },
  pin: { fontSize: 18 },
  txt: { color: colors.gold, fontWeight: '800', fontSize: 15 },
});
