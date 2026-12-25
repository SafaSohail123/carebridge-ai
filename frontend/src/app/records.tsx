import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import CBButton from "../components/CBButton";
import { MedicineScheduleCard } from "../components/MedicineScheduleCard";
import {
  Badge,
  Card,
  FadeInView,
  Notice,
  Page,
  PageTitle,
  SectionHeading,
  Segmented,
} from "../components/ui";
import {
  getAllConfirmedPrescriptions,
  subscribeConfirmedPrescriptions,
  type ConfirmedPrescriptionRecord,
} from "../state/prescriptionSession";
import { Text, useAppTheme } from "../theme";

type RecordFilter = "all" | "prescriptions" | "labs" | "visits";

export default function HealthRecordsScreen() {
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();

  const [filter, setFilter] = useState<RecordFilter>("all");
  const [sessionRx, setSessionRx] = useState<ConfirmedPrescriptionRecord[]>(() =>
    getAllConfirmedPrescriptions()
  );

  useEffect(() => {
    return subscribeConfirmedPrescriptions(() => {
      setSessionRx(getAllConfirmedPrescriptions());
    });
  }, []);

  const showRx = filter === "all" || filter === "prescriptions";
  const hasVisibleRx = showRx && sessionRx.length > 0;

  return (
    <Page>
      <FadeInView style={{ gap: 20 }}>
        <PageTitle
          title={t("recordsPage.title")}
          subtitle={t("recordsPage.subtitle")}
        />

        <Notice icon="shield-checkmark-outline">
          {t("recordsPage.backendNotice")}
        </Notice>

        <Segmented
          label={t("recordsPage.title")}
          value={filter}
          onChange={(v) => setFilter(v as RecordFilter)}
          options={[
            { value: "all", label: t("recordsPage.filterAll") },
            { value: "prescriptions", label: t("recordsPage.filterPrescriptions") },
            { value: "labs", label: t("recordsPage.filterLabs") },
            { value: "visits", label: t("recordsPage.filterVisits") },
          ]}
        />

        {hasVisibleRx ? (
          <View style={styles.section}>
            <View style={styles.headingRow}>
              <SectionHeading
                title={t("recordsPage.sessionRxHeading", { count: sessionRx.length })}
              />
              <Badge label={t("recordsPage.sessionBadge")} tone="info" />
            </View>
            <View style={{ gap: 12 }}>
              {sessionRx.map((rec) => (
                <Card key={`${rec.medicineName}-${rec.confirmedAt}`}>
                  <View style={styles.rxBody}>
                    <Text style={[styles.rxName, { color: colors.text }]}>
                      {rec.medicineName}
                      {rec.strength ? ` · ${rec.strength}` : ""}
                    </Text>
                    <MedicineScheduleCard record={rec} />
                  </View>
                </Card>
              ))}
            </View>
            <Text style={[styles.note, { color: colors.textSecondary }]}>
              {t("recordsPage.noStorageNote")}
            </Text>
          </View>
        ) : (
          <Card>
            <View style={styles.emptyWrap}>
              <View
                style={[styles.emptyIcon, { backgroundColor: colors.primaryLight }]}
              >
                <Ionicons name="document-text-outline" size={28} color={colors.primary} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {t("recordsPage.emptyTitle")}
              </Text>
              <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>
                {t("recordsPage.emptyDesc")}
              </Text>
              <View style={styles.ctaRow}>
                <CBButton
                  title={t("recordsPage.scanRxBtn")}
                  icon="scan-outline"
                  onPress={() => router.push("/pharmacist?mode=with" as never)}
                />
                <CBButton
                  title={t("recordsPage.askPharmacistBtn")}
                  variant="outline"
                  icon="chatbubbles-outline"
                  onPress={() => router.push("/pharmacist" as never)}
                />
                <CBButton
                  title={t("recordsPage.findHospitalsBtn")}
                  variant="outline"
                  icon="business-outline"
                  onPress={() => router.push("/hospitals" as never)}
                />
              </View>
            </View>
          </Card>
        )}
      </FadeInView>
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    flexWrap: "wrap",
  },
  rxBody: { padding: 14, gap: 6 },
  rxName: { fontSize: 16, fontWeight: "700" },
  note: { fontSize: 12.5, lineHeight: 18 },
  emptyWrap: { padding: 28, alignItems: "center", gap: 10 },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  emptyDesc: { fontSize: 14, lineHeight: 21, textAlign: "center", maxWidth: 460 },
  ctaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 10,
    marginTop: 8,
  },
});
