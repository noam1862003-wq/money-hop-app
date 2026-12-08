// POST /api/check (Authorization: Bearer CRON_SECRET) — FCM dry run with validate_only=true.
// Verifies the service account, project and message format without delivering anything.
import { authorized, json } from '../lib/http.js';
import { renderMessage, pairRate } from '../lib/logic.js';
import { fetchUsdRates } from '../lib/rates.js';
import { load } from '../lib/store.js';
import { sendPush, serviceAccount } from '../lib/fcm.js';

export async function POST(req) {
  if (!authorized(req)) return json({ ok: false }, 401);
  const sa = serviceAccount();
  const rates = await fetchUsdRates();
  const usdIls = pairRate(rates, 'USD', 'ILS');
  const sample = renderMessage(
    {
      locale: 'he-IL', currencyLabel: 'הדולר',
      target: { from: 'USD', to: 'ILS', threshold: 3.55, side: 'below' },
      templates: { title: 'הופי מזכיר', gap: '{currency} {rate} — חסרים עוד {gap} ליעד שלך ({target})', hit: 'הגעת ליעד! {currency} {rate}' },
    },
    usdIls,
  );
  let store = 'unknown';
  try { const { users } = await load(); store = `ok (${Object.keys(users).length} users)`; } catch (e) { store = `error: ${e.message}`; }
  if (!sa) return json({ ok: false, fcm: 'FCM_SERVICE_ACCOUNT not set', store, usdIls, sample });
  const r = await sendPush({ topic: 'mh-validate' }, { title: sample.title, body: sample.body, data: { kind: 'check' } }, { validateOnly: true });
  return json({ ok: r.ok, fcm: r, project: sa.project_id, store, usdIls, sample });
}
