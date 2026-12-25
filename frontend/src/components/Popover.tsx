import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";

import { usePreferences } from "../preferences/PreferencesProvider";
import { radius, shadow, useAppTheme } from "../theme";

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Distance from the top of the window. */
  top: number;
  /** Distance from the end (right in LTR, left in RTL) edge of the window. */
  right: number;
  width?: number;
  maxHeight?: number;
  accessibilityLabel: string;
  children: React.ReactNode;
};

/**
 * Lightweight dropdown anchored to the top-end corner of the window.
 * Anchors to right in LTR and left in RTL so it aligns beneath header controls.
 */
export default function Popover({
  visible,
  onClose,
  top,
  right,
  width = 280,
  maxHeight: maxHeightProp = 900,
  accessibilityLabel,
  children,
}: Props) {
  const { colors, scheme } = useAppTheme();
  const { isRtl } = usePreferences();
  const { t } = useTranslation();
  const { height: windowHeight } = useWindowDimensions();
  const maxHeight = Math.min(maxHeightProp, windowHeight - top - 12);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityLabel={t("common.closeMenu")}
        accessibilityRole="button"
      />
      <View
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFill, { direction: isRtl ? "rtl" : "ltr" }]}
      >
        <View
          accessibilityLabel={accessibilityLabel}
          style={[
            styles.panel,
            shadow(scheme, 3),
            isRtl ? { left: right } : { right },
            {
              top,
              width,
              maxHeight,
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <ScrollView
            style={{ maxHeight }}
            contentContainerStyle={{ paddingBottom: 6 }}
            bounces={false}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: "absolute",
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
});
