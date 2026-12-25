import React, { useState } from "react";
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
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import {
  DESKTOP_NAV_BREAKPOINT,
  MOBILE_PRIMARY_TABS,
  MOBILE_SECONDARY_ACCOUNT,
  MOBILE_SECONDARY_TOOLS,
  isNavItemActive,
  normalizePathname,
  type NavItem,
} from "../navigation/config";
import { LANGUAGES } from "../i18n/languages";
import { usePreferences } from "../preferences/PreferencesProvider";
import { Text, borderWidth, radius, shadow, useAppTheme, useResponsive } from "../theme";

export default function BottomNav() {
  const { colors, scheme } = useAppTheme();
  const { language, setLanguage, isRtl, chevronIcon } = usePreferences();
  const { t } = useTranslation();
  const { width } = useResponsive();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const rawParams = useGlobalSearchParams<{ feature?: string | string[]; section?: string | string[] }>();
  const params = {
    feature: typeof rawParams.feature === "string" ? rawParams.feature : undefined,
    section: typeof rawParams.section === "string" ? rawParams.section : undefined,
  };
  const [menuOpen, setMenuOpen] = useState(false);

  if (width >= DESKTOP_NAV_BREAKPOINT) {
    return null;
  }

  const current = normalizePathname(pathname);
  const isSecondaryRoute =
    current === "/profile" ||
    current === "/family" ||
    current === "/records" ||
    current === "/reminders" ||
    current === "/appointments" ||
    current === "/budget" ||
    current === "/notifications" ||
    current === "/subscription" ||
    current === "/settings" ||
    current === "/help" ||
    current === "/about" ||
    current === "/privacy" ||
    current === "/terms" ||
    current === "/coming-soon" ||
    current === "/hospitals" ||
    current === "/doctors" ||
    current === "/pharmacies";
  const moreActive = menuOpen || isSecondaryRoute;

  const go = (path: string) => {
    setMenuOpen(false);
    router.navigate(path as never);
  };

  const renderSheetRow = (item: NavItem) => {
    const active = isNavItemActive(item, pathname, params);
    const label = t(item.key);
    return (
      <Pressable
        key={item.id}
        accessibilityRole="menuitem"
        accessibilityState={{ selected: active }}
        accessibilityLabel={item.available ? label : `${label}, ${t("common.unavailable")}`}
        onPress={() => go(item.path)}
        style={({ pressed }) => [
          styles.sheetRow,
          {
            backgroundColor: pressed ? colors.primaryLight : active ? colors.surfaceAlt : "transparent",
          },
          Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
        ]}
      >
        <View
          style={[
            styles.sheetIconWrap,
            { backgroundColor: active ? colors.primaryLight : colors.surfaceAlt },
          ]}
        >
          <Ionicons
            name={active && item.activeIcon ? item.activeIcon : item.icon}
            size={20}
            color={active ? colors.primary : colors.textSecondary}
          />
        </View>
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            fontSize: 15,
            fontWeight: active ? "700" : "500",
            color: active ? colors.primary : colors.text,
          }}
        >
          {label}
        </Text>
        {!item.available ? (
          <View
            style={[
              styles.unavailableBadge,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
          >
            <Text style={{ fontSize: 12, fontWeight: "500", color: colors.textSecondary }}>
              {t("common.unavailable")}
            </Text>
          </View>
        ) : (
          <Ionicons name={chevronIcon} size={18} color={colors.textSecondary} />
        )}
      </Pressable>
    );
  };

  return (
    <>
      <View
        accessibilityRole="tablist"
        style={[
          styles.bar,
          shadow(scheme, 1),
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            borderTopWidth: borderWidth.thin,
            paddingBottom: Math.max(insets.bottom, 6),
          },
        ]}
      >
        {MOBILE_PRIMARY_TABS.map((item) => {
          const active = isNavItemActive(item, pathname, params);
          const label = t(item.shortKey ?? item.key);
          return (
            <Pressable
              key={item.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={t(item.key)}
              onPress={() => go(item.path)}
              style={({ pressed }) => [
                styles.tab,
                { opacity: pressed ? 0.8 : 1 },
                Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
              ]}
            >
              <View
                style={[
                  styles.iconPill,
                  { backgroundColor: active ? colors.primaryLight : "transparent" },
                ]}
              >
                <Ionicons
                  name={active && item.activeIcon ? item.activeIcon : item.icon}
                  size={21}
                  color={active ? colors.primary : colors.textSecondary}
                />
              </View>
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 12,
                  fontWeight: active ? "700" : "500",
                  color: active ? colors.primary : colors.textSecondary,
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}

        {/* Secondary Services Menu Trigger */}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: menuOpen, selected: moreActive }}
          accessibilityLabel={t("nav.secondaryTitle")}
          onPress={() => setMenuOpen(true)}
          style={({ pressed }) => [
            styles.tab,
            { opacity: pressed ? 0.8 : 1 },
            Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
          ]}
        >
          <View
            style={[
              styles.iconPill,
              { backgroundColor: moreActive ? colors.primaryLight : "transparent" },
            ]}
          >
            <Ionicons
              name={moreActive ? "menu" : "menu-outline"}
              size={22}
              color={moreActive ? colors.primary : colors.textSecondary}
            />
          </View>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 12,
              fontWeight: moreActive ? "700" : "500",
              color: moreActive ? colors.primary : colors.textSecondary,
            }}
          >
            {t("nav.more")}
          </Text>
        </Pressable>
      </View>

      {/* Secondary Services Bottom Sheet */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="none"
        onRequestClose={() => setMenuOpen(false)}
        statusBarTranslucent
      >
        <View style={[styles.modalRoot, { direction: isRtl ? "rtl" : "ltr" }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.closeMenu")}
            style={styles.backdrop}
            onPress={() => setMenuOpen(false)}
          />
          <View
            accessibilityLabel={t("nav.secondaryTitle")}
            style={[
              styles.sheet,
              shadow(scheme, 3),
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            <View style={[styles.sheetHeader, { borderBottomColor: colors.border }]}>
              <Text style={{ fontSize: 17, fontWeight: "700", color: colors.text }}>
                {t("nav.secondaryTitle")}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common.close")}
                hitSlop={4}
                onPress={() => setMenuOpen(false)}
                style={({ pressed }) => [
                  styles.closeBtn,
                  { backgroundColor: pressed ? colors.primaryLight : colors.surfaceAlt },
                  Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                ]}
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
              {/* Mobile Language Selector */}
              <View style={styles.langSection}>
                <View style={styles.langLabelRow}>
                  <Ionicons name="language-outline" size={18} color={colors.primary} />
                  <Text style={{ fontSize: 14, fontWeight: "600", color: colors.text }}>
                    {t("header.language")}
                  </Text>
                </View>
                <View
                  accessibilityRole="radiogroup"
                  accessibilityLabel={t("header.language")}
                  style={[
                    styles.langTrack,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  {LANGUAGES.map((lang) => {
                    const selected = language === lang.code;
                    return (
                      <Pressable
                        key={lang.code}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={lang.native}
                        onPress={() => setLanguage(lang.code)}
                        style={[
                          styles.langOption,
                          selected && { backgroundColor: colors.primary },
                          Platform.OS === "web"
                            ? ({ cursor: "pointer" } as ViewStyle)
                            : null,
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 14,
                            fontWeight: selected ? "700" : "500",
                            color: selected ? colors.onPrimary : colors.text,
                          }}
                        >
                          {lang.native}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <View style={styles.sheetGroup}>
                {MOBILE_SECONDARY_TOOLS.map(renderSheetRow)}
              </View>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <View style={styles.sheetGroup}>
                {MOBILE_SECONDARY_ACCOUNT.map(renderSheetRow)}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 6,
    paddingHorizontal: 4,
    zIndex: 10,
  },
  tab: {
    flex: 1,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 2,
  },
  iconPill: {
    width: 48,
    height: 28,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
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
    backgroundColor: "rgba(0, 0, 0, 0.42)",
  },
  sheet: {
    maxHeight: "80%",
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    overflow: "hidden",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetGroup: {
    paddingVertical: 6,
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 18,
    minHeight: 48,
    paddingVertical: 8,
  },
  sheetIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  unavailableBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  divider: {
    height: 1,
    marginHorizontal: 18,
    marginVertical: 2,
  },
  langSection: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 10,
  },
  langLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  langTrack: {
    flexDirection: "row",
    borderRadius: radius.md,
    borderWidth: 1,
    padding: 3,
    gap: 4,
  },
  langOption: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.sm + 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
});
