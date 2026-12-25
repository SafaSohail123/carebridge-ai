import React, { useState } from "react";
import {
  View,
  StyleSheet,
  Pressable,
  TextInputProps,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import { Text, TextInput } from "../theme/Text";
import { useColors } from "../theme/ThemeProvider";
import { borderWidth, hitTarget, radius } from "../theme/tokens";

type Props = TextInputProps & {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  error?: string;
  isPassword?: boolean;
};

export default function CBInput({
  label,
  icon,
  error,
  isPassword = false,
  onFocus,
  onBlur,
  ...props
}: Props) {
  const c = useColors();
  const { t } = useTranslation();
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState(false);

  const borderColor = error ? c.error : focused ? c.primary : c.border;

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: c.text }]}>{label}</Text>

      <View
        style={[
          styles.inputContainer,
          {
            backgroundColor: c.surface,
            borderColor,
            borderWidth: focused || error ? borderWidth.medium : borderWidth.thin,
          },
        ]}
      >
        {icon && (
          <Ionicons
            name={icon}
            size={19}
            color={focused ? c.primary : c.textSecondary}
          />
        )}

        <TextInput
          {...props}
          accessibilityLabel={label}
          style={[
            styles.input,
            { color: c.text },
            Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null,
          ]}
          placeholderTextColor={c.textSecondary}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          secureTextEntry={isPassword ? !showPassword : props.secureTextEntry}
        />

        {isPassword && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showPassword ? t("common.hidePassword") : t("common.showPassword")}
            hitSlop={8}
            onPress={() => setShowPassword(!showPassword)}
          >
            <Ionicons
              name={showPassword ? "eye-off-outline" : "eye-outline"}
              size={21}
              color={c.textSecondary}
            />
          </Pressable>
        )}
      </View>

      {error ? (
        <View style={styles.errorRow}>
          <Ionicons name="alert-circle-outline" size={14} color={c.error} />
          <Text style={[styles.errorText, { color: c.error }]}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 18,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 8,
    letterSpacing: 0.1,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.md,
    paddingHorizontal: 14,
    minHeight: Math.max(hitTarget, 52),
    gap: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 12,
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 6,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
  },
});
