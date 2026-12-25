import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import Popover from "./Popover";
import { useAccount } from "../account/useAccount";
import {
  DESKTOP_NAV_BREAKPOINT,
  DESKTOP_NAV_ITEMS,
  PROFILE_MENU_ITEMS,
  isNavItemActive,
  normalizePathname,
  type IconName,
} from "../navigation/config";
import { LANGUAGES } from "../preferences/i18n";
import { usePreferences } from "../preferences/PreferencesProvider";
import { Text, ThemeToggle, useAppTheme, useResponsive } from "../theme";
import { borderWidth, radius, shadow, type ThemeColors } from "../theme";

const HEADER_HEIGHT = 60;
const HEADER_MAX_WIDTH = 1220;

function IconButton({
  icon,
  label,
  onPress,
  colors,
  active,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  colors: ThemeColors;
  active?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.iconButton,
        {
          backgroundColor: active || pressed ? colors.primaryLight : "transparent",
        },
        Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
      ]}
    >
      <Ionicons name={icon} size={21} color={colors.text} />
    </Pressable>
  );
}

function MenuRow({
  icon,
  label,
  onPress,
  colors,
  selected,
  disabled,
  hint,
  emphasis,
  badgeText,
}: {
  icon?: IconName;
  label: string;
  onPress?: () => void;
  colors: ThemeColors;
  selected?: boolean;
  disabled?: boolean;
  hint?: string;
  emphasis?: boolean;
  badgeText?: string;
}) {
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={hint ? `${label}. ${hint}` : badgeText ? `${label}. ${badgeText}` : label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        {
          backgroundColor: pressed ? colors.primaryLight : selected ? colors.surfaceAlt : "transparent",
          opacity: disabled ? 0.55 : 1,
        },
        Platform.OS === "web" ? ({ cursor: disabled ? "default" : "pointer" } as ViewStyle) : null,
      ]}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={19}
          color={emphasis || selected ? colors.primary : colors.textSecondary}
        />
      ) : null}
      <View style={{ flex: 1 }}>
        <Text
          numberOfLines={1}
          style={{
            fontSize: 14,
            fontWeight: emphasis || selected ? "600" : "500",
            color: emphasis || selected ? colors.primary : colors.text,
          }}
        >
          {label}
        </Text>
        {hint ? (
          <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 1 }}>{hint}</Text>
        ) : null}
      </View>
      {badgeText ? (
        <View
          style={[
            styles.menuBadge,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <Text style={{ fontSize: 12, fontWeight: "500", color: colors.textSecondary }}>
            {badgeText}
          </Text>
        </View>
      ) : selected ? (
        <Ionicons name="checkmark" size={18} color={colors.primary} />
      ) : null}
    </Pressable>
  );
}

export default function AppHeader() {
  const { colors, scheme } = useAppTheme();
  const { language, setLanguage, isRtl, backIcon } = usePreferences();
  const { t } = useTranslation();
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const { width, gutter } = useResponsive();
  const router = useRouter();
  const pathname = usePathname();
  const rawParams = useGlobalSearchParams<{ feature?: string | string[]; section?: string | string[] }>();
  const params = {
    feature: typeof rawParams.feature === "string" ? rawParams.feature : undefined,
    section: typeof rawParams.section === "string" ? rawParams.section : undefined,
  };
  const [open, setOpen] = useState<"language" | "notifications" | "profile" | null>(null);

  const isDesktop = width >= DESKTOP_NAV_BREAKPOINT;
  const isHome = normalizePathname(pathname) === "/";
  const showMobileBack = !isDesktop && !isHome;
  const showWordmark = isDesktop || (!showMobileBack ? width >= 340 : width >= 380);
  const horizontalPadding = isDesktop ? Math.max(16, Math.min(gutter, 28)) : 12;

  const panelTop = insets.top + HEADER_HEIGHT - 6;
  const edge = Math.max(8, horizontalPadding - 6 + Math.max(0, (width - HEADER_MAX_WIDTH) / 2));
  const close = () => setOpen(null);

  const go = (path: string) => {
    close();
    router.navigate(path as never);
  };

  const handleBack = () => {
    close();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/" as never);
    }
  };

  const signedIn = account.status === "signed_in" && account.user;
  const initials = signedIn
    ? account.user!.name
        .split(" ")
        .map((p) => p[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : null;

  return (
    <View
      style={[
        styles.bar,
        shadow(scheme, 1),
        {
          paddingTop: insets.top,
          backgroundColor: colors.surface,
          borderBottomColor: colors.border,
          borderBottomWidth: borderWidth.thin,
        },
      ]}
    >
      <View style={[styles.inner, { paddingHorizontal: horizontalPadding, gap: isDesktop ? 14 : 6 }]}>
        {/* Mobile Back Button */}
        {showMobileBack ? (
          <IconButton
            icon={backIcon}
            label={t("nav.back")}
            colors={colors}
            onPress={handleBack}
          />
        ) : null}

        {/* Brand */}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t("header.homeLink")}
          onPress={() => go("/")}
          style={[
            styles.brand,
            Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
          ]}
        >
          <Ionicons name="heart-circle" size={isDesktop ? 30 : 28} color={colors.primary} />
          {showWordmark ? (
            <Text
              numberOfLines={1}
              style={{
                fontSize: isDesktop ? 19 : 17,
                fontWeight: "800",
                color: colors.text,
              }}
            >
              CareBridge
            </Text>
          ) : null}
        </Pressable>

        {/* Desktop Primary Navigation */}
        {isDesktop ? (
          <View style={styles.nav} accessibilityRole="menu">
            {DESKTOP_NAV_ITEMS.map((item) => {
              const active = isNavItemActive(item, pathname, params);
              const label = t(item.key);
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="link"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={
                    item.available ? label : `${label}, ${t("common.unavailable")}`
                  }
                  onPress={() => go(item.path)}
                  style={({ pressed }) => [
                    styles.navLink,
                    {
                      paddingHorizontal: isRtl ? 14 : 10,
                      borderBottomColor: active ? colors.primary : "transparent",
                      backgroundColor: pressed ? colors.surfaceAlt : "transparent",
                    },
                    Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 13.5,
                      fontWeight: active ? "700" : "500",
                      color: active ? colors.primary : colors.textSecondary,
                    }}
                  >
                    {label}
                  </Text>
                  {!item.available ? (
                    <View
                      style={[
                        styles.soonPill,
                        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                      ]}
                    >
                      <Text style={{ fontSize: 12, fontWeight: "500", color: colors.textSecondary }}>
                        {t("common.soon")}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <View style={{ flex: 1 }} />

        {/* Right Controls */}
        <View style={[styles.controls, { gap: isDesktop ? 6 : 2 }]}>
          <IconButton
            icon="language-outline"
            label={t("header.language")}
            colors={colors}
            active={open === "language"}
            onPress={() => setOpen(open === "language" ? null : "language")}
          />
          <ThemeToggle compact cycle={width < 1180} />
          <IconButton
            icon="notifications-outline"
            label={t("header.notifications")}
            colors={colors}
            active={open === "notifications"}
            onPress={() => setOpen(open === "notifications" ? null : "notifications")}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("header.profile")}
            accessibilityState={{ expanded: open === "profile" }}
            onPress={() => setOpen(open === "profile" ? null : "profile")}
            hitSlop={4}
            style={[
              styles.avatar,
              {
                backgroundColor: colors.primaryLight,
                borderColor: open === "profile" ? colors.primary : colors.border,
              },
              Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
            ]}
          >
            {initials ? (
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.primary }}>
                {initials}
              </Text>
            ) : (
              <Ionicons name="person" size={18} color={colors.primary} />
            )}
          </Pressable>
        </View>
      </View>

      {/* Language Popover */}
      <Popover
        visible={open === "language"}
        onClose={close}
        top={panelTop}
        right={edge}
        width={220}
        accessibilityLabel={t("header.language")}
      >
        <View accessibilityRole="menu" style={{ paddingVertical: 6 }}>
          {LANGUAGES.map((l) => (
            <MenuRow
              key={l.code}
              label={l.native}
              hint={l.native !== l.english ? l.english : undefined}
              selected={language === l.code}
              colors={colors}
              onPress={() => {
                setLanguage(l.code);
                close();
              }}
            />
          ))}
        </View>
      </Popover>

      {/* Notifications Popover */}
      <Popover
        visible={open === "notifications"}
        onClose={close}
        top={panelTop}
        right={edge}
        width={300}
        accessibilityLabel={t("header.notifications")}
      >
        <View style={styles.notifBody}>
          <Ionicons name="notifications-off-outline" size={28} color={colors.textSecondary} />
          <Text style={{ fontSize: 15, fontWeight: "600", color: colors.text, marginTop: 8 }}>
            {t("header.noNotifications")}
          </Text>
          <Text
            style={{
              fontSize: 13,
              color: colors.textSecondary,
              textAlign: "center",
              marginTop: 4,
            }}
          >
            {t("header.noNotificationsHint")}
          </Text>
          <Pressable
            accessibilityRole="link"
            onPress={() => go("/notifications")}
            style={[
              { marginTop: 12 },
              Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
            ]}
          >
            <Text style={{ fontSize: 13.5, fontWeight: "700", color: colors.primary }}>
              {t("notificationsPage.viewAllLink")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="link"
            onPress={() => go("/settings?section=notifications")}
            style={[
              { marginTop: 8 },
              Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null,
            ]}
          >
            <Text style={{ fontSize: 12.5, fontWeight: "600", color: colors.textSecondary }}>
              {t("settings.notifications")}
            </Text>
          </Pressable>
        </View>
      </Popover>

      {/* Profile Menu Popover */}
      <Popover
        visible={open === "profile"}
        onClose={close}
        top={panelTop}
        right={edge}
        width={310}
        accessibilityLabel={t("header.profile")}
      >
        <View accessibilityRole="menu">
          <View style={[styles.profileHead, { borderBottomColor: colors.border }]}>
            <View style={[styles.avatarLarge, { backgroundColor: colors.primaryLight }]}>
              {initials ? (
                <Text style={{ fontSize: 16, fontWeight: "700", color: colors.primary }}>
                  {initials}
                </Text>
              ) : (
                <Ionicons name="person" size={22} color={colors.primary} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text }}>
                {signedIn ? account.user!.name : t("menu.guest")}
              </Text>
              {signedIn ? (
                <Text style={{ fontSize: 12.5, color: colors.textSecondary }}>
                  {account.user!.email}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={{ paddingVertical: 6 }}>
            {PROFILE_MENU_ITEMS.map((item) => (
              <MenuRow
                key={item.id}
                icon={item.icon}
                label={t(item.key)}
                selected={isNavItemActive(item, pathname, params)}
                badgeText={item.available ? undefined : t("common.unavailable")}
                colors={colors}
                onPress={() => go(item.path)}
              />
            ))}
          </View>

          <View style={[styles.profileFoot, { borderTopColor: colors.border }]}>
            {signedIn ? (
              <MenuRow
                icon="log-out-outline"
                label={t("menu.logout")}
                colors={colors}
                onPress={() => go("/settings?section=account")}
              />
            ) : (
              <MenuRow
                icon="log-in-outline"
                label={t("menu.signIn")}
                colors={colors}
                emphasis
                onPress={() => go("/login")}
              />
            )}
          </View>
        </View>
      </Popover>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    zIndex: 10,
  },
  inner: {
    height: HEADER_HEIGHT,
    width: "100%",
    maxWidth: HEADER_MAX_WIDTH,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: 44,
    flexShrink: 0,
  },
  nav: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 2,
    marginLeft: 10,
    height: HEADER_HEIGHT,
  },
  navLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderBottomWidth: 2.5,
  },
  soonPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 2,
  },
  avatarLarge: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    minHeight: 44,
    paddingVertical: 8,
  },
  menuBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  profileHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderBottomWidth: 1,
  },
  profileFoot: {
    borderTopWidth: 1,
    paddingVertical: 6,
  },
  notifBody: {
    padding: 20,
    alignItems: "center",
  },
});
