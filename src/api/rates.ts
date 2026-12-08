import { CURRENCY_CODES } from '../utils/currencies';
import { isoDaysAgo } from '../utils/format';
import { loadJSON, saveJSON } from '../utils/storage';

/** All rates are "units of currency per 1 USD". */
export type RateMap = Record<string, number>;

export type History = {
  dates: string[];
  /** Columnar per-currency series aligned with `dates` (null = missing). */
  series: Record<string, (number | null)[]>;
};

export type RatesData = {
  fetchedAt: number;
  latestDate: string;
  latest: RateMap;
  prevDate: string | null;
  prev: RateMap | null;
  history: History;
  source: 'frankfurter' | 'er-api';
};

const CACHE_KEY = 'mh:rates:v1';
export const STALE_MS = 12 * 60 * 60 * 1000;
const FRANKFURTER_HOSTS = ['https://api.frankfurter.dev/v1', 'https://api.frankfurter.app'];
const ER_API = 'https://open.er-api.com/v6/latest/USD';

async function fetchJSON<T>(url: string, timeoutMs = 15000): Promise<T> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => ctrl?.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl?.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function frankfurter<T>(path: string): Promise<T> {
  let lastErr: unknown;
  for (const host of FRANKFURTER_HOSTS) {
    try {
      return await fetchJSON<T>(`${host}/${path}`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr ?? new Error('Frankfurter unavailable');
}

type FLatest = { base: string; date: string; rates: RateMap };
type FSeries = { base: string; start_date: string; end_date: string; rates: Record<string, RateMap> };
type ErLatest = { result: string; time_last_update_unix?: number; rates: RateMap };

function clean(rates: RateMap | undefined | null): RateMap {
  const out: RateMap = { USD: 1 };
  if (!rates) return out;
  for (const [k, v] of Object.entries(rates)) {
    if (typeof v === 'number' && isFinite(v) && v > 0) out[k] = v;
  }
  out.USD = 1;
  return out;
}

function buildHistory(series: FSeries | null): History {
  if (!series?.rates) return { dates: [], series: {} };
  const dates = Object.keys(series.rates).sort();
  const codes = new Set<string>(['USD']);
  for (const d of dates) for (const c of Object.keys(series.rates[d] ?? {})) codes.add(c);
  const out: History['series'] = {};
  for (const c of codes) {
    out[c] = dates.map((d) => (c === 'USD' ? 1 : (series.rates[d]?.[c] ?? null)));
  }
  return { dates, series: out };
}

function rowAt(history: History, idx: number): RateMap {
  const r: RateMap = {};
  for (const [c, arr] of Object.entries(history.series)) {
    const v = arr[idx];
    if (v != null) r[c] = v;
  }
  return r;
}

const HISTORY_DAYS = 372;

/** An existing cache can be topped up (cheap) instead of re-downloading a year of history. */
function canIncrement(prev: RatesData | null | undefined): prev is RatesData {
  const d = prev?.history?.dates;
  if (!d || d.length < 200) return false;
  return d[0] <= isoDaysAgo(HISTORY_DAYS - 30) && d[d.length - 1] >= isoDaysAgo(20);
}

/** Append newer days from a (small) series response onto cached history; trims the head. */
function mergeHistory(old: History, fresh: FSeries): History {
  const newDates = Object.keys(fresh.rates ?? {}).sort();
  const lastOld = old.dates[old.dates.length - 1];
  const add = newDates.filter((d) => d > lastOld);
  const revised = newDates.includes(lastOld) ? fresh.rates[lastOld] : null;
  if (add.length === 0 && !revised) return old;
  const cut = old.dates.findIndex((d) => d >= isoDaysAgo(HISTORY_DAYS + 8));
  const from = cut < 0 ? 0 : cut;
  const dates = old.dates.slice(from).concat(add);
  const codes = new Set<string>(Object.keys(old.series));
  for (const d of add) for (const c of Object.keys(fresh.rates[d] ?? {})) codes.add(c);
  const series: History['series'] = {};
  for (const c of codes) {
    const base = (old.series[c] ?? new Array(old.dates.length).fill(null)).slice(from);
    if (revised && c !== 'USD' && revised[c] != null) base[base.length - 1] = revised[c];
    for (const d of add) base.push(c === 'USD' ? 1 : (fresh.rates[d]?.[c] ?? null));
    series[c] = base;
  }
  return { dates, series };
}

/**
 * Fetch rates. Pass the cached data as `cached` to download only the days since the
 * last cached date; without it (first run) a full year of history is fetched.
 * Throws only if no source at all responded.
 */
export async function fetchRates(cached?: RatesData | null): Promise<RatesData> {
  const inc = canIncrement(cached) ? cached : null;
  const seriesReq: Promise<FSeries> = inc
    ? frankfurter<FSeries>(`${inc.history.dates[inc.history.dates.length - 1]}..?base=USD`)
    : frankfurter<FSeries>(`${isoDaysAgo(HISTORY_DAYS)}..?base=USD`).catch(() =>
        // smaller fallback request: last ~2 weeks only
        frankfurter<FSeries>(`${isoDaysAgo(16)}..?base=USD`),
      );
  const [seriesRes, latestRes, erRes] = await Promise.allSettled([
    seriesReq,
    // An open-ended series already ends at the latest day, so the extra call is only for a cold start.
    inc ? Promise.resolve(null) : frankfurter<FLatest>('latest?base=USD'),
    fetchJSON<ErLatest>(ER_API),
  ]);

  if (inc && seriesRes.status === 'rejected') throw seriesRes.reason; // keep the cache, flag offline

  const series = seriesRes.status === 'fulfilled' ? seriesRes.value : null;
  const fLatest = latestRes.status === 'fulfilled' ? latestRes.value : null;
  const er = erRes.status === 'fulfilled' && erRes.value?.result === 'success' ? erRes.value : null;

  const history: History = inc && series ? mergeHistory(inc.history, series) : buildHistory(series);

  // Merge a newer "latest" snapshot into history if needed.
  if (fLatest?.date && fLatest.rates) {
    const last = history.dates[history.dates.length - 1];
    if (!last || fLatest.date > last) {
      const rates = clean(fLatest.rates);
      history.dates.push(fLatest.date);
      const n = history.dates.length;
      for (const c of new Set([...Object.keys(history.series), ...Object.keys(rates)])) {
        const arr = history.series[c] ?? new Array(n - 1).fill(null);
        arr.push(rates[c] ?? null);
        history.series[c] = arr;
      }
    }
  }

  const n = history.dates.length;
  if (n === 0 && !er) {
    throw new Error('No exchange rate source reachable');
  }

  let latest: RateMap = n ? clean(rowAt(history, n - 1)) : {};
  let latestDate = n ? history.dates[n - 1] : '';
  const prev = n > 1 ? clean(rowAt(history, n - 2)) : null;
  const prevDate = n > 1 ? history.dates[n - 2] : null;

  // Fill in currencies ECB doesn't publish from open.er-api.com.
  if (er) {
    const erRates = clean(er.rates);
    if (!n) {
      latest = erRates;
      latestDate = er.time_last_update_unix
        ? new Date(er.time_last_update_unix * 1000).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);
    } else {
      for (const c of CURRENCY_CODES) if (latest[c] == null && erRates[c] != null) latest[c] = erRates[c];
    }
  }

  const data: RatesData = {
    fetchedAt: Date.now(),
    latestDate,
    latest,
    prevDate,
    prev,
    history,
    source: n ? 'frankfurter' : 'er-api',
  };
  void saveJSON(CACHE_KEY, data);
  return data;
}

export async function loadCachedRates(): Promise<RatesData | null> {
  const d = await loadJSON<RatesData>(CACHE_KEY);
  if (!d || !d.latest || !d.history || !Array.isArray(d.history.dates)) return null;
  return d;
}

export function isStale(d: RatesData | null): boolean {
  return !d || Date.now() - d.fetchedAt > STALE_MS;
}

/* ---------- Derived helpers ---------- */

/** Value of 1 `from` expressed in `to`. */
export function pairRate(rates: RateMap | null | undefined, from: string, to: string): number | null {
  if (!rates) return null;
  const f = rates[from];
  const t = rates[to];
  if (!f || !t) return null;
  return t / f;
}

export type DailyChange = { value: number; prev: number | null; abs: number | null; pct: number | null };

export function dailyChange(d: RatesData, from: string, to: string): DailyChange | null {
  const value = pairRate(d.latest, from, to);
  if (value == null) return null;
  const prev = pairRate(d.prev, from, to);
  if (prev == null) return { value, prev: null, abs: null, pct: null };
  return { value, prev, abs: value - prev, pct: ((value - prev) / prev) * 100 };
}

export type Point = { date: string; value: number };

/** Pair series from history, optionally only the last `days` calendar days. */
export function pairSeries(h: History, from: string, to: string, days?: number): Point[] {
  const f = h.series[from];
  const t = h.series[to];
  if (!f || !t) return [];
  const cutoff = days ? isoDaysAgo(days) : '';
  const out: Point[] = [];
  for (let i = 0; i < h.dates.length; i++) {
    const date = h.dates[i];
    if (date < cutoff) continue;
    const a = f[i];
    const b = t[i];
    if (a && b) out.push({ date, value: b / a });
  }
  return out;
}
