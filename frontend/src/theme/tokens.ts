/**
 * CareBridge design tokens.
 *
 * Single source of truth for colour, type, spacing, radius, elevation and
 * breakpoints. Screens read these through `useColors()` / `useTheme()` (see
 * ThemeProvider) instead of hard-coding values.
 */

import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ColorScheme = 'light' | 'dark';

/* -------------------------------------------------------------------------- */
/*  Colour                                                                    */
/* -------------------------------------------------------------------------- */

export type ThemeColors = {
  /* brand */
  primary: string;
  secondary: string;
  primaryLight: string;
  /** Text / icon colour placed on top of `primary` */
  onPrimary: string;

  /* surfaces */
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;

  /* text */
  text: string;
  textSecondary: string;

  /* status */
  success: string;
  error: string;
  onError: string;
  warning: string;
  warningLight: string;
  errorBg: string;
  errorBorder: string;
  warningBg: string;
  warningBorder: string;
  warningText: string;

  /* hero / page banner */
  bannerBg: string;
  bannerBorder: string;
  bannerIconBg: string;
  onBanner: string;
  onBannerMuted: string;
  onBannerBorder: string;
  onBannerPillBg: string;

  /* light-blue family */
  lightBlueBg: string;
  lightBlueSurface: string;
  lightBlueBorder: string;
  accentBlue: string;

  /* teal / mint family */
  tealTint: string;
  tealSoft: string;
  mintBg: string;
  mintSurface: string;
  mintBorder: string;
  mintSoft: string;
  mintAccent: string;

  /** Alias kept for older call-sites that used `COLORS.white` as a surface. */
  white: string;
};

const lightBase: Omit<ThemeColors, 'white'> = {
  primary: '#006B65',
  secondary: '#008B80',
  primaryLight: '#E1F1ED',
  onPrimary: '#FFFFFF',

  background: '#F3F8F9',
  surface: '#FFFFFF',
  surfaceAlt: '#F7FBFB',
  border: '#D8E5E5',

  text: '#14302F',
  textSecondary: '#587070',

  success: '#15803D',
  error: '#C62828',
  onError: '#FFFFFF',
  warning: '#B45309',
  warningLight: '#FFF7ED',
  errorBg: '#FEF2F2',
  errorBorder: '#FECACA',
  warningBg: '#FFF7ED',
  warningBorder: '#FED7AA',
  warningText: '#92400E',

  bannerBg: '#006B65',
  bannerBorder: '#008B80',
  bannerIconBg: '#008076',
  onBanner: '#FFFFFF',
  onBannerMuted: '#D9F2EE',
  onBannerBorder: 'rgba(255, 255, 255, 0.35)',
  onBannerPillBg: 'rgba(255, 255, 255, 0.16)',

  lightBlueBg: '#F0F8FF',
  lightBlueSurface: '#E0F2FE',
  lightBlueBorder: '#BAE6FD',
  accentBlue: '#0369A1',

  tealTint: '#CCFBF1',
  tealSoft: '#5EEAD4',
  mintBg: '#ECFDF5',
  mintSurface: '#D1FAE5',
  mintBorder: '#A7F3D0',
  mintSoft: '#6EE7B7',
  mintAccent: '#10B981',
};

const darkBase: Omit<ThemeColors, 'white'> = {
  primary: '#2DB5A8',
  secondary: '#5ED0C4',
  primaryLight: '#12312F',
  onPrimary: '#04201E',

  background: '#0A1416',
  surface: '#111E20',
  surfaceAlt: '#162728',
  border: '#243B3C',

  text: '#E6F2F1',
  textSecondary: '#9DB5B3',

  success: '#4ADE80',
  error: '#F87171',
  onError: '#2A0606',
  warning: '#F5B047',
  warningLight: '#2B2114',
  errorBg: '#2A1517',
  errorBorder: '#5B2A2D',
  warningBg: '#2B2114',
  warningBorder: '#5C4420',
  warningText: '#F3C77A',

  bannerBg: '#0F2D2B',
  bannerBorder: '#1E4D49',
  bannerIconBg: '#17423E',
  onBanner: '#E6F4F2',
  onBannerMuted: '#A7CFCB',
  onBannerBorder: 'rgba(230, 244, 242, 0.28)',
  onBannerPillBg: 'rgba(230, 244, 242, 0.12)',

  lightBlueBg: '#0D1C26',
  lightBlueSurface: '#12293A',
  lightBlueBorder: '#1E4560',
  accentBlue: '#5BB6EA',

  tealTint: '#123A37',
  tealSoft: '#2A8F86',
  mintBg: '#0E211C',
  mintSurface: '#123229',
  mintBorder: '#1F5440',
  mintSoft: '#3FAE86',
  mintAccent: '#34D399',
};

export const lightColors: ThemeColors = { ...lightBase, white: lightBase.surface };
export const darkColors: ThemeColors = { ...darkBase, white: darkBase.surface };

export const palettes: Record<ColorScheme, ThemeColors> = {
  light: lightColors,
  dark: darkColors,
};

/* -------------------------------------------------------------------------- */
/*  Typography                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Font families as registered with expo-font (see fonts.ts).
 * - Manrope: English headings
 * - Inter: English body / UI text
 * - Noto Nastaliq Urdu: Urdu text
 */
export const fontFamily = {
  heading: {
    600: 'Manrope_600SemiBold',
    700: 'Manrope_700Bold',
    800: 'Manrope_800ExtraBold',
  },
  body: {
    400: 'Inter_400Regular',
    500: 'Inter_500Medium',
    600: 'Inter_600SemiBold',
    700: 'Inter_700Bold',
  },
  urdu: {
    400: 'NotoNastaliqUrdu_400Regular',
    500: 'NotoNastaliqUrdu_500Medium',
    600: 'NotoNastaliqUrdu_600SemiBold',
    700: 'NotoNastaliqUrdu_700Bold',
  },
} as const;

export type TypeVariant =
  | 'display'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'title'
  | 'body'
  | 'bodyStrong'
  | 'small'
  | 'caption'
  | 'label';

/** Ready-to-spread text styles. Use with <Text style={type.h2}>. */
export const type: Record<TypeVariant, TextStyle> = {
  display: { fontFamily: fontFamily.heading[800], fontSize: 40, lineHeight: 46, letterSpacing: -0.8 },
  h1: { fontFamily: fontFamily.heading[700], fontSize: 30, lineHeight: 37, letterSpacing: -0.5 },
  h2: { fontFamily: fontFamily.heading[700], fontSize: 24, lineHeight: 31, letterSpacing: -0.3 },
  h3: { fontFamily: fontFamily.heading[600], fontSize: 20, lineHeight: 27, letterSpacing: -0.2 },
  title: { fontFamily: fontFamily.heading[600], fontSize: 17, lineHeight: 24 },
  body: { fontFamily: fontFamily.body[400], fontSize: 15, lineHeight: 23 },
  bodyStrong: { fontFamily: fontFamily.body[600], fontSize: 15, lineHeight: 23 },
  small: { fontFamily: fontFamily.body[400], fontSize: 13, lineHeight: 19 },
  caption: { fontFamily: fontFamily.body[500], fontSize: 12, lineHeight: 16, letterSpacing: 0.2 },
  label: { fontFamily: fontFamily.body[600], fontSize: 13, lineHeight: 18, letterSpacing: 0.1 },
};

/* -------------------------------------------------------------------------- */
/*  Layout                                                                    */
/* -------------------------------------------------------------------------- */

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  xxxl: 64,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 999,
} as const;

export const breakpoints = {
  medium: 640,
  expanded: 1024,
} as const;

export const contentWidth = {
  narrow: 520,
  reading: 760,
  wide: 1120,
} as const;

export const fontFallback = {
  heading: Platform.select({
    web: 'Manrope, Inter, ui-sans-serif, system-ui, -apple-system, sans-serif',
    ios: 'System',
    default: 'sans-serif',
  }) as string,
  body: Platform.select({
    web: 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif',
    ios: 'System',
    default: 'sans-serif',
  }) as string,
} as const;

export const borderWidth = {
  hairline: 1,
  thin: 1,
  medium: 1.5,
} as const;

export const motion = {
  fast: 120,
  normal: 200,
  slow: 300,
  pressScale: 0.985,
  entranceOffset: 8,
} as const;

/** Minimum touch target recommended by platform guidelines. */
export const hitTarget = 44;

export function shadow(scheme: ColorScheme, level: 1 | 2 | 3 = 1): ViewStyle {
  const dark = scheme === 'dark';
  const o = dark ? 0.35 : 0.06 + level * 0.02;
  const r = 4 + level * 6;
  const y = level * 2;
  if (Platform.OS === 'web') {
    return {
      boxShadow: `0px ${y}px ${r}px rgba(${dark ? '0,0,0' : '0,60,56'},${o})`,
    } as ViewStyle;
  }
  return {
    shadowColor: dark ? '#000000' : '#003C38',
    shadowOpacity: o,
    shadowRadius: r,
    shadowOffset: { width: 0, height: y },
    elevation: level * 2,
  };
}

export type Theme = {
  scheme: ColorScheme;
  colors: ThemeColors;
};

/* -------------------------------------------------------------------------- */
/*  Accessibility variants                                                    */
/* -------------------------------------------------------------------------- */

export type FontScale = 'small' | 'default' | 'large' | 'xlarge';

export const fontScaleValues: Record<FontScale, number> = {
  small: 0.9,
  default: 1,
  large: 1.15,
  xlarge: 1.3,
};

function withSurface(c: Omit<ThemeColors, 'white'>): ThemeColors {
  return { ...c, white: c.surface };
}

/** Higher-contrast variants: stronger text, borders and brand colour. */
export const highContrastPalettes: Record<ColorScheme, ThemeColors> = {
  light: withSurface({
    ...lightBase,
    text: '#000000',
    textSecondary: '#263A3B',
    border: '#4F6667',
    primary: '#00504B',
    secondary: '#00504B',
    primaryLight: '#D6ECE8',
    accentBlue: '#075985',
    success: '#0F5F2C',
    error: '#A31515',
    onError: '#FFFFFF',
    warning: '#8A3F00',
    bannerBg: '#00504B',
    bannerBorder: '#003834',
    bannerIconBg: '#006660',
    onBanner: '#FFFFFF',
    onBannerMuted: '#E6F7F5',
    onBannerBorder: 'rgba(255, 255, 255, 0.6)',
    onBannerPillBg: 'rgba(255, 255, 255, 0.2)',
  }),
  dark: withSurface({
    ...darkBase,
    background: '#050B0C',
    surface: '#0B1718',
    text: '#FFFFFF',
    textSecondary: '#D5E5E3',
    border: '#8FB5B1',
    primary: '#55E3D4',
    secondary: '#55E3D4',
    onPrimary: '#001412',
    accentBlue: '#7DD3FC',
    onError: '#1A0303',
    bannerBg: '#09201E',
    bannerBorder: '#438882',
    bannerIconBg: '#113532',
    onBanner: '#FFFFFF',
    onBannerMuted: '#D2ECE9',
    onBannerBorder: 'rgba(255, 255, 255, 0.45)',
    onBannerPillBg: 'rgba(255, 255, 255, 0.16)',
  }),
};
