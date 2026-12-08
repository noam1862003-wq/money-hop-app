import test from 'node:test';
import assert from 'node:assert/strict';
import { isDue, localParts, renderMessage, sanitizeRegistration, decide } from '../lib/logic.js';

const he = {
  title: 'הופי מזכיר', gap: '{currency} {rate} — חסרים עוד {gap} ליעד שלך ({target})',
  hit: 'הגעת ליעד! {currency} {rate}', away: '{currency} {rate} — מתרחק מהיעד', generic: 'בוא לראות מה השער של {currency} היום',
};
const base = { enabled: true, tz: 'Asia/Jerusalem', hour: 17, minute: 30, lastSentDate: null };

test('localParts in Jerusalem (UTC+2 in December)', () => {
  const p = localParts(new Date('2026-12-03T15:30:00Z'), 'Asia/Jerusalem');
  assert.deepEqual(p, { date: '2026-12-03', dow: 4, minutes: 17 * 60 + 30 });
});

test('due at chosen time, Sun–Fri, once per day', () => {
  assert.equal(isDue(base, new Date('2026-12-03T15:30:00Z')), true); // Thu 17:30
  assert.equal(isDue(base, new Date('2026-12-03T15:44:00Z')), true); // jitter
  assert.equal(isDue(base, new Date('2026-12-03T15:20:00Z')), false); // too early
  assert.equal(isDue(base, new Date('2026-12-03T15:26:00Z')), true); // 4 min early ok
  assert.equal(isDue({ ...base, lastSentDate: '2026-12-03' }, new Date('2026-12-03T15:40:00Z')), false);
  assert.equal(isDue(base, new Date('2026-12-04T15:35:00Z')), true); // Friday
  assert.equal(isDue(base, new Date('2026-12-05T15:35:00Z')), false); // Saturday never
  assert.equal(isDue(base, new Date('2026-12-06T15:35:00Z')), true); // Sunday
  assert.equal(isDue({ ...base, enabled: false }, new Date('2026-12-03T15:30:00Z')), false);
});

test('Saturday is judged in the user timezone', () => {
  // Fri 23:30 UTC = Sat 01:30 Jerusalem
  assert.equal(isDue({ ...base, hour: 1, minute: 30 }, new Date('2026-12-04T23:30:00Z')), false);
});

test('message texts', () => {
  const u = { ...base, locale: 'he-IL', currencyLabel: 'הדולר', templates: he, target: { from: 'USD', to: 'ILS', threshold: 3.55, side: 'below' } };
  assert.equal(renderMessage(u, 3.62).body, 'הדולר 3.62 — חסרים עוד 0.07 ליעד שלך (3.55)');
  assert.equal(renderMessage(u, 3.54).body, 'הגעת ליעד! הדולר 3.54');
  assert.equal(renderMessage({ ...u, lastRate: 3.6 }, 3.62).mode, 'away');
  assert.equal(renderMessage({ ...u, target: null }, 3.62).body, 'בוא לראות מה השער של הדולר היום');
  assert.equal(decide({ target: { threshold: 3.7, side: 'above' } }, 3.75).mode, 'hit');
});

test('sanitize', () => {
  assert.equal(sanitizeRegistration({ token: 'x' }), null);
  const r = sanitizeRegistration({ token: 'a'.repeat(100), hour: 9, minute: 5, tz: 'Not/AZone', target: { from: 'USD', to: 'ILS', threshold: '3.5', side: 'below' } });
  assert.equal(r.tz, 'Asia/Jerusalem');
  assert.equal(r.target.threshold, 3.5);
  assert.equal(r.enabled, true);
});
