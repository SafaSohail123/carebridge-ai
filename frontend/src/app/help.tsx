import React, { useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import CBButton from "../components/CBButton";
import CBInput from "../components/CBInput";
import DemoAccessPanel from "../components/DemoAccessPanel";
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
import {
  askNonClinicalAssistant,
  isAuthRequiredError,
  type NonClinicalAssistantResponse,
} from "../services/api";
import { useDemoAccessSession } from "../state/demoAccessSession";
import { Text, borderWidth, useAppTheme } from "../theme";

const FAQ_KEYS = [
  { q: "settings.faqs.q1", a: "settings.faqs.a1" },
  { q: "settings.faqs.q2", a: "settings.faqs.a2" },
  { q: "settings.faqs.q3", a: "settings.faqs.a3" },
  { q: "settings.faqs.q4", a: "settings.faqs.a4" },
  { q: "settings.faqs.q5", a: "settings.faqs.a5" },
] as const;

export default function HelpSupportScreen() {
  const { colors } = useAppTheme();
  const { chevronIcon } = usePreferences();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { authRequired } = useDemoAccessSession();
  const webPointer = Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  const [query, setQuery] = useState("");
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [topic, setTopic] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submittedNotice, setSubmittedNotice] = useState(false);

  const [guideQuestion, setGuideQuestion] = useState("");
  const [guideLoading, setGuideLoading] = useState(false);
  const [guideError, setGuideError] = useState("");
  const [guideResult, setGuideResult] = useState<NonClinicalAssistantResponse | null>(null);

  const handleAskGuide = async (overrideQuestion?: string) => {
    const q = (overrideQuestion ?? guideQuestion).trim();
    if (q.length < 2) {
      setGuideError(t("helpPage.assistantPlaceholder"));
      return;
    }
    if (overrideQuestion) setGuideQuestion(overrideQuestion);
    setGuideLoading(true);
    setGuideError("");
    setGuideResult(null);
    try {
      const lang = i18n.language === "ur" ? "ur" : "en";
      const res = await askNonClinicalAssistant(q, lang);
      setGuideResult(res);
    } catch (err) {
      setGuideError(
        isAuthRequiredError(err)
          ? t("demoAccess.authRequiredError")
          : t("helpPage.assistantErrorNotice")
      );
    } finally {
      setGuideLoading(false);
    }
  };

  const filteredFaqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FAQ_KEYS.map((item, i) => ({ ...item, i }));
    return FAQ_KEYS.map((item, i) => ({ ...item, i })).filter(
      (item) =>
        t(item.q).toLowerCase().includes(q) ||
        t(item.a).toLowerCase().includes(q)
    );
  }, [query, t]);

  const handleFeedback = () => {
    if (topic.trim().length < 2 || message.trim().length < 5) {
      setError(t("helpPage.validationError"));
      setSubmittedNotice(false);
      return;
    }
    setError("");
    setSubmittedNotice(true);
  };

  return (
    <Page>
      <FadeInView style={{ gap: 20 }}>
        <PageTitle
          title={t("helpPage.title")}
          subtitle={t("helpPage.subtitle")}
        />

        {/* Emergency Notice */}
        <Card style={{ borderColor: colors.error, borderWidth: borderWidth.thin }}>
          <View style={styles.emergencyBody}>
            <View style={styles.emergencyHeader}>
              <Ionicons name="alert-circle" size={22} color={colors.error} />
              <Text style={[styles.emergencyTitle, { color: colors.error }]}>
                {t("helpPage.emergencyTitle")}
              </Text>
            </View>
            <Text style={[styles.bodyText, { color: colors.text }]}>
              {t("helpPage.emergencyBody")}
            </Text>
            <CBButton
              title={t("helpPage.emergencyHospitalsBtn")}
              variant="outline"
              icon="business-outline"
              onPress={() => router.push("/hospitals" as never)}
            />
          </View>
        </Card>

        {/* Optional Non-Clinical Gemini Guide */}
        <View style={styles.section}>
          <SectionHeading title={t("helpPage.assistantHeading")} />
          <Card>
            <View style={styles.formBody}>
              <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
                {t("helpPage.assistantDesc")}
              </Text>
              <Notice icon="shield-checkmark-outline">
                {t("helpPage.assistantPrivacyNotice")}
              </Notice>
              <View style={styles.quickRow}>
                {[
                  t("helpPage.assistantQuick1"),
                  t("helpPage.assistantQuick2"),
                  t("helpPage.assistantQuick3"),
                ].map((prompt) => (
                  <Pressable
                    key={prompt}
                    accessibilityRole="button"
                    onPress={() => handleAskGuide(prompt)}
                    style={({ pressed }) => [
                      styles.quickBtn,
                      {
                        borderColor: colors.border,
                        backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
                      },
                      webPointer,
                    ]}
                  >
                    <Text style={[styles.quickBtnText, { color: colors.text }]}>
                      {prompt}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <CBInput
                label={t("helpPage.assistantLabel")}
                icon="sparkles-outline"
                placeholder={t("helpPage.assistantPlaceholder")}
                value={guideQuestion}
                onChangeText={(v) => {
                  setGuideQuestion(v);
                  if (guideError) setGuideError("");
                }}
                error={guideError || undefined}
              />
              <CBButton
                title={guideLoading ? t("helpPage.assistantLoading") : t("helpPage.assistantAskBtn")}
                icon="sparkles-outline"
                disabled={guideLoading}
                onPress={() => handleAskGuide()}
              />
              {authRequired ? <DemoAccessPanel variant="compact" /> : null}
              {guideResult && (
                <View
                  style={[
                    styles.guideResultBox,
                    {
                      borderColor:
                        guideResult.status === "blocked_clinical_boundary"
                          ? colors.warning
                          : colors.border,
                      backgroundColor: colors.surfaceAlt,
                    },
                  ]}
                >
                  <Text style={[styles.bodyText, { color: colors.text }]}>
                    {guideResult.answer}
                  </Text>
                  {guideResult.status === "blocked_clinical_boundary" && (
                    <CBButton
                      title={t("helpPage.assistantBlockedCta")}
                      variant="outline"
                      icon="chatbubbles-outline"
                      onPress={() => router.push("/pharmacist" as never)}
                    />
                  )}
                </View>
              )}
            </View>
          </Card>
        </View>

        {/* Searchable FAQ */}
        <View style={styles.section}>
          <SectionHeading title={t("helpPage.faqHeading")} />
          <CBInput
            label={t("helpPage.searchPlaceholder")}
            icon="search-outline"
            placeholder={t("helpPage.searchPlaceholder")}
            value={query}
            onChangeText={setQuery}
          />
          <Card>
            {filteredFaqs.length === 0 ? (
              <Text style={[styles.emptyFaq, { color: colors.textSecondary }]}>
                {t("helpPage.noFaqMatch")}
              </Text>
            ) : (
              filteredFaqs.map((faq, idx) => {
                const isOpen = openIdx === faq.i;
                return (
                  <View
                    key={faq.q}
                    style={
                      idx > 0
                        ? {
                            borderTopWidth: borderWidth.thin,
                            borderTopColor: colors.border,
                          }
                        : undefined
                    }
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isOpen }}
                      onPress={() => setOpenIdx(isOpen ? null : faq.i)}
                      style={({ pressed }) => [
                        styles.faqRow,
                        {
                          backgroundColor: pressed
                            ? colors.surfaceAlt
                            : "transparent",
                        },
                        webPointer,
                      ]}
                    >
                      <Text
                        style={[styles.faqQ, { color: colors.text }]}
                      >
                        {t(faq.q)}
                      </Text>
                      <Ionicons
                        name={isOpen ? "chevron-up" : "chevron-down"}
                        size={18}
                        color={colors.textSecondary}
                      />
                    </Pressable>
                    {isOpen ? (
                      <Text
                        style={[styles.faqA, { color: colors.textSecondary }]}
                      >
                        {t(faq.a)}
                      </Text>
                    ) : null}
                  </View>
                );
              })
            )}
          </Card>
        </View>

        {/* Quick Links */}
        <View style={styles.section}>
          <SectionHeading title={t("helpPage.quickLinksHeading")} />
          <Card>
            <Row
              icon="chatbubbles-outline"
              title={t("nav.pharmacist")}
              onPress={() => router.push("/pharmacist" as never)}
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
            />
            <Row
              icon="medkit-outline"
              title={t("nav.medicines")}
              onPress={() => router.push("/medicines" as never)}
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
            />
            <Row
              icon="information-circle-outline"
              title={t("menu.about")}
              onPress={() => router.push("/about" as never)}
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
            />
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
              last
            />
          </Card>
        </View>

        {/* Contact & Feedback (honest local validation only) */}
        <View style={styles.section}>
          <SectionHeading title={t("helpPage.contactHeading")} />
          <Card>
            <View style={styles.formBody}>
              <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
                {t("helpPage.contactDesc")}
              </Text>
              <CBInput
                label={t("helpPage.topicLabel")}
                placeholder={t("helpPage.topicPlaceholder")}
                value={topic}
                onChangeText={(v) => {
                  setTopic(v);
                  if (error) setError("");
                  if (submittedNotice) setSubmittedNotice(false);
                }}
              />
              <CBInput
                label={t("helpPage.messageLabel")}
                placeholder={t("helpPage.messagePlaceholder")}
                multiline
                value={message}
                onChangeText={(v) => {
                  setMessage(v);
                  if (error) setError("");
                  if (submittedNotice) setSubmittedNotice(false);
                }}
                error={error || undefined}
              />
              {submittedNotice && (
                <Notice icon="cloud-offline-outline">
                  {t("helpPage.backendSubmitNotice")}
                </Notice>
              )}
              <CBButton
                title={t("helpPage.submitBtn")}
                icon="send-outline"
                onPress={handleFeedback}
              />
            </View>
          </Card>
        </View>
      </FadeInView>
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  emergencyBody: { padding: 16, gap: 10 },
  emergencyHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  emergencyTitle: { fontSize: 16, fontWeight: "700" },
  bodyText: { fontSize: 14, lineHeight: 21 },
  emptyFaq: { padding: 18, fontSize: 14, textAlign: "center" },
  faqRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    minHeight: 52,
    paddingVertical: 12,
  },
  faqQ: { flex: 1, fontSize: 14.5, fontWeight: "600" },
  faqA: { paddingHorizontal: 16, paddingBottom: 14, fontSize: 14, lineHeight: 21 },
  formBody: { padding: 16, gap: 14 },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  quickBtn: {
    borderWidth: borderWidth.thin,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  quickBtnText: { fontSize: 13, fontWeight: "500" },
  guideResultBox: {
    borderWidth: borderWidth.thin,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
});
