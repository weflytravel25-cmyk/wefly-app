import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/contexts/AuthContext";
import { useI18n } from "@/src/i18n";
import { colors, spacing, radius, fonts } from "@/src/theme/tokens";

const LOGO = require("../assets/brand/wefly-logo.png");

export default function Login() {
  const { user, loginWithGoogle, loading } = useAuth();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  React.useEffect(() => {
    if (user) router.replace("/(tabs)/explore");
  }, [user, router]);

  const handleLogin = async () => {
    setBusy(true);
    try {
      await loginWithGoogle();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <Image
        source={{
          uri: "https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=1400&q=80",
        }}
        style={StyleSheet.absoluteFillObject}
        contentFit="cover"
      />
      <LinearGradient
        colors={["rgba(15,61,30,0.30)", "rgba(15,61,30,0.72)", "rgba(11,17,32,0.98)"]}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFillObject}
      />

      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.topBrand}>
          <Image
            source={LOGO}
            style={styles.logo}
            contentFit="contain"
            transition={200}
          />
          <Text style={styles.brandSub}>I, You, WeFly</Text>
        </View>

        <View style={styles.hero}>
          <Text style={styles.title}>{t("login.title")}</Text>
          <Text style={styles.subtitle}>
            {t("login.subtitle")}
          </Text>
        </View>

        <View style={styles.footer}>
          <Pressable
            onPress={handleLogin}
            disabled={busy || loading}
            style={({ pressed }) => [
              styles.googleBtn,
              (busy || pressed) && { opacity: 0.85 },
            ]}
            testID="google-login-button"
          >
            {busy ? (
              <ActivityIndicator color={colors.onSurface} />
            ) : (
              <>
                <View style={styles.gLogo}>
                  <Text style={styles.gText}>G</Text>
                </View>
                <Text style={styles.googleText}>{t("login.google")}</Text>
              </>
            )}
          </Pressable>

          <View style={styles.metaRow}>
            <Text style={styles.metaMono}>{t("login.footer")}</Text>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceInverse },
  safe: { flex: 1, paddingHorizontal: spacing.xl, justifyContent: "space-between" },
  topBrand: {
    alignItems: "center",
    marginTop: spacing.xl,
  },
  logo: {
    width: 320,
    height: 118,
    marginBottom: spacing.sm,
  },
  brandSub: {
    color: colors.brandSecondary,
    fontFamily: fonts.mono,
    fontSize: 13,
    letterSpacing: 2,
    fontWeight: "600",
    textAlign: "center",
  },
  hero: {},
  title: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 56,
    fontWeight: "800",
    letterSpacing: -1.5,
    lineHeight: 58,
  },
  subtitle: {
    color: "rgba(255,255,255,0.75)",
    fontFamily: fonts.body,
    fontSize: 16,
    marginTop: spacing.md,
    lineHeight: 22,
  },
  footer: { marginBottom: spacing.lg },
  googleBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    backgroundColor: colors.brandSecondary,
    paddingVertical: 16,
    borderRadius: radius.pill,
    shadowColor: colors.brandSecondary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 6,
  },
  gLogo: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  gText: {
    color: "#4285F4",
    fontFamily: fonts.displayBold,
    fontWeight: "800",
    fontSize: 15,
  },
  googleText: {
    color: colors.onBrandSecondary,
    fontFamily: fonts.displayBold,
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  metaRow: { alignItems: "center", marginTop: spacing.lg },
  metaMono: {
    color: "rgba(255,255,255,0.45)",
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 2,
  },
});
