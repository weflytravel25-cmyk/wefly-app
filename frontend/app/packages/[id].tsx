import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, Pressable,
  ActivityIndicator, TextInput, KeyboardAvoidingView, Platform,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { api } from "@/src/api/client";
import { useI18n } from "@/src/i18n";
import { useAuth } from "@/src/contexts/AuthContext";
import { useCurrency } from "@/src/contexts/CurrencyContext";
import { useAutoTranslate } from "@/src/contexts/TranslateContext";
import { shareTrip } from "@/src/utils/shareTrip";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

export default function PackageDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const { user } = useAuth();
  const { formatPrice } = useCurrency();
  const { translate } = useAutoTranslate();
  const router = useRouter();
  const [pkg, setPkg] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState(user?.email || "");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bookingIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!id) return;
    api.getPackage(String(id)).then(setPkg).catch(() => {}).finally(() => setLoading(false));
  }, [id]);

  const startCheckout = useCallback(async () => {
    if (!pkg) return;
    if (!email.includes("@")) {
      setError("Enter a valid billing email");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const redirect = Platform.OS === "web"
        ? (typeof window !== "undefined" ? window.location.origin + "/booking/pending" : "/")
        : Linking.createURL("booking/pending");

      const { checkout_url, booking_id } = await api.createCheckout({
        package_id: pkg.package_id,
        billing_email: email,
        app_redirect_url: redirect,
      });
      bookingIdRef.current = booking_id;

      if (Platform.OS === "web") {
        if (typeof window !== "undefined") window.location.href = checkout_url;
      } else {
        await WebBrowser.openBrowserAsync(checkout_url);
      }

      // After the browser closes, navigate to booking status screen
      router.replace({ pathname: "/booking/[id]", params: { id: booking_id } });
    } catch (e: any) {
      setError(e?.message || "Checkout error");
    } finally {
      setBusy(false);
    }
  }, [pkg, email, router]);

  if (loading || !pkg) {
    return (
      <View style={styles.loadingRoot}>
        <ActivityIndicator size="large" color={colors.brandSecondary} />
      </View>
    );
  }

  return (
    <View style={styles.root} testID="package-detail">
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={{ paddingBottom: 220 }} showsVerticalScrollIndicator={false}>
          <View style={styles.hero}>
            <Image source={{ uri: pkg.cover_image_url }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
            <LinearGradient
              colors={["rgba(11,17,32,0.15)", "rgba(11,17,32,0.85)"]}
              style={StyleSheet.absoluteFillObject}
            />
            <SafeAreaView edges={["top"]} style={styles.heroTop}>
              <View style={styles.heroTopLeft}>
                <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={12} testID="back-button">
                  <Ionicons name="chevron-back" size={22} color="#fff" />
                </Pressable>
                <Pressable
                  onPress={() =>
                    shareTrip({
                      emoji: "🎒",
                      title: pkg.title,
                      subtitle: `${pkg.destination} · ${pkg.date_from} → ${pkg.date_to} · ${formatPrice(pkg.price_eur_cents / 100)}`,
                      path: `/packages/${pkg.package_id || id}`,
                    })
                  }
                  style={styles.backBtn}
                  hitSlop={12}
                  testID="share-button"
                >
                  <Ionicons name="share-outline" size={20} color="#fff" />
                </Pressable>
              </View>
              <View style={styles.priceHero}>
                <Text style={styles.priceHeroLabel}>FROM</Text>
                <Text style={styles.priceHeroValue}>{formatPrice(pkg.price_eur_cents / 100)}</Text>
              </View>
            </SafeAreaView>

            <View style={styles.heroContent}>
              <Text style={styles.destText}>{translate(pkg.destination).toUpperCase()}</Text>
              <Text style={styles.titleText}>{translate(pkg.title)}</Text>
              <Text style={styles.subtitleText}>{translate(pkg.subtitle)}</Text>
            </View>
          </View>

          <View style={styles.body}>
            {/* Meta card */}
            <View style={styles.metaCard}>
              <View style={styles.metaRow}>
                <View style={styles.metaCell}>
                  <Text style={styles.metaLabel}>DATES</Text>
                  <Text style={styles.metaValue}>{pkg.date_from}</Text>
                  <Text style={styles.metaValueSub}>→ {pkg.date_to}</Text>
                </View>
                <View style={styles.metaDivider} />
                <View style={styles.metaCell}>
                  <Text style={styles.metaLabel}>DURATION</Text>
                  <Text style={styles.metaValue}>{pkg.duration_days} days</Text>
                </View>
                <View style={styles.metaDivider} />
                <View style={styles.metaCell}>
                  <Text style={styles.metaLabel}>SPOTS</Text>
                  <Text style={styles.metaValue}>{pkg.spots_available}/{pkg.spots_total}</Text>
                </View>
              </View>
            </View>

            {/* Highlights */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{t("packages.highlights")}</Text>
              {(pkg.highlights || []).map((h: string, i: number) => (
                <View key={i} style={styles.highlightRow}>
                  <View style={styles.highlightDot}>
                    <Ionicons name="checkmark" size={14} color={colors.onBrandSecondary} />
                  </View>
                  <Text style={styles.highlightText}>{translate(h)}</Text>
                </View>
              ))}
            </View>

            {/* Checkout form */}
            {checkoutOpen && (
              <View style={[styles.section, styles.checkoutBox]}>
                <Text style={styles.sectionTitle}>{t("packages.checkout.email")}</Text>
                <TextInput
                  testID="input-email"
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.onSurfaceTertiary}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={styles.input}
                />
                {error && (
                  <View style={styles.errorBox}>
                    <Ionicons name="warning-outline" size={16} color={colors.error} />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                )}
                <Text style={styles.testCardNote}>
                  🧪 Test mode · Card: 4242 4242 4242 4242 · Any future date · Any CVC
                </Text>
              </View>
            )}
          </View>
        </ScrollView>

        {/* Sticky CTA */}
        <View style={styles.stickyCta}>
          <Pressable
            onPress={() => checkoutOpen ? startCheckout() : setCheckoutOpen(true)}
            disabled={busy}
            style={({ pressed }) => [styles.cta, pressed && { opacity: 0.9 }]}
            testID="book-btn"
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name={checkoutOpen ? "card" : "flash"} size={18} color="#fff" />
                <Text style={styles.ctaText}>
                  {checkoutOpen ? t("packages.checkout.cta") : t("packages.book.now")}
                </Text>
                <Text style={styles.ctaPrice}>{formatPrice(pkg.price_eur_cents / 100)}</Text>
              </>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  loadingRoot: {
    flex: 1, backgroundColor: colors.surfaceInverse,
    alignItems: "center", justifyContent: "center",
  },
  hero: { height: 360, position: "relative" },
  heroTop: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start",
    paddingHorizontal: spacing.md,
  },
  heroTopLeft: {
    flexDirection: "row", gap: 8, alignItems: "center",
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: "rgba(11,17,32,0.35)",
    alignItems: "center", justifyContent: "center",
  },
  priceHero: {
    marginTop: 4, marginRight: 4,
    backgroundColor: colors.brandSecondary,
    paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.md,
  },
  priceHeroLabel: {
    color: colors.onBrandSecondary, fontFamily: fonts.mono,
    fontSize: 9, letterSpacing: 1.4,
  },
  priceHeroValue: {
    color: colors.onBrandSecondary, fontFamily: fonts.displayBold,
    fontSize: 20, fontWeight: "800",
  },
  heroContent: {
    position: "absolute", bottom: spacing.xl, left: spacing.xl, right: spacing.xl,
  },
  destText: {
    color: colors.brandTertiary, fontFamily: fonts.mono,
    fontSize: 11, letterSpacing: 2, marginBottom: 6,
  },
  titleText: {
    color: "#fff", fontFamily: fonts.displayBold,
    fontSize: 32, fontWeight: "800", lineHeight: 36, letterSpacing: -0.5,
  },
  subtitleText: {
    color: "rgba(255,255,255,0.75)", fontFamily: fonts.body,
    fontSize: 15, marginTop: 6,
  },
  body: { padding: spacing.xl },
  metaCard: {
    backgroundColor: colors.surfaceInverse,
    borderRadius: radius.lg, padding: spacing.lg,
    marginBottom: spacing.xl, ...shadows.card,
  },
  metaRow: { flexDirection: "row", alignItems: "center" },
  metaCell: { flex: 1, alignItems: "center" },
  metaDivider: { width: 1, height: 40, backgroundColor: "rgba(255,255,255,0.15)" },
  metaLabel: {
    color: colors.brandSecondary, fontFamily: fonts.mono,
    fontSize: 9, letterSpacing: 1.4, marginBottom: 4,
  },
  metaValue: { color: "#fff", fontFamily: fonts.displayBold, fontSize: 14, fontWeight: "700" },
  metaValueSub: {
    color: "rgba(255,255,255,0.6)", fontFamily: fonts.body,
    fontSize: 11, marginTop: 2,
  },
  section: { marginBottom: spacing.xl },
  sectionTitle: {
    fontFamily: fonts.mono, fontSize: 11, letterSpacing: 2,
    color: colors.brandSecondary, marginBottom: spacing.md,
    textTransform: "uppercase",
  },
  highlightRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, marginBottom: spacing.sm },
  highlightDot: {
    width: 22, height: 22, borderRadius: 11,
    backgroundColor: colors.brandSecondary,
    alignItems: "center", justifyContent: "center",
    marginTop: 2,
  },
  highlightText: {
    flex: 1, fontFamily: fonts.body, fontSize: 15,
    color: colors.onSurface, lineHeight: 22,
  },
  checkoutBox: {
    padding: spacing.lg, borderRadius: radius.lg,
    backgroundColor: colors.surfaceTertiary,
    borderWidth: 1, borderColor: colors.border,
  },
  input: {
    fontFamily: fonts.body, fontSize: 15, color: colors.onSurface,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, paddingHorizontal: spacing.md,
    minHeight: 52, marginTop: spacing.sm,
  },
  errorBox: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "#FEF2F2", borderRadius: radius.md,
    padding: spacing.md, marginTop: spacing.md,
  },
  errorText: { color: colors.error, fontFamily: fonts.body, fontSize: 13 },
  testCardNote: {
    fontFamily: fonts.mono, fontSize: 10.5, color: colors.onSurfaceTertiary,
    marginTop: spacing.sm, letterSpacing: 0.5,
  },
  stickyCta: {
    position: "absolute", left: 0, right: 0, bottom: 0,
    padding: spacing.xl, paddingBottom: spacing.xxl,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
  cta: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: spacing.sm, height: 56, borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary, ...shadows.card,
    paddingHorizontal: spacing.lg,
  },
  ctaText: {
    color: "#fff", fontFamily: fonts.displayBold, fontSize: 15,
    fontWeight: "700", letterSpacing: 0.3, flex: 1, textAlign: "center",
  },
  ctaPrice: {
    color: colors.brandSecondary, fontFamily: fonts.displayBold,
    fontSize: 17, fontWeight: "800",
  },
});
