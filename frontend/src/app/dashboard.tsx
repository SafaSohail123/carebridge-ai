import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAccount } from "../account/useAccount";
import CBButton from "../components/CBButton";
import { PressableScale } from "../components/Motion";
import { Badge } from "../components/ui";
import { RADIUS } from "../constants/carebridge";
import { VERIFIED_DOCTORS } from "../data/doctors";
import { VERIFIED_HOSPITALS } from "../data/hospitals";
import { VERIFIED_PHARMACIES } from "../data/pharmacies";
import { usePreferences } from "../preferences/PreferencesProvider";
import { fetchDoctors, fetchHospitals } from "../services/api";
import { recordSessionActivity, useSessionActivity } from "../state/activityBus";
import {
  Text,
  TextInput,
  borderWidth,
  shadow,
  useColors,
  useResponsive,
  useThemedStyles,
  type ColorScheme,
  type ThemeColors,
} from "../theme";

type IconName = keyof typeof Ionicons.glyphMap;

type ServiceCard = {
  id: string;
  titleKey: string;
  descKey: string;
  icon: IconName;
  path: string;
  available: boolean;
};

const AVAILABLE_SERVICES: ServiceCard[] = [
  {
    id: "pharmacist",
    titleKey: "dashboard.services.pharmacistTitle",
    descKey: "dashboard.services.pharmacistDesc",
    icon: "chatbubbles-outline",
    path: "/pharmacist",
    available: true,
  },
  {
    id: "symptoms",
    titleKey: "dashboard.services.symptomsTitle",
    descKey: "dashboard.services.symptomsDesc",
    icon: "pulse-outline",
    path: "/pharmacist?focus=symptoms",
    available: true,
  },
  {
    id: "scanner",
    titleKey: "dashboard.services.scannerTitle",
    descKey: "dashboard.services.scannerDesc",
    icon: "scan-outline",
    path: "/pharmacist?mode=with",
    available: true,
  },
  {
    id: "medicines",
    titleKey: "dashboard.services.medicinesTitle",
    descKey: "dashboard.services.medicinesDesc",
    icon: "medkit-outline",
    path: "/medicines",
    available: true,
  },
  {
    id: "hospitals",
    titleKey: "dashboard.services.hospitalsTitle",
    descKey: "dashboard.services.hospitalsDesc",
    icon: "business-outline",
    path: "/hospitals",
    available: true,
  },
  {
    id: "doctors",
    titleKey: "dashboard.services.doctorsTitle",
    descKey: "dashboard.services.doctorsDesc",
    icon: "person-outline",
    path: "/doctors",
    available: true,
  },
  {
    id: "pharmacies",
    titleKey: "dashboard.services.pharmaciesTitle",
    descKey: "dashboard.services.pharmaciesDesc",
    icon: "storefront-outline",
    path: "/pharmacies",
    available: true,
  },
];

const PLANNED_SERVICES: ServiceCard[] = [
  {
    id: "family",
    titleKey: "dashboard.services.familyTitle",
    descKey: "dashboard.services.familyDesc",
    icon: "people-outline",
    path: "/family",
    available: true,
  },
  {
    id: "reminders",
    titleKey: "dashboard.services.remindersTitle",
    descKey: "dashboard.services.remindersDesc",
    icon: "alarm-outline",
    path: "/reminders",
    available: true,
  },
  {
    id: "records",
    titleKey: "dashboard.services.recordsTitle",
    descKey: "dashboard.services.recordsDesc",
    icon: "document-text-outline",
    path: "/records",
    available: true,
  },
  {
    id: "appointments",
    titleKey: "menu.appointments",
    descKey: "appointmentsPage.subtitle",
    icon: "calendar-outline",
    path: "/appointments",
    available: true,
  },
  {
    id: "expenses",
    titleKey: "dashboard.services.expensesTitle",
    descKey: "dashboard.services.expensesDesc",
    icon: "wallet-outline",
    path: "/budget",
    available: true,
  },
];

export default function DashboardScreen() {
  const COLORS = useColors();
  const { notifications, forwardIcon, chevronIcon } = usePreferences();
  const { t } = useTranslation();
  const account = useAccount();
  const activities = useSessionActivity();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { width, isExpanded, isMedium, gutter } = useResponsive();

  const [searchQuery, setSearchQuery] = useState("");
  const [liveHospitals, setLiveHospitals] = useState<
    { id: string; name: string; area: string; city: string }[] | null
  >(null);
  const [liveDoctors, setLiveDoctors] = useState<
    { id: string; name: string; specialty: string; city: string }[] | null
  >(null);
  const searchReqRef = useRef(0);

  const isDesktop = width >= 768;
  const gridCardWidth = isExpanded ? "31.8%" : isMedium ? "48.2%" : "100%";
  const halfWidth = isDesktop ? "48.8%" : "100%";

  const enabledNotificationCount = useMemo(
    () => Object.values(notifications).filter(Boolean).length,
    [notifications]
  );

  const trimmedQuery = searchQuery.trim();
  const showSearchResults = trimmedQuery.length >= 2;

  useEffect(() => {
    if (!showSearchResults) {
      setLiveHospitals(null);
      setLiveDoctors(null);
      return;
    }
    const reqId = ++searchReqRef.current;
    const timer = setTimeout(() => {
      Promise.allSettled([
        fetchHospitals({ q: trimmedQuery, limit: 3 }),
        fetchDoctors({ q: trimmedQuery, limit: 4 }),
      ]).then(([hRes, dRes]) => {
        if (reqId !== searchReqRef.current) return;
        setLiveHospitals(
          hRes.status === "fulfilled"
            ? hRes.value.items.map((h) => ({
                id: h.id,
                name: h.name,
                area: h.area,
                city: h.city,
              }))
            : null
        );
        setLiveDoctors(
          dRes.status === "fulfilled"
            ? dRes.value.items.map((d) => ({
                id: d.id,
                name: d.name,
                specialty: d.specialty,
                city: d.city,
              }))
            : null
        );
      });
    }, 250);

    return () => clearTimeout(timer);
  }, [showSearchResults, trimmedQuery]);

  const searchMatches = useMemo(() => {
    if (!showSearchResults) {
      return { hospitals: [], doctors: [], pharmacies: [] };
    }
    const q = trimmedQuery.toLowerCase();
    const fallbackHospitals = VERIFIED_HOSPITALS.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.city.toLowerCase().includes(q) ||
        h.area.toLowerCase().includes(q) ||
        h.address.toLowerCase().includes(q) ||
        h.specialties.some((s) => s.toLowerCase().includes(q)) ||
        h.departments.some((d) => d.toLowerCase().includes(q))
    ).slice(0, 3);

    const hospitalNameById = Object.fromEntries(
      VERIFIED_HOSPITALS.map((h) => [h.id, h.name.toLowerCase()])
    );

    const fallbackDoctors = VERIFIED_DOCTORS.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.specialty.toLowerCase().includes(q) ||
        d.city.toLowerCase().includes(q) ||
        d.clinicLocation.toLowerCase().includes(q) ||
        (d.qualifications?.toLowerCase().includes(q) ?? false) ||
        (hospitalNameById[d.hospitalId]?.includes(q) ?? false)
    ).slice(0, 3);

    const pharmacies = VERIFIED_PHARMACIES.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.deliveryCoverage.toLowerCase().includes(q)
    ).slice(0, 2);

    return {
      hospitals: liveHospitals ?? fallbackHospitals,
      doctors: liveDoctors ?? fallbackDoctors,
      pharmacies,
    };
  }, [showSearchResults, trimmedQuery, liveHospitals, liveDoctors]);

  const hasLocalMatches =
    searchMatches.hospitals.length > 0 ||
    searchMatches.doctors.length > 0 ||
    searchMatches.pharmacies.length > 0;

  const go = (path: string, activity?: { labelKey: string; detail?: string; icon: IconName }) => {
    if (activity) {
      recordSessionActivity({ ...activity, path });
    }
    router.push(path as never);
  };

  const greetingText =
    account.status === "signed_in" && account.user?.name
      ? t("dashboard.welcomeNamed", { name: account.user.name })
      : t("dashboard.welcomeGuest");

  return (
    <SafeAreaView style={styles.safeArea} edges={["left", "right"]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Greeting Header */}
        <View style={styles.header}>
          <View style={[styles.greeting, { paddingHorizontal: gutter }]}>
            <View style={styles.greetingTopRow}>
              <View style={{ flex: 1, minWidth: 220 }}>
                <Text style={styles.welcome}>{greetingText}</Text>
                <Text style={styles.headerSubtitle}>
                  {t("dashboard.subtitle")}
                </Text>
              </View>

              <View style={styles.greetingActions}>
                {account.status !== "signed_in" && (
                  <View style={styles.guestPill}>
                    <Ionicons
                      name="person-outline"
                      size={14}
                      color={COLORS.onBanner}
                    />
                    <Text style={styles.guestPillText}>
                      {t("dashboard.guestPill")}
                    </Text>
                  </View>
                )}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => go("/profile")}
                  style={({ pressed }) => [
                    styles.profileBtn,
                    pressed && { opacity: 0.85 },
                    Platform.OS === "web"
                      ? ({ cursor: "pointer" } as ViewStyle)
                      : null,
                  ]}
                >
                  <Ionicons
                    name="person-circle-outline"
                    size={18}
                    color={COLORS.onBanner}
                  />
                  <Text style={styles.profileBtnText}>
                    {t("dashboard.manageProfile")}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>

        <View style={[styles.content, { paddingHorizontal: gutter }]}>
          {/* Global Healthcare Search */}
          <View style={styles.searchCard}>
            <View style={styles.searchInputRow}>
              <Ionicons name="search-outline" size={20} color={COLORS.primary} />
              <TextInput
                style={styles.searchInput}
                placeholder={t("dashboard.searchPlaceholder")}
                placeholderTextColor={COLORS.textSecondary}
                value={searchQuery}
                onChangeText={setSearchQuery}
                returnKeyType="search"
                onSubmitEditing={() => {
                  if (trimmedQuery.length >= 2) {
                    go(`/medicines?q=${encodeURIComponent(trimmedQuery)}`, {
                      labelKey: "activity.visitedMedicines",
                      detail: trimmedQuery,
                      icon: "medkit-outline",
                    });
                  }
                }}
              />
              {searchQuery.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("dashboard.searchClearLabel")}
                  onPress={() => setSearchQuery("")}
                  style={Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null}
                >
                  <Ionicons
                    name="close-circle"
                    size={20}
                    color={COLORS.textSecondary}
                  />
                </Pressable>
              )}
            </View>

            {showSearchResults && (
              <View style={styles.searchResultsWrap}>
                {/* Always provide live Medicine Directory search shortcut */}
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    go(`/medicines?q=${encodeURIComponent(trimmedQuery)}`, {
                      labelKey: "activity.visitedMedicines",
                      detail: trimmedQuery,
                      icon: "medkit-outline",
                    })
                  }
                  style={({ pressed }) => [
                    styles.searchShortcutRow,
                    pressed && { backgroundColor: COLORS.surfaceAlt },
                    Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                  ]}
                >
                  <Ionicons
                    name="medkit-outline"
                    size={18}
                    color={COLORS.primary}
                  />
                  <Text style={styles.searchShortcutText}>
                    {t("dashboard.searchMedicinesAction", { query: trimmedQuery })}
                  </Text>
                  <Ionicons
                    name={forwardIcon}
                    size={16}
                    color={COLORS.primary}
                  />
                </Pressable>

                {searchMatches.hospitals.length > 0 && (
                  <View style={styles.searchGroup}>
                    <Text style={styles.searchGroupTitle}>
                      {t("dashboard.searchHospitalsHeading")}
                    </Text>
                    {searchMatches.hospitals.map((h) => (
                      <Pressable
                        key={h.id}
                        accessibilityRole="link"
                        onPress={() =>
                          go(`/hospitals?q=${encodeURIComponent(h.name)}`, {
                            labelKey: "activity.visitedHospitals",
                            detail: h.name,
                            icon: "business-outline",
                          })
                        }
                        style={({ pressed }) => [
                          styles.searchResultRow,
                          pressed && { backgroundColor: COLORS.surfaceAlt },
                          Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                        ]}
                      >
                        <Ionicons
                          name="business-outline"
                          size={17}
                          color={COLORS.accentBlue}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.searchResultTitle}>{h.name}</Text>
                          <Text style={styles.searchResultMeta}>
                            {h.area}, {h.city}
                          </Text>
                        </View>
                        <Ionicons
                          name={chevronIcon}
                          size={16}
                          color={COLORS.textSecondary}
                        />
                      </Pressable>
                    ))}
                  </View>
                )}

                {searchMatches.doctors.length > 0 && (
                  <View style={styles.searchGroup}>
                    <Text style={styles.searchGroupTitle}>
                      {t("dashboard.searchDoctorsHeading")}
                    </Text>
                    {searchMatches.doctors.map((d) => (
                      <Pressable
                        key={d.id}
                        accessibilityRole="link"
                        onPress={() =>
                          go(`/doctors?q=${encodeURIComponent(d.name)}`, {
                            labelKey: "activity.visitedDoctors",
                            detail: d.name,
                            icon: "person-outline",
                          })
                        }
                        style={({ pressed }) => [
                          styles.searchResultRow,
                          pressed && { backgroundColor: COLORS.surfaceAlt },
                          Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                        ]}
                      >
                        <Ionicons
                          name="person-outline"
                          size={17}
                          color={COLORS.primary}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.searchResultTitle}>{d.name}</Text>
                          <Text style={styles.searchResultMeta}>
                            {d.specialty} · {d.city}
                          </Text>
                        </View>
                        <Ionicons
                          name={chevronIcon}
                          size={16}
                          color={COLORS.textSecondary}
                        />
                      </Pressable>
                    ))}
                  </View>
                )}

                {searchMatches.pharmacies.length > 0 && (
                  <View style={styles.searchGroup}>
                    <Text style={styles.searchGroupTitle}>
                      {t("dashboard.searchPharmaciesHeading")}
                    </Text>
                    {searchMatches.pharmacies.map((p) => (
                      <Pressable
                        key={p.id}
                        accessibilityRole="link"
                        onPress={() =>
                          go(`/pharmacies?q=${encodeURIComponent(p.name)}`, {
                            labelKey: "activity.visitedPharmacies",
                            detail: p.name,
                            icon: "storefront-outline",
                          })
                        }
                        style={({ pressed }) => [
                          styles.searchResultRow,
                          pressed && { backgroundColor: COLORS.surfaceAlt },
                          Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                        ]}
                      >
                        <Ionicons
                          name="storefront-outline"
                          size={17}
                          color={COLORS.primary}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.searchResultTitle}>{p.name}</Text>
                          <Text style={styles.searchResultMeta} numberOfLines={1}>
                            {p.deliveryCoverage}
                          </Text>
                        </View>
                        <Ionicons
                          name={chevronIcon}
                          size={16}
                          color={COLORS.textSecondary}
                        />
                      </Pressable>
                    ))}
                  </View>
                )}

                {!hasLocalMatches && (
                  <Text style={styles.searchEmptyNote}>
                    {t("dashboard.searchNoLocalMatches")}
                  </Text>
                )}
              </View>
            )}
          </View>

          {/* AI Pharmacist Quick Access Hero */}
          <View style={styles.hero}>
            <View style={styles.heroTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.heroTitle}>{t("dashboard.heroTitle")}</Text>
                <Text style={styles.heroText}>{t("dashboard.heroText")}</Text>
              </View>

              <View style={styles.heroIconWrap}>
                <Ionicons
                  name="chatbubbles-outline"
                  size={34}
                  color={COLORS.primary}
                />
              </View>
            </View>

            <View style={[styles.heroActions, isDesktop && styles.heroActionsRow]}>
              <View style={isDesktop ? styles.heroPrimaryBtn : styles.fullWidth}>
                <CBButton
                  title={t("dashboard.startConsultation")}
                  icon="chatbubbles-outline"
                  onPress={() =>
                    go("/pharmacist", {
                      labelKey: "activity.visitedPharmacist",
                      icon: "chatbubbles-outline",
                    })
                  }
                />
              </View>
              <View style={isDesktop ? styles.heroSecondaryBtn : styles.fullWidth}>
                <CBButton
                  title={t("dashboard.symptomGuidanceBtn")}
                  variant="outline"
                  icon="pulse-outline"
                  onPress={() =>
                    go("/pharmacist?focus=symptoms", {
                      labelKey: "activity.visitedPharmacist",
                      icon: "pulse-outline",
                    })
                  }
                />
              </View>
              <View style={isDesktop ? styles.heroSecondaryBtn : styles.fullWidth}>
                <CBButton
                  title={t("dashboard.scanPrescriptionBtn")}
                  variant="outline"
                  icon="scan-outline"
                  onPress={() =>
                    go("/pharmacist?mode=with", {
                      labelKey: "activity.visitedPharmacist",
                      icon: "scan-outline",
                    })
                  }
                />
              </View>
            </View>
          </View>

          {/* Available Services */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t("dashboard.servicesTitle")}</Text>
            <Text style={styles.sectionSubtitle}>
              {t("dashboard.servicesSubtitle")}
            </Text>
          </View>

          <View style={styles.grid}>
            {AVAILABLE_SERVICES.map((service) => (
              <PressableScale
                key={service.id}
                accessibilityRole="link"
                onPress={() =>
                  go(service.path, {
                    labelKey:
                      service.id === "hospitals"
                        ? "activity.visitedHospitals"
                        : service.id === "doctors"
                        ? "activity.visitedDoctors"
                        : service.id === "pharmacies"
                        ? "activity.visitedPharmacies"
                        : service.id === "medicines"
                        ? "activity.visitedMedicines"
                        : "activity.visitedPharmacist",
                    icon: service.icon,
                  })
                }
                containerStyle={{ width: gridCardWidth }}
                style={[styles.serviceCard, { width: "100%", flex: 1 }]}
              >
                <View style={styles.cardTopRow}>
                  <View style={styles.iconBox}>
                    <Ionicons
                      name={service.icon}
                      size={24}
                      color={COLORS.primary}
                    />
                  </View>
                  <Badge label={t("dashboard.availableBadge")} tone="good" />
                </View>

                <Text style={styles.serviceTitle}>{t(service.titleKey)}</Text>
                <Text style={styles.serviceDescription}>
                  {t(service.descKey)}
                </Text>
              </PressableScale>
            ))}
          </View>

          {/* Planned Account & Personal Health Modules */}
          <View style={[styles.sectionHeader, { marginTop: 30 }]}>
            <Text style={styles.sectionTitle}>{t("dashboard.plannedTitle")}</Text>
            <Text style={styles.sectionSubtitle}>
              {t("dashboard.plannedSubtitle")}
            </Text>
          </View>

          <View style={styles.grid}>
            {PLANNED_SERVICES.map((service) => (
              <PressableScale
                key={service.id}
                accessibilityRole="link"
                onPress={() => go(service.path)}
                containerStyle={{ width: gridCardWidth }}
                style={[styles.plannedCard, { width: "100%", flex: 1 }]}
              >
                <View style={styles.cardTopRow}>
                  <View style={styles.plannedIconBox}>
                    <Ionicons
                      name={service.icon}
                      size={22}
                      color={COLORS.textSecondary}
                    />
                  </View>
                  <Badge label={t("menu.sessionPreview")} tone="info" />
                </View>

                <Text style={styles.plannedTitle}>{t(service.titleKey)}</Text>
                <Text style={styles.serviceDescription}>
                  {t(service.descKey)}
                </Text>
              </PressableScale>
            ))}
          </View>

          {/* Notifications & Recent Activity Panels */}
          <View style={[styles.panelsRow, isDesktop && styles.panelsRowDesktop]}>
            {/* Notifications Panel */}
            <View style={[styles.panelCard, { width: halfWidth }]}>
              <View style={styles.panelHeader}>
                <View style={styles.panelHeaderLeft}>
                  <Ionicons
                    name="notifications-outline"
                    size={20}
                    color={COLORS.primary}
                  />
                  <Text style={styles.panelTitle}>
                    {t("dashboard.notificationsTitle")}
                  </Text>
                </View>
              </View>

              <View style={styles.panelEmptyBox}>
                <Ionicons
                  name="notifications-off-outline"
                  size={28}
                  color={COLORS.textSecondary}
                />
                <Text style={styles.panelEmptyTitle}>
                  {t("dashboard.notificationsEmptyTitle")}
                </Text>
                <Text style={styles.panelEmptyText}>
                  {t("dashboard.notificationsEmptyText", {
                    count: enabledNotificationCount,
                  })}
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={() => go("/notifications")}
                style={({ pressed }) => [
                  styles.panelLinkBtn,
                  pressed && { opacity: 0.75 },
                  Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                ]}
              >
                <Text style={styles.panelLinkText}>
                  {t("notificationsPage.viewAllLink")}
                </Text>
                <Ionicons
                  name={forwardIcon}
                  size={16}
                  color={COLORS.primary}
                />
              </Pressable>
            </View>

            {/* Recent Activity Panel */}
            <View style={[styles.panelCard, { width: halfWidth }]}>
              <View style={styles.panelHeader}>
                <View style={styles.panelHeaderLeft}>
                  <Ionicons
                    name="time-outline"
                    size={20}
                    color={COLORS.accentBlue}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.panelTitle}>
                      {t("dashboard.activityTitle")}
                    </Text>
                    <Text style={styles.panelSubtitle}>
                      {t("dashboard.activitySubtitle")}
                    </Text>
                  </View>
                </View>
              </View>

              {activities.length === 0 ? (
                <View style={styles.panelEmptyBox}>
                  <Ionicons
                    name="compass-outline"
                    size={28}
                    color={COLORS.textSecondary}
                  />
                  <Text style={styles.panelEmptyTitle}>
                    {t("dashboard.activityEmptyTitle")}
                  </Text>
                  <Text style={styles.panelEmptyText}>
                    {t("dashboard.activityEmptyText")}
                  </Text>
                </View>
              ) : (
                <View style={styles.activityList}>
                  {activities.map((item, idx) => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="link"
                      onPress={() => router.push(item.path as never)}
                      style={({ pressed }) => [
                        styles.activityRow,
                        idx > 0 && {
                          borderTopWidth: borderWidth.thin,
                          borderTopColor: COLORS.border,
                        },
                        pressed && { backgroundColor: COLORS.surfaceAlt },
                        Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                      ]}
                    >
                      <Ionicons
                        name={item.icon}
                        size={17}
                        color={COLORS.primary}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.activityRowTitle}>
                          {t(item.labelKey)}
                        </Text>
                        {item.detail ? (
                          <Text style={styles.activityRowDetail} numberOfLines={1}>
                            {item.detail}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={styles.activityTime}>{item.timestamp}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          </View>

          {/* Safety Disclaimer */}
          <View style={styles.safetyCard}>
            <Ionicons
              name="shield-checkmark-outline"
              size={28}
              color={COLORS.primary}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.safetyTitle}>
                {t("dashboard.disclaimerTitle")}
              </Text>
              <Text style={styles.serviceDescription}>
                {t("dashboard.disclaimerText")}
              </Text>
            </View>
          </View>

          <Text style={styles.footer}>{t("dashboard.footer")}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors, scheme: ColorScheme) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: COLORS.background,
    },
    header: {
      backgroundColor: COLORS.bannerBg,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.bannerBorder,
      paddingVertical: 26,
    },
    greeting: {
      width: "100%",
      maxWidth: 1120,
      alignSelf: "center",
    },
    greetingTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: 14,
    },
    welcome: {
      fontSize: 28,
      fontWeight: "800",
      color: COLORS.onBanner,
    },
    headerSubtitle: {
      color: COLORS.onBannerMuted,
      fontSize: 15,
      lineHeight: 22,
      marginTop: 6,
    },
    greetingActions: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 10,
    },
    guestPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: COLORS.onBannerPillBg,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: RADIUS.full,
    },
    guestPillText: {
      color: COLORS.onBanner,
      fontSize: 12,
      fontWeight: "600",
    },
    profileBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: COLORS.onBannerBorder,
    },
    profileBtnText: {
      color: COLORS.onBanner,
      fontSize: 13,
      fontWeight: "600",
    },
    content: {
      width: "100%",
      maxWidth: 1120,
      alignSelf: "center",
      paddingVertical: 22,
    },
    searchCard: {
      backgroundColor: COLORS.surface,
      borderRadius: RADIUS.lg,
      borderWidth: 1,
      borderColor: COLORS.border,
      marginBottom: 20,
      overflow: "hidden",
      ...shadow(scheme, 1),
    },
    searchInputRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 16,
      minHeight: 54,
    },
    searchInput: {
      flex: 1,
      fontSize: 15,
      color: COLORS.text,
      paddingVertical: 12,
    },
    searchResultsWrap: {
      borderTopWidth: borderWidth.thin,
      borderTopColor: COLORS.border,
      paddingBottom: 8,
    },
    searchShortcutRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: COLORS.primaryLight,
    },
    searchShortcutText: {
      flex: 1,
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.primary,
    },
    searchGroup: {
      paddingTop: 10,
    },
    searchGroupTitle: {
      fontSize: 11,
      fontWeight: "700",
      color: COLORS.textSecondary,
      textTransform: "uppercase",
      letterSpacing: 0.4,
      paddingHorizontal: 16,
      paddingBottom: 4,
    },
    searchResultRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    searchResultTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.text,
    },
    searchResultMeta: {
      fontSize: 12,
      color: COLORS.textSecondary,
      marginTop: 1,
    },
    searchEmptyNote: {
      fontSize: 12,
      lineHeight: 18,
      color: COLORS.textSecondary,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    hero: {
      backgroundColor: COLORS.primaryLight,
      padding: 22,
      borderRadius: RADIUS.xl,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      marginBottom: 28,
      ...shadow(scheme, 1),
    },
    heroTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      marginBottom: 18,
    },
    heroIconWrap: {
      width: 60,
      height: 60,
      borderRadius: RADIUS.lg,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    heroTitle: {
      color: COLORS.primary,
      fontSize: 23,
      fontWeight: "800",
    },
    heroText: {
      color: COLORS.text,
      fontSize: 14,
      lineHeight: 22,
      marginTop: 6,
    },
    heroActions: {
      gap: 10,
    },
    heroActionsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
    },
    heroPrimaryBtn: {
      minWidth: 200,
    },
    heroSecondaryBtn: {
      minWidth: 180,
    },
    fullWidth: {
      width: "100%",
    },
    sectionHeader: {
      marginBottom: 14,
    },
    sectionTitle: {
      fontSize: 21,
      fontWeight: "800",
      color: COLORS.text,
    },
    sectionSubtitle: {
      fontSize: 13,
      lineHeight: 20,
      color: COLORS.textSecondary,
      marginTop: 3,
    },
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 14,
    },
    serviceCard: {
      backgroundColor: COLORS.surface,
      borderRadius: RADIUS.lg,
      padding: 18,
      borderWidth: 1,
      borderColor: COLORS.border,
      minHeight: 152,
      ...shadow(scheme, 1),
    },
    plannedCard: {
      backgroundColor: COLORS.surfaceAlt,
      borderRadius: RADIUS.lg,
      padding: 18,
      borderWidth: 1,
      borderColor: COLORS.border,
      minHeight: 146,
    },
    cardTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      marginBottom: 12,
    },
    iconBox: {
      backgroundColor: COLORS.primaryLight,
      width: 44,
      height: 44,
      borderRadius: RADIUS.md,
      alignItems: "center",
      justifyContent: "center",
    },
    plannedIconBox: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      width: 44,
      height: 44,
      borderRadius: RADIUS.md,
      alignItems: "center",
      justifyContent: "center",
    },
    serviceTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: COLORS.text,
    },
    plannedTitle: {
      fontSize: 15,
      fontWeight: "700",
      color: COLORS.text,
    },
    serviceDescription: {
      color: COLORS.textSecondary,
      fontSize: 13,
      lineHeight: 20,
      marginTop: 5,
    },
    panelsRow: {
      gap: 16,
      marginTop: 28,
    },
    panelsRowDesktop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "stretch",
    },
    panelCard: {
      backgroundColor: COLORS.surface,
      borderRadius: RADIUS.lg,
      borderWidth: 1,
      borderColor: COLORS.border,
      padding: 18,
      gap: 14,
      ...shadow(scheme, 1),
    },
    panelHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    panelHeaderLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      flex: 1,
    },
    panelTitle: {
      fontSize: 17,
      fontWeight: "800",
      color: COLORS.text,
    },
    panelSubtitle: {
      fontSize: 12,
      color: COLORS.textSecondary,
      marginTop: 2,
    },
    panelEmptyBox: {
      backgroundColor: COLORS.surfaceAlt,
      borderRadius: RADIUS.md,
      padding: 16,
      alignItems: "center",
      gap: 6,
      flex: 1,
      justifyContent: "center",
    },
    panelEmptyTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.text,
      textAlign: "center",
    },
    panelEmptyText: {
      fontSize: 12,
      lineHeight: 19,
      color: COLORS.textSecondary,
      textAlign: "center",
    },
    panelLinkBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      alignSelf: "flex-start",
    },
    panelLinkText: {
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.primary,
    },
    activityList: {
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.md,
      overflow: "hidden",
    },
    activityRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    activityRowTitle: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.text,
    },
    activityRowDetail: {
      fontSize: 12,
      color: COLORS.textSecondary,
    },
    activityTime: {
      fontSize: 11,
      color: COLORS.textSecondary,
    },
    safetyCard: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 14,
      backgroundColor: COLORS.surface,
      padding: 18,
      borderRadius: RADIUS.lg,
      borderWidth: 1,
      borderColor: COLORS.border,
      marginTop: 24,
      ...shadow(scheme, 1),
    },
    safetyTitle: {
      fontSize: 15,
      fontWeight: "700",
      color: COLORS.primary,
    },
    footer: {
      textAlign: "center",
      fontSize: 12,
      color: COLORS.textSecondary,
      marginVertical: 22,
    },
  });
