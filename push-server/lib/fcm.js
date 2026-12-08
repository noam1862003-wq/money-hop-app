// FCM HTTP v1 sender. Credentials: FCM_SERVICE_ACCOUNT env var = the service-account JSON
// (Firebase console → Project settings → Service accounts → Generate new private key).
import { createSign } from 'node:crypto';

export const CHANNEL_ID = 'money-hop-alerts';

export function serviceAccount() {
  const raw = process.env.FCM_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    if (sa.client_email && sa.private_key && sa.project_id) return sa;
  } catch {}
  return null;
}

let cached = null;
async function accessToken(sa) {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`;
  const sig = createSign('RSA-SHA256').update(unsigned).sign(sa.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`oauth ${r.status} ${j.error || ''}`);
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return cached.token;
}

/**
 * Send one message. `target` is { token } or { topic }. Returns { ok, name?, status?, error?, unregistered? }.
 */
export async function sendPush(target, { title, body, data = {} }, { validateOnly = false } = {}) {
  const sa = serviceAccount();
  if (!sa) return { ok: false, error: 'FCM_SERVICE_ACCOUNT not set' };
  const token = await accessToken(sa);
  const message = {
    ...target,
    notification: { title, body },
    data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
    android: {
      priority: 'HIGH',
      ttl: '7200s',
      notification: { channel_id: CHANNEL_ID, color: '#E8B84A', default_sound: true, tag: data.kind || 'mh' },
    },
    apns: { payload: { aps: { sound: 'default' } } },
  };
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ validate_only: validateOnly, message }),
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return { ok: true, name: j.name };
  const code = j?.error?.details?.find?.((d) => d.errorCode)?.errorCode || j?.error?.status;
  return { ok: false, status: r.status, error: code || 'error', unregistered: code === 'UNREGISTERED' || (r.status === 404) };
}
