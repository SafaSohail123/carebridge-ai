import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import { useDemoAccessSession } from "../state/demoAccessSession";
import { Text, borderWidth, radius, useAppTheme } from "../theme";
import CBButton from "./CBButton";
import CBInput from "./CBInput";
import { Badge, Card, Notice } from "./ui";

type Props = {
  variant?: "card" | "banner" | "compact";
  onApplied?: () => void;
};

export default function DemoAccessPanel({ variant = "card", onApplied }: Props) {
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const { hasCode, authRequired, setCode, clearCode, dismissPrompt } =
    useDemoAccessSession();

  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState<"applied" | "cleared" | null>(null);

  const webPointer =
    Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  if (variant === "banner" && !authRequired) {
    return null;
  }

  const handleApply = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setError(t("demoAccess.emptyError"));
      setFeedback(null);
      return;
    }
    setCode(trimmed);
    // Clear draft from component state immediately so the secret does not linger in the input.
    setDraft("");
    setError("");
    setFeedback("applied");
    onApplied?.();
  };

  const handleClear = () => {
    clearCode();
    setDraft("");
    setError("");
    setFeedback("cleared");
  };

  const formContent = (
    <View style={styles.form}>
      <CBInput
        label={t("demoAccess.inputLabel")}
        icon="key-outline"
        placeholder={t("demoAccess.inputPlaceholder")}
        value={draft}
        onChangeText={(value) => {
          setDraft(value);
          if (error) setError("");
          if (feedback) setFeedback(null);
        }}
        error={error || undefined}
        isPassword
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={handleApply}
        returnKeyType="done"
      />
      <View style={styles.actions}>
        <View style={styles.actionBtn}>
          <CBButton
            title={t("demoAccess.applyBtn")}
            icon="lock-open-outline"
            onPress={handleApply}
          />
        </View>
        {hasCode ? (
          <View style={styles.actionBtn}>
            <CBButton
              title={t("demoAccess.clearBtn")}
              variant="outline"
              icon="trash-outline"
              onPress={handleClear}
            />
          </View>
        ) : null}
      </View>
      {feedback === "applied" ? (
        <Notice icon="checkmark-circle-outline">{t("demoAccess.appliedNotice")}</Notice>
      ) : null}
      {feedback === "cleared" ? (
        <Notice icon="information-circle-outline">{t("demoAccess.clearedNotice")}</Notice>
      ) : null}
    </View>
  );

  if (variant === "banner") {
    return (
      <View
        style={[
          styles.bannerWrap,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.warningBorder,
            borderBottomWidth: borderWidth.thin,
          },
        ]}
      >
        <View style={styles.bannerInner}>
          <View style={styles.bannerHeader}>
            <View style={styles.bannerTitleRow}>
              <Ionicons name="lock-closed-outline" size={18} color={colors.warningText} />
              <Text style={[styles.bannerTitle, { color: colors.text }]}>
                {t("demoAccess.bannerTitle")}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("demoAccess.dismissLabel")}
              hitSlop={8}
              onPress={dismissPrompt}
              style={webPointer}
            >
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {t("demoAccess.bannerBody")}
          </Text>
          {formContent}
        </View>
      </View>
    );
  }

  if (variant === "compact") {
    return (
      <View
        style={[
          styles.compactWrap,
          {
            backgroundColor: colors.surfaceAlt,
            borderColor: colors.warningBorder,
            borderWidth: borderWidth.thin,
            borderRadius: radius.md,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <Text style={[styles.compactTitle, { color: colors.text }]}>
            {t("demoAccess.title")}
          </Text>
          <Badge
            label={hasCode ? t("demoAccess.statusActive") : t("demoAccess.statusNotSet")}
            tone={hasCode ? "good" : "neutral"}
          />
        </View>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {t("demoAccess.sessionOnlyNote")}
        </Text>
        {formContent}
      </View>
    );
  }

  return (
    <Card>
      <View style={styles.cardBody}>
        <View style={styles.headerRow}>
          <View style={styles.titleRow}>
            <Ionicons name="key-outline" size={18} color={colors.primary} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              {t("demoAccess.title")}
            </Text>
          </View>
          <Badge
            label={hasCode ? t("demoAccess.statusActive") : t("demoAccess.statusNotSet")}
            tone={hasCode ? "good" : "neutral"}
          />
        </View>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {t("demoAccess.subtitle")}
        </Text>
        <Notice icon="shield-checkmark-outline">{t("demoAccess.sessionOnlyNote")}</Notice>
        {formContent}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  cardBody: {
    padding: 16,
    gap: 10,
  },
  compactWrap: {
    padding: 12,
    gap: 8,
  },
  bannerWrap: {
    width: "100%",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  bannerInner: {
    width: "100%",
    maxWidth: 1200,
    alignSelf: "center",
    gap: 8,
  },
  bannerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  bannerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  bannerTitle: {
    fontSize: 14,
    fontWeight: "700",
    flexShrink: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    flexWrap: "wrap",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  compactTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  form: {
    gap: 8,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  actionBtn: {
    minWidth: 140,
    flexGrow: 1,
  },
});
