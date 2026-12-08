/**
 * Plain historical facts for one currency pair, computed from the cached rate
 * history already in memory (no network, no forecasting, no recommendations):
 * current rate, the rate 1 week / 1 month / 1 year ago, and the 1-year low/high.
 * Used by the Obsession cards and by Nabi's demo answers so both always agree.
 */
import type { RatesData } from '../api/rates';

export type DatedValue = { date: string; value: number };

export type PastRate = DatedValue & {
  /** How much the CURRENT rate moved relative to this past rate, in %. */
  changePct: number;
};

export type RateSnapshot = {
  from: string;
  to: string;
  current: number | null;
  latestDate: string | null;
  week: PastRate | null;
  month: PastRate | null;
  year: PastRate | null;
  yearLow: DatedValue | null;
  yearHigh: DatedValue | null;
  /** 0 = at the 1-year low … 1 = at the 1-year high. */
  position: number | null;
};

const DAY = 86400000;

/** ISO date shifted by whole days (UTC-safe; inputs are YYYY-MM-DD). */
export function shiftIso(iso: string, days: number): string {
  const t = Date.parse(iso + 'T12:00:00Z');
  if (!isFinite(t)) return iso;
  return new Date(t + days * DAY).toISOString().slice(0, 10);
}

const EMPTY = (from: string, to: string): RateSnapshot => ({
  from,
  to,
  current: null,
  latestDate: null,
  week: null,
  month: null,
  year: null,
  yearLow: null,
  yearHigh: null,
  position: null,
});

export function rateSnapshot(rates: RatesData | null | undefined, from: string, to: string): RateSnapshot {
  const out = EMPTY(from, to);
  if (!rates || from === to) return out;
  const fr = rates.latest[from];
  const tr = rates.latest[to];
  if (!fr || !tr) return out;
  const current = tr / fr;
  out.current = current;
  out.latestDate = rates.latestDate || null;

  const h = rates.history;
  const f = h.series[from];
  const t = h.series[to];
  if (!f || !t || h.dates.length < 2) return out;

  const n = h.dates.length;
  const valueAt = (i: number): number | null => {
    const a = f[i];
    const b = t[i];
    return a && b ? b / a : null;
  };
  const anchor = rates.latestDate || h.dates[n - 1];

  /** Last known pair value on or before `date`. */
  const onOrBefore = (date: string): DatedValue | null => {
    // dates are sorted ascending: binary search for the last index <= date
    let lo = 0;
    let hi = n - 1;
    let idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (h.dates[mid] <= date) {
        idx = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    for (let i = idx; i >= 0; i--) {
      const v = valueAt(i);
      if (v != null) return { date: h.dates[i], value: v };
    }
    return null;
  };

  const past = (days: number): PastRate | null => {
    const target = shiftIso(anchor, -days);
    if (h.dates[0] > target) {
      // History doesn't reach that far back (e.g. only a 2-week fallback was cached).
      // Allow a few days of slack for weekends/holidays, otherwise give up.
      if (Date.parse(h.dates[0] + 'T12:00:00Z') - Date.parse(target + 'T12:00:00Z') > 5 * DAY) return null;
    }
    const p = onOrBefore(target) ?? (() => {
      for (let i = 0; i < n; i++) {
        const v = valueAt(i);
        if (v != null) return { date: h.dates[i], value: v };
      }
      return null;
    })();
    if (!p || p.value <= 0) return null;
    return { ...p, changePct: ((current - p.value) / p.value) * 100 };
  };

  out.week = past(7);
  out.month = past(30);
  out.year = past(365);

  // Only claim a "1-year" range when the cached history really spans about a year
  // (a 2-week fallback cache must not be presented as a 12-month low/high).
  if (h.dates[0] > shiftIso(anchor, -350)) return out;
  const cutoff = shiftIso(anchor, -365);
  let low: DatedValue | null = null;
  let high: DatedValue | null = null;
  for (let i = 0; i < n; i++) {
    if (h.dates[i] < cutoff) continue;
    const v = valueAt(i);
    if (v == null) continue;
    if (!low || v < low.value) low = { date: h.dates[i], value: v };
    if (!high || v > high.value) high = { date: h.dates[i], value: v };
  }
  // The live snapshot can be fresher than the last history row.
  if (low && current < low.value) low = { date: anchor, value: current };
  if (high && current > high.value) high = { date: anchor, value: current };
  out.yearLow = low;
  out.yearHigh = high;
  if (low && high && high.value > low.value) {
    out.position = Math.max(0, Math.min(1, (current - low.value) / (high.value - low.value)));
  }
  return out;
}

/** Major pairs shown in the "today's rate" area, against the user's home currency. */
export const MAJOR_CODES = ['USD', 'EUR', 'GBP', 'CHF', 'JPY'] as const;

export function majorsFor(base: string): string[] {
  return MAJOR_CODES.filter((c) => c !== base);
}
