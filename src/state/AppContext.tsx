/**
 * PERF (2.1.0): the context used to hand every consumer (including every <Txt>)
 * a new value whenever `refreshing`/`status` flipped or `targets` got a new
 * array identity after each refresh. Now:
 *   - volatile network state lives in its own StatusCtx (useAppStatus),
 *   - direction lives in DirectionCtx (useIsRTL) so <Txt> never subscribes to rates,
 *   - `t` is memoised on the language only,
 *   - target lists are only replaced/saved when something actually changed,
 *   - the first network refresh waits until after first paint / the intro,
 *   - refreshes reuse cached history (incremental fetch).
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { fetchRates, isStale, loadCachedRates, type RatesData } from '../api/rates';
import { detectDeviceLanguage, isLangCode, langInfo, makeT, type LangCode, type LangInfo, type TFunc } from '../i18n';
import { CURRENCY_CODES } from '../utils/currencies';
import { clampAlertClock, configureNotifications, getExactAlarmAccess, getPermission, requestExactAlarms, requestPermission } from '../utils/notifications';
import { syncReminders, type ReminderMode } from '../utils/reminderSync';
import { isBatteryOptimized, promptBatteryOptimization } from '../utils/batteryOptimization';
import { loadBrandFonts } from '../utils/brandFonts';
import { loadJSON, saveJSON } from '../utils/storage';
import { registerRatesTask } from '../background/ratesTask';
import {
  evaluateTargets,
  loadTargets,
  markConverted as markConvertedList,
  markNotified,
  saveTargets,
  type Target,
  type TargetSide,
} from './targets';

export type Settings = {
  lang: LangCode;
  base: string;
  featured: string;
  notifications: boolean;
  /** User explicitly turned the in-app alerts toggle off. */
  notificationsOptOut?: boolean;
  /** We already opened the exact-alarm settings screen once. */
  exactAlarmAsked?: boolean;
  /** 2.2.0: we already showed the battery-optimization prompt once. */
  batteryAsked?: boolean;
  /** Local time for the Sunday–Friday daily alert (default 17:30). */
  alertHour: number;
  alertMinute: number;
};

type Status = 'idle' | 'loading' | 'ok' | 'error';

type Ctx = {
  ready: boolean;
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  t: TFunc;
  lang: LangInfo;
  locale: string;
  isRTL: boolean;
  rates: RatesData | null;
  refresh: (force?: boolean) => Promise<void>;
  targets: Target[];
  addTarget: (input: { from: string; to: string; threshold: number; side: TargetSide }) => Promise<void>;
  updateTarget: (id: string, patch: Partial<Pick<Target, 'from' | 'to' | 'threshold' | 'side' | 'enabled'>>) => Promise<void>;
  removeTarget: (id: string) => Promise<void>;
  /** 2.2.0: how the daily reminder is delivered right now. */
  reminderMode: ReminderMode;
  /** 2.2.0: re-run the single reminder scheduling path. */
  syncRemindersNow: () => Promise<ReminderMode>;
  markConverted: (id: string) => Promise<void>;
};

export type AppStatus = {
  status: Status;
  /** true when showing cached data because the last refresh failed */
  offline: boolean;
  refreshing: boolean;
};

const SETTINGS_KEY = 'mh:settings:v1';

const defaultSettings = (): Settings => {
  const lang = detectDeviceLanguage();
  return {
    lang,
    base: 'ILS',
    featured: 'USD',
    notifications: false,
    alertHour: 17,
    alertMinute: 30,
  };
};

const AppCtx = createContext<Ctx | null>(null);
const StatusCtx = createContext<AppStatus>({ status: 'idle', offline: false, refreshing: false });
const DirectionCtx = createContext<boolean>(false);

function sameTargets(a: Target[], b: Target[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as Record<string, unknown>;
    const y = b[i] as Record<string, unknown>;
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    for (const k of keys) if (x[k] !== y[k]) return false;
  }
  return true;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [rates, setRates] = useState<RatesData | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [targets, setTargets] = useState<Target[]>([]);
  const ratesRef = useRef<RatesData | null>(null);
  const targetsRef = useRef<Target[]>([]);
  const settingsRef = useRef(settings);
  const inflight = useRef<Promise<void> | null>(null);
  const reminderModeRef = useRef<ReminderMode>('off');
  const [reminderMode, setReminderMode] = useState<ReminderMode>('off');

  /** 2.2.0: the single scheduling path (server push, else local alarms). */
  const syncRemindersNow = useCallback(async (): Promise<ReminderMode> => {
    const s = settingsRef.current;
    const mode = await syncReminders({
      lang: s.lang,
      base: s.base,
      featured: s.featured,
      notifications: s.notifications,
      notificationsOptOut: s.notificationsOptOut,
      alertHour: s.alertHour,
      alertMinute: s.alertMinute,
      targets: targetsRef.current,
      rates: ratesRef.current,
      online: ratesRef.current != null,
    });
    reminderModeRef.current = mode;
    setReminderMode(mode);
    return mode;
  }, []);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const persistTargets = useCallback(async (next: Target[]) => {
    // No state update / disk write when nothing changed (refreshes re-evaluate every target).
    if (sameTargets(targetsRef.current, next)) return;
    targetsRef.current = next;
    setTargets(next);
    await saveTargets(next);
  }, []);

  const applyRates = useCallback(
    async (data: RatesData) => {
      ratesRef.current = data;
      setRates(data);
      if (targetsRef.current.length === 0) return;
      const { targets: next, events } = evaluateTargets(targetsRef.current, data);
      await persistTargets(next);
      if (events.some((e) => e.type === 'crossed') && settingsRef.current.notifications) {
        const { notifyCrossing } = await import('../utils/notifications');
        const stamped = await notifyCrossing(
          events.filter((e) => e.type === 'crossed'),
          data,
          settingsRef.current.lang,
          langInfo(settingsRef.current.lang).intl,
        );
        let list = next;
        for (const t of stamped) list = markNotified(list, t.id);
        await persistTargets(list);
      }
    },
    [persistTargets],
  );

  const refresh = useCallback(async (force = false) => {
    if (inflight.current) return inflight.current;
    if (!force && !isStale(ratesRef.current)) return;
    const run = (async () => {
      setRefreshing(true);
      if (!ratesRef.current) setStatus('loading');
      try {
        const data = await fetchRates(ratesRef.current);
        await applyRates(data);
        setStatus('ok');
        setOffline(false);
      } catch {
        setOffline(true);
        setStatus(ratesRef.current ? 'ok' : 'error');
      } finally {
        setRefreshing(false);
        inflight.current = null;
      }
    })();
    inflight.current = run;
    return run;
  }, [applyRates]);

  // Boot: load settings + cached rates + targets, then refresh if stale.
  useEffect(() => {
    let alive = true;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      const [saved, cached, storedTargets] = await Promise.all([
        loadJSON<Partial<Settings>>(SETTINGS_KEY),
        loadCachedRates(),
        loadTargets(),
        loadBrandFonts(),
      ]);
      if (!alive) return;
      if (saved) {
        setSettings((s) => ({
          lang: isLangCode(saved.lang) ? saved.lang : s.lang,
          base: saved.base && CURRENCY_CODES.includes(saved.base) ? saved.base : s.base,
          featured: saved.featured && CURRENCY_CODES.includes(saved.featured) ? saved.featured : s.featured,
          notifications: typeof saved.notifications === 'boolean' ? saved.notifications : s.notifications,
          notificationsOptOut: saved.notificationsOptOut === true,
          exactAlarmAsked: saved.exactAlarmAsked === true,
          alertHour: clampAlertClock(
            typeof saved.alertHour === 'number' ? saved.alertHour : s.alertHour,
            typeof saved.alertMinute === 'number' ? saved.alertMinute : s.alertMinute,
          ).hour,
          alertMinute: clampAlertClock(
            typeof saved.alertHour === 'number' ? saved.alertHour : s.alertHour,
            typeof saved.alertMinute === 'number' ? saved.alertMinute : s.alertMinute,
          ).minute,
        }));
      }
      targetsRef.current = storedTargets;
      setTargets(storedTargets);
      if (cached) {
        ratesRef.current = cached;
        setRates(cached);
        setStatus('ok');
      }
      setReady(true);
      // Never block first paint on the network: cached rates are already on screen.
      // With a cache, wait until the intro / first render settle, then refresh quietly;
      // with no cache there is nothing to show, so fetch right away.
      // configureNotifications(lang) runs from the language effect below once `ready` flips.
      void registerRatesTask();
      refreshTimer = setTimeout(() => void refresh(false), cached ? 2500 : 0);
    })();
    return () => {
      alive = false;
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, [refresh]);

  // Refresh when app comes back to foreground and data is stale.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void refresh(false);
    });
    return () => sub.remove();
  }, [refresh]);

  // "I converted" action from a notification.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let sub: { remove: () => void } | undefined;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Notifications = require('expo-notifications') as typeof import('expo-notifications');
      sub = Notifications.addNotificationResponseReceivedListener((response) => {
        const id = (response.notification.request.content.data as { targetId?: string } | undefined)?.targetId;
        const action = response.actionIdentifier;
        if (action === 'converted' || (action === Notifications.DEFAULT_ACTION_IDENTIFIER && id)) {
          const targetId = id ?? targetsRef.current.find((x) => x.missed || x.inZone)?.id;
          if (targetId) void persistTargets(markConvertedList(targetsRef.current, targetId));
        }
      });
    } catch {
      // ignore
    }
    return () => sub?.remove();
  }, [persistTargets]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      let next = { ...s, ...patch };
      if (patch.alertHour != null || patch.alertMinute != null) {
        const c = clampAlertClock(next.alertHour, next.alertMinute);
        next = { ...next, alertHour: c.hour, alertMinute: c.minute };
      }
      if (patch.notifications === true) next = { ...next, notificationsOptOut: false };
      if (patch.notifications === false) next = { ...next, notificationsOptOut: true };
      void saveJSON(SETTINGS_KEY, next);
      settingsRef.current = next;
      const affectsReminders =
        patch.notifications != null ||
        patch.notificationsOptOut != null ||
        patch.alertHour != null ||
        patch.alertMinute != null ||
        patch.lang != null ||
        patch.featured != null ||
        patch.base != null;
      if (affectsReminders) {
        if (patch.notifications === true) void registerRatesTask();
        queueMicrotask(() => void syncRemindersNow());
      }
      return next;
    });
  }, [syncRemindersNow]);

  const syncDailyReminders = useCallback(async () => {
    if (Platform.OS === 'web') return;
    const status = await getPermission();
    const s = settingsRef.current;
    if (status === 'granted' && !s.notifications && !s.notificationsOptOut) {
      // 2.1.2 granted OS permission but left this toggle off, so nothing was scheduled.
      update({ notifications: true });
      return;
    }
    if (status === 'granted' && s.notifications && !s.notificationsOptOut) void registerRatesTask();
    await syncRemindersNow();
  }, [update, syncRemindersNow]);

  // On first ready, and again every time the app comes to the foreground, idempotently
  // re-schedule the next 6 Sun–Fri reminders. The gate owns the POST_NOTIFICATIONS prompt.
  useEffect(() => {
    if (!ready || Platform.OS === 'web') return;
    let cancelled = false;
    void (async () => {
      await syncDailyReminders();
      if (cancelled) return;
      const s = settingsRef.current;
      if (s.notificationsOptOut || !s.notifications) return;
      const status = await getPermission();
      if (cancelled || status !== 'granted') return;
      // Exact alarms only matter for the local fallback; with server push they are not needed.
      if (reminderModeRef.current === 'local' && !s.exactAlarmAsked) {
        const exact = await getExactAlarmAccess();
        if (!exact.granted && exact.canAsk) {
          update({ exactAlarmAsked: true });
          const ok = await requestExactAlarms();
          if (cancelled) return;
          if (ok) await syncRemindersNow();
        }
      }
      if (cancelled || settingsRef.current.batteryAsked) return;
      if (await isBatteryOptimized()) {
        if (cancelled) return;
        update({ batteryAsked: true });
        await promptBatteryOptimization(makeT(settingsRef.current.lang));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, syncDailyReminders, syncRemindersNow, update]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void syncDailyReminders();
    });
    return () => sub.remove();
  }, [syncDailyReminders]);

  const addTarget = useCallback(
    async (input: { from: string; to: string; threshold: number; side: TargetSide }) => {
      const t: Target = {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        from: input.from,
        to: input.to,
        threshold: input.threshold,
        side: input.side,
        enabled: true,
        createdAt: Date.now(),
        inZone: false,
        missed: false,
      };
      const next = [...targetsRef.current, t];
      await persistTargets(next);
      if (ratesRef.current) {
        const ev = evaluateTargets(next, ratesRef.current);
        await persistTargets(ev.targets);
      }
      if (settingsRef.current.notifications) {
        await requestPermission();
      }
      void syncRemindersNow();
    },
    [persistTargets, syncRemindersNow],
  );

  const updateTarget = useCallback(
    async (id: string, patch: Partial<Pick<Target, 'from' | 'to' | 'threshold' | 'side' | 'enabled'>>) => {
      const next = targetsRef.current.map((t) => (t.id === id ? { ...t, ...patch } : t));
      await persistTargets(next);
      if (ratesRef.current) {
        const ev = evaluateTargets(next, ratesRef.current);
        await persistTargets(ev.targets);
      }
      void syncRemindersNow();
    },
    [persistTargets, syncRemindersNow],
  );

  const removeTarget = useCallback(
    async (id: string) => {
      await persistTargets(targetsRef.current.filter((t) => t.id !== id));
      void syncRemindersNow();
    },
    [persistTargets, syncRemindersNow],
  );

  const markConverted = useCallback(
    async (id: string) => {
      await persistTargets(markConvertedList(targetsRef.current, id));
    },
    [persistTargets],
  );

  const lang = langInfo(settings.lang);
  const isRTL = lang.rtl;
  const t = useMemo(() => makeT(settings.lang), [settings.lang]);
  const statusValue = useMemo<AppStatus>(() => ({ status, offline, refreshing }), [status, offline, refreshing]);

  // Notification action buttons ("I converted") are registered with the OS, so re-register on language change.
  useEffect(() => {
    if (ready) void configureNotifications(settings.lang);
  }, [ready, settings.lang]);

  // Web: reflect direction & language on the document root.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.dir = isRTL ? 'rtl' : 'ltr';
    document.documentElement.lang = lang.code;
  }, [isRTL, lang.code]);

  const value = useMemo<Ctx>(
    () => ({
      ready,
      settings,
      update,
      t,
      lang,
      locale: lang.intl,
      isRTL,
      rates,
      refresh,
      targets,
      addTarget,
      updateTarget,
      removeTarget,
      markConverted,
      reminderMode,
      syncRemindersNow,
    }),
    [
      ready,
      settings,
      update,
      t,
      lang,
      isRTL,
      rates,
      refresh,
      targets,
      addTarget,
      updateTarget,
      removeTarget,
      markConverted,
      reminderMode,
      syncRemindersNow,
    ],
  );

  return (
    <DirectionCtx.Provider value={isRTL}>
      <StatusCtx.Provider value={statusValue}>
        <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
      </StatusCtx.Provider>
    </DirectionCtx.Provider>
  );
}

/** Network status (loading / offline / refreshing). Separate so it never re-renders text. */
export function useAppStatus(): AppStatus {
  return useContext(StatusCtx);
}

/** Reading direction only — what <Txt> needs; never re-renders on rate/target changes. */
export function useIsRTL(): boolean {
  return useContext(DirectionCtx);
}

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp must be used inside AppProvider');
  return c;
}

/** Physical text alignment for the current direction. */
export function useTextAlign(): 'left' | 'right' {
  return useApp().isRTL ? 'right' : 'left';
}

