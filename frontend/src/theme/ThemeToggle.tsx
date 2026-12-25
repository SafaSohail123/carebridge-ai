import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from './Text';
import { useAppTheme } from './ThemeProvider';
import { radius, type ThemeMode } from './tokens';

const OPTIONS: { mode: ThemeMode; labelKey: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { mode: 'system', labelKey: 'theme.system', icon: 'phone-portrait-outline' },
  { mode: 'light', labelKey: 'theme.light', icon: 'sunny-outline' },
  { mode: 'dark', labelKey: 'theme.dark', icon: 'moon-outline' },
];

/**
 * Three-way appearance control: System / Light / Dark.
 * `compact` shows icons only (for headers).
 */
export function ThemeToggle({ compact = false, cycle = false }: { compact?: boolean; cycle?: boolean }) {
  const { mode, setMode, colors } = useAppTheme();
  const { t } = useTranslation();

  if (cycle) {
    const idx = OPTIONS.findIndex((o) => o.mode === mode);
    const current = OPTIONS[idx < 0 ? 0 : idx];
    const next = OPTIONS[(idx + 1) % OPTIONS.length];
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('header.switchAppearance', {
          current: t(current.labelKey),
          next: t(next.labelKey),
        })}
        onPress={() => setMode(next.mode)}
        hitSlop={6}
        style={[
          styles.cycle,
          { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null,
        ]}
      >
        <Ionicons name={current.icon} size={18} color={colors.primary} />
      </Pressable>
    );
  }

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('header.theme')}
      style={[
        styles.track,
        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
      ]}
    >
      {OPTIONS.map((o) => {
        const selected = o.mode === mode;
        const label = t(o.labelKey);
        return (
          <Pressable
            key={o.mode}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={label}
            onPress={() => setMode(o.mode)}
            hitSlop={compact ? 4 : 0}
            style={[
              styles.option,
              compact ? styles.optionCompact : styles.optionFull,
              selected && { backgroundColor: colors.primary },
              Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null,
            ]}
          >
            <Ionicons
              name={o.icon}
              size={16}
              color={selected ? colors.onPrimary : colors.textSecondary}
            />
            {!compact && (
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '600',
                  color: selected ? colors.onPrimary : colors.textSecondary,
                }}
              >
                {label}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    padding: 3,
    gap: 2,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.full,
  },
  cycle: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  optionCompact: { width: 32, height: 32 },
  optionFull: { paddingHorizontal: 14, height: 36 },
});
