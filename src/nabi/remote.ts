/**
 * Nabi remote client. Talks to the optional proxy in /backend (see backend/README.md).
 *
 * - The endpoint is configuration, never a secret: set EXPO_PUBLIC_NABI_ENDPOINT at
 *   build time or `expo.extra.nabiEndpoint` in app.json. Unset/empty => demo mode.
 * - The APK contains NO LLM or news API keys — those live only on the server.
 * - The request carries precomputed rate facts (RateSnapshot) so the server can
 *   answer without extra data fetches; it may still call its own tools.
 */
import appJson from '../../app.json';
import type { RateSnapshot } from '../utils/rateStats';

export type ChatRole = 'user' | 'assistant';
export type ChatTurn = { role: ChatRole; content: string };

export type NabiRequest = {
  messages: ChatTurn[];
  lang: string;
  locale: string;
  base: string;
  featured: string;
  /** Facts computed on-device from the cached rate history. */
  snapshots: RateSnapshot[];
  client: { app: 'money-hop'; version: string };
};

export type NabiSource = { title: string; url: string };
export type NabiReply = { reply: string; sources?: NabiSource[] };

/** https endpoint (or http only for local development), else null => demo mode. */
export function getNabiEndpoint(): string | null {
  const env = typeof process !== 'undefined' ? process.env?.EXPO_PUBLIC_NABI_ENDPOINT : undefined;
  const extra = (appJson.expo.extra as { nabiEndpoint?: string } | undefined)?.nabiEndpoint;
  const v = ((env && env.trim()) || (extra && extra.trim()) || '').trim();
  if (!v) return null;
  if (v.startsWith('https://')) return v;
  if (__DEV__ && /^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.)/.test(v)) return v;
  return null;
}

export const APP_VERSION = appJson.expo.version;

export async function askNabiRemote(endpoint: string, req: NabiRequest, timeoutMs = 20000): Promise<NabiReply> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => ctrl?.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: ctrl?.signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(req),
    });
    if (!res.ok) throw new Error(`Nabi HTTP ${res.status}`);
    const json = (await res.json()) as Partial<NabiReply>;
    if (!json || typeof json.reply !== 'string' || !json.reply.trim()) throw new Error('Nabi: empty reply');
    return { reply: json.reply.trim(), sources: Array.isArray(json.sources) ? json.sources.slice(0, 5) : undefined };
  } finally {
    clearTimeout(timer);
  }
}
