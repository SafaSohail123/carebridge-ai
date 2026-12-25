import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { I18nManager, Platform } from 'react-native';

import { i18n, isRtlLanguage, LANGUAGES, syncI18nResources } from '../i18n';
import { isSupportedLanguage, type SupportedLanguage } from '../i18n/languages';

/** Non-sensitive preferences only. No personal or medical data is stored here. */
const STORAGE_KEY = 'carebridge.preferences.v1';

export type NotificationPrefs = {
  medication: boolean;
  appointments: boolean;
  budget: boolean;
  appUpdates: boolean;
};

export type PrivacyPrefs = {
  diagnostics: boolean;
  productImprovement: boolean;
};

type Prefs = {
  language: SupportedLanguage;
  aiLanguage: SupportedLanguage;
  notifications: NotificationPrefs;
  privacy: PrivacyPrefs;
};

const DEFAULTS: Prefs = {
  language: 'en',
  aiLanguage: 'en',
  notifications: {
    medication: true,
    appointments: true,
    budget: false,
    appUpdates: false,
  },
  privacy: {
    diagnostics: false,
    productImprovement: false,
  },
};

type Ctx = Prefs & {
  setLanguage: (code: string) => void;
  setAiLanguage: (code: string) => void;
  setNotification: (key: keyof NotificationPrefs, value: boolean) => void;
  setPrivacy: (key: keyof PrivacyPrefs, value: boolean) => void;
  resetPreferences: () => void;
  /** Translation helper backed by i18next (kept for convenience alongside useTranslation). */
  t: (key: string, options?: Record<string, unknown>) => string;
  /** True when the active interface language is written right-to-left. */
  isRtl: boolean;
  /** Directional icons that mirror cleanly in RTL layouts. */
  backIcon: 'arrow-back' | 'arrow-forward';
  forwardIcon: 'arrow-forward' | 'arrow-back';
  chevronIcon: 'chevron-forward' | 'chevron-back';
};

const PreferencesContext = createContext<Ctx | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    syncI18nResources();
    AsyncStorage.getItem(STORAGE_KEY)
      .then(async (raw) => {
        if (cancelled) return;
        let candidateLang: SupportedLanguage = DEFAULTS.language;
        let candidateAiLang: SupportedLanguage = DEFAULTS.aiLanguage;
        let savedNotifications: Partial<NotificationPrefs> = {};
        let savedPrivacy: Partial<PrivacyPrefs> = {};

        if (raw) {
          const p = JSON.parse(raw) as Partial<Prefs>;
          candidateLang = isSupportedLanguage(p.language) ? p.language : DEFAULTS.language;
          candidateAiLang = isSupportedLanguage(p.aiLanguage) ? p.aiLanguage : candidateLang;
          savedNotifications = p.notifications ?? {};
          savedPrivacy = p.privacy ?? {};
        }

        if (i18n.language !== candidateLang) {
          await i18n.changeLanguage(candidateLang);
        }

        if (!cancelled) {
          setPrefs((prev) => ({
            language: candidateLang,
            aiLanguage: candidateAiLang,
            notifications: { ...prev.notifications, ...savedNotifications },
            privacy: { ...prev.privacy, ...savedPrivacy },
          }));
        }
      })
      .catch(() => {
        if (i18n.language !== DEFAULTS.language) {
          void i18n.changeLanguage(DEFAULTS.language);
        }
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const isRtl = isRtlLanguage(prefs.language);

  // Synchronize document direction & language on web, and allow RTL on native.
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
      document.documentElement.lang = prefs.language;
      document.body.dir = isRtl ? 'rtl' : 'ltr';
    } else if (Platform.OS !== 'web') {
      I18nManager.allowRTL(true);
    }
  }, [isRtl, prefs.language]);

  const update = useCallback((updater: (p: Prefs) => Prefs) => {
    setPrefs((prev) => {
      const next = updater(prev);
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {
        /* will not persist */
      });
      return next;
    });
  }, []);

  const setLanguage = useCallback(
    (language: string) => {
      if (!isSupportedLanguage(language)) return;
      const known = LANGUAGES.find((l) => l.code === language && l.interfaceReady);
      if (!known) return;
      i18n.changeLanguage(language).catch(() => {
        /* ignore */
      });
      update((p) => ({ ...p, language, aiLanguage: language }));
    },
    [update],
  );
  const setAiLanguage = useCallback(
    (aiLanguage: string) => {
      if (!isSupportedLanguage(aiLanguage)) return;
      update((p) => ({ ...p, aiLanguage }));
    },
    [update],
  );
  const setNotification = useCallback(
    (key: keyof NotificationPrefs, value: boolean) =>
      update((p) => ({ ...p, notifications: { ...p.notifications, [key]: value } })),
    [update],
  );
  const setPrivacy = useCallback(
    (key: keyof PrivacyPrefs, value: boolean) =>
      update((p) => ({ ...p, privacy: { ...p.privacy, [key]: value } })),
    [update],
  );
  const resetPreferences = useCallback(() => {
    i18n.changeLanguage(DEFAULTS.language).catch(() => {
      /* ignore */
    });
    setPrefs(DEFAULTS);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULTS)).catch(() => {
      /* will not persist */
    });
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      ...prefs,
      setLanguage,
      setAiLanguage,
      setNotification,
      setPrivacy,
      resetPreferences,
      t: (key, options) => (options ? String(i18n.t(key, options)) : String(i18n.t(key))),
      isRtl,
      backIcon: isRtl ? 'arrow-forward' : 'arrow-back',
      forwardIcon: isRtl ? 'arrow-back' : 'arrow-forward',
      chevronIcon: isRtl ? 'chevron-back' : 'chevron-forward',
    }),
    [prefs, isRtl, setLanguage, setAiLanguage, setNotification, setPrivacy, resetPreferences],
  );

  if (!loaded) return null;
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): Ctx {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used inside <PreferencesProvider>');
  return ctx;
}
