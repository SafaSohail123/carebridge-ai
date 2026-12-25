/**
 * Drop-in replacements for react-native's <Text> and <TextInput>.
 *
 * They keep the existing `fontSize` / `fontWeight` styles used across the
 * screens, and translate them into the right font family:
 *   - large, bold English text -> Manrope (headings)
 *   - English body / UI text   -> Inter
 *   - Urdu script text         -> Noto Nastaliq Urdu (with RTL & generous line height)
 */

import React from 'react';
import {
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  type StyleProp,
  type TextStyle,
} from 'react-native';

import i18n from '../i18n';
import { isRtlLanguage } from '../i18n/languages';
import { useAppTheme } from './ThemeProvider';
import { fontFallback, fontFamily } from './tokens';

const URDU_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

type Weight = 400 | 500 | 600 | 700;

function normalizeWeight(w: TextStyle['fontWeight']): number {
  if (w === undefined || w === 'normal') return 400;
  if (w === 'bold') return 700;
  const n = typeof w === 'number' ? w : parseInt(String(w), 10);
  return Number.isFinite(n) ? n : 400;
}

function bucket(weight: number): Weight {
  if (weight >= 700) return 700;
  if (weight >= 600) return 600;
  if (weight >= 500) return 500;
  return 400;
}

function collectText(node: React.ReactNode, out: string[] = []): string[] {
  if (typeof node === 'string') out.push(node);
  else if (typeof node === 'number') out.push(String(node));
  else if (Array.isArray(node)) node.forEach((n) => collectText(n, out));
  return out;
}

type Script = 'latin' | 'urdu';

function detectScript(sample: string): Script {
  if (URDU_SCRIPT.test(sample)) return 'urdu';
  return 'latin';
}

/** Builds the style override for a given style + script. Returns null to leave the style alone. */
export function resolveTypography(
  style: StyleProp<TextStyle>,
  script: Script,
  fontsLoaded = true,
  isInput = false,
): TextStyle | null {
  const flat = StyleSheet.flatten(style) ?? {};
  // Respect explicit non-generic families (e.g. monospace blocks, icon fonts).
  if (flat.fontFamily && !/^(normal|system-ui|sans-serif)$/i.test(flat.fontFamily)) {
    return null;
  }

  const size = flat.fontSize ?? 14;
  const weight = normalizeWeight(flat.fontWeight);
  const w = bucket(weight);
  const activeRtl = isRtlLanguage(i18n.language || 'en');

  if (script === 'urdu') {
    return {
      fontFamily: fontFamily.urdu[w],
      fontWeight: 'normal',
      writingDirection: 'rtl',
      ...(isInput && !flat.textAlign ? { textAlign: 'right' } : null),
      // Nastaliq has tall ascenders/descenders and clips with tight line heights.
      lineHeight: Math.max(flat.lineHeight ?? 0, Math.round(size * 2.05)),
    };
  }

  // If custom fonts haven't loaded yet, use safe system fallbacks while preserving fontWeight.
  if (!fontsLoaded) {
    return {
      fontFamily: size >= 18 && weight >= 600 ? fontFallback.heading : fontFallback.body,
      ...(isInput && activeRtl && !flat.textAlign ? { textAlign: 'right', writingDirection: 'rtl' } : null),
    };
  }

  // Latin: Manrope for headings (large + semibold or heavier), Inter otherwise.
  if (size >= 18 && weight >= 600) {
    const h: 600 | 700 | 800 = weight >= 800 ? 800 : weight >= 700 ? 700 : 600;
    return { fontFamily: fontFamily.heading[h], fontWeight: 'normal' };
  }
  return {
    fontFamily: fontFamily.body[w],
    fontWeight: 'normal',
    ...(isInput && activeRtl && !flat.textAlign ? { textAlign: 'right', writingDirection: 'rtl' } : null),
  };
}

/** Applies the user's font-size preference on top of the resolved style. */
function scaled(style: StyleProp<TextStyle>, override: TextStyle | null, scale: number): StyleProp<TextStyle> {
  const base = override ? [style, override] : style;
  if (scale === 1) return base;
  const flat = StyleSheet.flatten(base) ?? {};
  return [
    base,
    {
      fontSize: (flat.fontSize ?? 14) * scale,
      ...(flat.lineHeight ? { lineHeight: flat.lineHeight * scale } : null),
    },
  ];
}

export function Text({ style, children, ...rest }: React.ComponentProps<typeof RNText>) {
  const { fontScaleValue, fontsLoaded } = useAppTheme();
  const sample = collectText(children).join('');
  const override = resolveTypography(style, detectScript(sample), fontsLoaded, false);
  return (
    <RNText style={scaled(style, override, fontScaleValue)} {...rest}>
      {children}
    </RNText>
  );
}

export function TextInput({
  style,
  value,
  defaultValue,
  placeholder,
  ...rest
}: React.ComponentProps<typeof RNTextInput>) {
  const { fontScaleValue, fontsLoaded } = useAppTheme();
  const sample = `${value ?? ''}${defaultValue ?? ''}` || placeholder || '';
  const s = style as StyleProp<TextStyle>;
  const override = resolveTypography(s, detectScript(sample), fontsLoaded, true);
  return (
    <RNTextInput
      style={scaled(s, override, fontScaleValue)}
      value={value}
      defaultValue={defaultValue}
      placeholder={placeholder}
      {...rest}
    />
  );
}
