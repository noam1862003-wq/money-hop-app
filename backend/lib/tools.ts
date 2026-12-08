/**
 * Tool implementations for the Nabi proxy.
 * getRates / getHistoryStats use Frankfurter (ECB reference rates): free, keyless.
 * searchNews is a STUB that only calls a provider when NEWS_API_KEY is set.
 */

const FRANKFURTER = 'https://api.frankfurter.dev/v1';

export const TOOL_DEFS = [
  {
    name: 'getRates',
    description: 'Latest ECB reference exchange rates. Returns units of each symbol per 1 `base`.',
    input_schema: {
      type: 'object',
      properties: {
        base: { type: 'string', description: 'ISO currency code, e.g. USD' },
        symbols: { type: 'array', items: { type: 'string' }, description: 'Optional list of ISO codes' },
      },
      required: ['base'],
    },
  },
  {
    name: 'getHistoryStats',
    description: 'Facts for 1 `from` in `to`: current, 1 week / 1 month / 1 year ago (with % change), 1-year low/high with dates.',
    input_schema: {
      type: 'object',
      properties: { from: { type: 'string' }, to: { type: 'string' } },
      required: ['from', 'to'],
    },
  },
  {
    name: 'searchNews',
    description: 'Search recent news headlines about a currency/central bank/economy. May return no articles if news is not configured.',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string' }, language: { type: 'string', description: 'ISO 639-1, e.g. en, he' } },
      required: ['query'],
    },
  },
] as const;

const code = (s: string) => s.trim().toUpperCase().slice(0, 3);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (from: string, n: number) => iso(new Date(Date.parse(from + 'T12:00:00Z') - n * 86400000));

export async function getRates(base: string, symbols?: string[]) {
  const q = new URLSearchParams({ base: code(base) });
  if (symbols?.length) q.set('symbols', symbols.map(code).join(','));
  const r = await fetch(`${FRANKFURTER}/latest?${q}`);
  if (!r.ok) throw new Error(`rates ${r.status}`);
  return r.json();
}

export async function getHistoryStats(fromRaw: string, toRaw: string) {
  const from = code(fromRaw);
  const to = code(toRaw);
  const start = iso(new Date(Date.now() - 372 * 86400000));
  const r = await fetch(`${FRANKFURTER}/${start}..?base=${from}&symbols=${to}`);
  if (!r.ok) throw new Error(`history ${r.status}`);
  const data = (await r.json()) as { rates: Record<string, Record<string, number>> };
  const pts = Object.entries(data.rates)
    .map(([date, v]) => ({ date, value: v[to] }))
    .filter((p) => typeof p.value === 'number')
    .sort((a, b) => a.date.localeCompare(b.date));
  if (pts.length < 2) return { from, to, error: 'not enough history' };
  const last = pts[pts.length - 1];
  const at = (n: number) => {
    const target = daysAgo(last.date, n);
    let hit = pts[0];
    for (const p of pts) if (p.date <= target) hit = p;
    return { date: hit.date, value: hit.value, changePct: ((last.value - hit.value) / hit.value) * 100 };
  };
  const low = pts.reduce((m, p) => (p.value < m.value ? p : m));
  const high = pts.reduce((m, p) => (p.value > m.value ? p : m));
  return { from, to, current: last, week: at(7), month: at(30), year: at(365), yearLow: low, yearHigh: high };
}

/**
 * STUB. Wire a real provider here (see README: GNews / NewsAPI.org / Tavily).
 * Without NEWS_API_KEY it returns an empty result so Nabi simply says it has no news.
 * Example below targets GNews (https://gnews.io/docs/v4#search-endpoint).
 */
export async function searchNews(query: string, language?: string) {
  const key = process.env.NEWS_API_KEY;
  if (!key || !query.trim()) return { articles: [], note: 'news search is not configured' };
  const q = new URLSearchParams({ q: query.slice(0, 120), max: '5', lang: language || 'en', apikey: key });
  const r = await fetch(`https://gnews.io/api/v4/search?${q}`);
  if (!r.ok) return { articles: [], note: `news provider error ${r.status}` };
  const j = (await r.json()) as { articles?: { title: string; url: string; publishedAt: string; source?: { name?: string } }[] };
  return {
    articles: (j.articles ?? []).map((a) => ({ title: a.title, url: a.url, publishedAt: a.publishedAt, source: a.source?.name })),
  };
}
