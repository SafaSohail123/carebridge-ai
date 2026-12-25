import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';

import { fontAssets } from './fonts';
import {
  fontScaleValues,
  highContrastPalettes,
  palettes,
  type ColorScheme,
  type FontScale,
  type ThemeColors,
  type ThemeMode,
} from './tokens';

/** Only non-sensitive UI preferences are stored here. */
const STORAGE_KEY = 'carebridge.appearance.v1';
const FONT_WAIT_LIMIT_MS = 4000;

type Stored = {
  mode?: unknown;
  fontScale?: unknown;
  highContrast?: unknown;
  reducedMotion?: unknown;
};

type ThemeContextValue = {
  /** User preference: follow the OS, or force light/dark. */
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  /** Resolved scheme actually being rendered. */
  scheme: ColorScheme;
  isDark: boolean;
  colors: ThemeColors;

  fontScale: FontScale;
  fontScaleValue: number;
  setFontScale: (s: FontScale) => void;

  highContrast: boolean;
  setHighContrast: (v: boolean) => void;

  /** When true, looping decorative animations (ECG, pulsing heart) are paused. */
  reducedMotion: boolean;
  setReducedMotion: (v: boolean) => void;

  /** Whether bundled custom font files have finished loading. */
  fontsLoaded: boolean;

  /** Restore appearance and accessibility preferences to defaults. */
  resetAppearance: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const isThemeMode = (v: unknown): v is ThemeMode => v === 'system' || v === 'light' || v === 'dark';
const isFontScale = (v: unknown): v is FontScale => typeof v === 'string' && v in fontScaleValues;

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [fontScale, setFontScaleState] = useState<FontScale>('default');
  const [highContrast, setHighContrastState] = useState(false);
  const [reducedMotion, setReducedMotionState] = useState(false);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const [fontTimeout, setFontTimeout] = useState(false);

  // Restore saved preferences. If the user never chose a motion setting,
  // follow the operating system's "reduce motion" accessibility setting.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let savedMotion = false;
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw && !cancelled) {
          const p = JSON.parse(raw) as Stored;
          if (isThemeMode(p.mode)) setModeState(p.mode);
          if (isFontScale(p.fontScale)) setFontScaleState(p.fontScale);
          if (typeof p.highContrast === 'boolean') setHighContrastState(p.highContrast);
          if (typeof p.reducedMotion === 'boolean') {
            setReducedMotionState(p.reducedMotion);
            savedMotion = true;
          }
        }
      } catch {
        /* unreadable preference: fall back to defaults */
      }
      if (!savedMotion) {
        try {
          const os = await AccessibilityInfo.isReduceMotionEnabled();
          if (!cancelled) setReducedMotionState(os);
        } catch {
          /* ignore */
        }
      }
      if (!cancelled) setPrefsLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Never block the UI forever on a font download.
  useEffect(() => {
    const t = setTimeout(() => setFontTimeout(true), FONT_WAIT_LIMIT_MS);
    return () => clearTimeout(t);
  }, []);

  const persist = useCallback((patch: Stored) => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        const prev = raw ? (JSON.parse(raw) as Stored) : {};
        return AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ ...prev, ...patch }));
      })
      .catch(() => {
        /* preference simply won't persist */
      });
  }, []);

  const setMode = useCallback(
    (next: ThemeMode) => {
      setModeState(next);
      persist({ mode: next });
    },
    [persist],
  );
  const setFontScale = useCallback(
    (next: FontScale) => {
      setFontScaleState(next);
      persist({ fontScale: next });
    },
    [persist],
  );
  const setHighContrast = useCallback(
    (next: boolean) => {
      setHighContrastState(next);
      persist({ highContrast: next });
    },
    [persist],
  );
  const setReducedMotion = useCallback(
    (next: boolean) => {
      setReducedMotionState(next);
      persist({ reducedMotion: next });
    },
    [persist],
  );

  const resetAppearance = useCallback(() => {
    setModeState('system');
    setFontScaleState('default');
    setHighContrastState(false);
    setReducedMotionState(false);
    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        mode: 'system',
        fontScale: 'default',
        highContrast: false,
        reducedMotion: false,
      }),
    ).catch(() => {
      /* preference simply won't persist */
    });
  }, []);

  const scheme: ColorScheme = mode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : mode;
  const colors = (highContrast ? highContrastPalettes : palettes)[scheme];

  // Keep the browser chrome and overscroll area consistent with the theme.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.style.colorScheme = scheme;
    document.documentElement.style.backgroundColor = colors.background;
    document.body.style.backgroundColor = colors.background;
  }, [scheme, colors.background]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      setMode,
      scheme,
      isDark: scheme === 'dark',
      colors,
      fontScale,
      fontScaleValue: fontScaleValues[fontScale],
      setFontScale,
      highContrast,
      setHighContrast,
      reducedMotion,
      setReducedMotion,
      fontsLoaded: Boolean(fontsLoaded),
      resetAppearance,
    }),
    [
      mode,
      setMode,
      scheme,
      colors,
      fontScale,
      setFontScale,
      highContrast,
      setHighContrast,
      reducedMotion,
      setReducedMotion,
      fontsLoaded,
      resetAppearance,
    ],
  );

  const ready = prefsLoaded && (fontsLoaded || !!fontError || fontTimeout);

  return (
    <ThemeContext.Provider value={value}>
      {ready ? (
        children
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />
      )}
    </ThemeContext.Provider>
  );
}

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useAppTheme must be used inside <ThemeProvider>');
  return ctx;
}

/** Colour tokens for the active scheme. */
export function useColors(): ThemeColors {
  return useAppTheme().colors;
}

/**
 * Memoised StyleSheet that follows the active theme.
 *   const createStyles = (c: ThemeColors) => StyleSheet.create({ ... });
 *   const styles = useThemedStyles(createStyles);
 */
export function useThemedStyles<T>(factory: (colors: ThemeColors, scheme: ColorScheme) => T): T {
  const { colors, scheme } = useAppTheme();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => factory(colors, scheme), [colors, scheme]);
}
