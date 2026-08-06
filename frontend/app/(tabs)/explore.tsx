import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Pressable,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import DestinationCard from "@/src/components/DestinationCard";
import PartnerDealCard from "@/src/components/PartnerDealCard";
import { api } from "@/src/api/client";
import { useAuth } from "@/src/contexts/AuthContext";
import { useI18n } from "@/src/i18n";
import { colors, spacing, fonts, radius, shadows } from "@/src/theme/tokens";

export default function Explore() {
  const [destinations, setDestinations] = useState<any[]>([]);
  const [deals, setDeals] = useState<any[]>([]);
  const [packages, setPackages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const { user } = useAuth();
  const { t } = useI18n();
  const router = useRouter();

  const load = useCallback(async () => {
    try {
      const [t2, d, p] = await Promise.all([api.trending(), api.deals(), api.listPackages()]);
      setDestinations(t2.destinations);
      setDeals(d.deals);
      setPackages(p.packages);
    } catch (e) {
      console.warn("Explore load failed", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const openGenerator = (city: string) => {
    router.push({ pathname: "/(tabs)/generate", params: { prefillDestination: city } });
  };

  return (
    <View style={styles.root} testID="explore-screen">
      <SafeAreaView edges={["top"]} style={styles.stickyHeader}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.greetLabel}>{t("explore.welcome")}</Text>
            <Text style={styles.greetName}>{t("explore.greet", { name: user?.name?.split(" ")[0] || "Traveler" })}</Text>
          </View>
          <View style={styles.gateBadge}>
            <Text style={styles.gateLabel}>{t("explore.gate")}</Text>
            <Text style={styles.gateNum}>A24</Text>
          </View>
        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />}
      >
        {/* Hero */}
        <View style={styles.hero}>
          <Image
            source={{
              uri: "https://images.unsplash.com/photo-1593182440709-4b7b56482c55?crop=entropy&cs=srgb&fm=jpg&w=1400&q=85",
            }}
            style={StyleSheet.absoluteFillObject}
            contentFit="cover"
          />
          <LinearGradient
            colors={["rgba(11,17,32,0.15)", "rgba(11,17,32,0.85)"]}
            style={StyleSheet.absoluteFillObject}
          />
          <View style={styles.heroContent}>
            <Text style={styles.heroKicker}>{t("explore.hero.kicker")}</Text>
            <Text style={styles.heroTitle}>{t("explore.hero.title")}</Text>
            <View style={styles.heroCta}>
              <Ionicons name="sparkles" size={14} color={colors.onBrandSecondary} />
              <Text style={styles.heroCtaText}>{t("explore.hero.cta")}</Text>
            </View>
          </View>
        </View>

        {/* Flight Price Monitor CTA card */}
        <Pressable
          onPress={() => router.push("/flights")}
          style={({ pressed }) => [styles.flightCard, pressed && { opacity: 0.94 }]}
          testID="explore-flight-monitor"
        >
          <View style={styles.flightIcon}>
            <Ionicons name="trending-down" size={22} color={colors.onBrandSecondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.flightCardTitle}>{t("explore.flights.card.title")}</Text>
            <Text style={styles.flightCardSub}>{t("explore.flights.card.sub")}</Text>
          </View>
          <View style={styles.flightCta}>
            <Text style={styles.flightCtaText}>{t("explore.flights.card.cta")}</Text>
            <Ionicons name="arrow-forward" size={14} color={colors.onSurface} />
          </View>
        </Pressable>

        {/* Group packages carousel */}
        {packages.length > 0 && (
          <View style={styles.section}>
            <View style={[styles.sectionHeader, styles.sectionHeaderRow]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>{t("packages.title")} 🎫</Text>
                <Text style={styles.sectionSub}>{t("packages.subtitle")}</Text>
              </View>
              <Pressable
                onPress={() => router.push("/packages")}
                hitSlop={8}
                testID="packages-see-all"
              >
                <Text style={styles.seeAll}>{t("packages.see.all")} →</Text>
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.pkgRow}
            >
              {packages.slice(0, 4).map((p) => (
                <Pressable
                  key={p.package_id}
                  onPress={() => router.push({ pathname: "/packages/[id]", params: { id: p.package_id } })}
                  style={styles.pkgCard}
                  testID={`explore-pkg-${p.package_id}`}
                >
                  <Image
                    source={{ uri: p.cover_image_url }}
                    style={StyleSheet.absoluteFillObject}
                    contentFit="cover"
                  />
                  <LinearGradient
                    colors={["rgba(11,17,32,0.05)", "rgba(11,17,32,0.85)"]}
                    style={StyleSheet.absoluteFillObject}
                  />
                  <View style={styles.pkgPrice}>
                    <Text style={styles.pkgPriceLabel}>FROM</Text>
                    <Text style={styles.pkgPriceValue}>€{Math.round(p.price_eur_cents / 100)}</Text>
                  </View>
                  <View style={styles.pkgFooter}>
                    <Text style={styles.pkgDur}>{p.duration_days}D · {p.spots_available} spots</Text>
                    <Text style={styles.pkgTitle} numberOfLines={2}>{p.title}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Trending */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t("explore.trending.title")}</Text>
            <Text style={styles.sectionSub}>{t("explore.trending.subtitle")}</Text>
          </View>

          {loading ? (
            <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: 40 }} />
          ) : (
            destinations.map((d) => (
              <View key={d.slug} style={styles.cardWrap}>
                <DestinationCard
                  city={d.city}
                  country={d.country}
                  code={d.code}
                  tagline={d.tagline}
                  imageUrl={d.image_url}
                  avgPrice={d.avg_price_eur}
                  badge={d.badge}
                  onPress={() => openGenerator(d.city)}
                  testID={`destination-${d.slug}`}
                />
              </View>
            ))
          )}
        </View>

        {/* Partner deals */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t("explore.deals.title")}</Text>
            <Text style={styles.sectionSub}>{t("explore.deals.subtitle")}</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.dealsRow}
          >
            {deals.map((deal) => (
              <PartnerDealCard key={deal.partner} deal={deal} />
            ))}
          </ScrollView>
        </View>

        <View style={{ height: 120 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  stickyHeader: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: spacing.sm,
  },
  greetLabel: {
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 2,
    color: colors.onSurfaceTertiary,
  },
  greetName: {
    fontFamily: fonts.displayBold,
    fontSize: 22,
    fontWeight: "800",
    color: colors.onSurface,
    marginTop: 2,
  },
  gateBadge: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    alignItems: "center",
  },
  gateLabel: {
    fontFamily: fonts.mono,
    fontSize: 9,
    letterSpacing: 1.4,
    color: colors.onSurfaceTertiary,
  },
  gateNum: {
    fontFamily: fonts.displayBold,
    fontSize: 15,
    fontWeight: "800",
    color: colors.onSurface,
    letterSpacing: 0.5,
  },
  scroll: { paddingBottom: spacing.xxxl },
  hero: {
    height: 220,
    marginHorizontal: spacing.xl,
    marginTop: spacing.lg,
    marginBottom: spacing.xl,
    borderRadius: radius.lg,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  heroContent: { padding: spacing.lg },
  heroKicker: {
    color: colors.brandSecondary,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 2,
    marginBottom: 6,
  },
  heroTitle: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 34,
    fontWeight: "800",
    letterSpacing: -1,
    lineHeight: 36,
  },
  heroCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: spacing.md,
    backgroundColor: colors.brandSecondary,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  heroCtaText: {
    color: colors.onBrandSecondary,
    fontFamily: fonts.bodyBold,
    fontWeight: "700",
    fontSize: 12,
    letterSpacing: 0.3,
  },
  section: { marginTop: spacing.xl },
  flightCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surfaceInverse,
    marginHorizontal: spacing.xl,
    marginTop: spacing.xl,
    padding: spacing.lg,
    borderRadius: radius.lg,
    ...shadows.card,
  },
  flightIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.brandSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  flightCardTitle: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  flightCardSub: {
    color: "rgba(255,255,255,0.7)",
    fontFamily: fonts.body,
    fontSize: 12,
    marginTop: 2,
  },
  flightCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.brandSecondary,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  flightCtaText: {
    color: colors.onSurface,
    fontFamily: fonts.displayBold,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  sectionHeader: { paddingHorizontal: spacing.xl, marginBottom: spacing.md },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-end",
  },
  sectionTitle: {
    fontFamily: fonts.displayBold,
    fontSize: 22,
    fontWeight: "800",
    color: colors.onSurface,
    letterSpacing: -0.4,
  },
  sectionSub: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.onSurfaceTertiary,
    marginTop: 2,
  },
  seeAll: {
    fontFamily: fonts.displayBold,
    fontSize: 12,
    fontWeight: "700",
    color: colors.brandPrimary,
    letterSpacing: 0.4,
  },
  pkgRow: {
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
    paddingRight: spacing.xxl,
  },
  pkgCard: {
    width: 220,
    height: 280,
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: colors.surfaceInverse,
    ...shadows.card,
  },
  pkgPrice: {
    position: "absolute",
    top: spacing.md,
    right: spacing.md,
    backgroundColor: colors.brandSecondary,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
    alignItems: "center",
  },
  pkgPriceLabel: {
    color: colors.onBrandSecondary,
    fontFamily: fonts.mono,
    fontSize: 8,
    letterSpacing: 1.4,
  },
  pkgPriceValue: {
    color: colors.onBrandSecondary,
    fontFamily: fonts.displayBold,
    fontSize: 16,
    fontWeight: "800",
  },
  pkgFooter: {
    position: "absolute",
    bottom: spacing.md,
    left: spacing.md,
    right: spacing.md,
  },
  pkgDur: {
    color: colors.brandTertiary,
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 1.4,
    marginBottom: 4,
  },
  pkgTitle: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: -0.3,
    lineHeight: 20,
  },
  cardWrap: {
    marginHorizontal: spacing.xl,
    marginBottom: spacing.lg,
  },
  dealsRow: {
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
    paddingRight: spacing.xxl,
  },
});
