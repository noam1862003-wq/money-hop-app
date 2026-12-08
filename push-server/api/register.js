// POST /api/register — the app sends its FCM token + reminder settings.
// Body: { token, enabled, hour, minute, tz, lang, locale, currencyLabel, from, to, target, templates, appVersion, test? }
import { json } from '../lib/http.js';
import { sanitizeRegistration } from '../lib/logic.js';
import { mutate, userId, MAX_USERS } from '../lib/store.js';
import { sendPush, serviceAccount } from '../lib/fcm.js';

export async function POST(req) {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > 16_000) return json({ ok: false, error: 'too_large' }, 413);
  let body;
  try { body = await req.json(); } catch { return json({ ok: false, error: 'bad_json' }, 400); }
  const reg = sanitizeRegistration(body);
  if (!reg) return json({ ok: false, error: 'invalid' }, 400);
  const id = userId(reg.token);
  const pushReady = !!serviceAccount();

  if (!reg.enabled) {
    await mutate((users) => {
      if (!users[id]) return false;
      delete users[id];
      return true;
    });
    return json({ ok: true, removed: true, pushReady });
  }

  let testResult;
  await mutate((users) => {
    const prev = users[id];
    if (!prev && Object.keys(users).length >= MAX_USERS) throw new Error('full');
    users[id] = {
      ...reg,
      lastSentDate: prev?.lastSentDate ?? null,
      lastRate: prev?.lastRate ?? null,
      lastTestAt: prev?.lastTestAt ?? 0,
      registeredAt: prev?.registeredAt ?? Date.now(),
      updatedAt: Date.now(),
    };
    return true;
  });

  // Optional immediate server test push (the app's "send test notification" button).
  if (body.test === true && pushReady) {
    testResult = await sendPush(
      { token: reg.token },
      { title: reg.templates.testTitle || reg.templates.title || 'Money Hop', body: reg.templates.testBody || 'OK', data: { kind: 'test' } },
    );
  }
  return json({ ok: true, pushReady, id, test: testResult ? { ok: testResult.ok, error: testResult.error } : undefined });
}

export function GET() {
  return json({ ok: true, service: 'money-hop-push', pushReady: !!serviceAccount() });
}
