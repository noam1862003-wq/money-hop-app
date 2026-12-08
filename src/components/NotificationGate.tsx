/**
 * Full-screen launch gate: the rest of the app is not mounted until OS
 * notifications are actually enabled. Back exits; resume re-checks.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../state/AppContext';
import { colors, radius } from '../theme';
import {
  getNotificationAccess,
  openAppNotificationSettings,
  requestPermission,
  type NotificationAccess,
} from '../utils/notifications';
import Mascot from './Mascot';
import PressableScale from './PressableScale';

type Props = {
  access: NotificationAccess;
  onResolved: () => void | Promise<void>;
};

export default function NotificationGate({ access, onResolved }: Props) {
  const { t, isRTL, update, settings } = useApp();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [offerSettings, setOfferSettings] = useState(!access.canPrompt);

  useEffect(() => {
    setOfferSettings(!access.canPrompt);
  }, [access.canPrompt]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => sub.remove();
  }, []);

  const onPress = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (offerSettings || !access.canPrompt) {
        await openAppNotificationSettings();
        return;
      }
      const ok = await requestPermission();
      if (ok) {
        if (!settings.notifications) update({ notifications: true });
        await onResolved();
        return;
      }
      setOfferSettings(true);
    } finally {
      setBusy(false);
    }
  }, [access.canPrompt, busy, offerSettings, onResolved, settings.notifications, update]);

  const dir = isRTL ? 'rtl' : 'ltr';
  const buttonLabel = offerSettings ? t('notifyGateOpenSettings') : t('notifyGateEnable');

  return (
    <View
      style={[styles.root, { direction: dir, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}
      testID="notification-gate"
    >
      <View style={styles.center}>
        <Mascot size={200} mode="idle" accessibilityLabel="Hoppy" />
        <Text style={[styles.title, { writingDirection: dir }]}>{t('notifyGateTitle')}</Text>
        <Text style={[styles.body, { writingDirection: dir }]}>{t('notifyGateBody')}</Text>
        <PressableScale
          onPress={() => void onPress()}
          disabled={busy}
          haptic="medium"
          style={[styles.btn, busy && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={buttonLabel}
          testID="notification-gate-btn"
        >
          <Text style={styles.btnTxt}>{buttonLabel}</Text>
        </PressableScale>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy, width: '100%' },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 18,
  },
  title: {
    color: colors.gold,
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 34,
    marginTop: 8,
  },
  body: {
    color: colors.textDim,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 24,
    maxWidth: 360,
  },
  btn: {
    marginTop: 10,
    minHeight: 52,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 220,
  },
  btnTxt: { color: colors.navy, fontSize: 17, fontWeight: '800' },
});
