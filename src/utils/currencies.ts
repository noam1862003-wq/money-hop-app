export type CurrencyInfo = { code: string; country: string; name: string };

/** ECB currencies (full history via Frankfurter) + a few extras from open.er-api.com (latest only). */
export const CURRENCIES: CurrencyInfo[] = [
  { code: 'USD', country: 'US', name: 'US Dollar' },
  { code: 'EUR', country: 'EU', name: 'Euro' },
  { code: 'ILS', country: 'IL', name: 'Israeli New Shekel' },
  { code: 'GBP', country: 'GB', name: 'British Pound' },
  { code: 'JPY', country: 'JP', name: 'Japanese Yen' },
  { code: 'AUD', country: 'AU', name: 'Australian Dollar' },
  { code: 'CAD', country: 'CA', name: 'Canadian Dollar' },
  { code: 'CHF', country: 'CH', name: 'Swiss Franc' },
  { code: 'CNY', country: 'CN', name: 'Chinese Yuan' },
  { code: 'HKD', country: 'HK', name: 'Hong Kong Dollar' },
  { code: 'SGD', country: 'SG', name: 'Singapore Dollar' },
  { code: 'INR', country: 'IN', name: 'Indian Rupee' },
  { code: 'KRW', country: 'KR', name: 'South Korean Won' },
  { code: 'SEK', country: 'SE', name: 'Swedish Krona' },
  { code: 'NOK', country: 'NO', name: 'Norwegian Krone' },
  { code: 'DKK', country: 'DK', name: 'Danish Krone' },
  { code: 'PLN', country: 'PL', name: 'Polish Zloty' },
  { code: 'CZK', country: 'CZ', name: 'Czech Koruna' },
  { code: 'HUF', country: 'HU', name: 'Hungarian Forint' },
  { code: 'TRY', country: 'TR', name: 'Turkish Lira' },
  { code: 'BRL', country: 'BR', name: 'Brazilian Real' },
  { code: 'MXN', country: 'MX', name: 'Mexican Peso' },
  { code: 'ZAR', country: 'ZA', name: 'South African Rand' },
  { code: 'NZD', country: 'NZ', name: 'New Zealand Dollar' },
  { code: 'THB', country: 'TH', name: 'Thai Baht' },
  { code: 'IDR', country: 'ID', name: 'Indonesian Rupiah' },
  { code: 'PHP', country: 'PH', name: 'Philippine Peso' },
  { code: 'MYR', country: 'MY', name: 'Malaysian Ringgit' },
  { code: 'ISK', country: 'IS', name: 'Icelandic Krona' },
  { code: 'RON', country: 'RO', name: 'Romanian Leu' },
  // Extras (open.er-api.com, no history)
  { code: 'AED', country: 'AE', name: 'UAE Dirham' },
  { code: 'SAR', country: 'SA', name: 'Saudi Riyal' },
  { code: 'TWD', country: 'TW', name: 'New Taiwan Dollar' },
  { code: 'VND', country: 'VN', name: 'Vietnamese Dong' },
  { code: 'EGP', country: 'EG', name: 'Egyptian Pound' },
  { code: 'ARS', country: 'AR', name: 'Argentine Peso' },
  { code: 'UAH', country: 'UA', name: 'Ukrainian Hryvnia' },
];

export const CURRENCY_CODES = CURRENCIES.map((c) => c.code);
const BY_CODE: Record<string, CurrencyInfo> = Object.fromEntries(CURRENCIES.map((c) => [c.code, c]));

export const POPULAR = ['USD', 'EUR', 'ILS', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'CNY', 'INR'];

export function flagOf(code: string): string {
  const country = BY_CODE[code]?.country;
  if (!country) return '💱';
  if (country === 'EU') return '🇪🇺';
  return String.fromCodePoint(...[...country].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

const namesCache = new Map<string, Intl.DisplayNames | null>();

/** Localized currency name via Intl.DisplayNames, with English fallback table. */
export function currencyName(code: string, locale: string): string {
  let dn = namesCache.get(locale);
  if (dn === undefined) {
    dn = null;
    try {
      if (typeof Intl !== 'undefined' && typeof (Intl as any).DisplayNames === 'function') {
        dn = new Intl.DisplayNames([locale], { type: 'currency' });
      }
    } catch {
      dn = null;
    }
    namesCache.set(locale, dn);
  }
  if (dn) {
    try {
      const n = dn.of(code);
      if (n && n !== code) return n;
    } catch {
      // fall through
    }
  }
  return BY_CODE[code]?.name ?? code;
}
