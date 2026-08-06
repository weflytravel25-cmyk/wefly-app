import React, { useEffect, useRef } from "react";
import { View, Text, StyleSheet, Pressable, Animated, Easing, Platform } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/contexts/AuthContext";
import { useI18n } from "@/src/i18n";
import { storage } from "@/src/utils/storage";
import { spacing, radius, fonts } from "@/src/theme/tokens";

const BRAND_GREEN = "#9ccea2";
const BRAND_GREEN_DARK = "#0F3D1E";
const LOGO_WHITE = require("../assets/brand/wefly-logo-white.png");

const SEEN_KEY = "wefly_onboarding_seen";

const FEATURES: { icon: any; titleKey: string; subKey: string }[] = [
  { icon: "sparkles-outline", titleKey: "onboarding.f1.title", subKey: "onboarding.f1.sub" },
  { icon: "people-outline", titleKey: "onboarding.f2.title", subKey: "onboarding.f2.sub" },
  { icon: "ticket-outline", titleKey: "onboarding.f3.title", subKey: "onboarding.f3.sub" },
];

export default function Onboarding() {
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useI18n();
  const logoScale = useRef(new Animated.Value(0.7)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const contentOpacity = useRef(new Animated.Value(0)).current;
  const cardsY = useRef(new Animated.Value(24)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.spring(logoScale, { toValue: 1, tension: 60, friction: 8, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(contentOpacity, {
          toValue: 1,
          duration: 500,
          delay: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(cardsY, {
          toValue: 0,
          duration: 600,
          delay: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [logoOpacity, logoScale, contentOpacity, cardsY]);

  const proceed = async () => {
    storage.setItem(SEEN_KEY, "1");
    router.replace(user ? "/(tabs)/explore" : "/login");
  };

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        {/* Logo */}
        <Animated.View
          style={[
            styles.logoWrap,
            { opacity: logoOpacity, transform: [{ scale: logoScale }] },
          ]}
        >
          <Image source={LOGO_WHITE} style={styles.logo} contentFit="contain" />
          <Text style={styles.tagline}>I, You, WeFly</Text>
        </Animated.View>

        {/* Bottom content sheet */}
        <Animated.View style={[styles.sheet, { opacity: contentOpacity, transform: [{ translateY: cardsY }] }]}>
          <View style={styles.handle} />

          <Text style={styles.title}>{t("onboarding.title")}</Text>
          <Text style={styles.subtitle}>{t("onboarding.subtitle")}</Text>

          {/* Feature list */}
          <View style={styles.features}>
            {FEATURES.map((f) => (
              <View key={f.titleKey} style={styles.featureRow}>
                <View style={styles.featureIcon}>
                  <Ionicons name={f.icon} size={20} color={BRAND_GREEN_DARK} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.featureTitle}>{t(f.titleKey)}</Text>
                  <Text style={styles.featureSub}>{t(f.subKey)}</Text>
                </View>
              </View>
            ))}
          </View>

          {/* CTA */}
          <Pressable
            onPress={proceed}
            style={({ pressed }) => [styles.cta, pressed && { opacity: 0.9 }]}
            testID="onboarding-cta"
          >
            <Text style={styles.ctaText}>{t("onboarding.cta")}</Text>
            <Ionicons name="arrow-forward" size={18} color="#fff" />
          </Pressable>

          <Text style={styles.legal}>{t("onboarding.legal")}</Text>
        </Animated.View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BRAND_GREEN },
  safe: { flex: 1, justifyContent: "space-between" },
  logoWrap: {
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
    paddingTop: spacing.xxxl,
  },
  logo: {
    width: 220,
    height: 90,
  },
  tagline: {
    color: "#fff",
    fontFamily: fonts.mono,
    fontSize: 12,
    letterSpacing: 3,
    marginTop: spacing.md,
    fontWeight: "600",
    opacity: 0.9,
  },
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: Platform.OS === "ios" ? spacing.xl : spacing.xxl,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 12,
  },
  handle: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#E2E8F0",
    alignSelf: "center",
    marginBottom: spacing.lg,
  },
  title: {
    fontFamily: fonts.displayBold,
    fontSize: 26,
    fontWeight: "800",
    color: BRAND_GREEN_DARK,
    letterSpacing: -0.5,
    lineHeight: 30,
    marginBottom: 6,
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: "#475569",
    lineHeight: 20,
    marginBottom: spacing.lg,
  },
  features: {
    gap: spacing.md,
    marginBottom: spacing.xl,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  featureIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: BRAND_GREEN + "33",
    alignItems: "center",
    justifyContent: "center",
  },
  featureTitle: {
    fontFamily: fonts.displayBold,
    fontSize: 15,
    fontWeight: "700",
    color: BRAND_GREEN_DARK,
  },
  featureSub: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: "#64748B",
    marginTop: 1,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: BRAND_GREEN_DARK,
    shadowColor: BRAND_GREEN_DARK,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 6,
  },
  ctaText: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  legal: {
    textAlign: "center",
    marginTop: spacing.md,
    fontFamily: fonts.body,
    fontSize: 11,
    color: "#94A3B8",
    letterSpacing: 0.2,
  },
});
