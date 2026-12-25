import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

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

export default function AboutScreen() {
  const { colors } = useAppTheme();
  const { chevronIcon } = usePreferences();
  const { t } = useTranslation();
  const router = useRouter();

  const version = Constants.expoConfig?.version ?? "1.0.0";
  const platformLabel =
    Platform.OS === "web"
      ? t("common.web")
      : Platform.OS === "ios"
      ? t("common.ios")
      : t("common.android");

  const available = [
    t("aboutPage.availableItems.a1"),
    t("aboutPage.availableItems.a2"),
    t("aboutPage.availableItems.a3"),
    t("aboutPage.availableItems.a4"),
    t("aboutPage.availableItems.a5"),
    t("aboutPage.availableItems.a6"),
  ];

  return (
    <Page>
      <FadeInView style={{ gap: 20 }}>
        <PageTitle
          title={t("aboutPage.title")}
          subtitle={t("aboutPage.subtitle")}
        />

        <View style={styles.section}>
          <SectionHeading title={t("aboutPage.missionHeading")} />
          <Card>
            <View style={styles.body}>
              <Text style={[styles.text, { color: colors.text }]}>
                {t("aboutPage.missionBody")}
              </Text>
            </View>
          </Card>
        </View>

        <View style={styles.section}>
          <SectionHeading title={t("aboutPage.availableHeading")} />
          <Card>
            {available.map((item, idx) => (
              <Row
                key={idx}
                icon="checkmark-circle-outline"
                title={item}
                last={idx === available.length - 1}
              />
            ))}
          </Card>
        </View>

        <View style={styles.section}>
          <SectionHeading title={t("aboutPage.safetyHeading")} />
          <Notice icon="shield-checkmark-outline">
            {t("aboutPage.safetyBody")}
          </Notice>
        </View>

        <View style={styles.section}>
          <SectionHeading title={t("aboutPage.techHeading")} />
          <Card>
            <Row
              icon="information-circle-outline"
              title={t("aboutPage.versionLabel")}
              right={<Text style={{ fontSize: 14, color: colors.textSecondary }}>{version}</Text>}
            />
            <Row
              icon="phone-portrait-outline"
              title={t("aboutPage.platformLabel")}
              right={<Text style={{ fontSize: 14, color: colors.textSecondary }}>{platformLabel}</Text>}
            />
            <Row
              icon="language-outline"
              title={t("aboutPage.languagesLabel")}
              right={
                <Text style={{ fontSize: 14, color: colors.textSecondary }}>
                  {t("aboutPage.languagesValue")}
                </Text>
              }
              last
            />
          </Card>
        </View>

        <View style={styles.section}>
          <SectionHeading title={t("aboutPage.linksHeading")} />
          <Card>
            <Row
              icon="shield-checkmark-outline"
              title={t("menu.privacyPolicy")}
              onPress={() => router.push("/privacy" as never)}
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
            />
            <Row
              icon="document-text-outline"
              title={t("menu.termsOfUse")}
              onPress={() => router.push("/terms" as never)}
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
            />
            <Row
              icon="help-buoy-outline"
              title={t("menu.help")}
              onPress={() => router.push("/help" as never)}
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
  body: { padding: 16 },
  text: { fontSize: 14.5, lineHeight: 22 },
});
