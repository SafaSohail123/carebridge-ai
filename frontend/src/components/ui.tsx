import React from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import {
  Text,
  borderWidth,
  contentWidth,
  radius,
  shadow,
  useAppTheme,
  useResponsive,
} from "../theme";

export { FadeInView, PressableScale } from "./Motion";

/** Scrollable page body with consistent gutters and a centred max width. */
export function Page({
  children,
  width = contentWidth.reading,
  scrollRef,
  onScroll,
}: {
  children: React.ReactNode;
  width?: number;
  scrollRef?: React.Ref<React.ComponentRef<typeof ScrollView>>;
  onScroll?: () => void;
}) {
  const { colors } = useAppTheme();
  const { gutter } = useResponsive();
  return (
    <ScrollView
      ref={scrollRef}
      onScroll={onScroll}
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingVertical: 28, paddingHorizontal: gutter }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ width: "100%", maxWidth: width, alignSelf: "center", gap: 20 }}>{children}</View>
    </ScrollView>
  );
}

export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 28, fontWeight: "700", color: colors.text, letterSpacing: -0.4 }}>{title}</Text>
      {subtitle ? (
        <Text style={{ fontSize: 15, lineHeight: 22, color: colors.textSecondary }}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

export function SectionHeading({ title }: { title: string }) {
  const { colors } = useAppTheme();
  return (
    <Text
      accessibilityRole="header"
      style={{
        fontSize: 12,
        fontWeight: "700",
        letterSpacing: 1,
        textTransform: "uppercase",
        color: colors.primary,
        marginBottom: -8,
      }}
    >
      {title}
    </Text>
  );
}

export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, scheme } = useAppTheme();
  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: borderWidth.thin,
          borderRadius: radius.lg,
          overflow: "hidden",
        },
        shadow(scheme, 1),
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** A row inside a Card: title + optional description on the left, control on the right. */
export function Row({
  title,
  description,
  right,
  onPress,
  icon,
  last,
  stacked,
}: {
  title: string;
  description?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  last?: boolean;
  /** Put the control below the text (for wide controls such as segmented buttons). */
  stacked?: boolean;
}) {
  const { colors } = useAppTheme();
  const content = (
    <View
      style={{
        flexDirection: stacked ? "column" : "row",
        alignItems: stacked ? "stretch" : "center",
        gap: stacked ? 12 : 14,
        paddingHorizontal: 16,
        paddingVertical: 14,
        minHeight: 56,
        borderBottomWidth: last ? 0 : borderWidth.thin,
        borderBottomColor: colors.border,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: stacked ? undefined : 1 }}>
        {icon ? <Ionicons name={icon} size={20} color={colors.primary} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: "600", color: colors.text }}>{title}</Text>
          {description ? (
            <Text style={{ fontSize: 13, lineHeight: 19, color: colors.textSecondary, marginTop: 2 }}>
              {description}
            </Text>
          ) : null}
        </View>
      </View>
      {right}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        { backgroundColor: pressed ? colors.surfaceAlt : "transparent" },
        Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
      ]}
    >
      {content}
    </Pressable>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const { colors } = useAppTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        backgroundColor: colors.surfaceAlt,
        borderColor: colors.border,
        borderWidth: borderWidth.thin,
        borderRadius: radius.md,
        padding: 3,
        gap: 3,
      }}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [
              {
                flex: 1,
                minHeight: 40,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: radius.sm + 1,
                paddingHorizontal: 6,
                backgroundColor: selected ? colors.primary : pressed ? colors.primaryLight : "transparent",
              },
              Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
            ]}
          >
            <Text
              style={{
                fontSize: 13.5,
                fontWeight: "600",
                color: selected ? colors.onPrimary : colors.textSecondary,
                textAlign: "center",
              }}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Badge({ label, tone = "neutral" }: { label: string; tone?: "neutral" | "info" | "good" }) {
  const { colors } = useAppTheme();
  const bg = tone === "good" ? colors.mintSurface : tone === "info" ? colors.lightBlueSurface : colors.surfaceAlt;
  const fg = tone === "good" ? colors.primary : tone === "info" ? colors.accentBlue : colors.textSecondary;
  const border = tone === "good" ? colors.mintBorder : tone === "info" ? colors.lightBlueBorder : colors.border;
  return (
    <View
      style={{
        alignSelf: "flex-start",
        backgroundColor: bg,
        borderColor: border,
        borderWidth: 1,
        borderRadius: radius.full,
        paddingHorizontal: 10,
        paddingVertical: 3,
      }}
    >
      <Text style={{ fontSize: 12, fontWeight: "600", color: fg }}>{label}</Text>
    </View>
  );
}

export function Notice({
  children,
  icon = "information-circle-outline",
}: {
  children: React.ReactNode;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const { colors } = useAppTheme();
  return (
    <View
      accessibilityRole="summary"
      style={{
        flexDirection: "row",
        gap: 10,
        padding: 14,
        borderRadius: radius.md,
        backgroundColor: colors.lightBlueBg,
        borderColor: colors.lightBlueBorder,
        borderWidth: 1,
      }}
    >
      <Ionicons name={icon} size={20} color={colors.accentBlue} />
      <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 20, color: colors.text }}>{children}</Text>
    </View>
  );
}

export const uiStyles = StyleSheet.create({
  fill: { flex: 1 },
});
