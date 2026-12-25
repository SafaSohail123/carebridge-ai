import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  LayoutAnimation,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  UIManager,
  View,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { RADIUS } from "../constants/carebridge";
import { DirectoryFilterBar } from "../components/DirectoryFilterBar";
import { FilterDropdown, type DropdownOption } from "../components/FilterDropdown";
import { VERIFIED_PHARMACIES } from "../data/pharmacies";
import { usePreferences } from "../preferences/PreferencesProvider";
import {
  fetchMedicines,
  suggestMedicines,
  type ApiMedicineRecord,
  type MedicineSuggestResponse,
} from "../services/api";
import {
  getConfirmedPrescriptionForMedicine,
  subscribeConfirmedPrescriptions,
  type ConfirmedPrescriptionRecord,
} from "../state/prescriptionSession";
import { recordSessionActivity } from "../state/activityBus";
import {
  Text,
  TextInput,
  shadow,
  useAppTheme,
  useColors,
  useResponsive,
  useThemedStyles,
  type ColorScheme,
  type ThemeColors,
} from "../theme";
import {
  PRIMARY_CATEGORY_ORDER,
  extractDosageDetails,
  formatManufacturerName,
  getCategoryIcon,
  getCategoryLabel,
  isConfirmedOtc,
  isConfirmedRx,
} from "../utils/medicineFormat";

if (
  Platform.OS === "android" &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type PrescriptionFilter = "all" | "rx" | "otc";
type SortOption = "relevance" | "name_asc" | "name_desc";

type DisplayMedicine = {
  id: number;
  name: string;
  ingredients: string[];
  strength: string | null;
  form: string | null;
  category: string | null;
  indications: string[];
  sideEffects: string[];
  contraindications: string[];
  interactions: string[];
  warnings: string[];
  dosageAdministration: string | null;
  prescriptionStatus: string | null;
  manufacturer: string | null;
  ageRestriction: string | null;
  substitutes: string[];
  documentUrl: string | null;
  authorityType: string;
};

const PAGE_SIZE = 24;

const DEFAULT_DOSAGE_FORMS = [
  "Tablet",
  "Capsule",
  "Syrup",
  "Suspension",
  "Ointment",
  "Cream",
  "Gel",
  "Drops",
  "Injection",
  "Inhaler",
  "Sachet",
  "Powder",
  "Lotion",
  "Spray",
  "Patch",
];

function mapApiRecord(raw: ApiMedicineRecord): DisplayMedicine {
  return {
    id: raw.id,
    name: raw.name,
    ingredients: raw.ingredients ?? [],
    strength: raw.strength ?? null,
    form: raw.normalized_dosage_form ?? raw.formulation ?? null,
    category: raw.therapeutic_class ?? null,
    indications: raw.reported_uses ?? [],
    sideEffects: raw.side_effects ?? [],
    contraindications: raw.contraindications ?? [],
    interactions: raw.interactions ?? [],
    warnings: raw.warnings ?? [],
    dosageAdministration: raw.dosage_administration?.trim() || null,
    prescriptionStatus: raw.prescription_status ?? null,
    manufacturer: formatManufacturerName(raw.manufacturer),
    ageRestriction: raw.age_restriction ?? null,
    substitutes: raw.unverified_substitutes ?? [],
    documentUrl: raw.document_url ?? null,
    authorityType: raw.authority_type,
  };
}

function getRxBadge(
  COLORS: ThemeColors,
  status: string | null,
  t: (key: string) => string
) {
  if (isConfirmedRx(status)) {
    return {
      label: t("medicines.rxRequired"),
      bg: COLORS.warningBg,
      border: COLORS.warningBorder,
      text: COLORS.warningText,
    };
  }
  if (isConfirmedOtc(status)) {
    return {
      label: t("medicines.noRx"),
      bg: COLORS.mintSurface,
      border: COLORS.mintBorder,
      text: COLORS.primary,
    };
  }
  // Never display a "Not Confirmed" or "Unspecified" badge publicly.
  return null;
}

export default function MedicinesScreen() {
  const COLORS = useColors();
  const { reducedMotion } = useAppTheme();
  const { backIcon, forwardIcon, isRtl } = usePreferences();
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const { width, gutter } = useResponsive();
  const isTabletOrLarger = width >= 720;
  const webPointer = Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  const [medicines, setMedicines] = useState<DisplayMedicine[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [availableForms, setAvailableForms] = useState<string[]>(DEFAULT_DOSAGE_FORMS);
  const [availableCategories, setAvailableCategories] = useState<string[]>(PRIMARY_CATEGORY_ORDER);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [apiUnavailable, setApiUnavailable] = useState(false);

  const [search, setSearch] = useState(typeof params.q === "string" ? params.q : "");
  const [debouncedSearch, setDebouncedSearch] = useState(
    typeof params.q === "string" ? params.q.trim() : ""
  );
  const [dosageFormFilter, setDosageFormFilter] = useState("All");
  const [prescriptionFilter, setPrescriptionFilter] =
    useState<PrescriptionFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [sortBy, setSortBy] = useState<SortOption>("relevance");

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [openPharmaciesId, setOpenPharmaciesId] = useState<number | null>(null);
  const [openMoreInfoId, setOpenMoreInfoId] = useState<number | null>(null);
  const [, setRxSessionTick] = useState(0);

  useEffect(() => {
    return subscribeConfirmedPrescriptions(() => {
      setRxSessionTick((v) => v + 1);
    });
  }, []);

  // Side-by-side comparison state
  const [comparePrimary, setComparePrimary] = useState<DisplayMedicine | null>(null);
  const [compareSecondary, setCompareSecondary] = useState<DisplayMedicine | null>(null);
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  // Smart autocomplete / "Did you mean?" suggestions
  const [suggestState, setSuggestState] = useState<MedicineSuggestResponse | null>(null);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const suppressSuggestRef = useRef(false);
  const suggestCounter = useRef(0);
  const requestCounter = useRef(0);

  useEffect(() => {
    if (typeof params.q === "string" && params.q !== search) {
      setSearch(params.q);
      setDebouncedSearch(params.q.trim());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.q]);

  useEffect(() => {
    recordSessionActivity({
      labelKey: "activity.visitedMedicines",
      detail: typeof params.q === "string" ? params.q : undefined,
      path:
        typeof params.q === "string"
          ? `/medicines?q=${encodeURIComponent(params.q)}`
          : "/medicines",
      icon: "medkit-outline",
    });
  }, [params.q]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 280);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const trimmed = search.trim();
    if (suppressSuggestRef.current) {
      suppressSuggestRef.current = false;
      return;
    }
    if (trimmed.length < 2) {
      setSuggestState(null);
      setSuggestLoading(false);
      return;
    }

    const reqId = ++suggestCounter.current;
    const timer = setTimeout(async () => {
      setSuggestLoading(true);
      try {
        const res = await suggestMedicines(trimmed, {
          limit: 6,
          dosage_form: dosageFormFilter !== "All" ? dosageFormFilter : undefined,
        });
        if (reqId === suggestCounter.current) {
          setSuggestState(res);
        }
      } catch {
        if (reqId === suggestCounter.current) {
          setSuggestState(null);
        }
      } finally {
        if (reqId === suggestCounter.current) {
          setSuggestLoading(false);
        }
      }
    }, 240);

    return () => clearTimeout(timer);
  }, [search, dosageFormFilter]);

  const loadMedicines = useCallback(
    async (offset = 0, append = false) => {
      const reqId = ++requestCounter.current;
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const res = await fetchMedicines({
          q: debouncedSearch || undefined,
          category: categoryFilter !== "All" ? categoryFilter : undefined,
          prescription_status:
            prescriptionFilter !== "all" ? prescriptionFilter : undefined,
          dosage_form: dosageFormFilter !== "All" ? dosageFormFilter : undefined,
          sort_by:
            sortBy === "relevance" && !debouncedSearch ? undefined : sortBy,
          limit: PAGE_SIZE,
          offset,
        });

        if (reqId !== requestCounter.current) return;

        const mapped = res.items.map(mapApiRecord);
        setMedicines((prev) => {
          if (!append) return mapped;
          const existingIds = new Set(prev.map((m) => m.id));
          return [...prev, ...mapped.filter((m) => !existingIds.has(m.id))];
        });
        setTotalCount(res.total);
        if (res.filters.dosage_forms?.length > 0) {
          setAvailableForms(res.filters.dosage_forms);
        }
        if (res.filters.categories?.length > 0) {
          setAvailableCategories(res.filters.categories);
        }
        setApiUnavailable(false);
      } catch {
        if (reqId !== requestCounter.current) return;
        if (!append) {
          setMedicines([]);
          setTotalCount(0);
        }
        setApiUnavailable(true);
      } finally {
        if (reqId === requestCounter.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [debouncedSearch, categoryFilter, prescriptionFilter, dosageFormFilter, sortBy]
  );

  useEffect(() => {
    loadMedicines(0, false);
  }, [loadMedicines]);

  const activeFilterCount =
    (dosageFormFilter !== "All" ? 1 : 0) +
    (prescriptionFilter !== "all" ? 1 : 0) +
    (categoryFilter !== "All" ? 1 : 0) +
    (sortBy !== "relevance" ? 1 : 0);

  const hasActiveFiltersOrSearch =
    search.trim().length > 0 || activeFilterCount > 0;

  const clearAllFilters = () => {
    suppressSuggestRef.current = true;
    setSearch("");
    setDebouncedSearch("");
    setSuggestState(null);
    setDosageFormFilter("All");
    setPrescriptionFilter("all");
    setCategoryFilter("All");
    setSortBy("relevance");
  };

  const applySuggestion = (name: string, form?: string | null) => {
    suppressSuggestRef.current = true;
    setSearch(name);
    setDebouncedSearch(name);
    if (form && availableForms.includes(form)) {
      setDosageFormFilter(form);
    }
    setSuggestState(null);
  };

  const toggleExpand = (id: number) => {
    if (!reducedMotion && Platform.OS !== "web") {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const openUrl = (url: string) => {
    Linking.openURL(url).catch(() => {});
  };

  const handleAskPharmacist = (medicine: DisplayMedicine) => {
    const q = new URLSearchParams({
      medicine_id: String(medicine.id),
      medicine_name: medicine.name,
      strength: medicine.strength ?? "",
      form: medicine.form ?? "",
    });
    router.push(`/pharmacist?${q.toString()}` as never);
  };

  const handleReviewPrescription = (medicine: DisplayMedicine) => {
    const q = new URLSearchParams({
      mode: "with",
      medicine_id: String(medicine.id),
      medicine_name: medicine.name,
      strength: medicine.strength ?? "",
      form: medicine.form ?? "",
    });
    router.push(`/pharmacist?${q.toString()}` as never);
  };

  const handleSelectForCompare = (medicine: DisplayMedicine) => {
    setCompareError(null);
    if (!comparePrimary || (comparePrimary.id !== medicine.id && compareSecondary)) {
      setComparePrimary(medicine);
      setCompareSecondary(null);
      return;
    }
    if (comparePrimary.id === medicine.id) {
      setComparePrimary(null);
      setCompareSecondary(null);
      return;
    }
    setCompareSecondary(medicine);
    setCompareModalOpen(true);
  };

  const handleCompareAlternative = async (
    baseMedicine: DisplayMedicine,
    alternativeName: string
  ) => {
    setComparePrimary(baseMedicine);
    setCompareSecondary(null);
    setCompareError(null);
    setCompareLoading(true);
    setCompareModalOpen(true);
    try {
      const res = await fetchMedicines({ q: alternativeName, limit: 1 });
      if (res.items.length > 0) {
        setCompareSecondary(mapApiRecord(res.items[0]));
      } else {
        setCompareError(t("medicines.compareNoMatch"));
      }
    } catch {
      setCompareError(t("medicines.serviceUnavailableNotice"));
    } finally {
      setCompareLoading(false);
    }
  };

  const orderedCategories = useMemo(() => {
    return [
      ...PRIMARY_CATEGORY_ORDER.filter((c) => availableCategories.includes(c)),
      ...availableCategories.filter((c) => !PRIMARY_CATEGORY_ORDER.includes(c)),
    ];
  }, [availableCategories]);

  const dosageFormOptions = useMemo<DropdownOption[]>(
    () => availableForms.map((formItem) => ({ value: formItem, label: formItem })),
    [availableForms]
  );

  const prescriptionOptions = useMemo<DropdownOption[]>(
    () => [
      { value: "rx", label: t("medicines.rxRequired") },
      { value: "otc", label: t("medicines.noRx") },
    ],
    [t]
  );

  const categoryOptions = useMemo<DropdownOption[]>(
    () =>
      orderedCategories.map((cat) => ({
        value: cat,
        label: getCategoryLabel(cat, t),
      })),
    [orderedCategories, t]
  );

  const sortOptions = useMemo<DropdownOption[]>(
    () => [
      ...(debouncedSearch
        ? [{ value: "relevance", label: t("medicines.sortRelevance") }]
        : [{ value: "relevance", label: t("filters.sortDefault") }]),
      { value: "name_asc", label: t("medicines.sortNameAsc") },
      { value: "name_desc", label: t("medicines.sortNameDesc") },
    ],
    [debouncedSearch, t]
  );

  const hasMore = !apiUnavailable && medicines.length < totalCount;
  const showResultCount = hasActiveFiltersOrSearch && !loading && !apiUnavailable;

  const getSourcesNote = (authorityType: string) => {
    if (authorityType === "official_drap") return t("medicines.sourcesOfficialNote");
    if (authorityType === "drap_formulary_reference") {
      return t("medicines.sourcesFormularyNote");
    }
    return t("medicines.sourcesGeneralNote");
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["left", "right"]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Clean Compact Header */}
        <View style={styles.header}>
          <View style={[styles.headerContent, { paddingHorizontal: gutter }]}>
            <Pressable
              accessibilityRole="button"
              style={[styles.backButton, webPointer]}
              onPress={() => router.replace("/dashboard")}
            >
              <Ionicons name={backIcon} size={17} color={COLORS.onBanner} />
              <Text style={styles.backText}>{t("medicines.backToDashboard")}</Text>
            </Pressable>

            <View style={styles.headerMain}>
              <View style={styles.headerIcon}>
                <Ionicons name="medkit-outline" size={26} color={COLORS.onBanner} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.headerTitle}>{t("medicines.title")}</Text>
                <Text style={styles.headerSubtitle}>{t("medicines.subtitle")}</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={[styles.container, { paddingHorizontal: gutter }]}>
          {/* Conditional Error Banner — shown ONLY when medicine service is actually unavailable */}
          {apiUnavailable && (
            <View style={styles.errorBanner}>
              <Ionicons name="cloud-offline-outline" size={20} color={COLORS.warningText} />
              <Text style={styles.errorBannerText}>
                {t("medicines.serviceUnavailableNotice")}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => loadMedicines(0, false)}
                style={[styles.retryButton, webPointer]}
              >
                <Ionicons name="refresh" size={14} color={COLORS.primary} />
                <Text style={styles.retryText}>{t("medicines.retryBtn")}</Text>
              </Pressable>
            </View>
          )}

          {/* Smart Search & Simplified 4-Group Dropdown Filters */}
          <DirectoryFilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("medicines.searchPlaceholder")}
            clearSearchLabel={t("medicines.clearSearchLabel")}
            searchRightAccessory={
              suggestLoading && search.trim().length >= 2 ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : undefined
            }
            belowSearchContent={
              suggestState && suggestState.suggestions.length > 0 ? (
                <View style={styles.suggestBox}>
                  {suggestState.needs_confirmation &&
                    suggestState.confirmation_prompt && (
                      <View style={styles.suggestWarnRow}>
                        <Ionicons
                          name="help-circle-outline"
                          size={16}
                          color={COLORS.warningText}
                        />
                        <Text style={styles.suggestWarnText}>
                          {t("medicines.didYouMean")}{" "}
                          {suggestState.confirmation_prompt}
                        </Text>
                      </View>
                    )}

                  {suggestState.suggestions.map((item) => {
                    const meta = [
                      item.strength ?? t("medicines.strengthUnavailable"),
                      item.normalized_dosage_form ??
                        t("medicines.formUnavailable"),
                    ].join(" · ");
                    return (
                      <Pressable
                        key={`${item.id}-${item.name}`}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.suggestItem,
                          pressed && { backgroundColor: COLORS.surfaceAlt },
                          webPointer,
                        ]}
                        onPress={() =>
                          applySuggestion(item.name, item.normalized_dosage_form)
                        }
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <View style={styles.suggestTopLine}>
                            <Text style={styles.suggestName}>{item.name}</Text>
                            {item.match_type === "fuzzy" && (
                              <View style={styles.suggestFuzzyPill}>
                                <Text style={styles.suggestFuzzyText}>
                                  {t("medicines.didYouMean")}
                                </Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.suggestMeta}>
                            {meta}
                            {item.matched_field === "generic"
                              ? ` · ${t("medicines.genericSuffix")}`
                              : ""}
                          </Text>
                        </View>
                        <Ionicons
                          name={forwardIcon}
                          size={16}
                          color={COLORS.primary}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              ) : undefined
            }
            activeFilterCount={activeFilterCount}
            onClearAll={clearAllFilters}
            resultCountText={
              showResultCount
                ? `${totalCount.toLocaleString()} ${
                    totalCount === 1
                      ? t("medicines.resultSingular")
                      : t("medicines.resultPlural")
                  }`
                : undefined
            }
          >
            <FilterDropdown
              label={t("medicines.dosageFormFilter")}
              value={dosageFormFilter}
              options={dosageFormOptions}
              onChange={setDosageFormFilter}
              allLabel={t("medicines.all")}
              allValue="All"
              searchable
            />
            <FilterDropdown
              label={t("medicines.prescriptionStatusFilter")}
              value={prescriptionFilter}
              options={prescriptionOptions}
              onChange={(val) => setPrescriptionFilter(val as PrescriptionFilter)}
              allLabel={t("medicines.allMedicines")}
              allValue="all"
              searchable={false}
            />
            <FilterDropdown
              label={t("medicines.categoryFilter")}
              value={categoryFilter}
              options={categoryOptions}
              onChange={setCategoryFilter}
              allLabel={t("medicines.all")}
              allValue="All"
              searchable
            />
            <FilterDropdown
              label={t("medicines.sortByLabel")}
              value={sortBy}
              options={sortOptions}
              onChange={(val) => setSortBy(val as SortOption)}
              allLabel={
                debouncedSearch
                  ? t("medicines.sortRelevance")
                  : t("filters.sortDefault")
              }
              allValue="relevance"
              allowClear={false}
              searchable={false}
            />
          </DirectoryFilterBar>

          {/* Active Compare Bar */}
          {comparePrimary && !compareModalOpen && (
            <View style={styles.compareBar}>
              <Ionicons name="git-compare-outline" size={18} color={COLORS.primary} />
              <Text style={styles.compareBarText}>
                {comparePrimary.name} — {t("medicines.compareSelectPrompt")}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setComparePrimary(null);
                  setCompareSecondary(null);
                }}
                style={webPointer}
              >
                <Text style={styles.compareBarClear}>{t("common.cancel")}</Text>
              </Pressable>
            </View>
          )}

          {/* Results Header */}
          <View style={styles.resultsHeader}>
            <Text style={styles.sectionTitle}>
              {t("medicines.medicinesHeading")}
            </Text>
            {showResultCount && (
              <Text style={styles.resultsCount}>
                {totalCount.toLocaleString()}{" "}
                {totalCount === 1
                  ? t("medicines.resultSingular")
                  : t("medicines.resultPlural")}
              </Text>
            )}
          </View>

          {/* Results List */}
          {loading ? (
            <View style={styles.loadingState}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={styles.loadingText}>
                {t("medicines.searchingCatalog")}
              </Text>
            </View>
          ) : medicines.length === 0 && !apiUnavailable ? (
            <View style={styles.emptyState}>
              <Ionicons name="search-outline" size={46} color={COLORS.textSecondary} />
              <Text style={styles.emptyTitle}>{t("medicines.noMedicinesTitle")}</Text>
              <Text style={styles.emptyText}>{t("medicines.noMedicinesText")}</Text>
              <Text style={styles.emptyHint}>{t("medicines.noResultsHint")}</Text>
              {hasActiveFiltersOrSearch && (
                <Pressable
                  accessibilityRole="button"
                  style={[styles.resetButton, webPointer]}
                  onPress={clearAllFilters}
                >
                  <Text style={styles.resetText}>{t("medicines.clearFilters")}</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <View style={styles.grid}>
              {medicines.map((medicine) => {
                const expanded = expandedId === medicine.id;
                const rxBadge = getRxBadge(COLORS, medicine.prescriptionStatus, t);
                const categoryIcon = getCategoryIcon(medicine.category);
                const metaParts = [medicine.strength, medicine.form].filter(Boolean);
                const dosageDetails = extractDosageDetails(
                  medicine.dosageAdministration,
                  medicine.warnings
                );
                const isSelectedForCompare = comparePrimary?.id === medicine.id;
                const otcConfirmed = isConfirmedOtc(medicine.prescriptionStatus);
                const rxConfirmed = isConfirmedRx(medicine.prescriptionStatus);
                const pharmaciesOpen = openPharmaciesId === medicine.id;
                const moreInfoOpen = openMoreInfoId === medicine.id;

                const confirmedRx: ConfirmedPrescriptionRecord | null =
                  getConfirmedPrescriptionForMedicine(medicine.id, medicine.name);

                const shortUses = medicine.indications.slice(0, 3);
                const extraUses = medicine.indications.slice(3);
                const shortSideEffects = medicine.sideEffects.slice(0, 6);
                const extraSideEffects = medicine.sideEffects.slice(6);

                const hasPrecautions =
                  medicine.warnings.length > 0 ||
                  medicine.contraindications.length > 0 ||
                  Boolean(medicine.ageRestriction);

                const hasMainClinicalSections =
                  shortUses.length > 0 ||
                  shortSideEffects.length > 0 ||
                  hasPrecautions;

                const hasMoreInfo =
                  Boolean(medicine.manufacturer) ||
                  Boolean(dosageDetails.storage) ||
                  extraUses.length > 0 ||
                  extraSideEffects.length > 0 ||
                  medicine.interactions.length > 0 ||
                  medicine.substitutes.length > 0 ||
                  Boolean(medicine.documentUrl) ||
                  medicine.authorityType === "official_drap" ||
                  medicine.authorityType === "drap_formulary_reference";

                const hasOtcVerifiedDosage = Boolean(
                  medicine.dosageAdministration ||
                    dosageDetails.frequency ||
                    dosageDetails.timing ||
                    dosageDetails.food ||
                    dosageDetails.duration
                );

                return (
                  <View
                    key={medicine.id}
                    style={[
                      styles.medicineCard,
                      { width: isTabletOrLarger ? "48.6%" : "100%" },
                    ]}
                  >
                    {/* Collapsed Card Header */}
                    <View style={styles.cardHeader}>
                      <View style={styles.medicineIcon}>
                        <Ionicons
                          name={categoryIcon}
                          size={22}
                          color={COLORS.primary}
                        />
                      </View>

                      <View style={styles.medicineInfo}>
                        <Text style={styles.medicineName}>{medicine.name}</Text>
                        {medicine.ingredients.length > 0 && (
                          <Text style={styles.genericLine} numberOfLines={2}>
                            {medicine.ingredients.join(", ")}
                          </Text>
                        )}
                        {metaParts.length > 0 && (
                          <Text style={styles.medicineMeta}>
                            {metaParts.join(" · ")}
                          </Text>
                        )}
                      </View>
                    </View>

                    {/* Prescription Status Badge — ONLY when reliably confirmed */}
                    {rxBadge ? (
                      <View style={styles.statusRow}>
                        <View
                          style={[
                            styles.rxBadge,
                            {
                              backgroundColor: rxBadge.bg,
                              borderColor: rxBadge.border,
                            },
                          ]}
                        >
                          <Text
                            style={[styles.rxBadgeText, { color: rxBadge.text }]}
                          >
                            {rxBadge.label}
                          </Text>
                        </View>
                      </View>
                    ) : null}

                    {/* Collapsed Action Row */}
                    <View style={styles.cardActionsBar}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded }}
                        style={[styles.detailsButton, webPointer]}
                        onPress={() => toggleExpand(medicine.id)}
                      >
                        <Text style={styles.detailsButtonText}>
                          {expanded
                            ? t("medicines.hideDetails")
                            : t("medicines.viewDetails")}
                        </Text>
                        <Ionicons
                          name={expanded ? "chevron-up" : "chevron-down"}
                          size={16}
                          color={COLORS.primary}
                        />
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        style={[
                          styles.compareMiniBtn,
                          isSelectedForCompare && styles.compareMiniBtnActive,
                          webPointer,
                        ]}
                        onPress={() => handleSelectForCompare(medicine)}
                      >
                        <Ionicons
                          name="git-compare-outline"
                          size={14}
                          color={
                            isSelectedForCompare
                              ? COLORS.onPrimary
                              : COLORS.textSecondary
                          }
                        />
                        <Text
                          style={[
                            styles.compareMiniText,
                            isSelectedForCompare && { color: COLORS.onPrimary },
                          ]}
                        >
                          {isSelectedForCompare
                            ? t("medicines.comparingSelected")
                            : t("medicines.compareBtn")}
                        </Text>
                      </Pressable>
                    </View>

                    {/* Simplified Expanded Details */}
                    {expanded && (
                      <View style={styles.details}>
                        {/* A. Used For (short bullets, hidden when empty) */}
                        {shortUses.length > 0 && (
                          <View style={styles.detailBlock}>
                            <Text style={styles.detailTitle}>
                              {t("medicines.usedForTitle")}
                            </Text>
                            <View style={styles.bulletList}>
                              {shortUses.map((useItem, idx) => (
                                <Text
                                  key={`${useItem}-${idx}`}
                                  selectable
                                  style={styles.detailText}
                                >
                                  • {useItem}
                                </Text>
                              ))}
                            </View>
                          </View>
                        )}

                        {/* B. Dosage & Administration (no duplicate strength/form) */}
                        <View style={styles.dosageBox}>
                          <Text style={styles.detailTitle}>
                            {t("medicines.dosageSectionTitle")}
                          </Text>

                          {/* Confirmed Prescription Instructions (if reviewed in this session) */}
                          {confirmedRx ? (
                            <View style={styles.confirmedRxBox}>
                              <View style={styles.confirmedRxHeader}>
                                <Ionicons
                                  name="checkmark-circle"
                                  size={16}
                                  color={COLORS.primary}
                                />
                                <Text style={styles.confirmedRxTitle}>
                                  {t("medicines.confirmedRxBannerTitle")}
                                </Text>
                              </View>
                              {confirmedRx.strength ? (
                                <Text style={styles.dosageRowText}>
                                  <Text style={styles.dosageKey}>
                                    {t("pharmacist.rxFieldStrength")}:{" "}
                                  </Text>
                                  {confirmedRx.strength}
                                </Text>
                              ) : null}
                              {confirmedRx.quantity ? (
                                <Text style={styles.dosageRowText}>
                                  <Text style={styles.dosageKey}>
                                    {t("pharmacist.rxFieldQuantity")}:{" "}
                                  </Text>
                                  {confirmedRx.quantity}
                                </Text>
                              ) : null}
                              {confirmedRx.dosage ? (
                                <Text style={styles.dosageRowText}>
                                  <Text style={styles.dosageKey}>
                                    {t("pharmacist.rxFieldDosage")}:{" "}
                                  </Text>
                                  {confirmedRx.dosage}
                                </Text>
                              ) : null}
                              {confirmedRx.frequency ? (
                                <Text style={styles.dosageRowText}>
                                  <Text style={styles.dosageKey}>
                                    {t("pharmacist.rxFieldFrequency")}:{" "}
                                  </Text>
                                  {confirmedRx.frequency}
                                </Text>
                              ) : null}
                              {confirmedRx.timing ? (
                                <Text style={styles.dosageRowText}>
                                  <Text style={styles.dosageKey}>
                                    {t("pharmacist.rxFieldTiming")}:{" "}
                                  </Text>
                                  {confirmedRx.timing}
                                </Text>
                              ) : null}
                              {confirmedRx.duration ? (
                                <Text style={styles.dosageRowText}>
                                  <Text style={styles.dosageKey}>
                                    {t("pharmacist.rxFieldDuration")}:{" "}
                                  </Text>
                                  {confirmedRx.duration}
                                </Text>
                              ) : null}
                              {confirmedRx.foodInstructions ? (
                                <Text style={styles.dosageRowText}>
                                  <Text style={styles.dosageKey}>
                                    {t("pharmacist.rxFieldFood")}:{" "}
                                  </Text>
                                  {confirmedRx.foodInstructions}
                                </Text>
                              ) : null}
                              <Pressable
                                accessibilityRole="button"
                                style={[styles.inlineEditRxBtn, webPointer]}
                                onPress={() => handleReviewPrescription(medicine)}
                              >
                                <Ionicons
                                  name="create-outline"
                                  size={14}
                                  color={COLORS.primary}
                                />
                                <Text style={styles.inlineEditRxText}>
                                  {t("medicines.editPrescriptionBtn")}
                                </Text>
                              </Pressable>
                            </View>
                          ) : null}

                          {rxConfirmed ? (
                            <>
                              <Text style={styles.detailText}>
                                {t("medicines.rxDosageGuidance")}
                              </Text>
                              {!confirmedRx ? (
                                <Pressable
                                  accessibilityRole="button"
                                  style={[styles.reviewRxBtn, webPointer]}
                                  onPress={() =>
                                    handleReviewPrescription(medicine)
                                  }
                                >
                                  <Ionicons
                                    name="scan-outline"
                                    size={16}
                                    color={COLORS.primary}
                                  />
                                  <Text style={styles.reviewRxBtnText}>
                                    {t("medicines.reviewMyPrescriptionBtn")}
                                  </Text>
                                </Pressable>
                              ) : null}
                            </>
                          ) : otcConfirmed ? (
                            hasOtcVerifiedDosage ? (
                              <View style={{ gap: 6 }}>
                                {medicine.dosageAdministration ? (
                                  <Text selectable style={styles.detailText}>
                                    {medicine.dosageAdministration}
                                  </Text>
                                ) : null}
                                {dosageDetails.frequency ? (
                                  <Text style={styles.dosageRowText}>
                                    <Text style={styles.dosageKey}>
                                      {t("medicines.frequencyLabel")}:{" "}
                                    </Text>
                                    {dosageDetails.frequency}
                                  </Text>
                                ) : null}
                                {dosageDetails.timing ? (
                                  <Text style={styles.dosageRowText}>
                                    <Text style={styles.dosageKey}>
                                      {t("medicines.timingLabel")}:{" "}
                                    </Text>
                                    {dosageDetails.timing}
                                  </Text>
                                ) : null}
                                {dosageDetails.food ? (
                                  <Text style={styles.dosageRowText}>
                                    <Text style={styles.dosageKey}>
                                      {t("medicines.foodInstructionsLabel")}:{" "}
                                    </Text>
                                    {dosageDetails.food}
                                  </Text>
                                ) : null}
                                {dosageDetails.duration ? (
                                  <Text style={styles.dosageRowText}>
                                    <Text style={styles.dosageKey}>
                                      {t("medicines.durationLimitLabel")}:{" "}
                                    </Text>
                                    {dosageDetails.duration}
                                  </Text>
                                ) : null}
                              </View>
                            ) : (
                              <Text style={styles.detailText}>
                                {t("medicines.otcDosageFallback")}
                              </Text>
                            )
                          ) : (
                            <View style={{ gap: 6 }}>
                              <Text style={styles.detailText}>
                                {t("medicines.unknownRxGuidance")}
                              </Text>
                              {medicine.dosageAdministration ? (
                                <Text selectable style={styles.detailMuted}>
                                  {medicine.dosageAdministration}
                                </Text>
                              ) : null}
                            </View>
                          )}
                        </View>

                        {/* C. Side Effects (hidden when empty) */}
                        {shortSideEffects.length > 0 && (
                          <View style={styles.detailBlock}>
                            <Text style={styles.detailTitle}>
                              {t("medicines.sideEffectsTitle")}
                            </Text>
                            <View style={styles.tagWrap}>
                              {shortSideEffects.map((effect) => (
                                <View key={effect} style={styles.effectTag}>
                                  <Text style={styles.effectTagText}>
                                    {effect}
                                  </Text>
                                </View>
                              ))}
                            </View>
                          </View>
                        )}

                        {/* D. Precautions (hidden when empty; always keeps warnings visible) */}
                        {hasPrecautions && (
                          <View style={styles.detailBlock}>
                            <Text style={styles.detailTitle}>
                              {t("medicines.precautionsTitle")}
                            </Text>

                            {medicine.warnings.length > 0 && (
                              <View style={styles.warningBox}>
                                <Ionicons
                                  name="warning-outline"
                                  size={17}
                                  color={COLORS.warningText}
                                />
                                <Text
                                  selectable
                                  style={[styles.warningText, { flex: 1 }]}
                                >
                                  {medicine.warnings.join(" ")}
                                </Text>
                              </View>
                            )}

                            {medicine.contraindications.length > 0 && (
                              <Text selectable style={styles.detailText}>
                                <Text style={styles.dosageKey}>
                                  {t("medicines.contraindications")}:{" "}
                                </Text>
                                {medicine.contraindications.join(" · ")}
                              </Text>
                            )}

                            {medicine.ageRestriction ? (
                              <Text selectable style={styles.detailText}>
                                <Text style={styles.dosageKey}>
                                  {t("medicines.ageRestrictionLabel")}:{" "}
                                </Text>
                                {medicine.ageRestriction}
                              </Text>
                            ) : null}
                          </View>
                        )}

                        {/* Combined single notice if clinical sections are sparse */}
                        {!hasMainClinicalSections && (
                          <Text style={styles.detailMuted}>
                            {t("medicines.limitedCatalogInfoNotice")}
                          </Text>
                        )}

                        {/* E. Online Pharmacies */}
                        <View style={styles.pharmacyGuideBox}>
                          <Text style={styles.detailTitle}>
                            {t("medicines.onlinePharmaciesHeading")}
                          </Text>

                          {otcConfirmed ? (
                            <>
                              <Pressable
                                accessibilityRole="button"
                                style={[styles.pharmacyToggleBtn, webPointer]}
                                onPress={() =>
                                  setOpenPharmaciesId(
                                    pharmaciesOpen ? null : medicine.id
                                  )
                                }
                              >
                                <Ionicons
                                  name="storefront-outline"
                                  size={16}
                                  color={COLORS.primary}
                                />
                                <Text style={styles.pharmacyToggleText}>
                                  {pharmaciesOpen
                                    ? t("medicines.hidePharmacies")
                                    : t("medicines.viewPharmaciesBtn")}
                                </Text>
                                <Ionicons
                                  name={
                                    pharmaciesOpen
                                      ? "chevron-up"
                                      : "chevron-down"
                                  }
                                  size={15}
                                  color={COLORS.primary}
                                />
                              </Pressable>

                              {pharmaciesOpen && (
                                <View style={styles.pharmacyList}>
                                  {VERIFIED_PHARMACIES.map((p) => (
                                    <Pressable
                                      key={p.id}
                                      accessibilityRole="link"
                                      style={[styles.pharmacyRow, webPointer]}
                                      onPress={() => openUrl(p.website)}
                                    >
                                      <View style={{ flex: 1, gap: 2 }}>
                                        <Text style={styles.pharmacyRowName}>
                                          {p.name}
                                        </Text>
                                        <Text
                                          style={styles.pharmacyRowMeta}
                                          numberOfLines={2}
                                        >
                                          {p.deliveryCoverage}
                                        </Text>
                                        <Text style={styles.pharmacyRowPhone}>
                                          {p.phone}
                                        </Text>
                                      </View>
                                      <Ionicons
                                        name="open-outline"
                                        size={16}
                                        color={COLORS.primary}
                                      />
                                    </Pressable>
                                  ))}
                                </View>
                              )}
                            </>
                          ) : (
                            <View style={{ gap: 8 }}>
                              <Text style={styles.detailMuted}>
                                {rxConfirmed
                                  ? t("medicines.rxPharmacyShortNote")
                                  : t("medicines.unknownPharmacyShortNote")}
                              </Text>
                              <Pressable
                                accessibilityRole="link"
                                style={[styles.pharmacyLinkBtn, webPointer]}
                                onPress={() =>
                                  router.push("/pharmacies" as never)
                                }
                              >
                                <Ionicons
                                  name="storefront-outline"
                                  size={15}
                                  color={COLORS.primary}
                                />
                                <Text style={styles.pharmacyLinkText}>
                                  {t("medicines.viewPharmaciesBtn")}
                                </Text>
                              </Pressable>
                            </View>
                          )}
                        </View>

                        {/* Optional Expandable More Information */}
                        {hasMoreInfo && (
                          <View style={styles.sourcesAccordion}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityState={{ expanded: moreInfoOpen }}
                              style={[styles.sourcesToggle, webPointer]}
                              onPress={() =>
                                setOpenMoreInfoId(
                                  moreInfoOpen ? null : medicine.id
                                )
                              }
                            >
                              <Ionicons
                                name="information-circle-outline"
                                size={16}
                                color={COLORS.primary}
                              />
                              <Text style={styles.moreInfoToggleText}>
                                {t("medicines.moreInformationTitle")}
                              </Text>
                              <Ionicons
                                name={
                                  moreInfoOpen ? "chevron-up" : "chevron-down"
                                }
                                size={15}
                                color={COLORS.textSecondary}
                              />
                            </Pressable>

                            {moreInfoOpen && (
                              <View style={styles.sourcesBody}>
                                {medicine.manufacturer ? (
                                  <Text style={styles.dosageRowText}>
                                    <Text style={styles.dosageKey}>
                                      {t("medicines.manufacturerLabel")}:{" "}
                                    </Text>
                                    {medicine.manufacturer}
                                  </Text>
                                ) : null}

                                {dosageDetails.storage ? (
                                  <Text style={styles.dosageRowText}>
                                    <Text style={styles.dosageKey}>
                                      {t("medicines.storageLabel")}:{" "}
                                    </Text>
                                    {dosageDetails.storage}
                                  </Text>
                                ) : null}

                                {extraUses.length > 0 && (
                                  <View style={styles.detailSubBlock}>
                                    <Text style={styles.subLabel}>
                                      {t("medicines.additionalUsesLabel")}
                                    </Text>
                                    <Text selectable style={styles.detailText}>
                                      {extraUses.join(" · ")}
                                    </Text>
                                  </View>
                                )}

                                {extraSideEffects.length > 0 && (
                                  <View style={styles.detailSubBlock}>
                                    <Text style={styles.subLabel}>
                                      {t("medicines.detailedSideEffectsLabel")}
                                    </Text>
                                    <Text selectable style={styles.detailText}>
                                      {extraSideEffects.join(" · ")}
                                    </Text>
                                  </View>
                                )}

                                {medicine.interactions.length > 0 && (
                                  <View style={styles.detailSubBlock}>
                                    <Text style={styles.subLabel}>
                                      {t("medicines.interactions")}
                                    </Text>
                                    <Text selectable style={styles.detailText}>
                                      {medicine.interactions.join(" · ")}
                                    </Text>
                                  </View>
                                )}

                                {medicine.substitutes.length > 0 && (
                                  <View style={styles.detailSubBlock}>
                                    <Text style={styles.subLabel}>
                                      {t("medicines.alternativesTitle")}
                                    </Text>
                                    <Text style={styles.altWarningText}>
                                      {t("medicines.alternativesUnverifiedNote")}
                                    </Text>
                                    <View style={styles.tagWrap}>
                                      {medicine.substitutes.map((alt) => (
                                        <Pressable
                                          key={alt}
                                          accessibilityRole="button"
                                          style={[styles.altChip, webPointer]}
                                          onPress={() =>
                                            handleCompareAlternative(
                                              medicine,
                                              alt
                                            )
                                          }
                                        >
                                          <Text style={styles.altChipText}>
                                            {alt}
                                          </Text>
                                          <Ionicons
                                            name="git-compare-outline"
                                            size={13}
                                            color={COLORS.primary}
                                          />
                                        </Pressable>
                                      ))}
                                    </View>
                                  </View>
                                )}

                                <View style={styles.detailSubBlock}>
                                  <Text style={styles.subLabel}>
                                    {t("medicines.officialReferencesLabel")}
                                  </Text>
                                  <Text style={styles.detailMuted}>
                                    {getSourcesNote(medicine.authorityType)}
                                  </Text>
                                  {medicine.documentUrl ? (
                                    <Pressable
                                      accessibilityRole="link"
                                      style={[styles.pdfLinkBtn, webPointer]}
                                      onPress={() =>
                                        openUrl(medicine.documentUrl!)
                                      }
                                    >
                                      <Ionicons
                                        name="open-outline"
                                        size={15}
                                        color={COLORS.primary}
                                      />
                                      <Text style={styles.pdfLinkText}>
                                        {t("medicines.openOfficialPdf")}
                                      </Text>
                                    </Pressable>
                                  ) : null}
                                </View>
                              </View>
                            )}
                          </View>
                        )}

                        {/* Ask AI Pharmacist CTA */}
                        <Pressable
                          accessibilityRole="button"
                          style={[styles.askAiBtn, webPointer]}
                          onPress={() => handleAskPharmacist(medicine)}
                        >
                          <Ionicons
                            name="chatbubbles-outline"
                            size={18}
                            color={COLORS.onPrimary}
                          />
                          <Text style={styles.askAiBtnText}>
                            {t("medicines.askPharmacistBtn")}
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {/* Pagination: Load More */}
          {hasMore && !loading && (
            <Pressable
              accessibilityRole="button"
              style={[styles.loadMoreBtn, webPointer]}
              onPress={() => loadMedicines(medicines.length, true)}
              disabled={loadingMore}
            >
              {loadingMore ? (
                <ActivityIndicator color={COLORS.primary} size="small" />
              ) : (
                <Text style={styles.loadMoreText}>
                  {hasActiveFiltersOrSearch
                    ? t("medicines.loadMore", {
                        shown: medicines.length.toLocaleString(),
                        total: totalCount.toLocaleString(),
                      })
                    : t("medicines.loadMoreSimple")}
                </Text>
              )}
            </Pressable>
          )}

          {/* Verified Online Pharmacies Banner */}
          <Pressable
            accessibilityRole="link"
            style={[styles.pharmaciesBanner, webPointer]}
            onPress={() => router.push("/pharmacies" as never)}
          >
            <View style={styles.pharmaciesBannerIcon}>
              <Ionicons
                name="storefront-outline"
                size={22}
                color={COLORS.primary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.pharmaciesBannerTitle}>
                {t("medicines.pharmaciesBannerTitle")}
              </Text>
              <Text style={styles.disclaimerText}>
                {t("medicines.pharmaciesBannerText")}
              </Text>
            </View>
            <Ionicons name={forwardIcon} size={18} color={COLORS.primary} />
          </Pressable>

          {/* Safety Disclaimer */}
          <View style={styles.disclaimer}>
            <Ionicons
              name="shield-checkmark-outline"
              size={22}
              color={COLORS.primary}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.disclaimerTitle}>
                {t("medicines.safetyTitle")}
              </Text>
              <Text style={styles.disclaimerText}>
                {t("medicines.safetyText")}
              </Text>
            </View>
          </View>

          <Text style={styles.footer}>{t("medicines.footer")}</Text>
        </View>
      </ScrollView>

      {/* Side-by-Side Medicine Comparison Modal */}
      <Modal
        visible={compareModalOpen}
        transparent
        animationType="none"
        onRequestClose={() => setCompareModalOpen(false)}
      >
        <View style={[styles.modalBackdrop, { direction: isRtl ? "rtl" : "ltr" }]}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {t("medicines.compareModalTitle")}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common.close")}
                style={webPointer}
                onPress={() => setCompareModalOpen(false)}
              >
                <Ionicons name="close" size={22} color={COLORS.text} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 480 }}>
              <View style={styles.compareWarnBox}>
                <Ionicons
                  name="warning-outline"
                  size={18}
                  color={COLORS.warningText}
                />
                <Text style={styles.warningText}>
                  {t("medicines.comparePharmacistWarning")}
                </Text>
              </View>

              {compareLoading ? (
                <View style={{ padding: 28, alignItems: "center", gap: 10 }}>
                  <ActivityIndicator size="large" color={COLORS.primary} />
                  <Text style={styles.detailMuted}>
                    {t("medicines.compareLoading")}
                  </Text>
                </View>
              ) : compareError ? (
                <Text style={[styles.detailText, { padding: 16 }]}>
                  {compareError}
                </Text>
              ) : comparePrimary && compareSecondary ? (
                <View style={styles.compareTable}>
                  {(
                    [
                      {
                        label: t("medicines.compareFieldMedicine"),
                        a: comparePrimary.name,
                        b: compareSecondary.name,
                      },
                      {
                        label: t("medicines.compareFieldGeneric"),
                        a:
                          comparePrimary.ingredients.join(", ") ||
                          t("medicines.compareNotListed"),
                        b:
                          compareSecondary.ingredients.join(", ") ||
                          t("medicines.compareNotListed"),
                      },
                      {
                        label: t("medicines.compareFieldStrength"),
                        a:
                          comparePrimary.strength ??
                          t("medicines.compareNotListed"),
                        b:
                          compareSecondary.strength ??
                          t("medicines.compareNotListed"),
                      },
                      {
                        label: t("medicines.compareFieldForm"),
                        a:
                          comparePrimary.form ?? t("medicines.compareNotListed"),
                        b:
                          compareSecondary.form ??
                          t("medicines.compareNotListed"),
                      },
                      {
                        label: t("medicines.compareFieldRx"),
                        a:
                          getRxBadge(COLORS, comparePrimary.prescriptionStatus, t)
                            ?.label ?? t("medicines.compareRxConfirm"),
                        b:
                          getRxBadge(
                            COLORS,
                            compareSecondary.prescriptionStatus,
                            t
                          )?.label ?? t("medicines.compareRxConfirm"),
                      },
                      {
                        label: t("medicines.compareFieldManufacturer"),
                        a:
                          comparePrimary.manufacturer ??
                          t("medicines.compareNotListed"),
                        b:
                          compareSecondary.manufacturer ??
                          t("medicines.compareNotListed"),
                      },
                    ] as const
                  ).map((row) => (
                    <View key={row.label} style={styles.compareRow}>
                      <Text style={styles.compareRowLabel}>{row.label}</Text>
                      <View style={styles.compareCols}>
                        <Text style={styles.compareCell}>{row.a}</Text>
                        <Text style={styles.compareCell}>{row.b}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
            </ScrollView>

            <View style={styles.modalFooter}>
              <Pressable
                accessibilityRole="button"
                style={[styles.clearAllBtn, webPointer]}
                onPress={() => {
                  setComparePrimary(null);
                  setCompareSecondary(null);
                  setCompareModalOpen(false);
                }}
              >
                <Text style={styles.clearAllBtnText}>
                  {t("medicines.clearComparison")}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
      paddingVertical: 22,
    },
    headerContent: {
      width: "100%",
      maxWidth: 1120,
      alignSelf: "center",
      gap: 14,
    },
    backButton: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 7,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: COLORS.onBannerBorder,
    },
    backText: {
      color: COLORS.onBanner,
      fontSize: 13,
      fontWeight: "600",
    },
    headerMain: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
    },
    headerIcon: {
      backgroundColor: COLORS.bannerIconBg,
      width: 50,
      height: 50,
      borderRadius: RADIUS.lg,
      alignItems: "center",
      justifyContent: "center",
    },
    headerTitle: {
      color: COLORS.onBanner,
      fontSize: 27,
      fontWeight: "800",
    },
    headerSubtitle: {
      color: COLORS.onBannerMuted,
      fontSize: 14,
      marginTop: 3,
      lineHeight: 20,
    },
    container: {
      width: "100%",
      maxWidth: 1120,
      alignSelf: "center",
      paddingVertical: 20,
      gap: 16,
    },
    errorBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: COLORS.warningBg,
      borderWidth: 1,
      borderColor: COLORS.warningBorder,
      borderRadius: RADIUS.md,
      padding: 13,
    },
    errorBannerText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      color: COLORS.warningText,
    },
    retryButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.primary,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: RADIUS.sm,
    },
    retryText: {
      color: COLORS.primary,
      fontSize: 12,
      fontWeight: "700",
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
      backgroundColor: COLORS.lightBlueBg,
      borderWidth: 1,
      borderColor: COLORS.lightBlueBorder,
      borderRadius: RADIUS.md,
      paddingHorizontal: 14,
      minHeight: 50,
      gap: 10,
    },
    searchInput: {
      flex: 1,
      fontSize: 15,
      color: COLORS.text,
      paddingVertical: 11,
    },
    suggestBox: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.md,
      overflow: "hidden",
    },
    suggestWarnRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: COLORS.warningBg,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.warningBorder,
    },
    suggestWarnText: {
      flex: 1,
      fontSize: 12,
      color: COLORS.warningText,
      fontWeight: "600",
    },
    suggestItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
    },
    suggestTopLine: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 6,
    },
    suggestName: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.text,
    },
    suggestFuzzyPill: {
      backgroundColor: COLORS.primaryLight,
      borderRadius: RADIUS.full,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    suggestFuzzyText: {
      fontSize: 11,
      fontWeight: "700",
      color: COLORS.primary,
    },
    suggestMeta: {
      fontSize: 12,
      color: COLORS.textSecondary,
    },
    mobileFilterBar: {
      marginTop: 2,
    },
    mobileFilterToggle: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 9,
      paddingHorizontal: 12,
      borderRadius: RADIUS.md,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surfaceAlt,
    },
    mobileFilterToggleText: {
      flex: 1,
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.primary,
    },
    filterCountPill: {
      backgroundColor: COLORS.primary,
      borderRadius: RADIUS.full,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    filterCountText: {
      fontSize: 11,
      fontWeight: "700",
      color: COLORS.onPrimary,
    },
    filtersGroupWrap: {
      gap: 8,
      marginTop: 4,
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
      gap: 7,
    },
    filterChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: RADIUS.full,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surfaceAlt,
    },
    activeFilterChip: {
      backgroundColor: COLORS.primary,
      borderColor: COLORS.primary,
    },
    filterChipText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.text,
    },
    activeFilterChipText: {
      color: COLORS.onPrimary,
    },
    toggleMoreChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: RADIUS.full,
      borderWidth: 1,
      borderColor: COLORS.primary,
      backgroundColor: COLORS.primaryLight,
    },
    toggleMoreChipText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.primary,
    },
    clearAllBtn: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: COLORS.primary,
      marginTop: 6,
    },
    clearAllBtnText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.primary,
    },
    compareBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: COLORS.primaryLight,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      borderRadius: RADIUS.md,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    compareBarText: {
      flex: 1,
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.text,
    },
    compareBarClear: {
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.primary,
    },
    resultsHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    sectionTitle: {
      fontSize: 20,
      fontWeight: "800",
      color: COLORS.text,
    },
    resultsCount: {
      fontSize: 14,
      fontWeight: "600",
      color: COLORS.textSecondary,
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
      rowGap: 14,
    },
    medicineCard: {
      backgroundColor: COLORS.surface,
      borderRadius: RADIUS.xl,
      borderWidth: 1,
      borderColor: COLORS.border,
      padding: 18,
      gap: 12,
      ...shadow(scheme, 1),
    },
    cardHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
    },
    medicineIcon: {
      width: 44,
      height: 44,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.primaryLight,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    medicineInfo: {
      flex: 1,
      gap: 2,
    },
    medicineName: {
      fontSize: 17,
      fontWeight: "800",
      color: COLORS.text,
    },
    genericLine: {
      fontSize: 13,
      color: COLORS.textSecondary,
    },
    medicineMeta: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.accentBlue,
    },
    statusRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: 8,
    },
    rxBadge: {
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: RADIUS.full,
      borderWidth: 1,
    },
    rxBadgeText: {
      fontSize: 11.5,
      fontWeight: "700",
    },
    categoryText: {
      fontSize: 12,
      color: COLORS.textSecondary,
    },
    cardActionsBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
      paddingTop: 10,
    },
    detailsButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingVertical: 4,
    },
    detailsButtonText: {
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.primary,
    },
    compareMiniBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: RADIUS.full,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surfaceAlt,
    },
    compareMiniBtnActive: {
      backgroundColor: COLORS.primary,
      borderColor: COLORS.primary,
    },
    compareMiniText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.textSecondary,
    },
    details: {
      gap: 14,
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
      paddingTop: 14,
    },
    detailBlock: {
      gap: 6,
    },
    detailSubBlock: {
      gap: 2,
      marginTop: 6,
    },
    detailTitle: {
      fontSize: 14,
      fontWeight: "800",
      color: COLORS.primary,
    },
    subLabel: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.text,
    },
    detailText: {
      fontSize: 13,
      lineHeight: 20,
      color: COLORS.text,
    },
    detailMuted: {
      fontSize: 12.5,
      lineHeight: 18,
      color: COLORS.textSecondary,
    },
    dosageBox: {
      backgroundColor: COLORS.lightBlueBg,
      borderWidth: 1,
      borderColor: COLORS.lightBlueBorder,
      borderRadius: RADIUS.md,
      padding: 13,
      gap: 7,
    },
    dosageRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    dosageKey: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.text,
    },
    dosageVal: {
      fontSize: 12.5,
      color: COLORS.text,
      flexShrink: 1,
    },
    dosageTextBlock: {
      gap: 2,
    },
    tagWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    },
    effectTag: {
      backgroundColor: COLORS.surfaceAlt,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.full,
      paddingHorizontal: 9,
      paddingVertical: 3,
    },
    effectTagText: {
      fontSize: 12,
      color: COLORS.text,
    },
    warningBox: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      backgroundColor: COLORS.warningBg,
      borderWidth: 1,
      borderColor: COLORS.warningBorder,
      borderRadius: RADIUS.md,
      padding: 10,
      marginTop: 4,
    },
    warningHeading: {
      fontSize: 12.5,
      fontWeight: "800",
      color: COLORS.warningText,
    },
    warningText: {
      fontSize: 12.5,
      lineHeight: 18,
      color: COLORS.warningText,
    },
    altWarningText: {
      fontSize: 12,
      lineHeight: 17,
      color: COLORS.warningText,
      backgroundColor: COLORS.warningBg,
      borderWidth: 1,
      borderColor: COLORS.warningBorder,
      borderRadius: RADIUS.sm,
      padding: 8,
    },
    altChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      backgroundColor: COLORS.surfaceAlt,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      borderRadius: RADIUS.full,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    altChipText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.primary,
    },
    pharmacyGuideBox: {
      backgroundColor: COLORS.surfaceAlt,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.md,
      padding: 12,
      gap: 8,
    },
    pharmacyToggleBtn: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 7,
      backgroundColor: COLORS.primaryLight,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: RADIUS.sm,
    },
    pharmacyToggleText: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.primary,
    },
    pharmacyList: {
      gap: 8,
      marginTop: 4,
    },
    pharmacyRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.sm,
      padding: 10,
    },
    pharmacyRowName: {
      fontSize: 13.5,
      fontWeight: "700",
      color: COLORS.text,
    },
    pharmacyRowMeta: {
      fontSize: 11.5,
      color: COLORS.textSecondary,
    },
    pharmacyRowPhone: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.accentBlue,
    },
    pharmacyLinkBtn: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: RADIUS.sm,
      borderWidth: 1,
      borderColor: COLORS.primary,
      backgroundColor: COLORS.surface,
    },
    pharmacyLinkText: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.primary,
    },
    sourcesAccordion: {
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.surfaceAlt,
      overflow: "hidden",
    },
    sourcesToggle: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    sourcesToggleText: {
      flex: 1,
      fontSize: 12.5,
      fontWeight: "600",
      color: COLORS.textSecondary,
    },
    moreInfoToggleText: {
      flex: 1,
      fontSize: 13,
      fontWeight: "700",
      color: COLORS.primary,
    },
    bulletList: {
      gap: 4,
    },
    dosageRowText: {
      fontSize: 13,
      lineHeight: 19,
      color: COLORS.text,
    },
    confirmedRxBox: {
      backgroundColor: COLORS.mintSurface,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      borderRadius: RADIUS.sm,
      padding: 10,
      gap: 4,
      marginBottom: 4,
    },
    confirmedRxHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginBottom: 2,
    },
    confirmedRxTitle: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.primary,
    },
    inlineEditRxBtn: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 5,
      marginTop: 4,
      paddingVertical: 3,
    },
    inlineEditRxText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.primary,
    },
    reviewRxBtn: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 7,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.primary,
      borderRadius: RADIUS.sm,
      paddingHorizontal: 12,
      paddingVertical: 8,
      marginTop: 4,
    },
    reviewRxBtnText: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.primary,
    },
    sourcesBody: {
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
      backgroundColor: COLORS.surface,
      padding: 12,
      gap: 8,
    },
    pdfLinkBtn: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 6,
      paddingTop: 2,
    },
    pdfLinkText: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.primary,
    },
    askAiBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      backgroundColor: COLORS.primary,
      borderRadius: RADIUS.md,
      paddingVertical: 11,
      marginTop: 2,
    },
    askAiBtnText: {
      color: COLORS.onPrimary,
      fontSize: 14,
      fontWeight: "700",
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
      gap: 8,
    },
    emptyTitle: {
      fontSize: 18,
      fontWeight: "800",
      color: COLORS.text,
    },
    emptyText: {
      fontSize: 13,
      color: COLORS.textSecondary,
      textAlign: "center",
    },
    emptyHint: {
      fontSize: 12,
      color: COLORS.textSecondary,
      textAlign: "center",
    },
    resetButton: {
      backgroundColor: COLORS.primary,
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: RADIUS.sm,
      marginTop: 8,
    },
    resetText: {
      color: COLORS.onPrimary,
      fontWeight: "700",
      fontSize: 13,
    },
    pharmaciesBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      padding: 16,
      backgroundColor: COLORS.primaryLight,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      borderRadius: RADIUS.lg,
    },
    pharmaciesBannerIcon: {
      width: 44,
      height: 44,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    pharmaciesBannerTitle: {
      color: COLORS.primary,
      fontWeight: "700",
      fontSize: 15,
      marginBottom: 2,
    },
    disclaimer: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      padding: 16,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.lg,
    },
    disclaimerTitle: {
      color: COLORS.primary,
      fontWeight: "700",
      fontSize: 14,
      marginBottom: 2,
    },
    disclaimerText: {
      color: COLORS.textSecondary,
      fontSize: 12.5,
      lineHeight: 19,
    },
    footer: {
      textAlign: "center",
      color: COLORS.textSecondary,
      fontSize: 12,
      marginVertical: 14,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.6)",
      justifyContent: "center",
      alignItems: "center",
      padding: 18,
    },
    modalCard: {
      width: "100%",
      maxWidth: 640,
      backgroundColor: COLORS.surface,
      borderRadius: RADIUS.xl,
      borderWidth: 1,
      borderColor: COLORS.border,
      padding: 20,
      gap: 12,
      opacity: 1,
      zIndex: 20,
      ...shadow(scheme, 3),
    },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    modalTitle: {
      fontSize: 19,
      fontWeight: "800",
      color: COLORS.text,
    },
    compareWarnBox: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      backgroundColor: COLORS.warningBg,
      borderWidth: 1,
      borderColor: COLORS.warningBorder,
      borderRadius: RADIUS.md,
      padding: 10,
      marginBottom: 12,
    },
    compareTable: {
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.md,
      overflow: "hidden",
    },
    compareRow: {
      padding: 11,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
      gap: 5,
    },
    compareRowLabel: {
      fontSize: 11.5,
      fontWeight: "700",
      color: COLORS.primary,
    },
    compareCols: {
      flexDirection: "row",
      gap: 12,
    },
    compareCell: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      color: COLORS.text,
    },
    modalFooter: {
      alignItems: "flex-end",
    },
  });
