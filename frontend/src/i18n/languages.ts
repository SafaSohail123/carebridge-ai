export type SupportedLanguage = 'en' | 'ur';

export type LanguageOption = {
  code: SupportedLanguage;
  /** Name written in its own script */
  native: string;
  english: string;
  rtl: boolean;
  /** Whether the full app interface has been translated. */
  interfaceReady: boolean;
};

export const LANGUAGES: LanguageOption[] = [
  { code: 'en', native: 'English', english: 'English', rtl: false, interfaceReady: true },
  { code: 'ur', native: 'اردو', english: 'Urdu', rtl: true, interfaceReady: true },
];

/** Languages supported for AI Pharmacist responses. */
export const AI_LANGUAGES: { code: SupportedLanguage; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'ur', label: 'اردو (Urdu)' },
];

export function isSupportedLanguage(code: unknown): code is SupportedLanguage {
  return code === 'en' || code === 'ur';
}

export function isRtlLanguage(code: string): boolean {
  return code === 'ur';
}
