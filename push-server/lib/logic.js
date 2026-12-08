// Pure helpers (no I/O) — unit-tested in scripts/logic.test.mjs.

export const DEFAULT_TZ = 'Asia/Jerusalem';

/** Local wall-clock parts for `now` in an IANA timezone. */
export function localParts(now, tz) {
  let zone = tz || DEFAULT_TZ;
  let fmt;
  try {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
  } catch {
    zone = DEFAULT_TZ;
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
  }
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  const dows = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    dow: dows[p.weekday],
    minutes: Number(p.hour) * 60 + Number(p.minute),
  };
}

/** Early tolerance (the Hobby schedule fires within a 15-min jitter window) and late grace. */
export const EARLY_MIN = 5;
export const LATE_MIN = 120;

/** Should this user get today's push right now? Never on Saturday (user's local day). */
export function isDue(user, now) {
  if (!user || !user.enabled) return false;
  const lp = localParts(now, user.tz);
  if (lp.dow === 6) return false;
  if (user.lastSentDate === lp.date) return false;
  const target = user.hour * 60 + user.minute;
  const diff = lp.minutes - target;
  return diff >= -EARLY_MIN && diff <= LATE_MIN;
}

export function pairRate(rates, from, to) {
  if (!rates) return null;
  const f = rates[from];
  const t = rates[to];
  if (!f || !t) return null;
  return t / f;
}

/** Same rounding as the app's fmtRate(). */
export function fmtRate(value, locale) {
  const a = Math.abs(value);
  const d = a >= 100 ? 2 : a >= 0.01 ? 4 : 6;
  const min = Math.min(d, 2);
  try {
    return new Intl.NumberFormat(locale || 'en', { minimumFractionDigits: min, maximumFractionDigits: d }).format(value);
  } catch {
    return value.toFixed(d);
  }
}

export function interpolate(tpl, vars) {
  return String(tpl ?? '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
}

/** Same decision as the app's buildDailyReminderPayload(). */
export function decide(user, rate) {
  const t = user.target;
  if (!t || rate == null) return { mode: 'generic' };
  const hit = t.side === 'below' ? rate <= t.threshold : rate >= t.threshold;
  if (hit) return { mode: 'hit' };
  const gap = t.side === 'below' ? rate - t.threshold : t.threshold - rate;
  if (user.lastRate != null) {
    const prevGap = t.side === 'below' ? user.lastRate - t.threshold : t.threshold - user.lastRate;
    if (gap > prevGap + 1e-8) return { mode: 'away', gap };
  }
  return { mode: 'gap', gap };
}

export function renderMessage(user, rate) {
  const tp = user.templates || {};
  const d = decide(user, rate);
  const locale = user.locale || 'he-IL';
  const vars = {
    currency: user.currencyLabel || 'USD',
    rate: rate != null ? fmtRate(rate, locale) : '',
    gap: d.gap != null ? fmtRate(d.gap, locale) : '',
    target: user.target ? fmtRate(user.target.threshold, locale) : '',
  };
  const tpl = d.mode === 'hit' ? tp.hit : d.mode === 'gap' ? tp.gap : d.mode === 'away' ? tp.away : tp.generic;
  return { mode: d.mode, title: tp.title || 'Money Hop', body: interpolate(tpl || '{currency}', vars) };
}

const CODE = /^[A-Z]{3}$/;
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Validate + normalise a registration body. Returns null if invalid. */
export function sanitizeRegistration(b) {
  if (!b || typeof b !== 'object') return null;
  const token = typeof b.token === 'string' ? b.token.trim() : '';
  if (token.length < 20 || token.length > 4096) return null;
  const hour = Math.round(Number(b.hour));
  const minute = Math.round(Number(b.minute));
  if (!(hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59)) return null;
  let tz = str(b.tz, 64) || DEFAULT_TZ;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
  } catch {
    tz = DEFAULT_TZ;
  }
  let target = null;
  const t = b.target;
  if (t && CODE.test(t.from) && CODE.test(t.to) && Number.isFinite(Number(t.threshold)) && (t.side === 'below' || t.side === 'above')) {
    target = { from: t.from, to: t.to, threshold: Number(t.threshold), side: t.side };
  }
  const tp = b.templates && typeof b.templates === 'object' ? b.templates : {};
  return {
    enabled: b.enabled !== false,
    platform: b.platform === 'ios' ? 'ios' : 'android',
    hour, minute, tz,
    lang: str(b.lang, 8) || 'he',
    locale: str(b.locale, 16) || 'he-IL',
    currencyLabel: str(b.currencyLabel, 40) || 'USD',
    pair: CODE.test(b.from) && CODE.test(b.to) ? { from: b.from, to: b.to } : { from: 'USD', to: 'ILS' },
    target,
    templates: {
      title: str(tp.title, 80), gap: str(tp.gap, 200), hit: str(tp.hit, 200),
      away: str(tp.away, 200), generic: str(tp.generic, 200),
      testTitle: str(tp.testTitle, 80), testBody: str(tp.testBody, 200),
    },
    appVersion: str(b.appVersion, 16),
    token,
  };
}
