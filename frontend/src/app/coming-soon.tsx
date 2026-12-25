import React from "react";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import CBButton from "../components/CBButton";
import { Badge, Card, Page } from "../components/ui";
import { Text, useAppTheme } from "../theme";

const FEATURES: Record<
  string,
  { titleKey: string; aboutKey: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  family: {
    titleKey: "comingSoon.features.familyTitle",
    aboutKey: "comingSoon.features.familyAbout",
    icon: "people-outline",
  },
  appointments: {
    titleKey: "comingSoon.features.appointmentsTitle",
    aboutKey: "comingSoon.features.appointmentsAbout",
    icon: "calendar-outline",
  },
  reminders: {
    titleKey: "comingSoon.features.remindersTitle",
    aboutKey: "comingSoon.features.remindersAbout",
    icon: "alarm-outline",
  },
  budget: {
    titleKey: "comingSoon.features.budgetTitle",
    aboutKey: "comingSoon.features.budgetAbout",
    icon: "wallet-outline",
  },
  records: {
    titleKey: "comingSoon.features.recordsTitle",
    aboutKey: "comingSoon.features.recordsAbout",
    icon: "document-text-outline",
  },
  doctors: {
    titleKey: "comingSoon.features.doctorsTitle",
    aboutKey: "comingSoon.features.doctorsAbout",
    icon: "person-outline",
  },
  hospitals: {
    titleKey: "comingSoon.features.hospitalsTitle",
    aboutKey: "comingSoon.features.hospitalsAbout",
    icon: "business-outline",
  },
  pharmacy: {
    titleKey: "comingSoon.features.pharmacyTitle",
    aboutKey: "comingSoon.features.pharmacyAbout",
    icon: "storefront-outline",
  },
};

export default function ComingSoonScreen() {
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const { feature } = useLocalSearchParams<{ feature?: string }>();
  const info = FEATURES[String(feature)] ?? {
    titleKey: "comingSoon.defaultTitle",
    aboutKey: "comingSoon.defaultAbout",
    icon: "construct-outline" as const,
  };

  return (
    <Page width={520}>
      <Card>
        <View style={{ padding: 28, alignItems: "center", gap: 12 }}>
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 32,
              backgroundColor: colors.primaryLight,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name={info.icon} size={30} color={colors.primary} />
          </View>
          <Text
            accessibilityRole="header"
            style={{ fontSize: 22, fontWeight: "700", color: colors.text, textAlign: "center" }}
          >
            {t(info.titleKey)}
          </Text>
          <Badge label={t("comingSoon.notAvailableBadge")} tone="info" />
          <Text
            style={{
              fontSize: 15,
              lineHeight: 22,
              color: colors.textSecondary,
              textAlign: "center",
            }}
          >
            {t(info.aboutKey)} {t("comingSoon.backendExplanation")}
          </Text>
        </View>
      </Card>
      <CBButton
        title={router.canGoBack() ? t("comingSoon.goBack") : t("comingSoon.backToDashboard")}
        onPress={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.navigate("/dashboard");
          }
        }}
      />
    </Page>
  );
}
