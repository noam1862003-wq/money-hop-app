/**
 * 2.2.0: server push. The app registers its FCM device token + reminder settings with the
 * free Money Hop push server (Vercel, see push-server/). The server sends the Sun–Fri daily
 * reminder at the chosen local time, with today's rate and the distance to the target.
 *
 * Writes are cheap but not free (Blob op limits), so we only re-register when the payload
 * changes or once a week.
 */
import { Platform } from 'react-native';
import appJson from '../../app.json';
import { makeT, type LangCode } from '../i18n';
import type { Target } from '../state/targets';
import { loadJSON, saveJSON } from './storage';

const CACHE_KEY = 'mh:push:v1';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_NOT_READY_MS = 6 * 60 * 60 * 1000;

export type PushRegistrationInput = {
  enabled: boolean;
  hour: number;
  minute: number;
  lang: LangCode;
  locale: string;
  currencyLabel: string;
  featured: string;
  base: string;
  targets: Target[];
};

export type PushStatus = { ok: boolean; pushReady: boolean };

type Cache = { hash: string; at: number; pushReady: boolean; token: string };

export function getPushEndpoint(): string | null {
  const v = ((appJson.expo.extra as { pushEndpoint?: string } | undefined)?.pushEndpoint ?? '').trim();
  return v.startsWith('https://') ? v.replace(/\/+$/, '') : null;
}

function deviceTimeZone(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const L = require('expo-localization') as typeof import('expo-localization');
    const tz = L.getCalendars?.()[0]?.timeZone;
    if (tz) return tz;
  } catch {
    // ignore
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jerusalem';
  } catch {
    return 'Asia/Jerusalem';
  }
}

async function deviceToken(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const N = require('expo-notifications') as typeof import('expo-notifications');
    const t = await N.getDevicePushTokenAsync();
    return typeof t?.data === 'string' && t.data.length > 20 ? t.data : null;
  } catch (err) {
    console.warn('push token unavailable', err);
    return null;
  }
}

export function buildRegistrationBody(input: PushRegistrationInput, token: string) {
  const tFn = makeT(input.lang);
  const tgt = input.targets.find((x) => x.enabled) ?? null;
  return {
    token,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    enabled: input.enabled,
    hour: input.hour,
    minute: input.minute,
    tz: deviceTimeZone(),
    lang: input.lang,
    locale: input.locale,
    currencyLabel: input.currencyLabel,
    from: input.featured === input.base ? 'USD' : input.featured,
    to: input.featured === input.base ? 'ILS' : input.base,
    target: tgt ? { from: tgt.from, to: tgt.to, threshold: tgt.threshold, side: tgt.side } : null,
    templates: {
      title: tFn('notifyDailyTitle'),
      gap: tFn('notifyDailyGap'),
      hit: tFn('notifyDailyHit'),
      away: tFn('notifyDailyAway'),
      generic: tFn('notifyDailySchedBody'),
      testTitle: tFn('notifyTestTitle'),
      testBody: tFn('notifyTestBody'),
    },
    appVersion: appJson.expo.version,
  };
}

function hashOf(body: object): string {
  const s = JSON.stringify(body);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${s.length}:${h >>> 0}`;
}

async function post(body: object): Promise<{ ok: boolean; pushReady: boolean; test?: { ok: boolean } }> {
  const url = getPushEndpoint();
  if (!url) return { ok: false, pushReady: false };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(`${url}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; pushReady?: boolean; test?: { ok: boolean } };
    return { ok: res.ok && !!j.ok, pushReady: !!j.pushReady, test: j.test };
  } catch {
    return { ok: false, pushReady: false };
  } finally {
    clearTimeout(timer);
  }
}

/** Last known server state (used offline / on cold start). */
export async function cachedPushStatus(): Promise<PushStatus> {
  const c = await loadJSON<Cache>(CACHE_KEY);
  return { ok: !!c, pushReady: !!c?.pushReady };
}

/** Register (or unregister) with the push server. Skips the network when nothing changed. */
export async function syncPushRegistration(input: PushRegistrationInput): Promise<PushStatus> {
  if (!getPushEndpoint()) return { ok: false, pushReady: false };
  const token = await deviceToken();
  if (!token) return { ok: false, pushReady: false };
  const body = buildRegistrationBody(input, token);
  const hash = hashOf(body);
  const cache = await loadJSON<Cache>(CACHE_KEY);
  // Unchanged: skip the write (re-check every 6 h while the server is not ready yet, weekly otherwise).
  const maxAge = cache?.pushReady ? WEEK_MS : RETRY_NOT_READY_MS;
  if (cache && cache.hash === hash && Date.now() - cache.at < maxAge) {
    return { ok: true, pushReady: cache.pushReady };
  }
  const r = await post(body);
  if (r.ok) {
    await saveJSON(CACHE_KEY, { hash, at: Date.now(), pushReady: r.pushReady, token } satisfies Cache);
    return { ok: true, pushReady: r.pushReady };
  }
  // Offline / server error: the server still has this device's last registration, so keep
  // server mode (no duplicate local alarms). The changed payload is retried on the next sync.
  if (cache?.pushReady && cache.token === token && Date.now() - cache.at < 2 * WEEK_MS) {
    return { ok: true, pushReady: true };
  }
  return { ok: false, pushReady: false };
}

/** Ask the server to push a test notification to this device right now. */
export async function requestServerTestPush(input: PushRegistrationInput): Promise<boolean> {
  if (!getPushEndpoint()) return false;
  const token = await deviceToken();
  if (!token) return false;
  const r = await post({ ...buildRegistrationBody(input, token), test: true });
  return !!r.ok && !!r.test?.ok;
}
