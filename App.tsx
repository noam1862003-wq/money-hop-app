/**
 * PERF (2.1.0): tabs are mounted lazily on first visit and then KEPT mounted
 * (hidden with display:none) so switching is instant and state (chat thread,
 * converter amount, chart pair) survives. Each screen receives `active`, which is
 * false while it is not the visible tab (or while the intro plays) so mascots and
 * other animations stop their clocks. TTS (and its install prompt) is gone.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, I18nManager, Keyboard, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppProvider, useApp } from './src/state/AppContext';
import Intro from './src/components/Intro';
import NotificationGate from './src/components/NotificationGate';
import TabBar, { type TabKey } from './src/components/TabBar';
import HomeScreen from './src/screens/HomeScreen';
import ConvertScreen from './src/screens/ConvertScreen';
import ChartsScreen from './src/screens/ChartsScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import ObsessionScreen from './src/screens/ObsessionScreen';
import NabiScreen from './src/screens/NabiScreen';
import { colors, MAX_WIDTH } from './src/theme';
import { getNotificationAccess, notificationsAvailable, type NotificationAccess } from './src/utils/notifications';

// Keep the native splash until settings + cached rates are loaded.
SplashScreen.preventAutoHideAsync().catch(() => {});

// RTL is handled in-app via the `direction` style (no restart needed), so keep the
// native layer LTR and stop it from swapping left/right on its own.
if (Platform.OS !== 'web') {
  try {
    I18nManager.allowRTL(false);
    I18nManager.swapLeftAndRightInRTL(false);
  } catch {
    // ignore
  }
}

const SCREENS: Record<TabKey, React.ComponentType<{ active: boolean }>> = {
  home: HomeScreen,
  obsession: ObsessionScreen,
  nabi: NabiScreen,
  convert: ConvertScreen,
  charts: ChartsScreen,
  settings: SettingsScreen,
};
const TAB_KEYS = Object.keys(SCREENS) as TabKey[];

/** Android resizes the window for the keyboard; hide the tab bar so the chat input gets the room. */
function useKeyboardVisible(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setShown(true));
    const b = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setShown(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  return shown;
}


/** Native only: the app stays locked until OS notifications are enabled. Re-checks on resume. */
function useNotificationLock(): { ready: boolean; locked: boolean; access: NotificationAccess; refresh: () => Promise<void> } {
  const [access, setAccess] = useState<NotificationAccess | null>(null);
  const refresh = useCallback(async () => {
    if (!notificationsAvailable()) {
      setAccess({ enabled: true, canPrompt: false });
      return;
    }
    const next = await getNotificationAccess();
    setAccess(next);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  if (!notificationsAvailable()) {
    return { ready: true, locked: false, access: access ?? { enabled: true, canPrompt: false }, refresh };
  }
  // Stay locked while we don't yet know, so the main UI never flashes.
  const known = access != null;
  return {
    ready: known,
    locked: !known || !access.enabled,
    access: access ?? { enabled: false, canPrompt: true },
    refresh,
  };
}

function Shell() {
  const { ready, isRTL } = useApp();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<TabKey>('home');
  const [mounted, setMounted] = useState<Partial<Record<TabKey, boolean>>>({ home: true });
  const [intro, setIntro] = useState(true);
  const keyboard = useKeyboardVisible();
  const lock = useNotificationLock();

  useEffect(() => {
    if (ready && lock.ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready, lock.ready]);

  const endIntro = useCallback(() => setIntro(false), []);
  const select = useCallback((k: TabKey) => {
    setMounted((m) => (m[k] ? m : { ...m, [k]: true }));
    setTab(k);
  }, []);

  return (
    <View style={[styles.root, { direction: isRTL ? 'rtl' : 'ltr' }]}>
      <StatusBar style="light" />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.navy }]} />
      {ready && lock.locked ? (
        <NotificationGate access={lock.access} onResolved={lock.refresh} />
      ) : (
        <>
          <View style={[styles.column, { paddingTop: insets.top }]}>
            <View style={styles.screen}>
              {ready &&
                TAB_KEYS.map((k) => {
                  if (!mounted[k]) return null;
                  const Screen = SCREENS[k];
                  const focused = tab === k;
                  return (
                    <View key={k} style={focused ? styles.screen : styles.hidden} pointerEvents={focused ? 'auto' : 'none'}>
                      <Screen active={focused && !intro} />
                    </View>
                  );
                })}
            </View>
            {!(keyboard && tab === 'nabi') && <TabBar tab={tab} onChange={select} />}
          </View>
          {ready && intro && <Intro onDone={endIntro} />}
        </>
      )}
    </View>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppProvider>
          <Shell />
        </AppProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy },
  column: { flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  screen: { flex: 1 },
  hidden: { display: 'none' },
});
