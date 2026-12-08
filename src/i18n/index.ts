import { getLocales } from 'expo-localization';
import en, { type Strings } from './locales/en';
import he from './locales/he';
import ar from './locales/ar';
import ja from './locales/ja';
import zh from './locales/zh';
import es from './locales/es';
import fr from './locales/fr';
import ru from './locales/ru';
import de from './locales/de';
import it from './locales/it';
import pt from './locales/pt';
import ko from './locales/ko';
import hi from './locales/hi';
import tr from './locales/tr';

export type { Strings };
export type LangCode = 'he' | 'en' | 'ja' | 'zh' | 'es' | 'fr' | 'ru' | 'ar' | 'de' | 'it' | 'pt' | 'ko' | 'hi' | 'tr';
export type StringKey = Exclude<keyof Strings, 'phrases'>;

export type LangInfo = {
  code: LangCode;
  nativeName: string;
  englishName: string;
  flag: string;
  rtl: boolean;
  /** BCP-47 tag for expo-speech */
  speech: string;
  /** Locale used for Intl number/date formatting */
  intl: string;
};

export const LANGUAGES: LangInfo[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', flag: '🇺🇸', rtl: false, speech: 'en-US', intl: 'en-US' },
  { code: 'he', nativeName: 'עברית', englishName: 'Hebrew', flag: '🇮🇱', rtl: true, speech: 'he-IL', intl: 'he-IL' },
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', flag: '🇸🇦', rtl: true, speech: 'ar-SA', intl: 'ar-SA-u-nu-latn' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', flag: '🇪🇸', rtl: false, speech: 'es-ES', intl: 'es-ES' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', flag: '🇫🇷', rtl: false, speech: 'fr-FR', intl: 'fr-FR' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', flag: '🇩🇪', rtl: false, speech: 'de-DE', intl: 'de-DE' },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', flag: '🇮🇹', rtl: false, speech: 'it-IT', intl: 'it-IT' },
  { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', flag: '🇧🇷', rtl: false, speech: 'pt-BR', intl: 'pt-BR' },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', flag: '🇷🇺', rtl: false, speech: 'ru-RU', intl: 'ru-RU' },
  { code: 'tr', nativeName: 'Türkçe', englishName: 'Turkish', flag: '🇹🇷', rtl: false, speech: 'tr-TR', intl: 'tr-TR' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', flag: '🇯🇵', rtl: false, speech: 'ja-JP', intl: 'ja-JP' },
  { code: 'zh', nativeName: '简体中文', englishName: 'Chinese (Simplified)', flag: '🇨🇳', rtl: false, speech: 'zh-CN', intl: 'zh-CN' },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', flag: '🇰🇷', rtl: false, speech: 'ko-KR', intl: 'ko-KR' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', flag: '🇮🇳', rtl: false, speech: 'hi-IN', intl: 'hi-IN' },
];

const DICTS: Record<LangCode, Strings> = { en, he, ar, ja, zh, es, fr, ru, de, it, pt, ko, hi, tr };

export function langInfo(code: LangCode): LangInfo {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

export function isLangCode(x: unknown): x is LangCode {
  return typeof x === 'string' && x in DICTS;
}

/** Device language if supported, else English. */
export function detectDeviceLanguage(): LangCode {
  try {
    for (const loc of getLocales()) {
      let code = (loc.languageCode ?? loc.languageTag?.split('-')[0] ?? '').toLowerCase();
      if (code === 'iw') code = 'he'; // legacy Android code for Hebrew
      if (isLangCode(code)) return code;
    }
  } catch {
    // ignore
  }
  return 'en';
}

export type TFunc = (key: StringKey, vars?: Record<string, string | number>) => string;

export function interpolate(s: string, vars?: Record<string, string | number>): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function makeT(lang: LangCode): TFunc {
  const dict = DICTS[lang] ?? en;
  return (key, vars) => interpolate(dict[key] ?? en[key] ?? key, vars);
}

export function phrasesFor(lang: LangCode): string[] {
  return (DICTS[lang] ?? en).phrases;
}
