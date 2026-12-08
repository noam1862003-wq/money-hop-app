/**
 * Pure helpers for Sun–Fri local daily reminders (no React Native imports).
 * Expo weekday numbers are 1 = Sunday … 7 = Saturday, matching Java Calendar.
 */
export type AlertClock = { hour: number; minute: number };

/** Next 6 local Sun–Fri occurrences at `clock` that are strictly after `now`. */
export function upcomingSunFriOccurrences(
  clock: AlertClock,
  now: Date = new Date(),
  count = 6,
): Date[] {
  const hour = clock.hour;
  const minute = clock.minute;
  const out: Date[] = [];
  // Walk up to 3 weeks; Saturday is skipped.
  for (let i = 0; i < 21 && out.length < count; i++) {
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + i,
      hour,
      minute,
      0,
      0,
    );
    if (candidate.getDay() === 6) continue;
    if (candidate.getTime() <= now.getTime()) continue;
    out.push(candidate);
  }
  return out;
}

export function localIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dailyReminderId(d: Date): string {
  return `mh-daily-${localIsoDate(d)}`;
}

export const DAILY_ID_PREFIX = 'mh-daily-';
export const MINUTE_TEST_ID = 'mh-minute-test';
export const IMMEDIATE_TEST_ID = 'mh-test-now';

export type LooseTrigger = {
  type?: string;
  value?: number;
  date?: Date | number;
  weekday?: number;
  hour?: number;
  minute?: number;
  seconds?: number;
};

/** Next local Date for an Expo weekday (1 = Sun … 7 = Sat) at hour:minute, after `now`. */
export function nextOccurrenceForExpoWeekday(
  expoWeekday: number,
  hour: number,
  minute: number,
  now: Date,
): Date {
  const targetJsDow = expoWeekday - 1;
  const result = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
  let delta = (targetJsDow - now.getDay() + 7) % 7;
  if (delta === 0 && result.getTime() <= now.getTime()) delta = 7;
  result.setDate(result.getDate() + delta);
  return result;
}

export function dateFromTrigger(trigger: LooseTrigger | null | undefined, now: Date): Date | null {
  if (!trigger || typeof trigger !== 'object') return null;
  const type = trigger.type;
  if (type === 'date' || trigger.value != null || trigger.date != null) {
    const raw =
      typeof trigger.value === 'number'
        ? trigger.value
        : trigger.date instanceof Date
          ? trigger.date.getTime()
          : typeof trigger.date === 'number'
            ? trigger.date
            : null;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      const d = new Date(raw);
      return d.getTime() > now.getTime() ? d : null;
    }
  }
  if (type === 'weekly' && trigger.weekday != null && trigger.hour != null && trigger.minute != null) {
    return nextOccurrenceForExpoWeekday(trigger.weekday, trigger.hour, trigger.minute, now);
  }
  if (type === 'daily' && trigger.hour != null && trigger.minute != null) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), trigger.hour, trigger.minute, 0, 0);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    return d;
  }
  return null;
}

export function earliestTriggerDate(triggers: LooseTrigger[], now: Date): Date | null {
  let best: Date | null = null;
  for (const t of triggers) {
    const d = dateFromTrigger(t, now);
    if (!d) continue;
    if (!best || d.getTime() < best.getTime()) best = d;
  }
  return best;
}

export function formatNextWhen(date: Date, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `${localIsoDate(date)} ${hh}:${mm}`;
  }
}

export type DailyReminderMode = 'generic' | 'hit' | 'gap' | 'away';

export type DailyReminderPayload = {
  mode: DailyReminderMode;
  stale: boolean;
  rateDate: string | null;
  rate: number | null;
  threshold: number | null;
  gap: number | null;
};

/** Positive distance = still on the wait side of the target (same rule as targets.ts). */
export function signedDistance(rate: number, threshold: number, side: 'below' | 'above'): number {
  return side === 'below' ? rate - threshold : threshold - rate;
}

export function isHit(rate: number, threshold: number, side: 'below' | 'above'): boolean {
  return side === 'below' ? rate <= threshold : rate >= threshold;
}

/**
 * Decide the daily-reminder body. No target or no rate → generic invite.
 * If yesterday's distance is known and today's gap is larger, the rate is moving away.
 */
export function buildDailyReminderPayload(input: {
  hasTarget: boolean;
  rate: number | null;
  threshold: number | null;
  side: 'below' | 'above' | null;
  prevRate: number | null;
  stale: boolean;
  rateDate: string | null;
}): DailyReminderPayload {
  const stale = !!input.stale;
  const rateDate = input.rateDate;
  const rate = input.rate;
  const threshold = input.threshold;
  const side = input.side;
  if (!input.hasTarget || rate == null || threshold == null || !side) {
    return { mode: 'generic', stale, rateDate, rate, threshold, gap: null };
  }
  if (isHit(rate, threshold, side)) {
    return { mode: 'hit', stale, rateDate, rate, threshold, gap: 0 };
  }
  const gap = signedDistance(rate, threshold, side);
  if (input.prevRate != null) {
    const prevGap = signedDistance(input.prevRate, threshold, side);
    // Moving away: farther from the target than yesterday (ignore tiny float noise).
    if (gap > prevGap + 1e-8) {
      return { mode: 'away', stale, rateDate, rate, threshold, gap };
    }
  }
  return { mode: 'gap', stale, rateDate, rate, threshold, gap };
}
