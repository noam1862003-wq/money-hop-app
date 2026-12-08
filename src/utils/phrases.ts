import { dailyChange, pairSeries, type RatesData } from '../api/rates';
import { phrasesFor, makeT, type LangCode } from '../i18n';
import { fmtPct, fmtRate } from './format';

/** Dynamic phrases (from today's real moves) followed by static tips. */
export function buildPhrases(lang: LangCode, locale: string, rates: RatesData | null, featured: string, base: string): string[] {
  const t = makeT(lang);
  const dyn: string[] = [];
  if (rates && featured !== base) {
    const ch = dailyChange(rates, featured, base);
    if (ch) {
      const vars = { a: featured, b: base, v: fmtRate(ch.value, locale) };
      if (ch.pct != null) {
        const pct = fmtPct(Math.abs(ch.pct), locale, false);
        if (Math.abs(ch.pct) < 0.05) dyn.push(t('dynFlat', vars));
        else dyn.push(t(ch.pct > 0 ? 'dynUp' : 'dynDown', { ...vars, pct }));
      }
      dyn.push(t('dynRate', vars));
    }
    const s = pairSeries(rates.history, featured, base, 31);
    if (s.length > 2) {
      const p = ((s[s.length - 1].value - s[0].value) / s[0].value) * 100;
      if (Math.abs(p) >= 0.1) dyn.push(t(p > 0 ? 'dyn30Up' : 'dyn30Down', { a: featured, b: base, pct: fmtPct(Math.abs(p), locale, false) }));
    }
  }
  return [...dyn, ...phrasesFor(lang)];
}
