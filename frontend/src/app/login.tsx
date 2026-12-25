import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import CBInput from "../components/CBInput";
import CBButton from "../components/CBButton";
import { FadeInView } from "../components/Motion";
import { RADIUS } from "../constants/carebridge";
import { usePreferences } from "../preferences/PreferencesProvider";
import {
  Text,
  shadow,
  useAppTheme,
  useColors,
  useThemedStyles,
  type ColorScheme,
  type ThemeColors,
} from "../theme";

const USE_NATIVE_DRIVER = Platform.OS !== "web";


const DEMO_NOTES = [
  {
    icon: "flask-outline",
    titleKey: "auth.demoNotes.modeTitle",
    detailKey: "auth.demoNotes.modeDetail",
  },
  {
    icon: "shield-checkmark-outline",
    titleKey: "auth.demoNotes.noCredsTitle",
    detailKey: "auth.demoNotes.noCredsDetail",
  },
  {
    icon: "pulse-outline",
    titleKey: "auth.demoNotes.previewTitle",
    detailKey: "auth.demoNotes.previewDetail",
  },
] as const;

function PulsingHeartIcon() {
  const COLORS = useColors();
  const { reducedMotion } = useAppTheme();
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.22,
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
          toValue: 1.14,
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
      <Ionicons name="heart" size={13} color={COLORS.mintAccent} />
    </Animated.View>
  );
}

export default function LoginScreen() {
  const COLORS = useColors();
  const { backIcon } = usePreferences();
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});

  const handleEmailChange = (value: string) => {
    setEmail(value);
    if (error) setError("");
    if (fieldErrors.email) {
      setFieldErrors((prev) => ({ ...prev, email: undefined }));
    }
  };

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    if (error) setError("");
    if (fieldErrors.password) {
      setFieldErrors((prev) => ({ ...prev, password: undefined }));
    }
  };

  const handleLogin = () => {
    setError("");
    const nextFieldErrors: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail || !password) {
      if (!trimmedEmail) nextFieldErrors.email = t("validation.emailRequired");
      if (!password) nextFieldErrors.password = t("validation.passwordRequired");
      setFieldErrors(nextFieldErrors);
      setError(t("validation.completeAllFields"));
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      const msg = t("validation.emailInvalid");
      setFieldErrors({ email: msg });
      setError(msg);
      return;
    }

    if (password.length < 8) {
      const msg = t("validation.passwordMinLength");
      setFieldErrors({ password: msg });
      setError(msg);
      return;
    }

    setFieldErrors({});
    // Demo navigation only. No real authentication yet.
    router.replace("/dashboard");
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Main Content */}
        <View style={styles.body}>
          <FadeInView
            style={[
              styles.layoutContainer,
              isDesktop && styles.layoutContainerDesktop,
            ]}
          >
            {isDesktop && (
              <View style={styles.infoPanel}>
                <Text style={styles.eyebrowText}>
                  {t("auth.patientPortal")}
                </Text>

                <Text style={styles.infoHeading}>
                  {t("auth.welcomeHeadingStart")}{" "}
                  <Text style={styles.infoHeadingAccent}>{t("auth.welcomeHeadingAccent")}</Text>
                </Text>

                <Text style={styles.infoSubtitle}>
                  {t("auth.loginInfoSubtitle")}
                </Text>

                <View style={styles.demoCard}>
                  <View style={styles.demoCardHeader}>
                    <Ionicons
                      name="information-circle-outline"
                      size={20}
                      color={COLORS.accentBlue}
                    />
                    <Text style={styles.demoCardTitle}>
                      {t("auth.demoAuthNotice")}
                    </Text>
                  </View>

                  <View style={styles.demoList}>
                    {DEMO_NOTES.map((item) => (
                      <View key={item.titleKey} style={styles.demoRow}>
                        <View style={styles.demoIconBox}>
                          <Ionicons
                            name={item.icon}
                            size={17}
                            color={COLORS.primary}
                          />
                        </View>
                        <View style={styles.demoTextWrap}>
                          <Text style={styles.demoRowTitle}>{t(item.titleKey)}</Text>
                          <Text style={styles.demoRowDetail}>
                            {t(item.detailKey)}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              </View>
            )}

            {/* Auth Card */}
            <View
              style={[
                styles.card,
                isDesktop && styles.cardDesktop,
              ]}
            >
              <View style={styles.cardTopRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t("auth.backToHome")}
                  onPress={() => router.replace("/")}
                  style={styles.backIconBtn}
                >
                  <Ionicons
                    name={backIcon}
                    size={20}
                    color={COLORS.primary}
                  />
                </TouchableOpacity>

                <View style={styles.demoPill}>
                  <PulsingHeartIcon />
                  <Text style={styles.demoPillText}>{t("auth.demoAuthPill")}</Text>
                </View>
              </View>

              <View style={styles.header}>
                <View style={styles.logoCircle}>
                  <Ionicons
                    name="heart-circle"
                    size={46}
                    color={COLORS.primary}
                  />
                </View>
                <Text style={styles.title}>{t("auth.loginTitle")}</Text>
                <Text style={styles.subtitle}>
                  {t("auth.loginSubtitle")}
                </Text>
              </View>

              <CBInput
                label={t("auth.fields.email")}
                icon="mail-outline"
                placeholder={t("auth.fields.emailPlaceholder")}
                value={email}
                onChangeText={handleEmailChange}
                error={fieldErrors.email}
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <CBInput
                label={t("auth.fields.password")}
                icon="lock-closed-outline"
                placeholder={t("auth.fields.passwordPlaceholder")}
                value={password}
                onChangeText={handlePasswordChange}
                error={fieldErrors.password}
                isPassword
              />

              {error ? (
                <View style={styles.errorBanner}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={18}
                    color={COLORS.error}
                  />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <CBButton
                title={t("auth.signInDemo")}
                onPress={handleLogin}
              />

              <View style={styles.registerRow}>
                <Text style={styles.footerPrompt}>
                  {t("auth.noAccount")}
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => router.push("/register")}
                >
                  <Text style={styles.link}> {t("auth.createOne")}</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.demoNoticeBox}>
                <Ionicons
                  name="shield-outline"
                  size={16}
                  color={COLORS.accentBlue}
                />
                <Text style={styles.demoNotice}>
                  {t("auth.loginDemoFooter")}
                </Text>
              </View>
            </View>
          </FadeInView>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: ThemeColors, scheme: ColorScheme) =>
  StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.lightBlueBg,
  },
  scroll: {
    flexGrow: 1,
  },

  /* Body Layout */
  body: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: 32,
  },
  layoutContainer: {
    width: "100%",
    maxWidth: 1020,
    alignSelf: "center",
    gap: 32,
  },
  layoutContainerDesktop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 44,
  },

  /* Desktop Info Panel */
  infoPanel: {
    flex: 1,
  },
  eyebrowText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.primary,
    letterSpacing: 0.9,
    marginBottom: 14,
  },
  infoHeading: {
    fontSize: 38,
    lineHeight: 46,
    fontWeight: "800",
    color: COLORS.text,
    marginBottom: 14,
  },
  infoHeadingAccent: {
    color: COLORS.primary,
  },
  infoSubtitle: {
    fontSize: 15,
    lineHeight: 24,
    color: COLORS.textSecondary,
    marginBottom: 24,
    maxWidth: 440,
  },
  demoCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.lightBlueBorder,
    padding: 20,
  },
  demoCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
  },
  demoCardTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text,
  },
  demoList: {
    gap: 14,
  },
  demoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  demoIconBox: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  demoTextWrap: {
    flex: 1,
  },
  demoRowTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text,
    marginBottom: 2,
  },
  demoRowDetail: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },

  /* Auth Card */
  card: {
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.lightBlueBorder,
    padding: 28,
    ...shadow(scheme, 2),
  },
  cardDesktop: {
    flex: 0.95,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  backIconBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.lightBlueBg,
    borderWidth: 1,
    borderColor: COLORS.lightBlueBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  demoPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.mintSurface,
    borderWidth: 1,
    borderColor: COLORS.mintBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  demoPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.primary,
  },
  header: {
    alignItems: "center",
    marginBottom: 26,
  },
  logoCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: COLORS.text,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 6,
    textAlign: "center",
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
  },
  errorText: {
    flex: 1,
    color: COLORS.error,
    fontSize: 13,
    fontWeight: "500",
  },
  registerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "baseline",
    marginTop: 20,
  },
  footerPrompt: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  link: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "700",
  },
  demoNoticeBox: {
    marginTop: 20,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: COLORS.lightBlueBg,
    borderWidth: 1,
    borderColor: COLORS.lightBlueBorder,
    borderRadius: RADIUS.md,
    padding: 12,
  },
  demoNotice: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
});
