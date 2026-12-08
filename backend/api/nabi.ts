/**
 * POST /api/nabi — Nabi chat proxy (Vercel Function, Web-standard handler).
 *
 * The mobile app sends { messages, lang, locale, base, featured, snapshots, client }.
 * This function calls an LLM (Anthropic Messages API by default) with three tools:
 *   getRates, getHistoryStats  -> real data from Frankfurter (ECB), keyless
 *   searchNews                 -> STUB: calls a news API only if NEWS_API_KEY is configured
 * and returns { reply, sources? }.
 *
 * NOT DEPLOYED. No keys in this repo: set ANTHROPIC_API_KEY (and optionally NEWS_API_KEY)
 * as server-side environment variables in the hosting dashboard. See ../README.md.
 */
import { getHistoryStats, getRates, searchNews, TOOL_DEFS } from '../lib/tools';

export const config = { maxDuration: 30 };

const MODEL = process.env.NABI_MODEL || 'claude-haiku-5-5';
const MAX_TOOL_ROUNDS = 4;
const MAX_USER_CHARS = 500;
const MAX_TURNS = 12;

const DISCLAIMER_HE = 'זה לא ייעוץ השקעות או המלצה מורשית לקנייה ומכירה';

type Turn = { role: 'user' | 'assistant'; content: string };
type Body = {
  messages?: Turn[];
  lang?: string;
  locale?: string;
  base?: string;
  featured?: string;
  snapshots?: unknown[];
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

function systemPrompt(b: Body): string {
  return [
    'You are Nabi (נבי), a friendly, personal currency buddy inside the Money Hop app. Talk like a thoughtful friend, in short conversational paragraphs.',
    `Reply in the user's language (app language code: ${b.lang ?? 'en'}).`,
    'You give OPINIONS about how a currency looks relative to its recent history, never licensed investment advice, and you never tell the user to buy or sell.',
    `When the user asks whether to buy/sell/exchange, say you cannot advise, then explain what the numbers show. Include this idea once per answer, naturally: "${DISCLAIMER_HE}" (translated into the user's language).`,
    'Ground every number in tool results or the on-device snapshots provided. If you lack data, say so. Never invent rates or news.',
    `User's home currency: ${b.base ?? 'ILS'}; featured currency: ${b.featured ?? 'USD'}.`,
    'On-device snapshots (JSON, computed from the app’s cached ECB history): ' + JSON.stringify((b.snapshots ?? []).slice(0, 4)),
    'Use searchNews only when the user asks why a currency moved or about news; cite headlines briefly.',
  ].join('\n');
}

async function runTool(name: string, input: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'getRates':
      return getRates(String(input.base ?? 'USD'), Array.isArray(input.symbols) ? (input.symbols as string[]) : undefined);
    case 'getHistoryStats':
      return getHistoryStats(String(input.from ?? 'USD'), String(input.to ?? 'ILS'));
    case 'searchNews':
      return searchNews(String(input.query ?? ''), typeof input.language === 'string' ? input.language : undefined);
    default:
      return { error: `unknown tool ${name}` };
  }
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return json({ error: 'server not configured' }, 503);

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  const turns = (body.messages ?? [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, content: m.content.slice(0, m.role === 'user' ? MAX_USER_CHARS : 2000) }));
  if (turns.length === 0 || turns[turns.length - 1].role !== 'user') return json({ error: 'no user message' }, 400);

  // Anthropic Messages API with a manual tool loop (no SDK dependency).
  const messages: { role: string; content: unknown }[] = turns.map((t) => ({ role: t.role, content: t.content }));
  const sources: { title: string; url: string }[] = [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 700,
        system: systemPrompt(body),
        tools: TOOL_DEFS,
        messages,
      }),
    });
    if (!res.ok) return json({ error: 'llm error', status: res.status }, 502);
    const out = (await res.json()) as { stop_reason?: string; content?: { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }[] };
    const blocks = out.content ?? [];

    if (out.stop_reason !== 'tool_use') {
      const reply = blocks.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('\n').trim();
      return json({ reply: reply || '…', sources: sources.slice(0, 5) });
    }

    messages.push({ role: 'assistant', content: blocks });
    const results = [];
    for (const b of blocks) {
      if (b.type !== 'tool_use' || !b.id || !b.name) continue;
      const data = await runTool(b.name, b.input ?? {}).catch((e) => ({ error: String(e) }));
      const arts = (data as { articles?: { title: string; url: string }[] })?.articles;
      if (Array.isArray(arts)) for (const a of arts) if (a.url) sources.push({ title: a.title, url: a.url });
      results.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(data).slice(0, 8000) });
    }
    messages.push({ role: 'user', content: results });
  }
  return json({ reply: '…', sources: [] });
}
