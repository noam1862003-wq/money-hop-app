import { rateSnapshot, shiftIso } from '../../src/utils/rateStats.ts';
import assert from 'node:assert/strict';
// synthetic 400 days history: USD->ILS rises linearly 3.0 -> 3.8, one dip low at index 100
const dates: string[] = []; const ils: (number|null)[] = []; const eur: (number|null)[] = [];
const end = '2026-11-24'; for (let i = 399; i >= 0; i--) { const d = shiftIso(end, -i); const dow = new Date(d + 'T12:00:00Z').getUTCDay(); if (dow === 0 || dow === 6) continue; dates.push(d); }
dates.forEach((d, i) => { ils.push(3 + (0.8 * i) / dates.length); eur.push(0.9); });
const lowIdx = 150; ils[lowIdx] = 2.5;
const rates: any = { fetchedAt: 0, latestDate: end, latest: { USD: 1, ILS: ils[ils.length - 1], EUR: 0.9 }, prevDate: null, prev: null, source: 'frankfurter', history: { dates, series: { USD: dates.map(() => 1), ILS: ils, EUR: eur } } };
const s = rateSnapshot(rates, 'USD', 'ILS');

assert.ok(s.week && s.month && s.year && s.yearLow && s.yearHigh);
assert.equal(s.yearLow!.value, 2.5); assert.ok(s.week!.date <= shiftIso(end, -7)); assert.ok(s.year!.date <= shiftIso(end, -365));
assert.ok(s.week!.changePct > 0 && s.year!.changePct > s.month!.changePct);
const cross = rateSnapshot(rates, 'EUR', 'ILS'); assert.ok(cross.current && cross.yearLow);
// short history => no year
const short: any = { ...rates, history: { dates: dates.slice(-10), series: { USD: Array(10).fill(1), ILS: ils.slice(-10), EUR: Array(10).fill(0.9) } } };
const sh = rateSnapshot(short, 'USD', 'ILS'); assert.equal(sh.year, null); assert.equal(sh.month, null); assert.ok(sh.current);
assert.equal(rateSnapshot(rates, 'USD', 'XXX').current, null); assert.equal(rateSnapshot(null, 'USD', 'ILS').current, null);
console.log('stats OK');
