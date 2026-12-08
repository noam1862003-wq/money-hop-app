import { answer, findCurrencies } from '../../src/nabi/engine.ts';
import { shiftIso } from '../../src/utils/rateStats.ts';
import en from '../../src/i18n/locales/en.ts';
import he from '../../src/i18n/locales/he.ts';
import assert from 'node:assert/strict';
const mk = (d: any) => (k: string, v?: Record<string, any>) => String((d as any)[k] ?? k).replace(/\{(\w+)\}/g, (m, x) => (v && x in v ? String(v[x]) : m));
const dates: string[] = []; const end = '2026-11-24';
for (let i = 400; i >= 0; i--) { const d = shiftIso(end, -i); const w = new Date(d + 'T12:00:00Z').getUTCDay(); if (w !== 0 && w !== 6) dates.push(d); }
const n = dates.length;
// USD/ILS: peaked ~3.9 mid-year, low 3.2, now 3.62 ; EUR rising
const ils = dates.map((_, i) => 3.55 + 0.35 * Math.sin((i / n) * Math.PI * 1.6));
const usd = dates.map(() => 1), eur = dates.map((_, i) => 0.85 + 0.05 * (i / n)), gbp = dates.map(() => 0.76);
const rates: any = { fetchedAt: Date.now(), latestDate: end, latest: { USD: 1, ILS: ils[n-1], EUR: eur[n-1], GBP: 0.76 }, prevDate: null, prev: null, source: 'frankfurter', history: { dates, series: { USD: usd, ILS: ils, EUR: eur, GBP: gbp } } };
const names: Record<string,string> = { USD: 'US Dollar', ILS: 'Israeli New Shekel', EUR: 'Euro', GBP: 'British Pound' };
const ctx = (lang: any, extra: any = {}) => ({ rates, base: 'ILS', featured: 'USD', locale: 'en-US', t: mk(lang), nameOf: (c: string) => names[c] ?? c, lastPair: null, ...extra });
const ask = (q: string, c: any = ctx(en)) => { const a = answer(q, c); return a; };

assert.deepEqual(findCurrencies('How is the dollar doing vs the euro?').map(m => m.code), ['USD','EUR']);
assert.deepEqual(findCurrencies('מה קורה עם הדולר מול האירו').map(m => m.code), ['USD','EUR']);
assert.deepEqual(findCurrencies('please try again').map(m => m.code), []);
assert.deepEqual(findCurrencies('canadian dollar today').map(m => m.code), ['CAD']);
let a = ask("How's the dollar?"); assert.deepEqual(a.pair, { from: 'USD', to: 'ILS' }); assert.match(a.text, /Right now 1 USD is/); assert.match(a.text, /A year ago/); assert.match(a.text, /in my opinion/);
a = ask('Is the dollar near its peak?'); assert.match(a.text, /ranged from a low of/); assert.doesNotMatch(a.text, /A year ago/);
a = ask('and vs a year ago?', ctx(en, { lastPair: a.pair })); assert.match(a.text, /A year ago/); assert.deepEqual(a.pair, { from: 'USD', to: 'ILS' });
a = ask('And the euro?'); assert.deepEqual(a.pair, { from: 'EUR', to: 'ILS' });
a = ask('Should I buy dollars now?'); assert.match(a.text, /can’t tell you whether to buy or sell/); assert.match(a.text, /Right now 1 USD/);
a = ask('dollar vs euro'); assert.deepEqual(a.pair, { from: 'USD', to: 'EUR' });
a = ask('shekels for a dollar'); assert.deepEqual(a.pair, { from: 'USD', to: 'ILS' });
a = ask('where is the nearest exchange shop near me'); assert.match(a.text, /Currency exchange near me/);
a = ask('blah blah'); assert.equal(a.pair, null); assert.match(a.text, /didn’t catch/);
a = ask('hi'); assert.match(a.text, /I’m Nabi/);
a = ask('dollar', ctx(en, { rates: null })); assert.match(a.text, /don’t have exchange-rate data/);
// base == subject: USD user asks about dollar -> compares vs EUR
a = ask('how is the dollar', ctx(en, { base: 'USD' })); assert.deepEqual(a.pair, { from: 'USD', to: 'EUR' });
// Hebrew
const hc = ctx(he, { locale: 'he-IL' });
a = ask('מה קורה עם הדולר?', hc); assert.deepEqual(a.pair, { from: 'USD', to: 'ILS' }); assert.match(a.text, /כרגע 1 USD/);
a = ask('הדולר קרוב לשיא?', hc); assert.match(a.text, /שפל של/);
a = ask('כדאי להמיר עכשיו?', { ...hc, lastPair: { from: 'USD', to: 'ILS' } }); assert.match(a.text, /לא יכול להגיד/);
a = ask("איפה יש צ'יינג' קרוב", hc); assert.match(a.text, /גוגל מפות/);
// short history => thin history message, still answers
const short = { ...rates, history: { dates: dates.slice(-12), series: Object.fromEntries(Object.entries(rates.history.series).map(([k, v]: any) => [k, v.slice(-12)])) } };
a = ask('how is the dollar', ctx(en, { rates: short })); assert.match(a.text, /only have recent data/); assert.doesNotMatch(a.text, /ranged from/);
console.log('nabi OK');
