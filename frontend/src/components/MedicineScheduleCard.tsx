import React, { useMemo } from "react";
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { RADIUS } from "../constants/carebridge";
import { usePreferences } from "../preferences/PreferencesProvider";
import type { ConfirmedPrescriptionRecord } from "../state/prescriptionSession";
import {
  Text,
  useAppTheme,
  useColors,
  type ColorScheme,
  type ThemeColors,
} from "../theme";

type SlotKey = "morning" | "afternoon" | "evening" | "night" | "confirm";

function mapConfirmedTimingToSlots(record: ConfirmedPrescriptionRecord): SlotKey[] {
  const txt = (record.timing ?? "").toLowerCase();
  const slots: SlotKey[] = [];
  if (/(morning|breakfast|صبح)/.test(txt)) slots.push("morning");
  if (/(afternoon|lunch|دوپہر)/.test(txt)) slots.push("afternoon");
  if (/(evening|dinner|شام)/.test(txt)) slots.push("evening");
  if (/(night|bedtime|sleep|رات)/.test(txt)) slots.push("night");
  if (slots.length === 0) slots.push("confirm");
  return slots;
}

export function MedicineScheduleCard({
  record,
}: {
  record: ConfirmedPrescriptionRecord;
}) {
  const COLORS = useColors();
  const { scheme } = useAppTheme();
  const { isRtl } = usePreferences();
  const { t } = useTranslation();
  const router = useRouter();
  const reverseRow = Platform.OS !== "web" && isRtl;
  const styles = useMemo(
    () => createStyles(COLORS, scheme, isRtl, reverseRow),
    [COLORS, scheme, isRtl, reverseRow]
  );
  const webPointer =
    Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  const activeSlots = mapConfirmedTimingToSlots(record);
  const slotMeta: Record<
    SlotKey,
    { label: string; icon: keyof typeof Ionicons.glyphMap }
  > = {
    morning: { label: t("aiChat.schedule.morning"), icon: "sunny-outline" },
    afternoon: {
      label: t("aiChat.schedule.afternoon"),
      icon: "partly-sunny-outline",
    },
    evening: { label: t("aiChat.schedule.evening"), icon: "cloudy-night-outline" },
    night: { label: t("aiChat.schedule.night"), icon: "moon-outline" },
    confirm: {
      label: t("aiChat.schedule.confirmTiming"),
      icon: "time-outline",
    },
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Ionicons name="calendar-outline" size={18} color={COLORS.primary} />
        <Text style={styles.title}>{t("aiChat.schedule.title")}</Text>
      </View>

      <View style={styles.slotsList}>
        {activeSlots.map((slot) => (
          <View key={slot} style={styles.slotRow}>
            <View style={styles.slotIconBox}>
              <Ionicons
                name={slotMeta[slot].icon}
                size={16}
                color={COLORS.primary}
              />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.slotTitle}>{slotMeta[slot].label}</Text>
              <Text style={styles.slotDetail}>
                {[
                  record.medicineName,
                  record.strength,
                  record.dosage,
                  record.foodInstructions,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </View>
          </View>
        ))}
      </View>

      {(record.quantity || record.duration) && (
        <View style={styles.metaRow}>
          {record.quantity ? (
            <Text style={styles.metaText}>
              {t("pharmacist.rxFieldQuantity")}: {record.quantity}
            </Text>
          ) : null}
          {record.duration ? (
            <Text style={styles.metaText}>
              {t("pharmacist.rxFieldDuration")}: {record.duration}
            </Text>
          ) : null}
        </View>
      )}

      <Text style={styles.note}>{t("aiChat.schedule.sessionOnlyNote")}</Text>

      <Pressable
        accessibilityRole="button"
        style={[styles.reminderBtn, webPointer]}
        onPress={() => router.push("/coming-soon?feature=reminders" as never)}
      >
        <Ionicons name="alarm-outline" size={16} color={COLORS.primary} />
        <Text style={styles.reminderBtnText}>
          {t("aiChat.schedule.setReminderBtn")}
        </Text>
      </Pressable>
    </View>
  );
}

const createStyles = (
  COLORS: ThemeColors,
  _scheme: ColorScheme,
  isRtl: boolean,
  reverseRow: boolean
) =>
  StyleSheet.create({
    card: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      borderRadius: RADIUS.lg,
      padding: 14,
      gap: 10,
      marginTop: 6,
    },
    header: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 7,
    },
    title: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.primary,
    },
    slotsList: {
      gap: 8,
    },
    slotRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 10,
      padding: 10,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.surfaceAlt,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    slotIconBox: {
      width: 32,
      height: 32,
      borderRadius: RADIUS.sm,
      backgroundColor: COLORS.mintSurface,
      alignItems: "center",
      justifyContent: "center",
    },
    slotTitle: {
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    slotDetail: {
      fontSize: 12.5,
      color: COLORS.textSecondary,
      textAlign: isRtl ? "right" : "left",
    },
    metaRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      flexWrap: "wrap",
      gap: 12,
    },
    metaText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.text,
    },
    note: {
      fontSize: 11.5,
      color: COLORS.textSecondary,
      textAlign: isRtl ? "right" : "left",
    },
    reminderBtn: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: COLORS.primary,
      backgroundColor: COLORS.mintSurface,
    },
    reminderBtnText: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.primary,
    },
  });

export default MedicineScheduleCard;
