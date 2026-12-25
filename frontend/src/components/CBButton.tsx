import React from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Text } from "../theme/Text";
import { useAppTheme } from "../theme/ThemeProvider";
import { borderWidth, hitTarget, motion, radius, shadow } from "../theme/tokens";

type Props = {
  title: string;
  onPress: () => void;
  variant?: "primary" | "outline" | "soft";
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
};

export default function CBButton({
  title,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  icon,
}: Props) {
  const { colors: c, scheme, reducedMotion } = useAppTheme();
  const inactive = disabled || loading;

  const bg =
    variant === "primary" ? c.primary : variant === "soft" ? c.primaryLight : "transparent";
  const fg = variant === "primary" ? c.onPrimary : c.primary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      accessibilityLabel={title}
      onPress={onPress}
      disabled={inactive}
      style={(state) => {
        const hovered = "hovered" in state && Boolean((state as { hovered?: boolean }).hovered);
        return [
          styles.button,
          {
            backgroundColor: bg,
            borderColor: variant === "outline" ? c.primary : "transparent",
            borderWidth: variant === "outline" ? borderWidth.medium : 0,
            opacity: inactive ? 0.5 : state.pressed ? 0.88 : hovered ? 0.93 : 1,
            transform:
              reducedMotion || inactive ? undefined : [{ scale: state.pressed ? motion.pressScale : 1 }],
          },
          Platform.OS === "web"
            ? ({ cursor: inactive ? "not-allowed" : "pointer" } as ViewStyle)
            : null,
          variant === "primary" && !inactive ? shadow(scheme, 1) : null,
        ];
      }}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
          <Text style={[styles.text, { color: fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    minHeight: Math.max(hitTarget, 50),
    width: "100%",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  text: {
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
});
