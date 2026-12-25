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

import { getInitials } from "../account/useAccount";
import { Badge } from "../components/ui";
import { DirectoryFilterBar } from "../components/DirectoryFilterBar";
import { FilterDropdown, type DropdownOption } from "../components/FilterDropdown";
import { RADIUS } from "../constants/carebridge";
import { getGoogleMapsUrl } from "../data/hospitals";
import { usePreferences } from "../preferences/PreferencesProvider";
import {
  fetchDoctors,
  fetchHospitals,
  type ApiDoctorRecord,
  type ApiHospitalRecord,
  type DoctorFilterOptions,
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

const PAGE_SIZE = 24;

type DoctorSortOption = "default" | "name_asc" | "name_desc";

function formatChipHospitalName(name: string): string {
  // Keep city names like (Lahore) / (Peshawar); only strip short uppercase acronyms like (AKUH), (LNH).
  return name.replace(/\s*\([A-Z]{2,6}\)/g, "").trim();
}

function cleanPhoneDisplay(raw: string): string {
  const s = (raw || "").trim();
  // Deduplicate exact repeated half-strings (e.g. LNH concatenated contact spans)
  const half = Math.floor(s.length / 2);
  if (s.length >= 16 && s.length % 2 === 0 && s.slice(0, half) === s.slice(half)) {
    return s.slice(0, half).trim();
  }
  return s;
}

export default function DoctorsScreen() {
  const COLORS = useColors();
  const { backIcon } = usePreferences();
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string; hospital?: string }>();
  const { width, gutter } = useResponsive();
  const isDesktop = width >= 820;
  const webPointer = Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  const [search, setSearch] = useState(typeof params.q === "string" ? params.q : "");
  const [debouncedSearch, setDebouncedSearch] = useState(
    typeof params.q === "string" ? params.q.trim() : ""
  );
  const [provinceFilter, setProvinceFilter] = useState("All");
  const [cityFilter, setCityFilter] = useState("All");
  const [hospitalFilter, setHospitalFilter] = useState(
    typeof params.hospital === "string" ? params.hospital : "All"
  );
  const [areaFilter, setAreaFilter] = useState("All");
  const [specialtyFilter, setSpecialtyFilter] = useState("All");
  const [consultationTypeFilter, setConsultationTypeFilter] = useState("All");
  const [consultationDayFilter, setConsultationDayFilter] = useState("All");
  const [sortBy, setSortBy] = useState<DoctorSortOption>("default");

  const [items, setItems] = useState<ApiDoctorRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [filterOpts, setFilterOpts] = useState<DoctorFilterOptions>({
    provinces: [],
    cities: [],
    areas: [],
    hospitals: [],
    branches: [],
    specialties: [],
    consultation_types: [],
    consultation_days: [],
  });
  const [allHospitals, setAllHospitals] = useState<ApiHospitalRecord[]>([]);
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
    if (typeof params.hospital === "string") {
      setHospitalFilter(params.hospital);
      setAreaFilter("All");
    }
  }, [params.hospital]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    recordSessionActivity({
      labelKey: "activity.visitedDoctors",
      path: "/doctors",
      icon: "person-outline",
    });
    fetchHospitals({ limit: 100 })
      .then((res) => setAllHospitals(res.items))
      .catch(() => setAllHospitals([]));
  }, []);

  const loadDoctors = useCallback(
    async (offset = 0, append = false) => {
      const reqId = ++reqCounter.current;
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const res = await fetchDoctors({
          q: debouncedSearch || undefined,
          province: provinceFilter !== "All" ? provinceFilter : undefined,
          city: cityFilter !== "All" ? cityFilter : undefined,
          area: areaFilter !== "All" ? areaFilter : undefined,
          hospital_id: hospitalFilter !== "All" ? hospitalFilter : undefined,
          specialty: specialtyFilter !== "All" ? specialtyFilter : undefined,
          consultation_type:
            consultationTypeFilter !== "All"
              ? consultationTypeFilter
              : undefined,
          consultation_day:
            consultationDayFilter !== "All"
              ? consultationDayFilter
              : undefined,
          sort_by: sortBy !== "default" ? sortBy : undefined,
          limit: PAGE_SIZE,
          offset,
        });
        if (reqId !== reqCounter.current) return;
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setTotal(res.total);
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
      hospitalFilter,
      specialtyFilter,
      consultationTypeFilter,
      consultationDayFilter,
      sortBy,
    ]
  );

  useEffect(() => {
    loadDoctors(0, false);
  }, [loadDoctors]);

  // Dependent cascading guards: reset incompatible child filters automatically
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
      hospitalFilter !== "All" &&
      filterOpts.hospitals.length > 0 &&
      !filterOpts.hospitals.some((h) => h.id === hospitalFilter)
    ) {
      setHospitalFilter("All");
    }
  }, [filterOpts.hospitals, hospitalFilter]);

  useEffect(() => {
    const validAreas = filterOpts.areas ?? filterOpts.branches;
    if (
      areaFilter !== "All" &&
      validAreas.length > 0 &&
      !validAreas.includes(areaFilter)
    ) {
      setAreaFilter("All");
    }
  }, [filterOpts.areas, filterOpts.branches, areaFilter]);

  useEffect(() => {
    if (
      specialtyFilter !== "All" &&
      filterOpts.specialties.length > 0 &&
      !filterOpts.specialties.includes(specialtyFilter)
    ) {
      setSpecialtyFilter("All");
    }
  }, [filterOpts.specialties, specialtyFilter]);

  useEffect(() => {
    const validDays = filterOpts.consultation_days ?? [];
    if (consultationDayFilter !== "All" && !validDays.includes(consultationDayFilter)) {
      setConsultationDayFilter("All");
    }
  }, [filterOpts.consultation_days, consultationDayFilter]);

  useEffect(() => {
    const validTypes = filterOpts.consultation_types ?? [];
    if (consultationTypeFilter !== "All" && !validTypes.includes(consultationTypeFilter)) {
      setConsultationTypeFilter("All");
    }
  }, [filterOpts.consultation_types, consultationTypeFilter]);

  const unindexedHospitalDirectories = useMemo(() => {
    return allHospitals.filter((h) => {
      if (h.doctor_count > 0) return false;
      const matchesProvince =
        provinceFilter === "All" || h.province === provinceFilter;
      const matchesCity = cityFilter === "All" || h.city === cityFilter;
      const matchesHosp = hospitalFilter === "All" || h.id === hospitalFilter;
      return matchesProvince && matchesCity && matchesHosp;
    });
  }, [allHospitals, provinceFilter, cityFilter, hospitalFilter]);

  const provinceOptions = useMemo<DropdownOption[]>(
    () => (filterOpts.provinces ?? []).map((p) => ({ value: p, label: p })),
    [filterOpts.provinces]
  );

  const cityOptions = useMemo<DropdownOption[]>(
    () => filterOpts.cities.map((c) => ({ value: c, label: c })),
    [filterOpts.cities]
  );

  const areaOptions = useMemo<DropdownOption[]>(
    () =>
      (filterOpts.areas ?? filterOpts.branches).map((a) => ({
        value: a,
        label: a,
      })),
    [filterOpts.areas, filterOpts.branches]
  );

  const hospitalOptions = useMemo<DropdownOption[]>(
    () =>
      filterOpts.hospitals.map((h) => ({
        value: h.id,
        label: formatChipHospitalName(h.name),
        subtitle: h.city,
        count: h.doctor_count > 0 ? h.doctor_count : undefined,
      })),
    [filterOpts.hospitals]
  );

  const specialtyOptions = useMemo<DropdownOption[]>(
    () => filterOpts.specialties.map((s) => ({ value: s, label: s })),
    [filterOpts.specialties]
  );

  const consultationTypeOptions = useMemo<DropdownOption[]>(() => {
    const types = filterOpts.consultation_types ?? [];
    return types.map((ct) => ({
      value: ct,
      label:
        ct === "in_person" ? t("doctors.consultationInPerson") : ct,
    }));
  }, [filterOpts.consultation_types, t]);

  const consultationDayOptions = useMemo<DropdownOption[]>(() => {
    const dayLabelMap: Record<string, string> = {
      Mon: t("doctors.days.Mon"),
      Tue: t("doctors.days.Tue"),
      Wed: t("doctors.days.Wed"),
      Thu: t("doctors.days.Thu"),
      Fri: t("doctors.days.Fri"),
      Sat: t("doctors.days.Sat"),
      Sun: t("doctors.days.Sun"),
    };
    return (filterOpts.consultation_days ?? []).map((d) => ({
      value: d,
      label: dayLabelMap[d] ?? d,
    }));
  }, [filterOpts.consultation_days, t]);

  const sortOptions = useMemo<DropdownOption[]>(
    () => [
      { value: "default", label: t("filters.sortDefaultSchedules") },
      { value: "name_asc", label: t("filters.sortNameAsc") },
      { value: "name_desc", label: t("filters.sortNameDesc") },
    ],
    [t]
  );

  const activeFilterCount =
    (provinceFilter !== "All" ? 1 : 0) +
    (cityFilter !== "All" ? 1 : 0) +
    (areaFilter !== "All" ? 1 : 0) +
    (hospitalFilter !== "All" ? 1 : 0) +
    (specialtyFilter !== "All" ? 1 : 0) +
    (consultationTypeFilter !== "All" ? 1 : 0) +
    (consultationDayFilter !== "All" ? 1 : 0) +
    (sortBy !== "default" ? 1 : 0);

  const hasActiveFilters = search.trim().length > 0 || activeFilterCount > 0;

  const clearAll = () => {
    setSearch("");
    setDebouncedSearch("");
    setProvinceFilter("All");
    setCityFilter("All");
    setAreaFilter("All");
    setHospitalFilter("All");
    setSpecialtyFilter("All");
    setConsultationTypeFilter("All");
    setConsultationDayFilter("All");
    setSortBy("default");
    if (params.hospital || params.q) {
      router.replace("/doctors" as never);
    }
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
                <Text style={styles.backText}>{t("doctors.backToDashboard")}</Text>
              </Pressable>

              <View style={styles.countPill}>
                <Ionicons
                  name={
                    dataMode === "api"
                      ? "checkmark-circle-outline"
                      : "cloud-offline-outline"
                  }
                  size={15}
                  color={COLORS.onBanner}
                />
                <Text style={styles.countPillText}>
                  {dataMode === "api"
                    ? t("doctors.verifiedCountPill", { count: total.toLocaleString() })
                    : t("doctors.offlinePill")}
                </Text>
              </View>
            </View>

            <View style={styles.headerMain}>
              <View style={styles.headerIcon}>
                <Ionicons name="person-outline" size={28} color={COLORS.onBanner} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{t("doctors.title")}</Text>
                <Text style={styles.subtitle}>{t("doctors.subtitle")}</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={[styles.content, { paddingHorizontal: gutter }]}>
          {/* Honest Notice */}
          <View style={styles.noticeCard}>
            <Ionicons
              name="shield-checkmark-outline"
              size={20}
              color={COLORS.accentBlue}
            />
            <Text style={styles.noticeText}>
              {dataMode === "offline"
                ? t("doctors.offlineNotice")
                : t("doctors.accuracyNotice")}
            </Text>
          </View>

          {/* Search & Dropdown Filters */}
          <DirectoryFilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("doctors.searchPlaceholder")}
            clearSearchLabel={t("doctors.clearSearchLabel")}
            activeFilterCount={activeFilterCount}
            onClearAll={clearAll}
            resultCountText={
              !loading
                ? t("doctors.showingCountOfTotal", {
                    shown: items.length.toLocaleString(),
                    total: total.toLocaleString(),
                  })
                : undefined
            }
          >
            <FilterDropdown
              label={t("doctors.provinceFilter")}
              value={provinceFilter}
              options={provinceOptions}
              onChange={(val) => {
                setProvinceFilter(val);
                setCityFilter("All");
                setAreaFilter("All");
                setHospitalFilter("All");
                setSpecialtyFilter("All");
              }}
              allLabel={t("doctors.all")}
              allValue="All"
              searchable={false}
            />
            <FilterDropdown
              label={t("doctors.cityFilter")}
              value={cityFilter}
              options={cityOptions}
              onChange={(val) => {
                setCityFilter(val);
                setAreaFilter("All");
                setHospitalFilter("All");
                setSpecialtyFilter("All");
              }}
              allLabel={t("doctors.all")}
              allValue="All"
              searchable={cityOptions.length > 7}
            />
            <FilterDropdown
              label={t("doctors.areaFilter")}
              value={areaFilter}
              options={areaOptions}
              onChange={setAreaFilter}
              allLabel={t("doctors.all")}
              allValue="All"
              searchable={areaOptions.length > 7}
              disabled={areaOptions.length === 0}
            />
            <FilterDropdown
              label={t("doctors.hospitalFilter")}
              value={hospitalFilter}
              options={hospitalOptions}
              onChange={(val) => {
                setHospitalFilter(val);
                setAreaFilter("All");
                setSpecialtyFilter("All");
              }}
              allLabel={t("doctors.all")}
              allValue="All"
              searchable={hospitalOptions.length > 7}
            />
            <FilterDropdown
              label={t("doctors.specialtyFilter")}
              value={specialtyFilter}
              options={specialtyOptions}
              onChange={setSpecialtyFilter}
              allLabel={t("doctors.all")}
              allValue="All"
              searchable
            />
            <FilterDropdown
              label={t("doctors.consultationTypeFilter")}
              value={consultationTypeFilter}
              options={consultationTypeOptions}
              onChange={setConsultationTypeFilter}
              allLabel={
                consultationTypeOptions.length > 0
                  ? t("doctors.all")
                  : t("filters.notPublishedInScope")
              }
              allValue="All"
              searchable={false}
              disabled={consultationTypeOptions.length === 0}
            />
            <FilterDropdown
              label={t("doctors.consultationDaysFilter")}
              value={consultationDayFilter}
              options={consultationDayOptions}
              onChange={setConsultationDayFilter}
              allLabel={
                consultationDayOptions.length > 0
                  ? t("doctors.all")
                  : t("filters.notPublishedInScope")
              }
              allValue="All"
              searchable={false}
              disabled={consultationDayOptions.length === 0}
            />
            <FilterDropdown
              label={t("doctors.sortFilter")}
              value={sortBy}
              options={sortOptions}
              onChange={(val) => setSortBy(val as DoctorSortOption)}
              allLabel={t("filters.sortDefaultSchedules")}
              allValue="default"
              allowClear={false}
              searchable={false}
            />
          </DirectoryFilterBar>

          {/* Results Header */}
          <View style={styles.resultsHeader}>
            <Text style={styles.resultsCount}>
              {t("doctors.showingCountOfTotal", {
                shown: items.length.toLocaleString(),
                total: total.toLocaleString(),
              })}
            </Text>
            {hasActiveFilters && (
              <Pressable
                accessibilityRole="button"
                onPress={clearAll}
                style={[styles.clearBtn, webPointer]}
              >
                <Text style={styles.clearBtnText}>{t("doctors.clearFilters")}</Text>
              </Pressable>
            )}
          </View>

          {/* Doctor Cards */}
          {loading ? (
            <View style={styles.loadingState}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={styles.loadingText}>{t("doctors.loadingDoctors")}</Text>
            </View>
          ) : items.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons name="person-outline" size={44} color={COLORS.textSecondary} />
              <Text style={styles.emptyTitle}>{t("doctors.emptyTitle")}</Text>
              <Text style={styles.emptyText}>{t("doctors.emptyText")}</Text>
              {hasActiveFilters && (
                <Pressable
                  accessibilityRole="button"
                  style={[styles.resetBtn, webPointer]}
                  onPress={clearAll}
                >
                  <Text style={styles.resetBtnText}>{t("doctors.clearFilters")}</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <View style={styles.grid}>
              {items.map((doc) => {
                const initials = getInitials(doc.name) ?? "DR";
                const mapsUrl = getGoogleMapsUrl(
                  doc.hospital_name,
                  doc.hospital_address || doc.clinic_location
                );

                return (
                  <View
                    key={doc.id}
                    style={[styles.card, { width: isDesktop ? "48.8%" : "100%" }]}
                  >
                    <View style={styles.cardTop}>
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{initials}</Text>
                      </View>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={styles.docName}>{doc.name}</Text>
                        {doc.role ? <Text style={styles.docRole}>{doc.role}</Text> : null}
                        <View style={styles.badgeWrap}>
                          <Badge label={doc.specialty} tone="good" />
                          {doc.sub_specialty && doc.sub_specialty !== doc.specialty ? (
                            <Badge label={doc.sub_specialty} tone="info" />
                          ) : null}
                        </View>
                      </View>
                    </View>

                    {doc.department ? (
                      <View style={styles.fieldBlock}>
                        <Text style={styles.fieldLabel}>
                          {t("doctors.departmentLabel")}
                        </Text>
                        <Text style={styles.fieldValue}>{doc.department}</Text>
                      </View>
                    ) : null}

                    <View style={styles.fieldBlock}>
                      <Text style={styles.fieldLabel}>
                        {t("doctors.qualificationsLabel")}
                      </Text>
                      <Text selectable style={styles.fieldValue}>
                        {doc.qualifications ?? t("doctors.qualificationsUnavailable")}
                      </Text>
                    </View>

                    {doc.experience ? (
                      <View style={styles.fieldBlock}>
                        <Text style={styles.fieldLabel}>
                          {t("doctors.experienceLabel")}
                        </Text>
                        <Text style={styles.fieldValue}>{doc.experience}</Text>
                      </View>
                    ) : null}

                    <View style={styles.fieldBlock}>
                      <Text style={styles.fieldLabel}>
                        {t("doctors.hospitalAffiliationLabel")}
                      </Text>
                      <Pressable
                        accessibilityRole="link"
                        style={webPointer}
                        onPress={() =>
                          router.push(
                            `/hospitals?q=${encodeURIComponent(doc.hospital_name)}` as never
                          )
                        }
                      >
                        <Text style={styles.linkText}>{doc.hospital_name}</Text>
                      </Pressable>
                    </View>

                    <View style={styles.fieldBlock}>
                      <Text style={styles.fieldLabel}>
                        {t("doctors.branchLabel")}
                      </Text>
                      <Text style={styles.fieldValue}>{doc.clinic_location}</Text>
                    </View>

                    {/* Consultation Details / Real Published Schedule */}
                    <View style={styles.consultBox}>
                      <Text style={styles.consultHeading}>
                        {doc.consultation_schedule.length > 0
                          ? t("doctors.publishedScheduleHeading")
                          : t("doctors.consultationHeading")}
                      </Text>

                      {doc.consultation_schedule.length > 0 ? (
                        <View style={styles.scheduleList}>
                          {doc.consultation_schedule.slice(0, 8).map((slot, idx) => (
                            <View key={`${doc.id}-slot-${idx}`} style={styles.scheduleRow}>
                              <Text style={styles.scheduleDay}>{slot.day}</Text>
                              <Text style={styles.scheduleTime}>
                                {slot.shift ? `${slot.shift} · ` : ""}
                                {slot.timings}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : (
                        <Text style={styles.consultItem}>
                          <Text style={styles.consultBold}>
                            {t("doctors.daysTimingsLabel")}{" "}
                          </Text>
                          {t("doctors.daysTimingsUnavailable")}
                        </Text>
                      )}

                      <Text style={styles.consultItem}>
                        <Text style={styles.consultBold}>{t("doctors.feeLabel")} </Text>
                        {doc.published_fee ?? t("doctors.feeUnavailable")}
                      </Text>
                      <Text style={styles.consultItem}>
                        <Text style={styles.consultBold}>
                          {t("doctors.contactLabel")}{" "}
                        </Text>
                        <Text
                          style={styles.linkText}
                          onPress={() =>
                            openUrl(`tel:${cleanPhoneDisplay(doc.contact_phone)}`)
                          }
                        >
                          {cleanPhoneDisplay(doc.contact_phone)}
                        </Text>
                      </Text>
                    </View>

                    <View style={styles.actionsRow}>
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => openUrl(mapsUrl)}
                        style={[styles.actionBtn, webPointer]}
                      >
                        <Ionicons
                          name="navigate-outline"
                          size={14}
                          color={COLORS.primary}
                        />
                        <Text style={styles.actionBtnText}>
                          {t("doctors.directionsBtn")}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => openUrl(doc.official_profile_url)}
                        style={[styles.actionBtn, webPointer]}
                      >
                        <Ionicons name="open-outline" size={14} color={COLORS.primary} />
                        <Text style={styles.actionBtnText}>
                          {t("doctors.officialProfileBtn")}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="link"
                        onPress={() => openUrl(doc.appointment_url)}
                        style={[styles.actionBtn, styles.actionBtnPrimary, webPointer]}
                      >
                        <Ionicons
                          name="calendar-outline"
                          size={14}
                          color={COLORS.onPrimary}
                        />
                        <Text style={styles.actionBtnPrimaryText}>
                          {t("doctors.officialBookingBtn")}
                        </Text>
                      </Pressable>
                    </View>

                    <Text style={styles.verifiedFooter}>
                      {t("doctors.lastVerifiedLabel", { date: doc.last_verified_date })}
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
              onPress={() => loadDoctors(items.length, true)}
            >
              {loadingMore ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <Text style={styles.loadMoreText}>
                  {t("doctors.loadMore", {
                    shown: items.length.toLocaleString(),
                    total: total.toLocaleString(),
                  })}
                </Text>
              )}
            </Pressable>
          )}

          {/* Official Hospital Doctor Directories (for hospitals without indexed records) */}
          {unindexedHospitalDirectories.length > 0 && (
            <View style={styles.directoriesSection}>
              <Text style={styles.sectionTitle}>
                {t("doctors.directoriesSectionTitle")}
              </Text>
              <Text style={styles.sectionSubtitle}>
                {t("doctors.directoriesSectionSubtitle")}
              </Text>

              <View style={styles.grid}>
                {unindexedHospitalDirectories.map((h) => (
                  <View
                    key={h.id}
                    style={[styles.dirCard, { width: isDesktop ? "48.8%" : "100%" }]}
                  >
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={styles.dirName}>{h.name}</Text>
                      <Text style={styles.dirMeta}>
                        {h.area}, {h.city} · {h.phone}
                      </Text>
                      <Text style={styles.dirMeta}>
                        {t("hospitals.noDoctorsIndexedNote")}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="link"
                      onPress={() => openUrl(h.doctors_directory_url || h.appointment_url)}
                      style={[styles.actionBtn, webPointer]}
                    >
                      <Ionicons name="open-outline" size={15} color={COLORS.primary} />
                      <Text style={styles.actionBtnText}>
                        {t("hospitals.browseOfficialDoctors")}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          )}

          <Text style={styles.footer}>{t("doctors.footer")}</Text>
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
    countPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: COLORS.onBannerPillBg,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: RADIUS.full,
    },
    countPillText: {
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
      paddingVertical: 5,
      borderRadius: RADIUS.full,
      borderWidth: 1,
      borderColor: COLORS.primary,
      backgroundColor: COLORS.primaryLight,
    },
    toggleChipText: {
      fontSize: 12,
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
      gap: 11,
      ...shadow(scheme, 1),
    },
    cardTop: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
    },
    avatar: {
      width: 50,
      height: 50,
      borderRadius: 25,
      backgroundColor: COLORS.primaryLight,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    avatarText: {
      fontSize: 16,
      fontWeight: "800",
      color: COLORS.primary,
    },
    docName: {
      fontSize: 17,
      fontWeight: "800",
      color: COLORS.text,
    },
    docRole: {
      fontSize: 12,
      color: COLORS.textSecondary,
    },
    badgeWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
      marginTop: 2,
    },
    fieldBlock: {
      gap: 2,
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
    linkText: {
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.accentBlue,
    },
    consultBox: {
      backgroundColor: COLORS.surfaceAlt,
      borderRadius: RADIUS.md,
      borderWidth: 1,
      borderColor: COLORS.border,
      padding: 12,
      gap: 6,
    },
    consultHeading: {
      fontSize: 12,
      fontWeight: "800",
      color: COLORS.primary,
    },
    scheduleList: {
      gap: 4,
      marginVertical: 2,
    },
    scheduleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      backgroundColor: COLORS.surface,
      borderRadius: RADIUS.sm,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    scheduleDay: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.primary,
      minWidth: 44,
    },
    scheduleTime: {
      flex: 1,
      fontSize: 12,
      color: COLORS.text,
      textAlign: "right",
    },
    consultItem: {
      fontSize: 12,
      lineHeight: 18,
      color: COLORS.textSecondary,
    },
    consultBold: {
      fontWeight: "700",
      color: COLORS.text,
    },
    actionsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    actionBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      borderWidth: 1,
      borderColor: COLORS.primary,
      borderRadius: RADIUS.sm,
      paddingHorizontal: 10,
      paddingVertical: 7,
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
    verifiedFooter: {
      fontSize: 11,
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
    directoriesSection: {
      gap: 10,
      marginTop: 12,
    },
    sectionTitle: {
      fontSize: 20,
      fontWeight: "800",
      color: COLORS.text,
    },
    sectionSubtitle: {
      fontSize: 13,
      lineHeight: 20,
      color: COLORS.textSecondary,
      marginBottom: 4,
    },
    dirCard: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.lg,
      padding: 16,
      gap: 10,
      ...shadow(scheme, 1),
    },
    dirName: {
      fontSize: 15,
      fontWeight: "700",
      color: COLORS.text,
    },
    dirMeta: {
      fontSize: 12,
      color: COLORS.textSecondary,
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
