/**
 * Perf: reduce-motion is a single shared subscription (useSyncExternalStore)
 * rather than an AccessibilityInfo listener + state per component.
 */
import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/** The native driver isn't available on web; Animated falls back to JS there. */
export const NATIVE_DRIVER = Platform.OS !== 'web';

let reduced = false;
let started = false;
const listeners = new Set<() => void>();

function start() {
  if (started) return;
  started = true;
  AccessibilityInfo.isReduceMotionEnabled()
    .then((v) => set(v))
    .catch(() => {});
  AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => set(v));
}

function set(v: boolean) {
  if (v === reduced) return;
  reduced = v;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  start();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** True when the OS "reduce motion" accessibility setting is on (live-updating). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, () => reduced, () => false);
}
