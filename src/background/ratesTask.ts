/**
 * Background rate check. Must be imported from the app entry so the task is
 * defined before the native runtime tries to launch it.
 *
 * It checks target crossings, then runs the single reminder path (reminderSync):
 * 2.2.0 server push owns the Sun–Fri reminder; local alarms are only the fallback.
 * (Local fallback) it re-schedules today's notification with live "how close to target"
 * copy. If the fetch fails it uses the last cached rate (labelled with its date).
 * If no target is set, the generic "come see the rate" reminder is used.
 *
 * WorkManager may delay wakes, so the app also re-schedules on every foreground
 * and keeps DATE fallbacks at the chosen time.
 */
import { Platform } from 'react-native';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { fetchRates, loadCachedRates } from '../api/rates';
import { detectDeviceLanguage, langInfo } from '../i18n';
import { evaluateTargets, loadTargets, markNotified, saveTargets } from '../state/targets';
import { configureNotifications, notifyCrossing } from '../utils/notifications';
import { syncReminders } from '../utils/reminderSync';
import { loadJSON } from '../utils/storage';

export const RATES_TASK = 'mh-rates-background';

type SettingsLite = {
  lang?: string;
  notifications?: boolean;
  notificationsOptOut?: boolean;
  alertHour?: number;
  alertMinute?: number;
  featured?: string;
  base?: string;
};

async function runRatesTask(): Promise<'success' | 'failed'> {
  try {
    const [targets, cached, settings] = await Promise.all([
      loadTargets(),
      loadCachedRates(),
      loadJSON<SettingsLite>('mh:settings:v1'),
    ]);
    let rates = cached;
    let online = false;
    try {
      rates = await fetchRates(cached ?? undefined);
      online = true;
    } catch {
      rates = cached;
    }
    const lang = settings?.lang && typeof settings.lang === 'string' ? settings.lang : detectDeviceLanguage();
    const info = langInfo(lang as 'en');
    await configureNotifications(info.code);
    if (targets.length && rates) {
      const { targets: next, events } = evaluateTargets(targets, rates);
      await saveTargets(next);
      const crossed = events.filter((e) => e.type === 'crossed');
      if (crossed.length) {
        const stamped = await notifyCrossing(crossed, rates, info.code, info.intl);
        let list = next;
        for (const t of stamped) list = markNotified(list, t.id);
        await saveTargets(list);
      }
    }
    // 2.2.0: same single scheduling path as the foreground (server push, else local alarms).
    const s = settings ?? {};
    await syncReminders({
      lang: info.code,
      base: typeof s.base === 'string' ? s.base : 'ILS',
      featured: typeof s.featured === 'string' ? s.featured : 'USD',
      notifications: s.notifications !== false,
      notificationsOptOut: !!s.notificationsOptOut,
      alertHour: s.alertHour,
      alertMinute: s.alertMinute,
      targets,
      rates: rates ?? null,
      online,
    });
    return 'success';
  } catch {
    return 'failed';
  }
}

// defineTask must run at module scope so a headless JS launch can find the task.
if (Platform.OS !== 'web') {
  TaskManager.defineTask(RATES_TASK, async () => {
    const result = await runRatesTask();
    return result === 'success' ? BackgroundTask.BackgroundTaskResult.Success : BackgroundTask.BackgroundTaskResult.Failed;
  });
}

export async function registerRatesTask(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(RATES_TASK);
    if (!registered) {
      await BackgroundTask.registerTaskAsync(RATES_TASK, { minimumInterval: 15 });
    }
  } catch {
    // not available
  }
}

export { runRatesTask };
