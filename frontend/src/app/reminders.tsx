import React, { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Switch, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import CBButton from "../components/CBButton";
import CBInput from "../components/CBInput";
import { MedicineScheduleCard } from "../components/MedicineScheduleCard";
import {
  Badge,
  Card,
  FadeInView,
  Notice,
  Page,
  PageTitle,
  Row,
  SectionHeading,
} from "../components/ui";
import { usePreferences } from "../preferences/PreferencesProvider";
import {
  getAllConfirmedPrescriptions,
  subscribeConfirmedPrescriptions,
  type ConfirmedPrescriptionRecord,
} from "../state/prescriptionSession";
import { Text, borderWidth, radius, useAppTheme } from "../theme";

type TimeSlot = "morning" | "afternoon" | "evening" | "night";

type ReminderDraft = {
  id: string;
  medicineName: string;
  slot: TimeSlot;
  note: string;
  enabled: boolean;
};

const SLOT_LABEL_KEYS: Record<TimeSlot, string> = {
  morning: "remindersPage.slots.morning",
  afternoon: "remindersPage.slots.afternoon",
  evening: "remindersPage.slots.evening",
  night: "remindersPage.slots.night",
};

const SLOTS: TimeSlot[] = ["morning", "afternoon", "evening", "night"];

export default function MedicineRemindersScreen() {
  const { colors } = useAppTheme();
  const { chevronIcon } = usePreferences();
  const { t } = useTranslation();
  const router = useRouter();
  const webPointer = Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  const [sessionRx, setSessionRx] = useState<ConfirmedPrescriptionRecord[]>(() =>
    getAllConfirmedPrescriptions()
  );
  const [items, setItems] = useState<ReminderDraft[]>([]);
  const [medName, setMedName] = useState("");
  const [slot, setSlot] = useState<TimeSlot>("morning");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    return subscribeConfirmedPrescriptions(() => {
      setSessionRx(getAllConfirmedPrescriptions());
    });
  }, []);

  const handleAdd = () => {
    if (medName.trim().length < 2) {
      setError(t("remindersPage.validationRequired"));
      return;
    }
    setError("");
    setItems((prev) => [
      {
        id: `rem-${Date.now()}`,
        medicineName: medName.trim(),
        slot,
        note: note.trim(),
        enabled: true,
      },
      ...prev,
    ]);
    setMedName("");
    setNote("");
  };

  return (
    <Page>
      <FadeInView style={{ gap: 20 }}>
        <PageTitle
          title={t("remindersPage.title")}
          subtitle={t("remindersPage.subtitle")}
        />

        <Notice icon="notifications-off-outline">
          {t("remindersPage.backendNotice")}
        </Notice>

        <Text style={[styles.warnText, { color: colors.textSecondary }]}>
          {t("remindersPage.deliveryWarning")}
        </Text>

        {/* Session Confirmed Prescriptions */}
        {sessionRx.length > 0 && (
          <View style={styles.section}>
            <SectionHeading title={t("remindersPage.sessionRxHeading")} />
            {sessionRx.map((rec) => (
              <MedicineScheduleCard
                key={`${rec.medicineName}-${rec.confirmedAt}`}
                record={rec}
              />
            ))}
          </View>
        )}

        {/* Interactive Session-Only Reminder Planner */}
        <View style={styles.section}>
          <SectionHeading title={t("remindersPage.plannerHeading")} />
          <Card>
            <View style={styles.formBody}>
              <CBInput
                label={t("remindersPage.medNameLabel")}
                placeholder={t("remindersPage.medNamePlaceholder")}
                value={medName}
                onChangeText={(v) => {
                  setMedName(v);
                  if (error) setError("");
                }}
                error={error || undefined}
              />

              <View style={{ gap: 8 }}>
                <Text style={[styles.fieldLabel, { color: colors.text }]}>
                  {t("remindersPage.slotLabel")}
                </Text>
                <View style={styles.slotWrap}>
                  {SLOTS.map((s) => {
                    const active = slot === s;
                    return (
                      <Pressable
                        key={s}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                        onPress={() => setSlot(s)}
                        style={[
                          styles.slotBtn,
                          {
                            borderColor: active ? colors.primary : colors.border,
                            backgroundColor: active ? colors.primaryLight : colors.surfaceAlt,
                          },
                          webPointer,
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 13.5,
                            fontWeight: active ? "700" : "500",
                            color: active ? colors.primary : colors.text,
                          }}
                        >
                          {t(SLOT_LABEL_KEYS[s])}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <CBInput
                label={t("remindersPage.noteLabel")}
                placeholder={t("remindersPage.notePlaceholder")}
                value={note}
                onChangeText={setNote}
              />

              <CBButton
                title={t("remindersPage.addReminderBtn")}
                icon="alarm-outline"
                onPress={handleAdd}
              />
            </View>
          </Card>
        </View>

        {/* Reminder Checklist / Empty State */}
        <View style={styles.section}>
          <SectionHeading
            title={t("remindersPage.listHeading", { count: items.length })}
          />
          {items.length === 0 ? (
            <Card>
              <View style={styles.emptyWrap}>
                <View
                  style={[styles.emptyIcon, { backgroundColor: colors.primaryLight }]}
                >
                  <Ionicons name="alarm-outline" size={28} color={colors.primary} />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.text }]}>
                  {t("remindersPage.emptyTitle")}
                </Text>
                <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>
                  {t("remindersPage.emptyDesc")}
                </Text>
              </View>
            </Card>
          ) : (
            <View style={{ gap: 10 }}>
              {items.map((item) => (
                <Card key={item.id}>
                  <View style={styles.remRow}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <View style={styles.remTitleRow}>
                        <Text style={[styles.remName, { color: colors.text }]}>
                          {item.medicineName}
                        </Text>
                        <Badge
                          label={t(SLOT_LABEL_KEYS[item.slot])}
                          tone={item.enabled ? "good" : "neutral"}
                        />
                      </View>
                      {item.note ? (
                        <Text style={[styles.remNote, { color: colors.textSecondary }]}>
                          {item.note}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.remControls}>
                      <Switch
                        accessibilityLabel={item.medicineName}
                        value={item.enabled}
                        onValueChange={(v) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.id === item.id ? { ...x, enabled: v } : x
                            )
                          )
                        }
                        trackColor={{ false: colors.border, true: colors.primary }}
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("remindersPage.removeBtn")}
                        onPress={() =>
                          setItems((prev) => prev.filter((x) => x.id !== item.id))
                        }
                        style={[styles.iconRemove, { borderColor: colors.border }, webPointer]}
                      >
                        <Ionicons name="trash-outline" size={16} color={colors.error} />
                      </Pressable>
                    </View>
                  </View>
                </Card>
              ))}
            </View>
          )}
        </View>

        <Card>
          <Row
            icon="settings-outline"
            title={t("remindersPage.notifPrefsBtn")}
            onPress={() => router.navigate("/settings?section=notifications" as never)}
            right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
            last
          />
        </Card>
      </FadeInView>
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  warnText: { fontSize: 13.5, lineHeight: 20 },
  formBody: { padding: 16, gap: 14 },
  fieldLabel: { fontSize: 14, fontWeight: "600" },
  slotWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  slotBtn: {
    paddingHorizontal: 14,
    minHeight: 38,
    borderRadius: radius.full,
    borderWidth: borderWidth.thin,
    justifyContent: "center",
  },
  emptyWrap: { padding: 28, alignItems: "center", gap: 8 },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  emptyDesc: { fontSize: 14, lineHeight: 21, textAlign: "center", maxWidth: 440 },
  remRow: {
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  remTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  remName: { fontSize: 15, fontWeight: "700" },
  remNote: { fontSize: 13 },
  remControls: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconRemove: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    borderWidth: borderWidth.thin,
    alignItems: "center",
    justifyContent: "center",
  },
});
