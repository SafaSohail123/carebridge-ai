import React from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  Badge,
  Card,
  FadeInView,
  Page,
  PageTitle,
  Row,
  SectionHeading,
} from "../components/ui";
import { usePreferences } from "../preferences/PreferencesProvider";
import { Text, useAppTheme } from "../theme";

export default function TermsOfUseScreen() {
  const { colors } = useAppTheme();
  const { chevronIcon } = usePreferences();
  const { t } = useTranslation();
  const router = useRouter();

  const sections = [
    {
      title: t("termsPage.educationalTitle"),
      body: t("termsPage.educationalBody"),
    },
    {
      title: t("termsPage.dataSourcesTitle"),
      body: t("termsPage.dataSourcesBody"),
    },
    {
      title: t("termsPage.triageNoticeTitle"),
      body: t("termsPage.triageNoticeBody"),
    },
    {
      title: t("termsPage.externalSitesTitle"),
      body: t("termsPage.externalSitesBody"),
    },
  ];

  return (
    <Page>
      <FadeInView style={{ gap: 20 }}>
        <PageTitle
          title={t("termsPage.title")}
          subtitle={t("termsPage.subtitle")}
        />

        <View style={{ alignSelf: "flex-start" }}>
          <Badge label={t("termsPage.lastUpdated")} tone="info" />
        </View>

        {sections.map((s) => (
          <Card key={s.title}>
            <View style={styles.body}>
              <Text style={[styles.heading, { color: colors.text }]}>
                {s.title}
              </Text>
              <Text style={[styles.text, { color: colors.textSecondary }]}>
                {s.body}
              </Text>
            </View>
          </Card>
        ))}

        <View style={styles.section}>
          <SectionHeading title={t("termsPage.relatedLinksTitle")} />
          <Card>
            <Row
              icon="shield-checkmark-outline"
              title={t("menu.privacyPolicy")}
              onPress={() => router.push("/privacy" as never)}
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
            />
            <Row
              icon="information-circle-outline"
              title={t("menu.about")}
              onPress={() => router.push("/about" as never)}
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
  body: { padding: 18, gap: 8 },
  heading: { fontSize: 16, fontWeight: "700" },
  text: { fontSize: 14.5, lineHeight: 22 },
});
