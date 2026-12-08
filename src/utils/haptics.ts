import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

/** Light tap feedback. No-op on web; never throws. */
export function tap(kind: 'light' | 'medium' | 'select' | 'success' = 'light'): void {
  if (Platform.OS === 'web') return;
  try {
    if (kind === 'select') void Haptics.selectionAsync().catch(() => {});
    else if (kind === 'success')
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    else
      void Haptics.impactAsync(
        kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
      ).catch(() => {});
  } catch {
    // ignore
  }
}

let lastThrottled = 0;

/** Haptic at most once per `minMs` — for scrubbing/dragging where events arrive per frame. */
export function tapThrottled(kind: 'light' | 'medium' | 'select' | 'success' = 'select', minMs = 70): void {
  const now = Date.now();
  if (now - lastThrottled < minMs) return;
  lastThrottled = now;
  tap(kind);
}
