import "@/global.css";

import { View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { I18nextProvider, useTranslation } from "react-i18next";

import AppHeader from "../components/AppHeader";
import BottomNav from "../components/BottomNav";
import i18n from "../i18n";
import { PreferencesProvider, usePreferences } from "../preferences/PreferencesProvider";
import { ThemeProvider, useAppTheme } from "../theme";

function ThemedStack() {
  const { colors, isDark } = useAppTheme();
  const { isRtl } = usePreferences();
  const { t } = useTranslation();

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        direction: isRtl ? "rtl" : "ltr",
      }}
    >
      <StatusBar style={isDark ? "light" : "dark"} />

      <View style={{ flex: 1 }}>
        <Stack
          screenOptions={{
            // One shared, responsive header for every page.
            header: () => <AppHeader />,
            contentStyle: {
              backgroundColor: colors.background,
            },
          }}
        >
          <Stack.Screen name="index" options={{ title: t("common.appName") }} />
          <Stack.Screen name="pharmacist" options={{ title: t("nav.pharmacist") }} />
          <Stack.Screen name="medicines" options={{ title: t("medicines.title") }} />
          <Stack.Screen name="hospitals" options={{ title: t("nav.hospitals") }} />
          <Stack.Screen name="doctors" options={{ title: t("nav.doctors") }} />
          <Stack.Screen name="pharmacies" options={{ title: t("nav.pharmacies") }} />
          <Stack.Screen name="dashboard" options={{ title: t("nav.dashboard") }} />
          <Stack.Screen name="profile" options={{ title: t("profile.title") }} />
          <Stack.Screen name="settings" options={{ title: t("settings.title") }} />
          <Stack.Screen name="login" options={{ title: t("menu.signIn") }} />
          <Stack.Screen name="register" options={{ title: t("auth.registerTitle") }} />
          <Stack.Screen name="coming-soon" options={{ title: t("common.comingSoon") }} />
        </Stack>
      </View>

      <BottomNav />
    </View>
  );
}

export default function RootLayout() {
  return (
    <I18nextProvider i18n={i18n}>
      <ThemeProvider>
        <PreferencesProvider>
          <ThemedStack />
        </PreferencesProvider>
      </ThemeProvider>
    </I18nextProvider>
  );
}
