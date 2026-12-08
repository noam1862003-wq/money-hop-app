/**
 * Perf: ONE module-level AppState subscription shared by every animated
 * component (mascot, skeletons…) instead of one listener per component.
 * Animations use it to stop their frame clocks while the app is backgrounded.
 */
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

let current = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
const listeners = new Set<() => void>();
let sub: { remove: () => void } | null = null;

function ensureSub() {
  if (sub || Platform.OS === 'web') return;
  sub = AppState.addEventListener('change', (s) => {
    const next = s === 'active';
    if (next === current) return;
    current = next;
    listeners.forEach((l) => l());
  });
}

function subscribe(cb: () => void) {
  ensureSub();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

const getSnapshot = () => current;

/** true while the app is in the foreground. Web is always "active". */
export function useAppActive(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => true);
}
