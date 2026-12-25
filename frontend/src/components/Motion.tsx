import React, { useEffect, useRef } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  type AccessibilityRole,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useAppTheme } from "../theme/ThemeProvider";
import { motion } from "../theme/tokens";

const USE_NATIVE_DRIVER = Platform.OS !== "web";

type FadeInViewProps = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  delay?: number;
  duration?: number;
  offset?: number;
};

/**
 * Lightweight entrance transition that settles immediately when reduced motion is enabled.
 */
export function FadeInView({
  children,
  style,
  delay = 0,
  duration = motion.normal,
  offset = motion.entranceOffset,
}: FadeInViewProps) {
  const { reducedMotion } = useAppTheme();
  const opacity = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const translateY = useRef(new Animated.Value(reducedMotion ? 0 : offset)).current;

  useEffect(() => {
    if (reducedMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }

    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);

    anim.start();
    return () => anim.stop();
  }, [delay, duration, opacity, reducedMotion, translateY]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

type PressableScaleProps = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  scaleTo?: number;
};

/**
 * Subtle press feedback wrapper. Uses opacity-only feedback when reduced motion is enabled.
 */
export function PressableScale({
  children,
  style,
  containerStyle,
  onPress,
  disabled = false,
  accessibilityLabel,
  accessibilityRole = "button",
  scaleTo = motion.pressScale,
}: PressableScaleProps) {
  const { reducedMotion } = useAppTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  const animateTo = (toScale: number, toOpacity: number) => {
    if (reducedMotion) {
      opacity.setValue(toOpacity);
      return;
    }

    Animated.parallel([
      Animated.spring(scale, {
        toValue: toScale,
        useNativeDriver: USE_NATIVE_DRIVER,
        speed: 36,
        bounciness: 2,
      }),
      Animated.timing(opacity, {
        toValue: toOpacity,
        duration: 110,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  };

  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => animateTo(scaleTo, 0.92)}
      onPressOut={() => animateTo(1, 1)}
      style={[
        containerStyle,
        Platform.OS === "web"
          ? ({ cursor: disabled ? "default" : "pointer" } as ViewStyle)
          : null,
      ]}
    >
      <Animated.View
        style={[
          style,
          reducedMotion
            ? { opacity }
            : { opacity, transform: [{ scale }] },
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}
