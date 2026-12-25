import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import {
  AI_LANGUAGES,
  LANGUAGES,
  isRtlLanguage,
  isSupportedLanguage,
  type SupportedLanguage,
} from './languages';
import en from './locales/en';
import ur from './locales/ur';

const isDev =
  typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';

const warnedMissingKeys = new Set<string>();

function resolveFromLocale(obj: Record<string, unknown>, key: string): string | undefined {
  const parts = key.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (!current || typeof current !== 'object' || !(part in (current as Record<string, unknown>))) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'string' && current.trim().length > 0 ? current : undefined;
}

function humanizeKey(key: string): string {
  const lastSegment = key.split('.').pop() ?? key;
  const spaced = lastSegment
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!spaced) return '';
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function logMissingKey(key: string, lngs?: readonly string[]): void {
  if (!isDev) return;
  const tag = `${(lngs ?? []).join(',') || 'unknown'}:${key}`;
  if (warnedMissingKeys.has(tag)) return;
  warnedMissingKeys.add(tag);
  console.warn(`[i18n] Missing translation key "${key}" for locale(s): ${(lngs ?? []).join(', ') || 'unknown'}`);
}

/**
 * Re-applies the latest English and Urdu translation bundles onto the i18next
 * singleton so Metro Fast Refresh / HMR never leaves stale resources active.
 */
export function syncI18nResources(): void {
  i18n.addResourceBundle('en', 'translation', en, true, true);
  i18n.addResourceBundle('ur', 'translation', ur, true, true);
}

const resources = {
  en: { translation: en },
  ur: { translation: ur },
};

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: 'en',
    fallbackLng: 'en',
    supportedLngs: ['en', 'ur'],
    nonExplicitSupportedLngs: true,
    defaultNS: 'translation',
    ns: ['translation'],
    keySeparator: '.',
    nsSeparator: false,
    returnEmptyString: false,
    returnNull: false,
    saveMissing: isDev,
    missingKeyHandler: (lngs, _ns, key) => {
      logMissingKey(key, lngs);
    },
    parseMissingKeyHandler: (key, defaultValue) => {
      if (typeof defaultValue === 'string' && defaultValue.trim().length > 0) {
        return defaultValue;
      }
      const englishFallback = resolveFromLocale(en as unknown as Record<string, unknown>, key);
      if (englishFallback) {
        logMissingKey(key, [i18n.language || 'unknown']);
        return englishFallback;
      }
      logMissingKey(key, [i18n.language || 'unknown']);
      return humanizeKey(key);
    },
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
      bindI18n: 'languageChanged loaded',
      bindI18nStore: 'added removed',
    },
  });
} else {
  syncI18nResources();
  const activeLng = isSupportedLanguage(i18n.language) ? i18n.language : 'en';
  if (i18n.language !== activeLng) {
    void i18n.changeLanguage(activeLng);
  }
}

export { AI_LANGUAGES, LANGUAGES, isRtlLanguage, i18n };
export type { SupportedLanguage };
export default i18n;
