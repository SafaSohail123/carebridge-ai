import React from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import CBButton from "../components/CBButton";
import {
  Badge,
  Card,
  FadeInView,
  Page,
  PageTitle,
} from "../components/ui";
import { Text, useAppTheme } from "../theme";

export default function PrivacyPolicyScreen() {
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();

  const sections = [
    {
      title: t("privacyPage.storedLocallyTitle"),
      body: t("privacyPage.storedLocallyBody"),
    },
    {
      title: t("privacyPage.neverStoredTitle"),
      body: t("privacyPage.neverStoredBody"),
    },
    {
      title: t("privacyPage.externalLinksTitle"),
      body: t("privacyPage.externalLinksBody"),
    },
    {
      title: t("privacyPage.futureBackendTitle"),
      body: t("privacyPage.futureBackendBody"),
    },
  ];

  return (
    <Page>
      <FadeInView style={{ gap: 20 }}>
        <PageTitle
          title={t("privacyPage.title")}
          subtitle={t("privacyPage.subtitle")}
        />

        <View style={{ alignSelf: "flex-start" }}>
          <Badge label={t("privacyPage.lastUpdated")} tone="info" />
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

        <CBButton
          title={t("privacyPage.managePrivacyBtn")}
          variant="outline"
          icon="settings-outline"
          onPress={() =>
            router.navigate("/settings?section=privacy" as never)
          }
        />
      </FadeInView>
    </Page>
  );
}

const styles = StyleSheet.create({
  body: { padding: 18, gap: 8 },
  heading: { fontSize: 16, fontWeight: "700" },
  text: { fontSize: 14.5, lineHeight: 22 },
});
