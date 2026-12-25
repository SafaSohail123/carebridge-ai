import React, { useEffect, useMemo, useState } from "react";
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { Badge } from "../components/ui";
import { DirectoryFilterBar } from "../components/DirectoryFilterBar";
import { FilterDropdown, type DropdownOption } from "../components/FilterDropdown";
import { RADIUS } from "../constants/carebridge";
import { LAST_VERIFIED_DATE } from "../data/hospitals";
import { VERIFIED_PHARMACIES } from "../data/pharmacies";
import { usePreferences } from "../preferences/PreferencesProvider";
import { recordSessionActivity } from "../state/activityBus";
import {
  Text,
  shadow,
  useColors,
  useResponsive,
  useThemedStyles,
  type ColorScheme,
  type ThemeColors,
} from "../theme";

export default function PharmaciesScreen() {
  const COLORS = useColors();
  const { backIcon, forwardIcon } = usePreferences();
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const { width, gutter } = useResponsive();
  const isDesktop = width >= 820;
  const webPointer = Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  const [search, setSearch] = useState(
    typeof params.q === "string" ? params.q : ""
  );
  const [cityFilter, setCityFilter] = useState("All");
  const [areaFilter, setAreaFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");
  const [deliveryFilter, setDeliveryFilter] = useState("All");
  const [serviceFilter, setServiceFilter] = useState("All");

  useEffect(() => {
    if (typeof params.q === "string") setSearch(params.q);
  }, [params.q]);

  useEffect(() => {
    recordSessionActivity({
      labelKey: "activity.visitedPharmacies",
      path: "/pharmacies",
      icon: "storefront-outline",
    });
  }, []);

  const cityOptions = useMemo<DropdownOption[]>(() => {
    const cities = Array.from(
      new Set(VERIFIED_PHARMACIES.flatMap((p) => p.cities))
    ).sort();
    return cities.map((c) => ({ value: c, label: c }));
  }, []);

  const areaOptions = useMemo<DropdownOption[]>(() => {
    const areaSet = new Set<string>();
    VERIFIED_PHARMACIES.forEach((p) => {
      if (cityFilter !== "All") {
        (p.areasByCity[cityFilter] ?? []).forEach((a) => areaSet.add(a));
      } else {
        Object.values(p.areasByCity).forEach((arr) =>
          arr.forEach((a) => areaSet.add(a))
        );
      }
    });
    return Array.from(areaSet)
      .sort()
      .map((a) => ({ value: a, label: a }));
  }, [cityFilter]);

  useEffect(() => {
    if (
      areaFilter !== "All" &&
      !areaOptions.some((opt) => opt.value === areaFilter)
    ) {
      setAreaFilter("All");
    }
  }, [areaOptions, areaFilter]);

  const typeOptions = useMemo<DropdownOption[]>(
    () => [
      { value: "online_retail_chain", label: t("pharmacies.typeOnlineRetail") },
      { value: "online_pharmacy", label: t("pharmacies.typeOnlineOnly") },
    ],
    [t]
  );

  const deliveryOptions = useMemo<DropdownOption[]>(
    () => [
      {
        value: "nationwide_express",
        label: t("pharmacies.deliveryNationwide"),
      },
      { value: "city_delivery", label: t("pharmacies.deliveryCity") },
    ],
    [t]
  );

  const serviceOptions = useMemo<DropdownOption[]>(
    () => [
      {
        value: "prescription_verification",
        label: t("pharmacies.serviceRxVerification"),
      },
      {
        value: "online_rx_upload",
        label: t("pharmacies.serviceOnlineRxUpload"),
      },
      {
        value: "pharmacist_consultation",
        label: t("pharmacies.servicePharmacistConsult"),
      },
      { value: "home_delivery", label: t("pharmacies.serviceHomeDelivery") },
    ],
    [t]
  );

  const activeFilterCount =
    (cityFilter !== "All" ? 1 : 0) +
    (areaFilter !== "All" ? 1 : 0) +
    (typeFilter !== "All" ? 1 : 0) +
    (deliveryFilter !== "All" ? 1 : 0) +
    (serviceFilter !== "All" ? 1 : 0);

  const clearAllFilters = () => {
    setSearch("");
    setCityFilter("All");
    setAreaFilter("All");
    setTypeFilter("All");
    setDeliveryFilter("All");
    setServiceFilter("All");
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return VERIFIED_PHARMACIES.filter((p) => {
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.deliveryCoverage.toLowerCase().includes(q) ||
        p.website.toLowerCase().includes(q) ||
        p.cities.some((c) => c.toLowerCase().includes(q));
      const matchesCity = cityFilter === "All" || p.cities.includes(cityFilter);
      const matchesArea =
        areaFilter === "All" ||
        (cityFilter !== "All"
          ? (p.areasByCity[cityFilter] ?? []).includes(areaFilter)
          : Object.values(p.areasByCity).some((arr) =>
              arr.includes(areaFilter)
            ));
      const matchesType = typeFilter === "All" || p.pharmacyType === typeFilter;
      const matchesDelivery =
        deliveryFilter === "All" || p.deliveryAvailability === deliveryFilter;
      const matchesService =
        serviceFilter === "All" ||
        p.services.includes(serviceFilter as (typeof p.services)[number]);
      return (
        matchesQuery &&
        matchesCity &&
        matchesArea &&
        matchesType &&
        matchesDelivery &&
        matchesService
      );
    });
  }, [search, cityFilter, areaFilter, typeFilter, deliveryFilter, serviceFilter]);

  const openUrl = (url: string) => {
    Linking.openURL(url).catch(() => {});
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["left", "right"]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Banner */}
        <View style={styles.header}>
          <View style={[styles.headerInner, { paddingHorizontal: gutter }]}>
            <View style={styles.headerTopRow}>
              <Pressable
                accessibilityRole="button"
                style={[styles.backBtn, webPointer]}
                onPress={() => router.replace("/dashboard")}
              >
                <Ionicons name={backIcon} size={18} color={COLORS.onBanner} />
                <Text style={styles.backText}>
                  {t("pharmacies.backToDashboard")}
                </Text>
              </Pressable>

              <View style={styles.verifiedPill}>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={15}
                  color={COLORS.onBanner}
                />
                <Text style={styles.verifiedPillText}>
                  {t("pharmacies.verifiedBadge", { date: LAST_VERIFIED_DATE })}
                </Text>
              </View>
            </View>

            <View style={styles.headerMain}>
              <View style={styles.headerIcon}>
                <Ionicons
                  name="storefront-outline"
                  size={28}
                  color={COLORS.onBanner}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{t("pharmacies.title")}</Text>
                <Text style={styles.subtitle}>{t("pharmacies.subtitle")}</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={[styles.content, { paddingHorizontal: gutter }]}>
          {/* Safety & Privacy Notice */}
          <View style={styles.warningCard}>
            <Ionicons
              name="shield-checkmark-outline"
              size={22}
              color={COLORS.warningText}
            />
            <Text style={styles.warningText}>
              {t("pharmacies.safetyNotice")}
            </Text>
          </View>

          {/* Search & Dropdown Filters */}
          <DirectoryFilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("pharmacies.searchPlaceholder")}
            clearSearchLabel={t("pharmacies.clearSearchLabel")}
            activeFilterCount={activeFilterCount}
            onClearAll={clearAllFilters}
            resultCountText={t("pharmacies.resultsSummary", {
              shown: filtered.length,
              total: VERIFIED_PHARMACIES.length,
            })}
          >
            <FilterDropdown
              label={t("pharmacies.cityFilter")}
              value={cityFilter}
              options={cityOptions}
              onChange={(val) => {
                setCityFilter(val);
                setAreaFilter("All");
              }}
              allLabel={t("filters.allOption")}
              allValue="All"
              searchable={false}
            />
            <FilterDropdown
              label={t("pharmacies.areaFilter")}
              value={areaFilter}
              options={areaOptions}
              onChange={setAreaFilter}
              allLabel={t("filters.allOption")}
              allValue="All"
              searchable={false}
              disabled={areaOptions.length === 0}
            />
            <FilterDropdown
              label={t("pharmacies.typeFilter")}
              value={typeFilter}
              options={typeOptions}
              onChange={setTypeFilter}
              allLabel={t("filters.allOption")}
              allValue="All"
              searchable={false}
            />
            <FilterDropdown
              label={t("pharmacies.deliveryFilter")}
              value={deliveryFilter}
              options={deliveryOptions}
              onChange={setDeliveryFilter}
              allLabel={t("filters.allOption")}
              allValue="All"
              searchable={false}
            />
            <FilterDropdown
              label={t("pharmacies.servicesFilter")}
              value={serviceFilter}
              options={serviceOptions}
              onChange={setServiceFilter}
              allLabel={t("filters.allOption")}
              allValue="All"
              searchable={false}
            />
          </DirectoryFilterBar>

          {/* Pharmacy Cards */}
          {filtered.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons
                name="storefront-outline"
                size={44}
                color={COLORS.textSecondary}
              />
              <Text style={styles.emptyTitle}>
                {t("pharmacies.emptyTitle")}
              </Text>
              <Text style={styles.emptyText}>{t("pharmacies.emptyText")}</Text>
            </View>
          ) : (
            <View style={styles.grid}>
              {filtered.map((p) => (
                <View
                  key={p.id}
                  style={[
                    styles.card,
                    { width: isDesktop ? "31.8%" : "100%" },
                  ]}
                >
                  <View style={styles.cardTop}>
                    <View style={styles.iconBox}>
                      <Ionicons
                        name="storefront-outline"
                        size={24}
                        color={COLORS.primary}
                      />
                    </View>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={styles.cardName}>{p.name}</Text>
                      <Text style={styles.cardUrl} numberOfLines={1}>
                        {p.website.replace(/^https?:\/\//, "")}
                      </Text>
                    </View>
                  </View>

                  {p.prescriptionVerification && (
                    <Badge
                      label={t("pharmacies.rxVerifyBadge")}
                      tone="good"
                    />
                  )}

                  <View style={styles.fieldBlock}>
                    <Text style={styles.fieldLabel}>
                      {t("pharmacies.deliveryLabel")}
                    </Text>
                    <Text style={styles.fieldValue}>{p.deliveryCoverage}</Text>
                  </View>

                  <View style={styles.fieldBlock}>
                    <Text style={styles.fieldLabel}>
                      {t("pharmacies.rxServiceLabel")}
                    </Text>
                    <Text style={styles.fieldValue}>
                      {p.prescriptionServiceNote}
                    </Text>
                  </View>

                  <View style={styles.fieldBlock}>
                    <Text style={styles.fieldLabel}>
                      {t("pharmacies.contactLabel")}
                    </Text>
                    <Pressable
                      accessibilityRole="link"
                      style={webPointer}
                      onPress={() => openUrl(`tel:${p.phone}`)}
                    >
                      <Text style={styles.contactLink}>{p.phone}</Text>
                    </Pressable>
                    {p.email && (
                      <Pressable
                        accessibilityRole="link"
                        style={webPointer}
                        onPress={() => openUrl(`mailto:${p.email}`)}
                      >
                        <Text style={styles.contactLink}>
                          {t("pharmacies.emailLabel")}: {p.email}
                        </Text>
                      </Pressable>
                    )}
                  </View>

                  <Pressable
                    accessibilityRole="link"
                    onPress={() => openUrl(p.website)}
                    style={[styles.visitBtn, webPointer]}
                  >
                    <Ionicons
                      name="open-outline"
                      size={16}
                      color={COLORS.onPrimary}
                    />
                    <Text style={styles.visitBtnText}>
                      {t("pharmacies.visitWebsiteBtn")}
                    </Text>
                  </Pressable>

                  <Text style={styles.verifiedFooter}>
                    {t("pharmacies.lastVerifiedLabel", {
                      date: p.lastVerifiedDate,
                    })}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* Back to Medicine Directory */}
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push("/medicines" as never)}
            style={[styles.directoryBanner, webPointer]}
          >
            <Ionicons name="medkit-outline" size={22} color={COLORS.primary} />
            <Text style={styles.directoryBannerText}>
              {t("pharmacies.backToMedicinesBtn")}
            </Text>
            <Ionicons name={forwardIcon} size={18} color={COLORS.primary} />
          </Pressable>

          <Text style={styles.footer}>{t("pharmacies.footer")}</Text>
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
    headerInner: {
      width: "100%",
      maxWidth: 1120,
      alignSelf: "center",
    },
    headerTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: 10,
      marginBottom: 16,
    },
    backBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: COLORS.onBannerBorder,
    },
    backText: {
      color: COLORS.onBanner,
      fontSize: 13,
      fontWeight: "600",
    },
    verifiedPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: COLORS.onBannerPillBg,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: RADIUS.full,
    },
    verifiedPillText: {
      color: COLORS.onBanner,
      fontSize: 12,
      fontWeight: "600",
    },
    headerMain: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
    },
    headerIcon: {
      width: 54,
      height: 54,
      borderRadius: RADIUS.lg,
      backgroundColor: COLORS.bannerIconBg,
      alignItems: "center",
      justifyContent: "center",
    },
    title: {
      color: COLORS.onBanner,
      fontSize: 28,
      fontWeight: "800",
    },
    subtitle: {
      color: COLORS.onBannerMuted,
      fontSize: 14,
      lineHeight: 21,
      marginTop: 4,
    },
    content: {
      width: "100%",
      maxWidth: 1120,
      alignSelf: "center",
      paddingVertical: 22,
      gap: 18,
    },
    warningCard: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
      backgroundColor: COLORS.warningBg,
      borderWidth: 1,
      borderColor: COLORS.warningBorder,
      borderRadius: RADIUS.md,
      padding: 14,
    },
    warningText: {
      flex: 1,
      color: COLORS.warningText,
      fontSize: 13,
      lineHeight: 20,
    },
    filterPanel: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.xl,
      padding: 18,
      gap: 12,
      ...shadow(scheme, 1),
    },
    searchBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: COLORS.lightBlueBg,
      borderWidth: 1,
      borderColor: COLORS.lightBlueBorder,
      borderRadius: RADIUS.md,
      paddingHorizontal: 14,
      minHeight: 48,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      color: COLORS.text,
      paddingVertical: 10,
    },
    chipRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: RADIUS.full,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surfaceAlt,
    },
    activeChip: {
      backgroundColor: COLORS.primary,
      borderColor: COLORS.primary,
    },
    chipText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.text,
    },
    activeChipText: {
      color: COLORS.onPrimary,
    },
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      rowGap: 16,
    },
    card: {
      backgroundColor: COLORS.surface,
      borderRadius: RADIUS.xl,
      borderWidth: 1,
      borderColor: COLORS.border,
      padding: 18,
      gap: 12,
      ...shadow(scheme, 1),
    },
    cardTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    iconBox: {
      width: 48,
      height: 48,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.primaryLight,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    cardName: {
      fontSize: 18,
      fontWeight: "800",
      color: COLORS.text,
    },
    cardUrl: {
      fontSize: 12,
      color: COLORS.accentBlue,
    },
    fieldBlock: {
      gap: 3,
    },
    fieldLabel: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.textSecondary,
    },
    fieldValue: {
      fontSize: 13,
      lineHeight: 19,
      color: COLORS.text,
    },
    contactLink: {
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.accentBlue,
      marginTop: 2,
    },
    visitBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      backgroundColor: COLORS.primary,
      borderRadius: RADIUS.sm,
      paddingVertical: 11,
      marginTop: 4,
    },
    visitBtnText: {
      color: COLORS.onPrimary,
      fontSize: 13,
      fontWeight: "700",
    },
    verifiedFooter: {
      fontSize: 11,
      color: COLORS.textSecondary,
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
      paddingTop: 8,
    },
    directoryBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: COLORS.primaryLight,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      borderRadius: RADIUS.lg,
      padding: 16,
    },
    directoryBannerText: {
      flex: 1,
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.primary,
    },
    emptyState: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.xl,
      padding: 32,
      alignItems: "center",
      gap: 10,
    },
    emptyTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: COLORS.text,
      textAlign: "center",
    },
    emptyText: {
      fontSize: 13,
      color: COLORS.textSecondary,
      textAlign: "center",
    },
    footer: {
      textAlign: "center",
      fontSize: 12,
      color: COLORS.textSecondary,
      marginVertical: 16,
    },
  });
