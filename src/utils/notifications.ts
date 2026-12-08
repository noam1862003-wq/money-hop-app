import { Linking, Platform } from 'react-native';
import { pairRate, type RatesData } from '../api/rates';
import { interpolate, makeT, type LangCode } from '../i18n';
import { interpretNotificationAccess, type NotificationAccess } from './notificationAccess';
import {
  pairLabel,
  viewTarget,
  type Target,
  type TargetEvent,
} from '../state/targets';
import { currencyName } from './currencies';
import {
  buildDailyReminderPayload,
  dailyReminderId,
  DAILY_ID_PREFIX,
  dateFromTrigger,
  earliestTriggerDate,
  formatNextWhen,
  IMMEDIATE_TEST_ID,
  localIsoDate,
  MINUTE_TEST_ID,
  upcomingSunFriOccurrences,
  type DailyReminderPayload,
  type LooseTrigger,
} from './dailyReminders';
import { fmtDate, fmtRate, fmtSigned } from './format';

/** Must match app.json expo-notifications `defaultChannel` and the server's FCM `channel_id`. */
export const CHANNEL = 'money-hop-alerts';

/** Immediate notifications must name the channel in the trigger; `null` posts to Expo's fallback channel. */
function immediateTrigger(): { channelId: string } | null {
  return Platform.OS === 'android' ? { channelId: CHANNEL } : null;
}
const DAILY_IDS = [1, 2, 3, 4, 5, 6].map((d) => `mh-daily-${d}`); // Sun–Fri
export const DEFAULT_ALERT_HOUR = 17;
export const DEFAULT_ALERT_MINUTE = 30;

export type AlertClock = { hour: number; minute: number };

export function clampAlertClock(hour?: number, minute?: number): AlertClock {
  const h = Number.isFinite(hour) ? Math.round(hour as number) : DEFAULT_ALERT_HOUR;
  const m = Number.isFinite(minute) ? Math.round(minute as number) : DEFAULT_ALERT_MINUTE;
  return { hour: Math.min(23, Math.max(0, h)), minute: Math.min(59, Math.max(0, m)) };
}

export function formatAlertTime(hour: number, minute: number): string {
  const c = clampAlertClock(hour, minute);
  return `${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}`;
}

/** True around the chosen local time, Sunday–Friday (background-task fallback window). */
export function isDailyWindow(now: Date, clock: AlertClock): boolean {
  if (now.getDay() === 6) return false; // Saturday off
  const minutes = now.getHours() * 60 + now.getMinutes();
  const target = clock.hour * 60 + clock.minute;
  const start = target - 15;
  const end = target + 75;
  if (start >= 0 && end < 24 * 60) return minutes >= start && minutes <= end;
  // wrap past midnight
  const norm = (n: number) => ((n % (24 * 60)) + 24 * 60) % (24 * 60);
  const m = minutes;
  const s = norm(start);
  const e = norm(end);
  return s <= e ? m >= s && m <= e : m >= s || m <= e;
}

type NotificationsModule = typeof import('expo-notifications');

let Notifications: NotificationsModule | null = null;
try {
  // Native module is missing on web; load lazily and guard every call.
  if (Platform.OS !== 'web') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Notifications = require('expo-notifications') as NotificationsModule;
  }
} catch {
  Notifications = null;
}

export function notificationsAvailable(): boolean {
  return Notifications != null && Platform.OS !== 'web';
}

export { interpretNotificationAccess, type NotificationAccess } from './notificationAccess';

export async function getNotificationAccess(): Promise<NotificationAccess> {
  if (!Notifications) return { enabled: false, canPrompt: false };
  const p = await Notifications.getPermissionsAsync();
  return interpretNotificationAccess({
    status: p.status,
    granted: p.granted,
    canAskAgain: p.canAskAgain,
  });
}

const ANDROID_PACKAGE = 'com.noam.moneyhop';

/** Opens this app's notification settings (falls back to general app settings). */
export async function openAppNotificationSettings(): Promise<void> {
  if (Platform.OS === 'android') {
    try {
      await Linking.sendIntent('android.settings.APP_NOTIFICATION_SETTINGS', [
        { key: 'android.provider.extra.APP_PACKAGE', value: ANDROID_PACKAGE },
        { key: 'app_package', value: ANDROID_PACKAGE },
      ]);
      return;
    } catch {
      // Some devices reject the dedicated intent; fall through.
    }
  }
  await Linking.openSettings();
}

/** (Re)registers the notification action buttons; call again whenever the language changes. */
export async function configureNotifications(lang: LangCode = 'en'): Promise<void> {
  if (!Notifications) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowAlert: true,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Money Hop',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 160, 80, 160],
      lightColor: '#E8B84A',
      sound: 'default',
      enableVibrate: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    }).catch(() => {});
  }
  try {
    await Notifications.setNotificationCategoryAsync('mh-daily', [
      { identifier: 'converted', buttonTitle: makeT(lang)('iConverted'), options: { opensAppToForeground: true } },
    ]);
  } catch {
    // categories not supported on all platforms
  }
}

export async function getPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  if (!Notifications) return 'denied';
  const { status } = await Notifications.getPermissionsAsync();
  if (status === 'granted') return 'granted';
  if (status === 'undetermined') return 'undetermined';
  return 'denied';
}

export async function requestPermission(): Promise<boolean> {
  if (!Notifications) return false;
  const existing = await Notifications.getPermissionsAsync();
  if (existing.status === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

/** Exact alarms (Android 12+). Always treated as granted on iOS/web. */
export async function getExactAlarmAccess(): Promise<{ granted: boolean; canAsk: boolean }> {
  if (!Notifications || Platform.OS !== 'android') return { granted: true, canAsk: false };
  try {
    if (typeof Notifications.getExactAlarmPermissionsAsync !== 'function') return { granted: true, canAsk: false };
    const p = await Notifications.getExactAlarmPermissionsAsync();
    return { granted: p.status === 'granted' || !!p.granted, canAsk: p.canAskAgain !== false };
  } catch {
    return { granted: false, canAsk: false };
  }
}

/** Opens the system exact-alarm screen. No-op if already granted or unavailable. */
export async function requestExactAlarms(): Promise<boolean> {
  if (!Notifications || Platform.OS !== 'android') return true;
  try {
    const existing = await getExactAlarmAccess();
    if (existing.granted) return true;
    if (!existing.canAsk) return false;
    const next = await Notifications.requestExactAlarmPermissionsAsync();
    // The promise may resolve before Android applies the change; re-read the real state.
    return !!next.granted || (await getExactAlarmAccess()).granted;
  } catch {
    return false;
  }
}

/** Immediate local notification so the user can confirm permission + channel on device. */
export async function sendTestNotification(lang: LangCode = 'en'): Promise<boolean> {
  if (!Notifications) return false;
  await configureNotifications(lang);
  const ok = await requestPermission();
  if (!ok) return false;
  const tFn = makeT(lang);
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: IMMEDIATE_TEST_ID,
      content: {
        title: tFn('notifyTestTitle'),
        body: tFn('notifyTestBody'),
        sound: true,
        priority: Notifications.AndroidNotificationPriority?.HIGH,
        data: { kind: 'test' },
        ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {}),
      },
      trigger: immediateTrigger(),
    });
    return true;
  } catch (err) {
    console.warn('sendTestNotification failed', err);
    return false;
  }
}

export type ScheduleDailyOpts = {
  locale?: string;
  currencyLabel?: string;
  targets?: Target[];
  rates?: RatesData | null;
  online?: boolean;
};

export function reminderCurrencyLabel(
  featured: string,
  base: string,
  locale: string,
  targets?: Target[],
): string {
  const enabled = (targets ?? []).find((x) => x.enabled);
  const code = enabled ? (enabled.from === base ? enabled.to : enabled.from) : featured;
  return currencyName(code, locale);
}

export function dailyPayloadFromState(opts: {
  targets?: Target[];
  rates?: RatesData | null;
  online?: boolean;
}): DailyReminderPayload {
  const target = (opts.targets ?? []).find((x) => x.enabled) ?? null;
  const rates = opts.rates ?? null;
  const rate = target && rates ? pairRate(rates.latest, target.from, target.to) : null;
  const prevRate = target && rates ? pairRate(rates.prev, target.from, target.to) : null;
  const stale = opts.online === false && rate != null;
  return buildDailyReminderPayload({
    hasTarget: !!target,
    rate,
    threshold: target?.threshold ?? null,
    side: target?.side ?? null,
    prevRate,
    stale,
    rateDate: rates?.latestDate ?? null,
  });
}

export function renderDailyReminderText(
  lang: LangCode,
  locale: string,
  currencyLabel: string,
  payload: DailyReminderPayload,
): { title: string; body: string } {
  const tFn = makeT(lang);
  const title = tFn('notifyDailyTitle');
  const stale =
    payload.stale && payload.rateDate
      ? tFn('notifyDailyStale', { date: fmtDate(payload.rateDate, locale, false) })
      : '';
  if (payload.mode === 'hit' && payload.rate != null) {
    return { title, body: tFn('notifyDailyHit', { currency: currencyLabel, rate: fmtRate(payload.rate, locale) }) + stale };
  }
  if (payload.mode === 'gap' && payload.rate != null && payload.threshold != null && payload.gap != null) {
    return {
      title,
      body:
        tFn('notifyDailyGap', {
          currency: currencyLabel,
          rate: fmtRate(payload.rate, locale),
          gap: fmtRate(payload.gap, locale),
          target: fmtRate(payload.threshold, locale),
        }) + stale,
    };
  }
  if (payload.mode === 'away' && payload.rate != null) {
    return { title, body: tFn('notifyDailyAway', { currency: currencyLabel, rate: fmtRate(payload.rate, locale) }) + stale };
  }
  return { title, body: tFn('notifyDailySchedBody', { currency: currencyLabel }) };
}

async function cancelDailyReminders(): Promise<void> {
  if (!Notifications) return;
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    for (const req of all) {
      if (req.identifier?.startsWith(DAILY_ID_PREFIX)) {
        try {
          await Notifications.cancelScheduledNotificationAsync(req.identifier);
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // listing can fail on a cold start; still cancel the legacy weekly ids
  }
  for (const id of DAILY_IDS) {
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch {
      // ignore
    }
  }
}

/** The soonest still-pending local notification, or null if none are scheduled. */
export async function getNextScheduledAt(now: Date = new Date()): Promise<Date | null> {
  if (!Notifications) return null;
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    const triggers = all.map((r) => (r.trigger ?? {}) as LooseTrigger);
    return earliestTriggerDate(triggers, now);
  } catch {
    return null;
  }
}

export { formatNextWhen, dateFromTrigger };

/** One-off reminder 60 seconds from now, with the same copy the daily reminder would use. */
export async function scheduleReminderInOneMinute(
  lang: LangCode,
  opts: ScheduleDailyOpts = {},
): Promise<Date | null> {
  if (!Notifications) return null;
  await configureNotifications(lang);
  const ok = await requestPermission();
  if (!ok) return null;
  const when = new Date(Date.now() + 60_000);
  const locale = opts.locale ?? 'he-IL';
  const currency = opts.currencyLabel ?? 'USD';
  const { title, body } = renderDailyReminderText(lang, locale, currency, dailyPayloadFromState(opts));
  try {
    await Notifications.cancelScheduledNotificationAsync(MINUTE_TEST_ID);
  } catch {
    // ignore
  }
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: MINUTE_TEST_ID,
      content: {
        title,
        body,
        sound: true,
        data: { kind: 'daily-minute-test' },
        ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: when,
        channelId: CHANNEL,
        delivery: 'alarmClock',
      },
    });
    return when;
  } catch (err) {
    console.warn('scheduleReminderInOneMinute failed', err);
    return null;
  }
}

export async function scheduleDailyUpdates(
  enabled: boolean,
  clock: AlertClock = { hour: DEFAULT_ALERT_HOUR, minute: DEFAULT_ALERT_MINUTE },
  lang: LangCode = 'en',
  opts: ScheduleDailyOpts = {},
): Promise<void> {
  if (!Notifications) return;
  await configureNotifications(lang);
  await cancelDailyReminders();
  if (!enabled) return;
  const ok = await requestPermission();
  if (!ok) return;
  const { hour, minute } = clampAlertClock(clock.hour, clock.minute);
  const locale = opts.locale ?? 'en';
  const currency = opts.currencyLabel ?? 'USD';
  const payload = dailyPayloadFromState(opts);
  const generic = renderDailyReminderText(lang, locale, currency, { ...payload, mode: 'generic', stale: false });
  const rich = renderDailyReminderText(lang, locale, currency, payload);
  const todayKey = localIsoDate(new Date());
  const { SchedulableTriggerInputTypes } = Notifications;
  for (const when of upcomingSunFriOccurrences({ hour, minute }, new Date(), 6)) {
    const id = dailyReminderId(when);
    const { title, body } = localIsoDate(when) === todayKey ? rich : generic;
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: {
          title,
          body,
          sound: true,
          data: { kind: 'daily' },
          ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {}),
        },
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date: when,
          channelId: CHANNEL,
          // 2.2.0: exact (setExactAndAllowWhileIdle) when the exact-alarm permission is granted,
          // without the permanent status-bar alarm icon that 'alarmClock' shows for 6 queued days.
          delivery: 'bestEffort',
        },
      });
    } catch (err) {
      console.warn('scheduleDailyUpdates failed', id, err);
    }
  }
}

export async function notifyCrossing(
  events: TargetEvent[],
  rates: RatesData,
  lang: LangCode,
  locale: string,
): Promise<Target[]> {
  // Returns the (possibly) notification-stamped target list — caller saves.
  if (!Notifications || events.length === 0) return [];
  const tFn = makeT(lang);
  const list: Target[] = [];
  // We'll stamp notifiedAt on crossed events only, once.
  const seen = new Set<string>();
  for (const ev of events) {
    if (ev.type !== 'crossed') continue;
    if (ev.target.notifiedAt && ev.target.zoneEnteredAt && ev.target.notifiedAt >= ev.target.zoneEnteredAt) continue;
    if (seen.has(ev.target.id)) continue;
    seen.add(ev.target.id);
    const pair = pairLabel(ev.target.from, ev.target.to);
    const title = tFn('notifyCrossedTitle', { pair });
    const body = tFn('notifyCrossedBody', {
      from: ev.target.from,
      to: ev.target.to,
      rate: fmtRate(ev.rate, locale),
      target: fmtRate(ev.target.threshold, locale),
    });
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        data: { kind: 'crossed', targetId: ev.target.id },
        ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {}),
      },
      trigger: immediateTrigger(),
    }).catch(() => {});
    list.push(ev.target);
  }
  return list;
}

export async function fireDailyContent(
  targets: Target[],
  rates: RatesData,
  lang: LangCode,
  locale: string,
): Promise<void> {
  if (!Notifications) return;
  const enabled = targets.filter((t) => t.enabled);
  if (enabled.length === 0) return;
  const tFn = makeT(lang);
  const lines: string[] = [];
  for (const tgt of enabled.slice(0, 3)) {
    const v = viewTarget(tgt, rates);
    if (v.rate == null) continue;
    const rec = v.recommend === 'now' ? tFn('recommendNow') : v.missed ? tFn('youMissed') : tFn('recommendWait');
    let body = tFn('notifyDailyBody', {
      from: tgt.from,
      to: tgt.to,
      rate: fmtRate(v.rate, locale),
      target: fmtRate(tgt.threshold, locale),
      rec,
    });
    if (v.missed) {
      body +=
        ' ' +
        tFn('youMissedBody', {
          pair: pairLabel(tgt.from, tgt.to),
          target: fmtRate(tgt.threshold, locale),
        });
    }
    lines.push(body);
  }
  if (lines.length === 0) return;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: tFn('notifyDailyTitle'),
      body: lines.join(' '),
      sound: true,
      categoryIdentifier: 'mh-daily',
      data: { kind: 'daily' },
      ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {}),
    },
    trigger: immediateTrigger(),
  }).catch(() => {});
}

/** Used only to satisfy unused-import lints if a build tree-shakes format helpers. */
export function _fmtDistance(n: number, locale: string): string {
  return fmtSigned(n, locale);
}

export { interpolate };
