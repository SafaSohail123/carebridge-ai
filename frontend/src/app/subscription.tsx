import React from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import CBButton from "../components/CBButton";
import {
  Badge,
  Card,
  FadeInView,
  Notice,
  Page,
  PageTitle,
} from "../components/ui";
import { Text, borderWidth, useAppTheme } from "../theme";

export default function SubscriptionScreen() {
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();

  const freeFeatures = [
    t("subscriptionPage.freeFeatures.f1"),
    t("subscriptionPage.freeFeatures.f2"),
    t("subscriptionPage.freeFeatures.f3"),
    t("subscriptionPage.freeFeatures.f4"),
    t("subscriptionPage.freeFeatures.f5"),
  ];

  const plusFeatures = [
    t("subscriptionPage.plusFeatures.p1"),
    t("subscriptionPage.plusFeatures.p2"),
    t("subscriptionPage.plusFeatures.p3"),
    t("subscriptionPage.plusFeatures.p4"),
  ];

  return (
    <Page>
      <FadeInView style={{ gap: 20 }}>
        <PageTitle
          title={t("subscriptionPage.title")}
          subtitle={t("subscriptionPage.subtitle")}
        />

        <Notice icon="card-outline">
          {t("subscriptionPage.billingNotice")}
        </Notice>

        {/* CareBridge Free */}
        <Card style={{ borderColor: colors.primary, borderWidth: borderWidth.medium }}>
          <View style={styles.planBody}>
            <View style={styles.planHeader}>
              <Text style={[styles.planTitle, { color: colors.text }]}>
                {t("subscriptionPage.freeTitle")}
              </Text>
              <Badge label={t("subscriptionPage.freeBadge")} tone="good" />
            </View>
            <Text style={[styles.planDesc, { color: colors.textSecondary }]}>
              {t("subscriptionPage.freeDesc")}
            </Text>
            <View style={styles.featureList}>
              {freeFeatures.map((feat, idx) => (
                <View key={idx} style={styles.featRow}>
                  <Ionicons
                    name="checkmark-circle"
                    size={18}
                    color={colors.primary}
                  />
                  <Text style={[styles.featText, { color: colors.text }]}>
                    {feat}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </Card>

        {/* CareBridge Plus */}
        <Card>
          <View style={styles.planBody}>
            <View style={styles.planHeader}>
              <Text style={[styles.planTitle, { color: colors.text }]}>
                {t("subscriptionPage.plusTitle")}
              </Text>
              <Badge label={t("subscriptionPage.plusBadge")} tone="info" />
            </View>
            <Text style={[styles.pricingTbd, { color: colors.textSecondary }]}>
              {t("subscriptionPage.pricingTbd")}
            </Text>
            <Text style={[styles.planDesc, { color: colors.textSecondary }]}>
              {t("subscriptionPage.plusDesc")}
            </Text>
            <View style={styles.featureList}>
              {plusFeatures.map((feat, idx) => (
                <View key={idx} style={styles.featRow}>
                  <Ionicons
                    name="time-outline"
                    size={18}
                    color={colors.textSecondary}
                  />
                  <Text style={[styles.featText, { color: colors.textSecondary }]}>
                    {feat}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </Card>

        <CBButton
          title={t("subscriptionPage.backToSettingsBtn")}
          variant="outline"
          icon="settings-outline"
          onPress={() => router.navigate("/settings" as never)}
        />
      </FadeInView>
    </Page>
  );
}

const styles = StyleSheet.create({
  planBody: { padding: 20, gap: 12 },
  planHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    flexWrap: "wrap",
  },
  planTitle: { fontSize: 20, fontWeight: "800" },
  pricingTbd: { fontSize: 13.5, fontWeight: "600" },
  planDesc: { fontSize: 14.5, lineHeight: 22 },
  featureList: { gap: 10, marginTop: 4 },
  featRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  featText: { flex: 1, fontSize: 14.5, lineHeight: 21 },
});
