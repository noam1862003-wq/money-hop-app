/**
 * Nabi demo engine — answers casual currency questions from the rate data that
 * is already in the app (live or cached). No network, no keys, no LLM.
 *
 * Pure TypeScript (no React Native imports) so it can be unit-tested in Node.
 * It never produces buy/sell recommendations: it states facts (today's rate,
 * vs 1w/1m/1y, 1-year low/high) and an opinion about RELATIVE strength, and
 * when asked "should I buy/sell/exchange" it says it can't advise and then
 * shows the numbers.
 */
import type { RatesData } from '../api/rates';
import type { StringKey, TFunc } from '../i18n';
import { fmtDate, fmtPct, fmtRate } from '../utils/format';
import { rateSnapshot, type PastRate, type RateSnapshot } from '../utils/rateStats';

export type NabiPair = { from: string; to: string };

export type NabiContext = {
  rates: RatesData | null;
  /** The user's home currency (Settings → Home currency). */
  base: string;
  /** The user's featured currency. */
  featured: string;
  locale: string;
  t: TFunc;
  /** Localised currency name, e.g. "US Dollar" / "דולר אמריקאי". */
  nameOf: (code: string) => string;
  /** The pair discussed in the previous turn (for "and a year ago?" follow-ups). */
  lastPair?: NabiPair | null;
};

export type NabiAnswer = { text: string; pair: NabiPair | null };

/* ------------------------------------------------------------------ */
/* Currency + intent vocabulary (multilingual, intentionally compact)  */
/* ------------------------------------------------------------------ */

const CURRENCY_WORDS: Record<string, string[]> = {
  USD: ['usd', 'dollar', 'dollars', 'buck', 'bucks', 'us$', '$', 'דולר', 'דולרים', 'דולאר', 'دولار', 'dólar', 'dólares', 'dollaro', 'dollari', 'dolar', 'доллар', 'долл', 'ドル', '美元', '달러', 'डॉलर'],
  EUR: ['eur', 'euro', 'euros', '€', 'אירו', 'יורו', 'يورو', 'евро', 'ユーロ', '欧元', '유로', 'यूरो'],
  GBP: ['gbp', 'pound', 'pounds', 'sterling', '£', 'פאונד', 'לירה שטרלינג', 'שטרלינג', 'جنيه إسترليني', 'libra esterlina', 'libra', 'livre sterling', 'pfund', 'sterlina', 'фунт', 'sterlin', 'ポンド', '英镑', '파운드', 'पाउंड'],
  JPY: ['jpy', 'yen', '¥', 'ין', 'ين', 'иен', '円', '日元', '日圆', '엔화', '엔 ', 'येन'],
  CHF: ['chf', 'swiss franc', 'franc', 'franken', 'פרנק', 'فرنك', 'franco', 'франк', 'フラン', '瑞士法郎', '프랑', 'फ्रैंक', 'फ़्रैंक'],
  ILS: ['ils', 'shekel', 'shekels', 'nis', 'שקל', 'שקלים', 'ש"ח', '₪', 'شيكل', 'shéquel', 'шекел', 'シェケル', '谢克尔', '셰켈', 'शेकेल'],
  CAD: ['cad', 'canadian dollar', 'loonie', 'דולר קנדי', 'دولار كندي'],
  AUD: ['aud', 'australian dollar', 'aussie', 'דולר אוסטרלי', 'دولار أسترالي'],
  CNY: ['cny', 'yuan', 'renminbi', 'rmb', 'יואן', 'يوان', '人民币', '위안'],
  TRY: ['turkish lira', 'lira', 'לירה טורקית', 'лира'],
  INR: ['inr', 'rupee', 'רופי', 'روبية', 'рупи', 'रुपया', 'रुपये'],
  RUB: ['rub', 'ruble', 'rouble'],
  BRL: ['brl', 'real brasileño', 'brazilian real', 'реал'],
  MXN: ['mxn', 'peso mexicano', 'mexican peso'],
  KRW: ['krw', 'korean won', '원화'],
  SEK: ['sek', 'swedish krona'],
  NOK: ['nok', 'norwegian krone'],
  PLN: ['pln', 'zloty', 'złoty'],
};

// Words that make a bare "dollar" mean a non-USD dollar.
const QUALIFIED_DOLLAR = /canadian|australian|קנדי|אוסטרלי|كندي|أسترالي|singapore|hong kong|new zealand/;

const INTENT_WORDS = {
  advice: [
    'buy', 'sell', 'should i', 'worth', 'good time', 'invest', 'right time', 'exchange now', 'convert now', 'wait',
    'לקנות', 'למכור', 'כדאי', 'להמיר', 'מומלץ', 'לחכות', 'לקנות', 'עכשיו או',
    'comprar', 'vender', 'debería', 'conviene', 'acheter', 'vendre', 'dois-je', 'faut-il', 'kaufen', 'verkaufen', 'soll ich',
    'comprare', 'vendere', 'devo', 'купить', 'продать', 'стоит ли', 'almalı', 'satmalı', 'bozdur', '買う', '売る', '買い', '买', '卖', '该不该', '사야', '팔아', '환전해', 'खरीद', 'बेच', 'اشتري', 'أشتري', 'ابيع', 'أبيع',
  ],
  maps: [
    'near me', 'nearby', 'exchange shop', 'exchange office', 'money changer', 'change shop', 'currency exchange shop', 'exchange booth',
    "צ'יינג", 'צ׳יינג', 'צינג', 'חנות המרה', 'להמיר כסף', 'bureau de change', 'casa de cambio', 'wechselstube', 'cambiavalute', 'casa de câmbio',
    'обмен', 'döviz büro', 'döviz bürosu', '両替所', '兑换点', '换汇', '환전소', 'صراف', 'مكتب صرافة', 'मनी एक्सचेंज',
  ],
  week: ['week', 'שבוע', 'semana', 'semaine', 'woche', 'settimana', 'недел', 'hafta', '週', '周', '星期', '주', 'हफ', 'أسبوع'],
  month: ['month', 'חודש', ' mes ', 'mois', 'monat', 'mese', ' mês ', 'месяц', ' ay ', 'か月', '月', '개월', '달 전', 'महीन', 'شهر'],
  year: ['year', 'שנה', 'שנת', 'año', ' ano ', 'année', 'jahr', 'anno', 'год', 'yıl', '年', '年前', '년', 'साल', 'سنة', 'عام'],
  range: ['peak', 'high', 'low', 'top', 'bottom', 'lowest', 'highest', 'record', 'שיא', 'שפל', 'גבוה', 'נמוך', 'máximo', 'mínimo', 'pico', 'sommet', 'plus bas', 'plus haut', 'hoch', 'tief', 'massimo', 'minimo', 'пик', 'максим', 'минимум', 'zirve', 'en düşük', 'en yüksek', 'ピーク', '最高', '最低', '高点', '低点', '고점', '저점', 'शिखर', 'ऊँच', 'निचल', 'ذروة', 'أعلى', 'أدنى'],
  strength: ['strong', 'weak', 'stronger', 'weaker', 'strength', 'חזק', 'חלש', 'התחזק', 'נחלש', 'fuerte', 'débil', 'fort', 'faible', 'stark', 'schwach', 'forte', 'debole', 'сильн', 'слаб', 'güçlü', 'zayıf', '強い', '弱い', '强', '弱', '강세', '약세', 'मज़बूत', 'कमज़ोर', 'قوي', 'ضعيف'],
  greeting: ['hi', 'hello', 'hey', 'שלום', 'היי', 'הי', 'hola', 'bonjour', 'hallo', 'ciao', 'olá', 'привет', 'merhaba', 'こんにちは', '你好', '안녕', 'नमस्ते', 'مرحبا', 'اهلا', 'أهلا'],
} as const;

/** Lowercase, drop Hebrew niqqud / bidi marks, unify quotes. */
function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[֑-ׇ‎‏‪-‮]/g, '')
    .replace(/[’‘`´׳]/g, "'")
    .replace(/[“”«»„״]/g, '"');
}

function hasWord(text: string, w: string): boolean {
  // Short alphabetic tokens ("usd", "buy", "hi") must stand alone, not sit inside another word.
  if (/^[a-z]{1,3}$/.test(w)) return new RegExp(`(^|[^a-z])${w}($|[^a-z])`).test(text);
  return text.includes(w);
}

const any = (text: string, words: readonly string[]) => words.some((w) => hasWord(text, w));

type Mention = { code: string; at: number };

/** Currencies mentioned in the text, in order of appearance. */
export function findCurrencies(raw: string): Mention[] {
  const text = ` ${norm(raw)} `;
  const found: Mention[] = [];
  const dollarQualified = QUALIFIED_DOLLAR.test(text);
  for (const [code, words] of Object.entries(CURRENCY_WORDS)) {
    let at = -1;
    for (const w of words) {
      if (code === 'USD' && dollarQualified && /dollar|דולר|دولار/.test(w)) continue;
      if (!hasWord(text, w)) continue;
      const i = text.indexOf(w.trim());
      if (i >= 0 && (at < 0 || i < at)) at = i;
    }
    if (at >= 0) found.push({ code, at });
  }
  return found.sort((a, b) => a.at - b.at);
}

/* ------------------------------------------------------------------ */
/* Answer composition                                                  */
/* ------------------------------------------------------------------ */

function chg(ctx: NabiContext, p: PastRate): string {
  const pct = p.changePct;
  if (Math.abs(pct) < 0.05) return ctx.t('nabiChgFlat');
  return ctx.t(pct > 0 ? 'nabiChgUp' : 'nabiChgDown', { pct: fmtPct(Math.abs(pct), ctx.locale, false) });
}

function strengthScore(s: RateSnapshot): number {
  let score = 0;
  const sign = (p: PastRate | null, w: number) => {
    if (!p) return;
    if (p.changePct > 0.5) score += w;
    else if (p.changePct < -0.5) score -= w;
  };
  sign(s.week, 0.5);
  sign(s.month, 1);
  sign(s.year, 1);
  if (s.position != null) {
    if (s.position >= 0.66) score += 1;
    else if (s.position <= 0.33) score -= 1;
  }
  return score;
}

type Want = { week: boolean; month: boolean; year: boolean; range: boolean };

/** Choose the counter-currency: the user's home currency unless it is the subject. */
function counterFor(code: string, ctx: NabiContext): string {
  if (code !== ctx.base) return ctx.base;
  return code === 'USD' ? 'EUR' : 'USD';
}

export function resolvePair(text: string, ctx: NabiContext): NabiPair | null {
  const m = findCurrencies(text);
  if (m.length >= 2) {
    const [a, b] = [m[0].code, m[1].code];
    // "dollar vs shekel" / "shekels for a dollar": keep the home currency as the counter side.
    if (a === ctx.base) return { from: b, to: a };
    return { from: a, to: b };
  }
  if (m.length === 1) return { from: m[0].code, to: counterFor(m[0].code, ctx) };
  return null;
}

export function answer(question: string, ctx: NabiContext): NabiAnswer {
  const text = ` ${norm(question)} `;
  const { t } = ctx;

  const isAdvice = any(text, INTENT_WORDS.advice);
  const wantsWeek = any(text, INTENT_WORDS.week);
  const wantsMonth = any(text, INTENT_WORDS.month);
  const wantsYear = any(text, INTENT_WORDS.year);
  const wantsRange = any(text, INTENT_WORDS.range);
  const wantsStrength = any(text, INTENT_WORDS.strength);
  const isGreeting = any(text, INTENT_WORDS.greeting) && text.trim().split(/\s+/).length <= 3;

  const mentioned = resolvePair(question, ctx);
  const hasTopic = wantsWeek || wantsMonth || wantsYear || wantsRange || wantsStrength || isAdvice;

  if (any(text, INTENT_WORDS.maps) && !hasTopic) return { text: t('nabiMapsTip'), pair: ctx.lastPair ?? null };

  if (!mentioned && isGreeting) return { text: t('nabiHello'), pair: ctx.lastPair ?? null };

  // Follow-ups ("and a year ago?", "is it near the peak?") reuse the last pair;
  // a bare currency in a follow-up ("and the euro?") is handled by `mentioned`.
  let pair = mentioned ?? (hasTopic ? (ctx.lastPair ?? { from: ctx.featured, to: counterFor(ctx.featured, ctx) }) : null);
  if (!pair) return { text: t('nabiUnknown'), pair: null };
  if (pair.from === pair.to) pair = { from: pair.from, to: counterFor(pair.from, ctx) };

  if (!ctx.rates) return { text: t('nabiNoData'), pair };

  const snap = rateSnapshot(ctx.rates, pair.from, pair.to);
  if (snap.current == null) return { text: t('nabiUnknown'), pair: null };

  const specific = wantsWeek || wantsMonth || wantsYear || wantsRange;
  const want: Want = specific
    ? { week: wantsWeek, month: wantsMonth, year: wantsYear, range: wantsRange || wantsStrength }
    : { week: false, month: true, year: true, range: true };

  const parts: string[] = [];
  if (isAdvice) parts.push(t('nabiNoAdvice'));

  parts.push(
    t('nabiNow', {
      from: pair.from,
      to: pair.to,
      rate: fmtRate(snap.current, ctx.locale),
      date: snap.latestDate ? fmtDate(snap.latestDate, ctx.locale) : '—',
    }),
  );

  const ago = (key: StringKey, p: PastRate | null) => {
    if (p) parts.push(t(key, { rate: fmtRate(p.value, ctx.locale), chg: chg(ctx, p) }));
  };
  if (want.week) ago('nabiAgoWeek', snap.week);
  if (want.month) ago('nabiAgoMonth', snap.month);
  if (want.year) ago('nabiAgoYear', snap.year);
  if ((want.year || want.month || want.week) && !snap.year && (want.year || !specific)) parts.push(t('nabiThinHistory'));

  if (want.range && snap.yearLow && snap.yearHigh) {
    parts.push(
      t('nabiRangeYear', {
        low: fmtRate(snap.yearLow.value, ctx.locale),
        lowDate: fmtDate(snap.yearLow.date, ctx.locale),
        high: fmtRate(snap.yearHigh.value, ctx.locale),
        highDate: fmtDate(snap.yearHigh.date, ctx.locale),
      }),
    );
    if (snap.position != null) {
      parts.push(t(snap.position >= 0.66 ? 'nabiPosHigh' : snap.position <= 0.33 ? 'nabiPosLow' : 'nabiPosMid'));
    }
  }

  // Opinion on relative strength — only with a verdict-worthy amount of history.
  if (snap.month || snap.year || snap.position != null) {
    const score = strengthScore(snap);
    const names = { fromName: ctx.nameOf(pair.from), toName: ctx.nameOf(pair.to) };
    parts.push(t(score >= 1.5 ? 'nabiVerdictStrong' : score <= -1.5 ? 'nabiVerdictWeak' : 'nabiVerdictMixed', names));
  }

  return { text: parts.join(' '), pair };
}
