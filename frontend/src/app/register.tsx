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


const DEMO_HIGHLIGHTS = [
  {
    icon: "person-circle-outline",
    titleKey: "auth.demoHighlights.simTitle",
    detailKey: "auth.demoHighlights.simDetail",
  },
  {
    icon: "medkit-outline",
    titleKey: "auth.demoHighlights.accessTitle",
    detailKey: "auth.demoHighlights.accessDetail",
  },
  {
    icon: "checkmark-done-outline",
    titleKey: "auth.demoHighlights.rulesTitle",
    detailKey: "auth.demoHighlights.rulesDetail",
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

type RegisterFieldErrors = {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
};

export default function RegisterScreen() {
  const COLORS = useColors();
  const { backIcon } = usePreferences();
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<RegisterFieldErrors>({});

  const clearFieldError = (field: keyof RegisterFieldErrors) => {
    if (error) setError("");
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleRegister = () => {
    setError("");
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || !trimmedEmail || !password || !confirmPassword) {
      setFieldErrors({
        name: !trimmedName ? t("validation.nameRequired") : undefined,
        email: !trimmedEmail ? t("validation.emailRequired") : undefined,
        password: !password ? t("validation.passwordRequired") : undefined,
        confirmPassword: !confirmPassword
          ? t("validation.confirmPasswordRequired")
          : undefined,
      });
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

    if (password !== confirmPassword) {
      const msg = t("validation.passwordsMismatch");
      setFieldErrors({ confirmPassword: msg });
      setError(msg);
      return;
    }

    setFieldErrors({});
    // Demo only. No credentials are saved.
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
                  {t("auth.accountEyebrow")}
                </Text>

                <Text style={styles.infoHeading}>
                  {t("auth.registerHeadingStart")}{" "}
                  <Text style={styles.infoHeadingAccent}>{t("auth.registerHeadingAccent")}</Text>
                </Text>

                <Text style={styles.infoSubtitle}>
                  {t("auth.registerInfoSubtitle")}
                </Text>

                <View style={styles.demoCard}>
                  <View style={styles.demoCardHeader}>
                    <Ionicons
                      name="information-circle-outline"
                      size={20}
                      color={COLORS.accentBlue}
                    />
                    <Text style={styles.demoCardTitle}>
                      {t("auth.prototypeNotice")}
                    </Text>
                  </View>

                  <View style={styles.demoList}>
                    {DEMO_HIGHLIGHTS.map((item) => (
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
                  <Text style={styles.demoPillText}>{t("auth.demoRegistrationPill")}</Text>
                </View>
              </View>

              <View style={styles.header}>
                <View style={styles.logoCircle}>
                  <Ionicons
                    name="person-add-outline"
                    size={36}
                    color={COLORS.primary}
                  />
                </View>
                <Text style={styles.title}>{t("auth.registerTitle")}</Text>
                <Text style={styles.subtitle}>
                  {t("auth.registerSubtitle")}
                </Text>
              </View>

              <CBInput
                label={t("auth.fields.fullName")}
                icon="person-outline"
                placeholder={t("auth.fields.fullNamePlaceholder")}
                value={name}
                onChangeText={(value) => {
                  setName(value);
                  clearFieldError("name");
                }}
                error={fieldErrors.name}
              />

              <CBInput
                label={t("auth.fields.email")}
                icon="mail-outline"
                placeholder={t("auth.fields.emailPlaceholder")}
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  clearFieldError("email");
                }}
                error={fieldErrors.email}
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <CBInput
                label={t("auth.fields.password")}
                icon="lock-closed-outline"
                placeholder={t("auth.fields.passwordCreatePlaceholder")}
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  clearFieldError("password");
                }}
                error={fieldErrors.password}
                isPassword
              />

              <CBInput
                label={t("auth.fields.confirmPassword")}
                icon="lock-closed-outline"
                placeholder={t("auth.fields.confirmPasswordPlaceholder")}
                value={confirmPassword}
                onChangeText={(value) => {
                  setConfirmPassword(value);
                  clearFieldError("confirmPassword");
                }}
                error={fieldErrors.confirmPassword}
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
                title={t("auth.createDemoAccount")}
                onPress={handleRegister}
              />

              <View style={styles.loginRow}>
                <Text style={styles.footerPrompt}>
                  {t("auth.alreadyHaveAccount")}
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => router.replace("/login")}
                >
                  <Text style={styles.link}> {t("auth.signIn")}</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.noticeBox}>
                <Ionicons
                  name="shield-outline"
                  size={16}
                  color={COLORS.accentBlue}
                />
                <Text style={styles.notice}>
                  {t("auth.registerDemoFooter")}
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
    maxWidth: 480,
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
    marginBottom: 24,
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
    textAlign: "center",
    marginTop: 6,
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
  loginRow: {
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
  noticeBox: {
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
  notice: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
});
