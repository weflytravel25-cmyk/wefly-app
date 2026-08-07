import React, { useCallback, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, Pressable, RefreshControl, ActivityIndicator,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import { useI18n } from "@/src/i18n";
import { useCurrency } from "@/src/contexts/CurrencyContext";
import { useAutoTranslate } from "@/src/contexts/TranslateContext";
import BoardingPassCard from "@/src/components/BoardingPassCard";
import { colors, spacing, fonts, radius, shadows } from "@/src/theme/tokens";

type Tab = "ai" | "purchased";

function fmtDate(iso?: string | null, lang?: string): string {
  if (!iso) return "—";
  try {
    const [y, m, d] = iso.split("T")[0].split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(
      { it: "it-IT", en: "en-GB", es: "es-ES", fr: "fr-FR", de: "de-DE" }[lang || "en"] || "en-GB",
      { day: "numeric", month: "short", year: "numeric" }
    );
  } catch {
    return iso;
  }
}

export default function Saved() {
  const router = useRouter();
  const { t, lang } = useI18n();
  const { formatPrice } = useCurrency();
  const { translate } = useAutoTranslate();

  const [tab, setTab] = useState<Tab>("ai");
  const [items, setItems] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r1, r2] = await Promise.all([
        api.listMine().catch(() => ({ itineraries: [] })),
        api.listMyBookings("paid").catch(() => ({ bookings: [] })),
      ]);
      setItems(r1.itineraries || []);
      setBookings(r2.bookings || []);
    } catch (e) {
      console.warn("Saved load failed", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load])
  );

  const purchasedCount = bookings.length;

  return (
    <View style={styles.root} testID="saved-screen">
      <SafeAreaView edges={["top"]} style={styles.header}>
        <Text style={styles.kicker}>{t("saved.kicker")}</Text>
        <Text style={styles.title}>{t("saved.title")}</Text>

        <View style={styles.tabsRow} testID="saved-tabs">
          <Pressable
            onPress={() => setTab("ai")}
            style={[styles.tabBtn, tab === "ai" && styles.tabBtnActive]}
            testID="tab-ai"
          >
            <Ionicons
              name="sparkles"
              size={13}
              color={tab === "ai" ? "#fff" : colors.onSurfaceTertiary}
            />
            <Text style={[styles.tabText, tab === "ai" && styles.tabTextActive]}>
              {t("saved.tab.ai")}
            </Text>
            {items.length > 0 && (
              <View style={[styles.badgeCount, tab === "ai" && styles.badgeCountActive]}>
                <Text style={[styles.badgeCountText, tab === "ai" && { color: colors.brandPrimary }]}>
                  {items.length}
                </Text>
              </View>
            )}
          </Pressable>

          <Pressable
            onPress={() => setTab("purchased")}
            style={[styles.tabBtn, tab === "purchased" && styles.tabBtnActive]}
            testID="tab-purchased"
          >
            <Ionicons
              name="ticket"
              size={13}
              color={tab === "purchased" ? "#fff" : colors.onSurfaceTertiary}
            />
            <Text style={[styles.tabText, tab === "purchased" && styles.tabTextActive]}>
              {t("saved.tab.purchased")}
            </Text>
            {purchasedCount > 0 && (
              <View style={[styles.badgeCount, tab === "purchased" && styles.badgeCountActive]}>
                <Text style={[styles.badgeCountText, tab === "purchased" && { color: colors.brandPrimary }]}>
                  {purchasedCount}
                </Text>
              </View>
            )}
          </Pressable>
        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={colors.brandPrimary}
          />
        }
      >
        {loading ? (
          <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: 60 }} />
        ) : tab === "ai" ? (
          items.length === 0 ? (
            <EmptyState
              icon="airplane-outline"
              title={t("saved.empty.title")}
              text={t("saved.empty.text")}
              ctaText={t("saved.empty.cta")}
              ctaIcon="sparkles"
              onPress={() => router.push("/(tabs)/generate")}
              testID="saved-empty"
              ctaTestID="empty-generate-cta"
            />
          ) : (
            items.map((it) => (
              <Pressable
                key={it.itinerary_id}
                onPress={() =>
                  router.push({ pathname: "/itinerary/[id]", params: { id: it.itinerary_id } })
                }
                style={styles.itemWrap}
                testID={`saved-${it.itinerary_id}`}
              >
                <BoardingPassCard
                  originCode={it.origin_code}
                  destinationCode={it.destination_code}
                  destination={it.destination}
                  duration={it.duration_days}
                  budgetTier={it.budget}
                  totalCost={it.total_estimated_cost_eur}
                  flightNumber={"WF-" + it.itinerary_id.slice(-4).toUpperCase()}
                />
              </Pressable>
            ))
          )
        ) : /* purchased */ bookings.length === 0 ? (
          <EmptyState
            icon="ticket-outline"
            title={t("saved.purchased.empty.title")}
            text={t("saved.purchased.empty.text")}
            ctaText={t("saved.purchased.empty.cta")}
            ctaIcon="storefront-outline"
            onPress={() => router.push("/packages")}
            testID="purchased-empty"
            ctaTestID="empty-packages-cta"
          />
        ) : (
          bookings.map((b) => (
            <PurchasedTripCard
              key={b.booking_id}
              booking={b}
              formatPrice={formatPrice}
              lang={lang}
              t={t}
              translate={translate}
              onPress={() =>
                router.push({ pathname: "/booking/[id]", params: { id: b.booking_id } })
              }
            />
          ))
        )}
        <View style={{ height: 120 }} />
      </ScrollView>
    </View>
  );
}

function EmptyState({
  icon, title, text, ctaText, ctaIcon, onPress, testID, ctaTestID,
}: {
  icon: any; title: string; text: string; ctaText: string;
  ctaIcon: any; onPress: () => void; testID?: string; ctaTestID?: string;
}) {
  return (
    <View style={styles.empty} testID={testID}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={48} color={colors.brandSecondary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
      <Pressable style={styles.emptyCta} onPress={onPress} testID={ctaTestID}>
        <Ionicons name={ctaIcon} size={16} color="#fff" />
        <Text style={styles.emptyCtaText}>{ctaText}</Text>
      </Pressable>
    </View>
  );
}

function PurchasedTripCard({
  booking,
  formatPrice,
  lang,
  t,
  translate,
  onPress,
}: {
  booking: any;
  formatPrice: (n: number) => string;
  lang: string;
  t: (k: string, params?: Record<string, any>) => string;
  translate: (s: string) => string;
  onPress: () => void;
}) {
  const pkg = booking.package;
  const status = booking.status as "paid" | "pending" | "failed";
  const amountEur = (booking.amount_eur_cents || 0) / 100;
  const cover = pkg?.cover_image_url;

  const statusStyle =
    status === "paid" ? { bg: colors.brandSecondary, color: colors.onBrandSecondary }
      : status === "pending" ? { bg: "#F59E0B", color: "#3D2500" }
      : { bg: "#EF4444", color: "#fff" };

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.pCard, pressed && { opacity: 0.94 }]}
      testID={`booking-${booking.booking_id}`}
    >
      {/* Hero image with gradient */}
      <View style={styles.pHero}>
        {cover ? (
          <Image source={{ uri: cover }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: colors.surfaceInverse }]} />
        )}
        <LinearGradient
          colors={["rgba(11,17,32,0)", "rgba(11,17,32,0.85)"]}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.pHeroTopRow}>
          <View style={[styles.pStatusPill, { backgroundColor: statusStyle.bg }]}>
            <Ionicons
              name={status === "paid" ? "checkmark-circle" : status === "pending" ? "hourglass-outline" : "close-circle"}
              size={11}
              color={statusStyle.color}
            />
            <Text style={[styles.pStatusText, { color: statusStyle.color }]}>
              {t(`saved.purchased.badge.${status}`)}
            </Text>
          </View>
          <View style={styles.pAmountPill}>
            <Text style={styles.pAmountText}>{formatPrice(amountEur)}</Text>
          </View>
        </View>
        <View style={styles.pHeroBottom}>
          {pkg?.destination ? (
            <Text style={styles.pDestKicker}>{translate(pkg.destination).toUpperCase()}</Text>
          ) : null}
          <Text style={styles.pTitle} numberOfLines={2}>
            {translate(pkg?.title || booking.description || "Purchased trip")}
          </Text>
        </View>
      </View>

      {/* Footer: dates + booking id + CTA */}
      <View style={styles.pFooter}>
        <View style={styles.pFooterCell}>
          <Ionicons name="calendar-outline" size={13} color={colors.brandPrimary} />
          <View style={{ flex: 1 }}>
            {pkg?.start_date ? (
              <>
                <Text style={styles.pFooterValue} numberOfLines={1}>
                  {fmtDate(pkg.start_date, lang)}
                  {pkg?.end_date ? ` → ${fmtDate(pkg.end_date, lang)}` : ""}
                </Text>
                {pkg?.duration_days ? (
                  <Text style={styles.pFooterSub}>
                    {t("saved.purchased.days", { n: pkg.duration_days })}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text style={styles.pFooterValue}>
                {t("saved.purchased.on")} {fmtDate(booking.created_at, lang)}
              </Text>
            )}
          </View>
        </View>
        <Text style={styles.pFooterView}>{t("saved.purchased.view")}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  kicker: {
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 2,
    color: colors.brandSecondary,
    marginTop: spacing.sm,
    marginBottom: 6,
  },
  title: {
    fontFamily: fonts.displayBold,
    fontSize: 30,
    fontWeight: "800",
    color: colors.onSurface,
    letterSpacing: -0.6,
    marginBottom: spacing.md,
  },

  // Segmented tabs
  tabsRow: {
    flexDirection: "row",
    gap: 4,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.pill,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 38,
    borderRadius: radius.pill,
  },
  tabBtnActive: {
    backgroundColor: colors.brandPrimary,
  },
  tabText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12.5,
    color: colors.onSurfaceTertiary,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  tabTextActive: { color: "#fff" },
  badgeCount: {
    minWidth: 20,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.borderStrong,
  },
  badgeCountActive: { backgroundColor: "#fff" },
  badgeCountText: {
    fontFamily: fonts.mono,
    fontSize: 10,
    fontWeight: "800",
    color: colors.onSurface,
    letterSpacing: 0.2,
  },

  scroll: { padding: spacing.xl, paddingBottom: spacing.xxxl },
  itemWrap: { marginBottom: spacing.lg },

  // Purchased trip card
  pCard: {
    marginBottom: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    ...shadows.card,
  },
  pHero: {
    height: 180,
    position: "relative",
    justifyContent: "space-between",
    padding: spacing.md,
  },
  pHeroTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    zIndex: 2,
  },
  pStatusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  pStatusText: {
    fontFamily: fonts.mono,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  pAmountPill: {
    backgroundColor: "rgba(255,255,255,0.9)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  pAmountText: {
    fontFamily: fonts.displayBold,
    fontSize: 13,
    fontWeight: "800",
    color: colors.onSurface,
  },
  pHeroBottom: {
    zIndex: 2,
  },
  pDestKicker: {
    color: colors.brandTertiary,
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 2,
    marginBottom: 4,
  },
  pTitle: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 18,
    fontWeight: "800",
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  pFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.md,
    gap: spacing.sm,
  },
  pFooterCell: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  pFooterValue: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    color: colors.onSurface,
    fontWeight: "700",
  },
  pFooterSub: {
    fontFamily: fonts.body,
    fontSize: 11,
    color: colors.onSurfaceTertiary,
    marginTop: 1,
  },
  pFooterView: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    color: colors.brandSecondary,
    fontWeight: "700",
  },

  // Empty state
  empty: { alignItems: "center", paddingTop: 60, paddingHorizontal: spacing.lg },
  emptyIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.surfaceTertiary,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg,
  },
  emptyTitle: {
    fontFamily: fonts.displayBold,
    fontSize: 20,
    fontWeight: "800",
    color: colors.onSurface,
    marginBottom: spacing.sm,
  },
  emptyText: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.onSurfaceTertiary,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: spacing.xl,
  },
  emptyCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: radius.pill,
  },
  emptyCtaText: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 14,
    fontWeight: "700",
  },
});
