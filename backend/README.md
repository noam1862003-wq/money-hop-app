# Nabi proxy (optional backend)

A tiny serverless function that lets the **Nabi chat screen** ("ייעוץ עם נבי") talk to an LLM
and a news API **without putting any API key in the APK**.

- **Status:** ready to deploy, **not deployed**. No keys are in this repo.
- **App behaviour without it:** demo mode — Nabi answers on-device from the live/cached
  exchange-rate history already in the app. Nothing here is required to ship 2.1.0.
- **Endpoint contract:** `POST /api/nabi` with `{ messages, lang, locale, base, featured, snapshots, client }`
  → `{ reply, sources? }`. See `api/nabi.ts`.
- **Tools (stubs the model can call):** `getRates` and `getHistoryStats` (real, keyless —
  Frankfurter/ECB), `searchNews` (stub: needs a news key, see `lib/tools.ts`).
- The system prompt makes Nabi give *opinions about relative strength only* and never say buy/sell;
  the Hebrew line «זה לא ייעוץ השקעות או המלצה מורשית לקנייה ומכירה» is part of it. The app also
  shows that disclaimer permanently, independent of the model.

## What you must configure later

1. Create an account with an LLM provider and a news provider (below); create API keys.
2. Deploy `backend/` (Vercel: import the repo, set **Root Directory** to `backend`; or port
   `api/nabi.ts` to a Cloudflare Worker — it only uses `fetch`/`Request`/`Response`).
3. Set server-side env vars (see `env.example`): `ANTHROPIC_API_KEY`, optionally `NABI_MODEL`, `NEWS_API_KEY`.
4. Point the app at it **at build time** (public URL, not a secret):
   `EXPO_PUBLIC_NABI_ENDPOINT=https://<your-host>/api/nabi` or `expo.extra.nabiEndpoint` in `app.json`.
   Leave it empty to stay in demo mode. The app only accepts `https://` endpoints in release builds.
5. **Add abuse protection before launch.** The endpoint is public (an app can't keep a secret), so use the host's
   rate limiting / firewall (e.g. Vercel Firewall rate-limit rule, Cloudflare Rate Limiting), set a hard monthly
   spend limit in the LLM provider console, and consider Play Integrity / app attestation or per-install tokens.
6. Re-check every price/quota below on the provider's pricing page — they change often.

## Recommended LLM API

**Anthropic Claude API, a Haiku-class model** (fast + cheap, good multilingual incl. Hebrew, native tool calling).
`api/nabi.ts` defaults to model id `claude-haiku-5-5` (override with `NABI_MODEL`).

Prices below were re-checked on 26 Nov 2026 from the official pages
(https://platform.claude.com/docs/en/about-claude/pricing and model docs). Recheck before paying — list prices change.

| Item | Figure | Source / confidence |
| --- | --- | --- |
| Billing model | Pay-as-you-go per token; **no monthly plan/subscription** for the API. Prepaid credits; spend limits in Console. | Official docs — high |
| Haiku 5.5 (default id `claude-haiku-5-5`) | **$0.10 / 1M input, $0.50 / 1M output** for prompts up to 100,000 tokens; **$0.50 / $2.50** if the prompt is over 100,000 tokens. Cache reads: $0.01 / $0.05 per 1M. Batch API is 50% off. | Official pricing page, 26 Nov 2026 — high |
| Haiku 4.5 (previous generation) | **$1 / 1M input, $5 / 1M output** | Official pricing page — high |
| Rate limits | Tiered by account spend (Tier 1 starts low, rises automatically with usage) | Official docs — medium |
| Commercial use | Allowed under Anthropic's Commercial Terms; follow the Usage Policy (no impersonating licensed advisers; keep the disclaimer) | Terms — medium |

**Cost estimate (Haiku 5.5, standard ≤100K prompt prices — Nabi turns are far below that):**
one Nabi turn ≈ 1,200 input tokens (system prompt + snapshots + short history + tool results)
and ≈ 250 output tokens → ≈ $0.00012 + $0.000125 ≈ **$0.00025 per answer**.
10,000 answers/month ≈ **$2.50**, 100,000 ≈ **$25**.
With a tool round-trip (two model calls) roughly double that (~**$5 / 10k answers**).
Cap `max_tokens` (set to 700) and history (12 turns). Prompt-cache the fixed system prompt to cut input cost further.

Alternatives (verify on the provider page before choosing):
- **Google Gemini API**, paid `gemini-3.5-flash-lite` is $0.30 / $2.50 per 1M input/output; `gemini-3.1-flash-lite` is $0.25 / $1.50 (aistudio.google.com/docs/pricing, 26 Nov 2026). Both are **more expensive** than Haiku 5.5 for this workload. The Gemini **free** tier is not suitable for production (low daily caps; prompts may be used to improve Google products).
- To switch provider, only the `fetch` call and tool-schema shape in `api/nabi.ts` need to change.

## Recommended news API

News is optional (Nabi only searches when asked "why did it move?"). Recommended starting point:
**GNews (https://gnews.io)** — simple search endpoint, supports Hebrew (`lang=he`), cheap entry plan.
The example in `lib/tools.ts` already targets it.

Figures for GNews and NewsAPI.org were re-checked on 26 Nov 2026 from https://gnews.io/pricing and https://newsapi.org/pricing.
NewsData.io was checked the same day on https://newsdata.io/pricing. Recheck before paying.

| Provider | Plan | Price / month | Quota | Commercial use | Source |
| --- | --- | --- | --- | --- | --- |
| GNews | Free | €0 | 100 requests/day, up to 10 articles/request, 12-hour delay, last 30 days, content cut to 250 characters | **Non-commercial only** (personal/academic/evaluation). Fine for local integration testing. | gnews.io/pricing, 26 Nov 2026 |
| GNews | Essential (**recommended** if you want live news) | **€49.99**/mo (or €479.99/year, 20% off) | 1,000 requests/day, up to 25 articles, real-time, history since 2020, full content, Hebrew `lang=he` | Yes. 10-day free trial (payment method required; cancel before it ends to avoid a charge). | same |
| GNews | Business | **€99.99**/mo (or €959.99/year) | 5,000 requests/day, up to 50 articles, 99.95% SLA | Yes | same |
| NewsAPI.org | Developer (free) | $0 | 100 requests/day, 24-hour article delay, search up to 1 month | **Development and testing only** — not staging or production (including internal). | newsapi.org/pricing, 26 Nov 2026 |
| NewsAPI.org | Business | **$449**/mo (yearly billing advertised at 20% off) | 250,000 requests/month, then $0.0018 extra; real-time; 5-year search | Yes — expensive for a small app | same |
| NewsData.io | Free | $0 | 200 credits/day, 10 articles/credit, 12-hour delay | Their pricing/docs present Free as usable commercially, with the delay and no full content. Confirm current terms before relying on this. | newsdata.io/pricing, 26 Nov 2026 |
| NewsData.io | Basic | $199.99/mo (or $1,919.99/year) | 20,000 credits/month, real-time, 6-month archive | Yes | same |

For a small app, cache `searchNews` results server-side for 15–60 minutes per query (e.g. Cloudflare KV)
so 1,000 chats don't become 1,000 news requests. News is optional — Nabi can ship in demo/rates-only mode with $0 news cost.

## Hosting

| Host | Plan | Price | Notes |
| --- | --- | --- | --- |
| Vercel | Hobby | $0 | **Personal / non-commercial use only** per Vercel's terms. Fine for testing, not for a monetised app. |
| Vercel | Pro | ~$20 / user / month | Commercial use; higher limits and longer function duration. |
| Cloudflare Workers | Free | $0 | ~100,000 requests/day; short CPU limit per request (LLM calls are I/O-bound so usually fine). Commercial use allowed. |
| Cloudflare Workers | Paid | ~$5 / month minimum | ~10M requests/month included, higher CPU limits. |

Cheapest realistic production setup (26 Nov 2026 list prices):
**Cloudflare Workers (Free or ~$5)** + **Claude Haiku 5.5 pay-per-use (~$0.25 per 1,000 answers, or ~$0.50 if every turn uses a tool round-trip)** +
**GNews Essential (€49.99/mo) only if you want live news**.
If you skip news (recommended at first): about **$0–5 hosting + a few dollars of LLM** at early volume.
With news: about **€49.99/mo + hosting + LLM**.

## Local check (no keys needed for the data tools)

The function is a plain Web-standard handler. With `vercel dev` (inside `backend/`) and `ANTHROPIC_API_KEY` set:

```bash
curl -s localhost:3000/api/nabi -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","content":"How is the dollar doing?"}],"lang":"en","base":"ILS","featured":"USD"}'
```
