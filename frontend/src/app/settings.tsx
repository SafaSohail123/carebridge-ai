import React, { useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAccount } from "../account/useAccount";
import CBButton from "../components/CBButton";
import CBInput from "../components/CBInput";
import DemoAccessPanel from "../components/DemoAccessPanel";
import {
  Badge,
  Card,
  FadeInView,
  Notice,
  Page,
  PageTitle,
  Row,
  SectionHeading,
  Segmented,
} from "../components/ui";
import { AI_LANGUAGES, LANGUAGES } from "../i18n/languages";
import { usePreferences } from "../preferences/PreferencesProvider";
import { clearConsultation } from "../state/consultationBus";
import {
  Text,
  borderWidth,
  radius,
  useAppTheme,
  type FontScale,
  type ThemeMode,
} from "../theme";

const SECTIONS = [
  { id: "appearance", key: "settings.appearance" },
  { id: "accessibility", key: "settings.accessibility" },
  { id: "language", key: "settings.language" },
  { id: "notifications", key: "settings.notifications" },
  { id: "privacy", key: "settings.privacyOnly" },
  { id: "account", key: "settings.account" },
  { id: "ai", key: "settings.ai" },
  { id: "subscription", key: "settings.subscription" },
  { id: "support", key: "settings.support" },
] as const;

const FAQ_KEYS = [
  { q: "settings.faqs.q1", a: "settings.faqs.a1" },
  { q: "settings.faqs.q2", a: "settings.faqs.a2" },
  { q: "settings.faqs.q3", a: "settings.faqs.a3" },
  { q: "settings.faqs.q4", a: "settings.faqs.a4" },
  { q: "settings.faqs.q5", a: "settings.faqs.a5" },
] as const;

function Toggle({
  value,
  onValueChange,
  label,
}: {
  value: boolean;
  onValueChange: (v: boolean) => void;
  label: string;
}) {
  const { colors } = useAppTheme();
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      onValueChange={onValueChange}
      trackColor={{ false: colors.border, true: colors.primary }}
      thumbColor={Platform.OS === "android" ? colors.surface : undefined}
    />
  );
}

function Choice({
  label,
  hint,
  selected,
  disabled,
  onPress,
  last,
}: {
  label: string;
  hint?: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  last?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choiceRow,
        {
          backgroundColor: pressed && !disabled ? colors.surfaceAlt : "transparent",
          opacity: disabled ? 0.55 : 1,
          borderBottomWidth: last ? 0 : borderWidth.thin,
          borderBottomColor: colors.border,
        },
        Platform.OS === "web"
          ? ({ cursor: disabled ? "default" : "pointer" } as ViewStyle)
          : null,
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text
          style={{
            fontSize: 15,
            fontWeight: selected ? "600" : "500",
            color: colors.text,
          }}
        >
          {label}
        </Text>
        {hint ? (
          <Text style={{ fontSize: 12.5, color: colors.textSecondary, marginTop: 1 }}>
            {hint}
          </Text>
        ) : null}
      </View>
      <Ionicons
        name={selected ? "radio-button-on" : "radio-button-off"}
        size={22}
        color={selected ? colors.primary : colors.border}
      />
    </Pressable>
  );
}

export default function SettingsScreen() {
  const {
    colors,
    mode,
    setMode,
    fontScale,
    setFontScale,
    highContrast,
    setHighContrast,
    reducedMotion,
    setReducedMotion,
    resetAppearance,
  } = useAppTheme();
  const {
    language,
    setLanguage,
    aiLanguage,
    setAiLanguage,
    notifications,
    setNotification,
    privacy,
    setPrivacy,
    resetPreferences,
    chevronIcon,
  } = usePreferences();
  const { t } = useTranslation();
  const account = useAccount();
  const router = useRouter();
  const params = useLocalSearchParams<{ section?: string }>();

  const fontOptions: { value: FontScale; label: string }[] = [
    { value: "small", label: t("settings.fontSizes.small") },
    { value: "default", label: t("settings.fontSizes.default") },
    { value: "large", label: t("settings.fontSizes.large") },
    { value: "xlarge", label: t("settings.fontSizes.xlarge") },
  ];

  const themeOptions: { value: ThemeMode; label: string }[] = [
    { value: "system", label: t("theme.system") },
    { value: "light", label: t("theme.light") },
    { value: "dark", label: t("theme.dark") },
  ];

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const offsets = useRef<Record<string, number>>({});
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [prefsReset, setPrefsReset] = useState(false);

  const scrollTo = (id: string) => {
    const targetId = id === "general" ? "appearance" : id;
    const y = offsets.current[targetId];
    if (y !== undefined) {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: !reducedMotion });
    }
  };

  useEffect(() => {
    if (!params.section) return;
    const timer = setTimeout(() => scrollTo(String(params.section)), 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.section]);

  const mark = (id: string) => ({
    onLayout: (e: { nativeEvent: { layout: { y: number } } }) => {
      offsets.current[id] = e.nativeEvent.layout.y;
    },
  });

  const signedIn = account.status === "signed_in";
  const version = Constants.expoConfig?.version ?? "1.0.0";
  const platformLabel =
    Platform.OS === "web"
      ? t("common.web")
      : Platform.OS === "ios"
      ? t("common.ios")
      : t("common.android");

  return (
    <Page scrollRef={scrollRef}>
      <FadeInView style={{ gap: 22 }}>
        <PageTitle
          title={t("settings.title")}
          subtitle={t("settings.subtitle")}
        />

        {/* Wrapping section shortcuts */}
        <View style={styles.pillBar} accessibilityRole="tablist">
          {SECTIONS.map((s) => (
            <Pressable
              key={s.id}
              accessibilityRole="link"
              onPress={() => scrollTo(s.id)}
              style={({ pressed }) => [
                styles.pill,
                {
                  borderColor: colors.border,
                  backgroundColor: pressed ? colors.primaryLight : colors.surface,
                },
                Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
              ]}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: colors.text }}>
                {t(s.key)}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* 1. APPEARANCE */}
        <View style={styles.section} {...mark("appearance")}>
          <SectionHeading title={t("settings.appearance")} />
          <Card>
            <View
              style={[
                styles.cardMetaHeader,
                { borderBottomColor: colors.border, borderBottomWidth: borderWidth.thin },
              ]}
            >
              <Badge label={t("common.savedOnDevice")} tone="good" />
              <Text style={{ fontSize: 12.5, color: colors.textSecondary }}>
                {t("settings.appearanceAppliesNote")}
              </Text>
            </View>
            <Row
              title={t("settings.themeTitle")}
              description={t("settings.themeDesc")}
              stacked
              last
              right={
                <Segmented
                  label={t("settings.appearance")}
                  value={mode}
                  options={themeOptions}
                  onChange={(v) => {
                    setPrefsReset(false);
                    setMode(v);
                  }}
                />
              }
            />
          </Card>
        </View>

        {/* 2. ACCESSIBILITY */}
        <View style={styles.section} {...mark("accessibility")}>
          <SectionHeading title={t("settings.accessibility")} />
          <Card>
            <Row
              title={t("settings.fontSizeTitle")}
              description={t("settings.fontSizeDesc")}
              stacked
              right={
                <View style={{ gap: 10 }}>
                  <Segmented
                    label={t("settings.fontSizeTitle")}
                    value={fontScale}
                    options={fontOptions}
                    onChange={(v) => {
                      setPrefsReset(false);
                      setFontScale(v);
                    }}
                  />
                  <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                    {t("settings.fontSizeSample")}
                  </Text>
                </View>
              }
            />
            <Row
              title={t("settings.highContrastTitle")}
              description={t("settings.highContrastDesc")}
              right={
                <Toggle
                  label={t("settings.highContrastTitle")}
                  value={highContrast}
                  onValueChange={(v) => {
                    setPrefsReset(false);
                    setHighContrast(v);
                  }}
                />
              }
            />
            <Row
              title={t("settings.reducedMotionTitle")}
              description={t("settings.reducedMotionDesc")}
              last
              right={
                <Toggle
                  label={t("settings.reducedMotionTitle")}
                  value={reducedMotion}
                  onValueChange={(v) => {
                    setPrefsReset(false);
                    setReducedMotion(v);
                  }}
                />
              }
            />
          </Card>
        </View>

        {/* 3. LANGUAGE */}
        <View style={styles.section} {...mark("language")}>
          <SectionHeading title={t("settings.language")} />
          <Card>
            <View style={{ padding: 16, paddingBottom: 6 }}>
              <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>
                {t("settings.interfaceLanguageTitle")}
              </Text>
              <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 2 }}>
                {t("settings.interfaceLanguageDesc")}
              </Text>
            </View>
            <View accessibilityRole="radiogroup">
              {LANGUAGES.map((l, i) => (
                <Choice
                  key={l.code}
                  label={`${l.native}${l.native !== l.english ? `  ·  ${l.english}` : ""}`}
                  selected={language === l.code}
                  onPress={() => {
                    setPrefsReset(false);
                    setLanguage(l.code);
                  }}
                  last={i === LANGUAGES.length - 1}
                />
              ))}
            </View>
          </Card>
        </View>

        {/* 4. NOTIFICATIONS */}
        <View style={styles.section} {...mark("notifications")}>
          <SectionHeading title={t("settings.notifications")} />
          <Card>
            <Row
              title={t("settings.medicationRemindersTitle")}
              description={t("settings.medicationRemindersDesc")}
              right={
                <Toggle
                  label={t("settings.medicationRemindersTitle")}
                  value={notifications.medication}
                  onValueChange={(v) => {
                    setPrefsReset(false);
                    setNotification("medication", v);
                  }}
                />
              }
            />
            <Row
              title={t("settings.appointmentRemindersTitle")}
              description={t("settings.appointmentRemindersDesc")}
              right={
                <Toggle
                  label={t("settings.appointmentRemindersTitle")}
                  value={notifications.appointments}
                  onValueChange={(v) => {
                    setPrefsReset(false);
                    setNotification("appointments", v);
                  }}
                />
              }
            />
            <Row
              title={t("settings.budgetAlertsTitle")}
              description={t("settings.budgetAlertsDesc")}
              right={
                <Toggle
                  label={t("settings.budgetAlertsTitle")}
                  value={notifications.budget}
                  onValueChange={(v) => {
                    setPrefsReset(false);
                    setNotification("budget", v);
                  }}
                />
              }
            />
            <Row
              title={t("settings.appUpdatesTitle")}
              description={t("settings.appUpdatesDesc")}
              last
              right={
                <Toggle
                  label={t("settings.appUpdatesTitle")}
                  value={notifications.appUpdates}
                  onValueChange={(v) => {
                    setPrefsReset(false);
                    setNotification("appUpdates", v);
                  }}
                />
              }
            />
          </Card>
          <Notice icon="notifications-off-outline">
            {t("settings.notificationsNotice")}
          </Notice>
        </View>

        {/* 5. PRIVACY */}
        <View style={styles.section} {...mark("privacy")}>
          <SectionHeading title={t("settings.privacyOnly")} />
          <Card>
            <Row
              icon="shield-checkmark-outline"
              title={t("settings.storedOnDeviceTitle")}
              description={t("settings.storedOnDeviceDesc")}
            />
            <Row
              icon="server-outline"
              title={t("settings.aiRequestsTitle")}
              description={t("settings.aiRequestsDesc")}
              last
            />
          </Card>

          <Card>
            <View style={{ padding: 16, paddingBottom: 4 }}>
              <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>
                {t("settings.dataSharingTitle")}
              </Text>
              <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 2 }}>
                {t("settings.dataSharingDesc")}
              </Text>
            </View>
            <Row
              title={t("settings.diagnosticsTitle")}
              description={t("settings.diagnosticsDesc")}
              right={
                <Toggle
                  label={t("settings.diagnosticsTitle")}
                  value={privacy.diagnostics}
                  onValueChange={(v) => {
                    setPrefsReset(false);
                    setPrivacy("diagnostics", v);
                  }}
                />
              }
            />
            <Row
              title={t("settings.analyticsTitle")}
              description={t("settings.analyticsDesc")}
              last
              right={
                <Toggle
                  label={t("settings.analyticsTitle")}
                  value={privacy.productImprovement}
                  onValueChange={(v) => {
                    setPrefsReset(false);
                    setPrivacy("productImprovement", v);
                  }}
                />
              }
            />
          </Card>

          <Card>
            <Row
              icon="refresh-outline"
              title={t("settings.resetPrefsTitle")}
              description={
                prefsReset
                  ? t("settings.resetPrefsDone")
                  : t("settings.resetPrefsDesc")
              }
              last
              right={
                confirmReset ? (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setConfirmReset(false)}
                      style={[
                        styles.inlineAction,
                        Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                      ]}
                    >
                      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.textSecondary }}>
                        {t("common.cancel")}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("settings.confirmResetLabel")}
                      onPress={() => {
                        resetAppearance();
                        resetPreferences();
                        setConfirmReset(false);
                        setPrefsReset(true);
                      }}
                      style={[
                        styles.inlineBtnSolid,
                        { backgroundColor: colors.primary },
                        Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                      ]}
                    >
                      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.onPrimary }}>
                        {t("common.reset")}
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("settings.resetPrefsTitle")}
                    onPress={() => {
                      setPrefsReset(false);
                      setConfirmReset(true);
                    }}
                    style={[
                      styles.inlineBtnOutline,
                      { borderColor: colors.border },
                      Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                    ]}
                  >
                    <Text style={{ fontSize: 14, fontWeight: "600", color: colors.text }}>
                      {t("common.reset")}
                    </Text>
                  </Pressable>
                )
              }
            />
          </Card>
        </View>

        {/* 6. ACCOUNT */}
        <View style={styles.section} {...mark("account")}>
          <SectionHeading title={t("settings.account")} />
          {!account.backendAvailable ? (
            <Notice icon="lock-closed-outline">
              {t("settings.accountNotice")}
            </Notice>
          ) : null}

          <Card>
            <Row
              icon="person-circle-outline"
              title={t("menu.profile")}
              description={
                signedIn
                  ? account.user?.email
                  : t("settings.profileLinkDescGuest")
              }
              onPress={() => router.navigate("/profile")}
              right={
                <Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />
              }
            />
            <Row
              icon={signedIn ? "log-out-outline" : "log-in-outline"}
              title={signedIn ? t("settings.signedInTitle") : t("settings.notSignedInTitle")}
              description={
                signedIn
                  ? account.user?.email
                  : t("settings.notSignedInDesc")
              }
              last
              right={
                signedIn ? (
                  <Badge label={t("settings.logoutRequiresBackend")} />
                ) : (
                  <View style={{ minWidth: 120 }}>
                    <CBButton title={t("menu.signIn")} onPress={() => router.navigate("/login")} />
                  </View>
                )
              }
            />
          </Card>

          <Card>
            <Row
              title={t("settings.profilePictureTitle")}
              description={t("settings.profilePictureDesc")}
              right={<Badge label={t("common.requiresBackend")} />}
              icon="image-outline"
            />
            <Row
              title={t("settings.changePasswordTitle")}
              description={t("settings.changePasswordDesc")}
              icon="key-outline"
              stacked
              right={
                <View>
                  <CBInput
                    label={t("settings.currentPassword")}
                    editable={false}
                    isPassword
                    placeholder={t("settings.availableAfterSignIn")}
                  />
                  <CBInput
                    label={t("settings.newPassword")}
                    editable={false}
                    isPassword
                    placeholder={t("settings.minEightChars")}
                  />
                  <CBButton title={t("settings.updatePassword")} variant="soft" disabled onPress={() => {}} />
                </View>
              }
            />
            <Row
              title={t("settings.deleteAccountTitle")}
              description={t("settings.deleteAccountDesc")}
              right={<Badge label={t("common.requiresBackend")} />}
              icon="trash-outline"
              last
            />
          </Card>
        </View>

        {/* AI PREFERENCES */}
        <View style={styles.section} {...mark("ai")}>
          <SectionHeading title={t("settings.ai")} />
          <Card>
            <View style={{ padding: 16, paddingBottom: 6 }}>
              <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>
                {t("settings.aiResponseLanguageTitle")}
              </Text>
              <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 2 }}>
                {t("settings.aiResponseLanguageDesc")}
              </Text>
            </View>
            <View accessibilityRole="radiogroup">
              {AI_LANGUAGES.map((l, i) => (
                <Choice
                  key={l.code}
                  label={l.label}
                  selected={aiLanguage === l.code}
                  onPress={() => setAiLanguage(l.code)}
                  last={i === AI_LANGUAGES.length - 1}
                />
              ))}
            </View>
          </Card>

          <Card>
            <Row
              icon="time-outline"
              title={t("settings.conversationHistoryTitle")}
              description={t("settings.conversationHistoryDesc")}
            />
            <Row
              icon="trash-bin-outline"
              title={t("settings.clearConversationTitle")}
              description={
                cleared
                  ? t("settings.clearConversationDone")
                  : t("settings.clearConversationDesc")
              }
              last
              right={
                confirmClear ? (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setConfirmClear(false)}
                      style={[
                        styles.inlineAction,
                        Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                      ]}
                    >
                      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.textSecondary }}>
                        {t("common.cancel")}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        clearConsultation();
                        setConfirmClear(false);
                        setCleared(true);
                      }}
                      style={[
                        styles.inlineBtnSolid,
                        { backgroundColor: colors.error },
                        Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                      ]}
                    >
                      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.onError }}>
                        {t("common.clear")}
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("settings.clearConversationTitle")}
                    onPress={() => {
                      setCleared(false);
                      setConfirmClear(true);
                    }}
                    style={[
                      styles.inlineBtnOutline,
                      { borderColor: colors.error },
                      Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                    ]}
                  >
                    <Text style={{ fontSize: 14, fontWeight: "600", color: colors.error }}>
                      {t("common.clear")}
                    </Text>
                  </Pressable>
                )
              }
            />
          </Card>

          <DemoAccessPanel variant="card" />
        </View>

        {/* SUBSCRIPTION */}
        <View style={styles.section} {...mark("subscription")}>
          <SectionHeading title={t("settings.subscription")} />
          <Card style={{ borderColor: colors.primary, borderWidth: borderWidth.medium }}>
            <View style={{ padding: 16, gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ fontSize: 18, fontWeight: "700", color: colors.text }}>
                  {t("settings.freePlanTitle")}
                </Text>
                <Badge label={t("common.currentPlan")} tone="good" />
              </View>
              <Text style={{ fontSize: 14, lineHeight: 21, color: colors.textSecondary }}>
                {t("settings.freePlanDesc")}
              </Text>
            </View>
          </Card>
          <Card>
            <View style={{ padding: 16, gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ fontSize: 18, fontWeight: "700", color: colors.text }}>
                  {t("settings.plusPlanTitle")}
                </Text>
                <Badge label={t("common.notYetAvailable")} tone="info" />
              </View>
              <Text style={{ fontSize: 14, lineHeight: 21, color: colors.textSecondary }}>
                {t("settings.plusPlanDesc")}
              </Text>
            </View>
          </Card>
          <Card>
            <Row
              icon="card-outline"
              title={t("settings.manageSubscriptionTitle")}
              description={t("settings.manageSubscriptionDesc")}
              onPress={() => router.push("/subscription" as never)}
              last
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
            />
          </Card>
        </View>

        {/* 7. SUPPORT */}
        <View style={styles.section} {...mark("support")}>
          <SectionHeading title={t("settings.support")} />
          <Card>
            <View style={{ padding: 16, paddingBottom: 8 }}>
              <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>
                {t("settings.helpCenterTitle")}
              </Text>
            </View>
            {FAQ_KEYS.map((f, i) => {
              const open = openFaq === i;
              return (
                <View key={f.q} style={{ borderTopWidth: borderWidth.thin, borderTopColor: colors.border }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                    onPress={() => setOpenFaq(open ? null : i)}
                    style={({ pressed }) => [
                      styles.faqRow,
                      { backgroundColor: pressed ? colors.surfaceAlt : "transparent" },
                      Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                    ]}
                  >
                    <Text style={{ flex: 1, fontSize: 14.5, fontWeight: "600", color: colors.text }}>
                      {t(f.q)}
                    </Text>
                    <Ionicons
                      name={open ? "chevron-up" : "chevron-down"}
                      size={18}
                      color={colors.textSecondary}
                    />
                  </Pressable>
                  {open ? (
                    <Text style={{ paddingHorizontal: 16, paddingBottom: 14, fontSize: 14, lineHeight: 21, color: colors.textSecondary }}>
                      {t(f.a)}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </Card>

          <Card>
            <Row
              icon="help-buoy-outline"
              title={t("menu.help")}
              onPress={() => router.push("/help" as never)}
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
            />
            <Row
              icon="chatbubble-ellipses-outline"
              title={t("settings.contactTitle")}
              description={t("settings.contactDesc")}
              onPress={() => router.push("/help" as never)}
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
            />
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
              icon="document-text-outline"
              title={t("settings.termsTitle")}
              description={t("settings.termsDesc")}
              onPress={() => router.push("/terms" as never)}
              right={<Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />}
              last
            />
          </Card>

          <Card>
            <View style={{ padding: 16, paddingBottom: 4 }}>
              <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>
                {t("settings.appInfoTitle")}
              </Text>
            </View>
            <Row
              icon="heart-circle-outline"
              title={t("settings.appLabel")}
              right={<Text style={{ fontSize: 14, color: colors.textSecondary }}>{t("common.appName")}</Text>}
            />
            <Row
              icon="information-circle-outline"
              title={t("settings.versionLabel")}
              right={<Text style={{ fontSize: 14, color: colors.textSecondary }}>{version}</Text>}
            />
            <Row
              icon="phone-portrait-outline"
              title={t("settings.platformLabel")}
              right={<Text style={{ fontSize: 14, color: colors.textSecondary }}>{platformLabel}</Text>}
            />
            <Row
              icon="layers-outline"
              title={t("settings.catalogLabel")}
              description={t("settings.catalogValue")}
              last
            />
          </Card>
        </View>
      </FadeInView>
    </Page>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 14,
  },
  pillBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pill: {
    paddingHorizontal: 14,
    minHeight: 38,
    justifyContent: "center",
    borderRadius: radius.full,
    borderWidth: borderWidth.thin,
  },
  cardMetaHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 6,
  },
  choiceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    minHeight: 52,
    paddingVertical: 10,
  },
  faqRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    minHeight: 52,
    paddingVertical: 10,
  },
  inlineAction: {
    paddingHorizontal: 12,
    minHeight: 40,
    justifyContent: "center",
  },
  inlineBtnSolid: {
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: "center",
    borderRadius: 10,
  },
  inlineBtnOutline: {
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: borderWidth.thin,
  },
});
