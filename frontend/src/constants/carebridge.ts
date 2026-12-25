/**
 * Legacy constants.
 *
 * Design tokens now live in `src/theme` and are theme-aware. `COLORS` below is
 * the LIGHT palette only, kept for backward compatibility with any code that
 * has not yet moved to `useColors()`. Prefer the hooks in new code.
 */
import {
  lightColors,
  radius,
  spacing,
} from "../theme/tokens";

export const COLORS = lightColors;

export const SPACING = {
  xs: spacing.xs,
  sm: spacing.sm,
  md: spacing.md,
  lg: spacing.lg,
  xl: spacing.xl,
  xxl: spacing.xxl,
};

export const RADIUS = radius;

export const FONT_SIZE = {
  small: 12,
  body: 14,
  medium: 16,
  large: 20,
  heading: 28,
  title: 36,
};

export const APP_INFO = {
  name: "CareBridge",
  tagline: "Bridging Healthcare and Technology",
  description:
    "Your intelligent companion for accessible healthcare and medicine information.",
  version: "1.0.0",
};
