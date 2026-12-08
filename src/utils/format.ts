const nfCache = new Map<string, Intl.NumberFormat>();

function nf(locale: string, min: number, max: number): Intl.NumberFormat | null {
  const key = `${locale}|${min}|${max}`;
  let f = nfCache.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat(locale, { minimumFractionDigits: min, maximumFractionDigits: max });
    } catch {
      try {
        f = new Intl.NumberFormat('en-US', { minimumFractionDigits: min, maximumFractionDigits: max });
      } catch {
        return null;
      }
    }
    nfCache.set(key, f);
  }
  return f;
}

export function fmtNumber(value: number, locale: string, min = 0, max = 2): string {
  if (!isFinite(value)) return '—';
  const f = nf(locale, min, max);
  return f ? f.format(value) : value.toFixed(max);
}

/** Pick sensible decimals for an exchange rate based on magnitude. */
export function fmtRate(value: number, locale: string): string {
  const a = Math.abs(value);
  const d = a >= 1000 ? 2 : a >= 100 ? 2 : a >= 1 ? 4 : a >= 0.01 ? 4 : 6;
  return fmtNumber(value, locale, Math.min(d, 2), d);
}

/** Money-ish amounts (converter results). */
export function fmtAmount(value: number, locale: string): string {
  const a = Math.abs(value);
  const d = a >= 1000 ? 2 : a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
  return fmtNumber(value, locale, a >= 1 ? 2 : 0, d);
}

export function fmtPct(pct: number, locale: string, signed = true): string {
  const body = fmtNumber(Math.abs(pct), locale, 2, 2) + '%';
  if (!signed) return body;
  return (pct > 0 ? '+' : pct < 0 ? '−' : '') + body;
}

export function fmtSigned(value: number, locale: string): string {
  const body = fmtRate(Math.abs(value), locale);
  return (value > 0 ? '+' : value < 0 ? '−' : '') + body;
}

export function fmtDate(iso: string | number, locale: string, withYear = true): string {
  const d = typeof iso === 'number' ? new Date(iso) : new Date(iso + 'T12:00:00Z');
  if (isNaN(d.getTime())) return String(iso);
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      ...(withYear ? { year: 'numeric' } : {}),
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function fmtDateTime(ts: number, locale: string): string {
  const d = new Date(ts);
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toISOString().replace('T', ' ').slice(0, 16);
  }
}

export function isoDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86400000);
  return d.toISOString().slice(0, 10);
}
