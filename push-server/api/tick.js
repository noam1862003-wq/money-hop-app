// GET /api/tick — called by the Vercel Schedule every 15 minutes (Hobby, free).
// Sends today's reminder to every user whose chosen local time has arrived (Sun–Fri only).
import { authorized, json } from '../lib/http.js';
import { isDue, localParts, pairRate, renderMessage } from '../lib/logic.js';
import { fetchUsdRates } from '../lib/rates.js';
import { load, mutate } from '../lib/store.js';
import { sendPush, serviceAccount } from '../lib/fcm.js';

export async function GET(req) {
  if (!authorized(req)) return json({ ok: false }, 401);
  if (!serviceAccount()) return json({ ok: false, error: 'FCM_SERVICE_ACCOUNT not set' }, 503);
  const now = new Date();
  const { users } = await load();
  const due = Object.entries(users).filter(([, u]) => isDue(u, now));
  if (due.length === 0) return json({ ok: true, due: 0 });

  const rates = await fetchUsdRates();
  const results = {};
  for (const [id, u] of due) {
    const pair = u.target ? { from: u.target.from, to: u.target.to } : u.pair;
    const rate = pairRate(rates, pair.from, pair.to);
    const msg = renderMessage(u, rate);
    const r = await sendPush({ token: u.token }, { title: msg.title, body: msg.body, data: { kind: 'daily', mode: msg.mode } });
    results[id] = { ok: r.ok, unregistered: !!r.unregistered, rate, date: localParts(now, u.tz).date, error: r.error };
  }

  await mutate((all) => {
    let changed = false;
    for (const [id, r] of Object.entries(results)) {
      if (!all[id]) continue;
      if (r.unregistered) { delete all[id]; changed = true; continue; }
      if (r.ok) {
        all[id].lastSentDate = r.date;
        if (r.rate != null) all[id].lastRate = r.rate;
        changed = true;
      }
    }
    return changed;
  });
  const sent = Object.values(results).filter((r) => r.ok).length;
  return json({ ok: true, due: due.length, sent, failed: due.length - sent });
}
