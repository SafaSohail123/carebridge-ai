import React, { useMemo, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { getInitials, useAccount } from "../account/useAccount";
import CBButton from "../components/CBButton";
import CBInput from "../components/CBInput";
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
import { usePreferences } from "../preferences/PreferencesProvider";
import {
  Text,
  borderWidth,
  radius,
  useAppTheme,
  useResponsive,
  type ThemeMode,
} from "../theme";
import {
  validateProfileForm,
  type ProfileFormErrors,
  type ProfileFormValues,
} from "../utils/profileValidation";

const LANGUAGE_OPTIONS: { value: string; label: string }[] = [
  { value: "en", label: "English" },
  { value: "ur", label: "اردو" },
];

export default function ProfileScreen() {
  const { colors, mode, setMode } = useAppTheme();
  const { language, setLanguage, chevronIcon } = usePreferences();
  const { t } = useTranslation();
  const { width } = useResponsive();
  const account = useAccount();
  const router = useRouter();

  const themeOptions: { value: ThemeMode; label: string }[] = [
    { value: "system", label: t("theme.system") },
    { value: "light", label: t("theme.light") },
    { value: "dark", label: t("theme.dark") },
  ];

  const signedIn = account.status === "signed_in" && Boolean(account.user);
  const wideActions = width >= 520;

  const initialValues = useMemo<ProfileFormValues>(
    () => ({
      name: signedIn ? account.user?.name ?? "" : "",
      email: signedIn ? account.user?.email ?? "" : "",
      phone: signedIn ? account.user?.phone ?? "" : "",
    }),
    [signedIn, account.user?.name, account.user?.email, account.user?.phone]
  );

  // Draft values remain strictly in component memory (never stored in AsyncStorage).
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<ProfileFormValues>(initialValues);
  const [errors, setErrors] = useState<ProfileFormErrors>({});
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const hasUnsavedChanges =
    draft.name !== initialValues.name ||
    draft.email !== initialValues.email ||
    draft.phone !== initialValues.phone;

  const displayName = signedIn
    ? account.user?.name ?? t("profile.guestUser")
    : draft.name.trim() || t("profile.guestUser");

  const displayEmail = signedIn
    ? account.user?.email ?? ""
    : t("profile.noAccountSignedIn");

  const displayInitials = getInitials(
    signedIn ? account.user?.name : draft.name
  );

  const updateField = (field: keyof ProfileFormValues, value: string) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (saveNotice) setSaveNotice(null);
  };

  const handleSave = () => {
    const nextErrors = validateProfileForm(draft);
    if (nextErrors.name || nextErrors.email || nextErrors.phone) {
      setErrors(nextErrors);
      setSaveNotice(null);
      return;
    }

    setErrors({});
    if (!account.backendAvailable) {
      setSaveNotice(t("profile.validNotSavedNotice"));
      return;
    }

    setSaveNotice(t("profile.updateNotConfiguredNotice"));
  };

  const handleCancel = () => {
    setDraft(initialValues);
    setErrors({});
    setSaveNotice(null);
    setIsEditing(false);
  };

  return (
    <Page>
      <FadeInView style={{ gap: 20 }}>
        <PageTitle
          title={t("profile.title")}
          subtitle={t("profile.subtitle")}
        />

        {/* Profile Header Card */}
        <Card>
          <View
            style={[
              styles.headerBody,
              { borderBottomColor: colors.border, borderBottomWidth: borderWidth.thin },
            ]}
          >
            <View
              style={[
                styles.avatar,
                {
                  backgroundColor: colors.primaryLight,
                  borderColor: colors.border,
                },
              ]}
            >
              {signedIn && account.user?.avatarUrl ? (
                <Image
                  source={{ uri: account.user.avatarUrl }}
                  style={styles.avatarImage}
                  accessibilityLabel={t("profile.profilePhoto")}
                />
              ) : displayInitials ? (
                <Text style={[styles.avatarInitials, { color: colors.primary }]}>
                  {displayInitials}
                </Text>
              ) : (
                <Ionicons name="person" size={32} color={colors.primary} />
              )}
            </View>

            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.displayName, { color: colors.text }]}>
                {displayName}
              </Text>
              <Text style={[styles.displayEmail, { color: colors.textSecondary }]}>
                {displayEmail}
              </Text>
              <View style={styles.badgeRow}>
                {signedIn ? (
                  <Badge label={t("profile.signedInBadge")} tone="good" />
                ) : (
                  <Badge label={t("profile.guestBadge")} tone="info" />
                )}
                {hasUnsavedChanges ? (
                  <Badge label={t("profile.unsavedDraft")} tone="neutral" />
                ) : null}
              </View>
            </View>
          </View>

          <Row
            icon="camera-outline"
            title={t("profile.profilePhoto")}
            description={t("profile.profilePhotoDesc")}
            right={<Badge label={t("common.requiresBackend")} />}
            last
          />
        </Card>

        {/* Account Status */}
        <View style={styles.section}>
          <SectionHeading title={t("profile.accountStatusHeading")} />
          {!account.backendAvailable ? (
            <Notice icon="lock-closed-outline">
              {t("profile.guestNotice")}
            </Notice>
          ) : null}
          <Card>
            <Row
              icon="person-circle-outline"
              title={t("profile.accountState")}
              description={
                signedIn ? t("profile.authenticated") : t("profile.guestNotSignedIn")
              }
            />
            <Row
              icon="ribbon-outline"
              title={t("profile.plan")}
              description={t("profile.carebridgeFree")}
              right={<Badge label={t("common.active")} tone="good" />}
            />
            <Row
              icon="cloud-offline-outline"
              title={t("profile.accountBackend")}
              description={t("common.notConnected")}
              right={<Badge label={t("common.unavailable")} />}
              last
            />
          </Card>
        </View>

        {/* Personal & Contact Details / Edit Form */}
        <View style={styles.section}>
          <SectionHeading title={t("profile.contactHeading")} />
          <Card>
            <View
              style={[
                styles.detailsHeader,
                { borderBottomColor: colors.border, borderBottomWidth: borderWidth.thin },
              ]}
            >
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={[styles.cardHeading, { color: colors.text }]}>
                  {t("profile.personalDetails")}
                </Text>
                <View style={styles.badgeRow}>
                  {hasUnsavedChanges ? (
                    <Badge label={t("profile.unsavedChanges")} tone="info" />
                  ) : (
                    <Badge label={signedIn ? t("profile.synced") : t("profile.notSaved")} />
                  )}
                </View>
              </View>

              {!isEditing ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("profile.editProfile")}
                  onPress={() => {
                    setErrors({});
                    setSaveNotice(null);
                    setIsEditing(true);
                  }}
                  style={({ pressed }) => [
                    styles.editBtn,
                    {
                      borderColor: colors.primary,
                      backgroundColor: pressed ? colors.primaryLight : "transparent",
                    },
                    Platform.OS === "web"
                      ? ({ cursor: "pointer" } as ViewStyle)
                      : null,
                  ]}
                >
                  <Ionicons name="create-outline" size={16} color={colors.primary} />
                  <Text style={[styles.editBtnText, { color: colors.primary }]}>
                    {t("profile.editProfile")}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {!isEditing ? (
              <>
                <Row
                  icon="person-outline"
                  title={t("profile.fullName")}
                  description={
                    draft.name.trim() ||
                    (signedIn ? account.user?.name : t("profile.notSetGuest"))
                  }
                />
                <Row
                  icon="mail-outline"
                  title={t("profile.emailAddress")}
                  description={
                    draft.email.trim() ||
                    (signedIn ? account.user?.email : t("profile.notSetGuest"))
                  }
                />
                <Row
                  icon="call-outline"
                  title={t("profile.phoneNumber")}
                  description={draft.phone.trim() || t("profile.notProvided")}
                  last
                />
              </>
            ) : (
              <View style={styles.formBody}>
                <CBInput
                  label={t("auth.fields.fullName")}
                  icon="person-outline"
                  placeholder={t("auth.fields.fullNamePlaceholder")}
                  value={draft.name}
                  onChangeText={(v) => updateField("name", v)}
                  error={errors.name}
                  autoCapitalize="words"
                />

                <CBInput
                  label={t("auth.fields.email")}
                  icon="mail-outline"
                  placeholder={t("profile.emailPlaceholder")}
                  value={draft.email}
                  onChangeText={(v) => updateField("email", v)}
                  error={errors.email}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                <CBInput
                  label={t("profile.phoneNumber")}
                  icon="call-outline"
                  placeholder={t("profile.phonePlaceholder")}
                  value={draft.phone}
                  onChangeText={(v) => updateField("phone", v)}
                  error={errors.phone}
                  keyboardType="phone-pad"
                />

                {saveNotice ? (
                  <View style={styles.noticeWrap}>
                    <Notice icon="information-circle-outline">{saveNotice}</Notice>
                  </View>
                ) : null}

                <View
                  style={[
                    styles.formActions,
                    wideActions && styles.formActionsWide,
                  ]}
                >
                  <View style={wideActions ? styles.actionFlex : undefined}>
                    <CBButton
                      title={t("profile.saveChanges")}
                      variant="primary"
                      icon="checkmark-outline"
                      onPress={handleSave}
                    />
                  </View>
                  <View style={wideActions ? styles.actionFlex : undefined}>
                    <CBButton
                      title={t("common.cancel")}
                      variant="outline"
                      onPress={handleCancel}
                    />
                  </View>
                </View>
              </View>
            )}
          </Card>
        </View>

        {/* Language & Appearance Preferences */}
        <View style={styles.section}>
          <SectionHeading title={t("profile.langAppearanceHeading")} />
          <Card>
            <View
              style={[
                styles.prefsHeader,
                { borderBottomColor: colors.border, borderBottomWidth: borderWidth.thin },
              ]}
            >
              <Badge label={t("common.savedOnDevice")} tone="good" />
              <Text style={[styles.prefsNote, { color: colors.textSecondary }]}>
                {t("profile.prefsSavedNote")}
              </Text>
            </View>

            <Row
              title={t("profile.appearance")}
              description={t("profile.appearanceDesc")}
              stacked
              right={
                <Segmented
                  label={t("profile.appearance")}
                  value={mode}
                  options={themeOptions}
                  onChange={setMode}
                />
              }
            />

            <Row
              title={t("profile.interfaceLanguage")}
              description={t("profile.interfaceLanguageDesc")}
              stacked
              right={
                <Segmented
                  label={t("profile.interfaceLanguage")}
                  value={language}
                  options={LANGUAGE_OPTIONS}
                  onChange={setLanguage}
                />
              }
            />

            <Row
              icon="options-outline"
              title={t("profile.moreSettings")}
              description={t("profile.moreSettingsDesc")}
              onPress={() => router.navigate("/settings")}
              right={
                <Ionicons
                  name={chevronIcon}
                  size={18}
                  color={colors.textSecondary}
                />
              }
              last
            />
          </Card>
        </View>

        {/* Care Shortcuts */}
        <View style={styles.section}>
          <SectionHeading title={t("profile.careShortcutsHeading")} />
          <Card>
            <Row
              icon="people-outline"
              title={t("profile.familyMembers")}
              description={t("profile.familyMembersDesc")}
              onPress={() => router.navigate("/family" as never)}
              right={
                <View style={styles.shortcutRight}>
                  <Badge label={t("menu.sessionPreview")} tone="info" />
                  <Ionicons
                    name={chevronIcon}
                    size={18}
                    color={colors.textSecondary}
                  />
                </View>
              }
            />
            <Row
              icon="document-text-outline"
              title={t("profile.healthRecords")}
              description={t("profile.healthRecordsDesc")}
              onPress={() => router.navigate("/records" as never)}
              right={
                <View style={styles.shortcutRight}>
                  <Badge label={t("menu.sessionPreview")} tone="info" />
                  <Ionicons
                    name={chevronIcon}
                    size={18}
                    color={colors.textSecondary}
                  />
                </View>
              }
            />
            <Row
              icon="alarm-outline"
              title={t("profile.medicineReminders")}
              description={t("profile.medicineRemindersDesc")}
              onPress={() => router.navigate("/reminders" as never)}
              right={
                <View style={styles.shortcutRight}>
                  <Badge label={t("menu.sessionPreview")} tone="info" />
                  <Ionicons
                    name={chevronIcon}
                    size={18}
                    color={colors.textSecondary}
                  />
                </View>
              }
            />
            <Row
              icon="calendar-outline"
              title={t("menu.appointments")}
              description={t("appointmentsPage.subtitle")}
              onPress={() => router.navigate("/appointments" as never)}
              right={
                <Ionicons
                  name={chevronIcon}
                  size={18}
                  color={colors.textSecondary}
                />
              }
            />
            <Row
              icon="wallet-outline"
              title={t("menu.budget")}
              description={t("budgetPage.subtitle")}
              onPress={() => router.navigate("/budget" as never)}
              right={
                <View style={styles.shortcutRight}>
                  <Badge label={t("menu.sessionPreview")} tone="info" />
                  <Ionicons
                    name={chevronIcon}
                    size={18}
                    color={colors.textSecondary}
                  />
                </View>
              }
              last
            />
          </Card>
        </View>

        {/* Account Management */}
        <View style={styles.section}>
          <SectionHeading title={t("profile.accountManagementHeading")} />
          <Card>
            {!signedIn ? (
              <>
                <Row
                  icon="log-in-outline"
                  title={t("profile.signInTitle")}
                  description={t("profile.signInDesc")}
                  onPress={() => router.navigate("/login")}
                  right={
                    <Ionicons
                      name={chevronIcon}
                      size={18}
                      color={colors.textSecondary}
                    />
                  }
                />
                <Row
                  icon="person-add-outline"
                  title={t("profile.createAccountTitle")}
                  description={t("profile.createAccountDesc")}
                  onPress={() => router.navigate("/register")}
                  right={
                    <Ionicons
                      name={chevronIcon}
                      size={18}
                      color={colors.textSecondary}
                    />
                  }
                />
              </>
            ) : (
              <Row
                icon="log-out-outline"
                title={t("profile.logoutTitle")}
                description={t("profile.logoutDesc")}
                onPress={() => router.navigate("/settings?section=account" as never)}
                right={
                  <Ionicons
                    name={chevronIcon}
                    size={18}
                    color={colors.textSecondary}
                  />
                }
              />
            )}

            <Row
              icon="key-outline"
              title={t("profile.changePassword")}
              description={t("profile.changePasswordDesc")}
              onPress={() => router.navigate("/settings?section=account" as never)}
              right={
                <View style={styles.shortcutRight}>
                  <Badge label={t("common.requiresBackend")} />
                  <Ionicons
                    name={chevronIcon}
                    size={18}
                    color={colors.textSecondary}
                  />
                </View>
              }
            />

            <Row
              icon="trash-outline"
              title={t("profile.deleteAccount")}
              description={t("profile.deleteAccountDesc")}
              right={<Badge label={t("common.requiresBackend")} />}
              last
            />
          </Card>
        </View>
      </FadeInView>
    </Page>
  );
}

const styles = StyleSheet.create({
  headerBody: {
    padding: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
  },
  avatarInitials: {
    fontSize: 24,
    fontWeight: "700",
  },
  displayName: {
    fontSize: 20,
    fontWeight: "700",
  },
  displayEmail: {
    fontSize: 14,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  section: {
    gap: 14,
  },
  detailsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  cardHeading: {
    fontSize: 16,
    fontWeight: "700",
  },
  editBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 38,
    borderRadius: radius.md,
    borderWidth: borderWidth.medium,
  },
  editBtnText: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  formBody: {
    padding: 16,
  },
  noticeWrap: {
    marginBottom: 16,
  },
  formActions: {
    gap: 12,
    marginTop: 4,
  },
  formActionsWide: {
    flexDirection: "row",
    alignItems: "center",
  },
  actionFlex: {
    flex: 1,
  },
  prefsHeader: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 6,
  },
  prefsNote: {
    fontSize: 13,
    lineHeight: 19,
  },
  shortcutRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
});
