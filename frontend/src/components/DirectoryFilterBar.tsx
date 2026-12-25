import React, { useMemo, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import { RADIUS } from "../constants/carebridge";
import { usePreferences } from "../preferences/PreferencesProvider";
import {
  Text,
  TextInput,
  shadow,
  useAppTheme,
  useColors,
  useResponsive,
  type ColorScheme,
  type ThemeColors,
} from "../theme";
import { FilterSheetModeContext } from "./FilterDropdown";

export type DirectoryFilterBarProps = {
  searchValue: string;
  onSearchChange: (text: string) => void;
  searchPlaceholder: string;
  clearSearchLabel: string;
  searchRightAccessory?: React.ReactNode;
  belowSearchContent?: React.ReactNode;
  activeFilterCount: number;
  onClearAll: () => void;
  resultCountText?: string;
  children: React.ReactNode;
};

export function DirectoryFilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  clearSearchLabel,
  searchRightAccessory,
  belowSearchContent,
  activeFilterCount,
  onClearAll,
  resultCountText,
  children,
}: DirectoryFilterBarProps) {
  const COLORS = useColors();
  const { isRtl } = usePreferences();
  const { t } = useTranslation();
  const { scheme } = useAppTheme();
  const reverseRow = Platform.OS !== "web" && isRtl;
  const styles = useMemo(
    () => createStyles(COLORS, scheme, isRtl, reverseRow),
    [COLORS, scheme, isRtl, reverseRow]
  );
  const { width } = useResponsive();
  const isDesktop = width >= 768;
  const webPointer =
    Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const items = useMemo(
    () => React.Children.toArray(children).filter(Boolean),
    [children]
  );

  // Clean responsive grid basis so 4–5 dropdowns align neatly per row on desktop
  const desktopCellStyle = useMemo<ViewStyle>(() => {
    if (width >= 1120) {
      return {
        minWidth: 168,
        flexGrow: 1,
        flexBasis: items.length <= 4 ? "22%" : "18%",
      };
    }
    return {
      minWidth: 170,
      flexGrow: 1,
      flexBasis: "30%",
    };
  }, [width, items.length]);

  const showFooterRow = activeFilterCount > 0 || Boolean(resultCountText);

  return (
    <View style={styles.panel}>
      {/* Full-width Search Bar */}
      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={20} color={COLORS.primary} />
        <TextInput
          style={styles.searchInput}
          placeholder={searchPlaceholder}
          placeholderTextColor={COLORS.textSecondary}
          value={searchValue}
          onChangeText={onSearchChange}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
        />
        {searchRightAccessory}
        {searchValue.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={clearSearchLabel}
            hitSlop={8}
            onPress={() => onSearchChange("")}
            style={webPointer}
          >
            <Ionicons
              name="close-circle"
              size={20}
              color={COLORS.textSecondary}
            />
          </Pressable>
        )}
      </View>

      {belowSearchContent}

      {isDesktop ? (
        <>
          <View style={styles.desktopGrid}>
            {items.map((child, idx) => (
              <View key={idx} style={desktopCellStyle}>
                {child}
              </View>
            ))}
          </View>

          {showFooterRow && (
            <View style={styles.footerRow}>
              <View style={styles.footerStart}>
                {activeFilterCount > 0 && (
                  <View style={styles.activeBadge}>
                    <Ionicons
                      name="funnel-outline"
                      size={13}
                      color={COLORS.primary}
                    />
                    <Text style={styles.activeBadgeText}>
                      {t("filters.activeCount", { count: activeFilterCount })}
                    </Text>
                  </View>
                )}
                {activeFilterCount > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={onClearAll}
                    style={[styles.clearAllBtn, webPointer]}
                  >
                    <Ionicons
                      name="refresh-outline"
                      size={14}
                      color={COLORS.primary}
                    />
                    <Text style={styles.clearAllText}>
                      {t("filters.clearAll")}
                    </Text>
                  </Pressable>
                )}
              </View>

              {resultCountText ? (
                <Text style={styles.resultCountText}>{resultCountText}</Text>
              ) : null}
            </View>
          )}
        </>
      ) : (
        <>
          {/* Mobile Compact Controls Row */}
          <View style={styles.mobileControlsRow}>
            <View style={styles.mobileButtonsGroup}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("filters.filtersBtn")}
                onPress={() => setMobileSheetOpen(true)}
                style={({ pressed }) => [
                  styles.mobileFiltersBtn,
                  activeFilterCount > 0 && styles.mobileFiltersBtnActive,
                  pressed && { opacity: 0.88 },
                  webPointer,
                ]}
              >
                <Ionicons
                  name="options-outline"
                  size={17}
                  color={
                    activeFilterCount > 0 ? COLORS.primary : COLORS.text
                  }
                />
                <Text
                  style={[
                    styles.mobileFiltersBtnText,
                    activeFilterCount > 0 && styles.mobileFiltersBtnTextActive,
                  ]}
                >
                  {t("filters.filtersBtn")}
                </Text>
                {activeFilterCount > 0 && (
                  <View style={styles.mobileCountPill}>
                    <Text style={styles.mobileCountPillText}>
                      {activeFilterCount}
                    </Text>
                  </View>
                )}
              </Pressable>

              {activeFilterCount > 0 && (
                <Pressable
                  accessibilityRole="button"
                  onPress={onClearAll}
                  style={[styles.clearAllBtn, webPointer]}
                >
                  <Ionicons
                    name="refresh-outline"
                    size={14}
                    color={COLORS.primary}
                  />
                  <Text style={styles.clearAllText}>
                    {t("filters.clearAll")}
                  </Text>
                </Pressable>
              )}
            </View>

            {resultCountText ? (
              <Text style={styles.resultCountText}>{resultCountText}</Text>
            ) : null}
          </View>

          {/* Mobile Bottom Sheet Filter Panel */}
          <Modal
            visible={mobileSheetOpen}
            transparent
            animationType="none"
            onRequestClose={() => setMobileSheetOpen(false)}
            statusBarTranslucent
          >
            <View style={styles.sheetOverlay}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("filters.close")}
                style={styles.sheetBackdrop}
                onPress={() => setMobileSheetOpen(false)}
              />

              <View style={styles.sheetContainer}>
                <View style={styles.sheetHandleWrap}>
                  <View style={styles.sheetHandle} />
                </View>

                <View style={styles.sheetHeader}>
                  <View style={styles.sheetTitleGroup}>
                    <Ionicons
                      name="options-outline"
                      size={19}
                      color={COLORS.primary}
                    />
                    <Text style={styles.sheetTitle}>
                      {t("filters.filtersBtn")}
                    </Text>
                    {activeFilterCount > 0 && (
                      <View style={styles.mobileCountPill}>
                        <Text style={styles.mobileCountPillText}>
                          {activeFilterCount}
                        </Text>
                      </View>
                    )}
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("filters.close")}
                    hitSlop={8}
                    onPress={() => setMobileSheetOpen(false)}
                    style={[styles.sheetCloseBtn, webPointer]}
                  >
                    <Ionicons
                      name="close"
                      size={20}
                      color={COLORS.text}
                    />
                  </Pressable>
                </View>

                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator
                  contentContainerStyle={styles.sheetBody}
                >
                  <FilterSheetModeContext.Provider value={true}>
                    {items.map((child, idx) => (
                      <View key={idx}>{child}</View>
                    ))}
                  </FilterSheetModeContext.Provider>
                </ScrollView>

                <View style={styles.sheetFooter}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={onClearAll}
                    style={[styles.sheetClearBtn, webPointer]}
                  >
                    <Text style={styles.sheetClearBtnText}>
                      {t("filters.clearAll")}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setMobileSheetOpen(false)}
                    style={[styles.sheetApplyBtn, webPointer]}
                  >
                    <Text style={styles.sheetApplyBtnText}>
                      {t("filters.applyFilters")}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </Modal>
        </>
      )}
    </View>
  );
}

const createStyles = (
  COLORS: ThemeColors,
  scheme: ColorScheme,
  isRtl: boolean,
  reverseRow: boolean
) =>
  StyleSheet.create({
    panel: {
      backgroundColor: COLORS.surface,
      borderRadius: RADIUS.xl,
      borderWidth: 1,
      borderColor: COLORS.border,
      padding: 16,
      gap: 14,
      ...shadow(scheme, 1),
    },
    searchBox: {
      minHeight: 46,
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 14,
      borderRadius: RADIUS.lg,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surfaceAlt,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      minHeight: 42,
      fontSize: 15,
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
      paddingVertical: 8,
      paddingHorizontal: 4,
    },
    desktopGrid: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      flexWrap: "wrap",
      gap: 12,
    },
    footerRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
    },
    footerStart: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 10,
    },
    activeBadge: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: RADIUS.full,
      backgroundColor: COLORS.mintSurface,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
    },
    activeBadgeText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: COLORS.primary,
    },
    clearAllBtn: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: RADIUS.md,
    },
    clearAllText: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.primary,
    },
    resultCountText: {
      fontSize: 13,
      fontWeight: "600",
      color: COLORS.textSecondary,
      textAlign: isRtl ? "left" : "right",
    },
    mobileControlsRow: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    mobileButtonsGroup: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 8,
    },
    mobileFiltersBtn: {
      minHeight: 42,
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: RADIUS.md,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surface,
    },
    mobileFiltersBtnActive: {
      borderColor: COLORS.primary,
      backgroundColor: COLORS.mintSurface,
    },
    mobileFiltersBtnText: {
      fontSize: 13.5,
      fontWeight: "600",
      color: COLORS.text,
    },
    mobileFiltersBtnTextActive: {
      color: COLORS.primary,
    },
    mobileCountPill: {
      minWidth: 20,
      height: 20,
      paddingHorizontal: 6,
      borderRadius: RADIUS.full,
      backgroundColor: COLORS.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    mobileCountPillText: {
      fontSize: 11.5,
      fontWeight: "700",
      color: COLORS.onPrimary,
    },
    sheetOverlay: {
      flex: 1,
      justifyContent: "flex-end",
    },
    sheetBackdrop: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: "rgba(15, 23, 42, 0.45)",
    },
    sheetContainer: {
      backgroundColor: COLORS.surface,
      borderTopLeftRadius: RADIUS.xl,
      borderTopRightRadius: RADIUS.xl,
      borderWidth: 1,
      borderColor: COLORS.border,
      maxHeight: "86%",
      overflow: "hidden",
      ...shadow(scheme, 2),
    },
    sheetHandleWrap: {
      alignItems: "center",
      paddingTop: 10,
      paddingBottom: 2,
    },
    sheetHandle: {
      width: 38,
      height: 4,
      borderRadius: RADIUS.full,
      backgroundColor: COLORS.border,
    },
    sheetHeader: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 18,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
    },
    sheetTitleGroup: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 8,
    },
    sheetTitle: {
      fontSize: 17,
      fontWeight: "700",
      color: COLORS.text,
    },
    sheetCloseBtn: {
      width: 36,
      height: 36,
      borderRadius: RADIUS.full,
      backgroundColor: COLORS.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    sheetBody: {
      padding: 18,
      gap: 14,
    },
    sheetFooter: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      gap: 12,
      paddingHorizontal: 18,
      paddingTop: 12,
      paddingBottom: 22,
      borderTopWidth: 1,
      borderTopColor: COLORS.border,
      backgroundColor: COLORS.surface,
    },
    sheetClearBtn: {
      flex: 1,
      minHeight: 46,
      borderRadius: RADIUS.md,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surface,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 14,
    },
    sheetClearBtnText: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.text,
    },
    sheetApplyBtn: {
      flex: 1.4,
      minHeight: 46,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.primary,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 14,
    },
    sheetApplyBtnText: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.onPrimary,
    },
  });

export default DirectoryFilterBar;
