import React from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import CBButton from "../components/CBButton";
import {
  Card,
  FadeInView,
  Notice,
  Page,
  PageTitle,
  Row,
  SectionHeading,
} from "../components/ui";
import { Text, useAppTheme } from "../theme";

export default function AppointmentsScreen() {
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();

  const checklist = [
    t("appointmentsPage.checklist.c1"),
    t("appointmentsPage.checklist.c2"),
    t("appointmentsPage.checklist.c3"),
    t("appointmentsPage.checklist.c4"),
  ];

  return (
    <Page>
      <FadeInView style={{ gap: 20 }}>
        <PageTitle
          title={t("appointmentsPage.title")}
          subtitle={t("appointmentsPage.subtitle")}
        />

        <Notice icon="information-circle-outline">
          {t("appointmentsPage.noDirectBookingNotice")}
        </Notice>

        <Card>
          <View style={styles.emptyWrap}>
            <View
              style={[styles.emptyIcon, { backgroundColor: colors.primaryLight }]}
            >
              <Ionicons name="calendar-outline" size={28} color={colors.primary} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {t("appointmentsPage.emptyTitle")}
            </Text>
            <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>
              {t("appointmentsPage.emptyDesc")}
            </Text>
            <View style={styles.ctaRow}>
              <CBButton
                title={t("appointmentsPage.findDoctorsBtn")}
                icon="person-outline"
                onPress={() => router.push("/doctors" as never)}
              />
              <CBButton
                title={t("appointmentsPage.findHospitalsBtn")}
                variant="outline"
                icon="business-outline"
                onPress={() => router.push("/hospitals" as never)}
              />
            </View>
          </View>
        </Card>

        <View style={styles.section}>
          <SectionHeading title={t("appointmentsPage.checklistTitle")} />
          <Card>
            {checklist.map((item, idx) => (
              <Row
                key={idx}
                icon="checkmark-circle-outline"
                title={item}
                last={idx === checklist.length - 1}
              />
            ))}
          </Card>
        </View>

        <Notice icon="cloud-offline-outline">
          {t("appointmentsPage.backendNotice")}
        </Notice>
      </FadeInView>
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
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
