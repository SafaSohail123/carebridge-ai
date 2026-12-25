import React, { useMemo } from "react";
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
import { usePreferences } from "../preferences/PreferencesProvider";
import { Text, useAppTheme } from "../theme";

export default function NotificationsScreen() {
  const { colors } = useAppTheme();
  const { notifications, chevronIcon } = usePreferences();
  const { t } = useTranslation();
  const router = useRouter();

  const { enabled, total } = useMemo(() => {
    const vals = Object.values(notifications);
    return {
      enabled: vals.filter(Boolean).length,
      total: vals.length,
    };
  }, [notifications]);

  return (
    <Page>
      <FadeInView style={{ gap: 20 }}>
        <PageTitle
          title={t("notificationsPage.title")}
          subtitle={t("notificationsPage.subtitle")}
        />

        <Notice icon="notifications-off-outline">
          {t("notificationsPage.deliveryNotice")}
        </Notice>

        <Card>
          <View style={styles.emptyWrap}>
            <View
              style={[styles.emptyIcon, { backgroundColor: colors.primaryLight }]}
            >
              <Ionicons
                name="notifications-outline"
                size={28}
                color={colors.primary}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {t("notificationsPage.emptyTitle")}
            </Text>
            <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>
              {t("notificationsPage.emptyDesc")}
            </Text>
            <CBButton
              title={t("notificationsPage.managePrefsBtn")}
              icon="settings-outline"
              onPress={() =>
                router.navigate("/settings?section=notifications" as never)
              }
            />
          </View>
        </Card>

        <View style={styles.section}>
          <SectionHeading title={t("notificationsPage.prefsSummaryTitle")} />
          <Card>
            <Row
              icon="options-outline"
              title={t("notificationsPage.prefsEnabledCount", { enabled, total })}
              onPress={() =>
                router.navigate("/settings?section=notifications" as never)
              }
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
            />
            <Row
              icon="alarm-outline"
              title={t("notificationsPage.remindersShortcut")}
              onPress={() => router.push("/reminders" as never)}
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
            />
            <Row
              icon="calendar-outline"
              title={t("notificationsPage.appointmentsShortcut")}
              onPress={() => router.push("/appointments" as never)}
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
              last
            />
          </Card>
        </View>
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
});
