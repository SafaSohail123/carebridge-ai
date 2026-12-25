import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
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
import {
  getGoogleMapsUrl,
  type HospitalType,
} from "../data/hospitals";
import { usePreferences } from "../preferences/PreferencesProvider";
import {
  fetchHospitals,
  type ApiHospitalRecord,
  type HospitalFilterOptions,
} from "../services/api";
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

const PAGE_SIZE = 12;

type HospitalSortOption = "default" | "doctors_desc" | "name_asc" | "name_desc";

function getHospitalTypeBadgeTone(type: string): "good" | "info" | "neutral" {
  if (type === "charitable") return "good";
  if (type === "public") return "info";
  return "neutral";
}

function getHospitalMonogram(name: string): string {
  const paren = name.match(/\(([^)]+)\)/);
  if (paren && paren[1].length <= 5) return paren[1];
  return name
    .split(/\s+/)
    .filter((w) => w.length > 2 && w[0] === w[0].toUpperCase())
    .slice(0, 2)
    .map((w) => w[0])
    .join("");
}

export default function HospitalsScreen() {
  const COLORS = useColors();
  const { backIcon, forwardIcon } = usePreferences();
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const { width, gutter } = useResponsive();
  const isDesktop = width >= 820;
  const webPointer = Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  const [search, setSearch] = useState(typeof params.q === "string" ? params.q : "");
  const [debouncedSearch, setDebouncedSearch] = useState(
    typeof params.q === "string" ? params.q.trim() : ""
  );
  const [provinceFilter, setProvinceFilter] = useState("All");
  const [cityFilter, setCityFilter] = useState("All");
  const [areaFilter, setAreaFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState<"All" | HospitalType>("All");
  const [specialtyFilter, setSpecialtyFilter] = useState("All");
  const [serviceFilter, setServiceFilter] = useState("All");
  const [sortBy, setSortBy] = useState<HospitalSortOption>("default");
  const [expandedDepts, setExpandedDepts] = useState<Record<string, boolean>>({});

  const [items, setItems] = useState<ApiHospitalRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalIndexedDoctors, setTotalIndexedDoctors] = useState(0);
  const [filterOpts, setFilterOpts] = useState<HospitalFilterOptions>({
    provinces: [],
    cities: [],
    areas: [],
    types: ["private", "public", "charitable"],
    specialties: [],
    services: [],
  });
  const [dataMode, setDataMode] = useState<"api" | "offline">("api");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const reqCounter = useRef(0);

  useEffect(() => {
    if (typeof params.q === "string") {
      setSearch(params.q);
      setDebouncedSearch(params.q.trim());
    }
  }, [params.q]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    recordSessionActivity({
      labelKey: "activity.visitedHospitals",
      path: "/hospitals",
      icon: "business-outline",
    });
  }, []);

  const loadHospitals = useCallback(
    async (offset = 0, append = false) => {
      const reqId = ++reqCounter.current;
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const res = await fetchHospitals({
          q: debouncedSearch || undefined,
          province: provinceFilter !== "All" ? provinceFilter : undefined,
          city: cityFilter !== "All" ? cityFilter : undefined,
          area: areaFilter !== "All" ? areaFilter : undefined,
          hospital_type: typeFilter !== "All" ? typeFilter : undefined,
          specialty: specialtyFilter !== "All" ? specialtyFilter : undefined,
          service: serviceFilter !== "All" ? serviceFilter : undefined,
          sort_by: sortBy !== "default" ? sortBy : undefined,
          limit: PAGE_SIZE,
          offset,
        });
        if (reqId !== reqCounter.current) return;
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setTotal(res.total);
        setTotalIndexedDoctors(res.total_indexed_doctors);
        setFilterOpts(res.filters);
        setDataMode("api");
      } catch {
        if (reqId !== reqCounter.current) return;
        if (!append) {
          setItems([]);
          setTotal(0);
        }
        setDataMode("offline");
      } finally {
        if (reqId === reqCounter.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [
      debouncedSearch,
      provinceFilter,
      cityFilter,
      areaFilter,
      typeFilter,
      specialtyFilter,
      serviceFilter,
      sortBy,
    ]
  );

  useEffect(() => {
    loadHospitals(0, false);
  }, [loadHospitals]);

  // Dependent filter guard: reset incompatible child selections when parent narrows options
  useEffect(() => {
    if (
      cityFilter !== "All" &&
      filterOpts.cities.length > 0 &&
      !filterOpts.cities.includes(cityFilter)
    ) {
      setCityFilter("All");
    }
  }, [filterOpts.cities, cityFilter]);

  useEffect(() => {
    if (
      areaFilter !== "All" &&
      filterOpts.areas.length > 0 &&
      !filterOpts.areas.includes(areaFilter)
    ) {
      setAreaFilter("All");
    }
  }, [filterOpts.areas, areaFilter]);

  const provinceOptions = useMemo<DropdownOption[]>(
    () => (filterOpts.provinces ?? []).map((p) => ({ value: p, label: p })),
    [filterOpts.provinces]
  );

  const cityOptions = useMemo<DropdownOption[]>(
    () => filterOpts.cities.map((c) => ({ value: c, label: c })),
    [filterOpts.cities]
  );

  const areaOptions = useMemo<DropdownOption[]>(
    () => filterOpts.areas.map((a) => ({ value: a, label: a })),
    [filterOpts.areas]
  );

  const typeOptions = useMemo<DropdownOption[]>(() => {
    const labelMap: Record<string, string> = {
      private: t("hospitals.types.private"),
      public: t("hospitals.types.public"),
      charitable: t("hospitals.types.charitable"),
    };
    return filterOpts.types.map((tp) => ({
      value: tp,
      label: labelMap[tp] ?? tp,
    }));
  }, [filterOpts.types, t]);

  const specialtyOptions = useMemo<DropdownOption[]>(
    () => filterOpts.specialties.map((s) => ({ value: s, label: s })),
    [filterOpts.specialties]
  );

  const serviceOptions = useMemo<DropdownOption[]>(
    () => filterOpts.services.map((sv) => ({ value: sv, label: sv })),
    [filterOpts.services]
  );

  const sortOptions = useMemo<DropdownOption[]>(
    () => [
      { value: "default", label: t("filters.sortDefault") },
      { value: "doctors_desc", label: t("filters.sortMostDoctors") },
      { value: "name_asc", label: t("filters.sortNameAsc") },
      { value: "name_desc", label: t("filters.sortNameDesc") },
    ],
    [t]
  );

  const activeFilterCount =
    (provinceFilter !== "All" ? 1 : 0) +
    (cityFilter !== "All" ? 1 : 0) +
    (areaFilter !== "All" ? 1 : 0) +
    (typeFilter !== "All" ? 1 : 0) +
    (specialtyFilter !== "All" ? 1 : 0) +
    (serviceFilter !== "All" ? 1 : 0) +
    (sortBy !== "default" ? 1 : 0);

  const hasActiveFilters = search.trim().length > 0 || activeFilterCount > 0;

  const clearAll = () => {
    setSearch("");
    setDebouncedSearch("");
    setProvinceFilter("All");
    setCityFilter("All");
    setAreaFilter("All");
    setTypeFilter("All");
    setSpecialtyFilter("All");
    setServiceFilter("All");
    setSortBy("default");
  };

  const openUrl = (url: string) => {
    Linking.openURL(url).catch(() => {});
  };

  const hasMore = dataMode === "api" && items.length < total;

  return (
    <SafeAreaView style={styles.safeArea} edges={["left", "right"]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Top Banner */}
        <View style={styles.header}>
          <View style={[styles.headerInner, { paddingHorizontal: gutter }]}>
            <View style={styles.headerTopRow}>
              <Pressable
                accessibilityRole="button"
                style={[styles.backBtn, webPointer]}
                onPress={() => router.replace("/dashboard")}
              >
                <Ionicons name={backIcon} size={18} color={COLORS.onBanner} />
                <Text style={styles.backText}>{t("hospitals.backToDashboard")}</Text>
              </Pressable>

              <View style={styles.verifiedPill}>
                <Ionicons
                  name={
                    dataMode === "api"
                      ? "checkmark-circle-outline"
                      : "cloud-offline-outline"
                  }
                  size={15}
                  color={COLORS.onBanner}
                />
                <Text style={styles.verifiedPillText}>
                  {dataMode === "api"
                    ? t("hospitals.livePill", {
                        hospitals: total,
                        doctors: totalIndexedDoctors.toLocaleString(),
                      })
                    : t("hospitals.offlinePill")}
                </Text>
              </View>
            </View>

            <View style={styles.headerMain}>
              <View style={styles.headerIcon}>
                <Ionicons name="business-outline" size={28} color={COLORS.onBanner} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{t("hospitals.title")}</Text>
                <Text style={styles.subtitle}>{t("hospitals.subtitle")}</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={[styles.content, { paddingHorizontal: gutter }]}>
          {/* Notice */}
          <View style={styles.noticeCard}>
            <Ionicons
              name={
                dataMode === "offline"
                  ? "cloud-offline-outline"
                  : "information-circle-outline"
              }
              size={20}
              color={COLORS.accentBlue}
            />
            <Text style={styles.noticeText}>
              {dataMode === "offline"
                ? t("hospitals.offlineNotice")
                : t("hospitals.accuracyNotice")}
            </Text>
            {dataMode === "offline" && (
              <Pressable
                accessibilityRole="button"
                onPress={() => loadHospitals(0, false)}
                style={[styles.clearBtn, webPointer]}
              >
                <Text style={styles.clearBtnText}>{t("hospitals.retryBtn")}</Text>
              </Pressable>
            )}
          </View>

          {/* Search & Dropdown Filters */}
          <DirectoryFilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("hospitals.searchPlaceholder")}
            clearSearchLabel={t("hospitals.clearSearchLabel")}
            activeFilterCount={activeFilterCount}
            onClearAll={clearAll}
            resultCountText={
              !loading
                ? t("hospitals.showingCountOfTotal", {
                    shown: items.length,
                    total,
                  })
                : undefined
            }
          >
            <FilterDropdown
              label={t("hospitals.provinceFilter")}
              value={provinceFilter}
              options={provinceOptions}
              onChange={(val) => {
                setProvinceFilter(val);
                setCityFilter("All");
                setAreaFilter("All");
              }}
              allLabel={t("hospitals.all")}
              allValue="All"
              searchable={false}
            />
            <FilterDropdown
              label={t("hospitals.cityFilter")}
              value={cityFilter}
              options={cityOptions}
              onChange={(val) => {
                setCityFilter(val);
                setAreaFilter("All");
              }}
              allLabel={t("hospitals.all")}
              allValue="All"
              searchable={cityOptions.length > 7}
            />
            <FilterDropdown
              label={t("hospitals.areaFilter")}
              value={areaFilter}
              options={areaOptions}
              onChange={setAreaFilter}
              allLabel={t("hospitals.all")}
              allValue="All"
              searchable={areaOptions.length > 7}
              disabled={areaOptions.length === 0}
            />
            <FilterDropdown
              label={t("hospitals.typeFilter")}
              value={typeFilter}
              options={typeOptions}
              onChange={(val) => setTypeFilter(val as "All" | HospitalType)}
              allLabel={t("hospitals.all")}
              allValue="All"
              searchable={false}
            />
            <FilterDropdown
              label={t("hospitals.specialtyFilter")}
              value={specialtyFilter}
              options={specialtyOptions}
              onChange={setSpecialtyFilter}
              allLabel={t("hospitals.all")}
              allValue="All"
              searchable
            />
            <FilterDropdown
              label={t("hospitals.serviceFilter")}
              value={serviceFilter}
              options={serviceOptions}
              onChange={setServiceFilter}
              allLabel={t("hospitals.all")}
              allValue="All"
              searchable={serviceOptions.length > 7}
            />
            <FilterDropdown
              label={t("hospitals.sortFilter")}
              value={sortBy}
              options={sortOptions}
              onChange={(val) => setSortBy(val as HospitalSortOption)}
              allLabel={t("filters.sortDefault")}
              allValue="default"
              allowClear={false}
              searchable={false}
            />
          </DirectoryFilterBar>

          {/* Results Header */}
          <View style={styles.resultsHeader}>
            <Text style={styles.resultsCount}>
              {t("hospitals.showingCountOfTotal", {
                shown: items.length,
                total,
              })}
            </Text>
            {hasActiveFilters && (
              <Pressable
                accessibilityRole="button"
                onPress={clearAll}
                style={[styles.clearBtn, webPointer]}
              >
                <Text style={styles.clearBtnText}>{t("hospitals.clearFilters")}</Text>
              </Pressable>
            )}
          </View>

          {/* Cards */}
          {loading ? (
            <View style={styles.loadingState}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={styles.loadingText}>{t("hospitals.loadingHospitals")}</Text>
            </View>
          ) : items.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons name="business-outline" size={46} color={COLORS.textSecondary} />
              <Text style={styles.emptyTitle}>{t("hospitals.emptyTitle")}</Text>
              <Text style={styles.emptyText}>{t("hospitals.emptyText")}</Text>
              <Pressable
                accessibilityRole="button"
                style={[styles.resetBtn, webPointer]}
                onPress={clearAll}
              >
                <Text style={styles.resetBtnText}>{t("hospitals.clearFilters")}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.grid}>
              {items.map((h) => {
                const mapsUrl = getGoogleMapsUrl(h.name, h.address);
                const deptsExpanded = Boolean(expandedDepts[h.id]);
                const shownDepts = deptsExpanded ? h.departments : h.departments.slice(0, 8);
                const hiddenDepts = Math.max(0, h.departments.length - 8);
                const typeKey =
                  h.type === "public" || h.type === "charitable" ? h.type : "private";

                return (
                  <View
                    key={h.id}
                    style={[styles.card, { width: isDesktop ? "48.8%" : "100%" }]}
                  >
                    <View style={styles.cardTop}>
                      <View style={styles.monogramBox}>
                        <Text style={styles.monogramText}>
                          {getHospitalMonogram(h.name)}
                        </Text>
                      </View>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={styles.cardName}>{h.name}</Text>
                        <View style={styles.locationRow}>
                          <Ionicons
                            name="location-outline"
                            size={14}
                            color={COLORS.textSecondary}
                          />
                          <Text style={styles.locationText}>
                            {[h.area, h.city, h.province].filter(Boolean).join(", ")}
                          </Text>
                        </View>
                      </View>
                      <Badge
                        label={t(`hospitals.types.${typeKey}`)}
                        tone={getHospitalTypeBadgeTone(h.type)}
                      />
                    </View>

                    <Text selectable style={styles.addressText}>
                      {h.address}
                    </Text>

                    {/* Actual Doctor Count Banner */}
                    <View style={styles.doctorsCountBox}>
                      <View style={styles.doctorsCountLeft}>
                        <Ionicons
                          name="people-outline"
                          size={18}
                          color={h.doctor_count > 0 ? COLORS.primary : COLORS.textSecondary}
                        />
                        <Text style={styles.doctorsCountText}>
                          {h.doctor_count > 0
                            ? t("hospitals.doctorCountLabel", {
                                count: h.doctor_count.toLocaleString(),
                              })
                            : t("hospitals.noDoctorsIndexedNote")}
                        </Text>
                      </View>

                      {h.doctor_count > 0 ? (
                        <Pressable
                          accessibilityRole="link"
                          style={[styles.inlineLink, webPointer]}
                          onPress={() => router.push(`/doctors?hospital=${h.id}` as never)}
                        >
                          <Text style={styles.inlineLinkText}>
                            {t("hospitals.browseDoctorsCount", {
                              count: h.doctor_count.toLocaleString(),
                            })}
                          </Text>
                          <Ionicons name={forwardIcon} size={15} color={COLORS.primary} />
                        </Pressable>
                      ) : h.doctors_directory_url || h.appointment_url ? (
                        <Pressable
                          accessibilityRole="link"
                          style={[styles.inlineLink, webPointer]}
                          onPress={() => openUrl(h.doctors_directory_url || h.appointment_url)}
                        >
                          <Ionicons
                            name="open-outline"
                            size={15}
                            color={COLORS.accentBlue}
                          />
                          <Text style={[styles.inlineLinkText, { color: COLORS.accentBlue }]}>
                            {t("hospitals.browseOfficialDoctors")}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>

                    {/* Verified Branches */}
                    {h.branches.length > 0 && (
                      <View style={styles.tagSection}>
                        <Text style={styles.tagSectionLabel}>
                          {t("hospitals.branchesLabel")}
                        </Text>
                        <View style={styles.tagWrap}>
                          {h.branches.map((b) => (
                            <View key={b} style={styles.branchTag}>
                              <Text style={styles.branchTagText}>{b}</Text>
                            </View>
                          ))}
                        </View>
                      </View>
                    )}

                    {/* Emergency Box */}
                    <View style={styles.emergencyBox}>
                      <Ionicons name="medkit-outline" size={17} color={COLORS.primary} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.emergencyTitle}>
                          {t("hospitals.emergencyHeading")}
                        </Text>
                        <Text selectable style={styles.emergencyText}>
                          {h.emergency_info}
                        </Text>
                      </View>
                    </View>

                    {/* Contacts & Hours */}
                    <View style={styles.metaList}>
                      <View style={styles.metaRow}>
                        <Ionicons name="call-outline" size={15} color={COLORS.primary} />
                        <Text style={styles.metaLabel}>
                          {t("hospitals.contactLabel")}:
                        </Text>
                        <Pressable
                          accessibilityRole="link"
                          style={webPointer}
                          onPress={() => openUrl(`tel:${h.phone}`)}
                        >
                          <Text style={styles.metaLink}>{h.phone}</Text>
                        </Pressable>
                      </View>

                      {h.appointment_phone && h.appointment_phone !== h.phone && (
                        <View style={styles.metaRow}>
                          <Ionicons
                            name="calendar-outline"
                            size={15}
                            color={COLORS.primary}
                          />
                          <Text style={styles.metaLabel}>
                            {t("hospitals.appointmentPhoneLabel")}:
                          </Text>
                          <Pressable
                            accessibilityRole="link"
                            style={webPointer}
                            onPress={() => openUrl(`tel:${h.appointment_phone}`)}
                          >
                            <Text style={styles.metaLink}>{h.appointment_phone}</Text>
                          </Pressable>
                        </View>
                      )}

                      <View style={styles.metaRow}>
                        <Ionicons
                          name="time-outline"
                          size={15}
                          color={COLORS.textSecondary}
                        />
                        <Text style={styles.hoursText}>{h.operating_hours}</Text>
                      </View>
                    </View>

                    {/* Departments (collapsible) */}
                    <View style={styles.tagSection}>
                      <Text style={styles.tagSectionLabel}>
                        {t("hospitals.departmentsLabel")} ({h.departments.length})
                      </Text>
                      <View style={styles.tagWrap}>
                        {shownDepts.map((d) => (
                          <View key={d} style={styles.tag}>
                            <Text style={styles.tagText}>{d}</Text>
                          </View>
                        ))}
                        {hiddenDepts > 0 && (
                          <Pressable
                            accessibilityRole="button"
                            style={[styles.toggleChip, webPointer]}
                            onPress={() =>
                              setExpandedDepts((prev) => ({
                                ...prev,
                                [h.id]: !deptsExpanded,
                              }))
                            }
                          >
                            <Text style={styles.toggleChipText}>
                              {deptsExpanded
                                ? t("hospitals.showLess")
                                : t("hospitals.showMoreCount", { count: hiddenDepts })}
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    </View>

                    {/* Verified Services */}
                    <View style={styles.tagSection}>
                      <Text style={styles.tagSectionLabel}>
                        {t("hospitals.servicesLabel")}
                      </Text>
                      <View style={styles.tagWrap}>
                        {h.services.map((s) => (
                          <View key={s} style={styles.serviceTag}>
                            <Text style={styles.serviceTagText}>{s}</Text>
                          </View>
                        ))}
                      </View>
                    </View>

                    {/* Actions */}
                    <View style={styles.actionsRow}>
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => openUrl(mapsUrl)}
                        style={[styles.actionBtn, styles.actionBtnPrimary, webPointer]}
                      >
                        <Ionicons
                          name="navigate-outline"
                          size={15}
                          color={COLORS.onPrimary}
                        />
                        <Text style={styles.actionBtnPrimaryText}>
                          {t("hospitals.directionsBtn")}
                        </Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="link"
                        onPress={() => openUrl(h.website)}
                        style={[styles.actionBtn, webPointer]}
                      >
                        <Ionicons name="globe-outline" size={15} color={COLORS.primary} />
                        <Text style={styles.actionBtnText}>{t("hospitals.websiteBtn")}</Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="link"
                        onPress={() => openUrl(h.appointment_url)}
                        style={[styles.actionBtn, webPointer]}
                      >
                        <Ionicons
                          name="calendar-outline"
                          size={15}
                          color={COLORS.primary}
                        />
                        <Text style={styles.actionBtnText}>
                          {t("hospitals.appointmentBtn")}
                        </Text>
                      </Pressable>
                    </View>

                    <Text style={styles.verifiedDateFooter}>
                      {t("hospitals.lastVerifiedLabel", { date: h.last_verified_date })}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}

          {hasMore && !loading && (
            <Pressable
              accessibilityRole="button"
              style={[styles.loadMoreBtn, webPointer]}
              disabled={loadingMore}
              onPress={() => loadHospitals(items.length, true)}
            >
              {loadingMore ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <Text style={styles.loadMoreText}>
                  {t("hospitals.loadMore", { shown: items.length, total })}
                </Text>
              )}
            </Pressable>
          )}

          <Text style={styles.footer}>{t("hospitals.footer")}</Text>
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
    noticeCard: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
      backgroundColor: COLORS.lightBlueSurface,
      borderWidth: 1,
      borderColor: COLORS.lightBlueBorder,
      borderRadius: RADIUS.md,
      padding: 14,
    },
    noticeText: {
      flex: 1,
      color: COLORS.text,
      fontSize: 13,
      lineHeight: 20,
    },
    filterPanel: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.xl,
      padding: 18,
      gap: 10,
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
      marginBottom: 4,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      color: COLORS.text,
      paddingVertical: 10,
    },
    filterLabel: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.textSecondary,
      marginTop: 4,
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
    toggleChip: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: RADIUS.full,
      borderWidth: 1,
      borderColor: COLORS.primary,
      backgroundColor: COLORS.primaryLight,
    },
    toggleChipText: {
      fontSize: 11,
      fontWeight: "700",
      color: COLORS.primary,
    },
    resultsHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    resultsCount: {
      fontSize: 15,
      fontWeight: "700",
      color: COLORS.text,
    },
    clearBtn: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: COLORS.primary,
    },
    clearBtnText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.primary,
    },
    loadingState: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.xl,
      padding: 40,
      alignItems: "center",
      gap: 12,
    },
    loadingText: {
      fontSize: 14,
      color: COLORS.textSecondary,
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
      alignItems: "flex-start",
      gap: 12,
    },
    monogramBox: {
      width: 48,
      height: 48,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.primaryLight,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    monogramText: {
      fontSize: 13,
      fontWeight: "800",
      color: COLORS.primary,
    },
    cardName: {
      fontSize: 17,
      fontWeight: "800",
      color: COLORS.text,
    },
    locationRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    locationText: {
      fontSize: 13,
      color: COLORS.textSecondary,
    },
    addressText: {
      fontSize: 13,
      lineHeight: 19,
      color: COLORS.text,
    },
    doctorsCountBox: {
      backgroundColor: COLORS.primaryLight,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      borderRadius: RADIUS.md,
      padding: 12,
      gap: 8,
    },
    doctorsCountLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    doctorsCountText: {
      flex: 1,
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.text,
    },
    emergencyBox: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
      backgroundColor: COLORS.mintBg,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      borderRadius: RADIUS.md,
      padding: 11,
    },
    emergencyTitle: {
      fontSize: 12,
      fontWeight: "800",
      color: COLORS.primary,
    },
    emergencyText: {
      fontSize: 12,
      lineHeight: 18,
      color: COLORS.text,
    },
    metaList: {
      gap: 6,
    },
    metaRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      flexWrap: "wrap",
      gap: 6,
    },
    metaLabel: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.textSecondary,
    },
    metaLink: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.accentBlue,
    },
    hoursText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 18,
      color: COLORS.textSecondary,
    },
    tagSection: {
      gap: 6,
    },
    tagSectionLabel: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.textSecondary,
    },
    tagWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    branchTag: {
      backgroundColor: COLORS.mintSurface,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      borderRadius: RADIUS.full,
      paddingHorizontal: 9,
      paddingVertical: 3,
    },
    branchTagText: {
      fontSize: 11,
      fontWeight: "600",
      color: COLORS.primary,
    },
    tag: {
      backgroundColor: COLORS.surfaceAlt,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.full,
      paddingHorizontal: 9,
      paddingVertical: 3,
    },
    tagText: {
      fontSize: 11,
      color: COLORS.text,
    },
    serviceTag: {
      backgroundColor: COLORS.lightBlueSurface,
      borderWidth: 1,
      borderColor: COLORS.lightBlueBorder,
      borderRadius: RADIUS.full,
      paddingHorizontal: 9,
      paddingVertical: 3,
    },
    serviceTagText: {
      fontSize: 11,
      fontWeight: "600",
      color: COLORS.accentBlue,
    },
    inlineLink: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      alignSelf: "flex-start",
    },
    inlineLinkText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.primary,
    },
    actionsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 2,
    },
    actionBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      borderWidth: 1,
      borderColor: COLORS.primary,
      borderRadius: RADIUS.sm,
      paddingHorizontal: 11,
      paddingVertical: 8,
      backgroundColor: COLORS.surface,
    },
    actionBtnPrimary: {
      backgroundColor: COLORS.primary,
      borderColor: COLORS.primary,
    },
    actionBtnText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.primary,
    },
    actionBtnPrimaryText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.onPrimary,
    },
    verifiedDateFooter: {
      fontSize: 11,
      lineHeight: 16,
      color: COLORS.textSecondary,
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
      paddingTop: 8,
    },
    loadMoreBtn: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.primary,
      borderRadius: RADIUS.md,
      paddingVertical: 13,
      alignItems: "center",
    },
    loadMoreText: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.primary,
    },
    emptyState: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.xl,
      padding: 36,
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
    resetBtn: {
      backgroundColor: COLORS.primary,
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: RADIUS.sm,
      marginTop: 6,
    },
    resetBtnText: {
      color: COLORS.onPrimary,
      fontSize: 13,
      fontWeight: "700",
    },
    footer: {
      textAlign: "center",
      fontSize: 12,
      color: COLORS.textSecondary,
      marginVertical: 16,
    },
  });
