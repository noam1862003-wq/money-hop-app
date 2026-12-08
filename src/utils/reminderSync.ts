/**
 * 2.2.0: the ONE place that decides how the Sun–Fri daily reminder is delivered.
 * Every caller (launch, resume, settings changes, targets, exact-alarm return,
 * background task) goes through syncReminders(); nothing else schedules daily reminders.
 *
 *   1. Server push (FCM) when the push server accepted this device → local daily alarms are cancelled
 *      so the user never gets two reminders.
 *   2. Otherwise (offline, server not ready, no FCM token) → local exact alarms as before.
 */
import { Platform } from 'react-native';
import type { RatesData } from '../api/rates';
import { langInfo, type LangCode } from '../i18n';
import type { Target } from '../state/targets';
import { clampAlertClock, getPermission, reminderCurrencyLabel, scheduleDailyUpdates } from './notifications';
import { cachedPushStatus, syncPushRegistration, type PushRegistrationInput } from './pushServer';

export type ReminderState = {
  lang: LangCode;
  base: string;
  featured: string;
  notifications: boolean;
  notificationsOptOut?: boolean;
  alertHour?: number;
  alertMinute?: number;
  targets: Target[];
  rates: RatesData | null;
  online?: boolean;
};

export type ReminderMode = 'server' | 'local' | 'off';

let chain: Promise<ReminderMode> = Promise.resolve('off');
let lastMode: ReminderMode = 'off';

export function lastReminderMode(): ReminderMode {
  return lastMode;
}

export function pushInputFrom(s: ReminderState, enabled: boolean): PushRegistrationInput {
  const clock = clampAlertClock(s.alertHour, s.alertMinute);
  const locale = langInfo(s.lang).intl;
  return {
    enabled,
    hour: clock.hour,
    minute: clock.minute,
    lang: s.lang,
    locale,
    currencyLabel: reminderCurrencyLabel(s.featured, s.base, locale, s.targets),
    featured: s.featured,
    base: s.base,
    targets: s.targets,
  };
}

async function run(s: ReminderState): Promise<ReminderMode> {
  if (Platform.OS === 'web') return 'off';
  const granted = (await getPermission()) === 'granted';
  const on = granted && s.notifications && !s.notificationsOptOut;
  if (!on) {
    await scheduleDailyUpdates(false);
    // Tell the server to stop (best effort; only if we ever registered).
    if ((await cachedPushStatus()).ok) await syncPushRegistration(pushInputFrom(s, false)).catch(() => undefined);
    return 'off';
  }
  const push = await syncPushRegistration(pushInputFrom(s, true)).catch(() => ({ ok: false, pushReady: false }));
  if (push.ok && push.pushReady) {
    await scheduleDailyUpdates(false); // server owns the daily reminder
    return 'server';
  }
  const clock = clampAlertClock(s.alertHour, s.alertMinute);
  const locale = langInfo(s.lang).intl;
  await scheduleDailyUpdates(true, clock, s.lang, {
    locale,
    currencyLabel: reminderCurrencyLabel(s.featured, s.base, locale, s.targets),
    targets: s.targets,
    rates: s.rates,
    online: s.online,
  });
  return 'local';
}

/** Serialised: overlapping calls run one after another, the last state wins. */
export function syncReminders(s: ReminderState): Promise<ReminderMode> {
  chain = chain
    .catch(() => 'off' as ReminderMode)
    .then(() => run(s))
    .then((m) => {
      lastMode = m;
      return m;
    });
  return chain;
}
