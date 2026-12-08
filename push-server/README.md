# money-hop-push — daily push server (free)

**Live:** https://money-hop-push.vercel.app (Vercel project `money-hop-push`, Hobby plan = free)

- `POST /api/register` — the app (2.2.0+) sends its FCM token, chosen time, timezone, language templates and target.
- `GET  /api/tick` — Vercel Schedule `daily-push`, every 15 min (`*/15 * * * *`, Hobby jitter ≤15 min).
  Sends to each user whose local time has arrived, **Sunday–Friday only (never Saturday, user's timezone)**, once per day.
  Body examples: «הדולר 3.62 — חסרים עוד 0.07 ליעד שלך (3.55)», «הגעת ליעד! …», generic invite when no target.
- `POST /api/check` (Bearer `CRON_SECRET`) — FCM **validate_only** dry run + store + rate check. Delivers nothing.
- Storage: one private Vercel Blob (`money-hop-push-store`, fra1) → `money-hop/users.json`.
- Rates: open.er-api.com (USD base), Frankfurter fallback — free, no key.

## Env vars (Vercel → money-hop-push → Settings → Environment Variables)
| Key | Status |
| --- | --- |
| `BLOB_READ_WRITE_TOKEN` | set automatically (store connected) |
| `CRON_SECRET` | set (copy kept at /workspace/money-hop-keys/push-cron-secret.txt) |
| `FCM_SERVICE_ACCOUNT` | **missing** — paste the whole service-account JSON (Firebase console → Project settings → Service accounts → Generate new private key, project money-hop-cce36). Type: Sensitive, Production. Then redeploy. |

Until `FCM_SERVICE_ACCOUNT` is set, `/api/register` answers `pushReady:false` and the app keeps its local alarms (no gap).

## Free-tier budget (Hobby)
Schedules: 96 runs/day ≈ 2,976/month (limit 5,000). Blob: 1 read per tick (simple op), writes only on registration
changes and once per user per day sent (advanced ops, limit 2,000/month → fine for a few hundred users; revisit above that).

## Deploy
Deployed via the Vercel API with esbuild-bundled `api/*.js` (lib inlined). To redeploy from a shell:
`for f in register tick check; do npx esbuild api/$f.js --bundle --platform=node --format=esm --external:@vercel/blob --outfile=dist-deploy/api/$f.js; done`
then deploy `dist-deploy/` + package.json + vercel.json. Tests: `npm test`.
