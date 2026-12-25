import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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

export type DropdownOption = {
  value: string;
  label: string;
  count?: number;
  subtitle?: string;
};

export type FilterDropdownProps = {
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  allLabel: string;
  allValue?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  clearLabel?: string;
  disabled?: boolean;
  allowClear?: boolean;
  testID?: string;
};

/**
 * When true, FilterDropdown renders its option list inline (accordion style)
 * instead of spawning a nested <Modal>, ensuring zero modal-layer conflicts
 * inside mobile bottom sheets across Web, iOS, and Android.
 */
export const FilterSheetModeContext = createContext(false);

type AnchorRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

const POPOVER_MAX_HEIGHT = 340;
const POPOVER_MIN_WIDTH = 228;
const POPOVER_MAX_WIDTH = 340;

export function FilterDropdown({
  label,
  value,
  options,
  onChange,
  allLabel,
  allValue = "All",
  searchable,
  searchPlaceholder,
  emptyText,
  clearLabel,
  disabled = false,
  allowClear = true,
  testID,
}: FilterDropdownProps) {
  const COLORS = useColors();
  const { isRtl } = usePreferences();
  const { t } = useTranslation();
  const { scheme } = useAppTheme();
  const reverseRow = Platform.OS !== "web" && isRtl;
  const styles = useMemo(
    () => createStyles(COLORS, scheme, isRtl, reverseRow),
    [COLORS, scheme, isRtl, reverseRow]
  );
  const { width: viewportWidth, height: viewportHeight } = useResponsive();
  const inSheet = useContext(FilterSheetModeContext);

  const isDesktopPopover = Platform.OS === "web" && viewportWidth >= 768 && !inSheet;
  const webPointer =
    Platform.OS === "web" ? ({ cursor: disabled ? "not-allowed" : "pointer" } as ViewStyle) : null;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [anchor, setAnchor] = useState<AnchorRect | null>(null);

  const triggerRef = useRef<React.ComponentRef<typeof View>>(null);

  const isFiltered = allowClear && value !== allValue;

  const normalizedOptions = useMemo<DropdownOption[]>(() => {
    const hasAll = options.some((opt) => opt.value === allValue);
    if (!allowClear || hasAll) return options;
    return [{ value: allValue, label: allLabel }, ...options];
  }, [options, allValue, allLabel, allowClear]);

  const showSearch = searchable ?? options.length > 7;

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalizedOptions;
    return normalizedOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.subtitle ? opt.subtitle.toLowerCase().includes(q) : false)
    );
  }, [normalizedOptions, query]);

  const selectedLabel = useMemo(() => {
    if (value === allValue && allowClear) return allLabel;
    const match = normalizedOptions.find((opt) => opt.value === value);
    return match ? match.label : allLabel;
  }, [normalizedOptions, value, allValue, allLabel, allowClear]);

  const closeMenu = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) return;
    setQuery("");
    const currentIdx = Math.max(
      0,
      normalizedOptions.findIndex((opt) => opt.value === value)
    );
    setHighlightedIdx(currentIdx);

    if (isDesktopPopover && triggerRef.current) {
      const node = triggerRef.current as unknown as {
        getBoundingClientRect?: () => DOMRect;
        measureInWindow?: (
          cb: (x: number, y: number, w: number, h: number) => void
        ) => void;
      };
      if (typeof node.getBoundingClientRect === "function") {
        const rect = node.getBoundingClientRect();
        setAnchor({
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        });
        setOpen(true);
        return;
      }
      if (typeof node.measureInWindow === "function") {
        node.measureInWindow((x, y, w, h) => {
          setAnchor({ top: y, left: x, width: w, height: h });
          setOpen(true);
        });
        return;
      }
    }
    setOpen(true);
  }, [disabled, isDesktopPopover, normalizedOptions, value]);

  const toggleMenu = useCallback(() => {
    if (open) closeMenu();
    else openMenu();
  }, [open, closeMenu, openMenu]);

  const handleSelect = useCallback(
    (nextValue: string) => {
      onChange(nextValue);
      closeMenu();
    },
    [onChange, closeMenu]
  );

  const handleInlineClear = useCallback(
    (event?: { stopPropagation?: () => void }) => {
      event?.stopPropagation?.();
      if (disabled) return;
      onChange(allValue);
      setQuery("");
      setOpen(false);
    },
    [disabled, onChange, allValue]
  );

  // Close menu if viewport mode changes or component becomes disabled
  useEffect(() => {
    if (disabled && open) closeMenu();
  }, [disabled, open, closeMenu]);

  // Reset highlight index when search query changes
  useEffect(() => {
    setHighlightedIdx(0);
  }, [query]);

  // Web keyboard navigation (Escape, ArrowDown, ArrowUp, Enter)
  useEffect(() => {
    if (!open || Platform.OS !== "web" || typeof window === "undefined") return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedIdx((prev) =>
          filteredOptions.length === 0 ? 0 : (prev + 1) % filteredOptions.length
        );
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIdx((prev) =>
          filteredOptions.length === 0
            ? 0
            : (prev - 1 + filteredOptions.length) % filteredOptions.length
        );
        return;
      }
      if (e.key === "Enter") {
        const target = e.target as HTMLElement | null;
        if (target && target.tagName === "BUTTON") return;
        const chosen = filteredOptions[highlightedIdx];
        if (chosen) {
          e.preventDefault();
          handleSelect(chosen.value);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, filteredOptions, highlightedIdx, closeMenu, handleSelect]);

  // Compute clamped desktop popover position
  const popoverStyle = useMemo<ViewStyle>(() => {
    if (!isDesktopPopover || !anchor) return {};
    const popWidth = Math.min(
      Math.max(anchor.width, POPOVER_MIN_WIDTH),
      POPOVER_MAX_WIDTH,
      Math.max(200, viewportWidth - 24)
    );
    const spaceBelow = viewportHeight - (anchor.top + anchor.height) - 16;
    const spaceAbove = anchor.top - 16;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxH = Math.min(
      POPOVER_MAX_HEIGHT,
      Math.max(160, openUpward ? spaceAbove : spaceBelow)
    );

    let left = isRtl ? anchor.left + anchor.width - popWidth : anchor.left;
    left = Math.max(12, Math.min(left, viewportWidth - popWidth - 12));

    const pos: ViewStyle = openUpward
      ? {
          position: "absolute",
          left,
          width: popWidth,
          maxHeight: maxH,
          bottom: viewportHeight - anchor.top + 6,
        }
      : {
          position: "absolute",
          left,
          width: popWidth,
          maxHeight: maxH,
          top: anchor.top + anchor.height + 6,
        };
    return pos;
  }, [isDesktopPopover, anchor, viewportWidth, viewportHeight, isRtl]);

  const effectiveSearchPlaceholder =
    searchPlaceholder ?? t("filters.searchOptions");
  const effectiveEmptyText = emptyText ?? t("filters.noMatchingOptions");
  const effectiveClearLabel = clearLabel ?? t("filters.clearSelection");

  const renderOptionsBody = (listMaxHeight?: number) => (
    <>
      {showSearch && (
        <View style={styles.searchWrap}>
          <Ionicons
            name="search-outline"
            size={15}
            color={COLORS.textSecondary}
          />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={effectiveSearchPlaceholder}
            placeholderTextColor={COLORS.textSecondary}
            style={styles.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
            autoFocus={!inSheet && Platform.OS === "web"}
          />
          {query.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={effectiveClearLabel}
              hitSlop={6}
              onPress={() => setQuery("")}
              style={Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null}
            >
              <Ionicons
                name="close-circle"
                size={16}
                color={COLORS.textSecondary}
              />
            </Pressable>
          )}
        </View>
      )}

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator
        nestedScrollEnabled
        style={
          listMaxHeight
            ? { maxHeight: listMaxHeight }
            : inSheet
              ? { maxHeight: 220 }
              : styles.optionsScroll
        }
        contentContainerStyle={styles.optionsContent}
      >
        {filteredOptions.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Ionicons
              name="search-outline"
              size={18}
              color={COLORS.textSecondary}
            />
            <Text style={styles.emptyText}>{effectiveEmptyText}</Text>
          </View>
        ) : (
          filteredOptions.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted =
              Platform.OS === "web" && !inSheet && idx === highlightedIdx;
            return (
              <Pressable
                key={opt.value}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => handleSelect(opt.value)}
                onHoverIn={
                  Platform.OS === "web"
                    ? () => setHighlightedIdx(idx)
                    : undefined
                }
                style={({ pressed }) => [
                  styles.optionRow,
                  isHighlighted && styles.optionRowHovered,
                  isSelected && styles.optionRowSelected,
                  pressed && styles.optionRowPressed,
                  Platform.OS === "web"
                    ? ({ cursor: "pointer" } as ViewStyle)
                    : null,
                ]}
              >
                <View style={styles.optionTextCol}>
                  <Text
                    style={[
                      styles.optionLabel,
                      isSelected && styles.optionLabelSelected,
                    ]}
                    numberOfLines={2}
                  >
                    {opt.label}
                  </Text>
                  {opt.subtitle ? (
                    <Text style={styles.optionSubtitle} numberOfLines={1}>
                      {opt.subtitle}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.optionRight}>
                  {typeof opt.count === "number" && (
                    <View
                      style={[
                        styles.countBadge,
                        isSelected && styles.countBadgeSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.countText,
                          isSelected && styles.countTextSelected,
                        ]}
                      >
                        {opt.count.toLocaleString()}
                      </Text>
                    </View>
                  )}
                  {isSelected && (
                    <Ionicons
                      name="checkmark"
                      size={17}
                      color={COLORS.primary}
                    />
                  )}
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </>
  );

  return (
    <View style={styles.root}>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>

      <View
        ref={triggerRef}
        collapsable={false}
        style={[
          styles.trigger,
          isFiltered && styles.triggerActive,
          open && styles.triggerOpen,
          disabled && styles.triggerDisabled,
        ]}
      >
        <Pressable
          testID={testID}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${selectedLabel}`}
          accessibilityState={{ expanded: open, disabled }}
          onPress={toggleMenu}
          style={({ pressed }) => [
            styles.triggerMainBtn,
            pressed && !disabled && styles.triggerPressed,
            webPointer,
          ]}
        >
          <Text
            style={[
              styles.triggerText,
              isFiltered && styles.triggerTextActive,
              disabled && styles.triggerTextDisabled,
            ]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {selectedLabel}
          </Text>

          <Ionicons
            name={open ? "chevron-up" : "chevron-down"}
            size={16}
            color={isFiltered ? COLORS.primary : COLORS.textSecondary}
          />
        </Pressable>

        {isFiltered && !disabled && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={effectiveClearLabel}
            hitSlop={8}
            onPress={handleInlineClear}
            style={[
              styles.clearIconBtn,
              Platform.OS === "web"
                ? ({ cursor: "pointer" } as ViewStyle)
                : null,
            ]}
          >
            <Ionicons
              name="close-circle"
              size={16}
              color={COLORS.primary}
            />
          </Pressable>
        )}
      </View>

      {/* Inline accordion inside mobile Filters bottom sheet (avoids nested Modals) */}
      {inSheet && open && (
        <View style={styles.inlinePanel}>{renderOptionsBody(220)}</View>
      )}

      {/* Modal popover on desktop web or bottom sheet when standalone on mobile */}
      {!inSheet && (
        <Modal
          visible={open}
          transparent
          animationType="none"
          onRequestClose={closeMenu}
          statusBarTranslucent
        >
          <View style={styles.modalRoot}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("filters.close")}
              style={[
                styles.backdrop,
                !isDesktopPopover && styles.backdropDimmed,
              ]}
              onPress={closeMenu}
            />

            {isDesktopPopover ? (
              <View style={[styles.popoverCard, popoverStyle]}>
                {renderOptionsBody(
                  typeof popoverStyle.maxHeight === "number"
                    ? popoverStyle.maxHeight - (showSearch ? 56 : 12)
                    : POPOVER_MAX_HEIGHT - 56
                )}
              </View>
            ) : (
              <View style={styles.sheetCard}>
                <View style={styles.sheetHeader}>
                  <Text style={styles.sheetTitle} numberOfLines={1}>
                    {label}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("filters.close")}
                    hitSlop={8}
                    onPress={closeMenu}
                    style={[
                      styles.sheetCloseBtn,
                      Platform.OS === "web"
                        ? ({ cursor: "pointer" } as ViewStyle)
                        : null,
                    ]}
                  >
                    <Ionicons
                      name="close"
                      size={20}
                      color={COLORS.text}
                    />
                  </Pressable>
                </View>
                {renderOptionsBody(Math.min(360, viewportHeight * 0.5))}
              </View>
            )}
          </View>
        </Modal>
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
    root: {
      gap: 5,
      width: "100%",
    },
    label: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.textSecondary,
      textAlign: isRtl ? "right" : "left",
      paddingHorizontal: 2,
    },
    trigger: {
      minHeight: 42,
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      borderRadius: RADIUS.md,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surface,
      overflow: "hidden",
    },
    triggerMainBtn: {
      flex: 1,
      minWidth: 0,
      minHeight: 40,
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    triggerActive: {
      borderColor: COLORS.primary,
      backgroundColor: COLORS.mintSurface,
    },
    triggerOpen: {
      borderColor: COLORS.primary,
    },
    triggerDisabled: {
      opacity: 0.55,
      backgroundColor: COLORS.surfaceAlt,
    },
    triggerPressed: {
      opacity: 0.88,
    },
    triggerText: {
      flex: 1,
      minWidth: 0,
      fontSize: 13.5,
      fontWeight: "500",
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    triggerTextActive: {
      color: COLORS.primary,
      fontWeight: "600",
    },
    triggerTextDisabled: {
      color: COLORS.textSecondary,
    },
    clearIconBtn: {
      minWidth: 32,
      minHeight: 40,
      paddingHorizontal: 6,
      alignItems: "center",
      justifyContent: "center",
      borderLeftWidth: isRtl ? 0 : 1,
      borderRightWidth: isRtl ? 1 : 0,
      borderColor: COLORS.mintBorder,
    },
    inlinePanel: {
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.surface,
      overflow: "hidden",
      marginTop: 2,
    },
    modalRoot: {
      flex: 1,
      justifyContent: "flex-end",
    },
    backdrop: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: "transparent",
    },
    backdropDimmed: {
      backgroundColor: "rgba(15, 23, 42, 0.45)",
    },
    popoverCard: {
      borderRadius: RADIUS.lg,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.surface,
      overflow: "hidden",
      ...shadow(scheme, 2),
    },
    sheetCard: {
      backgroundColor: COLORS.surface,
      borderTopLeftRadius: RADIUS.xl,
      borderTopRightRadius: RADIUS.xl,
      borderWidth: 1,
      borderColor: COLORS.border,
      paddingBottom: 20,
      maxHeight: "76%",
      overflow: "hidden",
      ...shadow(scheme, 2),
    },
    sheetHeader: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 18,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
    },
    sheetTitle: {
      flex: 1,
      fontSize: 16,
      fontWeight: "700",
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    sheetCloseBtn: {
      width: 34,
      height: 34,
      borderRadius: RADIUS.full,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: COLORS.surfaceAlt,
    },
    searchWrap: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
      backgroundColor: COLORS.surfaceAlt,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      minHeight: 32,
      fontSize: 13.5,
      lineHeight: isRtl ? 24 : 18,
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
      paddingVertical: 3,
      paddingHorizontal: 6,
      borderWidth: 0,
    },
    optionsScroll: {
      maxHeight: 270,
    },
    optionsContent: {
      paddingVertical: 4,
    },
    optionRow: {
      minHeight: 44,
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 9,
    },
    optionRowHovered: {
      backgroundColor: COLORS.surfaceAlt,
    },
    optionRowSelected: {
      backgroundColor: COLORS.mintSurface,
    },
    optionRowPressed: {
      backgroundColor: COLORS.surfaceAlt,
    },
    optionTextCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    optionLabel: {
      fontSize: 13.5,
      fontWeight: "500",
      color: COLORS.text,
      textAlign: isRtl ? "right" : "left",
    },
    optionLabelSelected: {
      color: COLORS.primary,
      fontWeight: "700",
    },
    optionSubtitle: {
      fontSize: 11.5,
      color: COLORS.textSecondary,
      textAlign: isRtl ? "right" : "left",
    },
    optionRight: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      gap: 6,
    },
    countBadge: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: RADIUS.full,
      backgroundColor: COLORS.surfaceAlt,
    },
    countBadgeSelected: {
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.mintBorder,
    },
    countText: {
      fontSize: 11,
      fontWeight: "600",
      color: COLORS.textSecondary,
    },
    countTextSelected: {
      color: COLORS.primary,
    },
    emptyWrap: {
      flexDirection: reverseRow ? "row-reverse" : "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 22,
    },
    emptyText: {
      fontSize: 13,
      color: COLORS.textSecondary,
      textAlign: "center",
    },
  });

export default FilterDropdown;
