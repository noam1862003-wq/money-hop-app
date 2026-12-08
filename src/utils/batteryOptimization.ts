/**
 * 2.2.0: battery-optimization check + prompt. Samsung "sleeping apps" / optimized battery can
 * delay or drop background alerts. We detect it with expo-battery and send the user to the
 * app's settings page (Battery → Unrestricted), which needs no special permission.
 */
import { Alert, Linking, Platform } from 'react-native';
import type { TFunc } from '../i18n';

export async function isBatteryOptimized(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Battery = require('expo-battery') as typeof import('expo-battery');
    return await Battery.isBatteryOptimizationEnabledAsync();
  } catch {
    return false;
  }
}

export async function openBatterySettings(): Promise<void> {
  try {
    await Linking.openSettings();
  } catch {
    try {
      await Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
    } catch {
      // ignore
    }
  }
}

/** One-time dialog. Resolves true if the user chose to open settings. */
export function promptBatteryOptimization(t: TFunc): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      `🔋 ${t('notifyBatteryOpen')}`,
      t('notifyBatteryHint'),
      [
        { text: t('cancel'), style: 'cancel', onPress: () => resolve(false) },
        {
          text: t('notifyBatteryOpen'),
          onPress: () => {
            void openBatterySettings();
            resolve(true);
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
