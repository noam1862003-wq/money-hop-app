// Free, keyless rate sources (same as the app): open.er-api (USD base) with Frankfurter fallback.
async function getJSON(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Returns a USD-based rate map, e.g. { USD: 1, ILS: 3.6, EUR: 0.9 }. */
export async function fetchUsdRates() {
  try {
    const j = await getJSON('https://open.er-api.com/v6/latest/USD');
    if (j && j.result === 'success' && j.rates) return { ...j.rates, USD: 1 };
  } catch {}
  for (const host of ['https://api.frankfurter.dev/v1', 'https://api.frankfurter.app']) {
    try {
      const j = await getJSON(`${host}/latest?base=USD`);
      if (j && j.rates) return { ...j.rates, USD: 1 };
    } catch {}
  }
  return null;
}
