import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import CBButton from "../components/CBButton";
import { PressableScale } from "../components/Motion";
import { Badge } from "../components/ui";
import { RADIUS } from "../constants/carebridge";
import { usePreferences } from "../preferences/PreferencesProvider";
import {
  Text,
  borderWidth,
  shadow,
  useAppTheme,
  useColors,
  useResponsive,
  useThemedStyles,
  type ColorScheme,
  type ThemeColors,
} from "../theme";

const USE_NATIVE_DRIVER = Platform.OS !== "web";

type IconName = keyof typeof Ionicons.glyphMap;

const AVAILABLE_SERVICES: {
  id: string;
  icon: IconName;
  titleKey: string;
  descKey: string;
  path: string;
}[] = [
  {
    id: "pharmacist",
    icon: "chatbubbles-outline",
    titleKey: "home.services.pharmacistTitle",
    descKey: "home.services.pharmacistDesc",
    path: "/pharmacist",
  },
  {
    id: "prescription",
    icon: "scan-outline",
    titleKey: "home.services.scannerTitle",
    descKey: "home.services.scannerDesc",
    path: "/pharmacist?mode=with",
  },
  {
    id: "directory",
    icon: "medkit-outline",
    titleKey: "home.services.directoryTitle",
    descKey: "home.services.directoryDesc",
    path: "/medicines",
  },
  {
    id: "hospitals",
    icon: "business-outline",
    titleKey: "home.services.hospitalsTitle",
    descKey: "home.services.hospitalsDesc",
    path: "/hospitals",
  },
  {
    id: "doctors",
    icon: "person-outline",
    titleKey: "home.services.doctorsTitle",
    descKey: "home.services.doctorsDesc",
    path: "/doctors",
  },
  {
    id: "pharmacies",
    icon: "storefront-outline",
    titleKey: "home.services.pharmaciesTitle",
    descKey: "home.services.pharmaciesDesc",
    path: "/pharmacies",
  },
];

const PLANNED_SERVICES: {
  id: string;
  icon: IconName;
  titleKey: string;
  descKey: string;
  path: string;
}[] = [
  {
    id: "family",
    icon: "people-outline",
    titleKey: "home.planned.familyTitle",
    descKey: "home.planned.familyDesc",
    path: "/family",
  },
  {
    id: "reminders",
    icon: "alarm-outline",
    titleKey: "home.planned.remindersTitle",
    descKey: "home.planned.remindersDesc",
    path: "/reminders",
  },
  {
    id: "expenses",
    icon: "wallet-outline",
    titleKey: "home.planned.expensesTitle",
    descKey: "home.planned.expensesDesc",
    path: "/budget",
  },
];

const HOW_IT_WORKS_STEPS = [
  { num: "01", titleKey: "home.steps.s1Title", descKey: "home.steps.s1Desc" },
  { num: "02", titleKey: "home.steps.s2Title", descKey: "home.steps.s2Desc" },
  { num: "03", titleKey: "home.steps.s3Title", descKey: "home.steps.s3Desc" },
] as const;

const SAFETY_BOUNDARIES: { icon: IconName; titleKey: string; descKey: string }[] = [
  {
    icon: "school-outline",
    titleKey: "home.boundaries.b1Title",
    descKey: "home.boundaries.b1Desc",
  },
  {
    icon: "alert-circle-outline",
    titleKey: "home.boundaries.b2Title",
    descKey: "home.boundaries.b2Desc",
  },
  {
    icon: "document-text-outline",
    titleKey: "home.boundaries.b3Title",
    descKey: "home.boundaries.b3Desc",
  },
  {
    icon: "medkit-outline",
    titleKey: "home.boundaries.b4Title",
    descKey: "home.boundaries.b4Desc",
  },
];

const FAQ_KEYS = [
  { q: "settings.faqs.q1", a: "settings.faqs.a1" },
  { q: "settings.faqs.q2", a: "settings.faqs.a2" },
  { q: "settings.faqs.q3", a: "settings.faqs.a3" },
  { q: "settings.faqs.q4", a: "settings.faqs.a4" },
  { q: "settings.faqs.q5", a: "settings.faqs.a5" },
] as const;

const FOOTER_SERVICE_LINKS = [
  { labelKey: "home.services.pharmacistTitle", path: "/pharmacist" },
  { labelKey: "home.services.scannerTitle", path: "/pharmacist?mode=with" },
  { labelKey: "home.services.directoryTitle", path: "/medicines" },
  { labelKey: "home.services.hospitalsTitle", path: "/hospitals" },
  { labelKey: "home.services.doctorsTitle", path: "/doctors" },
  { labelKey: "home.services.pharmaciesTitle", path: "/pharmacies" },
  { labelKey: "nav.dashboard", path: "/dashboard" },
] as const;

const FOOTER_ACCOUNT_LINKS = [
  { labelKey: "menu.profile", path: "/profile" },
  { labelKey: "menu.subscription", path: "/subscription" },
  { labelKey: "menu.settings", path: "/settings" },
  { labelKey: "menu.help", path: "/help" },
  { labelKey: "menu.about", path: "/about" },
  { labelKey: "menu.privacyPolicy", path: "/privacy" },
  { labelKey: "menu.termsOfUse", path: "/terms" },
  { labelKey: "home.signIn", path: "/login" },
  { labelKey: "home.createAccount", path: "/register" },
] as const;

function PulsingHeartIcon() {
  const COLORS = useColors();
  const { reducedMotion } = useAppTheme();
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.24,
          duration: 180,
          easing: Easing.out(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: 160,
          easing: Easing.in(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(scale, {
          toValue: 1.16,
          duration: 150,
          easing: Easing.out(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: 240,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.delay(950),
      ])
    );

    if (!reducedMotion) loop.start();
    return () => loop.stop();
  }, [scale, reducedMotion]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Ionicons name="heart" size={12} color={COLORS.mintAccent} />
    </Animated.View>
  );
}

const ECG_TRACK_HEIGHT = 32;
const ECG_GLOW_SIZE = 16;
const ECG_LINE_THICKNESS = 2;

const ECG_NORMALIZED_PATH = [
  { x: 0.0, y: 18, highlight: false },
  { x: 0.16, y: 18, highlight: false },
  { x: 0.195, y: 14, highlight: false },
  { x: 0.23, y: 18, highlight: false },
  { x: 0.31, y: 18, highlight: false },
  { x: 0.345, y: 22, highlight: true },
  { x: 0.385, y: 4, highlight: true },
  { x: 0.425, y: 28, highlight: true },
  { x: 0.465, y: 18, highlight: true },
  { x: 0.55, y: 18, highlight: false },
  { x: 0.605, y: 12.5, highlight: false },
  { x: 0.66, y: 18, highlight: false },
  { x: 1.0, y: 18, highlight: false },
] as const;

function EcgHeartbeatLine() {
  const COLORS = useColors();
  const { reducedMotion } = useAppTheme();
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const sweep = useRef(new Animated.Value(0)).current;
  const [trackWidth, setTrackWidth] = useState(260);

  useEffect(() => {
    sweep.setValue(0);
    const loop = Animated.loop(
      Animated.timing(sweep, {
        toValue: 1,
        duration: 2400,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      })
    );

    if (!reducedMotion) loop.start();
    return () => loop.stop();
  }, [sweep, reducedMotion]);

  const handleTrackLayout = (event: LayoutChangeEvent) => {
    const measured = Math.round(event.nativeEvent.layout.width);
    if (measured > 0 && measured !== trackWidth) {
      setTrackWidth(measured);
    }
  };

  const { segments, inputRange, outputX, outputY } = useMemo(() => {
    const points = ECG_NORMALIZED_PATH.map((pt) => ({
      x: pt.x * trackWidth,
      y: pt.y,
      highlight: pt.highlight,
    }));

    const segs: Array<{
      key: string;
      left: number;
      top: number;
      width: number;
      angleDeg: number;
      highlight: boolean;
    }> = [];

    const cumulativeLengths: number[] = [0];
    let totalLength = 0;

    for (let i = 1; i < points.length; i++) {
      const p1 = points[i - 1];
      const p2 = points[i];
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const length = Math.hypot(dx, dy);

      totalLength += length;
      cumulativeLengths.push(totalLength);

      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

      segs.push({
        key: `seg-${i}`,
        left: midX - length / 2,
        top: midY - ECG_LINE_THICKNESS / 2,
        width: length,
        angleDeg,
        highlight: p2.highlight,
      });
    }

    const safeTotal = totalLength > 0 ? totalLength : 1;
    const normalizedInputs = cumulativeLengths.map((len) => len / safeTotal);

    return {
      segments: segs,
      inputRange: normalizedInputs,
      outputX: points.map((pt) => pt.x - ECG_GLOW_SIZE / 2),
      outputY: points.map((pt) => pt.y - ECG_GLOW_SIZE / 2),
    };
  }, [trackWidth]);

  const pulseTranslateX = sweep.interpolate({
    inputRange,
    outputRange: outputX,
  });

  const pulseTranslateY = sweep.interpolate({
    inputRange,
    outputRange: outputY,
  });

  const pulseOpacity = sweep.interpolate({
    inputRange: [0, 0.05, 0.94, 1],
    outputRange: [0, 1, 1, 0],
  });

  return (
    <View style={styles.ecgContainer} pointerEvents="none">
      <View style={styles.ecgHeaderRow}>
        <Text style={styles.ecgLabel}>{t("home.ecgLabel")}</Text>
        <Text style={styles.ecgSubLabel}>72 BPM</Text>
      </View>

      <View style={styles.ecgTrack} onLayout={handleTrackLayout}>
        {segments.map((seg) => (
          <View
            key={seg.key}
            style={[
              styles.ecgLine,
              {
                left: seg.left,
                top: seg.top,
                width: seg.width,
                backgroundColor: seg.highlight
                  ? COLORS.mintAccent
                  : COLORS.secondary,
                transform: [{ rotate: `${seg.angleDeg}deg` }],
              },
            ]}
          />
        ))}

        <Animated.View
          style={[
            styles.ecgPulseWrapper,
            {
              opacity: pulseOpacity,
              transform: [
                { translateX: pulseTranslateX },
                { translateY: pulseTranslateY },
              ],
            },
          ]}
        >
          <View style={styles.ecgPulseHalo} />
          <View style={styles.ecgPulseCore} />
        </Animated.View>
      </View>
    </View>
  );
}

export default function WelcomeScreen() {
  const COLORS = useColors();
  const { reducedMotion } = useAppTheme();
  const { forwardIcon, chevronIcon } = usePreferences();
  const { t } = useTranslation();
  const { width, isExpanded, isMedium, gutter } = useResponsive();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const isDesktop = width >= 768;

  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const heroEntrance = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reducedMotion) {
      heroEntrance.setValue(1);
      return;
    }

    const anim = Animated.timing(heroEntrance, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();
    return () => anim.stop();
  }, [heroEntrance, reducedMotion]);

  const heroTranslateY = heroEntrance.interpolate({
    inputRange: [0, 1],
    outputRange: [12, 0],
  });

  const gridCardWidth = isExpanded ? "31.8%" : isMedium ? "48.2%" : "100%";
  const twoColWidth = isDesktop ? "48.5%" : "100%";

  const go = (path: string) => router.navigate(path as never);

  return (
    <SafeAreaView style={styles.safeArea} edges={["left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Hero Section */}
        <View style={styles.heroBand}>
          <Animated.View
            style={[
              styles.container,
              { paddingHorizontal: gutter },
              styles.heroContainer,
              isDesktop && styles.heroContainerDesktop,
              {
                opacity: heroEntrance,
                transform: [{ translateY: heroTranslateY }],
              },
            ]}
          >
            <View style={[styles.heroMain, isDesktop && styles.heroMainDesktop]}>
              <Text style={styles.eyebrowText}>{t("home.eyebrow")}</Text>

              <Text style={[styles.heading, isDesktop && styles.headingDesktop]}>
                {t("home.headingStart")}{" "}
                <Text style={styles.headingAccent}>{t("home.headingAccent")}</Text>
              </Text>

              <Text style={styles.subtitle}>{t("home.subtitle")}</Text>

              <View
                style={[
                  styles.heroButtons,
                  isDesktop && styles.heroButtonsDesktop,
                ]}
              >
                <View style={isDesktop ? styles.ctaPrimaryDesktop : styles.ctaFull}>
                  <CBButton
                    title={t("home.askPharmacist")}
                    icon="chatbubbles-outline"
                    onPress={() => go("/pharmacist")}
                  />
                </View>
                <View style={isDesktop ? styles.ctaSecondaryDesktop : styles.ctaFull}>
                  <CBButton
                    title={t("home.searchMedicines")}
                    variant="outline"
                    icon="search-outline"
                    onPress={() => go("/medicines")}
                  />
                </View>
              </View>

              <View style={styles.heroLinksRow}>
                <PressableScale
                  onPress={() => go("/dashboard")}
                  style={styles.heroTextLink}
                >
                  <Ionicons name="grid-outline" size={16} color={COLORS.accentBlue} />
                  <Text style={styles.demoLinkText}>{t("home.openDashboard")}</Text>
                  <Ionicons name={forwardIcon} size={15} color={COLORS.accentBlue} />
                </PressableScale>

                <Text style={styles.linkDivider}>·</Text>

                <PressableScale
                  onPress={() => go("/login")}
                  style={styles.heroTextLink}
                >
                  <Text style={styles.demoLinkText}>{t("home.signIn")}</Text>
                </PressableScale>
              </View>
            </View>

            {/* Live Care+ Overview Card with ECG Animation */}
            <View style={[styles.heroCard, isDesktop && styles.heroCardDesktop]}>
              <View style={styles.heroCardHeader}>
                <View style={styles.heroCardIcon}>
                  <Ionicons name="medical" size={24} color={COLORS.primary} />
                </View>
                <View style={styles.heroCardHeaderText}>
                  <Text style={styles.heroCardTitle}>{t("home.liveCareTitle")}</Text>
                  <Text style={styles.heroCardSubtitle}>
                    {t("home.liveCareSubtitle")}
                  </Text>
                </View>
                <View style={styles.statusPill}>
                  <PulsingHeartIcon />
                  <Text style={styles.statusText}>{t("home.liveCareActive")}</Text>
                </View>
              </View>

              <EcgHeartbeatLine />

              <View style={styles.heroCardDivider} />

              <Text style={styles.quickAccessLabel}>{t("home.quickAccessTitle")}</Text>
              <View style={styles.quickAccessList}>
                {AVAILABLE_SERVICES.map((item, idx) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="link"
                    onPress={() => go(item.path)}
                    style={({ pressed }) => [
                      styles.quickAccessRow,
                      idx < AVAILABLE_SERVICES.length - 1 && styles.quickAccessBorder,
                      pressed && { backgroundColor: COLORS.surfaceAlt },
                      Platform.OS === "web"
                        ? ({ cursor: "pointer" } as ViewStyle)
                        : null,
                    ]}
                  >
                    <View style={styles.quickAccessIcon}>
                      <Ionicons name={item.icon} size={17} color={COLORS.primary} />
                    </View>
                    <Text style={styles.quickAccessText}>{t(item.titleKey)}</Text>
                    <Ionicons
                      name={chevronIcon}
                      size={17}
                      color={COLORS.textSecondary}
                    />
                  </Pressable>
                ))}
              </View>
            </View>
          </Animated.View>
        </View>

        {/* 2. Available Services Band */}
        <View style={styles.surfaceBand}>
          <View style={[styles.container, { paddingHorizontal: gutter }]}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionEyebrow}>{t("home.availableEyebrow")}</Text>
              <Text style={styles.sectionTitle}>{t("home.availableTitle")}</Text>
              <Text style={styles.sectionSubtitle}>
                {t("home.availableSubtitle")}
              </Text>
            </View>

            <View style={styles.cardGrid}>
              {AVAILABLE_SERVICES.map((service) => (
                <PressableScale
                  key={service.id}
                  accessibilityRole="link"
                  accessibilityLabel={t(service.titleKey)}
                  onPress={() => go(service.path)}
                  containerStyle={{ width: gridCardWidth }}
                  style={[styles.serviceCard, { width: "100%", flex: 1 }]}
                >
                  <View style={styles.cardTopRow}>
                    <View style={styles.serviceIconBox}>
                      <Ionicons
                        name={service.icon}
                        size={24}
                        color={COLORS.primary}
                      />
                    </View>
                    <Badge label={t("home.availableBadge")} tone="good" />
                  </View>

                  <Text style={styles.serviceTitle}>{t(service.titleKey)}</Text>
                  <Text style={styles.serviceDescription}>
                    {t(service.descKey)}
                  </Text>

                  <View style={styles.cardFooterLink}>
                    <Text style={styles.cardFooterLinkText}>
                      {t("home.openTool")}
                    </Text>
                    <Ionicons name={forwardIcon} size={16} color={COLORS.primary} />
                  </View>
                </PressableScale>
              ))}
            </View>
          </View>
        </View>

        {/* 3. Planned Healthcare Modules Band */}
        <View style={styles.bgBand}>
          <View style={[styles.container, { paddingHorizontal: gutter }]}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionEyebrow}>{t("home.plannedEyebrow")}</Text>
              <Text style={styles.sectionTitle}>{t("home.plannedTitle")}</Text>
              <Text style={styles.sectionSubtitle}>
                {t("home.plannedSubtitle")}
              </Text>
            </View>

            <View style={styles.cardGrid}>
              {PLANNED_SERVICES.map((service) => (
                <PressableScale
                  key={service.id}
                  accessibilityRole="link"
                  accessibilityLabel={`${t(service.titleKey)}, ${t("home.plannedBadge")}`}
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
                    <Badge label={t("home.plannedBadge")} tone="neutral" />
                  </View>

                  <Text style={styles.plannedTitle}>{t(service.titleKey)}</Text>
                  <Text style={styles.serviceDescription}>
                    {t(service.descKey)}
                  </Text>

                  <View style={styles.cardFooterLink}>
                    <Text style={styles.plannedFooterText}>
                      {t("home.viewStatus")}
                    </Text>
                    <Ionicons
                      name={chevronIcon}
                      size={16}
                      color={COLORS.textSecondary}
                    />
                  </View>
                </PressableScale>
              ))}
            </View>
          </View>
        </View>

        {/* 4. How CareBridge Works Band */}
        <View style={styles.surfaceBand}>
          <View style={[styles.container, { paddingHorizontal: gutter }]}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionEyebrow}>{t("home.howEyebrow")}</Text>
              <Text style={styles.sectionTitle}>{t("home.howTitle")}</Text>
              <Text style={styles.sectionSubtitle}>{t("home.howSubtitle")}</Text>
            </View>

            <View style={styles.cardGrid}>
              {HOW_IT_WORKS_STEPS.map((step) => (
                <View
                  key={step.num}
                  style={[styles.stepCard, { width: gridCardWidth }]}
                >
                  <View style={styles.stepBadge}>
                    <Text style={styles.stepBadgeText}>{step.num}</Text>
                  </View>
                  <Text style={styles.serviceTitle}>{t(step.titleKey)}</Text>
                  <Text style={styles.serviceDescription}>
                    {t(step.descKey)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* 5. Medical Safety & Information Boundaries Band */}
        <View style={styles.heroBand}>
          <View style={[styles.container, { paddingHorizontal: gutter }]}>
            <View style={styles.safetyShell}>
              <View style={styles.safetyHeader}>
                <View style={styles.safetyHeaderIcon}>
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={26}
                    color={COLORS.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.safetyEyebrow}>
                    {t("home.safetyEyebrow")}
                  </Text>
                  <Text style={styles.safetyTitle}>{t("home.safetyTitle")}</Text>
                  <Text style={styles.safetySubtitle}>
                    {t("home.safetySubtitle")}
                  </Text>
                </View>
              </View>

              <View style={styles.boundaryGrid}>
                {SAFETY_BOUNDARIES.map((item) => (
                  <View
                    key={item.titleKey}
                    style={[styles.boundaryTile, { width: twoColWidth }]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={20}
                      color={COLORS.accentBlue}
                    />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={styles.boundaryTitle}>
                        {t(item.titleKey)}
                      </Text>
                      <Text style={styles.boundaryDesc}>{t(item.descKey)}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          </View>
        </View>

        {/* 6. Help & FAQ Band */}
        <View style={styles.surfaceBand}>
          <View style={[styles.container, { paddingHorizontal: gutter }]}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionEyebrow}>{t("home.faqEyebrow")}</Text>
              <Text style={styles.sectionTitle}>{t("home.faqTitle")}</Text>
              <Text style={styles.sectionSubtitle}>{t("home.faqSubtitle")}</Text>
            </View>

            <View style={styles.faqCard}>
              {FAQ_KEYS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <View
                    key={item.q}
                    style={[
                      idx > 0 && {
                        borderTopWidth: borderWidth.thin,
                        borderTopColor: COLORS.border,
                      },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: open }}
                      onPress={() => setOpenFaq(open ? null : idx)}
                      style={({ pressed }) => [
                        styles.faqRow,
                        pressed && { backgroundColor: COLORS.surfaceAlt },
                        Platform.OS === "web"
                          ? ({ cursor: "pointer" } as ViewStyle)
                          : null,
                      ]}
                    >
                      <Text style={styles.faqQuestion}>{t(item.q)}</Text>
                      <Ionicons
                        name={open ? "chevron-up" : "chevron-down"}
                        size={18}
                        color={COLORS.textSecondary}
                      />
                    </Pressable>
                    {open ? (
                      <Text style={styles.faqAnswer}>{t(item.a)}</Text>
                    ) : null}
                  </View>
                );
              })}
            </View>

            <View style={styles.faqMoreWrap}>
              <PressableScale
                accessibilityRole="link"
                onPress={() => go("/help")}
                style={styles.heroTextLink}
              >
                <Text style={styles.cardFooterLinkText}>
                  {t("home.moreHelpLink")}
                </Text>
                <Ionicons name={forwardIcon} size={16} color={COLORS.primary} />
              </PressableScale>
            </View>
          </View>
        </View>

        {/* 7. Footer Band */}
        <View style={styles.footerWrapper}>
          <View
            style={[
              styles.container,
              { paddingHorizontal: gutter },
              styles.footerInner,
              isDesktop && styles.footerInnerDesktop,
            ]}
          >
            <View style={styles.footerBrandCol}>
              <View style={styles.footerBrandRow}>
                <Ionicons
                  name="heart-circle"
                  size={26}
                  color={COLORS.primary}
                />
                <Text style={styles.footerBrandName}>CareBridge</Text>
              </View>
              <Text style={styles.footerTagline}>
                {t("home.footerTagline")}
              </Text>
              <Text style={styles.footerCopy}>{t("home.footerCopy")}</Text>
            </View>

            <View style={styles.footerNavCols}>
              <View style={styles.footerCol}>
                <Text style={styles.footerHeading}>
                  {t("home.footerServicesHeading")}
                </Text>
                {FOOTER_SERVICE_LINKS.map((link) => (
                  <PressableScale
                    key={link.path}
                    accessibilityRole="link"
                    onPress={() => go(link.path)}
                    style={styles.footerLinkTouch}
                  >
                    <Text style={styles.footerLinkText}>{t(link.labelKey)}</Text>
                  </PressableScale>
                ))}
              </View>

              <View style={styles.footerCol}>
                <Text style={styles.footerHeading}>
                  {t("home.footerAccountHeading")}
                </Text>
                {FOOTER_ACCOUNT_LINKS.map((link) => (
                  <PressableScale
                    key={link.path}
                    accessibilityRole="link"
                    onPress={() => go(link.path)}
                    style={styles.footerLinkTouch}
                  >
                    <Text style={styles.footerLinkText}>{t(link.labelKey)}</Text>
                  </PressableScale>
                ))}
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors, scheme: ColorScheme) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: COLORS.surface,
    },
    scroll: {
      flexGrow: 1,
    },
    container: {
      width: "100%",
      maxWidth: 1120,
      alignSelf: "center",
    },

    /* Band backgrounds */
    heroBand: {
      backgroundColor: COLORS.lightBlueBg,
      borderBottomWidth: borderWidth.thin,
      borderBottomColor: COLORS.lightBlueBorder,
      paddingVertical: 44,
    },
    surfaceBand: {
      backgroundColor: COLORS.surface,
      borderBottomWidth: borderWidth.thin,
      borderBottomColor: COLORS.border,
      paddingVertical: 48,
    },
    bgBand: {
      backgroundColor: COLORS.background,
      borderBottomWidth: borderWidth.thin,
      borderBottomColor: COLORS.border,
      paddingVertical: 48,
    },

    /* Hero */
    heroContainer: {
      gap: 32,
    },
    heroContainerDesktop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 40,
    },
    heroMain: {
      alignItems: "flex-start",
    },
    heroMainDesktop: {
      flex: 1.15,
    },
    eyebrowText: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.primary,
      letterSpacing: 0.9,
      marginBottom: 14,
    },
    heading: {
      fontSize: 32,
      lineHeight: 40,
      fontWeight: "800",
      color: COLORS.text,
      marginBottom: 14,
    },
    headingDesktop: {
      fontSize: 44,
      lineHeight: 52,
    },
    headingAccent: {
      color: COLORS.primary,
    },
    subtitle: {
      fontSize: 16,
      lineHeight: 25,
      color: COLORS.textSecondary,
      maxWidth: 540,
      marginBottom: 26,
    },
    heroButtons: {
      width: "100%",
      gap: 12,
      marginBottom: 16,
    },
    heroButtonsDesktop: {
      flexDirection: "row",
      alignItems: "center",
    },
    ctaFull: {
      width: "100%",
    },
    ctaPrimaryDesktop: {
      minWidth: 195,
    },
    ctaSecondaryDesktop: {
      minWidth: 190,
    },
    heroLinksRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 10,
    },
    heroTextLink: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingVertical: 4,
    },
    linkDivider: {
      fontSize: 15,
      color: COLORS.textSecondary,
    },
    demoLinkText: {
      color: COLORS.accentBlue,
      fontSize: 14,
      fontWeight: "600",
    },

    /* Hero Live Care+ Card */
    heroCard: {
      backgroundColor: COLORS.surface,
      borderRadius: RADIUS.xl,
      borderWidth: borderWidth.thin,
      borderColor: COLORS.lightBlueBorder,
      padding: 22,
      ...shadow(scheme, 2),
    },
    heroCardDesktop: {
      flex: 0.85,
    },
    heroCardHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    heroCardIcon: {
      width: 46,
      height: 46,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.primaryLight,
      alignItems: "center",
      justifyContent: "center",
    },
    heroCardHeaderText: {
      flex: 1,
    },
    heroCardTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: COLORS.text,
    },
    heroCardSubtitle: {
      fontSize: 13,
      color: COLORS.textSecondary,
      marginTop: 2,
    },
    statusPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: COLORS.mintSurface,
      borderWidth: borderWidth.thin,
      borderColor: COLORS.mintBorder,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: RADIUS.full,
    },
    statusText: {
      fontSize: 12,
      fontWeight: "600",
      color: COLORS.primary,
    },

    /* ECG Heartbeat Line */
    ecgContainer: {
      marginTop: 16,
      backgroundColor: COLORS.mintBg,
      borderWidth: borderWidth.thin,
      borderColor: COLORS.mintBorder,
      borderRadius: RADIUS.md,
      paddingHorizontal: 12,
      paddingVertical: 10,
      overflow: "hidden",
    },
    ecgHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 4,
    },
    ecgLabel: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.secondary,
      letterSpacing: 0.8,
    },
    ecgSubLabel: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.mintAccent,
    },
    ecgTrack: {
      height: ECG_TRACK_HEIGHT,
      position: "relative",
      overflow: "hidden",
    },
    ecgLine: {
      position: "absolute",
      height: ECG_LINE_THICKNESS,
      borderRadius: 1,
    },
    ecgPulseWrapper: {
      position: "absolute",
      top: 0,
      left: 0,
      width: ECG_GLOW_SIZE,
      height: ECG_GLOW_SIZE,
      alignItems: "center",
      justifyContent: "center",
    },
    ecgPulseHalo: {
      position: "absolute",
      width: ECG_GLOW_SIZE,
      height: ECG_GLOW_SIZE,
      borderRadius: ECG_GLOW_SIZE / 2,
      backgroundColor: "rgba(0, 139, 128, 0.24)",
    },
    ecgPulseCore: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
      backgroundColor: COLORS.mintAccent,
      shadowColor: COLORS.secondary,
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.75,
      shadowRadius: 5,
      elevation: 3,
    },

    heroCardDivider: {
      height: 1,
      backgroundColor: COLORS.border,
      marginVertical: 16,
    },
    quickAccessLabel: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.textSecondary,
      letterSpacing: 0.7,
      textTransform: "uppercase",
      marginBottom: 6,
    },
    quickAccessList: {
      borderRadius: RADIUS.md,
      borderWidth: borderWidth.thin,
      borderColor: COLORS.border,
      overflow: "hidden",
    },
    quickAccessRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 12,
      minHeight: 46,
    },
    quickAccessBorder: {
      borderBottomWidth: borderWidth.thin,
      borderBottomColor: COLORS.border,
    },
    quickAccessIcon: {
      width: 30,
      height: 30,
      borderRadius: RADIUS.sm,
      backgroundColor: COLORS.primaryLight,
      alignItems: "center",
      justifyContent: "center",
    },
    quickAccessText: {
      flex: 1,
      fontSize: 14,
      fontWeight: "600",
      color: COLORS.text,
    },

    /* Sections */
    sectionHeader: {
      alignItems: "center",
      marginBottom: 30,
    },
    sectionEyebrow: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.accentBlue,
      letterSpacing: 1.0,
      marginBottom: 6,
    },
    sectionTitle: {
      fontSize: 28,
      fontWeight: "800",
      color: COLORS.text,
      textAlign: "center",
      marginBottom: 8,
    },
    sectionSubtitle: {
      fontSize: 15,
      lineHeight: 23,
      color: COLORS.textSecondary,
      textAlign: "center",
      maxWidth: 640,
    },

    /* Grids & Cards */
    cardGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 18,
    },
    serviceCard: {
      backgroundColor: COLORS.surface,
      borderWidth: borderWidth.thin,
      borderColor: COLORS.border,
      borderRadius: RADIUS.lg,
      padding: 22,
      minHeight: 210,
      ...shadow(scheme, 1),
    },
    plannedCard: {
      backgroundColor: COLORS.surface,
      borderWidth: borderWidth.thin,
      borderColor: COLORS.border,
      borderRadius: RADIUS.lg,
      padding: 20,
      minHeight: 190,
    },
    cardTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      marginBottom: 16,
    },
    serviceIconBox: {
      width: 48,
      height: 48,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.primaryLight,
      alignItems: "center",
      justifyContent: "center",
    },
    plannedIconBox: {
      width: 44,
      height: 44,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.surfaceAlt,
      borderWidth: borderWidth.thin,
      borderColor: COLORS.border,
      alignItems: "center",
      justifyContent: "center",
    },
    serviceTitle: {
      fontSize: 17.5,
      fontWeight: "700",
      color: COLORS.text,
      marginBottom: 8,
    },
    plannedTitle: {
      fontSize: 16.5,
      fontWeight: "700",
      color: COLORS.text,
      marginBottom: 8,
    },
    serviceDescription: {
      fontSize: 14,
      lineHeight: 21,
      color: COLORS.textSecondary,
      flex: 1,
    },
    cardFooterLink: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: 16,
    },
    cardFooterLinkText: {
      fontSize: 14,
      fontWeight: "600",
      color: COLORS.primary,
    },
    plannedFooterText: {
      fontSize: 13.5,
      fontWeight: "600",
      color: COLORS.textSecondary,
    },

    /* Steps */
    stepCard: {
      backgroundColor: COLORS.surfaceAlt,
      borderWidth: borderWidth.thin,
      borderColor: COLORS.border,
      borderRadius: RADIUS.lg,
      padding: 22,
    },
    stepBadge: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: COLORS.primaryLight,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 14,
    },
    stepBadgeText: {
      fontSize: 14,
      fontWeight: "700",
      color: COLORS.primary,
    },

    /* Safety Boundaries */
    safetyShell: {
      backgroundColor: COLORS.surface,
      borderWidth: borderWidth.thin,
      borderColor: COLORS.lightBlueBorder,
      borderRadius: RADIUS.xl,
      padding: 24,
      gap: 20,
      ...shadow(scheme, 1),
    },
    safetyHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 14,
    },
    safetyHeaderIcon: {
      width: 50,
      height: 50,
      borderRadius: RADIUS.md,
      backgroundColor: COLORS.primaryLight,
      alignItems: "center",
      justifyContent: "center",
    },
    safetyEyebrow: {
      fontSize: 12,
      fontWeight: "700",
      color: COLORS.primary,
      letterSpacing: 0.9,
      marginBottom: 4,
    },
    safetyTitle: {
      fontSize: 22,
      fontWeight: "800",
      color: COLORS.text,
      marginBottom: 4,
    },
    safetySubtitle: {
      fontSize: 14.5,
      lineHeight: 21,
      color: COLORS.textSecondary,
    },
    boundaryGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 14,
    },
    boundaryTile: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      backgroundColor: COLORS.surfaceAlt,
      borderWidth: borderWidth.thin,
      borderColor: COLORS.border,
      borderRadius: RADIUS.md,
      padding: 16,
    },
    boundaryTitle: {
      fontSize: 15,
      fontWeight: "700",
      color: COLORS.text,
    },
    boundaryDesc: {
      fontSize: 13.5,
      lineHeight: 20,
      color: COLORS.textSecondary,
    },

    /* FAQ */
    faqCard: {
      width: "100%",
      maxWidth: 820,
      alignSelf: "center",
      backgroundColor: COLORS.surface,
      borderWidth: borderWidth.thin,
      borderColor: COLORS.border,
      borderRadius: RADIUS.lg,
      overflow: "hidden",
      ...shadow(scheme, 1),
    },
    faqRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 18,
      minHeight: 54,
      paddingVertical: 12,
    },
    faqQuestion: {
      flex: 1,
      fontSize: 15,
      fontWeight: "600",
      color: COLORS.text,
    },
    faqAnswer: {
      paddingHorizontal: 18,
      paddingBottom: 16,
      fontSize: 14,
      lineHeight: 22,
      color: COLORS.textSecondary,
    },
    faqMoreWrap: {
      alignItems: "center",
      marginTop: 18,
    },

    /* Footer */
    footerWrapper: {
      backgroundColor: COLORS.background,
      borderTopWidth: borderWidth.thin,
      borderTopColor: COLORS.border,
      paddingVertical: 36,
    },
    footerInner: {
      gap: 28,
    },
    footerInnerDesktop: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
    },
    footerBrandCol: {
      gap: 8,
      maxWidth: 340,
    },
    footerBrandRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    footerBrandName: {
      fontSize: 18,
      fontWeight: "800",
      color: COLORS.text,
    },
    footerTagline: {
      fontSize: 13.5,
      lineHeight: 20,
      color: COLORS.textSecondary,
    },
    footerCopy: {
      fontSize: 12.5,
      color: COLORS.textSecondary,
      marginTop: 2,
    },
    footerNavCols: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 40,
    },
    footerCol: {
      gap: 6,
      minWidth: 140,
    },
    footerHeading: {
      fontSize: 12.5,
      fontWeight: "700",
      color: COLORS.text,
      letterSpacing: 0.6,
      textTransform: "uppercase",
      marginBottom: 4,
    },
    footerLinkTouch: {
      paddingVertical: 3,
    },
    footerLinkText: {
      fontSize: 14,
      fontWeight: "500",
      color: COLORS.primary,
    },
  });
