import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/contexts/AuthContext";
import { useI18n } from "@/src/i18n";
import { colors, spacing, radius, fonts } from "@/src/theme/tokens";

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
          uri: "https://images.unsplash.com/photo-1593182440709-4b7b56482c55?crop=entropy&cs=srgb&fm=jpg&w=1200&q=85",
        }}
        style={StyleSheet.absoluteFillObject}
        contentFit="cover"
      />
      <LinearGradient
        colors={["rgba(11,17,32,0.35)", "rgba(11,17,32,0.72)", "rgba(11,17,32,0.98)"]}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFillObject}
      />

      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.topBrand}>
          <View style={styles.wing}>
            <Ionicons name="airplane" size={22} color={colors.brandSecondary} />
          </View>
          <Text style={styles.brand}>{t("login.brand")}</Text>
          <Text style={styles.brandSub}>· {t("login.tagline")}</Text>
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
  topBrand: { flexDirection: "row", alignItems: "center", marginTop: spacing.lg },
  wing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(234,179,8,0.15)",
    borderWidth: 1,
    borderColor: "rgba(234,179,8,0.4)",
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.sm,
  },
  brand: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: 4,
  },
  brandSub: {
    color: "rgba(255,255,255,0.5)",
    fontFamily: fonts.mono,
    fontSize: 11,
    marginLeft: spacing.sm,
    letterSpacing: 1.4,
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
    color: "rgba(255,255,255,0.72)",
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
    color: "rgba(255,255,255,0.4)",
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 2,
  },
});
